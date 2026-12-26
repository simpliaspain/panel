/* ============================================================
   LOS DOS PANELES, EN UN DOM DE VERDAD

   Las otras baterías usan un navegador simulado a mano. Sirven para
   pintar bloques, pero no para lo que se rompe al USAR el panel: un
   oyente enganchado al elemento equivocado, un refresco que recrea un
   iframe, un campo que pierde lo escrito. Eso solo se ve con un DOM
   real. Esta batería carga index.html y maestro.html enteros en jsdom,
   con Supabase simulado y los temporizadores del panel cien veces más
   rápidos (30 s → 0,3 s), y hace lo que haría una persona:

     abre algo, escribe, espera varios refrescos, y mira si sigue ahí.

   Necesita jsdom, instalado UNA vez fuera del repositorio (que es
   público), en la carpeta proyecto/Claude outputs, la de encima:

       cd "proyecto/Claude outputs"
       npm install --no-save jsdom@24

   Uso, desde panel-repo:
       node pruebas/navegador.mjs [staging/index.html] [maestro.html]
   Sin argumentos prueba staging/index.html, lo que se va a subir.
   Para producción: node pruebas/navegador.mjs index.html maestro.html
   ============================================================ */
import fs from 'fs';

let JSDOM;
try { ({ JSDOM } = await import('jsdom')); }
catch {
  console.log(`
  Falta jsdom. Se instala una vez, fuera del repositorio (que es público),
  en la carpeta proyecto/Claude outputs:

      cd "proyecto/Claude outputs"
      npm install --no-save jsdom@24

  y vuelve a ejecutar esta prueba desde panel-repo.`);
  process.exit(1);
}

// Sin argumentos, staging: es lo que se prueba antes de pasarlo a producción.
const INDEX   = process.argv[2] || 'staging/index.html';
const MAESTRO = process.argv[3] || 'maestro.html';
// 22/12: el mismo archivo se porta distinto en la raíz (planes cerrados): cada uno se prueba con su dirección.
const EN_RAIZ = !/staging/.test(INDEX), BASE = 'https://panel.simpliaspain.com/' + (EN_RAIZ ? '' : 'staging/');

let OK = 0, MAL = 0;
function comprobar(nombre, obtenido, esperado){
  if (obtenido === esperado){ OK++; console.log('  ok    ' + nombre); }
  else { MAL++; console.log(`  FALLO ${nombre}\n        esperaba [${esperado}] obtuvo [${obtenido}]`); }
}
const espera = ms => new Promise(r => setTimeout(r, ms));

// Cada pantalla se prueba aparte: si una se rompe del todo (la ficha
// desaparece y lo siguiente ya no existe), cuenta como fallo y se
// sigue con las demás en vez de cortar la batería a medias.
//
// Y con tiempo máximo: una pantalla que se queda esperando para siempre
// (lo que hacía el Latido con una lectura colgada) es un fallo, no un
// motivo para que la batería no termine nunca.
// 22/12: por trozos, para pasarla en paralelo: TROZO=2/4 node pruebas/… pasa solo las secciones 2, 6, 10…
const [TR_I, TR_N] = (process.env.TROZO || '1/1').split('/').map(Number); let TR_K = 0;
async function seccion(nombre, fn){
  if (TR_K++ % TR_N !== TR_I - 1) return;
  console.log(`\n=== ${nombre} ===`);
  let reloj;
  try {
    await Promise.race([fn(), new Promise((_, mal) => { reloj = setTimeout(() =>
      mal(new Error('no ha terminado de cargar en 45 s: se queda esperando')), 45000); })]);
  }
  catch (e){ MAL++; console.log(`  FALLO la pantalla se ha roto: ${e.message}`); }
  finally { clearTimeout(reloj); }
}
// 24/12: los menús del panel (crMenu) y su pregunta (crPreguntar), como los usa una persona
const opciones = p => [...p.w.document.querySelectorAll('#crmenu button[data-i]')];
const elegir = async (p, texto) => { const b = opciones(p).find(x => x.textContent.includes(texto)); if (!b) throw new Error(`el menú no tiene «${texto}»: ${opciones(p).map(x => x.textContent.trim()).join(' · ')}`); b.click(); await espera(30); };
const masDelChat = async (p, sitio = '#pdetalle') => { p.$(sitio + ' [data-ch="mas"]').click(); await espera(20); };
// Un error que el panel deja escapar en segundo plano (un refresco que
// revienta) es un fallo del panel. Sin esto, Node cerraba el proceso
// entero a mitad de batería y no se veía el resumen.
let ESCAPADOS = 0;
const escapado = e => {
  ESCAPADOS++; MAL++;
  console.log(`  FALLO error sin capturar en segundo plano: ${String(e?.message || e).split('\n')[0]}`);
};
process.on('unhandledRejection', escapado);
process.on('uncaughtException', escapado);

const ahora = () => new Date().toISOString();
const TIC = 300;                           // un refresco, acelerado

/* ---------- montar un panel en jsdom ---------- */
function montar(archivo, ancho, rpc, antes){
  const html = fs.readFileSync(archivo, 'utf8');
  const js = html.split('<script type="module">')[1].split('</script>')[0]
    .replace(/^\s*import[^\n]*\n/gm, '')
    .replace(/const supabase\s*=\s*createClient[^;]*;/, '')
    // 21/12: la pausa antes de repetir una lectura sin red (1,5 s), cien veces más rápida como los refrescos.
    .replace(/const PAUSA_RED = \d+;/, 'const PAUSA_RED = 15;');
  const dom = new JSDOM(html.replace(/<script type="module">[\s\S]*?<\/script>/, ''),
    { runScripts:'outside-only', pretendToBeVisual:true,
      url: BASE });
  const w = dom.window;
  Object.defineProperty(w, 'innerWidth', { value: ancho, configurable:true });
  w.scrollTo = () => {};
  w.Element.prototype.scrollTo = function(){};
  const si = w.setInterval.bind(w);
  // Cien veces más rápido, y con un interruptor para pararlo: lo que se
  // compruebe después de parar lo ha hecho el botón, no el reloj.
  w.setInterval = (f, ms, ...a) => si((...x) => { if (!w.__relojParado) f(...x); },
                                      Math.max(1, ms / 100), ...a);
  w.supabase = {
    createClient: () => w.supabase,   // 22/12: la vuelta de Google usa su propio cliente (PKCE)
    functions: { invoke: async (nombre, o) => { INVOCADAS.push([nombre, o?.body]); return FUNCION_RESP; } },
    // Lo que el panel usa hoy de supabase.auth. Sin sesión guardada:
    // la prueba entra a mano (entrarCliente → arrancar()), y
    // arrancarConSesionGuardada no arranca nada por su cuenta.
    auth:{
      signInWithPassword: async (o) => { w.__entradas = (w.__entradas || 0) + 1;
        if (o?.password === 'mal') return { data:{ user:null, session:null }, error:{ message:'Invalid login credentials' } };
        return { data:{ user:{ email:'prueba@simpliaspain.com' }, session:{ user:{ email:'prueba@simpliaspain.com' } } }, error:null }; },
      signInWithOAuth: async (o) => { w.__oauth = o; return { data:{}, error:null }; },
      signOut: async () => ({ error:null }),
      getSession: async () => ({ data:{ session:null }, error:null }),
      // 18/12: se guarda el oyente para provocar «la sesión ha caducado» (w.__auth('SIGNED_OUT')).
      onAuthStateChange: (cb) => { w.__auth = cb; return { data:{ subscription:{ unsubscribe(){} } } }; },
      verifyOtp: async () => ({ data:{}, error:null }),
      updateUser: async () => ({ data:{}, error:null })
    },
    // 18/12: canal de tiempo real simulado; w.__canal.mensaje / .lead(m) hace como si llegara un aviso.
    channel: () => { const c = { on(t, f, cb){ (w.__canal ||= {})[f.event] = cb; return c; }, subscribe(){ return c; } }; return c; },
    removeChannel(){}, realtime: { setAuth: async () => {} },
    rpc: async (fn, args = {}) => {
      if (fn === 'mt_guardar_lead_notas' && NOTAS_RETRASO) await espera(NOTAS_RETRASO);
      const r = await rpc(fn, args);
      // Una lectura puede fallar de dos maneras: la base contesta con
      // un error, o la red ni siquiera deja llegar (la llamada lanza).
      if (r && r.__fallo === 'lanza') throw new TypeError('Failed to fetch');
      // Sin red, la librería real NO lanza: devuelve status 0 y el
      // mensaje del navegador. «Load failed» es el de Safari en iPhone.
      if (r && r.__fallo === 'red') return { data:null, status:0,
        error:{ message:'TypeError: Load failed', details:'', hint:'', code:'' } };
      // Una función que el servidor aún no tiene (migración sin aplicar).
      if (r && r.__fallo === 'sinfuncion') return { data:null, status:404, error:{ code:'PGRST202',
        message:`Could not find the function public.${fn}(p_valores) in the schema cache` } };
      if (r && r.__fallo) return { data:null, error:{ message:'permission denied for function ' + fn, code:'42501' } };
      return r === undefined ? { data:[], error:null } : { data:r, error:null };
    }
  };
  antes?.(w);                              // lo guardado en el navegador antes de cargar
  w.eval(js + '\n;window.__x = s => eval(s);');
  return { w, $: s => w.document.querySelector(s), ev: s => w.__x(s) };   // dentro del módulo: ve también sus const y let
}
const escribir = (w, el, txt) => {
  el.value = txt;
  el.dispatchEvent(new w.Event('input', { bubbles:true }));
  el.dispatchEvent(new w.Event('change', { bubbles:true }));
  el.blur();                               // como quien escribe y hace clic fuera
};

/* ============================================================
   PANEL DEL CLIENTE
   ============================================================ */
const PERSONAS = [7, 8, 9].map(id => ({
  id, user_ref:`3460000000${id}@s.whatsapp.net`, nombre:'Persona ' + id,
  telefono:`3460000000${id}`, etapa:'entrada', toques: id === 7 ? 1 : 0,
  cualificado_de:1, email: id === 8 ? 'p8@empresa.es' : null }));
let MENSAJES = { [PERSONAS[0].user_ref]: [
  { papel:'human', contenido:'Busco despacho para cuatro', cuando:ahora() } ] };
let DEMANDA = [
  { categoria:'ubicacion', nombre:'Serrano (Madrid)', conversaciones:5, lat:40.43, lng:-3.687, ambito:'madrid' },
  { categoria:'ubicacion', nombre:'Las Tablas (Madrid)', conversaciones:3, lat:40.505, lng:-3.665, ambito:'madrid' }
];
const LLAMADAS = [];
// Funciones de Supabase (supabase.functions.invoke): qué se ha llamado y qué devuelven.
const INVOCADAS = [];
let FUNCION_RESP = { data: null, error: { message: 'Failed to send a request to the Edge Function' } };
const GUARDA_LEAD = [], TOQUES = [];
// 18/12 (SQL 582): notas del lead en la base simulada y la misma regla de juntar que of_unir_textos.
const GUARDA_NOTAS = [], NOTAS_LEAD = new Map(); let NOTAS_RETRASO = 0;
function unirTextos(b, s, m){
  b = String(b || '').replace(/\r/g, ''); s = String(s || '').replace(/\r/g, ''); m = String(m || '').replace(/\r/g, '');
  if (s === b || s === m) return m;
  if (m === b) return s;
  if (m.startsWith(b) && s.startsWith(b)) return s + (s.endsWith('\n') || m.slice(b.length).startsWith('\n') || s === '' ? '' : '\n') + m.slice(b.length);
  const sl = s.split('\n'), bl = b.split('\n'), extra = m.split('\n').filter(l => l.trim() && !sl.includes(l) && !bl.includes(l));
  return extra.length ? s.replace(/\n+$/, '') + '\n' + extra.join('\n') : s;
}

function rpcCliente(fn, a){
  LLAMADAS.push(fn);
  switch (fn){
    case 'mt_mi_config': return [{ slug:'oficinasya', nombre:'Oficinas YA!', rol:'admin',
                                   puede_escribir:true, ajustes:{} }];
    case 'mt_mis_contactos': return PERSONAS.map(p => ({ user_ref:p.user_ref, nombre:p.nombre,
                                   telefono:p.telefono, email:p.email, mensajes:2, ultima:ahora() }));
    // mt_mensajes_contacto2 (SQL 54) es la que pide hoy leerMensajes; la de
    // siempre queda de respaldo. Las dos devuelven lo mismo aquí.
    case 'mt_mensajes_contacto': case 'mt_mensajes_contacto2': return (MENSAJES[a.p_user_ref] || []).map(m => ({ ...m }));
    // Misma hora para todas las filas de la respuesta: con ahora() por fila, un cambio de
    // milisegundo entre una y otra cambiaba el orden de la lista (Leads ordena por «Última»)
    // y a veces la primera fila era otra persona (04/12, falló en GitHub, no en local).
    case 'mt_mis_leads': { const t = ahora(); return PERSONAS.map(p => ({ ...p, ultima:t })); }
    case 'mt_embudo_resumen': return [{ etapa:'entrada', leads:3 }];
    case 'mt_demanda': return DEMANDA.map(d => ({ ...d, generico:false }));
    case 'mt_mis_numeros': return null;
    case 'mt_guardar_lead': GUARDA_LEAD.push(a); return true;
    case 'mt_guardar_lead_notas': { GUARDA_NOTAS.push(a);
      const hay = NOTAS_LEAD.has(a.p_id) ? NOTAS_LEAD.get(a.p_id) : String(a.p_base ?? '');
      const final = a.p_base == null || a.p_notas.startsWith(hay) ? a.p_notas : unirTextos(a.p_base, hay, a.p_notas);   // como el SQL 587
      NOTAS_LEAD.set(a.p_id, final);
      return { ok:true, notas:final, juntadas: final !== a.p_notas }; }
    case 'mt_apuntar_toque': TOQUES.push(a); return true;
    case 'mt_mover_lead': return true;
  }
}

// Leaflet, simulado: cuántos mapas se crean y cuántas veces se reencuadran.
function leaflet(w){
  const MAPAS = [];
  w.L = {
    map(cont){ const m = { cont, encuadres:0, eliminado:false,
      on(){}, scrollWheelZoom:{ enable(){}, disable(){} },
      remove(){ m.eliminado = true; }, fitBounds(){ m.encuadres++; },
      invalidateSize(){}, getContainer:() => cont }; MAPAS.push(m); return m; },
    tileLayer:() => ({ addTo(){ return this; }, on(){}, remove(){} }),
    layerGroup(){ const g = { capas:[], addTo(){ return g; }, remove(){}, getLayers:() => g.capas }; return g; },
    circleMarker(){ const c = { addTo(g){ g.capas.push(c); return c; }, bindTooltip(){}, on(){},
                                setStyle(){}, getElement:() => null }; return c; },
    featureGroup:() => ({ getBounds:() => ({}) })
  };
  return MAPAS;
}

// Desde el 01/12 Leads es una sola lista (filas .crm-fila, ficha en el cajón
// #crm-cajon). «guardado» pone una elección de modo de antes (emb_modo), que
// ya no debe cambiar nada.
async function entrarCliente(ancho, rpc = rpcCliente, { guardado = null } = {}){
  const p = montar(INDEX, ancho, rpc, w => { if (guardado) w.localStorage.setItem('emb_modo', guardado); });
  const MAPAS = leaflet(p.w);
  p.$('#login').style.display = 'none';
  p.$('#app').style.display = 'block';
  await p.ev('arrancar()');
  await espera(50);
  return { ...p, MAPAS };
}
const ir = async (p, v) => { p.$(`nav button[data-v="${v}"]`).click(); await espera(60); };

await seccion('Cliente · Conversaciones (pantalla ancha)', async () => {
  const p = await entrarCliente(1400);
  await ir(p, 'convs');
  p.$(`.pers[data-c="${PERSONAS[0].user_ref}"]`).click();
  await espera(40);
  const col = p.$('#pdetalle');
  comprobar('la conversación se abre al lado', col.textContent.includes('Busco despacho'), true);
  await espera(TIC * 4);
  comprobar('tras varios refrescos sigue abierta',
    p.$('#pdetalle') === col && col.textContent.includes('Busco despacho'), true);
  MENSAJES[PERSONAS[0].user_ref].push({ papel:'ai', contenido:'Tenemos sitio en Serrano', cuando:ahora() });
  await espera(TIC * 2);
  comprobar('un mensaje nuevo entra sin cerrarla', col.textContent.includes('Tenemos sitio en Serrano'), true);
  p.w.close();
});

// CRM 2026: la caja para escribir por WhatsApp (se abre en el WhatsApp de la empresa con wa.me).
await seccion('Cliente · WhatsApp: lo escrito para enviar no se pierde', async () => {
  const p = await entrarCliente(1400);
  await ir(p, 'convs');
  p.$(`.pers[data-c="${PERSONAS[0].user_ref}"]`).click();
  await espera(40);
  comprobar('hay caja para escribir', !!p.$('#wa-txt'), true);
  escribir(p.w, p.$('#wa-txt'), 'Te llamo en cinco minutos');
  MENSAJES[PERSONAS[0].user_ref].push({ papel:'human', contenido:'¿Sigue libre el despacho?', cuando:ahora() });
  await espera(TIC * 3);
  comprobar('entra el mensaje nuevo', p.$('#pdetalle').textContent.includes('¿Sigue libre el despacho?'), true);
  comprobar('y lo escrito sigue ahí', p.$('#wa-txt')?.value, 'Te llamo en cinco minutos');
  // 02/12 (usuario): se envía por YCloud con la función «enviar-whatsapp», sin abrir WhatsApp.
  let abierto = null; p.w.open = u => { abierto = u; return null; };
  INVOCADAS.length = 0; FUNCION_RESP = { data: { ok: true, pausa_hasta: ahora() }, error: null };
  p.$('#wa-env').click(); await espera(60);
  comprobar('«Enviar» llama a la función con la persona y el texto, sin abrir WhatsApp',
    INVOCADAS.length === 1 && INVOCADAS[0][0] === 'enviar-whatsapp' && INVOCADAS[0][1].user_ref === PERSONAS[0].user_ref && INVOCADAS[0][1].texto === 'Te llamo en cinco minutos' && abierto === null, true);
  comprobar('22/12: con su número (para no salir dos veces) y su empresa', /^[0-9a-f-]{36}$/.test(INVOCADAS[0][1].peticion || '') && !!INVOCADAS[0][1].slug, true);
  comprobar('y la caja se vacía', p.$('#wa-txt').value, '');
  escribir(p.w, p.$('#wa-txt'), 'Otro mensaje');
  FUNCION_RESP = { data: { error: 'Han pasado más de 24 horas desde su último mensaje. WhatsApp solo deja escribirle con una plantilla aprobada.' }, error: { message: 'Edge Function returned a non-2xx status code' } };
  p.$('#wa-env').click(); await espera(60);
  comprobar('si WhatsApp no deja (más de 24 h), lo dice debajo y no borra lo escrito',
    /más de 24 horas/.test(leerTexto(p, '#wa-nota')) && p.$('#wa-txt').value === 'Otro mensaje', true);
  p.w.close();
});

await seccion('Cliente · Embudo (pantalla ancha)', async () => {
  GUARDA_LEAD.length = 0; TOQUES.length = 0;
  const p = await entrarCliente(1400);
  await ir(p, 'embudo');
  p.$('.crm-fila[data-crmk="w8"]').click();
  await espera(40);
  comprobar('la ficha se abre en el cajón', !!p.$('#crm-cajon.on #pficha #f_notas'), true);
  // 01/12 (usuario): la ficha se rellena sola, sin formularios que rellenar.
  comprobar('sin «Apuntar contacto», sin desplegable de etapa ni de canal, sin «Guardar»',
    !p.$('#t_detalle') && !p.$('#fetapa') && !p.$('#f_canal') && !p.$('#fguardar'), true);
  comprobar('lo que sabe el asistente sale hecho', /Lo que sabemos/.test(leerTexto(p, '#pficha')), true);
  comprobar('y los campos para corregir, escondidos', p.$('#fdatos')?.hidden, true);
  const ficha = p.$('#pficha');
  escribir(p.w, p.$('#f_notas'), 'Llamar el lunes por la mañana');
  await espera(TIC * 4);
  comprobar('tras varios refrescos la ficha sigue abierta',
    p.$('#pficha') === ficha && !!p.$('#f_notas'), true);
  comprobar('y lo escrito sigue ahí', p.$('#f_notas')?.value, 'Llamar el lunes por la mañana');
  comprobar('la fila del lead sigue marcada',
    p.$('.crm-fila[data-crmk="w8"]')?.classList.contains('abierta'), true);
  await espera(1100);   // espera de verdad: las notas se guardan 1 s después de dejar de escribir
  comprobar('las notas se guardan solas', GUARDA_NOTAS.at(-1)?.p_notas, 'Llamar el lunes por la mañana');
  comprobar('y lo dice', leerTexto(p, '#fnotas-est'), 'Guardado');

  p.$('#pficha [data-fprox="3"]').click(); await espera(60);
  const en3 = new Date(); en3.setDate(en3.getDate() + 3);
  comprobar('«En 3 días» pone el próximo contacto con un toque',
    GUARDA_LEAD.at(-1)?.p_campos?.proxima_fecha, en3.toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' }));
  comprobar('y no borra las notas', p.$('#f_notas')?.value, 'Llamar el lunes por la mañana');

  p.$('#pficha .fllamar [data-ftoque="Llamada"]')?.click(); await espera(40);
  comprobar('«Llamar» se apunta solo en el historial', JSON.stringify(TOQUES.map(t => [t.p_id, t.p_detalle])), JSON.stringify([[8, 'Llamada']]));

  p.$('#fcorregir').click(); await espera(10);
  comprobar('«Corregir» enseña los datos para cambiarlos', p.$('#fdatos')?.hidden, false);
  p.w.close();
});

await seccion('Cliente · Embudo (móvil, ficha en el cajón)', async () => {
  const p = await entrarCliente(390);
  await ir(p, 'embudo');
  p.$('.crm-fila[data-crmk="w7"]').click();
  await espera(40);
  comprobar('la ficha se abre en el cajón, no en la ventana',
    !!p.$('#crm-cajon.on #f_notas') && p.$('#modal').style.display !== 'block', true);
  escribir(p.w, p.$('#f_notas'), 'Visita el jueves');
  await espera(TIC * 4);
  comprobar('tras varios refrescos sigue abierta y con lo escrito',
    !!p.$('#crm-cajon.on') && p.$('#f_notas')?.value === 'Visita el jueves', true);
  p.$('#crm-cerrar').click(); await espera(20);
  comprobar('y se cierra con la ×', !!p.$('#crm-cajon.on'), false);
  p.w.close();
});

// (textoDe se define más abajo; aquí hace falta antes).
function leerTexto(p, sel){ return (p.$(sel)?.textContent || '').replace(/\s+/g, ' ').trim(); }
// ---------- 18/12 · De la Oficina al panel ----------
await seccion('Cliente · notas de un lead que escriben dos personas a la vez (SQL 582)', async () => {
  GUARDA_LEAD.length = 0; GUARDA_NOTAS.length = 0; NOTAS_LEAD.clear();
  const p = await entrarCliente(1400);
  await ir(p, 'embudo');
  p.$('.crm-fila[data-crmk="w7"]').click(); await espera(40);
  const base = p.$('#f_notas').value;
  const otra = (base ? base + '\n' : '') + 'Prefiere Chamberí', mia = (base ? base + '\n' : '') + 'Llamar el lunes';
  NOTAS_LEAD.set(7, otra);   // otra persona lo ha guardado desde otro ordenador mientras tanto
  escribir(p.w, p.$('#f_notas'), mia);
  await espera(1100);
  comprobar('manda lo que había al abrir la ficha', GUARDA_NOTAS.at(-1)?.p_base, base);
  comprobar('lo de las dos personas sale junto en la ficha', p.$('#f_notas').value, unirTextos(base, otra, mia));
  comprobar('y lo dice', /juntado con lo que ha escrito otra persona/.test(leerTexto(p, '#fnotas-est')), true);
  comprobar('las notas ya no van por mt_guardar_lead', GUARDA_LEAD.some(x => 'notas' in (x.p_campos || {})), false);
  escribir(p.w, p.$('#f_notas'), p.$('#f_notas').value + '\nYa tiene presupuesto');
  await espera(1100);
  comprobar('seguir escribiendo no borra lo de la otra persona',
    /Prefiere Chamberí/.test(NOTAS_LEAD.get(7)) && /Llamar el lunes/.test(NOTAS_LEAD.get(7)) && /Ya tiene presupuesto/.test(NOTAS_LEAD.get(7)), true);
  p.w.close();

});

await seccion('Cliente · tarjetas de aviso de lo nuevo, en cualquier pantalla', async () => {
  const p = await entrarCliente(1400);
  await espera(TIC);   // el canal se conecta en el primer refresco
  comprobar('escucha mensajes y leads', typeof p.w.__canal?.mensaje === 'function' && typeof p.w.__canal?.lead === 'function', true);
  await ir(p, 'agenda');
  p.w.__canal.lead({ payload: { id: 8, canal: 'web' } });
  await espera(60);
  const t1 = leerTexto(p, '.av-pila');
  comprobar('un lead nuevo saca su tarjeta, con el nombre y de dónde viene', /Persona 8/.test(t1) && /Lead nuevo · Formulario web/.test(t1), true);
  p.w.__canal.mensaje({ payload: { user_ref: PERSONAS[0].user_ref, papel: 'human' } });
  p.w.__canal.mensaje({ payload: { user_ref: PERSONAS[0].user_ref, papel: 'human' } });
  await espera(60);
  comprobar('varios mensajes de la misma persona: una sola tarjeta', p.w.document.querySelectorAll('.av-tarjeta:not(.av-mas)').length, 2);
  comprobar('que dice cuántos son', /2 mensajes nuevos · WhatsApp/.test(leerTexto(p, '.av-pila')) && /Persona 7/.test(leerTexto(p, '.av-pila')), true);
  p.w.__canal.mensaje({ payload: { user_ref: PERSONAS[2].user_ref, papel: 'ai' } });
  await espera(30);
  comprobar('lo que contesta el asistente no avisa', p.w.document.querySelectorAll('.av-tarjeta:not(.av-mas)').length, 2);
  p.w.__canal.lead({ payload: { id: 9, canal: 'google' } });
  p.w.__canal.lead({ payload: { id: 7, canal: 'meta' } });
  await espera(60);
  comprobar('como mucho 3 a la vez', p.w.document.querySelectorAll('.av-tarjeta:not(.av-mas)').length, 3);
  comprobar('y una cuarta dice cuántas más hay', leerTexto(p, '.av-mas b'), 'Y 1 aviso más');
  p.$('.av-tarjeta .av-abrir').click();   // la primera: el lead 8
  await espera(350);
  comprobar('al pulsarla se abre el lead en Leads', p.$('nav button[data-v="embudo"]')?.classList.contains('on') && !!p.$('#crm-cajon.on #f_notas'), true);
  comprobar('y esa tarjeta se va', /Persona 8/.test(leerTexto(p, '.av-pila')), false);
  p.$('.av-mas .av-x').click(); await espera(300);
  comprobar('la X de la cuarta cierra todas', p.w.document.querySelectorAll('.av-tarjeta').length, 0);
  // Viendo esa conversación no sale tarjeta
  await ir(p, 'convs');
  p.$(`.pers[data-c="${PERSONAS[0].user_ref}"]`).click(); await espera(40);
  p.w.__canal.mensaje({ payload: { user_ref: PERSONAS[0].user_ref, papel: 'human' } });
  await espera(40);
  comprobar('si ya está viendo esa conversación, no sale', p.w.document.querySelectorAll('.av-tarjeta').length, 0);
  p.w.close();
});

await seccion('Cliente · «Hay cambios nuevos» mientras se escribe', async () => {
  const p = await entrarCliente(1400);
  await espera(TIC);
  await ir(p, 'convs');
  const b = p.$('#buscar'); b.focus();
  p.w.__canal.mensaje({ payload: { user_ref: PERSONAS[1].user_ref, papel: 'human' } });
  await espera(500);
  comprobar('escribiendo, no se repinta pero sale «Hay cambios nuevos: actualizar»', leerTexto(p, '#av-cambios'), 'Hay cambios nuevos: actualizar');
  b.blur(); p.$('#av-cambios').click(); await espera(60);
  comprobar('al pulsarlo se pone al día y se va', !p.$('#av-cambios'), true);
  p.w.close();
});

await seccion('Cliente · sin conexión', async () => {
  const p = await entrarCliente(1400);
  let enLinea = false;
  Object.defineProperty(p.w.navigator, 'onLine', { get: () => enLinea, configurable: true });
  p.w.dispatchEvent(new p.w.Event('offline'));
  comprobar('sin red sale la franja arriba', !p.$('.av-red').hidden && /Sin conexión a internet/.test(leerTexto(p, '.av-red')), true);
  enLinea = true; p.w.dispatchEvent(new p.w.Event('online')); await espera(20);
  comprobar('al volver se quita', p.$('.av-red').hidden, true);
  comprobar('y dice «Conexión recuperada»', /Conexión recuperada/.test(leerTexto(p, '#cotoast')), true);
  p.w.close();
});

await seccion('Cliente · la sesión caduca con algo a medio escribir', async () => {
  const p = await entrarCliente(1400);
  p.w.__auth('SIGNED_IN', { user: { email: 'prueba@simpliaspain.com', app_metadata: { providers: ['email', 'google'] } } });
  await ir(p, 'embudo');
  p.$('.crm-fila[data-crmk="w7"]').click(); await espera(40);
  p.$('#f_notas').value = 'Esto no se puede perder';   // a medio escribir: aún sin guardar
  p.w.__auth('SIGNED_OUT', null);
  await espera(80);
  comprobar('no recarga: sale «Tu sesión ha caducado» encima', !!p.$('#ses-velo') && /Tu sesión ha caducado/.test(leerTexto(p, '#ses-velo')), true);
  comprobar(EN_RAIZ ? 'solo con contraseña (Google, apagado en producción)' : 'con contraseña y con Google', !!p.$('#ses-pw') && !!p.$('#ses-g') === !EN_RAIZ, true);
  comprobar('lo escrito sigue debajo', p.$('#f_notas')?.value, 'Esto no se puede perder');
  p.$('#ses-pw').value = 'mal'; p.$('#ses-form').dispatchEvent(new p.w.Event('submit', { bubbles: true, cancelable: true })); await espera(40);
  comprobar('con la contraseña mal lo dice y no se cierra', !!p.$('#ses-velo') && /Contraseña incorrecta/.test(leerTexto(p, '#ses-err')), true);
  p.$('#ses-pw').value = 'buena'; p.$('#ses-form').dispatchEvent(new p.w.Event('submit', { bubbles: true, cancelable: true })); await espera(60);
  comprobar('con la buena se cierra y sigue donde estaba', !p.$('#ses-velo') && p.$('#f_notas')?.value === 'Esto no se puede perder', true);

  if (EN_RAIZ){ p.w.close(); return; }
  // Con Google: se guarda lo escrito en la pestaña antes de ir
  p.w.__auth('SIGNED_OUT', null); await espera(40);
  p.$('#ses-g').click(); await espera(40);
  const v = JSON.parse(p.w.sessionStorage.getItem('sx-sesion-vuelta') || 'null');
  comprobar('con Google va a Google con la misma cuenta', p.w.__oauth?.provider === 'google' && p.w.__oauth?.options?.queryParams?.login_hint === 'prueba@simpliaspain.com', true);
  comprobar('y antes guarda lo escrito, la pantalla y el lead abierto',
    v?.vista === 'embudo' && v?.crm === 'w7' && v?.campos?.some(c => c.id === 'f_notas' && c.v === 'Esto no se puede perder'), true);
  p.w.close();

  // La vuelta de Google: otra carga del panel en la misma pestaña
  const q = await entrarCliente(1400, rpcCliente);
  q.w.sessionStorage.setItem('sx-sesion-vuelta', JSON.stringify({ ...v, email: '', t: Date.now() }));   // en la prueba USUARIO_EMAIL va vacío
  GUARDA_NOTAS.length = 0; NOTAS_LEAD.clear();   // lo de la sección de antes no cuenta
  await q.ev('sesRestaurar()'); await espera(1300);
  comprobar('al volver, en Leads con el mismo lead abierto', q.$('nav button[data-v="embudo"]')?.classList.contains('on') && !!q.$('#crm-cajon.on #f_notas'), true);
  comprobar('y lo escrito, otra vez en su sitio', q.$('#f_notas')?.value, 'Esto no se puede perder');
  comprobar('y se guarda', GUARDA_NOTAS.at(-1)?.p_notas, 'Esto no se puede perder');
  q.w.close();

  // Sin nada a medias: como siempre (no sale la ventana)
  const r = await entrarCliente(1400);
  r.w.__auth('SIGNED_IN', { user: { email: 'prueba@simpliaspain.com', app_metadata: { providers: ['email'] } } });
  try { r.w.__auth('SIGNED_OUT', null); } catch {}
  await espera(30);
  comprobar('sin nada a medias no sale la ventana (recarga como siempre)', !r.$('#ses-velo'), true);
  r.w.close();
});

// 01/12 (usuario): Leads es una sola lista. Sin selector de modos, aunque
// quede guardada una elección de antes, ni en el ordenador ni en el móvil.
await seccion('Leads · una sola lista, sin Tablero ni «Cola y espera»', async () => {
  for (const [ancho, guardado] of [[1400, 'tablero'], [390, 'lista']]){
    const p = await entrarCliente(ancho, rpcCliente, { guardado });
    await ir(p, 'embudo');
    const donde = ancho > 500 ? 'en el ordenador' : 'en el móvil';
    comprobar(`${donde} sale la lista`, !!p.$('#crm-tabla .crm-fila[data-crmk="w7"]'), true);
    comprobar(`${donde}, sin selector de modos ni tablero`,
      !p.$('[data-embmodo]') && !p.$('.crm-modos') && !p.$('.emb-cols') && !p.$('#lista-leads'), true);
    comprobar(`${donde}, la cabecera solo dice «Leads»`, leerTexto(p, '#crm-cab'), 'Leads');
    p.w.close();
  }
});

// Lo que daba el Tablero, ahora en la lista: la etapa de cada fila, moverla
// (mt_embudo_marcar y, en WhatsApp, mt_mover_lead) y el filtro por canal.
const MARCAS_PRUEBA = [], MOVIDOS = [];
function rpcMover(fn, a){
  if (fn === 'mt_embudo_marcar'){ const i = MARCAS_PRUEBA.findIndex(m => m.clave === a.p_clave);
    if (i >= 0) MARCAS_PRUEBA.splice(i, 1);
    if (a.p_etapa) MARCAS_PRUEBA.push({ clave:a.p_clave, etapa:a.p_etapa, cuando:ahora() }); return true; }
  if (fn === 'mt_embudo_marcas_leer') return MARCAS_PRUEBA.map(m => ({ ...m }));
  if (fn === 'mt_mover_lead'){ MOVIDOS.push(a); return true; }
  return rpcCliente(fn, a);
}
await seccion('Leads · la etapa de cada fila y moverla desde la lista', async () => {
  const p = await entrarCliente(1400, rpcMover);
  await ir(p, 'embudo');
  const etq = k => leerTexto(p, `.crm-fila[data-crmk="${k}"] .crm-etq`);
  comprobar('cada fila dice su etapa', etq('w7'), 'Preguntó');
  comprobar('la barra de etapas cuenta a quien solo preguntó', leerTexto(p, '[data-crmetapa="pregunto"] b'), '2');
  p.$('.crm-fila[data-crmk="w7"] button.crm-etq[data-embmover="w7"]').click(); await espera(20);
  const ops = [...p.w.document.querySelectorAll('#embmenu [data-embdest]')].map(b => b.textContent.trim());
  comprobar('la etapa abre «Mover a» sin la etapa en la que está', JSON.stringify(ops),
    JSON.stringify(['Dio sus datos', 'Visitó', 'Cliente', 'Perdido']));
  comprobar('y no abre la ficha', !!p.$('#crm-cajon.on'), false);
  p.$('#embmenu [data-embdest="visito"]').click(); await espera(40);
  comprobar('la fila pasa a «Visitó»', etq('w7'), 'Visitó');
  comprobar('se guarda para el equipo', JSON.stringify(MARCAS_PRUEBA.map(m => [m.clave, m.etapa])), JSON.stringify([['w:7', 'visito']]));
  comprobar('y en WhatsApp cambia la etapa del lead', JSON.stringify(MOVIDOS.map(m => [m.p_id, m.p_etapa])), JSON.stringify([[7, 'visita_hecha']]));
  await espera(TIC * 3);
  comprobar('tras varios refrescos sigue en su etapa nueva', etq('w7'), 'Visitó');
  p.$('[data-crmetapa="visito"]').click(); await espera(20);
  comprobar('la etapa de arriba filtra la lista', JSON.stringify([...p.w.document.querySelectorAll('.crm-fila[data-crmk]')].map(f => f.dataset.crmk)), JSON.stringify(['w7']));
  p.$('[data-crmetapa="visito"]').click(); await espera(20);
  // Desde la ficha, la línea de etapas mueve igual.
  p.$('.crm-fila[data-crmk="w9"]').click(); await espera(40);
  p.$('#crm-cajon [data-crmpaso="datos"]').click(); await espera(60);
  comprobar('la línea de etapas de la ficha también mueve', etq('w9'), 'Dio sus datos');
  comprobar('y la ficha sigue abierta', !!p.$('#crm-cajon.on #pficha .cf-pasos .ahora.datos'), true);
  MARCAS_PRUEBA.length = 0; MOVIDOS.length = 0;
  p.w.close();
});

await seccion('Leads · filtro por canal', async () => {
  const p = await entrarCliente(1400);
  await ir(p, 'embudo');
  const filas = () => p.w.document.querySelectorAll('.crm-fila[data-crmk]').length;
  // 01/12 (usuario): el canal se elige con casillas (uno, varios o todos).
  p.$('[data-crmmulti="canal"]').click(); await espera(10);
  const canales = [...p.w.document.querySelectorAll('#crm-pop [data-crmop="canal"]')].map(o => o.value);
  comprobar('el desplegable de canal está, con casillas y WhatsApp', canales.includes('whatsapp'), true);
  comprobar('todas las filas dicen su canal', [...p.w.document.querySelectorAll('.crm-fila[data-crmk] .crm-can')].every(c => /WhatsApp/.test(c.textContent)), true);
  const casilla = v => p.w.document.querySelector(`#crm-pop [data-crmop="canal"][value="${v}"]`);
  const marca = v => { const c = casilla(v); c.checked = !c.checked; c.dispatchEvent(new p.w.Event('change', { bubbles:true })); };
  marca('whatsapp'); await espera(20);
  comprobar('WhatsApp: los tres', filas(), 3);
  comprobar('el botón dice el canal elegido', /WhatsApp/.test(leerTexto(p, '[data-crmmulti="canal"]')), true);
  comprobar('y ofrece quitar el filtro', !!p.$('[data-crmlimpiar]'), true);
  comprobar('el desplegable sigue abierto para marcar más', !!p.$('#crm-pop'), true);
  p.$('#crm-pop [data-crmopcerrar]').click(); await espera(10);
  comprobar('«Listo» lo cierra', !!p.$('#crm-pop'), false);
  p.$('[data-crmmulti="canal"]').click(); await espera(10);
  comprobar('al abrirlo otra vez, WhatsApp sigue marcado', casilla('whatsapp')?.checked, true);
  marca('whatsapp'); await espera(20);
  comprobar('al desmarcarlo vuelven todos y el botón dice «Todos»', filas() === 3 && /Todos/.test(leerTexto(p, '[data-crmmulti="canal"]')), true);
  marca('whatsapp'); await espera(20);
  p.$('#crm-pop [data-crmoptodos]').click(); await espera(20);
  comprobar('«Todos» desmarca todo', casilla('whatsapp')?.checked === false && /Todos/.test(leerTexto(p, '[data-crmmulti="canal"]')), true);
  marca('whatsapp'); await espera(20); p.$('#crm-tabla').click(); await espera(10);
  comprobar('pulsar fuera lo cierra', !!p.$('#crm-pop'), false);
  p.$('[data-crmlimpiar]').click(); await espera(20);
  comprobar('«Quitar filtros» los vuelve a enseñar', filas(), 3);
  p.w.close();
});

await seccion('Cliente · Latido, el mapa', async () => {
  const p = await entrarCliente(1400);
  await espera(60);
  const n = p.MAPAS.length;
  comprobar('el mapa se monta', n >= 1, true);
  const m = p.MAPAS[n - 1];
  const encuadres = m.encuadres;
  await espera(TIC * 4);
  comprobar('tras varios refrescos es el MISMO mapa', p.MAPAS.length === n && !m.eliminado, true);
  comprobar('y no ha vuelto al encuadre inicial', m.encuadres, encuadres);
  comprobar('su contenedor sigue en la página', m.cont.isConnected, true);
  p.w.close();
});

/* ============================================================
   EL LATIDO NO SE QUEDA NUNCA EN EL ESQUELETO

   El 11 de octubre el Latido dejó de cargar en todos los dispositivos:
   un mensaje recibido en domingo llega como día 7 (isodow) y la
   rejilla de «Cuándo escriben» va de 0 a 6. Aquel error, y cualquier
   otro de cualquier bloque o de la red, cortaba la pantalla entera y
   la dejaba en gris sin decir nada. Aquí se prueba el domingo, y que
   ningún fallo —de un bloque, de una lectura, de la red entera, o una
   lectura que no contesta— deje la pantalla así.
   ============================================================ */
const FALLO = { tipo:null, fns:new Set() };
// Todo lo que pide el Latido en cada carga (función `datos` de index.html).
// Desde el 30/11 también mt_actividad_personas (SQL 111), mt_mi_demanda
// (SQL 211, «No se les pudo dar») y mt_mi_lista_espera; y los contactos.
const LATIDO_LECTURAS = ['mt_mis_contactos','mt_conversaciones_lista','mt_resumen','mt_por_hora',
  'mt_tiempo_respuesta','mt_actividad','mt_demanda','mt_patron_horario','mt_mis_numeros',
  'mt_actividad_personas','mt_mi_demanda','mt_mi_lista_espera',
  // 06/12 (SQL 490): «De qué te preguntan» y «Lo que no supo contestar».
  'mt_mis_temas'];
const TEMASQ = () => ({ ok:true, total:3, apunta_desde:ahora(), preguntas_total:3,
  temas:[{ clave:'precios', nombre:'Precios', conversaciones:2 }, { clave:'visitas', nombre:'Visitas', conversaciones:1 },
         { clave:'parking', nombre:'Parking', conversaciones:0 }],
  preguntas:[{ pregunta:'¿Tenéis parking para motos?', veces:2, ultima:ahora(), tema:'Parking',
               gente:[{ user_ref:PERSONAS[0].user_ref, nombre:PERSONAS[0].nombre, cuando:ahora() }] },
             { pregunta:'¿Hay duchas?', veces:1, ultima:ahora(), tema:null, gente:[] }] });
let PATRON = [{ dia:1, hora:10, mensajes:3 }, { dia:7, hora:12, mensajes:2 }];
let BLOQUE_ROTO = false;
const INCID_PANEL = [];
const CONVS_LATIDO = PERSONAS.map((p, i) => ({ user_ref:p.user_ref, mensajes:4,
  del_cliente:2, del_asistente:2, primera_en:ahora(), ultima_en:ahora(),
  interes:i === 0, contacto:false, friccion:false, sin_respuesta:false, historico:false, seq:i }));

// Retraso por lectura, para provocar respuestas que llegan tarde.
let RETRASO = () => 0;
// El recuento de mensajes sale del periodo pedido y de EXTRA: así se ve
// qué periodo se ha pintado y si un dato nuevo ha llegado a la pantalla.
// Desde el 27/11 el Latido pide por días enteros contando hoy (p_desde =
// medianoche de hace N-1 días): «Hoy» → 1 día → 48 mensajes; «Semana» →
// 7 días → 336. Antes iba por horas (24 h / 168 h) y daba lo mismo.
let EXTRA = 0;
const diasDe = a => Math.max(1, Math.ceil((Date.now() - new Date(a.p_desde || Date.now()).getTime()) / 864e5));
const LLAMADAS_LAT = [];
const GENTE_PEDIDAS = [];
const GENTE_RESP_BASE = a => ({ ok:true, bloque:a.p_bloque, clave:a.p_clave, conversaciones:3, personas:2, mas:false, gente:[
  { user_ref:PERSONAS[0].user_ref, nombre:PERSONAS[0].nombre, telefono:PERSONAS[0].telefono, canal:'whatsapp_cloud',
    ultima:ahora(), conversaciones:2, frase:'Me interesa un despacho para 4', lead:42 },
  { user_ref:'cw-xyz', nombre:null, telefono:null, canal:'chat_web', ultima:ahora(), conversaciones:1, frase:'¿Qué precio tiene?', lead:null }] });
let GENTE_RESP = GENTE_RESP_BASE;
async function rpcLatido(fn, a){
  LLAMADAS_LAT.push(fn);
  const ms = RETRASO(fn, a); if (ms) await espera(ms);
  if (FALLO.fns.has(fn)){
    if (FALLO.tipo === 'cuelga') return new Promise(() => {});
    return { __fallo: FALLO.tipo };
  }
  switch (fn){
    case 'mt_conversaciones_lista': return CONVS_LATIDO.map(c => ({ ...c }));
    // Desde el 27/11 los tres indicadores salen de aquí (personas y
    // conversaciones incluidas), ya filtrados por el periodo.
    case 'mt_resumen': { const h = 24 * diasDe(a);
      return [{ mensajes: 2 * h + EXTRA, del_cliente: h + EXTRA, del_asistente: h,
                personas: CONVS_LATIDO.length, conversaciones: CONVS_LATIDO.length }]; }
    case 'mt_por_hora': return [{ tramo:ahora(), mensajes:3 }];
    case 'mt_tiempo_respuesta': return [{ fuente:'agente', muestras:30, mediana_s:3.2 }];
    case 'mt_actividad': return [{ user_ref:PERSONAS[0].user_ref, papel:'human',
                                   contenido:'Busco despacho', cuando:ahora() }];
    // «Últimas conversaciones» (SQL 111): la última frase de cada persona.
    case 'mt_actividad_personas': return [{ user_ref:PERSONAS[0].user_ref, nombre:PERSONAS[0].nombre,
                                   telefono:PERSONAS[0].telefono, ultima:ahora(), texto:'Busco despacho', papel:'human' }];
    case 'mt_patron_horario': return PATRON.map(x => ({ ...x }));
    case 'mt_mis_temas': return TEMASQ();
    // 21/12 (SQL 607): quiénes son las personas de una barra.
    case 'mt_latido_gente': GENTE_PEDIDAS.push(a); return GENTE_RESP(a);
    case 'mt_registrar_incidencia': INCID_PANEL.push(a); return 1;
    case 'mt_demanda': {
      const d = rpcCliente(fn, a);
      // Un valor que ninguna cuenta puede usar: el bloque de servicios
      // revienta al pintarlo. Así se prueba que no arrastra a los demás.
      return BLOQUE_ROTO
        ? [{ categoria:'servicio', nombre:'Roto', conversaciones:Symbol('x'), generico:false }, ...d]
        : d;
    }
  }
  return rpcCliente(fn, a);
}
const sinFallos = () => { FALLO.tipo = null; FALLO.fns.clear(); RETRASO = () => 0; EXTRA = 0; };
// Para el refresco automático: lo que se compruebe después lo ha hecho
// el botón o la acción que se prueba, no el reloj.
const pararReloj = p => { p.w.__relojParado = true; };
// Adelanta el reloj del panel (Date.now) sin esperar de verdad: para lo
// que va por tiempo transcurrido y no por temporizador, como las lecturas
// pesadas del Latido, que se piden como mucho cada 2 minutos (LAT_PESADO_MS).
const adelantar = (p, ms) => { const antes = p.w.Date.now.bind(p.w.Date); p.w.Date.now = () => antes() + ms; };
const pieConvs = p => textoDe(p, '.kpis .kpi:nth-child(2) .pie');
const latidoPintado = p => !!p.$('#vista .kpis');
const textoDe = (p, sel) => (p.$(sel)?.textContent || '').replace(/\s+/g, ' ').trim();

for (const ancho of [390, 1400]){
  await seccion(`Latido · un mensaje en domingo (${ancho === 390 ? 'móvil' : 'ordenador'})`, async () => {
    sinFallos();
    const p = await entrarCliente(ancho, rpcLatido);
    comprobar('el Latido se pinta, no se queda en el esqueleto', latidoPintado(p), true);
    const filas = [...p.w.document.querySelectorAll('.mfila')];
    const dom = filas.find(f => f.querySelector('.md')?.textContent === 'Dom');
    comprobar('«Cuándo escriben» tiene la fila del domingo, la última',
      filas[filas.length - 1] === dom && !!dom, true);
    comprobar('y en ella el mensaje de las 12:00',
      !!dom && [...dom.querySelectorAll('.mc')].some(c => c.title === 'Dom, 12:00, 2 mensajes'), true);
    comprobar('el lunes sigue en su sitio',
      [...p.w.document.querySelectorAll('.mc')].some(c => c.title === 'Lun, 10:00, 3 mensajes'), true);
    p.w.close();
  });
}

await seccion('Latido · De qué te preguntan (SQL 490)', async () => {
  sinFallos();
  let p = await entrarCliente(1400, rpcLatido);
  comprobar('sale la fila, y sin «Lo que no supo contestar» (26/12)', !!p.$('#p-temasq') && !p.$('#p-nosupo') && !/no supo contestar|No se les pudo dar/i.test(textoDe(p, '#vista')), true);
  comprobar('los temas con su cifra sobre las conversaciones', /Precios\s*(Ver\s*)?2 de 3/.test(textoDe(p, '#p-temasq')), true);
  comprobar('un tema sin conversaciones no sale', /Parking/.test(textoDe(p, '#p-temasq')), false);
  // 22/12 (usuario): el Latido limpio enseña todos los bloques, en el orden de siempre y sin botón de más o menos datos
  const orden = ['.kpis', '.lat-graf', '#psen', '#p-servicio', '#p-ubicacion', '#p-numeros', '#p-temasq', '.mapa', '.feed'].map(s => p.$('.lat ' + s)).filter(Boolean);
  comprobar('los bloques, en su orden de siempre', orden.length >= 6 && orden.every((e, i) => !i || !!(orden[i - 1].compareDocumentPosition(e) & 4)), true);
  comprobar('sin elegir entre más y menos datos', !!p.$('#lat-mas'), false);
  p.w.close();

  sinFallos(); FALLO.tipo = 'error'; FALLO.fns.add('mt_mis_temas');
  p = await entrarCliente(390, rpcLatido);
  comprobar('si no llega, el Latido se pinta igual', latidoPintado(p), true);
  comprobar('y el bloque lo dice con su título',
    /De qué te preguntan\s*No ha llegado este dato/.test(textoDe(p, '#vista')), true);
  p.w.close();
  sinFallos();
});

await seccion('Latido · al pulsar una barra, quiénes son (SQL 607)', async () => {
  sinFallos(); GENTE_PEDIDAS.length = 0;
  let p = await entrarCliente(1400, rpcLatido);
  pararReloj(p);
  const bSen = p.$('#psen .bfila[data-gente="senal"][data-clave="interes"]');
  comprobar('la barra de interés (con cifra) se puede pulsar', !!bSen && bSen.getAttribute('role'), 'button');
  comprobar('una barra a cero no se puede pulsar', !!p.$('#psen .bfila[data-gente="senal"][data-clave="friccion"]'), false);
  bSen.click(); await espera(TIC);
  comprobar('pide la lista con el bloque y la clave', GENTE_PEDIDAS.at(-1)?.p_bloque + '/' + GENTE_PEDIDAS.at(-1)?.p_clave, 'senal/interes');
  comprobar('se despliega debajo, con la cabecera', /3 conversaciones · 2 personas/.test(textoDe(p, '#psen .gente-lista')), true);
  comprobar('cada fila con nombre, canal y frase', /WhatsApp.*«Me interesa un despacho para 4»/.test(textoDe(p, '#psen .gente-lista')), true);
  comprobar('sin nombre, sale el identificador', /cw-xyz/.test(textoDe(p, '#psen .gente-lista')), true);
  comprobar('«Ver ficha» solo si hay lead', p.w.document.querySelectorAll('#psen .gente-ficha').length, 1);
  comprobar('aria-expanded se pone a true', bSen.getAttribute('aria-expanded'), 'true');
  p.$('#psen .gente-lista .dem-quien').click(); await espera(TIC);
  comprobar('pulsar a la persona abre su conversación', p.$('#modal')?.style.display, 'block');
  p.$('#modal').style.display = 'none';
  p.$('#psen .bfila[data-gente="senal"][data-clave="interes"]').click(); await espera(50);
  comprobar('pulsar otra vez la cierra', !!p.$('#psen .gente-lista'), false);
  const bTema = p.$('#p-temasq .bfila[data-gente="tema"][data-clave="precios"]');
  comprobar('los temas también se pueden pulsar, con su clave', !!bTema, true);
  bTema?.click(); await espera(TIC);
  comprobar('el tema pide su lista', GENTE_PEDIDAS.at(-1)?.p_bloque + '/' + GENTE_PEDIDAS.at(-1)?.p_clave, 'tema/precios');
  comprobar('el tema no filtra por persona', GENTE_PEDIDAS.at(-1)?.p_persona, null);
  p.w.close();

  // Con una lista abierta, el refresco del Latido la vuelve a poner y los demás bloques no se
  // enganchan a ella; «Ver todo» de «Lo que no supo contestar» deja vivas las barras de temas.
  GENTE_RESP = a => ({ ok:true, bloque:a.p_bloque, clave:a.p_clave, conversaciones:12, personas:12, mas:false,
    gente:Array.from({ length:12 }, (_, i) => ({ user_ref:'p' + i, nombre:'Persona ' + i, canal:'chat_web', ultima:ahora(), conversaciones:1, frase:'hola', lead:null })) });
  p = await entrarCliente(1400, rpcLatido);
  p.$('#psen .bfila[data-gente="senal"][data-clave="interes"]').click(); await espera(TIC);
  await espera(TIC * 3);   // refrescos de verdad (reloj sin parar)
  comprobar('tras el refresco, la lista sigue abierta', /12 conversaciones · 12 personas/.test(textoDe(p, '#psen .gente-lista')), true);
  const filaSen = !!p.$('#psen'), filaTemas = !!p.$('#p-temasq');
  p.$('#psen .gente-lista [data-gente-todo]')?.click(); await espera(50);
  comprobar('«Ver todo» de la lista enseña las 12', p.w.document.querySelectorAll('#psen .gente-lista .gente-fila').length, 12);
  comprobar('y no se lleva por delante ningún bloque', !!p.$('#psen') === filaSen && !!p.$('#p-temasq') === filaTemas, true);
  pararReloj(p);
  p.$('#pq-mas')?.click(); await espera(50);
  const bT = p.$('#p-temasq .bfila[data-gente="tema"][data-clave="precios"]');
  bT?.click(); await espera(TIC);
  comprobar('tras «Ver todo» de preguntas, los temas se siguen pulsando', !!p.$('#p-temasq .gente-lista'), true);
  p.w.close();
  GENTE_RESP = GENTE_RESP_BASE;

  // Si la lectura falla: lo dice y deja reintentar (no una lista vacía como si fueran cero).
  sinFallos(); FALLO.tipo = 'error'; FALLO.fns.add('mt_latido_gente');
  p = await entrarCliente(390, rpcLatido); pararReloj(p);
  p.$('#psen .bfila[data-gente="senal"][data-clave="interes"]').click(); await espera(TIC);
  comprobar('si falla, lo dice', /No se ha podido cargar la lista/.test(textoDe(p, '#psen .gente-lista')), true);
  FALLO.fns.clear();
  p.$('#psen .gente-lista [data-gente-otra]').click(); await espera(TIC);
  comprobar('y «Reintentar» la trae', /3 conversaciones · 2 personas/.test(textoDe(p, '#psen .gente-lista')), true);
  p.w.close();
  sinFallos();
});

await seccion('Latido · una lectura falla y luego vuelve', async () => {
  sinFallos(); FALLO.tipo = 'error'; FALLO.fns.add('mt_por_hora');
  const p = await entrarCliente(390, rpcLatido);
  comprobar('el Latido se pinta igual', latidoPintado(p), true);
  comprobar('arriba dice qué falta', /Falta un dato: el cardiograma/.test(textoDe(p, '.lfalta')), true);
  comprobar('el cardiograma no dice «Sin mensajes» (sería falso)',
    /Sin mensajes en este periodo/.test(textoDe(p, '#vista')), false);
  comprobar('los indicadores que sí han llegado tienen su cifra',
    textoDe(p, '.kpi .num'), '3');
  sinFallos();
  await espera(TIC * 3);
  comprobar('cuando vuelve, el aviso desaparece solo', !!p.$('.lfalta'), false);
  comprobar('y el cardiograma aparece', !!p.$('#graf'), true);
  p.w.close();
});

// Desde el 27/11 los tres indicadores salen de mt_resumen (antes «Personas
// atendidas» y «Respuestas de la IA» se contaban con la lista de
// conversaciones). Falla también esa lectura para seguir probando lo mismo.
await seccion('Latido · un dato que no llega no es un cero', async () => {
  sinFallos(); FALLO.tipo = 'error'; FALLO.fns.add('mt_conversaciones_lista'); FALLO.fns.add('mt_resumen');
  const p = await entrarCliente(390, rpcLatido);
  const pend = [...p.w.document.querySelectorAll('.kpi.pend .lab')].map(e => e.textContent);
  comprobar('«Personas atendidas» enseña «—», no 0', pend.includes('Personas atendidas'), true);
  comprobar('«Respuestas de la IA» también', pend.includes('Respuestas de la IA'), true);
  comprobar('el bloque de señales dice que no ha llegado',
    /No ha llegado este dato/.test(textoDe(p, '#vista')), true);
  p.w.close();
});

await seccion('Latido · un refresco sin red no estropea lo que hay', async () => {
  sinFallos(); INCID_PANEL.length = 0;
  const p = await entrarCliente(390, rpcLatido);
  const antes = textoDe(p, '.kpis');
  FALLO.tipo = 'red'; LATIDO_LECTURAS.forEach(f => FALLO.fns.add(f));
  await espera(TIC * 3);
  comprobar('el Latido sigue con los últimos datos', latidoPintado(p) && textoDe(p, '.kpis') === antes, true);
  comprobar('y avisa de que no están actualizados', /Sin actualizar/.test(textoDe(p, '.lfalta')), true);
  comprobar('un corte de red no se registra como incidencia',
    INCID_PANEL.some(i => /^rpc_/.test(i.p_codigo)), false);
  sinFallos();
  await espera(TIC * 3);
  comprobar('cuando vuelve la red, el aviso se va solo', !!p.$('.lfalta'), false);
  p.w.close();
});

// Desde el 27/11 no hay botones de 24 h y 7 días: un periodo arriba para
// todo el Latido (Hoy / Semana / Mes / Año / Todo), que abre en «Semana».
await seccion('Latido · abre en Semana (7 días)', async () => {
  sinFallos();
  const p = await entrarCliente(390, rpcLatido);
  comprobar('el botón «Semana» sale marcado', p.$('.rg[data-per="semana"]')?.classList.contains('on'), true);
  comprobar('y el de «Hoy» no', p.$('.rg[data-per="dia"]')?.classList.contains('on'), false);
  comprobar('las cifras son las de 7 días (336 mensajes)', /^336 mensajes/.test(pieConvs(p)), true);
  p.w.close();
});

await seccion('Latido · una lectura falla SIEMPRE y las demás cambian', async () => {
  sinFallos();
  const p = await entrarCliente(390, rpcLatido);
  comprobar('empieza con 336 mensajes', /^336 mensajes/.test(pieConvs(p)), true);
  FALLO.tipo = 'error'; FALLO.fns.add('mt_patron_horario');
  EXTRA = 10;
  LLAMADAS_LAT.length = 0;
  await espera(TIC * 4);
  comprobar('lo que cambia llega a la pantalla (no se congela)', /^346 mensajes/.test(pieConvs(p)), true);
  comprobar('«Cuándo escriben» sigue con lo último que llegó', !!p.$('.mfila'), true);
  // 30/11: el patrón horario, la lista de conversaciones y los contactos
  // se piden como mucho cada 2 minutos en el refresco automático.
  comprobar('antes de 2 minutos el refresco no vuelve a pedir el patrón horario',
    LLAMADAS_LAT.includes('mt_patron_horario'), false);
  adelantar(p, 121000);
  await espera(TIC * 2);
  comprobar('pasados 2 minutos lo pide, y el aviso dice que no está actualizado',
    /Sin actualizar: cuándo escriben/.test(textoDe(p, '.lfalta')), true);
  sinFallos();
  p.w.close();
});

await seccion('Latido · cambiar el rango con una lectura caída', async () => {
  sinFallos();
  const p = await entrarCliente(390, rpcLatido);
  pararReloj(p);
  FALLO.tipo = 'error'; FALLO.fns.add('mt_resumen');
  // Hoy el periodo es Hoy/Semana/…, y el indicador sin dato dice
  // «No ha llegado el dato» (antes «Sin el recuento de mensajes»).
  p.$('.rg[data-per="dia"]').click();
  await espera(80);
  comprobar('el botón «Hoy» queda marcado', p.$('.rg[data-per="dia"]')?.classList.contains('on'), true);
  comprobar('el recuento de la semana NO se hace pasar por el de hoy',
    pieConvs(p), 'No ha llegado el dato');
  comprobar('y arriba dice qué falta', /Falta un dato: el recuento de mensajes/.test(textoDe(p, '.lfalta')), true);
  sinFallos();
  p.$('#lreint').click();
  await espera(80);
  comprobar('«Reintentar ahora» del aviso lo trae', /^48 mensajes/.test(pieConvs(p)) && !p.$('.lfalta'), true);
  p.w.close();
});

await seccion('Latido · una respuesta que llega tarde no pisa a la nueva', async () => {
  sinFallos();
  const p = await entrarCliente(390, rpcLatido);
  pararReloj(p);
  // El refresco de la semana tarda; mientras, se pide «Hoy».
  RETRASO = (fn, a) => fn === 'mt_resumen' && diasDe(a) === 7 ? 250 : 0;
  p.ev('pintarLatido(true)');
  await espera(20);
  p.$('.rg[data-per="dia"]').click();
  await espera(450);
  comprobar('se queda lo de hoy, lo último que se pidió',
    /^48 mensajes/.test(pieConvs(p)) && p.$('.rg[data-per="dia"]')?.classList.contains('on'), true);
  sinFallos();
  p.w.close();
});

await seccion('Latido · cambiar de pestaña a mitad de carga', async () => {
  sinFallos();
  const p = await entrarCliente(390, rpcLatido);
  pararReloj(p);
  RETRASO = fn => fn === 'mt_conversaciones_lista' ? 200 : 0;
  p.$('nav button[data-v="latido"]').click();
  await espera(20);
  RETRASO = () => 0;
  p.$('nav button[data-v="convs"]').click();
  await espera(400);
  comprobar('se ve Conversaciones, no el Latido encima',
    !!p.$('#pconvs') && !latidoPintado(p), true);
  p.w.close();
});

await seccion('Escrituras · no se cortan a los 20 s', async () => {
  // Sobre el texto: esperar 20 s por cada escritura alargaría la batería
  // sin probar nada más.
  const m = fs.readFileSync(INDEX, 'utf8').match(/const ESCRITURAS = new Set\(\[([^\]]*)\]\)/);
  const esc = new Set((m ? m[1] : '').match(/mt_[a-z_]+/g) || []);
  for (const f of ['mt_apuntar_toque','mt_guardar_lead','mt_mover_lead','mt_guardar_ajustes','mt_guardar_parametros',
                   'mt_pausar','mt_reanudar','mt_excluir','mt_incluir','mt_deshacer_evento','mt_editar_evento'])
    comprobar(`${f} va sin tiempo máximo`, esc.has(f), true);
  comprobar('las lecturas sí lo tienen', esc.has('mt_resumen') || esc.has('mt_patron_horario'), false);
});

await seccion('Latido · sin red al entrar, y la red vuelve', async () => {
  sinFallos(); FALLO.tipo = 'lanza'; LATIDO_LECTURAS.forEach(f => FALLO.fns.add(f));
  const p = await entrarCliente(390, rpcLatido);
  comprobar('no se queda en el esqueleto: dice qué pasa',
    /No se ha podido cargar el Latido/.test(textoDe(p, '#vista')), true);
  comprobar('y ofrece reintentar', !!p.$('#lreint'), true);
  sinFallos();
  pararReloj(p);
  p.$('#lreint').click();
  await espera(80);
  comprobar('«Reintentar ahora» trae el Latido', latidoPintado(p), true);
  p.w.close();
});

await seccion('Latido · la red vuelve sola, sin tocar nada', async () => {
  sinFallos(); FALLO.tipo = 'error'; LATIDO_LECTURAS.forEach(f => FALLO.fns.add(f));
  const p = await entrarCliente(390, rpcLatido);
  comprobar('empieza con el aviso', /No se ha podido cargar el Latido/.test(textoDe(p, '#vista')), true);
  sinFallos();
  await espera(TIC * 3);
  comprobar('el refresco automático lo trae', latidoPintado(p), true);
  p.w.close();
});

await seccion('Latido · un bloque que falla no se lleva los demás', async () => {
  sinFallos(); BLOQUE_ROTO = true; INCID_PANEL.length = 0;
  const p = await entrarCliente(390, rpcLatido);
  BLOQUE_ROTO = false;
  comprobar('el Latido se pinta', latidoPintado(p), true);
  comprobar('el bloque roto lo dice en su sitio',
    /No se ha podido mostrar este bloque/.test(textoDe(p, '#vista')), true);
  comprobar('los demás bloques están', !!p.$('#graf') && !!p.$('.mfila') && !!p.$('.feed'), true);
  comprobar('y el fallo llega al maestro como incidencia crítica',
    INCID_PANEL.some(i => /^latido_/.test(i.p_codigo) && i.p_severidad === 'critico'), true);
  p.w.close();
});

await seccion('Latido · una lectura que no contesta nunca (tarda 20 s)', async () => {
  sinFallos(); FALLO.tipo = 'cuelga'; FALLO.fns.add('mt_resumen');
  const p = await entrarCliente(390, rpcLatido);
  comprobar('a los 20 s se pinta igual', latidoPintado(p), true);
  comprobar('y dice qué no ha llegado',
    /Falta un dato: el recuento de mensajes/.test(textoDe(p, '.lfalta')), true);
  sinFallos();
  p.w.close();
});

await seccion('Entrada · sin conexión no es «sin cliente»', async () => {
  sinFallos(); FALLO.tipo = 'lanza'; FALLO.fns.add('mt_mi_config');
  const p = await entrarCliente(390, rpcLatido);
  const t = textoDe(p, '#vista');
  comprobar('dice que no ha podido conectar', /No se ha podido conectar con el servicio/.test(t), true);
  comprobar('y no que la cuenta no tiene cliente', /no tiene ningún cliente/.test(t), false);
  sinFallos();
  p.$('#arreint').click();
  await espera(80);
  comprobar('«Reintentar» entra al Latido', latidoPintado(p), true);
  p.w.close();
});

/* ============================================================
   REVISIÓN DEL 14/10: LO QUE SE VERÍA EN UNA DEMOSTRACIÓN
   ============================================================ */
// Un rpc del cliente con piezas que se pueden cambiar por prueba.
let NUEVO = false, SOLO_LECTURA = false, CITAS = [], PAUSA_AUTO = false, MSG_LINEAS = false;
// Parámetros de cálculo: lo que se mandó a guardar, y si la base ya
// tiene la 119 (sin ella se salta los tres datos sin dar error).
let GUARDADO = null, SERVIDOR_119 = true, NUMEROS_SIN_PARAMS = false;
// La 120: los parámetros con su propia función. GUARDO_CON dice cuál se usó.
let SERVIDOR_120 = true, GUARDO_CON = null;
// La lista de espera (121): lo que devuelve, y si el servidor ya la tiene.
const hace = d => new Date(Date.now() - d * 864e5).toISOString();
const ESPERA_BASE = () => [
  { id:'e-1', user_ref:'34611100001@s.whatsapp.net', nombre:'Marta Ruiz', email:'marta@empresa.es',
    telefono:'34611100001', centros:['Velázquez','Serrano'], personas:4, tipo:'despacho', presupuesto:1500,
    resumen:'Despacho para 4 en Velázquez, desde noviembre', estado:'activa', creado_en:hace(9),
    avisado_en:null, caduca_en:hace(-81), avisos:0, lead_id:null },
  { id:'e-2', user_ref:PERSONAS[1].user_ref, nombre:'Persona 8', email:'p8@empresa.es', telefono:PERSONAS[1].telefono,
    centros:['Las Tablas'], personas:2, tipo:null, presupuesto:null, resumen:null, estado:'activa',
    creado_en:hace(3), avisado_en:null, caduca_en:hace(-87), avisos:0, lead_id:PERSONAS[1].id },
  { id:'e-3', user_ref:'34611100003@s.whatsapp.net', nombre:null, email:'x@y.es', telefono:'34611100003',
    centros:['Serrano'], personas:1, tipo:'puesto', presupuesto:null, resumen:null, estado:'avisada',
    creado_en:hace(30), avisado_en:hace(2), caduca_en:hace(-60), avisos:1, lead_id:null }];
let ESPERA_DEMO = ESPERA_BASE(), SIN_ESPERA = false;
let AJUSTES = { email_avisos:['comercial@oficinasya.es'] };
const NUEVA = { user_ref:'34699999999@s.whatsapp.net', nombre:'Carmen Nueva', telefono:'34699999999' };
async function rpcDemo(fn, a){
  if (fn === 'mt_mi_config') return [{ slug:'oficinasya', nombre:'Oficinas YA!', rol: SOLO_LECTURA ? 'viewer' : 'admin',
                                       puede_escribir: !SOLO_LECTURA, ajustes:{} }];
  if (fn === 'mt_mis_citas') return CITAS.map(c => ({ ...c }));
  if (fn === 'mt_resumen_servicio') return [{ cliente:'Oficinas YA!', slug:'oficinasya', canal:'whatsapp_evolution',
    alta:'2026-06-02T00:00:00Z', conversaciones:3, mensajes:12, contactos:3, usuarios:2, ubicaciones:2, servicios:1,
    zona_horaria:'Europe/Madrid', rol: SOLO_LECTURA ? 'viewer' : 'admin', puede_escribir: !SOLO_LECTURA,
    ajustes:{ ...AJUSTES } }];
  if (fn === 'mt_mi_lista_espera')
    return SIN_ESPERA ? { __fallo:'sinfuncion' } : ESPERA_DEMO.map(e => ({ ...e }));
  if (fn === 'mt_guardar_parametros'){
    if (!SERVIDOR_120) return { __fallo:'sinfuncion' };
    GUARDADO = a.p_valores; GUARDO_CON = fn;
    AJUSTES = { ...AJUSTES, ...a.p_valores };
    return { ...AJUSTES };
  }
  if (fn === 'mt_guardar_ajustes'){
    GUARDADO = a.p_ajustes; GUARDO_CON = fn;
    const nuevos = { ...a.p_ajustes };
    if (!SERVIDOR_119 && !SOLO_LECTURA)
      for (const k of ['ticket_medio_eur','minutos_por_conversacion','coste_hora_eur']) delete nuevos[k];
    AJUSTES = { ...AJUSTES, ...nuevos };
    return { ...AJUSTES };
  }
  if (fn === 'mt_mis_numeros' && NUMEROS_SIN_PARAMS)
    return [{ conversaciones:12, tiempo_eur:0, ganados:0, ventas_eur:0, fuera_horario:3,
              fuera_horario_eur:0, coste_hora:null, minutos_por_conv:null, ticket_medio:null,
              faltan:['ticket','minutos','coste_hora'] }];
  const r = await rpcLatido(fn, a);
  if (r && r.__fallo) return r;
  if (fn === 'mt_mis_contactos'){
    const l = (r || []).map(c => ({ ...c }));
    if (PAUSA_AUTO) l[0] = { ...l[0], pausado_hasta: new Date(Date.now() + 2*36e5).toISOString(), pausado_por:'humano' };
    return NUEVO ? [...l, { ...NUEVA, mensajes:1, ultima:ahora() }] : l;
  }
  if (fn === 'mt_actividad' && NUEVO)
    return [{ user_ref:NUEVA.user_ref, nombre:NUEVA.nombre, papel:'human', contenido:'Hola, busco oficina', cuando:ahora() }];
  if (fn === 'mt_actividad_personas' && NUEVO)
    return [{ user_ref:NUEVA.user_ref, nombre:NUEVA.nombre, telefono:NUEVA.telefono, ultima:ahora(),
              texto:'Hola, busco oficina', papel:'human' }, ...r];
  if (/^mt_mensajes_contacto2?$/.test(fn) && a.p_user_ref === NUEVA.user_ref)
    return [{ papel:'human', contenido:'Hola, busco oficina', cuando:ahora() }];
  if (/^mt_mensajes_contacto2?$/.test(fn) && MSG_LINEAS && a.p_user_ref === PERSONAS[0].user_ref)
    return [{ papel:'ai', contenido:'Tenemos:\nSala A\nSala B', cuando:ahora() }];
  return r;
}
// Cerrar una prueba sin dejar nada a medias: con la red lenta simulada,
// lo que aún esté esperando seguiría ejecutándose sobre una ventana ya
// cerrada (eso no pasa en un navegador, la página no desaparece a mitad).
const cerrarLimpio = async p => { pararReloj(p); limpiarDemo(); await espera(1100); p.w.close(); };
const limpiarDemo = () => { sinFallos(); NUEVO = false; SOLO_LECTURA = false; CITAS = []; PAUSA_AUTO = false; MSG_LINEAS = false;
  GUARDADO = null; SERVIDOR_119 = true; NUMEROS_SIN_PARAMS = false; AJUSTES = { email_avisos:['comercial@oficinasya.es'] };
  SERVIDOR_120 = true; GUARDO_CON = null; ESPERA_DEMO = ESPERA_BASE(); SIN_ESPERA = false; };

await seccion('Demo · alguien escribe por primera vez con el panel abierto', async () => {
  limpiarDemo();
  const p = await entrarCliente(390, rpcDemo);
  NUEVO = true;
  await espera(TIC * 3);
  const fila = p.$(`.feed li[data-ir="${NUEVA.user_ref}"]`);
  comprobar('sale en la actividad reciente', !!fila, true);
  fila?.click();
  await espera(80);
  comprobar('su conversación se abre con su nombre, no con el número de WhatsApp',
    textoDe(p, '#mbox .ch-cab h2').includes('Carmen'), true);
  comprobar('y «Llamar» marca con el prefijo internacional',
    [...p.w.document.querySelectorAll('#mbox a[href^="tel:"]')].every(a => a.getAttribute('href') === 'tel:+34699999999'), true);
  await cerrarLimpio(p);
});

await seccion('Demo · «Ver conversación» desde el Embudo abre a ESA persona', async () => {
  limpiarDemo();
  const p = await entrarCliente(1400, rpcDemo);
  await ir(p, 'convs');
  p.$(`.pers[data-c="${PERSONAS[0].user_ref}"]`).click();      // se estaba leyendo a otra persona
  await espera(60);
  await ir(p, 'embudo');
  p.$('.crm-fila[data-crmk="w8"]').click();
  await espera(60);
  RETRASO = fn => fn === 'mt_mis_contactos' ? 900 : 0;          // y la red va lenta
  p.$('#fver').click();
  await espera(1300);
  comprobar('se ve Conversaciones', !!p.$('#pconvs'), true);
  comprobar('con la conversación de Persona 8, no la de antes',
    textoDe(p, '#pdetalle .ch-cab h2').includes('Persona 8'), true);
  await cerrarLimpio(p);
});

await seccion('Conversaciones · el refresco no cierra lo que se está leyendo', async () => {
  limpiarDemo();
  const [ANA, LUIS] = PERSONAS.map(x => x.user_ref), antes = MENSAJES, MSG = {
    [ANA]: [{ papel: 'human', contenido: 'Hola, soy Ana y busco despacho', cuando: ahora() }, { papel: 'ai', contenido: 'Claro, ¿para cuántas personas?', cuando: ahora() }],
    [LUIS]: [{ papel: 'human', contenido: 'Buenas, soy Luis', cuando: ahora() }] };
  let cae = false;
  const p = await entrarCliente(1400, async (fn, a) => /^mt_mensajes_contacto2?$/.test(fn) ? cae ? { __fallo: 'red' } : (MSG[a.p_user_ref] || []).map(m => ({ ...m })) : rpcDemo(fn, a));
  const det = () => textoDe(p, '#pdetalle'), msgs = () => p.$('#pdetalle .ch-msgs'), tic = async () => { p.ev('void tic30()'); await espera(150); };
  const abre = async ref => { p.$(`.pers[data-c="${ref}"]`).click(); await espera(60); };
  pararReloj(p); await ir(p, 'convs'); await abre(ANA);
  const columna = msgs(), primera = columna.children[1];
  await tic();
  comprobar('tras el refresco, la conversación sigue abierta, en el mismo elemento', /soy Ana y busco despacho/.test(det()) && msgs() === columna, true);
  comprobar('sin cambios, no se rehace ningún mensaje', msgs().children[1] === primera, true);
  comprobar('la fila de Ana sigue marcada en la lista', !!p.$(`.pers.on[data-c="${ANA}"]`), true);
  const caja = p.$('#wa-txt'); caja.focus(); caja.value = 'Os espero el'; caja.dispatchEvent(new p.w.Event('input', { bubbles: true }));
  MSG[ANA].push({ papel: 'human', contenido: 'Somos cuatro, para enero', cuando: ahora() }); await tic();
  comprobar('escribiéndole, su mensaje nuevo entra igual', /Somos cuatro, para enero/.test(det()) && /soy Ana y busco despacho/.test(det()), true);
  comprobar('y la caja sigue siendo la misma, con lo escrito y el foco', p.$('#wa-txt') === caja && caja.value + '|' + (p.w.document.activeElement === caja), 'Os espero el|true');
  comprobar('las burbujas de antes no se rehacen', msgs().children[1] === primera, true);
  caja.blur(); escribir(p.w, caja, '');
  cae = true; await tic(); cae = false;
  comprobar('sin red, la conversación se queda como estaba', /Somos cuatro, para enero/.test(det()), true);
  await p.ev('refrescar()'); await espera(150);
  comprobar('el botón ⟳ tampoco la cierra', /soy Ana y busco despacho/.test(det()), true);
  RETRASO = fn => /^mt_mensajes_contacto/.test(fn) ? 80 : 0;
  p.$(`.pers[data-c="${LUIS}"]`).click(); p.ev('void tic30()'); await espera(300);
  comprobar('un refresco a mitad de abrir no pisa a nadie', /soy Luis/.test(det()) && !/soy Ana/.test(det()), true);
  p.$(`.pers[data-c="${ANA}"]`).click(); p.$(`.pers[data-c="${LUIS}"]`).click(); await espera(300);
  comprobar('cambiando rápido de persona, gana la última', /soy Luis/.test(det()) + '|' + /soy Ana/.test(det()) + '|' + p.ev('ABIERTO'), 'true|false|' + LUIS);
  RETRASO = () => 0;
  await ir(p, 'latido'); await ir(p, 'convs'); await espera(100);
  comprobar('al volver a la pestaña, sigue la que se estaba leyendo', /soy Luis/.test(det()), true);
  MENSAJES = antes; await cerrarLimpio(p);
});

await seccion('Demo · «Abrir en Embudo» abre la ficha aunque la red vaya lenta', async () => {
  limpiarDemo();
  const p = await entrarCliente(1400, rpcDemo);
  await ir(p, 'convs');
  p.$(`.pers[data-c="${PERSONAS[1].user_ref}"]`).click();
  await espera(60);
  RETRASO = fn => fn === 'mt_sincronizar' ? 900 : 0;
  await masDelChat(p); await elegir(p, 'Abrir en Leads');
  await espera(1300);
  comprobar('se abre la ficha de Persona 8 en la columna', textoDe(p, '#pficha .fcab h2').includes('Persona 8'), true);
  comprobar('y no en la ventana del móvil encima del ordenador', p.$('#modal').style.display === 'block', false);
  await cerrarLimpio(p);
});

await seccion('Demo · una búsqueda lenta no pisa a la siguiente', async () => {
  limpiarDemo();
  const p = await entrarCliente(1400, rpcDemo);
  await ir(p, 'convs');
  // Sin reloj: el refresco automático volvería a pintar la lista y
  // taparía el fallo, que en la vida real se ve 30 segundos.
  pararReloj(p);
  RETRASO = fn => fn === 'mt_buscar' ? 500 : 0;
  const b = p.$('#buscar');
  b.value = 'despacho'; b.dispatchEvent(new p.w.Event('input', { bubbles:true }));
  await espera(330);                        // la búsqueda en el servidor ya ha salido
  b.value = ''; b.dispatchEvent(new p.w.Event('input', { bubbles:true }));
  await espera(900);                        // y su respuesta llega tarde
  comprobar('con la caja vacía se ve la lista entera, no «Ninguna conversación contiene»',
    /Ninguna conversación contiene/.test(textoDe(p, '#plista')), false);
  await cerrarLimpio(p);
});

await seccion('Demo · Agenda con un apóstrofo en el nombre', async () => {
  limpiarDemo();
  const maniana = new Date(Date.now() + 864e5).toISOString();
  CITAS = [
    { nombre:"Luis D'Angelo", telefono:'34600000002', descripcion:'Visita, sala; 4 personas', cuando: maniana, estado:'confirmada' },
    { nombre:"x' autofocus tabindex=0 onfocus='window.__x=1", telefono:'34600000003', cuando: maniana, estado:'confirmada' }
  ];
  const p = await entrarCliente(1400, rpcDemo);
  let ics = null;
  p.w.Blob = class { constructor(partes){ ics = partes.join(''); } };
  p.w.URL.createObjectURL = () => 'blob:prueba';
  p.w.URL.revokeObjectURL = () => {};
  p.w.HTMLAnchorElement.prototype.click = function(){};
  await ir(p, 'agenda');
  // CRM 2026: la Agenda abre en calendario; los nombres tampoco meten atributos ahí.
  comprobar('el calendario no mete atributos con el nombre',
    [...p.w.document.querySelectorAll('.ag-ev')].some(b => b.hasAttribute('onfocus') || b.hasAttribute('autofocus')), false);
  p.$('[data-agmodo="lista"]')?.click();
  await espera(30);
  const botones = [...p.w.document.querySelectorAll('button.ics')];
  comprobar('salen los dos botones «Calendario»', botones.length, 2);
  comprobar('ningún nombre mete atributos en el HTML',
    botones.some(b => b.hasAttribute('onfocus') || b.hasAttribute('autofocus')), false);
  botones[0]?.click();
  comprobar('«Calendario» descarga la cita de D\'Angelo', /D'Angelo/.test(ics || ''), true);
  comprobar('«Llamar» marca con +34',
    [...p.w.document.querySelectorAll('#vista a[href^="tel:"]')].map(a => a.getAttribute('href')).includes('tel:+34600000002'), true);
  await cerrarLimpio(p);
});

await seccion('Demo · cuenta de solo lectura: nada que falle al pulsarlo', async () => {
  limpiarDemo(); SOLO_LECTURA = true;
  const p = await entrarCliente(1400, rpcDemo);
  await ir(p, 'embudo');
  p.$('.crm-fila[data-crmk="w7"]').click();
  await espera(60);
  comprobar('la ficha se ve', !!p.$('#pficha .fcab'), true);
  comprobar('sin «Apuntar», sin barra de Guardar', !p.$('#t_ok') && !p.$('#fguardar'), true);
  comprobar('con los datos sin poder editarse', p.$('#f_notas')?.disabled, true);
  comprobar('y dice que es de solo lectura', /Solo lectura/.test(textoDe(p, '#faviso')), true);
  await ir(p, 'ajustes');
  comprobar('Configuración no ofrece «Guardar cambios» a quien no puede', !p.$('#guardar'), true);
  comprobar('pero enseña los correos', /comercial@oficinasya\.es/.test(textoDe(p, '#vista')), true);
  await cerrarLimpio(p);
});

// CRM 2026: el menú de la izquierda, fijo por defecto; la chincheta lo suelta y se recuerda.
await seccion('Menú lateral · fijo por defecto, con chincheta', async () => {
  const p = await entrarCliente(1400);
  comprobar('entra fijo', p.w.document.body.classList.contains('fija'), true);
  comprobar('la chincheta dice que está fijo', p.$('#fijar')?.getAttribute('aria-pressed'), 'true');
  p.$('#fijar').click();
  comprobar('al pulsarla se suelta', p.w.document.body.classList.contains('fija'), false);
  comprobar('y se recuerda', p.w.localStorage.getItem('sx-menu'), 'suelto');
  p.$('#fijar').click();
  comprobar('al volver a pulsarla se fija', p.w.document.body.classList.contains('fija'), true);
  comprobar('y se olvida lo de suelto', p.w.localStorage.getItem('sx-menu'), null);
  p.w.close();
});

// 01/12 (usuario): el «Siguiente paso» de Leads se hace con un clic y se apunta solo.
await seccion('Leads · siguiente paso con un clic', async () => {
  TOQUES.length = 0;
  const p = await entrarCliente(1400);
  await ir(p, 'embudo'); await espera(40);
  const b = p.$('.crm-acc[data-crmacc="reenganchar"]');
  comprobar('quien solo preguntó tiene «Reenganchar»', !!b, true);
  // 02/12 (usuario): sin abrir WhatsApp. Lleva a la conversación con el mensaje en la caja.
  let abierto = null; p.w.open = u => { abierto = u; return null; };
  const k = b.dataset.crmk; b.click(); await espera(250);
  comprobar('lleva a su conversación con el mensaje escrito en la caja, sin abrir WhatsApp',
    p.w.document.body.dataset.vista === 'convs' && /^Hola/.test(p.$('#wa-txt')?.value || '') && abierto === null, true);
  comprobar('no abre la ficha', !!p.$('#crm-cajon.on'), false);
  comprobar('hasta enviarlo, no apunta nada', TOQUES.length, 0);
  INVOCADAS.length = 0; FUNCION_RESP = { data: { ok: true }, error: null };
  p.$('#wa-env').click(); await espera(80);
  comprobar('al enviarlo, sale por la función y queda apuntado con el próximo contacto',
    INVOCADAS.length === 1 && TOQUES.length === 1 && TOQUES[0].p_id === Number(k.slice(1)) && /reenganche/.test(TOQUES[0].p_detalle) && /^\d{4}-\d\d-\d\d$/.test(TOQUES[0].p_proxima || ''), true);
  p.w.close();
});

// 01/12 (usuario): Conversaciones › Formularios (web, Google Ads, Meta Ads, Facebook).
await seccion('Conversaciones · Formularios', async () => {
  TOQUES.length = 0;
  const FORMS = [
    { id: 91, user_ref: 'form:a1', nombre: 'Alicia Romero', email: 'alicia@correo-prueba.es', telefono: '34612345678', canal: 'meta', etapa: 'entrada',
      servicio: 'Despacho privado', ubicacion: 'Chamberí', ultimo_texto: 'Quiero un despacho para 2', primera: ahora(), ultima: ahora() },
    { id: 92, user_ref: 'form:a2', nombre: 'Pedro Lorenzo', canal: 'web', etapa: 'entrada', ultimo_texto: 'Sala para 10', primera: ahora(), ultima: ahora() },
    { id: 93, user_ref: 'form:a3', nombre: 'Sin Fecha', canal: 'google', etapa: 'entrada', primera: null, ultima: null }];
  const rpc = (fn, a) => fn === 'mt_mis_leads' ? [...PERSONAS.map(x => ({ ...x, ultima: ahora() })), ...FORMS] : rpcCliente(fn, a);
  const p = await entrarCliente(1400, rpc);
  comprobar('sale «Formularios» en el menú', !!p.$('nav button[data-v="formularios"]'), true);
  await ir(p, 'formularios'); await espera(60);
  comprobar('lista los formularios, no las conversaciones de WhatsApp', p.w.document.querySelectorAll('.fm-it').length, 3);
  comprobar('con filtro por origen', [...p.w.document.querySelectorAll('[data-fmorigen]')].map(b => b.dataset.fmorigen).join(), 'todos,web,google,meta');
  p.$('[data-fmk="93"]').click(); await espera(60);
  comprobar('sin fecha, no se inventa el 1 de enero de 1970', /Sin Fecha/.test(leerTexto(p, '#fm-det')) && !/1 ene|a las/.test(leerTexto(p, '#fm-det')), true);
  p.$('[data-fmk="92"]').click(); await espera(60);
  comprobar('el primero se abre al lado con lo que escribió', /Quiero un despacho para 2|Sala para 10/.test(leerTexto(p, '#fm-det')), true);
  p.$('[data-fmk="91"]').click(); await espera(60);
  comprobar('cada uno dice de dónde viene', /Meta Ads/.test(leerTexto(p, '#fm-det')) && /Quiero un despacho para 2/.test(leerTexto(p, '#fm-det')), true);
  p.$('#fm-det [data-fmtoque="Llamada"]').click(); await espera(40);
  comprobar('«Llamar» se apunta solo en su historial', JSON.stringify(TOQUES.map(t => [t.p_id, t.p_detalle])), JSON.stringify([[91, 'Llamada']]));
  p.$('[data-fmorigen="web"]').click(); await espera(60);
  comprobar('el filtro deja solo los de la web', [...p.w.document.querySelectorAll('.fm-it')].map(b => b.dataset.fmk).join(), '92');
  p.w.close();
});

// 02/12 (usuario): debajo de la caja de WhatsApp, qué hace el asistente al escribir el equipo (SQL 262).
await seccion('WhatsApp · la caja dice cuánto se calla el asistente', async () => {
  for (const [valor, patron] of [[240, /deja de contestarle 4 horas/], [90, /deja de contestarle 1 h 30 min/], [0, /sigue contestando/], [undefined, /deja de contestarle unas horas/]]){
    const rpc = (fn, a) => fn === 'mt_mi_pausa_humano' ? (valor === undefined ? { __fallo: 'sinfuncion' } : valor) : rpcCliente(fn, a);
    const p = await entrarCliente(1400, rpc);
    await ir(p, 'convs');
    p.$(`.pers[data-c="${PERSONAS[0].user_ref}"]`).click();
    await espera(120);
    comprobar('sin escribir nada, dice quién contesta', leerTexto(p, '#wa-nota'), 'Contesta el asistente');
    escribir(p.w, p.$('#wa-txt'), 'Hola'); await espera(20);
    comprobar(`con ${valor === undefined ? 'la función sin instalar' : valor + ' min'}, al escribir: «${patron.source}»`, patron.test(leerTexto(p, '#wa-nota')), true);
    p.w.close();
  }
});

// 10/12 (usuario): sin «Ventas estimadas»; las cuentas, solo con «Parámetros de cálculo».
await seccion('Configuración y Latido · sin ventas estimadas', async () => {
  limpiarDemo(); NUMEROS_SIN_PARAMS = true; const pedidas = [];
  const p = await entrarCliente(1400, (fn, a) => { pedidas.push(fn); return rpcDemo(fn, a); });
  comprobar('«Tus números» sin ventas estimadas', !!p.$('#p-numeros') && !/Ventas estimadas/.test(p.$('#p-numeros').textContent), true);
  await ir(p, 'ajustes'); await espera(150);
  comprobar('Configuración: «Parámetros de cálculo» sí, «Ventas estimadas» no', !!p.$('#parametros') + '|' + /Ventas estimadas/.test(p.$('#vista').textContent), 'true|false');
  comprobar('y no se piden', pedidas.includes('mt_ventas_estimadas'), false);
  await cerrarLimpio(p);
});

// CRM 2026: Configuración se guarda sola, sin pulsar «Guardar».
await seccion('Configuración · se guarda sola al dejar de escribir', async () => {
  limpiarDemo(); NUMEROS_SIN_PARAMS = true; GUARDADO = null;
  const p = await entrarCliente(1400, rpcDemo);
  await ir(p, 'ajustes');
  comprobar('hay «Puesta a punto» arriba de General', !!p.$('#aj-puesta .pp'), true);
  escribir(p.w, p.$('#tk'), '350'); escribir(p.w, p.$('#mn'), '20'); escribir(p.w, p.$('#ch'), '22');
  await espera(1300);   // espera de verdad: se guarda 1 s después de dejar de escribir
  comprobar('sin pulsar nada, se manda', JSON.stringify(GUARDADO), JSON.stringify({ ticket_medio_eur:350, minutos_por_conversacion:20, coste_hora_eur:22 }));
  comprobar('y dice «Guardado»', /^Guardado/.test(textoDe(p, '#msgpar')), true);
  GUARDADO = null;
  escribir(p.w, p.$('#tk'), '400');
  await ir(p, 'latido');
  await espera(40);
  comprobar('al salir antes de tiempo se guarda igual, sin preguntar', JSON.stringify(GUARDADO?.ticket_medio_eur), '400');
  await cerrarLimpio(p);
});

await seccion('Configuración · el cliente pone sus parámetros de cálculo', async () => {
  limpiarDemo(); NUMEROS_SIN_PARAMS = true;
  const p = await entrarCliente(1400, rpcDemo);
  comprobar('sin parámetros, «Tus números» no enseña un 0 €: enseña «—»',
    textoDe(p, '#p-numeros .tn-total'), '—');
  comprobar('y le dice al cliente dónde ponerlos',
    /ponlo en Configuración, en «Parámetros de cálculo»/.test(textoDe(p, '#p-numeros')), true);
  await ir(p, 'ajustes');
  comprobar('el administrador del cliente ve los tres campos para rellenar',
    !!p.$('#tk') && !!p.$('#mn') && !!p.$('#ch') && !!p.$('#guardarpar'), true);
  const pon = (id, v) => { p.$(id).value = v; };
  pon('#tk', '1.450'); pon('#mn', '7'); pon('#ch', '22,5');
  p.$('#guardarpar').click();
  await espera(80);
  comprobar('se mandan como números, leídos a la española («1.450», «22,5»)',
    JSON.stringify(GUARDADO), JSON.stringify({ ticket_medio_eur:1450, minutos_por_conversacion:7, coste_hora_eur:22.5 }));
  comprobar('y dice que se ha guardado', /Guardado/.test(textoDe(p, '#msgpar')), true);
  comprobar('con su propia función (la 120), no con mt_guardar_ajustes', GUARDO_CON, 'mt_guardar_parametros');
  GUARDADO = null;
  pon('#tk', 'mucho'); p.$('#guardarpar').click(); await espera(40);
  comprobar('lo que no es un número se dice y no se manda',
    JSON.stringify([GUARDADO, /tiene que ser un número/.test(textoDe(p, '#msgpar'))]), JSON.stringify([null, true]));
  pon('#tk', '350'); pon('#mn', '900'); p.$('#guardarpar').click(); await espera(40);
  comprobar('un valor imposible tampoco', JSON.stringify([GUARDADO, /entre 0 y 480/.test(textoDe(p, '#msgpar'))]), JSON.stringify([null, true]));
  await cerrarLimpio(p);
});

await seccion('Configuración · sin la 120 pero con la 119, guarda por el camino de antes', async () => {
  limpiarDemo(); SERVIDOR_120 = false; INCID_PANEL.length = 0;
  const p = await entrarCliente(1400, rpcDemo);
  await ir(p, 'ajustes');
  p.$('#tk').value = '350'; p.$('#mn').value = '7'; p.$('#ch').value = '22';
  p.$('#guardarpar').click();
  await espera(80);
  comprobar('dice «Guardado»', /^Guardado/.test(textoDe(p, '#msgpar')), true);
  comprobar('lo ha guardado mt_guardar_ajustes', JSON.stringify([GUARDO_CON, AJUSTES.ticket_medio_eur]), JSON.stringify(['mt_guardar_ajustes', 350]));
  comprobar('y que falte la 120 no se apunta como incidencia',
    INCID_PANEL.some(i => /mt_guardar_parametros/.test(i.p_codigo || '')), false);
  await cerrarLimpio(p);
});

await seccion('Latido · los textos de los ajustes se enseñan como texto', async () => {
  limpiarDemo(); const etiquetas = { interes_desc: 'Precio <b id="negrita-ajuste">y</b> plazas' };
  const p = await entrarCliente(1400, async (fn, a) => { const r = await rpcDemo(fn, a);
    return fn === 'mt_mi_config' ? r.map(x => ({ ...x, ajustes: { ...x.ajustes, etiquetas } })) : r; });
  await ir(p, 'latido'); await hasta(() => !!p.$('.bpie'));
  comprobar('el texto sale tal cual', [...p.w.document.querySelectorAll('.bpie')].some(x => x.textContent.includes('<b id="negrita-ajuste">y</b>')), true);
  comprobar('y no se convierte en una etiqueta', !!p.$('#negrita-ajuste'), false);
  await cerrarLimpio(p);
});

await seccion('Configuración · si la base no tiene ni la 120 ni la 119, no dice «Guardado»', async () => {
  limpiarDemo(); SERVIDOR_119 = false; SERVIDOR_120 = false;
  const p = await entrarCliente(1400, rpcDemo);
  await ir(p, 'ajustes');
  p.$('#tk').value = '350'; p.$('#mn').value = '7'; p.$('#ch').value = '22';
  p.$('#guardarpar').click();
  await espera(80);
  comprobar('avisa de que no se ha guardado', /No se ha guardado/.test(textoDe(p, '#msgpar')), true);
  comprobar('y no dice «Guardado»', /^Guardado/.test(textoDe(p, '#msgpar')), false);
  await cerrarLimpio(p);
});

await seccion('Configuración · un lector ve los parámetros pero no los cambia', async () => {
  limpiarDemo(); SOLO_LECTURA = true; AJUSTES = { ticket_medio_eur:350, minutos_por_conversacion:7.5, coste_hora_eur:22 };
  const p = await entrarCliente(1400, rpcDemo);
  await ir(p, 'ajustes');
  comprobar('sin campos ni botón', !p.$('#tk') && !p.$('#guardarpar'), true);
  comprobar('con los valores escritos a la española', /7,5 min/.test(textoDe(p, '#parametros')), true);
  await cerrarLimpio(p);
});

await seccion('Demo · textos de la conversación', async () => {
  limpiarDemo(); PAUSA_AUTO = true; MSG_LINEAS = true;
  const p = await entrarCliente(1400, rpcDemo);
  await ir(p, 'convs');
  p.$(`.pers[data-c="${PERSONAS[0].user_ref}"]`).click();
  await espera(80);
  comprobar('la pausa automática dice hasta cuándo contesta el equipo, y se puede quitar',
    // De noche la pausa acaba al día siguiente: «hasta el 2 dic…».
    /^Contestáis vosotros hasta (las|el) /.test(leerTexto(p, '#wa-nota')) + '|' + leerTexto(p, '#wa-nota + button'), 'true|Reactivar');
  comprobar('los saltos de línea del mensaje se conservan',
    p.$('#pdetalle .btxt')?.textContent, 'Tenemos:\nSala A\nSala B');
  comprobar('«Llamar» marca con +34',
    p.$('#pdetalle .ch-acc a[href^="tel:"]')?.getAttribute('href'), 'tel:+34600000007');
  await cerrarLimpio(p);
});

await seccion('Conversación · escribirle por WhatsApp o por correo', async () => {
  limpiarDemo();
  const p = await entrarCliente(1400, rpcDemo);
  await ir(p, 'convs');
  p.$(`.pers[data-c="${PERSONAS[0].user_ref}"]`).click();
  await espera(80);
  const wa = p.$('#pdetalle #dwa');
  await masDelChat(p);
  comprobar('sale «WhatsApp» en la cabecera y «Abrir en Leads» dentro de «Más»',
    !!wa?.closest('.ch-acc') && opciones(p).some(x => x.textContent.includes('Abrir en Leads')), true);
  p.w.document.getElementById('crmenu').cerrar();
  comprobar('los iconos dicen qué hacen al lector de pantalla',
    p.ev(`[...document.querySelectorAll('#pdetalle .ch-ib')].length > 3 && [...document.querySelectorAll('#pdetalle .ch-ib')].every(x => !!x.getAttribute('aria-label'))`), true);
  comprobar('abre el chat con su número, con prefijo', wa?.getAttribute('href'), 'https://wa.me/34600000007');
  comprobar('en otra pestaña', wa?.getAttribute('target'), '_blank');
  comprobar('sin correo, no sale «Correo»', !p.$('#pdetalle #dmail'), true);
  p.$(`.pers[data-c="${PERSONAS[1].user_ref}"]`).click();
  await espera(80);
  comprobar('con correo, «Correo» abre el correo con su dirección',
    p.$('#pdetalle #dmail')?.getAttribute('href'), 'mailto:p8@empresa.es');
  // Alguien del chat de la web: sin teléfono ni correo.
  const h = p.ev(`chCab('h8imro4xgx68')`);
  comprobar('sin teléfono ni correo, no sale ninguno de los dos', /id="dwa"|id="dmail"/.test(h), false);
  comprobar('pero sí «Más»', /data-ch="mas"/.test(h), true);
  // Un identificador de WhatsApp que no es un teléfono (@lid) no da enlace.
  const h2 = p.ev(`chCab('123456789012345@lid')`);
  comprobar('un @lid de WhatsApp no da un enlace roto', /wa\.me/.test(h2), false);
  comprobar('un correo normal vale para «Correo»', p.ev(`correoValido('ana.lopez+info@empresa.es')`), true);
  comprobar('uno con «?cc=» no (abriría el borrador con otros destinatarios)',
    p.ev(`correoValido('a@b.com?cc=x%40otro.com')`), false);
  comprobar('ni uno incompleto', p.ev(`correoValido('ana@empresa')`), false);
  await cerrarLimpio(p);
});

await seccion('Entrada · sin la línea de versión', async () => {
  // Sobre el texto del archivo: la entrada es HTML fijo.
  const h = fs.readFileSync(INDEX, 'utf8');
  const login = h.slice(h.indexOf('<section id="login"'), h.indexOf('</section>', h.indexOf('<section id="login"')));
  comprobar('bajo «Entrar al panel» ya no sale la versión',
    !/id="lver"/.test(h) && !/'Versión ' \+ VERSION/.test(h) && login.length > 0, true);
});

await seccion('Configuración · el título va en la misma columna que los bloques', async () => {
  limpiarDemo();
  const p = await entrarCliente(1400, rpcDemo);
  await ir(p, 'ajustes');
  // Hoy el título va en una cabecera (.vcab) con los apartados General /
  // WhatsApp / Correo / Idealista, y ya no hay subtítulo: lo que se
  // comprueba es que título y apartados están dentro de la columna.
  // CRM 2026: los apartados van en un menú propio a la izquierda y el título, en la columna del contenido.
  comprobar('«Configuración» está dentro de la columna del contenido', !!p.$('.ajustes .aj2-cont > .vcab > h2.tit'), true);
  comprobar('y los apartados, en su menú', !!p.$('.ajustes > .aj2-menu .rg[data-aj="general"]'), true);
  await cerrarLimpio(p);
});

const enEspera = async p => {
  await ir(p, 'embudo'); await espera(80);
  p.$('[data-crmvista="espera"]')?.click(); await espera(20);
};
const filasDe = p => JSON.stringify([...p.w.document.querySelectorAll('.crm-fila[data-crmk]')].map(x => x.dataset.crmk));

await seccion('Leads · la lista de espera (vista «En espera»)', async () => {
  limpiarDemo();
  const p = await entrarCliente(1400, rpcDemo);
  await ir(p, 'embudo'); await espera(80);
  const bot = p.$('[data-crmvista="espera"]');
  comprobar('sale «En espera» entre las vistas, con quien espera ahora', bot?.textContent.replace(/\s+/g, ' ').trim(), 'En espera2');
  comprobar('quien espera lleva su marca en las demás vistas', textoDe(p, '.crm-fila[data-crmk="w8"] .crm-esp'), 'En espera');
  bot.click(); await espera(20);
  comprobar('primero quien espera, luego los ya avisados', filasDe(p), JSON.stringify(['ee-2', 'ee-1', 'ee-3']));
  comprobar('cada fila dice qué busca', textoDe(p, '.crm-fila[data-crmk="ee-1"] .crm-que'), 'Velázquez, Serrano · 4 personas · despacho');
  comprobar('y desde cuándo espera', /^Espera desde el /.test(textoDe(p, '.crm-fila[data-crmk="ee-1"] .crm-sig')), true);
  comprobar('el avisado, cuándo se le avisó', /^Avisado el /.test(textoDe(p, '.crm-fila[data-crmk="ee-3"] .crm-sig')), true);
  comprobar('sin nombre, sale su número', textoDe(p, '.crm-fila[data-crmk="ee-3"] .crm-nom b'), '+34 611 10 00 03');
  comprobar('con lead, su etapa se puede mover', !!p.$('.crm-fila[data-crmk="ee-2"] button.crm-etq[data-embmover="w8"]'), true);
  comprobar('sin lead, sin etapa', !!p.$('.crm-fila[data-crmk="ee-1"] .crm-nada') && !p.$('.crm-fila[data-crmk="ee-1"] [data-embmover]'), true);
  p.$('.crm-fila[data-crmk="ee-1"]').click(); await espera(20);
  const fi = textoDe(p, '#pficha');
  comprobar('su ficha se abre en el cajón', !!p.$('#crm-cajon.on') && /Marta Ruiz/.test(fi) && /En lista de espera/.test(fi), true);
  comprobar('con sedes, personas, tipo y presupuesto', /Velázquez, Serrano/.test(fi) && /4 personas/.test(fi) && /despacho/.test(fi) && /1\.?500 €/.test(fi), true);
  comprobar('lo que pidió', /Despacho para 4 en Velázquez, desde noviembre/.test(fi), true);
  comprobar('y cómo se le avisará', /le avisará en cuanto quede libre/.test(fi), true);
  comprobar('Llamar, WhatsApp y Correo', JSON.stringify([...p.w.document.querySelectorAll('#pficha .fllamar a')].map(a => a.getAttribute('href'))),
    JSON.stringify(['tel:+34611100001', 'https://wa.me/34611100001', 'mailto:marta@empresa.es']));
  comprobar('sin lead, no ofrece «Abrir su ficha»', !p.$('#eficha'), true);
  comprobar('su fila queda marcada', p.$('.crm-fila[data-crmk="ee-1"]')?.classList.contains('abierta'), true);
  await espera(TIC * 3);
  comprobar('tras varios refrescos la ficha sigue abierta', !!p.$('#crm-cajon.on') && /Marta Ruiz/.test(textoDe(p, '#pficha')), true);
  comprobar('y la lista sigue en «En espera», con su fila marcada', !!p.$('.crm-fila[data-crmk="ee-1"].abierta'), true);
  p.$('.crm-fila[data-crmk="ee-3"]').click(); await espera(20);
  comprobar('el avisado dice de cuántos despachos', /Avisado el .*, de 1 despacho libre/.test(textoDe(p, '#pficha')), true);
  const b = p.$('#crm-busca'); b.value = 'tablas';
  b.dispatchEvent(new p.w.Event('input', { bubbles:true })); await espera(300);
  comprobar('el buscador busca también por sede', filasDe(p), JSON.stringify(['ee-2']));
  p.$('.crm-fila[data-crmk="ee-2"]').click(); await espera(20);
  p.$('#eficha')?.click(); await espera(40);
  comprobar('«Abrir su ficha» abre la ficha de su lead en el cajón',
    !!p.$('#crm-cajon.on') && /Lo que sabemos/.test(textoDe(p, '#pficha')) && /Persona 8/.test(textoDe(p, '#pficha')), true);
  await cerrarLimpio(p);
});

await seccion('Leads · abrir un lead estando en «En espera»', async () => {
  limpiarDemo();
  const p = await entrarCliente(1400, rpcDemo);
  await enEspera(p);
  p.ev(`crmAbrir('w${PERSONAS[0].id}')`); await espera(20);
  comprobar('su ficha se abre en el cajón', /Persona 7/.test(textoDe(p, '#pficha .fcab h2')) && !!p.$('#crm-cajon.on'), true);
  p.$('[data-crmvista="abiertos"]').click(); await espera(20);
  comprobar('y en «Abiertos» su fila sale marcada', !!p.$(`.crm-fila[data-crmk="w${PERSONAS[0].id}"].abierta`), true);
  await cerrarLimpio(p);
});

await seccion('Leads · lista de espera: «Ver conversación»', async () => {
  limpiarDemo();
  const p = await entrarCliente(1400, rpcDemo);
  await enEspera(p);
  p.$('.crm-fila[data-crmk="ee-2"]').click(); await espera(20);
  p.$('#ever').click(); await espera(150);
  comprobar('se ve Conversaciones', !!p.$('#pconvs'), true);
  comprobar('con la conversación de esa persona', /Persona 8/.test(textoDe(p, '#pdetalle h2')), true);
  comprobar('y el cajón de Leads se ha cerrado', !!p.$('#crm-cajon.on'), false);
  await cerrarLimpio(p);
});

await seccion('Leads · lista de espera en el móvil', async () => {
  limpiarDemo();
  const p = await entrarCliente(390, rpcDemo);
  await enEspera(p);
  p.$('.crm-fila[data-crmk="ee-1"]').click(); await espera(20);
  comprobar('la ficha se abre en el cajón', !!p.$('#crm-cajon.on') && /Marta Ruiz/.test(textoDe(p, '#pficha')) && p.$('#modal').style.display !== 'block', true);
  p.$('#crm-cerrar').click(); await espera(10);
  comprobar('y se cierra con la ×', !!p.$('#crm-cajon.on'), false);
  await cerrarLimpio(p);
});

await seccion('Leads · nadie en espera', async () => {
  limpiarDemo(); ESPERA_DEMO = [];
  const p = await entrarCliente(1400, rpcDemo);
  await enEspera(p);
  comprobar('«En espera», sin un 0', !!p.$('[data-crmvista="espera"]') && !p.$('[data-crmvista="espera"] em'), true);
  comprobar('y lo dice', textoDe(p, '#crm-tabla'), 'Nadie espera hueco');
  await cerrarLimpio(p);
});

/* 01/12 (usuario): el equipo de Simplia ve EXACTAMENTE lo mismo con el
   candado cerrado («Solo mirar») que abierto. Se dibuja cada pantalla con el
   candado cerrado, se abre, y se compara qué controles hay (botones, campos,
   menús, si están desactivados y su texto). Solo puede cambiar la franja.
   Si esta prueba falla, algo se está escondiendo con el permiso de escribir:
   para dibujar hay que usar veEscritura() o crVe(), nunca el candado. */
let CANDADO_ABIERTO = false;
async function rpcCandado(fn, a){
  if (fn === 'mt_ver_como'){ CANDADO_ABIERTO = a.p_modo === 'escritura'; return true; }
  if (fn === 'mt_mi_config') return [{ slug:'oficinasya', nombre:'Oficinas YA!', rol:'operador', es_operador:true,
                                       puede_escribir: CANDADO_ABIERTO, zona_horaria:'Europe/Madrid', ajustes:{} }];
  const r = await rpcDemo(fn, a);
  if (fn === 'mt_resumen_servicio' && Array.isArray(r))
    return r.map(x => ({ ...x, rol:'operador', puede_escribir: CANDADO_ABIERTO }));
  return r;
}
// Los controles de la pantalla, sin números (horas y cifras cambian solas).
const controles = (p, raiz = '#vista') => [...p.w.document.querySelectorAll(`${raiz} :is(button,input,select,textarea,summary,a,[data-cr],[data-edev],[data-delev])`)]
  .filter(e => !e.closest('#opfranja'))
  .map(e => [e.tagName, e.id, e.getAttribute('data-cr') || '', e.disabled ? 'off' : '',
             (e.textContent || e.value || '').replace(/\s+/g, ' ').replace(/\d+/g, '#').trim().slice(0, 40)].join('|'));
// 04/12: antes se esperaba un tiempo fijo (120 ms) y se fotografiaba. Si la lista
// o la ficha tardaban más (servidor lento), la foto salía incompleta. Ahora se
// espera a que aparezca lo que se va a mirar, no a que pase un rato.
async function hasta(cond, max = 8000){
  const fin = Date.now() + max;
  while (Date.now() < fin){ if (cond()) return true; await espera(25); }
  return false;
}
async function fotoPantallas(p){
  const f = {};
  await ir(p, 'ajustes'); await hasta(() => !!p.$('#guardar')); await espera(120); f.ajustes = controles(p);
  await ir(p, 'convs');
  await hasta(() => !!p.$(`.pers[data-c="${PERSONAS[0].user_ref}"]`));
  p.$(`.pers[data-c="${PERSONAS[0].user_ref}"]`)?.click();
  await hasta(() => !!p.$('#wa-txt')); await espera(80); f.convs = controles(p);
  await ir(p, 'embudo');
  await hasta(() => !!p.$('.crm-fila[data-crmk]'));
  p.$('.crm-fila[data-crmk]')?.click();
  await hasta(() => !!p.$('#crm-cajon.on #pficha #f_notas')); await espera(120);
  f.embudo = [...controles(p), ...controles(p, '#crm-cajon')];
  return f;
}
await seccion('Equipo de Simplia · candado: la misma vista cerrado y abierto', async () => {
  limpiarDemo(); CANDADO_ABIERTO = false;
  const p = await entrarCliente(1400, rpcCandado);
  comprobar('entra con el candado cerrado', /Solo mirar/.test(textoDe(p, '#opfranja')), true);
  const cerrado = await fotoPantallas(p);
  p.$('#opcandado').click(); await espera(150);
  comprobar('el candado se abre', /Puedes hacer cambios/.test(textoDe(p, '#opfranja')), true);
  const abierto = await fotoPantallas(p);
  for (const v of Object.keys(abierto)){
    comprobar(`${v}: hay controles que comparar`, abierto[v].length > 0, true);
    const falta = abierto[v].filter((x, i) => cerrado[v][i] !== x);    if (falta.length) console.log(`  [diagnóstico ${v}] CERRADO=${JSON.stringify(cerrado[v])}
  [diagnóstico ${v}] ABIERTO=${JSON.stringify(abierto[v])}`);
    comprobar(`${v}: lo mismo con el candado cerrado que abierto${falta.length ? ' (distinto: ' + falta.slice(0, 3).join(' / ') + ')' : ''}`,
      JSON.stringify(cerrado[v]) === JSON.stringify(abierto[v]), true);
  }
  await cerrarLimpio(p);
});

await seccion('Embudo · sin la 121 en el servidor, todo como antes', async () => {
  limpiarDemo(); SIN_ESPERA = true; INCID_PANEL.length = 0;
  const p = await entrarCliente(1400, rpcDemo);
  await ir(p, 'embudo'); await espera(80);
  comprobar('no sale «En espera»', !p.$('[data-crmvista="espera"]'), true);
  comprobar('las demás vistas siguen', !!p.$('[data-crmvista="abiertos"]') && !!p.$('[data-crmvista="todos"]'), true);
  comprobar('la lista de leads se pinta', !!p.$('.crm-fila[data-crmk]'), true);
  await espera(TIC * 2);
  comprobar('y que falte no se apunta como incidencia', INCID_PANEL.some(i => /mt_mi_lista_espera/.test(i.p_codigo || '')), false);
  SIN_ESPERA = false;
  await espera(TIC * 3);
  comprobar('al aplicar la 121, la vista aparece sola con el refresco', !!p.$('[data-crmvista="espera"]'), true);
  await cerrarLimpio(p);
});

/* ============================================================
   PANEL MAESTRO
   ============================================================ */
let PANORAMA_NOMBRE = 'Oficinas YA!';
let INCIDENCIAS = [];
function rpcMaestro(fn){
  switch (fn){
    case 'mt_soy_operador': return true;
    case 'mt_operador_panorama': return [{ slug:'oficinasya', nombre:PANORAMA_NOMBRE, activo:true,
      personas:39, conversaciones:68, convs_24h:2, msgs_24h:9, resp_24h:9, convs_7d:12,
      convs_7d_previos:10, horas_sin_mensaje:1, lat_p95_s:6, lat_p50_s:3, lat_muestras:40,
      sin_respuesta_24h:0, friccion_7d:1, interes_7d:5, contacto_7d:3, incid_abiertas:0,
      incid_criticas:0, pausas:0, pausas_sin_aplicar:0, excluidos:0 }];
    case 'mt_mis_incidencias': return INCIDENCIAS;
    case 'mt_mi_config_operador': return [{ clave:'alta',
      valor:{ url:'https://n8n.example/webhook/mt/alta', nombre:'Alta de cliente' } }];
    case 'mt_mis_contactos': return PERSONAS.map(p => ({ user_ref:p.user_ref, nombre:p.nombre,
      telefono:p.telefono, mensajes:2 }));
    case 'mt_puede_escribir': return true;
    case 'mt_memoria_de': return [{ filas:4, primera:ahora(), ultima:ahora() }];
    case 'mt_operador_frenos': return [];
    case 'mt_memorias_borradas': return [];
  }
}
async function entrarMaestro(){
  const p = montar(MAESTRO, 1400, rpcMaestro);
  p.$('#em').value = 'simpliaspain@gmail.com'; p.$('#pw').value = 'x';
  await p.ev('entrar()');
  await espera(40);
  return p;
}
const irM = async (p, n) => { p.$(`nav button[data-n="${n}"]`).click(); await espera(60); };

await seccion('Maestro · Alta: el formulario empotrado', async () => {
  const p = await entrarMaestro();
  await irM(p, 'alta');
  const marco = p.$('#mfalta');
  comprobar('el formulario de alta está empotrado', !!marco, true);
  await espera(TIC * 4);
  comprobar('tras varios refrescos NO se recarga', p.$('#mfalta') === marco && marco.isConnected, true);
  INCIDENCIAS = [{ id:1, origen:'n8n', codigo:'x', severidad:'aviso', titulo:'Algo', detalle:{},
                   estado:'abierta', veces:1, primera_vez:ahora(), ultima_vez:ahora(), huella:'h1' }];
  await espera(TIC * 2);
  comprobar('ni siquiera cuando llegan datos nuevos', p.$('#mfalta') === marco, true);
  comprobar('y la insignia sí se pone al día', p.$('#bdg').textContent, '1');
  INCIDENCIAS = [];
  p.w.close();
});

await seccion('Maestro · Memoria: lo escrito en la confirmación', async () => {
  const p = await entrarMaestro();
  await irM(p, 'memoria');
  await espera(60);
  const q = p.$('#memq'); q.value = 'Persona 8';
  q.dispatchEvent(new p.w.Event('input', { bubbles:true }));
  await espera(300);
  p.$(`[data-mem="${PERSONAS[1].user_ref}"]`).click();
  await espera(60);
  escribir(p.w, p.$('#memconf'), PERSONAS[1].user_ref);
  await espera(TIC * 3);
  comprobar('sin cambios, la confirmación sigue escrita', p.$('#memconf')?.value, PERSONAS[1].user_ref);
  PANORAMA_NOMBRE = 'Oficinas YA! (renombrado)';          // cambia lo que se pinta
  await espera(TIC * 2);
  comprobar('el refresco ha repintado (dato nuevo)',
    p.$('#memsl')?.textContent.includes('renombrado'), true);
  comprobar('y la confirmación sigue escrita', p.$('#memconf')?.value, PERSONAS[1].user_ref);
  PANORAMA_NOMBRE = 'Oficinas YA!';
  p.w.close();
});

await seccion('Maestro · Pausas y exclusiones: el motivo', async () => {
  const p = await entrarMaestro();
  await irM(p, 'frenos');
  await espera(60);
  escribir(p.w, p.$('#exmot'), 'Pruebas internas del equipo');
  escribir(p.w, p.$('#exnum'), '34600000000@s.whatsapp.net');
  PANORAMA_NOMBRE = 'Oficinas YA! (otra vez)';
  await espera(TIC * 2);
  comprobar('tras un refresco con datos nuevos, el motivo sigue',
    p.$('#exmot')?.value, 'Pruebas internas del equipo');
  comprobar('y el contacto suelto también', p.$('#exnum')?.value, '34600000000@s.whatsapp.net');
  PANORAMA_NOMBRE = 'Oficinas YA!';
  p.w.close();
});

// El maestro con fallos que se pueden encender por prueba.
const FALLO_M = new Set();
const rpcMaestroF = fn => FALLO_M.has(fn) ? { __fallo:'red' } : rpcMaestro(fn);

await seccion('Maestro · un fallo de red en el refresco no borra la lista de clientes', async () => {
  FALLO_M.clear();
  const p = montar(MAESTRO, 1400, rpcMaestroF);
  p.$('#em').value = 'simpliaspain@gmail.com'; p.$('#pw').value = 'x';
  await p.ev('entrar()'); await espera(60);
  comprobar('empieza con el cliente en pantalla', /Oficinas YA!/.test(textoDe(p, '#vista')), true);
  FALLO_M.add('mt_operador_panorama'); FALLO_M.add('mt_mis_incidencias');
  await espera(TIC * 3);
  comprobar('tras refrescos sin red, el cliente sigue ahí', /Oficinas YA!/.test(textoDe(p, '#vista')), true);
  comprobar('sin el aviso de «No se ha podido leer el panorama»', /No se ha podido leer/.test(textoDe(p, '#vista')), false);
  FALLO_M.clear(); p.w.close();
});

await seccion('Maestro · ⟳ no recarga el formulario de Alta', async () => {
  FALLO_M.clear();
  const p = await entrarMaestro();
  await irM(p, 'alta');
  const marco = p.$('#mfalta');
  p.$('#refrescar').click();
  await espera(120);
  comprobar('el mismo formulario, sin recargar', p.$('#mfalta') === marco && !!marco, true);
  p.$('nav button[data-n="alta"]').click();
  await espera(80);
  comprobar('ni al volver a pulsar la pestaña', p.$('#mfalta') === marco, true);
  p.w.close();
});

await seccion('Maestro · sin red al entrar no es «no eres operador»', async () => {
  FALLO_M.clear(); FALLO_M.add('mt_soy_operador');
  const p = montar(MAESTRO, 1400, rpcMaestroF);
  p.$('#em').value = 'simpliaspain@gmail.com'; p.$('#pw').value = 'x';
  await p.ev('entrar()'); await espera(40);
  comprobar('dice que no hay conexión', /conexión/.test(textoDe(p, '#err')), true);
  comprobar('y no que la cuenta no tiene permiso', /permiso de operador/.test(textoDe(p, '#err')), false);
  comprobar('el botón vuelve a estar disponible', p.$('#entrar').disabled, false);
  FALLO_M.clear(); p.w.close();
});

await seccion('Cliente · notas del lead sin el SQL 582 (deshecho): como antes', async () => {
  sinFallos(); FALLO.tipo = 'sinfuncion'; FALLO.fns.add('mt_guardar_lead_notas'); GUARDA_LEAD.length = 0;
  const q = await entrarCliente(1400, rpcLatido);
  await ir(q, 'embudo');
  q.$('.crm-fila[data-crmk="w7"]').click(); await espera(40);
  escribir(q.w, q.$('#f_notas'), 'Sin el 582');
  await espera(1100);
  comprobar('sin el SQL 582, las notas se guardan como antes', GUARDA_LEAD.at(-1)?.p_campos?.notas, 'Sin el 582');
  comprobar('y dice «Guardado»', leerTexto(q, '#fnotas-est'), 'Guardado');
  sinFallos(); q.w.close();
});

await seccion('Cliente · notas: escribir mientras se guarda y cerrar a medias (revisión 18/12)', async () => {
  GUARDA_NOTAS.length = 0; NOTAS_LEAD.clear();
  const p = await entrarCliente(1400);
  await ir(p, 'embudo');
  p.$('.crm-fila[data-crmk="w7"]').click(); await espera(40);
  const base = p.$('#f_notas').value, pre = base ? base + '\n' : '';
  NOTAS_LEAD.set(7, pre + 'Otra persona');
  NOTAS_RETRASO = 400;
  escribir(p.w, p.$('#f_notas'), pre + 'Mía');
  await espera(1150);                         // ya se está guardando…
  escribir(p.w, p.$('#f_notas'), pre + 'Mía y más');   // …y sigue escribiendo
  await espera(2200);
  const queda = NOTAS_LEAD.get(7);
  comprobar('lo escrito mientras se guardaba no repite líneas', queda.split('\n').filter(x => /^Mía/.test(x)).length, 1);
  comprobar('y lleva lo de las dos personas', /Otra persona/.test(queda) && /Mía y más/.test(queda), true);
  comprobar('lo que se ve es lo guardado', p.$('#f_notas').value.trim(), queda.trim());
  // Cerrar la ficha con un guardado en marcha: lo último también se guarda
  escribir(p.w, p.$('#f_notas'), p.$('#f_notas').value + '\nPrimero');
  p.$('#f_notas').dispatchEvent(new p.w.Event('blur'));
  await espera(50);
  escribir(p.w, p.$('#f_notas'), p.$('#f_notas').value + '\nÚltimo');
  p.$('.crm-fila[data-crmk="w9"]').click();   // pasa a otro lead sin esperar (y sin que el campo pierda el foco)
  await espera(1800);
  comprobar('cerrar a medias de un guardado no pierde lo último', /Último/.test(NOTAS_LEAD.get(7)), true);
  comprobar('y lo de antes tampoco', /Primero/.test(NOTAS_LEAD.get(7)), true);
  // Juntar mientras otro guardado espera y la ficha ya se ha cerrado: lo de la otra persona no se borra
  await espera(300);
  p.$('.crm-fila[data-crmk="w7"]').click(); await espera(60);
  NOTAS_LEAD.set(7, NOTAS_LEAD.get(7) + '\nLínea de otra persona');
  escribir(p.w, p.$('#f_notas'), p.$('#f_notas').value + '\nUno');
  p.$('#f_notas').dispatchEvent(new p.w.Event('blur'));
  await espera(50);
  escribir(p.w, p.$('#f_notas'), p.$('#f_notas').value + '\nDos');
  p.$('#f_notas').dispatchEvent(new p.w.Event('blur'));   // queda esperando: el primero aún no ha vuelto
  p.$('.crm-fila[data-crmk="w9"]').click();
  await espera(1800);
  const q7 = NOTAS_LEAD.get(7);
  comprobar('cerrar mientras se junta no borra lo de la otra persona', /Línea de otra persona/.test(q7) && /Dos/.test(q7), true);
  NOTAS_RETRASO = 0; p.w.close();
});

/* ---------- 21/12 · SQL 593: campana de avisos y Configuración › Avisos al móvil ---------- */
const AVISOS = { lista: [], borrados: [], prefs: [], falta: false };
const AV_TIPOS = { correo_revisar: { accion: true, nombre: 'Correos por revisar' }, traspaso: { accion: true, nombre: 'Alguien quiere hablar con una persona' },
                   lead_nuevo: { accion: false, nombre: 'Leads nuevos (los atiende el asistente)' } };
const avisosResp = (p) => ({ avisos: AVISOS.lista.map(x => ({ ...x })), tipos: AV_TIPOS, rol: 'admin',
  prefs: { push: p?.push || {}, silencio_desde: p?.silencio_desde ?? null, silencio_hasta: p?.silencio_hasta ?? null },
  quiere: { correo_revisar: true, traspaso: true, lead_nuevo: !!p?.push?.lead_nuevo }, modo: 'pruebas', operador: false, dispositivos: 0 });
function rpcAvisos(fn, a){
  if (fn.startsWith('mt_panel_') && AVISOS.falta) return { __fallo: 'sinfuncion' };
  switch (fn){
    case 'mt_panel_avisos_lista': return avisosResp();
    case 'mt_panel_aviso_borrar': AVISOS.borrados.push(a.p_id); AVISOS.lista = AVISOS.lista.filter(x => x.id !== a.p_id); return { ok: true };
    case 'mt_panel_avisos_borrar_todos': AVISOS.borrados.push('todos'); AVISOS.lista = []; return { ok: true };
    case 'mt_panel_avisos_prefs_guardar': AVISOS.prefs.push(a.p); return avisosResp(a.p);
    case 'mt_panel_push_clave': return null;
    case 'mt_resumen_servicio': return [{ cliente:'Oficinas YA!', slug:'oficinasya', ajustes:{}, puede_escribir:true, rol:'admin' }];
  }
  return rpcCliente(fn, a);
}

await seccion('Cliente · campana de avisos (SQL 593)', async () => {
  AVISOS.falta = false; AVISOS.borrados.length = 0; AVISOS.prefs.length = 0;
  AVISOS.lista = [
    { id: 11, tipo: 'traspaso', titulo: 'Quiere hablar con una persona', texto: 'Persona 7 · WhatsApp', ir_a: { v: 'convs', ref: PERSONAS[0].user_ref }, cuantos: 1, renovado_en: ahora() },
    { id: 12, tipo: 'lead_nuevo', titulo: 'Lead nuevo', texto: 'Persona 8 · Formulario web', ir_a: { v: 'embudo', lead: 8 }, cuantos: 1, renovado_en: ahora() },
    { id: 13, tipo: 'correo_revisar', titulo: 'Correo por revisar', texto: 'Respuesta a <b>Olga</b>', ir_a: { v: 'correo', hilo: 'h1' }, cuantos: 1, renovado_en: ahora() }];
  const p = await entrarCliente(1400, rpcAvisos);
  await espera(TIC);
  comprobar('la campana sale con el número de avisos', !p.$('#avisos').hidden && leerTexto(p, '#avisos-n') === '3', true);
  comprobar('escucha los cambios de avisos', typeof p.w.__canal?.aviso === 'function', true);
  p.$('#avisos').click(); await espera(60);
  comprobar('al pulsarla se abre la lista', p.w.document.querySelectorAll('#avp-caja .avp-fila').length, 3);
  comprobar('lo que viene de fuera va como texto', /Respuesta a <b>Olga<\/b>/.test(leerTexto(p, '#avp-caja')) && !p.$('#avp-caja small b'), true);
  p.$('#avp-caja [data-avp="ver"][data-id="11"]').click(); await espera(60);
  comprobar('al tocar uno se despliega ahí mismo, con lo que se puede hacer',
    [...p.w.document.querySelectorAll('#avp-caja .avp-fila.on .avp-acc .cbtn')].map(b => b.textContent).join(' · '), 'Escribir · Llamar · Ya contactado · Luego');
  p.$('#avp-caja [data-avp="ver"][data-id="13"]').click(); await espera(120);
  comprobar('y solo hay uno desplegado', p.w.document.querySelectorAll('#avp-caja .avp-fila.on').length + '|' + p.$('#avp-caja .avp-fila.on')?.dataset.fila, '1|13');
  p.$('#avp-caja [data-avp="borrar"][data-id="13"]').click(); await espera(260);
  comprobar('borrar uno lo quita de la lista y de la base', p.w.document.querySelectorAll('#avp-caja .avp-fila').length === 2 && AVISOS.borrados.includes(13), true);
  comprobar('y baja el número', leerTexto(p, '#avisos-n'), '2');
  comprobar('y se abre el siguiente, sin volver a pulsar', p.$('#avp-caja .avp-fila.on')?.dataset.fila, '12');
  p.$('#avp-caja [data-avp="ir"][data-id="12"]').click(); await espera(350);
  comprobar('un aviso de lead abre el lead en Leads', p.$('nav button[data-v="embudo"]')?.classList.contains('on') && !!p.$('#crm-cajon.on #f_notas'), true);
  comprobar('y la lista se cierra', !!p.$('#avp-caja'), false);
  AVISOS.lista.push({ id: 14, tipo: 'traspaso', titulo: 'Quiere hablar con una persona', texto: 'Persona 9 · WhatsApp', ir_a: { v: 'convs', ref: PERSONAS[2].user_ref }, cuantos: 1, renovado_en: ahora() });
  p.w.__canal.aviso({ payload: { id: 14, tipo: 'traspaso', abierto: true } }); await espera(600);
  comprobar('el de lead, que solo informa, se ha quitado al abrirlo; el nuevo sube el número', leerTexto(p, '#avisos-n') + '|' + AVISOS.borrados.includes(12), '2|true');
  p.$('#avisos').click(); await espera(40);
  p.$('main')?.click(); await espera(40);
  comprobar('un clic fuera cierra la lista', !!p.$('#avp-caja'), false);
  p.$('#avisos').click(); await espera(40);
  p.$('#avp-caja [data-avp="todos"]').click(); await espera(30);
  comprobar('«Quitar todos» pregunta antes', !!p.$('#crpreg') && !AVISOS.borrados.includes('todos'), true);
  p.$('#crpreg [data-si]').click(); await espera(80);
  comprobar('«Quitar todos» la deja vacía y sin número', /No tienes nada pendiente/.test(leerTexto(p, '#avp-caja')) && p.$('#avisos-n').hidden && AVISOS.borrados.includes('todos'), true);
  p.$('#avp-caja [data-avp="ajustes"]').click(); await espera(400);
  comprobar('«Ajustes» lleva a Configuración › Avisos', p.$('[data-aj="avisos"]')?.classList.contains('on') && !!p.$('#aj-movil h3'), true);
  comprobar('sin un navegador que pueda, lo dice', /no puede recibir avisos|pantalla de inicio/.test(leerTexto(p, '#aj-movil')), true);
  comprobar('lo informativo, apagado por defecto', p.$('#aj-movil [data-avptipo="lead_nuevo"]')?.checked, false);
  const c = p.$('#aj-movil [data-avptipo="lead_nuevo"]'); c.checked = true; c.dispatchEvent(new p.w.Event('change', { bubbles: true })); await espera(80);
  comprobar('encenderlo lo guarda sin tocar lo demás', AVISOS.prefs.at(-1)?.push?.lead_nuevo === true && AVISOS.prefs.at(-1)?.push?.correo_revisar === true, true);
  comprobar('y dice «Guardado»', leerTexto(p, '#msgavp'), 'Guardado.');
  const d = p.$('#avp-desde'); d.value = '22'; d.dispatchEvent(new p.w.Event('change', { bubbles: true })); await espera(80);
  comprobar('las horas de silencio se guardan', AVISOS.prefs.at(-1)?.silencio_desde, 22);
  p.w.close();
});

// Al tocar una notificación con el panel cerrado: …/#aviso=<id>&t=<slug>
async function entrarConEnlace(hash){
  const p = montar(INDEX, 1400, rpcAvisos, w => w.history.replaceState(null, '', '/staging/' + hash));
  leaflet(p.w);
  p.$('#login').style.display = 'none'; p.$('#app').style.display = 'block';
  await p.ev('arrancar()'); await espera(400);
  return p;
}
await seccion('Cliente · tocar una notificación del móvil (SQL 593)', async () => {
  AVISOS.falta = false;
  AVISOS.lista = [{ id: 21, tipo: 'traspaso', titulo: 'Quiere hablar con una persona', texto: 'Persona 7 · WhatsApp', ir_a: { v: 'convs', ref: PERSONAS[0].user_ref }, cuantos: 1, renovado_en: ahora() }];
  let p = await entrarConEnlace('#aviso=21&t=oficinasya');
  comprobar('abre la pantalla del aviso', p.$('nav button[data-v="convs"]')?.classList.contains('on'), true);
  comprobar('y limpia la dirección', p.w.location.hash, '');
  p.w.close();
  p = await entrarConEnlace('#aviso=99&t=oficinasya');
  comprobar('si ya está resuelto, el Latido se pinta igual (no se queda cargando)', latidoPintado(p), true);
  comprobar('y enseña la lista de lo que queda', !!p.$('#avp-caja .avp-fila[data-id], #avp-caja .avp-fila'), true);
  p.w.close();
  p = await entrarConEnlace('#avisos=movil');
  comprobar('el aviso de prueba lleva a Configuración › Avisos', p.$('[data-aj="avisos"]')?.classList.contains('on') && !!p.$('#aj-movil'), true);
  p.w.close();
  p = await entrarConEnlace('#aviso=21&t=otra-empresa');
  comprobar('de otra empresa, sin ser del equipo: lo dice y pinta el Latido', latidoPintado(p), true);
  p.w.close();
});

await seccion('Cliente · sin el SQL 593: sin campana ni pestaña', async () => {
  AVISOS.falta = true;
  const p = await entrarCliente(1400, rpcAvisos);
  await espera(TIC);
  comprobar('sin las funciones, la campana no sale', p.$('#avisos').hidden, true);
  await ir(p, 'ajustes'); await espera(200);
  p.$('[data-aj="avisos"]').click(); await espera(150);
  comprobar('ni los avisos al móvil, pero sí los correos de la empresa', !!p.$('#aj-movil') + '|' + !!p.$('#ea0'), 'false|true');
  AVISOS.falta = false; p.w.close();
});

/* ---------- 21/12 · barra de pestañas del móvil ---------- */
await seccion('Cliente · barra de pestañas del móvil y «Más»', async () => {
  const p = await entrarCliente(390);
  await espera(60);
  const abajo = () => [...p.w.document.querySelectorAll('#tabbar [data-tbv]')].map(b => b.dataset.tbv);
  const visibles = [...p.w.document.querySelectorAll('nav button[data-v]')].filter(b => !b.hidden).map(b => b.dataset.v);
  comprobar('la barra se pinta y marca el body', p.w.document.body.classList.contains('contab'), true);
  comprobar('abajo van como mucho cuatro apartados y «Más»',
    abajo().length >= 1 && abajo().length <= 4 && !!p.$('#tabbar [data-tbmas]'), true);
  comprobar('el primero es Latido', abajo()[0] === 'latido' && p.$('#tabbar [data-tbv="latido"] .tb-t')?.textContent === 'Latido', true);
  comprobar('en el orden pedido: Latido, Correo, WhatsApp, Leads (los que tenga)', abajo().slice(0, visibles.includes('correo') ? 4 : 3).join(), ['latido', 'correo', 'convs', 'embudo'].filter(v => visibles.includes(v)).join());
  comprobar('solo apartados que tiene la empresa', abajo().every(v => visibles.includes(v)), true);
  comprobar('el abierto va marcado', p.$('#tabbar [data-tbv="latido"]').classList.contains('on'), true);
  p.$('#tabbar [data-tbv="convs"]')?.click(); await espera(80);
  comprobar('tocar una pestaña abre su apartado', p.w.document.body.dataset.vista, 'convs');
  comprobar('y la marca a ella', p.$('#tabbar [data-tbv="convs"]')?.classList.contains('on') && !p.$('#tabbar [data-tbv="latido"]').classList.contains('on'), true);
  p.$('#tabbar [data-tbmas]').click(); await espera(20);
  const hoja = p.$('#tbHoja');
  comprobar('«Más» abre la hoja', !!hoja, true);
  comprobar('con lo que no cabe abajo, sin repetir lo de abajo',
    visibles.filter(v => !abajo().includes(v)).every(v => !!hoja.querySelector(`[data-tbv="${v}"]`))
    && abajo().every(v => !hoja.querySelector(`[data-tbv="${v}"]`)), true);
  comprobar('y con «Salir»', !!hoja.querySelector('[data-tbclic="salir"]'), true);
  comprobar('el botón dice que está abierta', p.$('#tabbar [data-tbmas]').getAttribute('aria-expanded'), 'true');
  hoja.querySelector('[data-tbv="ajustes"]')?.click(); await espera(150);
  comprobar('tocar una fila de la hoja abre el apartado y la cierra', p.w.document.body.dataset.vista === 'ajustes' && !p.$('#tbHoja'), true);
  comprobar('«Más» queda marcado si lo abierto está dentro', p.$('#tabbar [data-tbmas]').classList.contains('on'), true);
  const agenda = p.$('nav button[data-v="agenda"]');
  if (agenda){ agenda.hidden = true; await espera(20);
    comprobar('si la empresa no tiene Agenda, entra la siguiente', !abajo().includes('agenda') && abajo().length === Math.min(4, visibles.length - 1), true);
    agenda.hidden = false; }
  await espera(30); p.w.close();
});

/* ---------- 26/12 · entrada en dos pasos, Tu cuenta, horas de los avisos y mensajes corregidos ---------- */
await seccion('Entrada · en dos pasos (26/12)', async () => {
  const p = montar(INDEX, 1400, rpcCliente); leaflet(p.w); await espera(40);
  const paso = () => p.$('#login').dataset.paso;
  comprobar('empieza por Google o el correo', paso(), '1');
  p.$('#en-seguir').click(); comprobar('sin un correo bueno no sigue, y lo dice', paso() + '|' + /Escribe tu correo completo/.test(p.$('#err').textContent), '1|true');
  p.$('#em').value = 'nadie@no-existe.es'; p.$('#en-seguir').click();
  comprobar('con cualquier correo pasa a la contraseña (no dice quién tiene cuenta)', paso() + '|' + p.$('#en-quien').textContent, '2|nadie@no-existe.es');
  p.$('#en-volver').click(); comprobar('se puede cambiar de correo', paso() + '|' + p.$('#em').value, '1|nadie@no-existe.es');
  p.$('#em').dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Enter' })); comprobar('Intro también sigue', paso(), '2');
  p.$('#pw').value = 'mal'; p.$('#entrar').click(); await espera(40);
  comprobar('el botón «Entrar al panel» entra (aquí, con la contraseña mal)', p.w.__entradas + '|' + /Correo o contraseña incorrectos/.test(p.$('#err').textContent), '1|true');
  p.$('#pw').value = 'buena'; p.$('#entrar').click(); await espera(120);
  comprobar('con la buena, dentro', p.$('#login').style.display + '|' + p.$('#app').style.display, 'none|block');
  comprobar('sin «Servicio disponible»', /Servicio disponible/i.test(p.$('#login').textContent), false);
  p.w.close();
});

await seccion('Cliente · Tu cuenta (SQL 717)', async () => {
  let YO1 = { ok: true, nombre: 'Ana <b>Ruiz</b>', email: 'ana@centro.es', foto: null }; const mandado = [];
  const rpc = (fn, a) => fn === 'mt_mi_cuenta' ? { ...YO1 } : fn === 'mt_mi_cuenta_guardar' ? (mandado.push(a.p), YO1 = { ...YO1, ...a.p }) : rpcAvisos(fn, a);
  const p = await entrarCliente(1400, rpc); await ir(p, 'ajustes'); p.$('[data-aj="cuenta"]').click(); await espera(80);
  const n = () => p.$('#aj-cuenta input[type="text"], #aj-cuenta input:not([type])'), form = f => p.$('#aj-cuenta form[data-yo="' + f + '"]') || p.$('#aj-cuenta [data-yo="' + f + '"]')?.closest('form');
  comprobar('enseña el nombre tal cual, como texto', n()?.value + '|' + !!p.$('#aj-cuenta b b'), 'Ana <b>Ruiz</b>|false');
  comprobar('y el correo', p.$('#aj-cuenta').innerHTML.includes('ana@centro.es'), true);
  n().value = 'Ana Ruiz'; n().dispatchEvent(new p.w.Event('input', { bubbles: true }));
  form('perfil').dispatchEvent(new p.w.Event('submit', { bubbles: true, cancelable: true })); await espera(60);
  comprobar('guardar manda solo el nombre', JSON.stringify(mandado), '[{"nombre":"Ana Ruiz"}]');
  p.$('#aj-cuenta [data-yo="clave"]').click(); await espera(30);
  const claves = [...p.w.document.querySelectorAll('#aj-cuenta input[type="password"]')];
  comprobar('cambiar la contraseña pide la de ahora y la nueva', claves.length >= 2, true);
  const cambios = []; p.w.supabase.auth.updateUser = async o => { cambios.push(o); return { data: {}, error: null }; };
  const manda = async (...v) => { [...p.w.document.querySelectorAll('#aj-cuenta input[type="password"]')].forEach((c, i) => { c.value = v[i] ?? v[1]; c.dispatchEvent(new p.w.Event('input', { bubbles: true })); });
    form('clavef').dispatchEvent(new p.w.Event('submit', { bubbles: true, cancelable: true })); await espera(80); };
  await manda('mal', 'Nueva-clave-2026');
  comprobar('con la de ahora mal, no cambia nada y lo dice', cambios.length + '|' + /contraseña de ahora/i.test(p.$('#aj-cuenta').textContent), '0|true');
  await manda('buena', 'Nueva-clave-2026');
  comprobar('con la buena, cambia', JSON.stringify(cambios), '[{"password":"Nueva-clave-2026"}]');
  p.w.close();
});

await seccion('Cliente · avisos a unas horas y mensajes corregidos (SQL 716)', async () => {
  AVISOS.falta = false; AVISOS.lista = []; AVISOS.prefs.length = 0;
  const p = await entrarCliente(1400, rpcAvisos); await ir(p, 'ajustes'); p.$('[data-aj="avisos"]').click(); await espera(150);
  const modo = v => p.$('input[name="avp-modo"][value="' + v + '"]'), cambia = el => el.dispatchEvent(new p.w.Event('change', { bubbles: true }));
  comprobar('de entrada, al momento', modo('ya')?.checked, true);
  modo('horas').checked = true; cambia(modo('horas')); await espera(80);
  comprobar('a unas horas: propone 9, 13 y 18', JSON.stringify(AVISOS.prefs.at(-1)?.horas), '[9,13,18]');
  comprobar('las horas del modo «al momento» se vacían', (modo('ya').checked = true, cambia(modo('ya')), await espera(80), (AVISOS.prefs.at(-1)?.horas || []).length), 0);
  comprobar('una edición de WhatsApp no sale en clave', p.ev("limpiaMensaje('[Mensaje de tipo edit]') + '|' + limpiaMensaje('[Mensaje de tipo cosa_rara]').includes('[Mensaje') + '|' + limpiaMensaje('[Mensaje corregido] Somos 8') + '|' + msjEditado('[Mensaje corregido] Somos 8')"), 'Mensaje editado|false|Somos 8|true');
  p.w.close();
});

/* ---------- 21/12 · Configuración en el móvil, como en el iPhone ---------- */
await seccion('Cliente · Configuración del móvil: lista y apartado con «‹ Configuración»', async () => {
  const p = await entrarCliente(390, rpcAvisos);
  p.w.matchMedia = q => ({ matches: /max-width:\s*(820|640)px/.test(q), addEventListener(){}, removeEventListener(){} });
  p.w.Element.prototype.scrollIntoView = function(){};
  await ir(p, 'ajustes'); await espera(80);
  const aj = () => p.$('#vista .aj2');
  comprobar('entrar desde el menú enseña la lista de apartados', aj()?.classList.contains('aj-lista'), true);
  comprobar('cada fila lleva su flecha', [...p.w.document.querySelectorAll('.aj2-filas [data-aj]')].every(b => !!b.querySelector('.aj2-flecha')), true);
  p.$('.aj2-filas [data-aj="whatsapp"]')?.click(); await espera(120);
  comprobar('tocar una fila abre el apartado', !aj()?.classList.contains('aj-lista') && !!p.$('.aj2-filas [data-aj="whatsapp"].on'), true);
  comprobar('con «‹ Configuración» y su nombre arriba',
    p.$('.aj2-volver')?.textContent.trim() === 'Configuración' && p.$('.aj2-mtit')?.textContent === 'WhatsApp', true);
  comprobar('y lo de ese apartado', /Cómo se ve la pestaña WhatsApp/.test(p.$('.aj2-cont')?.textContent || ''), true);
  p.$('.aj2-volver')?.click(); await espera(20);
  comprobar('«‹ Configuración» vuelve a la lista', aj()?.classList.contains('aj-lista'), true);
  await p.ev('pintarAjustes(true)'); await espera(60);
  comprobar('al refrescarse sigue en la lista', aj()?.classList.contains('aj-lista'), true);
  await p.ev("avpIrAjustes('datos')"); await espera(80);
  comprobar('un enlace a un apartado va directo a él', !aj()?.classList.contains('aj-lista') && p.$('.aj2-mtit')?.textContent === 'Tus datos', true);
  await ir(p, 'ajustes'); await espera(80);
  comprobar('volver a tocar Configuración en el menú lleva a la lista', aj()?.classList.contains('aj-lista'), true);
  await p.ev("ajIrA('whatsapp', 'Cómo se ve la pestaña WhatsApp')"); await espera(120);
  comprobar('el buscador, desde la lista, abre el apartado que toca', !aj()?.classList.contains('aj-lista') && p.$('.aj2-mtit')?.textContent === 'WhatsApp', true);
  await ir(p, 'ajustes'); await espera(80);
  comprobar('las reglas del menú de arriba ya no tocan el de Configuración', /\n\s*nav\{order:3/.test(fs.readFileSync(INDEX, 'utf8')), false);
  // El aviso de prueba dice algo al momento y luego lo que ha pasado
  await p.ev("avpIrAjustes('movil')"); await espera(80);
  const caja = p.$('#aj-movil');
  if (caja){
    caja.insertAdjacentHTML('beforeend', '<button type="button" id="t-probar" data-avpm="probar">Probar</button>' + (p.$('#msgavpm') ? '' : '<span id="msgavpm"></span>'));
    p.w.eval(`window.__rpc = supabase.rpc; supabase.rpc = (fn, a) => fn === 'mt_panel_push_probar' ? Promise.resolve({ data: { ok: false, motivo: 'espera' } }) : window.__rpc(fn, a);`);
    p.$('#t-probar').click();
    comprobar('al tocar «Mandarme un aviso de prueba» dice «Enviando…» al momento', p.$('#msgavpm')?.textContent, 'Enviando…');
    await espera(30);
    comprobar('y luego lo que ha pasado', /Espera unos segundos/.test(p.$('#msgavpm')?.textContent || ''), true);
    p.w.eval('supabase.rpc = window.__rpc');
  }
  await espera(30); p.w.close();
});

/* ---------- 22/12: lo que salió en la revisión. Cada prueba repite un fallo que se vio de verdad. ---------- */
const SINRED = { __fallo: 'red' };
await seccion('Revisión 22/12 · WhatsApp: un mensaje no sale dos veces ni se pierde', async () => {
  const p = await entrarCliente(1400); await ir(p, 'convs');
  const ref = PERSONAS[0].user_ref; p.$(`.pers[data-c="${ref}"]`).click(); await espera(60);
  const inv = p.w.supabase.functions.invoke; const env = []; let suelta;
  p.w.supabase.functions.invoke = async (n, o) => { env.push(o.body); return new Promise(r => { suelta = r; }); };
  escribir(p.w, p.$('#wa-txt'), 'Hola, te llamo'); p.$('#wa-env').click(); await espera(30);
  MENSAJES[ref].push({ papel: 'human', contenido: 'escribe mientras sale', cuando: ahora() }); await espera(TIC * 3);
  comprobar('si se repinta mientras sale, se sigue viendo saliendo, con la caja libre', p.$('#wa-env').getAttribute('aria-busy') + '|' + p.$('#wa-txt').value, 'true|');
  p.$('#wa-env').click(); await espera(20);
  comprobar('y pulsar otra vez no lo manda dos veces', env.length, 1);
  suelta({ data: null, error: { name: 'FunctionsFetchError', message: 'Failed to send a request to the Edge Function' } }); await espera(60);
  comprobar('si se corta, lo escrito sigue ahí', p.$('#wa-txt').value, 'Hola, te llamo');
  p.$('#wa-env').click(); await espera(30);
  comprobar('repetirlo lleva el mismo número (el servidor no lo repite)', env.length === 2 && env[0].peticion === env[1].peticion, true);
  suelta({ data: { estado: 'dudoso', error: 'No sabemos si este mensaje ha salido.' }, error: { message: 'x' } }); await espera(60);
  comprobar('si no se sabe si salió, lo dice', /No sabemos si/.test(leerTexto(p, '#wa-nota')), true);
  p.$('#wa-env').click(); await espera(30);
  comprobar('y si la persona insiste, sale con otro número', env.length === 3 && env[2].peticion !== env[1].peticion, true);
  suelta({ data: { ok: true }, error: null }); await espera(80);
  comprobar('enviado: la caja se vacía', p.$('#wa-txt').value, '');
  // Otra conversación mientras sale: lo escrito después no se borra, y si se corta no dice «no se ha enviado»
  escribir(p.w, p.$('#wa-txt'), 'Primero'); p.$('#wa-env').click(); await espera(20);
  escribir(p.w, p.$('#wa-txt'), 'Segundo a medias'); p.$(`.pers[data-c="${PERSONAS[1].user_ref}"]`).click(); await espera(60);
  suelta({ data: { ok: true, sin_apuntar: true }, error: null }); await espera(60);
  comprobar('lo escrito mientras salía el anterior sigue guardado', p.ev(`WA_BORR.get(${JSON.stringify(ref)})`), 'Segundo a medias');
  comprobar('si no se pudo pausar al asistente, se dice', /no hemos podido pausar/.test(leerTexto(p, '#cotoast')), true);
  p.$(`.pers[data-c="${ref}"]`).click(); await espera(60); p.$('#wa-env').click(); await espera(20);
  p.$(`.pers[data-c="${PERSONAS[1].user_ref}"]`).click(); await espera(60);
  suelta({ data: { estado: 'dudoso', error: 'No sabemos si este mensaje ha salido.' }, error: { message: 'x' } }); await espera(60);
  comprobar('sin saber si salió, no dice «no se ha enviado»', /No sabemos/.test(leerTexto(p, '#cotoast')) && !/no se ha enviado/.test(leerTexto(p, '#cotoast')), true);
  p.w.supabase.functions.invoke = inv; await espera(30); p.w.close();
});
// 23/12: «Guardar» al salir guarda solo lo tocado, y nunca dice que está guardado lo que no lo está.
await seccion('Configuración · «Guardar» al salir', async () => {
  limpiarDemo(); AJUSTES = { email_avisos: [] }; NUMEROS_SIN_PARAMS = true;
  const mandado = [];
  const p = await entrarCliente(1400, async (fn, a) => { if (/^mt_guardar_(ajustes|parametros)/.test(fn)) mandado.push(a); return rpcDemo(fn, a); });
  p.w.Element.prototype.scrollIntoView = function(){};   // jsdom no lo trae
  await ir(p, 'ajustes'); await espera(150);
  const preg = () => p.w.document.getElementById('crpreg');
  comprobar('Puesta a punto pide el correo', !!p.$('#pp-mail'), true);
  escribir(p.w, p.$('#pp-mail'), 'ana@empresa'); await ir(p, 'latido'); await espera(60);
  comprobar('un correo a medias: pregunta', !!preg(), true);
  preg().querySelector('[data-no]').click(); await espera(200);
  comprobar('«Guardar» con el correo a medias: se queda y no manda nada', p.w.document.body.dataset.vista + '|' + mandado.length + '|' + p.$('#pp-mail')?.value, 'ajustes|0|ana@empresa');
  escribir(p.w, p.$('#pp-mail'), 'ana@empresa.es'); await ir(p, 'latido'); await espera(60);
  preg()?.querySelector('[data-no]').click(); await espera(400);
  comprobar('con el correo bien: guarda solo eso y sale', p.w.document.body.dataset.vista + '|' + JSON.stringify(mandado), 'latido|' + JSON.stringify([{ p_ajustes: { email_avisos: ['ana@empresa.es'] } }]));
  await cerrarLimpio(p);
});
// 23/12: el micrófono deja 44px libres en el campo; las copias que dan la altura o el subrayado, también.
comprobar('dictado: el borrador de Correo y «Lo que sabe» parten las líneas igual que su copia',
  /\.con-dictado \.cr-bocaja::after,\s*\.con-dictado \.pl-txt[^{]*\.pl-txt-f\{padding-right:44px!important\}/.test(fs.readFileSync(INDEX, 'utf8')), true);
await seccion('Revisión 22/12 · lo que no se guarda, se dice', async () => {
  limpiarDemo();
  let p = await entrarCliente(1400, async (fn, a) => fn === 'mt_guardar_ajustes' ? SINRED : rpcDemo(fn, a));
  await ir(p, 'ajustes'); await espera(150);
  p.$('[data-aj="avisos"]').click(); await espera(120);
  const i = p.$('#ea0'); i.value = 'nuevo@empresa.es'; i.dispatchEvent(new p.w.Event('input', { bubbles: true }));
  await ir(p, 'latido'); await espera(300);
  comprobar('Configuración: salir con un cambio que no se guarda', /Configuración no se ha guardado/.test(leerTexto(p, '#cotoast')), true);
  await espera(30); p.w.close();
  limpiarDemo();
  p = await entrarCliente(1400, async (fn, a) => fn === 'mt_panel_leads_seguimiento' ? { ok: true, dias: 2, puede: true, yo: 'a@b.es', usuarios: [], leads: [] }
    : fn === 'mt_panel_lead_paso' ? SINRED : rpcDemo(fn, a));
  await ir(p, 'embudo'); await espera(200); p.$('.crm-fila[data-crmk^="w"]').click(); await espera(150);
  const s = p.$('#f_paso'); s.value = 'Llamar el lunes'; s.dispatchEvent(new p.w.Event('input', { bubbles: true })); p.ev('crmCerrarCajon()'); await espera(400);
  comprobar('Leads: cerrar la ficha con el siguiente paso sin guardar', /Siguiente paso.*No se ha podido guardar/.test(leerTexto(p, '#cotoast')), true);
  await espera(30); p.w.close();
});
await seccion('Revisión 22/12 · elegir empresa, atrás y Configuración sin red', async () => {
  limpiarDemo(); CANDADO_ABIERTO = false;
  let p = await entrarCliente(390, async (fn, a) => fn === 'mt_mis_clientes' ? [{ slug: 'oficinasya', nombre: 'A', activo: true }, { slug: 'otra', nombre: 'B', activo: true }] : rpcCandado(fn, a));
  await espera(150); await p.ev('opElegir()'); await espera(TIC * 5);
  comprobar('la lista de empresas no la tapa el Latido', !!p.$('.opelegir') && p.w.document.body.classList.contains('eligiendo'), true);
  p.w.close();
  limpiarDemo(); let cae = false;
  p = await entrarCliente(390, async (fn, a) => fn === 'mt_resumen_servicio' && cae ? SINRED : rpcDemo(fn, a));
  const atras = async () => { p.w.history.back(); await espera(120); };
  await ir(p, 'convs'); await ir(p, 'embudo'); await atras();
  comprobar('«atrás» vuelve a la pantalla de antes', p.ev('VISTA'), 'convs');
  await atras(); comprobar('y otra vez, a la primera', p.ev('VISTA'), 'latido');
  const n0 = p.w.history.length; p.w.history.replaceState({ panelVista: 'convs' }, ''); await ir(p, 'convs');   // como tras recargar en WhatsApp
  comprobar('recargar no añade un «atrás» de más', p.w.history.length, n0);
  cae = true; await ir(p, 'ajustes'); await espera(300);
  comprobar('Configuración sin red: deja reintentar', !!p.$('[data-reintentar]'), true);
  await espera(30); p.w.close();
});
await seccion('Revisión 22/12 · la descarga no trae fórmulas', async () => {
  const p = await entrarCliente(1400);
  const f = v => p.ev(`plCsvCelda(${JSON.stringify(v)})`);
  comprobar('un mensaje que empieza por = es texto', f('=HYPERLINK("http://x")'), `"'=HYPERLINK(""http://x"")"`);
  comprobar('un teléfono y un número siguen igual', [f('+34600111222'), f(-3.5), f('@casa')].join(), "+34600111222,-3,5,'@casa");
  comprobar('las fechas, en hora de Madrid', [f('2026-12-22T23:30:00+00:00'), f('2026-12-22')].join(), '23/12/2026 00:30,22/12/2026');
  p.w.close();
});
await seccion('Revisión 22/12 · el segundo factor', async () => {
  const p = await entrarCliente(1400); let buenos = 0;
  const auth = p.w.supabase.auth; auth.getSession = async () => ({ data: { session: { user: { factors: [{ id: 'f1', status: 'verified', factor_type: 'totp' }] } } } });
  auth.mfa = { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal1', nextLevel: 'aal2' } }),
    challengeAndVerify: async ({ code }) => code === '123456' ? (buenos++, { error: null }) : { error: { message: 'Invalid TOTP code' } } };
  p.ev('window.__f = "espera"; void factorPasar().then(r => { window.__f = r; })'); await espera(80);
  const mandar = async c => { p.$('#fac-cod').value = c; p.$('#fac-form').dispatchEvent(new p.w.Event('submit', { bubbles: true, cancelable: true })); await espera(40); };
  comprobar('con él activado, pide el código', !!p.$('#fac-velo') && p.w.__f, 'espera');
  await mandar('000000'); comprobar('uno malo no deja pasar', p.w.__f + '|' + /no es correcto/.test(leerTexto(p, '#fac-err')), 'espera|true');
  await mandar('123 456'); comprobar('el bueno sí', [p.w.__f, buenos, !p.$('#fac-velo')].join(), 'true,1,true');
  auth.mfa.getAuthenticatorAssuranceLevel = async () => ({ data: { currentLevel: 'aal1', nextLevel: 'aal1' } });
  comprobar('quien no lo tiene no nota nada', await p.ev('factorPasar()'), true);
  p.w.close();
});

// 22/12: el mismo archivo va a la raíz con los planes cerrados. Aunque la base diga que una empresa tiene un plan público
// o que está de alta, en producción no sale nada de los planes, ni guías, ni alta, ni Google.
await seccion('Producción · los planes, cerrados', async () => {
  for (const plan of ['gratis', 'centro', 'red']){
    const p = await entrarCliente(1400, (n, a) => n === 'mt_mi_plan' ? { ok: true, plan, creditos: 1000, creditos_usados: 1 }
      : n === 'mt_alta_estado' ? { ok: true, autoservicio: true, estado: 'confirmada' } : rpcCliente(n, a));
    await espera(60);
    const sale = ['asistente', 'chatweb', 'plan'].filter(v => !p.$(`nav button[data-v="${v}"]`).hidden).join();
    comprobar(`${plan}: ${EN_RAIZ ? 'no sale nada de los planes' : 'en staging sí sale «Plan y uso»'}`, EN_RAIZ ? sale : /plan/.test(sale), EN_RAIZ ? '' : true);
    if (EN_RAIZ){
      comprobar(`${plan}: ni los créditos en el menú`, p.$('#navcred')?.hidden ?? true, true);
      comprobar(`${plan}: ni guías, alta o Google`, [p.ev("plGuia('alta')"), !!p.$('#lpie'), p.$('#g-entrar').hidden].join(), ',false,true');
      comprobar(`${plan}: y WhatsApp y Leads siguen`, ['convs', 'embudo'].every(v => !p.$(`nav button[data-v="${v}"]`).hidden), true);
      comprobar(`${plan}: los precios de prueba, solo en staging`, p.ev("typeof plMarcoUrl === 'function' ? plMarcoUrl() : PL_MARCO_URL"), 'https://main.simpliaspain-web.pages.dev/planes-panel');
      await ir(p, 'plan'); comprobar(`${plan}: aunque se fuerce la pantalla`, /¿Quieres esta pantalla/.test(leerTexto(p, '#vista')), true);
    }
    p.w.close();
  }
});

// 22/12: la función «enviar-whatsapp» puede no estar publicada (404): «Enviar» abre WhatsApp con el texto, como antes.
await seccion('Panel 10 · WhatsApp sin la función publicada', async () => {
  const p = await entrarCliente(1400); let abierto = []; p.w.open = u => { abierto.push(u); return null; };
  p.w.fetch = async () => ({ status: 404 });
  await ir(p, 'convs'); p.$(`.pers[data-c="${PERSONAS[0].user_ref}"]`).click(); await espera(60);
  INVOCADAS.length = 0; escribir(p.w, p.$('#wa-txt'), 'Hola & adiós'); await espera(20);
  comprobar('al escribir, lo dice encima de la caja', /Se abre el WhatsApp de la empresa/.test(leerTexto(p, '#wa-nota')), true);
  p.$('#wa-env').click();
  comprobar('abre WhatsApp al momento, con el texto', abierto.length === 1 && /^https:\/\/wa\.me\/\d+\?text=Hola%20%26%20adi/.test(abierto[0]), true);
  comprobar('no llama a la función y la caja se vacía', INVOCADAS.length + '|' + p.$('#wa-txt').value, '0|');
  p.w.close();
  const q = await entrarCliente(1400); abierto = []; q.w.open = u => { abierto.push(u); return null; };
  await ir(q, 'convs'); q.$(`.pers[data-c="${PERSONAS[0].user_ref}"]`).click(); await espera(60);
  FUNCION_RESP = { data: null, error: { message: 'x', context: { status: 404 } } };
  escribir(q.w, q.$('#wa-txt'), 'Segundo'); q.$('#wa-env').click(); await espera(60);
  comprobar('si se cae después: avisa y no borra', /otra vez/.test(leerTexto(q, '#wa-nota')) + '|' + q.$('#wa-txt').value, 'true|Segundo');
  q.$('#wa-env').click(); comprobar('y al volver a pulsar abre WhatsApp', abierto.length, 1);
  q.w.close();
});

// Lo que ve el cliente de siempre: sin plan (como Oficinas YA).
await seccion('Panel 10 · empresa sin plan', async () => {
  const p = await entrarCliente(1400, (n, a) => n === 'mt_mi_plan' ? { ok: true, plan: null } : n === 'mt_alta_estado' ? { ok: false } : rpcCliente(n, a));
  await espera(60);
  const sale = v => !p.$(`nav button[data-v="${v}"]`).hidden;
  comprobar('sin nada de los planes', ['asistente', 'chatweb', 'plan'].some(sale), false);
  comprobar('con lo suyo', ['latido', 'convs', 'embudo', 'conexiones', 'ajustes'].every(sale), true);
  INVOCADAS.length = 0; await ir(p, 'conexiones'); await espera(80);
  if (EN_RAIZ){
    comprobar('Conexiones no enlaza a la web de staging', /pages\.dev|\/staging\//.test(p.$('#vista').innerHTML), false);
    comprobar('sin aviso de cookies', p.ev('phActiva()'), false);
    p.ev('asisMarcar()');
    for (const q of ['qué precio tiene el plan', 'abre la guía de whatsapp', 'poner el chat en mi web', 'xyzzy']){
      await p.ev(`asisPreguntar(${JSON.stringify(q)})`); await espera(40);
    }
    const todo = p.$('#asis').textContent;
    comprobar('«Pregúntame» contesta', /Eso no lo sé responder desde aquí/.test(todo), true);
    comprobar('y no ofrece guías ni planes', /guía|Individual|Probar y publicar/i.test(todo.replace(/qué precio tiene el plan|abre la guía de whatsapp/g, '')), false);
  }
  const PME_RAW = p.ev("pmeCaja({ ok: true, modulo: true, puede: true, paginas: [], claves: [] })");
  comprobar('la tarjeta de Meta Ads sale entera, sin código a la vista', /Make o Zapier/.test(PME_RAW) + '|' + /\$\{/.test(PME_RAW + p.$('#vista').innerHTML), 'true|false');
  comprobar('y no llama a pagos', INVOCADAS.some(i => /^planes-/.test(i[0])), false);
  p.w.close();
});

// 22/12: Configuración › Plantillas de WhatsApp. Solo para empresas con WhatsApp por la app de Simplia en Meta.
await seccion('Plantillas de WhatsApp', async () => {
  const pedidas = [], META = [
    { nombre: 'oferta_navidad', idioma: 'es', categoria: 'MARKETING', estado: 'rechazada', motivo: 'TAG_CONTENT_MISMATCH', cuerpo: 'Hola {{1}}, <b>mira</b> esto.' },
    { nombre: 'recordatorio_visita', idioma: 'es', categoria: 'UTILITY', estado: 'aprobada', cuerpo: 'Hola {{1}}, tu visita es el {{2}}.' }];
  let sale = true, contesta = null;
  const rpc = (n, a) => n === 'mt_resumen_servicio' ? [{ slug: 'oficinasya', nombre: 'Oficinas YA!', puede_escribir: true, ajustes: {} }] : n === 'mt_wa_plantillas_sale' ? { sale, numero: '34600000000', puede_crear: true }
    : n === 'mt_wa_plantillas_pedir' ? (pedidas.push(a), { ok: true, peticion: a.p_accion }) : rpcCliente(n, a);
  const abrir = async () => {
    const p = await entrarCliente(1400, rpc);
    p.w.__auth = { data: { session: { access_token: 'x' } } }; p.ev('supabase.auth.getSession = async () => window.__auth');
    p.w.fetch = async (u, o) => /panel\/plantillas/.test(String(u))
      ? { ok: true, status: 200, json: async () => JSON.parse(o.body).peticion === 'listar' ? { ok: true, plantillas: META } : contesta } : { ok: true, status: 200, json: async () => ({}), text: async () => '' };
    await ir(p, 'ajustes'); await espera(80); return p;
  };
  sale = false; let p = await abrir();
  comprobar('sin WhatsApp por Meta no sale el apartado', p.$('[data-aj="plantillas"]'), null); p.w.close();

  sale = true; p = await abrir();
  comprobar(EN_RAIZ ? 'también sale en producción' : 'sale el apartado', !!p.$('[data-aj="plantillas"]'), true);
  p.$('[data-aj="plantillas"]').click(); await espera(120);
  const caja = () => p.$('#aj-plantillas'), nombres = () => [...caja().querySelectorAll('.wap-fila b')].map(b => b.textContent).filter(t => /_/.test(t)).join();
  comprobar('la lista de Meta', nombres(), 'oferta_navidad,recordatorio_visita');
  comprobar('el motivo del rechazo, en su fila', caja().querySelector('.wap-mot')?.textContent, 'Motivo: el texto no encaja con la categoría');
  comprobar('el texto de Meta no se pinta como código', caja().querySelector('.wap-det b'), null);

  const escribir = (s, v) => { const i = caja().querySelector(s); i.value = v; i.dispatchEvent(new p.w.Event('input', { bubbles: true })); };
  const enviar = async () => { caja().querySelector('form').dispatchEvent(new p.w.Event('submit', { bubbles: true, cancelable: true })); await espera(120); };
  const falta = k => caja().querySelector(`[data-waperr="${k}"]`)?.textContent.trim();
  const creadas = () => pedidas.filter(a => a.p_accion === 'crear');
  caja().querySelector('[data-wap="nueva"]').click(); await espera(30);
  await enviar();
  comprobar('sin nombre, lo dice junto al nombre y no se manda', /Ponle un nombre/.test(falta('nombre')) + '|' + creadas().length, 'true|0');
  escribir('#wap-nombre', 'Aviso de Visita'); escribir('#wap-cuerpo', 'Hola {{1}}, te esperamos.');
  comprobar('el nombre, como lo guarda Meta', caja().querySelector('#wap-nombre-ver').textContent, 'Se guarda como aviso_de_visita');
  await enviar();
  comprobar('sin ejemplo, lo dice junto a los ejemplos y no se manda', /Pon un ejemplo/.test(falta('ejemplos')) + '|' + creadas().length, 'true|0');
  escribir('[data-wap-ej="1"]', 'Marta');
  comprobar('la vista previa lleva el ejemplo', caja().querySelector('#wap-previa').textContent, 'Hola Marta, te esperamos.');
  contesta = { ok: false, error: 'meta', titulo: 'Nombre repetido', mensaje: 'Usa otro.' }; await enviar();
  comprobar('si Meta no la acepta, se dice y lo escrito sigue', /Meta no la ha aceptado: Nombre repetido\. Usa otro\./.test(falta('meta')) + '|' + caja().querySelector('#wap-cuerpo').value, 'true|Hola {{1}}, te esperamos.');
  contesta = { ok: true, nombre: 'aviso_de_visita', estado: 'pendiente', id: '1' }; await enviar();
  comprobar('lo que se manda', JSON.stringify(creadas().at(-1)?.p_datos), JSON.stringify({ nombre: 'aviso_de_visita', categoria: 'UTILITY', idioma: 'es', cuerpo: 'Hola {{1}}, te esperamos.', ejemplos: ['Marta'] }));
  comprobar('vuelve a la lista con la nueva arriba, aunque Meta aún no la traiga', nombres(), 'aviso_de_visita,oferta_navidad,recordatorio_visita');
  caja().querySelector('[data-wap="nueva"]').click(); await espera(30);
  comprobar('la siguiente empieza en blanco', caja().querySelector('#wap-nombre').value + caja().querySelector('#wap-cuerpo').value, '');
  // «Sin respuesta» y «Fricción» van antes que «Interés»: en el móvil solo se ve la primera etiqueta.
  comprobar('en la lista de WhatsApp, lo que pide atención va primero', p.ev(`(() => { const d = document.createElement('div');
    d.innerHTML = filaC({ user_ref: 'z', nombre: 'Z', mensajes: 1, interes: true, contacto: true, sin_respuesta: true, friccion: true }); return [...d.querySelectorAll('.pmarcas .pill')].map(x => x.textContent).join(); })()`),
    'Sin respuesta,Fricción,Interés,Contacto');
  p.w.close();
});

// sw.js: con el maestro o la demo abiertos, tocar un aviso abre el panel (no enfoca esa otra página).
await seccion('Panel 10 · tocar un aviso con otra página abierta', async () => {
  const raiz = 'https://panel.simpliaspain.com' + new URL(BASE).pathname;
  for (const [abierta, espera_] of [['maestro', 'abre'], ['demo/', 'abre'], ['', 'enfoca'], ['?app=1#embudo', 'enfoca']]){
    const oye = {}; let que = '';
    const self_ = { registration: { scope: raiz }, addEventListener: (n, f) => { oye[n] = f; }, skipWaiting(){},
      clients: { matchAll: async () => [{ url: raiz + abierta, postMessage(){}, focus: async () => { que = 'enfoca'; } }], openWindow: async () => { que = 'abre'; } } };
    new Function('self', fs.readFileSync(EN_RAIZ ? 'sw.js' : 'staging/sw.js', 'utf8'))(self_);
    let fin; oye.notificationclick({ notification: { close(){}, data: { aviso: 1, slug: 'x' } }, waitUntil: q => { fin = q; } }); await fin;
    comprobar(`con «/${abierta}» abierta`, que, espera_);
  }
});

// 23/12 (SQL 670): «Contratos». La pantalla es contratar/equipo.js (se prueba en el repo de contexto, probar-paginas.mjs);
// aquí, lo que pone el panel: quién la ve, el número, el enlace de los correos, atrás y adelante, y que no quede nada al salir.
await seccion('Contratos: menú, enlace de los correos y navegación', async () => {
  const ID = '11111111-1111-4111-8111-111111111111', AJENA = '22222222-2222-4222-8222-222222222222';
  comprobar('su pantalla está junto a este panel', ['equipo.js', 'contratar.css', 'inter-latin.woff2'].filter(f => !fs.existsSync(INDEX.replace(/[^/\\]*$/, 'contratar/' + f))).join(), '');
  let info = { ok: true, ver: true, toca: 3, slug: 'oficinasya' };
  const rpc = (fn, a) => fn !== 'mt_contratos_info' ? rpcCliente(fn, a)
    : !a.p_id ? info : info?.ok ? { ...info, slug: a.p_id === ID && info.ver ? 'oficinasya' : null } : info;
  const nuevo = async (con = rpc) => {
    const p = await entrarCliente(1400, con), hechos = [];
    p.w.montarContratos = (raiz, op) => { p.op = op; const di = q => (...a) => { hechos.push([q, ...a].join(' ').trim()); };
      return { lista: di('lista'), ver: di('ver'), refrescar(){}, quitar: di('quitar') }; };
    p.ev('CT.js = Promise.resolve()');                      // jsdom no descarga ni el programa ni los estilos
    p.lista = async () => { await hasta(() => p.$('#ct')?.shadowRoot?.querySelector('link')); p.$('#ct').shadowRoot.querySelector('link').onload?.(); await espera(40); };
    p.boton = p.$('nav button[data-v="contratos"]'); p.hechos = hechos; return p;
  };
  let p = await nuevo(); await hasta(() => !p.boton.hidden);
  comprobar('quien puede la ve en el menú, sin número (26/12: va en «Por hacer»)', [p.boton.hidden, !!p.boton.querySelector('.navn')].join(), 'false,false');
  p.boton.click(); await p.lista();
  comprobar('abre la lista de su empresa', [p.hechos.join('|'), p.op.slug].join(), 'lista true,oficinasya');
  p.op.toca(2);
  p.op.ir(ID); comprobar('abrir una se apunta en el historial', p.w.history.state.ct, ID);
  p.w.history.back(); await espera(120);
  comprobar('atrás vuelve a la lista sin salir', [p.hechos.at(-1), p.ev('VISTA')].join(), 'lista true,contratos');
  p.w.history.forward(); await espera(120); comprobar('adelante vuelve a abrirla', p.hechos.at(-1), 'ver ' + ID + '  true');
  await ir(p, 'convs'); comprobar('al salir se quita y no deja nada abierto', [p.hechos.at(-1), p.ev('CT.v'), p.ev('CT.id')].join(), 'quitar,,');
  p.hechos.length = 0; p.w.location.hash = '#contratos=' + ID; await p.lista();
  comprobar('el enlace del correo abre esa solicitud', [p.hechos.at(-1), p.ev('VISTA'), p.w.location.hash].join(), 'ver ' + ID + '  true,contratos,');
  await ir(p, 'convs'); p.w.location.hash = '#contratos=' + AJENA; await hasta(() => /No puedes ver ese contrato/.test(p.w.document.body.textContent), 2000);
  comprobar('uno que no puede ver: se dice y no se abre', [/No puedes ver ese contrato/.test(p.w.document.body.textContent), p.ev('VISTA')].join(), 'true,convs');
  p.w.location.hash = '#contratos=<img>'; await espera(80); comprobar('una dirección rara no hace nada', p.ev('VISTA'), 'convs');
  pararReloj(p); p.w.close();

  info = { ok: true, ver: false, toca: 0, slug: null }; p = await nuevo(); await espera(80);
  comprobar('un empleado, o una empresa sin contratos, no la ve', p.boton.hidden, true);
  pararReloj(p); p.w.close();
  // Un corte de red al entrar no la esconde para toda la sesión.
  info = { __fallo: 'red' }; p = await nuevo(); await espera(80); const alCortar = p.boton.hidden;
  info = { ok: true, ver: true, toca: 1, slug: 'oficinasya' }; adelantar(p, 60000); await hasta(() => !p.boton.hidden, 3000);
  comprobar('si la primera pregunta falla, se repite y aparece', [alCortar, p.boton.hidden].join(), 'true,false');
  pararReloj(p); p.w.close();

  // El equipo de Simplia cambia de empresa: nada de la anterior se abre dentro de la nueva.
  let en = 'oficinasya'; const tiene = new Set(['oficinasya', 'otra']);
  const rpcOp = (fn, a) => fn === 'mt_ver_como' ? (en = a.p_slug, true)
    : fn === 'mt_mi_config' ? [{ slug: en, nombre: en, rol: 'operador', es_operador: true, puede_escribir: false, zona_horaria: 'Europe/Madrid', ajustes: {} }]
    : fn === 'mt_mis_clientes' ? [...tiene, 'sin'].map(s => ({ slug: s, nombre: s, activo: true, personas: 0, mensajes: 0 }))
    : fn === 'mt_contratos_info' ? (a.p_id ? { ok: true, ver: true, toca: 1, slug: 'oficinasya' } : tiene.has(a.p_slug) ? { ok: true, ver: true, toca: 1, slug: a.p_slug } : { ok: true, ver: false, toca: 0 })
    : rpcCliente(fn, a);
  const deA = async () => { en = 'oficinasya'; const q = await nuevo(rpcOp); await hasta(() => !q.boton.hidden); q.boton.click(); await q.lista(); q.op.ir(ID); q.op.ir(null); return q; };
  p = await deA(); p.hechos.length = 0; await p.ev("opEntrar('otra')"); await espera(80);
  comprobar('al cambiar de empresa se para lo de la anterior', [p.hechos.join('|'), p.ev('CT.v')].join(), 'quitar,');
  p.boton.click(); await p.lista(); p.hechos.length = 0; p.w.history.back(); await espera(120); p.w.history.back(); await espera(150);
  comprobar('atrás no abre en esta empresa un contrato de la otra', p.hechos.some(h => h.includes(ID)), false);
  pararReloj(p); p.w.close();
  p = await deA(); await p.ev("opEntrar('sin')"); await espera(80); p.hechos.length = 0; p.w.history.back(); await espera(150);
  comprobar('y si la nueva no tiene Contratos, atrás no la abre', [p.ev('VISTA'), p.hechos.length, p.boton.hidden].join(), 'latido,0,true');
  pararReloj(p); p.w.close();

  info = { __fallo: 'sinfuncion' }; p = await nuevo(); await espera(80);
  comprobar('sin el SQL puesto, el panel sigue igual y sin «Contratos»', [p.boton.hidden, p.ev('VISTA')].join(), 'true,latido');
  pararReloj(p); p.w.close();
});

console.log(`\n  ${OK} comprobaciones pasadas, ${MAL} fallos\n`);
if (MAL) console.log('  Algo se pierde al refrescar. NO despliegues.\n');
process.exit(MAL ? 1 : 0);
