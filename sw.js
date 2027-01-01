const ROOT = self.registration.scope;
const PREFIX = `planner:${ROOT}:`;
const CACHE = PREFIX + "v1";
const ASSETS = [ROOT + "manifest.webmanifest", ROOT + "icon-meat-194.png"];

// The planner, including its styles and calculations, is one HTML document.
self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.add(new Request(ROOT, { cache: "reload" }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    await self.clients.claim();
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE)
      .map(key => caches.delete(key)));
  })());
});

// Fetch the large home-screen icon after activation so it cannot delay a calculation.
self.addEventListener("message", event => {
  if (event.data !== "cache-assets") return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.allSettled(ASSETS.map(async url => {
      if (!await cache.match(url)) await cache.add(url);
    }));
  })());
});

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET") return;

  // Match only this edition. Links with a query and index.html use the same page.
  const url = new URL(request.url);
  const path = url.origin + url.pathname;
  const key = path === ROOT + "index.html" ? ROOT : path;
  if (key !== ROOT && !ASSETS.includes(key)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE).catch(() => null);
    if (!cache) return fetch(request);
    const saved = await cache.match(key);
    if (saved && (key !== ROOT || self.navigator.onLine === false)) return saved;

    // A device can still report "online" on a Wi-Fi network with no internet.
    const controller = new AbortController();
    const timer = saved && setTimeout(() => controller.abort(), 2500);
    try {
      const response = await fetch(request, { signal: controller.signal });
      if (!response.ok && saved) return saved;
      if (response.status === 200 && !response.redirected) {
        await cache.put(key, response.clone()).catch(() => {});
      }
      return controller.signal.aborted ? saved : response;
    } catch (error) {
      if (saved) return saved;
      throw error;
    } finally {
      clearTimeout(timer);
    }
  })());
});
