/* Guarda la app en el teléfono para que abra rápido y sin internet. Nunca guarda datos de la cuenta. */
const C = 'misgastos-v3';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'parser.js', 'config.js', 'vendor/supabase.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-180.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); } return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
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
