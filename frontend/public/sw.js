// Service worker de Kahvi Lite.
// - Shell y assets: cache-first (se llenan al visitar la app).
// - Navegación: red primero; sin red, devuelve el index en caché.
// - GET /api: red primero; sin red, la última respuesta guardada.
// - Peticiones que no son GET sin red: respuesta 503 controlada (nunca se encolan en silencio).
const VERSION = 'v2';
const BASE = new URL(self.registration.scope).pathname; // p. ej. "/kahvi/"
// Ruta de la API (p. ej. "/kahvi-api"); llega en la URL de registro del SW.
const API = (new URL(self.location.href).searchParams.get('api') || `${BASE}api`).replace(/\/$/, '');
// Test y prod comparten dominio: el nombre de caché incluye la ruta base para no mezclarlas.
const CACHE_SHELL = `kahvi-shell-${VERSION}${BASE}`;
const CACHE_API = `kahvi-api-${VERSION}${BASE}`;
const SHELL = [BASE, `${BASE}manifest.webmanifest`, `${BASE}icons/icon-192.png`, `${BASE}icons/icon-512.png`];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_SHELL).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          // Solo borra cachés viejas de ESTE entorno; las de /kahvi-test/ o /kahvi/ no se tocan.
          .filter((k) => k.startsWith('kahvi-') && k.endsWith(BASE) && ![CACHE_SHELL, CACHE_API].includes(k))
          .map((k) => caches.delete(k)),
      ))
      .then(() => self.clients.claim()),
  );
});

const esApi = (url) => url.pathname.startsWith(`${API}/`);

const sinConexion = () =>
  new Response(
    JSON.stringify({ error: 'Sin conexión: la acción no se envió. Inténtalo de nuevo cuando vuelva la red.', offline: true }),
    { status: 503, headers: { 'Content-Type': 'application/json' } },
  );

self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(BASE) && !esApi(url)) return;

  if (esApi(url)) {
    if (request.method !== 'GET') {
      e.respondWith(fetch(request).catch(sinConexion));
      return;
    }
    e.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const copia = res.clone();
            caches.open(CACHE_API).then((c) => c.put(request.url, copia));
          }
          return res;
        })
        .catch(async () => (await caches.match(request.url, { cacheName: CACHE_API })) ?? sinConexion()),
    );
    return;
  }

  if (request.method !== 'GET') return;

  if (request.mode === 'navigate') {
    e.respondWith(
      fetch(request)
        .then((res) => {
          const copia = res.clone();
          caches.open(CACHE_SHELL).then((c) => c.put(BASE, copia));
          return res;
        })
        .catch(() => caches.match(BASE, { cacheName: CACHE_SHELL })),
    );
    return;
  }

  e.respondWith(
    caches.match(request).then(
      (hit) => hit ?? fetch(request).then((res) => {
        if (res.ok) {
          const copia = res.clone();
          caches.open(CACHE_SHELL).then((c) => c.put(request, copia));
        }
        return res;
      }),
    ),
  );
});
