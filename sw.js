'use strict';
/* Ironhold service worker - network-first app shell cache (offline-capable). */
const VERSION = 'ironhold-6';
const ASSETS = ['./','index.html','style.css','i18n.js','levels.js','game.js','manifest.json','icon-192.png','icon-512.png',
  'art/bg.jpg','art/archer.png','art/catapult.png','art/frost.png','art/goblin.png','art/wolf.png','art/ogre.png','art/keep.png','art/cave.png','art/flyer.png','art/healer.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))
  ).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    // bypass the HTTP cache (GitHub Pages sends max-age=600) so a new release never caches stale files
    fetch(e.request, { cache: 'no-cache' }).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put(e.request, copy)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(e.request).then((r) => r || caches.match('index.html')))
  );
});
