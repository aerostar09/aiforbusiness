/* Cache the app and OCR engine so it works offline after the first load.
   Contacts live in localStorage; card photos live in IndexedDB — not in this cache. */
const CACHE = "summit-cards-v2";
const PRECACHE = [
  "./",
  "./index.html",
  "./styles.css",
  "./manifest.webmanifest",
  "./js/app.js",
  "./js/parser.js",
  "./js/messages.js",
  "./js/store.js",
  "./js/ocr.js",
  "./js/photos.js",
  "./js/export-files.js",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
  "./vendor/tesseract/tesseract.min.js",
  "./vendor/tesseract/worker.min.js",
  "./vendor/tessdata/eng.traineddata.gz",
  "./vendor/exceljs/exceljs.min.js",
  "./vendor/jszip/jszip.min.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== location.origin) return;
  event.respondWith((async () => {
    const cached = await caches.match(event.request, { ignoreSearch: true });
    try {
      const res = await fetch(event.request);
      if (res && res.ok) {
        const copy = res.clone();
        const cache = await caches.open(CACHE);
        cache.put(event.request, copy);
      }
      return res;
    } catch (err) {
      if (cached) return cached;
      if (event.request.mode === "navigate") {
        const page = await caches.match("./index.html");
        if (page) return page;
      }
      throw err;
    }
  })());
});
