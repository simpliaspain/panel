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

async function abrir({ busca = '?authorization_id=' + ID, detalles, sesion = true, guardada, respuesta, apps = [], recuperar, local = {} } = {}) {
  const hecho = [], va = [], pedido = [], bien = async data => ({ data, error: null });
  let dentro = sesion, almacen;
  const decidir = que => async () => { hecho.push(que); return { data: { redirect_url: respuesta }, error: null }; };
  const dom = new JSDOM(pagina, { url: 'https://panel.simpliaspain.com/conectar/' + busca, runScripts: 'dangerously', virtualConsole: new VirtualConsole(),
    beforeParse(w) {
      for (const [k, v] of Object.entries(local)) w.localStorage.setItem(k, v);
      if (guardada) w.sessionStorage.setItem('simplia-conectar-pendiente', guardada);
      w.irA = u => va.push(u); w.AbortSignal.timeout ??= () => undefined;
      w.fetch = async (u, o) => { pedido.push([u, JSON.parse(o.body)]); return { ok: recuperar !== false, status: recuperar === false ? 500 : 200 }; };
      w.supabase = { createClient: (u, k, o) => (almacen = o.auth.storage, { auth: {
        getSession: () => bien({ session: dentro ? { user: { email: 'ana@centro.test' } } : null }),
        signInWithPassword: async c => { hecho.push('clave'); if (c.password !== 'buena') return { error: { message: 'Invalid login credentials' } }; w.localStorage.getItem('simplia-panel-recordar-produccion') === '0' && hecho.push('sin recordar'); dentro = true; return { error: null }; },
        signOut: async () => { hecho.push('salir'); dentro = false; return { error: null }; },
        exchangeCodeForSession: async () => { hecho.push('google'); dentro = true; return { error: null }; },
        mfa: { getAuthenticatorAssuranceLevel: () => bien({ nextLevel: 'aal1', currentLevel: 'aal1' }) },
        oauth: { getAuthorizationDetails: async id => { hecho.push('mirar ' + id); return { data: detalles ?? null, error: detalles ? null : {} }; },
          approveAuthorization: decidir('permitir'), denyAuthorization: decidir('denegar'), listGrants: () => bien(apps) }
      } }) };
    } });
  const d = dom.window.document, $ = id => d.getElementById(id), rato = () => new Promise(r => setTimeout(r, 15));
  await rato();
  return { va, hecho, pedido, $, almacen, w: dom.window, guardada: () => dom.window.sessionStorage.getItem('simplia-conectar-pendiente'),
    vista: () => ['espera', 'entrar', 'permiso', 'apps', 'fin'].find(v => !$('v-' + v).hidden), clic: async id => { $(id).click(); await rato(); } };
}
// Qué logos se ven en la tarjeta. El de la app sale por la dirección comprobada, nunca por el nombre que diga.
const logos = p => p.$('union').dataset.ver + (p.$('union').classList.contains('listo') ? ' listo' : '');
const alLado = p => p.$('lado').style.visibility !== 'hidden';   // los dos logos grandes, en el ordenador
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
  const suyo = { Claude: 'claude', ChatGPT: 'chatgpt' }[nombre] || ''; assert.equal(logos(p), suyo, 'logo de ' + uri); assert.equal(alLado(p), !!suyo, 'al lado: ' + uri);
  await p.clic('aceptar'); assert.deepEqual(p.va, [uri + '?code=abc&state=x%2Fy'], uri); assert.equal(p.guardada(), null); assert.equal(logos(p), suyo + ' listo');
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
  assert.equal(p.vista(), 'fin', String(uri)); assert.match(p.$('fin-t').textContent, /No conocemos/, String(uri)); assert.equal(logos(p), '', 'sin logo que dé confianza'); assert.equal(alLado(p), false); assert.deepEqual(p.va, []); assert.ok(!p.hecho.includes('permitir'));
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
assert.equal(logos(p), ''); assert.equal(p.$('apps').querySelector('svg'), null, 'ni le pone un logo por llamarse así');
p = await abrir({ detalles: { ...pide('http://localhost:1/'), client: { name: 'Claude', logo_uri: 'https://claude.ai/logo.png' } } }); assert.equal(logos(p), ''); assert.ok(!p.$('v-permiso').innerHTML.includes('logo.png'));
p = await abrir({ detalles: pide('https://claude.ai/api/mcp/auth_callback'), respuesta: 'https://claude.ai/api/mcp/auth_callback?error=access_denied' }); await p.clic('cancelar'); assert.equal(logos(p), '', 'si cancela, no parece conectado');
ok('la lista de apps no se fía del nombre, y los logos tampoco');
// Entrar: lo mismo que la entrada del panel.
p = await abrir({ sesion: false, detalles: pide('https://claude.ai/api/mcp/auth_callback') });
assert.equal(p.vista(), 'entrar'); assert.equal(logos(p), 'todos'); assert.equal(alLado(p), true); assert.equal(p.$('con-google').hidden, true, 'Google, cerrado como en el panel');
await p.clic('vercontra'); assert.equal(p.$('clave').type, 'text'); await p.clic('vercontra'); assert.equal(p.$('clave').type, 'password');
await p.clic('olvido'); assert.match(p.$('olvmsg').textContent, /Escribe arriba/); assert.deepEqual(p.pedido, []);
p.$('correo').value = 'ana@centro.test'; await p.clic('olvido');
assert.deepEqual(p.pedido, [['https://simpliaspain-n8n.mruvi8.easypanel.host/webhook/mt/panel/recuperar', { email: 'ana@centro.test', base: 'https://panel.simpliaspain.com/' }]]); assert.match(p.$('olvmsg').textContent, /Si ana@centro.test tiene acceso/);
assert.ok(html.match(/connect-src[^;]*/)[0].includes(new URL(p.pedido[0][0]).origin), 'la página deja llamar ahí');
const entrar = async clave => { p.$('clave').value = clave; p.$('f-entrar').querySelector('.btn').click(); await new Promise(r => setTimeout(r, 15)); };
await entrar('mala'); assert.equal(p.vista(), 'entrar'); assert.match(p.$('mal').textContent, /no son correctos/); assert.equal(p.$('mal').previousElementSibling.id, 'entrar-t', 'el error, debajo del título');
p.$('recordar').checked = false; await entrar('buena'); assert.equal(p.vista(), 'permiso'); assert.ok(p.hecho.includes('sin recordar')); assert.equal(p.$('mal').hidden, true); assert.deepEqual(p.va, []);
p = await abrir({ sesion: false, recuperar: false }); p.$('correo').value = 'ana@centro.test'; await p.clic('olvido'); assert.match(p.$('olvmsg').textContent, /No se ha podido pedir/);
// Sin «Mantener la sesión»: no queda la de quien entró antes, y la elección se respeta la próxima vez.
const S = 'simplia-panel-sesion-produccion', REC = 'simplia-panel-recordar-produccion';
p = await abrir({ sesion: false, local: { [S]: 'luis', [REC]: '0' } }); assert.equal(p.$('recordar').checked, false);
p.almacen.setItem(S, 'ana'); assert.equal(p.almacen.getItem(S), 'ana'); assert.equal(p.w.localStorage.getItem(S), null, 'no queda la sesión de Luis');
p.w.localStorage.setItem(REC, '1'); p.almacen.setItem(S, 'eva'); assert.equal(p.almacen.getItem(S), 'eva'); assert.equal(p.w.sessionStorage.getItem(S), null);
assert.equal((await abrir({ sesion: false })).$('recordar').checked, true);
ok('entrar, ver la contraseña, recordarla y recuperarla');
console.log('TODO BIEN');
