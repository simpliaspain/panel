// Genera /demo/index.html a partir del panel de producción (../index.html).
// Uso, desde la carpeta del repositorio:
//   node demo/construir.mjs           → demo/index.html (a partir del panel de producción) y las copias para
//                                       posibles clientes de CLIENTES, más abajo (21/12): la misma demo en
//                                       /<carpeta>/ y con su nombre abajo, en vez de «Coworking Demo».
//   node demo/construir.mjs staging  → staging/demo/ (a partir de staging/index.html, con las pantallas de
//                                       los planes: demo/planes/demo-planes.js). La demo de producción no se toca.
// El panel es el mismo; solo cambia de dónde salen los datos (demo-datos.js).
import fs from 'fs';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
// Demos para posibles clientes: carpeta (la dirección, panel.simpliaspain.com/<carpeta>/) → nombre de abajo.
// Para añadir una: una línea aquí y `node demo/construir.mjs`. Para quitarla: la línea y su carpeta.
const CLIENTES = {
  grupococo: 'Grupo Coco',
};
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
  poner(/functions: \{ invoke: async \(fn, o\) => fn === 'enviar-whatsapp' \? enviarWa\(o\.body\) : \{[^\n]*\},/, 'functions: { invoke: (fn, o) => fn === \'enviar-whatsapp\' ? enviarWa(o.body) : demoInvocar(fn, o) },');
  antes(/if \(\/\\\/correo\\\/envio\$\/\.test\(u\.pathname\)\) \{/, "if (/\\/correo\\/probar$/.test(u.pathname)) return json({ ok: true });\n    ");
  fs.writeFileSync(path.join(destino, 'demo-datos.js'), d);
  // 18/12: con su huella en la dirección, para que el navegador no siga con el de antes (se guarda hasta 4 h)
  const v = crypto.createHash('sha1').update(d).digest('hex').slice(0, 10);
  fs.writeFileSync(path.join(destino, 'index.html'), h.replace('<script src="demo-datos.js">', `<script src="demo-datos.js?v=${v}">`));
} else {
  // 21/12: también en la de producción, demo-datos.js con su huella, para que el navegador no siga con el de antes.
  const datos = fs.readFileSync(path.join(aqui, 'demo-datos.js'), 'utf8');
  const v = crypto.createHash('sha1').update(datos).digest('hex').slice(0, 10);
  fs.writeFileSync(path.join(destino, 'index.html'), h.replace('<script src="demo-datos.js">', `<script src="demo-datos.js?v=${v}">`));
  // 21/12: copias para posibles clientes (CLIENTES, arriba). Es la demo de siempre; solo cambian la dirección
  // (/<carpeta>/) y el nombre de la empresa (abajo en el menú). Las conversaciones, el correo y los datos siguen
  // siendo los de «Coworking Demo». La lista va aquí y no en un .json porque los .mjs no se publican.
  const clientes = CLIENTES;
  const raiz = path.join(aqui, '..');
  const ocupadas = new Set(fs.readdirSync(raiz, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name));
  const nombreViejo = /mt_mi_config: \(\) => \[\{ slug: SLUG, nombre: EMPRESA,/;
  if (!nombreViejo.test(datos)) { console.error('No encuentro en demo-datos.js:', nombreViejo); process.exit(1); }
  for (const [carpeta, nombre] of Object.entries(clientes)) {
    if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(carpeta)) { console.error('Carpeta no válida en CLIENTES:', carpeta); process.exit(1); }
    // Nunca encima de una carpeta del panel (demo, staging, lib…): solo de una copia hecha aquí (lleva demo-datos.js).
    // `demo` también lleva demo-datos.js, pero es el original del que salen las copias.
    if (carpeta === path.basename(aqui) || (ocupadas.has(carpeta) && !fs.existsSync(path.join(raiz, carpeta, 'demo-datos.js')))) {
      console.error('La carpeta ya es del panel:', carpeta); process.exit(1);
    }
    if (typeof nombre !== 'string' || !nombre.trim()) { console.error('Falta el nombre de', carpeta); process.exit(1); }
    const d = datos.replace(nombreViejo, () => `mt_mi_config: () => [{ slug: SLUG, nombre: ${JSON.stringify(nombre.trim())},`);
    const vc = crypto.createHash('sha1').update(d).digest('hex').slice(0, 10);
    fs.mkdirSync(path.join(raiz, carpeta), { recursive: true });
    fs.writeFileSync(path.join(raiz, carpeta, 'demo-datos.js'), d);
    fs.writeFileSync(path.join(raiz, carpeta, 'index.html'), h.replace('<script src="demo-datos.js">', `<script src="demo-datos.js?v=${vc}">`));
    console.log(`${carpeta}/ generada (demo con el nombre «${nombre.trim()}»)`);
  }
  // Una copia que ya no está en la lista seguiría publicada y sin rehacerse: se avisa para borrar su carpeta.
  for (const c of ocupadas) {
    if (c !== path.basename(aqui) && !(c in clientes) && fs.existsSync(path.join(raiz, c, 'demo-datos.js'))) {
      console.warn(`AVISO: ${c}/ es una copia de la demo que ya no está en CLIENTES: bórrala (git rm -r ${c}) o vuelve a ponerla.`);
    }
  }
}
console.log((esStaging ? 'staging/demo/' : 'demo/') + 'index.html generado desde', path.relative(process.cwd(), origen), '·', Math.round(h.length / 1024), 'KB');
