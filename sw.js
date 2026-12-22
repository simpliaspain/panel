/* Service worker del panel (21/12/2026, SQL 593: avisos al móvil).
   Solo hace dos cosas: enseñar los avisos que llegan por Web Push y abrir el
   panel en la pantalla del aviso al tocarlos. No guarda nada en caché: el
   panel se sigue cargando siempre de la red, como hasta ahora.
   El aviso trae { titulo, texto, tipo, aviso, tag, slug }; la dirección la pone
   este archivo con su propio alcance (/staging/ o la raíz), así el mismo
   flujo de n8n vale para los dos. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { titulo: 'SimpliaSpain', texto: e.data ? e.data.text() : '' }; }
  const titulo = String(d.titulo || 'SimpliaSpain').slice(0, 120);
  const opciones = {
    body: String(d.texto || '').slice(0, 300),
    icon: 'iconos/icono-192.png',
    badge: 'iconos/icono-96.png',
    tag: d.tag || ('aviso:' + (d.aviso || Date.now())),
    renotify: true,
    data: { aviso: d.aviso || null, tipo: d.tipo || null, slug: d.slug || null },
  };
  // iOS no admite el push silencioso: cada push enseña su notificación (si no, Safari lo corta).
  e.waitUntil((async () => {
    await self.registration.showNotification(titulo, opciones);
    try {
      if (self.navigator && 'setAppBadge' in self.navigator) {
        const n = (await self.registration.getNotifications()).length;
        await self.navigator.setAppBadge(n);
      }
    } catch (_) {}
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const datos = e.notification.data || {};
  const aviso = datos.aviso || null, slug = datos.slug || '', prueba = datos.tipo === 'prueba';
  // Un aviso: su pantalla. El de prueba: Configuración › Avisos al móvil. Un resumen («Tienes N avisos»): la lista.
  const url = self.registration.scope + (prueba ? '#avisos=movil'
    : aviso ? '#aviso=' + encodeURIComponent(aviso) + '&t=' + encodeURIComponent(slug) : '#avisos');
  e.waitUntil((async () => {
    // Solo las pestañas que controla este service worker: el de la raíz no puede mandar a una de /staging/.
    const abiertas = await self.clients.matchAll({ type: 'window' });
    for (const c of abiertas) {
      // Solo el panel: el alcance de la raíz también cubre /maestro, /demo/ y otras páginas, que no entienden el aviso.
      if (!['', 'index.html'].includes(c.url.split(/[?#]/)[0].slice(self.registration.scope.length)) || !c.url.startsWith(self.registration.scope)) continue;
      // Una pestaña del panel ya abierta: se le pasa el aviso y se pone delante.
      c.postMessage({ tipo: 'aviso', aviso, slug, tipo_aviso: datos.tipo || null });
      try { await c.focus(); } catch (_) {}
      return;
    }
    await self.clients.openWindow(url);
  })());
});

// El panel pide quitar del móvil las notificaciones de avisos de su empresa que ya están resueltos.
self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.tipo !== 'limpiar') return;
  const vivos = new Set((d.abiertos || []).map(String));
  e.waitUntil((async () => {
    const ns = await self.registration.getNotifications();
    for (const n of ns) {
      const a = n.data && n.data.aviso;
      if (a && n.data.slug === d.slug && n.data.tipo !== 'prueba' && !vivos.has(String(a))) n.close();
    }
    try {
      if (self.navigator && 'setAppBadge' in self.navigator) {
        const quedan = (await self.registration.getNotifications()).length;
        if (quedan) await self.navigator.setAppBadge(quedan); else await self.navigator.clearAppBadge();
      }
    } catch (_) {}
  })());
});
