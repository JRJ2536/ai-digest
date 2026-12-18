// Service Worker：应用外壳缓存优先（离线可打开），data.json 网络优先（拿最新，失败回退缓存）
const VERSION = "digest-v2";
const SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.pathname.endsWith("data.json")) {
    // 数据：网络优先
    event.respondWith(
      fetch(event.request)
        .then((r) => {
          const copy = r.clone();
          caches.open(VERSION).then((c) => c.put(event.request, copy));
          return r;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }
  // 外壳：缓存优先
  event.respondWith(
    caches.match(event.request).then((hit) => hit || fetch(event.request))
  );
});
