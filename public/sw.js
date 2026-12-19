const CACHE_VERSION = "__CRM_BUILD_HASH__";
const CACHE_NAME = `crm-personal-${CACHE_VERSION}`;
const MAX_RUNTIME_ENTRIES = 80;

const STATIC_ASSETS = [
  "/",
  "/theme-init.js",
  "/fonts/fonts.css",
  "/fonts/plus-jakarta-sans-latin.woff2",
  "/fonts/plus-jakarta-sans-latin-ext.woff2",
  "/manifest.webmanifest",
  "/icons/icon.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
];

async function trimCache(cacheName, maxItems) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length <= maxItems) return;
  const excess = keys.length - maxItems;
  for (let i = 0; i < excess; i++) {
    if (!STATIC_ASSETS.includes(new URL(keys[i].url).pathname)) {
      await cache.delete(keys[i]);
    }
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("crm-personal-") && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  // Nunca cachear endpoints de datos ni MCP
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/mcp")) {
    return;
  }

  // Navegación HTML: red primero, actualizando la portada en caché para uso offline real
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put("/", copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match("/");
          return cached || Response.error();
        })
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Chunks con hash de Vite (/assets/*): cache-first inmutable
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(async (cache) => {
              await cache.put(request, copy);
              await trimCache(CACHE_NAME, MAX_RUNTIME_ENTRIES);
            });
          }
          return response;
        });
      })
    );
    return;
  }

  // Resto de recursos estáticos: stale-while-revalidate
  event.respondWith(
    caches.match(request).then((cached) => {
      const fetched = fetch(request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || fetched;
    })
  );
});
