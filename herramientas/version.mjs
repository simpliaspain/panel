#!/usr/bin/env node
// ============================================================
//  version.mjs · versiones del panel (14/12/2026)
//
//  Qué está en producción lo dice produccion.txt (una línea: panel-vN).
//  Publicar o volver atrás es cambiar esa línea y subirla: el flujo
//  publicar.yml monta la web (montar.mjs) y la sube a Cloudflare.
//
//    node herramientas/version.mjs estado
//    node herramientas/version.mjs publicar "qué cambia para el usuario"
//    node herramientas/version.mjs volver [panel-vN] [--motivo "por qué"]
//  Opciones: --sin-subir (no hace push; para ensayar), --repo <carpeta>.
//  Lo usan también publicar.yml (ci-decidir, ci-raiz) y las pruebas.
// ============================================================
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { numeroDeEtiqueta, etiquetaEnProduccion, existeEtiqueta } from './montar.mjs';

export const URL_PANEL = process.env.URL_PANEL || 'https://panel.simpliaspain.com';
// Lo que no es la web publicada: cambiarlo no es una versión nueva.
const NO_ES_RAIZ = ['staging', 'pruebas', '.github', 'herramientas', 'produccion.txt', 'VERSIONES.md', '.impeccable'];
const CABECERA = '# Versiones del panel\n\nLo más nuevo arriba. Qué cambia para quien usa el panel, en español sencillo. Sin nombres de clientes ni datos internos.\n';

const git = (repo, args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
const gitOk = (repo, args) => { try { git(repo, args); return true; } catch { return false; } };
const hoy = () => new Date().toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric' });
const nombre = (etiqueta) => `Panel ${numeroDeEtiqueta(etiqueta)}`;

/**
 * Decide qué raíz se publica. Las pruebas solo frenan una versión NUEVA (número mayor
 * que la viva): volver a una anterior nunca se frena, y sin viva no se publica nada roto.
 * pruebas: 'ok' | 'mal' | 'no' (no se han pasado). Devuelve { raiz, rojo, motivo }.
 */
export function decidirRaiz({ etiqueta, viva = null, pruebas = 'no', sinPruebas = false }) {
  if (etiqueta === viva) return { raiz: etiqueta, rojo: false, motivo: `${etiqueta} ya está publicada: solo cambia staging` };
  if (sinPruebas) return { raiz: etiqueta, rojo: false, motivo: `${etiqueta} sin pasar las pruebas (a mano, sin_pruebas)` };
  const vuelta = viva !== null && numeroDeEtiqueta(etiqueta) < numeroDeEtiqueta(viva);
  if (vuelta) return { raiz: etiqueta, rojo: false, motivo: `vuelta a ${etiqueta}: nunca se frena (pruebas: ${pruebas})` };
  if (pruebas === 'ok') return { raiz: etiqueta, rojo: false, motivo: `${etiqueta} con las pruebas en verde` };
  if (viva) return { raiz: viva, rojo: true, motivo: `${etiqueta} no pasa las pruebas: se queda ${viva} y solo cambia staging` };
  return { raiz: null, rojo: true, motivo: `${etiqueta} no pasa las pruebas y no se sabe qué hay publicado: no se publica nada` };
}

/** ¿Hay que pasar las pruebas antes de publicar? Solo si la etiqueta no es la que ya está viva. */
export const hacenFaltaPruebas = (etiqueta, viva) => etiqueta !== viva;

/** Etiquetas que ha tenido produccion.txt, de la más antigua a la actual (sin repetir seguidas). */
export function historial(repo) {
  const commits = git(repo, ['log', '--format=%H', '--reverse', '--', 'produccion.txt']).split('\n').filter(Boolean);
  const fuera = [];
  for (const c of commits) {
    let t; try { t = etiquetaEnProduccion(repo, c); } catch { continue; }
    if (fuera[fuera.length - 1] !== t) fuera.push(t);
  }
  return fuera;
}

/** La versión anterior a la actual (para «volver» a secas). */
export function anterior(repo) {
  const h = historial(repo);
  const actual = h[h.length - 1];
  for (let i = h.length - 2; i >= 0; i--) if (h[i] !== actual) return h[i];
  return null;
}

export function siguienteNumero(repo) {
  const nums = git(repo, ['tag', '--list', 'panel-v*']).split('\n').map(numeroDeEtiqueta).filter((n) => n !== null);
  return (nums.length ? Math.max(...nums) : 0) + 1;
}

/** Archivos de la web (fuera de staging/ y demás) que cambian entre la etiqueta y HEAD. */
export function cambiosDeRaiz(repo, etiqueta) {
  const fuera = NO_ES_RAIZ.map((p) => `:(exclude)${p}`);
  return git(repo, ['diff', '--name-only', `refs/tags/${etiqueta}`, 'HEAD', '--', '.', ...fuera]).split('\n').filter(Boolean);
}

export async function versionViva(url = URL_PANEL) {
  try {
    const r = await fetch(`${url.replace(/\/$/, '')}/version.json`, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const j = await r.json();
    return numeroDeEtiqueta(j.etiqueta) === null ? null : j.etiqueta;
  } catch { return null; }
}

function apuntar(repo, titulo, texto) {
  const f = path.join(repo, 'VERSIONES.md');
  let t = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : CABECERA;
  const entrada = `## ${titulo} · ${hoy()}\n${texto.trim()}\n\n`;
  const i = t.indexOf('\n## ');
  t = i >= 0 ? t.slice(0, i + 1) + entrada + t.slice(i + 1) : t.replace(/\n*$/, '\n\n') + entrada;
  fs.writeFileSync(f, t.replace(/\n+$/, '\n'));
}

function listoParaCambiar(repo, { sinSubir }) {
  const rama = git(repo, ['rev-parse', '--abbrev-ref', 'HEAD']);
  if (rama !== 'main') throw new Error(`Estás en la rama «${rama}»: cambia a main`);
  if (git(repo, ['status', '--porcelain', '--untracked-files=no'])) throw new Error('Hay cambios sin commit: súbelos o déjalos fuera antes');
  if (!sinSubir) {
    git(repo, ['fetch', '--quiet', 'origin', 'main', '--tags']);
    if (git(repo, ['rev-parse', 'HEAD']) !== git(repo, ['rev-parse', 'origin/main'])) {
      throw new Error('main no está igual que en GitHub: baja lo último (git pull --rebase) y vuelve a lanzarlo');
    }
  }
}

/** Sube commit y etiqueta a la vez; si GitHub no lo acepta, lo deja todo como estaba. */
function subir(repo, refs, { sinSubir }) {
  if (sinSubir) return;
  try { git(repo, ['push', '--atomic', 'origin', 'HEAD:refs/heads/main', ...refs]); }
  catch (e) {
    for (const r of refs) if (r.startsWith('refs/tags/')) gitOk(repo, ['tag', '-d', r.slice(10)]);
    git(repo, ['reset', '--soft', 'HEAD~1']);
    for (const f of ['produccion.txt', 'VERSIONES.md']) {
      if (gitOk(repo, ['cat-file', '-e', `HEAD:${f}`])) git(repo, ['restore', '--staged', '--worktree', '--', f]);
      else { gitOk(repo, ['rm', '-q', '--cached', '--', f]); fs.rmSync(path.join(repo, f), { force: true }); }
    }
    throw new Error(`GitHub no lo ha aceptado y no se ha cambiado nada (${String(e.message).split('\n')[0]}). Baja lo último y vuelve a lanzarlo`);
  }
}

export function publicar(repo, nota, { sinSubir = false, comprobar = true } = {}) {
  if (!nota || nota.trim().length < 5) throw new Error('Falta «qué cambia para el usuario»: version.mjs publicar "…"');
  listoParaCambiar(repo, { sinSubir });
  const actual = etiquetaEnProduccion(repo);
  const cambios = cambiosDeRaiz(repo, actual);
  if (!cambios.length) throw new Error(`La web de main es igual que ${actual}: no hay nada que publicar (¿falta copiar staging a la raíz?)`);
  if (comprobar && fs.existsSync(path.join(repo, 'comprobar.mjs'))) {
    try { execFileSync(process.execPath, ['comprobar.mjs', 'index.html', 'maestro.html'], { cwd: repo, stdio: 'pipe' }); }
    catch (e) { throw new Error(`comprobar.mjs encuentra fallos: no se publica.\n${String(e.stdout || '').slice(-1500)}`); }
  }
  const etiqueta = `panel-v${siguienteNumero(repo)}`;
  fs.writeFileSync(path.join(repo, 'produccion.txt'), `${etiqueta}\n`);
  apuntar(repo, nombre(etiqueta), nota);
  git(repo, ['add', '--', 'produccion.txt', 'VERSIONES.md']);
  git(repo, ['commit', '-q', '-m', `${nombre(etiqueta)}: ${nota.trim().split('\n')[0]}`, '--', 'produccion.txt', 'VERSIONES.md']);
  git(repo, ['tag', '-a', etiqueta, '-m', nota.trim()]);
  subir(repo, [`refs/tags/${etiqueta}`], { sinSubir });
  return { etiqueta, anterior: actual, cambios };
}

export function volver(repo, destino = null, { motivo = '', sinSubir = false } = {}) {
  listoParaCambiar(repo, { sinSubir });
  const actual = etiquetaEnProduccion(repo);
  const a = destino || anterior(repo);
  if (!a) throw new Error(`No hay ninguna versión antes de ${actual}`);
  if (numeroDeEtiqueta(a) === null) throw new Error(`«${a}» no es una etiqueta panel-vN`);
  if (a === actual) throw new Error(`${a} ya es la que está en producción`);
  if (!existeEtiqueta(repo, a)) throw new Error(`La etiqueta ${a} no existe`);
  fs.writeFileSync(path.join(repo, 'produccion.txt'), `${a}\n`);
  apuntar(repo, `Vuelta a ${nombre(a)} (desde ${nombre(actual)})`, motivo || 'Sin motivo escrito.');
  git(repo, ['add', '--', 'produccion.txt', 'VERSIONES.md']);
  git(repo, ['commit', '-q', '-m', `Vuelta a ${nombre(a)} (desde ${nombre(actual)})${motivo ? `: ${motivo.split('\n')[0]}` : ''}`, '--', 'produccion.txt', 'VERSIONES.md']);
  subir(repo, [], { sinSubir });
  return { etiqueta: a, desde: actual };
}

async function estado(repo) {
  const actual = etiquetaEnProduccion(repo);
  const viva = await versionViva();
  console.log(`produccion.txt: ${nombre(actual)} (${actual})`);
  console.log(viva ? `Publicada en ${URL_PANEL}: ${nombre(viva)}${viva === actual ? '' : '  <- distinta: mira el último «Publicar el panel» en Actions'}` : `Publicada en ${URL_PANEL}: no se sabe (sin /version.json)`);
  const cambios = cambiosDeRaiz(repo, actual);
  console.log(cambios.length ? `En main y sin publicar (${cambios.length}): ${cambios.slice(0, 10).join(', ')}${cambios.length > 10 ? '…' : ''}` : 'En main no hay nada de la web sin publicar.');
  const h = historial(repo);
  console.log(`Últimas: ${h.slice(-5).reverse().map(nombre).join(' ← ')}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const valor = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  const sueltos = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--') && ['--repo', '--motivo', '--etiqueta', '--viva', '--pruebas'].includes(args[i - 1])));
  const repo = path.resolve(valor('--repo') || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
  const sinSubir = args.includes('--sin-subir');
  const orden = sueltos[0];
  try {
    if (orden === 'estado') await estado(repo);
    else if (orden === 'publicar') {
      const r = publicar(repo, sueltos[1], { sinSubir });
      console.log(`OK   ${nombre(r.etiqueta)} (${r.etiqueta}) en lugar de ${nombre(r.anterior)}. ${sinSubir ? 'Sin subir.' : 'Subido: el flujo «Publicar el panel» la pone en marcha en un par de minutos.'}`);
    } else if (orden === 'volver') {
      const r = volver(repo, sueltos[1], { motivo: valor('--motivo') || '', sinSubir });
      console.log(`OK   Vuelta a ${nombre(r.etiqueta)} (desde ${nombre(r.desde)}). ${sinSubir ? 'Sin subir.' : 'Subido: en un par de minutos está publicada.'}`);
    } else if (orden === 'ci-decidir') {
      const etiqueta = etiquetaEnProduccion(repo);
      if (!existeEtiqueta(repo, etiqueta)) throw new Error(`produccion.txt nombra ${etiqueta}, que no existe: no se publica nada`);
      const viva = await versionViva();
      console.log(`etiqueta=${etiqueta}\nviva=${viva || ''}\npruebas=${hacenFaltaPruebas(etiqueta, viva) ? 'si' : 'no'}`);
    } else if (orden === 'ci-raiz') {
      const r = decidirRaiz({ etiqueta: valor('--etiqueta'), viva: valor('--viva') || null, pruebas: valor('--pruebas') || 'no', sinPruebas: args.includes('--sin-pruebas') });
      console.log(`raiz=${r.raiz || ''}\nrojo=${r.rojo}\nmotivo=${r.motivo}`);
    } else {
      console.log('Uso: node herramientas/version.mjs estado | publicar "qué cambia" | volver [panel-vN] [--motivo "…"]  (--sin-subir para ensayar)');
      process.exit(2);
    }
  } catch (e) {
    console.error(`MAL  ${e.message}`);
    process.exit(1);
  }
}
