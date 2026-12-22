/* Guarda la app en el teléfono para que abra rápido y sin internet. Nunca guarda datos de la cuenta.
   Al cambiar VERSION, los teléfonos descargan la versión nueva y la app muestra "Hay una actualización". */
const VERSION = '2026.12.22b';
const C = 'misgastos-' + VERSION;
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'parser.js', 'config.js', 'vendor/supabase.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-180.png', 'icons/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('misgastos-') && k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('message', e => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // primero la copia de esta versión (así la versión nueva solo entra al tocar "Actualizar"); si falta, internet
  e.respondWith(caches.open(C).then(c => c.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request).catch(() => c.match('index.html')))));
});
/* avisos de pagos que llegan aunque la app esté cerrada */
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data ? e.data.text() : '' }; }
  const title = typeof d.title === 'string' ? d.title.slice(0, 60) : 'Mis gastos';
  const body = typeof d.body === 'string' ? d.body.slice(0, 200) : 'Tienes un pago próximo.';
  e.waitUntil(self.registration.showNotification(title, { body, tag: typeof d.tag === 'string' ? d.tag.slice(0, 80) : 'mg', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url: './#pendientes' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) if (new URL(c.url).origin === location.origin) { c.navigate('./#pendientes').catch(() => {}); return c.focus(); }
    return self.clients.openWindow('./#pendientes');
  }));
});
