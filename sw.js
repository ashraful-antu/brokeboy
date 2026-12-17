// Offline support: keep the app's files on the phone so it opens without internet.
const VERSION = 'brokeboy-v1.0.1';
const APP_FILES = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './js/bundle.js', './js/app.js', './js/store.js', './js/format.js', './js/icons.js', './js/ui.js',
  './js/data/banks.js', './js/parse.js', './js/files.js',
  './js/sections/accounts.js', './js/sections/add.js', './js/sections/history.js', './js/sections/tuition.js', './js/sections/lend.js', './js/sections/summary.js', './js/sections/insights.js', './js/sections/plans.js', './js/stats.js', './js/crypto.js', './js/lock.js', './js/drive.js', './js/config.js', './js/theme.js',
  './js/sections/settings.js', './js/sections/onboarding.js',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(APP_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Never cache Google sign-in or Drive traffic.
  if (url.hostname.endsWith('googleapis.com') && !url.hostname.startsWith('fonts.')) return;
  if (url.hostname.includes('accounts.google.com')) return;

  if (url.origin === location.origin) {
    // App files: network first (so updates arrive), cache as fallback when offline.
    e.respondWith(fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(VERSION).then((c) => c.put(req, copy));
      return res;
    }).catch(() => caches.match(req).then((r) => r || caches.match('./index.html'))));
  } else if (url.hostname.includes('fonts.g')) {
    // Fonts: cache first.
    e.respondWith(caches.match(req).then((r) => r || fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(VERSION).then((c) => c.put(req, copy));
      return res;
    })));
  }
});
