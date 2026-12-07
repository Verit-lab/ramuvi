/* PWA shell only. The backend, student tokens and interaction state are NEVER cached. */
// v0.14: C4.3 identity (Marco symbol); a new version invalidates the cached
// pre-C4.3 icons and offline page.
const VERSION = "v0.14.0-c43-4";
const CACHE_PREFIX = "ramuvi-";
// Caches created by releases before the rebranding. Still owned by this app,
// so they are removed on activation instead of being orphaned.
const LEGACY_CACHE_PREFIXES = ["arena-dev-"];
const SHELL_CACHE = `${CACHE_PREFIX}shell-${VERSION}`;
const STATIC_CACHE = `${CACHE_PREFIX}static-${VERSION}`;
const OFFLINE_PAGE = "/offline.html";
// v0.13.0 I8 (ADR-0083): the offline reader is a prerendered Next page sharing the online
// renderer. The legacy URL is a tiny redirect kept for links and installed apps.
const OFFLINE_READER = "/learn/offline";
const LEGACY_READER = "/offline-journeys.html";
const OFFLINE_READERS = [OFFLINE_READER, LEGACY_READER];
const SHELL_URLS = [
  OFFLINE_PAGE,
  ...OFFLINE_READERS,
  "/manifest.webmanifest",
  "/icons/ramuvi-192.png",
  "/icons/ramuvi-512.png",
  "/icons/ramuvi-maskable-512.png",
  "/icons/ramuvi.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    // Do not take over an old tab unless the neutral offline fallback was cached.
    const offlineResponse = await fetch(OFFLINE_PAGE, { cache: "reload" });
    if (!offlineResponse.ok) throw new Error("Offline shell unavailable");
    await cache.put(OFFLINE_PAGE, offlineResponse);
    // The opt-in academic reader (page + every static chunk it references) must be complete
    // before this SW takes control. The page carries no academic data: packages stay in IndexedDB.
    await Promise.all(OFFLINE_READERS.map(async (url) => {
      const response = await fetch(url, { cache: "reload" });
      if (!response.ok) throw new Error("Offline reader unavailable");
      if (url === OFFLINE_READER) await precacheChunks(await response.clone().text());
      await cache.put(url, response);
    }));
    await Promise.allSettled(SHELL_URLS.filter((url) => url !== OFFLINE_PAGE
      && !OFFLINE_READERS.includes(url)).map(async (url) => {
      const response = await fetch(url, { cache: "reload" });
      if (response.ok) await cache.put(url, response);
    }));
    await self.skipWaiting();
  })());
});

/** Static chunks referenced by the reader HTML, stored cache-first like any /_next/static asset. */
async function precacheChunks(html) {
  // Next Flight hydration serializes quotes as escaped quotes (\\").
  // The escape backslash is a delimiter, not part of the asset URL.
  const chunks = new Set(html.match(/\/_next\/static\/[^"'\\\s)<>]+/g) || []);
  const cache = await caches.open(STATIC_CACHE);
  await Promise.all([...chunks].map(async (url) => {
    if (await cache.match(url)) return;
    const response = await fetch(url, { cache: "reload" });
    if (!response.ok) throw new Error("Offline reader asset unavailable");
    await cache.put(url, response);
  }));
}

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keep = new Set([SHELL_CACHE, STATIC_CACHE]);
    const names = await caches.keys();
    // Never delete caches owned by another app on the same origin.
    const owned = (name) => name.startsWith(CACHE_PREFIX) || LEGACY_CACHE_PREFIXES.some((prefix) => name.startsWith(prefix));
    await Promise.all(names.filter((name) => owned(name) && !keep.has(name))
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "ARENA_PWA_GET_VERSION") {
    event.source?.postMessage({ type: "ARENA_PWA_VERSION", version: VERSION });
  }
});

function isDomainRequest(url) {
  return url.pathname.startsWith("/api/") || url.pathname.startsWith("/ws/");
}

function isStaticAsset(url) {
  return url.pathname.startsWith("/_next/static/")
    || url.pathname.startsWith("/icons/")
    || url.pathname === "/manifest.webmanifest";
}

// Compatibility guard for old offline-reader tabs under the updated worker.
// It is not an authorization boundary; unregistered/stale workers and arbitrary
// API clients still rely on the server. The normal online study route is preserved.
function isLegacyOfflineOperation(request, url) {
  return (request.method === "GET" && /^\/api\/student-account\/study\/offline\/journeys\/[^/]+$/.test(url.pathname))
    || (request.method === "POST" && /^\/api\/student-account\/study\/journeys\/[^/]+\/contents\/[^/]+\/complete$/.test(url.pathname));
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (event.clientId && isLegacyOfflineOperation(request, url)) {
    event.respondWith((async () => {
      const client = await self.clients.get(event.clientId);
      if (client && OFFLINE_READERS.includes(new URL(client.url).pathname)) {
        return new Response(JSON.stringify({ message: "Atualize a Ramuvi antes de sincronizar o pacote offline." }), {
          status: 426,
          headers: { "Content-Type": "application/json", "Cache-Control": "no-store, private" },
        });
      }
      // Online study must continue to use its existing contract, without caching.
      return fetch(request);
    })());
    return;
  }
  if (request.method !== "GET") return;
  // No caching of API, authentication, learner responses, presence, WS or score ledger.
  if (isDomainRequest(url)) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        // Always fetch HTML, never store /join or SSR payloads across releases.
        const response = url.pathname === "/" || url.pathname === "/teach" || url.pathname.startsWith("/teach/")
          ? await fetch(request, { cache: "no-store" })
          : await fetch(request);
        if (url.pathname === OFFLINE_READER && response.ok) {
          // Keep the offline copy of the (static, data-free) reader on the current build.
          const copy = response.clone();
          event.waitUntil((async () => {
            // Keep the prior complete HTML if any required chunk fails.
            try {
              await precacheChunks(await copy.clone().text());
              await (await caches.open(SHELL_CACHE)).put(OFFLINE_READER, copy);
            } catch { /* retry on the next successful online navigation */ }
          })());
        }
        return response;
      } catch {
        const cache = await caches.open(SHELL_CACHE);
        if (OFFLINE_READERS.includes(url.pathname)) {
          return (await cache.match(url.pathname)) || Response.error();
        }
        return (await cache.match(OFFLINE_PAGE)) || Response.error();
      }
    })());
    return;
  }


  if (isStaticAsset(url)) {
    event.respondWith((async () => {
      const cache = await caches.open(STATIC_CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    })());
  }
});
