// Genera /demo/index.html a partir del panel de producción (../index.html).
// Uso, desde la carpeta del repositorio:
//   node demo/construir.mjs           → demo/index.html (a partir del panel de producción)
//   node demo/construir.mjs staging   → staging/demo/ (a partir de staging/index.html, con las pantallas de
//                                       los planes: demo/planes/demo-planes.js). La demo de producción no se toca.
// El panel es el mismo; solo cambia de dónde salen los datos (demo-datos.js).
import fs from 'fs';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const esStaging = process.argv.includes('staging');
const origen = path.join(aqui, '..', esStaging ? 'staging/index.html' : 'index.html');
const destino = esStaging ? path.join(aqui, '..', 'staging', 'demo') : aqui;
let h = fs.readFileSync(origen, 'utf8');
const cambios = [
  // Supabase → los datos inventados.
  // (desde el 30/11 el panel la carga de /lib con <script src>; antes, import de esm.sh: valen las dos)
  [/import \{ createClient \} from 'https:\/\/esm\.sh\/@supabase\/supabase-js@[^']+';|const \{ createClient \} = window\.supabase;.*/,
   "const { createClient } = window.__DEMO;   // demo: sin servidor (demo-datos.js)"],
  // demo-datos.js antes que el panel: los módulos se ejecutan después.
  [/<script type="module">/, '<script src="demo-datos.js"></script>\n<script type="module">'],
  [/<title>[^<]*<\/title>/, '<title>SimpliaSpain · Panel (demo)</title>'],
  [/const VERSION = '[^']*';/, "const VERSION = 'demo · " + new Date().toISOString().slice(0, 10) + "';"],
  // Correo e Idealista: como en el panel real, con el buzón inventado de demo-datos.js.
  [/const CO_EMPRESAS_CON_ACCESO = \[[^\]]*\];/, "const CO_EMPRESAS_CON_ACCESO = ['demo'];"],
  [/const CO_EMPRESAS_EN_PRUEBAS = \[[^\]]*\];/, "const CO_EMPRESAS_EN_PRUEBAS = ['demo'];"],
  // Quien escribe: nunca el logo de su dominio (un dominio inventado podría
  // existir y sacar el de otra empresa); a algunas personas, un retrato de
  // prueba (demo-datos.js, cara).
  [/function crCaraUrl\(p\)\{/, "function crCaraUrl(p){\n  { const u = window.__DEMO.cara(p); return u ? { url:u, g:true } : { url:'' }; }   // demo"],
  // Sin «Salir»: en la demo no hay cuenta ni inicio de sesión.
  [/\s*<button class="salir" id="salir">Salir<\/button>/, ''],
  [/\$\('#salir'\)\.addEventListener\(/, "$('#salir')?.addEventListener("],
];
// La librería de Supabase de /lib no hace falta en la demo.
h = h.replace(/<script src="\/lib\/supabase-js-[^"]+"[^>]*><\/script>\r?\n?/, '');
if (esStaging) cambios.push(
  // El botón «Avisar de un fallo» se queda: en esta demo la función es de mentira y no manda nada.
  [/if \(window\.__DEMO\) \$\('#fallo'\)\?\.remove\(\);/, '/* demo de staging: «Avisar de un fallo» se queda y no manda nada (demo-planes.js) */']);
for (const [re, por] of cambios) {
  if (!re.test(h)) { console.error('No encuentro en index.html:', re); process.exit(1); }
  h = h.replace(re, por);
}
// Sin datos de clientes reales: el panel lleva dentro una maqueta antigua
// (no se ve en la demo) con los centros, correos y carpetas de un cliente.
// Se cambian por los de «Coworking Demo»; en el código, el nombre corto
// del cliente pasa a 'ejemplo' en todas partes, así que se comporta igual.
const limpiar = [
  ['oficinasya-es.correoseguro.dinaserver.com', 'mail.coworkingdemo.es'],
  ['oficinasya.es', 'coworkingdemo.es'],
  ['reservas.simpliaspain.com/oficinasya/velazquez', 'reservas.simpliaspain.com/demo/visita-castellana'],
  ['reservas.simpliaspain.com/oficinasya/capitan-haya', 'reservas.simpliaspain.com/demo/visita-chamberi'],
  ['reservas.simpliaspain.com/oficinasya/serrano', 'reservas.simpliaspain.com/demo/visita-tablas'],
  ['reservas.simpliaspain.com/oficinasya/la-florida', 'reservas.simpliaspain.com/demo/visita-mendez'],
  ['reservas.simpliaspain.com/oficinasya', 'reservas.simpliaspain.com/demo'],
  ["'oficinasya'", "'ejemplo'"], [/\boficinasya:/g, 'ejemplo:'],
  ['Oficinas YA!', 'Coworking Demo'], ['Oficinas YA', 'Coworking Demo'], ['OficinasYA', 'Coworking Demo'],
  [/https:\/\/drive\.google\.com\/drive\/folders\/[A-Za-z0-9_-]+/g, 'https://coworkingdemo.es/fotos'],
  ['IBC Ortega y Gasset', 'Retiro'], ['La Florida (Pozuelo)', 'Arganzuela'],
  ['IBC Velázquez', 'Castellana 120'], ['IBC Capitán Haya', 'Chamberí'], ['IBC Serrano', 'Las Tablas'], ['IBC Colbrand', 'Méndez Álvaro'],
  ['La Florida', 'Arganzuela'], ['Pozuelo', 'Madrid'], ['Capitán Haya', 'Chamberí'], ['Velázquez', 'Castellana'], ['Serrano', 'Las Tablas'],
  ["'Manoteras'", "'Hortaleza'"], ["'Sanse'", "'Alcobendas'"], ['roberto@coworkingdemo.es', 'andrea@coworkingdemo.es'], ["nombre:'Roberto'", "nombre:'Andrea'"], ['Roberto le respondió', 'Andrea le respondió'],
  ['[[VISITA:gasset]]', '[[VISITA:castellana]]'],
  ['dinaserv1ce', 'mailnub3'], ['dinahosting', 'mailnube'], ['Dinahosting', 'MailNube'],
  ['que manda Laura', 'que manda el asistente'], ['que usa Laura', 'que usa el asistente'], ['marcas de Laura', 'marcas del asistente']
];
for (const [de, a] of limpiar) h = typeof de === 'string' ? h.split(de).join(a) : h.replace(de, a);
{
  const queda = h.match(/oficinas ?ya|IBC [A-ZÁÉÍÓÚ]|dinahosting|drive\.google\.com\/drive\/folders/i);
  if (queda) { console.error('Quedan datos de un cliente real:', queda[0]); process.exit(1); }
}
if (!/<meta name="robots" content="noindex/.test(h)) h = h.replace('<head>', '<head>\n<meta name="robots" content="noindex, nofollow">');
// Ninguna dirección del servidor de verdad puede quedar en uso.
if (/esm\.sh\/@supabase|\/lib\/supabase-js|window\.supabase;/.test(h)) { console.error('Sigue cargando Supabase'); process.exit(1); }
fs.mkdirSync(destino, { recursive: true });
fs.writeFileSync(path.join(destino, 'index.html'), h);
if (esStaging) {
  // demo-datos.js de la demo de staging = el de siempre + las pantallas de los planes (demo/planes/demo-planes.js)
  // + cinco enganches en el cliente de Supabase de mentira. El de la demo de producción no cambia.
  let d = fs.readFileSync(path.join(aqui, 'demo-datos.js'), 'utf8');
  const planes = fs.readFileSync(path.join(aqui, 'planes', 'demo-planes.js'), 'utf8');
  const poner = (re, por) => { if (!re.test(d)) { console.error('No encuentro en demo-datos.js:', re); process.exit(1); } d = d.replace(re, () => por); };
  const antes = (re, por) => { if (!re.test(d)) { console.error('No encuentro en demo-datos.js:', re); process.exit(1); } d = d.replace(re, m => por + m); };
  antes(/\/\* -+ 10\. El cliente de Supabase de mentira -+ \*\//, planes + '\n  ');
  poner(/getSession: async \(\) => \(\{ data: \{ session: SESION \}, error: null \}\),/, 'getSession: async () => ({ data: { session: demoSesion() }, error: null }),');
  poner(/getUser: async \(\) => \(\{ data: \{ user: SESION\.user \}, error: null \}\),/, 'getUser: async () => ({ data: { user: demoSesion()?.user || null }, error: null }),');
  poner(/signInWithPassword: async \(\) => \(\{ data/, 'signInWithOAuth: demoGoogle,\n        signInWithPassword: async () => (demoEntrar(), { data');
  poner(/rpc: async \(fn, args\) => \{ await espera\(fn\); return respuesta\(fn, args\); \},/, 'rpc: async (fn, args) => { await espera(fn); return respuesta(fn, args); },\n      functions: { invoke: demoInvocar },');
  antes(/if \(\/\\\/correo\\\/envio\$\/\.test\(u\.pathname\)\) \{/, "if (/\\/correo\\/probar$/.test(u.pathname)) return json({ ok: true });\n    ");
  fs.writeFileSync(path.join(destino, 'demo-datos.js'), d);
  // 18/12: con su huella en la dirección, para que el navegador no siga con el de antes (se guarda hasta 4 h)
  const v = crypto.createHash('sha1').update(d).digest('hex').slice(0, 10);
  fs.writeFileSync(path.join(destino, 'index.html'), h.replace('<script src="demo-datos.js">', `<script src="demo-datos.js?v=${v}">`));
} else {
  // 21/12: también en la de producción, demo-datos.js con su huella, para que el navegador no siga con el de antes.
  const v = crypto.createHash('sha1').update(fs.readFileSync(path.join(aqui, 'demo-datos.js'))).digest('hex').slice(0, 10);
  fs.writeFileSync(path.join(destino, 'index.html'), h.replace('<script src="demo-datos.js">', `<script src="demo-datos.js?v=${v}">`));
}
console.log((esStaging ? 'staging/demo/' : 'demo/') + 'index.html generado desde', path.relative(process.cwd(), origen), '·', Math.round(h.length / 1024), 'KB');
