importScripts("./version.js");

const CACHE_NAME = APP_META.cacheName;

// Nur same-origin Startup-Dateien precachen.
// Externe CDN-Assets (z. B. html2canvas/jsPDF/GSI) bleiben bewusst draußen,
// damit addAll nicht an CORS/offline-Problemen scheitert.
const APP_FILES = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./styles.css",
  "./planning2-live.css",
  "./collaboration-proposals.css",
  "./version.js",
  "./holidays.js",
  "./time-utils.js",
  "./employee-availability.js",
  "./shift-rules.js",
  "./date-utils.js",
  "./shift-utils.js",
  "./status-utils.js",
  "./contract-models.js",
  "./absences.js",
  "./planning2-domain-helpers.js",
  "./planning2-day-timeline.js",
  "./planning2-week-copy.js",
  "./planning2-absence-cover.js",
  "./planning2-targeted-suggestions.js",
  "./planning2-data-adapter.js",
  "./planning2-carryover.js",
  "./planning2-mutation-packages.js",
  "./planning2-live.js",
  "./planning2-manual-tools.js",
  "./vacation-utils.js",
  "./vacation-calendar.js",
  "./vacation-distribution.js",
  "./vacation-calendar-panel.js",
  "./vacation-calendar-pdf.js",
  "./vacation-calendar.css",
  "./day-resolution.js",
  "./month-engine.js",
  "./daily-staffing.js",
  "./day-view.js",
  "./week-view.js",
  "./mep-view.js",
  "./month-view.js",
  "./month-editor.js",
  "./balance-utils.js",
  "./monthly-plan-baselines.js",
  "./backup-utils.js",
  "./backup-io.js",
  "./storage-utils.js",
  "./cloud-config.js",
  "./vendor/supabase-2.119.0.js",
  "./cloud-sync.js",
  "./collaboration-proposals.js",
  "./collaboration.js",
  "./collaboration-panel.js",
  "./data-panel.js",
  "./manual-month-utils.js",
  "./pdf-export.js",
  "./app-orchestration.js",
  "./employee-order.js",
  "./app-storage.js",
  "./app.js"
];

// Optionale Assets (z. B. Manifest-Icons):
// werden versucht, dürfen die SW-Installation aber nicht abbrechen.
const OPTIONAL_APP_FILES = [
  "./icons/icon-192.png",
  "./icons/icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(APP_FILES);

      const optionalResults = await Promise.allSettled(
        OPTIONAL_APP_FILES.map((file) => cache.add(file))
      );

      optionalResults.forEach((result, index) => {
        if (result.status === "rejected") {
          console.warn("Optionales Precache-Asset nicht verfügbar:", OPTIONAL_APP_FILES[index]);
        }
      });
    })
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const requestUrl = new URL(event.request.url);
  const isSameOrigin = requestUrl.origin === self.location.origin;
  // Let the browser handle optional CDNs and API traffic directly. An offline
  // foreign request has no app-cache fallback and must not resolve to undefined.
  if (!isSameOrigin) return;
  const isNavigationRequest = event.request.mode === "navigate";
  const isStaticAssetRequest = isSameOrigin && ["script", "style", "image", "font"].includes(event.request.destination);

  event.respondWith(
    fetch(event.request)
      .then((networkResponse) => {
        // Never replace working offline assets with an HTTP error response.
        // Foreign origins (CDN) also stay outside the application cache.
        if (!isSameOrigin || !networkResponse.ok) return networkResponse;

        const responseClone = networkResponse.clone();

        const cacheWrite = caches.open(CACHE_NAME)
          .then((cache) => cache.put(event.request, responseClone))
          .catch(() => {}); // A cache/quota error must not break a good response.
        event.waitUntil?.(cacheWrite);

        return networkResponse;
      })
      .catch(() => {
        if (isNavigationRequest) {
          return caches.match("./index.html", { ignoreSearch: true });
        }

        if (isStaticAssetRequest) {
          return caches.match(event.request, { ignoreSearch: true });
        }

        return caches.match(event.request);
      })
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});
