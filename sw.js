/* Folio service worker — offline support and background reminder checks. */
const VERSION = 'folio-v1.0.0';
const META_CACHE = 'folio-meta';
const META_FILE = '__folio_reminder.json';
const SHELL = [
  './', './index.html', './manifest.webmanifest', './css/styles.css',
  './js/app.js', './js/core.js', './js/storage.js', './js/charts.js', './js/notify.js', './js/views.js',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png',
  './icons/maskable-512.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // allSettled: one missing file must never break installation.
    await Promise.allSettled(SHELL.map((url) => cache.add(new Request(url, { cache: 'reload' }))));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== VERSION && k !== META_CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

function fetchWithTimeout(request, ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  return fetch(request, { signal: ctrl.signal }).finally(() => clearTimeout(timer));
}

// Network first (always fresh when online), cache fallback (works offline).
async function networkFirst(request) {
  const cache = await caches.open(VERSION);
  try {
    const response = await fetchWithTimeout(request, 4000);
    if (response && response.ok && response.type === 'basic') cache.put(request, response.clone()).catch(() => {});
    return response;
  } catch (err) {
    const hit = await cache.match(request, { ignoreSearch: request.mode === 'navigate' });
    if (hit) return hit;
    if (request.mode === 'navigate') {
      const shell = (await cache.match('./index.html')) || (await cache.match('./'));
      if (shell) return shell;
    }
    return new Response('Offline', { status: 503, statusText: 'Offline' });
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.endsWith(META_FILE)) return;
  event.respondWith(networkFirst(request));
});

const pad = (n) => String(n).padStart(2, '0');
const localDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

async function checkReminder() {
  const url = new URL(META_FILE, self.registration.scope).href;
  const cache = await caches.open(META_CACHE);
  const res = await cache.match(url);
  if (!res) return;
  const meta = await res.json();
  const now = new Date();
  const today = localDate(now);
  if (!meta.enabled || !(meta.activeCount > 0) || meta.completeDate === today || meta.lastNotified === today) return;
  const m = /^(\d{2}):(\d{2})$/.exec(meta.time || '21:00');
  const minutes = m ? Number(m[1]) * 60 + Number(m[2]) : 21 * 60;
  if (now.getHours() * 60 + now.getMinutes() < minutes) return;
  await self.registration.showNotification('Folio · Time to read', {
    body: meta.activeCount === 1 ? 'Your book is waiting. Log where you stop today.' : `${meta.activeCount} books are waiting. Log where you stop today.`,
    icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'folio-reminder', renotify: true,
  });
  await cache.put(url, new Response(JSON.stringify({ ...meta, lastNotified: today }), { headers: { 'Content-Type': 'application/json' } }));
}

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'folio-reminder') event.waitUntil(checkReminder());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of all) {
      if (client.url.startsWith(self.registration.scope) && 'focus' in client) return client.focus();
    }
    return self.clients.openWindow(`${self.registration.scope}#/today`);
  })());
});
