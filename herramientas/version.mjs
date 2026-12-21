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

/** «panel-v3 @<commit de 40> + staging…» (el mensaje de cada subida a Cloudflare) → { etiqueta, commit } o null. */
export function leerMensaje(m) {
  const x = String(m || '').match(/^(panel-v\d+) @([0-9a-f]{40})\b/);
  return x ? { etiqueta: x[1], commit: x[2] } : null;
}

/**
 * Decide qué raíz se publica. «yaEstuvo» = esa etiqueta, con ese mismo commit, ya estuvo en
 * producción (según Cloudflare): volver a ella nunca se frena. Una etiqueta que nunca estuvo
 * (nueva, o que se quedó frenada) pasa las pruebas; si fallan, se queda la viva (si su etiqueta
 * sigue en el mismo commit) y solo cambia staging. pruebas: 'ok' | 'mal' | 'no'.
 */
export function decidirRaiz({ etiqueta, viva = null, yaEstuvo = false, vivaIntacta = false, pruebas = 'no', sinPruebas = false }) {
  if (etiqueta === viva && yaEstuvo) return { raiz: etiqueta, rojo: false, motivo: `${etiqueta} ya está publicada: solo cambia staging` };
  if (sinPruebas) return { raiz: etiqueta, rojo: false, motivo: `${etiqueta} sin pasar las pruebas (a mano, sin_pruebas)` };
  if (yaEstuvo) return { raiz: etiqueta, rojo: false, motivo: `vuelta a ${etiqueta}, que ya estuvo publicada: nunca se frena` };
  if (pruebas === 'ok') return { raiz: etiqueta, rojo: false, motivo: `${etiqueta} con las pruebas en verde` };
  if (viva && vivaIntacta && viva !== etiqueta) return { raiz: viva, rojo: true, motivo: `${etiqueta} no pasa las pruebas: se queda ${viva} y solo cambia staging` };
  return { raiz: null, rojo: true, motivo: `${etiqueta} no pasa las pruebas y no hay otra segura que dejar: no se publica nada` };
}

/** Las pruebas solo hacen falta si esa etiqueta, con ese commit, nunca ha estado publicada. */
export const hacenFaltaPruebas = (yaEstuvo) => !yaEstuvo;

/** Lo que dice Cloudflare (solo lectura): la subida viva y todas las de producción. */
export async function estadoCloudflare({ token, cuenta, proyecto = 'simplia-panel' }) {
  const base = `https://api.cloudflare.com/client/v4/accounts/${cuenta}/pages/projects/${proyecto}`;
  const pedir = async (u) => {
    const r = await fetch(u, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.success) throw new Error(`Cloudflare no contesta bien (${r.status}): no se publica nada`);
    return j;
  };
  const p = await pedir(base);
  const viva = leerMensaje(p.result?.canonical_deployment?.deployment_trigger?.metadata?.commit_message);
  const publicadas = new Set();
  for (let pag = 1; pag <= 40; pag++) {
    const d = await pedir(`${base}/deployments?env=production&page=${pag}&per_page=25`);
    for (const x of d.result || []) { const m = leerMensaje(x.deployment_trigger?.metadata?.commit_message); if (m) publicadas.add(`${m.etiqueta}@${m.commit}`); }
    if (!d.result?.length || pag >= (d.result_info?.total_pages || 1)) break;
  }
  return { viva, publicadas };
}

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

/** La versión anterior a la actual que de verdad estuvo publicada (para «volver» a secas). */
export function anterior(repo, publicadas) {
  const h = historial(repo);
  const actual = h[h.length - 1];
  for (let i = h.length - 2; i >= 0; i--) if (h[i] !== actual && publicadas.has(h[i])) return h[i];
  return null;
}

/** Las etiquetas publicadas alguna vez, de /publicadas.json (lo deja montar.mjs). null si no se puede leer. */
export async function publicadasEnLaWeb(url = URL_PANEL) {
  try {
    const r = await fetch(`${url.replace(/\/$/, '')}/publicadas.json`, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const j = await r.json();
    return Array.isArray(j.publicadas) ? new Set(j.publicadas.filter((e) => numeroDeEtiqueta(e) !== null)) : null;
  } catch { return null; }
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
    let remoto = '';
    try { remoto = git(repo, ['ls-remote', 'origin', 'refs/heads/main']).split(/\s/)[0]; } catch { /* sin conexión */ }
    if (remoto && remoto === git(repo, ['rev-parse', 'HEAD'])) {
      console.error('AVISO: la conexión falló, pero GitHub sí tiene la subida: no se deshace nada');
      return;
    }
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
  // 21/12: solo cuando cambia el panel de la raíz (se ha copiado staging). Si solo cambia otra cosa (p. ej. la demo),
  // pruebas/produccion/ siguen siendo las del index.html que se publica y se quedan.
  if (gitOk(repo, ['cat-file', '-e', 'HEAD:pruebas/produccion']) && !gitOk(repo, ['diff', '--quiet', actual, 'HEAD', '--', 'index.html'])) {
    throw new Error('pruebas/produccion/ son las pruebas de la versión que se va: bórrala (las de pruebas/ pasan a ser las de producción) y vuelve a lanzarlo');
  }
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

export function volver(repo, destino = null, { motivo = '', sinSubir = false, publicadas = null } = {}) {
  listoParaCambiar(repo, { sinSubir });
  const actual = etiquetaEnProduccion(repo);
  if (!destino && !publicadas) throw new Error('No se sabe qué versiones han estado publicadas: di a cuál vuelves (volver panel-vN)');
  const a = destino || anterior(repo, publicadas);
  if (!a) throw new Error(`No hay ninguna versión publicada antes de ${actual}`);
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
  console.log(`Últimas en produccion.txt: ${h.slice(-5).reverse().map(nombre).join(' ← ')}`);
  const pub = await publicadasEnLaWeb();
  console.log(pub ? `Han estado publicadas: ${[...pub].map(nombre).join(', ')}` : 'No se sabe cuáles han estado publicadas (sin /publicadas.json): «volver» necesitará la versión exacta.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const valor = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  const sueltos = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--') && ['--repo', '--motivo', '--etiqueta', '--viva', '--pruebas', '--ya-estuvo', '--viva-intacta'].includes(args[i - 1])));
  const repo = path.resolve(valor('--repo') || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
  const sinSubir = args.includes('--sin-subir');
  const orden = sueltos[0];
  try {
    if (orden === 'estado') await estado(repo);
    else if (orden === 'publicar') {
      const r = publicar(repo, sueltos[1], { sinSubir });
      console.log(`OK   ${nombre(r.etiqueta)} (${r.etiqueta}) en lugar de ${nombre(r.anterior)}. ${sinSubir ? 'Sin subir.' : 'Subido: el flujo «Publicar el panel» la pone en marcha en un par de minutos.'}`);
    } else if (orden === 'volver') {
      const r = volver(repo, sueltos[1], { motivo: valor('--motivo') || '', sinSubir, publicadas: sueltos[1] ? null : await publicadasEnLaWeb() });
      console.log(`OK   Vuelta a ${nombre(r.etiqueta)} (desde ${nombre(r.desde)}). ${sinSubir ? 'Sin subir.' : 'Subido: en un par de minutos está publicada.'}`);
    } else if (orden === 'ci-decidir') {
      const etiqueta = etiquetaEnProduccion(repo);
      if (!existeEtiqueta(repo, etiqueta)) throw new Error(`produccion.txt nombra ${etiqueta}, que no existe: no se publica nada`);
      const commit = git(repo, ['rev-parse', `refs/tags/${etiqueta}^{commit}`]);
      // Solo se publica el último commit de main: una ejecución vieja o de otra rama no toca producción.
      const sha = process.env.GITHUB_SHA || git(repo, ['rev-parse', 'HEAD']);
      const remoto = git(repo, ['ls-remote', 'origin', 'refs/heads/main']).split(/\s/)[0];
      const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: cuenta } = process.env;
      if (!token || !cuenta) throw new Error('Faltan los secretos CLOUDFLARE_API_TOKEN o CLOUDFLARE_ACCOUNT_ID');
      const cf = await estadoCloudflare({ token, cuenta });
      const yaEstuvo = cf.publicadas.has(`${etiqueta}@${commit}`);
      const viva = cf.viva?.etiqueta || '';
      const vivaIntacta = !!viva && existeEtiqueta(repo, viva) && git(repo, ['rev-parse', `refs/tags/${viva}^{commit}`]) === cf.viva.commit;
      const tags = [...new Set([...cf.publicadas].map((x) => x.split('@')[0]))].sort((a, b) => numeroDeEtiqueta(a) - numeroDeEtiqueta(b));
      const si = (b) => (b ? 'si' : 'no');
      console.log([`etiqueta=${etiqueta}`, `commit=${commit}`, `viva=${viva}`, `viva_intacta=${si(vivaIntacta)}`, `ya_estuvo=${si(yaEstuvo)}`,
        `pruebas=${si(hacenFaltaPruebas(yaEstuvo))}`, `ultimo=${si(sha === remoto)}`, `publicadas=${tags.join(',')}`].join('\n'));
    } else if (orden === 'ci-raiz') {
      const r = decidirRaiz({ etiqueta: valor('--etiqueta'), viva: valor('--viva') || null, yaEstuvo: valor('--ya-estuvo') === 'si',
        vivaIntacta: valor('--viva-intacta') === 'si', pruebas: valor('--pruebas') || 'no', sinPruebas: args.includes('--sin-pruebas') });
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
