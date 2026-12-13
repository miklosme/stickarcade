// The build supplies files and version. Keep caches isolated from sibling GitHub Pages apps.
const prefix = 'stickarcade:' + self.registration.scope + ':';
const current = prefix + version;
const entry = new URL('index.html', self.registration.scope).href;
const urls = new Map(
  Object.entries(files).map(([file, integrity]) => [new URL(file, self.registration.scope).href, integrity]),
);

// addAll commits atomically. Let the browser wait for all running games to close before
// activating a new build, so late requests (e.g. music) still use the right version.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(current)
      .then((cache) =>
        cache.addAll(
          Array.from(urls, ([url, integrity]) => new Request(url, { cache: 'no-cache', integrity })),
        ),
      ),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key.startsWith(prefix) && key !== current).map((key) => caches.delete(key)),
        ),
      ),
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  // A Share link can bring campaign parameters. Leave Share pages and online APIs alone.
  if (event.request.mode === 'navigate') {
    url.search = '';
    if (url.href === self.registration.scope) url.href = entry;
  }
  if (!urls.has(url.href)) return;
  event.respondWith(
    caches.match(url.href, { cacheName: current }).then((hit) => hit || fetch(event.request)),
  );
});
