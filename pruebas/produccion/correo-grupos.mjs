// Correo: cada correo con su respuesta (11/12). Datos inventados.
//   node pruebas/correo-grupos.mjs [staging/index.html]
import fs from 'node:fs';
import assert from 'node:assert';
const s = fs.readFileSync(process.argv[2] || 'staging/index.html', 'utf8').replace(/\r\n/g, '\n');
const trozo = (de, a) => { const i = s.indexOf(de), j = s.indexOf(a, i); assert.ok(i >= 0 && j > i, 'no encuentro: ' + de); return s.slice(i, j); };
const codigo = trozo('const crCorreosDe =', 'const crVistaReal =') + trozo('const crPrimero =', '\n') + '\n' + trozo('const crDominio =', '\n')
  + '\nconst CR_FUERA = ["archivados","papelera"]; const crMano = h => h.mano || "";\nconst CO = {}; return { CO, crJuntarSueltos, crMensajes };';
const { CO, crJuntarSueltos, crMensajes } = new Function(codigo)();
const rec = (id, de, fecha, mas = {}) => ({ id, sentido: 'recibido', de, fecha, ...mas });
const env = (id, para, fecha) => ({ id, sentido: 'enviado', de: 'Nosotros <hola@centro.es>', para, fecha });
const hilo = (id, tipo, subtipo, mensajes, mas = {}) => ({ id, buzon: 'hola@centro.es', tipo, subtipo, mensajes, ...mas });
CO.real = { hilos: [
  hilo('ana', 'comercial', 'sala', [rec('a1', 'Ana <ana@x.es>', '2026-12-01T10:00Z')]),
  hilo('ana2', 'comercial', 'sala', [rec('a2', 'Ana <ana@x.es>', '2026-12-05T10:00Z')]),
  hilo('portal', 'comercial', 'puesto', [rec('p1', 'Portal <hola@portal.com>', '2026-12-02T10:00Z', { texto: 'Enrique · enrique@y.com · 600' })]),
  hilo('factura', 'no_comercial', 'proveedor', [rec('f1', 'Luz <luz@z.es>', '2026-12-01T10:00Z')]),
  hilo('tirado', 'comercial', 'sala', [rec('t1', 'Teo <teo@x.es>', '2026-12-01T10:00Z')], { mano: 'papelera' }),
  hilo('s-ana', 'no_comercial', 'saliente', [env('e1', 'Ana <ANA@x.es>', '2026-12-06T10:00Z')]),
  hilo('s-ana-antes', 'no_comercial', 'saliente', [env('e0', 'ana@x.es', '2026-11-20T10:00Z')]),
  hilo('s-enrique', 'no_comercial', 'saliente', [env('e2', 'enrique@y.com', '2026-12-03T10:00Z')]),
  hilo('s-luz', 'no_comercial', 'saliente', [env('e3', 'luz@z.es', '2026-12-03T10:00Z')]),
  hilo('s-teo', 'no_comercial', 'saliente', [env('e4', 'teo@x.es', '2026-12-03T10:00Z')]),
  hilo('s-casa', 'no_comercial', 'saliente', [env('e5', 'hola@centro.es', '2026-12-07T10:00Z')]) ] };
const en = () => Object.fromEntries(CO.real.hilos.filter(h => h._en).map(h => [h.id, h._en]));
crJuntarSueltos(); crJuntarSueltos();   // dos veces: no se repite nada
assert.deepEqual(en(), { 's-ana': 'ana2', 's-enrique': 'portal' });
assert.deepEqual(crMensajes(CO.real.hilos[1]).map(m => m.id), ['a2', 'e1']);
assert.deepEqual(crMensajes(CO.real.hilos[0]).map(m => m.id), ['a1']);
assert.equal(CO.real.hilos[1].mensajes.length, 1, 'lo del servidor no cambia');
// El refresco trae la conversación de nuevo: se vuelve a juntar.
CO.real.hilos[1] = hilo('ana2', 'comercial', 'sala', [rec('a2', 'Ana <ana@x.es>', '2026-12-05T10:00Z'), rec('a3', 'Ana <ana@x.es>', '2026-12-08T10:00Z')]);
crJuntarSueltos();
assert.deepEqual(crMensajes(CO.real.hilos[1]).map(m => m.id), ['a2', 'e1', 'a3']);
console.log('OK  correo-grupos: cada respuesta con su correo');
