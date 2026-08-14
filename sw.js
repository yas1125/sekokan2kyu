// オフライン用の簡易キャッシュ。http://localhost もしくは https でのみ有効。
const CACHE = 'sekokan2kyu-v1';
const ASSETS = [
  './', './index.html', './manifest.webmanifest',
  './src/app.js', './src/styles.css', './src/store.js', './src/schema.js',
  './data/cards.bundle.js', './data/quiz.bundle.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// ネットワーク優先・キャッシュ予備。
// 用語データを更新（npm run build）したあとに古い内容が表示されるのを防ぎつつ、
// 通信できないときはキャッシュから表示してオフラインでも学習できるようにする。
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(e.request).then((hit) => hit || caches.match('./index.html')))
  );
});
