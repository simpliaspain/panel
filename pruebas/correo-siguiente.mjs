/* Correo: al quitar el correo abierto se abre el que venía detrás (22/12).
   Carga el panel entero en jsdom con correos INVENTADOS y hace lo que haría una persona: abrir, archivar, seguir.
     node pruebas/correo-siguiente.mjs [staging/index.html | index.html]
   Necesita jsdom, como navegador.mjs. */
import fs from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';

const INDEX = process.argv[2] || 'staging/index.html', BASE = 'https://panel.simpliaspain.com/' + (/staging/.test(INDEX) ? 'staging/' : '');
const fuente = fs.readFileSync(INDEX, 'utf8');
let OK = 0, MAL = 0;
const comprobar = (que, hay, quiero) => {
  if (JSON.stringify(hay) === JSON.stringify(quiero)){ OK++; console.log('  ok    ' + que); }
  else { MAL++; console.log(`  FALLO ${que}\n        esperaba ${JSON.stringify(quiero)}, hay ${JSON.stringify(hay)}`); }
};
const mal = e => { MAL++; console.log('  FALLO error sin capturar: ' + String(e?.stack || e).split('\n').slice(0, 2).join(' ')); };
process.on('unhandledRejection', mal); process.on('uncaughtException', mal);
const espera = ms => new Promise(r => setTimeout(r, ms));

/* Un servidor de mentira: guarda las carpetas y deja que la prueba lo haga fallar o que mueva «otra persona». */
function servidor(ids, { portal = false } = {}){
  const T = Date.now(), S = { mover: [], leer: [], carpetas: {}, leidos: {}, falla: false, nuevoEn: [], pausa: 0, extra: [], borrador: null };
  const hilo = (id, i) => ({ id, buzon: 'hola@centro.es', tipo: 'comercial', subtipo: 'sala', asunto: 'Asunto ' + id,
    primer_recibido_en: new Date(T - (i + 1) * 60000).toISOString(), ultimo_en: new Date(T - (i + 1) * 60000).toISOString(),
    borrador: S.borrador === id ? { id: 'b-' + id, estado: 'propuesto', texto: 'Hola', version: 1 } : null,
    mensajes: [{ id: 'm-' + id, sentido: 'recibido', fecha: new Date(T - (i + 1) * 60000).toISOString(), asunto: 'Asunto ' + id, texto: 'Texto de ' + id,
      ...(portal ? { de: 'idealista <noresponder@idealista.com>', reply_to: `p${id}@contacto.idealista.com` } : { de: `Persona ${id} <${id}@ejemplo.es>` }) }] });
  S.hilos = () => [...S.extra.map((id, i) => hilo(id, i - S.extra.length)), ...ids.map(hilo)];
  S.rpc = async (fn, a = {}) => {
    switch (fn){
      case 'mt_mi_config': return [{ slug: 'oficinasya', nombre: 'Centro de prueba', rol: 'admin', puede_escribir: true, ajustes: {} }];
      case 'mt_correo_panel_buzones': return { buzones: [{ buzon: 'hola@centro.es', activo: false }], puede_editar: true };
      case 'mt_correo_panel': return { hilos: S.hilos() };
      case 'mt_correo_marcas': return JSON.parse(JSON.stringify({ desde: new Date(0).toISOString(), leidos: S.leidos, carpetas: S.carpetas, ...(S.alBuzon ? { al_buzon: true } : {}) }));
      case 'mt_correo_marcar_leido': S.leer.push(...a.p_hilos); a.p_hilos.forEach(id => { S.leidos[id] = { leido: a.p_leido, en: new Date().toISOString() }; }); return { ok: true };
      case 'mt_correo_mover': {
        S.mover.push([a.p_hilos.join('+'), a.p_carpeta]);
        if (S.pausa) await espera(S.pausa);
        if (S.falla) throw { message: 'sin conexión' };
        const con = a.p_hilos.filter(id => S.nuevoEn.includes(id));
        a.p_hilos.filter(id => !con.includes(id)).forEach(id => { if (a.p_carpeta) S.carpetas[id] = { carpeta: a.p_carpeta, quien: 'yo', en: new Date().toISOString() }; else delete S.carpetas[id]; });
        return { ok: true, con_nuevo: con };
      }
      case 'mt_correo_faltan': case 'mt_correo_devueltos': return null;
    }
    return [];
  };
  return S;
}

async function entrar(S, { ancho = 1400, vista = 'correo' } = {}){
  const js = fuente.split('<script type="module">')[1].split('</script>')[0].replace(/^\s*import[^\n]*\n/gm, '').replace(/const supabase\s*=\s*createClient[^;]*;/, '');
  const dom = new JSDOM(fuente.replace(/<script type="module">[\s\S]*?<\/script>/, ''), { runScripts: 'outside-only', pretendToBeVisual: true, url: BASE, virtualConsole: new VirtualConsole() });
  const w = dom.window;
  Object.defineProperty(w, 'innerWidth', { value: ancho, configurable: true });
  w.matchMedia = q => { const mn = q.match(/min-width:\s*(\d+)/), mx = q.match(/max-width:\s*(\d+)/);
    return { matches: (mn || mx) ? (!mn || ancho >= +mn[1]) && (!mx || ancho <= +mx[1]) : false, media: q, addEventListener(){}, removeEventListener(){}, addListener(){}, removeListener(){} }; };
  w.scrollTo = () => {}; w.Element.prototype.scrollTo = function(){}; w.Element.prototype.scrollIntoView = function(){};
  w.CSS = w.CSS || {}; w.CSS.escape ||= s => String(s).replace(/[^\w-]/g, c => '\\' + c);
  w.setInterval = () => 0;   // los refrescos los provoca la prueba
  w.fetch = async () => ({ ok: false, status: 503, json: async () => ({}), text: async () => '' });
  const oyentes = {}, canal = { on: (_, f, fn) => { oyentes[f?.event] = fn; return canal; }, subscribe: () => canal };
  w.supabase = { createClient: () => w.supabase, functions: { invoke: async () => ({ data: null, error: null }) }, channel: () => canal, removeChannel(){}, realtime: { setAuth: async () => {} },
    auth: { getSession: async () => ({ data: { session: null }, error: null }), signOut: async () => ({ error: null }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe(){} } } }) },
    rpc: async (fn, a) => { try { return { data: await S.rpc(fn, a), error: null }; } catch (error) { return { data: null, error }; } } };
  w.eval(js + '\n;window.__x = s => eval(s);');
  const ev = s => w.__x(s), $ = s => w.document.querySelector(s);
  $('#login').style.display = 'none'; $('#app').style.display = 'block';
  await ev('arrancar()'); await espera(60);
  ev(`irA('${vista}')`); await espera(80);
  if (vista === 'correo'){ $('#cocuerpo .co-carp[data-id="todos"]')?.click(); await espera(20); }
  const p = { w, $, ev, señal: (que, m = {}) => oyentes[que]?.(m),
    lista: () => [...w.document.querySelectorAll('#cocuerpo .co-fila[data-id]')].map(f => f.dataset.id),
    abierto: () => $('#cocuerpo .co-lector')?.dataset.crmarcoDe || null,
    marcada: () => $('#cocuerpo .co-fila.on')?.dataset.id || null,
    foco: () => w.document.activeElement?.closest?.('.co-fila')?.dataset.id || null,
    fila: id => $(`#cocuerpo .co-fila[data-id="${id}"]`),
    abrir: async id => { p.fila(id).focus(); p.fila(id).click(); await espera(20); },
    boton: async que => { $(`#cocuerpo .co-lector [data-cr="${que}"]`).click(); await espera(30); },
    tecla: async (key, mas = {}) => { (w.document.activeElement || w.document.body).dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...mas })); await espera(30); },
    aviso: () => w.document.body.textContent };
  return p;
}
async function caso(nombre, fn){
  console.log('\n=== ' + nombre + ' ===');
  try { await fn(); } catch (e){ mal(e); }
}
const CINCO = ['a', 'b', 'c', 'd', 'e'];

await caso('Archivar el correo abierto', async () => {
  for (const [que, id, luego] of [['el primero', 'a', 'b'], ['uno del medio', 'c', 'd'], ['el último', 'e', 'd']]){
    const S = servidor(CINCO), p = await entrar(S);
    comprobar('salen los cinco', p.lista(), CINCO);
    await p.abrir(id); await p.boton('m-archivar');
    comprobar(`${que}: se abre el que toca`, [p.abierto(), p.marcada()], [luego, luego]);
    comprobar(`${que}: ya no está en la lista y se ha guardado`, [p.lista().includes(id), S.mover], [false, [[id, 'archivados']]]);
    p.w.close();
  }
  const S = servidor(['x']), p = await entrar(S);
  await p.abrir('x'); await p.boton('m-archivar');
  comprobar('el único: queda la lista vacía, sin nada abierto', [p.lista(), p.abierto(), /Elige un correo/.test(p.$('.co-lector').textContent)], [[], null, true]);
  p.w.close();
});

await caso('Correo nuevo al momento (señal «correo», SQL 640)', async () => {
  const S = servidor(CINCO), rpc = S.rpc; let miradas = 0, lenta = 0;
  S.rpc = async (fn, a) => { if (fn === 'mt_correo_panel' && a?.p_desde){ miradas++; if (lenta) await espera(lenta); } return rpc(fn, a); };
  const p = await entrar(S);
  await p.ev('rtConectar()'); await p.abrir('c'); miradas = 0;
  S.extra = ['n1']; p.señal('correo'); p.señal('correo'); p.señal('correo');
  await espera(900);
  comprobar('sale solo, sin esperar a los 30 s, y tres señales son una mirada', [p.lista()[0], miradas], ['n1', 1]);
  comprobar('el que se estaba leyendo sigue abierto', p.abierto(), 'c');
  lenta = 900; S.extra = ['n2', 'n1']; p.señal('correo'); await espera(700);
  S.extra = ['n3', 'n2', 'n1']; p.señal('correo'); lenta = 0; await espera(2200);
  comprobar('uno que llega mientras se está mirando no se queda sin salir', p.lista().slice(0, 3), ['n3', 'n2', 'n1']);
  p.w.close();
});

/* 23/12: al leer un correo baja el número de su carpeta, también en la ventana (móvil) y con un refresco a la vez. */
const num = p => p.$('#cocuerpo .co-carp[data-id="todos"] .cr-nl')?.textContent || '';
for (const ancho of [1400, 800]) await caso('Leer un correo, ancho ' + ancho, async () => {
  const S = servidor(CINCO), p = await entrar(S, { ancho });
  comprobar('cinco sin leer', num(p), '5');
  await p.abrir('a'); if (ancho < 1100) p.ev('cerrar()');
  comprobar('número y fila tras leerlo', [num(p), p.fila('a').classList.contains('nuevo')], ['4', false]);
  p.w.close();
});
await caso('Refresco que ya estaba en camino al leer', async () => {
  const S = servidor(CINCO), rpc = S.rpc, p = await entrar(S); let lenta = false;
  S.rpc = async (fn, a) => { if (lenta && fn === 'mt_correo_marcas'){ const r = await rpc(fn, a); await espera(200); return r; } return rpc(fn, a); };
  lenta = true; const s = p.ev('crSondear()'); await espera(20); await p.abrir('a'); await s; await espera(300); p.ev('coPintarReal()');
  comprobar('sigue leído', [num(p), p.fila('a').classList.contains('nuevo')], ['4', false]);
  p.w.close();
});
await caso('Refresco que lee mientras se guarda', async () => {
  const S = servidor(CINCO), rpc = S.rpc, p = await entrar(S);
  S.rpc = async (fn, a) => { if (fn === 'mt_correo_marcar_leido') await espera(200); return rpc(fn, a); };
  await p.abrir('a'); await p.ev('crSondear()'); 
  comprobar('sigue leído', [num(p), p.fila('a').classList.contains('nuevo')], ['4', false]);
  p.w.close();
});
await caso('Recargar mientras se lee', async () => {
  const S = servidor(CINCO), rpc = S.rpc, p = await entrar(S);
  S.rpc = async (fn, a) => { const r = await rpc(fn, a); if (fn === 'mt_correo_marcas') await espera(200); return r; };
  const c = p.ev('coCargarReal()'); await espera(20); await p.abrir('a'); await c; p.ev('coPintarReal()');
  comprobar('sigue leído', [num(p), p.fila('a').classList.contains('nuevo')], ['4', false]);
  p.w.close();
});
await caso('Si no se puede guardar, vuelve a sin leer', async () => {
  const S = servidor(CINCO), rpc = S.rpc, p = await entrar(S);
  S.rpc = async (fn, a) => { if (fn === 'mt_correo_marcar_leido') throw { message: 'sin conexión' }; return rpc(fn, a); };
  await p.abrir('a'); await espera(60);
  comprobar('vuelve el número', num(p), '5'); p.w.close();
});

/* 24/12 (usuario): en los tres puntos, solo lo que no está ya a la vista; y las carpetas, sin negrita. */
await caso('«Más» no repite lo que está a la vista', async () => {
  const con = async (ancho, S = servidor(CINCO), vista = 'correo') => {
    const p = await entrar(S, { ancho, vista });
    p.ev("CO.real.buzones = [{ email: 'hola@centro.es', modo: 'borrador', activo: true }]; CO.crEscOk = CO.real.slug;");
    p.mas = async () => { const b = p.w.document.querySelector('.co-det [data-cr="mas-menu"]'); if (!b) return 'sin botón'; b.click(); await espera(20);
      const v = p.$('#crmenu'), r = v ? [...v.querySelectorAll('button[data-i]')].map(x => x.textContent.trim()) : []; v?.cerrar(); return r; };
    p.barra = () => [...p.w.document.querySelectorAll('.co-det .cr-barra .cr-b')].map(x => x.getAttribute('aria-label') || x.textContent.trim());
    return p;
  };
  let p = await con(1400); await p.abrir('a');
  comprobar('en el ordenador, Reenviar está en la barra', p.barra().includes('Reenviar'), true);
  comprobar('y dentro solo queda lo que no se ve fuera', await p.mas(), ['Marcar como respondido']);
  // 24/12: en A medida no se gastan créditos; el botón solo los nombra con un plan público.
  const redacta = async ver => { p.ev(`PL.ver = ${ver}; crHiloDe('a').mensajes[0].texto = 'Busco un despacho para cuatro personas en enero.'; CO.crEsc = null; crEscribir('responder', 'a')`); await espera(60);
    const t = p.$('#crescr [data-esc="ia"]')?.textContent.trim(); p.ev('CO.crEsc = null; crEscPintar()'); return t; };
  comprobar('sin plan público no habla de créditos; con él, sí', [await redacta(false), await redacta(true)], ['Que lo redacte el asistente', 'Que lo redacte el asistente · 10 créditos']);
  p.ev('PL.ver = false');
  comprobar('los atajos siguen en su «?»', !!p.$('.cr-ayuda[data-cr="atajos"]'), true);
  await p.ev("crRespondidoMarcar('a', true)"); await espera(60);
  comprobar('ya respondido: «Deshacer» a la vista', /Deshacer/.test(p.$('.cr-cestado')?.textContent || ''), true);
  comprobar('y los tres puntos no salen en el ordenador', p.$('.co-det [data-cr="mas-menu"]')?.classList.contains('solomov'), true);
  p.w.close();
  p = await con(390); p.fila('a').click(); await espera(60);
  comprobar('en el móvil, Reenviar no cabe fuera y va dentro', await p.mas(), ['Reenviar', 'Marcar como respondido']);
  p.w.close();
  const css = fuente.replace(/\r/g, '');
  comprobar('el botón que solo tiene lo del móvil se esconde en el ordenador', css.includes('@media(min-width:821px){ .cr-barra .cr-b.solomov{display:none} }'), true);
  comprobar('las carpetas no llevan negrita, con o sin correos sin leer', [/cr-connl/.test(css), /\.cr-carp\.on\{[^}]*font-weight/.test(css), /\.co-real \.cr-carp\{[^}]*font-weight:500/.test(css)], [false, false, true]);
});

/* 23/12 (SQL 653): lo leído llega al buzón solo donde está encendido, y el panel dice lo que pasa de verdad. */
for (const encendido of [false, true]) await caso('Leído al buzón, ' + (encendido ? 'encendido' : 'apagado'), async () => {
  const S = servidor(CINCO); S.alBuzon = encendido; const p = await entrar(S); await p.abrir('a');
  const pie = async () => { await p.boton('mas-menu'); const t = p.$('#crmenu .cr-menup').textContent; p.$('#crmenu').cerrar(); return t; };
  const aviso = () => (p.w.document.body.textContent.match(/Marcado como (?:no )?leído[^.]*\.(?: Solo en el panel\.)?/g) || []).pop();
  comprobar('«Más» dice qué cambia en el buzón', await pie(),
    encendido ? 'Lo que leéis cambia también en vuestro buzón. Las carpetas, solo en el panel.' : 'Los cambios de este correo se guardan solo en el panel.');
  await p.ev("crMarcarLeido(['b'], true)"); await espera(30); comprobar('al marcar leído', aviso(), encendido ? 'Marcado como leído.' : 'Marcado como leído. Solo en el panel.');
  await p.ev("crMarcarLeido(['b'], false)"); await espera(30); comprobar('al marcar no leído', aviso(), 'Marcado como no leído. Solo en el panel.');
  comprobar('al equipo de Simplia no se le dice que marca el buzón', p.ev("(() => { const a = OP.activo; OP.activo = true; try { return crMarcasDe({ al_buzon: true }).alBuzon; } finally { OP.activo = a; } })()"), false);
  p.w.close();
});

await caso('Quitar varios seguidos', async () => {
  const S = servidor(CINCO), p = await entrar(S);
  await p.abrir('b');
  await p.boton('m-archivar'); const uno = p.abierto(); await p.boton('m-papelera'); const dos = p.abierto(); await p.boton('m-archivar');
  comprobar('con los botones, uno detrás de otro', [uno, dos, p.abierto()], ['c', 'd', 'e']);
  await p.boton('m-archivar');
  comprobar('al llegar al final, el de delante', [p.abierto(), p.lista()], ['a', ['a']]);
  p.w.close();
  const S2 = servidor(CINCO), q = await entrar(S2); S2.pausa = 60;
  await q.abrir('b'); await q.tecla('e'); await q.tecla('e');
  comprobar('E dos veces sin esperar al servidor: el abierto y el siguiente, nunca el primero', [S2.mover.map(m => m[0]), q.abierto()], [['b', 'c'], 'd']);
  await espera(150); q.w.close();
});

await caso('Mover, papelera y «No es spam»', async () => {
  const S = servidor(CINCO), p = await entrar(S);
  p.$('#cocuerpo .co-carp[data-id="nuevos"]').click(); await espera(20);
  await p.abrir('c');
  await p.boton('mover-menu'); [...p.w.document.querySelectorAll('#crmenu button[data-i]')].find(b => b.textContent.includes('Clientes actuales')).click(); await espera(30);
  comprobar('mover a otra carpeta abre el siguiente', [p.abierto(), S.mover], ['d', [['c', 'clientes']]]);
  await p.boton('m-papelera');
  comprobar('la papelera también', p.abierto(), 'e');
  p.w.close();
  const S2 = servidor(CINCO), hilos = S2.hilos;
  S2.hilos = () => hilos().map(h => ({ ...h, tipo: 'no_comercial', subtipo: 'spam', motivo: 'Lo apartó como spam vuestro servidor de correo.' }));
  const q = await entrar(S2);
  q.ev(`localStorage.setItem('cr_mas', '1'), coPintarReal()`); q.$('#cocuerpo .co-carp[data-id="spam"]').click(); await espera(20);
  await q.abrir('c'); await q.boton('m-noespam');
  comprobar('«No es spam» abre el siguiente', [q.lista(), q.abierto()], [['a', 'b', 'd', 'e'], 'd']);
  q.w.close();
});

await caso('Con el teclado, desde la lista', async () => {
  const S = servidor(CINCO), p = await entrar(S);
  await p.abrir('b');
  await p.tecla('Delete');
  comprobar('Supr abre el siguiente y el foco pasa a su fila', [p.abierto(), p.foco()], ['c', 'c']);
  await p.tecla('Delete');
  comprobar('otra vez Supr: sigue sin volver a pinchar', [S.mover, p.abierto(), p.foco()], [[['b', 'papelera'], ['c', 'papelera']], 'd', 'd']);
  await p.tecla('Delete', { repeat: true }); await p.tecla('e', { repeat: true });
  comprobar('dejar la tecla pulsada no se lleva los demás', [S.mover.length, p.lista()], [2, ['a', 'd', 'e']]);
  await p.tecla('ArrowDown');
  comprobar('y las flechas siguen desde ahí', [p.abierto(), p.foco()], ['e', 'e']);
  p.w.close();
  const S2 = servidor(CINCO), q = await entrar(S2);
  await q.abrir('b'); q.w.document.activeElement.blur(); await q.tecla('Delete');
  comprobar('Supr sin el foco en la lista sigue sin tirar nada', [S2.mover, q.abierto()], [[], 'b']);
  q.w.close();
});

await caso('Otro correo que no es el abierto', async () => {
  const S = servidor(CINCO), p = await entrar(S);
  await p.abrir('c');
  p.$('#cocuerpo .cr-fsel[data-id="b"]').click(); await espera(20);
  p.$('#cocuerpo .cr-selbar [data-cr="m-archivar"]').click(); await espera(30);
  comprobar('el abierto no se mueve', [p.lista(), p.abierto()], [['a', 'c', 'd', 'e'], 'c']);
  for (const id of ['c', 'd']){ p.$(`#cocuerpo .cr-fsel[data-id="${id}"]`).click(); await espera(20); }
  p.$('#cocuerpo .cr-selbar [data-cr="m-archivar"]').click(); await espera(30);
  comprobar('varios a la vez con el abierto dentro: el primero que queda detrás', [p.lista(), p.abierto()], [['a', 'e'], 'e']);
  p.w.close();
});

/* Al arrastrar, el ratón deja el foco en la fila que se lleva. Si no era la del correo abierto, la tecla siguiente no puede
   llevarse el que ha quedado en su sitio: nadie lo está viendo. */
const arrastrar = async (p, id, carpeta) => {
  const f = p.fila(id), dt = { setData(){}, effectAllowed: '', dropEffect: '' }; f.focus();
  const ev = (tipo, el) => { const e = new p.w.Event(tipo, { bubbles: true, cancelable: true }); e.dataTransfer = dt; el.dispatchEvent(e); };
  const z = p.$(`#cocuerpo .co-carp[data-crdrop="${carpeta}"]`);
  ev('dragstart', f); ev('dragover', z); ev('drop', z); ev('dragend', f); await espera(40);
};
await caso('Arrastrar otro correo y seguir con el teclado', async () => {
  for (const [ancho, tecla, movido] of [[1400, 'e', [['a', 'archivados']]], [1400, 'Delete', []], [1000, 'Delete', []]]){
    const S = servidor(CINCO), p = await entrar(S, { ancho });
    p.$('#cocuerpo .co-carp[data-id="nuevos"]').click(); await espera(20);
    if (ancho > 1100) await p.abrir('a');
    await arrastrar(p, 'c', 'clientes');
    comprobar(`${ancho} px: el arrastrado sale y el abierto sigue`, [S.mover, p.lista(), p.abierto()], [[['c', 'clientes']], ['a', 'b', 'd', 'e'], ancho > 1100 ? 'a' : null]);
    await p.tecla(tecla);
    comprobar(`${ancho} px, ${tecla}: nunca se lleva el que ha quedado en su sitio`, S.mover.slice(1), movido);
    p.w.close();
  }
});

await caso('El que se abre empieza por arriba', async () => {
  const S = servidor(CINCO), p = await entrar(S), alto = () => p.$('#cocuerpo .co-lector').scrollTop;
  await p.abrir('b'); p.$('#cocuerpo .co-lector').scrollTop = 300;
  await p.ev('crRepintar()'); comprobar('al ponerse al día, se queda donde estabas leyendo', [p.abierto(), alto()], ['b', 300]);
  await p.boton('m-archivar'); comprobar('al abrirse el siguiente, arriba', [p.abierto(), alto()], ['c', 0]);
  p.w.close();
});

await caso('Lo quita otra persona o entra uno nuevo', async () => {
  const S = servidor(CINCO), p = await entrar(S);
  await p.abrir('c'); p.w.document.activeElement.blur();
  S.carpetas.c = { carpeta: 'archivados', quien: 'otra', en: new Date().toISOString() };
  await p.ev('crSondear()'); await espera(30);
  comprobar('lo archiva otra persona: se abre el siguiente', [p.lista(), p.abierto(), p.foco()], [['a', 'b', 'd', 'e'], 'd', null]);
  S.extra = ['n'];
  await p.ev('crSondear()'); await espera(30);
  comprobar('entra uno nuevo: el abierto no cambia', [p.lista(), p.abierto()], [['n', 'a', 'b', 'd', 'e'], 'd']);
  S.extra = ['o', 'n']; S.carpetas.d = { carpeta: 'papelera', quien: 'otra', en: new Date().toISOString() };
  await p.ev('crSondear()'); await espera(30);
  comprobar('las dos cosas a la vez: el siguiente, sin contar mal', [p.lista(), p.abierto()], [['o', 'n', 'a', 'b', 'e'], 'e']);
  p.w.close();
});

await caso('Si no se puede guardar', async () => {
  const S = servidor(CINCO), p = await entrar(S);
  S.falla = true; await p.abrir('c'); await p.boton('m-archivar');
  comprobar('vuelve a la lista en su sitio y se dice', [p.lista(), /No se ha podido mover/.test(p.aviso())], [CINCO, true]);
  comprobar('y lo que se estaba viendo no salta', p.abierto(), 'd');
  S.falla = false; S.nuevoEn = ['d'];
  await p.boton('m-archivar'); await espera(60);
  comprobar('con un correo nuevo sin ver: no se mueve y se avisa', [p.lista(), /Ha llegado un correo nuevo/.test(p.aviso())], [CINCO, true]);
  p.w.close();
});

await caso('Deshacer', async () => {
  const S = servidor(CINCO), p = await entrar(S);
  await p.abrir('c'); await p.boton('m-archivar');
  await p.ev('CO.historial.at(-1).deshacer()'); await espera(30);
  comprobar('vuelve a su sitio y el abierto no salta', [p.lista(), p.abierto()], [CINCO, 'd']);
  p.w.close();
});

await caso('Cambiar de carpeta o buscar: se abre el primero, como siempre', async () => {
  const S = servidor(CINCO); S.carpetas.a = { carpeta: 'clientes' }; S.carpetas.e = { carpeta: 'clientes' };
  const p = await entrar(S);
  await p.abrir('c');
  p.$('#cocuerpo .co-carp[data-id="clientes"]').click(); await espera(20);
  comprobar('otra carpeta', [p.lista(), p.abierto()], [['a', 'e'], 'a']);
  p.$('#cocuerpo .co-carp[data-id="todos"]').click(); await espera(20); await p.abrir('e');
  const b = p.$('#crbusca'); b.value = 'en:nuevos'; b.dispatchEvent(new p.w.Event('input', { bubbles: true })); await espera(20);
  p.ev('coPintarReal()'); await espera(20);
  comprobar('buscar algo donde no está el abierto: el primer resultado', [p.lista(), p.abierto()], [['b', 'c', 'd'], 'b']);
  await p.abrir('c'); await p.boton('m-archivar');
  comprobar('y dentro de la búsqueda, el siguiente resultado', [p.lista(), p.abierto()], [['b', 'd'], 'd']);
  p.w.close();
});

await caso('No se marca como leído lo que se abre solo', async () => {
  const S = servidor(CINCO), p = await entrar(S);
  await p.abrir('b'); await p.boton('m-archivar');
  comprobar('solo el que abrió la persona', [S.leer, p.fila('c').classList.contains('nuevo')], [['b'], true]);
  p.w.close();
});

await caso('Sugerencias de direcciones al escribir (SQL 719)', async () => {
  const S = servidor(CINCO), rpc = S.rpc, pedido = [];
  S.rpc = async (fn, a) => { if (fn === 'mt_correo_direcciones'){ pedido.push(a.p_q); return [{ email: 'olga@ejemplo.es', nombre: 'Olga <i>Vera</i>', via: 'lead' }, { email: 'olmo@ejemplo.es', nombre: '', via: 'correo' }]; } return rpc(fn, a); };
  const p = await entrar(S); await p.ev("CO.crEscOk = CO.real.slug, crEscribir('nuevo')"); await espera(40);
  const para = p.$('#crescr [role="combobox"]');
  comprobar('se abre la ventana con su «Para»', !!para, true);
  para.focus(); para.value = 'ya@puesto.es, ol'; para.dispatchEvent(new p.w.Event('input', { bubbles: true })); await espera(500);
  comprobar('busca lo que se está escribiendo, no lo de antes', pedido.at(-1), 'ol');
  comprobar('salen las dos, como texto', [p.w.document.querySelectorAll('.esc-sug [role="option"]').length, !!p.$('.esc-sug i')], [2, false]);
  para.value = 'ya@puesto.es, olga@otra'; para.dispatchEvent(new p.w.Event('input', { bubbles: true })); para.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
  comprobar('con la lista de antes en pantalla, Tab no cambia lo escrito', para.value, 'ya@puesto.es, olga@otra');
  para.value = 'ya@puesto.es, ol'; para.dispatchEvent(new p.w.Event('input', { bubbles: true })); await espera(500);
  para.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  para.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await espera(20);
  comprobar('elegir conserva la que ya estaba', /^ya@puesto\.es,\s*ol(ga|mo)@ejemplo\.es/.test(para.value), true);
  p.$('#crescr [data-esc="grande"]').click(); comprobar('se puede ampliar', p.$('#crescr').classList.contains('grande'), true);
  p.$('#crescr [data-esc="grande"]').click(); comprobar('y volver', p.$('#crescr').classList.contains('grande'), false);
  p.w.close();
});

await caso('Copia oculta y archivos propios (SQL 721)', async () => {
  const S = servidor(CINCO), rpc = S.rpc, enviado = [], subido = []; let falla = false, suelta = null;
  S.rpc = async (fn, a) => { if (fn === 'mt_correo_direcciones') return [{ email: 'olga@ejemplo.es', nombre: 'Olga', via: 'lead' }]; return rpc(fn, a); };
  const p = await entrar(S), avisos = () => p.$('#cotoast')?.textContent || '';
  p.w.supabase.auth.getSession = async () => ({ data: { session: { user: { id: 'yo-1' } } }, error: null });
  p.w.supabase.storage = { from: b => ({ upload: async (ruta, f, o) => { subido.push([b, ruta, f.name, o.contentType]); if (suelta) await suelta; return falla ? { error: { message: 'x' } } : { data: {}, error: null }; } }) };
  p.w.fetch = async (u, o) => { if (o?.body) enviado.push(JSON.parse(o.body)); return { ok: true, status: 200, json: async () => ({ ok: true, envio: 'e1', sale_en: new Date(Date.now() + 9e3).toISOString() }), text: async () => '' }; };
  const File = p.w.File, meter = async (...l) => { p.w.__l = l; p.ev('crEscAdjuntar(window.__l)'); await espera(30); };
  await p.ev("CO.crEscOk = CO.real.slug, crEscribir('nuevo')"); await espera(40);
  p.$('#crescr [data-esc="cco"]').click(); const cco = p.$('#crescr [data-ese="cco"]');
  comprobar('sale el campo «Copia oculta» y se va su botón', [!!cco, !!p.$('#crescr [data-esc="cco"]'), !!p.$('#crescr [data-esc="cc"]')], [true, false, true]);
  cco.focus(); cco.value = 'ol'; cco.dispatchEvent(new p.w.Event('input', { bubbles: true })); await espera(500);
  comprobar('también sugiere direcciones', p.w.document.querySelectorAll('.esc-sug [role="option"]').length, 1);
  const pon = (k, v) => { const c = p.$(`#crescr [data-ese="${k}"]`); c.value = v; c.dispatchEvent(new p.w.Event('input', { bubbles: true })); return c; };
  pon('para', 'ana@ejemplo.es'); pon('cco', 'jefa@centro.es'); pon('asunto', 'Contrato'); const texto = pon('texto', 'Te lo mando.'); texto.focus();
  let abre; suelta = new Promise(r => { abre = r; });
  await meter(new File(['hola'], 'contrato.pdf', { type: 'application/pdf' }));
  comprobar('mientras sube se ve, y no quita el cursor de donde estaba', [p.$('.esc-a.sube')?.textContent.includes('contrato.pdf'), p.w.document.activeElement === texto], [true, true]);
  p.$('#crescr [data-esc="enviar"]').click(); await espera(30); comprobar('no se envía a medias', [enviado.length, /terminen de subir/.test(avisos())], [0, true]);
  comprobar('lo que está subiendo no se guarda como subido', p.ev('crEscLeer(CO.crEsc.clave).adjuntos.length'), 0);
  abre(); suelta = null; await espera(30);
  comprobar('sube a su carpeta, sin el nombre en la ruta', [subido[0][0], /^oficinasya\/yo-1\/[0-9a-f-]{36}$/.test(subido[0][1]), subido[0][3], !!p.$('.esc-a.sube')], ['correo-salida', true, 'application/pdf', false]);
  comprobar('y ya queda guardado por si recarga', p.ev('crEscLeer(CO.crEsc.clave).adjuntos[0].nombre'), 'contrato.pdf');
  await meter(new File([], 'vacio.pdf')); comprobar('un archivo vacío no entra', [subido.length, /vacío/.test(avisos())], [1, true]);
  await meter(new File(['x'], 'instalar.exe')); comprobar('un programa tampoco', [subido.length, /rechazan/.test(avisos())], [1, true]);
  await meter(new File([new Uint8Array(10 * 1048576)], 'video.mov')); comprobar('ni lo que pasa de 10 MB en total', [subido.length, /10 MB/.test(avisos())], [1, true]);
  falla = true; await meter(new File(['x'], 'plano.png', { type: 'image/png' })); comprobar('si falla la subida se avisa y se quita', [p.w.document.querySelectorAll('.esc-a').length, /No se ha podido adjuntar «plano.png»/.test(avisos())], [1, true]);
  pon('cco', 'jefa'); p.$('#crescr [data-esc="enviar"]').click(); await espera(30); comprobar('una dirección mal en la copia oculta no sale', enviado.length, 0);
  pon('cco', 'jefa@centro.es'); p.$('#crescr [data-esc="enviar"]').click(); await espera(60);
  const d = enviado[0] || {};
  comprobar('viaja la copia oculta y el archivo', [d.cc, d.cco, d.adjuntos], [[], ['jefa@centro.es'], [{ ruta: subido[0][1], nombre: 'contrato.pdf', tipo: 'application/pdf' }]]);
  // Cerrar y volver a abrir mientras sube: se ve, no deja enviar sin él y al acabar va en el correo.
  falla = false; await espera(20); p.ev("CO.crEsc = null, crEscribir('nuevo')"); await espera(30);
  pon('para', 'ana@ejemplo.es'); pon('asunto', 'Plano'); pon('texto', 'Aquí va.');
  suelta = new Promise(r => { abre = r; }); await meter(new File(['hola'], 'plano.pdf', { type: 'application/pdf' }), new File(['x'], 'sobra.pdf', { type: 'application/pdf' }));
  const reabrir = async () => { p.ev("crEscSoltar(), crEscribir('nuevo')"); await espera(30); }, nEnv = enviado.length;
  await reabrir(); comprobar('al reabrir se ve lo que sigue subiendo', p.w.document.querySelectorAll('.esc-a.sube').length, 2);
  p.$('#crescr [data-esc="enviar"]').click(); await espera(30); comprobar('y no se envía sin ello', enviado.length, nEnv);
  p.w.document.querySelectorAll('#crescr [data-esc="quitar"]')[1].click(); p.ev('crEscSoltar()'); abre(); suelta = null; await espera(40);
  await reabrir(); comprobar('acaba con la ventana cerrada: queda adjunto, y el que se quitó no vuelve', [...p.w.document.querySelectorAll('.esc-a')].map(a => a.textContent.trim()), ['plano.pdf×']);
  suelta = new Promise(() => {}); await meter(new File(['x'], 'foto.png', { type: 'image/png' }));
  p.ev('crEscSoltar(), CR_ESC_SUBE.clear()'); await reabrir();   // como si se recargara la página
  comprobar('si se recargó a medias, lo dice', /No terminó de subir: «foto.png»/.test(p.$('#crescr .co-alerta')?.textContent || ''), true);
  p.w.close();
});

await caso('Más sitio para leer', async () => {
  const S = servidor(CINCO), p = await entrar(S); await p.abrir('b');
  const b = () => p.$('#cocuerpo [data-cr="amplio"]');
  b().click(); await espera(30); comprobar('se amplía y el correo sigue abierto', [!!p.$('.cr-amplio'), p.abierto()], [true, 'b']);
  b().click(); await espera(30); comprobar('y se vuelve', [!!p.$('.cr-amplio'), p.abierto()], [false, 'b']);
  p.w.close();
});

await caso('Portales (idealista)', async () => {
  const S = servidor(CINCO, { portal: true }), p = await entrar(S, { vista: 'idealista' });
  comprobar('salen los cinco', p.lista(), CINCO);
  await p.abrir('c'); await p.boton('m-archivar');
  comprobar('abre el siguiente', [p.lista(), p.abierto()], [['a', 'b', 'd', 'e'], 'd']);
  p.w.close();
});

await caso('Móvil: como hasta ahora', async () => {
  const S = servidor(CINCO), p = await entrar(S, { ancho: 390 });
  p.fila('c').click(); await espera(30);
  comprobar('el correo se abre en la ventana', [p.$('#modal').style.display, !!p.$('#mbox .co-det')], ['block', true]);
  p.$('#mbox [data-cr="m-archivar"]').click(); await espera(40);
  comprobar('al archivar se cierra y se vuelve a la lista', [p.$('#modal').style.display !== 'block', p.lista()], [true, ['a', 'b', 'd', 'e']]);
  comprobar('sin abrir otro solo', S.leer, ['c']);
  p.w.close();
});

console.log(`\n${OK} bien, ${MAL} mal`);
process.exit(MAL ? 1 : 0);
