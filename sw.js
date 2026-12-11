/* Hueforge · © 2026 Silverlight DevTech. All rights reserved. */
// Service worker: the app works offline after the first visit.
// - The app shell is precached on install.
// - Requests are network-first, so a running server always wins; the cache is the
//   fallback when the network is unavailable.
// - Only same-origin GET requests are handled. Nothing leaves the device.
/* eslint-env serviceworker */

// Must equal package.json "version" and src/version.js. tests/unit/version.test.js checks it.
const VERSION = "0.2.0";
const SHELL = `hueforge-shell-${VERSION}`;

// PRECACHE-START (tests/unit/sw.test.js checks this matches the files on disk)
const PRECACHE = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "icons/icon.svg",
  "src/styles.css",
  "src/main.js",
  "src/version.js",
  "src/ui/fx.js",
  "src/core/color.js",
  "src/core/contrast.js",
  "src/core/exporters.js",
  "src/core/harmony.js",
  "src/core/palette.js",
  "src/core/storage.js",
  "src/core/vision.js",
  "fonts/outfit-latin-400-normal.woff2",
  "fonts/outfit-latin-600-normal.woff2",
  "fonts/outfit-latin-800-normal.woff2",
];
// PRECACHE-END

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith("hueforge-shell-") && key !== SHELL) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  if (new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(networkFirst(request));
});

/** @param {Request} request */
async function networkFirst(request) {
  const cache = await caches.open(SHELL);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    const hit =
      (await cache.match(request, { ignoreSearch: true })) ??
      (request.mode === "navigate" ? await cache.match(new URL("./index.html", self.registration.scope).href) : undefined);
    return hit ?? new Response("Offline, and this page isn't saved on this device yet.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}
