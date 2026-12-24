'use strict';
/* Ironhold service worker - network-first app shell cache (offline-capable). */
const VERSION = 'ironhold-11';
const ASSETS = ['./','index.html','style.css','i18n.js','levels.js','game.js','manifest.json','icon-192.png','icon-512.png',
  'art/bg.jpg','art/archer.png','art/catapult.png','art/frost.png','art/goblin.png','art/wolf.png','art/ogre.png','art/keep.png','art/cave.png','art/flyer.png','art/healer.png','art/hero.png','art/bell.png',
  'art/merc.png','art/ram.png','art/plague.png','art/rat.png','art/cultist.png','art/warlord.png','art/oil.png','art/trap.png'];
// the painted level backgrounds art/bg2.jpg ... art/bg20.jpg are not precached: the fetch handler below caches
// each one the first time a level loads it (network-first, ok responses only).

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
      // a painted level background that is not there yet: an empty 204 instead of a 404 (no console noise;
      // the game keeps its procedural background)
      if (res.status === 404 && /\/art\/bg\d+\.jpg$/.test(new URL(e.request.url).pathname)) return new Response(null, { status: 204 });
      return res;
    // offline: the cached copy; only a page navigation falls back to the app shell (a missing image must stay an error)
    }).catch(() => caches.match(e.request).then((r) => r || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error())))
  );
});
