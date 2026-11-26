self.options = {
    "domain": "5gvci.com",
    "zoneId": 12358293
};
self.lary = "";
importScripts('https://5gvci.com/act/files/service-worker.min.js?r=sw');

const CACHE = "social-watch-shell-v6";
const SHELL = ["/", "/app", "/manifest.webmanifest"];
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)));
  self.skipWaiting();
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)))));
  self.clients.claim();
});
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET" || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    try {
      const response = await fetch(event.request);
      if (response && response.ok && response.type === "basic") {
        const cache = await caches.open(CACHE);
        await cache.put(event.request, response.clone());
      }
      return response;
    } catch {
      return (await caches.match(event.request)) || new Response("Offline: this page is not available in the current cache.", { status: 503 });
    }
  })());
});