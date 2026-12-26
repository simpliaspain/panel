// Correo: descargar los adjuntos que no son imagen (21/12, SQL 608). Datos inventados, sin red.
//   node pruebas/correo-adjuntos.mjs [staging/index.html]
import fs from 'node:fs';
import assert from 'node:assert';
const s = fs.readFileSync(process.argv[2] || 'staging/index.html', 'utf8').replace(/\r\n/g, '\n');
const trozo = (de, a) => { const i = s.indexOf(de), j = s.indexOf(a, i); assert.ok(i >= 0 && j > i, 'no encuentro: ' + de); return s.slice(i, j); };
const pieza = (n) => trozo(`/* >>> COMPARTIDO ${n} `, `/* <<< COMPARTIDO ${n} */`);
const codigo = pieza('adjuntos') + trozo('const crEsImagen =', 'const crImagenesDe =') + trozo('const CR_ADJ_MAX =', 'async function crCargarAdjuntos(){') + trozo('const CR_FOTO_TIPO =', 'function crCerrarVisor(){') + `
return { crBajarFoto, crFotoVisor, CR_FOTO_TIPO, crAdjOtros, crAdjParaZip, crTamano, crAdjuntosMsg, crBajarAdjunto, crBajarTodos, crTraerAdjunto, crVerPdf };`;

// Lo mínimo de alrededor: el panel, la sesión, n8n (simulado), los avisos y «Guardar como».
const puestos = [];   // lo que se añade a la página
const avisos = [], guardados = [], pedidos = [], nombresDe = [];   // nombresDe: con qué nombre se guarda cada archivo
let respuesta = () => ({ ok: true, status: 200, arrayBuffer: async () => new TextEncoder().encode('%PDF-prueba').buffer });
let pregunta = true;
const entorno = {
  CO: { real: { hilos: [] } }, window: { URL: { createObjectURL: (b) => { guardados.push(b); return 'blob:x'; }, revokeObjectURL() {} } },
  document: { createElement: () => ({ click() { nombresDe.push(this.download); }, remove() {}, setAttribute() {}, addEventListener() {}, focus() {}, querySelector: () => ({ focus() {} }) }), body: { append: (e) => puestos.push(e) }, addEventListener() {}, getElementById: () => null },
  navigator: { pdfViewerEnabled: true }, matchMedia: () => ({ matches: false }), addEventListener() {}, removeEventListener() {},
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'tok' } } }) } },
  N8N_ADJUNTO: 'https://n8n.example/webhook/mt/correo/adjunto',
  fetchN8n: async (url, op, ms) => { pedidos.push({ url, auth: op.headers.Authorization, ms }); return respuesta(); },
  coAviso: (t) => avisos.push(t), crPreguntar: async () => pregunta, esc: (x) => String(x).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`),
  crIco: (n) => `<i ${n}>`, CR_ADJ: new Map(), CR_HTML: new Map(),
  setTimeout: () => 0, Blob, TextEncoder, Uint8Array, DataView, ArrayBuffer,
};
const nombres = Object.keys(entorno);
const crImagenesDe = 'const crImagenesDe = m => (m.adjuntos || []).map((a, i) => ({ ...a, i })).filter(a => crEsImagen(a) && Number(a.bytes || 0) >= 12000);\n';
const P = new Function(...nombres, crImagenesDe + codigo)(...Object.values(entorno));

const m = { id: 'm1', asunto: 'Propuesta', adjuntos: [
  { nombre: 'foto.jpg', tipo: 'image/jpeg', bytes: 200000 },
  { nombre: 'Presupuesto 2027.pdf', tipo: 'application/pdf', bytes: 900000 },
  { nombre: 'factura.pdf.exe', tipo: 'application/octet-stream', bytes: 5000 },
  { nombre: 'enorme.zip', tipo: 'application/zip', bytes: 20 * 1024 * 1024 },
  { nombre: 'firma.png', tipo: 'image/png', bytes: 900, en_linea: true } ] };
entorno.CO.real.hilos.push({ id: 'h1', mensajes: [m] });

assert.deepEqual(P.crAdjOtros(m).map((a) => a.i), [1, 2, 3], 'los que no son imagen, con su número de adjunto');
assert.deepEqual(P.crAdjParaZip(m).map((a) => a.i), [0, 1], 'en el .zip: sin el peligroso ni el enorme, con la foto');
assert.equal(P.crTamano(900000), '642 KB'); assert.equal(P.crTamano(0), ''); assert.equal(P.crTamano(14 * 1048576), '10,2 MB');
const html = P.crAdjuntosMsg(m);
assert.ok(html.includes('data-cr="adj-bajar" data-id="m1" data-n="1"') && html.includes('Presupuesto 2027.pdf'), 'un botón por adjunto');
assert.ok(/cr-adjb peligro[^>]*data-n="2"/.test(html), 'el peligroso, marcado');
assert.ok(html.includes('data-cr="adj-zip"'), 'con dos o más, «Descargar todos (.zip)»');
assert.ok(!html.includes('<script'), 'sin HTML del nombre');
const malo = P.crAdjuntosMsg({ id: 'x', adjuntos: [{ nombre: '<img src=x onerror=1> A&B".pdf', tipo: 'application/pdf' }] });
assert.ok(!malo.includes('<img') && malo.includes('A&#38;B'), 'el nombre va limpio y escapado');
console.log('OK  la lista: botones, peligrosos marcados, .zip y nombres escapados');

// Un botón con su nombre y su tamaño, para ver «Descargando…» y que vuelve a lo de antes.
const boton = () => { const n = { textContent: 'Presupuesto 2027.pdf' }, t = { textContent: '642 KB' }, at = {};
  return { n, t, at, isConnected: true, dataset: {}, disabled: false, getAttribute: (k) => at[k] ?? null, setAttribute: (k, v) => { at[k] = v; },
    querySelector: (q) => (q === '.cr-adjt' ? t : q === '.cr-adjn' ? n : null) }; };
const el = boton();
let durante = '';
const antes = respuesta; respuesta = () => { durante = el.t.textContent + '|' + el.at['aria-busy']; return antes(); };
await P.crBajarAdjunto('m1', 1, el);
respuesta = antes;
assert.equal(durante, 'Descargando…|true', 'mientras baja, «Descargando…» en el tamaño');
assert.equal(el.t.textContent + '|' + el.n.textContent + '|' + el.at['aria-busy'], '642 KB|Presupuesto 2027.pdf|false', 'y luego vuelve como estaba');
assert.equal(pedidos.at(-1).url, 'https://n8n.example/webhook/mt/correo/adjunto?m=m1&n=1&d=1'); assert.equal(pedidos.at(-1).auth, 'Bearer tok');
assert.equal(guardados.length, 1); assert.equal(guardados[0].type, 'application/octet-stream'); assert.equal(nombresDe.at(-1), 'Presupuesto 2027.pdf');
console.log('OK  descargar: pide &d=1 con la sesión y lo guarda como archivo (application/octet-stream)');

pregunta = false; await P.crBajarAdjunto('m1', 2, el);
assert.equal(pedidos.length, 1, 'el peligroso, si dice que no, no se pide');
pregunta = true; await P.crBajarAdjunto('m1', 2, el);
assert.equal(pedidos.length, 2, 'si dice que sí, se baja');
await P.crBajarAdjunto('m1', 3, el);
assert.equal(pedidos.length, 2); assert.match(avisos.at(-1), /demasiado grande.*buzón/);
console.log('OK  el peligroso pregunta antes; el de más de 10 MB dice que se abra desde el buzón sin pedirlo');

respuesta = () => ({ ok: false, status: 502, json: async () => ({ error: 'El correo ya no está en el buzón.' }) });
await P.crBajarAdjunto('m1', 1, el);
assert.match(avisos.at(-1), /Presupuesto 2027\.pdf.*ya no está en el buzón/);
respuesta = () => ({ ok: false, status: 404, json: async () => ({}) });
await P.crBajarAdjunto('m1', 1, el);
assert.match(avisos.at(-1), /ya no está o no tienes acceso/);
respuesta = () => { throw new Error('Failed to fetch'); };
await P.crBajarAdjunto('m1', 1, el);
assert.match(avisos.at(-1), /No hay conexión/);
console.log('OK  si falla, se dice por qué (buzón, acceso o conexión)');

let vez = 0; guardados.length = 0;
respuesta = () => (++vez === 1 ? { ok: false, status: 502, json: async () => ({ error: 'Se cortó.' }) } : { ok: true, status: 200, arrayBuffer: async () => new TextEncoder().encode('hola').buffer });
await P.crBajarTodos('m1', el);
assert.equal(guardados.length, 1); assert.equal(guardados[0].type, 'application/zip');
assert.match(avisos.at(-1), /^No van en el \.zip: «factura\.pdf\.exe» \(descárgalo aparte\); «enorme\.zip» \(más de 10 MB\); «/);
console.log('OK  .zip: dice también lo que se queda fuera (peligroso, más de 10 MB)');
await P.crBajarAdjunto('m9', 0, el); assert.match(avisos.at(-1), /ha cambiado/);
const muchos = { id: 'm2', asunto: 'x', adjuntos: Array.from({ length: 45 }, (_, i) => ({ nombre: `f${i}.pdf`, tipo: 'application/pdf', bytes: 1000 })) };
entorno.CO.real.hilos.push({ id: 'h2', mensajes: [muchos] });
const n0 = pedidos.length; await P.crBajarAdjunto('m2', 42, el);
assert.equal(pedidos.length, n0); assert.match(avisos.at(-1), /demasiados adjuntos/);
const grandes = { id: 'm3', asunto: 'x', adjuntos: Array.from({ length: 6 }, (_, i) => ({ nombre: `g${i}.pdf`, tipo: 'application/pdf', bytes: 13 * 1024 * 1024 })) };
entorno.CO.real.hilos.push({ id: 'h3', mensajes: [grandes] });
const n1 = pedidos.length; await P.crBajarTodos('m3', boton());
assert.equal(pedidos.length - n1, 5, 'el .zip para antes de 50 MB (13 MB del buzón son ~9,5 MB de archivo)'); assert.match(avisos.at(-1), /g5\.pdf» \(el \.zip pasaría de 50 MB/);
console.log('OK  correo que cambió, más de 40 adjuntos y .zip de más de 50 MB: se avisa y no se pide');
console.log('OK  .zip: lo que se pudo bajar, y avisa de lo que no');
console.log('OK  correo-adjuntos');
// 23/12: cada archivo se guarda con su nombre (sin nombre, uno según su tipo) y la foto en grande se puede descargar.
respuesta = () => ({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(3) });
entorno.CO.real.hilos.push({ id: 'h9', mensajes: [{ id: 'm8', asunto: 'x', adjuntos: [{ nombre: null, tipo: 'text/calendar', bytes: 100 }, { nombre: 'adjunto_1', tipo: 'message/rfc822', bytes: 100 }, { nombre: 'Año (1).pdf', tipo: 'application/pdf', bytes: 100 }] }] });
for (const [n, sale] of [[0, 'invitación.ics'], [1, 'correo.eml'], [2, 'Año (1).pdf']]){ await P.crBajarAdjunto('m8', n, boton()); assert.equal(nombresDe.at(-1), sale); }
P.crBajarFoto(P.crFotoVisor({ src: 'blob:1', alt: 'Imagen del correo', dataset: { nombre: 'Salón año 2026.jpg' } })); assert.equal(nombresDe.at(-1), 'Salón año 2026.jpg');
P.CR_FOTO_TIPO.set('blob:2', 'image/png'); P.crBajarFoto(P.crFotoVisor({ src: 'blob:2', alt: 'Foto del despacho', dataset: {} })); assert.equal(nombresDe.at(-1), 'Foto del despacho.png');
console.log('OK  cada archivo y cada foto, con su nombre y su extensión');
const trampa = P.crAdjuntosMsg({ id: 'y', adjuntos: [{ nombre: 'foto.exe', tipo: 'image/png', bytes: 90000 }, { nombre: 'factura.exe*', tipo: 'application/pdf', bytes: 900 }] });
assert.ok(!trampa.includes('<figure') && (trampa.match(/cr-adjb peligro/g) || []).length === 2, 'un programa disfrazado de foto o de PDF va a la lista con su aviso');
console.log('OK  un programa disfrazado de foto o de PDF avisa');
// 26/12: «Ver» un PDF dentro del panel; lo que dice ser PDF y no lo es, se descarga y se avisa.
respuesta = () => ({ ok: true, status: 200, arrayBuffer: async () => new TextEncoder().encode('%PDF-1.7 prueba').buffer });
await P.crVerPdf('m8', 2, boton());
assert.equal(guardados.at(-1).type, 'application/pdf'); assert.equal(puestos.at(-1).id, 'crpdf'); assert.match(puestos.at(-1).innerHTML, /<iframe title="Año \(1\)\.pdf" src="blob:x">/);
respuesta = () => ({ ok: true, status: 200, arrayBuffer: async () => new TextEncoder().encode('<script>1</script>').buffer });
await P.crVerPdf('m8', 2, boton());
assert.equal(guardados.at(-1).type, 'application/octet-stream'); assert.notEqual(puestos.at(-1).id, 'crpdf'); assert.match(avisos.at(-1), /no se puede ver aquí: se ha descargado/);
console.log('OK  ver un PDF: dentro del panel; lo que no es un PDF se descarga y se dice');
