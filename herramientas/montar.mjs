#!/usr/bin/env node
// ============================================================
//  montar.mjs · prepara la web que se publica (14/12/2026)
//
//  La raíz sale de la etiqueta que está en producción (produccion.txt,
//  por ejemplo «panel-v1») y staging/ sale de main (HEAD). De cada parte
//  solo sale lo que necesita el navegador (sePublica). Deja además
//  /version.json y /staging/version.json para saber qué hay publicado.
//  Siempre lee de git, nunca de la carpeta de trabajo: lo que no está
//  en un commit no se publica.
//
//  Uso:
//    node herramientas/montar.mjs [--etiqueta panel-vN] [--salida dist] [--lista]
//  --lista escribe la lista de archivos con su huella (sha256), para comparar.
//  Diseño: simpliaspain-contexto, entregas/2026-12-14-versiones/.
// ============================================================
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const PROYECTO = 'panel';

const EXTENSIONES = new Set(['html', 'js', 'css', 'json', 'png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'avif', 'ico',
  'woff', 'woff2', 'ttf', 'otf', 'pdf', 'webmanifest', 'xml', 'mp4', 'webm']);
const CARPETAS_FUERA = new Set(['pruebas', 'herramientas', 'node_modules', 'dist']);

/** ¿Este archivo del repositorio se publica? Lista de lo permitido: lo demás no sale. */
export function sePublica(ruta) {
  const partes = ruta.split('/');
  if (partes.some((p) => p.startsWith('.'))) return false;            // .github, .impeccable, .nojekyll…
  if (partes.some((p) => CARPETAS_FUERA.has(p))) return false;
  const nombre = partes[partes.length - 1];
  if (partes.length === 1 && (nombre === 'robots.txt' || nombre === '_headers' || nombre === '_redirects')) return true;
  if (partes[0] === 'lib') return !/\.(mjs|md|sh|ps1)$/i.test(nombre);  // librerías de terceros, con su licencia
  const ext = nombre.includes('.') ? nombre.split('.').pop().toLowerCase() : '';
  if (ext === 'xlsx') return partes[0] === 'plantillas';             // plantillas que descarga el cliente
  return EXTENSIONES.has(ext);
}

const git = (cwd, args, opts = {}) => execFileSync('git', args, { cwd, maxBuffer: 256 * 1024 * 1024, ...opts });
const gitTexto = (cwd, args) => git(cwd, args, { encoding: 'utf8' }).trim();

/** «panel-v12» → 12; otra cosa → null. */
export function numeroDeEtiqueta(etiqueta) {
  const m = String(etiqueta).match(/^panel-v(\d+)$/);
  return m ? Number(m[1]) : null;
}

/** La etiqueta de produccion.txt en un commit (por defecto HEAD). */
export function etiquetaEnProduccion(repo, commit = 'HEAD') {
  const t = gitTexto(repo, ['show', `${commit}:produccion.txt`]).split(/\r?\n/)[0].trim();
  if (numeroDeEtiqueta(t) === null) throw new Error(`produccion.txt dice «${t}», que no es una etiqueta panel-vN`);
  return t;
}

export function existeEtiqueta(repo, etiqueta) {
  try { gitTexto(repo, ['rev-parse', '--verify', '--quiet', `refs/tags/${etiqueta}^{commit}`]); return true; } catch { return false; }
}

function archivosDe(repo, commit) {
  return gitTexto(repo, ['ls-tree', '-r', '-z', '--name-only', commit]).split('\0').filter(Boolean);
}

/**
 * Monta la web en «salida» (se vacía antes). Devuelve [{ ruta, sha256, bytes }] ordenado.
 * raíz: la etiqueta (sin staging/); staging/: el commit «desde» (HEAD).
 */
export function montar(repo, { etiqueta, salida, desde = 'HEAD', fecha = new Date().toISOString(), publicadas = [] }) {
  if (!existeEtiqueta(repo, etiqueta)) throw new Error(`La etiqueta ${etiqueta} no existe: no se publica nada`);
  const commitRaiz = gitTexto(repo, ['rev-parse', `refs/tags/${etiqueta}^{commit}`]);
  const commitStaging = gitTexto(repo, ['rev-parse', `${desde}^{commit}`]);
  fs.rmSync(salida, { recursive: true, force: true });
  fs.mkdirSync(salida, { recursive: true });
  const escribir = (ruta, datos) => {
    const destino = path.join(salida, ...ruta.split('/'));
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.writeFileSync(destino, datos);
  };
  const copiar = (commit, ruta) => escribir(ruta, git(repo, ['show', `${commit}:${ruta}`]));
  const deLaRaiz = new Set();
  for (const r of archivosDe(repo, commitRaiz)) if (!r.startsWith('staging/') && sePublica(r)) { copiar(commitRaiz, r); deLaRaiz.add(r); }
  for (const r of archivosDe(repo, commitStaging)) {
    if (!sePublica(r)) continue;
    if (r.startsWith('staging/')) copiar(commitStaging, r);
    // staging usa /lib/ y /plantillas/ de la raíz: lo nuevo de main (con otro nombre, versionado)
    // se añade para que staging no se rompa; lo que ya tiene la etiqueta nunca se pisa.
    else if (/^(lib|plantillas)\//.test(r) && !deLaRaiz.has(r)) copiar(commitStaging, r);
  }
  const json = (o) => JSON.stringify(o, null, 2) + '\n';
  escribir('version.json', json({ proyecto: PROYECTO, version: numeroDeEtiqueta(etiqueta), etiqueta, commit: commitRaiz, fecha }));
  const todas = [...new Set([...publicadas, etiqueta])].filter((e) => numeroDeEtiqueta(e) !== null).sort((a, b) => numeroDeEtiqueta(a) - numeroDeEtiqueta(b));
  escribir('publicadas.json', json({ proyecto: PROYECTO, publicadas: todas }));
  escribir('staging/version.json', json({ proyecto: PROYECTO, entorno: 'staging', commit: commitStaging, fecha }));
  return lista(salida);
}

/** Lista de archivos de una carpeta montada, con su huella. */
export function lista(dir) {
  const fuera = [];
  const andar = (d, pre) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const rel = pre ? `${pre}/${e.name}` : e.name;
      if (e.isDirectory()) andar(path.join(d, e.name), rel);
      else {
        const datos = fs.readFileSync(path.join(d, e.name));
        fuera.push({ ruta: rel, sha256: crypto.createHash('sha256').update(datos).digest('hex'), bytes: datos.length });
      }
    }
  };
  andar(dir, '');
  return fuera.sort((a, b) => (a.ruta < b.ruta ? -1 : 1));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const valor = (n, def) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] ? args[i + 1] : def; };
  const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  try {
    const etiqueta = valor('--etiqueta', null) || etiquetaEnProduccion(repo);
    const salida = path.resolve(valor('--salida', path.join(repo, 'dist')));
    const publicadas = (valor('--publicadas', '') || '').split(',').map((s) => s.trim()).filter(Boolean);
    const archivos = montar(repo, { etiqueta, salida, publicadas });
    if (args.includes('--lista')) for (const a of archivos) console.log(`${a.sha256}  ${a.ruta}`);
    console.log(`Montado ${etiqueta} + staging de HEAD en ${salida}: ${archivos.length} archivos.`);
  } catch (e) {
    console.error(`MAL  ${e.message}`);
    process.exit(1);
  }
}
