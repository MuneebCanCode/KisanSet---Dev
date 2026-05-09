// KisanSet Service Worker
// Cache-first for static assets, network-only for API/Realtime/TF.js models

const CACHE_NAME = "kisanset-v1";

// Static assets to pre-cache on install
const PRECACHE_URLS = ["/", "/manifest.json"];

// Patterns that should NEVER be cached
const NETWORK_ONLY_PATTERNS = [
  /^\/api\//,           // API routes
  /^\/auth\//,          // Auth routes
  /\/models\//,         // TF.js model files — always network-fetched
  /supabase/,           // Supabase Realtime / REST
  /realtime/,           // Realtime subscriptions
];

// Static asset extensions eligible for cache-first
const CACHEABLE_EXTENSIONS = /\.(html|css|js|woff|woff2|ttf|eot|svg|png|jpg|jpeg|gif|webp|ico)$/;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS))
  );
  // Activate immediately
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  // Clean up old caches
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  // Take control of all clients immediately
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // Only handle same-origin requests
  if (url.origin !== self.location.origin) return;

  // Network-only for API, auth, models, and Realtime
  if (NETWORK_ONLY_PATTERNS.some((pattern) => pattern.test(url.pathname))) {
    return;
  }

  // Cache-first for static assets
  if (CACHEABLE_EXTENSIONS.test(url.pathname) || url.pathname === "/") {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((response) => {
          // Only cache successful responses
          if (response.ok) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        });
      })
    );
    return;
  }

  // Default: network-first for navigation and other requests
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});
