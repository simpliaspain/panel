// La sesión con la librería de verdad (lib/supabase-js-2.117.3.js) y una red de mentira: mala cobertura,
// renovación colgada y la vuelta de Google (22/12, revisión).
//   node pruebas/sesion.mjs staging/index.html
import fs from 'node:fs';
const html = fs.readFileSync(process.argv[2] || 'staging/index.html', 'utf8').replace(/\r\n/g, '\n');
const src = fs.readFileSync('lib/supabase-js-2.117.3.js', 'utf8');
const mod = { exports: {} };
const lib = new Function('module', 'exports', src + ';return typeof supabase !== "undefined" ? supabase : module.exports')(mod, mod.exports);
let OK = 0, MAL = 0;
const comprobar = (t, a, b) => { const si = JSON.stringify(a) === JSON.stringify(b); si ? OK++ : MAL++; console.log(si ? '  ok    ' + t : `  FALLO ${t}\n        esperaba ${JSON.stringify(b)} obtuvo ${JSON.stringify(a)}`); };
const trozo = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); if (i < 0 || j < 0) throw new Error('No encuentro ' + a); return html.slice(i, j); };
const RED = trozo('const haySesionGuardada', 'const supabase = createClient(');
const VUELTA = trozo("const CLAVE_VUELTA = ", "\n\n/* 22/12 (revisión): abrir el panel sin cobertura");
const espera = ms => new Promise(r => setTimeout(r, ms));
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const ahora = () => Math.floor(Date.now() / 1000);
const sesion = (dt, sub = 'yo') => ({ access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, exp: ahora() + dt, role: 'authenticated' })}.c2ln`, refresh_token: 'r-' + sub, expires_at: ahora() + dt, expires_in: 3600, token_type: 'bearer', user: { id: sub, email: sub + '@x.es' } });

function almacen(){
  const m = {};
  const s = { getItem: k => k in m ? m[k] : null, setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } };
  return new Proxy(s, { ownKeys: () => Object.keys(m), getOwnPropertyDescriptor: (_, k) => k in m ? { enumerable: true, configurable: true, value: m[k] } : undefined });
}
// El mismo código del panel, con su red. tope: el de 12 s, más corto para no esperar.
function montar(guardada, tope = 150){
  const red = { modo: 'bien', llamadas: [] }, ALM = almacen(); if (guardada) ALM.setItem('ses', JSON.stringify(guardada));
  const fetchDe = async (u, o = {}) => {
    const dir = String(u), a = new Headers(o.headers).get('Authorization') || '';
    red.llamadas.push([dir.replace(/^.*\.co/, ''), a === 'Bearer PUB' ? 'desconocido' : a ? 'yo' : 'nadie', o.body]);
    if (red.modo === 'cuelga') return new Promise((_, no) => o.signal?.addEventListener('abort', () => no(new DOMException('cortado', 'AbortError'))));
    if (red.modo === 'corte') throw new TypeError('Load failed');
    const cu = dir.includes('/token') ? sesion(3600, dir.includes('pkce') ? 'google' : 'yo') : dir.includes('/user') ? { id: 'google' } : {};
    return new Response(JSON.stringify(cu), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const crea = (u, k, o = {}) => lib.createClient(u, k, { ...o, global: { fetch: fetchDe, ...o.global } });
  const supa = new Function('createClient', 'ALMACEN_SESION', 'CLAVE_SESION', 'KEY', 'fetch', 'addEventListener',
    RED.replace('12000', String(tope)) + `;const supabase = createClient('https://x.supabase.co', KEY, { auth: { persistSession: true, autoRefreshToken: false, detectSessionInUrl: false, storageKey: CLAVE_SESION, storage: ALMACEN_SESION }, global: { fetch: pedirRed } }); return { supabase, sesOlvidarFallo };`)(crea, ALM, 'ses', 'PUB', fetchDe, () => {});
  return { red, ALM, crea, ...supa };
}
const rest = r => r.llamadas.filter(l => l[0].startsWith('/rest/'));

console.log('\nCobertura mala con la sesión caducada');
await Promise.all([(async () => {
  const p = montar(sesion(-10)); p.red.modo = 'corte';
  const r = await p.supabase.rpc('mt_guardar_ajustes');
  comprobar('sin cobertura: la petición no sale como un desconocido', rest(p.red).length, 0);
  comprobar('y cuenta como «sin conexión», no como «sin permiso»', /Failed to fetch/.test(r.error?.message || ''), true);
  comprobar('la sesión sigue guardada', !!p.ALM.getItem('ses'), true);
  p.red.modo = 'bien'; p.sesOlvidarFallo();   // lo que hace al volver la conexión
  await p.supabase.rpc('mt_mi_config');
  comprobar('vuelve la conexión: sale enseguida y con su sesión', rest(p.red).map(l => l[1]), ['yo']);
})(), (async () => {
  const p = montar(sesion(-10)); p.red.modo = 'cuelga'; const t = Date.now();
  const r = await Promise.race([p.supabase.rpc('mt_panel_push_probar'), espera(30000).then(() => null)]);
  comprobar('renovación colgada: contesta (antes, nunca)', !!r?.error, true);
  comprobar('y tampoco sale sin sesión', rest(p.red).length, 0);
  console.log(`        (${Date.now() - t} ms)`);
})(), (async () => {
  const p = montar(null); p.red.modo = 'cuelga';
  const { error } = await p.supabase.auth.signInWithPassword({ email: 'a@b.es', password: 'x' });
  comprobar('entrar con la red colgada: error de conexión, no uno en inglés raro', /Failed to fetch/.test(error?.message || ''), true);
})(), (async () => {
  const p = montar(null); await p.supabase.rpc('algo_publico');
  comprobar('sin sesión guardada (la entrada), las peticiones salen como siempre', rest(p.red).map(l => l[1]), ['desconocido']);
})()]);

console.log('\nVuelta de Google');
async function vuelta({ pedida, dir }){
  const p = montar(null), u = new URL('https://panel.simpliaspain.com/staging/' + dir), LS = almacen(), err = { style: {}, textContent: '' };
  globalThis.localStorage = LS;
  const f = new Function('createClient', 'CLAVE_SESION', 'SUPA_URL', 'KEY', 'supabase', 'location', 'history', 'localStorage', '$', 'OP', 'Object',
    VUELTA + ';return { googleVuelta, vueltaCli };')((a, b, o) => p.crea(a, b, { ...o, auth: { ...o.auth, storage: LS } }), 'ses', 'https://x.supabase.co', 'PUB', p.supabase, u,
    { replaceState: (_, __, x) => { p.quedo = x; } }, LS, () => err, {}, Object);
  if (pedida) p.pide = (await f.vueltaCli().auth.signInWithOAuth({ provider: 'google', options: { redirectTo: 'https://panel.simpliaspain.com/staging/', skipBrowserRedirect: true } })).data.url;
  await f.googleVuelta();
  return { ...p, err, LS, dentro: JSON.parse(p.ALM.getItem('ses') || 'null')?.user?.id || null, canjes: p.red.llamadas.filter(l => l[0].includes('pkce')).length };
}
const s = sesion(3600, 'atacante');
let v = await vuelta({ dir: `#access_token=${s.access_token}&refresh_token=${s.refresh_token}&expires_in=3600&token_type=bearer` });
comprobar('un enlace con la sesión de otro no mete en su cuenta', [v.dentro, v.red.llamadas.length], [null, 0]);
comprobar('y se quita de la dirección', v.quedo, '/staging/');
v = await vuelta({ dir: '?code=robado' });
comprobar('un código que este navegador no ha pedido, tampoco', [v.dentro, v.canjes], [null, 0]);
v = await vuelta({ dir: '?code=bueno&utm_source=x', pedida: true });
comprobar('el que sí ha pedido entra', [v.dentro, v.canjes, v.quedo], ['google', 1, '/staging/?utm_source=x']);
comprobar('pide el código (PKCE), no la sesión en la dirección', /code_challenge=/.test(v.pide), true);
comprobar('y no deja restos', Object.keys(v.LS).length, 0);
v = await vuelta({ dir: '#error=access_denied&error_description=Signups+not+allowed', pedida: true });
comprobar('una cuenta sin acceso: lo dice', /no tiene acceso/.test(v.err.textContent), true);

console.log(`\n  ${OK} comprobaciones pasadas, ${MAL} fallos\n`);
process.exit(MAL ? 1 : 0);
