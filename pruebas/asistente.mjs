/* ============================================================
   «PREGÚNTAME», EL ASISTENTE DEL PANEL (23/12/2026)

   Le hace las preguntas que haría una persona, en cada plan y en
   producción, y comprueba que:
     · contesta lo que toca (y no otra cosa que se le parece);
     · lo que el plan no trae lo dice, sin dar pasos imposibles;
     · los números salen de los datos y son los de la pantalla Leads;
     · cada botón, y cada fila del buscador de Configuración, lleva a
       algo que existe. En diciembre mandaban a cinco apartados que
       ya no estaban;
     · en producción no se habla de planes ni de guías;
     · la IA contesta solo en Individual, Equipo y A medida: en Free y sin plan no se la llama nunca;
     · con IA, lo que no entiende va a la IA sin ningún nombre, correo
       ni teléfono, y lo que contesta se enseña con los datos del panel
       (la función de verdad se prueba en simpliaspain/contexto:
       proyecto/supabase/functions/asistente-panel).

   Al cambiar una pantalla del panel, se cambia su tema en ASIS_TEMAS
   (staging/index.html) y, si hace falta, aquí.

   Uso, desde panel-repo (necesita jsdom, como navegador.mjs):
       node pruebas/asistente.mjs [staging/index.html]
       RAIZ=1 node pruebas/asistente.mjs            como si ya estuviera en producción
       PERFIL=equipo node pruebas/asistente.mjs     solo ese
       VER=1 node pruebas/asistente.mjs             enseña cada respuesta
   ============================================================ */
import fs from 'fs';
let JSDOM;
try { ({ JSDOM } = await import('jsdom')); }
catch { console.log('Falta jsdom: mira la cabecera de pruebas/navegador.mjs.'); process.exit(1); }
const INDEX = process.argv[2] || 'staging/index.html', EN_RAIZ = !!process.env.RAIZ || !/staging/.test(INDEX);
let OK = 0, MAL = 0;
const comprobar = (nombre, bien, detalle = '') => {
  if (bien){ OK++; if (process.env.VER) console.log('  ok    ' + nombre); }
  else { MAL++; console.log(`  FALLO ${nombre}${detalle ? '\n        ' + String(detalle).replace(/\n/g, ' / ').slice(0, 900) : ''}`); }
};
const espera = ms => new Promise(r => setTimeout(r, ms));
process.on('unhandledRejection', e => { MAL++; console.log('  FALLO error sin capturar: ' + String(e?.stack || e).split('\n').slice(0, 3).join(' ')); });

/* ---------- datos: los días, en hora de Madrid ---------- */
const DIA = 864e5, dia = n => new Date(Date.now() + n * DIA).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' }), hace = n => new Date(Date.now() - n * DIA).toISOString();
const lead = (id, nombre, x = {}) => ({ id, nombre, user_ref: `3460000000${id}@s.whatsapp.net`, telefono: `3460000000${id}`, etapa: 'entrada', primera: hace(20), ultima: hace(3), toques: 0, ...x });
const LEADS = [
  lead(1, 'Ana Ruiz', { etapa: 'cualificado', servicio: 'Despacho', ubicacion: 'Serrano', proxima_fecha: dia(0), proxima_accion: 'Llamar' }),
  lead(2, 'Luis Gómez', { proxima_fecha: dia(-3) }), lead(3, 'Marta Sanz', { primera: hace(0), ultima: hace(0) }),
  lead(4, 'Eva León', { etapa: 'ganado', valor_mes: 450 }), lead(5, 'Pedro Gil', { etapa: 'perdido' }), lead(6, 'Ana Torres')];
const cita = (nombre, dias, evento, ref) => ({ user_ref: ref, nombre, centro: 'Serrano', inicio: new Date(Math.floor(Date.now() / DIA) * DIA + dias * DIA + 36e6).toISOString(), evento });
const CITAS = [cita('Ana Torres', 40, 'BOOKING_CREATED', LEADS[5].user_ref), cita('Ana Torres', 40, 'BOOKING_REQUESTED', LEADS[5].user_ref),   // Cal.com manda dos filas
  cita('Cancelada', 30, 'BOOKING_CANCELLED', 'x')];
const PLANES = [
  { codigo: 'gratis', nombre: 'Gratis', modulos: ['chat_web', 'leads', 'marca_simplia'] },
  { codigo: 'centro', nombre: 'Centro', modulos: ['chat_web', 'panel', 'conocimiento', 'whatsapp', 'leads', 'avisos_equipo', 'agenda', 'formularios_web', 'socios', 'correo_ia'] },
  { codigo: 'red', nombre: 'Red', modulos: ['chat_web', 'panel', 'conocimiento', 'whatsapp', 'leads', 'avisos_equipo', 'agenda', 'seguimiento', 'formularios_web', 'socios', 'correo_ia', 'portales', 'formularios_ads', 'conecta_crm', 'encuestas'] },
  { codigo: 'a_medida', nombre: 'A medida', modulos: null }];
const LLAMADAS = [], INCIDENCIAS = [], IA = {};   // IA: lo que contesta la función de Claude, de mentira
function servidor(o){
  const mods = PLANES.find(p => p.codigo === o.plan)?.modulos, tiene = k => !mods || mods.includes(k);
  return fn => {
    LLAMADAS.push(fn);
    if (o.cae?.(fn)) throw new TypeError('Failed to fetch');
    switch (fn){
      case 'mt_mi_config': return [{ slug: o.slug, nombre: 'Centro de prueba', rol: 'admin', puede_escribir: true, ajustes: {} }];
      case 'mt_mi_plan': return o.plan ? { ok: true, slug: o.slug, plan: o.plan, nombre: o.plan, estado: 'activo', conversaciones: 400, creditos: 5000, creditos_usados: 1250, modulos: mods, planes: PLANES, puede_cambiar: true } : { ok: true, plan: null };
      case 'mt_alta_estado': return o.auto ? { ok: true, autoservicio: true, slug: o.slug, estado: 'confirmada', web: 'https://x.es', lecturas_quedan: 5, lectura_creditos: 100, lectura: { ok: true } } : { ok: false };
      case 'mt_mis_leads': return LEADS.map(l => ({ ...l }));
      case 'mt_mis_citas': return CITAS.map(c => ({ ...c }));
      case 'mt_panel_leads_seguimiento': return { ok: true, dias: 2, puede: true, yo: 'ana@x.es', usuarios: [{ email: 'ana@x.es', nombre: 'Ana', yo: true }, { email: 'b@x.es', nombre: 'Berta' }], leads: [{ id: 6, parado: true, resp: 'ana@x.es' }] };
      case 'mt_mi_lista_espera': return [{ id: 9, estado: 'activa', nombre: 'Rosa', creado_en: hace(5), centros: [] }];
      case 'mt_mi_pausa_humano': return 120;
      case 'mt_mis_chats_web': return { ok: true, conversaciones: [{ id: 'c1', primera_en: hace(0), ultima_en: hace(0), mensajes: 2, prueba: false, ultimo: 'Hola', en_linea: true, pide: hace(0), lead: { nombre: 'Nora' } }] };
      case 'mt_chat_web_instalacion': return o.chat ? { ok: true, interruptor: 'todos', linea: '<script></script>', origenes: [] } : { ok: false, error: 'sin_chat' };
      case 'mt_mis_conexiones': return { ok: true, slug: o.slug, plan: o.plan, puede_cambiar: true, chat: { modulo: true, hay: true, interruptor: 'todos' }, whatsapp: { modulo: tiene('whatsapp'), conectado: true, numero: '34600000000' },
        correo: { modulo: tiene('correo_ia') }, agenda: { modulo: tiene('agenda'), usa_calcom: false, centros: 0, tope_centros: 5, modo: '' } };
      case 'mt_resumen_servicio': return [{ ajustes: {}, puede_escribir: true }];
      case 'mt_agenda_config': return { ok: true, modo: '', usa_calcom: false, centros: [] };
      case 'mt_panel_socios_estado': return { ok: true, autoservicio: false, plan: { codigo: o.plan, socios: tiene('socios') }, socios: { total: 0 }, cargas: [] };
      case 'mt_panel_correo_estado': return { ok: true, modulo: tiene('correo_ia'), puede: true, buzones: [] };
      case 'mt_crm_estado': return { ok: true, modulo: o.plan === 'red', disponible: false };
      case 'mt_integraciones_leer': return { puede_editar: true, portales: {}, integraciones: [] };
      case 'mt_resumen_estado': return { ok: true, tipo: { gratis: null, centro: 'mensual' }[o.plan] === undefined ? 'diario' : { gratis: null, centro: 'mensual' }[o.plan], activo: true, cuando: 'Cada día', para: ['a@x.es'], puede_cambiar: true };
      case 'mt_panel_reenganche': return { ok: true, plan: true, puede: true, pasos: [3], desde: '09:00', hasta: '20:00', tope: 23 };
      case 'mt_equipo': return { ok: true, manda: true, hay: 1, max: 5, personas: [{ user_id: 'u1', nombre: 'Ana', email: 'ana@x.es', principal: true, yo: true, entro: true, rol: 'editar' }] };
      case 'mt_panel_avisos': return { ok: true, avisos: [], tipos: { lead_nuevo: { nombre: 'Leads nuevos' } }, quiere: {} };
      case 'mt_correo_panel_buzones': return { slug: o.slug, buzones: o.correo ? [{ id: 'b1', email: 'hola@x.es', estado: 'ok', modo: 'borrador', tiene_clave: true }] : [], tope: 50, usado_hoy: 3 };
      // 25/12 (SQL 707): de todos los canales, también sin buzón. «siempre» guarda en su hoja; los demás, en la base.
      case 'mt_correo_faltan': return o.correo ? { datos: [] } : null;
      case 'mt_preguntas_por_responder': return { puede_marcar: true, datos: o.sinPreguntas ? [] : [{ dato: '¿Hay parking?', veces: 2, canales: ['correo', 'whatsapp'], contactos: ['34600000001'] }, { dato: '¿Tenéis buzón?', veces: 1, canales: ['web'], contactos: [] }] };
      case 'mt_asistente_responder': return { ok: true, en_hoja: !!o.correo, publicado: true };
      case 'mt_correo_panel': return o.correo ? { hilos: [] } : null;
      case 'mt_mi_cuenta': return { ok: true, nombre: 'Ana', email: 'ana@centro.es', foto: null };
    }
  };
}
async function abrir(o){
  const html = fs.readFileSync(INDEX, 'utf8'), rpc = servidor(o);
  const js = html.split('<script type="module">')[1].split('</script>')[0].replace(/^\s*import[^\n]*\n/gm, '').replace(/const supabase\s*=\s*createClient[^;]*;/, '');
  const w = new JSDOM(html.replace(/<script type="module">[\s\S]*?<\/script>/, ''), { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://panel.simpliaspain.com/' + (EN_RAIZ ? '' : 'staging/') }).window;
  Object.defineProperty(w, 'innerWidth', { value: 1400, configurable: true });
  const st = w.setTimeout.bind(w); w.setTimeout = (f, ms, ...x) => st(f, (ms || 0) / 20, ...x);   // las esperas del panel, 20 veces más cortas
  w.scrollTo = () => {}; w.Element.prototype.scrollTo = function(){}; w.Element.prototype.scrollIntoView = function(){}; w.open = () => null;
  w.matchMedia ||= () => ({ matches: false, addEventListener(){}, addListener(){} });
  w.HTMLDialogElement.prototype.showModal ||= function(){ this.setAttribute('open', ''); };
  w.HTMLDialogElement.prototype.close = function(){ this.removeAttribute('open'); };
  w.fetch = async () => { throw new Error('sin red'); };
  w.supabase = { functions: { invoke: async (n, x) => { LLAMADAS.push('fn:' + n); IA.cuerpo = x?.body; if (IA.lanza) throw new Error('sin red'); return IA.dice ? { data: IA.dice, error: null } : { data: null, error: { message: 'no', context: { status: IA.estado || 404 } } }; } },
    auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe(){} } } }), signOut: async () => ({}) },
    channel: () => { const c = { on: () => c, subscribe: () => c }; return c; }, removeChannel(){}, realtime: { setAuth: async () => {} }, storage: { from: () => ({}) },
    rpc: async (fn, x) => { if (fn === 'mt_registrar_incidencia') INCIDENCIAS.push(x.p_codigo); const r = rpc(fn); return r === undefined ? { data: [], error: null } : { data: r, error: null }; } };
  const capa = () => { const c = { addTo: () => c, on: () => c, remove(){}, bindTooltip(){}, setStyle(){}, getElement: () => null, getLayers: () => [], getBounds: () => ({}) }; return c; };
  w.L = { map: () => ({ on(){}, remove(){}, fitBounds(){}, invalidateSize(){}, getContainer(){}, scrollWheelZoom: { enable(){}, disable(){} } }), tileLayer: capa, layerGroup: capa, circleMarker: capa, featureGroup: capa };
  w.eval(js + '\n;window.__x = s => eval(s);');
  const p = { w, $: s => w.document.querySelector(s), $$: s => [...w.document.querySelectorAll(s)], ev: s => w.__x(s) };
  p.$('#login').style.display = 'none'; p.$('#app').style.display = 'block';
  await p.ev('arrancar()'); await espera(120);
  p.ev('asisMarcar()'); p.ev('asisAbrir(true)'); await espera(10);
  p.ultimo = () => p.$$('.asis-m.el').pop();
  p.pregunta = async t => {
    await p.ev(`asisPreguntar(${JSON.stringify(t)})`);
    const m = p.ultimo();
    return { txt: m.firstChild?.textContent || '', acc: [...m.querySelectorAll('[data-asis]')].map(b => ({ t: b.textContent, h: JSON.parse(b.dataset.asis) })), prop: m.querySelector('.asis-prop')?.textContent.replace(/\s+/g, ' ').trim() || '' };
  };
  p.pulsar = async (q, ms) => { p.ev('asisAbrir(true)'); await p.pregunta(q); p.ultimo().querySelector('[data-asis]')?.click(); await espera(ms); };
  return p;
}

/* ---------- las preguntas ----------
   [pregunta, qué tiene que decir, { perfil: qué dice ese }]. NO = que diga que no lo tiene, sin dar los pasos. */
const NO = /Tu cuenta no tiene|va en el plan|[Ee]scríbenos a info@/;
// 24/12: A medida lleva Correo y Portales desde el principio (sin buzón, le dice cómo conectarlo). El Free, no.
const SIN_CORREO = { free: NO }, AUTO = re => ({ free: re, individual: re, equipo: re });
const LISTA = [
  ['hola', /Hola/], ['muchas gracias', /De nada/], ['qué puedes hacer', /lead/], ['¿Qué puedo hacer en esta pantalla?', /^Estás en Latido/],
  // con los datos de la cuenta
  ['¿Qué tengo para hoy?', /1 persona para hoy: Ana Ruiz[\s\S]*1 atrasada: Luis Gómez/], ['a quién me toca llamar hoy', /Ana Ruiz/],
  ['cuántos leads tengo', /4 leads abiertos: 2 en «Preguntó», 1 en «Dio sus datos», 1 en «Visitó»[\s\S]*1 cliente y 1 perdido/],
  ['qué leads están atrasados', /1 persona con el siguiente paso atrasado: Luis/], ['leads parados', /1 persona sin movimiento en 2 días: Ana Torres/],
  ['quién ha entrado hoy', /1 persona nueva: Marta/], ['cuántos leads nuevos hay', /7 días/], ['mis leads', /1 lead abierto a tu nombre/], ['quién está en lista de espera', /1 persona esperando/],
  ['¿Cuánto ha traído el asistente?', /1 cliente cerrado.*450 €/], ['¿Cuándo es la próxima visita?', /Ana Torres en Serrano/], ['cuántas visitas tengo pendientes', /1 visita pendiente/], ['qué visitas hay mañana', /Mañana no hay ninguna visita/],
  ['busca a Luis', /Luis Gómez está en «Preguntó»/], ['busca a Ana', /Hay 2 que encajan/], ['Marta Sanz', /Marta Sanz está en/], ['cómo va Ana Ruiz', /Ana Ruiz está en «Dio sus datos»[\s\S]*Despacho/], ['busca a Zutano', /No encuentro a «Zutano»/],
  ['mueve a Eva León a perdido', /Confírmalo/],
  ['qué plan tengo', /info@simpliaspain/, { free: /plan Free.*1\.250 de 5\.000 créditos.*3\.750/, individual: /plan Individual/, equipo: /plan Equipo/ }],
  ['cuántos créditos me quedan', /info@simpliaspain/, AUTO(/te quedan 3\.750/)],
  ['quién ha pedido hablar con una persona', /aviso/, { ...AUTO(/Nora/), chat: /Nora/ }],
  // avisos
  ['como activo los avisos en el movil', /Recibir avisos en este móvil/], ['no me llegan las notificaciones al móvil', /bloqueados/], ['hay app para el iphone', /Añadir a pantalla de inicio/], ['donde esta la campana de avisos', /campana/],
  ['cómo cambio el resumen diario por correo', /«Resumen por correo»/, { free: /va en los planes/ }], ['a qué correo llegan los avisos', /Avisos › «Correos para avisos»/],
  // conexiones y agenda
  ['cómo conecto slack', /Enviar prueba/, AUTO(NO)], ['como conecto mi crm hubspot', /CRM/, { free: NO, individual: NO }], ['se puede conectar con nexudus', /Pedir conexión/, AUTO(NO)],
  ['como conecto google calendar', /calendario/, { free: NO, individual: /dirección secreta iCal/, equipo: /dirección secreta iCal/ }], ['quiero añadir la visita a mi calendario', /pulsa la visita/], ['cómo cancelo una visita', /Reagendar/],
  ['no vino a la visita', /Notas/], ['cómo apunto una visita a mano', /no se apuntan visitas a mano/], ['cambiar el horario del equipo', /«Horario de tu equipo»/], ['cómo añado otro centro', /centro/, { free: NO }],
  // WhatsApp
  ['como creo una plantilla de whatsapp', /plantillas de WhatsApp\? Escríbenos/], ['por qué no me deja enviar un wasap', /24 horas/, { free: NO }], ['han pasado 24 horas y no puedo escribir', /24 horas/, { free: NO }],
  ['cuanto tiempo se calla el asistente cuando escribo yo', /durante 2 horas/, { free: NO }], ['cómo cambio cuándo reengancha el asistente', /Si deja de contestar/, { free: NO }], ['quiero parar al asistente con un cliente', /Reactivar/, { free: NO }],
  ['el asistente no contesta', /vuelve solo/], ['cómo escribo a un lead por whatsapp', /respuesta rápida/, { free: NO }],
  // lo que dice el asistente
  ['el asistente ha contestado mal, qué hago', /Avisar de un fallo/, AUTO(/Corregir/)], ['cómo cambio los precios que da el asistente', /los cambiamos nosotros/, AUTO(/Lo que sabe/)],
  ['cómo tomo el control del chat', NO, { ...AUTO(/Tomar el control/), chat: /Tomar el control/ }], ['poner el chat en mi web', NO, AUTO(/Copiar la línea/)], ['quiero probar el asistente', /por WhatsApp/, AUTO(/15 créditos/)], ['cambiar el color del chat', NO, AUTO(/logo/)],
  ['en qué idioma contesta', /idioma en que le escriben/], ['qué hace el asistente fuera de horario', /a cualquier hora/],
  // correo
  ['cómo conecto mi correo', /contraseña/, SIN_CORREO], ['cómo archivo un correo', /tecla E/, SIN_CORREO], ['atajos de teclado', /pulsa \?/, SIN_CORREO], ['cómo mando un correo nuevo', /programa de correo/, SIN_CORREO], ['cambiar la firma', /La firma se añade sola/, SIN_CORREO],
  ['dónde están las fotos', /✕/, SIN_CORREO], ['cómo contesto un correo', /Copiar respuesta/, SIN_CORREO], ['que los correos no se envíen solos', /Cómo salen las respuestas/, SIN_CORREO], ['responder lo que le falta al asistente', /Hay 2 preguntas/],
  ['cómo conecto idealista', /Portales/, { free: NO, individual: NO }], ['cómo conecto linkedin ads', EN_RAIZ ? /Zapier o Make/ : /info@simpliaspain/, { siempre: /Zapier o Make/, medida: /Zapier o Make/, chat: /Zapier o Make/ }], ['el tope diario del correo', EN_RAIZ ? /info@simpliaspain/ : /Plan y uso/, { free: NO, siempre: /su tope/, medida: /Aún no has conectado/, chat: /Aún no has conectado/ }], ['cómo conecto meta ads', /Meta Ads/, { free: NO, individual: NO }], ['conectar el formulario de mi web', /ormularios/, { free: NO }],
  // leads
  ['cómo añado un lead a mano', /entran solos/], ['cómo asigno un lead a un comercial', /Me lo quedo/], ['cómo cambio a alguien de etapa', /Mover a/], ['dónde apunto el siguiente paso', /Siguiente paso/], ['quiero borrar un contacto', /la borramos/],
  ['cómo exporto los leads a excel', /Descargar mis datos/], ['de dónde vienen los leads', /De dónde vienen/], ['cómo se calculan mis números', /pago medio/],
  // cuenta
  ['quiero invitar a un compañero', NO, { equipo: /Mandar la invitación/ }], ['cómo cambio mi contraseña', /Has olvidado/], ['cómo pongo el modo oscuro', /tema claro/], ['hay un error en el panel', /Avisar de un fallo/], ['quiero hablar con soporte', /info@simpliaspain/],
  ['subir mis clientes con un excel', /Descargar plantilla/, { free: NO }], ['quiero darme de baja', /info@simpliaspain/, AUTO(/Darme de baja/)],
  // sueltas, como las escribe la gente
  ['no puedo entrar', /Has olvidado/], ['enséñame cómo mover un lead', /Mover a/], ['qué significa atrasado', /«Atrasados» \(se pasó/], ['que es un lead', /Un lead es/], ['el bot dice que el precio es otro', /Avisar de un fallo/, AUTO(/Corregir/)],
  ['quiero que el asistente deje de escribir a un cliente', /Parar al asistente/, { free: NO }], ['un señor me dice que ya no quiere que le escribamos más', /Parar al asistente/, { free: NO }], ['quiero hablar yo con el cliente', /respuesta rápida/, { free: NO }], ['quién viene mañana', /Mañana no hay/], ['tengo alguna cita el jueves', /^El jueves.* (no hay|hay 1)/],
  ['cuántos mensajes ha contestado el asistente', /tiempo de respuesta/], ['que es lo que mas preguntan', /lo que más preguntan/], ['me llegan demasiados avisos', /a qué horas no quieres/], ['cómo quito los avisos por la noche', /a qué horas no quieres/], ['no quiero recibir tantos correos', /los correos a los que avisamos y el resumen/, { free: /los correos a los que avisamos\./ }],
  ['leads perdidos', /1 lead perdido: Pedro Gil/], ['quién no tiene siguiente paso', /sin siguiente paso: /], ['teléfono de Marta Sanz', /Marta Sanz[\s\S]*600 ?00 ?00 ?03/], ['dame los datos de Luis', /Luis Gómez/], ['cómo marco que ha firmado', /Mover a/], ['cómo apunto cuánto paga', /cuánto paga/],
  ['cómo elimino a un usuario', NO, { equipo: /Invitar a alguien/ }], ['quiero llamar a un lead', /«Llamar»/], ['funciona en instagram', /no llegan al panel/, { free: NO, individual: NO }], ['sugerencia para mejorar el panel', /Avisar de un fallo/], ['ayuda', /Te digo cómo/], ['qué tal va todo', /para hoy/],
  ['mandar un whatsapp a todos los leads', /de uno en uno/], ['crear una campaña', /de uno en uno/], ['el asistente entiende audios', /entiende los audios/], ['cambiar el idioma del panel', /solo en español/], ['quiero otro número de whatsapp', /WhatsApp/, { free: NO }], ['cómo busco un correo', /Buscar en el correo/, SIN_CORREO],
  ['quiero que el asistente envíe los correos solo', /Cómo salen las respuestas/, SIN_CORREO], ['cómo veo un correo enviado', /Enviados/, SIN_CORREO], ['he borrado un correo sin querer', /Papelera/, SIN_CORREO],
  ['a cuántas personas ha atendido hoy', /tiempo de respuesta/], ['quién me ha escrito esta mañana', /^Hoy ha llegado 1/], ['quiero posponer un lead', /Siguiente paso/], ['quién ha movido este lead', /la historia/], ['escribe a Marta Sanz', /Marta Sanz está/], ['llama a Luis', /Luis Gómez está/], ['borra a Pedro Gil', /la borramos/],
  ['me sale una pantalla en blanco', /Avisar de un fallo/], ['mandar fotos a un cliente', /respuesta rápida/, { free: NO }], ['dónde veo las reservas', /^Agenda\. /], ['no me llegan los correos', /contraseña/, SIN_CORREO], ['quiero pasar a Individual', /./, AUTO(/Plan y uso/)], ['buenos días, ¿me dices qué tengo hoy?', /para hoy: Ana Ruiz/],
  // de la revisión del 23/12: preguntas que recibían la respuesta de otra
  ['cuántas conversaciones ha habido hoy', /tiempo de respuesta/], ['facturas pendientes', /info@|proveedor|Gestionar pago/], ['correos pendientes', /^Correo\. /, SIN_CORREO], ['cuántas visitas hubo la semana pasada', /^La semana pasada no hubo/], ['qué visitas tuve ayer', /^Ayer no hubo/],
  ['cuántos leads llegaron ayer', /^Ayer no llegó nadie/], ['cuántos leads han venido de google', /filtra por «Canal»/], ['cuántos leads este mes', /^Este mes/], ['cuántos clientes he cerrado este mes', /En total, tienes 1 cliente/],
  ['gracias pero no funciona', /Avisar de un fallo/], ['vale y cómo lo cambio', /^(?!De nada)/], ['ok, y el horario', /horario/i], ['ok gracias', /De nada/],
  ['no me suena el móvil cuando entra un lead', /avisos en este móvil/], ['descargar la factura', /info@/, AUTO(/Gestionar pago/)], ['cómo quito a alguien de la lista de espera', /En espera/], ['cambiar el número de teléfono de un cliente', /Corregir/],
  ['no me llega el correo de la contraseña', /Has olvidado/], ['cómo cambio la contraseña del correo', /cambias la contraseña/, SIN_CORREO],
  ['cuántos leads la semana pasada', /^La semana pasada /], ['cuántos clientes nuevos este mes', /En total, tienes 1 cliente/], ['cuántos leads nuevos por whatsapp', /filtra por «Canal»/], ['cuántos leads perdidos este mes', /En total, tienes 1 lead perdido/],
  ['qué visitas tuve el lunes', /^El lunes.* no hubo/], ['cuántas visitas hubo el viernes pasado', /^El viernes.* no hubo/], ['cuántas visitas tengo el mes que viene', /^El mes que viene /], ['qué visitas hay este fin de semana', /^Este fin de semana /],
  ['no puedo avisar a los clientes', /^(?!Recibir avisos)/], ['cómo puedo pasarlo a cliente', /Mover a/], ['cómo marcarlo como perdido', /Mover a/], ['cómo cambio el número de whatsapp que ven los clientes', /WhatsApp/, { free: NO }],
  ['el correo me pide la contraseña', /aplicación/, SIN_CORREO], ['la contraseña de gmail no funciona', /aplicación/, SIN_CORREO], ['cambiar mi correo de acceso', /lo cambiamos nosotros/],
  // lo general
  ['qué es el latido', /^Latido\. /], ['dónde veo las conversaciones', /^WhatsApp\. /, { free: NO }], ['agenda', /^Agenda\. /], ['xyzzy', /Eso no lo sé responder desde aquí/]
];
/* ---------- la IA (solo en staging) ---------- */
async function probarIA(p, o){
  const dice = async (q, d) => { IA.dice = d; const r = await p.pregunta(q); IA.dice = null; return r; }, bien = (t, r, re) => comprobar('IA · ' + t, re.test(r.txt), r.txt), sin = 'zzz ';
  const f = x => ({ tipo: 'leads', leads: { vista: 'todos', etapa: '', canal: '', servicio: '', centro: '', desde: '', hasta: '', orden: '', ...x } });
  // Lo que sale hacia fuera
  await p.pregunta('busca a Luis');
  await dice(sin + 'ha pagado ya ana ruiz o Pedro Gil, el del 34600000003 y eva@x.es, en Serrano', { tipo: 'nose' });
  const c = IA.cuerpo, todo = JSON.stringify(c).replace('mueve a Ana Ruiz a cliente', ''), datos = /.{0,60}(Ruiz|G[oó]mez|Sanz|Torres|\bGil\b|Le[oó]n\b|Nora|Rosa|60000000).{0,40}/;
  comprobar('IA · la pregunta sale sin nombres, teléfonos ni correos', c.pregunta === 'zzz ha pagado ya [P3] o [P4], el del [P2] y [P1], en Serrano', c.pregunta);
  comprobar('IA · ni la ayuda ni lo hablado llevan datos de los leads', !datos.test(todo), todo.match(datos)?.[0]);
  comprobar('IA · va la empresa abierta y la ayuda entera, con lo que no tiene marcado', c.slug === o.slug && c.ayuda.length > 75 && c.ayuda.every(a => a.t && a.txt && a.t.length <= 90 && a.txt.length <= 900) && c.ayuda.some(a => a.no) && !/undefined|\$\{|\[object/.test(todo), c.ayuda.length + ' ' + c.ayuda.filter(a => a.t.length > 90 || a.txt.length > 900).map(a => a.t));
  if (process.env.AYUDA) fs.writeFileSync(process.env.AYUDA + '-' + o.slug + '.json', JSON.stringify(c, null, 1));
  const sale = async q => { await dice(sin + q, { tipo: 'nose' }); return IA.cuerpo.pregunta.slice(4); }, tapada = async (q, x) => { const s = await sale(q); comprobar('IA · tapa: ' + q, s === x, s); };
  await tapada('ha pagado ya Ana', 'ha pagado ya [P1]'); await tapada('lo de Ruiz y lo de ana', 'lo de [P1] y lo de [P2]'); await tapada('ha pagado ya Go\u0301mez', 'ha pagado ya [P1]');
  await tapada('de quien es el 600\u00a000\u00a000\u00a003', 'de quien es el [P1]'); await tapada('y el (611) 11-11-11', 'y el [P1]'); await tapada('del 2026-12-01 al 2026-12-24', 'del 2026-12-01 al 2026-12-24');
  // Sin alguna de las listas de nombres, la pregunta no sale
  for (const [t, pon, quita] of [['la lista de espera', 'ASIS.esperaMal = true', 'ASIS.esperaMal = false'], ...(o.correo ? [['el correo', "window.__co = CO.real, CO.real = null, CO.realEstado = 'error'", "CO.real = window.__co, CO.realEstado = 'ok'"]] : [])]){
    p.ev(pon); LLAMADAS.length = 0; await dice(sin + 'algo', { tipo: 'fuera' }); comprobar('IA · si no se ha leído ' + t + ', la pregunta no sale', !LLAMADAS.includes('fn:asistente-panel')); p.ev(quita); }
  // Lo que se enseña con cada respuesta
  bien('un tema sale con sus pasos', await dice(sin, { tipo: 'tema', temas: ['Cancelar o cambiar una visita'] }), o.plan === 'gratis' ? NO : /1\. Entra en Agenda[\s\S]*Reagendar/);
  bien('un tema que no existe no se enseña', await dice(sin, { tipo: 'tema', temas: ['Inventado'] }), /Eso no lo sé/);
  if (o.plan === 'gratis') bien('lo que el plan no trae se dice', await dice(sin, { tipo: 'tema', temas: ['Conectar tu CRM'] }), NO);
  let r = await dice(sin + 'Luis', { tipo: 'texto', respuesta: 'Sí, [P1] sigue ahí.', temas: ['Recibir avisos en el móvil', 'Inventado'] });
  comprobar('IA · un texto: vuelve el nombre y salen solo los botones que existen', r.txt === 'Sí, Luis sigue ahí.' && r.acc.length === 1, r.txt + r.acc.map(a => a.t));
  p.ultimo().querySelector('[data-asis]').click(); await espera(60); comprobar('IA · su botón abre ese tema', /Recibir avisos en este móvil/.test(p.ultimo().textContent), p.ultimo().textContent);
  bien('una persona', await dice(sin + 'marta sanz', { tipo: 'persona', nombre: '[P1]' }), /Marta Sanz está en/);
  r = await dice(sin + 'Eva León', { tipo: 'mover', nombre: '[P1]', etapa: 'perdido' }); comprobar('IA · mover se propone, no se hace', /Confírmalo/.test(r.txt) && /Eva León a «Perdido»/.test(r.prop), r.txt + r.prop);
  bien('leads por etapa', await dice(sin, f({ etapa: 'datos', servicio: 'despachos', centro: 'serrano' })), /Hay 1 persona \(en «Dio sus datos», buscan «despachos», en «serrano»\): Ana Ruiz/);
  bien('leads que no hay', await dice(sin, f({ servicio: 'parking' })), /Ningún lead tiene apuntado/); bien('nadie así', await dice(sin, f({ canal: 'meta' })), /No hay nadie así: por Meta Ads/);
  bien('los que más pagan', await dice(sin, f({ orden: 'valor' })), /Hay 1 persona[\s\S]*Eva León, 450 €/); bien('los que llevan más sin hablar', await dice(sin, f({ vista: 'abiertos', orden: 'antiguos' })), /más tiempo sin hablar:\n· /);
  // Los de formulario no tienen conversación: su fecha es la de entrada (SQL 664). Si no llegara, sin fecha y al final, nunca «1 ene» de 1970
  const eran = LEADS.length; LEADS.push(lead(8, 'Formulario Ayer', { user_ref: 'form:a', canal: 'meta', primera: hace(1), ultima: hace(1) }), lead(9, 'Formulario Sinfecha', { user_ref: 'form:b', canal: 'meta', primera: null, ultima: null })); p.ev("ASIS.datos = null");
  const dc = new Date(hace(1)).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', timeZone: 'Europe/Madrid' });
  r = await dice(sin, f({ canal: 'meta', orden: 'antiguos' }));
  comprobar('IA · un lead de formulario sale con el día que entró, y sin fecha si no la hay', r.txt.includes('· Formulario Ayer, desde el ' + dc + '\n· Formulario Sinfecha') && !/Sinfecha, desde|1 ene\b/.test(r.txt.replace(dc, '')), r.txt);
  bien('y cuenta como nuevo', await dice(sin, f({ canal: 'meta', vista: 'nuevos' })), /Hay 1 persona[\s\S]*Formulario Ayer/);
  LEADS.length = eran; p.ev("ASIS.datos = null");
  bien('por fechas', await dice(sin, f({ desde: dia(0), hasta: dia(0) })), /Hay 1 persona \(llegaron el .*\): Marta/); bien('perdidos «este mes»', await dice(sin, f({ etapa: 'perdido', desde: dia(0) })), /Por fechas no lo separo\. En total, hay 1 persona \(en «Perdido»\): Pedro Gil/); bien('una vista', await dice(sin, f({ vista: 'atrasados' })), /Luis Gómez/); bien('la espera no se separa por centro', await dice(sin, f({ vista: 'espera', centro: 'Gasset' })), /no la separo por eso\. En total, hay 1/); bien('lista de espera', await dice(sin, f({ vista: 'espera' })), /1 persona esperando/);
  const agenda = re => p.ev("asisVe('agenda')") ? re : NO;
  bien('visitas entre fechas', await dice(sin, { tipo: 'visitas', visitas: { desde: dia(30), hasta: dia(45), centro: 'serrano' } }), agenda(/En «serrano»\. Del .* hay 1 visita:[\s\S]*Ana Torres/));
  bien('visitas pendientes', await dice(sin, { tipo: 'visitas', visitas: {} }), agenda(/Hay 1 visita pendiente/)); bien('visitas en un centro sin ninguna', await dice(sin, { tipo: 'visitas', visitas: { centro: 'Gasset' } }), agenda(/No encuentro visitas/));
  bien('lo que no es del panel', await dice(sin, { tipo: 'fuera' }), /Solo te puedo ayudar con tu panel/); bien('el tope del día', await dice(sin, { error: 'tope' }), /máximo de preguntas/);
  // Si falla, contestan las reglas y queda apuntado; si está apagada a propósito o sin publicar, no se avisa
  INCIDENCIAS.length = 0;
  for (const d of [{ error: 'apagado' }, { error: 'sin_acceso' }, { tipo: 'nose' }, { tipo: 'raro' }, null]) bien('sin respuesta, las reglas: ' + JSON.stringify(d), await dice(sin, d), /Eso no lo sé/);
  comprobar('IA · apagada no molesta', !INCIDENCIAS.length, INCIDENCIAS.join());
  IA.lanza = true; bien('sin red', await p.pregunta(sin), /Eso no lo sé/); IA.lanza = false; comprobar('IA · un fallo queda apuntado', INCIDENCIAS.includes('asistente_panel_ia'));
  // «Oficina virtual» y «Oficina» son cosas distintas
  p.ev("window.__l = LEADS.map(l => l.servicio); LEADS[1].servicio = 'Oficina'; LEADS[2].servicio = 'Oficina'; LEADS[3].servicio = 'Oficina virtual'");
  bien('oficina virtual', await dice(sin, f({ servicio: 'oficina virtual' })), /Hay 1 persona .*: Eva León/); bien('oficina', await dice(sin, f({ servicio: 'oficinas' })), /Hay 2 personas/);
  bien('sin punto tras los puntos suspensivos', await dice(sin, f({})), /^(?![\s\S]*…\.)[\s\S]*…$/); p.ev('LEADS.forEach((l, i) => { l.servicio = window.__l[i]; })');
  // «Nueva conversación» mientras contesta: la respuesta vieja no aparece en la nueva
  IA.dice = { tipo: 'fuera' }; const va = p.pregunta(sin).catch(() => 0); p.$('#asis-nueva').click(); await va; await espera(60); IA.dice = null;
  comprobar('IA · la respuesta que venía no cae en la conversación nueva', !p.$$('.asis-m.el').length && p.ev('ASIS.hist.length') === 0, p.$('#asis-msgs').textContent.slice(0, 200));
  // El botón abre en Leads lo que se ha contado
  await dice(sin, f({ etapa: 'datos', servicio: 'despacho' })); p.ultimo().querySelector('[data-asis]').click(); await espera(200);
  comprobar('IA · el botón pone el mismo filtro', p.ev("CRM.etapa === 'datos' && CRM.servicio.join() === 'despacho'") && p.$$('#crm-tabla .crm-fila:not(.crm-th)').length === 1, p.$('#crm-tabla')?.textContent.slice(0, 200));
  p.ev("Object.assign(CRM, { vista: 'abiertos', etapa: null, servicio: [] })"); LLAMADAS.length = 0;
}
const A_MEDIDA = { medida: { slug: 'm', plan: 'a_medida' }, chat: { slug: 'c', plan: 'a_medida', chat: true } };
const PERFILES = { siempre: { slug: 'oficinasya', plan: 'a_medida', correo: true }, ...A_MEDIDA, ...(EN_RAIZ ? { individualcerrado: { slug: 'ic', plan: 'centro' }, equipocerrado: { slug: 'ec', plan: 'red' } } : { free: { slug: 'f', plan: 'gratis', auto: true, chat: true }, individual: { slug: 'i', plan: 'centro', auto: true, chat: true }, equipo: { slug: 'e', plan: 'red', auto: true, chat: true } }) };

// La IA, solo en los planes que la tienen. A los demás les contestan las reglas y no gastan nada.
async function mirarIA(p, o, veces){
  const conIA = ['centro', 'red', 'a_medida'].includes(o.plan), aviso = p.$('#asis-aviso');
  if (veces !== null) comprobar(conIA ? 'solo va a Claude lo que las reglas no saben' : 'sin IA: no llama a la función de Claude', conIA ? veces > 0 && veces < 4 : !veces, veces);
  LLAMADAS.length = 0; IA.dice = { tipo: 'fuera' }; const r = await p.pregunta('zzz algo muy raro'); IA.dice = null;
  comprobar(conIA ? 'con IA: una pregunta rara va a Claude' : 'sin IA: a una pregunta rara contestan las reglas', LLAMADAS.includes('fn:asistente-panel') === conIA && (conIA ? /Solo te puedo ayudar/ : /Eso no lo sé/).test(r.txt), r.txt);
  comprobar('el aviso de la IA sale solo donde la hay', /La IA puede/.test(aviso.textContent) === conIA && aviso.hidden === !aviso.textContent, aviso.outerHTML);
  LLAMADAS.length = 0; return conIA;
}
for (const o of [{ slug: 's' }, { slug: 'x', plan: 'raro' }, { slug: 'fc', plan: 'gratis' }]){
  if (process.env.PERFIL) break;
  console.log(`\n=== sin IA: ${o.plan || 'sin plan'} ===`);
  await mirarIA(await abrir(o), o, null);
}

for (const [nombre, o] of Object.entries(PERFILES)){
  if (process.env.PERFIL && process.env.PERFIL !== nombre) continue;
  console.log(`\n=== ${nombre}${EN_RAIZ ? ' (producción)' : ''} ===`);
  const p = await abrir(o); let todo = '';
  const oculto = v => p.$(`nav button[data-v="${v}"]`)?.hidden !== false;
  for (const [q, si, por = {}] of LISTA){
    const r = await p.pregunta(q), re = por[nombre] || si; todo += [r.txt, ...r.acc.map(a => a.t)].join(' ') + '\n';
    if (process.env.VER) console.log(`   ${q}\n      ${r.txt.replace(/\n/g, '\n      ')}${r.acc.length ? '\n      [' + r.acc.map(a => a.t).join('] [') + ']' : ''}${r.prop ? '\n      ' + r.prop : ''}`);
    comprobar(q, re.test(r.txt), r.txt);
    for (const a of r.acc) if (a.h.ir && a.h.ir !== 'ajustes') comprobar(`${q}: «${a.t}» lleva a una pantalla de su menú`, !oculto(a.h.ir), a.h.ir);
  }
  const raro = todo.match(/.{0,40}(undefined|null|\$\{|NaN|\[object).{0,20}/); comprobar('no enseña código ni huecos', !raro, raro?.[0]);
  if (!o.auto){ const x = todo.match(/.{0,40}(plan (Free|Individual|Equipo)|Plan y uso|créditos|[Gg]uías?\b).{0,20}/);
    comprobar('sin plan público no habla de planes, créditos ni guías', !x || (!EN_RAIZ && /guía/i.test(x[1])), x?.[0]); }
  comprobar('el cambio de etapa se propone y no se hace solo', !LLAMADAS.some(f => /^mt_(mover_lead|embudo_mar(car|ca)$)/.test(f)));
  const alaIA = LLAMADAS.filter(f => f === 'fn:asistente-panel').length;
  const conIA = await mirarIA(p, o, alaIA);
  if (conIA) await probarIA(p, o);

  // Cada tema con título contesta a su propio título: es lo que se ofrece cuando no entiende algo
  const cruzados = p.ev("ASIS_TEMAS.filter(x => x.t && (!x.cuando || x.cuando()) && asisBusca(asisNorm(x.t)) !== x).map(x => x.t + ' → ' + asisBusca(asisNorm(x.t))?.t)");
  comprobar('cada título lleva a su tema', cruzados.length === 0, [...cruzados].join(' | '));

  // Cada botón a Configuración y cada fila de su buscador llevan a un bloque que existe
  await p.ev("irA('ajustes')"); await espera(120);
  const esta = tab => !!p.$(`.aj2-menu [data-aj="${tab}"]`);
  const indice = [...p.ev('AJ_INDICE')].filter(([, tab]) => tab !== 'conexiones' && esta(tab)).filter(([, , sel]) => sel !== '#aj-resumen' || p.ev('asisResumen()'));
  const botones = [...p.ev('ASIS_TEMAS.filter(t => (!t.cuando || t.cuando()) && (!t.va || asisVe(t.va)) && (!t.si || t.si())).flatMap(t => (asisV(t.acc) || []).filter(a => a.hacer.aj).map(a => [t.t || t.re.source, a.hacer.aj, a.hacer.sel]))')];
  for (const [t, tab, sel] of [...indice, ...botones]){
    if (sel === 'Horario de tu equipo' && p.ev('plHorarioEnAgenda()')) continue;   // en esos planes está en Agenda
    if (sel === '#cr-tope' && !o.correo) continue;   // sin buzón conectado, ese apartado enseña cómo conectarlo
    if (nombre === 'free' && tab === 'whatsapp') continue;   // el Free no llega a ese botón: antes se le dice que no lo tiene
    comprobar(`${t}: existe el apartado «${tab}»`, esta(tab)); if (!esta(tab)) continue;
    p.$$('.resalta').forEach(x => x.classList.remove('resalta'));
    p.ev(`ajIrA(${JSON.stringify(tab)}, ${JSON.stringify(sel || '')})`);
    for (let i = 0; i < 10 && !(p.ev('AJ_TAB') === tab && (!sel || p.$('#vista .resalta'))); i++) await espera(25);
    comprobar(`${t}: llega a «${sel || tab}»`, p.ev('AJ_TAB') === tab && (!sel || !!p.$('#vista .resalta')));
  }
  const busca = t => { p.$('#aj-buscar').value = t; p.$('#aj-buscar').dispatchEvent(new p.w.Event('input')); return p.$('#aj-res').textContent; };
  comprobar('buscar «notificaciones» encuentra los avisos al móvil', /Avisos al móvil/.test(busca('notificaciones')), p.$('#aj-res').textContent);
  comprobar('el buscador solo ofrece el resumen por correo a quien lo tiene', /Resumen por correo/.test(busca('resumen')) === (nombre !== 'free'));
  comprobar('buscar «firma» ya no manda a un sitio que no existe', /Sin resultados/.test(busca('firma')));

  // «Preguntas por responder»: con la etiqueta de cada canal, sin necesitar buzón, y diciendo la verdad al guardar
  await p.pulsar('responder lo que le falta al asistente', 500);
  const pant = () => p.$('#aj-preguntas')?.textContent || '';
  comprobar('«Empezar» abre las dos preguntas', p.$$('#aj-preguntas [data-cqdato]').length === 2, pant().slice(0, 300));
  const num = () => { const b = p.$('.aj2-menu [data-aj="preguntas"] [data-cqn]'); return b && (b.hidden ? 'oculto' : b.querySelector('i').textContent); };
  comprobar('está en el menú de Configuración, encendida y con el número', p.$('.aj2-menu [data-aj].on')?.dataset.aj === 'preguntas' && num() === '2', num());
  p.ev("window.__d = CQ.d; CQ.d = { ...CQ.d, datos: [] }; cqRepintar()"); comprobar('sin ninguna, sigue en el menú y sin número', num() === 'oculto', num());
  p.ev('CQ.d = window.__d; cqRepintar()');
  p.$('.aj2-menu [data-aj="avisos"]').click(); await espera(120); comprobar('el número se ve desde los demás apartados', num() === '2' && p.ev('AJ_TAB') === 'avisos', num());
  p.$('.aj2-menu [data-aj="preguntas"]').click(); await espera(120);
  comprobar('cada una dice de dónde viene', /Correo y WhatsApp · Preguntado 2 veces/.test(pant()) && /Chat web · Preguntado 1 vez/.test(pant()), pant().slice(0, 400));
  p.ev("cqVer('¿Hay parking?')"); await espera(40);
  comprobar('la de WhatsApp lleva a su conversación', p.$('#aj-preguntas [data-cq="wa"]')?.dataset.ref === '34600000001', pant().slice(0, 400));
  comprobar('la respuesta admite 2.000 caracteres', p.$('#cq-r')?.getAttribute('maxlength') === '2000');
  comprobar('la pregunta se puede cambiar', p.$('#cq-p')?.value === '¿Hay parking?');
  p.$('#cq-p').value = '¿Tenéis parking propio?'; p.$('#cq-p').dispatchEvent(new p.w.Event('input', { bubbles: true }));
  // Un fallo que llega cuando la lista ya se ha repintado se ve igual, y mientras guarda no se puede pulsar dos veces
  p.$('#cq-r').value = 'Sí, en el sótano.'; p.$('#cq-r').dispatchEvent(new p.w.Event('input', { bubbles: true }));
  p.ev("window.__rpc = supabase.rpc; window.__pedidas = []; supabase.rpc = (fn, x) => fn === 'mt_asistente_responder' ? (window.__pedidas.push(x), new Promise(r => { window.__suelta = r; })) : window.__rpc(fn, x)");
  p.$('#aj-preguntas [data-cq="guardar"]').click(); await espera(20); p.ev('cqPintar()');
  comprobar('mientras guarda, el botón está apagado aunque se repinte', p.$('#aj-preguntas [data-cq="guardar"]').disabled === true);
  p.$('#aj-preguntas [data-cq="guardar"]').click(); p.ev("cqGuardar(cqFila('¿Hay parking?'))"); await espera(10);
  comprobar('solo se envía una vez, con la pregunta cambiada', p.ev('window.__pedidas.length') === 1 && p.ev('window.__pedidas[0].p_pregunta') === '¿Tenéis parking propio?', p.ev('JSON.stringify(window.__pedidas)'));
  p.ev("window.__suelta({ data: null, error: { message: 'Ya tienes 100 preguntas' } })"); await espera(30); p.ev('cqPintar()');
  comprobar('el error se ve y lo escrito sigue ahí', !p.$('.cq-mal').hidden && /No se ha podido guardar/.test(p.$('.cq-mal').textContent) && p.$('#cq-r').value === 'Sí, en el sótano.' && !p.$('#aj-preguntas [data-cq="guardar"]').disabled, p.$('.cq-mal').outerHTML);
  // Se cambia de empresa con un guardado en camino: en la otra no se borra nada
  p.$('#aj-preguntas [data-cq="guardar"]').click(); await espera(20);
  p.ev("window.__cr = [CQ.hechas, TENANT.slug, CO.cliente]; TENANT.slug = 'otra'; CO.cliente = 'otra'"); p.ev("window.__suelta({ data: { ok: true, en_hoja: false, publicado: true }, error: null })"); await espera(30);
  comprobar('al cambiar de empresa mientras guarda, no se toca la otra', p.ev('CQ.hechas === window.__cr[0]') && p.ev("CQ.txt.get('¿Hay parking?')") === 'Sí, en el sótano.');
  p.ev('TENANT.slug = window.__cr[1]; CO.cliente = window.__cr[2]; supabase.rpc = window.__rpc; cqPintar()');
  p.$('#cq-r').value = 'Sí, en el sótano.'; p.$('#cq-r').dispatchEvent(new p.w.Event('input', { bubbles: true }));
  p.$('#aj-preguntas [data-cq="guardar"]').click(); await espera(60);
  const aviso = p.w.document.body.textContent;
  comprobar('al guardar dice lo que ha pasado', (o.correo ? /Guardado, pendiente de pasar a la hoja/ : /Guardado\. Tu asistente lo sabrá en unos segundos/).test(aviso));
  comprobar('la guarda y queda una', LLAMADAS.includes('mt_asistente_responder') && p.ev('cqPendientes().length') === 1 && num() === '1', num());
  // Con una cuenta de Simplia, la empresa elegida en Correo puede ser otra: aquí manda la que se ve
  p.ev("window.__rpc = supabase.rpc; window.__sl = []; window.__cli = CO.cliente; window.__rol = TENANT.rol; TENANT.rol = 'operador'; CO.cliente = 'oficina-de-otro'; supabase.rpc = (fn, x) => { if (/preguntas_por_responder|asistente_responder|falta_marcar/.test(fn)) window.__sl.push(x.p_slug); return window.__rpc(fn, x); }; CQ.d = null; window.__c = cqCargar()"); await espera(60);
  comprobar('las preguntas son de la empresa abierta, no de la elegida en Correo', p.ev('crSlug()') === 'oficina-de-otro' && p.ev('window.__sl.length') === 1 && p.ev('window.__sl[0] === TENANT.slug'), p.ev('JSON.stringify(window.__sl)'));
  p.ev("window.__q = cqPendientes()[0]?.dato; cqVer(window.__q); CQ.txt.set(window.__q, 'Respuesta de prueba.'); cqGuardar(cqFila(window.__q))"); await espera(60);
  comprobar('y la respuesta se guarda en ella', p.ev('window.__sl.length') === 2 && p.ev('window.__sl[1] === TENANT.slug'), p.ev('JSON.stringify(window.__sl)'));
  p.ev("supabase.rpc = window.__rpc; TENANT.rol = window.__rol; CO.cliente = window.__cli; CQ.hechas--; CQ.d = null; cqCargar()"); await espera(60); p.ev('cqPintar()');
  // Si se guarda y se pasa a otro apartado, el número baja igual
  p.ev("window.__n = cqPendientes().length; window.__q = cqPendientes()[0].dato; cqVer(window.__q); CQ.txt.set(window.__q, 'Otra respuesta.'); supabase.rpc = (fn, x) => fn === 'mt_asistente_responder' ? new Promise(r => { window.__suelta = r; }) : fn === 'mt_preguntas_por_responder' ? new Promise(() => {}) : window.__rpc(fn, x); cqGuardar(cqFila(window.__q))"); await espera(20);
  p.$('.aj2-menu [data-aj="avisos"]').click(); await espera(120); p.ev("window.__suelta({ data: { ok: true, en_hoja: false, publicado: true }, error: null })"); await espera(40);
  comprobar('al guardar y cambiar de apartado, el número baja', num() === (p.ev('window.__n') > 1 ? String(p.ev('window.__n') - 1) : 'oculto'), num());
  p.ev("supabase.rpc = window.__rpc; CQ.pidiendo = null; CQ.hechas--; CQ.d = null"); p.$('.aj2-menu [data-aj="preguntas"]').click(); await espera(150);
  // Una lista pedida antes de guardar y que llega después no devuelve la pregunta a pendientes
  p.ev("window.__rpc = supabase.rpc; window.__vieja = JSON.parse(JSON.stringify(CQ.d)); window.__quien = cqPendientes()[0].dato; supabase.rpc = (fn, x) => fn === 'mt_preguntas_por_responder' ? new Promise(r => { window.__tarde = r; }) : window.__rpc(fn, x); window.__carga = cqCargar(); cqVer(window.__quien)"); await espera(40);
  p.$('#cq-r').value = 'Respuesta mientras carga.'; p.$('#cq-r').dispatchEvent(new p.w.Event('input', { bubbles: true }));
  p.$('#aj-preguntas [data-cq="guardar"]').click(); await espera(60); p.ev('window.__tarde({ data: window.__vieja, error: null })'); await espera(40);
  comprobar('una lista que llega tarde no trae de vuelta lo ya contestado', p.ev('cqPendientes().some(d => d.dato === window.__quien)') === false && p.ev('cqListo()') === true, p.ev('JSON.stringify(cqPendientes())'));
  p.ev('supabase.rpc = window.__rpc; CQ.d = window.__vieja; CQ.hechas--; cqPintar()');
  comprobar('si eligió no dar precios, se le dice', /no dar precios/.test(p.ev('cqGuardada({ ok: true, en_hoja: false, publicado: true, sin_precios: true })')));
  comprobar('sin aviso al momento, no promete segundos', /unos minutos/.test(p.ev("cqGuardada({ ok: true, en_hoja: false, publicado: false })")));
  comprobar('si no se sabe qué ha pasado, no dice que ya lo sabe', /pendiente/.test(p.ev('cqGuardada(null)')));

  // Los botones, pulsados de verdad
  await p.pulsar('busca a Luis', 500); comprobar('«Abrir su ficha» abre la ficha', !!p.$('#crm-cajon.on') && /Luis Gómez/.test(p.$('#crm-cajon').textContent));
  comprobar('en Leads sigue contando igual', /4 leads abiertos/.test((await p.pregunta('cuántos leads tengo')).txt));
  await p.pulsar('hay un fallo', 80); comprobar('«Avisar de un fallo» abre la ventana', !!p.$('.af-capa')); p.$('.af-x')?.click();
  await p.pulsar('abre la campana', 80); comprobar('«Abrir los avisos» abre la campana y se queda abierta', !!p.$('#avp-caja'));
  // Con un filtro puesto en Leads, el botón enseña lo mismo que se ha contado
  p.ev("CRM.servicio = ['Despacho']"); await p.pulsar('cuántos leads tengo', 200); comprobar('«Ver los abiertos» quita los filtros', p.ev('CRM.servicio.length') === 0);
  // Otra empresa: ni la conversación, ni lo propuesto, ni los leads, ni la respuesta que venía de camino
  p.ev('asisAbrir(true)'); await p.pregunta('mueve a Ana Ruiz a cliente');
  p.ev("window.__va = asisPreguntar('cuándo es la próxima visita')"); p.ev('leadsReiniciar()'); await p.ev('window.__va');
  comprobar('al cambiar de empresa se empieza de cero', !p.$$('.asis-m').length && !p.$('.asis-prop') && !!p.$('#asis-hola') && p.$('#asis').hidden);
  comprobar('al cambiar de empresa no quedan leads, citas ni propuestas', p.ev('LEADS.length + EMB_CITAS.length + EMB_MARCAS.size + ASIS.props.size + ASIS.hist.length') === 0);
  p.w.close();

  // Sin conexión se dice; no se inventa un cero
  const c = await abrir({ ...o, cae: fn => ['mt_mis_leads', 'mt_mis_citas'].includes(fn) });
  comprobar('sin conexión, «cuántos leads» lo dice', /No he podido leer/.test((await c.pregunta('cuántos leads tengo')).txt));
  comprobar('sin conexión, «próxima visita» lo dice', /No he podido leer/.test((await c.pregunta('cuándo es la próxima visita')).txt));
  c.w.close();
  const q0 = await abrir({ ...o, sinPreguntas: true }), r0 = await q0.pregunta('responder lo que le falta al asistente');
  comprobar('sin preguntas pendientes lo dice y no ofrece empezar', /no hay ninguna pregunta/.test(r0.txt) && !r0.acc.length, r0.txt);
  q0.w.close();
  const q1 = await abrir({ ...o, cae: fn => fn === 'mt_preguntas_por_responder' });
  q1.ev("AJ_TAB = 'preguntas'; irA('ajustes')"); await espera(200);
  comprobar('si no se pueden cargar las preguntas, lo dice', /No se han podido cargar/.test(q1.$('#aj-preguntas')?.textContent || ''), q1.$('#aj-preguntas')?.textContent);
  q1.w.close();
  const e = await abrir({ ...o, cae: fn => fn === 'mt_mi_lista_espera' });
  comprobar('si falla la lista de espera, no dice que no la tiene', /No he podido leer/.test((await e.pregunta('quién está en lista de espera')).txt));
  e.w.close(); LLAMADAS.length = 0;
}
console.log(`\n${OK} bien, ${MAL} mal`);
process.exit(MAL ? 1 : 0);
