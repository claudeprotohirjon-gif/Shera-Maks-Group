const C = 'sm-v2';
self.addEventListener('install', e => {
  e.waitUntil(caches.open(C).then(c => c.addAll([new Request('/', { cache: 'reload' }), '/icons/icon-192.png'])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim()));
});
/* Ilova darrov telefon xotirasidan ochiladi, yangisi orqada olinadi */
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || r.mode !== 'navigate' || u.pathname !== '/') return;
  const net = caches.open(C).then(c => fetch('/', { cache: 'no-cache' }).then(x => { if (x.ok) return c.put('/', x.clone()).then(() => x); return x; }));
  e.respondWith(caches.open(C).then(c => c.match('/')).then(m => m || net));
  e.waitUntil(net.catch(() => {}));
});
