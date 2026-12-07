const CACHE = 'day-v14';
const FILES = ['./', './index.html', './admin.html', './conteudo.js', './manifest.webmanifest', './manifest-admin.webmanifest',
  './icon-192.png', './icon-512.png', './apple-touch-icon.png',
  './fonts/bricolage-400.woff2', './fonts/bricolage-500.woff2', './fonts/bricolage-600.woff2',
  './fonts/bricolage-700.woff2', './fonts/bricolage-800.woff2', './fonts/caveat-500.woff2', './fonts/caveat-700.woff2'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});

// Só arquivos do próprio app passam pelo cache (o servidor/API nunca)
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })
      .catch(() => caches.match(e.request).then(r => r || caches.match('./index.html')))
  );
});

// Notificações
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Day ♡', {
    body: d.body || '', icon: 'icon-192.png', badge: 'icon-192.png',
    tag: d.tag || undefined, data: { url: d.url || './' }
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const alvo = new URL(e.notification.data && e.notification.data.url || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) if (c.url.split('#')[0] === alvo && 'focus' in c) return c.focus();
    return self.clients.openWindow(alvo);
  }));
});
