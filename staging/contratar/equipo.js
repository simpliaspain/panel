// Contratar una oficina virtual: la pantalla del equipo («Contratos» en el panel). Primero lo que les toca, luego quién se ha quedado a medias y en qué paso.
// Se monta dentro de lo que se le dé: el panel la pone en su sección y revisar.html, sola. No sabe de sesiones ni de direcciones: se lo dan en «op».
//   montarContratos(raiz, { slug, fija, rpc(f, args), archivo(ruta), ir(id | null, empresa), empresa(nombre, titulo), toca(n), candado, borrarArchivos(rutas) }) → { lista, ver, refrescar, quitar }
'use strict';
(() => {
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const euros = (n) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: Number(n) % 1 ? 2 : 0 }).format(Number(n));
const fecha = (f) => (f ? new Date(f + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
const cuando = (f) => new Date(f).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const hace = (f) => { const m = Math.max(0, Math.round((Date.now() - new Date(f)) / 6e4)); return m < 2 ? 'ahora mismo' : m < 60 ? `hace ${m} minutos` : m < 1440 ? `hace ${Math.round(m / 60)} h` : m < 2880 ? 'hace un día' : `hace ${Math.floor(m / 1440)} días`; };
const enCuatro = (s) => String(s || '').replace(/(.{4})/g, '$1 ').trim(), plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

const HOY = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format();   // 2026-12-23

const VOLVER = '<button class="volver" id="volver"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>Contratos</button>';   // el mismo botón que en el resto del panel
const ACEPTA = 'aceptacion';   // el cliente ha pedido empezar el día que se acepte su contrato
const PASO = { quien: 'eligiendo quién contrata', datos: 'en sus datos', dni: 'en la foto del DNI', papeles: 'en los papeles de la empresa', cuenta: 'en el IBAN', repaso: 'en el repaso final' };
const ESTADO = { borrador: 'Rellenando', preparando_firma: 'Preparando el contrato', firma: 'Sin firmar', pago: 'Sin pagar', revision: 'Por revisar', cambios: 'Corrigiendo', aprobada: 'Falta vuestra firma', activa: 'Activa', rechazada: 'Rechazada', caducada: 'Caducada' };
const chapa = (e, llamar) => `<span class="es ${llamar ? 'r' : ['revision', 'aprobada'].includes(e) ? 't' : ''}">${llamar ? 'Llámale' : ESTADO[e] || esc(e)}</span>`;
const HIST = { abierta: 'Empieza la solicitud', avisos_whatsapp: 'Quiere los avisos por WhatsApp', avisos_correo: 'Quiere los avisos por correo', enviada: 'Envía los datos', firma_lista: 'Contrato listo para firmar', firmado: 'Firma', pago_avisado: 'Dice que ha pagado la garantía', vista: 'Ha visto los datos', aprobada: 'Aprobada', cambios: 'Se piden cambios', papeles_corregidos: 'Corrige los papeles', rechazada: 'Rechazada', activa: 'Contrato activo', caducada: 'Caducada', cliente_no_firma: 'El cliente no ha querido firmar', sociedad_no_firma: 'La sociedad ha rechazado firmar', corrige_sin_firmar: 'Corrige sus datos antes de firmar', correo_cambiado: 'Cambia su correo', reintento: 'Se vuelve a intentar lo que había fallado', no_avisar: 'Pide que no le recordéis más', eliminada: 'Eliminada' };
const TAREA = { enlace: 'el correo con su enlace', crear_firma: 'el contrato para firmar', correo_firma: 'el correo para firmar', correo_firma2: 'el correo al segundo firmante', datos_pago: 'el correo para pagar', aviso_revision: 'el aviso de revisión', correo_cambios: 'el correo con los cambios', correo_rechazo: 'el correo de rechazo', firma_sociedad: 'el aviso para firmar', bienvenida: 'el correo de bienvenida', aviso_centro: 'el aviso al centro', aviso_administracion: 'el aviso a administración', recordatorio: 'un recordatorio por correo', recordatorio_equipo: 'un recordatorio al equipo', archivar_firma: 'la anulación del contrato anterior', aviso_no_firma: 'un aviso al equipo', aviso_sociedad_no_firma: 'un aviso al equipo', aviso_caducada: 'un aviso al equipo', aviso_llamar: 'el aviso de llamarle', devolver_garantia: 'el aviso para devolver la garantía', recibido: 'el correo de «lo hemos recibido»', wa_recordatorio: 'un recordatorio por WhatsApp', wa_recibido: 'el WhatsApp de «lo hemos recibido»', wa_bienvenida: 'el WhatsApp de bienvenida', wa_equipo: 'el WhatsApp al equipo', mirar_firma: 'la comprobación de la firma' };
const fallo = (m) => ({ sin_permiso: 'No tienes permiso para ver esto. Hace falta ser administrador de la empresa.', red: 'No hay conexión. Inténtalo otra vez.',
  faltan_comprobaciones: 'Marca todas las comprobaciones.', falta_texto: 'Escribe el motivo.', ha_cambiado: 'El cliente la ha vuelto a enviar mientras la mirabas. Repásala otra vez antes de decidir.', eliminada: 'Esta contratación ya está eliminada.', en_curso: 'Ya ha firmado o ha pagado. Recházala antes de eliminarla, así recibe el aviso.', sin_firma: 'No hay un contrato firmado en vigor. Pide cambios para que firme otro.' })[m] || 'No se ha podido hacer. Recarga la página.';
// Abre el WhatsApp de quien está delante de la pantalla, con el saludo puesto.
const hablar = (f, empresa, cl = 'cl') => (f.movil ? `<a class="btn p ${cl}" href="https://wa.me/${esc(f.movil)}?text=${encodeURIComponent(`Hola${f.persona ? ', ' + f.persona : ''}. Te escribo de ${empresa} por tu oficina virtual${f.centro ? ' en ' + f.centro : ''}.`)}" target="_blank" rel="noopener">WhatsApp</a>` : '')
  + (f.telefono ? `<a class="btn p cl" href="tel:${esc(String(f.telefono).replace(/[^\d+]/g, ''))}">Llamar</a>` : '') + (!f.telefono && f.email ? `<a class="btn p cl" href="mailto:${esc(f.email)}">Correo</a>` : '');


window.montarContratos = (raiz, op) => {
const $ = (s, d = raiz) => d.querySelector(s), $$ = (s, d = raiz) => [...d.querySelectorAll(s)], main = $('#main'), rpc = op.rpc;
let slug = op.slug || '', filtro = null, vista = 0, abiertos = [], reloj = 0, enLista = false, pintado = '';
const porque = (m) => (m === 'solo_lectura' ? op.candado || 'Estás en solo lectura. Abre el candado de esta empresa en el panel y vuelve.' : fallo(m));
const mensaje = (t, extra = '') => { main.innerHTML = `<div class="eq pant"><h1>${esc(t)}</h1>${extra}</div>`; };
const deshaz = () => { vista++; clearInterval(reloj); enLista = false; abiertos.forEach((u) => URL.revokeObjectURL(u)); abiertos = []; };

// ---------- la lista ----------
const GRUPO = [['toca', 'Os toca'], ['medias', 'A medias'], ['activa', 'Activas'], ['', 'Todas']];
const detalle = (f) => {
  const veces = f.escritos ? `, ${plural(f.escritos, 'recordatorio enviado', 'recordatorios enviados')}` : '', no = f.sin_avisos ? '. Ha pedido que no le recordemos' : '';
  return ({ borrador: `Se quedó ${PASO[f.paso] || 'al principio'} ${hace(f.desde)}${veces}${no}`, preparando_firma: 'El contrato se está preparando', firma: `${f.falta_segundo ? 'Falta la firma de la otra persona' : 'Tiene el contrato y no lo ha firmado'}, ${hace(f.desde)}${veces}${no}`, pago: `Ha firmado y no ha pagado la garantía, ${hace(f.desde)}${veces}${no}`,
    cambios: `Le habéis pedido un cambio ${hace(f.desde)}${veces}${no}`, revision: `Ha firmado y dice que ha pagado, ${hace(f.revision_desde || f.desde)}`, aprobada: `Aprobada ${hace(f.aprobada_en || f.desde)}`, activa: `Empieza el ${fecha(f.fecha_inicio)}${f.numero ? `. Contrato ${f.numero}` : ''}`, rechazada: `Cerrada ${hace(f.desde)}`, caducada: `Sin terminar, cerrada ${hace(f.desde)}` })[f.estado] || '';
};
async function verLista(sinHistoria, callada) {
  if (!callada) { deshaz(); if (!sinHistoria) op.ir?.(null, slug); } const v = vista;
  const r = await rpc('mt_contrataciones_lista', { p_slug: slug }); if (v !== vista || (callada && (!r?.ok || JSON.stringify(r) === pintado))) return; if (!r?.ok) return mensaje(porque(r?.motivo));
  if (r.por_borrar?.length) op.borrarArchivos?.(r.por_borrar);   // archivos de las eliminadas que no se pudieron borrar entonces
  enLista = true; pintado = JSON.stringify(r); op.empresa?.(r.empresa, 'Oficinas virtuales'); const fs = r.filas, de = (g) => fs.filter((f) => !g || f.grupo === g), t = de('toca').length, m = de('medias').length;
  op.toca?.(t); if (filtro === null) filtro = t ? 'toca' : m ? 'medias' : '';
  const pinta = () => {
    main.innerHTML = `<div class="eq${callada ? '' : ' pant'}"><div class="fc"><div><h1>${t ? `<em>${plural(t, 'contratación', 'contrataciones')}</em> ${t === 1 ? 'os espera' : 'os esperan'}.` : 'Nada pendiente por vuestra parte.'}</h1></div>${r.url ? '<button class="btn cl p" id="copia">Copiar enlace para un cliente</button>' : r.modo === 'pruebas' ? '<span class="es">En pruebas</span>' : ''}</div>
    <div class="ta">${GRUPO.map(([g, l]) => `<button data-g="${g}" aria-pressed="${filtro === g}">${l}<b>${de(g).length}</b></button>`).join('')}</div>
    ${de(filtro).map((f) => `<div class="re"><div><button class="ab" data-id="${esc(f.id)}">${esc(f.nombre)}</button><span class="nota">${esc(f.centro)}</span></div><div>${chapa(f.estado, f.llamar)}<div class="nota" style="margin-top:4px">${esc(detalle(f))}</div></div>
      <div class="ac">${f.grupo === 'toca' ? `<button class="btn p" data-id="${esc(f.id)}">${f.estado === 'aprobada' ? 'Firmar' : 'Revisar'}</button>` : f.grupo === 'medias' ? hablar(f, r.empresa, f.llamar ? '' : 'cl') : `<button class="btn cl p" data-id="${esc(f.id)}">Ver</button>`}</div></div>`).join('') || `<p class="nota" style="padding:28px 0">${filtro === 'toca' ? 'No hay nada que revisar.' : 'No hay ninguna.'}</p>`}</div>`;
    $$('[data-id]').forEach((b) => { b.onclick = () => verUna(b.dataset.id); }); $$('[data-g]').forEach((b) => { b.onclick = () => { filtro = b.dataset.g; pinta(); $(`[data-g="${filtro}"]`).focus(); }; });
    if ($('#copia')) $('#copia').onclick = async (ev) => { try { await navigator.clipboard.writeText(r.url); ev.target.textContent = 'Copiado'; } catch { ev.target.textContent = 'No se ha podido copiar'; } };
  };
  pinta(); callada = true;
}

// ---------- una contratación ----------
async function verUna(id, nota, sinHistoria) {
  deshaz(); const v = vista; if (!sinHistoria) op.ir?.(id, slug);
  const c = await rpc('mt_contratacion_ver', { p_id: id }); if (v !== vista) return; if (!c?.ok) return mensaje(porque(c?.motivo), VOLVER), void ($('#volver').onclick = () => verLista());
  if (op.fija && c.slug !== slug) return verLista();   // la empresa la elige quien la monta (el panel): nada de otra
  slug = c.slug || slug;
  const d = c.datos || {}, k = c.contrato || {}, emp = d.tipo === 'empresa', fs = (d.firmantes || []).slice(0, emp ? 2 : 1), quien = (emp && d.empresa?.razon_social) || fs[0]?.nombre || c.email, falta = c.falta_segundo ? fs[1] : fs[0], persona = String(falta?.nombre || '').split(' ')[0];   // a quién se espera
  const inicio = k.fecha_inicio || d.fecha_inicio, tarde = ['pago', 'revision', 'aprobada'].includes(c.estado) && inicio && inicio !== ACEPTA && inicio < HOY();
  const decide = ['preparando_firma', 'firma', 'pago', 'revision'].includes(c.estado), aprueba = ['pago', 'revision'].includes(c.estado) && c.firma_vale, puede = c.permiso === 'editar';
  const f = (a, b) => (b ? `<div class="li"><div><span>${a}</span><b>${b}</b></div></div>` : ''), bloque = (t, h) => (h ? `<h2 class="b" style="margin-bottom:12px">${t}</h2><div class="caja">${h}</div>` : '');
  const deQuien = (o) => (fs.length > 1 && /^dni2?$/.test(o.tipo) ? ' de ' + (fs[o.tipo === 'dni' ? 0 : 1]?.nombre || '').split(' ')[0] : '');
  const docs = c.documentos.map((o) => ({ ...o, titulo: (/^dni2?$/.test(o.tipo) ? 'DNI' + (/^dni-delante/.test(o.nombre) ? ' delante' : /^dni-detras/.test(o.nombre) ? ' detrás' : '') : o.papel) + deQuien(o) })).sort((a, b) => (/^dni/.test(b.tipo) - /^dni/.test(a.tipo)) || a.tipo.localeCompare(b.tipo) || (/detras/.test(a.nombre) - /detras/.test(b.nombre)));
  docs.forEach((o, i) => { const n = docs.slice(0, i).filter((y) => y.titulo === o.titulo || y.antes === o.titulo).length; if (n) { o.antes = o.titulo; o.titulo += ' ' + (n + 1); } });   // dos archivos del mismo papel
  const otros = [...new Set(docs.filter((o) => !/^dni2?$/.test(o.tipo)).map((o) => o.papel))];
  const cks = !aprueba ? [] : [...fs.flatMap((p) => [['papeles', p.nombre, fs.length > 1 ? 'Es el nombre de su DNI' : 'Es el nombre del DNI'], ['papeles', p.nif, fs.length > 1 ? `Es el número del DNI de ${p.nombre.split(' ')[0]}` : 'Es el número del DNI']]),
    ...(emp ? [['papeles', `${d.empresa.razon_social}, ${d.empresa.cif}`, `Coincide con sus papeles: ${otros.join(', ')}`]] : otros.length ? [['papeles', otros.join(', '), 'Se lee bien y coincide']] : []),
    ['dinero', `${euros(k.garantia)} recibidos`, `En la cuenta de ${k.sociedad} que acaba en ${k.cuenta_fin}, con el concepto ${c.numero}`], ['titular', `Los manda ${quien}`, 'La cuenta de origen está a su nombre']];
  main.innerHTML = `<div class="eq pant">${VOLVER}${nota ? `<div class="aviso rojo" role="alert">${esc(nota)}</div>` : ''}
  <div class="fc" style="margin-top:10px"><div><h1>${esc(quien)}</h1><p class="sub">${[c.centro || k.centro_nombre, inicio && (inicio === ACEPTA ? 'empieza el día que firméis vosotros' : 'desde el ' + fecha(inicio))].filter(Boolean).map(esc).join(', ')}${c.numero ? `. Contrato ${esc(c.numero)}` : ''}</p></div><div class="ch2">${chapa(c.estado)}${puede && c.eliminar ? '<button class="at" id="eliminar" aria-expanded="false">Eliminar</button>' : ''}</div></div>
  <div id="borra" class="aviso borra" role="group" aria-label="Eliminar" hidden></div>
  ${c.prueba ? '<div class="aviso">Es una prueba. No es un contrato de verdad.</div>' : ''}${tarde ? `<div class="aviso">Pidió empezar el ${fecha(inicio)} y ese día ya ha pasado. El contrato lleva esa fecha.${c.estado === 'aprobada' ? '' : ' Si queréis otra, pídele que corrija sus datos.'}</div>` : ''}
  ${(c.fallos || []).length ? `<div class="aviso rojo">No ha salido ${[...new Set(c.fallos.map((x) => TAREA[x.tipo] || x.tipo))].map(esc).join(', ni ')}. Simplia ya está avisada.${puede ? '<br><button class="en" id="repetir">Volver a intentarlo</button>' : ''}</div>` : ''}
  ${c.cerrada_motivo ? `<div class="aviso">${esc(c.cerrada_motivo)}</div>` : ''}${c.cambios_texto && ['cambios', 'pago'].includes(c.estado) ? `<div class="aviso di"><b>Le habéis pedido</b>\n${esc(c.cambios_texto)}</div>` : ''}
  <div class="rv${decide ? '' : ' ya'}"><div class="vi"><div class="ta" role="group" aria-label="Papeles">${docs.map((o, i) => `<button data-v="${i}">${esc(o.titulo)}</button>`).join('')}<button data-v="datos">Datos</button></div><div id="visor"></div></div>
  <div><div id="lado"></div><h2 style="margin:36px 0 18px">Qué ha pasado</h2><ol class="cam">${c.historial.slice().reverse().filter((h) => h.que !== 'vista').map((h) => `<li class="h"><b>${esc(HIST[h.que] || h.que)}${h.que === 'firmado' ? ' ' + esc({ Cliente: fs[0]?.nombre, 'Cliente 2': fs[1]?.nombre, Sociedad: 'la sociedad', todos: 'todo el mundo' }[h.detalle] || '') : ''}</b><span>${cuando(h.cuando)}${h.quien ? `, ${esc(h.quien)}` : ''}</span></li>`).join('')}</ol>
    ${c.historial.some((h) => h.que === 'vista') ? `<details class="nota" style="margin-top:20px"><summary style="cursor:pointer">Quién ha mirado estos datos</summary>${c.historial.filter((h) => h.que === 'vista').reverse().map((h) => `<div>${esc(h.quien || 'Alguien del equipo')}, ${cuando(h.cuando)}</div>`).join('')}</details>` : ''}</div></div></div>`;
  window.scrollTo(0, 0); $('#volver').onclick = () => verLista(); op.empresa?.(c.empresa, `${quien} · Oficinas virtuales`);
  if ($('#repetir')) $('#repetir').onclick = async (e) => { e.target.disabled = true; const r = await rpc('mt_contratacion_repetir', { p_id: id }); verUna(id, r?.ok ? '' : porque(r?.motivo), true); };

  // --- eliminar: siempre con un segundo paso que dice qué va a pasar ---
  if ($('#eliminar')) $('#eliminar').onclick = () => {
    const z = $('#borra'), b = $('#eliminar'), cierra = () => { z.hidden = true; b.setAttribute('aria-expanded', 'false'); b.focus(); };
    if (!z.hidden) return cierra();
    const no = c.eliminar === 'en_curso', vivo = !['activa', 'rechazada', 'caducada'].includes(c.estado);
    z.innerHTML = `<b>${no ? 'Todavía no se puede eliminar' : `¿Eliminar la contratación de ${esc(quien)}?`}</b><p>${no ? fallo('en_curso')
      : c.eliminar === 'archivar' ? 'Sale de la lista. El contrato y sus papeles se conservan: si los necesitas, pídenoslos.' : `Se borran sus datos y sus papeles, y no se puede deshacer.${vivo ? ' Su enlace deja de funcionar.' : ''}`}</p>
      <div class="pie" style="margin-top:14px">${no ? '' : '<button class="btn p bo" id="borrar-si">Eliminar</button>'}<button class="${no ? 'btn cl p' : 'at'}" id="borrar-no">${no ? 'Entendido' : 'Cancelar'}</button></div><p class="mal" id="borrar-mal" role="alert"></p>`;
    z.hidden = false; b.setAttribute('aria-expanded', 'true'); $('#borrar-no').focus(); $('#borrar-no').onclick = cierra;
    if (!no) $('#borrar-si').onclick = async (e) => {
      e.target.disabled = true; $('#borrar-mal').textContent = ''; const r = await rpc('mt_contratacion_eliminar', { p_id: id, p_version: c.version });
      if (r?.ok && r.archivos?.length) op.borrarArchivos?.(r.archivos);
      if (v !== vista) return;
      if (r?.ok || r?.motivo === 'eliminada') return verLista();
      if (['ha_cambiado', 'en_curso'].includes(r?.motivo)) return verUna(id, r.motivo === 'en_curso' ? fallo('en_curso') : 'Ha cambiado mientras la mirabas. Repásala antes de eliminarla.', true);
      e.target.disabled = false; $('#borrar-mal').textContent = porque(r?.motivo);
    };
  };

  // --- los papeles, al lado de lo que hay que comprobar ---
  const datos = () => (k.precio_mes ? `<div class="caja">${f('Centro', esc(k.centro_nombre))}${f('Sociedad', esc(k.sociedad))}${f('Empieza', k.fecha_inicio === ACEPTA ? 'El día que firméis vosotros' : fecha(k.fecha_inicio))}${f('Cuota', euros(k.precio_mes) + ' al mes + IVA')}${f('Garantía', euros(k.garantia))}${f('Firmado por', Object.entries(c.firmado || {}).map(([r, t]) => `${r === 'Sociedad' ? 'La sociedad' : esc(fs[r === 'Cliente 2' ? 1 : 0]?.nombre || r)}, ${cuando(t)}`).join('<br>'))}</div>` : '')
    + bloque(emp ? 'La empresa' : 'El cliente', (emp ? f('Empresa', esc(d.empresa?.razon_social)) + f('CIF', esc(d.empresa?.cif)) : '') + f('Se dedica a', esc(d.actividad)) + f('Domicilio', esc([d.domicilio, [d.cp, d.municipio].filter(Boolean).join(' '), d.provincia === d.municipio ? '' : d.provincia].filter(Boolean).join(', '))) + f('IBAN de la cuota', esc(enCuatro(d.iban))) + f('Cargo público', d.prp === true ? 'Sí, ha dicho que sí' : d.prp === false ? 'No' : ''))
    + fs.map((p, i) => bloque(fs.length > 1 ? `Firmante ${i + 1}` : 'Quien firma', f('Nombre', esc(p.nombre)) + f('DNI o NIE', esc(p.nif)) + f('Móvil', esc(p.telefono)) + f('Correo', esc(p.email || (i ? '' : c.email))))).join('')
    + bloque('Permisos', f('Avisos', c.sin_avisos ? 'Ha pedido que no le recordemos' : d.avisos_wa === true ? 'WhatsApp y correo' : 'Correo') + f('Ofertas', d.ofertas ? 'Acepta recibirlas' : 'No las quiere') + f('Pasar sus datos a otros', d.cesion ? 'Acepta' : 'No'));
  const mira = async (cual) => {
    $$('[data-v]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === String(cual))); const z = $('#visor'); if (cual === 'datos') { z.innerHTML = datos(); return; }
    const o = docs[cual], w = vista, sigue = () => w === vista && $(`[data-v="${cual}"]`)?.getAttribute('aria-pressed') === 'true'; z.innerHTML = '<div class="giro"></div>'; const u = await op.archivo(o.ruta); if (!sigue()) return;
    const abrir = `<p style="margin-top:12px"><a class="en" href="${esc(u)}" target="_blank" rel="noopener">Abrir en grande</a></p>`, mal = '<p class="mal">No se ha podido abrir. <button class="en" id="reabre">Probar otra vez</button></p>', otra = () => { z.innerHTML = mal; $('#reabre').onclick = () => mira(cual); };
    if (!u) return otra();
    if (/^image\//.test(o.mime)) { z.innerHTML = `<img src="${esc(u)}" alt="${esc(o.titulo)}">${abrir}`; $('img', z).onerror = otra; return; }
    if (matchMedia('(pointer: coarse)').matches) { z.innerHTML = `<p class="nota">${esc(o.nombre)}</p><p style="margin-top:12px"><a class="btn cl p" href="${esc(u)}" target="_blank" rel="noopener">Abrir el PDF</a></p>`; return; }
    try { const r = await fetch(u); if (!r.ok) throw 0; const b = URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'application/pdf' })); abiertos.push(b); if (sigue()) z.innerHTML = `<iframe src="${b}#navpanes=0&view=FitH" title="${esc(o.titulo)}"></iframe>${abrir}`; } catch { if (sigue()) otra(); }
  };
  $$('[data-v]').forEach((b) => { b.onclick = () => mira(b.dataset.v === 'datos' ? 'datos' : Number(b.dataset.v)); }); mira(docs.length ? 0 : 'datos');

  // --- lo que hay que hacer ---
  const lado = $('#lado'), contacto = `<div class="pie" style="margin-top:18px">${hablar({ movil: c.movil, telefono: falta?.telefono, email: (c.falta_segundo && falta?.email) || c.email, persona, centro: c.centro }, c.empresa)}</div>`;
  if (c.enlace_sociedad) lado.innerHTML = `<h2>Falta la firma de ${esc(k.sociedad)}</h2><p class="sub">Firma quien la representa. En cuanto firme, ${esc(persona || 'el cliente')} recibe su contrato.</p><div class="pie" style="margin-top:18px"><a class="btn" id="firmar" href="${esc(c.enlace_sociedad)}" target="_blank" rel="noopener">Leer y firmar</a></div><p class="nota" id="tras" role="status" style="margin-top:14px"></p>`;
  else if (c.estado === 'aprobada') lado.innerHTML = `<h2>Falta la firma de ${esc(k.sociedad)}</h2><p class="sub">${puede ? 'El contrato se está preparando. Tarda un minuto.' : porque('solo_lectura')}</p>`;
  else if (['borrador', 'cambios'].includes(c.estado)) lado.innerHTML = `<h2>${c.estado === 'cambios' ? 'Lo está corrigiendo' : 'Se ha quedado ' + (PASO[c.paso] || 'al principio')}</h2><p class="sub">${c.sin_avisos ? 'Ha pedido que no le recordemos más. Podéis llamarle vosotros.' : 'Le recordamos solos que siga. Si prefieres, háblale tú.'}</p>${contacto}`;
  else if (!decide) lado.innerHTML = `<h2>${ESTADO[c.estado] || ''}</h2>${contacto}`;
  // Al volver de firmar, la página se pone al día sola: pregunta cada 10 segundos mientras se esté mirando.
  if ($('#firmar')) $('#firmar').onclick = () => {
    $('#tras').textContent = 'Cuando termines de firmar, vuelve aquí. En un minuto verás el contrato activo.'; clearInterval(reloj); let van = 0;
    reloj = setInterval(async () => { if (document.hidden) return; if (++van > 60) return clearInterval(reloj); const r = await rpc('mt_contratacion_mirar_firma', { p_id: id }); if (v === vista && r?.ok && r.estado !== 'aprobada') verUna(id, '', true); }, 10000);
  };
  else if (c.estado === 'aprobada' && puede) reloj = setInterval(() => { if (!document.hidden) verUna(id, '', true); }, 20000);
  if (!decide) return;
  lado.innerHTML = `${aprueba ? `<h2 style="margin-bottom:14px">Marca lo que coincide</h2>${c.estado === 'pago' ? '<p class="nota" style="margin-bottom:12px">Todavía no ha dicho que haya pagado. Si ya veis el dinero, puedes aprobar.</p>' : ''}<div class="caja">${cks.map(([x, t, s]) => `<label class="ck"><input type="checkbox" data-k="${x}" ${puede ? '' : 'disabled'}><div><b>${esc(t)}</b><span>${esc(s)}</span></div></label>`).join('')}</div>${d.sin_036 && !docs.some((o) => o.tipo === 'modelo_036') ? '<p class="nota" style="margin-top:10px">Todavía no tiene el modelo 036. Lo manda más adelante.</p>' : ''}`
    : `<h2>${c.estado === 'pago' || c.estado === 'revision' ? 'Falta una firma' : 'Todavía no ha firmado'}</h2><p class="sub">${['pago', 'revision'].includes(c.estado) ? fallo('sin_firma') : 'Le recordamos solos que firme. Si ves algo mal, pídele que lo corrija.'}</p>${contacto}`}
    ${puede ? '' : `<p class="nota" style="margin-top:12px">${porque('solo_lectura')}</p>`}
    <div class="pie" style="margin-top:18px">${aprueba ? '<button class="btn" id="aprobar" disabled style="flex:1">Aprobar</button>' : ''}<button class="btn cl" id="cambios" ${puede ? '' : 'disabled'}>Pedir cambios</button><button class="at" id="rechazar" ${puede ? '' : 'disabled'}>Rechazar</button></div><div id="motivo" hidden style="margin-top:22px"></div><p class="mal" id="mal" role="alert"></p>`;
  const caj = $$('[data-k]'), ap = $('#aprobar'), mal = $('#mal'); caj.forEach((x) => { x.onchange = () => { ap.disabled = !caj.every((y) => y.checked); }; });
  const decidir = async (que, extra, b) => {
    b.disabled = true; mal.textContent = ''; const r = await rpc('mt_contratacion_decidir', { p_id: id, p_que: que, p_datos: { ...extra, version: c.version } });
    if (r?.ok || r?.motivo === 'ya_decidida') return verUna(id, '', true);
    if (r?.motivo === 'ha_cambiado') return verUna(id, fallo('ha_cambiado'), true);
    b.disabled = false; mal.textContent = porque(r?.motivo);
  };
  if (ap) ap.onclick = () => decidir('aprobar', { papeles: caj.filter((x) => x.dataset.k === 'papeles').every((x) => x.checked), dinero: $('[data-k=dinero]').checked, titular: $('[data-k=titular]').checked }, ap);
  // Los motivos de siempre, ya escritos: se pueden retocar antes de enviarlos.
  const FALLA = [...(c.firma_vale ? [['No se lee el DNI', 'papeles', 'La foto del DNI no se lee bien. ¿Puedes hacerla otra vez, sin flash y con buena luz?'], ['Falta una cara', 'papeles', 'Nos falta una cara del DNI. ¿Puedes subir las dos?'], ['Falta un papel', 'papeles', 'Nos falta un papel: ']] : []),
    ['Los datos no coinciden', 'datos', 'Hay un dato que no coincide con tus papeles. ¿Lo corriges? Después te preparamos otro contrato para firmar.'],
    ...(aprueba ? [['No ha llegado el dinero', 'pago', `No nos ha llegado la garantía. ¿Puedes mirar si salió de tu banco? El concepto es ${c.numero}.`], ['La manda otra persona', 'pago', `La transferencia viene de una cuenta que no está a nombre de ${quien}. ¿Puedes hacerla desde una a su nombre? La otra te la devolvemos.`]] : []), ['Otra cosa', '', '']];
  const TIPOS = [['papeles', 'Que suba otro papel'], ['datos', 'Que corrija sus datos y firme otra vez'], ['pago', 'Que repita la transferencia']];
  const pide = (que) => {
    const m = $('#motivo'), rech = que === 'rechazar'; m.hidden = false; mal.textContent = '';
    m.innerHTML = `${rech ? '' : `<span class="et">¿Qué falla?</span><div class="fi" role="radiogroup" aria-label="Qué falla">${FALLA.map(([t], i) => `<label><input type="radio" name="mo" value="${i}" ${i ? '' : 'checked'}><span>${t}</span></label>`).join('')}</div>`}
      <div class="ca"><label for="txt">${rech ? '¿Por qué la rechazas?' : 'Le llega así'}</label><textarea class="in" id="txt" maxlength="1500"></textarea><p class="nota">${rech ? 'Lo lee el cliente tal cual. Si ya ha pagado, administración recibe un aviso para devolverle la garantía.' : 'Puedes cambiarlo antes de enviarlo.'}</p></div>
      ${rech || !c.firma_vale ? '' : `<div class="ca" id="tipos" hidden><span class="et">¿Qué tiene que hacer?</span><div class="fi">${TIPOS.filter(([t]) => t !== 'pago' || aprueba).map(([t, l], i) => `<label><input type="radio" name="re" value="${t}" ${i ? '' : 'checked'}><span>${l}</span></label>`).join('')}</div></div>`}
      <div class="pie" style="margin-top:18px"><button class="btn p" id="va">${rech ? 'Rechazar la solicitud' : `Enviar${persona ? ' a ' + esc(persona) : ''}`}</button><button class="at" id="no">Cancelar</button></div>`;
    const pon = () => { const i = Number($('[name=mo]:checked')?.value ?? -1); if (i < 0) return; $('#txt').value = FALLA[i][2]; if ($('#tipos')) $('#tipos').hidden = !!FALLA[i][1]; if (!FALLA[i][2] || FALLA[i][2].endsWith(' ')) $('#txt').focus(); };
    pon(); $$('[name=mo]').forEach((r) => { r.onchange = pon; }); if (rech) $('#txt').focus(); m.scrollIntoView({ block: 'nearest' }); $('#no').onclick = () => { m.hidden = true; mal.textContent = ''; };
    $('#va').onclick = (e) => { const t = $('#txt').value.trim(); if (!t || t.endsWith(':')) { mal.textContent = fallo('falta_texto'); return $('#txt').focus(); } decidir(que, { texto: t, tipo: rech ? undefined : FALLA[Number($('[name=mo]:checked').value)][1] || $('[name=re]:checked')?.value || 'datos' }, e.target); };
  };
  $('#cambios').onclick = () => pide('cambios'); $('#rechazar').onclick = () => pide('rechazar');
}

return { lista: verLista, ver: verUna, refrescar: () => (enLista ? verLista(true, true) : null), quitar: () => { deshaz(); main.innerHTML = ''; } };
};
})();
