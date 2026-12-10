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
async function seccion(nombre, fn){
  console.log(`\n=== ${nombre} ===`);
  let reloj;
  try { await Promise.race([fn(), new Promise((_, mal) => { reloj = setTimeout(() => mal(new Error('no termina en 30 s')), 30000); })]); }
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
  { codigo: 'centro', nombre: 'Centro', precio_mes_eur: 39, conversaciones: 400, centros: 1, usuarios: 2, modulos: ['chat_web', 'whatsapp', 'agenda', 'leads', 'marca_simplia'] },
  { codigo: 'red', nombre: 'Red', precio_mes_eur: 89, conversaciones: 1500, centros: 5, usuarios: 10, modulos: ['chat_web', 'whatsapp', 'agenda', 'correo_ia', 'leads'] },
  { codigo: 'a_medida', nombre: 'A medida', precio_mes_eur: 290, conversaciones: null, centros: null, usuarios: null, modulos: null }
];
function cliente(o = {}){
  const plan = o.plan || 'gratis', auto = o.auto ?? true;
  const lim = PLANES.find(p => p.codigo === plan);
  const st = {
    estado: o.estado || 'revisar', excluir: [], textos: [], conCobro: !!o.conCobro, puede: o.puede ?? true,
    centros: [], agenda: '', detectado: o.detectado || null, dudas: o.dudas || null,
    // 06w (SQL 537): avisos que se pueden ignorar
    avisos: o.avisos || [], ocultos: [],
    // 470 (04/12): «Dale información», «De dónde lo ha sacado» y «Cómo habla»
    lectura: o.lectura || { ok: true }, fc: o.fc || [], por: o.por || { datos: [], filas: [] }, origenServ: o.origenServ || 'web',
    vista: null,   // 485: enlace de vista previa
    sondeos: 0, pid: 70, habla: { agente: '', trato: 'tu', tono: 'cercano', instrucciones: o.instrucciones || '', pasar_persona: '', plantilla: o.instrucciones ? 'propio' : null, frase: '',
      plantillas: ['visitas', 'negocios'].map(k => ({ k, t: 'Tipo ' + k, pregunta: '¿Precio?', ejemplo_tu: 'Ejemplo de tú ' + k, ejemplo_usted: 'Ejemplo de usted ' + k })) },
    // 491 (06/12): borrador y versiones (con el alta confirmada hay una publicada)
    sucio: !!o.sucio, versiones: [{ id: 5, numero: 2, en: ahora(), motivo: 'publicar', resumen: { datos: 2, servicios: 1, centros: 1 }, quien: 'ana@gratis.es' },
                                  { id: 4, numero: 1, en: '2026-12-01T10:00:00Z', motivo: 'alta', resumen: { datos: 1, servicios: 1 }, quien: 'ana@gratis.es' }], enUso: 5
  };
  const borr = (extra = {}) => ({ ok: true, confirmada: st.estado === 'confirmada', puede: st.puede, cambios: st.estado === 'confirmada' && st.sucio,
    cambia_sabe: st.sucio, cambia_habla: false, publicada: st.estado === 'confirmada' ? { id: st.enUso, numero: st.versiones.find(v => v.id === st.enUso).numero, en: ahora() } : null,
    versiones: st.estado === 'confirmada' ? st.versiones.map(v => ({ ...v, en_uso: v.id === st.enUso })) : [], ...extra });
  const ensucia = r => { st.sucio = true; return r; };
  if (o.textos) st.textos = o.textos;
  const rev = () => ({ ok: true, estado: st.estado, web: 'https://gratis.es', lectura: { ok: true, paginas: 3, motivo: '', ...st.lectura },
    datos: [{ clave: 'nombre', etiqueta: 'Nombre del centro', valor: 'Centro Gratis', origen: 'web', falta: false, largo: 150 },
            { clave: 'telefono', etiqueta: 'Teléfono', valor: st.origenServ === 'documento' ? '+34 960 000 000' : '', origen: st.origenServ === 'documento' ? 'documento' : '', falta: st.origenServ !== 'documento', largo: 40 }],
    servicios: [{ id: 11, servicio: 'Despacho', precio: '', ambito: '', incluye: '', condiciones: '', descripcion: '', falta_precio: true, origen: st.origenServ }],
    centros: [{ id: 21, nombre: 'Sede', direccion: 'Calle Mayor 1', detalles: '', origen: 'web' }],
    preguntas: [], faltan_web: o.faltanWeb || ['Teléfono'], sin_precios: false, puede_confirmar: true, motivos_no: [], topes: { centros: 20, servicios: 60, preguntas: 30 } });
  const fuentes = () => ({ ok: true, estado: st.estado, web: 'https://gratis.es', dominio: 'gratis.es',
    lectura: { ok: true, paginas: 3, motivo: '', en: ahora() },
    paginas: [{ u: 'https://gratis.es/', t: 'Inicio', usada: true }, { u: 'https://gratis.es/precios', t: 'Precios', usada: true }, { u: 'https://gratis.es/blog/x', t: 'Blog', usada: true }]
      .filter(p => !st.excluir.includes(p.u)),
    excluir: st.excluir, relecturas_quedan: o.relecturas ?? 5, textos: st.textos, largo: 4000, max: 30000 });
  function rpc(fn, a){
    LLAMADAS.push([fn, a]);
    switch (fn){
      case 'mt_mi_config': return [{ slug: 'gratis-es', nombre: 'Centro Gratis', rol: 'admin', puede_escribir: st.puede, ajustes: {} }];
      case 'mt_mi_plan': return { ok: true, slug: 'gratis-es', plan, nombre: lim.nombre, estado: o.estadoPlan || 'activo', conversaciones: lim.conversaciones,
        centros: lim.centros, usuarios: lim.usuarios, modulos: lim.modulos, usadas: o.usadas ?? 41, sin_ia: 0, recargas: 0, quedan: 9,
        usuarios_usados: 1, centros_usados: 1, autoservicio: auto, puede_cambiar: st.puede, planes: PLANES, ...(o.creditos || {}) };
      // 490 (06/12): la fila «De qué te preguntan» del Latido.
      case 'mt_mis_temas': return { ok: true, total: 4, apunta_desde: ahora(), preguntas_total: 1,
        temas: [{ clave: 'precios', nombre: 'Precios', conversaciones: 3 }],
        preguntas: [{ pregunta: '¿Tenéis parking?', veces: 1, ultima: ahora(), tema: 'Parking', gente: [] }] };
      case 'mt_alta_estado': return auto ? { ok: true, autoservicio: true, slug: 'gratis-es', estado: st.estado, lectura: st.lectura } : { ok: true, autoservicio: false };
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
      case 'mt_asistente_como_habla_guardar': Object.assign(st.habla, a.p); if (a.p.plantilla && a.p.plantilla !== 'propio') st.habla.instrucciones = 'De la tarjeta ' + a.p.plantilla; return ensucia({ ok: true, ...st.habla });
      case 'mt_asistente_estado': return borr();
      case 'mt_asistente_publicar': { if (!st.sucio) return borr({ igual: true });
        const n = Math.max(...st.versiones.map(v => v.numero)) + 1; st.versiones.unshift({ id: 10 + n, numero: n, en: ahora(), motivo: 'publicar', resumen: { datos: 2 }, quien: 'ana@gratis.es' });
        st.enUso = 10 + n; st.sucio = false; return borr({ publicado: true }); }
      case 'mt_asistente_descartar': st.sucio = false; return borr({ descartado: true });
      case 'mt_asistente_volver': { const de = st.versiones.find(v => v.id === a.p_version), n = Math.max(...st.versiones.map(v => v.numero)) + 1;
        st.versiones.unshift({ id: 10 + n, numero: n, en: ahora(), motivo: 'volver', resumen: { ...de.resumen, de_numero: de.numero }, quien: 'ana@gratis.es' });
        st.enUso = 10 + n; st.sucio = false; return borr({ vuelta: n }); }
      case 'mt_alta_fuentes': return fuentes();
      case 'mt_alta_releer': st.excluir = a.p_excluir; st.estado = 'leyendo'; return { ok: true, estado: 'leyendo' };
      case 'mt_alta_revision': return rev();
      case 'mt_conocimiento_corregir': return ensucia({ ok: true, id: 77, nueva: true, pregunta: a.p.pregunta, respuesta: a.p.respuesta });
      case 'mt_alta_revision_guardar': return ensucia(rev());
      case 'mt_alta_confirmar': st.estado = 'confirmada'; return { ok: true, estado: 'confirmada' };
      case 'mt_alta_texto_guardar': st.textos.push({ id: 99, titulo: a.p.titulo, tipo: a.p.tipo, texto: a.p.texto, largo: a.p.texto.length, activo: true }); return { ...fuentes(), id: 99 };
      case 'mt_chat_web_aspecto': return { ok: true, clave: 'cw_x', titulo: 'Centro Gratis', titulo_propio: '', titulo_auto: 'Centro Gratis', color: '#0080FF', logo: st.logo || '',
        bienvenida: 'Hola, ¿en qué te puedo ayudar?', sugeridas: ['¿Tenéis despachos?'], marca: plan === 'gratis', puede_cambiar: st.puede };
      case 'mt_chat_web_aspecto_guardar': return { ok: true, ...a.p };
      // 506 (09/12): precios que se contradicen y lo que falta
      case 'mt_alta_dudas': return st.dudas ? { ok: true, puede: st.puede, ...st.dudas } : { ok: true, puede: st.puede, precios: [], faltan: [], sin_precio: 0 };
      case 'mt_alta_precio_elegir': if (st.dudas) st.dudas.precios = st.dudas.precios.filter(x => x.id !== a.p_id);
        st.avisos = st.avisos.filter(x => x.clave !== 'precio:' + a.p_id); return { ok: true, puede: st.puede, precios: [], faltan: [], sin_precio: 0, ...st.dudas };
      // 06w (SQL 537): avisos que se pueden ignorar
      case 'mt_alta_avisos': return { ok: true, puede: st.puede, avisos: st.avisos.filter(x => !st.ocultos.includes(x.clave)) };
      case 'mt_alta_aviso_ocultar': if (!st.puede) return { ok: false, error: 'sin_permiso' }; st.ocultos.push(a.p_clave); return { ok: true };
      // 06t (515): un centro
      case 'mt_alta_centros': return o.centros ? { ok: true, puede: st.puede, ...o.centros } : { ok: false };
      case 'mt_alta_centro_elegir':
        o.centros = { ...o.centros, pedir: false, elegido: { id: a.p_id, nombre: o.centros.centros.find(x => x.id === a.p_id).nombre } };
        st.avisos = st.avisos.filter(x => x.tipo !== 'centro');
        return { ok: true, puede: st.puede, ...o.centros };
      // 505 (09/12): el logo del chat
      case 'mt_chat_web_logo_guardar': st.logo = a.p_ruta ? 'https://gwibsjohvfxasslcrxuq.supabase.co/storage/v1/object/public/chat-logos/' + a.p_ruta : '';
        return { ...rpc('mt_chat_web_aspecto'), logo: st.logo };
      case 'mt_chat_web_vista_estado': return { ok: true, activa: !!st.vista, token: st.vista, puede_cambiar: st.puede, quedan: 20, tope: 20 };
      case 'mt_chat_web_vista_cambiar': st.vista = a.p_accion === 'apagar' ? null : (a.p_accion === 'regenerar' || !st.vista) ? 'v' + String(++st.pid).padStart(48, '0') : st.vista;
        return { ok: true, activa: !!st.vista, token: st.vista, puede_cambiar: st.puede, quedan: 20, tope: 20 };
      case 'mt_chat_web_prueba_sesion': return { ok: true, sesion: 'p' + 'a'.repeat(64), clave: 'cw_x', quedan: 20, tope: 20 };
      case 'mt_chat_web_instalacion': return { ok: true, clave: 'cw_x', linea: '<script src="https://www.simpliaspain.com/chat/v1.js" data-clave="cw_x" async></script>',
        origenes: ['https://gratis.es', 'https://www.gratis.es'], web: 'https://gratis.es', interruptor: 'todos', confirmada: st.estado === 'confirmada', detectado: st.detectado };
      case 'mt_mis_chats_web': return { ok: true, conversaciones: [{ id: 'c1', primera_en: ahora(), ultima_en: ahora(), mensajes: 2, origen: 'https://gratis.es', pagina: 'https://gratis.es/precios', plan, prueba: false, ultimo: '¿Precio del despacho?', lead: { nombre: 'Ana Ruiz', email: 'ana@x.es', telefono: '+34600000000' } }] };
      case 'mt_mi_chat_web': return { ok: true, conversacion: { id: 'c1', primera_en: ahora() }, mensajes: [{ rol: 'visitante', texto: '¿Precio del despacho?', creado_en: ahora() }, { rol: 'asistente', texto: 'Desde 350 € al mes.', creado_en: ahora(), sin_ia: false }] };
      case 'mt_mis_conexiones': { const m = lim.modulos; const tiene = k => m === null || m.includes(k);
        return { ok: true, slug: 'gratis-es', plan, puede_cambiar: st.puede, autoservicio: auto,
          chat: { modulo: tiene('chat_web'), hay: true, interruptor: 'todos', confirmada: true, detectado: st.detectado },
          whatsapp: { modulo: tiene('whatsapp'), conectado: false, ycloud: false, numero: null, pedido_en: st.waPedido || null },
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
      case 'mt_panel_correo_estado': return { ok: true, modulo: lim.modulos === null || lim.modulos.includes('correo_ia'), puede: st.puede, buzones: [] };
      case 'mt_crm_estado': return { ok: true, modulo: ['red', 'a_medida'].includes(plan), disponible: false };
      case 'mt_integraciones_leer': return { puede_editar: st.puede, entradas: ['whatsapp', 'web'], integraciones: [
        { id: 'i1', tipo: 'slack', nombre: 'Canal de ventas', url: 'https://hooks.slack.com/x', activo: true, eventos: [], ultimo_ok: ahora() },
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
          { clave: 'red_mensual', tipo: 'plan', plan: 'red', periodo: 'mensual', importe_eur: 89 }], facturas: [] };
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
    rpc: async (fn, a = {}) => { const r = await rpc(fn, a); return r === undefined ? { data: [], error: null } : { data: r, error: null }; }
  };
  w.L = { map: () => ({ on(){}, remove(){}, fitBounds(){}, invalidateSize(){}, scrollWheelZoom: { enable(){}, disable(){} } }), tileLayer: () => ({ addTo(){ return this; }, on(){}, remove(){} }),
    layerGroup(){ const g = { addTo: () => g, remove(){}, getLayers: () => [] }; return g; }, circleMarker(){ const c = { addTo: () => c, bindTooltip(){}, on(){}, setStyle(){} }; return c; }, featureGroup: () => ({ getBounds: () => ({}) }) };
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
const clic = async (p, el, ms = 60) => { el.click(); await espera(ms); };
// 10a: la línea para la web y «Cómo se ve» están detrás del botón «Publicar» de arriba
const abrirPublicar = p => clic(p, p.$('.crm-cab [data-pl="parte"][data-c="publicar"]'), 60);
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
const llamo = fn => LLAMADAS.filter(x => x[0] === fn);

await seccion('Oficinas YA (A medida, sin alta): nada nuevo', async () => {
  const p = await entrar(cliente({ plan: 'a_medida', auto: false }));
  comprobar('del menú nuevo, solo Conexiones', visibles(p), 'conexiones');
  comprobar('aterriza en el Latido', p.$('nav button.on')?.dataset.v, 'latido');
  await clic(p, p.$('nav button[data-v="conexiones"]'), 150);
  const t = p.$('#vista').textContent;
  comprobar('Conexiones: las integraciones de siempre', [/Avisos/.test(t), /Canales de entrada/.test(t), /Calendario de visitas/.test(t), /Cuando alguien paga o firma/.test(t), /Tu software/.test(t)].join(), 'true,true,true,true,true');
  comprobar('y encima, la tarjeta del correo (su plan lo trae)', !!p.$('.pl-cons #pco[data-am]') && p.$$('.pl-cons .pl-con').length === 1, true);
  comprobar('con WhatsApp en los canales y HubSpot en su software', /WhatsApp/.test(t) && /HubSpot/.test(t), true);
  comprobar('no pide nada del plan público', llamo('mt_mis_conexiones').length, 0);
  p.w.close();
});

await seccion('Integraciones: de Configuración a Conexiones (03/12)', async () => {
  const p = await entrar(cliente({ plan: 'centro', estado: 'confirmada' }));
  await clic(p, p.$('nav button[data-v="ajustes"]'), 120);
  comprobar('Configuración ya no tiene «Integraciones»', p.$$('[data-aj]').map(b => b.dataset.aj).includes('integraciones'), false);
  comprobar('el buscador de ajustes lleva a Conexiones', (() => { const i = p.$('#aj-buscar'); escribir(p.w, i, 'slack'); return p.$('#aj-res [data-ajir]')?.dataset.tab; })(), 'conexiones');
  await clic(p, p.$('#aj-res [data-ajir]'), 200);
  comprobar('y abre Conexiones', p.$('nav button.on')?.dataset.v, 'conexiones');
  const t = p.$('#vista').textContent;
  comprobar('tarjetas del plan y debajo las integraciones', !!p.$('.pl-cons') && /Cuando alguien paga o firma/.test(t), true);
  // 06/12: los avisos a Slack y Teams, solo en A medida; Individual ve el candado y no sus avisos.
  comprobar('Individual: avisos a Slack y Teams con «No incluido en el plan»', !!p.$('#aj-int .pl-noinc') && /Avisos a Slack, Teams y Google Chat/.test(t) && !/Canal de ventas/.test(t) && !p.$('[data-int="nueva"]'), true);
  comprobar('sin repetir WhatsApp y correo en los canales', p.$$('#aj-int .int-grupo h4').map(h => h.textContent).includes('Mensajes'), false);
  comprobar('sin CRM en «Tu software» (va en «Conecta tu CRM», Equipo)', /HubSpot|Pipedrive/.test(p.$('#aj-int').textContent), false);
  await clic(p, p.$('[data-int="pedir"][data-sis="Nexudus"]'), 150);
  comprobar('los botones siguen funcionando', llamo('mt_integracion_pedir').map(x => x[1].p_sistema).join(), 'Nexudus');
  comprobar('y se repinta con lo pedido', /Pedida ✓/.test(p.$('#aj-int').textContent), true);
  await clic(p, p.$('nav button[data-v="latido"]'), 80);
  p.ev("AJ_TAB = 'integraciones'");
  await clic(p, p.$('nav button[data-v="ajustes"]'), 120);
  comprobar('un enlace viejo a Integraciones cae en General', p.$('[data-aj].on')?.dataset.aj, 'general');
  p.w.close();
});

await seccion('Gratis con alta sin confirmar: entra en «Tu asistente» · arriba, lo leído', async () => {
  const p = await entrar(cliente());
  comprobar('menú del Free: sin Conexiones (usuario, 09/12)', visibles(p), 'chatweb,asistente,plan');
  comprobar('aterriza en Tu asistente', p.$('nav button.on')?.dataset.v, 'asistente');
  comprobar('06w: sin pestañas de pasos', !!p.$('.pl-pasos') || !!p.$('[data-pl="paso"]'), false);
  comprobar('06w: «Listo · hemos leído 3 páginas de gratis.es»', p.$('#pl-estweb .pl-estweb-txt')?.textContent.replace(/\s+/g, ' ').trim(), 'Listo · hemos leído 3 páginas de gratis.es');
  comprobar('06m: lo leído, plegado y sin casillas', !!p.$('details.pl-leido:not([open])') && p.$$('input[data-pl="pagina"]').length, 0);
  comprobar('06w: plegado como «Ver las páginas»', p.$('details.pl-leido summary')?.textContent.trim(), 'Ver las páginas');
  comprobar('cada página con su estado', p.$$('.pl-leido .pl-est').map(x => x.textContent).join(','), 'Leída,Leída,Leída');
  comprobar('06m: en Free, sin Correo ni Portales en el menú', p.$('nav button[data-v="correo"]').hidden && p.$('nav button[data-v="idealista"]').hidden, true);
  await clic(p, p.$('[data-pl="releer"]'), 120);
  const r = llamo('mt_alta_releer').pop();
  comprobar('«Volver a leer» sigue', JSON.stringify(r?.[1].p_excluir), '[]');
  comprobar('y enseña que está leyendo', /Leyendo tu web/.test(p.$('#vista').textContent), true);
  p.w.close();
});

await seccion('2. Lo que sabe: guardar, texto, salir sin guardar y confirmar', async () => {
  const c = cliente();
  const p = await entrar(c);
  comprobar('enseña los datos', !!p.$('#pl-d-nombre'), true);
  comprobar('10a: un servicio sin precio no se marca', /Sin precio/.test(p.$('#pl-l-servicios').textContent), false);
  escribir(p.w, p.$('#pl-servicios-11-precio'), '350 € al mes');
  await clic(p, p.$('nav button[data-v="plan"]'), 60);
  comprobar('al salir sin guardar, pregunta', !!p.w.document.getElementById('crpreg'), true);
  await clic(p, p.w.document.querySelector('#crpreg [data-no]'), 40);
  comprobar('y si no, se queda', p.$('nav button.on')?.dataset.v, 'asistente');
  await clic(p, p.$('[data-pl="guardar"]'), 100);
  const g = llamo('mt_alta_revision_guardar').pop();
  comprobar('guarda el precio del servicio', g?.[1].p.servicios?.[0]?.precio, '350 € al mes');
  await clic(p, p.$('[data-pl="anadir"][data-t="preguntas"]'), 30);
  comprobar('añade una pregunta en blanco', !!p.$('[data-t="preguntas"][data-c="pregunta"]'), true);
  comprobar('«De dónde lo ha sacado» en lugar de «Documentos y textos» (470)', /De dónde lo ha sacado/.test(p.$('#pl-textos').textContent) && !/Documentos y textos/.test(p.$('#vista').textContent), true);
  comprobar('sin «Añadir texto» ni «Añadir PDF» sueltos (van en «Dale información»)', !!p.$('[data-pl="texto"]') || !!p.$('[data-pl="pdf"]'), false);
  await clic(p, p.$('[data-pl="confirmar"]'), 150);
  comprobar('confirma', llamo('mt_alta_confirmar').length, 1);
  await espera(120);
  comprobar('y queda «En marcha», y abre «Publicar» con la línea', p.$('#vista .crm-cab .pl-estado')?.textContent + '|' + !!p.$('#pl-sec-poner #pl-linea'), 'En marcha|true');
  p.w.close();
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
  comprobar('antes: «Sin poner en marcha» y la barra de confirmar', p.$('#vista .crm-cab .pl-estado')?.textContent + '|' + !!p.$('.pl-barra-conf'), 'Sin poner en marcha|true');
  escribir(p.w, p.$('#pl-servicios-11-precio'), '350 € al mes');
  await clic(p, p.$('[data-pl="guardar"]'), 150);
  comprobar('después de guardar vuelve a mirar el estado', llamo('mt_alta_estado').length >= 2, true);
  comprobar('arriba, «En marcha»', p.$('#vista .crm-cab .pl-estado')?.textContent, 'En marcha');
  comprobar('sin «pulsa Confirmar» ni el botón de confirmar', /pulsa «Confirmar/.test(p.$('#vista').textContent) + '|' + !!p.$('[data-pl="confirmar"]'), 'false|false');
  comprobar('y lo dice', /ya está en marcha/.test(p.$('#cotoast')?.textContent || ''), true);
  p.w.close();

  // «Dale información» acaba mientras hay algo escrito sin guardar: el estado se pone al día sin borrar lo escrito
  const d = cliente({ estados: ['hecha'] }), base2 = d.rpc;
  d.rpc = (fn, a) => { const r = base2(fn, a); if (fn === 'mt_conocimiento_pedido_estado' && r?.estado === 'hecha') d.st.estado = 'confirmada'; return r; };
  const q = await entrar(d);
  escribir(q.w, q.$('#pl-servicios-11-precio'), '200 € al mes');
  await clic(q, q.$('[data-pl="dar"][data-f="texto"]'), 60);
  escribir(q.w, q.$('#pl-dx'), 'Puesto flexible 120 € al mes.');
  await clic(q, q.$('#mbox [data-pl="ordenar"]'), 120);
  await espera(2600);
  comprobar('al acabar de ordenar: «En marcha» arriba', q.$('#vista .crm-cab .pl-estado')?.textContent, 'En marcha');
  comprobar('sin la barra de confirmar', !!q.$('.pl-barra-conf') + '|' + !!q.$('[data-pl="confirmar"]'), 'false|false');
  comprobar('y lo escrito sin guardar sigue ahí', q.$('#pl-servicios-11-precio')?.value, '200 € al mes');
  q.w.close();
});

await seccion('06w (SQL 537): nada parece obligatorio en «Lo que sabe»', async () => {
  // El teléfono viene con falta: true (como lo devolvía mt_alta_revision antes del 537): no se pinta «Falta»
  const c = cliente(), base = c.rpc;
  const NADA = 'Tu asistente aún no sabe nada de tu centro. Dale la información con un texto, un archivo o 5 preguntas.';
  c.rpc = (fn, a) => fn === 'mt_alta_confirmar' ? (LLAMADAS.push([fn, a]), { ok: false, error: 'faltan_datos', motivos_no: [NADA] }) : base(fn, a);
  const p = await entrar(c);
  comprobar('sin etiquetas «Falta» en los datos', p.$$('#pl-sec-sabe .pl-dato .pl-etq.falta').length + '|' + /\bFalta\b/.test(p.$('#pl-sec-sabe .pl-datos').textContent), '0|false');
  await clic(p, p.$('[data-pl="confirmar"]'), 150);
  comprobar('si no sabe nada, lleva a «Dale información»', p.$('#pl-dar')?.classList.contains('falta-caja'), true);
  comprobar('y no marca nada en rojo', p.$$('#vista input.falta, #vista textarea.falta').length, 0);
  comprobar('10a: lo que la web no dice (el teléfono) no sale', !!p.$('#pl-d-telefono') + '|' + !!p.$('#pl-d-nombre'), 'false|true');
  await clic(p, p.$('[data-pl="datostodos"]'), 60);
  comprobar('y «Añadir más datos» lo enseña', !!p.$('#pl-d-telefono') + '|' + !!p.$('[data-pl="datostodos"]'), 'true|false');
  comprobar('sin «Ninguno todavía» en las listas vacías', /Ninguno todavía/.test(p.$('#vista').textContent), false);
  comprobar('con un aviso que dice qué hacer', /no sabe nada de tu centro/.test(p.$('#cotoast')?.textContent || ''), true);
  p.w.close();
});

await seccion('Pruébalo al lado y «Cómo se ve» en Ponlo en tu web (470)', async () => {
  const c = cliente({ estado: 'confirmada' });
  const p = await entrar(c);
  comprobar('confirmada: aterriza en el Latido', p.$('nav button.on')?.dataset.v, 'latido');
  await clic(p, p.$('nav button[data-v="asistente"]'), 120);
  comprobar('10a: la línea no sale hasta pulsar «Publicar»', !!p.$('#pl-linea'), false);
  await abrirPublicar(p);
  comprobar('10a: «Publicar» abre la línea y «Cómo se ve»', p.$$('#vista .pl-sec-t').map(h => h.textContent).join('|') + '|' + !!p.$('#pl-sec-poner #pl-linea'), 'Ponlo en tu web|Cómo se ve|true');
  // 06o: Pruébalo siempre abierto, con un encabezado que dice qué hacer
  comprobar('con Pruébalo al lado, abierto (pantalla ancha)', !!p.$('.pl-rejilla .pl-lado #pl-vista') && p.$('#pl-lado').tagName, 'SECTION');
  comprobar('que dice qué hacer', /Pregúntale lo que te preguntaría un cliente/.test(p.$('#pl-lado-txt').textContent), true);
  comprobar('la vista previa lleva la marca (Gratis)', /Con SimpliaSpain/.test(p.$('#pl-vista').textContent), true);
  comprobar('06l: el nombre del chat es el de la empresa, sin cuadro para cambiarlo', !p.$('#pl-at') && p.$('.pl-vcab b').textContent === 'Centro Gratis', true);
  await clic(p, p.$('.pl-color[data-c="#12B76A"]'), 20);
  comprobar('el color también', p.$('#pl-vista').style.getPropertyValue('--cc'), '#12B76A');
  comprobar('10a: y en la web en pequeño', p.$('#pl-mock').style.getPropertyValue('--cc'), '#12B76A');
  const marcar = (n, v) => { const r = p.$(`input[name="pl-lk-${n}"][value="${v}"]`); r.checked = true; r.dispatchEvent(new p.w.Event('change', { bubbles: true })); };
  marcar('fondo', 'oscuro'); marcar('lado', 'izquierda');
  comprobar('10a: fondo oscuro, en Pruébalo y en la web en pequeño', p.$('#pl-vista').classList.contains('oscuro') + '|' + p.$('#pl-mock').className.trim().replace(/\s+/g, ' '), 'true|pl-mock izq oscuro');
  escribir(p.w, p.$('#pl-boton'), '¿Te <b>ayudo?');
  comprobar('10a: el texto del botón, sin HTML', p.$('#pl-mock .pl-mock-btn span')?.textContent, '¿Te <b>ayudo?');
  p.$('#pl-color-otro').value = '#ffee00'; p.$('#pl-color-otro').dispatchEvent(new p.w.Event('input', { bubbles: true }));
  comprobar('10a: un color propio y claro lleva la letra oscura', p.$('#pl-vista').style.getPropertyValue('--cc') + '|' + p.$('#pl-vista').style.getPropertyValue('--ct') + '|' + p.$('.pl-color-otro').classList.contains('on') + '|' + p.$$('.pl-color.on').length, '#FFEE00|#0A0E1A|true|0');
  await clic(p, p.$('.pl-color[data-c="#12B76A"]'), 20);
  comprobar('06l: sin preguntas sugeridas ni «Prueba con» ni «Trampa» encima', !p.$('.pl-vsug') && !p.$('.pl-ejemplos') && !/Prueba con|trampa/i.test(p.$('#pl-vista').textContent), true);
  comprobar('06l: «Ideas para probar» debajo del chat, plegadas, la que no sabe sin etiqueta', p.$('#pl-ideas')?.previousElementSibling?.classList.contains('pl-ventana') && !p.$('#pl-ideas').open
    && p.$$('#pl-ideas button').map(b => b.textContent).join('|'), '¿Cuánto cuesta un puesto fijo?|¿Puedo ir a verlo antes de contratar?|¿Qué horario tenéis?|¿Me hacéis un 50 % de descuento si firmo hoy?');
  await clic(p, p.$$('#pl-ideas button')[0], 120);
  comprobar('pide una sesión de prueba', llamo('mt_chat_web_prueba_sesion').length, 1);
  comprobar('pregunta a n8n con esa sesión', FETCH[0]?.[1].sesion === 'p' + 'a'.repeat(64) && FETCH[0]?.[1].clave === 'cw_x' && /chat-web$/.test(FETCH[0]?.[0]), true);
  comprobar('y pinta la respuesta', /desde 350 €/.test(p.$('#pl-vlista').textContent), true);
  comprobar('pide de dónde lo ha sacado (05/12)', FETCH[0]?.[1].fuentes, true);
  comprobar('sin fuente, no pinta «Sacado de»', !!p.$('.pl-fuente'), false);
  comprobar('cuenta las pruebas que quedan', /Te quedan 19 pruebas/.test(p.$('#pl-quedan').textContent), true);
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
  await clic(p, p.$('[data-pl="aspguarda"]'), 80);
  const g = llamo('mt_chat_web_aspecto_guardar').pop();
  comprobar('10a: guarda el aspecto (el nombre y el saludo los fija el SQL 505)', JSON.stringify(g?.[1].p), JSON.stringify({ color: '#12B76A', fondo: 'oscuro', lado: 'izquierda', boton: '¿Te <b>ayudo?' }));
  comprobar('y sin tocar el trato no lo guarda', llamo('mt_asistente_como_habla_guardar').length, 0);
  p.w.close();
});

await seccion('Borrador, Publicar y versiones (06/12, Chatbase, SQL 491)', async () => {
  // sin poner en marcha: nada de borrador
  const q = await entrar(cliente());
  await espera(120);   // 06w: una sola pantalla
  comprobar('sin alta confirmada: ni franja ni Versiones', !!q.$('#pl-borr') && q.$('#pl-borr').hidden && !q.$('[data-pl="versiones"]'), true);
  q.w.close();
  const c = cliente({ estado: 'confirmada' });
  const p = await entrar(c);
  await clic(p, p.$('nav button[data-v="asistente"]'), 80);
  await espera(150);
  comprobar('sin cambios: línea con «Publicado hoy» y Versiones', /Publicado hoy a las/.test(p.$('#pl-borr').textContent) && !p.$('#pl-borr').classList.contains('sucio') && !!p.$('#pl-borr [data-pl="versiones"]'), true);
  comprobar('sin botón Publicar', !!p.$('[data-pl="publicar"]'), false);
  escribir(p.w, p.$('#pl-servicios-11-precio'), '350 € al mes');
  await clic(p, p.$('[data-pl="guardar"]'), 500);
  comprobar('al guardar mira otra vez el borrador', llamo('mt_asistente_estado').length >= 2, true);
  comprobar('franja amarilla «Tienes cambios sin publicar»', p.$('#pl-borr').classList.contains('sucio') && /Tienes cambios sin publicar en «Lo que sabe»/.test(p.$('#pl-borr').textContent), true);
  comprobar('Pruébalo dice que contesta con los cambios', p.$('#pl-lado-txt')?.textContent, 'Contesta con tus cambios sin publicar.');
  comprobar('el aviso dice que queda en borrador', /Guardado en el borrador/.test(p.w.document.body.textContent), true);
  await clic(p, p.$('[data-pl="publicar"]'), 120);
  comprobar('Publicar llama a mt_asistente_publicar con su slug', llamo('mt_asistente_publicar').pop()?.[1].p_slug, 'gratis-es');
  comprobar('y la franja vuelve a gris', p.$('#pl-borr').classList.contains('sucio'), false);
  // Versiones: la publicada en uso, las otras con «Volver a esta»
  await clic(p, p.$('[data-pl="versiones"]'), 60);
  comprobar('Versiones: tres, la nueva en uso', p.$$('.pl-vers li').length + '|' + /En uso/.test(p.$$('.pl-vers li')[0].textContent), '3|true');
  comprobar('las otras con «Volver a esta»', p.$$('.pl-vers [data-pl="volver"]').length, 2);
  comprobar('dice quién y qué tenía', /por ana@gratis\.es/.test(p.$('.pl-vers').textContent) && /1 servicio/.test(p.$('.pl-vers').textContent), true);
  await clic(p, p.$('.pl-vers [data-pl="volver"][data-n="1"]'), 40);
  comprobar('antes de volver, pregunta', !!p.w.document.getElementById('crpreg'), true);
  await clic(p, p.w.document.querySelector('#crpreg [data-si]'), 250);
  comprobar('vuelve a la versión 1', llamo('mt_asistente_volver').pop()?.[1].p_version, 4);
  comprobar('cierra el cuadro y repinta', p.$('#modal').style.display !== 'block' && llamo('mt_alta_revision').length >= 2, true);
  await clic(p, p.$('[data-pl="versiones"]'), 60);
  comprobar('la nueva versión dice de cuál viene', /Vuelta a la versión 1/.test(p.$$('.pl-vers li')[0].textContent), true);
  await clic(p, p.$('#mbox [data-pl="cerrar"]'), 30);
  // Descartar
  escribir(p.w, p.$('#pl-servicios-11-precio'), '400 €');
  await clic(p, p.$('[data-pl="guardar"]'), 500);
  await clic(p, p.$('[data-pl="descartar"]'), 40);
  await clic(p, p.w.document.querySelector('#crpreg [data-no]'), 40);
  comprobar('Descartar pregunta y, si no, no descarta', llamo('mt_asistente_descartar').length, 0);
  await clic(p, p.$('[data-pl="descartar"]'), 40);
  await clic(p, p.w.document.querySelector('#crpreg [data-si]'), 250);
  comprobar('descarta y quita la franja amarilla', llamo('mt_asistente_descartar').length === 1 && !p.$('#pl-borr').classList.contains('sucio'), true);
  p.w.close();
  // quien solo mira: ve la franja, sin botones
  const r = await entrar(cliente({ estado: 'confirmada', puede: false, sucio: true }));
  await clic(r, r.$('nav button[data-v="asistente"]'), 150);
  comprobar('quien solo mira: ve los cambios pero sin Publicar ni Descartar', r.$('#pl-borr').classList.contains('sucio') && !r.$('[data-pl="publicar"]') && !r.$('[data-pl="descartar"]'), true);
  await clic(r, r.$('[data-pl="versiones"]'), 60);
  comprobar('y en Versiones, sin «Volver a esta»', r.$$('.pl-vers [data-pl="volver"]').length, 0);
  r.w.close();
});

await seccion('Pruébalo: «Sacado de» bajo la respuesta (05/12, Chatbase)', async () => {
  const p = await entrar(cliente({ estado: 'confirmada' }), { respuestaChat: { ok: true, texto: 'El puesto fijo cuesta 200 €.',
    fuentes: [{ de: 'Servicios y precios', detalle: 'Puesto fijo' }, { de: 'Datos del centro', detalle: '' }, { de: '<b>x</b>', detalle: '<i>' }] } });
  await clic(p, p.$('nav button[data-v="asistente"]'), 120);
  await clic(p, p.$('#pl-ideas button'), 120);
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
  comprobar('explica que cuenta como prueba', /Cuenta como prueba: entra en las 20 pruebas al día de Pruébalo/.test(p.$('#pl-vprev').textContent), true);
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
  comprobar('mandárselo al informático (correo)', /^mailto:\?subject=/.test(p.$('a[href^="mailto:"]').getAttribute('href')), true);
  await clic(p, p.$('[data-pl="guia"][data-g="wix"]'), 30);
  comprobar('guía de Wix', /Código personalizado/.test(p.$('.pl-guia').textContent) + '|' + p.$('#pl-comopegar').open, 'true|true');
  await clic(p, p.$('.crm-cab [data-pl="parte"]'), 60);
  comprobar('10a: y se vuelve a «Tu asistente»', p.$('.crm-cab h2').textContent + '|' + !!p.$('#pl-sec-sabe') + '|' + !!p.$('#pl-linea'), 'Tu asistente|true|false');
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
  comprobar('«Ver en Lo que sabe» lleva a Lo que sabe', p.$('nav button.on')?.dataset.v + '|' + !!p.$('#pl-sec-sabe #pl-l-preguntas'), 'asistente|true');
  p.w.close();
});

await seccion('Conexiones (Gratis): WhatsApp y agenda no van en su plan', async () => {
  const p = await entrar(cliente({ estado: 'confirmada' }));
  await clic(p, p.$('nav button[data-v="conexiones"]'), 120);
  const t = p.$('#vista').textContent;
  comprobar('WhatsApp: no va en su plan', /WhatsApp va en los planes Individual y Equipo/.test(t), true);
  comprobar('agenda: no va en su plan', /agenda de visitas va en los planes/.test(t), true);
  comprobar('sin botón de pedir WhatsApp', !!p.$('[data-pl="pedir"][data-q="whatsapp"]'), false);
  p.w.close();
});

await seccion('Conexiones (Centro): pedir WhatsApp y montar la agenda', async () => {
  const c = cliente({ plan: 'centro', estado: 'confirmada' });
  const p = await entrar(c);
  await clic(p, p.$('nav button[data-v="conexiones"]'), 120);
  await clic(p, p.$('[data-pl="pedir"][data-q="whatsapp"]'), 120);
  comprobar('pide WhatsApp', llamo('mt_conexion_pedir').pop()?.[1].p_que, 'whatsapp');
  comprobar('y lo enseña pedido', /Lo pediste el/.test(p.$('#vista').textContent), true);
  await clic(p, p.$('[data-pl="centro"]'), 60);
  escribir(p.w, p.$('#pl-cn'), 'Sede Málaga');
  escribir(p.w, p.$('#pl-h1'), '9-14, 16:30-19');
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
  await clic(g, g.$('nav button[data-v="conexiones"]'), 120);
  comprobar('Gratis: sin tarjeta de socios', !!g.$('[data-pl="socios"]'), false);
  g.w.close();
  const c = cliente({ plan: 'centro', estado: 'confirmada' });
  const p = await entrar(c);
  await clic(p, p.$('nav button[data-v="conexiones"]'), 120);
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
  const ir = async (c) => { const p = await entrar(c); await clic(p, p.$('nav button[data-v="conexiones"]'), 120); return p; };
  // Free: las dos opciones, con «Disponible en …», sin poder tocarlas
  let p = await ir(cliente({ estado: 'confirmada', socEstado: { autoservicio: false, plan: { codigo: 'gratis', socios: false, disponible_en: disp }, socios: { total: 0 }, cargas: [] } }));
  let t = p.$('#pl-socaj')?.textContent || '';
  comprobar('Free: cumpleaños y reseñas con «Disponible en Individual, Equipo y A medida»',
    /Felicitar su cumpleaños/.test(t) && /reseña en Google/.test(t) && (t.match(/Disponible en Individual, Equipo y A medida/g) || []).length === 2, true);
  comprobar('Free: casillas apagadas, sin Guardar y con «Ver planes»', p.$$('#pl-socaj input:not([disabled])').length === 0 && !p.$('[data-pl="sociosaj"]') && !!p.$('#pl-socaj [data-pl="irplan"]'), true);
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
  comprobar('06t: el contrato, con fecha y para descargar', /Aceptado el 9 de diciembre de 2026/.test(p.$('.pl-contrato')?.textContent || '') && !!p.$('[data-pl="contratopdf"]'), true);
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
  comprobar('avisa de que cobra el prorrateo', /días que quedan/.test(p.w.document.getElementById('crpreg')?.textContent || ''), true);
  await clic(p, p.w.document.querySelector('#crpreg [data-si]'), 200);
  comprobar('y cambia por planes-mejorar', INVOCADAS.pop()?.[1].que, 'red');
  p.w.close();
});

await seccion('06p: Plan y uso como /precios (planes.json de la web)', async () => {
  const ruta = new URL('../../web-repo/dist/planes.json', import.meta.url);
  if (!fs.existsSync(ruta)){ console.log('  (sin web-repo/dist/planes.json: haz npm run build en web-repo)'); return; }
  PLANES_WEB = JSON.parse(fs.readFileSync(ruta, 'utf8'));
  try {
    const p = await entrar(cliente({ plan: 'centro', estado: 'confirmada', conCobro: true }));
    await clic(p, p.$('nav button[data-v="plan"]'), 150);
    comprobar('lee planes.json de la web de staging', FETCH.some(([u]) => u === 'https://main.simpliaspain-web.pages.dev/planes.json'), true);
    comprobar('cuatro tarjetas como /precios', p.$$('.pl-pcard.pl-pweb').length + '|' + p.$$('.pl-pweb h3').map(h => h.textContent).join(','), '4|Free,Individual,Equipo,A medida');
    const ind = p.$('.pl-pweb[data-plan="centro"]'), eq = p.$('.pl-pweb[data-plan="red"]');
    comprobar('la suya, marcada «Tu plan»', !!ind.querySelector('.pl-tuyo') && ind.classList.contains('on'), true);
    comprobar('con los textos de la web', ind.querySelector('.pl-ppara').textContent + '|' + ind.querySelectorAll('.pl-plineas li').length, PLANES_WEB.planes[1].para + '|' + PLANES_WEB.planes[1].lineas.length);
    comprobar('los iconos de la lista', ind.querySelectorAll('.pl-plineas li svg, .pl-plineas li img').length, PLANES_WEB.planes[1].lineas.length);
    comprobar('el precio de Equipo sale de Stripe (89 €)', eq.querySelector('.pl-pgrande span').textContent, '89 €');
    comprobar('Free dice lo que no incluye', p.$$('.pl-pweb[data-plan="gratis"] .pl-pno').length, PLANES_WEB.planes[0].noIncluye.length);
    comprobar('las garantías debajo', p.$$('.pl-garantias li').length, 4);
    foto(p, 'plan-individual');
    await clic(p, p.$('[data-pl="periodo"][data-p="anual"]'), 60);
    comprobar('anual: el mensual tachado y el total al año', !!p.$('.pl-pweb[data-plan="red"] .pl-pgrande s') && /al año/.test(p.$('.pl-pweb[data-plan="red"]').textContent), true);
    comprobar('el botón de siempre (planes-mejorar)', !!eq.isConnected || !!p.$('.pl-pweb[data-plan="red"] [data-pl="mejorar"][data-q="red"]'), true);
    p.w.close();
    const q = await entrar(cliente({ estado: 'confirmada' }));
    q.$('#vista').insertAdjacentHTML('beforeend', '<button type="button" id="prueba-irplan" data-pl="irplan" data-marca="red">Ver el plan Equipo</button>');
    await clic(q, q.$('#prueba-irplan'), 150);   // como el botón de «No está en tu plan»
    comprobar('«Ver el plan Equipo» lo marca', q.$('.pl-pweb[data-plan="red"]')?.classList.contains('marca'), true);
    comprobar('06t: Free sin cobro: nada de plazas de lanzamiento, como /precios', q.$$('.pl-pweb .pl-pnota').filter(x => /plazas de lanzamiento/.test(x.textContent)).length, 0);
    q.w.close();
  } finally { PLANES_WEB = null; }
});

await seccion('Plan y uso: al agotar las conversaciones, el plan siguiente', async () => {
  const p = await entrar(cliente({ estado: 'confirmada', usadas: 50 }));
  await clic(p, p.$('nav button[data-v="plan"]'), 120);
  comprobar('lo dice', /Has usado todas las conversaciones de este mes/.test(p.$('.pl-subir')?.textContent || ''), true);
  comprobar('y propone Individual', p.$('.pl-subir [data-pl="mejorar"]')?.dataset.q + '|' + p.$('.pl-subir [data-pl="mejorar"]')?.textContent, 'centro|Pasar a Individual');
  p.w.close();
  const e = await entrar(cliente({ plan: 'red', estado: 'confirmada', usadas: 1500 }));
  await clic(e, e.$('nav button[data-v="plan"]'), 120);
  comprobar('Equipo agotado: hablar del A medida', /Con A medida tienes más/.test(e.$('.pl-subir')?.textContent || '') && !!e.$('.pl-subir a[href^="mailto:"]'), true);
  e.w.close();
});

// Créditos de IA (SQL 360, 03/12/2026): lo que devuelve mt_plan_uso con el 360 instalado.
const CREDITOS_PLANES = { gratis: { creditos_mes: 3000 }, centro: { creditos_mes: 5000 }, red: { creditos_mes: 30000 }, a_medida: { creditos_mes: null } };
const ESCALONES = [5000, 10000, 15000].map((c, n) => ({ creditos: c, precio_mes_eur: [45, 55, 65][n] }));
const cr = (usados, limite, d) => ({ creditos: limite, creditos_usados: usados, creditos_quedan: limite == null ? null : Math.max(0, limite - usados),
  desglose: d, creditos_planes: CREDITOS_PLANES, escalones: ESCALONES, tarifa: { conversacion: 100, correo_borrador: 10, correo_clasificar: 1 } });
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
  comprobar('Free agotado: sin IA hasta el día 1, sin hablar del correo', /Se han acabado los créditos de este mes\. El asistente contesta sin IA y avisa a tu equipo hasta el día 1\./.test(g.$('.pl-puso .pl-aviso.lleno')?.textContent || ''), true);
  comprobar('06t: Free agotado: te quedan 0', /Te quedan 0 de 3\.000 créditos/.test(g.$('.pl-puso').textContent), true);
  comprobar('y propone Individual en créditos', /Has usado todos los créditos de este mes\. Con Individual tienes más/.test(g.$('.pl-subir')?.textContent || ''), true);
  comprobar('la barra no se sale', g.$('.pl-puso .pl-barra-uso i').style.width, '100%');
  g.w.close();
  const o = await entrar(cliente({ plan: 'a_medida', estado: 'confirmada', creditos: cr(11257, null, { conversaciones: { veces: 89, creditos: 8900 }, correo: { veces: 218, clasificados: 177, creditos: 2357 } }) }));
  await clic(o, o.$('nav button[data-v="plan"]'), 120);
  const to = o.$('.pl-pcard.on .pl-puso')?.textContent || '';
  comprobar('06t: A medida sin límite: lo gastado, sin «te quedan»', /11\.257 créditos/.test(to) && /sin límite/.test(to) && !/Te quedan/.test(to), true);
  o.w.close();
});

await seccion('Conexiones: «Conecta tu CRM» solo en Equipo', async () => {
  const c = await entrar(cliente({ plan: 'centro', estado: 'confirmada' }));
  await clic(c, c.$('nav button[data-v="conexiones"]'), 120);
  comprobar('Individual: sin tarjeta de CRM', /Conecta tu CRM/.test(c.$('#vista').textContent), false);
  c.w.close();
  const e = await entrar(cliente({ plan: 'red', estado: 'confirmada' }));
  await clic(e, e.$('nav button[data-v="conexiones"]'), 120);
  const t = e.$('#vista').textContent;
  comprobar('Equipo: tarjeta reservada, «Muy pronto»', /Conecta tu CRM/.test(t) && /Muy pronto/.test(t) && /HubSpot, Pipedrive/.test(t), true);
  e.w.close();
  // Con el módulo de la sesión del CRM (panel-crm.js): carga, pinta la tarjeta y recibe los clics data-pl="crm…".
  const extraJs = `async function plCrmCargar(slug){ return { conectado: true, destino: 'HubSpot', slug }; }
    function plCrmTarjeta({ plan, datos, tarjeta, est }){ return tarjeta('', 'Conecta tu CRM', est('Conectado', 'ok'), '<p>Va a ' + datos.destino + ' · ' + plan + '</p><button type="button" data-pl="crmprobar">Probar</button>'); }
    function plCrmClic(b){ window.__CRM = b.dataset.pl; }`;
  const m = await entrar(cliente({ plan: 'red', estado: 'confirmada' }), { extraJs });
  await clic(m, m.$('nav button[data-v="conexiones"]'), 120);
  comprobar('módulo del CRM: pinta su tarjeta con sus datos', /Va a HubSpot · red/.test(m.$('#vista').textContent) && !/Muy pronto/.test(m.$('#vista').textContent), true);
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
  comprobar('Free con cobro: la casilla', /Puesta en marcha con nosotros \(149 €, pago único\)/.test(p.$('.pl-puesta')?.textContent || ''), true);
  comprobar('sin botones de complementos', !!p.$('[data-q="montaje"], [data-q="recarga"], [data-q="usuario_extra"], [data-q="centro_extra"]'), false);
  p.w.__FN = { data: { accion: 'nada', mensaje: '.' }, error: null };
  await clic(p, p.$('[data-pl="mejorar"][data-q="centro"]'), 80);
  comprobar('sin marcar: sin puesta', INVOCADAS.pop()?.[1].puesta, undefined);
  p.$('#pl-puesta').checked = true;
  await clic(p, p.$('[data-pl="mejorar"][data-q="red"]'), 80);
  const b = INVOCADAS.pop()?.[1];
  comprobar('marcada: Equipo con puesta: true', b?.que + '|' + b?.puesta, 'red|true');
  p.w.close();
  const c = await entrar(cliente({ plan: 'centro', estado: 'confirmada', conCobro: true }));
  await clic(c, c.$('nav button[data-v="plan"]'), 120);
  comprobar('Individual que ya paga: sin casilla y con «Contratar»', !c.$('#pl-puesta') && c.$('[data-pl="mejorar"][data-q="montaje"]')?.textContent, 'Contratar');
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
  comprobar('pide cada tabla y sigue las páginas', pide, 'leads0,contactos0,conversaciones0,mensajes0,mensajes1,chat_web0,reservas0,clientes0');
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
  comprobar('un CSV por tabla', nombres.join(','), 'leads.csv,contactos.csv,conversaciones.csv,mensajes.csv,chat-web.csv,visitas.csv,clientes.csv');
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
  comprobar('y avisa', /Pago hecho/.test(p.$('#cotoast')?.textContent || ''), true);
  p.w.close();
});

await seccion('Latido · «Lo que no supo contestar» lleva a «Lo que sabe» (490)', async () => {
  const p = await entrar(cliente({ plan: 'centro', estado: 'confirmada' }));
  await clic(p, p.$('nav button[data-v="latido"]'), 400);
  comprobar('con «Tu asistente», la pregunta y el botón', !!p.$('#p-nosupo') && !!p.$('#pq-saber'), true);
  comprobar('y dice que la próxima vez contestará', /la próxima vez contestará/.test(p.$('#p-nosupo .ph')?.textContent || ''), true);
  await clic(p, p.$('#pq-saber'), 200);
  comprobar('el botón abre «Lo que sabe»', p.$('nav button.on')?.dataset.v + '|' + !!p.$('#pl-sec-sabe'), 'asistente|true');
  p.w.close();
});

await seccion('Enlaces directos: #conexiones y #asistente', async () => {
  const base = 'https://panel.simpliaspain.com/staging/';
  const c = await entrar(cliente({ plan: 'centro', estado: 'confirmada' }), { url: base + '#conexiones' });
  comprobar('#conexiones abre Conexiones', c.$('nav button.on')?.dataset.v, 'conexiones');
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
  await clic(p, p.$('nav button[data-v="conexiones"]'), 200); comprobar('Conexiones: una por tarjeta, en pestaña nueva (06q: en bloques, el orden cambia)', guias().split(',').sort().join(), 'agenda,chat-web,correo,excel-clientes,meta-ads,whatsapp');
  await clic(p, p.$('nav button[data-v="plan"]'), 150); comprobar('Plan y uso', guias(), 'plan');
  comprobar('todas desde la misma base (la web de staging)', p.$$('#vista a.pl-verguia').every(a => a.href.startsWith('https://main.simpliaspain-web.pages.dev/ayuda/')), true);
  p.w.close();
});

await seccion('Individual: una sede y con la marca (03/12, de mt_planes)', async () => {
  const p = await entrar(cliente({ plan: 'gratis', estado: 'confirmada' }));
  await clic(p, p.$('nav button[data-v="plan"]'), 150);
  const tarjeta = n => p.$$('.pl-pcard').find(x => x.querySelector('h3').textContent === n)?.textContent || '';
  comprobar('Individual: una sede', /Una sede/.test(tarjeta('Individual')), true);
  comprobar('Individual: con la marca y sin «sin la marca»', /Con la marca «Funciona con Simplia»/.test(tarjeta('Individual')) && !/Sin la marca/.test(tarjeta('Individual')), true);
  comprobar('Equipo: hasta 5 sedes y sin la marca', /Hasta 5 sedes/.test(tarjeta('Equipo')) && /Sin la marca «Funciona con Simplia»/.test(tarjeta('Equipo')), true);
  comprobar('A medida: sedes desde el máximo de mt_planes', /6 sedes o más/.test(tarjeta('A medida')), true);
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
function pdf(objs){
  let s = '%PDF-1.7\n%\xe2\xe3\xcf\xd3\n';
  for (const [n, cuerpo] of objs) s += `${n} 0 obj\n${cuerpo}\nendobj\n`;
  return Buffer.from(s + 'trailer\n<< /Root 1 0 R >>\n%%EOF\n', 'latin1');
}
const flujo = (dic, txt) => { const z = zlib.deflateSync(Buffer.from(txt, 'latin1')).toString('latin1'); return `<< ${dic} /Length ${z.length} /Filter /FlateDecode >>\nstream\n${z}\nendstream`; };
await seccion('PDF: el texto sale en el navegador', async () => {
  const p = await entrar(cliente({ estado: 'confirmada' }));
  const leer = async buf => { p.w.__buf = new Uint8Array(buf).buffer; return await p.ev('plPdfTexto(window.__buf)'); };
  const a = pdf([[1, '<< /Type /Catalog /Pages 2 0 R >>'], [2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>'],
    [3, '<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>'],
    [4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'],
    [5, flujo('', 'BT /F1 12 Tf 72 720 Td (Tarifas 2026: despacho 350 \\200 al mes) Tj 0 -14 Td (Sala de reuniones \\(4 personas\\)) Tj ET')]]);
  const ta = await leer(a);
  comprobar('PDF sencillo (Helvetica)', ta, 'Tarifas 2026: despacho 350 € al mes\nSala de reuniones (4 personas)');
  // Fuente Type0 con /ToUnicode y los objetos dentro de un /ObjStm (como los de Word)
  const dentro = [[1, '<< /Type /Catalog /Pages 2 0 R >>'], [2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>'],
    [3, '<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>'],
    [4, '<< /Type /Font /Subtype /Type0 /BaseFont /ABC+Calibri /Encoding /Identity-H /ToUnicode 6 0 R >>']];
  let cab = '', cuerpo = '';
  for (const [n, t] of dentro){ cab += `${n} ${cuerpo.length} `; cuerpo += t + '\n'; }
  const cm = '/CIDInit /ProcSet findresource begin\nbegincmap\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n3 beginbfchar\n<0001> <0048>\n<0002> <006F>\n<0003> <00E1>\nendbfchar\n1 beginbfrange\n<0010> <0012> <0061>\nendbfrange\nendcmap';
  const b = pdf([[5, flujo('', 'BT /F1 11 Tf 72 700 Td [<00010002> -300 <0003>] TJ 0 -14 Td <001000110012> Tj ET')], [6, flujo('', cm)],
    [7, flujo(`/Type /ObjStm /N 4 /First ${cab.length}`, cab + cuerpo)]]);
  comprobar('PDF de Word (Type0, ToUnicode, ObjStm)', await leer(b), 'Ho á\nabc');
  p.w.close();
});

/* ============================================================
   470 (04/12): TU ASISTENTE SIN WEB
   «Dale información» (texto, archivos o 5 preguntas, que ordena la IA),
   «De dónde lo ha sacado», «Cómo habla» y Pruébalo siempre al lado.
   ============================================================ */
const ESCANEADA = { ok: false, motivo: 'Tiene una protección que no deja leerla de forma automática.' };
const archivo = (name, buf, type) => ({ name, size: buf.length, type, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length) });
function zipDe(archivos){
  const loc = [], cen = []; let off = 0;
  for (const [n, datos] of archivos){
    const nom = Buffer.from(n), z = zlib.deflateRawSync(datos), crc = zlib.crc32(datos);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(crc, 14);
    h.writeUInt32LE(z.length, 18); h.writeUInt32LE(datos.length, 22); h.writeUInt16LE(nom.length, 26);
    loc.push(h, nom, z);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(z.length, 20); c.writeUInt32LE(datos.length, 24); c.writeUInt16LE(nom.length, 28); c.writeUInt32LE(off, 42);
    cen.push(c, nom);
    off += 30 + nom.length + z.length;
  }
  const cd = Buffer.concat(cen), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(archivos.length, 8); e.writeUInt16LE(archivos.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...loc, cd, e]);
}
const DOCX = zipDe([['[Content_Types].xml', Buffer.from('<?xml version="1.0"?><Types/>')],
  ['word/document.xml', Buffer.from('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
    + '<w:p><w:r><w:t>Espacio Roble</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">Puesto fijo </w:t></w:r><w:r><w:t>170 € al mes</w:t></w:r></w:p>'
    + '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Despacho</w:t></w:r><w:r><w:tab/><w:t>650 €</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>')]]);

await seccion('06w · Tu asistente en una sola pantalla (Free, Individual y Equipo)', async () => {
  for (const plan of ['gratis', 'centro', 'red']){
    const p = await entrar(cliente({ plan, estado: 'confirmada' }));
    await clic(p, p.$('nav button[data-v="asistente"]'), 150);
    const v = p.$('#vista'), t = v.textContent;
    comprobar(`${plan}: en orden, el estado y «Lo que sabe»`,
      p.$$('#vista #pl-estweb, #vista #pl-sec-sabe, #vista #pl-sec-poner, #vista #pl-sec-look').map(x => x.id).join(), 'pl-estweb,pl-sec-sabe');
    comprobar(`${plan}: el estado arriba, en la cabecera`, p.$('#vista .crm-cab h2')?.textContent + '|' + p.$('#vista .crm-cab .pl-estado')?.textContent, 'Tu asistente|En marcha');
    comprobar(`${plan}: «Publicar» arriba a la derecha`, p.$('#vista .crm-cab > :last-child')?.textContent.trim(), 'Publicar');
    comprobar(`${plan}: sin lista de pasos ni «Paso n de N» ni «Te quedan»`, !!v.querySelector('[data-pp]') + '|' + /Paso \d/.test(t) + '|' + /Te quedan/.test(t), 'false|false|false');
    comprobar(`${plan}: sin «Siguiente»`, /Siguiente/.test(t), false);
    comprobar(`${plan}: Pruébalo al lado`, !!p.$('.pl-rejilla .pl-lado #pl-vista'), true);
    await abrirPublicar(p);
    comprobar(`${plan}: en «Publicar», la línea, el aspecto y el trato`, p.$$('#vista .pl-sec').map(x => x.id).join() + '|' + !!p.$('#pl-sec-look .pl-colores') + '|' + !!p.$('#pl-sec-look input[name="pl-lk-trato"]'), 'pl-sec-poner,pl-sec-look|true|true');
    comprobar(`${plan}: fuera «Cómo habla», «Algo más que deba saber» y «Cómo saluda»`, /Cómo habla|Algo más que|Cómo saluda|A qué se parece/.test(v.textContent), false);
    p.w.close();
  }
  const m = await entrar(cliente(), { ancho: 800 });
  comprobar('en pantalla estrecha, Pruébalo debajo y abierto (06o)', !!m.$('#pl-lado #pl-vista .pl-ventana'), true);
  comprobar('con la bienvenida del chat', /Hola, ¿en qué te puedo ayudar\?/.test(m.$('#pl-vista').textContent), true);
  m.w.close();
  // Mientras lee
  const l = await entrar(cliente({ estado: 'leyendo' })); await espera(100);
  comprobar('leyendo: «Leyendo tu web» con sus fases', /Leyendo tu web/.test(l.$('#vista').textContent) + '|' + l.$$('#pl-fases li').length, 'true|5');
  comprobar('leyendo: sin «Publicar»', !!l.$('[data-pl="parte"]'), false);
  comprobar('leyendo: sin «Lo que sabe»', !!l.$('#pl-sec-sabe') || /Lo que sabe/.test(l.$('#vista').textContent), false);
  comprobar('leyendo: Pruébalo al lado, tapado', !!l.$('.pl-vista-tapada .pl-ventana') && l.$('#pl-vtxt').disabled, true);
  l.w.close();
  // Sin avisos, ni la caja
  const s = await entrar(cliente({ estado: 'confirmada' }));
  await clic(s, s.$('nav button[data-v="asistente"]'), 150);
  comprobar('sin avisos no hay contenedor de avisos', !!s.$('#pl-avisos') || !!s.$('.pl-avi'), false);
  comprobar('lee los avisos', llamo('mt_alta_avisos').length >= 1, true);
  // irA('primeros') y el menú
  await s.ev("irA('primeros')"); await espera(150);
  comprobar("irA('primeros') lleva a Tu asistente", s.w.document.body.dataset.vista + '|' + s.$('nav button.on')?.dataset.v, 'asistente|asistente');
  comprobar('el menú no tiene «Primeros pasos»', !!s.$('nav [data-v="primeros"]') || /Primeros pasos/.test(s.$('nav').textContent), false);
  s.w.close();
});

await seccion('10a · Avisos (SQL 539): lo que no está en la web no se avisa', async () => {
  const PRECIO = { clave: 'precio:7', tipo: 'precio', id: 7, servicio: 'Puesto fijo', opciones: ['360 €/mes', '250 €/mes'], rango: '', texto: 'Tu web da varios precios para Puesto fijo' };
  const p = await entrar(cliente({ estado: 'confirmada', avisos: [{ clave: 'falta:x', tipo: 'falta', texto: 'Tu web no dice los precios de las salas' },
    { clave: 'privacidad', tipo: 'privacidad', texto: 'Tu web no enlaza tu política de privacidad.' }, PRECIO] }));
  await clic(p, p.$('nav button[data-v="asistente"]'), 150);
  comprobar('ni lo que falta ni la privacidad; sí los precios que chocan', p.$$('#pl-avisos .pl-avi').map(x => x.dataset.clave).join(), 'precio:7');
  comprobar('entre el estado y «Lo que sabe»', p.$$('#vista #pl-estweb, #vista #pl-avisos, #vista #pl-sec-sabe').map(x => x.id).join(), 'pl-estweb,pl-avisos,pl-sec-sabe');
  await clic(p, p.$('#pl-avisos [data-pl="avisono"]'), 120);
  comprobar('«No hace falta» llama a mt_alta_aviso_ocultar con su clave', JSON.stringify(llamo('mt_alta_aviso_ocultar').pop()?.[1]), JSON.stringify({ p_slug: 'gratis-es', p_clave: 'precio:7' }));
  comprobar('y desaparece', !!p.$('#pl-avisos'), false);
  p.w.close();
  const r = await entrar(cliente({ estado: 'confirmada', puede: false, avisos: [PRECIO] }));
  await clic(r, r.$('nav button[data-v="asistente"]'), 150);
  comprobar('quien solo mira: el aviso sin botones', !!r.$('#pl-avisos') + '|' + r.$$('#pl-avisos button').length, 'true|0');
  r.w.close();
});

await seccion('470 · Web que no se deja leer: aviso y «Dale información» con un texto', async () => {
  const c = cliente({ lectura: ESCANEADA, faltanWeb: [] });
  const p = await entrar(c);
  comprobar('abre en Tu asistente, con Lo que sabe', p.$('nav button.on')?.dataset.v + '|' + !!p.$('#pl-sec-sabe'), 'asistente|true');
  comprobar('aviso arriba: no se ha podido leer y por qué', /No hemos podido leer tu web\.\s*Tiene una protección que no deja leerla de forma automática\./.test(p.$('#pl-estweb')?.textContent || ''), true);
  comprobar('tres formas de darle información', p.$$('[data-pl="dar"]').map(b => b.dataset.f).join(), 'texto,archivos,preguntas');
  comprobar('cuántos puede ordenar antes de ponerlo en marcha', /puedes ordenar 4 documentos más/.test(p.$('#pl-dar').textContent), true);
  await clic(p, p.$('[data-pl="dar"][data-f="texto"]'), 60);
  comprobar('el texto, en una ventana', !!p.$('#mbox #pl-dx') && p.$('#modal').style.display, 'block');
  await clic(p, p.$('#mbox [data-pl="ordenar"]'), 60);
  comprobar('vacío no se manda', llamo('mt_conocimiento_pedir').length, 0);
  escribir(p.w, p.$('#pl-dt'), 'Tarifas'); escribir(p.w, p.$('#pl-dx'), 'Puesto flexible 120 € al mes. Abrimos de 8 a 20 h.');
  comprobar('cuenta los caracteres', p.$('#pl-dxn').textContent, '50 de 15.000 caracteres');
  await clic(p, p.$('#mbox [data-pl="ordenar"]'), 120);
  const r = llamo('mt_conocimiento_pedir').pop()?.[1];
  comprobar('manda el texto a ordenar', JSON.stringify(r), JSON.stringify({ p_slug: 'gratis-es', p: { tipo: 'texto', titulo: 'Tarifas', texto: 'Puesto flexible 120 € al mes. Abrimos de 8 a 20 h.' } }));
  comprobar('cierra la ventana', p.$('#modal').style.display, 'none');
  comprobar('y enseña que está ordenando', /Ordenando «Tarifas»… Suele tardar menos de un minuto\./.test(p.$('#pl-dar').textContent), true);
  comprobar('sin dejar mandar otro mientras', p.$$('[data-pl="dar"]').every(b => b.disabled), true);
  await espera(4600);
  comprobar('pregunta cada 2 s hasta que está', llamo('mt_conocimiento_pedido_estado').map(x => x[1].p_id).join(), '71,71');
  comprobar('avisa y pide revisarlo', /Revisa lo que sale en amarillo/.test(p.$('#cotoast')?.textContent || ''), true);
  comprobar('se acaba el «Ordenando…»', /Ordenando/.test(p.$('#vista').textContent), false);
  comprobar('lo nuevo, en amarillo (dato)', p.$('#pl-d-telefono')?.closest('.pl-dato')?.classList.contains('pl-revisar'), true);
  comprobar('lo nuevo, en amarillo (servicio)', p.$('#pl-servicios-11-precio')?.closest('.pl-fila')?.classList.contains('pl-revisar'), true);
  comprobar('con la etiqueta morada «de tu documento»', p.$('#pl-l-servicios .pl-etq.doc')?.textContent, 'de tu documento');
  comprobar('y lo que no, sin amarillo', p.$('#pl-d-nombre')?.closest('.pl-dato')?.classList.contains('pl-revisar'), false);
  comprobar('«De dónde lo ha sacado» con lo que ha salido', /Tarifas/.test(p.$('#pl-textos').textContent) && /3 servicios/.test(p.$('#pl-textos').textContent), true);
  comprobar('y Pruébalo sigue al lado', !!p.$('.pl-lado #pl-vista'), true);
  p.w.close();
});

await seccion('470 · Si no sale nada, lo dice', async () => {
  const p = await entrar(cliente({ lectura: ESCANEADA, estados: ['fallo'] }));
  await clic(p, p.$('[data-pl="dar"][data-f="texto"]'), 60);
  escribir(p.w, p.$('#pl-dx'), 'Hoy hace sol.');
  await clic(p, p.$('#mbox [data-pl="ordenar"]'), 100);
  await espera(2400);
  comprobar('el motivo, en el aviso', /No hemos encontrado información de tu centro en este archivo/.test(p.$('#cotoast')?.textContent || ''), true);
  comprobar('y en «De dónde lo ha sacado»', /No hemos encontrado información/.test(p.$('#pl-textos').textContent), true);
  p.w.close();
});

await seccion('470 · Dale información: 5 preguntas con dictado', async () => {
  const sr = "window.webkitSpeechRecognition = class { start(){ window.__dicta = this; } stop(){ this.onend && this.onend(); } };";
  const p = await entrar(cliente({ lectura: ESCANEADA, pedirFalla: true }), { extraJs: sr });
  await clic(p, p.$('[data-pl="dar"][data-f="preguntas"]'), 60);
  const etq = p.$$('#mbox .pl-preg label').map(l => l.textContent.trim());
  comprobar('las cinco preguntas', etq.join('|'), '1. ¿Cómo se llama tu centro y qué ofreces?|2. ¿Cuánto cuesta cada cosa?|3. ¿Dónde estáis y en qué horario?|4. ¿Cómo se empieza? (visita, día de prueba, fianza, permanencia…)|5. ¿Cómo pueden contactar con vosotros?');
  comprobar('un micrófono en cada una', p.$$('#mbox [data-pl="mic"]').length, 5);
  comprobar('con la nota del dictado', /El dictado lo hace tu navegador\./.test(p.$('#mbox').textContent), true);
  await clic(p, p.$('#mbox [data-pl="mic"][data-i="0"]'), 30);
  comprobar('el micrófono escucha', !!p.w.__dicta && p.$('#mbox [data-pl="mic"][data-i="0"]').getAttribute('aria-pressed'), 'true');
  p.w.__dicta.onresult({ results: [[{ transcript: 'Somos Espacio Roble' }]] });
  await clic(p, p.$('#mbox [data-pl="mic"][data-i="0"]'), 30);
  comprobar('lo dictado entra en la respuesta', p.$('#pl-dp0').value, 'Somos Espacio Roble');
  comprobar('y para al volver a pulsar', p.$('#mbox [data-pl="mic"][data-i="0"]').getAttribute('aria-pressed'), 'false');
  escribir(p.w, p.$('#pl-dp1'), '120 € al mes');
  await clic(p, p.$('#mbox [data-pl="ordenar"]'), 120);
  const r = llamo('mt_conocimiento_pedir').pop()?.[1].p;
  comprobar('manda las respuestas', r?.tipo + '|' + r?.respuestas?.length + '|' + r?.respuestas?.[0]?.pregunta + '|' + r?.respuestas?.[0]?.respuesta + '|' + r?.respuestas?.[1]?.respuesta,
    'preguntas|5|¿Cómo se llama tu centro y qué ofreces?|Somos Espacio Roble|120 € al mes');
  comprobar('si la base no deja, lo dice y no cierra', /Ya estamos ordenando otro/.test(p.$('#cotoast')?.textContent || '') && p.$('#modal').style.display, 'block');
  p.w.close();
  const s = await entrar(cliente({ lectura: ESCANEADA }));
  await clic(s, s.$('[data-pl="dar"][data-f="preguntas"]'), 60);
  comprobar('sin dictado en el navegador, ni micrófono ni nota', s.$$('#mbox [data-pl="mic"]').length + '|' + /dictado/.test(s.$('#mbox').textContent), '0|false');
  s.w.close();
});

await seccion('470 · Dale información: Word, fotos y PDF', async () => {
  const p = await entrar(cliente({ lectura: ESCANEADA, pedirFalla: true }));
  p.ev("plFotoJpeg = async f => 'QUJD'");
  const elegir = async files => { await p.ev('plArchivosElegidos')({ files, value: 'x' }); await espera(80); };
  const mandar = async () => { await clic(p, p.$('#mbox [data-pl="ordenar"]'), 100); return llamo('mt_conocimiento_pedir').pop()?.[1].p; };
  await clic(p, p.$('[data-pl="dar"][data-f="archivos"]'), 60);
  comprobar('elige archivos de los tipos que se leen', p.$('#pl-darch')?.getAttribute('accept'), '.pdf,application/pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp');
  comprobar('sin archivo, no deja ordenar', p.$('#mbox [data-pl="ordenar"]').disabled, true);
  await elegir([archivo('Tarifas.docx', DOCX, '')]);
  let r = await mandar();
  comprobar('Word: saca el texto en el navegador', r?.tipo + '|' + r?.titulo + '|' + r?.texto, 'word|Tarifas|Espacio Roble\nPuesto fijo 170 € al mes\nDespacho\t650 €');
  const jpg = Buffer.from('fotito');
  await elegir([archivo('folleto 1.jpg', jpg, 'image/jpeg'), archivo('folleto 2.png', jpg, 'image/png')]);
  r = await mandar();
  comprobar('fotos: reducidas a JPEG', JSON.stringify(r?.archivos), JSON.stringify([{ nombre: 'folleto 1.jpg', mime: 'image/jpeg', datos_b64: 'QUJD' }, { nombre: 'folleto 2.png', mime: 'image/jpeg', datos_b64: 'QUJD' }]));
  comprobar('fotos: tipo y título', r?.tipo + '|' + r?.titulo, 'fotos|folleto 1');
  const antes = llamo('mt_conocimiento_pedir').length;
  await elegir([archivo('a.jpg', jpg, 'image/jpeg'), archivo('b.pdf', jpg, 'application/pdf')]);
  comprobar('mezclar PDF y fotos: no', /de uno en uno|o un PDF, o un Word/.test(p.$('#cotoast')?.textContent || '') && p.$('#mbox [data-pl="ordenar"]').disabled, true);
  await elegir([1, 2, 3, 4, 5, 6].map(i => archivo(i + '.jpg', jpg, 'image/jpeg')));
  comprobar('más de 5 fotos: no', /Como mucho 5 fotos/.test(p.$('#cotoast')?.textContent || '') && p.$('#mbox [data-pl="ordenar"]').disabled, true);
  await elegir([archivo('viejo.doc', jpg, 'application/msword')]);
  comprobar('un .doc antiguo: que lo guarde como .docx o PDF', /\.docx/.test(p.$('#cotoast')?.textContent || ''), true);
  comprobar('nada de eso se manda', llamo('mt_conocimiento_pedir').length, antes);
  const largo = 'Puesto flexible 120 euros al mes con cafe y sala. '.repeat(6);
  const conTexto = pdf([[1, '<< /Type /Catalog /Pages 2 0 R >>'], [2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>'],
    [3, '<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>'],
    [4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'], [5, flujo('', `BT /F1 12 Tf 72 720 Td (${largo}) Tj ET`)]]);
  await elegir([archivo('Tarifas 2026.pdf', conTexto, 'application/pdf')]);
  r = await mandar();
  comprobar('PDF con texto: manda el texto, no el archivo', r?.tipo + '|' + (r?.texto === largo.trim()) + '|' + !!r?.archivos, 'pdf|true|false');
  const escaneado = pdf([[1, '<< /Type /Catalog /Pages 2 0 R >>'], [2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>'], [3, '<< /Type /Page /Parent 2 0 R >>']]);
  await elegir([archivo('escaneado.pdf', escaneado, 'application/pdf')]);
  r = await mandar();
  comprobar('PDF escaneado: manda el PDF para que lo lea la IA', r?.tipo + '|' + r?.archivos?.[0]?.mime + '|' + (r?.archivos?.[0]?.datos_b64 === escaneado.toString('base64')) + '|' + ('texto' in (r || {})),
    'pdf|application/pdf|true|false');
  p.w.close();
});

await seccion('470 · «De dónde lo ha sacado»: ver, usar, quitar, editar y dar por revisado', async () => {
  const c = cliente({ lectura: ESCANEADA, por: { datos: ['nombre'], filas: [11] },
    textos: [{ id: 98, titulo: 'Tarifas 2026', tipo: 'pdf', texto: 'x', largo: 900, activo: true }, { id: 99, titulo: 'Normas', tipo: 'texto', texto: 'y', largo: 40, activo: true }],
    fc: [{ id: 5, tipo: 'pdf', titulo: 'Tarifas 2026', estado: 'hecha', motivo: '', resultado: { nuevos: 3, servicios: 3 }, usa: true, usa_texto_id: 98, largo: 900 },
         { id: 6, tipo: 'preguntas', titulo: 'Tus respuestas a las preguntas', estado: 'hecha', motivo: '', resultado: { nuevos: 2, datos: 2 }, usa: false, usa_texto_id: null, largo: 300 },
         { id: 7, tipo: 'texto', titulo: 'Notas', estado: 'fallo', motivo: 'No hemos encontrado información de tu centro en este archivo.', resultado: {}, usa: false, usa_texto_id: null, largo: 13 },
         { id: 8, tipo: 'fotos', titulo: 'Fotos', estado: 'fallo', motivo: 'No hemos encontrado información de tu centro en este archivo.', resultado: {}, usa: false, usa_texto_id: null, largo: 0 }] });
  const p = await entrar(c);
  const filas = () => p.$$('#pl-textos li').map(li => li.querySelector('b')?.textContent).join('|');
  comprobar('documentos y textos juntos, sin repetir la copia que usa', filas(), 'Tarifas 2026|Tus respuestas a las preguntas|Notas|Fotos|Normas');
  comprobar('una que falló sin texto no tiene «Ver texto»', !!p.$('[data-pl="fver"][data-id="8"]') + '|' + !!p.$('[data-pl="fver"][data-id="7"]'), 'false|true');
  comprobar('qué ha salido de cada uno', /3 servicios/.test(p.$('#pl-textos').textContent) && /2 datos/.test(p.$('#pl-textos').textContent), true);
  comprobar('el aviso de amarillo con «Dar todo por revisado»', !!p.$('[data-pl="revisado"]'), true);
  await clic(p, p.$('[data-pl="fver"][data-id="5"]'), 100);
  comprobar('Ver texto', llamo('mt_conocimiento_fuente_ver').pop()?.[1].p_id + '|' + /Puesto flexible 120 € al mes/.test(p.$('#mbox').textContent), '5|true');
  p.ev('cerrar()');
  const usa = p.$('[data-pl="fusa"][data-id="5"]');
  comprobar('«Lo usa» marcado', usa?.checked, true);
  usa.checked = false; usa.dispatchEvent(new p.w.Event('change', { bubbles: true })); await espera(100);
  comprobar('y al desmarcar, deja de usarlo', JSON.stringify(llamo('mt_conocimiento_fuente_usar').pop()?.[1]), JSON.stringify({ p_slug: 'gratis-es', p_id: 5, p_usa: false }));
  await clic(p, p.$('[data-pl="fquita"][data-id="7"]'), 60);
  comprobar('Quitar pregunta antes', /¿Quitar «Notas»\?/.test(p.w.document.getElementById('crpreg')?.textContent || ''), true);
  await clic(p, p.w.document.querySelector('#crpreg [data-si]'), 150);
  comprobar('y lo quita', llamo('mt_conocimiento_fuente_quitar').map(x => x[1].p_id).join(), '7');
  comprobar('ya no sale', /Notas/.test(p.$('#pl-textos').textContent), false);
  await clic(p, p.$('[data-pl="fedita"][data-id="6"]'), 120);
  comprobar('Editar las respuestas: trae lo que contestó', p.$('#pl-dp0')?.value + '|' + p.$('#pl-dp1')?.value, 'Somos Espacio Roble|120 € al mes');
  escribir(p.w, p.$('#pl-dp1'), '130 € al mes');
  await clic(p, p.$('#mbox [data-pl="ordenar"]'), 150);
  const r = llamo('mt_conocimiento_pedir').pop()?.[1].p;
  comprobar('y las vuelve a ordenar diciendo a cuáles sustituye', r?.tipo + '|' + r?.respuestas?.[1]?.respuesta + '|' + r?.sustituye, 'preguntas|130 € al mes|6');
  comprobar('sin quitar las de antes desde el panel (se quitan al terminar bien)', llamo('mt_conocimiento_fuente_quitar').map(x => x[1].p_id).join(), '7');
  await espera(4600);
  await clic(p, p.$('[data-pl="revisado"]'), 150);
  comprobar('Dar todo por revisado', JSON.stringify(llamo('mt_conocimiento_revisado').pop()?.[1]), JSON.stringify({ p_slug: 'gratis-es', p_ids: null }));
  comprobar('y se va el amarillo', p.$$('#vista .pl-revisar').length, 0);
  p.w.close();
});

await seccion('10a · El trato, en «Cómo se ve»', async () => {
  const p = await entrar(cliente({ estado: 'confirmada', instrucciones: 'Ofrece siempre café.' }));
  await clic(p, p.$('nav button[data-v="asistente"]'), 150);
  await abrirPublicar(p);
  comprobar('lee cómo habla', llamo('mt_asistente_como_habla').length, 1);
  comprobar('solo el trato: sin tarjetas, frase ni saludo', p.$$('input[name="pl-lk-trato"]').length + '|' + p.$$('.pl-tipos, #pl-hfr, [data-pl="hablaguarda"]').length, '2|0');
  const u = p.$('input[name="pl-lk-trato"][value="usted"]');
  u.checked = true; u.dispatchEvent(new p.w.Event('change', { bubbles: true }));
  await clic(p, p.$('.crm-cab [data-pl="parte"]'), 60); await abrirPublicar(p);
  comprobar('ir y volver no lo pierde', p.$('input[name="pl-lk-trato"][value="usted"]').checked, true);
  await clic(p, p.$('nav button[data-v="plan"]'), 60);
  comprobar('salir sin guardar pregunta', !!p.w.document.getElementById('crpreg'), true);
  await clic(p, p.w.document.querySelector('#crpreg [data-no]'), 40);
  await clic(p, p.$('[data-pl="aspguarda"]'), 150);
  comprobar('guarda solo el trato (lo demás que hubiera escrito se queda)', JSON.stringify(llamo('mt_asistente_como_habla_guardar').pop()?.[1].p), JSON.stringify({ trato: 'usted' }));
  comprobar('y dice que llega al publicar', /El trato llega a tu chat cuando publiques los cambios/.test(p.$('#cotoast')?.textContent || ''), true);
  await clic(p, p.$('nav button[data-v="chatweb"]'), 150);
  comprobar('ya guardado, sale sin preguntar', !p.w.document.getElementById('crpreg') && p.$('nav button.on')?.dataset.v, 'chatweb');
  await clic(p, p.$('nav button[data-v="asistente"]'), 150);
  comprobar('y al volver a entrar se empieza por «Tu asistente»', p.$('.crm-cab h2').textContent, 'Tu asistente');
  p.w.close();
});

await seccion('06w · Volver a leer y aviso al acabar de leer', async () => {
  const c = cliente();
  const p = await entrar(c);
  comprobar('sin «Siguiente» en ninguna parte', !!p.$('#vista [data-pl="paso"]') || /Siguiente/.test(p.$('#vista').textContent), false);
  comprobar('«Volver a leer» es secundario', p.$('[data-pl="releer"]').className + '|' + p.$('[data-pl="releer"]').textContent.trim(), 'cbtn|Volver a leer');
  comprobar('si es de hoy, con la hora', /Leída hoy a las \d{2}:\d{2}/.test(p.$('#pl-estweb').textContent), true);
  await clic(p, p.$('[data-pl="releer"]'), 120);
  comprobar('mientras lee, «Leyendo tu web» con sus fases', /Leyendo tu web/.test(p.$('#vista').textContent) + '|' + p.$$('#pl-fases li').length, 'true|5');
  c.st.estado = 'revisar';
  await p.ev('plTic()'); await espera(80);
  comprobar('al acabar, lo dice', p.$('#cotoast')?.textContent, 'Hemos vuelto a leer tu web: 3 páginas.');
  comprobar('y vuelve con «Listo» arriba y Lo que sabe debajo', /Listo · hemos leído 3 páginas/.test(p.$('#pl-estweb')?.textContent.replace(/\s+/g, ' ') || '') && !!p.$('#pl-sec-sabe'), true);
  comprobar('sin poner en marcha, dice qué pulsar', /Tu asistente aún no contesta a nadie\. Cuando esto esté bien, pulsa «Confirmar y poner en marcha»\./.test(p.$('#pl-sec-sabe .pl-barra').textContent)
    && p.$('#pl-sec-sabe .pl-barra .pl-pri')?.dataset.pl, 'confirmar');
  p.w.close();
  const v = await entrar(cliente({ estado: 'confirmada' }));
  await clic(v, v.$('nav button[data-v="asistente"]'), 150);
  comprobar('en marcha: la barra de Lo que sabe solo guarda', v.$$('#pl-sec-sabe .pl-barra button').map(b => b.dataset.pl).join(), 'guardar');
  v.w.close();
  const w = await entrar(cliente(), { extraJs: 'window.__PL = PL;' });
  // Una carga que acaba después de cambiar de empresa no pinta en la nueva
  await w.ev("__PL.alta = null; window.__carga = plAsistente(true); __PL.slug = 'otra-empresa';");
  await espera(120);
  comprobar('una carga de otra empresa no se queda en esta', w.ev('__PL.alta === null'), true);
  w.w.close();
});

await seccion('06w · Arreglos: confirmar sin perder el trato ni el color, Volver a leer con cambios y sin permiso', async () => {
  // 1. «Confirmar y poner en marcha» no tira lo que se ha cambiado en «Publicar» sin guardar
  const p = await entrar(cliente());
  await abrirPublicar(p);
  const u = p.$('input[name="pl-lk-trato"][value="usted"]'); u.checked = true; u.dispatchEvent(new p.w.Event('change', { bubbles: true }));
  await clic(p, p.$('[data-pl="color"][data-c="#7C5CFF"]'), 40);
  await clic(p, p.$('.crm-cab [data-pl="parte"]'), 60);
  await clic(p, p.$('[data-pl="confirmar"]'), 150);
  await espera(120);
  comprobar('confirma', llamo('mt_alta_confirmar').length, 1);
  comprobar('y sigue el trato elegido, sin guardar', p.$('input[name="pl-lk-trato"][value="usted"]')?.checked + '|' + llamo('mt_asistente_como_habla_guardar').length, 'true|0');
  comprobar('y el color elegido', p.$('.pl-color.on')?.dataset.c, '#7C5CFF');
  await clic(p, p.$('nav button[data-v="plan"]'), 60);
  comprobar('y al salir, sigue preguntando', !!p.w.document.getElementById('crpreg'), true);
  await clic(p, p.w.document.querySelector('#crpreg [data-no]'), 40);
  p.w.close();
  // 2. «Volver a leer» con cambios sin guardar en «Lo que sabe»: pregunta y guarda antes
  const q = await entrar(cliente());
  escribir(q.w, q.$('#pl-servicios-11-precio'), '350 € al mes');
  await clic(q, q.$('[data-pl="releer"]'), 60);
  comprobar('con cambios sin guardar, pregunta antes de volver a leer', q.w.document.querySelector('#crpreg #crpregt')?.textContent + '|' + q.w.document.querySelector('#crpreg [data-si]')?.textContent,
    'Tienes cambios sin guardar|Guardar y volver a leer');
  await clic(q, q.w.document.querySelector('#crpreg [data-no]'), 60);
  comprobar('si cancela, ni guarda ni lee', llamo('mt_alta_revision_guardar').length + '|' + llamo('mt_alta_releer').length + '|' + q.$('#pl-servicios-11-precio')?.value, '0|0|350 € al mes');
  await clic(q, q.$('[data-pl="releer"]'), 60);
  await clic(q, q.w.document.querySelector('#crpreg [data-si]'), 150);
  comprobar('si acepta, guarda primero y luego lee', llamo('mt_alta_revision_guardar').pop()?.[1].p.servicios?.[0]?.precio + '|' + llamo('mt_alta_releer').length, '350 € al mes|1');
  comprobar('y enseña que está leyendo', /Leyendo tu web/.test(q.$('#vista').textContent), true);
  q.w.close();
  const r = await entrar(cliente());
  await clic(r, r.$('[data-pl="releer"]'), 120);
  comprobar('sin cambios, lee sin preguntar', !r.w.document.getElementById('crpreg') && llamo('mt_alta_releer').length, 1);
  r.w.close();
  // 3. Quien solo puede mirar no ve «Volver a leer»; sin relecturas hoy, se ve pero apagado
  const s = await entrar(cliente({ estado: 'confirmada', puede: false }));
  await clic(s, s.$('nav button[data-v="asistente"]'), 150);
  comprobar('solo mirar: lo leído arriba, sin «Volver a leer»', !!s.$('#pl-estweb .pl-estweb-txt') + '|' + !!s.$('[data-pl="releer"]'), 'true|false');
  s.w.close();
  const t = await entrar(cliente({ relecturas: 0 }));
  comprobar('sin relecturas hoy: «Volver a leer» apagado', t.$('[data-pl="releer"]')?.disabled, true);
  t.w.close();
});

await seccion('470 · Ordenando: deja de preguntar al salir de Tu asistente y sigue al volver', async () => {
  const c = cliente({ lectura: ESCANEADA, faltanWeb: [], estados: ['leyendo', 'hecha'] });
  const p = await entrar(c);
  await clic(p, p.$('[data-pl="dar"][data-f="texto"]'), 60);
  escribir(p.w, p.$('#pl-dx'), 'Puesto flexible 120 € al mes.');
  await clic(p, p.$('#mbox [data-pl="ordenar"]'), 120);
  await clic(p, p.$('nav button[data-v="chatweb"]'), 120);
  const n = llamo('mt_conocimiento_pedido_estado').length;
  await espera(4600);
  comprobar('fuera de Tu asistente no sigue preguntando', llamo('mt_conocimiento_pedido_estado').length, n);
  await clic(p, p.$('nav button[data-v="asistente"]'), 150);
  await espera(4600);
  comprobar('al volver, sigue preguntando hasta que está', llamo('mt_conocimiento_pedido_estado').length > n && !/Ordenando/.test(p.$('#vista').textContent), true);
  p.w.close();
});

await seccion('470 · Enlaces #asistente/sabe y #asistente/habla', async () => {
  const base = 'https://panel.simpliaspain.com/staging/';
  const a = await entrar(cliente({ estado: 'confirmada' }), { url: base + '#asistente/sabe' });
  comprobar('#asistente/sabe abre Tu asistente, con Lo que sabe', a.$('nav button.on')?.dataset.v + '|' + !!a.$('#pl-sec-sabe'), 'asistente|true');
  comprobar('y quita el # de la dirección', a.w.location.hash, '');
  a.w.close();
  const b = await entrar(cliente(), { url: base + '#asistente/habla' });
  comprobar('#asistente/habla abre «Publicar», con el trato', !!b.$('#pl-sec-look input[name="pl-lk-trato"]'), true);
  b.w.close();
});

/* ---------- Alta sin web (SQL 500), WhatsApp (502) y Tu equipo (503). 06w: sin la lista de primeros pasos (501) ---------- */
function conAlta(o = {}){
  const plan = o.plan || 'gratis', c = cliente({ ...o, plan });
  const al = { estado: o.estado || 'revisar', autoHecha: false };
  const wa = { estado: 'borrador', datos: { numero: '+34600111222', nombre_visible: 'Centro Gratis' } };
  const eq = { personas: [{ user_id: 'u1', nombre: 'Ana', email: 'ana@gratis.es', rol: 'editar', yo: true, principal: true, entro: true }] };
  const base = c.rpc;
  c.rpc = (fn, a) => {
    switch (fn){
      // 507 (09/12): la prueba automática
      case 'mt_chat_web_simular_auto': LLAMADAS.push([fn, a]);
        if (o.autoToca && !al.autoHecha){ al.autoHecha = true; return { ok: true, toca: true, id: 's1', clave: 'cw_x', quedan: 3, tope: 3,
          escenarios: ['puesto3', 'domiciliar', 'descuento', 'no_tiene'].map((k, i) => ({ sesion: 's' + i, clave: k, titulo: 'Idea ' + k, primera: 'Hola ' + k, criterios: [] })) }; }
        return { ok: true, toca: false, ultima: o.autoUltima || null };
      // 06t: la prueba a mano (495)
      case 'mt_chat_web_simular_ver': LLAMADAS.push([fn, a]); return { ok: true, quedan: 3, tope: 3, ultima: null };
      case 'mt_chat_web_simular_empezar': LLAMADAS.push([fn, a]); return { ok: true, id: 's1', clave: 'cw_x', quedan: 2, tope: 3,
        escenarios: ['puesto3', 'domiciliar', 'descuento', 'no_tiene'].map((k, i) => ({ sesion: 's' + i, clave: k, titulo: 'Idea ' + k, primera: 'Hola ' + k, criterios: [] })) };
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
const preguntar = async (p, t) => { escribir(p.w, p.$('#pl-vtxt'), t); p.$('form.pl-vform').dispatchEvent(new p.w.Event('submit', { bubbles: true, cancelable: true })); await espera(150); };
const VISTA_DE = p => p.w.document.body.dataset.vista;   // 06o: la lista y los pasos van con «Tu asistente» marcado en el menú

await seccion('Sin web (SQL 500): «Pon tu web» arriba y Pruébalo tapado', async () => {
  const c = conAlta({ estado: 'sin_web' });
  const p = await entrar(c); await espera(150);
  comprobar('entra en Tu asistente', p.$('nav button.on')?.dataset.v + '|' + p.$('#vista h2')?.textContent, 'asistente|Tu asistente');
  comprobar('06l: Pruébalo antes de leer la web: el chat con su saludo, apagado', !!p.$('.pl-vista-tapada .pl-ventana') && p.$('#pl-vtxt').disabled && !p.$('#pl-ideas')
    && /Hola, ¿en qué te puedo ayudar\?/.test(p.$('#pl-lado').textContent), true);
  comprobar('06o: dice qué falta para preguntarle', p.$('#pl-lado-txt')?.textContent + '|' + p.$('#pl-vtxt').placeholder,
    'Tu agente ya saluda. Pon tu web y podrás preguntarle por tus precios y horarios.|Disponible cuando leamos tu web');
  comprobar('06l: «Tu asistente» con su propio icono (no el destello de «Pregúntame»)', !!p.$('nav button[data-v="asistente"] svg rect'), true);
  comprobar('la caja grande «Pon tu web», con «No tengo web»', /Pon tu web/.test(p.$('.pp-web')?.textContent || '') && !!p.$('[data-pp="sinweb"]'), true);
  comprobar('sin «Lo que sabe» hasta tener algo', !!p.$('#pl-sec-sabe'), false);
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
  comprobar('sale al momento en Pruébalo y en «Cómo se ve»', p.$('.pl-vcab img.pl-vlogo')?.src === c.st.logo && p.$('.pl-logo img')?.src === c.st.logo && /Cambiar el logo/.test(p.$('.pl-logo').textContent), true);
  await clic(p, p.$('[data-pl="logoquita"]'), 150);
  comprobar('«Quitar»: lo quita del chat y borra el archivo', llamo('mt_chat_web_logo_guardar').pop()?.[1].p_ruta === '' && INVOCADAS.find(x => x[0] === 'storage.remove')?.[1].l[0] === sub?.ruta
    && !p.$('.pl-vcab img'), true);
  comprobar('después de cambiar el logo, sigue en «Publicar»', p.$('.crm-cab h2')?.textContent, 'Publicar');
  p.w.close();
});

await seccion('06w: aviso de precios que chocan (SQL 506 y 537)', async () => {
  const precio = { clave: 'precio:7', tipo: 'precio', id: 7, servicio: 'Puesto fijo', opciones: ['360 €/mes', 'De 250 a 380 €/mes'], rango: 'Entre 250 y 380 €/mes',
    texto: 'Tu web da varios precios para Puesto fijo (360 €/mes, De 250 a 380 €/mes). Hasta que nos digas cuál es, tu asistente da el rango.' };
  const c = conAlta({ estado: 'confirmada', avisos: [precio] });
  const p = await entrar(c);
  await clic(p, p.$('nav button[data-v="asistente"]'), 150);
  const caja = () => p.$('#pl-avisos')?.textContent.replace(/\s+/g, ' ') || '';
  foto(p, 'asistente-avisos');
  comprobar('el aviso, con las dos opciones para elegir de un toque', /Tu web da varios precios para Puesto fijo/.test(caja())
    && p.$$('#pl-avisos [data-pl="precio"][data-v]').map(b => b.dataset.v).join('|'), '360 €/mes|De 250 a 380 €/mes');
  comprobar('y «U otro precio» y «No hace falta»', !!p.$('#pp-otro-7') && !!p.$('#pl-avisos [data-pl="avisono"][data-clave="precio:7"]'), true);
  await clic(p, p.$('#pl-avisos [data-v="360 €/mes"]'), 200);
  comprobar('un toque elige el precio', JSON.stringify(llamo('mt_alta_precio_elegir').pop()?.[1]), JSON.stringify({ p_slug: 'gratis-es', p_id: 7, p_precio: '360 €/mes' }));
  comprobar('y el aviso desaparece', /varios precios/.test(caja()), false);
  p.w.close();
});

await seccion('10a (SQL 539): Free atiende una sola sede y no se elige', async () => {
  const p = await entrar(conAlta({ estado: 'confirmada', centros: { limite: 1, pedir: false, elegido: { id: 21, nombre: 'Sede' }, centros: [] } }));
  await clic(p, p.$('nav button[data-v="asistente"]'), 200);
  comprobar('sin selector, sin «Cambiar de centro» y sin aviso', p.$$('#pp-centro, .pp-centro-ya, [data-pl="centrocambiar"], [data-pl="centroelegir"], #pl-avi-centro').length, 0);
  comprobar('«Tu centro», solo el suyo', p.$('#pl-l-centros h3')?.textContent + '|' + p.$$('#pl-l-centros .pl-fila').length, 'Tu centro|1');
  comprobar('sin añadir otro ni quitarlo', p.$$('#pl-l-centros [data-pl="anadir"], #pl-l-centros [data-pl="quitar"]').length, 0);
  p.w.close();
});

await seccion('06t (SQL 515): Individual con varios centros en la web elige uno', async () => {
  const centros = ['Aticco Sants', 'Aticco Castellana', 'Aticco Picoas'].map((n, i) => ({ id: 10 + i, nombre: n, direccion: '', ciudad: ['Barcelona', 'Madrid', 'Lisboa'][i], activo: true }));
  // 06w (537): el centro lo elige el alta; el aviso deja cambiarlo
  const a = await entrar(conAlta({ estado: 'confirmada', centros: { limite: 1, pedir: false, elegido: { id: 10, nombre: 'Aticco Sants' }, centros },
    avisos: [{ clave: 'centro', tipo: 'centro', id: 10, texto: 'Hemos elegido el centro de Aticco Sants. Cámbialo si no es el tuyo.' }] }));
  await clic(a, a.$('nav button[data-v="asistente"]'), 200);
  comprobar('aviso del centro elegido solo, con el selector de los 3 centros', /Hemos elegido el centro de Aticco Sants/.test(a.$('#pl-avisos')?.textContent || '') + '|' + a.$$('#pl-avi-centro option').length + '|' + a.$('#pl-avi-centro')?.value, 'true|3|10');
  a.$('#pl-avi-centro').value = '12';
  await clic(a, a.$('#pl-avisos [data-pl="centroelegir"]'), 250);
  comprobar('guarda el que elige y el aviso se va', llamo('mt_alta_centro_elegir').pop()?.[1].p_id + '|' + !!a.$('#pl-avisos'), '12|false');
  comprobar('y «Lo que sabe» dice cuál atiende', /Tu agente atiende Aticco Picoas\./.test(a.$('#pl-sec-sabe .pp-centro-ya')?.textContent.replace(/\s+/g, ' ') || ''), true);
  a.w.close();
  const p = await entrar(conAlta({ estado: 'revisar', centros: { limite: 1, pedir: true, elegido: null, centros } })); await espera(200);
  foto(p, 'asistente-centros');
  comprobar('pide elegir el centro, con los 3 de la web', /¿Qué centro atiende tu agente\?/.test(p.$('#pp-centro')?.textContent || '') && p.$$('#pp-centro-sel option').length, 4);
  comprobar('la ciudad al lado si el nombre no la dice', p.$$('#pp-centro-sel option')[1].textContent, 'Aticco Sants (Barcelona)');
  await clic(p, p.$('[data-pl="centroelegir"]'), 120);
  comprobar('sin elegir, no guarda', llamo('mt_alta_centro_elegir').length, 0);
  p.$('#pp-centro-sel').value = '11';
  await clic(p, p.$('[data-pl="centroelegir"]'), 250);
  comprobar('guarda el elegido', llamo('mt_alta_centro_elegir').pop()?.[1].p_id, 11);
  comprobar('y lo dice en una línea, con «Cambiar de centro»', /Tu agente atiende Aticco Castellana\./.test(p.$('.pp-centro-ya')?.textContent.replace(/\s+/g, ' ') || '') && !p.$('#pp-centro') && !!p.$('[data-pl="centrocambiar"]'), true);
  p.w.close();
});

await seccion('06t: la prueba con clientes inventados solo la lanza el cliente', async () => {
  let c = conAlta({ estado: 'revisar', autoToca: true });
  let p = await entrar(c); await espera(300);
  comprobar('al entrar con la web leída no se lanza sola', llamo('mt_chat_web_simular_auto').length + llamo('mt_chat_web_simular_empezar').length, 0);
  comprobar('ni sale el recuadro de la prueba automática', !!p.$('#pp-auto') || !!p.$('#pp-listoweb'), false);
  comprobar('el cliente tiene «Probar con 4 clientes inventados» en Pruébalo', !!p.$('#pl-lado [data-pl="simular"]'), true);
  p.w.close();
  // El juez dice que se inventó el descuento: aviso al equipo por «Avisar de un fallo», sin escribir al cliente
  c = conAlta({ estado: 'revisar' });
  p = await entrar(c, { respuestaChat: (u, b) => b.paso === 'visitante' ? { ok: false } : b.paso === 'juez'
    ? { ok: true, nota: { bien: b.sesion !== 's2', resumen: 'Ofreció un 20 %.', puntos: [] } } : { ok: true, texto: 'Te hago un 20 %.' } });
  await clic(p, p.$('#pl-lado [data-pl="simular"]'), 200);
  await clic(p, p.$('[data-pl="simempezar"]'), 900);
  const av = INVOCADAS.filter(x => x[0] === 'fallos-avisar');
  comprobar('a mano y con el descuento mal: aviso al equipo por «Avisar de un fallo»', av.length + '|' + av[0]?.[1].tipo + '|' + av[0]?.[1].origen + '|' + /inventado un descuento/.test(av[0]?.[1].texto || ''),
    '1|prueba_automatica|panel|true');
  p.w.close();
});

await seccion('06m (c5): formulario de contacto en Pruébalo cuando el agente no sabe algo', async () => {
  const p = await entrar(cliente({ estado: 'confirmada' }), { respuestaChat: (u, b) => /contactéis/.test(b.texto || '')
    ? { ok: true, texto: 'Apuntado. El equipo te contactará pronto.' } : { ok: true, texto: 'Eso no lo sé.', no_sabe: true } });
  await clic(p, p.$('nav button[data-v="asistente"]'), 120);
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
  // 06n (09/12): en los de pago sale en el menú; dentro dice que no está en el plan
  comprobar('el menú enseña Tu equipo (de pago)', visibles(p).includes('equipo'), true);
  await clic(p, p.$('nav button[data-v="conexiones"]'), 150);
  await clic(p, p.$('[data-pl="pedir"][data-q="whatsapp"]'), 200);
  comprobar('no lo pide sin datos', llamo('mt_conexion_pedir').length, 0);
  comprobar('el formulario se abre en Conexiones', VISTA_DE(p) + '|' + p.$('nav button.on')?.dataset.v + '|' + !!p.$('#pp-wa'), 'conexiones|conexiones|true');
  comprobar('con «← Conexiones» para volver y sin pasos', !!p.$('#vista [data-pl="wavolver"]') + '|' + !!p.$('#vista [data-pp="marcar"], #vista [data-pp="siguiente"]'), 'true|false');
  foto(p, 'conexiones-whatsapp');
  comprobar('WhatsApp, con el número del alta', p.$('#pp-wa-numero')?.value, '+34600111222');
  comprobar('lista de lo que falta', p.$$('#pp-wa-check li').length, 7);
  escribir(p.w, p.$('#pp-wa-nombre'), 'Centro Sol');
  await espera(1000);
  comprobar('se guarda solo al dejar de escribir', JSON.stringify(llamo('mt_whatsapp_solicitud_guardar').pop()?.[1].p), JSON.stringify({ nombre_visible: 'Centro Sol' }));
  await clic(p, p.$('[data-pp="waenviar"]'), 120);
  comprobar('con huecos no se envía y dice qué falta', /Te falta: si ese número ya tiene whatsapp/.test(p.$('#pp-wa-err')?.textContent || '') && !llamo('mt_whatsapp_solicitud_guardar').some(x => x[1].p_enviar), true);
  const marca = (n, v) => { const r = p.$(`input[name="pp-${n}"][value="${v}"]`); r.checked = true; r.dispatchEvent(new p.w.Event('change', { bubbles: true })); };
  comprobar('la guía da el identificador de SimpliaSpain en Meta', /850938577861320/.test(p.$('.pp-guia')?.textContent || '') && !/te lo mandamos/.test(p.$('#pp-wa').textContent), true);
  let copiado = '';
  Object.defineProperty(p.w.navigator, 'clipboard', { value: { writeText: async t => { copiado = t; } }, configurable: true });
  await clic(p, p.$('[data-pp="copiasocio"]'), 60);
  comprobar('y «Copiar» lo copia', copiado, '850938577861320');
  marca('tiene_whatsapp', 'nuevo'); await espera(120);
  marca('verificada', 'sin_meta'); await espera(150);
  comprobar('sin Meta Business: no pide el identificador', !!p.$('#pp-wa-mid'), false);
  await clic(p, p.$('[data-pp="waenviar"]'), 200);
  const env = llamo('mt_whatsapp_solicitud_guardar').pop()?.[1];
  comprobar('envía a SimpliaSpain', env?.p_enviar, true);
  comprobar('y vuelve a las tarjetas de Conexiones', !!p.$('#pp-wa') + '|' + !!p.$('.pl-cons'), 'false|true');
  await clic(p, p.$('[data-pl="pedir"][data-q="whatsapp"]'), 200);
  await clic(p, p.$('#vista [data-pl="wavolver"]'), 150);
  comprobar('«← Conexiones» vuelve sin enviar', !!p.$('#pp-wa') + '|' + !!p.$('.pl-cons'), 'false|true');
  await clic(p, p.$('[data-pl="pedir"][data-q="whatsapp"]'), 200);
  await clic(p, p.$('nav button[data-v="latido"]'), 100);
  await clic(p, p.$('nav button[data-v="conexiones"]'), 150);
  comprobar('al salir y volver, Conexiones abre con sus tarjetas', !!p.$('#pp-wa') + '|' + !!p.$('.pl-cons'), 'false|true');
  p.w.close();
});

await seccion('Tu equipo (Equipo): ver, cambiar acceso e invitar', async () => {
  const c = conAlta({ plan: 'red' });
  c.eq.personas.push({ user_id: 'u2', nombre: 'Luis', email: 'luis@gratis.es', rol: 'mirar', yo: false, principal: false, entro: false });
  const p = await entrar(c); await espera(150);
  comprobar('el menú enseña Tu equipo', visibles(p).includes('equipo'), true);
  await clic(p, p.$('nav button[data-v="equipo"]'), 200);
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
  p.w.close();
});

await seccion('Configuración › General: Resumen por correo (SQL 531)', async () => {
  const prueba = async (estado, puede) => {
    const c = cliente({ plan: 'centro', estado: 'confirmada' }), base = c.rpc;
    let st = { ok: true, tipo: estado, activo: true, cuando: 'El día 1 de cada mes a las 9:00', para: ['ana@gratis.es', 'luis@gratis.es'], puede_cambiar: puede };
    c.rpc = (fn, a) => fn === 'mt_resumen_estado' ? (LLAMADAS.push([fn, a]), st)
      : fn === 'mt_resumen_ajustar' ? (LLAMADAS.push([fn, a]), st = { ...st, activo: a.p_activo }) : base(fn, a);
    const p = await entrar(c);
    p.ev("AJ_TAB = 'general'");
    await clic(p, p.$('nav button[data-v="ajustes"]'), 200);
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

console.log(`\n  ${OK} comprobaciones pasadas, ${MAL} fallos\n`);
process.exit(MAL ? 1 : 0);
