  /* ---------- 9 bis. Planes públicos (demo de staging, 04/12/2026) ----------
     Solo se mete en staging/demo/demo-datos.js (node demo/construir.mjs staging); la demo de producción no lo lleva.
     «Coworking Demo» en Individual (10.000 créditos, 62 % gastado) o, con ?plan=equipo, en Equipo (30.000).
     Todo inventado y solo en esta pestaña: nada se guarda, nada se cobra y nada sale.
     Pantallas: Plan y uso (créditos, escalones, facturas), Conexiones (chat, WhatsApp, correo, agenda, Meta Ads,
     Conecta tu CRM, Tus clientes), Chat de la web, Avisar de un fallo y la entrada con Google (?entrada=1).
     18/12: ?plan=a_medida enseña Conexiones como un cliente A medida (la galería de integraciones). Individual, con
     los formularios sin conectar (la entrada nueva); Equipo, con el de la web y el de Google Ads ya funcionando. */
  const PQ = new URLSearchParams(location.search);
  const PAMEDIDA = PQ.get('plan') === 'a_medida';
  const PEQUIPO = PQ.get('plan') === 'equipo' || PAMEDIDA;   // A medida lleva todo lo de Equipo
  const PPLAN = PAMEDIDA ? 'a_medida' : PEQUIPO ? 'red' : 'centro';

  const PMOD_IND = ['chat_web', 'panel', 'conocimiento', 'whatsapp', 'leads', 'avisos_equipo', 'agenda', 'formularios_web', 'socios', 'resumen_diario', 'correo_ia', 'marca_simplia'];
  const PMOD_EQ = ['chat_web', 'panel', 'conocimiento', 'whatsapp', 'leads', 'avisos_equipo', 'agenda', 'formularios_web', 'socios', 'resumen_diario', 'correo_ia',
    'agenda_equipo', 'asistencia', 'alquiler', 'informe_mensual', 'portales', 'formularios_ads', 'conecta_crm', 'encuestas'];
  const PPLANES = [
    { codigo: 'gratis', nombre: 'Free', centros: 1, usuarios: 1, modulos: ['chat_web', 'panel', 'conocimiento', 'marca_simplia'] },
    { codigo: 'centro', nombre: 'Individual', centros: 1, usuarios: 2, modulos: PMOD_IND },
    { codigo: 'red', nombre: 'Equipo', centros: 10, usuarios: 5, modulos: PMOD_EQ },
    { codigo: 'a_medida', nombre: 'A medida', centros: null, usuarios: null, modulos: null }
  ];
  const PESC = [[5000, 45, 444], [10000, 55, 552], [15000, 65, 648]].map(([creditos, m, a]) => ({ creditos, precio_mes_eur: m, precio_anual_eur: a }));
  const PCRED_PLANES = { gratis: { creditos_mes: 3000 }, centro: { creditos_mes: 5000 }, red: { creditos_mes: 30000 }, a_medida: { creditos_mes: null } };
  // 62 % gastado: Individual 6.200 de 10.000; Equipo 18.600 de 30.000. Un crédito: una persona atendida = 100, un correo respondido = 10, uno ordenado = 1.
  const PCRED = PEQUIPO
    ? { limite: 30000, usados: 18600, d: { conversaciones: { veces: 118, creditos: 11800 }, correo: { veces: 520, clasificados: 430, creditos: 5630 }, resto: { veces: 31, creditos: 1170 } } }
    : { limite: 10000, usados: 6200, d: { conversaciones: { veces: 38, creditos: 3800 }, correo: { veces: 150, clasificados: 140, creditos: 1640 }, resto: { veces: 19, creditos: 760 } } };
  const PX = {
    agenda: '', socios: 86, sociosCarga: { id: 1, en: iso(AHORA - 3 * DIA), archivo: 'clientes-coworking-demo.xlsx' },
    pedidas: 0, nCrm: 0, nClave: 0,
    claves: [], paginas: [],
    // 18/12: los formularios de la web y de Google Ads (SQL 556). Individual, sin conectar; Equipo, funcionando.
    form: PEQUIPO ? [{ canal_id: 'fw1', fuente: 'web', clave: 'demo_5f0c19ab82d34e6790bb41c8e2a67c2e', acaba_en: '7c2e', leads: 23, ultimo_lead_en: iso(AHORA - 5 * HORA) },
      { canal_id: 'fw2', fuente: 'google_ads', clave: 'demo_c1874d2e96fa40b3857e60d2f5a3b91a', acaba_en: 'b91a', leads: 11, ultimo_lead_en: iso(AHORA - 14 * HORA) }] : [], nForm: 2,
    crm: PEQUIPO ? { tipo: 'hubspot', estado: 'sin_probar', activo: false, cuenta: null, token_pista: '4f2a', url: null, secreto: null, detalle: null,
      opciones: { negocio: false }, catalogo: { pipelines: [] } } : null,
    envios: [],
    buzones: [{ id: 'bz-demo-1', email: BUZON_EMAIL, estado: 'conectado', modo: 'borrador', tiene_clave: true, mensaje: null, imap_host: 'mail.coworkingdemo.es', imap_puerto: 993,
      smtp_host: 'mail.coworkingdemo.es', smtp_puerto: 465, usuario: BUZON_EMAIL, clave: { accion: 'guardada', en: iso(AHORA - 9 * DIA), por: YO } }],
    centros: (PEQUIPO ? CENTROS : CENTROS.slice(0, 1)).map((c, i) => ({ clave: c.clave, nombre: c.nombre, direccion: c.dir, correo: 'visitas@coworkingdemo.es', duracion_min: 30, activo: true,
      calendario: i === 0, horario: { 1: [['09:00', '13:00'], ['15:00', '18:00']], 2: [['09:00', '13:00'], ['15:00', '18:00']], 3: [['09:00', '13:00'], ['15:00', '18:00']],
        4: [['09:00', '13:00'], ['15:00', '18:00']], 5: [['09:00', '14:00']], 6: [], 7: [] } })),
    chats: [
      { id: 'cw1', min: 1, linea: true, pide: true, nombre: 'Marta Ibáñez', email: 'marta@brava-studio.example', tel: '+34 611 222 333', pagina: 'https://coworkingdemo.es/despachos', ultimo: '¿Hay despacho para 4 personas en septiembre?',
        m: [['visitante', '¿Hay despacho para 4 personas en septiembre?'], ['asistente', 'Sí: en Castellana 120 tenemos despachos para 4 desde 1.250 € al mes + IVA. ¿Quieres venir a verlo? Te digo qué días hay hueco.'], ['visitante', 'Mejor el jueves por la tarde.'], ['asistente', 'Perfecto. El jueves tengo libre a las 16:00 y a las 17:30. ¿Cuál te va mejor?']] },
      { id: 'cw2', min: 60 * 5, nombre: 'Luis Corral', email: 'luis@kinto-labs.example', tel: '', pagina: 'https://coworkingdemo.es/tarifas', ultimo: '¿La oficina virtual incluye domicilio fiscal?',
        m: [['visitante', '¿La oficina virtual incluye domicilio fiscal?'], ['asistente', 'Sí. La oficina virtual (49 € al mes + IVA) incluye domicilio fiscal y comercial, recogida de correo y aviso al recibir paquetes.']] },
      { id: 'cw3', min: 60 * 26, nombre: null, email: '', tel: '', pagina: 'https://coworkingdemo.es/', ultimo: '¿Tenéis parking?',
        m: [['visitante', '¿Tenéis parking?'], ['asistente', 'En Castellana 120 y en Las Tablas hay parking en el mismo edificio. Si me dices en cuál estás interesado, te cuento precios y cómo reservarlo.']] }
    ]
  };
  Object.assign(PX, { fel: false, res: false, inf: false, resenaUrl: '', resultadosA: [YO] });
  // «Tus clientes»: WhatsApp conectado, pero el mensaje de cumpleaños aún sin aprobar por Meta (a medio poner)
  const pSociosEstado = () => ({ ok: true, autoservicio: true, empresa: EMPRESA, plan: { codigo: PPLAN, socios: true, disponible_en: { socios: ['centro', 'red'] } },
    socios: { total: PX.socios, con_nacimiento: Math.round(PX.socios * 0.74), whatsapp_posibles: Math.round(PX.socios * 0.48) },
    cargas: PX.sociosCarga ? [{ ...PX.sociosCarga }] : [],
    felicitaciones: { activo: PX.fel, whatsapp: { canal: true, plantilla: true, aprobada: false, activo: false } }, resenas: { activo: PX.res },
    centros: PX.centros.map(c => ({ slug: c.clave, nombre: c.nombre, activo: true, google_resena_url: PX.resenaUrl })),
    pack: { socios_informados: PX.inf, contrato_encargo: true }, resultados_a: PX.resultadosA.slice() });
  const pFactura = (dias, n, total) => ({ numero: 'F-DEMO-000' + n, pagada_en: iso(AHORA - dias * DIA), total_eur: total, url_pdf: 'https://pay.simpliaspain.demo/factura/' + n });
  const pFechaMes = n => iso(AHORA - n * 30 * DIA);

  // Una conversación del chat de la web, con quién la lleva (asistente o equipo)
  const pChat = c => ({ ok: true, conversacion: { id: c.id, primera_en: iso(AHORA - c.min * 60000 - 4 * 60000),
      equipo: { tomada: !!c.tomada, por: c.tomada ? 'Tú' : null, en_linea: !!c.linea, puede: true, pide: c.pide && !c.tomada ? iso(AHORA - c.min * 60000) : null } },
    mensajes: c.m.map(([rol, texto, en, por], i) => ({ rol, texto, por: por || null, creado_en: en || iso(AHORA - c.min * 60000 - (4 - i) * 45000), sin_ia: false })) });

  function pPlan() {
    const c = PCRED, esc = PEQUIPO ? null : 10000;
    const usuarios = PEQUIPO ? { max: 5, usados: 3 } : { max: 2, usados: 2 };
    return { ok: true, slug: SLUG, plan: PPLAN, nombre: PAMEDIDA ? 'A medida' : PEQUIPO ? 'Equipo' : 'Individual', estado: 'activo', conversaciones: c.limite / 100, centros: PEQUIPO ? 10 : 1,
      usuarios: usuarios.max, modulos: PAMEDIDA ? null : PEQUIPO ? PMOD_EQ : PMOD_IND, usadas: c.d.conversaciones.veces, sin_ia: 0, recargas: 0, quedan: (c.limite - c.usados) / 100,
      usuarios_usados: usuarios.usados, centros_usados: PEQUIPO ? CENTROS.length : 1, autoservicio: false, puede_cambiar: true, planes: PPLANES,
      mes: iso(AHORA).slice(0, 8) + '01', creditos: c.limite, creditos_usados: c.usados, creditos_quedan: c.limite - c.usados, desglose: c.d,
      tarifa: { conversacion: 100, correo_borrador: 10, correo_clasificar: 1 }, escalones: PESC, creditos_planes: PCRED_PLANES, creditos_escalon: esc };
  }
  function pCobro() {
    const p = pPlan();
    return { plan: PPLAN, estado: 'activo', con_cobro: true, puede_cambiar: true, tiene_portal: true, modo: 'prueba', periodo: 'mensual', creditos_escalon: p.creditos_escalon,
      cancela_al_final: false, periodo_fin: iso(AHORA + 21 * DIA),
      precios: [...PESC.flatMap(e => [
        { clave: 'centro_' + e.creditos + '_mensual', tipo: 'plan', plan: 'centro', periodo: 'mensual', importe_eur: e.precio_mes_eur, creditos: e.creditos },
        { clave: 'centro_' + e.creditos + '_anual', tipo: 'plan', plan: 'centro', periodo: 'anual', importe_eur: e.precio_anual_eur, creditos: e.creditos }]),
        { clave: 'red_mensual', tipo: 'plan', plan: 'red', periodo: 'mensual', importe_eur: 130 }, { clave: 'red_anual', tipo: 'plan', plan: 'red', periodo: 'anual', importe_eur: 1320 },
        { clave: 'montaje', tipo: 'montaje', importe_eur: 149 }],
      // Con IVA (21 %). La primera lleva también la puesta en marcha (149 €).
      facturas: PEQUIPO ? [pFactura(8, 3, 157.3), pFactura(38, 2, 157.3), pFactura(68, 1, 337.59)] : [pFactura(8, 3, 66.55), pFactura(38, 2, 66.55), pFactura(68, 1, 246.84)] };
  }
  const pCrmEstado = () => !PEQUIPO ? { ok: true, modulo: false, disponible: true } : {
    ok: true, modulo: true, disponible: true, conexion: PX.crm ? { ...PX.crm } : null,
    cuentas: { verificando: 0, enviados_30d: PX.envios.filter(e => e.estado === 'enviado').length, en_cola: 0, fallidos: 0, esperando_token: 0 },
    envios: PX.envios.map(e => ({ ...e })) };
  const pPipes = [{ id: 'p1', nombre: 'Ventas', etapas: [{ id: 'e1', nombre: 'Lead nuevo' }, { id: 'e2', nombre: 'Visita agendada' }, { id: 'e3', nombre: 'Propuesta' }] }];
  const pHex = n => Array.from({ length: n }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('');

  // 06/12 (SQL 490): «De qué te preguntan» y «Lo que no supo contestar» en el Latido. Los temas salen
  // de lo que escriben las personas de la demo, con las mismas palabras que mt_temas; las preguntas,
  // inventadas sobre esas personas. Nada se guarda.
  const pqNorm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const PQ_TEMAS_DEMO = [
    ['precios', 'Precios', /(^|[^a-z0-9])(precios?([^a-z]|$)|tarifas?([^a-z]|$)|cuanto (cuesta|cuestan|vale|valen|sale|salen)|coste|cuesta|presupuesto|mensualidad|[0-9]+ ?(€|euros?))/],
    ['visitas', 'Visitas', /(^|[^a-z0-9])(visit[a-z]*|pasar(me|nos)? a ver|ir a ver|citas?([^a-z]|$)|ensenar[a-z]*)/],
    ['disponibilidad', 'Disponibilidad', /(^|[^a-z0-9])(disponib[a-z]*|libres?([^a-z]|$)|huecos?([^a-z]|$)|hay sitio)/],
    ['horarios', 'Horarios', /(^|[^a-z0-9])(horarios?|a que hora|abr(is|e|en)([^a-z]|$)|24 ?(h|horas)([^a-z]|$)|fines? de semana|sabados?([^a-z]|$))/],
    ['domiciliacion', 'Domiciliación', /(^|[^a-z0-9])(domicili[a-z]*|direccion (fiscal|social|comercial)|correspondencia|paqueteria)/],
    ['parking', 'Parking', /(^|[^a-z0-9])(parking|aparca[a-z]*|garajes?([^a-z]|$)|coches?([^a-z]|$)|motos?([^a-z]|$))/],
    ['contrato', 'Contrato y fianza', /(^|[^a-z0-9])(contratos?([^a-z]|$)|permanencia|fianza|preaviso)/],
    ['incluye', 'Qué incluye', /(^|[^a-z0-9])(inclu(ye|yen|ido|idos|ida|idas)([^a-z]|$)|wi-?fi|internet|limpieza|cafe([^a-z]|$)|taquillas?([^a-z]|$))/],
    ['llegar', 'Cómo llegar', /(^|[^a-z0-9])(como (llego|llegar)|metro([^a-z]|$)|ubicacion)/]
  ];
  // [pregunta, tema, cuántas personas, hace cuántos días la última]
  const PQ_PREGUNTAS_DEMO = [
    ['¿Tenéis parking para motos en el edificio?', 'Parking', 4, 1], ['¿Se puede ir con el perro a la oficina?', null, 3, 2],
    ['¿La factura sale con el IVA desglosado cada mes?', 'Precios', 2, 4], ['¿Abrís el 24 y el 31 de diciembre?', 'Horarios', 2, 6],
    ['¿Hay duchas para ir en bici?', null, 1, 9], ['¿Puedo recibir paquetes grandes, de más de 20 kilos?', 'Domiciliación', 1, 13],
    ['¿La fianza se devuelve al terminar el contrato?', 'Contrato y fianza', 1, 24], ['¿Se puede pintar la pared del despacho?', null, 1, 50]
  ];
  R.mt_mis_temas = a => {
    const desde = desdeDe(a, 24 * 30);
    const v = conversacionesQueCuentan().filter(c => c.ultima > desde);
    const temas = PQ_TEMAS_DEMO.map(([clave, nombre, re]) => ({ clave, nombre,
      conversaciones: v.filter(c => c.msgs.some(m => m.papel === 'human' && re.test(pqNorm(m.contenido)))).length }))
      .sort((x, y) => y.conversaciones - x.conversaciones);
    const gente = vivas();
    let i = 0;
    const preguntas = PQ_PREGUNTAS_DEMO.map(([pregunta, tema, n, dias]) => {
      const quien = [];
      for (let k = 0; k < n && gente.length; k++, i++) {
        const p = gente[(i * 5 + 3) % gente.length], cuando = AHORA - (dias + k * 3) * DIA - (i % 7) * HORA;
        if (cuando > desde) quien.push({ user_ref: p.user_ref, nombre: p.nombre, cuando: iso(cuando) });
      }
      return { pregunta, tema, veces: quien.length, ultima: quien[0]?.cuando, gente: quien };
    }).filter(p => p.veces).sort((x, y) => y.veces - x.veces);
    return { ok: true, total: v.length, temas, preguntas, preguntas_total: preguntas.reduce((s, p) => s + p.veces, 0),
      apunta_desde: iso(AHORA - 80 * DIA) };
  };

  // 21/12 (SQL 607): al pulsar una barra del Latido, quiénes son. Las mismas conversaciones que cuenta
  // cada barra (señales, mt_demanda y mt_mis_temas de la demo), una fila por persona.
  R.mt_latido_gente = a => {
    const bloque = a?.p_bloque, clave = String(a?.p_clave || '');
    const desde = a?.p_desde ? +new Date(a.p_desde) : null;
    let casa, frase = c => [...c.msgs].reverse().find(m => m.papel === 'human');
    if (bloque === 'senal' && ['interes', 'friccion', 'contacto', 'sin_respuesta'].includes(clave)){
      casa = c => c[clave] && (!desde || c.ultima >= desde) && (!a?.p_persona || c.p.user_ref === a.p_persona);
      // La frase que haría saltar la señal (patrones parecidos a mt_senales); si ninguna casa, la primera del cliente.
      const RE = { interes: /busc|interes|quiero|necesit|visit|disponib/, contacto: /@|[0-9]{9}/, friccion: /caro|precio|lejos|no me (convence|encaja)|pensar/ }[clave];
      frase = clave === 'sin_respuesta' ? (c => [...c.msgs].reverse().find(m => m.papel !== 'human'))
        : (c => [...c.msgs].reverse().find(m => m.papel === 'human' && RE.test(pqNorm(m.contenido))) || c.msgs.find(m => m.papel === 'human'));
    } else if (bloque === 'servicio') casa = c => SERVICIOS[c.servicio]?.nombre === clave && (!desde || c.ultima >= desde);
    else if (bloque === 'ubicacion') casa = c => c.centro?.lugar === clave && (!desde || c.ultima >= desde);
    else if (bloque === 'tema'){
      const t = PQ_TEMAS_DEMO.find(x => x[0] === clave); if (!t) return { ok: false, error: 'bloque' };
      const de = m => m.papel === 'human' && t[2].test(pqNorm(m.contenido));
      casa = c => c.ultima > desdeDe(a, 24 * 30) && c.msgs.some(de);
      frase = c => [...c.msgs].reverse().find(de);
    } else return { ok: false, error: 'bloque' };
    const convs = conversacionesQueCuentan().filter(casa).sort((x, y) => y.ultima - x.ultima);
    const porPersona = new Map();
    for (const c of convs){
      const g = porPersona.get(c.p.user_ref);
      if (g){ g.conversaciones++; continue; }
      porPersona.set(c.p.user_ref, { user_ref: c.p.user_ref, nombre: c.p.nombre || null, telefono: c.p.telefono || null,
        canal: c.canal || 'whatsapp_cloud', ultima: iso(c.ultima), conversaciones: 1,
        frase: String(frase(c)?.contenido || '').slice(0, 240) || null, lead: c.p.lead ? c.p.lead.id : null });
    }
    const gente = [...porPersona.values()];
    return { ok: true, bloque, clave, conversaciones: convs.length, personas: gente.length, mas: gente.length > 200, gente: gente.slice(0, 200) };
  };

  Object.assign(R, {
    mt_panel_entrar: () => ({ ok: true, reactivado: false }),
    mt_mi_conservacion: () => ({ ok: true, pendientes: 0, lista: [] }),
    mt_alta_estado: () => ({ ok: true, autoservicio: false }),
    mt_mi_plan: () => pPlan(),
    mt_cobro_info: () => pCobro(),
    mt_mis_conexiones: () => ({ ok: true, slug: SLUG, plan: PPLAN, puede_cambiar: true, autoservicio: false,
      chat: { modulo: true, hay: true, interruptor: 'todos', confirmada: true, detectado: { origen: 'https://coworkingdemo.es', visto_en: iso(AHORA - 2 * HORA) } },
      whatsapp: { modulo: true, conectado: true, ycloud: true, numero: '34910123456', pedido_en: null },
      correo: { modulo: true, conectado: true, email: BUZON_EMAIL, estado: 'ok', leido_en: iso(AHORA - 90000), pedido_en: null },
      agenda: { centros: PX.centros.length, tope_centros: PEQUIPO ? 10 : 1, usa_calcom: false, modulo: true, modo: PX.agenda } }),
    mt_conexion_pedir: () => ({ ok: true, ya: false, pedido_en: iso(Date.now()) }),
    // 24/12 (SQL 698): unos portales con avisos y otros aún sin ninguno
    mt_integraciones_leer: () => ({ puede_editar: true, integraciones: INTEG.map(i => ({ ...i, url: intCorta(i.url) })),
      portales: { idealista: { n: 38, ultimo: iso(Date.now() - 3 * HORA) }, workinspace: { n: 2, ultimo: iso(Date.now() - 50 * HORA) } } }),
    // 18/12: formularios de la web y de Google Ads. La clave es de mentira: no recibe nada.
    mt_panel_formulario_estado: () => ({ ok: true, puede: true, claves: PX.form.map(({ clave, ...k }) => ({ ...k, se_ve: !!clave })) }),
    mt_panel_formulario_clave: a => {
      PX.form.push({ canal_id: 'fw' + (++PX.nForm), fuente: a?.p_fuente === 'google_ads' ? 'google_ads' : 'web', via: ['linkedin', 'tiktok', 'typeform'].includes(a?.p_fuente) ? a.p_fuente : null, clave: 'demo_' + pHex(32), leads: 0, ultimo_lead_en: null });
      const k = PX.form[PX.form.length - 1]; k.acaba_en = k.clave.slice(-4);
      return { ok: true, canal_id: k.canal_id, clave: k.clave, url: 'https://panel.simpliaspain.com/demo/sin-envio' };
    },
    // 25/12 (SQL 706): la clave se puede volver a ver
    mt_panel_formulario_ver: a => { const k = PX.form.find(x => x.canal_id === a?.p_canal); return k?.clave ? { ok: true, canal_id: k.canal_id, clave: k.clave, url: 'https://panel.simpliaspain.com/demo/sin-envio' } : { ok: false, mensaje: 'Esta clave no se puede ver.' }; },
    mt_panel_formulario_probar: a => {
      const k = PX.form.find(x => x.canal_id === a?.p_canal); if (k){ k.leads++; k.ultimo_lead_en = iso(Date.now()); }
      return { ok: true, avisar: true };
    },
    mt_panel_formulario_quitar: a => { PX.form = PX.form.filter(x => x.canal_id !== a?.p_canal); return { ok: true }; },

    // Agenda de visitas: encendida o apagada, centros y calendario
    mt_agenda_config: () => ({ ok: true, modo: PX.agenda, usa_calcom: false, centros: PX.centros.map(c => ({ ...c })) }),
    mt_agenda_encender: a => { PX.agenda = a?.p_encender ? 'todos' : ''; return { ok: true, modo: PX.agenda }; },
    mt_agenda_centro_guardar: a => {
      const d = a?.p_datos || {}, i = PX.centros.findIndex(c => c.clave === d.clave);
      if (i < 0 && PX.centros.length >= (PEQUIPO ? 10 : 1)) return { ok: false, error: 'limite_centros', tope: PEQUIPO ? 10 : 1 };
      if (i >= 0) Object.assign(PX.centros[i], d); else PX.centros.push({ activo: true, calendario: false, ...d });
      return { ok: true, clave: d.clave };
    },
    mt_agenda_calendario_guardar: a => { const c = PX.centros.find(x => x.clave === a?.p_clave); if (c) c.calendario = !!a.p_url; return { ok: true }; },

    // Correo: el buzón de la demo ya está conectado; se puede cambiar la contraseña, conectar otro o desconectar (solo en esta pestaña)
    mt_panel_correo_estado: () => ({ ok: true, modulo: true, puede: true, tope: PEQUIPO ? 3 : 1, buzones: PX.buzones.map(b => ({ ...b, leido_en: b.estado === 'conectado' ? iso(Date.now() - 80000) : null })) }),
    mt_panel_correo_auto: () => ({ ok: true, abierto: false }),
    mt_panel_correo_conectar: a => {
      let b = PX.buzones.find(x => x.email === a?.p_email);
      if (!b) {
        if (PX.buzones.length >= 5) return { ok: false, error: 'datos', mensaje: 'Ya tienes 5 buzones conectados.' };
        b = { id: 'bz-demo-' + (PX.buzones.length + 1), email: a.p_email, modo: 'sombra', mensaje: null, imap_host: a.p_imap_host, imap_puerto: a.p_imap_puerto,
          smtp_host: a.p_smtp_host, smtp_puerto: a.p_smtp_puerto, usuario: a.p_usuario || a.p_email };
        PX.buzones.push(b);
      }
      Object.assign(b, { estado: 'conectado', tiene_clave: true, clave: { accion: a.p_clave ? 'cambiada' : 'guardada', en: iso(Date.now()), por: YO } });
      return { ok: true, buzon: b.id };
    },
    mt_panel_correo_desconectar: a => { const b = PX.buzones.find(x => x.id === a?.p_buzon); if (b) Object.assign(b, { estado: 'sin_clave', tiene_clave: false, clave: { accion: 'borrada', en: iso(Date.now()), por: YO } }); return { ok: true }; },

    // Formularios de Meta Ads (solo Equipo): sin nada conectado todavía
    mt_panel_meta_estado: () => ({ ok: true, modulo: PEQUIPO, puede: true, modo: 'todos', facebook: true, paginas: PX.paginas.map(p => ({ ...p })), claves: PX.claves.map(k => ({ ...k })) }),
    mt_panel_meta_inicio: () => ({ ok: false, mensaje: 'Demo: aquí se abriría Facebook para elegir la página de tus anuncios. Nada se conecta.' }),
    mt_panel_meta_clave: () => {
      const k = { canal_id: 'k' + (++PX.nClave), acaba_en: pHex(4), creada_en: iso(Date.now()), leads: 0, ultimo_lead_en: null };
      PX.claves.push(k);
      return { ok: true, url: 'https://demo.simpliaspain.com/entrada/meta', clave: 'demo-' + pHex(40) };
    },
    mt_panel_meta_clave_quitar: a => { PX.claves = PX.claves.filter(k => k.canal_id !== a?.p_canal); return { ok: true }; },
    mt_panel_meta_pagina_quitar: a => { PX.paginas = PX.paginas.filter(p => p.id !== a?.p_pagina); return { ok: true }; },

    // Conecta tu CRM (solo Equipo): token guardado, falta probar
    mt_crm_estado: () => pCrmEstado(),
    mt_crm_guardar: a => {
      const d = a?.p_datos || {};
      if (d.tipo) {
        const antes = PX.crm && PX.crm.tipo === d.tipo ? PX.crm : null;
        PX.crm = { tipo: d.tipo, estado: d.tipo === 'webhook' ? 'sin_probar' : 'ok', activo: false, detalle: null, opciones: d.opciones || {}, url: d.url || antes?.url || null,
          cuenta: d.tipo === 'webhook' ? null : 'Coworking Demo (' + (d.tipo === 'hubspot' ? 'HubSpot' : 'Pipedrive') + ')',
          token_pista: d.token ? d.token.slice(-4) : antes?.token_pista || null, secreto: d.tipo === 'webhook' ? (antes?.secreto || pHex(64)) : null,
          catalogo: d.tipo === 'webhook' ? { pipelines: [] } : { pipelines: pPipes } };
      }
      if ('activo' in d && PX.crm) PX.crm.activo = !!d.activo;
      return pCrmEstado();
    },
    mt_crm_probar: () => {
      if (PX.crm) PX.crm.estado = 'ok';
      const id = ++PX.nCrm;
      PX.envios.unshift({ id, tipo: 'prueba', nombre: 'Prueba SimpliaSpain', creado_en: iso(Date.now()), estado: 'enviado', intentos: 1, error: null });
      return { ok: true, id };
    },
    mt_crm_quitar: () => { PX.crm = null; PX.envios = []; return { ok: true }; },
    mt_crm_secreto_nuevo: () => { if (PX.crm) PX.crm.secreto = pHex(64); return pCrmEstado(); },
    mt_crm_reintentar: () => ({ ok: true, reintentados: 0 }),

    // Tus clientes (Excel): 86 cargados; subir otro archivo se revisa de verdad, pero no se guarda
    mt_panel_socios_estado: () => pSociosEstado(),
    mt_panel_socios_ajustes: a => {
      const aj = a?.p_ajustes || {};
      if (aj.centros && aj.centros.some(c => c.google_resena_url && !/^https:[/][/]/.test(c.google_resena_url)))
        return { ok: false, error: 'ajustes_no_validos', errores: [{ problema: 'El enlace de reseñas tiene que empezar por https://' }] };
      if ('felicitaciones' in aj) PX.fel = aj.felicitaciones === 'Sí';
      if ('resenas' in aj) PX.res = aj.resenas === 'Sí';
      if (aj.confirma_informados === 'Sí') PX.inf = true;
      if (aj.centros) for (const c of aj.centros) PX.resenaUrl = c.google_resena_url || '';
      if (aj.resultados_a) PX.resultadosA = aj.resultados_a;
      return { ok: true, estado: pSociosEstado() };
    },
    mt_panel_socios_importar: a => {
      const todas = a?.p_filas || [], filas = todas.filter(x => Object.keys(x).length);
      const malas = filas.filter(x => 'Correo' in x && x.Correo && !/@/.test(x.Correo));
      const errores = malas.map(x => ({ fila: todas.indexOf(x) + 2, campo: 'Correo', problema: 'El correo no es válido.', valor: x.Correo }));
      const validas = filas.length - malas.length;
      if (!validas) return { ok: false, error: 'ninguna_valida', mensaje: 'Ninguna fila se puede cargar.', errores, errores_total: errores.length };
      if (a.p_cargar) { PX.socios = validas; PX.sociosCarga = { id: 2, en: iso(Date.now()), archivo: a.p_archivo || 'clientes.xlsx' }; }
      return { ok: true, modo: a.p_cargar ? 'cargada' : 'validada', filas: todas.length, validas, errores_total: errores.length, errores, repetidas: 0,
        nuevos: validas, actualizados: 0, sin_cambios: 0, avisos: { sin_nacimiento: 0, sin_telefono: 0, centros_desconocidos: [] }, consentimiento: { aceptan: validas, no_aceptan: 0, sin_dato: 0 } };
    },
    mt_panel_exportar: a => ({ ok: true, pagina: a?.p_pagina || 0, mas: false, filas: [] }),

    // Chat de la web
    mt_chat_web_instalacion: () => ({ ok: true, clave: 'cw_demo', linea: '<script src="https://www.simpliaspain.com/chat/v1.js" data-clave="cw_demo" async></script>',
      origenes: ['https://coworkingdemo.es', 'https://www.coworkingdemo.es'], web: 'https://coworkingdemo.es', interruptor: 'todos', confirmada: true,
      detectado: { origen: 'https://coworkingdemo.es', visto_en: iso(AHORA - 2 * HORA) } }),
    mt_mis_chats_web: () => ({ ok: true, conversaciones: PX.chats.map(c => ({ id: c.id, primera_en: iso(AHORA - c.min * 60000 - 4 * 60000), ultima_en: iso(AHORA - c.min * 60000), mensajes: c.m.length, en_linea: !!c.linea, pide: !!c.pide,
      origen: 'https://coworkingdemo.es', pagina: c.pagina, plan: PPLAN, prueba: false, ultimo: c.ultimo,
      lead: c.nombre ? { nombre: c.nombre, email: c.email, telefono: c.tel } : null })) }),
    mt_mi_chat_web: a => { const c = PX.chats.find(x => x.id === a?.p_id); return c ? pChat(c) : { ok: false, error: 'no_encontrado' }; },
    // Tomar el control del chat: de mentira. El visitante «contesta» solo a los pocos segundos.
    mt_chat_web_tomar: a => {
      const c = PX.chats.find(x => x.id === a?.p_id); if (!c) return { ok: false, error: 'no_encontrado' };
      c.tomada = !!a.p_tomar; c.pide = false; return pChat(c);
    },
    mt_chat_web_escribir: a => {
      const c = PX.chats.find(x => x.id === a?.p_id); if (!c || !c.tomada) return { ok: false, mensaje: 'Toma el control antes de escribir.' };
      c.m.push(['equipo', String(a.p_texto || '').slice(0, 1000), iso(Date.now()), 'Tú']); c.ultimo = a.p_texto;
      if (!c.contesto){
        c.contesto = true;
        setTimeout(() => { c.ultimo = '¡Qué bien, gracias! Me quedo con el de las 17:30.'; c.m.push(['visitante', c.ultimo, iso(Date.now())]); }, 5000);
      }
      return pChat(c);
    },
    // Tu equipo
    mt_equipo: () => ({ ok: true, plan: PPLAN, manda: true, puede_invitar: true, max: PEQUIPO ? 5 : null, hay: 3, personas: [
      { user_id: 'u1', nombre: 'Clara Romero', email: 'direccion@coworkingdemo.es', principal: true, yo: true, entro: true },
      { user_id: 'u2', nombre: 'Pablo Nieto', email: 'comercial@coworkingdemo.es', rol: 'editar', entro: true },
      { user_id: 'u3', nombre: 'Inés Vidal', email: 'recepcion@coworkingdemo.es', rol: 'mirar', entro: false }] })
  });

  // Las funciones de Supabase (pago, portal, avisar de un fallo): de mentira, no salen de la pestaña.
  async function demoInvocar(fn, o) {
    await new Promise(r => setTimeout(r, 500 + azar() * 500));
    if (fn === 'planes-mejorar') return { data: { accion: 'demo', mensaje: 'Demo: aquí se abriría el pago seguro. Nada se cobra y tu plan no cambia.' }, error: null };
    if (fn === 'planes-portal') return { data: { accion: 'demo', mensaje: 'Demo: aquí se abriría el portal para gestionar el pago y descargar las facturas.' }, error: null };
    if (fn === 'fallos-avisar') return { data: { ok: true }, error: null };
    return { data: null, error: { message: 'No disponible en la demo' } };
  }
  // Entrada con Google (?entrada=1): sin sesión hasta pulsar «Entrar» o «Entrar con Google»; todo de mentira.
  const PENTRADA = PQ.has('entrada');
  // (La demo no guarda nada en el navegador: la vuelta de Google se avisa en la dirección, ?google=ok.)
  let PENTRO = !PENTRADA || PQ.get('google') === 'ok';
  const demoSesion = () => PENTRO ? SESION : null;
  const demoEntrar = () => { PENTRO = true; };
  async function demoGoogle() {
    aviso('Demo: aquí se abriría Google para elegir la cuenta. Entras con una cuenta de ejemplo.');
    setTimeout(() => { const u = new URL(location.href); u.searchParams.set('google', 'ok'); location.href = u.href; }, 1600);
    return { data: {}, error: null };
  }
  // Sin la franja naranja de staging; y, arriba, para cambiar de plan o ver la entrada.
  const pEstilo = document.createElement('style');
  pEstilo.textContent = `
    .staging{display:none!important}
    @media (min-width:1024px){body.lateral:has(> .staging) header{top:0!important}}
    .demo-plan{position:fixed;right:14px;bottom:14px;z-index:80;display:flex;align-items:center;gap:4px;padding:5px 6px 5px 12px;border-radius:999px;background:#fff;
      border:1px solid #D5DEEA;box-shadow:0 6px 20px rgba(15,23,42,.12);font:600 12px/1 system-ui,-apple-system,Segoe UI,sans-serif;color:#475569}
    .demo-plan a{padding:6px 10px;border-radius:999px;color:#1D4ED8;text-decoration:none}
    .demo-plan a.on{background:#1D4ED8;color:#fff}
    .demo-plan a:hover:not(.on){background:#EEF4FF}
    .demo-plan i{font-style:normal;color:#CBD5E1}
    @media(max-width:700px){.demo-plan{display:none}}`;
  document.head.appendChild(pEstilo);
  function pBarra() {
    if (document.querySelector('.demo-plan')) return;
    const b = document.createElement('span'); b.className = 'demo-plan';
    b.innerHTML = `Ver como <a href="?plan=individual" class="${PEQUIPO || PENTRADA ? '' : 'on'}">Individual</a><a href="?plan=equipo" class="${PEQUIPO && !PAMEDIDA && !PENTRADA ? 'on' : ''}">Equipo</a><a href="?plan=a_medida" class="${PAMEDIDA && !PENTRADA ? 'on' : ''}">A medida</a><i>·</i><a href="?entrada=1${PEQUIPO && !PAMEDIDA ? '&plan=equipo' : ''}" class="${PENTRADA ? 'on' : ''}">Entrada con Google</a>`;
    document.body.appendChild(b);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pBarra); else pBarra();
