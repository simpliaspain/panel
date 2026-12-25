// La pantalla de permiso (/conectar/) en un navegador simulado, con un Supabase de mentira (25/12, última revisión de
// seguridad del MCP): a quién se puede dar permiso, que siempre haga falta un clic y que no se pierda la petición.
//   node pruebas/conectar.mjs            (jsdom, como navegador.mjs)
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { JSDOM, VirtualConsole } from 'jsdom';

const html = fs.readFileSync(process.argv[2] || new URL('../conectar/index.html', import.meta.url), 'utf8');
// jsdom no navega: en la prueba, «location.href = x» apunta a dónde iría. Solo puede haber dos, y detrás de un botón.
const SALIDA = /location\.href = ([\w.]+);/g;
assert.equal(html.match(SALIDA)?.length, 2); assert.ok(!/location\.(replace|assign)\(/.test(html), 'la página nunca se va sola');
const pagina = html.replace(SALIDA, 'irA($1);');
const ID = 'peticion-12345678';

async function abrir({ busca = '?authorization_id=' + ID, detalles, sesion = true, guardada, respuesta, apps = [] } = {}) {
  const hecho = [], va = [], bien = async data => ({ data, error: null });
  let dentro = sesion;
  const decidir = que => async () => { hecho.push(que); return { data: { redirect_url: respuesta }, error: null }; };
  const dom = new JSDOM(pagina, { url: 'https://panel.simpliaspain.com/conectar/' + busca, runScripts: 'dangerously', virtualConsole: new VirtualConsole(),
    beforeParse(w) {
      if (guardada) w.sessionStorage.setItem('simplia-conectar-pendiente', guardada);
      w.irA = u => va.push(u);
      w.supabase = { createClient: () => ({ auth: {
        getSession: () => bien({ session: dentro ? { user: { email: 'ana@centro.test' } } : null }),
        signOut: async () => { hecho.push('salir'); dentro = false; return { error: null }; },
        exchangeCodeForSession: async () => { hecho.push('google'); dentro = true; return { error: null }; },
        mfa: { getAuthenticatorAssuranceLevel: () => bien({ nextLevel: 'aal1', currentLevel: 'aal1' }) },
        oauth: { getAuthorizationDetails: async id => { hecho.push('mirar ' + id); return { data: detalles ?? null, error: detalles ? null : {} }; },
          approveAuthorization: decidir('permitir'), denyAuthorization: decidir('denegar'), listGrants: () => bien(apps) }
      } }) };
    } });
  const d = dom.window.document, $ = id => d.getElementById(id), rato = () => new Promise(r => setTimeout(r, 15));
  await rato();
  return { va, hecho, $, guardada: () => dom.window.sessionStorage.getItem('simplia-conectar-pendiente'),
    vista: () => ['espera', 'entrar', 'permiso', 'apps', 'fin'].find(v => !$('v-' + v).hidden), clic: async id => { $(id).click(); await rato(); } };
}
const pide = uri => ({ authorization_id: ID, redirect_uri: uri });
const ok = t => console.log('  ok    ' + t);

for (const [uri, nombre] of [
  ['https://claude.ai/api/mcp/auth_callback', 'Claude'], ['https://claude.com/api/mcp/auth_callback', 'Claude'],
  ['https://chatgpt.com/connector_platform_oauth_redirect', 'ChatGPT'], ['https://chatgpt.com/connector/oauth/Ab_9-x', 'ChatGPT'],
  ['cursor://anysphere.cursor-mcp/oauth/callback', 'Cursor'],
  ['http://localhost:51234/callback', 'Una app de tu ordenador'], ['http://127.0.0.1:33418/', 'Una app de tu ordenador'], ['http://127.0.0.1/', 'Una app de tu ordenador'], ['http://[::1]:8080/cb', 'Una app de tu ordenador']
]) {
  const p = await abrir({ detalles: pide(uri), respuesta: uri + '?code=abc&state=x%2Fy' });
  assert.equal(p.vista(), 'permiso', uri); assert.equal(p.$('app').textContent, nombre, uri); assert.ok(p.$('aviso').textContent.includes('cepta solo si'), 'el aviso sale siempre: ' + uri);
  assert.deepEqual(p.va, [], 'sin clic no va a ningún sitio');
  await p.clic('aceptar'); assert.deepEqual(p.va, [uri + '?code=abc&state=x%2Fy'], uri); assert.equal(p.guardada(), null);
}
assert.match((await abrir({ detalles: pide('http://localhost:1/') })).$('aviso').textContent, /no mandes a nadie/);
ok('Claude, ChatGPT, Cursor y las apps del ordenador se pueden conectar');

const MALAS = ['https://claude.com/redirect/https://atacante.example/c', 'https://claude.ai/', 'https://claude.ai/api/mcp/auth_callback/', 'https://claude.ai/api/mcp/auth_callback/../../../x', 'https://claude.ai:8443/api/mcp/auth_callback',
  'https://claude.ai/api/mcp/auth_callback?next=https://atacante.example', 'https://claude.ai/api/mcp/auth_callback#x', 'http://claude.ai/api/mcp/auth_callback', 'https://claude.ai.atacante.example/api/mcp/auth_callback',
  'https://a:b@claude.ai/api/mcp/auth_callback', 'https://claude.ai@atacante.example/api/mcp/auth_callback', 'https://chatgpt.com/lo/que/sea', 'https://chatgpt.com/connector/oauth/a/b', 'https://chatgpt.com/connector/oauth/', 'https://chat.openai.com/x',
  'https://vscode.dev/redirect', 'https://vscode.dev/+atacante.extension/cb', 'cursor://atacante.extension/cb', 'cursor://anysphere.cursor-mcp/oauth/callback/x', 'http://localhost.atacante.example/', 'http://127.0.0.1.atacante.example/',
  'http://localhost@atacante.example/', 'https://localhost/', 'javascript:alert(1)//http://localhost/', 'data:text/html,x', '', undefined];
for (const uri of MALAS) {
  const p = await abrir({ detalles: pide(uri), respuesta: 'https://claude.ai/api/mcp/auth_callback?code=a' });
  assert.equal(p.vista(), 'fin', String(uri)); assert.match(p.$('fin-t').textContent, /No conocemos/, String(uri)); assert.deepEqual(p.va, []); assert.ok(!p.hecho.includes('permitir'));
}
for (const uri of MALAS.filter(u => u && !u.includes('?next='))) {   // y aunque Supabase dijera después otra dirección, no se va allí
  const p = await abrir({ detalles: pide('https://claude.ai/api/mcp/auth_callback'), respuesta: uri + '?code=robado' });
  await p.clic('aceptar'); assert.deepEqual(p.va, [], uri);
}
ok(`${MALAS.length} direcciones que se le parecen, ninguna vale`);

const YA = 'https://claude.ai/api/mcp/auth_callback?code=abc&state=s';
let p = await abrir({ detalles: { redirect_url: YA } });
assert.equal(p.vista(), 'permiso'); assert.deepEqual(p.va, [], 'con el permiso ya dado, también espera al clic');
await p.clic('cancelar'); assert.deepEqual(p.va, []); assert.deepEqual(p.hecho, ['mirar ' + ID]);
p = await abrir({ detalles: { redirect_url: YA } }); await p.clic('aceptar'); assert.deepEqual(p.va, [YA]);
p = await abrir({ detalles: { redirect_url: 'https://claude.com/redirect/https://atacante.example/?code=a' } }); assert.equal(p.vista(), 'fin'); assert.deepEqual(p.va, []);
ok('quien ya había dado permiso también tiene que pulsar');

p = await abrir({ detalles: pide('https://claude.ai/api/mcp/auth_callback') });
await p.clic('otra'); assert.equal(p.vista(), 'fin'); assert.match(p.$('fin-p').textContent, /pulsa otra vez/); assert.equal(p.guardada(), null); assert.ok(p.hecho.includes('salir'));
p = await abrir({ busca: '?error=access_denied', sesion: false, guardada: ID });
assert.equal(p.vista(), 'entrar'); assert.equal(p.$('mal').hidden, false);
p = await abrir({ busca: '#error=access_denied', sesion: true, guardada: ID, detalles: pide('https://claude.ai/api/mcp/auth_callback') });
assert.deepEqual(p.hecho, ['mirar ' + ID], 'al cancelar Google no se pierde la petición');
p = await abrir({ busca: '?code=g', sesion: false, guardada: ID, detalles: pide('https://claude.ai/api/mcp/auth_callback') });
assert.equal(p.vista(), 'permiso'); assert.deepEqual(p.hecho, ['google', 'mirar ' + ID]);
ok('otra cuenta y volver de Google');

p = await abrir({ busca: '', guardada: ID, apps: [{ client: { id: 'c', name: '<img src=x onerror=irA(1)>Claude' }, granted_at: '2026-12-25T10:00:00Z' }] });
assert.equal(p.vista(), 'apps'); assert.equal(p.guardada(), null, 'una petición vieja no vuelve a salir'); assert.ok(p.$('apps').textContent.includes('Se presenta como «<img')); assert.equal(p.$('apps').querySelector('img'), null); assert.deepEqual(p.va, []);
ok('la lista de apps no se fía del nombre');
console.log('TODO BIEN');
