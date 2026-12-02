
"use strict";

/* =========================================
   SAHABA V3
   Service Worker - Improved
   ========================================= */

const CACHE_NAME = "sahaba-v3-cache-2";

const APP_FILES = [
  "./",
  "./index.html",
  "./style.css",
  "./components.css",
  "./responsive.css",
  "./database.js",
  "./helpers.js",
  "./accounting.js",
  "./inventory.js",
  "./transactions.js",
  "./cash.js",
  "./dashboard.js",
  "./pages.js",
  "./backup.js",
  "./app.js",
  "./manifest.webmanifest",
  "./icon.svg"
];

/* =========================================
   INSTALL
   ========================================= */

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(function (cache) {
        return cache.addAll(APP_FILES);
      })
      .then(function () {
        return self.skipWaiting();
      })
  );
});

/* =========================================
   ACTIVATE
   ========================================= */

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (cacheNames) {
        return Promise.all(
          cacheNames.map(function (cacheName) {
            if (
              cacheName.startsWith("sahaba-v3-cache") &&
              cacheName !== CACHE_NAME
            ) {
              return caches.delete(cacheName);
            }
          })
        );
      })
      .then(function () {
        return self.clients.claim();
      })
  );
});

/* =========================================
   FETCH
   ========================================= */

self.addEventListener("fetch", function (event) {
  const request = event.request;

  if (request.method !== "GET") {
    return;
  }

  const requestURL = new URL(request.url);

  if (requestURL.origin !== self.location.origin) {
    return;
  }

  // صفحات التطبيق: حاول الاتصال بالإنترنت أولاً
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(function (response) {
          if (response && response.ok) {
            const copy = response.clone();

            caches.open(CACHE_NAME)
              .then(function (cache) {
                cache.put("./index.html", copy);
              });
          }

          return response;
        })
        .catch(function () {
          return caches.match("./index.html");
        })
    );

    return;
  }

  // ملفات التطبيق: الكاش أولاً
  event.respondWith(
    caches.match(request)
      .then(function (cachedResponse) {
        if (cachedResponse) {
          return cachedResponse;
        }

        return fetch(request)
          .then(function (response) {
            if (
              response &&
              response.ok &&
              response.type === "basic"
            ) {
              const copy = response.clone();

              caches.open(CACHE_NAME)
                .then(function (cache) {
                  cache.put(request, copy);
                });
            }

            return response;
          });
      })
  );
});
