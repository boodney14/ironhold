'use strict';
/* Ironhold service worker - network-first app shell cache (offline-capable). */
const VERSION = 'ironhold-30';
const ASSETS = ['./','index.html','intro/zoegaming-intro.js','style.css','i18n.js','levels.js','game.js','manifest.json','icon-192.png','icon-512.png',
  'art/bg.jpg','art/archer.png','art/catapult.png','art/frost.png','art/goblin.png','art/wolf.png','art/ogre.png','art/keep.png','art/cave.png','art/flyer.png','art/healer.png','art/hero.png','art/bell.png',
  'art/merc.png','art/ram.png','art/plague.png','art/rat.png','art/cultist.png','art/warlord.png','art/oil.png','art/trap.png',
  // levels 21-30 (Cliff Coast, Dark Realm): their painted backgrounds are precached
  'art/bg21.jpg','art/bg22.jpg','art/bg23.jpg','art/bg24.jpg','art/bg25.jpg','art/bg26.jpg','art/bg27.jpg','art/bg28.jpg','art/bg29.jpg','art/bg30.jpg',
  // levels 31-35 (Scorched Sands)
  'art/bg31.jpg','art/bg32.jpg','art/bg33.jpg','art/bg34.jpg','art/bg35.jpg',
  // levels 36-40 (Frozen North)
  'art/bg36.jpg','art/bg37.jpg','art/bg38.jpg','art/bg39.jpg','art/bg40.jpg',
  // levels 41-45 (Barrow Moors)
  'art/bg41.jpg','art/bg42.jpg','art/bg43.jpg','art/bg44.jpg','art/bg45.jpg',
  'art/goblin_walk.png','art/ogre_walk.png','art/merc_walk.png','art/healer_walk.png','art/plague_walk.png','art/cultist_walk.png','art/warlord_walk.png','art/wolf_walk.png','art/rat_walk.png','art/hero_walk.png','art/flyer_walk.png',
  // Scorched Sands foes: shieldbearer, sand golem (its sandlings reuse the golem art)
  'art/shield.png','art/golem.png','art/shield_walk.png','art/golem_walk.png',
  // Frozen North foe: the frost wraith (the Ice Jarl is a frost-tinted copy of the warlord art, made in game.js)
  'art/wraith.png','art/wraith_walk.png',
  // Barrow Moors foe: the revenant (the Night King is a recoloured copy of the warlord art, made in game.js)
  'art/revenant.png','art/revenant_walk.png',
  // the huntress and the stormcaller (heroes; the captain is art/hero.png)
  'art/archer_hero.png','art/archer_hero_walk.png','art/mage_hero.png','art/mage_hero_walk.png'];
// the spoken lines (sfx/<lang>/<who>_<event>_<n>.mp3; the counts are VO in game.js) and the big foes' sounds. They are cached
// after the install, file by file: a failure here never blocks the game or the new version.
const HERO_LINES = { start:4, move:5, ability:4, level:3, fall:3 }, BOSS_LINES = { arrive:4, death:2 };
const SOUNDS = [];
for (const [names, evs] of [[['captain','archer','mage'], HERO_LINES], [['warlord','jarl','nightking'], BOSS_LINES]])
  for (const lang of ['hu','en']) for (const who of names) for (const ev in evs) for (let n = 1; n <= evs[ev]; n++) SOUNDS.push('sfx/' + lang + '/' + who + '_' + ev + '_' + n + '.mp3');
for (const f of ['ogre','golem','ram','wraith']) SOUNDS.push('sfx/fx/' + f + '_in.mp3', 'sfx/fx/' + f + '_out.mp3');
// the music (MUSIC in game.js)
for (const k of ['map','build','battle','north','boss']) SOUNDS.push('sfx/music/' + k + '.mp3');
async function cacheSounds() {
  const c = await caches.open(VERSION);
  for (const u of SOUNDS) { try { if (!(await c.match(u))) await c.add(u); } catch (e) { /* offline: the fetch handler caches it when it is played */ } }
}
// the painted level backgrounds art/bg2.jpg ... art/bg20.jpg are not precached: the fetch handler below caches
// each one the first time a level loads it (network-first, ok responses only).

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))
  ).then(() => self.clients.claim()));
  cacheSounds().catch(() => {}); // not part of waitUntil: the page does not wait for 2 MB of voices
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
