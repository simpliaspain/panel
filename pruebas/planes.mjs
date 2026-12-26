/* ============================================================
   FASE 6 DE LOS PLANES, EN UN DOM DE VERDAD (02/12/2026)

   «Tu asistente» (una sola pantalla desde la 06w), «Chat web», «Conexiones» y «Plan y
   uso», con Supabase, n8n y las funciones de Stripe simulados.
   Comprueba lo que haría una persona: qué ve según su plan, qué
   se llama al pulsar cada botón y con qué datos, y que «Mejorar»
   va SOLO por planes-mejorar (nunca mt_alta_pedir_plan).

   Uso, desde panel-repo (necesita jsdom, como navegador.mjs):
       node pruebas/planes.mjs [staging/index.html]
   ============================================================ */
import fs from 'fs';
import zlib from 'zlib';

let JSDOM;
try { ({ JSDOM } = await import('jsdom')); }
catch { console.log('Falta jsdom: mira la cabecera de pruebas/navegador.mjs.'); process.exit(1); }

const INDEX = process.argv[2] || 'staging/index.html';
let OK = 0, MAL = 0;
function comprobar(nombre, obtenido, esperado){
  if (obtenido === esperado){ OK++; console.log('  ok    ' + nombre); }
  else { MAL++; console.log(`  FALLO ${nombre}\n        esperaba [${esperado}] obtuvo [${obtenido}]`); }
}
const espera = ms => new Promise(r => setTimeout(r, ms));
// 22/12: por trozos, para pasarla en paralelo: TROZO=2/4 node pruebas/… pasa solo las secciones 2, 6, 10…
const [TR_I, TR_N] = (process.env.TROZO || '1/1').split('/').map(Number); let TR_K = 0;
// SOLO='texto' node pruebas/planes.mjs → solo las secciones que lo llevan en el nombre
async function seccion(nombre, fn){
  if (process.env.SOLO && !nombre.includes(process.env.SOLO)) return;
  if (TR_K++ % TR_N !== TR_I - 1) return;
  console.log(`\n=== ${nombre} ===`);
  let reloj;
  try { await Promise.race([fn(), new Promise((_, mal) => { reloj = setTimeout(() => mal(new Error('no termina en 90 s')), 90000); })]); }
  catch (e){ MAL++; console.log(`  FALLO la pantalla se ha roto: ${e.stack || e.message}`); }
  finally { clearTimeout(reloj); }
}
process.on('unhandledRejection', e => { MAL++; console.log('  FALLO error sin capturar: ' + String(e?.message || e).split('\n')[0]); });

const ahora = () => new Date().toISOString();
let LLAMADAS = [], INVOCADAS = [], FETCH = [];
let PLANES_WEB = null;   // 06p: el /planes.json que genera la web (npm run build en web-repo)

/* ---------- datos de prueba ---------- */
const PLANES = [
  { codigo: 'gratis', nombre: 'Gratis', precio_mes_eur: 0, conversaciones: 50, centros: 1, usuarios: 1, modulos: ['chat_web', 'leads', 'marca_simplia'] },
  { codigo: 'centro', nombre: 'Centro', precio_mes_eur: 39, conversaciones: 400, centros: 1, usuarios: 2, modulos: ['chat_web', 'panel', 'conocimiento', 'whatsapp', 'leads', 'avisos_equipo', 'agenda', 'formularios_web', 'socios', 'correo_ia', 'marca_simplia', 'resumen_mensual'] },
  { codigo: 'red', nombre: 'Red', precio_mes_eur: 89, conversaciones: 1500, centros: 5, usuarios: 10, modulos: ['chat_web', 'panel', 'conocimiento', 'whatsapp', 'leads', 'avisos_equipo', 'agenda', 'seguimiento', 'formularios_web', 'socios', 'resumen_diario', 'agenda_equipo', 'asistencia', 'alquiler', 'informe_mensual', 'correo_ia', 'portales', 'formularios_ads', 'encuestas', 'conecta_crm'] },
  { codigo: 'a_medida', nombre: 'A medida', precio_mes_eur: 290, conversaciones: null, centros: null, usuarios: null, modulos: null }
];
function cliente(o = {}){
  const plan = o.plan || 'gratis', auto = o.auto ?? true;
  const lim = PLANES.find(p => p.codigo === plan);
  const st = {
    estado: o.estado || 'revisar', excluir: [], textos: [], conCobro: !!o.conCobro, puede: o.puede ?? true,
    centros: o.centros || [], agenda: '', detectado: o.detectado || null, dudas: o.dudas || null,
    // 470 (04/12): «Dale información», «De dónde lo ha sacado» y «Cómo habla»
    lectura: o.lectura || { ok: true }, fc: o.fc || [], por: o.por || { datos: [], filas: [] }, origenServ: o.origenServ || 'web',
    vista: null,   // 485: enlace de vista previa
    sondeos: 0, pid: 70, habla: { agente: '', trato: 'tu', tono: 'cercano', instrucciones: o.instrucciones || '', pasar_persona: '', plantilla: o.instrucciones ? 'propio' : null, frase: '',
      plantillas: ['visitas', 'negocios'].map(k => ({ k, t: 'Tipo ' + k, pregunta: '¿Precio?', ejemplo_tu: 'Ejemplo de tú ' + k, ejemplo_usted: 'Ejemplo de usted ' + k })) },
    // 541 (10/12): los datos del centro y un texto; sin versiones
    datos: { nombre_empresa: 'Centro Gratis', email: 'hola@gratis.es', horario_atencion: 'De 9 a 19 h.', ...o.datos }, texto: '', sinPrecios: false,
    web: o.texto ?? 'SERVICIOS Y PRECIOS\nDespacho: 350 € al mes\n\nUBICACIONES\nSede\nCalle Mayor 1'
  };
  if (o.textos) st.textos = o.textos;
  const rev = () => ({ ok: true, estado: st.estado, web: 'https://gratis.es', lectura: { ok: true, paginas: 3, motivo: '', ...st.lectura },
    datos: [['nombre_empresa', 'Nombre del centro', 150], ['telefono', 'Teléfono', 40], ['email', 'Correo', 120], ['whatsapp', 'WhatsApp', 40], ['horario_atencion', 'Horario', 500], ['descripcion', 'Qué ofreces', 2000]]
      .map(([clave, etiqueta, largo]) => ({ clave, etiqueta, largo, valor: st.datos[clave] || '', origen: 'web', falta: !st.datos[clave], en_texto: clave === 'descripcion' })),
    texto: st.texto || st.web, texto_propio: !!st.texto, texto_max: 30000, sin_precios: st.sinPrecios, puede_confirmar: true, motivos_no: [] });
  const guarda = p => {
    if (o.guardaFalla) return { ok: false, error: 'demasiado', mensaje: 'El texto es demasiado largo.' };
    const errores = [];
    for (const [k, v] of Object.entries(p.datos || {})){ if (k === 'email' && v && !v.includes('@')) errores.push('El correo no es válido'); else st.datos[k] = v.trim(); }
    if ('texto' in p) st.texto = p.texto.trim() === st.web ? '' : p.texto.trim();
    if ('sin_precios' in p) st.sinPrecios = p.sin_precios;
    return { ...rev(), errores };
  };
  const fuentes = () => ({ ok: true, estado: st.estado, web: 'https://gratis.es', dominio: 'gratis.es',
    lectura: { ok: true, paginas: 3, motivo: '', en: ahora() },
    paginas: [{ u: 'https://gratis.es/', t: 'Inicio', usada: true }, { u: 'https://gratis.es/precios', t: 'Precios', usada: true }, { u: 'https://gratis.es/blog/x', t: 'Blog', usada: true }]
      .filter(p => !st.excluir.includes(p.u)),
    excluir: st.excluir, relecturas_quedan: o.relecturas ?? 5, textos: st.textos, largo: 4000, max: 30000 });
  function rpc(fn, a){
    LLAMADAS.push([fn, a]);
    switch (fn){
      case 'mt_ver_como': return true;
      case 'mt_mi_config': return [{ slug: 'gratis-es', nombre: 'Centro Gratis', rol: 'admin', puede_escribir: st.puede, es_operador: !!o.operador, ajustes: {} }];
      case 'mt_mi_plan': return { ok: true, slug: 'gratis-es', plan, nombre: lim.nombre, estado: o.estadoPlan || 'activo', conversaciones: lim.conversaciones,
        centros: lim.centros, usuarios: lim.usuarios, modulos: lim.modulos, usadas: o.usadas ?? 41, sin_ia: 0, recargas: 0, quedan: 9,
        usuarios_usados: 1, centros_usados: 1, autoservicio: auto, puede_cambiar: st.puede, planes: PLANES, ...(o.creditos || {}) };
      // 490 (06/12): la fila «De qué te preguntan» del Latido.
      case 'mt_mis_temas': return { ok: true, total: 4, apunta_desde: ahora(), preguntas_total: 1,
        temas: [{ clave: 'precios', nombre: 'Precios', conversaciones: 3 }],
        preguntas: [{ pregunta: '¿Tenéis parking?', veces: 1, ultima: ahora(), tema: 'Parking', gente: [] }] };
      case 'mt_alta_estado': return auto ? { ok: true, autoservicio: true, slug: 'gratis-es', ...(o.altaWeb ? { web: 'https://gratis.es', lecturas_quedan: o.relecturas ?? 5 } : {}), estado: st.estado, lectura: st.lectura, chat: { visto_en: st.sinPublicar ? null : ahora() } } : { ok: true, autoservicio: false };
      case 'mt_conocimiento_fuentes_lista': return { ok: true, fuentes: st.fc, antes: st.estado !== 'confirmada', antes_quedan: 4, hoy_quedan: 9, gratis: true, creditos: 100 };
      case 'mt_conocimiento_por_revisar': return { ok: true, ...st.por, fuentes: {} };
      case 'mt_conocimiento_pedir': {
        if (o.pedirFalla) return { ok: false, error: 'ocupado', mensaje: 'Ya estamos ordenando otro. Espera a que termine.' };
        const id = ++st.pid;
        st.fc.unshift({ id, tipo: a.p.tipo, titulo: a.p.titulo || 'Texto pegado', estado: 'pedido', motivo: '', resultado: {}, usa: false, usa_texto_id: null, largo: 10 });
        return { ok: true, id, estado: 'pedido', gratis: true };
      }
      case 'mt_conocimiento_pedido_estado': {
        const est = (o.estados || ['leyendo', 'hecha'])[st.sondeos++] || 'hecha', f = st.fc.find(x => x.id === a.p_id);
        if (est === 'hecha'){ f.estado = 'hecha'; f.resultado = { nuevos: 4, datos: 1, servicios: 3, centros: 0, preguntas: 0, precios: 0 };
          st.origenServ = 'documento'; st.por = { datos: ['telefono'], filas: [11] }; }
        if (est === 'fallo'){ f.estado = 'fallo'; f.motivo = 'No hemos encontrado información de tu centro en este archivo.'; }
        return { ok: true, id: a.p_id, estado: est, motivo: f.motivo, resultado: f.resultado, cobrado: 0 };
      }
      case 'mt_conocimiento_fuente_ver': { const f = st.fc.find(x => x.id === a.p_id);
        return { ok: true, id: f.id, tipo: f.tipo, titulo: f.titulo, texto: f.tipo === 'preguntas' ? 'Pregunta: …' : 'Puesto flexible 120 € al mes',
          respuestas: f.tipo === 'preguntas' ? [{ pregunta: '¿Cómo se llama tu centro y qué ofreces?', respuesta: 'Somos Espacio Roble' }, { pregunta: '¿Cuánto cuesta cada cosa?', respuesta: '120 € al mes' }] : null }; }
      case 'mt_conocimiento_fuente_quitar': st.fc = st.fc.filter(x => x.id !== a.p_id); return { ok: true, quitadas: 2 };
      case 'mt_conocimiento_fuente_usar': { const f = st.fc.find(x => x.id === a.p_id); f.usa = a.p_usa;
        if (!a.p_usa){ st.textos = st.textos.filter(t => t.id !== f.usa_texto_id); f.usa_texto_id = null; }
        return { ...fuentes(), ok: true }; }
      case 'mt_conocimiento_revisado': st.por = { datos: [], filas: [] }; return { ok: true, n: 2 };
      case 'mt_asistente_como_habla': return { ok: true, ...st.habla };
      case 'mt_asistente_como_habla_guardar': Object.assign(st.habla, a.p); if (a.p.plantilla && a.p.plantilla !== 'propio') st.habla.instrucciones = 'De la tarjeta ' + a.p.plantilla; return { ok: true, ...st.habla };
        const n = Math.max(...st.versiones.map(v => v.numero)) + 1; st.versiones.unshift({ id: 10 + n, numero: n, en: ahora(), motivo: 'publicar', resumen: { datos: 2 }, quien: 'ana@gratis.es' });
      case 'mt_alta_fuentes': return fuentes();
      case 'mt_alta_releer': st.excluir = a.p_excluir; st.estado = 'leyendo'; return { ok: true, estado: 'leyendo' };
      case 'mt_alta_revision': return rev();
      case 'mt_conocimiento_corregir': return { ok: true, id: null, pregunta: a.p.pregunta, respuesta: a.p.respuesta };
      case 'mt_alta_revision_guardar': return guarda(a.p);
      case 'mt_alta_confirmar': st.estado = 'confirmada'; return { ok: true, estado: 'confirmada' };
      case 'mt_alta_texto_guardar': st.textos.push({ id: 99, titulo: a.p.titulo, tipo: a.p.tipo, texto: a.p.texto, largo: a.p.texto.length, activo: true }); return { ...fuentes(), id: 99 };
      case 'mt_chat_web_aspecto': return { ok: true, clave: 'cw_x', titulo: 'Centro Gratis', titulo_propio: '', titulo_auto: 'Centro Gratis', color: '#0080FF', logo: st.logo || '',
        bienvenida: 'Hola, ¿en qué te puedo ayudar?', sugeridas: ['¿Tenéis despachos?'], marca: plan === 'gratis', puede_cambiar: st.puede };
      case 'mt_chat_web_aspecto_guardar': return { ok: true, ...a.p };
      // 506 (09/12): precios que se contradicen y lo que falta
      case 'mt_alta_dudas': return st.dudas ? { ok: true, puede: st.puede, ...st.dudas } : { ok: true, puede: st.puede, precios: [], faltan: [], sin_precio: 0 };
      case 'mt_chat_web_logo_guardar': st.logo = a.p_ruta ? 'https://gwibsjohvfxasslcrxuq.supabase.co/storage/v1/object/public/chat-logos/' + a.p_ruta : '';
        return { ...rpc('mt_chat_web_aspecto'), logo: st.logo };
      case 'mt_chat_web_vista_estado': return { ok: true, activa: !!st.vista, token: st.vista, puede_cambiar: st.puede, quedan: 20, tope: 20 };
      case 'mt_chat_web_vista_cambiar': st.vista = a.p_accion === 'apagar' ? null : (a.p_accion === 'regenerar' || !st.vista) ? 'v' + String(++st.pid).padStart(48, '0') : st.vista;
        return { ok: true, activa: !!st.vista, token: st.vista, puede_cambiar: st.puede, quedan: 20, tope: 20 };
      case 'mt_chat_web_prueba_sesion': return { ok: true, sesion: 'p' + 'a'.repeat(64), clave: 'cw_x', quedan: 20, tope: 20 };
      case 'mt_chat_web_instalacion': if (plan === 'a_medida') return o.chat ? { ok: true, interruptor: o.chat } : { ok: false, error: 'sin_chat' };
        return { ok: true, clave: 'cw_x', linea: '<script src="https://www.simpliaspain.com/chat/v1.js" data-clave="cw_x" async></script>',
        origenes: ['https://gratis.es', 'https://www.gratis.es'], web: 'https://gratis.es', interruptor: 'todos', confirmada: st.estado === 'confirmada', detectado: st.detectado };
      case 'mt_mis_chats_web': return { ok: true, conversaciones: [{ id: 'c1', primera_en: ahora(), ultima_en: ahora(), mensajes: 2, origen: 'https://gratis.es', pagina: 'https://gratis.es/precios', plan, prueba: false, ultimo: '¿Precio del despacho?', ...(st.chatLista || {}), lead: { nombre: 'Ana Ruiz', email: 'ana@x.es', telefono: '+34600000000' } }] };
      // 22/12: el equipo toma el control del chat. Sin st.chatEq, el servidor aún no lo trae.
      case 'mt_chat_web_tomar': st.chatEq = { ...st.chatEq, tomada: a.p_tomar, por: a.p_tomar ? 'Tú' : null }; return rpc('mt_mi_chat_web');
      case 'mt_chat_web_escribir': st.chatEnvios = (st.chatEnvios || 0) + 1; (st.chatPets ||= []).push(a.p_peticion); if (st.chatFalla) return { ok: false, mensaje: 'No se ha enviado. Inténtalo de nuevo.' };
        (st.chatMas ||= []).push({ rol: 'equipo', texto: a.p_texto, por: 'Tú', creado_en: ahora() }); return rpc('mt_mi_chat_web');
      case 'mt_mi_chat_web': if (st.chatEq) return { ok: true, conversacion: { id: 'c1', primera_en: ahora(), equipo: { ...st.chatEq } },
        mensajes: [{ rol: 'visitante', texto: '¿Precio del despacho?', creado_en: ahora() }, ...(st.chatMas || [])] };
        return { ok: true, conversacion: { id: 'c1', primera_en: ahora() }, mensajes: [{ rol: 'visitante', texto: '¿Precio del despacho?', creado_en: ahora() }, { rol: 'asistente', texto: 'Desde 350 € al mes.', creado_en: ahora(), sin_ia: false }] };
      case 'mt_mis_conexiones': { const m = lim.modulos; const tiene = k => m === null || m.includes(k);
        return { ok: true, slug: 'gratis-es', plan, puede_cambiar: st.puede, autoservicio: auto,
          chat: { modulo: tiene('chat_web'), hay: o.hayChat ?? true, interruptor: 'todos', confirmada: true, detectado: st.detectado },
          whatsapp: { modulo: tiene('whatsapp'), conectado: !!o.waNumero, ycloud: false, numero: o.waNumero || null, pedido_en: st.waPedido || null },
          correo: { modulo: tiene('correo_ia'), conectado: false, email: null, estado: null, leido_en: null, pedido_en: null },
          agenda: { centros: st.centros.length, tope_centros: lim.centros, usa_calcom: false, modulo: tiene('agenda'), modo: st.agenda } }; }
      case 'mt_conexion_pedir': st.waPedido = ahora(); return { ok: true, ya: false, pedido_en: st.waPedido };
      case 'mt_agenda_config': return { ok: true, modo: st.agenda, usa_calcom: false, centros: st.centros };
      case 'mt_agenda_centro_guardar': st.centros.push({ ...a.p_datos, activo: true }); return { ok: true, clave: a.p_datos.clave };
      case 'mt_agenda_encender': st.agenda = a.p_encender ? 'todos' : ''; return { ok: true, modo: st.agenda };
      case 'mt_panel_socios_estado': if (o.socEstado) return { ok: true, ...o.socEstado };
        return { ok: true, autoservicio: false, plan: { codigo: plan, socios: plan !== 'gratis' },
        socios: { total: st.socios || 0 }, cargas: st.socios ? [{ id: 1, en: ahora(), archivo: 'socios.xlsx' }] : [] };
      case 'mt_panel_socios_ajustes': return o.socRespuesta || { ok: true, cambios: [], estado: { ok: true, ...o.socEstado } };
      case 'mt_panel_socios_importar': {
        const filas = a.p_filas.filter(x => Object.keys(x).length), malas = filas.filter(x => !/@/.test(x.Correo || ''));
        const errores = malas.map(x => ({ fila: a.p_filas.indexOf(x) + 2, campo: 'Correo', problema: 'El correo no es válido.', valor: x.Correo }));
        if (a.p_cargar) st.socios = filas.length - malas.length;
        return { ok: true, modo: a.p_cargar ? 'cargada' : 'validada', filas: a.p_filas.length, validas: filas.length - malas.length, errores_total: errores.length, errores,
          repetidas: 0, nuevos: filas.length - malas.length, actualizados: 0, sin_cambios: 0, avisos: { sin_nacimiento: 0, sin_telefono: 1, centros_desconocidos: [] },
          consentimiento: { aceptan: 2, no_aceptan: 0, sin_dato: 0 } };
      }
      case 'mt_panel_correo_estado': return { ok: true, modulo: lim.modulos === null || lim.modulos.includes('correo_ia'), puede: st.puede, buzones: st.buzones || o.buzones || [] };
      case 'mt_panel_meta_estado': return o.meta || null;
      case 'mt_crm_estado': return { ok: true, modulo: ['red', 'a_medida'].includes(plan), disponible: !!o.crmAbierto, conexion: st.crm || null, cuentas: {}, envios: [] };
      case 'mt_crm_guardar': st.crm = { tipo: a.p_datos.tipo, estado: 'sin_probar', activo: false, cuenta: 'Mi cuenta', opciones: {} }; return rpc('mt_crm_estado');
      case 'mt_crm_quitar': st.crm = null; return { ok: true };
      case 'mt_crm_releer': return { ok: true, leyendo: false };
      case 'mt_crm_probar': return { ok: false, error: 'demasiadas_pruebas' };
      case 'mt_crm_secreto_nuevo': return rpc('mt_crm_estado');
      // 24/12 (SQL 698): una clave por origen; «via» es de dónde viene lo que llega por Zapier o Make
      case 'mt_panel_formulario_estado': return { ok: true, puede: st.puede, modo: o.modoForm || 'todos', claves: (st.claves || o.claves || []).map(x => ({ ...x })) };
      case 'mt_panel_formulario_clave': { const v = ['linkedin', 'tiktok', 'typeform'].includes(a.p_fuente) ? a.p_fuente : null;
        (st.claves ||= [...(o.claves || [])]).push({ canal_id: 'k-' + a.p_fuente, fuente: v ? 'web' : a.p_fuente, via: v, acaba_en: 'zz99', se_ve: true, leads: 0 });
        return { ok: true, fuente: a.p_fuente, clave: 'cl-' + a.p_fuente, url: 'https://x.es/formulario', canal_id: 'k-' + a.p_fuente }; }
      // 25/12 (SQL 706): volver a ver la clave, y los programas (st.progs: las filas con «programa»)
      case 'mt_panel_formulario_ver': if (st.tardaVer) return espera(st.tardaVer).then(() => ({ ok: true, canal_id: a.p_canal, clave: 'tarde', url: 'https://x.es/formulario' })); return st.verFalla ? { ok: false, error: 'antigua', mensaje: 'Esta clave es de antes.' }
        : { ok: true, canal_id: a.p_canal, clave: 'otra-vez-' + a.p_canal, url: 'https://x.es/formulario' };
      case 'mt_integracion_guardar': if (st.sin706) return { falla: 'Could not find the function public.mt_integracion_guardar(p_activo, p_programa) in the schema cache' }; if (a.p_programa) (st.progs ||= [...(o.progs || [])]).push({ id: 'g-' + a.p_programa, tipo: 'webhook', programa: a.p_programa, nombre: a.p_nombre, url: a.p_url, eventos: a.p_eventos, activo: true, secreto: 's' }); return { ok: true, id: 'g-' + a.p_programa };
      case 'mt_integracion_clave': { const de = a.p_programa || ''; st.progs ||= [...(o.progs || [])]; let i = st.progs.find(x => x.tipo === a.p_tipo && (x.programa || '') === de);
        if (!i) st.progs.push(i = { id: 'k-' + a.p_tipo + de, tipo: a.p_tipo, programa: a.p_programa || null, activo: true, eventos: [], recibidos: 0, con_lead: 0 });
        if (!i.secreto || a.p_nueva) i.secreto = (a.p_nueva ? 'f' : 'e').repeat(64); if (a.p_nueva) Object.assign(i, { ultimo_ok: null, recibidos: 0, con_lead: 0 }); return { ok: true, clave: i.secreto }; }
      case 'mt_integracion_borrar': st.progs = (st.progs || o.progs || []).filter(x => x.id !== a.p_id); return { ok: true };
      case 'mt_integracion_probar': { const i = (st.progs || []).find(x => x.id === a.p_id); if (i) i.pendientes = 1; return { ok: true, evento: 1 }; }
      case 'mt_integraciones_leer': if (st.intFalla) return null; if (st.sinRed) return { falla: 'canceling statement due to statement timeout' }; return { puede_editar: st.puede, portales: o.portales || {}, integraciones: [
        { id: 'i1', tipo: 'slack', nombre: 'Canal de ventas', url: 'https://hooks.slack.com/x', activo: true, eventos: [], ultimo_ok: ahora() },
        ...(st.progs || o.progs || []).map(x => ({ ...x })),
        ...(st.pedidas || []).map(n => ({ id: 'p' + n, tipo: 'solicitud', nombre: n }))] };
      case 'mt_integracion_pedir': (st.pedidas ||= []).push(a.p_sistema); return { ok: true };
      case 'mt_resumen_servicio': return [{ ajustes: {}, puede_escribir: st.puede }];
      case 'mt_panel_exportar': {
        if (!st.puede) return { ok: false, error: 'sin_permiso' };
        const p = a.p_pagina || 0;
        if (a.p_que === 'mensajes') return { ok: true, pagina: p, mas: p === 0, filas: p === 0 ? [{ quien: 'user', texto: 'Hola; "qué tal"\nbien' }] : [{ quien: 'assistant', texto: 'Ñandú' }] };
        if (a.p_que === 'clientes') return { ok: true, pagina: p, mas: false, filas: [{ nombre: 'Eva', acepta_mensajes: true, extra: null }] };
        return { ok: true, pagina: p, mas: false, filas: [] };
      }
      case 'mt_alta_mi_contrato': return { ok: true, hay: true, aceptado_en: '2026-12-09T09:30:00Z', version: '2026-12-02', huella: 'a1b2c3d4e5f60718', huella_ok: true,
        email: 'ana@centro.es', empresa: 'Coworking Ana', titulo: 'Contrato de encargado del tratamiento', texto: 'Primera cláusula. Objeto del encargo.\nSegunda cláusula. Duración.' };
      case 'mt_cobro_info': return { plan, estado: o.estadoPlan || 'activo', con_cobro: st.conCobro, puede_cambiar: st.puede, tiene_portal: false, modo: 'prueba',
        plazas_lanzamiento: { usadas: 3, max: 15 }, precios: [{ clave: 'centro_mensual', tipo: 'plan', plan: 'centro', periodo: 'mensual', importe_eur: 39 },
          { clave: 'red_mensual', tipo: 'plan', plan: 'red', periodo: 'mensual', importe_eur: 89 }, ...(o.preciosMas || [])], facturas: [], ...(o.cobro || {}) };
    }
  }
  return { rpc, st };
}

function montar(rpc, { ancho = 1400, url = 'https://panel.simpliaspain.com/staging/', respuestaChat, extraJs = '' } = {}){
  const html = fs.readFileSync(INDEX, 'utf8');
  const js = html.split('<script type="module">')[1].split('</script>')[0]
    .replace(/^\s*import[^\n]*\n/gm, '').replace(/const supabase\s*=\s*createClient[^;]*;/, '') + '\n' + extraJs;
  const dom = new JSDOM(html.replace(/<script type="module">[\s\S]*?<\/script>/, ''), { runScripts: 'outside-only', pretendToBeVisual: true, url });
  const w = dom.window;
  Object.defineProperty(w, 'innerWidth', { value: ancho, configurable: true });
  w.scrollTo = () => {}; w.Element.prototype.scrollTo = function(){}; w.Element.prototype.scrollIntoView = function(){};
  w.DecompressionStream = globalThis.DecompressionStream; w.TextDecoder = globalThis.TextDecoder; w.TextEncoder = globalThis.TextEncoder;
  w.fetch = async (u, o) => {
    // 06p: /planes.json de la web; sin PLANES_WEB, como si no hubiera red (salen las tarjetas de antes)
    if (String(u).endsWith('/planes.json')){ FETCH.push([u, null]); if (!PLANES_WEB) throw new Error('sin red'); return { ok: true, json: async () => PLANES_WEB }; }
    const b = JSON.parse(o.body); FETCH.push([u, b]);
    return { json: async () => (typeof respuestaChat === 'function' ? respuestaChat(u, b) : respuestaChat) || { ok: true, texto: 'Sí, desde 350 € al mes.' } }; };
  w.supabase = {
    functions: { invoke: async (n, o) => { INVOCADAS.push([n, o?.body]); return w.__FN || { data: { accion: 'lanzamiento', mensaje: 'Listo: plan Centro sin cobro.' }, error: null }; } },
    auth: { signInWithPassword: async () => ({ data: {}, error: null }), signOut: async () => ({ error: null }), getSession: async () => ({ data: { session: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe(){} } } }), verifyOtp: async () => ({ data: {}, error: null }), updateUser: async () => ({ data: {}, error: null }) },
    storage: { from: b => ({ upload: async (ruta, blob, op) => { INVOCADAS.push(['storage.upload', { b, ruta, tipo: op?.contentType }]); return { data: {}, error: null }; },
      remove: async l => { INVOCADAS.push(['storage.remove', { b, l }]); return {}; } }) },
    rpc: async (fn, a = {}) => { const r = await rpc(fn, a); return r?.falla ? { data: null, error: { message: r.falla } } : r === undefined ? { data: [], error: null } : { data: r, error: null }; }
  };
  w.L = { map: () => ({ on(){}, remove(){}, fitBounds(){}, invalidateSize(){}, scrollWheelZoom: { enable(){}, disable(){} } }), tileLayer: () => ({ addTo(){ return this; }, on(){}, remove(){} }),
    layerGroup(){ const g = { addTo: () => g, remove(){}, getLayers: () => [] }; return g; }, circleMarker(){ const c = { addTo: () => c, bindTooltip(){}, on(){}, setStyle(){} }; return c; }, featureGroup: () => ({ getBounds: () => ({}) }) };
  // jsdom no trae <dialog> completo
  w.HTMLDialogElement.prototype.showModal ||= function(){ this.setAttribute('open', ''); };
  w.HTMLDialogElement.prototype.close = function(){ if (!this.hasAttribute('open')) return; this.removeAttribute('open'); this.dispatchEvent(new w.Event('close')); };
  w.eval(js);
  return { w, $: s => w.document.querySelector(s), $$: s => [...w.document.querySelectorAll(s)], ev: s => w.eval(s) };
}
async function entrar(c, op){
  LLAMADAS = []; INVOCADAS = []; FETCH = [];
  const p = montar(c.rpc, op);
  p.$('#login').style.display = 'none'; p.$('#app').style.display = 'block';
  await p.ev('arrancar()'); await espera(80);
  return p;
}
const preguntar = async (p, t) => { escribir(p.w, p.$('#pl-vtxt'), t); p.$('form.pl-vform').dispatchEvent(new p.w.Event('submit', { bubbles: true, cancelable: true })); await espera(150); };
const clic = async (p, el, ms = 60) => { el.click(); await espera(ms); };
const escape = async p => { p.w.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await espera(40); };
// 10a: la línea para la web y «Cómo se ve» están detrás del botón «Publicar» de arriba
const abrirPublicar = async p => { p.ev('plIrPublicar()'); await espera(150); };   // 15/12: en Chat web › Probar y publicar
const volverAsistente = async p => { p.ev("irA('asistente')"); await espera(150); };
// 09/12 (rediseño): con FOTOS=carpeta guarda la pantalla tal cual, sin scripts, para mirarla en un navegador de verdad
const foto = (p, nombre) => {
  const d = process.env.FOTOS; if (!d) return;
  const doc = p.w.document.documentElement.cloneNode(true);
  doc.querySelectorAll('script, #sinmarco').forEach(s => s.remove());
  doc.querySelector('head')?.insertAdjacentHTML('afterbegin', '<base href="https://panel.simpliaspain.com/staging/">');
  fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(`${d}/${nombre}.html`, '<!DOCTYPE html>' + doc.outerHTML);
};
const escribir = (w, el, txt) => { el.value = txt; el.dispatchEvent(new w.Event('input', { bubbles: true })); el.dispatchEvent(new w.Event('change', { bubbles: true })); };
const visibles = p => p.$$('nav button.pl-nav').filter(b => !b.hidden).map(b => b.dataset.v).join(',');
// 15/12: sin Conexiones en los planes. Cada tarjeta se abre donde vive ahora (su pantalla o Configuración).
// En A medida (sin plan público) sigue la lista de siempre.
const cx = async (p, id, ms = 150) => { if (p.$('#cx-lista')) return clic(p, p.$(`#cx-lista [data-c="${id}"]`), ms); await p.ev(`plIrConexiones('${id}')`); await espera(ms); };
const filasCx = p => p.ev('cxFilas().map(f => f.id).join()');
const llamo = fn => LLAMADAS.filter(x => x[0] === fn);

const CREDITOS_PLANES = { gratis: { creditos_mes: 3000 }, centro: { creditos_mes: 5000 }, red: { creditos_mes: 30000 }, a_medida: { creditos_mes: null } };
const ESCALONES = [5000, 10000, 15000].map((c, n) => ({ creditos: c, precio_mes_eur: [45, 55, 65][n] }));
const cr = (usados, limite, d) => ({ creditos: limite, creditos_usados: usados, creditos_quedan: limite == null ? null : Math.max(0, limite - usados),
  desglose: d, creditos_planes: CREDITOS_PLANES, escalones: ESCALONES, tarifa: { conversacion: 100, correo_borrador: 10, correo_clasificar: 1 } });

await seccion('A medida con el chat de la web encendido: sale Chat web', async () => {
  const p = await entrar(cliente({ plan: 'a_medida', auto: false, chat: 'todos' }));
  comprobar('sale en el menú', visibles(p), 'chatweb,conexiones');
  await clic(p, p.$('nav button[data-v="chatweb"]'), 150);
  comprobar('y se abren sus conversaciones', p.$$('.pl-cit').length > 0, true);
  const q = await entrar(cliente({ plan: 'a_medida', auto: false, chat: 'pruebas' }));
  comprobar('en pruebas, al cliente no le sale', visibles(q), 'conexiones');
  const o = await entrar(cliente({ plan: 'a_medida', auto: false, chat: 'pruebas', operador: true }));
  await o.ev("opEntrar('gratis-es')"); await espera(150);   // el equipo de Simplia elige primero la empresa
  comprobar('en pruebas, al equipo de Simplia sí', visibles(o), 'chatweb,conexiones');
  await o.ev("avpIr({ ir_a: { v: 'chatweb', ref: 'web:x', chat: 'c1' } })"); await espera(200);
  comprobar('y el aviso abre su conversación', o.$$('.pl-cit').length > 0, true);
});

await seccion('Oficinas YA (A medida, sin alta): la galería de Conexiones', async () => {
  const p = await entrar(cliente({ plan: 'a_medida', auto: false }));
  comprobar('del menú nuevo, solo Conexiones', visibles(p), 'conexiones');
  comprobar('aterriza en el Latido', p.$('nav button.on')?.dataset.v, 'latido');
  await clic(p, p.$('nav button[data-v="conexiones"]'), 150);
  const t = p.$('#vista').textContent;
  comprobar('Conexiones: las integraciones de siempre', [/Avisos/.test(t), /Portales/.test(t), /Calendario de visitas/.test(t), /Cuando alguien paga o firma/.test(t), /Tu software/.test(t)].join(), 'true,true,true,true,true');
  // 18/12 (usuario: «muy feo, muchas opciones, difícil de encontrar»): galería con logos de verdad, buscador y filtros
  comprobar('18/12: con los logos de verdad (idealista, Slack, Stripe), guardados en el panel', ['idealista.png', 'slack.svg', 'stripe.png']
    .every(f => p.$$('#aj-int .int-logo img').some(i => /^(\/staging)?\/logos\//.test(i.getAttribute('src')) && i.getAttribute('src').endsWith('/logos/' + f))), true);
  escribir(p.w, p.$('#intg-q'), 'strí');
  comprobar('18/12: buscar sin tildes ni mayúsculas', p.$$('#intg-cuerpo .intg-t b').map(b => b.textContent).join(), 'Stripe');
  escribir(p.w, p.$('#intg-q'), 'sla');
  comprobar('18/12: y sin casar trozos de dos palabras («visitas las»)', p.$$('#intg-cuerpo .intg-t b').map(b => b.textContent).join(), 'Slack');
  await clic(p, p.$('#aj-int [data-f="Portales"]'));
  comprobar('18/12: el filtro limpia la búsqueda y deja solo lo suyo', p.$('#intg-q').value + '|' + p.$$('#intg-cuerpo .intg-t b').map(b => b.textContent).join(), '|Idealista,Fotocasa,Habitaclia,pisos.com,Milanuncios,workin.space');
  await clic(p, p.$('#aj-int [data-f="Tu software"]'));
  await clic(p, p.$('#aj-int [data-k="s-nexudus"]'));
  comprobar('18/12: la tarjeta abre su detalle, con el botón de pedirlo', p.$('#aj-int .intg-tit h3')?.textContent + '|' + !!p.$('#aj-int .intg-det [data-int="pedir"][data-sis="Nexudus"]'), 'Nexudus|true');
  await clic(p, p.$('#aj-int [data-int="pedir"]'), 200);
  comprobar('18/12: y se pide', llamo('mt_integracion_pedir').map(x => x[1].p_sistema).join() + '|' + p.$('.intg-hero .intg-est')?.textContent, 'Nexudus|Pedida');
  await clic(p, p.$('#aj-int [data-int="volver"]'));
  comprobar('18/12: «Todas las integraciones» vuelve a la galería, con el foco en la tarjeta', !!p.$('#intg-q') + '|' + p.w.document.activeElement?.dataset?.k, 'true|s-nexudus');
  await clic(p, p.$('#aj-int [data-f="Avisos"]'));
  await clic(p, p.$('#aj-int [data-k="a-teams"]'));
  await clic(p, p.$('#aj-int [data-int="nueva"]'));
  comprobar('18/12: desde Teams, el aviso nuevo ya es de Teams (sin elegir dónde)', /Teams/.test(p.$('#aj-int .int-ayuda')?.textContent) + '|' + !!p.$('#aj-int .int-tipos'), 'true|false');
  await clic(p, p.$('#aj-int [data-int="cancelar"]'));
  await clic(p, p.$('#aj-int [data-int="volver"]'));
  await clic(p, p.$('#aj-int [data-f="todas"]'));
  escribir(p.w, p.$('#intg-q'), 'holded');
  comprobar('18/12: mientras se busca, ningún filtro marcado', p.$$('#aj-int .intg-chip.on').length + '|' + p.$$('#aj-int .intg-chip[aria-pressed="true"]').length, '0|0');
  escribir(p.w, p.$('#intg-q'), '');
  comprobar('18/12: y al borrar, vuelve el suyo', p.$('#aj-int .intg-chip.on')?.dataset.f, 'todas');
  await p.ev("irA('latido')"); await espera(100);
  await p.ev("ajIrA('conexiones', 'Calendario de visitas')"); await espera(250);
  comprobar('18/12: el buscador de ajustes lleva al detalle del calendario', p.$('nav button.on')?.dataset.v + '|' + p.$('#aj-int .intg-tit h3')?.textContent, 'conexiones|Calendario de visitas');
  await p.ev("irA('latido')"); await espera(100);
  await p.ev("plIrConexiones('Avisos')"); await espera(250);
  comprobar('18/12: y «Avisos», a la galería con ese filtro', p.$('#aj-int .intg-chip.on')?.dataset.f + '|' + p.$$('#intg-cuerpo .intg-t b').map(b => b.textContent).join(), 'Avisos|Slack,Microsoft Teams,Google Chat,Webhook (Zapier, Make…)');
  await clic(p, p.$('#aj-int [data-f="todas"]'));
  comprobar('24/12: el correo y Meta, en su ficha y no encima', !!p.$('#pco, #pme'), false);
  comprobar('con WhatsApp en los canales y HubSpot en su software', /WhatsApp/.test(t) && /HubSpot/.test(t), true);
  p.w.close();
});

/* ---------- 24/12 (SQL 698): cada ficha dice la verdad y se conecta dentro ---------- */
const BUZON = { id: 'b1', email: 'hola@centro.es', tiene_clave: true, estado: 'conectado', modo: 'borrador', leido_en: ahora() };
const estDe = (p, k) => { const e = p.$(`#aj-int .intg-t[data-k="${k}"] .intg-est`); return e ? e.textContent + '|' + e.className.replace('intg-est', '').trim() : null; };
const heroDe = p => p.$('#aj-int .intg-hero .intg-est')?.textContent;
async function galeria(o){
  const cli = cliente({ plan: 'a_medida', auto: false, ...o }), p = await entrar(cli, { extraJs: 'window.__ = { INT_MIRA };' });
  p.st = cli.st;
  await clic(p, p.$('nav button[data-v="conexiones"]'), 200);
  return p;
}
const abrir = async (p, k) => { if (!p.$('#intg-q')) await clic(p, p.$('#aj-int [data-int="volver"]')); await clic(p, p.$('#aj-int [data-f="todas"]')); await clic(p, p.$(`#aj-int [data-k="${k}"]`), 80); };

await seccion('24/12 · Galería sin nada conectado: ninguna ficha miente', async () => {
  const p = await galeria({});
  comprobar('solo Slack está conectado', p.$$('#intg-cuerpo .intg-t.on').map(x => x.dataset.k).join(), 'a-slack');
  comprobar('las de siempre', ['e-whatsapp', 'e-correo', 'e-web', 'e-google', 'e-agenda', 'calendario'].map(k => estDe(p, k)).join(), Array(6).fill('Sin conectar|').join());
  comprobar('los portales dicen qué les falta', estDe(p, 'e-idealista') + estDe(p, 'e-workinspace'), 'Necesita tu correo|Necesita tu correo|');
  comprobar('lo que hacemos nosotros, a petición', ['s-nexudus', 's-stripe', 's-hubspot'].map(k => estDe(p, k)).join(), 'A petición|,A petición|,A petición|');
  comprobar('y los que conecta el cliente, sin conectar', ['officernd', 'cobot', 'optix', 'spacebring', 'holded', 'gocardless'].map(k => estDe(p, 's-' + k)).join(), Array(6).fill('Sin conectar|').join());
  comprobar('ninguna promete precios ni disponibilidad en directo', /disponibilidad|huecos libres|precios reales/i.test(p.$$('#aj-int .intg-t[data-k^="s-"]').map(x => x.textContent).join(' ')), false);
  comprobar('las nuevas, con su logo', ['pisoscom.png', 'milanuncios.png', 'workinspace.png', 'linkedin.svg', 'tiktok.svg', 'typeform.png'].every(f => !!p.$(`#aj-int img[src$="/logos/${f}"]`) && fs.existsSync(INDEX.replace(/index\.html$/, 'logos/' + f))), true);
  await abrir(p, 'e-pisoscom');
  comprobar('un portal lleva a conectar el correo', /Conéctalo/.test(p.$('.intg-det').textContent) + '|' + !!p.$('.intg-det [data-int="pedir"]'), 'true|false');
  await clic(p, p.$('.intg-det [data-pl="irconex"][data-c="correo"]'), 250);
  comprobar('y ahí está el formulario, una sola vez', p.$('.intg-tit h3')?.textContent + '|' + p.$$('#pco-form').length + '|' + p.$$('#pco').length, 'Correo|1|1');
  await abrir(p, 'e-whatsapp');
  await clic(p, p.$('#cx-det [data-pl="pedir"]'), 250);
  comprobar('WhatsApp se pide en su ficha y queda «Pedido»', llamo('mt_conexion_pedir').map(x => x[1].p_que).join() + '|' + heroDe(p), 'whatsapp|Pedido');
  await abrir(p, 'e-agenda');
  comprobar('Tu calendario: conectar el suyo o poner sus horas', !!p.$('#cx-det [data-pl="centro"][data-modo="ical"]') + '|' + p.$$('#aj-int').length, 'true|1');
  p.w.close();
  const v = await galeria({ puede: false });
  await abrir(v, 's-nexudus');
  comprobar('quien solo mira no tiene botones de pedir', !!v.$('.intg-det [data-int="pedir"]'), false);
  await abrir(v, 'e-linkedin');
  comprobar('ni de conectar', !!v.$('.intg-det [data-fw="crear"]') + '|' + /Lo conecta quien administra/.test(v.$('.intg-det').textContent), 'false|true');
  v.w.close();
});

await seccion('24/12 · Galería con cosas conectadas', async () => {
  const p = await galeria({ buzones: [BUZON], waNumero: '34600111222', portales: { idealista: { n: 23, ultimo: ahora() }, workinspace: { n: 1, ultimo: ahora() } },
    claves: [{ canal_id: 'a', fuente: 'web', via: null, acaba_en: '1111', leads: 4, ultimo_lead_en: ahora() }, { canal_id: 'b', fuente: 'web', via: 'typeform', acaba_en: '2222', leads: 0 }],
    meta: { ok: true, modulo: true, puede: true, facebook: true, modo: 'todos', paginas: [], claves: [] } });
  comprobar('correo y WhatsApp', estDe(p, 'e-correo') + ',' + estDe(p, 'e-whatsapp'), 'Conectado|ok,Conectado|ok');
  comprobar('los portales, por lo que ha llegado', ['e-idealista', 'e-workinspace', 'e-fotocasa'].map(k => estDe(p, k)).join(), '23 avisos recibidos|ok,1 aviso recibido|ok,Sin avisos aún|');
  comprobar('cada formulario, por sus claves', ['e-web', 'e-typeform', 'e-linkedin', 'e-meta'].map(k => estDe(p, k)).join(), 'Conectado|ok,Falta probarlo|,Sin conectar|,Sin conectar|');
  await abrir(p, 'e-fotocasa');
  comprobar('sin avisos: dice a qué correo tienen que llegar', /hola@centro\.es/.test(p.$('.intg-det').textContent), true);
  await abrir(p, 'e-idealista');
  await clic(p, p.$('.intg-det [data-int="ira"]'), 150);
  comprobar('con avisos: lleva a Portales', p.$('nav button.on')?.dataset.v, 'idealista');
  await clic(p, p.$('nav button[data-v="conexiones"]'), 200);
  await abrir(p, 'e-workinspace');
  comprobar('workin.space está en Correo', p.$('.intg-det [data-int="ira"]')?.dataset.v, 'correo');
  await abrir(p, 'e-web');
  comprobar('la ficha de la web no enseña la clave de Typeform', /1111/.test(p.$('#cx-det').textContent) + '|' + /2222/.test(p.$('#cx-det').textContent), 'true|false');
  await abrir(p, 'e-linkedin');
  await clic(p, p.$('#cx-det [data-fw="crear"]'), 200);
  comprobar('LinkedIn: su clave y los cuatro pasos', llamo('mt_panel_formulario_clave').map(x => x[1].p_fuente).join() + '|' + p.$$('#cx-det .fw-paso').length + '|' + p.$('#fw-clave')?.value + '|' + p.$('#fw-url')?.value, 'linkedin|4|cl-linkedin|https://x.es/formulario');
  const guia = () => p.$('#cx-det').textContent;
  comprobar('LinkedIn: los nombres de Zapier y de Make', /New Lead Gen Form Response \(Sponsored content\)/.test(guia()) + '|' + /LinkedIn Lead Forms» y «Watch Form Responses/.test(guia()) + '|' + /undefined/.test(guia()), 'true|true|false');
  comprobar('y el último paso dice dónde sale', /te llega el aviso y sale en «Formularios»/.test(guia()), true);
  comprobar('y ya sale «Falta probarlo»', heroDe(p), 'Falta probarlo');
  await clic(p, p.$('#aj-int [data-int="volver"]')); await abrir(p, 'e-linkedin');
  comprobar('al volver, la clave no está a la vista', !!p.$('#fw-clave') + '|' + /zz99/.test(p.$('#cx-det').textContent), 'false|true');
  p.$('#cx-det [data-fw="ver"]').focus(); await clic(p, p.$('#cx-det [data-fw="ver"]'), 100);
  comprobar('«Ver la clave»: los mismos pasos con la clave', llamo('mt_panel_formulario_ver').map(x => x[1].p_canal).join() + '|' + p.$$('#cx-det .fw-paso').length + '|' + p.$('#fw-clave')?.value, 'k-linkedin|4|otra-vez-k-linkedin');
  comprobar('y el foco va a los pasos, que salen encima', p.w.document.activeElement === p.$('#cx-det .fw-paso'), true);
  p.$('#cx-det [data-fw="ocultar"]').focus(); await clic(p, p.$('#cx-det [data-fw="ocultar"]'), 60);
  comprobar('y «Ocultar» la quita', !!p.$('#fw-clave') + '|' + !!p.$('#cx-det [data-fw="ver"]'), 'false|true');
  comprobar('con el foco en «Ver la clave»', p.w.document.activeElement?.dataset.fw, 'ver');
  // Una respuesta lenta, y mientras se escribe en otra ficha
  p.st.tardaVer = 300;
  await clic(p, p.$('#cx-det [data-fw="ver"]'), 20);
  await abrir(p, 's-holded'); escribir(p.w, p.$('#int-prog-url'), 'https://a-medias'); await espera(400);
  comprobar('si llega tarde, no borra lo que se escribe en otra ficha', p.$('#int-prog-url')?.value + '|' + !!p.$('#fw-clave'), 'https://a-medias|false');
  p.$('#int-prog-url').value = ''; p.st.tardaVer = 0;
  await abrir(p, 'e-linkedin');
  comprobar('ni sale sola al volver', !!p.$('#fw-clave'), false);
  await clic(p, p.$('#cx-det [data-fw="ver"]'), 100);
  await clic(p, p.$('nav button[data-v="latido"]'), 200); await clic(p, p.$('nav button[data-v="conexiones"]'), 250);
  comprobar('al ir a otra pantalla y volver, la clave no sigue a la vista', !!p.$('#fw-clave'), false);
  await abrir(p, 'e-typeform');
  comprobar('una clave antigua, sin «Ver la clave»', !!p.$('#cx-det [data-fw="ver"]') + '|' + /por seguridad/.test(p.$('#cx-det').textContent), 'false|false');
  p.w.close();
  const m = await galeria({ buzones: [{ ...BUZON, estado: 'error', mensaje: 'No entra' }], portales: { idealista: { n: 3, ultimo: ahora() } } });
  comprobar('si el buzón falla, lo dicen él y el portal que usa', estDe(m, 'e-correo') + ',' + estDe(m, 'e-idealista') + ',' + estDe(m, 'e-fotocasa'), 'Revisa la conexión|mal,Revisa tu correo|mal,Necesita tu correo|');
  m.w.close();
});

await seccion('25/12 · Programas que conecta el cliente: les mandamos cada lead (OfficeRnD, Optix, Spacebring, Holded)', async () => {
  const p = await galeria({}), det = () => p.$('.intg-det').textContent.replace(/\s+/g, ' ');
  await abrir(p, 's-officernd');
  comprobar('sin conectar: dos pasos, con Zapier y con Make', p.$$('.intg-det .fw-paso').length + '|' + /Catch Hook/.test(det()) + '|' + /Custom webhook/.test(det()) + '|' + /undefined|null/.test(det()), '2|true|true|false');
  escribir(p.w, p.$('#int-prog-url'), 'hooks.zapier.com/x'); await clic(p, p.$('[data-int="prog-guardar"]'), 60);
  comprobar('una dirección a medias no se guarda y se dice', llamo('mt_integracion_guardar').length + '|' + /empieza por https/.test(p.$('#int-mal').textContent) + '|' + p.$('#int-mal').hidden, '0|true|false');
  escribir(p.w, p.$('#int-prog-url'), ' https://hooks.zapier.com/hooks/catch/1/a '); await clic(p, p.$('[data-int="prog-guardar"]'), 250);
  comprobar('se guarda como suyo y solo con los leads que ya tienen correo', JSON.stringify(llamo('mt_integracion_guardar')[0]?.[1]), JSON.stringify({ p_slug: 'gratis-es', p_id: null, p_tipo: 'webhook', p_url: 'https://hooks.zapier.com/hooks/catch/1/a', p_eventos: ['lead_con_correo'], p_activo: true, p_nombre: 'OfficeRnD', p_programa: 'officernd' }));
  comprobar('y siguen los pasos: probar, añadir el programa y encender', heroDe(p) + '|' + p.$$('.intg-det .fw-paso').length + '|' + /«OfficeRnD» y «Create Opportunity»/.test(det()) + '|' + /«OfficeRnD Flex» y «Create a member»/.test(det()), 'Falta probarlo|3|true|true');
  p.w.__.INT_MIRA.fill(60);
  p.$('.intg-det [data-int="probar"]').focus(); await clic(p, p.$('.intg-det [data-int="probar"]'), 30);
  comprobar('«Enviar prueba» va a esa conexión', llamo('mt_integracion_probar').map(x => x[1].p_id).join(), 'g-officernd');
  await espera(100);
  comprobar('mientras no contesta: «Enviando…»', heroDe(p) + '|' + /Enviando la prueba/.test(det()), 'Enviando…|true');
  comprobar('y el foco sigue en el botón', p.w.document.activeElement?.dataset.int, 'probar');
  Object.assign(p.st.progs[0], { pendientes: 0, ultimo_ok: ahora(), recibidos: 0 }); await espera(150);
  comprobar('cuando llega la prueba se dice solo, y aún no es «Conectado»', heroDe(p) + '|' + /La prueba ha llegado/.test(det()), 'Prueba recibida|true');
  await clic(p, p.$('#aj-int [data-int="volver"]'));
  comprobar('ni cuenta entre las conectadas', estDe(p, 's-officernd'), 'Prueba recibida|');
  Object.assign(p.st.progs[0], { recibidos: 1 }); await p.ev('intCargar()'); await espera(60); await abrir(p, 's-officernd');
  comprobar('con el primer lead de verdad, «Conectado»', heroDe(p) + '|' + /Se ha enviado 1 lead/.test(det()), 'Conectado|true');
  // Falló, se arregla y se prueba otra vez: el fallo de antes no manda mientras llega lo nuevo
  Object.assign(p.st.progs[0], { recibidos: 0, ultimo_ok: null, ultimo_error: 'HTTP 410', ultimo_error_en: ahora() }); await p.ev('intCargar()'); await espera(60);
  comprobar('si el último envío falló, «Falla» y por qué', heroDe(p) + '|' + /El último envío falló \(HTTP 410\)/.test(det()), 'Falla|true');
  await clic(p, p.$('.intg-det [data-int="probar"]'), 150);
  comprobar('al probar otra vez, «Enviando…», sin el fallo de antes', heroDe(p) + '|' + /Enviando la prueba/.test(det()) + '|' + /falló/.test(det()), 'Enviando…|true|false');
  Object.assign(p.st.progs[0], { pendientes: 0, ultimo_ok: new Date(Date.now() + 1000).toISOString() }); await espera(200);
  comprobar('y cuando llega, se ve sin recargar', heroDe(p) + '|' + /La prueba ha llegado/.test(det()), 'Prueba recibida|true');
  await clic(p, p.$('.intg-det [data-int="probar"]'), 100);
  Object.assign(p.st.progs[0], { pendientes: 1, ultimo_error: 'HTTP 404', ultimo_error_en: new Date(Date.now() + 2000).toISOString() }); await espera(200);
  comprobar('si vuelve a fallar, también se dice', heroDe(p) + '|' + /HTTP 404/.test(det()), 'Falla|true');
  await espera(400);
  Object.assign(p.st.progs[0], { pendientes: 0 }); await clic(p, p.$('.intg-det [data-int="probar"]'), 60); p.st.progs[0].pendientes = 0; await espera(700);
  comprobar('y si no se sabe nada en dos minutos, no se queda en «Enviando…»', heroDe(p), 'Falla');
  // Mientras se espera, en otra ficha no se toca nada
  await clic(p, p.$('.intg-det [data-int="probar"]'), 20); await abrir(p, 's-holded');
  p.$('.intg-det').dataset.marca = 'la misma'; await espera(500);
  comprobar('esperando la prueba, la ficha que se abre después no se repinta', p.$('.intg-det')?.dataset.marca, 'la misma');
  await abrir(p, 'a-webhook');
  comprobar('no sale mezclado en «Webhook»', heroDe(p) + '|' + p.$$('.intg-det .int-fila').length, 'Sin conectar|0');
  await abrir(p, 's-officernd');
  await clic(p, p.$('.intg-det [data-int="borrar"]'), 150);
  await clic(p, [...p.w.document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Quitar' && !x.dataset.int), 250);
  comprobar('«Quitar» lo quita', llamo('mt_integracion_borrar').map(x => x[1].p_id).join() + '|' + heroDe(p), 'g-officernd|Sin conectar');
  comprobar('sin que el foco caiga al principio', p.$('#aj-int').contains(p.w.document.activeElement), true);
  p.st.sin706 = true;
  escribir(p.w, p.$('#int-prog-url'), 'https://hooks.zapier.com/hooks/catch/1/a'); await clic(p, p.$('[data-int="prog-guardar"]'), 150);
  comprobar('si la base aún no lo trae, se entiende y no se pierde lo escrito', p.$('#int-mal').textContent + '|' + p.$('#int-prog-url').value, 'Escríbenos a info@simpliaspain.com y lo miramos.|https://hooks.zapier.com/hooks/catch/1/a');
  p.w.close();
  for (const [k, ev, re] of [['optix', 'lead_con_correo', /is_lead.*notify_user_by_email.*aunque lo dé más tarde/], ['spacebring', 'cliente_cerrado', /Invite Member.*tu propio correo.*filtro/], ['holded', 'cliente_cerrado', /Create Contact.*Create a Contact.*«Cliente»/]]){
    const o = await galeria({});
    await abrir(o, 's-' + k);
    const sinMake = !/Make/.test(o.$('.intg-det').textContent);
    escribir(o.w, o.$('#int-prog-url'), 'https://hooks.zapier.com/hooks/catch/1/a'); await clic(o, o.$('[data-int="prog-guardar"]'), 250);
    const t = o.$('.intg-det').textContent.replace(/\s+/g, ' ');
    comprobar(`${k}: su aviso, sus pasos y Make solo si existe`, llamo('mt_integracion_guardar')[0]?.[1].p_eventos.join() + '|' + re.test(t) + '|' + sinMake + '|' + /undefined|null/.test(t), `${ev}|true|${k !== 'holded'}|false`);
    o.w.close();
  }
});

await seccion('25/12 · Programas que nos avisan a nosotros (Cobot y GoCardless)', async () => {
  const p = await galeria({}), det = () => p.$('.intg-det').textContent.replace(/\s+/g, ' ');
  await abrir(p, 's-cobot');
  p.$('.intg-det [data-int="clave"]').focus(); await clic(p, p.$('.intg-det [data-int="clave"]'), 250);
  comprobar('Cobot pide su propia dirección', JSON.stringify(llamo('mt_integracion_clave')[0]?.[1]), JSON.stringify({ p_slug: 'gratis-es', p_tipo: 'entrada', p_nueva: false, p_programa: 'cobot' }));
  comprobar('y la enseña en su paso', /entrada-cliente\/e{64}$/.test(p.$('#int-prog-dir')?.value || '') + '|' + p.$$('.intg-det .fw-paso').length + '|' + /«Membership Confirmed»/.test(det()) + '|' + /undefined|null/.test(det()), 'true|5|true|false');
  comprobar('falta probarlo', heroDe(p) + '|' + /Aún no ha llegado ningún aviso/.test(det()), 'Falta probarlo|true');
  comprobar('y el foco, en los pasos', p.w.document.activeElement === p.$('.intg-det .fw-paso'), true);
  Object.assign(p.st.progs[0], { recibidos: 3, con_lead: 1, ultimo_ok: ahora() }); await p.ev('intCargar()'); await espera(60);
  comprobar('con avisos, «Conectado»', heroDe(p), 'Conectado');
  await clic(p, p.$('.intg-det [data-int="nueva-clave"]'), 100); p.st.sinRed = true;
  await clic(p, [...p.w.document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Cambiarla'), 250);
  comprobar('al cambiar la dirección, la nueva se ve aunque falle la lectura, y vuelve a «Falta probarlo»', /entrada-cliente\/f{64}$/.test(p.$('#int-prog-dir')?.value || '') + '|' + heroDe(p), 'true|Falta probarlo');
  p.st.sinRed = false; await p.ev('intCargar()'); await espera(60);
  await abrir(p, 'cobros');
  comprobar('«Cuando alguien paga o firma» sigue aparte', heroDe(p) + '|' + /e{64}/.test(p.$('#aj-int').innerHTML), 'Sin conectar|false');
  await abrir(p, 's-gocardless');
  await clic(p, p.$('.intg-det [data-int="clave"]'), 250);
  comprobar('GoCardless: domiciliación activada y buscar al cliente', /«Mandate Activated»/.test(det()) + '|' + /búsqueda «Customer»/.test(det()) + '|' + p.$$('.intg-det .fw-paso').length, 'true|true|5');
  p.w.close();
  const v = await galeria({ puede: false, progs: [{ id: 'k1', tipo: 'entrada', programa: 'cobot', activo: true, eventos: [], recibidos: 5, con_lead: 1, ultimo_ok: ahora() }] });
  comprobar('con avisos llegados: «Conectado»', estDe(v, 's-cobot'), 'Conectado|ok');
  await abrir(v, 's-cobot');
  comprobar('quien solo mira ve cuántos, sin dirección ni botones', /Han llegado 5 avisos, 1 de un lead tuyo/.test(v.$('.intg-det').textContent) + '|' + !!v.$('#int-prog-dir') + '|' + v.$$('.intg-det .fw-acc, .intg-det .int-btns').length, 'true|false|0');
  await abrir(v, 's-optix');
  comprobar('y lo que no está, lo conecta quien administra', /Lo conecta quien administra/.test(v.$('.intg-det').textContent) + '|' + !!v.$('#int-prog-url'), 'true|false');
  v.w.close();
  const m = await galeria({ progs: [{ id: 'g1', tipo: 'webhook', programa: 'holded', activo: true, eventos: ['cliente_cerrado'], url: 'https://hook…', ultimo_error: 'HTTP 410', ultimo_error_en: ahora() }] });
  await abrir(m, 's-holded');
  comprobar('si falla, lo dice con el motivo', heroDe(m) + '|' + /HTTP 410.*sigue encendido/.test(m.$('.intg-det').textContent), 'Falla|true');
  m.w.close();
});

await seccion('25/12 · Meta Ads: «Ver la clave»', async () => {
  const p = await galeria({ meta: { ok: true, modulo: true, puede: true, facebook: true, modo: 'todos', paginas: [], claves: [{ canal_id: 'm1', acaba_en: 'aaaa', se_ve: true, leads: 0 }, { canal_id: 'm2', acaba_en: 'bbbb', se_ve: false, leads: 3, ultimo_lead_en: ahora() }] } });
  await abrir(p, 'e-meta');
  comprobar('solo en la que se puede ver', p.$$('#pme [data-pme="verclave"]').map(x => x.dataset.id).join(), 'm1');
  await clic(p, p.$('#pme [data-pme="verclave"]'), 120);
  comprobar('abre la ventana con la clave, sin «cópiala ahora»', p.$('#pme-clave')?.value + '|' + /por seguridad/.test(p.$('#mbox').textContent), 'otra-vez-m1|false');
  await clic(p, p.$('#mbox .btn[data-pl="cerrar"]'), 60); p.$('#mbox').innerHTML = '';
  p.st.tardaVer = 300; await clic(p, p.$('#pme [data-pme="verclave"]'), 20);
  await clic(p, p.$('nav button[data-v="latido"]'), 500);
  comprobar('si ya se ha ido a otra pantalla, no se abre encima', !!p.$('#pme-clave'), false);
  p.w.close();
});

await seccion('24/12 · Galería: HubSpot y Pipedrive, solo si están abiertos', async () => {
  const p = await galeria({ crmAbierto: true });
  comprobar('abierto: se conecta ahí', estDe(p, 's-hubspot') + ',' + estDe(p, 's-nexudus'), 'Sin conectar|,A petición|');
  await abrir(p, 's-hubspot');
  await clic(p, p.$('#cx-det [data-pl="crmelegir"][data-t="hubspot"]'), 100);
  comprobar('con su ventana', /Conectar HubSpot/.test(p.$('#mbox').textContent), true);
  comprobar('HubSpot: clave de servicio y sus cuatro permisos', /Claves de servicio/.test(p.$('#mbox').textContent) + '|' + (p.$('#mbox').textContent.match(/crm\.objects\.(contacts|deals)\.(read|write)/g) || []).length + '|' + /privadas/.test(p.$('#mbox').textContent), 'true|4|false');
  p.$('#ccr-token').value = 'pat-de-prueba-123456';
  await clic(p, p.$('#mbox [data-pl="crmguardar"]'), 200);
  comprobar('al guardar, la ficha cambia sola', heroDe(p) + '|' + !!p.$('#cx-det [data-pl="crmprobar"]'), 'Sin probar|true');
  await abrir(p, 's-pipedrive');
  comprobar('Pipedrive avisa de que ya hay otro', /van ahora a HubSpot/.test(p.$('#cx-det').textContent), true);
  p.w.close();
});

await seccion('24/12 · Galería: lo que se escribe no se pierde y los fallos se dicen', async () => {
  const c = cliente({ plan: 'a_medida', auto: false }), base = c.rpc; let lento = 0;
  c.rpc = async (fn, a) => { if (lento && fn === 'mt_mis_conexiones') await espera(lento); return base(fn, a); };
  const p = await entrar(c);
  await clic(p, p.$('nav button[data-v="conexiones"]'), 200);
  await clic(p, p.$('nav button[data-v="latido"]'), 80);
  lento = 250;
  await clic(p, p.$('nav button[data-v="conexiones"]'), 60);
  comprobar('al volver sale lo de antes sin esperar', !!p.$('#intg-q'), true);
  await clic(p, p.$('#aj-int [data-k="e-correo"]'), 40);
  escribir(p.w, p.$('#pco-email'), 'hola@centro.es');
  await espera(400);
  comprobar('y si se está escribiendo el correo, no se borra', p.$('#pco-email')?.value, 'hola@centro.es');
  p.w.close();
  const f = cliente({ plan: 'a_medida', auto: false }), bf = f.rpc; let falla = true;
  f.rpc = (fn, a) => fn === 'mt_mis_conexiones' && falla ? { ok: false, error: 'sin_acceso', mensaje: 'Ahora no se puede.' } : bf(fn, a);
  const q = await entrar(f);
  await clic(q, q.$('nav button[data-v="conexiones"]'), 200);
  comprobar('si no carga, lo dice y se puede reintentar', /Ahora no se puede/.test(q.$('#vista').textContent) + '|' + !!q.$('[data-pl="reintentar"]'), 'true|true');
  falla = false; await clic(q, q.$('[data-pl="reintentar"]'), 250);
  comprobar('y al reintentar sale', !!q.$('#intg-q'), true);
  q.w.close();
});

// Dos empresas para quien puede entrar en varias: A (gratis-es) y B (empresa-b), con integraciones distintas
function dosEmpresas(){
  const c = cliente({ plan: 'a_medida', auto: false, operador: true }), base = c.rpc, s = c.s = { en: 'gratis-es', lentoA: 0 };
  c.rpc = async (fn, a) => {
    if (fn === 'mt_ver_como'){ if (a.p_slug) s.en = a.p_slug; return true; }
    if (fn === 'mt_mi_config') return [{ ...base(fn, a)[0], slug: s.en, nombre: s.en === 'gratis-es' ? 'Empresa A' : 'Empresa B' }];
    if (fn === 'mt_integracion_clave') return { ok: true, clave: (a.p_slug === 'gratis-es' ? 'a' : 'b').repeat(48) };
    if (fn !== 'mt_integraciones_leer') return base(fn, a);
    if (a.p_slug !== 'gratis-es') return { puede_editar: true, portales: {}, integraciones: [] };
    if (s.lentoA) await espera(s.lentoA);
    return { puede_editar: true, portales: { idealista: { n: 77, ultimo: ahora() } }, integraciones: [
      { id: 'i2', tipo: 'webhook', nombre: 'Webhook de A', url: 'https://a.es', secreto: 'SECRETO-DE-A', activo: true, eventos: [], ultimo_ok: ahora() }] };
  };
  return c;
}
await seccion('24/12 · Galería: lo de una empresa no se ve en otra', async () => {
  const c = dosEmpresas(), p = await entrar(c);
  await p.ev("opEntrar('gratis-es')"); await espera(200);
  await clic(p, p.$('nav button[data-v="conexiones"]'), 250); await abrir(p, 'calendario');
  await clic(p, p.$('#aj-int [data-int="clave"][data-tipo="ical"]'), 200);
  comprobar('A crea el enlace de su calendario', /a{48}/.test(p.$('#aj-int .int-copia input')?.value || ''), true);
  await p.ev("opEntrar('empresa-b')"); await espera(200);
  await p.ev("plIrConexiones('correo')"); await espera(350); await abrir(p, 'calendario');
  comprobar('en B, entrando por «Conectar mi correo», no está', heroDe(p) + '|' + /a{48}/.test(p.$('#aj-int').innerHTML), 'Sin conectar|false');
  await p.ev("opEntrar('gratis-es')"); await espera(200);
  c.s.lentoA = 700; p.$('nav button[data-v="conexiones"]').click(); await espera(60);
  await p.ev("opEntrar('empresa-b')"); await espera(100);
  await clic(p, p.$('nav button[data-v="conexiones"]'), 1100);
  comprobar('lo de A que llega tarde no entra en B', estDe(p, 'a-webhook') + ',' + estDe(p, 'e-idealista'), 'Sin conectar|,Necesita tu correo|');
  await abrir(p, 'a-webhook');
  comprobar('ni su secreto', p.$('#aj-int').innerHTML.includes('SECRETO-DE-A') + '|' + heroDe(p), 'false|Sin conectar');
  p.w.close();
});

// 24/12 (2.ª revisión): «Conectado» solo cuando ha pasado algo de verdad, y lo que tarda no se pierde ni sale en otra empresa
await seccion('24/12 · Galería: «Conectado» solo si lo está', async () => {
  const conInt = (ints, meta) => { const c = cliente({ plan: 'a_medida', auto: false }), base = c.rpc;
    c.rpc = (fn, a) => fn === 'mt_integraciones_leer' ? { puede_editar: true, portales: {}, integraciones: ints } : fn === 'mt_panel_meta_estado' && meta ? meta : base(fn, a); return c; };
  const ver = async c => { const p = await entrar(c); await clic(p, p.$('nav button[data-v="conexiones"]'), 200); return p; };
  const nuevas = [{ id: 's', tipo: 'slack', activo: true, eventos: [] }, { id: 'i', tipo: 'ical', secreto: 'x', activo: true }, { id: 'e', tipo: 'entrada', secreto: 'y', activo: true }];
  let p = await ver(conInt(nuevas));
  comprobar('recién creados: aviso, calendario y cobros', ['a-slack', 'calendario', 'cobros'].map(k => estDe(p, k)).join(), 'Falta probarlo|,Enlace creado|,Falta probarlo|');
  comprobar('y no cuentan como conectados', p.$$('#intg-cuerpo .intg-t.on').length, 0);
  p.w.close();
  p = await ver(conInt(nuevas.map(i => ({ ...i, ultimo_ok: ahora() }))));
  comprobar('cuando ha pasado algo, sí', ['a-slack', 'cobros'].map(k => estDe(p, k)).join(), 'Conectado|ok,Conectado|ok');
  p.w.close();
  const meta = { ok: true, modulo: true, puede: true, facebook: true, paginas: [], claves: [{ canal_id: 'm', acaba_en: 'mm11', leads: 2, ultimo_lead_en: ahora() }], modo: 'todos' };
  p = await ver(conInt([], meta));
  comprobar('con una clave de Make, Meta Ads sí y la página de Facebook no', estDe(p, 'e-meta') + ',' + estDe(p, 'e-facebook'), 'Conectado|ok,Sin conectar|');
  p.w.close();
  p = await ver(conInt([], { ...meta, modo: 'apagado', paginas: [{ id: 'p1', nombre: 'Mi página', estado: 'ok' }] }));
  comprobar('con los formularios apagados, Meta lo dice', estDe(p, 'e-meta') + ',' + estDe(p, 'e-facebook'), 'Apagado|,Apagado|');
  await abrir(p, 'e-meta');
  comprobar('y dentro también', p.$('#pme .pl-estado')?.textContent + '|' + /no entra nada/.test(p.$('#pme').textContent), 'Apagado|true');
  p.w.close();
  // La lectura del correo falla, pero la de Conexiones sabe que el buzón está mal
  const c = cliente({ plan: 'a_medida', auto: false }), base = c.rpc;
  c.rpc = (fn, a) => { const r = base(fn, a); if (fn === 'mt_mis_conexiones') r.correo = { ...r.correo, conectado: true, estado: 'error', email: 'hola@centro.es' }; return fn === 'mt_panel_correo_estado' ? { ok: false } : r; };
  p = await ver(c);
  comprobar('el buzón que falla no sale «Conectado» aunque su lectura no conteste', estDe(p, 'e-correo'), 'Revisa la conexión|mal');
  p.w.close();
});

await seccion('24/12 · Galería: salir de la ficha o de la empresa mientras se comprueba el correo', async () => {
  const con = async bien => { const c = dosEmpresas(), base = c.rpc; c.conectar = 0;
    c.rpc = async (fn, a) => { if (fn === 'mt_panel_correo_conectar'){ c.conectar++; return { ok: true, buzon: 'bz' }; }
      if (fn === 'mt_panel_correo_estado') return { ok: true, modulo: true, puede: true, buzones: c.buzon && a.p_slug === 'gratis-es' ? [c.buzon] : [] };
      return base(fn, a); };
    const p = await entrar(c, { respuestaChat: async (u, b) => { c.probado = b.slug; await espera(700);
      c.buzon = { id: 'bz', email: 'hola@centro.es', tiene_clave: true, modo: 'observar', estado: bien ? 'ok' : 'error', mensaje: 'x' };
      return bien ? { ok: true } : { ok: false, codigo: 'clave', mensaje: 'La contraseña no es correcta.' }; } });
    await p.ev("opEntrar('gratis-es')"); await espera(200);
    await clic(p, p.$('nav button[data-v="conexiones"]'), 250); await abrir(p, 'e-correo');
    for (const [k, v] of [['email', 'hola@centro.es'], ['clave', 'de-prueba'], ['ih', 'mail.centro.es'], ['sh', 'mail.centro.es']]) escribir(p.w, p.$('#pco-' + k), v);
    await clic(p, p.$('#pco-ok'), 60);
    return [p, c]; };
  let [p, c] = await con(true);
  await clic(p, p.$('#aj-int [data-int="volver"]'), 1100);
  comprobar('vuelve a la lista: la tarjeta y los portales acaban bien', estDe(p, 'e-correo') + ',' + estDe(p, 'e-idealista'), 'Conectado|ok,77 avisos recibidos|ok');
  p.w.close();
  [p, c] = await con(false);
  await clic(p, p.$('#aj-int [data-int="volver"]'), 40); await abrir(p, 'e-correo');
  await clic(p, p.$('#pco-ok'), 30);
  comprobar('si vuelve a entrar y pulsa, se le dice que espere', /Aún estamos comprobando/.test(p.w.document.body.textContent) + '|' + c.conectar, 'true|1');
  await espera(1100);
  comprobar('y si la contraseña era mala, se entera', /La contraseña no es correcta/.test(p.w.document.body.textContent), true);
  // Cambiar la contraseña, en su ventana, y cerrarla antes de que acabe
  await clic(p, p.$('#aj-int [data-int="volver"]'), 40); await abrir(p, 'e-correo');
  p.ev('coAviso(" ")'); await clic(p, p.$('#pco [data-pco="abrir"]'), 60);
  escribir(p.w, p.$('#mbox #pco-clave'), 'otra-de-prueba'); await clic(p, p.$('#mbox #pco-ok'), 60);
  p.ev('cerrar()'); await espera(1100);
  comprobar('si cierra la ventana antes de que acabe, también', c.conectar + '|' + /La contraseña no es correcta/.test([...p.w.document.body.children].filter(x => x.id !== 'modal').map(x => x.textContent).join(' ')), '2|true');
  p.w.close();
  [p, c] = await con(true);
  await p.ev("opEntrar('empresa-b')"); await espera(100);
  await clic(p, p.$('nav button[data-v="conexiones"]'), 150); await abrir(p, 'e-correo');
  escribir(p.w, p.$('#pco-email'), 'otra@b.es');
  await espera(1100);
  comprobar('si cambia de empresa, en la otra no se borra ni se dice nada', p.$('#pco-email')?.value + '|' + /Correo conectado/.test(p.w.document.body.textContent) + '|' + c.probado, 'otra@b.es|false|gratis-es');
  p.w.close();
});

await seccion('24/12 · Galería: la clave de una empresa no se abre en otra y la recién creada no se pierde', async () => {
  const c = dosEmpresas(), base = c.rpc; let falla = false;
  const meta = { ok: true, modulo: true, puede: true, facebook: false, paginas: [], claves: [], modo: 'todos' };
  c.rpc = async (fn, a) => {
    if (fn === 'mt_panel_meta_estado') return meta;
    if (fn === 'mt_panel_meta_clave'){ await espera(400); return { ok: true, clave: 'CLAVE-META-DE-A', url: 'https://x.es/f' }; }
    if (fn === 'mt_panel_formulario_estado' && falla) return { ok: false };
    return base(fn, a); };
  const p = await entrar(c);
  await p.ev("opEntrar('gratis-es')"); await espera(200);
  await clic(p, p.$('nav button[data-v="conexiones"]'), 250); await abrir(p, 'e-meta');
  await clic(p, p.$('#pme [data-pme="clave"]'), 40);
  await p.ev("opEntrar('empresa-b')"); await espera(700);
  comprobar('la clave de Meta de A no se abre en B', /CLAVE-META-DE-A/.test(p.$('#mbox').innerHTML), false);
  await clic(p, p.$('nav button[data-v="conexiones"]'), 250); await abrir(p, 'e-typeform');
  falla = true;
  await clic(p, p.$('#cx-det [data-fw="crear"]'), 250);
  comprobar('si la lectura siguiente falla, la clave nueva sigue ahí', p.$('#fw-clave')?.value + '|' + heroDe(p) + '|' + !!p.$('#cx-det [data-fw="quitar"]'), 'cl-typeform|Falta probarlo|true');
  p.w.close();
});

await seccion('24/12 · Galería: lo que aún revisamos nosotros no sale «Conectado»', async () => {
  const claves = [{ canal_id: 'b', fuente: 'web', via: 'linkedin', acaba_en: '2222', leads: 3, ultimo_lead_en: ahora() }];
  const meta = { ok: true, modulo: true, puede: true, facebook: true, paginas: [{ id: 'p1', nombre: 'Mi página', estado: 'ok' }], claves: [] };
  const p = await galeria({ modoForm: 'pruebas', claves, meta: { ...meta, modo: 'pruebas' } });
  comprobar('en pruebas, aunque hayan entrado leads', ['e-linkedin', 'e-meta', 'e-web'].map(k => estDe(p, k)).join(), 'En pruebas|,En pruebas|,Sin conectar|');
  await abrir(p, 'e-linkedin');
  comprobar('y la ficha dice a quién le llegan', heroDe(p) + '|' + /nos llega a nosotros/.test(p.$('#cx-det').textContent), 'En pruebas|true');
  comprobar('y que no salen en sus leads', /no sale en tus leads/.test(p.$('#cx-det').textContent), true);
  await abrir(p, 'e-typeform'); await clic(p, p.$('#cx-det [data-fw="crear"]'), 200);
  comprobar('y el último paso no promete que salga en el panel', /Aún no sale en tu panel/.test(p.$('#cx-det').textContent) + '|' + /sale en «Formularios»/.test(p.$('#cx-det').textContent), 'true|false');
  p.w.close();
  const a = await galeria({ modoForm: 'apagado', claves });
  await abrir(a, 'e-linkedin');
  comprobar('apagado, también se dice', heroDe(a) + '|' + /no entra nada/.test(a.$('#cx-det').textContent), 'Apagado|true');
  a.w.close();
  const m = await galeria({ meta: { ...meta, modo: 'todos', paginas: [], claves: [{ id: 'k', leads: 0 }] } });
  comprobar('Meta con una clave sin usar: falta probarlo', estDe(m, 'e-meta'), 'Falta probarlo|');
  m.w.close();
});

await seccion('24/12 · Galería: lo que falla o no se puede leer, se dice', async () => {
  const c = cliente({ plan: 'a_medida', auto: false }), base = c.rpc;
  const caidas = ['mt_agenda_config', 'mt_panel_correo_estado', 'mt_panel_meta_estado', 'mt_crm_estado', 'mt_panel_formulario_estado'];
  c.rpc = (fn, a) => caidas.includes(fn) ? { falla: 'timeout' } : base(fn, a);
  const p = await entrar(c); await clic(p, p.$('nav button[data-v="conexiones"]'), 250);
  comprobar('sin respuesta del servidor: «Recarga para verlo», no «Sin conectar»', ['e-agenda', 'e-correo', 'e-meta', 's-hubspot', 'e-web', 'e-idealista'].map(k => estDe(p, k)).join(), Array(6).fill('Recarga para verlo|').join());
  await abrir(p, 'e-agenda');
  comprobar('la agenda no ofrece crearla de nuevo', /No se ha podido cargar/.test(p.$('#cx-det').textContent) + '|' + !!p.$('#cx-det [data-pl="centro"]'), 'true|false');
  p.w.close();
  const cal = await galeria({ centros: [{ clave: 'sol', nombre: 'Sol', activo: true, horario: {}, calendario: { conectado: true, error: 'el enlace ya no existe' } }] });
  comprobar('calendario que no se puede leer', estDe(cal, 'e-agenda'), 'Revisa la conexión|mal');
  await abrir(cal, 'e-agenda');
  comprobar('con el motivo y qué hacer', /el enlace ya no existe/.test(cal.$('#cx-det').textContent) + '|' + /calendario conectado/.test(cal.$('#cx-det').textContent), 'true|false');
  cal.w.close();
  const b = await galeria({ buzones: [{ ...BUZON, estado: 'apagado' }] });
  comprobar('un buzón apagado no está «Conectado»', estDe(b, 'e-correo') + ',' + estDe(b, 'e-idealista'), 'Apagado|,Necesita tu correo|');
  b.w.close();
  const f = cliente({ plan: 'a_medida', auto: false }), bf = f.rpc; let mal = true;
  f.rpc = (fn, a) => fn === 'mt_integraciones_leer' && mal ? { falla: 'timeout' } : bf(fn, a);
  const q = await entrar(f); await clic(q, q.$('nav button[data-v="conexiones"]'), 250);
  comprobar('si no cargan, se puede reintentar', !!q.$('#aj-int [data-pl="reintentar"]'), true);
  mal = false; await clic(q, q.$('#aj-int [data-pl="reintentar"]'), 300);
  comprobar('y salen', !!q.$('#intg-q'), true);
  q.w.close();
  const v = await galeria({ puede: false }); await abrir(v, 'e-whatsapp');
  comprobar('quien solo mira sabe quién pide WhatsApp', /Lo pide quien administra/.test(v.$('#cx-det').textContent), true);
  v.w.close();
});

await seccion('24/12 · Galería: escribir justo después de pulsar otra cosa', async () => {
  const p = await galeria({});
  await abrir(p, 'a-slack');
  await clic(p, p.$('#aj-int [data-int="probar"]'), 60);
  await abrir(p, 'e-correo');
  escribir(p.w, p.$('#pco-email'), 'hola@centro.es');
  await espera(2900);
  comprobar('la comprobación de la prueba de Slack no borra el correo a medias', p.$('#pco-email')?.value, 'hola@centro.es');
  p.w.close();
  const c = cliente({ plan: 'a_medida', auto: false }), base = c.rpc; let lento = 0;
  c.rpc = async (fn, a) => { if (lento && fn === 'mt_mis_conexiones') await espera(lento); return base(fn, a); };
  const q = await entrar(c); await clic(q, q.$('nav button[data-v="conexiones"]'), 200);
  await abrir(q, 'e-whatsapp'); lento = 400;
  await clic(q, q.$('#cx-det [data-pl="pedir"]'), 60);
  await abrir(q, 'e-correo');
  escribir(q.w, q.$('#pco-email'), 'hola@centro.es');
  await espera(700);
  comprobar('ni pedir WhatsApp mientras se carga', q.$('#pco-email')?.value, 'hola@centro.es');
  await clic(q, q.$('#aj-int [data-int="volver"]'), 100);
  comprobar('y WhatsApp queda «Pedido»', estDe(q, 'e-whatsapp'), 'Pedido|pedido');
  comprobar('el recuento de arriba, en singular', q.$('.intg-cab .pl-meta').textContent.startsWith('1 conectada de'), true);
  q.w.close();
});

await seccion('24/12 · Galería: «Tus clientes», una ficha más', async () => {
  const SOC = { autoservicio: true, plan: { codigo: 'a_medida', socios: true }, socios: { total: 86, con_nacimiento: 64 }, cargas: [], centros: [], resultados_a: ['a@x.es'], pack: { contrato_encargo: true } };
  const p = await galeria({ socEstado: SOC });
  comprobar('con cuántos hay, y sin nada encima de la galería', estDe(p, 'e-clientes') + '|' + p.$('#vista').children.length, '86 clientes|ok|2');
  await abrir(p, 'e-clientes');
  comprobar('su Excel y sus ajustes, dentro', !!p.$('#cx-det [data-pl="socios"]') + '|' + !!p.$('#cx-det #pl-socaj'), 'true|true');
  p.$('#pl-socaj [data-soc="felicitaciones"]').checked = true;
  comprobar('lo marcado sin guardar cuenta como «escribiendo»', p.ev('intEscribiendo()'), true);
  await clic(p, p.$('#cx-det [data-pl="sociosaj"]'), 250);
  comprobar('al guardar, sigue en su ficha', llamo('mt_panel_socios_ajustes').length + '|' + p.$('.intg-tit h3')?.textContent, '1|Tus clientes');
  p.w.close();
  const h = await galeria({ socEstado: { ...SOC, fuente: 'hoja' } });
  comprobar('si su lista va por hoja (OficinasYA), no sale', estDe(h, 'e-clientes'), null);
  h.w.close();
});

await seccion('24/12 · Correo en A medida: lo conecta el cliente', async () => {
  const c = cliente({ plan: 'a_medida', auto: false }), p = await entrar(c);
  await clic(p, p.$('nav button[data-v="correo"]'), 250);
  comprobar('sin buzón, la pantalla Correo lo conecta', !!p.$('#vista .cx-solo #pco-form') + '|' + /lo conecta el equipo de Simplia/.test(p.$('#vista').textContent), 'true|false');
  await clic(p, p.$('nav button[data-v="idealista"]'), 250);
  comprobar('y Portales lleva a conectarlo', !!p.$('#vista [data-pl="irconex"][data-c="correo"]'), true);
  await clic(p, p.$('nav button[data-v="ajustes"]'), 150);
  LLAMADAS.length = 0;
  await clic(p, p.$('[data-aj="correo"]'), 500);
  comprobar('Configuración › Correo lo mira una vez, sin bucle', llamo('mt_correo_panel_buzones').length <= 2 && /Aún no has conectado tu correo/.test(p.$('#vista').textContent), true);
  await clic(p, p.$('#vista [data-pl="irconex"][data-c="correo"]'), 250);
  comprobar('y su botón abre la ficha', p.$('nav button.on')?.dataset.v + '|' + p.$('.intg-tit h3')?.textContent, 'conexiones|Correo');
  p.w.close();
});

await seccion('Integraciones: de Configuración a Conexiones (03/12)', async () => {
  const p = await entrar(cliente({ plan: 'centro', estado: 'confirmada' }));
  await clic(p, p.$('nav button[data-v="ajustes"]'), 120);
  comprobar('Configuración ya no tiene «Integraciones»', p.$$('[data-aj]').map(b => b.dataset.aj).includes('integraciones'), false);
  comprobar('15/12: Conexiones ya no está en el menú', p.$('nav button[data-v="conexiones"]').hidden, true);
  comprobar('15/12: en Configuración, Correo y Tus clientes', p.$$('[data-aj]').map(b => b.dataset.aj).filter(k => k.startsWith('cx-')).join(), 'cx-correo,cx-clientes');
  const t = p.$('#vista').textContent;
  // 11c (usuario): lista compacta con lo del plan y nada más; a la derecha, lo que se pulsa
  comprobar('11c: Individual, solo lo de su plan', filasCx(p), 'chat,wa,correo,formularios,agenda,clientes');
  comprobar('11c: ni Slack, ni Meta Ads, ni CRM, ni tu software', /Slack|Meta Ads|CRM|[Ss]oftware|Nexudus/.test(t), false);
  await cx(p, 'formularios');
  comprobar('15/12: Formularios sin conectar: la pantalla enseña cómo conectarlo', p.$('nav button.on')?.dataset.v + '|' + !!p.$('#cx-det .pl-con'), 'formularios|true');
  comprobar('15/12: Individual, sin Meta Ads en Formularios', !!p.$('#pme') + '|' + /Meta Ads/.test(p.$('#cx-det').textContent), 'false|false');
  await cx(p, 'correo');
  comprobar('15/12: Correo, en Configuración, sin ventana', p.$('[data-aj].on')?.dataset.aj + '|' + !!p.$('#cx-det #pco-form #pco-clave') + '|' + (p.$('#modal').style.display !== 'block'), 'cx-correo|true|true');
  comprobar('11c: solo hay un formulario de correo', p.$$('#pco-form').length, 1);
  await clic(p, p.$('nav button[data-v="correo"]'), 150);
  comprobar('11c: y en la pantalla Correo, igual', !!p.$('.cx-solo #pco-form') && !/Ir a Conexiones/.test(p.$('#vista').textContent), true);
  await clic(p, p.$('nav button[data-v="latido"]'), 80);
  await clic(p, p.$('nav button[data-v="ajustes"]'), 120); await clic(p, p.$('[data-aj="general"]'), 80); await clic(p, p.$('nav button[data-v="latido"]'), 80);
  p.ev("AJ_TAB = 'integraciones'");
  await clic(p, p.$('nav button[data-v="ajustes"]'), 120);
  comprobar('un enlace viejo a Integraciones cae en General', p.$('[data-aj].on')?.dataset.aj, 'general');
  p.w.close();
});

/* ---------- 15/12 (parte C, SQL 580): probar desde cada pantalla ---------- */
let COMO_WA = true;
await seccion('Probar desde cada pantalla: correo, WhatsApp y formularios (15d)', async () => {
  const c = cliente({ plan: 'centro', estado: 'confirmada' }), base = c.rpc;
  const fw = { ok: true, puede: true, claves: [{ canal_id: 'k1', fuente: 'web', acaba_en: 'x9', leads: 0 }] };
  c.rpc = (fn, a) => {
    if (fn === 'mt_panel_formulario_estado'){ LLAMADAS.push([fn, a]); return fw; }
    if (fn === 'mt_whatsapp_solicitud'){ LLAMADAS.push([fn, a]); return { ok: true, plan_ok: true, estado: 'borrador', enviada_en: null, datos: {}, faltan: [], puede_cambiar: true }; }
    if (fn === 'mt_panel_formulario_probar'){ LLAMADAS.push([fn, a]); return { ok: true, avisar: true, repetido: false, prueba: fw.modo === 'pruebas' }; }
    return base(fn, a);
  };
  const p = await entrar(c, { respuestaChat: (u, b) => b.prueba ? (/Despacho/.test(b.asunto)
      ? { ok: true, prueba: true, clasificacion: { tipo: 'comercial', subtipo: 'generico', a_persona: true, motivo: '<img src=x onerror=alert(1)>', por: 'ia' }, respuesta: 'Hola <img src=x>', equipo: 'no es lista', faltan: [1, '<b>Precio</b>'] }
      : { ok: true, prueba: true, clasificacion: { tipo: 'no_comercial', subtipo: 'proveedor', a_persona: false, motivo: 'Es una factura de un proveedor.', por: 'ia' }, respuesta: '' })
    : b.canal === 'whatsapp' ? (/img/.test(b.texto) ? { ok: true, texto: '<img src=x onerror=alert(1)>', como_wa: true } : { ok: true, texto: 'Hola, soy *Laura* 👋 [Aquí iría el enlace para reservar la visita]', como_wa: COMO_WA }) : { ok: true, texto: 'Sí.' } });
  // Correo sin conectar: «Pruébalo con un correo»
  await clic(p, p.$('nav button[data-v="correo"]'), 150);
  comprobar('Correo sin conectar: enlace para probarlo con un correo', !!p.$('.cx-solo [data-pc="abrir"]'), true);
  await clic(p, p.$('.cx-solo [data-pc="abrir"]'), 60);
  comprobar('abre la ventana con tres ejemplos', p.$('#modal').style.display + '|' + p.$$('#mbox [data-pc="ejemplo"]').length, 'block|3');
  await clic(p, p.$('#mbox [data-pc="ir"]'), 60);
  comprobar('sin texto no se manda', !!p.$('#mbox .co-alerta') && !FETCH.some(x => x[1]?.prueba), true);
  await clic(p, p.$$('#mbox [data-pc="ejemplo"]')[1], 60);
  await clic(p, p.$('#mbox [data-pc="ir"]'), 200);
  const env = FETCH.find(x => x[1]?.prueba);
  comprobar('manda el correo de prueba con prueba: true', !!env && /mt\/correo\/pegar/.test(env[0]) && env[1].slug === 'gratis-es' && /F-2026-1184/.test(env[1].texto), true);
  comprobar('dice en qué carpeta lo pondría y que no prepara respuesta', /Lo pondría en Proveedores y facturas/.test(p.$('#mbox').textContent) && !!p.$('#mbox .pc-nada'), true);
  comprobar('16/12: y que en el buzón puede salir distinto', /En tu buzón puede salir distinto/.test(p.$('#mbox').textContent), true);
  // 18/12 (SQL 583): «Pegar un correo» dice lo que gasta cada respuesta; A medida (0) no dice nada
  comprobar('18/12: pegar un correo dice que cada respuesta gasta 10 créditos', /3 de 20<\/b> hoy · cada respuesta gasta 10 créditos/.test(String(p.ev('crPegarUso({ cuota: { usados: 3, tope: 20, creditos: 10 } })'))), true);
  comprobar('18/12: con el tope del día lleno no habla de créditos', /créditos/.test(String(p.ev('crPegarUso({ cuota: { usados: 20, tope: 20, creditos: 10 } })'))), false);
  comprobar('18/12: en A medida no habla de créditos', /créditos/.test(String(p.ev('crPegarUso({ cuota: { usados: 3, tope: 20, creditos: 0 } })'))), false);
  // 18/12 (SQL 585): si se corta la conexión, la respuesta se anula y lo dice (o no, si ya se había cobrado a tiempo)
  {
    const p = await entrar(cliente({ estado: 'confirmada' }), { extraJs: 'window.__CO = CO;' });
    const rpc0 = p.w.supabase.rpc, f0 = p.w.fetch, cort = [];
    let resp = { ok: true, gastado: false };
    p.w.supabase.rpc = async (fn, a = {}) => fn === 'mt_correo_pegar_cortado' ? (cort.push(a), { data: resp, error: null }) : rpc0(fn, a);
    p.w.fetch = async (u, o) => { if (/mt\/correo\/pegar/.test(u)) throw new Error('cortado'); return f0(u, o); };
    const pegar = async () => { p.ev("__CO.real = { ...(__CO.real || {}), slug: 'corte-es' }; Object.assign(crPegarEstado(), { texto: 'Hola, quería saber el precio de un despacho para tres personas.', fase: 'escribir', error: '', cuota: { usados: 1, tope: 20, creditos: 10 } })"); await p.ev('crPegarPedir()'); await espera(30); return p.ev("__CO.crPegarPor['corte-es']"); };
    let st = await pegar();
    comprobar('18/12: si se corta, lo anula y dice que no ha gastado nada', cort.map(x => x.p_slug).join() + '|' + st.fase + '|' + st.error, 'corte-es|escribir|Se ha cortado la conexión. No se ha gastado nada. Prueba otra vez.');
    resp = { ok: false, motivo: 'a_tiempo' };
    st = await pegar();
    comprobar('18/12: y si no se ha podido anular, avisa de que puede haber gastado', st.error, 'Se ha cortado la conexión. Si la respuesta llegó a prepararse, ya ha gastado sus créditos. Prueba otra vez.');
    // con un motivo del flujo (p. ej. «Ya se está preparando otra respuesta tuya»), no anula nada
    p.w.fetch = async (u, o) => /mt\/correo\/pegar/.test(u) ? { ok: false, json: async () => ({ error: 'Ya se está preparando otra respuesta tuya. Espera a que termine.' }) } : f0(u, o);
    const n0 = cort.length; st = await pegar();
    comprobar('18/12: con un motivo del flujo no anula nada y enseña el motivo', (cort.length - n0) + '|' + st.error, '0|Ya se está preparando otra respuesta tuya. Espera a que termine.');
    // un 502 sin motivo (Traefik) también se anula
    p.w.fetch = async (u, o) => /mt\/correo\/pegar/.test(u) ? { ok: false, json: async () => { throw new Error('no es JSON'); } } : f0(u, o);
    resp = { ok: true, gastado: false }; st = await pegar();
    comprobar('18/12: un 502 sin motivo también se anula', (cort.length - n0) + '|' + st.error, '1|No se ha podido preparar la respuesta. No se ha gastado nada. Prueba otra vez.');
    p.w.close();
  }
  await clic(p, p.$('#mbox [data-pc="otro"]'), 60);
  comprobar('«Probar otro» vuelve a escribir con el correo de antes', /F-2026-1184/.test(p.$('#pc-texto')?.value || ''), true);
  // revisión 15d: un posible cliente, con su respuesta; nada se cuela como HTML y las listas raras no rompen
  await clic(p, p.$$('#mbox [data-pc="ejemplo"]')[0], 60);
  await clic(p, p.$('#mbox [data-pc="ir"]'), 200);
  comprobar('posible cliente: Nuevos clientes, «Lo revisa una persona» y la respuesta', /Lo pondría en Nuevos clientes/.test(p.$('#mbox').textContent) && !!p.$('#mbox .pc-tag') && !!p.$('#mbox .pc-resp'), true);
  comprobar('sin HTML de fuera y solo los textos de las listas', p.$$('#mbox img').length + '|' + p.$$('#mbox .crp-avisos li').length, '0|1');
  p.ev('cerrar()');
  // WhatsApp: «Pruébalo como en WhatsApp»
  await clic(p, p.$('nav button[data-v="convs"]'), 200);
  const bw = p.$('#vista [data-pw="abrir"]');
  comprobar('WhatsApp: botón para probarlo', !!bw, true);
  if (bw){
    await clic(p, bw, 60);
    comprobar('abre el chat con aspecto de WhatsApp', !!p.$('#mbox .pw-caja #pw-txt'), true);
    p.$('#pw-txt').value = '¿Tenéis despachos?';
    p.$('form[data-pw="enviar"]').dispatchEvent(new p.w.Event('submit', { bubbles: true, cancelable: true })); await espera(200);
    const wa = FETCH.find(x => x[1]?.canal === 'whatsapp');
    comprobar('pide sesión de prueba y manda canal whatsapp', llamo('mt_chat_web_prueba_sesion').length + '|' + (wa?.[1].texto || ''), '1|¿Tenéis despachos?');
    comprobar('la respuesta con su negrita y sus corchetes', p.$$('#mbox .pw-b.a b').map(b => b.textContent).join() + '|' + /\[Aquí iría el enlace/.test(p.$('#mbox').textContent), 'Laura|true');
    comprobar('lo que escribe la persona va como texto', p.$$('#mbox .pw-b.v').map(b => b.innerHTML).join(), '¿Tenéis despachos?');
    // revisión 15d: dos Intro seguidos no abren dos sesiones (cada una gasta créditos) y nada se cuela como HTML
    await clic(p, p.$('#mbox [data-pw="nueva"]'), 60);
    const envia = t => { p.$('#pw-txt').value = t; p.$('form[data-pw="enviar"]').dispatchEvent(new p.w.Event('submit', { bubbles: true, cancelable: true })); };
    envia('<img src=x onerror=alert(1)> *<b>x</b>*'); envia('<img src=x onerror=alert(1)> *<b>x</b>*'); await espera(250);
    comprobar('dos envíos seguidos: una sola sesión nueva', llamo('mt_chat_web_prueba_sesion').length, 2);
    comprobar('ni lo que escribe ni la respuesta meten HTML', p.$$('#mbox img').length + '|' + p.$$('#mbox .pw-b.v b').length, '0|0');
    // 16/12: si no ha podido contestar como en WhatsApp, lo dice
    comprobar('16/12: si ha contestado como en WhatsApp, no avisa', /no ha podido contestar como en WhatsApp/.test(p.w.document.body.textContent), false);
    COMO_WA = false; envia('¿Y para tres?'); await espera(250); COMO_WA = true;
    comprobar('16/12: avisa si ha contestado como la web', /no ha podido contestar como en WhatsApp/.test(p.w.document.body.textContent), true);
    p.ev('cerrar()');
    p.$('#modal').style.display = 'block'; p.$('#mbox').innerHTML = '<div class="pw-caja"></div><div class="cr-pegar pc-ventana"></div>';
    comprobar('al cerrar, una respuesta que llegue tarde ya no pinta', String(p.ev('pwPintar()')), 'false');
    p.ev('cerrar()');
  }
  // Formularios: «Mandar un lead de prueba»
  await cx(p, 'formularios');
  const bf = p.$('[data-fw="probar"]');
  comprobar('Formularios: «Mandar un lead de prueba» en cada clave', !!bf, true);
  if (bf){
    await clic(p, bf, 150);
    comprobar('llama a mt_panel_formulario_probar con su canal', llamo('mt_panel_formulario_probar').map(x => x[1].p_canal).join(), 'k1');
    comprobar('y avisa de que llega a Leads y al equipo', /Ya está en Leads y el aviso le llegará/.test(p.w.document.body.textContent), true);
    fw.modo = 'pruebas'; await clic(p, p.$('[data-fw="probar"]'), 150);
    comprobar('24/12: en pruebas dice que aún no sale en el panel', /De momento nos llega a nosotros; aún no sale en tu panel/.test(p.w.document.body.textContent), true);
    delete fw.modo;
  }
  // 16/12: Pruébalo del chat web, dos Intro seguidos: una sola sesión
  const antes = llamo('mt_chat_web_prueba_sesion').length;
  p.ev("plProbar('¿Precio?'); plProbar('¿Precio?')"); await espera(250);
  comprobar('16/12: Pruébalo con dos Intro seguidos abre una sola sesión', llamo('mt_chat_web_prueba_sesion').length - antes, 1);
  p.w.close();
});

await seccion('Gratis con alta sin confirmar: entra en «Tu asistente» (10b)', async () => {
  const p = await entrar(cliente());
  comprobar('menú del Free: sin Conexiones (usuario, 09/12)', visibles(p), 'chatweb,asistente,plan');
  comprobar('aterriza en Tu asistente', p.$('nav button.on')?.dataset.v, 'asistente');
  comprobar('06w: sin pestañas de pasos', !!p.$('.pl-pasos') || !!p.$('[data-pl="paso"]'), false);
  comprobar('10b: fuera la tarjeta de lo leído y «Volver a leer»', !!p.$('#pl-estweb') + '|' + !!p.$('[data-pl="releer"]') + '|' + /hemos leído|Leída hoy|Ver las páginas/.test(p.$('#vista').textContent), 'false|false|false');
  comprobar('10b: fuera «Dale información», las ideas y los clientes inventados', /Dale información|Ideas para probar|no gastan créditos|clientes inventados/.test(p.$('#vista').textContent), false);
  comprobar('10b: fuera versiones, borrador y «de tu web»', /[Vv]ersiones|sin publicar|Descartar|de tu web/.test(p.$('#vista').textContent), false);
  comprobar('06m: en Free, sin Correo ni Portales en el menú', p.$('nav button[data-v="correo"]').hidden && p.$('nav button[data-v="idealista"]').hidden, true);
  comprobar('no pide nada del borrador ni de las versiones', LLAMADAS.filter(x => /mt_asistente_(estado|publicar|descartar|volver)|simular|por_revisar|fuentes_lista|alta_centros/.test(x[0])).length, 0);
  p.w.close();
});

await seccion('10b (SQL 541): los datos del centro, un texto y un Guardar', async () => {
  const c = cliente();
  const p = await entrar(c);
  const cap = () => p.$('#pl-guarda')?.dataset.e;
  comprobar('el nombre, grande y editable; con su inicial', p.$('.pl-ficha-nombre')?.value + '|' + p.$('.pl-ficha-logo')?.textContent.trim(), 'Centro Gratis|C');
  comprobar('salen los datos que hay, cada uno con su icono', p.$$('.pl-ft label').map(x => x.textContent).join() + '|' + p.$$('.pl-ft .pl-ft-ico svg').length, 'Correo,Horario|2');
  comprobar('los que faltan, como botones; lo que va en el texto, no', p.$$('[data-pl="datover"]').map(x => x.textContent).join(), '+ Teléfono,+ WhatsApp');
  comprobar('todo lo demás, en un solo cuadro de texto', p.$$('#pl-l-texto textarea').length + '|' + p.$('#pl-texto').value.includes('Despacho: 350 € al mes') + '|' + p.$$('.pl-fila').length, '1|true|0');
  comprobar('sin cambios, la cápsula de guardar no sale', cap() + '|' + p.$('#pl-guarda').hasAttribute('inert'), '|true');
  escribir(p.w, p.$('#pl-texto'), p.$('#pl-texto').value + '  \n\n');
  comprobar('añadir solo espacios no cuenta', cap(), '');
  escribir(p.w, p.$('#pl-texto'), p.$('#pl-texto').value + '\nTenemos parking.');
  comprobar('al cambiar el texto, sale con «Guardar»', cap() + '|' + p.$('.pl-guarda-txt').textContent, 'sucio|Cambios sin guardar');
  await clic(p, p.$('[data-pl="datover"][data-c="telefono"]'), 30);
  comprobar('«+ Teléfono» saca el campo y lo deja listo para escribir', p.w.document.activeElement?.id + '|' + p.$$('[data-pl="datover"]').length, 'pl-d-telefono|1');
  escribir(p.w, p.$('#pl-d-telefono'), '+34 960 000 000');
  await clic(p, p.$('nav button[data-v="plan"]'), 60);
  comprobar('al salir sin guardar, pregunta', !!p.w.document.getElementById('crpreg'), true);
  await escape(p);
  comprobar('y con Escape, se queda', p.$('nav button.on')?.dataset.v, 'asistente');
  await clic(p, p.$('#pl-guarda [data-pl="guardar"]'), 150);
  const g = llamo('mt_alta_revision_guardar');
  comprobar('guarda de una vez el texto y el dato, y nada más', g.length + '|' + Object.keys(g[0][1].p).join() + '|' + JSON.stringify(g[0][1].p.datos) + '|' + /Tenemos parking\.$/.test(g[0][1].p.texto), '1|datos,texto|{"telefono":"+34 960 000 000"}|true');
  comprobar('dice «Guardado»', cap() + '|' + p.$('.pl-guarda-txt').textContent, 'hecho|Guardado');
  await espera(2400);
  comprobar('y se va solo', cap(), '');
  await clic(p, p.$('nav button[data-v="plan"]'), 60);
  comprobar('ya guardado, sale sin preguntar', !p.w.document.getElementById('crpreg') && p.$('nav button.on')?.dataset.v, 'plan');
  await clic(p, p.$('nav button[data-v="asistente"]'), 200);
  comprobar('y al volver está lo guardado', p.$('#pl-d-telefono')?.value + '|' + /Tenemos parking/.test(p.$('#pl-texto').value), '+34 960 000 000|true');
  // Deshacer a mano el cambio: no queda nada que guardar
  escribir(p.w, p.$('#pl-d-telefono'), '1'); escribir(p.w, p.$('#pl-d-telefono'), '+34 960 000 000');
  comprobar('volver a dejarlo como estaba quita el aviso', cap(), '');
  // Vaciar el cuadro: vuelve lo de la web
  escribir(p.w, p.$('#pl-texto'), '');
  await clic(p, p.$('#pl-guarda [data-pl="guardar"]'), 150);
  comprobar('vaciarlo y guardar trae otra vez lo de la web, y lo dice', p.$('#pl-texto').value.startsWith('SERVICIOS Y PRECIOS') + '|' + /vuelve a saber lo que leímos en tu web/.test(p.$('#cotoast')?.textContent || ''), 'true|true');
  // Que no dé precios
  const sp = p.$('[data-pl="sinprecios"]'); sp.checked = true; sp.dispatchEvent(new p.w.Event('change', { bubbles: true }));
  await clic(p, p.$('#pl-guarda [data-pl="guardar"]'), 150);
  comprobar('«Que no dé precios» se guarda igual', JSON.stringify(llamo('mt_alta_revision_guardar').pop()[1].p), '{"sin_precios":true}');
  // Un dato mal: se queda sin guardar y lo dice
  escribir(p.w, p.$('#pl-d-email'), 'sin arroba');
  await clic(p, p.$('#pl-guarda [data-pl="guardar"]'), 150);
  comprobar('un dato que no vale: lo dice y sigue pendiente', /El correo no es válido/.test(p.$('#cotoast')?.textContent || '') + '|' + cap() + '|' + p.$('#pl-d-email').value, 'true|sucio|sin arroba');
  escribir(p.w, p.$('#pl-d-email'), 'hola@gratis.es');
  // Ctrl + S
  escribir(p.w, p.$('#pl-d-telefono'), '+34 961 111 111');
  p.w.document.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true })); await espera(150);
  comprobar('Ctrl + S también guarda', llamo('mt_alta_revision_guardar').pop()[1].p.datos?.telefono, '+34 961 111 111');
  // Ponerlo en marcha (casi nunca sale)
  await clic(p, p.$('[data-pl="confirmar"]'), 150); await espera(120);
  comprobar('«Ponerlo en marcha» confirma y abre «Publicar» con la línea', llamo('mt_alta_confirmar').length + '|' + p.$('#vista .crm-cab .pl-estado')?.textContent + '|' + !!p.$('#pl-sec-poner #pl-linea'), '1|En marcha|true');
  p.w.close();
});

await seccion('10b: lo escrito mientras se guarda no se pierde, y si falla sigue ahí', async () => {
  const c = cliente({ estado: 'confirmada' }), base = c.rpc;
  c.rpc = (fn, a) => fn === 'mt_alta_revision_guardar' ? new Promise(r => setTimeout(() => r(base(fn, a)), 200)) : base(fn, a);
  const p = await entrar(c);
  await clic(p, p.$('nav button[data-v="asistente"]'), 150);
  escribir(p.w, p.$('#pl-texto'), 'Uno.');
  await clic(p, p.$('#pl-guarda [data-pl="guardar"]'), 30);
  comprobar('mientras guarda, lo dice', p.$('.pl-guarda-txt').textContent, 'Guardando…');
  escribir(p.w, p.$('#pl-texto'), 'Uno. Dos.');
  await espera(400);
  comprobar('lo de después sigue escrito y pendiente', p.$('#pl-texto').value + '|' + p.$('#pl-guarda').dataset.e, 'Uno. Dos.|sucio');
  await clic(p, p.$('#pl-guarda [data-pl="guardar"]'), 400);
  comprobar('y se guarda a la segunda', llamo('mt_alta_revision_guardar').map(x => x[1].p.texto).join(), 'Uno.,Uno. Dos.');
  p.w.close();
  const q = await entrar(cliente({ estado: 'confirmada', guardaFalla: true }));
  await clic(q, q.$('nav button[data-v="asistente"]'), 150);
  escribir(q.w, q.$('#pl-texto'), 'Nuevo.');
  await clic(q, q.$('#pl-guarda [data-pl="guardar"]'), 150);
  comprobar('si no se puede guardar: lo dice y no se pierde', q.$('#cotoast')?.textContent + '|' + q.$('#pl-texto').value + '|' + q.$('#pl-guarda').dataset.e, 'El texto es demasiado largo.|Nuevo.|sucio');
  q.w.close();
  const r = await entrar(cliente({ estado: 'confirmada', puede: false }));
  await clic(r, r.$('nav button[data-v="asistente"]'), 150);
  comprobar('quien solo mira: lo lee todo, sin poder cambiarlo ni Guardar', r.$('#pl-texto').readOnly + '|' + r.$('.pl-ficha-nombre').readOnly + '|' + r.$('[data-pl="sinprecios"]').disabled + '|' + !!r.$('#pl-guarda') + '|' + r.$$('[data-pl="datover"]').length, 'true|true|true|false|0');
  r.w.close();
});

await seccion('06w (SQL 537): al guardar se enciende solo y la pantalla lo dice', async () => {
  // En el servidor se confirma al final de la transacción del guardado: lo que devuelve el guardado aún dice «revisar»
  // y el siguiente mt_alta_estado ya dice «confirmada».
  const c = cliente(), base = c.rpc;
  let encender = false;
  c.rpc = (fn, a) => {
    if (fn === 'mt_alta_estado' && encender) c.st.estado = 'confirmada';
    const r = base(fn, a);
    if (fn === 'mt_alta_revision_guardar') encender = true;
    return r;
  };
  const p = await entrar(c);
  comprobar('antes: «Sin poner en marcha» y su aviso', p.$('#vista .crm-cab .pl-estado')?.textContent + '|' + /ya se sabe tu web[^]*Ponerlo en marcha[^]*Probarlo/.test(p.$('#pl-marcha')?.textContent || ''), 'Sin poner en marcha|true');
  escribir(p.w, p.$('#pl-texto'), 'Despacho: 350 € al mes');
  await clic(p, p.$('#pl-guarda [data-pl="guardar"]'), 150);
  comprobar('después de guardar vuelve a mirar el estado', llamo('mt_alta_estado').length >= 2, true);
  comprobar('arriba, «En marcha», y sin el aviso', p.$('#vista .crm-cab .pl-estado')?.textContent + '|' + !!p.$('#pl-marcha') + '|' + !!p.$('[data-pl="confirmar"]'), 'En marcha|false|false');
  comprobar('y lo dice', /ya está en marcha/.test(p.$('#cotoast')?.textContent || ''), true);
  p.w.close();
});

await seccion('06w (SQL 537): nada parece obligatorio en «Lo que sabe»', async () => {
  const c = cliente({ texto: '', datos: { nombre_empresa: '', email: '', horario_atencion: '' } }), base = c.rpc;
  c.rpc = (fn, a) => fn === 'mt_alta_confirmar' ? (LLAMADAS.push([fn, a]), { ok: false, error: 'faltan_datos', motivos_no: ['x'] }) : base(fn, a);
  const p = await entrar(c);
  comprobar('sin nada que enseñar: el cuadro vacío dice qué escribir', /Escribe lo que tu asistente tiene que saber/.test(p.$('#pl-texto').placeholder), true);
  comprobar('sin etiquetas «Falta» ni rojo', /\bFalta\b/.test(p.$('#vista').textContent) + '|' + p.$$('#vista input.falta, #vista textarea.falta').length, 'false|0');
  await clic(p, p.$('[data-pl="confirmar"]'), 150);
  comprobar('si no sabe nada, lleva al cuadro y lo dice', (p.w.document.activeElement?.id === 'pl-texto') + '|' + /no sabe nada de tu centro\. Escríbelo en «Lo que sabe»/.test(p.$('#cotoast')?.textContent || ''), 'true|true');
  p.w.close();
});

await seccion('Ajústalo al lado y «Cómo se ve» en Ponlo en tu web (470)', async () => {
  const c = cliente({ estado: 'confirmada' });
  const p = await entrar(c);
  comprobar('confirmada: aterriza en el Latido', p.$('nav button.on')?.dataset.v, 'latido');
  await clic(p, p.$('nav button[data-v="asistente"]'), 120);
  comprobar('10a: la línea no sale hasta pulsar «Publicar»', !!p.$('#pl-linea'), false);
  await abrirPublicar(p);
  comprobar('10a: «Publicar» abre la línea y «Cómo se ve»', p.$$('#vista .pl-sec-t').map(h => h.textContent).join('|') + '|' + !!p.$('#pl-sec-poner #pl-linea'), 'Ponlo en tu web|Cómo se ve|true');
  // 06o: Ajústalo siempre abierto, con un encabezado que dice qué hacer
  comprobar('con Ajústalo al lado, abierto (pantalla ancha)', !!p.$('.pl-rejilla .pl-lado #pl-vista') && p.$('#pl-lado').tagName, 'SECTION');
  comprobar('que dice qué hacer', /Pregúntale lo que te preguntaría un cliente/.test(p.$('#pl-lado-txt').textContent), true);
  comprobar('la vista previa lleva la marca (Gratis)', /Con SimpliaSpain/.test(p.$('#pl-vista').textContent), true);
  comprobar('06l: el nombre del chat es el de la empresa, sin cuadro para cambiarlo', !p.$('#pl-at') && p.$('.pl-vcab b').textContent === 'Centro Gratis', true);
  await clic(p, p.$('.pl-color[data-c="#12B76A"]'), 20);
  comprobar('el color también', p.$('#pl-vista').style.getPropertyValue('--cc'), '#12B76A');
  comprobar('10a: y en la web en pequeño', p.$('#pl-mock').style.getPropertyValue('--cc'), '#12B76A');
  const marcar = (n, v) => { const r = p.$(`input[name="pl-lk-${n}"][value="${v}"]`); r.checked = true; r.dispatchEvent(new p.w.Event('change', { bubbles: true })); };
  marcar('fondo', 'oscuro'); marcar('lado', 'izquierda');
  comprobar('10a: fondo oscuro, en Ajústalo y en la web en pequeño', p.$('#pl-vista').classList.contains('oscuro') + '|' + p.$('#pl-mock').className.trim().replace(/\s+/g, ' '), 'true|pl-mock izq oscuro');
  escribir(p.w, p.$('#pl-boton'), '¿Te <b>ayudo?');
  comprobar('10a: el texto del botón, sin HTML', p.$('#pl-mock .pl-mock-btn span')?.textContent, '¿Te <b>ayudo?');
  p.$('#pl-color-otro').value = '#ffee00'; p.$('#pl-color-otro').dispatchEvent(new p.w.Event('input', { bubbles: true }));
  comprobar('10a: un color propio y claro lleva la letra oscura', p.$('#pl-vista').style.getPropertyValue('--cc') + '|' + p.$('#pl-vista').style.getPropertyValue('--ct') + '|' + p.$('.pl-color-otro').classList.contains('on') + '|' + p.$$('.pl-color.on').length, '#FFEE00|#0A0E1A|true|0');
  await clic(p, p.$('.pl-color[data-c="#12B76A"]'), 20);
  comprobar('06l: sin preguntas sugeridas ni «Prueba con» ni «Trampa» encima', !p.$('.pl-vsug') && !p.$('.pl-ejemplos') && !/Prueba con|trampa/i.test(p.$('#pl-vista').textContent), true);
  comprobar('10b: fuera las ideas para probar', !!p.$('#pl-ideas') || /Ideas para probar/.test(p.$('#vista').textContent), false);
  const planAntes = llamo('mt_mi_plan').length;
  await preguntar(p, '¿Cuánto cuesta un puesto fijo?');
  await espera(40);
  comprobar('15/12: al contestar, los créditos del menú se ponen al día (sin cambiar de pantalla)', llamo('mt_mi_plan').length > planAntes, true);
  comprobar('pide una sesión de prueba', llamo('mt_chat_web_prueba_sesion').length, 1);
  comprobar('pregunta a n8n con esa sesión', FETCH[0]?.[1].sesion === 'p' + 'a'.repeat(64) && FETCH[0]?.[1].clave === 'cw_x' && /chat-web$/.test(FETCH[0]?.[0]), true);
  comprobar('y pinta la respuesta', /desde 350 €/.test(p.$('#pl-vlista').textContent), true);
  comprobar('pide de dónde lo ha sacado (05/12)', FETCH[0]?.[1].fuentes, true);
  comprobar('sin fuente, no pinta «Sacado de»', !!p.$('.pl-fuente'), false);
  comprobar('15/12: debajo, lo que cuesta probar', p.$('#pl-quedan').textContent, 'Cada conversación de prueba gasta 15 créditos.');
  // 475: «Corregir» la respuesta y guardarla como pregunta frecuente
  comprobar('06m: «Bien» y «Está mal» debajo de la respuesta (no de la bienvenida)', p.$$('#pl-vlista [data-pl="respbien"]').length + '|' + p.$('#pl-vlista [data-pl="corregir"]')?.textContent, '1|Está mal');
  comprobar('10a: 6 círculos y «El de tu marca»', p.$$('.pl-color').length + '|' + !!p.$('#pl-color-otro'), '6|true');
  await clic(p, p.$('#pl-vlista [data-pl="corregir"]'), 30);
  comprobar('el cuadro trae la pregunta del visitante', p.$('#pl-cp')?.value, '¿Cuánto cuesta un puesto fijo?');
  comprobar('y lo que contestó', /desde 350 €/.test(p.$('#mbox .pl-cita').textContent) && /desde 350 €/.test(p.$('#pl-cr').value), true);
  escribir(p.w, p.$('#pl-cr'), '');
  await clic(p, p.$('[data-pl="corregirguarda"]'), 30);
  comprobar('sin respuesta no guarda', llamo('mt_conocimiento_corregir').length, 0);
  escribir(p.w, p.$('#pl-cr'), 'Sí, despachos de 2 a 8 personas desde 300 € al mes.');
  await clic(p, p.$('[data-pl="corregirguarda"]'), 80);
  const cg = llamo('mt_conocimiento_corregir').pop();
  comprobar('guarda la pregunta y la respuesta buena', cg?.[1].p.pregunta + '|' + cg?.[1].p.respuesta, '¿Cuánto cuesta un puesto fijo?|Sí, despachos de 2 a 8 personas desde 300 € al mes.');
  comprobar('cierra el cuadro y marca la respuesta como corregida', p.$('#modal').style.display !== 'block' && /Corregida/.test(p.$('#pl-vlista').textContent), true);
  await clic(p, p.$('#pl-vlista [data-pl="repreguntar"]'), 150);
  comprobar('«Volver a preguntar»: prueba nueva con la misma pregunta', llamo('mt_chat_web_prueba_sesion').length === 2 && FETCH.at(-1)?.[1].texto === '¿Cuánto cuesta un puesto fijo?'
    && p.w.document.querySelectorAll('#pl-vlista .pl-b.v').length === 1, true);
  await clic(p, p.$('#pl-vlista [data-pl="respbien"]'), 30);
  comprobar('«Bien» la deja marcada', /✓ Bien/.test(p.$('#pl-vlista').textContent) && !p.$('#pl-vlista [data-pl="respbien"]'), true);
  comprobar('10b: la misma cápsula guarda el aspecto', p.$('#pl-guarda').dataset.e + '|' + !!p.$('[data-pl="aspguarda"]'), 'sucio|false');
  await clic(p, p.$('#pl-guarda [data-pl="guardar"]'), 150);
  const g = llamo('mt_chat_web_aspecto_guardar').pop();
  comprobar('10a: guarda el aspecto (el nombre y el saludo los fija el SQL 505)', JSON.stringify(g?.[1].p), JSON.stringify({ color: '#12B76A', fondo: 'oscuro', lado: 'izquierda', boton: '¿Te <b>ayudo?' }));
  comprobar('y sin tocar el trato no lo guarda', llamo('mt_asistente_como_habla_guardar').length, 0);
  p.w.close();
});

await seccion('11a: la conversación de Ajústalo no se pierde al cerrar la pestaña', async () => {
  const abrir = async guardado => { const p = await entrar(cliente({ estado: 'confirmada' }), guardado ? { extraJs: `;localStorage.setItem(${JSON.stringify(guardado[0])}, ${JSON.stringify(guardado[1])});` } : {});
    await abrirPublicar(p); return p; };
  const claveDe = p => Object.keys(p.w.localStorage).find(k => k.startsWith('simplia:prueba:'));
  const p = await abrir();
  comprobar('sin preguntar nada no guarda', claveDe(p), undefined);
  await preguntar(p, '¿Cuánto cuesta un despacho?'); await clic(p, p.$('#pl-vlista [data-pl="respbien"]'), 30);
  const k = claveDe(p), v = p.w.localStorage.getItem(k); p.w.close();
  const q = await abrir([k, v]);
  comprobar('al volver, la pregunta, la respuesta y el «Bien»', q.$$('#pl-vlista .pl-b').length + '|' + /desde 350 €/.test(q.$('#pl-vlista').textContent) + '|' + /✓ Bien/.test(q.$('#pl-vlista').textContent), '3|true|true');
  await preguntar(q, '¿Y una sala?');
  comprobar('sigue con la misma sesión: el asistente se acuerda', llamo('mt_chat_web_prueba_sesion').length + '|' + FETCH.at(-1)?.[1].sesion, '0|' + JSON.parse(v).sesion);
  await clic(q, q.$('[data-pl="nuevaprueba"]'), 30);
  comprobar('«Empezar de nuevo» la borra', claveDe(q), undefined); q.w.close();
  const r = await abrir([k, JSON.stringify({ ...JSON.parse(v), desde: Date.now() - 12 * 3600e3 })]);
  comprobar('a las 12 horas, desde cero', r.$$('#pl-vlista .pl-b').length + '|' + claveDe(r), '1|undefined'); r.w.close();
  const s = await abrir([k.replace(/[^:]+$/, 'otra'), v]);
  comprobar('la de otra empresa no sale', s.$$('#pl-vlista .pl-b').length, 1); s.w.close();
  const m = await abrir([k, JSON.stringify({ ...JSON.parse(v), msgs: [{ r: 'v', t: 'hola' }, { r: 'a"><img src=x>', t: '<b>x</b>' }, null] })]);
  comprobar('lo guardado que no cuadra no se pinta', m.$$('#pl-vlista .pl-b').length + '|' + !!m.$('#pl-vlista img'), '1|false'); m.w.close();
});

await seccion('Ajústalo: «Sacado de» bajo la respuesta (05/12, Chatbase)', async () => {
  const p = await entrar(cliente({ estado: 'confirmada' }), { respuestaChat: { ok: true, texto: 'El puesto fijo cuesta 200 €.',
    fuentes: [{ de: 'Servicios y precios', detalle: 'Puesto fijo' }, { de: 'Datos del centro', detalle: '' }, { de: '<b>x</b>', detalle: '<i>' }] } });
  await abrirPublicar(p);
  await preguntar(p, '¿Cuánto cuesta un puesto fijo?');
  const fu = p.$('.pl-fuente');
  comprobar('línea pequeña bajo la burbuja', fu?.previousElementSibling?.classList.contains('a'), true);
  comprobar('con la parte y el dato', fu?.textContent, 'Sacado de: Servicios y precios · Puesto fijo, Datos del centro, <b>x</b> · <i>');
  comprobar('sin HTML de fuera', !!fu?.querySelector('i'), false);
  p.w.close();
});

await seccion('Ponlo en tu web: enlace de vista previa (05/12, SQL 485)', async () => {
  const c = cliente({ estado: 'confirmada' });
  const p = await entrar(c);
  p.w.confirm = () => true;
  let copiado = ''; Object.defineProperty(p.w.navigator, 'clipboard', { value: { writeText: async x => { copiado = x; } }, configurable: true });
  await clic(p, p.$('nav button[data-v="asistente"]'), 80);
  await espera(120);
  await abrirPublicar(p);
  comprobar('lee el estado del enlace', llamo('mt_chat_web_vista_estado').length >= 1, true);
  comprobar('explica que cuenta como prueba', /Cuenta como prueba: entra en las 20 pruebas al día y no gasta/.test(p.$('#pl-vprev').textContent), true);
  comprobar('sin enlace: ni Abrir ni Desactivar', !!p.$('#pl-vprev a') || !!p.$('[data-pl="vistacambiar"]'), false);
  await clic(p, p.$('[data-pl="vistacopiar"]'), 80);
  comprobar('al copiar, lo crea', llamo('mt_chat_web_vista_cambiar').pop()?.[1].p_accion, 'crear');
  comprobar('y copia la página de staging con el enlace', copiado, 'https://panel.simpliaspain.com/staging/vista/#v' + '71'.padStart(48, '0'));
  comprobar('ya sale Abrir', p.$('#pl-vprev a')?.getAttribute('href'), copiado);
  await clic(p, p.$('[data-pl="vistacambiar"][data-c="regenerar"]'), 80);
  comprobar('cambiar el enlace: otro', p.$('#pl-vprev a')?.getAttribute('href') !== copiado && /vista\/#v\d{48}$/.test(p.$('#pl-vprev a')?.getAttribute('href')), true);
  await clic(p, p.$('[data-pl="vistacambiar"][data-c="apagar"]'), 80);
  comprobar('desactivar: sin enlace', !!p.$('#pl-vprev a'), false);
  p.w.close();
  const q = await entrar(cliente({ estado: 'confirmada', puede: false }));
  await clic(q, q.$('nav button[data-v="asistente"]'), 80);
  await espera(120); await abrirPublicar(q);
  comprobar('quien solo mira y no hay enlace: botón apagado y a quién pedírselo', q.$('[data-pl="vistacopiar"]')?.disabled && /Pide a quien administra/.test(q.$('#pl-vprev').textContent), true);
  q.w.close();
});

await seccion('4. Ponlo en tu web', async () => {
  const c = cliente({ estado: 'confirmada', detectado: { origen: 'https://www.gratis.es', visto_en: ahora() } });
  const p = await entrar(c);
  await clic(p, p.$('nav button[data-v="asistente"]'), 80);
  await espera(120);
  await abrirPublicar(p);
  comprobar('la línea para pegar', /data-clave="cw_x"/.test(p.$('#pl-linea').textContent), true);
  comprobar('explica que es un script que se pega', /pequeño código \(un script\)/.test(p.$('#vista').textContent), true);
  comprobar('detectado en su web', /Detectado en www\.gratis\.es/.test(p.$('#pl-detectado').textContent), true);
  comprobar('11c: «Enviar script» (correo)', /^mailto:\?subject=/.test(p.$('a[href^="mailto:"]').getAttribute('href')) + '|' + p.$('a[href^="mailto:"]').textContent, 'true|Enviar script');
  await clic(p, p.$('[data-pl="guia"][data-g="wix"]'), 30);
  comprobar('guía de Wix', /Código personalizado/.test(p.$('.pl-guia').textContent) + '|' + p.$('#pl-comopegar').open, 'true|true');
  await volverAsistente(p);
  comprobar('10a: y se vuelve a «Tu asistente»', p.$('.crm-cab h2').textContent + '|' + !!p.$('#pl-l-texto') + '|' + !!p.$('#pl-linea'), 'Tu asistente|true|false');
  p.w.close();
});

await seccion('Chat web: la lista y una conversación', async () => {
  const p = await entrar(cliente({ estado: 'confirmada' }));
  await clic(p, p.$('nav button[data-v="chatweb"]'), 100);
  comprobar('sale la conversación', /Ana Ruiz/.test(p.$('.pl-clista').textContent), true);
  await clic(p, p.$('.pl-cit'), 120);
  comprobar('se abre con sus mensajes', /Desde 350 € al mes/.test(p.$('.pl-cdet').textContent), true);
  comprobar('«Corregir» en la respuesta del asistente (475)', p.w.document.querySelectorAll('.pl-cdet [data-pl="corregir"]').length, 1);
  await clic(p, p.$('.pl-cdet [data-pl="corregir"]'), 30);
  comprobar('con la pregunta de esa conversación', p.$('#pl-cp')?.value, '¿Precio del despacho?');
  escribir(p.w, p.$('#pl-cr'), 'Desde 320 € al mes, IVA aparte.');
  await clic(p, p.$('[data-pl="corregirguarda"]'), 200);
  comprobar('se guarda y la respuesta sale como corregida', llamo('mt_conocimiento_corregir').pop()?.[1].p.respuesta === 'Desde 320 € al mes, IVA aparte.'
    && /Corregida/.test(p.$('.pl-cdet').textContent), true);
  await clic(p, p.$('.pl-cdet [data-pl="versabe"]'), 200);
  comprobar('«Ver en Lo que sabe» lleva a Lo que sabe', p.$('nav button.on')?.dataset.v + '|' + !!p.$('#pl-l-texto'), 'asistente|true');
  p.w.close();
});

await seccion('Conexiones (Equipo): lo suyo, también portales, Meta Ads y CRM (11c)', async () => {
  const p = await entrar(cliente({ plan: 'red', estado: 'confirmada' }));
  comprobar('Portales en el menú; Tu equipo ya no (15/12: va en Configuración)', !p.$('nav button[data-v="idealista"]').hidden && !p.$('nav button[data-v="equipo"]'), true);
  await cx(p, 'portales');
  comprobar('sus filas', filasCx(p), 'chat,wa,correo,formularios,meta,portales,agenda,clientes,crm');
  comprobar('los portales, dentro', p.$$('#cx-det .int-tj-tx b').map(x => x.textContent).join(), 'Idealista,Fotocasa,Habitaclia,pisos.com,Milanuncios,workin.space');
  comprobar('15/12: los portales, en su pantalla', p.$('nav button.on')?.dataset.v, 'idealista');
  comprobar('24/12: entran por el correo, y se dice', p.ev("cxFilas().find(f => f.id === 'portales').est") + '|' + p.$$('#cx-det .int-tj .intg-est').every(x => x.textContent === 'Necesita tu correo'), 'Necesita tu correo|true');
  await clic(p, p.$('#cx-det [data-pl="irconex"][data-c="correo"]'), 250);
  comprobar('24/12: el botón lleva a conectarlo', p.$('[data-aj].on')?.dataset.aj + '|' + !!p.$('#pco-form'), 'cx-correo|true');
  p.w.close();
  // Con el correo conectado, Portales enseña los mensajes (antes se quedaba siempre en «conectar»)
  const q = await entrar(cliente({ plan: 'red', estado: 'confirmada', buzones: [BUZON], portales: { idealista: { n: 2, ultimo: ahora() } } }));
  await clic(q, q.$('nav button[data-v="idealista"]'), 250);
  comprobar('24/12: con el correo conectado, la pantalla de los mensajes', !!q.$('#cx-det') + '|' + q.ev("cxFilas().find(f => f.id === 'portales').est"), 'false|2 avisos');
  q.w.close();
});

await seccion('11c · el menú: «Canales» y solo lo del plan', async () => {
  const p = await entrar(cliente({ plan: 'centro', estado: 'confirmada' }));
  const grupos = p.$$('nav .navg').map(x => x.textContent);
  comprobar('el grupo se llama «Canales»', grupos.includes('Canales') + '|' + grupos.includes('Conversaciones'), 'true|false');
  comprobar('Individual: sin Tu equipo ni Portales', !p.$('nav button[data-v="equipo"]') && p.$('nav button[data-v="idealista"]').hidden, true);
  comprobar('y con lo suyo', ['convs', 'chatweb', 'correo', 'formularios', 'embudo', 'agenda', 'asistente', 'plan', 'ajustes'].every(v => !p.$(`nav button[data-v="${v}"]`).hidden), true);
  comprobar('15/12: sin Conexiones', p.$('nav button[data-v="conexiones"]').hidden, true);
  p.w.close();
  const o = await entrar(cliente({ plan: 'a_medida', auto: false }));
  comprobar('las empresas de siempre, con Portales', o.$('nav button[data-v="idealista"]').hidden, false);
  o.w.close();
});

await seccion('Conexiones (Centro): pedir WhatsApp y montar la agenda', async () => {
  const c = cliente({ plan: 'centro', estado: 'confirmada' });
  const p = await entrar(c);
  await cx(p, 'wa');
  comprobar('15/12: WhatsApp sin conectar: su pantalla enseña cómo pedirlo', p.$('nav button.on')?.dataset.v + '|' + !!p.$('#cx-det'), 'convs|true');
  await clic(p, p.$('[data-pl="pedir"][data-q="whatsapp"]'), 150);
  comprobar('pide WhatsApp', llamo('mt_conexion_pedir').pop()?.[1].p_que, 'whatsapp');
  comprobar('y lo enseña pedido', /Lo pediste el/.test(p.$('#vista').textContent), true);
  await cx(p, 'agenda');
  comprobar('15/12: la agenda, en su pantalla, y antes pregunta por el calendario', p.$('nav button.on')?.dataset.v + '|' + /Ya usas un calendario/.test(p.$('#cx-det').textContent), 'agenda|true');
  await clic(p, p.$('[data-pl="centro"][data-modo="ical"]'), 60);
  comprobar('«Sí»: lo primero, la dirección del calendario, con dónde encontrarla', p.$('.pl-modal').dataset.modo + '|' + p.$('.pl-modal > *').className + '|' + !!p.$('.pl-icalguia[open]'), 'ical|pl-solo-ical|true');
  comprobar('15/12: con calendario no se piden horas (no se pisan)', p.w.getComputedStyle(p.$('.pl-solo-horas')).display, 'none');
  comprobar('15/12: el horario de tu equipo, en la tarjeta de la agenda', !!p.$('#cx-det .ag-eq [data-pl="eqhor"]'), true);
  p.ev('cerrar()');
  await clic(p, p.$('#cx-det [data-pl="eqhor"]'), 40);
  comprobar('«Cambiar» abre el horario de tu equipo (L-V, 9 a 19)', p.$$('#pl-eqdias button[aria-pressed="true"]').map(x => x.dataset.d).join() + '|' + p.$('#pl-eqi').value + '-' + p.$('#pl-eqf').value, '1,2,3,4,5|9-19');
  await clic(p, p.$('#pl-eqdias [data-d="6"]'), 10); escribir(p.w, p.$('#pl-eqi'), '');
  await clic(p, p.$('[data-pl="eqhorguarda"]'), 60);
  comprobar('sin hora de inicio no guarda', llamo('mt_guardar_ajustes').length + '|' + /empieza tu equipo/.test(p.$('#cotoast')?.textContent || ''), '0|true');
  escribir(p.w, p.$('#pl-eqi'), '8');
  await clic(p, p.$('[data-pl="eqhorguarda"]'), 120);
  comprobar('guarda el horario de tu equipo (con el sábado)', JSON.stringify(llamo('mt_guardar_ajustes').pop()?.[1].p_ajustes), JSON.stringify({ horario: { inicio: 8, fin: 19, dias: [1, 2, 3, 4, 5, 6] } }));
  comprobar('y el panel no toca los centros (lo hace la base, SQL 576)', llamo('mt_agenda_centro_guardar').length, 0);
  await clic(p, p.$('[data-pl="centro"][data-modo="ical"]'), 60);
  escribir(p.w, p.$('#pl-cn'), 'Sede Norte');
  await clic(p, p.$('[data-pl="centroguarda"]'), 80);
  comprobar('sin la dirección no guarda y la pide', llamo('mt_agenda_centro_guardar').length + '|' + /Pega la dirección/.test(p.$('#cotoast')?.textContent || ''), '0|true');
  p.ev('cerrar()');
  await clic(p, p.$('[data-pl="centro"][data-modo="horas"]'), 60);
  comprobar('15/12: sin calendario, las horas empiezan con el horario de tu equipo (el recién guardado: 8 a 19, con sábado)', p.$('#pl-h1').value + '|' + p.$('#pl-h6').value + '|' + p.$('#pl-h7').value, '08:00-19:00|08:00-19:00|');
  await clic(p, p.$('[data-pl="cmodo"][data-m="ical"]'), 20);
  comprobar('15/12: y se puede cambiar a calendario en la misma ventana', p.$('.pl-modal').dataset.modo + '|' + p.$('#mbox .cab h3').textContent, 'ical|Conecta tu calendario');
  await clic(p, p.$('.pl-solo-ical [data-pl="cmodo"][data-m="horas"]'), 20);
  await clic(p, p.$('[data-pl="hpres"][data-h="09:00-14:00, 16:00-19:00"]'), 20);
  comprobar('«Jornada partida» rellena de lunes a viernes', p.$('#pl-h3').value + '|' + p.$('#pl-h6').value, '09:00-14:00, 16:00-19:00|');
  escribir(p.w, p.$('#pl-cn'), 'Sede Málaga');
  escribir(p.w, p.$('#pl-h1'), '9-14, 16:30-19');
  await clic(p, p.$('[data-pl="hcopiar"]'), 20);
  comprobar('«Copiar el lunes» lo copia de martes a viernes', p.$('#pl-h4').value, '9-14, 16:30-19');
  escribir(p.w, p.$('#pl-h5'), '');
  await clic(p, p.$('[data-pl="centroguarda"]'), 150);
  const g = llamo('mt_agenda_centro_guardar').pop()?.[1].p_datos;
  comprobar('clave sacada del nombre', g?.clave, 'sede-malaga');
  comprobar('horario del lunes leído', JSON.stringify(g?.horario?.['1']), JSON.stringify([['09:00', '14:00'], ['16:30', '19:00']]));
  comprobar('viernes vacío = cerrado', JSON.stringify(g?.horario?.['5']), '[]');
  await clic(p, p.$('[data-pl="agenda"]'), 150);
  comprobar('enciende la agenda', llamo('mt_agenda_encender').pop()?.[1].p_encender, true);
  p.w.close();
});

await seccion('Conexiones: socios con Excel (fase 8)', async () => {
  const g = await entrar(cliente({ estado: 'confirmada' }));
  comprobar('Gratis: sin tarjeta de socios', !!g.$('[data-pl="socios"]'), false);
  g.w.close();
  const c = cliente({ plan: 'centro', estado: 'confirmada' });
  const p = await entrar(c);
  await cx(p, 'clientes');
  comprobar('15/12: Tus clientes, en Configuración', p.$('[data-aj].on')?.dataset.aj, 'cx-clientes');
  comprobar('Centro: tarjeta de socios con «Subir Excel»', !!p.$('[data-pl="socios"]'), true);
  comprobar('se llama «Tus clientes», nunca socios', /Tus clientes/.test(p.$('#vista').textContent) && !/socio/i.test(p.$('#vista').textContent), true);
  comprobar('y la plantilla para descargar', p.$('a[download="plantilla-clientes.xlsx"]')?.getAttribute('href'), '/plantillas/clientes.xlsx');
  const b = fs.readFileSync('pruebas/socios-prueba.xlsx');
  const archivo = { name: 'mis socios.xlsx', size: b.length, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) };
  await p.ev('plSociosElegido')({ files: [archivo], value: 'x' }); await espera(80);
  const v = llamo('mt_panel_socios_importar').pop()?.[1];
  comprobar('primero solo revisa', v?.p_cargar, false);
  comprobar('sin reemplazar', v?.p_reemplazar, false);
  comprobar('filas del Excel (la vacía se queda)', v?.p_filas.length, 4);
  comprobar('fecha de Excel como número de serie', v?.p_filas[0]['Fecha de nacimiento'], '33010');
  comprobar('casilla Verdadero = Sí', v?.p_filas[3]['Acepta mensajes'], 'Sí');
  comprobar('tildes en las cabeceras', v?.p_filas[3]['Teléfono'], '+34 600 000 001');
  comprobar('resumen: 2 entran', /2 clientes se pueden cargar: 2 nuevos\./.test(p.$('#mbox').textContent), true);
  comprobar('la fila mala con su número de Excel', /Fila 3/.test(p.$('#mbox').textContent), true);
  await clic(p, p.$('[data-pl="socioscarga"]'), 150);
  const k = llamo('mt_panel_socios_importar').pop()?.[1];
  comprobar('al confirmar, carga', k?.p_cargar, true);
  comprobar('con el nombre del archivo', k?.p_archivo, 'mis socios.xlsx');
  comprobar('y la tarjeta cuenta los clientes', /2 clientes/.test(p.$('#vista').textContent), true);
  await p.ev('plSociosElegido')({ files: [{ name: 'lista.csv', size: 10, arrayBuffer: async () => new ArrayBuffer(10) }], value: 'x' });
  comprobar('un .csv no se manda', llamo('mt_panel_socios_importar').length, 2);
  p.w.close();
});

await seccion('Conexiones: «Tus clientes», cumpleaños y reseñas los enciende el centro (SQL 430)', async () => {
  const disp = { socios: ['centro', 'red', 'a_medida'] };
  const base = (cambios = {}) => ({ autoservicio: true, empresa: 'Centro Gratis', plan: { codigo: 'centro', socios: true, disponible_en: disp },
    pack: { contratado: false, contrato_encargo: '2026-12-01', socios_informados: null },
    felicitaciones: { activo: false, whatsapp: { activo: false, plantilla: null, aprobada: null, canal: false } }, resenas: { activo: false },
    resultados_a: ['dueno@gratis.es'], centros: [], socios: { total: 3, con_nacimiento: 2, whatsapp_posibles: 1 }, cargas: [], ...cambios });
  const ir = async (c) => { const p = await entrar(c); await cx(p, 'clientes', 200); return p; };
  // 11c: lo que no va en el plan no sale
  let p = await ir(cliente({ estado: 'confirmada', socEstado: { autoservicio: false, plan: { codigo: 'gratis', socios: false, disponible_en: disp }, socios: { total: 0 }, cargas: [] } }));
  comprobar('Free: sin «Tus clientes»', /Tus clientes/.test(p.$('#vista').textContent), false);
  let t;
  p.w.close();
  // Individual con el autoservicio cerrado: lo ve, no lo toca
  p = await ir(cliente({ plan: 'centro', estado: 'confirmada', socEstado: base({ autoservicio: false }) }));
  t = p.$('#pl-socaj')?.textContent || '';
  comprobar('autoservicio cerrado: «lo encendemos nosotros» y nada se puede tocar', /lo encendemos nosotros/.test(t) && p.$$('#pl-socaj input:not([disabled])').length === 0 && !p.$('[data-pl="sociosaj"]'), true);
  p.w.close();
  // Individual con el autoservicio abierto: WhatsApp dice qué falta; reseñas piden enlace e «informados»
  p = await ir(cliente({ plan: 'centro', estado: 'confirmada', socEstado: base() }));
  t = p.$('#pl-socaj')?.textContent || '';
  comprobar('WhatsApp sin canal ni plantilla: dice las dos cosas y que va por correo', !p.$('[data-soc="whatsapp"]') && /conectar tu WhatsApp/.test(t) && /Meta apruebe/.test(t) && /les llega por correo/.test(t), true);
  comprobar('cuántos tienen fecha de nacimiento', t.includes('(2 de 3)'), true);
  comprobar('nunca «socios» en la tarjeta', /socio/i.test(t), false);
  p.$('[data-soc="felicitaciones"]').checked = true; p.$('[data-soc="resenas"]').checked = true;
  await clic(p, p.$('[data-pl="sociosaj"]'), 120);
  comprobar('reseñas sin «He informado…»: lo pide y no llama', llamo('mt_panel_socios_ajustes').length === 0 && /He informado a mis clientes/.test(p.$('#cotoast')?.textContent || ''), true);
  p.$('[data-soc="informados"]').checked = true; p.$('#pl-socr-0').value = 'https://g.page/r/ABC/review';
  await clic(p, p.$('[data-pl="sociosaj"]'), 150);
  const aj = llamo('mt_panel_socios_ajustes').pop()?.[1]?.p_ajustes;
  comprobar('guarda todo junto: cumpleaños, reseñas, informados y el centro con su enlace', JSON.stringify(aj),
    JSON.stringify({ felicitaciones: 'Sí', resenas: 'Sí', confirma_informados: 'Sí', centros: [{ nombre: 'Centro Gratis', google_resena_url: 'https://g.page/r/ABC/review' }] }));
  comprobar('y dice «Guardado.»', /Guardado/.test(p.$('#cotoast')?.textContent || ''), true);
  p.w.close();
  // Con canal y plantilla aprobada: casilla de WhatsApp y aviso del coste
  p = await ir(cliente({ plan: 'centro', estado: 'confirmada', socEstado: base({ felicitaciones: { activo: true, whatsapp: { activo: false, plantilla: 'felicitacion_cumple_socio', aprobada: '2026-12-01', canal: true } },
    centros: [{ slug: 'norte', nombre: 'Norte', google_resena_url: 'https://g.page/r/N/review', activo: true }] }),
    socRespuesta: { ok: false, error: 'ajustes_no_validos', errores: [{ campo: 'whatsapp', problema: 'Falta que Meta apruebe el mensaje de cumpleaños.' }] } }));
  t = p.$('#pl-socaj')?.textContent || '';
  comprobar('con canal y plantilla: «También por WhatsApp» y que lo cobra Meta', !!p.$('[data-soc="whatsapp"]') && /Meta cobra cada mensaje/.test(t) && t.includes('1 cliente)'), true);
  p.$('[data-soc="whatsapp"]').checked = true; p.$('#pl-socpara').value = 'a@x.es, B@x.es';
  await clic(p, p.$('[data-pl="sociosaj"]'), 150);
  comprobar('solo manda lo que cambia', JSON.stringify(llamo('mt_panel_socios_ajustes').pop()?.[1]?.p_ajustes), JSON.stringify({ whatsapp: 'Sí', resultados_a: ['a@x.es', 'b@x.es'] }));
  comprobar('si el servidor dice que falta algo, lo enseña', /Meta apruebe/.test(p.$('#cotoast')?.textContent || ''), true);
  p.w.close();
});

await seccion('Plan y uso (Gratis, cobros apagados): plaza de lanzamiento', async () => {
  const p = await entrar(cliente({ estado: 'confirmada' }));
  await clic(p, p.$('nav button[data-v="plan"]'), 120);
  const t = p.$('#vista').textContent;
  comprobar('06t: lo que queda, en la tarjeta de tu plan', /Te quedan 9 de 50 conversaciones/.test(p.$('.pl-pcard.on .pl-puso')?.textContent || ''), true);
  comprobar('06t: sin el recuadro «Tu plan» de arriba', !!p.$('.pl-tuplan'), false);
  comprobar('Centro y Red, «Lanzamiento, sin cobro»', (t.match(/Lanzamiento, sin cobro/g) || []).length, 2);
  comprobar('06t: sin las plazas de lanzamiento', /plazas/i.test(t), false);
  comprobar('10d: el contrato, solo un enlace pequeño debajo', p.$('#pl-pie')?.textContent + '|' + p.$('#pl-pie [data-pl="contratopdf"]')?.tagName, 'Precios sin IVA. Contrato|BUTTON');
  comprobar('10d: sin «Ver guía» ni nada más debajo', p.$$('.pl-verguia, .pl-contrato, .pl-garantias, .pl-cnota').length, 0);
  foto(p, 'plan-free');
  comprobar('A medida sin precio', !/290/.test(t), true);
  const nombres = p.$$('.pl-pcard h3').map(h => h.textContent).join(',');
  comprobar('nombres de cara al cliente', nombres, 'Free,Individual,Equipo,A medida');
  comprobar('tu plan: Free', p.$('.pl-pcard.on h3').textContent, 'Free');
  const tarjeta = n => p.$$('.pl-pcard').find(x => x.querySelector('h3').textContent === n)?.textContent || '';
  comprobar('Free: solo un chat para tu web', /Solo un chat para tu web/.test(tarjeta('Free')), true);
  comprobar('agente de correo desde Individual (antes «Correo con IA»)', /Agente de correo/.test(tarjeta('Individual')) && !/correo con IA/i.test(p.$('#vista').textContent), true);
  comprobar('Individual sin seguimiento automático', /seguimiento/i.test(tarjeta('Individual')), false);
  comprobar('agenda avanzada en Equipo', /Agenda avanzada/.test(tarjeta('Equipo')), true);
  comprobar('integraciones solo en A medida', [/Integraciones/.test(tarjeta('Equipo')), /Integraciones/.test(tarjeta('A medida'))].join(), 'false,true');
  comprobar('devolución solo en A medida', [/Devolución/.test(tarjeta('Equipo')), /Devolución del primer mes/.test(tarjeta('A medida'))].join(), 'false,true');
  comprobar('Equipo: Conecta tu CRM, sin Slack ni Teams', /Conecta tu CRM/.test(tarjeta('Equipo')) && !/Slack|Teams/.test(tarjeta('Equipo')), true);
  comprobar('sin «Pasar a» si no se ha agotado', !!p.$('.pl-subir'), false);
  comprobar('todos: modelos de IA actualizados', p.$$('.pl-pcard').every(x => /Modelos de IA actualizados/.test(x.textContent)), true);
  comprobar('ninguna palabra de antes', /Gratis|\bRed\b|Centro y Red/.test(t), false);
  await clic(p, p.$('[data-pl="mejorar"][data-q="centro"]'), 600);
  comprobar('va por planes-mejorar', INVOCADAS[0]?.[0] + '|' + INVOCADAS[0]?.[1].que + '|' + /^[A-Za-z0-9-]{8,64}$/.test(INVOCADAS[0]?.[1].peticion), 'planes-mejorar|centro|true');
  comprobar('nunca mt_alta_pedir_plan', llamo('mt_alta_pedir_plan').length, 0);
  comprobar('desde staging pide volver a staging', INVOCADAS[0]?.[1].entorno, 'staging');
  p.w.close();
});

await seccion('Plan y uso (Centro, con cobro): cambiar a Red lleva a pagar', async () => {
  const c = cliente({ plan: 'centro', estado: 'confirmada', conCobro: true });
  const p = await entrar(c);
  await clic(p, p.$('nav button[data-v="plan"]'), 120);
  comprobar('precio de Red', /89 € al mes \+ IVA/.test(p.$('#vista').textContent), true);
  p.w.__FN = { data: { accion: 'cambiado', mensaje: 'Cambiado a Red.' }, error: null };
  comprobar('queda «Te lo montamos»', !!p.$('[data-pl="mejorar"][data-q="montaje"]'), true);
  comprobar('sin recargas ni usuarios o centros sueltos', /Añadir a tu plan|conversaciones más|Un usuario más|Un centro más|[Rr]ecarga/.test(p.$('#vista').textContent), false);
  await clic(p, p.$('[data-pl="mejorar"][data-q="red"]'), 60);
  await espera(140);   // 555: al mes y sin suscripción todavía va directo; la ventana es para el año y para cambiar de plan
  comprobar('y cambia por planes-mejorar', INVOCADAS.pop()?.[1].que, 'red');
  p.w.close();
});

await seccion('709: gratis hasta el 1 de enero', async () => {
  const PRIMER = '2027-01-01T08:00:00Z', anual = [{ clave: 'red_anual', tipo: 'plan', plan: 'red', periodo: 'anual', importe_eur: 1320 }];
  const vent = p => p.w.document.querySelector('#plVent')?.textContent.replace(/\s+/g, ' ') || '';
  // Aún en Free: la oferta, y antes de ir a Stripe, cuánto y cuándo
  let p = await entrar(cliente({ estado: 'confirmada', conCobro: true, preciosMas: anual, cobro: { regalo: true, en_regalo: false, primer_cobro: PRIMER } }));
  await clic(p, p.$('nav button[data-v="plan"]'), 120);
  comprobar('se dice encima de las tarjetas', /Individual y Equipo, gratis hasta el 1 de enero/.test(p.$('#pl-situ').textContent), true);
  INVOCADAS.length = 0;
  await clic(p, p.$('[data-pl="mejorar"][data-q="red"]'), 120);
  comprobar('antes de Stripe: hoy nada, y el 1 de enero el total con IVA', /Hoy no pagas nada/.test(vent(p)) && /El 1 de enero se cobran 89 € \+ IVA \(107,69 € en total\), y después lo mismo cada mes/.test(vent(p)), true);
  await clic(p, p.w.document.querySelector('#plVent [data-pv="cerrar"]'), 60);
  comprobar('«Volver» no contrata nada', INVOCADAS.length, 0);
  await clic(p, p.$('[data-pl="periodo"][data-p="anual"]'), 80); p.w.__FN = { data: { accion: 'nada', mensaje: 'x' }, error: null };
  await clic(p, p.$('[data-pl="mejorar"][data-q="red"]'), 120);
  comprobar('al año: una sola ventana, con el año entero y lo de no cancelar', /1\.320 € \+ IVA \(1\.597,20 € en total\) por el año entero/.test(vent(p)) && /no cancelar ni bajar/.test(vent(p)), true);
  await clic(p, p.w.document.querySelector('#plVent [data-pv="si"]'), 200);
  comprobar('y entonces va por planes-mejorar', INVOCADAS[0]?.[0] + '|' + INVOCADAS[0]?.[1].que + '|' + INVOCADAS[0]?.[1].periodo + '|' + INVOCADAS[0]?.[1].regalo, 'planes-mejorar|red|anual|true');
  p.w.close();
  // Ya lo tiene, en anual y sin haber pagado
  p = await entrar(cliente({ plan: 'red', estado: 'confirmada', conCobro: true, preciosMas: anual, cobro: { con_suscripcion: true, periodo: 'anual', precio_eur: 1320, periodo_fin: PRIMER, regalo: false, en_regalo: true, primer_cobro: PRIMER } }));
  await clic(p, p.$('nav button[data-v="plan"]'), 120);
  const situ = p.$('#pl-situ').textContent;
  comprobar('dice cuándo y cuánto se cobra', /Tu plan es gratis hasta el 1 de enero/.test(situ) && /1\.320 € \+ IVA \(1\.597,20 € en total\) por el año entero/.test(situ), true);
  comprobar('el anual sin pagar se puede cancelar', p.$('#pl-pie [data-pg="baja"]')?.textContent, 'Darme de baja');
  await clic(p, p.$('#pl-pie [data-pg="baja"]'), 60);
  comprobar('y la baja dice que no se cobra nada', /no te cobramos nada/.test(vent(p)), true);
  await clic(p, p.w.document.querySelector('#plVent [data-pv="cerrar"]'), 60);
  p.w.__FN = { data: { accion: 'previa', tipo: 'regalo', plan: 'centro', periodo: 'mensual', creditos: null, primer_cobro: '2027-01-01', sobran: 2, tarjeta: { marca: 'visa', ultimos: '4242' } }, error: null };
  await clic(p, p.$('[data-pl="periodo"][data-p="mensual"]'), 80);
  await clic(p, p.$('[data-pl="mejorar"][data-q="centro"]'), 200);
  comprobar('cambiar de plan: hoy 0 € y el 1 de enero lo del nuevo', /Pagas hoy ?0 €/.test(vent(p)) && /El 1 de enero ?39 € \+ IVA ?47,19 € en total/.test(vent(p)) && /2 personas/.test(vent(p)), true);
  comprobar('y con qué tarjeta se cobrará', /Con tu tarjeta ?Visa acabada en 4242/.test(vent(p)), true);
  p.w.__FN = { data: { error: 'El periodo gratis ya ha terminado. Recarga la página para ver lo que pagarías hoy.' }, error: null };
  await clic(p, p.w.document.querySelector('#plVent [data-pv="si"]'), 200);
  comprobar('al confirmar dice que ha enseñado 0 €, y si ya no es gratis lo cuenta', INVOCADAS.at(-1)[1].regalo + '|' + /ya ha terminado/.test(vent(p)), 'true|true');
  await clic(p, p.w.document.querySelector('#plVent [data-pv="cerrar"]'), 60);
  p.w.__FN = { data: { accion: 'previa', tipo: 'regalo', plan: 'red', periodo: 'mensual', creditos: null, primer_cobro: '2027-01-01', sobran: 0 }, error: null };
  await clic(p, p.$('#pl-situ [data-pg="mensual"]'), 200);
  comprobar('y del anual se puede volver a pagar al mes', /Pasar a pago mensual/.test(vent(p)) && /El 1 de enero ?89 € \+ IVA/.test(vent(p)) && !/Con tu tarjeta/.test(vent(p)) + '|' + INVOCADAS.at(-1)[1].periodo, 'true|mensual');
  p.w.close();
  // Pasada la oferta, como siempre
  p = await entrar(cliente({ estado: 'confirmada', conCobro: true, cobro: { regalo: false, en_regalo: false, primer_cobro: null } }));
  await clic(p, p.$('nav button[data-v="plan"]'), 120);
  comprobar('sin regalo no se dice nada', /gratis hasta/.test(p.$('#vista').textContent), false);
  p.w.close();
});

await seccion('10d: títulos en negrita, «Política de privacidad» y Configuración del Free sin WhatsApp', async () => {
  const p = await entrar(cliente({ estado: 'confirmada' }));
  await clic(p, p.$('nav button[data-v="asistente"]'), 150);
  comprobar('los títulos, en negrita (solo a la vista)', p.$$('#pl-txt-f b').map(b => b.textContent).join() + '|' + p.$('#pl-texto').value.startsWith('SERVICIOS Y PRECIOS'), 'SERVICIOS Y PRECIOS,UBICACIONES|true');
  const x = p.$('#pl-texto'); x.value += '\n\nPREGUNTAS FRECUENTES\n¿WIFI? 350 € + IVA'; x.dispatchEvent(new p.w.Event('input', { bubbles: true }));
  comprobar('al escribir también, y no los precios', p.$$('#pl-txt-f b').length, 3);
  comprobar('sin «enlace a la política…»', /nlace a la política/.test(p.$('#vista').textContent), false);
  await clic(p, p.$('nav button[data-v="ajustes"]'), 150);
  comprobar('Free: Configuración sin WhatsApp', p.$$('#vista [data-aj]').map(b => b.dataset.aj).includes('whatsapp'), false);
  p.w.close();
  const q = await entrar(cliente({ plan: 'centro', estado: 'confirmada' }));
  await clic(q, q.$('nav button[data-v="ajustes"]'), 150);
  comprobar('Individual: con WhatsApp', q.$$('#vista [data-aj]').map(b => b.dataset.aj).includes('whatsapp'), true);
  q.w.close();
});

await seccion('10d: Plan y uso con las tarjetas de la web (/planes-panel)', async () => {
  const ruta = new URL('../../web-repo/dist/planes.json', import.meta.url);
  if (!fs.existsSync(ruta)){ console.log('  (sin web-repo/dist/planes.json: haz npm run build en web-repo)'); return; }
  PLANES_WEB = JSON.parse(fs.readFileSync(ruta, 'utf8'));
  const WEB = 'https://main.simpliaspain-web.pages.dev';
  // 24/12: en staging, las tarjetas son la copia de prueba de staging/planes/ (mismo dominio que el panel)
  let DE = '';
  // Lo que dice la página de los planes, y lo que le llega a ella
  const marco = p => {
    const f = p.$('#pl-marco'), llega = [];
    f.contentWindow.postMessage = (m, a) => llega.push([m, a]);
    DE = f.getAttribute('src').startsWith('http') ? WEB : p.w.location.origin;   // 25/12: con cobros, las tarjetas de verdad
    const dice = async (m, origin = DE, source = f.contentWindow) => { p.w.dispatchEvent(new p.w.MessageEvent('message', { data: { simpliaPlanes: 1, ...m }, origin, source })); await espera(60); };
    return { f, llega, dice };
  };
  try {
    const p = await entrar(cliente({ plan: 'centro', estado: 'confirmada', conCobro: true }));
    await clic(p, p.$('nav button[data-v="plan"]'), 150);
    comprobar('lee planes.json de la web de staging', FETCH.some(([u]) => u === WEB + '/planes.json'), true);
    comprobar('las tarjetas las pinta la web', p.$('#pl-marco')?.getAttribute('src') + '|' + p.$$('.pl-pcard').length, WEB + '/planes-panel|0');   // 25/12: el precio que se ve es el que se cobra
    comprobar('y esa copia está en el repositorio, sin indexar', /<meta name="robots" content="noindex">/.test(fs.readFileSync(new URL('../staging/planes/index.html', import.meta.url), 'utf8')), true);
    const m = marco(p);
    await m.dice({ tipo: 'listo' }, 'https://otra.web');
    await m.dice({ tipo: 'listo' }, DE, p.w);
    comprobar('no hace caso a otra web ni a otra ventana', m.llega.length, 0);
    await m.dice({ tipo: 'listo' });
    const e = m.llega[0]?.[0]?.estado;
    comprobar('le dice el plan, solo a ella', m.llega[0]?.[1] + '|' + e?.actual, DE + '|centro');
    comprobar('el precio de Equipo sale de Stripe (89 €)', e?.precios?.red?.mensual, 89);
    comprobar('el botón de Equipo, con el texto de /precios', e?.botones?.red?.texto, PLANES_WEB.planes[2].boton);
    comprobar('ninguno para bajar a Free ni para el suyo', Object.keys(e?.botones || {}).join(), 'red');
    comprobar('y lo que le queda', /^[0-9.]+ de [0-9.]+ conversaciones$/.test(e?.uso?.cifra || ''), true);
    await m.dice({ tipo: 'alto', alto: 1234.4 });
    comprobar('el marco mide lo que dice la página', m.f.style.height + '|' + m.f.parentElement.classList.contains('va'), '1234px|true');
    INVOCADAS.length = 0;
    await m.dice({ tipo: 'mejorar', plan: 'medida', periodo: 'mensual' });
    await m.dice({ tipo: 'mejorar', plan: 'gratis', periodo: 'mensual' });
    comprobar('un plan sin botón no se puede pedir', INVOCADAS.length + '|' + !!p.w.document.getElementById('crpreg')?.textContent, '0|false');
    p.w.__FN = { data: { accion: 'cambiado', mensaje: 'Cambiado a Red.' }, error: null };
    await m.dice({ tipo: 'mejorar', plan: 'red', periodo: 'anual' });
    comprobar('555: antes de pagar un año, avisa de que no se puede cancelar ni bajar', /no cancelar ni bajar/.test(p.w.document.querySelector('#plVent')?.textContent || ''), true);
    await clic(p, p.w.document.querySelector('#plVent [data-pv="si"]'), 200);
    comprobar('y cambia por planes-mejorar, al año', INVOCADAS[0]?.[0] + '|' + INVOCADAS[0]?.[1].que + '|' + INVOCADAS[0]?.[1].periodo, 'planes-mejorar|red|anual');
    comprobar('al acabar, los botones se pueden volver a pulsar', m.llega.length > 1, true);
    p.w.close();
    const q = await entrar(cliente({ estado: 'confirmada' }));
    q.$('#vista').insertAdjacentHTML('beforeend', '<button type="button" id="prueba-irplan" data-pl="irplan" data-marca="red">Ver el plan Equipo</button>');
    await clic(q, q.$('#prueba-irplan'), 150);   // como el botón de «No está en tu plan»
    comprobar('sin cobros, en staging siguen las de prueba', q.$('#pl-marco')?.getAttribute('src'), '/staging/planes/');
    const n = marco(q);
    await n.dice({ tipo: 'listo' });
    comprobar('«Ver el plan Equipo» lo marca', n.llega[0]?.[0].estado.marca, 'red');
    q.w.close();
    // 24/12: en qué se han ido los créditos, tal como lo cuenta la base
    const g = await entrar(cliente({ plan: 'centro', estado: 'confirmada', creditos: cr(3480, 10000, { conversaciones: { veces: 30, creditos: 3000 }, correo: { veces: 40, clasificados: 60, creditos: 460 }, resto: { veces: 2, creditos: 20 } }) }));
    await clic(g, g.$('nav button[data-v="plan"]'), 150);
    const h = marco(g);
    await h.dice({ tipo: 'listo' });
    comprobar('le dice en qué se han ido los créditos', JSON.stringify(h.llega[0]?.[0].estado.uso.gasto), '{"personas":{"veces":30,"creditos":3000},"correo":{"veces":40,"clasificados":60,"creditos":460},"resto":{"veces":2,"creditos":20}}');
    g.w.close();
    const s = await entrar(cliente({ estado: 'confirmada', puede: false }));
    await clic(s, s.$('nav button[data-v="plan"]'), 150);
    const k = marco(s);
    await k.dice({ tipo: 'listo' });
    comprobar('quien no administra: sin botones', JSON.stringify(k.llega[0]?.[0].estado.botones) + k.llega[0]?.[0].estado.cambiarCreditos, '{}false');
    s.w.close();
  } finally { PLANES_WEB = null; }
});

await seccion('10d: Plan y uso al agotar las conversaciones: sin «Pasar a…» arriba, ya está el botón del plan', async () => {
  const p = await entrar(cliente({ estado: 'confirmada', usadas: 50 }));
  await clic(p, p.$('nav button[data-v="plan"]'), 120);
  comprobar('sin «Pasar a»', /Pasar a /.test(p.$('#vista').textContent), false);
  comprobar('y el botón de Individual, en su tarjeta', !!p.$('.pl-pcard [data-pl="mejorar"][data-q="centro"]'), true);
  p.w.close();
});

// Créditos de IA (SQL 360, 03/12/2026): lo que devuelve mt_plan_uso con el 360 instalado.
await seccion('Plan y uso con créditos de IA (360): barra, equivalencia y desglose', async () => {
  const d = { conversaciones: { veces: 30, creditos: 3000 }, correo: { veces: 40, clasificados: 60, creditos: 460 }, resto: { veces: 2, creditos: 20 } };
  const p = await entrar(cliente({ plan: 'centro', estado: 'confirmada', creditos: cr(3480, 10000, d) }));
  await clic(p, p.$('nav button[data-v="plan"]'), 120);
  const c = p.$('.pl-pcard.on .pl-puso'), t = c?.textContent || '';
  comprobar('06t: los créditos, en la tarjeta de tu plan', !!c && !/Conversaciones este mes/.test(p.$('#vista').textContent), true);
  comprobar('06t: lo que queda, con la cifra exacta y punto de millar', /Te quedan 6\.520 de 10\.000 créditos/.test(t), true);
  comprobar('06t: la barra mide lo gastado', p.$('.pl-puso .pl-barra-uso i')?.style.width, '35%');
  comprobar('06u: y la línea del menú lo mismo, corta', /Créditos\s*6\.520 de 10\.000/.test(p.$('#navcred')?.textContent || '') && !p.$('#navcred').hidden, true);
  comprobar('sin aviso por debajo del 80 %', !!p.$('.pl-puso .pl-aviso'), false);
  const tarjeta = n => p.$$('.pl-pcard').find(x => x.querySelector('h3').textContent === n)?.textContent || '';
  comprobar('Free en créditos, solo conversaciones', /3\.000 créditos de IA al mes \(≈ 30 personas atendidas\)/.test(tarjeta('Free')), true);
  // 328 (03/12): el escalón se elige en la tarjeta; con él cambian los créditos y el botón.
  comprobar('Individual: selector de 3 escalones', p.$$('.pl-pcard [data-pl="escalon"]').map(x => x.textContent).join(), '5.000,10.000,15.000');
  comprobar('Individual: de serie, el suyo (o el más pequeño)', /5\.000 créditos de IA al mes/.test(tarjeta('Individual')) && !/Desde/.test(tarjeta('Individual')), true);
  await clic(p, p.$('.pl-pcard [data-pl="escalon"][data-c="15000"]'), 60);
  comprobar('al elegir 15.000 cambian los créditos de la tarjeta', /15\.000 créditos de IA al mes/.test(tarjeta('Individual')), true);
  comprobar('y sale «Cambiar a 15.000 créditos»', p.$$('.pl-pcard [data-pl="mejorar"][data-q="centro"]').map(x => x.textContent).join(), 'Cambiar a 15.000 créditos');
  comprobar('Equipo: una cuota, créditos para todos', /30\.000 créditos de IA al mes/.test(tarjeta('Equipo')) && /Hasta \d+ usuarios, con los créditos para todos/.test(tarjeta('Equipo')) && !/puesto/.test(tarjeta('Equipo')), true);
  comprobar('A medida a medida', /Créditos de IA a medida/.test(tarjeta('A medida')), true);
  comprobar('ni una «conversaciones al mes» ni «conversaciones» en la equivalencia', /conversaciones al mes|≈ [\d.]+ conversaciones/.test(p.$('#vista').textContent), false);
  p.w.close();
  const a = await entrar(cliente({ plan: 'centro', estado: 'confirmada', creditos: cr(8600, 10000, { conversaciones: { veces: 86, creditos: 8600 } }) }));
  await clic(a, a.$('nav button[data-v="plan"]'), 120);
  comprobar('al 86 %: lo dice', /Llevas el 86 % de los créditos de este mes/.test(a.$('.pl-puso .pl-aviso')?.textContent || ''), true);
  comprobar('y no propone subir todavía', !!a.$('.pl-subir'), false);
  a.w.close();
  const g = await entrar(cliente({ estado: 'confirmada', creditos: cr(3050, 3000, { conversaciones: { veces: 31, creditos: 3100 } }) }));
  await clic(g, g.$('nav button[data-v="plan"]'), 120);
  comprobar('Free agotado: sin IA hasta el día 1, sin hablar del correo', /Se han acabado los créditos de este mes\. Hasta el día 1, el chat da tu teléfono y tu correo\./.test(g.$('.pl-puso .pl-aviso.lleno')?.textContent || ''), true);
  comprobar('06t: Free agotado: te quedan 0', /Te quedan 0 de 3\.000 créditos/.test(g.$('.pl-puso').textContent), true);
  comprobar('la barra no se sale', g.$('.pl-puso .pl-barra-uso i').style.width, '100%');
  g.w.close();
  const o = await entrar(cliente({ plan: 'a_medida', estado: 'confirmada', creditos: cr(11257, null, { conversaciones: { veces: 89, creditos: 8900 }, correo: { veces: 218, clasificados: 177, creditos: 2357 } }) }));
  comprobar('720: A medida con alta: con «Tu asistente» y sin «Plan y uso»', [o.$('nav button[data-v="asistente"]')?.hidden, o.$('nav button[data-v="plan"]')?.hidden].join(), 'false,true');
  o.w.close();
});

await seccion('Conexiones: «Conecta tu CRM» solo en Equipo', async () => {
  const c = await entrar(cliente({ plan: 'centro', estado: 'confirmada' }));
  await clic(c, c.$('nav button[data-v="ajustes"]'), 150);
  comprobar('Individual: sin tarjeta de CRM', /Conecta tu CRM/.test(c.$('#vista').textContent), false);
  c.w.close();
  const e = await entrar(cliente({ plan: 'red', estado: 'confirmada' }));
  await cx(e, 'crm');
  comprobar('26/12: el CRM, en Conexiones', e.$('nav button.on')?.dataset.v, 'conexiones');
  const t = e.$('#vista').textContent;
  comprobar('Equipo: tarjeta reservada, «Muy pronto»', /CRM/.test(t) && /Muy pronto/.test(t) && /HubSpot, Pipedrive/.test(t), true);
  e.w.close();
  // Con el módulo de la sesión del CRM (panel-crm.js): carga, pinta la tarjeta y recibe los clics data-pl="crm…".
  const extraJs = `async function plCrmCargar(slug){ return { conectado: true, destino: 'HubSpot', slug }; }
    function plCrmTarjeta({ plan, datos, tarjeta, est }){ return tarjeta('', 'Conecta tu CRM', est('Conectado', 'ok'), '<p>Va a ' + datos.destino + ' · ' + plan + '</p><button type="button" data-pl="crmprobar">Probar</button>'); }
    function plCrmClic(b){ window.__CRM = b.dataset.pl; }`;
  const m = await entrar(cliente({ plan: 'red', estado: 'confirmada' }), { extraJs });
  await cx(m, 'crm');
  comprobar('módulo del CRM: pinta su tarjeta con sus datos', /Va a HubSpot · red/.test(m.$('#cx-det').textContent) && !/Muy pronto/.test(m.$('#cx-det').textContent), true);
  await clic(m, m.$('[data-pl="crmprobar"]'), 30);
  comprobar('y recibe sus clics', m.w.__CRM, 'crmprobar');
  m.w.close();
  const mi = await entrar(cliente({ plan: 'centro', estado: 'confirmada' }), { extraJs });
  await clic(mi, mi.$('nav button[data-v="conexiones"]'), 120);
  comprobar('módulo del CRM: en Individual no sale', /Va a HubSpot/.test(mi.$('#vista').textContent), false);
  mi.w.close();
});

await seccion('Plan y uso: quien no administra no puede cambiar', async () => {
  const p = await entrar(cliente({ estado: 'confirmada', puede: false }));
  await clic(p, p.$('nav button[data-v="plan"]'), 120);
  comprobar('sin botones de plan ni de pago', p.$$('[data-pl="mejorar"], [data-pl="portal"], #pl-puesta').length, 0);
  comprobar('y lo dice', /solo quien administra la cuenta \(la persona que la creó\)/.test(p.$('#vista').textContent), true);
  p.w.close();
});

await seccion('Plan y uso: no se baja de plan con más personas de las que caben (504)', async () => {
  const p = await entrar(cliente({ plan: 'red', estado: 'confirmada', conCobro: true, creditos: { usuarios_usados: 4 } }));
  await clic(p, p.$('nav button[data-v="plan"]'), 120);
  comprobar('sin botón para bajar a Individual', !!p.$('[data-pl="mejorar"][data-q="centro"]'), false);
  comprobar('y dice cuántas personas quitar', /Tu plan nuevo incluye 2 usuarios: quita a 2 personas antes de cambiar/.test(p.$('#vista').textContent), true);
  p.w.close();
});

await seccion('Puesta en marcha con nosotros', async () => {
  const p = await entrar(cliente({ estado: 'confirmada', conCobro: true }));
  await clic(p, p.$('nav button[data-v="plan"]'), 120);
  comprobar('10d: sin casilla arriba', !!p.$('.pl-puesta'), false);
  comprobar('sin botones de complementos', !!p.$('[data-q="montaje"], [data-q="recarga"], [data-q="usuario_extra"], [data-q="centro_extra"]'), false);
  p.w.__FN = { data: { accion: 'nada', mensaje: '.' }, error: null };
  await clic(p, p.$('[data-pl="mejorar"][data-q="centro"]'), 80);
  comprobar('sin marcar: sin puesta', INVOCADAS.pop()?.[1].puesta, undefined);
  p.w.close();
  const c = await entrar(cliente({ plan: 'centro', estado: 'confirmada', conCobro: true }));
  await clic(c, c.$('nav button[data-v="plan"]'), 120);
  comprobar('Individual que ya paga: un enlace pequeño debajo', c.$('#pl-pie [data-pl="mejorar"][data-q="montaje"]')?.textContent, 'Puesta en marcha con nosotros (149 €)');
  c.w.close();
});

await seccion('Configuración › Tus datos: Descargar mis datos', async () => {
  const p = await entrar(cliente({ estado: 'confirmada' }));
  p.ev("Blob = class { constructor(partes, o){ this.partes = partes; this.type = o && o.type; } }; URL.createObjectURL = b => { window.__ZIPB = b; return 'blob:x'; }; URL.revokeObjectURL = () => {};");
  p.ev("HTMLAnchorElement.prototype.click = function(){ window.__DESCARGA = this.download; }");

  await clic(p, p.$('nav button[data-v="ajustes"]'), 120);
  await clic(p, p.$('[data-aj="datos"]'), 80);
  comprobar('pestaña «Tus datos» con el botón', !!p.$('[data-pl="datos"]'), true);
  await clic(p, p.$('[data-pl="datos"]'), 300);

  const pide = llamo('mt_panel_exportar').map(x => x[1].p_que + x[1].p_pagina).join(',');
  comprobar('pide cada tabla y sigue las páginas', pide, 'leads0,contactos0,conversaciones0,mensajes0,mensajes1,chat_web0,reservas0,clientes0,historia0');
  comprobar('descarga un .zip', /^datos-gratis-es-\d{4}-\d{2}-\d{2}\.zip$/.test(p.w.__DESCARGA || ''), true);
  const zip = p.w.__ZIPB; const buf = Buffer.concat((zip?.partes || []).map(x => Buffer.from(x.buffer ? new Uint8Array(x.buffer, x.byteOffset, x.byteLength) : x)));
  const fin = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const nombres = []; let pos = buf.readUInt32LE(fin + 16), crcBien = true;
  for (let i = 0; i < buf.readUInt16LE(fin + 10); i++){
    const ln = buf.readUInt16LE(pos + 28), nom = buf.subarray(pos + 46, pos + 46 + ln).toString(), off = buf.readUInt32LE(pos + 42), tam = buf.readUInt32LE(pos + 20);
    const datos = buf.subarray(off + 30 + ln, off + 30 + ln + tam);
    if (zlib.crc32(datos) !== buf.readUInt32LE(pos + 16)) crcBien = false;
    nombres.push(nom); if (nom === 'mensajes.csv') p.__msg = datos.toString(); if (nom === 'clientes.csv') p.__cli = datos.toString();
    pos += 46 + ln + buf.readUInt16LE(pos + 30) + buf.readUInt16LE(pos + 32);
  }
  comprobar('un CSV por tabla', nombres.join(','), 'leads.csv,contactos.csv,conversaciones.csv,mensajes.csv,chat-web.csv,visitas.csv,clientes.csv,historia-de-los-leads.csv');
  comprobar('CRC de cada archivo', crcBien, true);
  comprobar('CSV con ; comillas, saltos y tildes (y BOM para Excel)', p.__msg, '﻿quien;texto\r\nuser;"Hola; ""qué tal""\nbien"\r\nassistant;Ñandú\r\n');
  comprobar('casillas en Sí/No', p.__cli, '﻿nombre;acepta_mensajes;extra\r\nEva;Sí;\r\n');
  p.w.close();
  const v = await entrar(cliente({ estado: 'confirmada', puede: false }));
  await clic(v, v.$('nav button[data-v="ajustes"]'), 120);
  await clic(v, v.$('[data-aj="datos"]'), 80);
  comprobar('quien no administra: sin botón y lo dice', !v.$('[data-pl="datos"]') && /Solo quien administra la cuenta/.test(v.$('#vista').textContent), true);
  v.w.close();
});

await seccion('Vuelta de Stripe: ?pago=ok#plan', async () => {
  const p = await entrar(cliente({ estado: 'confirmada' }), { url: 'https://panel.simpliaspain.com/staging/?pago=ok#plan' });
  comprobar('aterriza en Plan y uso', p.$('nav button.on')?.dataset.v, 'plan');
  comprobar('quita el ?pago de la dirección', p.w.location.search + p.w.location.hash, '');
  comprobar('y avisa', /Comprobando el pago/.test(p.$('#cotoast')?.textContent || ''), true);
  // 11a2: el aviso de Stripe llega después de abrir el panel: el menú del Free se pone al día sin recargar
  const menu = () => ['convs', 'formularios', 'conexiones', 'equipo'].filter(v => { const b = p.$(`nav button[data-v="${v}"]`); return b && !b.hidden; }).join(' ');
  comprobar('11a2: antes, el menú del Free', menu(), '');
  const rpcDe = p.w.supabase.rpc, pago = cliente({ estado: 'confirmada', plan: 'centro' });
  p.w.supabase.rpc = async (fn, a) => fn === 'mt_mi_plan' ? { data: await pago.rpc(fn, a), error: null } : rpcDe(fn, a);
  await p.ev('plPlan(true)'); await espera(60);
  comprobar('11a2: pagado, el del plan nuevo (15/12: sin Conexiones)', menu(), 'convs formularios');
  p.w.close();
});

await seccion('Aviso de uso: al 20 %, al 5 % y al acabarse (26/12)', async () => {
  const uso = async (gastados, visto) => {
    const p = await entrar(cliente({ plan: 'centro', estado: 'confirmada', creditos: cr(gastados, 10000, {}) }));
    p.ev('plUsoAviso()');
    if (visto != null){ p.w.localStorage.setItem(p.$('#usoaviso').dataset.clave, String(visto)); p.ev('plUsoAviso()'); }
    return p;
  };
  for (const [gastados, visto, dice] of [[5000, null, ''], [8200, null, 'Te queda un 18 % de uso'], [8200, 20, ''], [9600, 20, 'Te queda un 4 % de uso'], [10000, 5, 'Has gastado el uso de este mes']]){
    const p = await uso(gastados, visto);
    comprobar(`${gastados} de 10.000${visto ? ', cerrado al ' + visto : ''}`, p.$('#usoaviso b')?.textContent || '', dice); p.w.close();
  }
  const p = await uso(8200, null);
  await clic(p, p.$('#usoaviso [data-uso="cerrar"]'), 20); p.ev('plUsoAviso()');
  comprobar('cerrarlo lo quita y no vuelve a salir', !!p.$('#usoaviso'), false); p.w.close();
  const q = await uso(8200, null); await clic(q, q.$('#usoaviso [data-uso="ver"]'), 120);
  comprobar('«Ver uso» abre Plan y uso, y allí no estorba', q.$('nav button.on')?.dataset.v + '|' + !!q.$('#usoaviso'), 'plan|false'); q.w.close();
});

await seccion('Enlaces directos: #conexiones y #asistente', async () => {
  const base = 'https://panel.simpliaspain.com/staging/';
  const c = await entrar(cliente({ plan: 'centro', estado: 'confirmada' }), { url: base + '#conexiones' });
  comprobar('15/12: #conexiones (enlace viejo) lleva a Configuración', c.$('nav button.on')?.dataset.v, 'ajustes');
  comprobar('y quita el # de la dirección', c.w.location.hash, '');
  c.w.close();
  const m = await entrar(cliente({ plan: 'a_medida', auto: false }), { url: base + '#conexiones' });
  comprobar('#conexiones también en A medida', m.$('nav button.on')?.dataset.v, 'conexiones');
  m.w.close();
  const a = await entrar(cliente({ estado: 'confirmada' }), { url: base + '#asistente' });
  comprobar('#asistente abre Tu asistente', a.$('nav button.on')?.dataset.v, 'asistente');
  a.w.close();
  const n = await entrar(cliente({ plan: 'a_medida', auto: false }), { url: base + '#asistente' });
  comprobar('#asistente sin alta de la web: al Latido', n.$('nav button.on')?.dataset.v, 'latido');
  n.w.close();
});

await seccion('«Ver guía» en cada pantalla (03/12)', async () => {
  const p = await entrar(cliente({ plan: 'centro', estado: 'confirmada' }));
  const guias = () => p.$$('#vista a.pl-verguia').map(a => a.getAttribute('href').replace(/^.*\/ayuda\//, '') + (a.target === '_blank' && /noopener/.test(a.rel) ? '' : '!')).join(',');
  await clic(p, p.$('nav button[data-v="asistente"]'), 150); comprobar('Tu asistente', guias(), 'alta');
  await clic(p, p.$('nav button[data-v="chatweb"]'), 150); comprobar('Chat web', guias(), 'chat-web');
  const deCx = []; for (const f of ['wa', 'correo', 'agenda', 'clientes']){ await cx(p, f, 200); deCx.push(guias()); }
  comprobar('15/12: cada conexión, con su guía donde vive', deCx.join(), 'whatsapp,correo,agenda,excel-clientes');
  await clic(p, p.$('nav button[data-v="plan"]'), 150); comprobar('Plan y uso: sin «Ver guía» (10d)', guias(), '');
  comprobar('todas desde la misma base (la web de staging)', p.$$('#vista a.pl-verguia').every(a => a.href.startsWith('https://main.simpliaspain-web.pages.dev/ayuda/')), true);
  p.w.close();
});

await seccion('Individual con la marca y sin «Una sede» (10b)', async () => {
  const p = await entrar(cliente({ plan: 'gratis', estado: 'confirmada' }));
  await clic(p, p.$('nav button[data-v="plan"]'), 150);
  const tarjeta = n => p.$$('.pl-pcard').find(x => x.querySelector('h3').textContent === n)?.textContent || '';
  comprobar('10b: ninguna tarjeta cuenta sedes; el asistente sabe todas', /Una sede|\d+ sedes/.test(p.$('#vista').textContent), false);
  comprobar('Individual dice que la agenda es de un centro', /Agenda de visitas de un centro/.test(tarjeta('Individual')), true);
  comprobar('Individual: con la marca y sin «sin la marca»', /Con la marca «Funciona con Simplia»/.test(tarjeta('Individual')) && !/Sin la marca/.test(tarjeta('Individual')), true);
  comprobar('Equipo: sin la marca', /Sin la marca «Funciona con Simplia»/.test(tarjeta('Equipo')), true);
  p.w.close();
});

await seccion('Plan y uso: sin complementos (solo la puesta en marcha)', async () => {
  const p = await entrar(cliente({ plan: 'centro', estado: 'confirmada', conCobro: true }));
  await clic(p, p.$('nav button[data-v="plan"]'), 150);
  const t = p.$('#vista').textContent;
  comprobar('ni «Añadir a tu plan» ni usuarios, centros o recargas sueltos', /Añadir a tu plan|usuario más|centro más|Recarga/i.test(t), false);
  p.w.close();
});

/* ---------- texto de un PDF ---------- */
/* ---------- Tu asistente (470, 06w, 10a, 10b) ---------- */
const ESCANEADA = { ok: false, motivo: 'Tiene una protección que no deja leerla de forma automática.' };
await seccion('06w · Tu asistente en una sola pantalla (Free, Individual y Equipo)', async () => {
  for (const plan of ['gratis', 'centro', 'red']){
    const p = await entrar(cliente({ plan, estado: 'confirmada' }));
    await clic(p, p.$('nav button[data-v="asistente"]'), 150);
    const v = p.$('#vista'), t = v.textContent;
    comprobar(`${plan}: los datos del centro y, debajo, lo que sabe`,
      p.$$('#vista #pl-estweb, #vista #pl-ficha, #vista #pl-l-texto, #vista #pl-sec-poner, #vista #pl-sec-look').map(x => x.id).join(), 'pl-ficha,pl-l-texto');
    comprobar(`${plan}: el estado arriba, en la cabecera`, p.$('#vista .crm-cab h2')?.textContent + '|' + p.$('#vista .crm-cab .pl-estado')?.textContent, 'Tu asistente|En marcha');
    comprobar(`${plan}: 15/12: solo para configurar: sin «Publicar» ni la prueba al lado`, !!p.$('#vista .crm-cab [data-pl="parte"]') + '|' + !!p.$('#pl-vista'), 'false|false');
    comprobar(`${plan}: sin lista de pasos ni «Paso n de N» ni «Te quedan»`, !!v.querySelector('[data-pp]') + '|' + /Paso \d/.test(t) + '|' + /Te quedan/.test(t), 'false|false|false');
    comprobar(`${plan}: sin «Siguiente»`, /Siguiente/.test(t), false);
    await abrirPublicar(p);
    comprobar(`${plan}: 15/12: en Chat web › «Probar y publicar», con Pruébalo al lado`, p.$('nav button.on')?.dataset.v + '|' + p.$('.pl-cwtabs .on')?.textContent + '|' + !!p.$('.pl-rejilla .pl-lado #pl-vista') + '|' + p.$('#pl-prueba-t')?.textContent, 'chatweb|Probar y publicar|true|Pruébalo');
    comprobar(`${plan}: en «Publicar», la línea, el aspecto y el trato`, p.$$('#vista .pl-sec').map(x => x.id).join() + '|' + !!p.$('#pl-sec-look .pl-colores') + '|' + !!p.$('#pl-sec-look input[name="pl-lk-trato"]'), 'pl-sec-poner,pl-sec-look|true|true');
    comprobar(`${plan}: fuera «Cómo habla», «Algo más que deba saber» y «Cómo saluda»`, /Cómo habla|Algo más que|Cómo saluda|A qué se parece/.test(v.textContent), false);
    p.w.close();
  }
  const m = await entrar(cliente(), { ancho: 800 }); await abrirPublicar(m);
  comprobar('en pantalla estrecha, Ajústalo debajo y abierto (06o)', !!m.$('#pl-lado #pl-vista .pl-ventana'), true);
  comprobar('con la bienvenida del chat', /Hola, ¿en qué te puedo ayudar\?/.test(m.$('#pl-vista').textContent), true);
  m.w.close();
  // Mientras lee
  const l = await entrar(cliente({ estado: 'leyendo' })); await espera(100);
  comprobar('leyendo: «Leyendo tu web» con sus fases', /Leyendo tu web/.test(l.$('#vista').textContent) + '|' + l.$$('#pl-fases li').length, 'true|5');
  comprobar('leyendo: sin «Publicar»', !!l.$('[data-pl="parte"]'), false);
  comprobar('leyendo: sin «Lo que sabe»', !!l.$('#pl-l-texto') || /Lo que sabe/.test(l.$('#vista').textContent), false);
  comprobar('leyendo: en Tu asistente, sin la prueba al lado', !!l.$('#pl-vista'), false);
  await abrirPublicar(l);
  comprobar('leyendo: en Probar y publicar, lo dice y la prueba, tapada', /Estamos leyendo tu web/.test(l.$('#vista .pl-principal').textContent) + '|' + (!!l.$('.pl-vista-tapada .pl-ventana') && l.$('#pl-vtxt').disabled), 'true|true');
  l.w.close();
  const cs = cliente({ estado: 'confirmada' }); cs.st.sinPublicar = true;   // 23/12: el chat aún no se ha visto en su web
  const s = await entrar(cs);
  await clic(s, s.$('nav button[data-v="asistente"]'), 150);
  // irA('primeros') y el menú
  await s.ev("irA('primeros')"); await espera(150);
  comprobar("irA('primeros') lleva a Tu asistente", s.w.document.body.dataset.vista + '|' + s.$('nav button.on')?.dataset.v, 'asistente|asistente');
  comprobar('el menú no tiene «Primeros pasos»', !!s.$('nav [data-v="primeros"]') || /Primeros pasos/.test(s.$('nav').textContent), false);
  await clic(s, s.$('nav button[data-v="chatweb"]'), 150);
  comprobar('15/12: Chat web, con las pestañas «Conversaciones» y «Probar y publicar»', s.$$('.pl-cwtabs [data-pl="cwtab"]').map(x => x.textContent + (x.classList.contains('on') ? '*' : '')).join(), 'Conversaciones,Probar y publicar*');
  comprobar('23/12: sin publicar, se abre en «Probar y publicar»', s.$('.pl-cwtabs .on')?.textContent, 'Probar y publicar');
  await clic(s, s.$('.pl-cwtabs [data-c="chats"]'), 150);
  await s.ev("irA('asistente')"); await espera(100); await s.ev("irA('chatweb')"); await espera(150);
  comprobar('23/12: al volver a entrar, otra vez «Probar y publicar»', s.$('.pl-cwtabs .on')?.textContent, 'Probar y publicar');
  await s.ev("irA('asistente')"); await espera(100);
  cs.st.sinPublicar = false; await s.ev("irA('plan')"); await espera(100); await s.ev("irA('asistente')"); await espera(150);
  await s.ev("irA('chatweb')"); await espera(150);
  comprobar('23/12: publicado, se abre en «Conversaciones»', s.$('.pl-cwtabs .on')?.textContent, 'Conversaciones');
  await clic(s, s.$('.pl-cwtabs [data-c="publicar"]'), 150);
  comprobar('«Probar y publicar»: la línea, cómo se ve y la prueba', !!s.$('#pl-sec-poner #pl-linea') + '|' + !!s.$('#pl-sec-look') + '|' + !!s.$('#pl-vista'), 'true|true|true');
  await clic(s, s.$('.pl-cwtabs [data-c="chats"]'), 150);
  comprobar('y vuelve a las conversaciones', !!s.$('#pl-linea') + '|' + s.$('.pl-cwtabs .on')?.textContent, 'false|Conversaciones');
  s.w.close();
});

await seccion('Chat web: el equipo toma el control (22/12)', async () => {
  const abrirChat = async p => { await clic(p, p.$('nav button[data-v="chatweb"]'), 150); await clic(p, p.$('.pl-cit'), 150); };
  let p = await entrar(cliente({ estado: 'confirmada' })); await abrirChat(p);
  comprobar('si el servidor no lo trae, no sale nada', !!p.$('[data-pl="cwtomar"]') + '|' + !!p.$('#cw-txt') + '|' + !!p.$('.cw-nota'), 'false|false|false');
  p.w.close();
  const cli = cliente({ estado: 'confirmada' }), c = cli.st;
  Object.assign(c, { chatEq: { tomada: false, por: null, en_linea: true }, chatMas: [] });
  p = await entrar(cli); await abrirChat(p);
  comprobar('con el visitante en la web, «Tomar el control» y sin caja de escribir', !!p.$('[data-pl="cwtomar"]') + '|' + !!p.$('#cw-txt'), 'true|false');
  await clic(p, p.$('[data-pl="cwtomar"]'), 80);
  comprobar('al tomarlo, sale la caja y el botón de devolverlo', !!p.$('#cw-txt') + '|' + !!p.$('[data-pl="cwdevolver"]'), 'true|true');
  c.chatFalla = true;
  escribir(p.w, p.$('#cw-txt'), 'Hola, soy Clara'); await clic(p, p.$('[data-pl="cwenviar"]'), 80);
  comprobar('si falla, lo dice y no pierde lo escrito', p.$('#cw-aviso')?.textContent + '|' + p.$('#cw-txt').value, 'No se ha enviado. Inténtalo de nuevo.|Hola, soy Clara');
  c.chatFalla = false;
  await clic(p, p.$('[data-pl="cwenviar"]'), 80);
  comprobar('y al reintentar va con el mismo número de petición', c.chatPets.length + '|' + new Set(c.chatPets).size + '|' + !!c.chatPets[0], '2|1|true');
  comprobar('al enviarlo, sale como del equipo y la caja se vacía', /Hola, soy Clara/.test(p.$('.pl-b.e')?.textContent) + '|' + p.$('#cw-txt').value, 'true|');
  escribir(p.w, p.$('#cw-txt'), 'a medias'); c.chatMas.push({ rol: 'visitante', texto: '<b>Gracias</b>', creado_en: ahora() });
  await espera(4400);
  comprobar('lo que escribe el visitante llega solo, sin borrar lo que está a medias', [...p.$$('.pl-b.v')].pop().firstChild.textContent + '|' + p.$('#cw-txt').value, '<b>Gracias</b>|a medias');
  const caja = p.$('#cw-txt'); c.chatMas.push({ rol: 'visitante', texto: 'Otra cosa', creado_en: ahora() }); await espera(4400);
  comprobar('y la caja de escribir es la misma (el móvil no cierra el teclado)', p.$('#cw-txt') === caja, true);
  const antes = c.chatEnvios; p.$('[data-pl="cwenviar"]').click(); p.$('[data-pl="cwenviar"]').click(); await espera(80);
  comprobar('dos clics seguidos lo mandan una vez', c.chatEnvios - antes, 1);
  escribir(p.w, p.$('#cw-txt'), 'para luego'); c.chatEq.en_linea = false; await espera(4400);
  comprobar('si se va mientras escribes, el texto se queda y no se puede enviar', p.$('#cw-txt')?.value + '|' + p.$('[data-pl="cwenviar"]')?.disabled + '|' + !!p.$('.cw-nota'), 'para luego|true|true');
  c.chatEq.en_linea = true; await espera(10400);
  comprobar('y si vuelve, se puede enviar', p.$('#cw-txt')?.value + '|' + p.$('[data-pl="cwenviar"]')?.disabled, 'para luego|false');
  await clic(p, p.$('[data-pl="cwdevolver"]'), 80);
  comprobar('devolverlo quita la caja', !!p.$('#cw-txt') + '|' + !!p.$('[data-pl="cwtomar"]'), 'false|true');
  c.chatEq = { tomada: false, por: null, en_linea: false }; await espera(4400);
  comprobar('si se va de la web, se dice y no se puede tomar', !!p.$('.cw-nota') + '|' + !!p.$('[data-pl="cwtomar"]'), 'true|false');
  p.w.close();
});

await seccion('Chat web: contestar a quien ya se ha ido, por correo (22/12, SQL 632)', async () => {
  const cli = cliente({ estado: 'confirmada' }), c = cli.st;
  Object.assign(c, { chatEq: { tomada: false, por: null, en_linea: false, puede: true, pide: ahora(), correo: 'ana<b>@x.es' }, chatMas: [], chatLista: { en_linea: false, pide: false, espera: true } });
  const p = await entrar(cli); await clic(p, p.$('nav button[data-v="chatweb"]'), 150);
  comprobar('en la lista sigue marcado', p.$('.pl-cit time')?.textContent, 'Pide una persona');
  await clic(p, p.$('.pl-cit'), 150);
  comprobar('dice que se ha ido y dónde le llegará', /^Quiere hablar con una persona\. Lo ha pedido a las .*\. Ya no está en la web\. Si le contestas, le llegará a ana<b>@x\.es\.$/.test(p.$('.cw-nota')?.textContent), true);
  comprobar('y el botón es «Contestar»', p.$('[data-pl="cwtomar"]')?.textContent, 'Contestar');
  await clic(p, p.$('[data-pl="cwtomar"]'), 80);
  comprobar('se puede escribir', !!p.$('#cw-txt') + '|' + p.$('[data-pl="cwenviar"]')?.disabled + '|' + /^Ya no está en la web: le llegará a /.test(p.$('.cw-nota')?.textContent), 'true|false|true');
  escribir(p.w, p.$('#cw-txt'), 'Hola, Ana'); await clic(p, p.$('[data-pl="cwenviar"]'), 80);
  const pies = () => [...p.$$('.pl-b.e')].map(x => x.querySelector('time').textContent.split(' · ').pop()).join('|');
  const msj = correo => ({ rol: 'equipo', texto: 'Hola', por: 'Tú', entregado: false, correo, creado_en: ahora() });
  c.chatMas = [msj('enviado'), msj('fallido'), msj('pendiente'), msj(undefined)]; await espera(10400);
  comprobar('cada mensaje dice cómo le ha llegado, y se pone al día solo', pies(), 'enviado por correo|el correo no ha salido|le llegará por correo|no le ha llegado');
  p.w.close();
});

await seccion('Chat web: «Contestar en el panel», desde el correo (22/12, SQL 633)', async () => {
  const ID = '0b7a1c2d-1111-4222-8333-444455556666', base = 'https://panel.simpliaspain.com/staging/', H = '#chat=' + ID + '&t=gratis-es';
  // Como el servidor: la conversación pedida, y un operador ve la empresa en la que ha entrado
  const mk = ({ falta, eq, ...mas } = {}) => {
    const c = cliente({ estado: 'confirmada', ...mas }), de = c.rpc; let slug = mas.dentro || 'gratis-es';
    Object.assign(c.st, { chatEq: { tomada: false, por: null, en_linea: false, puede: true, pide: ahora(), correo: 'ana@x.es', ...eq }, chatMas: [] });
    c.rpc = (fn, a) => {
      const r = de(fn, a);
      if (fn === 'mt_ver_como' && !mas.sorda) slug = a.p_slug;
      if (fn === 'mt_mi_config') return r.map(x => ({ ...x, slug }));
      if (fn === 'mt_mi_chat_web') return falta ? { ok: false, error: 'sin_acceso' } : { ...r, conversacion: { ...r.conversacion, id: a?.p_id || ID, ultima_en: ahora() } };
      return r;
    };
    return c;
  };
  const pedidas = () => LLAMADAS.filter(l => l[0] === 'mt_mi_chat_web').map(l => l[1]?.p_id);
  const entradas = () => LLAMADAS.filter(l => l[0] === 'mt_ver_como').map(l => l[1]?.p_slug).join();
  const donde = p => p.$('nav button.on')?.dataset.v;
  const con = async (op, url, f, ms = 250) => { const p = await entrar(mk(op), { url: base + url, extraJs: 'window.__ = { PL, OP, sin: () => { TENANT = null; }, vista: v => { VISTA = v; } };' }); await espera(ms); try { await f(p); } finally { p.w.close(); } };
  await con({}, H, p => {
    comprobar('abre esa conversación, lista para contestar, aunque no esté entre las 100 últimas', donde(p) + '|' + pedidas()[0] + '|' + p.$('[data-pl="cwtomar"]')?.textContent, 'chatweb|' + ID + '|Contestar');
    comprobar('y limpia la dirección', p.w.location.hash, '');
  });
  await con({}, '', async p => {
    p.w.location.hash = H; await espera(250);
    comprobar('con el panel ya abierto, también', donde(p) + '|' + pedidas()[0], 'chatweb|' + ID);
  });
  await con({}, '#chat=' + ID + '&t=otra-empresa', p => comprobar('un cliente con un enlace de otra empresa: no la pide', pedidas().length + '|' + donde(p), '0|latido'));
  await con({}, '#chat=<b>x</b>&t=gratis-es', p => comprobar('un enlace roto no hace nada', pedidas().length + '|' + donde(p), '0|latido'));
  await con({ falta: true }, H, p => comprobar('si ya no existe, lo dice', /ya no se puede abrir/.test(p.w.document.body.textContent) + '|' + donde(p) + '|' + !!p.$('[data-pl="cwtomar"]'), 'true|chatweb|false'));
  await con({}, '', async p => {
    p.w.__.sin(); p.w.location.hash = '#chat=' + ID + '&t=gratis-es'; await espera(60);
    comprobar('un enlace abierto en la pantalla de entrada se apunta', JSON.parse(p.w.sessionStorage.getItem('simplia-ir-enlace') || '{}').h, H);
  });
  // Con Google se vuelve sin lo de detrás del #
  await con({}, H, async p => {
    p.w.sessionStorage.setItem('simplia-ir-enlace', JSON.stringify({ h: H, t: Date.now() })); LLAMADAS = []; p.w.__.PL.chatAbierto = null; p.w.__.vista('latido');
    await p.ev('arrancar()'); await espera(250);
    comprobar('al volver de Google sin el enlace, lo recuerda', pedidas()[0] + '|' + donde(p) + '|' + p.w.sessionStorage.getItem('simplia-ir-enlace'), ID + '|chatweb|null');
    p.w.sessionStorage.setItem('simplia-ir-enlace', JSON.stringify({ h: H, t: Date.now() - 31 * 60e3 })); await p.ev('arrancar()');
    comprobar('pero no pasada media hora', p.w.location.hash + '|' + p.w.sessionStorage.getItem('simplia-ir-enlace'), '|null');
  });
  // Cambios sin guardar
  await con({}, '', async p => {
    await p.ev("irA('asistente')"); await espera(150); p.w.__.PL.hablaSucio = true; LLAMADAS = [];
    p.w.location.hash = H; await espera(150);
    comprobar('con cambios sin guardar, pregunta antes', !!p.w.document.getElementById('crpreg') + '|' + pedidas().length, 'true|0');
    p.ev('crPreguntar.cerrar(false)'); await espera(100);
    comprobar('si dice que no, sigue donde estaba', donde(p) + '|' + p.w.__.PL.hablaSucio + '|' + p.w.location.hash, 'asistente|true|');
    p.w.location.hash = H; await espera(150); p.ev('crPreguntar.cerrar(true)'); await espera(250);
    comprobar('y si dice que sí, la abre', donde(p) + '|' + pedidas()[0], 'chatweb|' + ID);
  });
  await con({}, '', async p => {
    await p.ev("irA('asistente')"); await espera(150); p.w.__.PL.hablaSucio = true; p.w.location.hash = '#chat=' + ID + '&t=otra-empresa'; await espera(150);
    comprobar('de otra empresa, ni pregunta ni pierde los cambios', !!p.w.document.getElementById('crpreg') + '|' + p.w.__.PL.hablaSucio, 'false|true');
  });
  // Equipo de Simplia
  await con({ operador: true, dentro: 'otra-empresa' }, H, p =>
    comprobar('un operador entra directo en esa empresa', entradas() + '|' + donde(p) + '|' + pedidas()[0] + '|' + p.w.document.body.classList.contains('eligiendo'), 'gratis-es|chatweb|' + ID + '|false'), 400);
  await con({ operador: true }, '', async p => {
    p.w.__.OP.elegir = true; p.w.history.replaceState(null, '', '/staging/' + H); await p.ev('arrancar()'); await espera(250);
    comprobar('y si acaba de entrar con contraseña, sin pasar por la lista de empresas', donde(p) + '|' + pedidas()[0] + '|' + p.w.document.body.classList.contains('eligiendo'), 'chatweb|' + ID + '|false');
  });
  await con({ operador: true, dentro: 'otra-empresa', sorda: true }, H, p =>
    comprobar('si el servidor no le deja, no se queda en bucle', entradas().split(',').length <= 2 && pedidas().length === 0, true), 400);
  await con({ operador: true, eq: { puede: false } }, H, p =>
    comprobar('en «Solo mirar», dice que abra el candado', !!p.$('[data-pl="cwtomar"]') + '|' + /abre antes el candado/.test(p.$('.cw-nota')?.textContent), 'false|true'), 300);
  await con({ operador: true, eq: { puede: false, en_linea: true, pide: null } }, H, p =>
    comprobar('y también si sigue en la web sin haber pedido a nadie', p.$('.cw-nota')?.textContent, 'Para contestar, abre antes el candado de arriba.'), 300);
});

await seccion('Chat web: el equipo toma el control: otra persona, solo mirar y vuelta sola (22/12)', async () => {
  const cli = cliente({ estado: 'confirmada' }), c = cli.st;
  Object.assign(c, { chatEq: { tomada: true, por: 'Marta', en_linea: true, puede: true }, chatMas: [] });
  const p = await entrar(cli); await clic(p, p.$('nav button[data-v="chatweb"]'), 150); await clic(p, p.$('.pl-cit'), 150);
  c.chatEq = { tomada: false, por: null, en_linea: true, puede: true, pide: ahora() }; await espera(4400);
  comprobar('si ha pulsado «Hablar con una persona», se dice', /^Quiere hablar con una persona\. Lo ha pedido a las /.test(p.$('.cw-nota')?.textContent) + '|' + !!p.$('[data-pl="cwtomar"]'), 'true|true');
  await clic(p, p.$('[data-pl="cwtomar"]'), 80);
  comprobar('y al tomar el control, se quita', !!p.$('.cw-nota') + '|' + !!p.$('#cw-txt'), 'false|true');
  c.chatEq = { tomada: true, por: 'Marta', en_linea: true, puede: true }; await espera(4400);
  comprobar('si la lleva otra persona, se dice quién', p.$('.cw-nota')?.textContent, 'Marta está atendiendo esta conversación.');
  c.chatEq = { tomada: true, por: 'Marta', en_linea: true, puede: false }; await espera(4400);
  comprobar('quien solo mira no puede escribir ni devolverla', !!p.$('#cw-txt') + '|' + !!p.$('[data-pl="cwdevolver"]') + '|' + !!p.$('.cw-nota'), 'false|false|true');
  c.chatEq = { tomada: true, por: 'Tú', en_linea: true, puede: true }; c.chatMas.push({ rol: 'equipo', texto: 'Sin llegar', por: 'Tú', entregado: false, creado_en: ahora() }); await espera(4400);
  comprobar('sin entregar pero en la web: aún no se dice nada', /no le ha llegado/.test(p.$('.pl-cmsgs').textContent), false);
  c.chatEq = { tomada: false, por: null, en_linea: false, puede: true }; await espera(4400);
  comprobar('si vuelve sola al asistente, se avisa', p.$('#cotoast')?.textContent, 'El asistente vuelve a atender esta conversación.');
  comprobar('y lo que no le llegó, lo dice', /no le ha llegado/.test([...p.$$('.pl-b.e')].pop()?.textContent || ''), true);
  p.w.close();
});

await seccion('Web que no se deja leer: lo dice, deja reintentarlo y se puede escribir a mano (10b)', async () => {
  const p = await entrar(cliente({ lectura: ESCANEADA, texto: '', altaWeb: true }));
  comprobar('aviso arriba: no se ha podido leer y por qué', /No hemos podido leerla\. Tiene una protección que no deja leerla de forma automática\. Puedes escribir tú lo que sabe/.test(p.$('#pl-estweb')?.textContent || ''), true);
  comprobar('y el cuadro, vacío, para escribirlo', p.$('#pl-texto')?.value, '');
  escribir(p.w, p.$('#pl-texto'), 'Puesto flexible 120 € al mes.');
  await clic(p, p.$('[data-pl="releer"]'), 60);
  comprobar('con cambios sin guardar, pregunta antes de volver a leer', p.w.document.querySelector('#plVent #pv-t')?.textContent + '|' + p.w.document.querySelector('#plVent [data-pv="si"]')?.textContent, 'Tienes cambios sin guardar|Guardar y seguir');
  await clic(p, p.w.document.querySelector('#plVent [data-pv="cerrar"]'), 60);
  comprobar('si cancela, ni guarda ni lee', llamo('mt_alta_revision_guardar').length + '|' + llamo('mt_alta_releer').length + '|' + p.$('#pl-texto').value, '0|0|Puesto flexible 120 € al mes.');
  await clic(p, p.$('[data-pl="releer"]'), 60);
  await clic(p, p.w.document.querySelector('#plVent [data-pv="si"]'), 150);
  comprobar('y antes de leer dice lo que gasta', /Gasta 100 créditos/.test(p.w.document.querySelector('#plVent')?.textContent || ''), true);
  await clic(p, p.w.document.querySelector('#plVent [data-pv="si"]'), 150);
  comprobar('si acepta, guarda primero y luego lee', llamo('mt_alta_revision_guardar').pop()?.[1].p.texto + '|' + llamo('mt_alta_releer').length, 'Puesto flexible 120 € al mes.|1');
  comprobar('y enseña que está leyendo', /Leyendo tu web/.test(p.$('#vista').textContent) + '|' + p.$$('#pl-fases li').length, 'true|5');
  p.w.close();
  const q = await entrar(cliente({ lectura: ESCANEADA, texto: '', altaWeb: true }));
  await clic(q, q.$('[data-pl="releer"]'), 60);
  await clic(q, q.w.document.querySelector('#plVent [data-pv="si"]'), 120);
  comprobar('sin cambios, solo dice lo que gasta y vuelve a leer', llamo('mt_alta_releer').length, 1);
  q.w.close();
  const r = await entrar(cliente({ lectura: ESCANEADA, texto: '', altaWeb: true, relecturas: 0 }));
  await clic(r, r.$('[data-pl="releer"]'), 80);
  comprobar('sin relecturas hoy: lo dice y no lee', /Hoy ya hemos leído tu web/.test(r.$('#cotoast')?.textContent || '') + '|' + llamo('mt_alta_releer').length, 'true|0');
  r.w.close();
  const s = await entrar(cliente({ estado: 'confirmada', lectura: ESCANEADA, altaWeb: true, puede: false }));
  await clic(s, s.$('nav button[data-v="asistente"]'), 150);
  comprobar('quien solo mira, sin el botón', !!s.$('#pl-estweb') + '|' + !!s.$('[data-pl="releer"]'), 'true|false');
  s.w.close();
});

await seccion('10a · El trato, en «Cómo se ve»', async () => {
  const p = await entrar(cliente({ estado: 'confirmada', instrucciones: 'Ofrece siempre café.' }), { extraJs: 'window.__ = { PL };' });
  await clic(p, p.$('nav button[data-v="asistente"]'), 150);
  await abrirPublicar(p);
  comprobar('lee cómo habla', llamo('mt_asistente_como_habla').length > 0, true);
  comprobar('solo el trato: sin tarjetas, frase ni saludo', p.$$('input[name="pl-lk-trato"]').length + '|' + p.$$('.pl-tipos, #pl-hfr, [data-pl="hablaguarda"]').length, '2|0');
  const u = p.$('input[name="pl-lk-trato"][value="usted"]');
  u.checked = true; u.dispatchEvent(new p.w.Event('change', { bubbles: true }));
  await volverAsistente(p);
  comprobar('15/12: salir a Tu asistente sin guardar pregunta', !!p.w.document.getElementById('crpreg'), true);
  comprobar('23/12: las opciones son salir sin guardar o guardar', [...p.w.document.querySelectorAll('#crpreg button')].map(b => b.textContent).join(), 'Salir sin guardar,Guardar');
  await escape(p);
  comprobar('con Escape se queda y no lo pierde', p.$('input[name="pl-lk-trato"][value="usted"]').checked + '|' + p.w.document.body.dataset.vista, 'true|chatweb');
  await clic(p, p.$('.pl-cwtabs [data-c="chats"]'), 60);
  comprobar('23/12: cambiar de pestaña también pregunta', !!p.w.document.getElementById('crpreg'), true);
  await escape(p);
  await clic(p, p.$('nav button[data-v="plan"]'), 60);
  comprobar('salir sin guardar pregunta', !!p.w.document.getElementById('crpreg'), true);
  await clic(p, p.w.document.querySelector('#crpreg [data-no]'), 250);
  comprobar('23/12: «Guardar» guarda y sigue a donde iba', p.w.document.body.dataset.vista, 'plan');
  await abrirPublicar(p);
  comprobar('guarda solo el trato (lo demás que hubiera escrito se queda)', JSON.stringify(llamo('mt_asistente_como_habla_guardar').pop()?.[1].p), JSON.stringify({ trato: 'usted' }));
  const t2 = p.$('input[name="pl-lk-trato"][value="tu"]');
  t2.checked = true; t2.dispatchEvent(new p.w.Event('change', { bubbles: true }));
  await clic(p, p.$('#pl-guarda [data-pl="guardar"]'), 150);
  comprobar('y dice «Guardado»', p.$('.pl-guarda-txt').textContent, 'Guardado');
  const u3 = p.$('input[name="pl-lk-trato"][value="usted"]'), van = llamo('mt_asistente_como_habla_guardar').length;
  u3.checked = true; u3.dispatchEvent(new p.w.Event('change', { bubbles: true }));
  await clic(p, p.$('.pl-cwtabs [data-c="chats"]'), 60);
  await clic(p, p.w.document.querySelector('#crpreg [data-si]'), 150);
  comprobar('23/12: «Salir sin guardar» sale y no guarda', p.$('.pl-cwtabs .on')?.textContent + '|' + (llamo('mt_asistente_como_habla_guardar').length - van), 'Conversaciones|0');
  // Un aviso del chat con cambios sin guardar en la misma pantalla: pregunta antes de ir a la conversación
  await clic(p, p.$('.pl-cwtabs [data-c="publicar"]'), 150);
  const u4 = p.$('input[name="pl-lk-trato"][value="usted"]'); u4.checked = true; u4.dispatchEvent(new p.w.Event('change', { bubbles: true }));
  p.ev("avIr({ web: true, chat: 'c-aviso' })"); await espera(60);
  comprobar('23/12: un aviso del chat pregunta antes de salir', !!p.w.document.getElementById('crpreg'), true);
  await escape(p); await espera(60);
  comprobar('23/12: y con Escape todo sigue igual', p.$('.pl-cwtabs .on')?.textContent + '|' + (p.w.__.PL.chatAbierto === 'c-aviso'), 'Probar y publicar|false');
  p.ev("avIr({ web: true, chat: 'c-aviso' })"); await espera(60);
  await clic(p, p.w.document.querySelector('#crpreg [data-si]'), 150);
  comprobar('23/12: al salir, va a Conversaciones', p.$('.pl-cwtabs .on')?.textContent, 'Conversaciones');
  // Escape al ir a «Probar y publicar» desde Tu asistente: no queda apuntada esa pestaña
  await clic(p, p.$('nav button[data-v="asistente"]'), 150);
  p.w.__.PL.hablaSucio = true; p.ev('plIrPublicar()'); await espera(60); await escape(p); await espera(60);
  p.w.__.PL.hablaSucio = false; await clic(p, p.$('nav button[data-v="chatweb"]'), 150);
  comprobar('23/12: tras quedarse, Chat web se abre en su pestaña de siempre', p.$('.pl-cwtabs .on')?.textContent, 'Conversaciones');
  await clic(p, p.$('nav button[data-v="chatweb"]'), 150);
  comprobar('ya guardado, sale sin preguntar', !p.w.document.getElementById('crpreg') && p.$('nav button.on')?.dataset.v, 'chatweb');
  await clic(p, p.$('nav button[data-v="asistente"]'), 150);
  comprobar('y al volver a entrar se empieza por «Tu asistente»', p.$('.crm-cab h2').textContent, 'Tu asistente');
  p.w.close();
});

await seccion('06w · Al acabar de leer la web', async () => {
  const c = cliente({ estado: 'leyendo' });
  const p = await entrar(c);
  comprobar('mientras lee, «Leyendo tu web» con sus fases', /Leyendo tu web/.test(p.$('#vista').textContent) + '|' + p.$$('#pl-fases li').length, 'true|5');
  c.st.estado = 'revisar';
  await p.ev('plTic()'); await espera(80);
  comprobar('y vuelve con los datos y lo que sabe', !!p.$('#pl-ficha') + '|' + /Despacho: 350/.test(p.$('#pl-texto')?.value || ''), 'true|true');
  p.w.close();
  const w = await entrar(cliente(), { extraJs: 'window.__PL = PL;' });
  // Una carga que acaba después de cambiar de empresa no pinta en la nueva
  await w.ev("__PL.alta = null; window.__carga = plAsistente(true); __PL.slug = 'otra-empresa';");
  await espera(120);
  comprobar('una carga de otra empresa no se queda en esta', w.ev('__PL.alta === null'), true);
  w.w.close();
});

await seccion('06w · Confirmar desde Tu asistente: salir de «Probar y publicar» con cambios pregunta', async () => {
  // 1. «Confirmar y poner en marcha» no tira lo que se ha cambiado en «Publicar» sin guardar
  const p = await entrar(cliente());
  await abrirPublicar(p);
  const u = p.$('input[name="pl-lk-trato"][value="usted"]'); u.checked = true; u.dispatchEvent(new p.w.Event('change', { bubbles: true }));
  await clic(p, p.$('[data-pl="color"][data-c="#7C5CFF"]'), 40);
  await volverAsistente(p);
  comprobar('15/12: salir de Probar y publicar con cambios pregunta', !!p.w.document.getElementById('crpreg'), true);
  await clic(p, p.w.document.querySelector('#crpreg [data-si]'), 150);
  await clic(p, p.$('[data-pl="confirmar"]'), 150);
  await espera(120);
  comprobar('confirma', llamo('mt_alta_confirmar').length, 1);
  comprobar('y lleva a Chat web › Probar y publicar, a la línea', p.$('nav button.on')?.dataset.v + '|' + p.$('.pl-cwtabs .on')?.textContent + '|' + !!p.$('#pl-linea'), 'chatweb|Probar y publicar|true');
  comprobar('sin guardar nada de lo que se descartó', llamo('mt_asistente_como_habla_guardar').length, 0);
  p.w.close();
});

await seccion('470 · Enlaces #asistente/sabe y #asistente/habla', async () => {
  const base = 'https://panel.simpliaspain.com/staging/';
  const a = await entrar(cliente({ estado: 'confirmada' }), { url: base + '#asistente/sabe' });
  comprobar('#asistente/sabe abre Tu asistente, con Lo que sabe', a.$('nav button.on')?.dataset.v + '|' + !!a.$('#pl-l-texto'), 'asistente|true');
  comprobar('y quita el # de la dirección', a.w.location.hash, '');
  a.w.close();
  const b = await entrar(cliente(), { url: base + '#asistente/habla' });
  comprobar('#asistente/habla abre Chat web › Probar y publicar, con el trato', b.$('nav button.on')?.dataset.v + '|' + !!b.$('#pl-sec-look input[name="pl-lk-trato"]'), 'chatweb|true');
  b.w.close();
});

/* ---------- Alta sin web (SQL 500), WhatsApp (502) y Tu equipo (503). 06w: sin la lista de primeros pasos (501) ---------- */
function conAlta(o = {}){
  const plan = o.plan || 'gratis', c = cliente({ ...o, plan });
  const al = { estado: o.estado || 'revisar', autoHecha: false };
  const wa = { estado: 'borrador', datos: {} };   // 579: empieza vacío
  const eq = { personas: [{ user_id: 'u1', nombre: 'Ana', email: 'ana@gratis.es', rol: 'editar', yo: true, principal: true, entro: true }] };
  const base = c.rpc;
  c.rpc = (fn, a) => {
    switch (fn){
      case 'mt_alta_estado': if (al.estado === 'sin_web' || al.estado === 'leyendo'){ LLAMADAS.push([fn, a]); return { ok: true, autoservicio: true, slug: 'gratis-es', estado: al.estado, lectura: {} }; } break;
      case 'mt_alta_web_poner': LLAMADAS.push([fn, a]); al.estado = 'leyendo'; return { ok: true, autoservicio: true, estado: 'leyendo' };
      case 'mt_whatsapp_solicitud': LLAMADAS.push([fn, a]); return { ok: true, plan_ok: plan !== 'gratis', estado: wa.estado, enviada_en: null, datos: { ...wa.datos }, faltan: [], puede_cambiar: true };
      case 'mt_whatsapp_solicitud_guardar': LLAMADAS.push([fn, a]); Object.assign(wa.datos, a.p); if (a.p_enviar) wa.estado = 'enviada';
        return { ok: true, plan_ok: true, estado: wa.estado, enviada_en: a.p_enviar ? ahora() : null, datos: { ...wa.datos }, faltan: [], puede_cambiar: true };
      case 'mt_equipo': LLAMADAS.push([fn, a]); return { ok: true, plan, max: plan === 'red' ? 5 : 1, hay: eq.personas.length, manda: true, puede_invitar: plan === 'red' && eq.personas.length < 5, personas: eq.personas };
      case 'mt_equipo_rol': LLAMADAS.push([fn, a]); eq.personas.find(x => x.user_id === a.p_user).rol = a.p_rol; return { ok: true, plan, max: 5, hay: eq.personas.length, manda: true, puede_invitar: true, personas: eq.personas };
    }
    return base(fn, a);
  };
  return { ...c, al, wa, eq };
}
const VISTA_DE = p => p.w.document.body.dataset.vista;   // 06o: la lista y los pasos van con «Tu asistente» marcado en el menú

await seccion('Sin web (SQL 500): «Pon tu web» arriba y Ajústalo tapado', async () => {
  const c = conAlta({ estado: 'sin_web' });
  const p = await entrar(c); await espera(150);
  comprobar('entra en Tu asistente', p.$('nav button.on')?.dataset.v + '|' + p.$('#vista h2')?.textContent, 'asistente|Tu asistente');
  comprobar('15/12: en Tu asistente, sin la prueba al lado', !!p.$('#pl-vista'), false);
  await abrirPublicar(p);
  comprobar('06l: en Probar y publicar, el chat con su saludo, apagado', !!p.$('.pl-vista-tapada .pl-ventana') && p.$('#pl-vtxt').disabled
    && /Hola, ¿en qué te puedo ayudar\?/.test(p.$('#pl-lado').textContent), true);
  comprobar('06o: dice qué falta para preguntarle', p.$('#pl-lado-txt')?.textContent + '|' + p.$('#pl-vtxt').placeholder + '|' + /Primero dile a tu asistente cuál es tu web/.test(p.$('#vista .pl-principal').textContent),
    'Tu asistente ya saluda. Pon tu web y podrás preguntarle por tus precios y horarios.|Disponible cuando leamos tu web|true');
  await clic(p, p.$('#vista .pl-principal [data-pl="parte"]'), 150);
  comprobar('06l: «Tu asistente» con su propio icono (no el destello de «Pregúntame»)', !!p.$('nav button[data-v="asistente"] svg rect'), true);
  comprobar('la caja grande «Pon tu web», con «No tengo web»', /Pon tu web/.test(p.$('.pp-web')?.textContent || '') && !!p.$('[data-pp="sinweb"]'), true);
  comprobar('sin «Lo que sabe» hasta tener algo', !!p.$('#pl-l-texto'), false);
  foto(p, 'asistente-sinweb');
  p.$('#pp-web').value = 'gratis';
  p.$('form[data-pp="webform"]').dispatchEvent(new p.w.Event('submit', { bubbles: true, cancelable: true })); await espera(80);
  comprobar('una web sin dominio no se manda', llamo('mt_alta_web_poner').length, 0);
  p.$('#pp-web').value = 'https://www.gratis.es';
  p.$('form[data-pp="webform"]').dispatchEvent(new p.w.Event('submit', { bubbles: true, cancelable: true })); await espera(150);
  comprobar('pone la web (sin https://)', llamo('mt_alta_web_poner').pop()?.[1].p_web, 'www.gratis.es');
  comprobar('y enseña las fases de la lectura', p.$$('#pl-fases li').length, 5);
  p.w.close();
});

await seccion('06l: logo del chat (SQL 505), en «Cómo se ve»', async () => {
  const c = conAlta({ estado: 'revisar' });
  const p = await entrar(c); await espera(150);
  await abrirPublicar(p);
  comprobar('«Subir tu logo»', !!p.$('#pl-sec-look #pl-logo') && /Subir tu logo/.test(p.$('.pl-logo').textContent), true);
  foto(p, 'asistente-publicar');
  await p.ev("plLogoSubir(new Blob(['x'], { type: 'image/webp' }), 'image/webp')"); await espera(150);
  const sub = INVOCADAS.find(x => x[0] === 'storage.upload')?.[1];
  comprobar('sube a «chat-logos», en la carpeta de su empresa', sub?.b + '|' + /^gratis-es\/logo-\d{13}\.webp$/.test(sub?.ruta) + '|' + sub?.tipo, 'chat-logos|true|image/webp');
  comprobar('y lo pone en el chat con esa ruta', llamo('mt_chat_web_logo_guardar').pop()?.[1].p_ruta, sub?.ruta);
  comprobar('sale al momento en Ajústalo y en «Cómo se ve»', p.$('.pl-vcab img.pl-vlogo')?.src === c.st.logo && p.$('.pl-logo img')?.src === c.st.logo && /Cambiar el logo/.test(p.$('.pl-logo').textContent), true);
  await clic(p, p.$('[data-pl="logoquita"]'), 150);
  comprobar('«Quitar»: lo quita del chat y borra el archivo', llamo('mt_chat_web_logo_guardar').pop()?.[1].p_ruta === '' && INVOCADAS.find(x => x[0] === 'storage.remove')?.[1].l[0] === sub?.ruta
    && !p.$('.pl-vcab img'), true);
  comprobar('después de cambiar el logo, sigue en «Probar y publicar»', p.$('.crm-cab h2')?.textContent + '|' + p.$('.pl-cwtabs .on')?.textContent, 'Chat de la web|Probar y publicar');
  p.w.close();
});

await seccion('10c (SQL 543): precios que chocan, sin avisos', async () => {
  const p = await entrar(conAlta({ estado: 'confirmada' }));
  await clic(p, p.$('nav button[data-v="asistente"]'), 150);
  comprobar('no pregunta qué precio vale ni lo pide al servidor', /varios precios|No hace falta|U otro precio/.test(p.$('#vista').textContent) + '|' + llamo('mt_alta_avisos').length + '|' + !!p.$('[data-pl="precio"], [data-pl="avisono"]'), 'false|0|false');
  await abrirPublicar(p);
  comprobar('15/12: la prueba se llama «Pruébalo» (en Chat web)', p.$('#pl-prueba-t')?.textContent, 'Pruébalo');
  p.w.close();
});

await seccion('06m (c5): formulario de contacto en Ajústalo cuando el agente no sabe algo', async () => {
  const p = await entrar(cliente({ estado: 'confirmada' }), { respuestaChat: (u, b) => /contactéis/.test(b.texto || '')
    ? { ok: true, texto: 'Apuntado. El equipo te contactará pronto.' } : { ok: true, texto: 'Eso no lo sé.', no_sabe: true } });
  await abrirPublicar(p);
  await preguntar(p, '¿Me hacéis un 50 % de descuento?');
  const f = p.$('#pl-vlista form.pl-vcontacto');
  comprobar('sale el formulario debajo de la respuesta', !!f && /Quieres que te contacten/.test(f.textContent), true);
  f.elements.c.value = 'hola';
  f.requestSubmit(); await espera(60);
  comprobar('sin correo ni teléfono no se manda', FETCH.filter(x => /contactéis/.test(x[1]?.texto || '')).length, 0);
  const f2 = p.$('#pl-vlista form.pl-vcontacto');
  f2.elements.n.value = 'Marta'; f2.elements.c.value = 'marta@ejemplo.es';
  f2.requestSubmit(); await espera(150);
  comprobar('se manda como un mensaje más del chat (el flujo lo apunta como lead)', FETCH.at(-1)?.[1].texto, 'Quiero que me contactéis. Me llamo Marta. Mi contacto: marta@ejemplo.es');
  comprobar('y el formulario se va', !!p.$('#pl-vlista form.pl-vcontacto'), false);
  p.w.close();
});

await seccion('06w · Conexiones (Individual del alta): «Quiero WhatsApp» abre su formulario', async () => {
  const c = conAlta({ plan: 'centro', estado: 'confirmada' });
  const p = await entrar(c); await espera(150);
  comprobar('11c: Individual, sin Tu equipo en el menú', visibles(p).includes('equipo'), false);
  await clic(p, p.$('nav button[data-v="ajustes"]'), 200);
  comprobar('15/12: ni en Configuración', !!p.$('[data-aj="equipo"]'), false);
  await clic(p, p.$('nav button[data-v="convs"]'), 250);
  comprobar('no lo pide sin datos', llamo('mt_conexion_pedir').length, 0);
  comprobar('15/12: el formulario se abre en la pantalla WhatsApp', VISTA_DE(p) + '|' + p.$('nav button.on')?.dataset.v + '|' + !!p.$('#pp-wa'), 'convs|convs|true');
  comprobar('sin pasos', !!p.$('#vista [data-pp="marcar"], #vista [data-pp="siguiente"]'), false);
  foto(p, 'conexiones-whatsapp');
  comprobar('15/12: empieza vacío (ni el número del registro) y sin nombre, foto, horario ni notas', p.$('#pp-wa-numero')?.value + '|' + p.$$('#pp-wa input:checked').length + '|' + !!p.$('#pp-wa-nombre, #pp-wa-foto, #pp-wa-horario, #pp-wa-nota'), '|0|false');
  escribir(p.w, p.$('#pp-wa-numero'), '+34600111222');
  await espera(1000);
  comprobar('se guarda solo al dejar de escribir', JSON.stringify(llamo('mt_whatsapp_solicitud_guardar').pop()?.[1].p), JSON.stringify({ numero: '+34600111222' }));
  p.$('#pp-wa-numero').dispatchEvent(new p.w.FocusEvent('focusout', { bubbles: true }));
  comprobar('15/12: el número, con espacios para leerlo', p.$('#pp-wa-numero').value, '+34 600 111 222');
  comprobar('sin «¿Tienes Meta Business?»', !!p.$('input[name="pp-tiene_meta"]'), false);
  await clic(p, p.$('[data-pp="waenviar"]'), 120);
  comprobar('con huecos no se envía y dice qué falta', /Te falta: si ese número ya tiene whatsapp/.test(p.$('#pp-wa-err')?.textContent || '') && !llamo('mt_whatsapp_solicitud_guardar').some(x => x[1].p_enviar), true);
  const marca = (n, v) => { const r = p.$(`input[name="pp-${n}"][value="${v}"]`); r.checked = true; r.dispatchEvent(new p.w.Event('change', { bubbles: true })); };
  comprobar('hasta decir si ya tiene WhatsApp, nada de Meta', !!p.$('#pp-wa-mid') + '|' + !!p.$('input[name="pp-verificada"]'), 'false|false');
  marca('tiene_whatsapp', 'business'); await espera(150);
  comprobar('con «Sí, Business»: si está verificado, su empresa, el identificador y la guía', !!p.$('#pp-wa-mid') + '|' + p.$$('input[name="pp-verificada"]').map(x => x.value).join(), 'true|si,no,no_se');
  comprobar('la guía da el identificador de SimpliaSpain en Meta', /850938577861320/.test(p.$('.pp-guia')?.textContent || '') && !/te lo mandamos/.test(p.$('#pp-wa').textContent), true);
  let copiado = '';
  Object.defineProperty(p.w.navigator, 'clipboard', { value: { writeText: async t => { copiado = t; } }, configurable: true });
  await clic(p, p.$('[data-pp="copiasocio"]'), 60);
  comprobar('y «Copiar» lo copia', copiado, '850938577861320');
  await clic(p, p.$('[data-pp="wameta"][data-v="sin_meta"]'), 150);
  comprobar('«No tengo Meta Business»: no pide lo de Meta y se guarda como sin_meta', !!p.$('#pp-wa-mid') + '|' + llamo('mt_whatsapp_solicitud_guardar').pop()?.[1].p.verificada + '|' + !!p.$('[data-pp="wameta"][data-v=""]'), 'false|sin_meta|true');
  await clic(p, p.$('[data-pp="wameta"][data-v=""]'), 150);
  comprobar('y «Sí tengo Meta Business» lo vuelve a pedir', !!p.$('#pp-wa-mid') + '|' + llamo('mt_whatsapp_solicitud_guardar').pop()?.[1].p.verificada, 'true|');
  marca('tiene_whatsapp', 'nuevo'); await espera(150);
  comprobar('número nuevo: nada de Meta, le ayudamos a crearlo', !!p.$('#pp-wa-mid') + '|' + /te ayudamos a crearla/.test(p.$('#pp-wa').textContent), 'false|true');
  await clic(p, p.$('[data-pp="waenviar"]'), 200);
  const env = llamo('mt_whatsapp_solicitud_guardar').pop()?.[1];
  comprobar('envía a SimpliaSpain', env?.p_enviar, true);
  comprobar('y lo enseña enviado', /Enviado/.test(p.$('#cx-det .pl-estado')?.textContent || ''), true);
  await clic(p, p.$('nav button[data-v="latido"]'), 100);
  await clic(p, p.$('nav button[data-v="convs"]'), 250);
  comprobar('15/12: al volver, WhatsApp pedido: la pantalla dice que está enviado', /Enviado|Lo pediste/.test(p.$('#cx-det')?.textContent || ''), true);
  p.w.close();
});

await seccion('Tu equipo (Equipo): ver, cambiar acceso e invitar', async () => {
  const c = conAlta({ plan: 'red' });
  c.eq.personas.push({ user_id: 'u2', nombre: 'Luis', email: 'luis@gratis.es', rol: 'mirar', yo: false, principal: false, entro: false });
  const p = await entrar(c); await espera(150);
  comprobar('15/12: ya no está en el menú', !p.$('nav button[data-v="equipo"]'), true);
  p.ev('irA("equipo")'); await espera(200);   // los enlaces viejos a #equipo
  comprobar('15/12: #equipo lleva a Configuración › Tu equipo', p.$('nav button.on')?.dataset.v + '|' + p.$('[data-aj="equipo"]')?.classList.contains('on'), 'ajustes|true');
  await clic(p, p.$('[data-aj="general"]'), 150);
  await clic(p, p.$('[data-aj="equipo"]'), 200);
  comprobar('15/12: el apartado se abre desde el menú de Configuración', !!p.$('#aj-equipo .eq-tabla'), true);
  comprobar('lista las personas', p.$$('.eq-tabla tbody tr').length, 2);
  comprobar('06w: ya no marca ningún paso', llamo('mt_primeros_marcar').length + llamo('mt_primeros_pasos').length, 0);
  comprobar('quien no ha entrado tiene Reenviar', !!p.$('[data-eq="reenviar"][data-u="u2"]'), true);
  const sel = p.$('select[data-eq="rol"][data-u="u2"]'); sel.value = 'editar'; sel.dispatchEvent(new p.w.Event('change', { bubbles: true })); await espera(120);
  comprobar('cambia el acceso', JSON.stringify(llamo('mt_equipo_rol').pop()?.[1]), JSON.stringify({ p_slug: 'gratis-es', p_user: 'u2', p_rol: 'editar' }));
  p.w.supabase.auth.getSession = async () => ({ data: { session: { access_token: 'tok' } }, error: null });
  const enviados = [];
  p.w.fetch = async (u, o) => { enviados.push([u, JSON.parse(o.body), o.headers]); return { ok: true, json: async () => ({ ok: true, email: 'eva@gratis.es' }) }; };
  const f = p.$('form[data-eq="form"]');
  p.$('#eq-nombre').value = 'Eva'; p.$('#eq-email').value = 'no-es-correo';
  f.dispatchEvent(new p.w.Event('submit', { bubbles: true, cancelable: true })); await espera(80);
  comprobar('un correo malo no se manda', enviados.length, 0);
  p.$('#eq-email').value = ' Eva@Gratis.es ';
  p.$('input[name="eq-rol"][value="mirar"]').checked = true;
  f.dispatchEvent(new p.w.Event('submit', { bubbles: true, cancelable: true })); await espera(200);
  comprobar('invita por n8n', enviados[0]?.[0], 'https://simpliaspain-n8n.mruvi8.easypanel.host/webhook/mt/panel/equipo');
  comprobar('con nombre, correo, acceso y la dirección de staging', JSON.stringify(enviados[0]?.[1]), JSON.stringify({ accion: 'invitar', nombre: 'Eva', email: 'eva@gratis.es', rol: 'mirar', slug: 'gratis-es', base: 'https://panel.simpliaspain.com/staging/' }));
  comprobar('y con la sesión', enviados[0]?.[2]?.Authorization, 'Bearer tok');
  p.$('#eq-nombre').value = 'Otra'; p.$('#eq-nombre').dispatchEvent(new p.w.Event('input', { bubbles: true }));
  await clic(p, p.$('nav button[data-v="latido"]'), 200);
  comprobar('15/12: escribir una invitación no cuenta como ajuste sin guardar (sale sin preguntar)', p.$('nav button.on')?.dataset.v, 'latido');
  p.w.close();
});

await seccion('Configuración › Avisos: Resumen por correo (SQL 531)', async () => {
  const prueba = async (estado, puede) => {
    const c = cliente({ plan: 'centro', estado: 'confirmada' }), base = c.rpc;
    let st = { ok: true, tipo: estado, activo: true, cuando: 'El día 1 de cada mes a las 9:00', para: ['ana@gratis.es', 'luis@gratis.es'], puede_cambiar: puede };
    c.rpc = (fn, a) => fn === 'mt_resumen_estado' ? (LLAMADAS.push([fn, a]), st)
      : fn === 'mt_resumen_ajustar' ? (LLAMADAS.push([fn, a]), st = { ...st, activo: a.p_activo }) : base(fn, a);
    const p = await entrar(c);
    await clic(p, p.$('nav button[data-v="ajustes"]'), 200);
    await clic(p, p.$('[data-aj="avisos"]'), 200);
    return p;
  };
  let p = await prueba('mensual', true);
  const t = p.$('#aj-resumen')?.textContent.replace(/\s+/g, ' ') || '';
  comprobar('sale la fila con cuándo llega', /Resumen por correo.*Resumen del mes.*El día 1 de cada mes a las 9:00/.test(t), true);
  comprobar('y a quién', /Llega a: ana@gratis\.es, luis@gratis\.es/.test(t), true);
  const x = p.$('#aj-res-on'); x.checked = false; x.dispatchEvent(new p.w.Event('change', { bubbles: true })); await espera(120);
  comprobar('el interruptor lo apaga', JSON.stringify(llamo('mt_resumen_ajustar').pop()?.[1]), JSON.stringify({ p_slug: 'gratis-es', p_activo: false }));
  comprobar('y se queda apagado', p.$('#aj-res-on')?.checked, false);
  p.w.close();
  p = await prueba('diario', false);
  comprobar('quien solo mira: interruptor desactivado', p.$('#aj-res-on')?.disabled, true);
  p.w.close();
  p = await prueba(null, true);
  comprobar('sin resumen en su plan no sale nada', p.$('#aj-resumen')?.textContent.trim(), '');
  p.w.close();
});

/* 26/12 (SQL 713): los fallos de la pantalla del CRM (20 a 28 y 30). «crmDe» imita la base: d es lo que devuelve
   mt_crm_estado y fns cambia lo que contesta cada función. */
const ETAPAS = [{ id: 'p1', nombre: 'Ventas', etapas: [{ id: 'e1', nombre: 'Nuevo' }, { id: 'e2', nombre: 'Visita' }] }, { id: 'p2', nombre: 'Socios', etapas: [{ id: 'e9', nombre: 'Interés' }] }];
const crmCon = (mas = {}) => ({ tipo: 'hubspot', activo: true, en_pausa: false, estado: 'ok', probado: true, cuenta: 'Mi HubSpot', token_pista: 'ab12', opciones: { negocio: true, pipeline: 'p1', etapa: 'e2' }, catalogo: { pipelines: ETAPAS }, catalogo_en: '2026-12-26T10:00:00Z', ...mas });
const crmDe = (conexion, mas = {}, fns = {}, op = {}) => {
  const c = cliente({ plan: 'red', estado: 'confirmada', ...op }), base = c.rpc;
  c.d = { ok: true, modulo: true, disponible: true, puede_cambiar: true, conexion, cuentas: {}, envios: [], ...mas };
  c.rpc = async (fn, a) => {
    if (fns[fn]){ LLAMADAS.push([fn, a]); return fns[fn](a, c); }
    return fn === 'mt_crm_estado' ? structuredClone(c.d) : fn === 'mt_crm_releer' ? { ok: true, leyendo: false } : base(fn, a);
  };
  return c;
};
const verCrm = async (...x) => { const c = crmDe(...x), p = await entrar(c, { extraJs: 'window.__PL = PL; window.__CRMX = async () => { PL.crm = await plCrmCargar(PL.slug); ccrRepintar(); };' }); await cx(p, 'crm'); p.c = c; p.t = () => p.$('#ccr')?.textContent.replace(/\s+/g, ' ') || ''; p.estado = () => { const e = p.$('#ccr .pl-concab .pl-estado'); return e?.textContent + '|' + (e?.className.replace('pl-estado', '').trim() || ''); }; return p; };
const aviso26 = p => [...p.w.document.querySelectorAll('body *')].filter(x => !x.children.length).map(x => x.textContent).join(' ');

await seccion('26/12 · CRM: el estado dice la verdad (20, 23)', async () => {
  const casos = [
    [crmCon(), {}, 'Enviando leads|ok'], [crmCon(), { fallidos: 2 }, 'Con fallos|mal'], [crmCon(), { reintentando: 1 }, 'Reintentando|'],
    [crmCon({ estado: 'fallando', detalle: 'HTTP 500' }), {}, 'Con fallos|mal'], [crmCon({ estado: 'token_rechazado' }), {}, 'Hay que volver a conectar|mal'],
    [crmCon({ activo: false, en_pausa: true }), {}, 'En pausa|'], [crmCon({ activo: false }), {}, 'Probado, sin enviar|'],
    [crmCon({ activo: false, probado: false }), {}, 'Sin probar|'], [crmCon({ activo: false, estado: 'sin_probar', probado: false }), {}, 'Sin probar|'],
    [crmCon({ opciones: { negocio: false, etapa_falta: true } }), {}, 'Falta elegir la etapa|mal'], [crmCon({ espera_hasta: '2026-12-26T18:00:00Z' }), {}, 'Esperando a HubSpot|']];
  const p = await verCrm(crmCon());
  for (const [con, cuentas, sale] of casos){
    p.c.d.conexion = con; p.c.d.cuentas = cuentas;
    await p.w.__CRMX(); await espera(20);
    comprobar(sale.split('|')[0], p.estado() + '|' + p.ev("cxFilas().find(f => f.id === 'crm').est").replace(/<[^>]*>/g, ''), sale + '|' + sale.split('|')[0]);
  }
  p.w.close();
  const s = await verCrm(crmCon({ activo: false, probado: false }));
  comprobar('sin haber enviado la prueba, ni «salió bien» ni «Enviar mis leads»', /salió bien/.test(s.t()) + '|' + !!s.$('#ccr [data-pl="crmactivo"]'), 'false|false');
  s.w.close();
  const fallidos = [1, 2].map(i => ({ id: i, tipo: 'lead', estado: 'fallido', nombre: 'Viejo ' + i, error: 'HubSpot dice que no', creado_en: '2026-12-01T10:00:00Z', intentos: 6 }));
  const buenos = Array.from({ length: 14 }, (_, i) => ({ id: 50 + i, tipo: 'lead', estado: 'enviado', nombre: 'Bueno', creado_en: '2026-12-20T10:00:00Z', intentos: 1 }));
  const f = await verCrm(crmCon(), { cuentas: { fallidos: 2, enviados_30d: 14 }, envios: [{ id: 90, tipo: 'lead', estado: 'descartado', error: 'lead_borrado', nombre: 'Ido', creado_en: '2026-12-25T10:00:00Z' }, ...buenos, ...fallidos] });
  comprobar('los fallidos se ven aunque haya muchos después, con su porqué', /Viejo 1/.test(f.t()) && /Viejo 2/.test(f.t()) && /HubSpot dice que no/.test(f.t()), true);
  comprobar('y lo no enviado dice por qué', /se borró el lead/.test(f.t()), true);
  f.w.close();
});

await seccion('26/12 · CRM: guardar y probar (21, 22, 25)', async () => {
  let malo = true;
  const p = await verCrm(null, {}, {
    mt_crm_guardar: (a, c) => { if (malo) return { ok: false, error: 'token_no_valido' };
      c.d.conexion = crmCon({ activo: false, estado: 'sin_probar', probado: false, catalogo: null, opciones: a.p_datos.opciones }); c.d.cuentas = { verificando: 1 }; return structuredClone(c.d); },
    mt_crm_probar: (a, c) => { c.d.conexion = { ...c.d.conexion, estado: 'ok', probado: true }; c.d.cuentas = {}; c.d.envios = [{ id: 7, tipo: 'prueba', estado: 'enviado', nombre: 'Prueba SimpliaSpain', creado_en: ahora(), intentos: 1 }]; return { ok: true, id: 7 }; } });
  await clic(p, p.$('#ccr [data-pl="crmelegir"][data-t="hubspot"]'), 80);
  p.$('#ccr-token').value = 'pat-de-prueba-123456'; p.$('#ccr-negocio').click();
  await clic(p, p.$('#mbox [data-pl="crmguardar"]'), 80);
  comprobar('21: si falla, la clave pegada y la casilla siguen', p.$('#ccr-token').value + '|' + p.$('#ccr-negocio').checked + '|' + p.$('#mbox [data-pl="crmguardar"]').disabled, 'pat-de-prueba-123456|true|false');
  malo = false;
  await clic(p, p.$('#mbox [data-pl="crmguardar"]'), 80);
  comprobar('mientras, «Comprobando…»', p.estado(), 'Comprobando…|');
  p.c.d.conexion = { ...p.c.d.conexion, estado: 'sin_probar', catalogo: { pipelines: ETAPAS } }; p.c.d.cuentas = {};
  await espera(2300);
  comprobar('22: se vuelve a abrir con el negocio marcado y las etapas', p.$('#modal').style.display + '|' + p.$('#ccr-negocio')?.checked + '|' + p.$('#ccr-etapa')?.options.length, 'block|true|2');
  p.$('#ccr-etapa').value = 'e2';
  await clic(p, p.$('#mbox [data-pl="crmguardar"]'), 80);
  comprobar('se guarda con su etapa', JSON.stringify(llamo('mt_crm_guardar').pop()[1].p_datos.opciones), JSON.stringify({ negocio: true, pipeline: 'p1', etapa: 'e2' }));
  comprobar('25: y prueba siempre', llamo('mt_crm_probar').length, 1);
  await espera(2300);
  comprobar('20: ahora sí', p.estado() + '|' + /La prueba salió bien/.test(p.t()) + '|' + !!p.$('#ccr [data-pl="crmactivo"][data-on="1"]'), 'Probado, sin enviar||true|true');
  p.w.close();
  const w = await verCrm(null, {}, { mt_crm_guardar: (a, c) => { c.d.conexion = crmCon({ tipo: 'webhook', url: a.p_datos.url, secreto: 'sss', activo: false, estado: 'sin_probar', probado: false, opciones: {}, catalogo: null }); return structuredClone(c.d); },
    mt_crm_probar: () => ({ ok: false, error: 'demasiadas_pruebas' }) });
  await clic(w, w.$('#ccr [data-pl="crmelegir"][data-t="webhook"]'), 80);
  w.$('#ccr-url').value = 'https://hooks.zapier.com/x'; await clic(w, w.$('#mbox [data-pl="crmguardar"]'), 100);
  comprobar('25: un webhook guardado no sale «Sin conectar», aunque la prueba no salga', w.estado() + '|' + w.$('#modal').style.display, 'Sin probar||none');
  // 28
  w.c.d.conexion.secreto = 'nuevo';
  await clic(w, w.$('#ccr [data-pl="crmelegir"]'), 80);
  w.$('#ccr-url').value = 'https://hook.make.com/otra';
  await clic(w, w.$('#mbox [data-pl="crmsecreto"]'), 60);
  comprobar('28: pregunta antes', !!w.$('#crpreg'), true);
  await clic(w, w.$('#crpreg [data-si]'), 100);
  comprobar('28: con el secreto nuevo, la dirección escrita sigue', w.$('#ccr-url').value, 'https://hook.make.com/otra');
  w.w.close();
});

await seccion('26/12 · CRM: reintentar, «Comprobando…» y otra empresa (24, 26, 27)', async () => {
  const malo = { id: 5, tipo: 'lead', estado: 'fallido', nombre: 'Luis', error: 'dato malo', creado_en: ahora(), intentos: 6 };
  const p = await verCrm(crmCon(), { cuentas: { fallidos: 1 }, envios: [malo] }, { mt_crm_reintentar: (a, c) => { c.d.envios = [{ ...malo, estado: 'pendiente', intentos: 0 }]; return { ok: true, reintentados: 1 }; } });
  await clic(p, p.$('#ccr [data-pl="crmreintentar"]'), 100);
  comprobar('24: no canta victoria', /Reintento hecho|Enviado\./.test(aviso26(p)), false);
  p.c.d.envios = [{ ...malo, error: 'sigue sin valer' }]; await espera(2300);
  comprobar('24: si vuelve a fallar, lo dice', /No ha salido bien: sigue sin valer/.test(aviso26(p)), true);
  p.w.close();
  const q = await verCrm(crmCon({ activo: false, probado: false }), { cuentas: { verificando: 1 } });
  comprobar('26: se entra comprobando', q.estado(), 'Comprobando…|');
  q.c.d.cuentas = {}; await espera(3400);
  comprobar('26: y se pone al día sola', q.estado(), 'Sin probar|');
  q.w.close();
  let suelta; const r = await verCrm(crmCon(), {}, { mt_crm_guardar: () => new Promise(f => { suelta = f; }) });
  await clic(r, r.$('#ccr [data-pl="crmactivo"][data-on="0"]'), 30);
  Object.assign(r.w.__PL, { slug: 'otra-empresa', crm: null }); suelta({ ok: true, conexion: crmCon({ cuenta: 'La de antes' }) }); await espera(60);
  comprobar('27: la respuesta de una empresa no se queda en la otra', r.w.__PL.crm === null, true);
  r.w.close();
});

await seccion('26/12 · CRM: pausa, sin plan, solo mirar y el enlace del correo (2, 30, 31, 33)', async () => {
  const p = await verCrm(crmCon({ activo: false, en_pausa: true }), { cuentas: { esperando_token: 3 } });
  comprobar('en pausa dice cuántos hay guardados', /Hay 3 leads sin enviar\. Salen solos al pulsar «Enviar mis leads»/.test(p.t()), true);
  await clic(p, p.$('#ccr [data-pl="crmquitar"]'), 60);
  comprobar('y al desconectar, qué pasa con ellos', /Hay 3 leads sin enviar: se guardan y salen si vuelves/.test(p.$('#crpreg')?.textContent || ''), true);
  p.w.close();
  const s = await verCrm(null, { cuentas: { esperando_token: 1 } });
  comprobar('sin conexión también', /Hay 1 lead sin enviar\. Sale solo cuando conectes/.test(s.t()), true);
  s.w.close();
  const b = await entrar(crmDe(crmCon({ activo: false }), { modulo: false, disponible: false, motivo: 'plan_sin_crm' }, {}, { plan: 'centro' }));
  await b.ev("plIrConexiones('crm')"); await espera(200);
  comprobar('31: sin el plan, se ve y solo se puede quitar', b.$$('#ccr [data-pl]').map(x => x.dataset.pl).join() + '|' + /Tu plan ya no incluye el CRM/.test(b.$('#ccr')?.textContent), 'crmquitar|true');
  b.w.close();
  const v = await verCrm(crmCon({ tipo: 'webhook', url: 'hooks.zapier.com', opciones: {}, catalogo: null }), {}, {}, { puede: false });
  comprobar('33: quien solo mira ve el dominio y ningún botón', /Webhook a hooks\.zapier\.com/.test(v.t()) + '|' + v.$$('#ccr [data-pl]').length, 'true|0');
  v.w.close();
  const e = await entrar(crmDe(crmCon()));
  e.w.location.hash = '#crm'; const hecho = await e.ev('plVueltaPago()'); await espera(200);
  comprobar('30: …/#crm abre el CRM en Configuración', hecho + '|' + !!e.$('#ccr') + '|' + e.w.location.hash, 'true|true|');
  e.w.close();
  const a = await entrar(crmDe(crmCon({ tipo: 'pipedrive', opciones: { crear: 'lead' } }), {}, {}, { plan: 'a_medida', auto: false }));
  a.w.location.hash = '#crm'; await a.ev('plVueltaPago()'); await espera(300);
  comprobar('30: y en A medida, la ficha de su CRM', heroDe(a) + '|' + !!a.$('#ccr'), 'Conectado|true');
  a.w.close();
});

// 26/12 (SQL 720): dar de alta una empresa a medida desde el panel, sin Altas y sin Claude
await seccion('720 · Nueva empresa a medida: crearla, montarla y encenderla', async () => {
  const mk = (o = {}) => {
    const c = cliente({ plan: 'a_medida', estado: 'revisar', operador: true, ...o }), base = c.rpc;
    const s = c.s = { en: 'gratis-es', nueva: !!o.nueva, abierto: false, marcha: false, conf: false, falta: false };
    c.rpc = async (fn, a) => {
      if (fn === 'mt_ver_como'){ s.en = a.p_slug; s.abierto = a.p_modo === 'escritura'; LLAMADAS.push([fn, a]); return true; }
      if (fn === 'mt_mi_config') return [{ ...base(fn, a)[0], rol: o.operador === false ? 'admin' : 'operador', slug: s.en, nombre: s.en === 'gratis-es' ? 'Simplia' : 'Coworking Sol', puede_escribir: o.operador === false || s.abierto }];
      if (fn === 'mt_cuentas_panel') return { cuentas: [], empresas: [] };
      if (fn === 'mt_mis_clientes') return [{ slug: 'simplia', nombre: 'Simplia' }, { slug: 'oficinasya', nombre: 'Oficinas YA!' }, { slug: 'coworking-sol', nombre: 'Coworking Sol' }];
      if (fn === 'mt_mi_plan') return { ...base(fn, a), slug: s.en, modulos: ['chat_web', 'panel', 'whatsapp', 'leads', 'correo_ia', 'usuarios'] };
      if (fn === 'mt_empresa_nueva'){ LLAMADAS.push([fn, a]);
        if (a.p_nombre === 'Repetida') return { ok: false, error: 'nombre_repetido', mensaje: 'Ya hay una empresa con ese nombre.' };
        s.nueva = true; return { ok: true, slug: 'coworking-sol', nombre: a.p_nombre, estado: 'leyendo' }; }
      const alta = () => s.en === 'gratis-es' ? { ok: true, autoservicio: false, slug: s.en } : { ...base('mt_alta_estado', a), slug: s.en, estado: s.conf ? 'confirmada' : 'revisar', chat: { ...base('mt_alta_estado', a).chat, en_marcha: s.marcha } };
      if (fn === 'mt_alta_estado') return alta();
      if (fn === 'mt_empresa_encender'){ LLAMADAS.push([fn, a]);
        if (a.p_encender && s.falta) return { ok: false, error: 'faltan_datos', motivos_no: ['Tu asistente aún no sabe nada de tu centro.'] };
        s.marcha = a.p_encender; if (a.p_encender) s.conf = true; return { ...alta(), ok: true }; }
      return base(fn, a);
    };
    return c;
  };
  const poner = (p, n, w, m) => { p.$('#cunnombre').value = n; p.$('#cunweb').value = w; p.$('#cuncorreo').value = m; };
  const aviso = p => p.$('#cotoast')?.textContent || '';
  const c = mk(), p = await entrar(c, { extraJs: 'window.__ = { equipo: () => plEquipoSale(), correo: () => coClientes().map(k => k.slug).sort().join() };' }), t = () => p.$('#vista').textContent, pill = () => p.$('#vista .pl-estado')?.textContent;
  await p.ev('pintarCuentas(true)'); await espera(80);
  comprobar('en «Cuentas» está «Nueva empresa»', [...p.$$('#cunueva label')].map(x => x.textContent).join('|') + '|' + p.$('#cuncrear').textContent, 'Nombre|Web (si tiene)|Correo que recibe los leads|Crear');
  await clic(p, p.$('#cuncrear'), 60);
  comprobar('sin nombre no se crea', llamo('mt_empresa_nueva').length + '|' + /nombre de la empresa/.test(aviso(p)), '0|true');
  poner(p, 'Coworking Sol', '', 'sin arroba'); await clic(p, p.$('#cuncrear'), 60);
  comprobar('ni con un correo que no vale', llamo('mt_empresa_nueva').length + '|' + /correo válido/.test(aviso(p)), '0|true');
  poner(p, 'Repetida', 'sol.es', 'a@sol.es'); await clic(p, p.$('#cuncrear'), 80);
  comprobar('si la base dice que no, lo cuenta y no se pierde lo escrito', aviso(p).includes('Ya hay una empresa') + '|' + p.$('#cunweb').value + '|' + p.$('#cuncrear').disabled + '|' + p.$('#cuncrear').textContent, 'true|sol.es|false|Crear');
  LLAMADAS = [];
  poner(p, ' Coworking Sol ', 'sol.es', 'a@sol.es'); await clic(p, p.$('#cuncrear'), 700);
  comprobar('la crea con lo escrito', JSON.stringify(llamo('mt_empresa_nueva').map(l => l[1])), '[{"p_nombre":"Coworking Sol","p_web":"sol.es","p_email":"a@sol.es"}]');
  comprobar('y entra en ella para hacer cambios', LLAMADAS.filter(l => l[0] === 'mt_ver_como').map(l => l[1].p_slug + ':' + l[1].p_modo).join(), 'coworking-sol:lectura,coworking-sol:escritura');
  comprobar('en «Tu asistente», apagada', p.$('nav button.on')?.dataset.v + '|' + /Está apagado/.test(t()) + '|' + !!p.$('[data-pl="encender"]') + '|' + !!p.$('[data-pl="apagar"]'), 'asistente|true|true|false');
  comprobar('sin hablar de créditos', /crédito/.test(t()), false);
  comprobar('el menú tiene Tu asistente, Chat web y Tu equipo', ['asistente', 'chatweb', 'conexiones'].map(v => !!p.$(`nav button[data-v="${v}"]`)).join() + '|' + p.w.__.equipo(), 'true,true,true|true');
  comprobar('y el correo de esa empresa se puede elegir', p.w.__.correo(), 'coworking-sol,oficinasya,simplia');
  // Encender
  c.s.falta = true; await clic(p, p.$('[data-pl="encender"]'), 200);
  comprobar('si le falta algo, dice qué y sigue apagada', /Aún no se puede encender\. Tu asistente aún no sabe nada/.test(aviso(p)) + '|' + !!p.$('[data-pl="encender"]'), 'true|true');
  c.s.falta = false; await clic(p, p.$('[data-pl="encender"]'), 300);
  comprobar('«Encender» la pone en marcha', pill() + '|' + !!p.$('[data-pl="encender"]') + '|' + !!p.$('[data-pl="apagar"]'), 'En marcha|false|true');
  // Apagar, con pregunta
  await clic(p, p.$('[data-pl="apagar"]'), 100); await escape(p); await espera(80);
  comprobar('«Apagar» pregunta antes; si te echas atrás, sigue', llamo('mt_empresa_encender').filter(l => !l[1].p_encender).length + '|' + pill(), '0|En marcha');
  await clic(p, p.$('[data-pl="apagar"]'), 100); await clic(p, p.$('[data-pv="si"]'), 300);
  comprobar('al confirmarlo se apaga y se puede volver a encender', llamo('mt_empresa_encender').pop()[1].p_encender + '|' + pill() + '|' + !!p.$('[data-pl="encender"]'), 'false|Apagado|true');
  // Conexiones, como cualquier A medida
  await clic(p, p.$('nav button[data-v="conexiones"]'), 300);
  comprobar('«Conexiones» es la galería de siempre', !!p.$('#intg-q'), true);
  p.w.close();
  // El cliente de esa empresa: sin botones de encender
  const k = mk({ operador: false, nueva: true }); k.s.en = 'coworking-sol';
  const q = await entrar(k); await clic(q, q.$('nav button[data-v="asistente"]'), 300);
  comprobar('el cliente ve su asistente, pero no lo enciende ni lo apaga', !!q.$('#pl-texto') + '|' + q.$$('[data-pl="encender"],[data-pl="apagar"],[data-pl="confirmar"]').length, 'true|0');
  q.w.close();
});

console.log(`\n  ${OK} comprobaciones pasadas, ${MAL} fallos\n`);
process.exit(MAL ? 1 : 0);
