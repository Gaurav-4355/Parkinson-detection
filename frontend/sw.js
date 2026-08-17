const CACHE_NAME = 'typesense-v2';
const ASSETS = [
  'index.html',
  'typing.html',
  'style.css',
  'tests.css',
  'doctors.css',
  'script.js',
  'tests.js',
  'doctors.js',
  'charak_saint.jpg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS);
    })
  );
});

self.addEventListener('fetch', (event) => {
  event.respondWith(
    caches.match(event.request).then((response) => {
      return response || fetch(event.request);
    })
  );
});