// El enlace corto del correo en frío (?de=<empresa>) deja escrita la web en la página de alta. node pruebas/enlace-corto.mjs [carpeta]
import fs from 'node:fs';
import assert from 'node:assert';
const html = fs.readFileSync(new URL('../' + (process.argv[2] || 'staging/') + 'empezar/index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const trozo = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i > 0 && j > i, 'no encuentro ' + a); return html.slice(i, j); };
const codigo = trozo('const DE_ENLACE', 'const NOMBRE_ELEGIDO') + trozo('const WEB_VALE', 'function verCuenta') + trozo('async function webDelEnlace', 'function arrancarSinSesion');
async function caso(search, { guardada, respuesta, antes } = {}) {
  const alm = guardada ? { 'simplia-alta-web': JSON.stringify(guardada) } : {}, oyentes = {}, campo = { value: '' }, llamadas = [];
  const nodo = (id) => ({ get value() { return campo.value; }, set value(v) { campo.value = v; }, addEventListener: (e, f) => { oyentes[id + ':' + e] = f; } });
  const localStorage = { getItem: (k) => alm[k] ?? null, setItem: (k, v) => { alm[k] = v; } };
  const rpc = async (fn, a) => { llamadas.push([fn, a.p_slug]); antes?.(oyentes, campo); return respuesta ?? { ok: false, error: 'red' }; };
  await new Function('location', 'localStorage', '$', 'rpc', codigo + '\nreturn webDelEnlace();')({ search }, localStorage, nodo, rpc);
  return { campo: campo.value, guardado: JSON.parse(alm['simplia-alta-web'] || 'null'), llamadas };
}
let n = 0; const bien = (c, t) => { assert.ok(c, t); n++; console.log('OK  ' + t); };
const zity = { ok: true, web: 'https://www.zity.test/' };
let r = await caso('?plan=free&de=Zity', { respuesta: zity });
bien(r.campo === 'www.zity.test' && r.guardado.web === 'www.zity.test' && !r.guardado.ok && r.llamadas[0].join() === 'mt_alta_venta,zity', 'pone la web de la empresa, sin darla por confirmada');
r = await caso('?plan=free'); bien(!r.llamadas.length && r.campo === '', 'sin enlace corto no pregunta nada');
r = await caso('?de=a%20b<c'); bien(!r.llamadas.length, 'un nombre raro ni se consulta');
r = await caso('?de=zity'); bien(r.campo === '' && !r.guardado, 'si la base falla, el campo sale vacío como siempre');
r = await caso('?de=zity', { respuesta: { ok: true, web: 'javascript:alert(1)' } }); bien(r.campo === '' && !r.guardado, 'algo que no es una web no se escribe');
r = await caso('?de=zity', { respuesta: zity, guardada: { web: 'mia.test', ok: true, t: Date.now() } }); bien(!r.llamadas.length && r.guardado.web === 'mia.test', 'la que ya confirmó manda');
r = await caso('?de=zity', { respuesta: zity, antes: (o, c) => { c.value = 'otra'; o['web0:input'](); } }); bien(r.campo === 'otra' && !r.guardado, 'lo que esté escribiendo no se pisa');
r = await caso('?de=zity', { respuesta: zity, antes: (o) => o['bSinWeb:click']() }); bien(r.campo === '' && !r.guardado, 'si dice que no tiene web, se respeta');
console.log(n + ' bien');
