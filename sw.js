// Service worker: solo para el aviso diario. No guarda nada en caché, así la app siempre carga la última versión.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

// Pide siempre al servidor si hay versión nueva de los archivos de la app (sin esto el iPhone puede quedarse con una copia vieja).
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== self.location.origin) return;
  e.respondWith(fetch(r, { cache: 'no-cache' }).catch(() => fetch(r)));
});

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  // cada aviso lleva su etiqueta: con una repetida, el iPhone sustituye el anterior sin sonar
  const show = self.registration.showNotification(d.title || 'Entrenador', {
    body: d.body || '¿Qué tal has dormido? Rellena el estado de hoy.',
    icon: 'icon-192.png',
    badge: 'icon-192.png',
    tag: d.tag || 'checkin-' + Date.now(),
    data: { url: d.url || './#ci' },
  });
  // apunta cuándo llegó (se ve en Ajustes): distingue «no llegó» de «llegó en silencio»
  const log = caches.open('avisos').then(c => c.put('ultimo-aviso', new Response(new Date().toISOString()))).catch(() => { });
  e.waitUntil(Promise.all([show, log]));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './#ci', self.registration.scope).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (w.url.startsWith(self.registration.scope)) { w.postMessage({ go: new URL(url).hash.slice(1) }); return w.focus(); }
    }
    return self.clients.openWindow(url);
  })());
});
