const CACHE_NAME = 'typesense-v19';
const ASSETS = [
  'index.html',
  'typing.html',
  'motion.html',
  'yoga.html',
  'style.css',
  'tests.css',
  'doctors.css',
  'script.js',
  'tests.js',
  'doctors.js',
  'streak.js',
  'yoga.js',
  'report.js',
  'config.js',
  'charak_saint.jpg',
  'asana_tadasana.jpg',
  'asana_vrikshasana.jpg',
  'asana_virabhadrasana.jpg',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'screenshot-wide.png',
  'screenshot-mobile.png',
  'manifest.json'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) =>
      Promise.all(
        cacheNames.map((cache) => {
          if (cache !== CACHE_NAME) return caches.delete(cache);
        })
      )
    ).then(() => self.clients.claim())
  );
});

// Network-First: always try network, fallback to cache if offline
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  if (!event.request.url.startsWith(self.location.origin)) return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});

// ── PUSH NOTIFICATION HANDLER ──
self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {};
  const title = data.title || 'TypeSense — Screening Reminder';
  const options = {
    body: data.body || 'Your weekly neurological screening session is due. Stay consistent for accurate results.',
    icon: 'charak_saint.jpg',
  'asana_tadasana.jpg',
  'asana_vrikshasana.jpg',
  'asana_virabhadrasana.jpg',
    badge: 'charak_saint.jpg',
  'asana_tadasana.jpg',
  'asana_vrikshasana.jpg',
  'asana_virabhadrasana.jpg',
    tag: 'typesense-session-reminder',
    requireInteraction: true,
    data: { url: data.url || 'typing.html' },
    actions: [
      { action: 'open', title: '🧠 Start Session' },
      { action: 'dismiss', title: 'Later' }
    ]
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

// ── NOTIFICATION CLICK HANDLER ──
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') return;

  const targetUrl = (event.notification.data && event.notification.data.url)
    ? event.notification.data.url
    : 'typing.html';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.includes(targetUrl) && 'focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) return clients.openWindow(targetUrl);
    })
  );
});