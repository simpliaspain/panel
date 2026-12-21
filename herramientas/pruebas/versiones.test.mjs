// Pruebas de herramientas/montar.mjs y herramientas/version.mjs (14/12/2026).
//   node --test herramientas/pruebas/versiones.test.mjs
// Cada prueba monta un repositorio de juguete con su «GitHub» (un repositorio bare local).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { sePublica, montar, numeroDeEtiqueta } from '../montar.mjs';
import { decidirRaiz, hacenFaltaPruebas, publicar, volver, historial, anterior, siguienteNumero, leerMensaje } from '../version.mjs';

const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8' }).trim();

function repoDeJuguete() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'panel-'));
  const origen = path.join(base, 'origen.git');
  const repo = path.join(base, 'repo');
  git(base, 'init', '-q', '--bare', '-b', 'main', origen);
  git(base, 'init', '-q', '-b', 'main', repo);
  git(repo, 'config', 'user.name', 'Prueba'); git(repo, 'config', 'user.email', 'prueba@ejemplo.invalid');
  git(repo, 'config', 'core.autocrlf', 'false');
  git(repo, 'remote', 'add', 'origin', origen);
  const archivos = {
    'index.html': 'raiz v1', '404.html': 'raiz v1', 'maestro.html': 'maestro', 'robots.txt': 'User-agent: *',
    'staging/index.html': 'staging 1', 'staging/vista/index.html': 'vista',
    'lib/a.js': 'lib', 'lib/a-LICENSE': 'licencia', 'demo/index.html': 'demo', 'demo/construir.mjs': 'x', 'demo/LEEME.md': 'x',
    'plantillas/clientes.xlsx': 'xlsx', 'pruebas/socios-prueba.xlsx': 'x', 'pruebas/navegador.mjs': 'x',
    '.github/workflows/w.yml': 'x', '.impeccable/a.json': '{}', '.nojekyll': '', CNAME: 'panel.ejemplo.invalid',
    'comprobar.mjs': 'x', 'poner-clave.mjs': 'x', 'produccion.txt': 'panel-v1\n',
  };
  for (const [f, t] of Object.entries(archivos)) {
    fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true });
    fs.writeFileSync(path.join(repo, f), t);
  }
  git(repo, 'add', '-A'); git(repo, 'commit', '-q', '-m', 'inicio');
  git(repo, 'tag', '-a', 'panel-v1', '-m', 'Panel 1');
  git(repo, 'push', '-q', 'origin', 'main', '--tags');
  return { base, repo, origen };
}
const escribir = (repo, f, t) => { fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); fs.writeFileSync(path.join(repo, f), t); };
const commit = (repo, msg) => { git(repo, 'add', '-A'); git(repo, 'commit', '-q', '-m', msg); git(repo, 'push', '-q', 'origin', 'main'); };
const leer = (d, f) => fs.readFileSync(path.join(d, f), 'utf8');
const sin = { comprobar: false };

test('sePublica: solo lo que necesita el navegador', () => {
  for (const f of ['index.html', '404.html', 'maestro.html', 'robots.txt', 'staging/index.html', 'lib/a.js', 'lib/supabase-js-LICENSE',
    'demo/index.html', 'demo/demo-datos.js', 'empezar/index.html', 'plantillas/clientes.xlsx', 'demotecnica/favicon.svg', 'a/b.png']) {
    assert.equal(sePublica(f), true, f);
  }
  for (const f of ['pruebas/socios-prueba.xlsx', 'pruebas/navegador.mjs', '.github/workflows/pruebas.yml', '.impeccable/x.json', '.nojekyll',
    '.gitattributes', 'CNAME', 'comprobar.mjs', 'demo/construir.mjs', 'demo/LEEME.md', 'VERSIONES.md', 'produccion.txt',
    'herramientas/montar.mjs', 'staging/pruebas/x.js', 'otra.xlsx', 'staging/notas.txt', 'dist/index.html']) {
    assert.equal(sePublica(f), false, f);
  }
});

test('montar: la raíz sale de la etiqueta y staging de main; version.json', () => {
  const { base, repo } = repoDeJuguete();
  escribir(repo, 'index.html', 'raiz candidata'); escribir(repo, 'staging/index.html', 'staging 2'); commit(repo, 'candidata');
  const dist = path.join(base, 'dist');
  const lista = montar(repo, { etiqueta: 'panel-v1', salida: dist, fecha: '2026-12-14T00:00:00Z' });
  assert.equal(leer(dist, 'index.html'), 'raiz v1', 'lo de main sin publicar no sale');
  assert.equal(leer(dist, 'staging/index.html'), 'staging 2', 'staging, de main');
  for (const f of ['pruebas', '.github', 'CNAME', '.nojekyll', 'comprobar.mjs', 'demo/construir.mjs', 'produccion.txt']) {
    assert.equal(fs.existsSync(path.join(dist, f)), false, f);
  }
  const v = JSON.parse(leer(dist, 'version.json'));
  assert.equal(v.etiqueta, 'panel-v1'); assert.equal(v.version, 1); assert.equal(v.commit, git(repo, 'rev-parse', 'panel-v1^{commit}'));
  assert.equal(JSON.parse(leer(dist, 'staging/version.json')).commit, git(repo, 'rev-parse', 'HEAD'));
  assert.ok(lista.every((a) => /^[0-9a-f]{64}$/.test(a.sha256)));
  assert.throws(() => montar(repo, { etiqueta: 'panel-v9', salida: dist }), /no existe/);
});

test('publicar: nueva etiqueta, produccion.txt, VERSIONES.md y todo subido a la vez', () => {
  const { repo, origen } = repoDeJuguete();
  assert.throws(() => publicar(repo, 'Nada que publicar', sin), /no hay nada que publicar/);
  escribir(repo, 'staging/index.html', 'solo staging'); commit(repo, 'staging');
  assert.throws(() => publicar(repo, 'Solo staging', sin), /no hay nada que publicar/, 'un cambio de staging no es versión');
  escribir(repo, 'index.html', 'raiz v2'); commit(repo, 'candidata');
  assert.throws(() => publicar(repo, '', sin), /Falta/);
  const r = publicar(repo, 'Botón nuevo en Leads', sin);
  assert.equal(r.etiqueta, 'panel-v2');
  assert.equal(leer(repo, 'produccion.txt'), 'panel-v2\n');
  assert.match(leer(repo, 'VERSIONES.md'), /## Panel 2 · \d\d\/\d\d\/\d{4}\nBotón nuevo en Leads/);
  assert.equal(git(origen, 'rev-parse', 'refs/tags/panel-v2^{commit}'), git(repo, 'rev-parse', 'HEAD'), 'la etiqueta llega a GitHub');
  assert.equal(git(origen, 'rev-parse', 'main'), git(repo, 'rev-parse', 'HEAD'));
  assert.equal(siguienteNumero(repo), 3);
});

test('volver: a la anterior, a una concreta, y nunca a lo que no existe', () => {
  const { repo, origen } = repoDeJuguete();
  assert.throws(() => volver(repo), /No se sabe qué versiones/, 'sin saber cuáles estuvieron publicadas, hay que decir a cuál');
  assert.throws(() => volver(repo, null, { publicadas: new Set(['panel-v1']) }), /No hay ninguna versión publicada antes/);
  escribir(repo, 'index.html', 'raiz v2'); commit(repo, 'c2'); publicar(repo, 'Versión dos', sin);
  escribir(repo, 'index.html', 'raiz v3'); commit(repo, 'c3'); publicar(repo, 'Versión tres', sin);
  const publicadas = new Set(['panel-v1', 'panel-v2', 'panel-v3']);
  assert.equal(anterior(repo, publicadas), 'panel-v2');
  assert.equal(anterior(repo, new Set(['panel-v1', 'panel-v3'])), 'panel-v1', 'se salta la que se quedó frenada');
  const r = volver(repo, null, { motivo: 'Falla el alta', publicadas });
  assert.deepEqual(r, { etiqueta: 'panel-v2', desde: 'panel-v3' });
  assert.equal(git(origen, 'show', 'main:produccion.txt'), 'panel-v2');
  assert.match(leer(repo, 'VERSIONES.md'), /## Vuelta a Panel 2 \(desde Panel 3\) · .*\nFalla el alta/);
  assert.deepEqual(historial(repo), ['panel-v1', 'panel-v2', 'panel-v3', 'panel-v2']);
  assert.equal(anterior(repo, publicadas), 'panel-v3', 'después de volver, «volver» deshace la vuelta');
  volver(repo, 'panel-v1');
  assert.equal(leer(repo, 'produccion.txt'), 'panel-v1\n');
  assert.throws(() => volver(repo, 'panel-v1'), /ya es la que está/);
  assert.throws(() => volver(repo, 'panel-v7'), /no existe/);
  assert.throws(() => volver(repo, 'v2'), /no es una etiqueta/);
});

test('publicar y volver paran con cambios sin commit o con main distinto de GitHub', () => {
  const { base, repo, origen } = repoDeJuguete();
  escribir(repo, 'index.html', 'raiz v2'); commit(repo, 'c2');
  escribir(repo, 'index.html', 'a medias');
  assert.throws(() => publicar(repo, 'Con cambios sin commit', sin), /cambios sin commit/);
  git(repo, 'checkout', '--', 'index.html');
  const otro = path.join(base, 'otro');
  git(base, 'clone', '-q', origen, otro);
  git(otro, 'config', 'user.name', 'Otra'); git(otro, 'config', 'user.email', 'otra@ejemplo.invalid');
  escribir(otro, 'staging/index.html', 'de otra sesión'); commit(otro, 'otra sesión');
  assert.throws(() => publicar(repo, 'Sin bajar lo último', sin), /no está igual que en GitHub/);
  assert.throws(() => volver(repo, 'panel-v1'), /no está igual que en GitHub/);
});

test('si GitHub no acepta la subida, no queda nada a medias', () => {
  const { repo, origen } = repoDeJuguete();
  escribir(repo, 'index.html', 'raiz v2'); commit(repo, 'c2');
  const antes = git(repo, 'rev-parse', 'HEAD');
  fs.writeFileSync(path.join(origen, 'hooks', 'pre-receive'), '#!/bin/sh\necho rechazado >&2\nexit 1\n', { mode: 0o755 });
  assert.throws(() => publicar(repo, 'Rechazada por GitHub', sin), /no se ha cambiado nada/);
  assert.equal(git(repo, 'rev-parse', 'HEAD'), antes);
  assert.equal(git(repo, 'tag', '--list', 'panel-v2'), '');
  assert.equal(leer(repo, 'produccion.txt'), 'panel-v1\n');
  assert.equal(fs.existsSync(path.join(repo, 'VERSIONES.md')), false);
  assert.equal(git(repo, 'status', '--porcelain'), '');
});

test('decidirRaiz: volver solo sin freno a lo que de verdad estuvo publicado', () => {
  assert.equal(hacenFaltaPruebas(true), false);
  assert.equal(hacenFaltaPruebas(false), true);
  const d = (o) => { const r = decidirRaiz(o); return [r.raiz, r.rojo]; };
  assert.deepEqual(d({ etiqueta: 'panel-v2', viva: 'panel-v2', yaEstuvo: true }), ['panel-v2', false]);
  assert.deepEqual(d({ etiqueta: 'panel-v3', viva: 'panel-v2', vivaIntacta: true, pruebas: 'ok' }), ['panel-v3', false]);
  assert.deepEqual(d({ etiqueta: 'panel-v3', viva: 'panel-v2', vivaIntacta: true, pruebas: 'mal' }), ['panel-v2', true], 'nueva en rojo: se queda la viva');
  assert.deepEqual(d({ etiqueta: 'panel-v1', viva: 'panel-v2', yaEstuvo: true, pruebas: 'no' }), ['panel-v1', false], 'volver nunca se frena');
  assert.deepEqual(d({ etiqueta: 'panel-v3', viva: 'panel-v4', vivaIntacta: true, yaEstuvo: false, pruebas: 'mal' }), ['panel-v4', true],
    'una que se quedó frenada no pasa por ser «anterior»');
  assert.deepEqual(d({ etiqueta: 'panel-v2', viva: 'panel-v2', yaEstuvo: false, vivaIntacta: false, pruebas: 'mal' }), [null, true],
    'etiqueta movida: no se publica lo movido ni se rehace la viva');
  assert.deepEqual(d({ etiqueta: 'panel-v3', viva: 'panel-v2', vivaIntacta: false, pruebas: 'mal' }), [null, true]);
  assert.deepEqual(d({ etiqueta: 'panel-v3', viva: 'panel-v2', pruebas: 'mal', sinPruebas: true }), ['panel-v3', false]);
  assert.deepEqual(d({ etiqueta: 'panel-v1', viva: null, pruebas: 'ok' }), ['panel-v1', false]);
  assert.deepEqual(d({ etiqueta: 'panel-v1', viva: null, pruebas: 'mal' }), [null, true], 'sin viva no se publica nada roto');
  assert.equal(numeroDeEtiqueta('panel-v12'), 12);
  assert.equal(numeroDeEtiqueta('v12'), null);
  const c = 'a'.repeat(40);
  assert.deepEqual(leerMensaje(`panel-v3 @${c} + staging de main`), { etiqueta: 'panel-v3', commit: c });
  assert.equal(leerMensaje('panel-v1 + staging (prueba)'), null);
});

test('publicar para si siguen las pruebas de la versión anterior (pruebas/produccion/)', () => {
  const { repo } = repoDeJuguete();
  escribir(repo, 'pruebas/produccion/navegador.mjs', 'x'); escribir(repo, 'index.html', 'raiz v2'); commit(repo, 'c2');
  assert.throws(() => publicar(repo, 'Con las pruebas viejas', sin), /pruebas\/produccion/);
});

test('publicar deja pruebas/produccion/ si el panel de la raíz no cambia (solo la demo)', () => {
  const { repo } = repoDeJuguete();
  escribir(repo, 'pruebas/produccion/navegador.mjs', 'x'); escribir(repo, 'demo/index.html', 'demo nueva'); commit(repo, 'c2');
  assert.equal(publicar(repo, 'Solo la demo', sin).etiqueta, 'panel-v2');
});

test('montar: staging no se rompe con una librería nueva; publicadas.json', () => {
  const { base, repo } = repoDeJuguete();
  escribir(repo, 'lib/b-2.0.js', 'nueva'); escribir(repo, 'lib/a.js', 'cambiada en main'); commit(repo, 'lib nueva');
  const dist = path.join(base, 'dist');
  montar(repo, { etiqueta: 'panel-v1', salida: dist, publicadas: ['panel-v1', 'basura'] });
  assert.equal(leer(dist, 'lib/b-2.0.js'), 'nueva', 'lo nuevo de lib/ llega para staging');
  assert.equal(leer(dist, 'lib/a.js'), 'lib', 'lo que tiene la etiqueta no se pisa');
  assert.deepEqual(JSON.parse(leer(dist, 'publicadas.json')).publicadas, ['panel-v1']);
});
