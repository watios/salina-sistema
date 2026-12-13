const CACHE_NAME = 'salinasys-pwa-v28';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './logo-sal.png',
  'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/sql-wasm.js',
  'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/sql-wasm.wasm',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js'
];

// Tiempo máximo que se espera la red al abrir la app; luego se usa la copia en caché.
const TIMEOUT_RED_MS = 4000;

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Se cachea cada recurso por separado: si uno falla, el resto igual queda disponible offline.
    await Promise.all(ASSETS.map(async (url) => {
      try {
        await cache.add(new Request(url, { cache: 'reload' }));
      } catch (_) {}
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

// La app envía SKIP_WAITING cuando el usuario pulsa "Actualizar ahora".
self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

function redConTimeout(request, ms, init) {
  return new Promise((resolve, reject) => {
    const temporizador = setTimeout(() => reject(new Error('timeout')), ms);
    fetch(request, init).then(
      (respuesta) => { clearTimeout(temporizador); resolve(respuesta); },
      (error) => { clearTimeout(temporizador); reject(error); }
    );
  });
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;

  // Al iniciar o navegar: se intenta la red primero para ver contenido nuevo.
  // Si no hay conexión (o tarda demasiado), se responde desde la caché y la app sigue offline.
  if (e.request.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const fresh = await redConTimeout(e.request, TIMEOUT_RED_MS, { cache: 'no-store' });
        if (fresh && fresh.ok) {
          try {
            const cache = await caches.open(CACHE_NAME);
            await cache.put('./index.html', fresh.clone());
          } catch (_) {}
          return fresh;
        }
        const shell = await caches.match('./index.html', { ignoreSearch: true });
        if (shell) return shell;
        return fresh;
      } catch (err) {
        const shell = await caches.match('./index.html', { ignoreSearch: true });
        if (shell) return shell;
        const copia = await caches.match(e.request, { ignoreSearch: true });
        if (copia) return copia;
        throw err;
      }
    })());
    return;
  }

  // Resto de recursos: caché primero y, si no está, red.
  e.respondWith((async () => {
    const cached = await caches.match(e.request, { ignoreSearch: true });
    if (cached) return cached;
    try {
      return await fetch(e.request);
    } catch (err) {
      if (e.request.mode === 'navigate') {
        const shell = await caches.match('./index.html');
        if (shell) return shell;
      }
      throw err;
    }
  })());
});
