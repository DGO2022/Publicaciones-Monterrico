// Guarda la página para que abra sin internet. Con internet siempre pide la versión nueva primero.
var CACHE = 'entrega-v2';
var ARCHIVOS = ['./', 'index.html', 'estilos.css', 'app.js', 'datos.js', 'manifest.webmanifest', 'icono.svg', 'icono-192.png',
  'sync.js', 'firebase-config.js', 'vendor/firebase-app-compat.js', 'vendor/firebase-firestore-compat.js'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ARCHIVOS); }));
  self.skipWaiting();
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (claves) {
      return Promise.all(claves.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then(function (r) {
      var copia = r.clone();
      caches.open(CACHE).then(function (c) { c.put(e.request, copia); });
      return r;
    }).catch(function () { return caches.match(e.request); })
  );
});
