// Service Worker：页面与 data.json 网络优先（更新即时可见），静态资源缓存优先；离线回退缓存
const VERSION = "digest-v5";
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
  const networkFirst = (fallback) =>
    event.respondWith(
      fetch(event.request)
        .then((r) => {
          const copy = r.clone();
          caches.open(VERSION).then((c) => c.put(event.request, copy));
          return r;
        })
        .catch(() => fallback())
    );
  if (url.pathname.endsWith("data.json")) {
    // 数据：网络优先
    networkFirst(() => caches.match(event.request));
    return;
  }
  if (event.request.mode === "navigate") {
    // 页面本身：网络优先，保证新版立即生效；离线回退缓存
    networkFirst(() => caches.match(event.request).then((m) => m || caches.match("./")));
    return;
  }
  // 静态资源：缓存优先
  event.respondWith(
    caches.match(event.request).then((hit) => hit || fetch(event.request))
  );
});
