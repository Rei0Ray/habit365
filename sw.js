// Service Worker：オフラインで動くようにアプリ本体をキャッシュする。
// アプリを更新するときは VERSION を上げる（データには影響しない）。
const VERSION = '1.2.0';
const SHELL_CACHE = `shell-${VERSION}`;
const FONT_CACHE = 'fonts-v1';

const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './css/town.css',
  './js/app.js',
  './js/db.js',
  './js/store.js',
  './js/ui.js',
  './js/dates.js',
  './js/colors.js',
  './js/share.js',
  './js/town/sprites.js',
  './js/town/data.js',
  './js/town/render.js',
  './js/town/view.js',
  './fonts/noto-sans-jp/noto-sans-jp.css',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('shell-') && k !== SHELL_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // フォントは一度読み込んだらずっと使う（バージョンをまたいで保持）
  if (url.pathname.includes('/fonts/') && url.pathname.endsWith('.woff2')) {
    event.respondWith(
      caches.open(FONT_CACHE).then(async (c) => {
        const hit = await c.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) c.put(req, res.clone());
        return res;
      }),
    );
    return;
  }

  // ページを開くときは、キャッシュ済みの index.html を使う（オフラインでも起動）
  if (req.mode === 'navigate') {
    event.respondWith(caches.match('./index.html', { ignoreSearch: true }).then((hit) => hit || fetch(req)));
    return;
  }

  event.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req)));
});
