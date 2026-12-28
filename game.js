'use strict';
/* Ironhold - tower-defense (canvas 2D, no framework). Medieval. 3 towers, 5 foes, upgrades,
 * 45 levels (levels.js) on fixed build plots, a world map and stars per level. */

const COLS = 16, ROWS = 9, TILE = 64;
const W = COLS * TILE, H = ROWS * TILE;
const px = (gx) => (gx + 0.5) * TILE;
const py = (gy) => (gy + 0.5) * TILE;

// ---- towers (per-level stat arrays; index = level 0..2) ----
const TOWERS = {
  archer:   { name:'Íjász',     cost:50, kind:'arrow', color:'#cdc6b6',
    range:[2.6*TILE,2.9*TILE,3.1*TILE], dmg:[12,20,34], rate:[0.55,0.48,0.42], proj:620, up:[0,45,80] },
  catapult: { name:'Katapult',  cost:90, kind:'stone', color:'#b08a5a',
    range:[2.4*TILE,2.5*TILE,2.7*TILE], dmg:[26,42,64], rate:[1.4,1.25,1.1], proj:330,
    splash:[0.95*TILE,1.1*TILE,1.3*TILE], up:[0,80,140] },
  frost:    { name:'Fagymágus', cost:70, kind:'frost', color:'#7fb6d9',
    range:[2.3*TILE,2.5*TILE,2.7*TILE], dmg:[14,22,34], rate:[0.8,0.7,0.6], proj:480,
    slow:[0.5,0.42,0.35], slowT:1.3, up:[0,60,110] },
  // oil: lobs boiling oil on the road under the target; the burning pool (radius pool, poolT s) deals dmg
  // per second (physical, ignores OIL_ARMOR_IGNORE of the armor) to every ground foe in it.
  oil:      { name:'Olajkatlan', cost:80, kind:'oil', color:'#8a5a2a', ground:true,
    range:[1.75*TILE,1.9*TILE,2.05*TILE], dmg:[26,40,60], rate:[2.2,2.0,1.8], proj:300,
    pool:[0.8*TILE,0.9*TILE,1.0*TILE], poolT:3, up:[0,70,120] },
  // bell tower: no damage; its aura slows foes a little (aslow = speed multiplier) and makes the towers
  // inside it reload faster (haste; several bells do not stack, the strongest one counts)
  bell:     { name:'Harangtorony', cost:75, kind:'aura', color:'#c9a24a',
    range:[2.0*TILE,2.2*TILE,2.4*TILE], dmg:[0,0,0], rate:[0,0,0], haste:[0.12,0.15,0.18], aslow:[0.88,0.85,0.82], up:[0,60,100] },
  // palisade: stands on a road plot, holds every ground foe that reaches it until its HP is gone; the stakes
  // hurt the foes that attack it (thorn damage per second, physical). Broken, it can be repaired for Gold.
  palisade: { name:'C\u00f6l\u00f6ps\u00e1nc', cost:60, kind:'wall', color:'#8a6a3f', road:true,
    range:[0.5*TILE,0.5*TILE,0.5*TILE], dmg:[0,0,0], rate:[0,0,0], hp:[320,480,700], thorn:[8,12,18], up:[0,50,90] },
};
const TOWER_KEYS = ['archer','catapult','frost','oil','bell','palisade'];
// first level where a tower is in the build bar (after its intro card it is available everywhere)
const TOWER_UNLOCK = { archer:1, catapult:1, frost:1, oil:3, palisade:6, bell:9 };
const MAXLVL = 2;
// tier 4: after level 3 a tower picks one of two specialisations (a separate purchase). Fields override the
// level-3 numbers (range in tiles). Our own designs, each branch plays differently.
const BRANCHES = {
  archer:   { a:{ id:'marks',   cost:150, range:3.9, dmg:50, rate:0.62, pierce:0.5 },          // long range, armor piercing
              b:{ id:'volley',  cost:150, range:3.1, dmg:24, rate:0.5, multi:3 } },           // 3 targets per shot
  catapult: { a:{ id:'firepot', cost:190, range:2.8, dmg:52, rate:1.15, splash:1.25, burn:{ dps:22, t:2.5, r:0.85 } }, // leaves burning ground
              b:{ id:'boulder', cost:190, range:2.9, dmg:150, rate:2.0, splash:0.75, stun:1.0 } },    // one big hit + stun
  frost:    { a:{ id:'storm',   cost:160, range:2.8, dmg:30, rate:0.75, slow:0.45, area:1.0 },  // every bolt bursts: area slow
              b:{ id:'lance',   cost:160, range:3.1, dmg:110, rate:1.0, slow:0.6 } },          // big single-target magic hit
  oil:      { a:{ id:'pitch',   cost:140, range:2.0, dmg:46, rate:2.0, pool:1.15, poolT:5 },    // bigger, longer, hotter pool
              b:{ id:'tar',     cost:140, range:2.0, dmg:28, rate:1.8, pool:1.0, poolT:4, tarSlow:0.55, shred:0.2 } }, // sticky tar: slows, foes in it take +20% physical
  bell:     { a:{ id:'drums',   cost:130, range:2.8, haste:0.25, aslow:0.82 },                // wider, stronger haste
              b:{ id:'alarm',   cost:130, range:2.4, haste:0.15, aslow:0.8, toll:{ every:9, stun:0.9 } } }, // rings: stuns ground foes in range
  palisade: { a:{ id:'ironwall',cost:110, hp:1150, thorn:22 },                               // very tough
              b:{ id:'stakepit',cost:110, hp:650, thorn:55 } },                              // weaker, but the stakes bite hard
};
// damage type per projectile kind: armor reduces physical, magic resist reduces magic.
// Catapult splash ignores half of the target's armor; burning oil ignores 30% of it.
const DMG_KIND = { arrow:'phys', stone:'phys', frost:'magic', oil:'phys', aura:'phys', wall:'phys' };
const SPLASH_ARMOR_MUL = 0.5, OIL_ARMOR_MUL = 0.7;

// ---- enemies ----
// armor / mr = fraction of physical / magic damage removed. fly: catapults cannot target or splash it.
// heal: a healer restores `amt` HP (+ `pct` of max HP) to every other foe within `rad` every `every` s.
// atk: damage per second dealt to a palisade or the hero holding the foe. lives: lives lost at the gate.
// heavy: share of slows and stuns that still works (knockback none). ward: a cultist's magic shield on the
// foes around it (magic damage x mul for t s). cry: the warlord's war-cry (nearby foes faster for t s).
// spawn: what a plague-bearer (rats) or a sand golem (two sandlings) releases when it dies. sw: sprite width / radius.
// shield: a shieldbearer's bronze tower shield, a pool (x the wave HP multiplier) that soaks up all physical damage
// (arrows, stones, oil, stakes, the hero, the charge) before the HP is touched; magic goes straight past it.
// chill: a frost wraith's (or the Ice Jarl's) cold: every tower within rad reloads at mul of its speed (several do not
// stack, the strongest counts). fire: burning oil, pitch and fire pots (not the tar) hurt it x mul and put the chill
// out for douse s.
// rise: a revenant (or the Night King) that falls gets up once more after t s with pct of its max HP, unless it falls
// inside a Bell Tower's ring or while the Bell Toll marks it (then it is laid to rest). summon: the Night King raises
// n revenants (that do not rise again) around him every every s.
const FOES = {
  goblin: { hp:46,  speed:72,  r:15, reward:7,  armor:0,    mr:0,   atk:8,  color:'#6fb24a', edge:'#2f4a1e', sw:3.0 },
  wolf:   { hp:26,  speed:124, r:12, reward:5,  armor:0,    mr:0,   atk:5,  color:'#8a8178', edge:'#3a352e', sw:4.2 },
  ogre:   { hp:170, speed:46,  r:23, reward:22, armor:0.6,  mr:0,   atk:26, color:'#b65a46', edge:'#5a2518', sw:2.45 },
  bat:    { hp:50,  speed:90,  r:13, reward:8,  armor:0,    mr:0,   atk:0,  color:'#5b4a6e', edge:'#241a30', fly:true },
  healer: { hp:110, speed:56,  r:15, reward:18, armor:0.1,  mr:0.5, atk:5,  color:'#8c7a4e', edge:'#3e3218', sw:3.1,
            heal:{ every:2.0, rad:1.9*TILE, amt:14, pct:0.08 } },
  merc:   { hp:125, speed:62,  r:17, reward:15, armor:0.6,  mr:0,   atk:18, color:'#7d8794', edge:'#2c3138', sw:3.0 },
  ram:    { hp:560, speed:30,  r:26, reward:40, armor:0.5,  mr:0.2, atk:70, color:'#8a6234', edge:'#3a2812', sw:3.3, lives:3, heavy:0.5 },
  plague: { hp:85,  speed:58,  r:16, reward:10, armor:0,    mr:0,   atk:6,  color:'#7a7a4a', edge:'#33331a', sw:3.0,
            spawn:{ type:'rat', min:4, max:6 } },
  rat:    { hp:14,  speed:118, r:9,  reward:1,  armor:0,    mr:0,   atk:3,  color:'#6e625a', edge:'#2a2420', sw:3.4 },
  cultist:{ hp:95,  speed:54,  r:16, reward:18, armor:0,    mr:0.75,atk:6,  color:'#5a2a5e', edge:'#22102a', sw:3.0,
            ward:{ every:6, rad:1.9*TILE, t:3, mul:0.35 } },
  warlord:{ hp:1000,speed:34,  r:30, reward:150,armor:0.35, mr:0.25,atk:60, color:'#3a3438', edge:'#120e10', sw:3.0, lives:10, heavy:0.5, boss:true,
            cry:{ every:8, rad:2.3*TILE, t:3, haste:0.4 } },
  // content pack (Scorched Sands)
  shield: { hp:120, speed:52,  r:17, reward:20, armor:0.2,  mr:0,   atk:14, color:'#b08a3a', edge:'#4a3410', sw:2.3, shield:150 },
  golem:  { hp:300, speed:40,  r:24, reward:24, armor:0.3,  mr:0.15,atk:30, color:'#c99a52', edge:'#5a3e18', sw:2.6, heavy:0.7,
            spawn:{ type:'sandling', min:2, max:2 } },
  sandling:{ hp:70, speed:68,  r:14, reward:5,  armor:0.3,  mr:0.15,atk:8,  color:'#d6aa60', edge:'#5a3e18', sw:2.6 },
  // region 9 (Frozen North): the frost wraith and the Ice Jarl (the warlord's frost form, the level-40 boss)
  wraith: { hp:150, speed:56,  r:17, reward:18, armor:0.4,  mr:0.1, atk:12, color:'#a9d8f0', edge:'#2a4a66', sw:2.8, heavy:0.6,
            chill:{ rad:1.6*TILE, mul:0.55 }, fire:{ mul:2, douse:2.5 } },
  jarl:   { hp:1000,speed:32,  r:30, reward:200,armor:0.35, mr:0.25,atk:70, color:'#5a7a98', edge:'#16263a', sw:3.0, lives:10, heavy:0.5, boss:true,
            cry:{ every:8, rad:2.3*TILE, t:3, haste:0.4 }, chill:{ rad:2.3*TILE, mul:0.6 }, fire:{ mul:1.25, douse:2 } },
  // region 10 (Barrow Moors): the revenant and the Night King himself (the level-45 boss)
  revenant:{ hp:110, speed:58, r:16, reward:9,  armor:0.3,  mr:0,   atk:12, color:'#c9c4a8', edge:'#3a3a2a', sw:2.9, rise:{ pct:0.5, t:1.6 } },
  nightking:{ hp:1000,speed:32, r:31, reward:250,armor:0.35, mr:0.3, atk:70, color:'#3a2a4a', edge:'#120a1a', sw:3.05, lives:10, heavy:0.5, boss:true,
            cry:{ every:8, rad:2.3*TILE, t:3, haste:0.4 }, rise:{ pct:0.4, t:2.6 }, summon:{ every:9, n:2, type:'revenant' } },
};
const FLY_ALT = 30; // flyers are drawn (and hit) this many units above their path position
// foes that get an info card the first time they appear (the goblin is the baseline); the rat is
// explained on the plague-bearer's card
const CARD_FOES = ['wolf','ogre','bat','healer','merc','plague','rat','cultist','ram','warlord','shield','golem','wraith','jarl','revenant','nightking'];
const CARD_ALSO = { plague:['rat'], golem:['sandling'] };

// between waves: once a wave has finished spawning, the next one starts by itself after the level's
// breakT s. Calling it early pays EARLY_GOLD_PER_S gold per second that was left, at most EARLY_GOLD_MAX:
// small on purpose, so stacking waves for gold is a gamble, not a free win.
const EARLY_GOLD_PER_S = 1, EARLY_GOLD_MAX = 12;
const earlyReward = (secLeft) => Math.min(EARLY_GOLD_MAX, Math.round(Math.max(0,secLeft)*EARLY_GOLD_PER_S));
// a wave's lanes flattened in spawn order (test hook / tools)
function buildQueue(w){ return w.lanes.flat().map((s)=>s.type); }

// ---- active abilities (global, with cooldowns; unlocked by level) ----
// charge: riders start at the tapped road point and gallop back along that path toward its cave,
//   hitting each ground foe once (physical), knocking it back and stunning it briefly.
// bell: a ring at the tapped point stuns every foe inside (flyers too) and makes them take more damage.
const ABILITIES = {
  charge: { unlock:2, cd:40, dmg:60, knock:46, stun:0.6, len:7*TILE, speed:330, riders:3, gap:26, hitR:24, tapR:0.95*TILE },
  bell:   { unlock:5, cd:30, rad:1.8*TILE, stun:2.5, vuln:0.2, vulnT:4 },
  // the hero's skill (no aiming): towers within rad of the hero deal +dmg for t s
  banner: { unlock:3, cd:30, rad:2.6*TILE, dmg:0.25, t:6 },
  // the huntress's and the stormcaller's skill (aimed): a storm over the tapped point hits every foe in the ring
  // (flyers too) `ticks` times, `every` s apart, for dmg each time; hail also slows (slow = speed multiplier for slowT s)
  rain:   { unlock:3, cd:42, rad:1.5*TILE, dmg:9, ticks:5, every:0.3, dk:'phys' },
  hail:   { unlock:3, cd:45, rad:1.6*TILE, dmg:4, ticks:8, every:0.4, dk:'magic', slow:0.85, slowT:0.8 },
};
const AB_KEYS = ['charge','bell','banner','rain','hail'];

// ---- heroes: one on the field at a time (from level 3), chosen on the level panel (PROG.hero, missing = captain).
// Tap the hero, then tap the road to send him there (rally point). A hero holds one ground foe at a time, regenerates
// out of combat, respawns at the keep after respawn s, and levels up (1..5) within a battle from the damage of his own
// hits (not of his ability) and his kills. HERO: the numbers all heroes share.
const HERO = { unlock:3, regen:0.06, regenDelay:2.5, respawn:15, xp:[0,140,380,760,1300], tapR:0.62*TILE, r:16 };
// per hero: ab = the ability in the third button; dk = damage type; rate = s between two hits; art / gait / w / top = sprite;
// muz = where a ranged hero's shot leaves (bow hand / staff tip, from the hero's own point).
// A melee hero (no range) rides at a foe within engage of him and fights within leash of his rally point. A ranged hero
// stands still and shoots the foe closest to the gate within range (flyers too, speed proj; splash = burst radius); a
// ground foe that comes within engage of him stops and fights him, and he shoots that one first.
const HEROES = {
  captain:{ ab:'banner', hp:240, hpLv:55, dmg:15, dmgLv:5, rate:0.85, dk:'phys', speed:118, engage:1.25*TILE, leash:2.3*TILE, reach:26,
    art:'hero', gait:'rider', w:54, top:48 },
  archer: { ab:'rain', hp:110, hpLv:24, dmg:7, dmgLv:2, rate:0.6, dk:'phys', speed:100, engage:0.55*TILE, leash:0.9*TILE,
    range:2.7*TILE, proj:620, art:'archer_hero', gait:'biped', w:40, top:69, muz:[17,-48] },
  mage:   { ab:'hail', hp:120, hpLv:26, dmg:8, dmgLv:2.5, rate:2.2, dk:'magic', speed:86, engage:0.55*TILE, leash:0.9*TILE,
    range:2.4*TILE, proj:440, splash:0.5*TILE, art:'mage_hero', gait:'biped', w:40, top:66, muz:[13,-39] },
};
const HERO_KEYS = Object.keys(HEROES), HERO_ABS = HERO_KEYS.map((k)=>HEROES[k].ab);

// ---- challenge modes (unlocked by 3 stars on a level, each win = one medal) ----
const MODES = ['hard','one','siege'];
const HARD_HP = 1.5, HARD_GOLD = 0.8;   // hard: enemy HP x1.5, starting Gold x0.8
const SIEGE_GOLD = 1.25, SIEGE_GAP = 2;  // siege: start gold x2; waves follow each other SIEGE_GAP s after spawning ends

// ---- upgrade tree, paid with points (1 per star + 1 per medal); a branch is bought in order ----
const UPGRADES = [
  { id:'archer', nodes:[
    { id:'a1', cost:2,  fx:{ archerRange:0.04 } },
    { id:'a2', cost:3,  fx:{ archerDmg:0.06 } },
    { id:'a3', cost:4,  fx:{ archerCost:0.06 } },
    { id:'a4', cost:6,  fx:{ archerRate:0.05 } },
    { id:'a5', cost:10, fx:{ archerPierce:0.10 } } ] },
  { id:'siege', nodes:[
    { id:'b1', cost:2,  fx:{ catDmg:0.06 } },
    { id:'b2', cost:3,  fx:{ frostSlowT:0.25 } },
    { id:'b3', cost:4,  fx:{ catSplash:0.08 } },
    { id:'b4', cost:6,  fx:{ frostDmg:0.06 } },
    { id:'b5', cost:10, fx:{ cfCost:0.06 } } ] },
  { id:'abil', nodes:[
    { id:'c1', cost:2,  fx:{ chargeCd:0.10 } },
    { id:'c2', cost:3,  fx:{ bellRad:0.10 } },
    { id:'c3', cost:4,  fx:{ chargeDmg:0.25 } },
    { id:'c4', cost:6,  fx:{ bellStun:0.4, bellVuln:0.05 } },
    { id:'c5', cost:10, fx:{ startGold:0.05, cdAll:0.08 } } ] },
  { id:'hero', nodes:[
    { id:'d1', cost:2,  fx:{ heroHp:0.15 } },
    { id:'d2', cost:3,  fx:{ oilDmg:0.10 } },
    { id:'d3', cost:4,  fx:{ palHp:0.20, palFix:0.25 } },
    { id:'d4', cost:6,  fx:{ bellHaste:0.04 } },
    { id:'d5', cost:10, fx:{ heroDmg:0.15, bannerCd:0.20 } } ] },
];
const UP_NODES = UPGRADES.flatMap((b)=>b.nodes);
// summed effects of the owned nodes (BONUS is recomputed whenever the tree changes)
function calcBonus(owned){ const b={}; for (const n of UP_NODES) if (owned.includes(n.id))
  for (const k in n.fx) b[k]=(b[k]||0)+n.fx[k]; return b; }
let BONUS={};
const bo=(k)=>BONUS[k]||0;
// effective ability numbers with the upgrades
function abStats(key){ const a=ABILITIES[key];
  if (key==='charge') return { cd:a.cd*(1-bo('chargeCd'))*(1-bo('cdAll')), dmg:Math.round(a.dmg*(1+bo('chargeDmg'))) };
  if (HERO_ABS.includes(key)&&key!=='banner') return { cd:a.cd*(1-bo('bannerCd'))*(1-bo('cdAll')), rad:a.rad, dmg:a.dmg*a.ticks, t:Math.round(a.ticks*a.every*10)/10, slow:a.slow };
  if (key==='banner') return { cd:a.cd*(1-bo('bannerCd'))*(1-bo('cdAll')), rad:a.rad, dmg:a.dmg, t:a.t };
  return { cd:a.cd*(1-bo('cdAll')), rad:a.rad*(1+bo('bellRad')), stun:a.stun+bo('bellStun'), vuln:a.vuln+bo('bellVuln'), vulnT:a.vulnT }; }
// build price of a tower type with the upgrade discounts
function costMul(type){ return 1-(type==='archer'?bo('archerCost'):(type==='catapult'||type==='frost')?bo('cfCost'):0); }
function costOf(type){ return Math.round(TOWERS[type].cost*costMul(type)); }

// ---- geometry helpers ----
// waypoint list (grid units) -> points (game units) with the remaining length from each point to the end
function toPts(wp){ const pts=wp.map(([gx,gy])=>({ x:px(gx), y:py(gy) }));
  const rem=new Array(pts.length).fill(0);
  for (let i=pts.length-2;i>=0;i--) rem[i]=rem[i+1]+Math.hypot(pts[i+1].x-pts[i].x,pts[i+1].y-pts[i].y);
  pts.rem=rem; return pts; }
function segDist(x,y,a,b){ const dx=b.x-a.x,dy=b.y-a.y,l=dx*dx+dy*dy; let k=l?((x-a.x)*dx+(y-a.y)*dy)/l:0;
  k=Math.max(0,Math.min(1,k)); return Math.hypot(x-a.x-dx*k,y-a.y-dy*k); }
function distToPaths(paths,x,y){ let m=1e9; for (const p of paths) for (let i=0;i<p.length-1;i++) m=Math.min(m,segDist(x,y,p[i],p[i+1])); return m; }
function cellsOf(paths){ const set=new Set();
  for (const wp of paths) for (let i=0;i<wp.length-1;i++){ const [ax,ay]=wp[i],[bx,by]=wp[i+1];
    const steps=Math.ceil(Math.hypot(bx-ax,by-ay))*4+1;
    for (let s=0;s<=steps;s++){ const k=s/steps,gx=ax+(bx-ax)*k,gy=ay+(by-ay)*k;
      set.add(Math.floor(gx)+','+Math.floor(gy)); set.add(Math.round(gx)+','+Math.round(gy)); } }
  return set; }
// where a path's entrance cave sits on the board (entrances may be on the left, top or bottom edge)
function entryInfo(wp){ const [gx,gy]=wp[0];
  if (gy<0) return { side:'top', x:px(gx), y:py(0) };
  if (gy>ROWS-1) return { side:'bottom', x:px(gx), y:py(ROWS-1) };
  return { side:'left', x:px(0), y:py(gy) }; }

// ---- current level ----
let LV=null, PATHS=[], FLYPATHS=[], WAVES=[], SPOTS=[], pathCells=new Set(), ENTRIES=[], GATE={x:W,y:H/2}, bgCache=null, OPENS=[];
// current play mode: 'normal' or one of MODES
let MODE='normal';
// siege: every wave of the level as one assault; each original wave becomes a set of lanes that starts
// SIEGE_GAP s after the previous one finished spawning, keeping its own HP multiplier and interval.
function siegeWave(lv){ const parts=[]; let t=0;
  for (const w of lv.waves){ let dur=0;
    for (const lane of w.lanes){ parts.push({ queue:lane, delay:t, interval:w.interval, hp:w.hp }); dur=Math.max(dur,lane.length*w.interval); }
    t+=dur+SIEGE_GAP; }
  return { hp:1, interval:1, parts, lanes:parts.map((p)=>p.queue) }; }
const isPath=(c,r)=>pathCells.has(c+','+r);
const inGrid=(c,r)=>c>=0&&c<COLS&&r>=0&&r<ROWS;
let voCur=null; // the spoken line that is playing (see VO)
function loadLevel(id,mode){ if (voCur) voStop(); LV=levelById(id); if (mode!==undefined) MODE=mode;
  if (MODE!=='normal' && !MODES.includes(MODE)) MODE='normal';
  BONUS=calcBonus(PROG.up);
  PATHS=LV.paths.map(toPts);
  FLYPATHS=LV.paths.map((wp)=>toPts([wp[0],wp[wp.length-1]]));
  if (LV.endless) MODE='normal';
  // endless: a fresh copy of the first waves; launchWave keeps generating the next ones
  WAVES=MODE==='siege'?[siegeWave(LV)]:LV.endless?LV.waves.slice():LV.waves; pathCells=cellsOf(LV.paths);
  OPENS=MODE==='siege'?LV.paths.map(()=>0):LV.opens;
  ENTRIES=LV.paths.map(entryInfo);
  const g=PATHS[0][PATHS[0].length-1]; GATE={ x:g.x, y:g.y };
  SPOTS=LV.spots.map(([c,r],i)=>({ c, r, i, key:c+','+r, x:px(c), y:py(r) }));
  // road plots (Palisade only): where they cut each path (arc length), so a palisade knows whom it holds
  for (const [c,r] of LV.road){ const s={ c, r, i:SPOTS.length, key:c+','+r, x:px(c), y:py(r), road:true, blocks:[] };
    PATHS.forEach((p,pi)=>{ for (let i=0;i<p.length-1;i++) if (segDist(s.x,s.y,p[i],p[i+1])<TILE*0.3){
      const a=p[i], b=p[i+1], l=Math.hypot(b.x-a.x,b.y-a.y), k=l?((s.x-a.x)*(b.x-a.x)+(s.y-a.y)*(b.y-a.y))/(l*l):0;
      s.blocks.push({ path:p, arc:arcAt(p,i)+l*Math.max(0,Math.min(1,k)) }); break; } });
    SPOTS.push(s); }
  // info cards: the first wave of this level that contains a carded foe type
  const met=new Set(); WAVES.forEach((w)=>{ w.intros=[];
    for (const s of w.lanes.flat()) if (CARD_FOES.includes(s.type) && !met.has(s.type)){ met.add(s.type); w.intros.push(s.type); (CARD_ALSO[s.type]||[]).forEach((x)=>met.add(x)); } });
  // painted background art/bg{N}.jpg (level 1: art/bg.jpg); the procedural one is built lazily while it
  // loads or if it is missing. Painted files are not precached: the service worker caches them on first fetch.
  LV.bgKey=LV.bg||('bg'+LV.id); loadArt(LV.bgKey,'.jpg');
  bgCache=null;
  reset(); }

// ---- state ----
const cv=document.getElementById('c'); let ctx=cv.getContext('2d');
// 2x backing store so painted sprites stay sharp on phones; all game code keeps using W x H units.
const RES=2; cv.width=W*RES; cv.height=H*RES; ctx.setTransform(RES,0,0,RES,0,0); ctx.imageSmoothingQuality='high';

// ---- painted art (falls back to the vector drawing until / unless an image loads) ----
// the bat uses art/flyer.png; until an image loads, drawFoe falls back to the vector drawing.
const FOE_ART={ bat:'flyer', sandling:'golem', jarl:'jarl', nightking:'nightking' };
const ART={}, ART_TRY={};
function loadArt(k,ext){ if (ART_TRY[k]) return; ART_TRY[k]=1; if (typeof Image==='undefined') return;
  const im=new Image(); im.onload=()=>{ ART[k]=im; }; im.onerror=()=>{ ART_TRY[k]=2; }; im.src='art/'+k+(ext||'.png'); }
['archer','catapult','frost','goblin','wolf','ogre','keep','cave','flyer','healer','hero','bell',
  'merc','ram','plague','rat','cultist','warlord','oil','trap','shield','golem','wraith','revenant','archer_hero','mage_hero'].forEach((k)=>loadArt(k));
// walk-cycle sheets: art/<key>_walk.png, one row of n frames, each frame the size of art/<key>.png.
// One cycle = two steps of u.step; the flyer's sheet is a wing flap driven by its bob phase instead.
const WALK_FR={ goblin:6, ogre:6, merc:6, healer:6, plague:6, cultist:6, warlord:6, wolf:6, rat:6, hero:6, flyer:4, shield:6, golem:6, wraith:6, jarl:6, revenant:6, nightking:6, archer_hero:6, mage_hero:6 };
Object.keys(WALK_FR).forEach((k)=>{ if (k!=='jarl'&&k!=='nightking') loadArt(k+'_walk'); });
// the Ice Jarl has no file of its own: once the warlord's still and walk sheet are loaded, a frost-recoloured copy of each
// becomes ART.jarl / ART.jarl_walk (made once, on first use). Every pixel is remapped by its brightness onto an ice ramp
// (deep blue shadows, glacier-blue mids, frost-white highlights), so he reads as icy at a glance, not as a tinted warlord.
function jarlArt(){ rampArt('jarl',[[14,30,62],[40,92,150],[104,176,232],[196,236,255],[246,252,255]],'rgba(110,185,255,.62)',1.12); }
// the Night King: the same remap onto a grave ramp (near-black violet shadows, dusk-purple mids, a pale ghost-green
// sheen on the highlights), so he reads as the undead king, not as a warlord
function nightArt(){ rampArt('nightking',[[8,4,14],[34,18,52],[84,52,112],[150,190,160],[226,255,228]],'rgba(70,30,100,.6)',1.05); }
function rampArt(key,ramp,flat,gain){ if (ART[key]||typeof document==='undefined') return; const a=ART.warlord, b=ART.warlord_walk; if (!a||!b||!a.width||!b.width) return;
  const tint=(im)=>{ const c=newCanvas(im.width,im.height), g=c.getContext('2d'); g.drawImage(im,0,0);
    try{ const d=g.getImageData(0,0,c.width,c.height), p=d.data;
      for (let i=0;i<p.length;i+=4){ if (!p[i+3]) continue;
        const l=Math.min(1,(0.3*p[i]+0.59*p[i+1]+0.11*p[i+2])/255*gain), x=l*(ramp.length-1), k=Math.min(ramp.length-2,Math.floor(x)), f=x-k;
        for (let j=0;j<3;j++) p[i+j]=Math.round((ramp[k][j]*(1-f)+ramp[k+1][j]*f)*0.85+p[i+j]*0.15); }
      g.putImageData(d,0,0); }
    catch(e){ g.globalCompositeOperation='source-atop'; g.fillStyle=flat; g.fillRect(0,0,c.width,c.height); } // a tainted canvas: plain tint
    return c; };
  ART[key+'_walk']=tint(b); ART[key]=tint(a); }
function walkSheet(key){ const sh=key&&WALK_FR[key]?ART[key+'_walk']:null; return sh&&sh.width?sh:null; }
// tower type -> sprite file (the palisade is art/trap.png)
const TOWER_ART={ palisade:'trap' };
// ---- walk animation for painted sprites (one still image per unit) ----
// The step phase advances with the distance actually walked, so slowed, hasted, held and 2x-speed units
// all step at the right pace, and a unit that stands still eases into a gentle idle breath.
// Each gait: st = path units per step (times the radius), hop = bounce height (times r), rot = body sway (rad),
// leg = shear of the lower body slice (the legs swing), legY = share of the sprite height that is legs,
// sq = squash on footfall, dust = heavy footfalls kick up dust, jit = rumbling wheels instead of legs.
const GAIT={
  biped:{ st:1.45, hop:0.17, rot:0.075, leg:0.26, legY:0.38, sq:0.05 },
  quad: { st:1.9,  hop:0.24, rot:0.10,  leg:0.32, legY:0.42, sq:0.08 },
  heavy:{ st:1.05, hop:0.09, rot:0.065, leg:0.18, legY:0.34, sq:0.08, dust:1 },
  roll: { st:1.3,  hop:0.025,rot:0.03,  leg:0,    legY:0,    sq:0.02, jit:1 },
  rider:{ st:1.6,  hop:0.20, rot:0.06,  leg:0.22, legY:0.40, sq:0.05 },
  float:{ st:1.7,  hop:0.05, rot:0.035, leg:0,    legY:0,    sq:0.02 } };
const GAIT_OF={ wolf:'quad', rat:'quad', ogre:'heavy', warlord:'heavy', ram:'roll', golem:'heavy', wraith:'float', jarl:'heavy', nightking:'heavy' };
function gaitStep(u,gk){ const g=GAIT[gk];
  const dx=u.lx==null?0:u.x-u.lx, dy=u.ly==null?0:u.y-u.ly; u.lx=u.x; u.ly=u.y;
  const d=Math.sqrt(dx*dx+dy*dy);
  if (d>0.01&&d<40){ const prev=Math.floor(u.step||0); u.step=(u.step||0)+d/(u.r*g.st); u.walkT=Math.min(1,(u.walkT||0)+0.2);
    if (g.dust&&Math.floor(u.step)!==prev) dustPuff(u.x,u.y+u.r*0.9,2,16); }
  else u.walkT=Math.max(0,(u.walkT||0)-0.06);
  return g; }
// draws im with its feet at (x,footY), w wide, animated by the unit's gait
// key = art name: when its walk sheet is loaded, the legs come from the frames and the procedural motion is reduced
function walkSprite(im,u,gk,x,footY,w,flip,key){ const g=gaitStep(u,gk), k=u.walkT||0, ph=(u.step||0)*Math.PI;
  const sheet=walkSheet(key), m=sheet?0.55:1;
  const s=Math.sin(ph), a=Math.abs(s), c=1-a, h=w*im.height/im.width, iw=im.width, ih=im.height;
  const idle=(1-k)*Math.sin((u.wob||S.t*3)*0.35)*0.018;
  const hop=a*g.hop*u.r*k*m, rot=(g.jit?Math.sin(ph*3)*g.rot:s*g.rot)*k*m;
  const sy=1-g.sq*c*k*m+idle, sx=1+g.sq*0.6*c*k*m-idle*0.5;
  ctx.save(); ctx.translate(x+(g.jit?Math.sin(ph*5)*0.6*k:0),footY-hop); ctx.rotate(rot); ctx.scale(flip?-sx:sx,sy);
  if (sheet){ const n=WALK_FR[key], fw=sheet.width/n, cyc=((u.step||0)/2)%1;
    const fi=k>0.05?Math.floor(cyc*n)%n:0; // standing: frame 0 (both feet down)
    ctx.drawImage(sheet,fi*fw,0,fw,sheet.height,-w/2,-h,w,h); ctx.restore(); return; }
  if (!g.leg){ ctx.drawImage(im,-w/2,-h,w,h); ctx.restore(); return; }
  const lh=h*g.legY, sh=ih*g.legY, top=h-lh;
  ctx.drawImage(im,0,0,iw,ih-sh+1,-w/2,-h,w,top+h/ih); // upper body
  ctx.translate(0,-lh); ctx.transform(1,0,s*g.leg*k,1,0,0); // legs swing from the hip
  ctx.drawImage(im,0,ih-sh,iw,sh,-w/2,0,w,lh);
  ctx.restore(); }
function sprite(im,x,footY,w,flip,alpha){ const h=w*im.height/im.width;
  ctx.save(); if(alpha!=null) ctx.globalAlpha=alpha;
  if(flip){ ctx.translate(x,0); ctx.scale(-1,1); ctx.drawImage(im,-w/2,footY-h,w,h); }
  else ctx.drawImage(im,x-w/2,footY-h,w,h);
  ctx.restore(); }
let S;
// waveIdx = number of waves started; spawners = wave lanes still spawning (they may overlap after an
// early call); nextT = seconds until the next wave starts by itself (-1 = no countdown running).
function startGold(){ let g=LV.gold; if (MODE==='hard') g*=HARD_GOLD; if (MODE==='siege') g*=SIEGE_GOLD*(LV.siegeGold||1);
  return Math.round(g*(1+bo('startGold'))); }
function reset(){ S={ level:LV.id, mode:MODE, gold:startGold(), life:MODE==='one'?1:LV.lives, waveIdx:0, running:false, over:false, won:false,
  foes:[], towers:[], shots:[], fx:[], towerAt:{}, spawners:[], nextT:-1, card:null, stars:0, medal:false,
  waveActive:false, sel:(S&&S.sel)||'archer', hover:null, menu:null, t:0,
  ab:Object.fromEntries(AB_KEYS.map((k)=>[k,{ cd:0 }])), aim:null, charges:[], storms:[], pools:[], spawnQ:[], riseQ:[], ratSeq:0, bannerT:0, boss:null };
  S.hero=heroAvail()?makeHero():null; if (FEEL_OK) pfxReset(); }

// ---- progress (stars per level; a level is unlocked when the one before it has at least 1 star) ----
// save format v2 (key ih_prog): { v:2, stars:{id:n}, medals:{id:{hard,one,siege}}, up:[node ids], abil:{key:1}
// (ability intro card seen), met:[foe types met] }. A phase-2 save ({stars}) is migrated in place: the stars
// are kept, met foes are taken from the old ih_seen card list.
// v3 (phase 4) only adds keys to abil (intro cards seen: 'hero', 'tw_oil', 'tw_palisade', 'tw_bell', 'banner'):
// a v2 save is carried over unchanged. Heroes: hero = the chosen one (missing = captain), abil.hero_<key> = his card was
// seen (an older save with abil.hero has seen the captain's).
const PROG_KEY='ih_prog', PROG_V=3;
const INTRO_KEYS=AB_KEYS.concat(['hero','tw_oil','tw_palisade','tw_bell'],HERO_KEYS.map((k)=>'hero_'+k));
function migrateProg(p){ p=(p&&typeof p==='object')?p:{};
  const out={ v:PROG_V, stars:{}, medals:{}, up:[], abil:{}, met:[] };
  if (p.stars&&typeof p.stars==='object') for (const k in p.stars){ const n=+p.stars[k]; if (n>0) out.stars[k]=Math.min(3,n); }
  if (p.medals&&typeof p.medals==='object') for (const k in p.medals){ const m=p.medals[k]||{}; out.medals[k]={};
    MODES.forEach((md)=>{ if (m[md]) out.medals[k][md]=1; }); }
  if (Array.isArray(p.up)) out.up=p.up.filter((id)=>UP_NODES.some((n)=>n.id===id));
  if (p.abil&&typeof p.abil==='object') INTRO_KEYS.forEach((k)=>{ if (p.abil[k]) out.abil[k]=1; });
  if (HERO_KEYS.includes(p.hero)) out.hero=p.hero;
  if (out.abil.hero&&!HERO_KEYS.some((k)=>out.abil['hero_'+k])) out.abil.hero_captain=1;
  let seen=[]; try{ seen=JSON.parse(localStorage.getItem('ih_seen')||'[]'); }catch(e){}
  out.met=[...new Set([...(Array.isArray(p.met)?p.met:[]),...(Array.isArray(seen)?seen:[])])].filter((x)=>x in FOES);
  // a won level means the level-1 foes were met too (ih_seen only lists the carded ones)
  if (Object.keys(out.stars).length) for (const x of ['goblin','wolf']) if (!out.met.includes(x)) out.met.push(x);
  return out; }
function loadProg(){ let raw=null; try{ raw=JSON.parse(localStorage.getItem(PROG_KEY)||'null'); }catch(e){}
  const p=migrateProg(raw); if (!raw||raw.v!==PROG_V) saveProgOf(p); return p; }
function saveProgOf(p){ try{ localStorage.setItem(PROG_KEY,JSON.stringify(p)); }catch(e){} }
let PROG=loadProg();
function saveProg(){ saveProgOf(PROG); }
const starsOf=(id)=>PROG.stars[id]||0;
const isUnlocked=(id)=>id===1||starsOf(id-1)>0;
const totalStars=()=>LEVELS.reduce((a,l)=>a+starsOf(l.id),0);
const hasMedal=(id,m)=>!!(PROG.medals[id]&&PROG.medals[id][m]);
const medalsOf=(id)=>MODES.filter((m)=>hasMedal(id,m)).length;
const totalMedals=()=>LEVELS.reduce((a,l)=>a+medalsOf(l.id),0);
const modesOpen=(id)=>starsOf(id)>=3;
function recordWin(id,stars){ if (stars>starsOf(id)){ PROG.stars[id]=stars; saveProg(); } }
function recordMedal(id,m){ if (hasMedal(id,m)) return false; (PROG.medals[id]=PROG.medals[id]||{})[m]=1; saveProg(); return true; }
// upgrade points: stars + medals, minus what the owned nodes cost
const upSpent=()=>UP_NODES.filter((n)=>PROG.up.includes(n.id)).reduce((a,n)=>a+n.cost,0);
const upFree=()=>totalStars()+totalMedals()-upSpent();
// ability availability: from its unlock level on, or anywhere once its card was seen
const abAvail=(k)=>!!LV&&(HERO_ABS.includes(k)?heroAvail()&&HEROES[heroKey()].ab===k:(LV.id>=ABILITIES[k].unlock||!!PROG.abil[k]));
// the same rule for the hero and for the towers (from their unlock level, or anywhere once their card was seen)
const heroAvail=()=>!!LV&&(LV.id>=HERO.unlock||!!PROG.abil.hero);
// the chosen hero; ht: a text of his (hero_desc_archer ...)
const heroKey=()=>HERO_KEYS.includes(PROG.hero)?PROG.hero:'captain';
const ht=(k,key)=>t(k+'_'+(key||heroKey()));
// a new choice on the level panel (before the battle starts) replaces the hero on the board
function chooseHero(k){ if (!HERO_KEYS.includes(k)||(S&&S.running)) return false; PROG.hero=k; saveProg();
  if (S&&!S.over) S.hero=heroAvail()?makeHero():null; return true; }
const towerAvail=(ty)=>!!LV&&(TOWER_UNLOCK[ty]<=1||LV.id>=TOWER_UNLOCK[ty]||!!PROG.abil['tw_'+ty]);
function markMet(type){ if (PROG.met.includes(type)) return; PROG.met.push(type); saveProg(); }

// ---- achievements (offline, localStorage key ih_ach; the progress save ih_prog is never touched) ----
// ih_ach: { v:1, got:{ id:unlock time ms }, n:{ towers:built count, types:{ tower type:1 }, abil:{ ability:1 } } }.
// Each entry has a test on the saved progress (stars, medals, Endless best, upgrades, counters) or is granted by an
// event in battle (boss kill, flawless win, hero level 5). The progress tests also run when ih_ach is first created,
// so a player with an old save finds everything he already earned unlocked at once, without a toast per entry.
const ACH_KEY='ih_ach', ACH_V=1, BOSS_LEVELS=[4,8,12,16,20,25,30,35,40,45];
const regionDone=()=>REGIONS.some((r)=>{ const ls=LEVELS.filter((l)=>l.region===r.id); return ls.length&&ls.every((l)=>starsOf(l.id)>=3); });
const branchDone=()=>UPGRADES.some((b)=>b.nodes.every((n)=>PROG.up.includes(n.id)));
const wonCount=()=>LEVELS.filter((l)=>starsOf(l.id)>0).length;
// the charge, the bell and any one hero's ability
const achAbils=()=>['charge','bell'].filter((k)=>ACH.n.abil[k]).length+(HERO_ABS.some((k)=>ACH.n.abil[k])?1:0);
const medalWins=(m)=>LEVELS.filter((l)=>hasMedal(l.id,m)).length;
// prog: progress test (true = earned); have/need: progress shown on the screen while it is still locked
const ACHS=[
  { id:'first_win',  ic:'flag',   prog:()=>wonCount()>0 },
  { id:'region',     ic:'crown',  prog:regionDone },
  { id:'stars60',    ic:'star',   prog:()=>totalStars()>=60, have:()=>totalStars(), need:60 },
  { id:'stars_all',  ic:'star3',  prog:()=>totalStars()>=LEVELS.length*3, have:()=>totalStars(), need:()=>LEVELS.length*3 },
  { id:'campaign',   ic:'castle', prog:()=>wonCount()>=LEVELS.length, have:wonCount, need:()=>LEVELS.length },
  // a 3-star win on a boss level means the boss did not reach the gate (he alone costs 10 of the 20 lives)
  { id:'boss',       ic:'skull',  prog:()=>BOSS_LEVELS.some((id)=>starsOf(id)>=3) },
  { id:'jarl',       ic:'ice',    prog:()=>starsOf(40)>=3 },
  { id:'nightking',  ic:'sun',    prog:()=>starsOf(45)>=3 },
  { id:'flawless',   ic:'shield' },
  { id:'hard',       ic:'medal',  prog:()=>medalWins('hard')>0 },
  { id:'one',        ic:'heart',  prog:()=>medalWins('one')>0 },
  { id:'siege',      ic:'ram',    prog:()=>medalWins('siege')>0 },
  { id:'medals30',   ic:'medal',  prog:()=>totalMedals()>=30, have:()=>totalMedals(), need:30 },
  { id:'endless20',  ic:'loop',   prog:()=>endlessBest()>=20, have:()=>endlessBest(), need:20 },
  { id:'endless30',  ic:'loop',   prog:()=>endlessBest()>=30, have:()=>endlessBest(), need:30 },
  { id:'endless40',  ic:'loop',   prog:()=>endlessBest()>=40, have:()=>endlessBest(), need:40 },
  { id:'towers100',  ic:'tower',  prog:()=>ACH.n.towers>=100, have:()=>ACH.n.towers, need:100 },
  { id:'arsenal',    ic:'tower',  prog:()=>TOWER_KEYS.every((k)=>ACH.n.types[k]), have:()=>TOWER_KEYS.filter((k)=>ACH.n.types[k]).length, need:()=>TOWER_KEYS.length },
  { id:'spec',       ic:'up' },
  { id:'abilities',  ic:'bolt',   prog:()=>achAbils()>=3, have:()=>achAbils(), need:3 },
  { id:'hero5',      ic:'horse' },
  { id:'branch',     ic:'tree',   prog:branchDone },
];
function loadAch(){ let a=null; try{ a=JSON.parse(localStorage.getItem(ACH_KEY)||'null'); }catch(e){}
  const fresh=!a||typeof a!=='object';
  a=fresh?{}:a; const n=(a.n&&typeof a.n==='object')?a.n:{};
  const out={ v:ACH_V, got:{}, n:{ towers:Math.max(0,+n.towers||0), types:{}, abil:{} } };
  if (a.got&&typeof a.got==='object') for (const k in a.got) if (ACHS.some((x)=>x.id===k)) out.got[k]=+a.got[k]||1;
  TOWER_KEYS.forEach((k)=>{ if (n.types&&n.types[k]) out.n.types[k]=1; }); AB_KEYS.forEach((k)=>{ if (n.abil&&n.abil[k]) out.n.abil[k]=1; });
  out.fresh=fresh; return out; }
function saveAch(){ try{ const { fresh, ...a }=ACH; localStorage.setItem(ACH_KEY,JSON.stringify(a)); }catch(e){} }
let ACH=loadAch();
const achHas=(id)=>!!ACH.got[id];
const achCount=()=>ACHS.filter((x)=>achHas(x.id)).length;
const achNum=(v)=>typeof v==='function'?v():v;
// unlock one entry; quiet = no toast (the first-load grant shows one summary toast instead)
function achGrant(id,quiet){ if (achHas(id)||!ACHS.some((x)=>x.id===id)) return false; ACH.got[id]=Date.now(); saveAch();
  if (!quiet) achToast(id); return true; }
// re-test every progress-based entry (after a battle, an upgrade purchase, a counter change, and on load)
function achCheck(quiet){ let n=0; for (const x of ACHS) if (x.prog&&!achHas(x.id)&&x.prog()) { if (achGrant(x.id,quiet)) n++; } return n; }
// battle events: tower built, specialisation bought, ability used, boss killed, hero level, battle end
function achEvent(kind,a){ if (!S) return;
  if (kind==='build'){ ACH.n.towers++; ACH.n.types[a]=1; saveAch(); achCheck(); }
  else if (kind==='spec') achGrant('spec');
  else if (kind==='abil'){ if (!ACH.n.abil[a]){ ACH.n.abil[a]=1; saveAch(); achCheck(); } }
  else if (kind==='boss'){ achGrant('boss'); if (a==='jarl') achGrant('jarl'); if (a==='nightking') achGrant('nightking'); }
  else if (kind==='hero'){ if (a>=HERO.xp.length) achGrant('hero5'); }
  else if (kind==='endless'){ for (const n of [20,30,40]) if (a>=n) achGrant('endless'+n); }
  else if (kind==='end'){ if (a&&!LV.endless&&!S.leaked) achGrant('flawless'); achCheck(); } }
// first run with achievements: grant what the saved progress already earned, then one summary toast
function achBoot(){ const fresh=ACH.fresh; delete ACH.fresh; const n=achCheck(fresh); if (fresh){ saveAch(); if (n>0) achToastText(t(n===1?'achBoot1':'achBoot').replace('{n}',n)); } }

// per-region look of the procedural level backgrounds and of the world map
const REGION_STYLE = {
  meadow:{ g1:'#6a9c49', g2:'#4c7b34', blot:['#7fb257','#43702d','#5d8f3f'], road:['#5c4428','#8a6a3f','#a07d4b'], tuft:'rgba(40,70,25,.5)', stone:['#bdb7a8','#8f897b'] },
  forest:{ g1:'#41703a', g2:'#2c5228', blot:['#4f8143','#26472a','#5a6b2e'], road:['#46331d','#6e5230','#82623a'], tuft:'rgba(20,45,20,.55)', stone:['#a9a596','#7b776a'] },
  marsh: { g1:'#67734a', g2:'#4b5736', blot:['#7a8452','#3f4a2f','#5d5a3a'], road:['#4a3d2a','#6f5e40','#857250'], tuft:'rgba(40,52,28,.55)', stone:['#a3a08f','#77745f'] },
  snow:  { g1:'#eef3f8', g2:'#cfdbe7', blot:['#ffffff','#bccbdb','#dfe8f1'], road:['#7d7468','#a39a8c','#b9b0a2'], tuft:'rgba(120,140,160,.35)', stone:['#d6d9de','#99a0aa'] },
  ruins: { g1:'#7d7f6c', g2:'#5f6253', blot:['#8d8f78','#55584a','#6f7a5a'], road:['#4d4840','#7b746a','#8f887c'], tuft:'rgba(50,58,40,.5)', stone:['#c3bdb0','#8a8478'] },
  coast: { g1:'#86a35a', g2:'#c9b57e', blot:['#9cb468','#d8c690','#6f8f4c'], road:['#6a5132','#9a7a4c','#b8976a'], tuft:'rgba(60,80,40,.5)', stone:['#c9c2b2','#8c8578'] },
  dark:  { g1:'#4a4548', g2:'#2c282c', blot:['#5a5356','#232024','#5c3a2c'], road:['#3a2a20','#6a4c34','#7e5d40'], tuft:'rgba(20,16,18,.5)', stone:['#6f6870','#3d383f'] },
  barrow:{ g1:'#6f6a58', g2:'#4f4a44', blot:['#7c7160','#5c4f5e','#6a6a4c'], road:['#3e3428','#62523e','#76644c'], tuft:'rgba(70,60,50,.5)', stone:['#a8a698','#6a6860'] },
  glacier:{ g1:'#dbe9f5', g2:'#a9c9e2', blot:['#eef5fb','#9cc4e0','#c7dcee'], road:['#5a4a40','#806a5a','#97806c'], tuft:'rgba(90,120,150,.35)', stone:['#9aa8ba','#5a6478'] },
  desert:{ g1:'#e0b66e', g2:'#c48f4c', blot:['#eac682','#b7803f','#d9a25a'], road:['#7a4e28','#a8753f','#c08d52'], tuft:'rgba(110,90,40,.55)', stone:['#d8c4a0','#9c8462'] },
};

loadLevel(1);

// ---- UI refs ----
const $=(id)=>document.getElementById(id);
const $gold=$('gold'),$life=$('life'),$wave=$('wave'),$waveBtn=$('waveBtn'),$hint=$('hint'),
  $overlay=$('overlay'),$ovTitle=$('ovTitle'),$ovText=$('ovText'),$ovBtn=$('ovBtn'),
  $menu=$('towerMenu'),$tmTitle=$('tmTitle'),$tmStats=$('tmStats'),$tmUp=$('tmUp'),$tmSell=$('tmSell');
const $pauseBtn=$('pauseBtn');
const $stage=$('stage'), $ovTip=$('ovTip'), $card=$('card'), $cardBtn=$('cardBtn');
const $ovKicker=$('ovKicker'), $ovStars=$('ovStars'), $ovBtn2=$('ovBtn2'), $ovMap=$('ovMap');
const $map=$('map'), $mapArea=$('mapArea'), $mapCv=$('mapCv'), $mapNodes=$('mapNodes');
const picks=[...document.querySelectorAll('.tower-pick')];
// build-button icons are the tower sprites; if one fails to load, swap in a small inline SVG tower
function towerSvg(col){ return '<svg class="t-ico" viewBox="0 0 28 28" width="28" height="28" aria-hidden="true">'+
  '<rect x="7" y="9" width="14" height="16" rx="2" fill="'+col+'" stroke="#3a3226" stroke-width="1.2"/>'+
  '<path d="M6 9h4V5h2v4h4V5h2v4h4v3H6z" fill="'+col+'" stroke="#3a3226" stroke-width="1.2"/>'+
  '<rect x="12" y="15" width="4" height="10" fill="#3a3226"/></svg>'; }
picks.forEach(p=>{ const im=p.querySelector('img.t-ico'); if(!im) return;
  const swap=()=>{ im.outerHTML=towerSvg(TOWERS[p.dataset.tower].color); };
  if (im.complete && im.naturalWidth===0) swap(); else im.addEventListener('error',swap,{once:true}); });
// a tower name that does not fit its button (narrow portrait, long Hungarian names) switches to its short form
function fitPickNames(){ for (const p of picks){ if (p.classList.contains('hidden')) continue; const el=p.querySelector('.t-name'); if (!el) continue;
  const full=t('tw_'+p.dataset.tower); if (el.textContent!==full) el.textContent=full;
  if (el.clientWidth>0&&el.scrollWidth>el.clientWidth+1) el.textContent=t('tws_'+p.dataset.tower); }
  fitSide(); }
function selectTower(type){ S.sel=type; picks.forEach(p=>p.classList.toggle('sel',p.dataset.tower===type)); }
picks.forEach(p=>p.addEventListener('click',()=>{ selectTower(p.dataset.tower); closeMenu(); if (S.aim) cancelAim(); }));
selectTower('archer');

// ---- language ----
function towerName(type){ return t('tw_'+type); }
const L=(o)=>o?(o[curLang()]||o.en):'';
const levelName=(lv)=>L(lv.name);
const regionName=(id)=>L((REGIONS.find((r)=>r.id===id)||{}).name);
function applyLang(){
  document.documentElement.lang = curLang();
  document.title = t('title');
  cv.setAttribute('aria-label', t('title'));
  $('waveLbl').textContent = t('wave');
  // the hint line is re-rendered from its source, so a language switch also updates a timed hint
  if (hintTimer>0&&hintFn) $hint.textContent=hintFn(); else defaultHint();
  picks.forEach(p=>{ const n=t('tw_'+p.dataset.tower); p.querySelector('.t-name').textContent = n; p.title=n;
    p.setAttribute('aria-label',n+', '+costOf(p.dataset.tower)+' '+t('gold')); }); fitPickNames();
  renderOverlay();
  if (S.card) renderCard();
  document.querySelectorAll('.lang-btn').forEach((lb)=>{
    lb.querySelectorAll('[data-l]').forEach(sp=>sp.classList.toggle('on',sp.dataset.l===curLang()));
    lb.setAttribute('aria-label',t('lang')+': '+curLang().toUpperCase()); });
  $('hudLang').textContent=curLang().toUpperCase(); $('hudLang').setAttribute('aria-label',t('lang')+': '+curLang().toUpperCase());
  $('rotTxt').textContent=t('rotate'); $('rotX').setAttribute('aria-label',t('close'));
  $('soundBtn').setAttribute('aria-label',t('sound'));
  $('pauseBtn').setAttribute('aria-label',t('pause')); $('pauseBtn').title=t('pause'); updSpeedBtn(); updSoundBtn();
  if (bannerFn) $('banner').textContent=bannerFn();
  if (S.menu){ renderMenu(); positionMenu(); }
  renderMapText();
  if (!$('codex').classList.contains('hidden')) renderCodex();
  if (!$('upg').classList.contains('hidden')) renderUpg();
  if (!$('ach').classList.contains('hidden')) renderAch();
  renderAim(); abKey=''; renderConfirm(); if (Ads.available) renderPrivacyBtn();
  hudKey=''; syncHud();
}
document.querySelectorAll('.lang-btn,#hudLang').forEach((b)=>b.addEventListener('click',()=>{ setLang(curLang()==='hu'?'en':'hu'); voStop(); applyLang(); if (S&&S.running) voPreload(); }));

// ---- sound (WebAudio; effects are synthesized, only the spoken lines and the big foes' voices are files, see VO below; the music is MUSIC below) ----
// One low master gain (+ a soft compressor) feeds the speakers. Every effect is a few short voices scheduled on
// the audio clock (oscillators, or filtered noise from one shared buffer), so no timers run. Each effect has a
// minimum gap so a crowd cannot spam it. Nothing plays while the toggle is off, the tab is hidden, or before the
// first user gesture has unlocked the audio context.
let soundOn = localStorage.getItem('ih_sound') !== '0';
const MASTER_VOL = 0.3;
// the player's two sliders, 0-100 (ear-like square curve); at the defaults the effects sound as they did before the sliders
const VOL_DEF={ sfx:80, mus:70 }, vol={};
for (const k in VOL_DEF){ const v=parseInt(localStorage.getItem('ih_vol_'+k),10); vol[k]=v>=0&&v<=100?v:VOL_DEF[k]; }
const volK=(k)=>Math.pow(vol[k]/VOL_DEF[k],2);
const sfxGain=(duck)=>MASTER_VOL*volK('sfx')*(duck?VO_DUCK:1), voGain=()=>VO_VOL*Math.min(1.2,volK('sfx')), musGain=(duck)=>MUS_VOL*volK('mus')*(duck?VO_DUCK:1);
let actx=null, master=null, noiseBuf=null;
function ac(){ if (!actx){ const C=window.AudioContext||window.webkitAudioContext; if (!C) return null;
    try{ actx=new C(); master=actx.createGain(); master.gain.value=sfxGain(false);
      const comp=actx.createDynamicsCompressor(); comp.threshold.value=-16; comp.ratio.value=5;
      master.connect(comp); comp.connect(actx.destination);
      const n=Math.floor(actx.sampleRate*0.7); noiseBuf=actx.createBuffer(1,n,actx.sampleRate);
      const d=noiseBuf.getChannelData(0); for (let i=0;i<n;i++) d[i]=Math.random()*2-1;
    }catch(e){ actx=null; return null; } }
  if (actx.state==='suspended'&&soundOn&&!document.hidden) acCall('resume');
  return actx; }
// the context, if a sound may play right now
function live(){ return soundOn&&actx&&actx.state==='running'&&!document.hidden?actx:null; }
// minimum seconds between two plays of the same effect
const SFX_GAP={ arrow:0.06, frost:0.07, boom:0.08, splash:0.12, kill:0.045, gate:0.15, toll:0.3, sell:0.05, cry:0.4, bow:0.09, zap:0.12 };
const sfxLast={};
function sfxGo(k){ const a=live(); if (!a) return null; const now=a.currentTime;
  if (now-(sfxLast[k]||-9)<(SFX_GAP[k]||0.03)) return null; sfxLast[k]=now; return a; }
const rnd=(k)=>1-k+Math.random()*k*2; // random pitch factor around 1
// one oscillator voice: f slides to f2 over dur, 6 ms attack, exponential decay
function tone(a,f,dur,type,vol,f2,at){ const t0=a.currentTime+(at||0), o=a.createOscillator(), g=a.createGain();
  o.type=type||'sine'; o.frequency.setValueAtTime(f,t0); if (f2) o.frequency.exponentialRampToValueAtTime(f2,t0+dur);
  g.gain.setValueAtTime(0.0001,t0); g.gain.exponentialRampToValueAtTime(vol,t0+0.006); g.gain.exponentialRampToValueAtTime(0.0001,t0+dur);
  o.connect(g); g.connect(master); o.start(t0); o.stop(t0+dur+0.03); }
// a burst of filtered noise (filter ft at fq, sliding to fq2)
function noise(a,dur,vol,ft,fq,fq2,q,at){ const t0=a.currentTime+(at||0), s=a.createBufferSource(), fl=a.createBiquadFilter(), g=a.createGain();
  s.buffer=noiseBuf; s.loop=true; fl.type=ft||'lowpass'; fl.frequency.setValueAtTime(fq,t0); if (fq2) fl.frequency.exponentialRampToValueAtTime(fq2,t0+dur); fl.Q.value=q||0.7;
  g.gain.setValueAtTime(0.0001,t0); g.gain.exponentialRampToValueAtTime(vol,t0+0.008); g.gain.exponentialRampToValueAtTime(0.0001,t0+dur);
  s.connect(fl); fl.connect(g); g.connect(master); s.start(t0,Math.random()*0.5); s.stop(t0+dur+0.03); }
// a soft brass note (two detuned saws through an opening low-pass): horns, fanfares, jingles
function brass(a,f,at,dur,vol){ const t0=a.currentTime+at, o=a.createOscillator(), o2=a.createOscillator(), fl=a.createBiquadFilter(), g=a.createGain();
  o.type='sawtooth'; o2.type='sawtooth'; o.frequency.setValueAtTime(f*0.96,t0); o.frequency.exponentialRampToValueAtTime(f,t0+0.07); o2.frequency.setValueAtTime(f*1.006,t0);
  fl.type='lowpass'; fl.Q.value=0.9; fl.frequency.setValueAtTime(260,t0); fl.frequency.exponentialRampToValueAtTime(f*4,t0+0.09); fl.frequency.exponentialRampToValueAtTime(f*1.8,t0+dur);
  g.gain.setValueAtTime(0.0001,t0); g.gain.exponentialRampToValueAtTime(vol,t0+0.06); g.gain.setValueAtTime(vol,t0+dur*0.65); g.gain.exponentialRampToValueAtTime(0.0001,t0+dur);
  o.connect(fl); o2.connect(fl); fl.connect(g); g.connect(master); o.start(t0); o2.start(t0); o.stop(t0+dur+0.03); o2.stop(t0+dur+0.03); }
// a struck bell: inharmonic sine partials, the low ones ring longest
function bellHit(a,f,dur,vol,at){ const P=[[0.5,1,0.5],[1,1,1],[1.19,0.6,0.55],[1.5,0.45,0.45],[2,0.35,0.4],[2.74,0.25,0.25]];
  for (const [m,len,v] of P) tone(a,f*m,dur*len,'sine',vol*v,f*m*0.997,at); }
// a growl with vibrato (the warlord)
function growl(a,f,dur,vol,at){ const t0=a.currentTime+(at||0), o=a.createOscillator(), lfo=a.createOscillator(), lg=a.createGain(), fl=a.createBiquadFilter(), g=a.createGain();
  o.type='sawtooth'; o.frequency.setValueAtTime(f,t0); o.frequency.exponentialRampToValueAtTime(f*0.72,t0+dur);
  lfo.frequency.value=7.5; lg.gain.value=f*0.09; lfo.connect(lg); lg.connect(o.frequency);
  fl.type='lowpass'; fl.frequency.setValueAtTime(900,t0); fl.frequency.exponentialRampToValueAtTime(300,t0+dur); fl.Q.value=3;
  g.gain.setValueAtTime(0.0001,t0); g.gain.exponentialRampToValueAtTime(vol,t0+0.05); g.gain.exponentialRampToValueAtTime(0.0001,t0+dur);
  o.connect(fl); fl.connect(g); g.connect(master); o.start(t0); lfo.start(t0); o.stop(t0+dur+0.03); lfo.stop(t0+dur+0.03); }
const SFX={
  arrow:()=>{ const a=sfxGo('arrow'); if (!a) return; const k=rnd(0.08); noise(a,0.07,0.26,'bandpass',2600*k,1100*k,1.2); tone(a,880*k,0.05,'triangle',0.05,420*k); },
  frost:()=>{ const a=sfxGo('frost'); if (!a) return; const k=rnd(0.06); tone(a,1500*k,0.13,'triangle',0.09,620*k); tone(a,2400*k,0.09,'sine',0.03,1700*k,0.012); noise(a,0.06,0.04,'highpass',5200); },
  boom:()=>{ const a=sfxGo('boom'); if (!a) return; const k=rnd(0.08); tone(a,120*k,0.3,'sine',0.5,44); noise(a,0.26,0.32,'lowpass',700*k,140,0.8); },
  splash:()=>{ const a=sfxGo('splash'); if (!a) return; tone(a,190,0.12,'sine',0.16,85); noise(a,0.5,0.11,'bandpass',3800*rnd(0.1),5200,0.7,0.03); },
  build:()=>{ const a=live(); if (!a) return; for (const at of [0,0.1]){ tone(a,230,0.07,'triangle',0.2,150,at); noise(a,0.05,0.18,'bandpass',950,0,1.4,at); }
    tone(a,92,0.18,'sine',0.25,60,0.16); },
  up:()=>{ const a=live(); if (!a) return; [660,880,1320].forEach((f,i)=>tone(a,f,0.2,'triangle',0.09,0,i*0.065)); tone(a,2640,0.3,'sine',0.03,2600,0.13); },
  branch:()=>{ const a=live(); if (!a) return; [523,659,784,1046].forEach((f,i)=>tone(a,f,0.24,'triangle',0.09,0,i*0.07)); tone(a,2093,0.4,'sine',0.035,2080,0.21); },
  sell:()=>{ const a=sfxGo('sell'); if (!a) return; tone(a,1320,0.09,'sine',0.1); tone(a,990,0.14,'sine',0.09,0,0.07); noise(a,0.05,0.05,'highpass',6000,0,0.7,0.07); },
  kill:()=>{ const a=sfxGo('kill'); if (!a) return; const f=260+Math.random()*190; tone(a,f,0.13,'triangle',0.17,f*0.42); },
  gate:()=>{ const a=sfxGo('gate'); if (!a) return; tone(a,72,0.38,'sine',0.6,38); tone(a,116,0.3,'sawtooth',0.06,78); noise(a,0.32,0.28,'lowpass',420,120); },
  horn:()=>{ const a=live(); if (!a) return; brass(a,196,0,0.24,0.11); brass(a,294,0.21,0.6,0.11); },
  win:()=>{ const a=live(); if (!a) return; [523,659,784].forEach((f,i)=>tone(a,f,0.18,'triangle',0.1,0,i*0.12));
    for (const f of [523,659,784,1046]) tone(a,f,1.0,'triangle',0.06,0,0.38); brass(a,523,0.38,0.8,0.05); },
  lose:()=>{ const a=live(); if (!a) return; brass(a,220,0,0.42,0.1); brass(a,196,0.36,0.42,0.1); brass(a,147,0.72,1.0,0.11); },
  charge:()=>{ const a=live(); if (!a) return; for (const at of [0,0.11,0.2,0.31,0.4,0.51]) noise(a,0.07,0.3,'lowpass',320,0,1,at);
    brass(a,392,0,0.18,0.09); brass(a,523,0.15,0.36,0.09); },
  bell:()=>{ const a=live(); if (!a) return; bellHit(a,330,1.7,0.16); bellHit(a,330,1.2,0.06,0.02); },
  toll:()=>{ const a=sfxGo('toll'); if (!a) return; bellHit(a,520,0.9,0.07); },
  cry:()=>{ const a=sfxGo('cry'); if (!a) return; growl(a,96,0.65,0.16); noise(a,0.5,0.12,'bandpass',520,300,1.5); },
  boss:()=>{ const a=live(); if (!a) return; tone(a,62,0.7,'sine',0.6,34); noise(a,0.5,0.25,'lowpass',300,90); brass(a,98,0.12,0.9,0.13); brass(a,147,0.55,0.9,0.11); },
  banner:()=>{ const a=live(); if (!a) return; brass(a,392,0,0.15,0.09); brass(a,523,0.12,0.15,0.09); brass(a,659,0.24,0.45,0.09); },
  // the huntress's bow: a string twang and the arrow's whoosh; the stormcaller's bolt: a short crackle of lightning
  bow:()=>{ const a=sfxGo('bow'); if (!a) return; const k=rnd(0.07); tone(a,196*k,0.16,'triangle',0.16,150*k); tone(a,392*k,0.09,'sawtooth',0.035,300*k); noise(a,0.11,0.2,'bandpass',3000*k,1200*k,1.4,0.015); },
  zap:()=>{ const a=sfxGo('zap'); if (!a) return; const k=rnd(0.1); tone(a,1250*k,0.16,'sawtooth',0.07,170*k); for (const at of [0,0.035,0.075,0.12]) noise(a,0.035,0.2,'highpass',2400*k,0,0.8,at); noise(a,0.28,0.12,'lowpass',500,140,0.8,0.05); },
  rain:()=>{ const a=live(); if (!a) return; for (let i=0;i<7;i++) noise(a,0.09,0.16,'bandpass',1500+(i%3)*500,0,2.5,i*0.19); },
  hail:()=>{ const a=live(); if (!a) return; noise(a,0.9,0.14,'lowpass',420); for (let i=0;i<10;i++) tone(a,1700+(i*37%7)*190,0.09,'sine',0.045,0,0.1+i*0.27); },
  ach:()=>{ const a=live(); if (!a) return; bellHit(a,1318,0.9,0.05,0); bellHit(a,1760,1.1,0.045,0.12); },
  lvup:()=>{ const a=live(); if (!a) return; [784,988,1175,1568].forEach((f,i)=>tone(a,f,0.22,'sine',0.08,0,i*0.07)); tone(a,3136,0.35,'sine',0.025,3100,0.24); },
  ui:()=>{ const a=live(); if (!a) return; tone(a,880,0.07,'sine',0.14); } };
// ---- spoken lines and creature sounds: sfx/<lang>/<who>_<event>_<n>.mp3 and sfx/fx/<foe>_<in|out>.mp3 ----
// VO = how many variants there are (texts and generator: tools/voice). Files are fetched and decoded only when the sound
// is on, ahead of a battle for its hero and big foes; a missing, broken or late file is skipped without a trace.
const VO={ captain:{ start:4, move:5, ability:4, level:3, fall:3 }, archer:{ start:4, move:5, ability:4, level:3, fall:3 }, mage:{ start:4, move:5, ability:4, level:3, fall:3 },
  warlord:{ arrive:4, death:2 }, jarl:{ arrive:4, death:2 }, nightking:{ arrive:4, death:2 } };
// a line that starts while another one plays: a higher rank cuts it off, else the new one is dropped. The hero always answers
// the player's own orders (move, ability): that line cuts off any hero line, and waits for a boss to finish his
const VO_RANK={ move:0, start:1, ability:2, level:2, fall:3, arrive:4, death:5 };
const VO_ORDER={ move:1, ability:1 };
const VO_GAP={ move:0, start:8, ability:0, level:4, fall:2, arrive:2, death:0 }; // min seconds between two lines of the same event
const VO_VOL=0.95, VO_DUCK=0.45, VO_LATE=1.5, VO_WAIT=5; // volume; effects under a voice; drop a line that loads later than this; an order waits this long for a boss
const BIG_FOES=['ogre','golem','ram','wraith'], BIG_GAP=2.5, BIG_TYPE_GAP={ in:9, out:4 };
const clips={}; // url -> { buf, wait, bad }
let voBus=null, voHeld=null, bigLast=-9;
const voBag={}, voLast={};
const now0=()=>(typeof performance!=='undefined'?performance.now():0)/1000;
function clip(url){ let c=clips[url]; if (c&&!(c.bad&&now0()-c.bad>30)) return c; // a failed file is tried again after 30 s
  c=clips[url]={ buf:null, bad:0, wait:null };
  c.wait=new Promise((ok)=>{ const fail=()=>{ c.bad=now0()||1; ok(null); };
    try{ fetch(url).then((r)=>r.ok?r.arrayBuffer():Promise.reject()).then((ab)=>{ const done=(b)=>{ c.buf=b; ok(b); }; // both the callback and the promise form (old Safari)
        const p=actx.decodeAudioData(ab,done,fail); if (p&&p.catch) p.catch(fail); }).catch(fail);
    }catch(e){ fail(); } });
  return c; }
const voUrl=(who,ev,n)=>'sfx/'+curLang()+'/'+who+'_'+ev+'_'+n+'.mp3';
// shuffle bag per character and event, kept for the whole session: every line once before any repeats, and never the
// same line twice in a row (the first of a new bag is not the last of the old one)
function voNext(who,ev){ const k=who+'_'+ev, n=VO[who][ev]; let b=voBag[k];
  if (!b||!b.left.length){ const left=Array.from({length:n},(_,i)=>i+1);
    for (let i=n-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [left[i],left[j]]=[left[j],left[i]]; }
    if (b&&n>1&&left[0]===b.last) left.push(left.shift());
    b=voBag[k]={ left, last:b?b.last:0 }; }
  return b.left[0]; }
function voStop(){ const v=voCur; voCur=null; if (!v) return; const a=actx;
  try{ v.g.gain.setTargetAtTime(0.0001,a.currentTime,0.03); v.src.stop(a.currentTime+0.15); }catch(e){}
  voDuck(false); }
function voDuck(on){ if (master) master.gain.setTargetAtTime(sfxGain(on),actx.currentTime,on?0.05:0.2);
  if (musBus) musBus.gain.setTargetAtTime(musGain(on),actx.currentTime,on?0.08:0.4); }
const voBlocked=(ev)=>!!voCur&&voCur.rank>=(VO_ORDER[ev]?VO_RANK.arrive:VO_RANK[ev]);
function voRelease(){ const h=voHeld; voHeld=null; if (h&&h.S===S&&S.hero&&S.hero.hp>0&&!S.over&&now0()-h.t<VO_WAIT) say(h.who,h.ev); }
function say(who,ev){ if (!soundOn||!actx||document.hidden||!VO[who]||!VO[who][ev]) return false;
  const t0=now0(), rank=VO_RANK[ev], key=ev+(rank>3?who:''); if (t0-(voLast[key]==null?-99:voLast[key])<VO_GAP[ev]) return false;
  if (voBlocked(ev)){ if (VO_ORDER[ev]) voHeld={ who, ev, S, t:t0 }; return false; }
  const n=voNext(who,ev), lang=curLang(), c=clip(voUrl(who,ev,n)), lv=S;
  const play=(buf)=>{ if (!buf||!live()||now0()-t0>VO_LATE||lang!==curLang()||voBlocked(ev)||S!==lv) return;
    try{ voStop(); if (!voBus){ voBus=actx.createGain(); voBus.gain.value=voGain(); voBus.connect(actx.destination); }
      const src=actx.createBufferSource(), g=actx.createGain(); src.buffer=buf; src.connect(g); g.connect(voBus);
      const me=voCur={ src, g, rank, who, ev, n }; voDuck(true); src.onended=()=>{ if (voCur===me){ voCur=null; voDuck(false); voRelease(); } }; src.start();
      const b=voBag[who+'_'+ev]; if (b.left[0]===n) b.left.shift(); b.last=n; voLast[key]=now0(); voLog.push(who+'_'+ev+'_'+n); if (voLog.length>200) voLog.shift();
    }catch(e){ voCur=null; } };
  if (c.buf&&live()) play(c.buf); else c.wait.then((b)=>{ if (!b||live()) play(b); else setTimeout(()=>play(b),200); });
  return true; }
const voLog=[]; // what was played (tests)
// the roar / grind / creak of a big foe when it enters (in) and falls (out), rationed so a wave is not a wall of noise
function bigFoe(type,k){ const a=live(); if (!a||!BIG_FOES.includes(type)) return; const t0=a.currentTime, key=type+k;
  if (t0-bigLast<BIG_GAP||t0-(voLast[key]==null?-99:voLast[key])<BIG_TYPE_GAP[k]) return;
  const c=clip('sfx/fx/'+type+'_'+k+'.mp3'); if (!c.buf) return; bigLast=voLast[key]=t0; voLog.push(type+'_'+k); if (voLog.length>200) voLog.shift();
  try{ const src=a.createBufferSource(), g=a.createGain(); src.buffer=c.buf; src.playbackRate.value=rnd(0.07); g.gain.value=k==='in'?0.9:0.75; src.connect(g); g.connect(master); src.start(); }catch(e){} }
// fetch what this level can say, two files at a time, and forget the clips of other heroes, bosses and languages
function voPreload(){ if (!soundOn||!actx||!LV) return; const want=[], add=(who)=>{ for (const ev in VO[who]) for (let n=1;n<=VO[who][ev];n++) want.push(voUrl(who,ev,n)); };
  if (heroAvail()) add(heroKey());
  const types=new Set(LV.endless?Object.keys(FOES):LV.waves.flatMap((w)=>w.lanes.flat()).map((s)=>s.type));
  types.forEach((ty)=>{ if (VO[ty]) add(ty); if (BIG_FOES.includes(ty)) want.push('sfx/fx/'+ty+'_in.mp3','sfx/fx/'+ty+'_out.mp3'); });
  for (const u in clips) if (!want.includes(u)) delete clips[u];
  let i=0; const next=()=>{ if (i<want.length&&soundOn) clip(want[i++]).wait.then(next); }; next(); next(); }
// ---- music (sfx/music/<track>.mp3, streamed by an <audio> element, so a long track is never decoded into memory) ----
// A slow timer asks which track fits the moment and cross-fades to it. A track loops by fading into a new copy of itself
// near its end. The elements stand still whenever the audio context does (hidden tab, an ad, sound off).
const MUS_VOL=0.34, MUS_FADE=2.5; // volume; cross-fade seconds
const MUS_COLD=['snow','glacier','barrow']; // region ids with the frozen track
let musBus=null, musCur=null; const musAll=[], musBad={};
// one track per level, from start to end (it never changes during a battle): a level with a boss has the boss track, the frozen regions the north track,
// the others the two battle tracks in turn; the map has its own
const lvBoss=(l)=>!l.endless&&/"(warlord|jarl|nightking)"/.test(JSON.stringify(l.waves));
const musOf=(l)=>l.endless?'battle':lvBoss(l)?'boss':MUS_COLD.includes(l.region)?'north':l.id%2?'build':'battle', musLv={};
function musicWant(){ if (!vol.mus) return null; if (!S||!inLevelView()) return 'map';
  return musLv[LV.id]||(musLv[LV.id]=musOf(LV)); }
function musFade(m,on){ const g=m.g.gain, t0=actx.currentTime; g.cancelScheduledValues(t0); g.setValueAtTime(g.value,t0); g.linearRampToValueAtTime(on?1:0,t0+MUS_FADE); if (!on) m.end=t0+MUS_FADE; }
function musDrop(m){ const i=musAll.indexOf(m); if (i>=0) musAll.splice(i,1); try{ m.el.pause(); m.src.disconnect(); m.g.disconnect(); m.el.removeAttribute('src'); m.el.load(); }catch(e){} }
function musPlay(k){ try{ if (!musBus){ musBus=actx.createGain(); musBus.gain.value=musGain(!!voCur); musBus.connect(actx.destination); }
    const el=new Audio('sfx/music/'+k+'.mp3'), m={ k, el, g:actx.createGain(), src:actx.createMediaElementSource(el), end:0, born:actx.currentTime };
    m.g.gain.value=0; m.src.connect(m.g); m.g.connect(musBus); musAll.push(m);
    el.addEventListener('error',()=>{ if (!musAll.includes(m)) return; musBad[k]=now0(); musDrop(m); if (musCur===m) musCur=null; }); // a missing file: silence, tried again after a minute
    musFade(m,true); return m; }catch(e){ return null; } }
function musicTick(){ const a=live();
  if (!a){ for (const m of musAll) if (!m.el.paused) m.el.pause(); return; }
  for (const m of musAll.slice()){ if (m.end&&a.currentTime>=m.end) musDrop(m);
    else if (m===musCur&&!m.el.currentTime&&a.currentTime-m.born>6){ musDrop(m); musCur=null; } } // it never started: try again with a new element
  const k=musicWant(), left=musCur&&musCur.el.duration?musCur.el.duration-musCur.el.currentTime:99;
  if (!musCur||musCur.k!==k||left<MUS_FADE+0.5){ if (musCur){ musFade(musCur,false); musCur=null; }
    if (k&&!(musBad[k]!=null&&now0()-musBad[k]<60)) musCur=musPlay(k); }
  for (const m of musAll) if (m.el.paused&&!m.el.ended){ const p=m.el.play(); if (p&&p.catch) p.catch(()=>{}); } }
setInterval(musicTick,400);
// a slider moved: heard at once; moving a slider while the sound is off switches the sound on
function setVol(k,v){ vol[k]=Math.max(0,Math.min(100,Math.round(v))); localStorage.setItem('ih_vol_'+k,String(vol[k])); if (!soundOn&&vol[k]) toggleSound();
  // set at once, not as a glide: a glide on a silent channel only starts with the next sound, so that one would still be heard
  if (actx) for (const [b,g] of [[master,sfxGain(!!voCur)],[musBus,musGain(!!voCur)],[voBus,voGain()]]) if (b){ b.gain.cancelScheduledValues(0); b.gain.setValueAtTime(g,actx.currentTime); }
  updVol(); musicTick(); }
function updVol(){ for (const [k,id,key] of [['sfx','cfSfx','effects'],['mus','cfMus','music']]){ const el=$(id); $(id+'T').textContent=t(key); if (+el.value!==vol[k]) el.value=vol[k];
    el.style.setProperty('--v',vol[k]+'%'); el.parentNode.classList.toggle('off',!soundOn); } }
// who wrote the music (Creative Commons BY 4.0: name, titles, link, licence and changes must be shown); it stands at the end of the encyclopedia
const MUSIC_BY='Music: Kingsfall, Together We Stand, The Wandering King, Nightmare, Unsafe Roads by Alexander Nakarada (https://creatorchords.com). Trimmed, volume adjusted. Licensed under Creative Commons Attribution 4.0 International (CC BY 4.0) https://creativecommons.org/licenses/by/4.0/';
const SVG_SPK='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+
  '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/>';
const SVG_ON=SVG_SPK+'<path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/></svg>';
const SVG_OFF=SVG_SPK+'<path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>';
function updSoundBtn(){ const b=$('soundBtn'); b.innerHTML = soundOn?SVG_ON:SVG_OFF; b.classList.toggle('off',!soundOn);
  b.setAttribute('aria-pressed',soundOn?'true':'false');
  const c=$('cfSound'); if (c){ c.innerHTML=(soundOn?SVG_ON:SVG_OFF)+'<span>'+t('sound')+': '+t(soundOn?'on':'off')+'</span>'; c.setAttribute('aria-pressed',soundOn?'true':'false'); c.classList.toggle('off',!soundOn); }
  updVol(); }
function toggleSound(){ soundOn=!soundOn; localStorage.setItem('ih_sound',soundOn?'1':'0'); updSoundBtn();
  if (soundOn){ ac(); setTimeout(()=>SFX.ui(),30); if (S&&S.running) voPreload(); } else { voStop(); acCall('suspend'); } musicTick(); }
// suspend / resume without unhandled promise rejections
function acCall(m){ if (!actx) return; try{ const p=actx[m](); if (p&&p.catch) p.catch(()=>{}); }catch(e){} }
$('soundBtn').addEventListener('click',toggleSound);
updSoundBtn();
// the first tap or key unlocks the audio context (browsers start it suspended); later gestures resume it if needed
document.addEventListener('pointerdown',()=>{ if (soundOn) ac(); },true);
document.addEventListener('keydown',()=>{ if (soundOn) ac(); },true);
// no sound in a hidden tab; a running battle pauses (the pause panel waits for the player)
document.addEventListener('visibilitychange',()=>{
  musicTick();
  if (document.hidden){ acCall('suspend'); if (typeof openConfirm==='function'&&S&&S.running&&!S.over&&!S.card&&!S.paused&&inLevelView()) openConfirm(); }
  else if (soundOn) acCall('resume'); });

// ---- game feel: pooled particles and gold floats, screen shake, lives pulse, wave / boss banner ----
// The pool is allocated once; spawning reuses a free slot (or the oldest one), so effects never allocate while
// a battle runs. Shake is off with prefers-reduced-motion.
var FEEL_OK=true; // set once this block has run (reset() is first called before it)
const RM=typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion: reduce)'):null;
let RMOTION=!!(RM&&RM.matches); if (RM&&RM.addEventListener) RM.addEventListener('change',()=>{ RMOTION=RM.matches; });
let cssK=0.5; // css px per board unit (fitCanvas): small screens get bigger canvas text
const PFX_N=240, PFX=[]; let pfxNext=0, pfxLive=0;
for (let i=0;i<PFX_N;i++) PFX.push({ on:false, kind:0, x:0, y:0, vx:0, vy:0, t:0, max:1, r:0, n:0 });
const PK_DUST=1, PK_SPARK=2, PK_GOLD=3, PK_RING=4, PK_STAR=5;
function pfx(kind,x,y,vx,vy,max,r,n){ let p=null;
  for (let i=0;i<PFX_N;i++){ const q=PFX[(pfxNext+i)%PFX_N]; if (!q.on){ p=q; pfxNext=(pfxNext+i+1)%PFX_N; break; } }
  if (!p){ p=PFX[pfxNext]; pfxNext=(pfxNext+1)%PFX_N; } else pfxLive++;
  p.on=true; p.kind=kind; p.x=x; p.y=y; p.vx=vx; p.vy=vy; p.t=0; p.max=max; p.r=r; p.n=n||0; return p; }
// kill bounties float up as "+N"; at most one float per GOLD_GAP s (game time), kills in between are summed
const GOLD_GAP=0.14, goldP={ n:0, x:0, y:0, at:-9 }, GOLD_STR=[];
const goldStr=(n)=>n<1000?(GOLD_STR[n]||(GOLD_STR[n]='+'+n)):'+'+n;
function goldFloat(n,x,y){ if (!(n>0)) return; goldP.n+=n; goldP.x=x; goldP.y=y; if (S.t-goldP.at>=GOLD_GAP) flushGold(); }
function flushGold(){ if (!goldP.n) return; pfx(PK_GOLD,goldP.x,goldP.y,0,-34,0.95,0,goldP.n); goldP.n=0; goldP.at=S.t; }
let shakeT=0, shakeA=0, shakeDur=1, gateFlashT=0;
function shake(a,t){ if (RMOTION) return; if (shakeT<=0||a>=shakeA){ shakeA=a; shakeDur=t; shakeT=t; } else shakeT=Math.max(shakeT,t); }
function pfxReset(){ for (const p of PFX) p.on=false; pfxLive=0; goldP.n=0; goldP.at=-9; shakeT=0; gateFlashT=0; hideBanner(); }
function pfxUpdate(dt){ if (goldP.n&&S.t-goldP.at>=GOLD_GAP) flushGold();
  if (shakeT>0) shakeT-=dt; if (gateFlashT>0) gateFlashT-=dt;
  if (!pfxLive) return;
  for (let i=0;i<PFX_N;i++){ const p=PFX[i]; if (!p.on) continue; p.t+=dt; if (p.t>=p.max){ p.on=false; pfxLive--; continue; }
    p.x+=p.vx*dt; p.y+=p.vy*dt;
    if (p.kind===PK_SPARK) p.vy+=55*dt; else if (p.kind===PK_DUST){ const d=1-3.2*dt; p.vx*=d; p.vy*=d; } } }
let goldFontPx=0, goldFont='';
function pfxDraw(){ if (!pfxLive) return;
  const fs=Math.max(18,Math.round(11/cssK)); if (fs!==goldFontPx){ goldFontPx=fs; goldFont='800 '+fs+'px "Segoe UI",system-ui,sans-serif'; }
  ctx.save(); ctx.textAlign='center'; ctx.lineJoin='round';
  for (let i=0;i<PFX_N;i++){ const p=PFX[i]; if (!p.on) continue; const k=p.t/p.max;
    if (p.kind===PK_DUST){ ctx.globalAlpha=0.5*(1-k); ctx.fillStyle='#b39a70'; ctx.beginPath(); ctx.arc(p.x,p.y,p.r*(0.6+k),0,7); ctx.fill(); }
    else if (p.kind===PK_SPARK){ const r=p.r*(1-k*0.4); ctx.globalAlpha=1-k*k; ctx.fillStyle=p.n?'#fffbe8':'#ffcf4d'; ctx.beginPath();
      ctx.moveTo(p.x,p.y-r*2.2); ctx.lineTo(p.x+r*0.7,p.y); ctx.lineTo(p.x,p.y+r*2.2); ctx.lineTo(p.x-r*0.7,p.y); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(p.x-r*2.2,p.y); ctx.lineTo(p.x,p.y+r*0.7); ctx.lineTo(p.x+r*2.2,p.y); ctx.lineTo(p.x,p.y-r*0.7); ctx.closePath(); ctx.fill(); }
    else if (p.kind===PK_RING){ ctx.globalAlpha=0.75*(1-k); ctx.strokeStyle='#ffe08a'; ctx.lineWidth=3*(1-k)+1; ctx.beginPath(); ctx.ellipse(p.x,p.y,p.r*(0.35+0.85*k),p.r*(0.35+0.85*k)*0.38,0,0,7); ctx.stroke(); }
    else if (p.kind===PK_STAR){ ctx.globalAlpha=1-k; ctx.strokeStyle='#fff3d0'; ctx.lineWidth=2.5; ctx.beginPath();
      for (let j=0;j<6;j++){ const an=j*1.047+0.3, c=Math.cos(an), s2=Math.sin(an); ctx.moveTo(p.x+c*p.r*0.4,p.y+s2*p.r*0.4); ctx.lineTo(p.x+c*p.r*(0.8+k*0.6),p.y+s2*p.r*(0.8+k*0.6)); } ctx.stroke(); }
    else if (p.kind===PK_GOLD){ ctx.globalAlpha=Math.min(1,(1-k)*2.5); ctx.font=goldFont; ctx.lineWidth=fs*0.2; ctx.strokeStyle='#3a2708'; ctx.fillStyle='#ffd45a';
      const s1=goldStr(p.n); ctx.strokeText(s1,p.x,p.y); ctx.fillText(s1,p.x,p.y); } }
  ctx.restore(); }
// tower built: it springs up from its plot with a dust ring; upgraded: gold sparkles rise from it
const POP_T=0.42;
function popTower(tw){ tw.popT=POP_T;
  for (let i=0;i<9;i++){ const a=i/9*6.283+Math.random()*0.5, v=45+Math.random()*50;
    pfx(PK_DUST,tw.x+Math.cos(a)*18,tw.y+22+Math.sin(a)*6,Math.cos(a)*v,Math.sin(a)*v*0.35-8,0.6,5+Math.random()*4); }
  pfx(PK_RING,tw.x,tw.y+22,0,0,0.45,36); }
function popScale(tw){ if (!(tw.popT>0)||RMOTION) return 1; const k=1-tw.popT/POP_T, c=1.9, q=k-1;
  return 0.35+0.65*(1+(c+1)*q*q*q+c*q*q); }
function sparkTower(tw,big){ const n=big?18:11;
  for (let i=0;i<n;i++){ const a=Math.random()*6.283; pfx(PK_SPARK,tw.x+Math.cos(a)*18,tw.y+12-Math.random()*34,Math.cos(a)*32,-55-Math.random()*60,0.7+Math.random()*0.35,2+Math.random()*1.6,i%3===0?1:0); }
  pfx(PK_RING,tw.x,tw.y+22,0,0,0.55,big?48:38); }
function dustPuff(x,y,n,v){ for (let i=0;i<n;i++){ const a=Math.random()*6.283, s1=(v||30)*(0.5+Math.random()*0.7);
  pfx(PK_DUST,x+Math.cos(a)*6,y+Math.sin(a)*4,Math.cos(a)*s1,Math.sin(a)*s1*0.5-10,0.5,4+Math.random()*3); } }
// a foe hit by a projectile, a stone, a charge or the hero flashes for a moment
const flashFoe=(f)=>{ f.flashT=0.1; };
function hitFlash(x,y,rx,ry,k){ ctx.save(); ctx.globalCompositeOperation='lighter'; ctx.globalAlpha=0.5*k; ctx.fillStyle='#fff0d8';
  ctx.beginPath(); ctx.ellipse(x,y,rx,ry,0,0,7); ctx.fill(); ctx.restore(); }
// lives lost at the gate: thud, shake, a red glow at the keep and a pulse on the lives counter
function gateHit(n){ SFX.gate(); shake(n>1?12:7,n>1?0.45:0.28); gateFlashT=0.45; pulseLives(); }
function pulseLives(){ const el=$life&&$life.parentElement; if (!el||!el.classList) return; el.classList.remove('hurt'); void el.offsetWidth; el.classList.add('hurt'); }
// banner over the board: the wave number at a wave start, a red one when the warlord arrives
let bannerFn=null, bannerTimer=0, bannerAt=-1e9;
function showBanner(fn,boss){ const el=$('banner'); if (!el) return; const now=performance.now();
  if (boss&&now-bannerAt<1300){ setTimeout(()=>{ if (S.running&&!S.over) showBanner(fn,boss); },1300-(now-bannerAt)); return; }
  bannerFn=fn; bannerAt=now; el.textContent=fn(); el.classList.toggle('boss',!!boss);
  const cr=cv.getBoundingClientRect(), sr=$stage.getBoundingClientRect(); el.style.top=Math.round(cr.top-sr.top+cr.height*0.3)+'px';
  el.classList.remove('hidden','show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(bannerTimer); bannerTimer=setTimeout(hideBanner,boss?2700:2000); }
function hideBanner(){ const el=$('banner'); if (el&&el.classList) el.classList.add('hidden'); bannerFn=null; clearTimeout(bannerTimer); }

// ---- service worker ----
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(()=>{});

// the wave can be called when nothing is spawning (the first wave waits for the player)
function canCall(){ return S.running&&!S.over&&!S.card&&S.waveIdx<WAVES.length&&S.spawners.length===0; }
let hudKey='';
function syncHud(){
  $gold.textContent=S.gold; $life.textContent=S.life;
  $wave.textContent=LV.endless?String(S.waveIdx):Math.min(S.waveIdx,WAVES.length)+'/'+WAVES.length;
  $waveBtn.disabled=!canCall();
  const pd=!(S.running&&!S.over); if ($pauseBtn.disabled!==pd) $pauseBtn.disabled=pd;
  const bonus=S.nextT>0?earlyReward(S.nextT):0;
  const key=curLang()+'|'+S.waveIdx+'|'+bonus;
  if (key!==hudKey){ hudKey=key;
    $waveBtn.innerHTML='';
    $waveBtn.append(S.waveIdx===0?t('start'):t('next'));
    if (bonus>0){ const b=document.createElement('span'); b.className='wb-bonus'; b.textContent='+'+bonus; $waveBtn.append(b); }
    $waveBtn.setAttribute('aria-label',(S.waveIdx===0?t('start'):t('next'))+(bonus>0?' (+'+bonus+' '+t('gold')+')':'')); }
  // countdown bar along the bottom of the button
  $waveBtn.style.setProperty('--cd', S.nextT>0 ? (S.nextT/LV.breakT).toFixed(3) : '0');
  const avKey=LV.id+'|'+TOWER_KEYS.map(towerAvail).join('');
  if (avKey!==pickKey){ pickKey=avKey; picks.forEach(p=>{ const av=towerAvail(p.dataset.tower); p.classList.toggle('hidden',!av); });
    if (!towerAvail(S.sel)) selectTower('archer');
    $('buildbar').dataset.n=String(picks.filter((p)=>!p.classList.contains('hidden')).length); fitPickNames(); }
  picks.forEach(p=>{ const c=costOf(p.dataset.tower), op=S.gold>=c?'1':'0.5'; if (p.style.opacity!==op) p.style.opacity=op;
    const b=p.querySelector('.t-cost b'); if (b && b.textContent!==String(c)) b.textContent=c; });
  syncAbilities();
  // an open tower menu follows the Gold (buttons) and a palisade's HP
  if (S.menu){ const m=S.menu, k=S.gold+'|'+m.level+'|'+(m.branch||'')+'|'+Math.ceil(m.hp||0)+'|'+m.broken+'|'+curLang(); if (k!==menuKey){ menuKey=k; renderMenu(); } }
  if (S.aim==='hero'&&S.hero){ const k='h'+S.hero.lvl+'|'+Math.ceil(S.hero.hp)+'|'+aimMsg; if (k!==heroAimKey){ heroAimKey=k; renderAim(); } }
}
let pickKey='', menuKey='', heroAimKey='';

// ---- tower helpers ----
// stats of a tower (level 0..2, or level 3 = its tier-4 branch tw.branch 'a'|'b'), with the upgrade-tree bonuses.
// Cached on the tower (tw.st) and refreshed by refreshTower() whenever it changes.
function towerStats(tw){ const d=TOWERS[tw.type], ty=tw.type, l=Math.min(tw.level,MAXLVL);
  const br=tw.branch&&BRANCHES[ty]?BRANCHES[ty][tw.branch]:null;
  const dm = ty==='archer'?bo('archerDmg'):ty==='catapult'?bo('catDmg'):ty==='frost'?bo('frostDmg'):ty==='oil'?bo('oilDmg'):0;
  const pick=(k,arr)=>br&&br[k]!=null?br[k]:(arr?arr[l]:0);
  const range=(br&&br.range!=null?br.range*TILE:d.range[l])*(ty==='archer'?1+bo('archerRange'):1);
  const st={ type:ty, kind:d.kind, range, dmg:Math.round(pick('dmg',d.dmg)*(1+dm)),
    rate:pick('rate',d.rate)*(ty==='archer'?1/(1+bo('archerRate')):1),
    splash:d.splash?(br&&br.splash!=null?br.splash*TILE:d.splash[l])*(1+bo('catSplash')):0,
    slow:br&&br.slow!=null?br.slow:(d.slow?d.slow[l]:0), slowT:(d.slowT||0)+(ty==='frost'?bo('frostSlowT'):0), proj:d.proj,
    pierce:(ty==='archer'?bo('archerPierce'):0)+(br&&br.pierce||0), multi:br&&br.multi||1, stun:br&&br.stun||0,
    burn:br&&br.burn||null, area:br&&br.area?br.area*TILE:0, lance:!!(br&&br.id==='lance'),
    pool:d.pool?(br&&br.pool!=null?br.pool*TILE:d.pool[l]):0, poolT:br&&br.poolT||d.poolT||0, tarSlow:br&&br.tarSlow||0, shred:br&&br.shred||0,
    haste:d.haste?pick('haste',d.haste)+bo('bellHaste'):0, aslow:d.aslow?pick('aslow',d.aslow):1, toll:br&&br.toll||null,
    hp:d.hp?Math.round(pick('hp',d.hp)*(1+bo('palHp'))):0, thorn:d.thorn?pick('thorn',d.thorn):0 };
  return st; }
function refreshTower(tw){ const old=tw.st; tw.st=towerStats(tw);
  if (tw.type==='palisade'){ const mx=tw.st.hp; if (!old) tw.hp=mx; else if (!tw.broken) tw.hp=Math.min(mx,tw.hp+(mx-old.hp)); tw.maxHp=mx; }
  recomputeAuras(); }
// bell aura: every tower inside a bell's range reloads faster (the strongest bell counts, they do not stack)
function recomputeAuras(){ if (!S) return; for (const tw of S.towers){ tw.haste=0;
  for (const b of S.towers) if (b.type==='bell' && b!==tw && b.st && Math.hypot(b.x-tw.x,b.y-tw.y)<=b.st.range) tw.haste=Math.max(tw.haste,b.st.haste); } }
function upCost(tw){ const d=TOWERS[tw.type]; return tw.level<MAXLVL?Math.round(d.up[tw.level+1]*costMul(tw.type)):0; }
const hasBranches=(tw)=>!!BRANCHES[tw.type]&&tw.level===MAXLVL&&!tw.branch;
const branchCost=(tw,b)=>Math.round(BRANCHES[tw.type][b].cost*costMul(tw.type));
// palisade repair: a share of its build value for the missing HP (cheaper with the upgrade tree)
function repairCost(tw){ if (tw.type!=='palisade'||!tw.st) return 0; const miss=1-Math.max(0,tw.hp)/tw.maxHp; if (miss<=0.001) return 0;
  return Math.max(5,Math.round(tw.spent*0.45*miss*(1-bo('palFix')))); }

// ---- input: towers stand on the level's fixed plots ----
function evtPos(e){ const r=cv.getBoundingClientRect();
  return { x:(e.clientX-r.left)*(W/r.width), y:(e.clientY-r.top)*(H/r.height), rect:r }; }
const SPOT_HIT=TILE*0.98; // tap radius around a plot centre (plots are >= 2 tiles apart, so taps never overlap)
function spotAt(x,y){ let best=null,bd=SPOT_HIT; for (const s of SPOTS){ const d=Math.hypot(s.x-x,s.y-y); if (d<=bd){ bd=d; best=s; } } return best; }
const spotAtCell=(c,r)=>SPOTS.find((s)=>s.c===c&&s.r===r)||null;
function buildable(c,r){ return !!spotAtCell(c,r)&&!S.towerAt[c+','+r]; }
// a road plot takes only the Palisade, a normal plot anything else
const fitsSpot=(spot,type)=>!!spot&&(!!spot.road===!!TOWERS[type].road);
// place a tower on a plot (used by taps and by the test hook); returns the tower or null
function build(spot,type){ type=type||S.sel; const cost=costOf(type);
  if (!spot||S.towerAt[spot.c+','+spot.r]||S.gold<cost||!fitsSpot(spot,type)||!towerAvail(type)) return null;
  S.gold-=cost;
  const tw={ c:spot.c,r:spot.r,x:spot.x,y:spot.y,type,level:0,spent:cost,cd:0,branch:null,haste:0,banner:0,
    spot, hp:0, maxHp:0, broken:false, hitT:0, tollCd:0 };
  S.towers.push(tw); S.towerAt[spot.c+','+spot.r]=tw; refreshTower(tw); popTower(tw); achEvent('build',type); return tw; }
function upgrade(tw){ if (!tw||tw.level>=MAXLVL) return false; const uc=upCost(tw); if (S.gold<uc) return false;
  S.gold-=uc; tw.level++; tw.spent+=uc; refreshTower(tw); sparkTower(tw,false); return true; }
// tier 4: buy branch 'a' or 'b' on a level-3 tower
function specialise(tw,b){ if (!tw||!hasBranches(tw)||(b!=='a'&&b!=='b')) return false; const c=branchCost(tw,b); if (S.gold<c) return false;
  S.gold-=c; tw.level=MAXLVL+1; tw.branch=b; tw.spent+=c; refreshTower(tw); sparkTower(tw,true); achEvent('spec'); return true; }
function repair(tw){ const c=repairCost(tw); if (!c||S.gold<c) return false; S.gold-=c; tw.hp=tw.maxHp; tw.broken=false; dustPuff(tw.x,tw.y+12,5,40); return true; }
function sell(tw){ if (!tw) return 0; const g=Math.floor(tw.spent*0.6); S.gold+=g; tw.sold=true; SFX.sell(); dustPuff(tw.x,tw.y+16,7,55);
  pfx(PK_GOLD,tw.x,tw.y-30,0,-34,1.0,0,g); delete S.towerAt[tw.c+','+tw.r];
  S.towers=S.towers.filter(x=>x!==tw); for (const f of S.foes) if (f.heldBy===tw) f.heldBy=null; recomputeAuras(); return g; }

cv.addEventListener('pointermove',(e)=>{ const p=evtPos(e); S.hover=spotAt(p.x,p.y); S.hoverPt=p; });
cv.addEventListener('pointerleave',()=>{ S.hover=null; S.hoverPt=null; });
// pending first tap of a two-step build, and the armed Sell button (both expire)
const PEND_MS=3500, SELL_ARM_MS=3000; let pendBuild=null, sellArm=null, menuOpenAt=0;
const pendSpot=()=>pendBuild&&performance.now()<=pendBuild.until&&pendBuild.sel===S.sel&&!S.towerAt[pendBuild.spot.c+','+pendBuild.spot.r]?pendBuild.spot:null;
cv.addEventListener('pointerdown',(e)=>{
  if (S.over||!S.running) return;
  const p=evtPos(e);
  const prevPend=pendBuild; pendBuild=null;
  // targeting mode: the tap casts the ability; a charge needs the road (the bar says so and stays open)
  if (S.aim==='hero'){ ac(); if (heroAt(p.x,p.y)){ cancelAim(); return; } if (moveHero(p.x,p.y)){ cancelAim(); say(S.hero.key,'move'); } else { aimMsg='heroNoRoad'; renderAim(); } return; }
  if (S.aim){ ac(); if (cast(S.aim,p.x,p.y)) cancelAim(); else if (S.aim==='charge'){ aimMsg='aimNoRoad'; renderAim(); } return; }
  const spot=spotAt(p.x,p.y);
  // the hero is picked when the tap is closer to him than to a plot centre
  if (heroAt(p.x,p.y) && (!spot||Math.hypot(S.hero.x-p.x,S.hero.y-12-p.y)<Math.hypot(spot.x-p.x,spot.y-p.y))){ closeMenu(); startAim('hero'); return; }
  const existing=spot&&S.towerAt[spot.c+','+spot.r];
  if (existing){ openMenu(existing); return; }
  closeMenu();
  if (!spot || (spot.road && !towerAvail('palisade'))){ flashHint(()=>t('hintNoBuild')); return; }
  if (!fitsSpot(spot,S.sel)){ flashHint(()=>t(spot.road?'hintRoadPlot':'hintPalisade'),3); return; }
  if (S.gold<costOf(S.sel)){ flashHint(()=>t('hintNoGold')); return; }
  // two-step build: the first tap shows the tower and its range on the plot, a second tap on the same plot builds
  const now=performance.now();
  if (!prevPend||prevPend.spot!==spot||prevPend.sel!==S.sel||now>prevPend.until){
    ac(); pendBuild={ spot, sel:S.sel, until:now+PEND_MS }; flashHint(()=>t('hintTapAgain'),PEND_MS/1000); return; }
  hintTimer=0; hintFn=null; defaultHint();
  ac(); build(spot,S.sel); SFX.build(); syncHud();
});
// flashHint takes a function that returns the text (so it can be re-rendered in another language)
// default hint: two sentences; the second one is hidden on short landscape screens to save height
function defaultHint(){ $hint.textContent=''; const a=document.createElement('span'), b=document.createElement('span');
  a.textContent=t('hintBuild'); b.className='hint2'; b.textContent=' '+t('hintBuild2'); $hint.append(a,b); }
let hintTimer=0, hintFn=null; function flashHint(fn,dur){ hintFn=fn; $hint.textContent=fn(); hintTimer=dur||2.2;
  // short messages also go to a toast when the hint line is hidden (short landscape with the ability row)
  if ((dur||2.2)<=3 && typeof getComputedStyle==='function' && getComputedStyle($hint).display==='none') showToast(fn(),dur||2.2); }
let toastT=0;
function showToast(text,dur){ const el=$('toast'); el.textContent=text; el.classList.remove('hidden');
  clearTimeout(toastT); toastT=setTimeout(()=>el.classList.add('hidden'),(dur||2.2)*1000); }

// tower menu: positioned in #stage coordinates (the menu's offset parent), just above the tower;
// flips below it near the top edge and is clamped inside the stage.
function openMenu(tw){ S.menu=tw; sellArm=null; menuOpenAt=performance.now(); renderMenu(); $menu.classList.remove('hidden'); positionMenu(); }
function positionMenu(){ const tw=S.menu; if(!tw) return;
  const cr=cv.getBoundingClientRect(), sr=$stage.getBoundingClientRect(), k=cr.height/H;
  const sx=cr.left-sr.left+tw.x*(cr.width/W), sy=cr.top-sr.top+tw.y*k;
  const mw=$menu.offsetWidth, mh=$menu.offsetHeight, pad=4, sw=$stage.clientWidth, shh=$stage.clientHeight;
  const sc=getComputedStyle($stage), pt=pad+(parseFloat(sc.paddingTop)||0), pb=pad+(parseFloat(sc.paddingBottom)||0), pl=pad+(parseFloat(sc.paddingLeft)||0);
  const above=sy-Math.max(14,50*k)-mh, below=sy+Math.max(14,36*k);
  let top=above>=pt?above:(below+mh<=shh-pb?below:above);
  top=Math.max(pt,Math.min(shh-mh-pb,top));
  const left=Math.max(pl,Math.min(sw-mw-pad,sx-mw/2));
  $menu.style.left=Math.round(left)+'px'; $menu.style.top=Math.round(top)+'px'; }
function closeMenu(){ S.menu=null; $menu.classList.add('hidden'); }
const r1=(x)=>{ const v=String(Math.round(x*10)/10); return curLang()==='hu'?v.replace('.',','):v; };
// one stats line for a tower (menu) or a branch preview
function statLine(st){ const T=st.type, a=[];
  if (T==='bell'){ a.push(t('s_haste')+' +'+Math.round(st.haste*100)+'%', t('s_slow')+' '+Math.round((1-st.aslow)*100)+'%', t('s_range')+' '+r1(st.range/TILE)); return a.join(' \u00b7 '); }
  if (T==='palisade'){ a.push(t('st_hp')+' '+st.hp, t('s_thorn')+' '+st.thorn+'/'+secU()); return a.join(' \u00b7 '); }
  a.push(t('s_dmg')+' '+st.dmg+(T==='oil'?'/'+secU():'')+(st.multi>1?' \u00d7'+st.multi:'')+' ('+t(DMG_KIND[st.kind]==='magic'?'s_magic':'s_phys')+')');
  a.push(t('s_range')+' '+r1(st.range/TILE));
  if (st.splash) a.push(t('s_splash')); if (st.slow||st.tarSlow) a.push(t('s_slow')); if (st.stun) a.push(t('s_stun'));
  if (st.burn) a.push(t('s_burn')); if (st.pierce>=0.3) a.push(t('s_pierce'));
  return a.join(' \u00b7 '); }
const brName=(ty,b)=>t('br4_'+BRANCHES[ty][b].id);
function renderMenu(){ const tw=S.menu; if(!tw) return; const st=tw.st||towerStats(tw);
  $tmTitle.textContent=(tw.branch?brName(tw.type,tw.branch):towerName(tw.type))+'  '+t('lv')+' '+(tw.level+1);
  let s=statLine(st);
  if (tw.type==='palisade') s=t('st_hp')+' '+Math.max(0,Math.ceil(tw.hp))+'/'+tw.maxHp+' \u00b7 '+t('s_thorn')+' '+st.thorn+'/'+secU()+(tw.broken?' \u00b7 '+t('broken'):'');
  $tmStats.textContent=s;
  const br=hasBranches(tw), $br=$('tmBr');
  $br.classList.toggle('hidden',!br); $tmUp.classList.toggle('hidden',br);
  if (br){ ['a','b'].forEach((b)=>{ const el=$(b==='a'?'tmBrA':'tmBrB'), c=branchCost(tw,b), bs=towerStats({ type:tw.type, level:MAXLVL+1, branch:b });
      el.querySelector('.bn').textContent=brName(tw.type,b); el.querySelector('.bc').textContent='\u25cf '+c;
      el.querySelector('.bd').textContent=t('br4d_'+BRANCHES[tw.type][b].id);
      el.disabled=S.gold<c; el.setAttribute('aria-label',brName(tw.type,b)+', '+c+' '+t('gold')+': '+t('br4d_'+BRANCHES[tw.type][b].id)+' ('+statLine(bs)+')'); }); }
  else if (tw.level<MAXLVL){ const uc=upCost(tw); $tmUp.textContent=t('upgrade')+' \u25cf '+uc; $tmUp.disabled=S.gold<uc; }
  else { $tmUp.textContent=t('max'); $tmUp.disabled=true; }
  const rc=repairCost(tw), $fix=$('tmFix'); $fix.classList.toggle('hidden',tw.type!=='palisade');
  if (tw.type==='palisade'){ $fix.textContent=t('repair')+(rc?' \u25cf '+rc:''); $fix.disabled=!rc||S.gold<rc; }
  const armed=sellArm&&sellArm.tw===tw&&performance.now()<=sellArm.until;
  $tmSell.textContent=(armed?t('sellSure'):t('sell'))+' \u25cf '+Math.floor(tw.spent*0.6); $tmSell.classList.toggle('armed',!!armed);
}
$tmUp.addEventListener('click',()=>{ if (performance.now()-menuOpenAt<300) return; if (upgrade(S.menu)){ SFX.up(); renderMenu(); positionMenu(); syncHud(); } });
$('tmBrA').addEventListener('click',()=>{ if (specialise(S.menu,'a')){ SFX.branch(); renderMenu(); positionMenu(); syncHud(); } });
$('tmBrB').addEventListener('click',()=>{ if (specialise(S.menu,'b')){ SFX.branch(); renderMenu(); positionMenu(); syncHud(); } });
$('tmFix').addEventListener('click',()=>{ if (repair(S.menu)){ SFX.build(); renderMenu(); syncHud(); } });
// Sell needs two taps: the first arms it (red, "Sure?"), the second within a few seconds sells.
// Taps in the first moment after the menu opens are ignored (a tap landing where the menu just appeared).
$tmSell.addEventListener('click',()=>{ const tw=S.menu; if(!tw||performance.now()-menuOpenAt<300) return;
  const now=performance.now();
  if (!sellArm||sellArm.tw!==tw||now>sellArm.until){ sellArm={ tw, until:now+SELL_ARM_MS }; renderMenu(); positionMenu();
    setTimeout(()=>{ if (sellArm&&sellArm.tw===tw&&performance.now()>sellArm.until){ sellArm=null; if (S.menu===tw) renderMenu(); } },SELL_ARM_MS+50); return; }
  sellArm=null; sell(tw); closeMenu(); syncHud(); });
document.addEventListener('pointerdown',(e)=>{ if(S.menu && !$menu.contains(e.target) && e.target!==cv) closeMenu(); });

$waveBtn.addEventListener('click',()=>callWave());
// player call: pays the early bonus if the countdown was running, then starts (or shows the intro card)
function callWave(){ if(!canCall()) return 0;
  let bonus=0; if (S.nextT>0){ bonus=goldIn(earlyReward(S.nextT)); S.gold+=bonus;
    for (const k of AB_KEYS) S.ab[k].cd=Math.max(0,S.ab[k].cd-S.nextT);
    if (bonus>0){ const e=ENTRIES[0]; S.fx.push({kind:'txt',x:Math.min(W-60,e.x+70),y:Math.max(50,e.y-44),text:'+'+bonus,t:0,max:1.4}); } }
  S.nextT=-1; beginWave(); return bonus; }
// kept for the test hook / old callers
function startWave(){ return callWave(); }
function beginWave(){ const w=WAVES[S.waveIdx]; if(!w) return;
  const intro=(w.intros||[]).find((type)=>!seenCard(type));
  if (intro){ openCard(intro); return; }
  launchWave(); }
function launchWave(){ const w=WAVES[S.waveIdx];
  // per-level challenge knobs (levels.js): hardHp replaces HARD_HP, oneHp scales One Life; both default to the global rule
  const modeHp=MODE==='hard'?(LV.hardHp||HARD_HP):MODE==='one'?(LV.oneHp||1):1;
  if (w.parts) for (const pt of w.parts) S.spawners.push({ queue:pt.queue, qIdx:0, timer:pt.delay, interval:pt.interval, hp:pt.hp*(LV.hp||1)*modeHp });
  else for (const lane of w.lanes) S.spawners.push({ queue:lane, qIdx:0, timer:0, interval:w.interval, hp:(w.hp||1)*(LV.hp||1)*modeHp });
  S.waveIdx++; S.nextT=-1; S.waveActive=true; if (LV.endless) achEvent('endless',S.waveIdx);
  if (LV.endless) while (WAVES.length-S.waveIdx<2){ const nw=endlessWave(WAVES.length);
    nw.intros=[...new Set(nw.lanes.flat().map((q)=>q.type))].filter((ty)=>CARD_FOES.includes(ty)); WAVES.push(nw); }
  syncHud();
  const n=S.waveIdx, m=WAVES.length; SFX.horn();
  showBanner(()=>MODE==='siege'?t('m_siege'):LV.endless?t('waveBannerE').replace('{n}',n):t('waveBanner').replace('{n}',n).replace('{m}',m)); }
// ---- endless mode: unlock and the best wave reached ----
const endlessOpen=()=>starsOf(ENDLESS_UNLOCK)>0;
function endlessBest(){ try{ return +(JSON.parse(localStorage.getItem('ih_endless')||'{}').best)||0; }catch(e){ return 0; } }
function recordEndless(n){ const b=endlessBest(); if (n<=b) return false;
  try{ localStorage.setItem('ih_endless',JSON.stringify({ best:n })); }catch(e){} return true; }

// ---- intro cards: shown once per foe type (remembered in localStorage), pause the game ----
function seenList(){ try{ return JSON.parse(localStorage.getItem('ih_seen')||'[]'); }catch(e){ return []; } }
function seenCard(type){ return seenList().includes(type); }
function openCard(type){ S.card=type; closeMenu(); renderCard(); $card.classList.remove('hidden'); syncHud();
  setTimeout(()=>{ try{ $cardBtn.focus({preventScroll:true}); }catch(e){} },0); }
function abText(k,key){ const st=abStats(k);
  return t(key+'_'+k).replace('{d}',st.dmg).replace('{s}',String(Math.round(st.stun*10)/10).replace('.',curLang()==='hu'?',':'.'))
    .replace('{v}',Math.round((st.vuln||0)*100)).replace('{t}',st.vulnT!=null?st.vulnT:r1(st.t))
    .replace('{p}',k==='banner'?Math.round(st.dmg*100):'').replace('{w}',Math.round((1-(st.slow||1))*100)); }
function renderCard(){ const type=S.card; if(!type) return;
  if (type.startsWith('tw:')){ const ty=type.slice(3);
    $('cardKicker').textContent=t('newTower'); $('cardName').textContent=t('tw_'+ty);
    $('cardText').textContent=t('td_'+ty); $('cardCounter').textContent=t('tc_'+ty);
    $('cardTags').textContent=t('st_cost')+' '+costOf(ty)+' \u00b7 '+statLine(towerStats({ type:ty, level:0 }));
    $cardBtn.textContent=t('gotIt'); $card.setAttribute('aria-label',t('tw_'+ty));
    const c=$('cardPic'), g=c.getContext('2d'), k=c.width/64; g.setTransform(1,0,0,1,0,0); g.clearRect(0,0,c.width,c.height); g.setTransform(k,0,0,k,0,0);
    const save=ctx; ctx=g; try{ drawTower(32,30,0.8,false,ty,0); } finally { ctx=save; } return; }
  if (type==='hero'){ const hs=heroStats(1);
    $('cardKicker').textContent=t('newHero'); $('cardName').textContent=ht('hero_name');
    const ab=HEROES[heroKey()].ab; $('cardText').textContent=ht('hero_desc'); $('cardCounter').textContent=ht('hero_use');
    $('cardTags').textContent=t('st_hp')+' '+hs.hp+' \u00b7 '+t('st_dmg')+' '+hs.dmg+' \u00b7 '+t('ab_'+ab)+': '+abText(ab,'abd');
    $cardBtn.textContent=t('gotIt'); $card.setAttribute('aria-label',ht('hero_name'));
    drawHeroPic($('cardPic'),heroKey()); return; }
  if (type.startsWith('ab:')){ const k=type.slice(3), st=abStats(k);
    $('cardKicker').textContent=t('newAbility'); $('cardName').textContent=t('ab_'+k);
    $('cardText').textContent=abText(k,'abd'); $('cardCounter').textContent=t('abUse');
    $('cardTags').textContent=t('cooldown')+' '+Math.round(st.cd)+' '+(curLang()==='hu'?'mp':'s')+(k==='charge'?' \u00b7 '+t('s_phys'):'');
    $cardBtn.textContent=t('gotIt'); $card.setAttribute('aria-label',t('ab_'+k)); drawAbilityPic($('cardPic'),k); return; }
  const d=FOES[type];
  $('cardKicker').textContent=t('newFoe');
  $('cardName').textContent=t('fo_'+type);
  $('cardText').textContent=t('cd_'+type);
  $('cardCounter').textContent=t('cc_'+type);
  const tags=[]; if (d.armor>0) tags.push(t('armor')+' '+Math.round(d.armor*100)+'%');
  if (d.mr>0) tags.push(t('mresist')+' '+Math.round(d.mr*100)+'%');
  if (d.fly) tags.push(t('flying')); if (d.heal) tags.push(t('healing'));
  if (d.lives>1) tags.push(t('livesCost').replace('{n}',d.lives)); if (d.boss) tags.push(t('bossTag'));
  if (d.shield) tags.push(t('st_shield')+' '+d.shield);
  if (d.chill) tags.push(t('st_chill')+' \u2212'+Math.round((1-d.chill.mul)*100)+'%'); if (d.fire) tags.push(t('st_fire')+' \u00d7'+d.fire.mul);
  if (d.rise) tags.push(t('st_rise')+' '+Math.round(d.rise.pct*100)+'%'); if (d.summon) tags.push(t('st_summon'));
  $('cardTags').textContent=tags.join(' \u00b7 ');
  $cardBtn.textContent=t('gotIt'); $card.setAttribute('aria-label',t('fo_'+type));
  drawPortrait($('cardPic'),type); }
function closeCard(){ const type=S.card; if(!type) return;
  const intro=introKeyOf(type);
  if (intro){ PROG.abil[intro]=1; if (intro==='hero'){ PROG.abil['hero_'+heroKey()]=1; PROG.abil[HEROES[heroKey()].ab]=1; } saveProg(); S.card=null; $card.classList.add('hidden');
    if (intro==='hero'&&!S.hero) S.hero=makeHero();
    const nx=nextAbilityCard(); if (nx) openCard(nx); else syncHud(); return; }
  const l=seenList(); for (const x of [type].concat(CARD_ALSO[type]||[])) if(!l.includes(x)) l.push(x);
  try{ localStorage.setItem('ih_seen',JSON.stringify(l)); }catch(e){}
  S.card=null; $card.classList.add('hidden'); beginWave(); }
// intro cards at a level start (abilities, the hero, new towers): card id -> PROG.abil key
function introKeyOf(card){ if (card.startsWith('ab:')) return card.slice(3); if (card==='hero') return 'hero';
  if (card.startsWith('tw:')) return 'tw_'+card.slice(3); return null; }
$cardBtn.addEventListener('click',closeCard);
function drawPortrait(c,type){ const k=c.width/64, g=c.getContext('2d'); const d=FOES[type];
  g.setTransform(1,0,0,1,0,0); g.clearRect(0,0,c.width,c.height); g.setTransform(k,0,0,k,0,0);
  const f={ type, x:32, y:d.fly?(ART.flyer?62:44):36, r:Math.min(d.r,17), color:d.color, edge:d.edge, hp:1, maxHp:1,
    armor:0, mr:0, wob:0, face:1, slowT:0, fly:d.fly, noBar:true, sw:d.sw||3 };
  const save=ctx; ctx=g; try{ drawFoe(f); } finally { ctx=save; } }

// ---- spawning & update ----
// hpMul: per-wave toughness (wave hp x level hp), so later waves are not just longer.
// Bats on a flyDirect level take the straight line from their entrance to the gate.
// The warlord's HP is also scaled by the level's boss strength (the region finales send a weaker form).
// the boss bar follows the next living warlord when one falls (the last level sends two)
const nextBoss=()=>S.foes.find((f)=>f.boss&&f.hp>0&&!f.gone&&f!==S.boss)||null;
function spawnFoe(type,hpMul,pathIdx,at){ const d=FOES[type], weak=!!d.boss&&(LV.boss||1)<1;
  const hp=Math.round(d.hp*(hpMul||1)*(d.boss?(LV.boss||1):1));
  const pi=Math.min(pathIdx||0,PATHS.length-1);
  const path=(d.fly&&LV.flyDirect)?FLYPATHS[pi]:PATHS[pi];
  markMet(type);
  const f={ type, path, x:path[0].x, y:path[0].y, seg:0, hp, maxHp:hp, hpMul:hpMul||1, speed:d.speed,
    reward:goldIn(d.reward), r:d.r, color:d.color, edge:d.edge, armor:d.armor||0, mr:d.mr||0, fly:!!d.fly,
    heal:d.heal||null, healCd:d.heal?d.heal.every*0.6:0, ward:d.ward||null, wardCd:d.ward?d.ward.every*0.5:0, wardT:0,
    cry:d.cry||null, cryCd:d.cry?d.cry.every*0.6:0, weak, hasteT:0, haste:0, hv:d.heavy||1, lives:d.lives||1, atk:d.atk||0,
    shield:d.shield?Math.round(d.shield*(hpMul||1)):0, maxShield:d.shield?Math.round(d.shield*(hpMul||1)):0,
    chill:d.chill||null, fireMul:d.fire?d.fire.mul:0, douse:d.fire?d.fire.douse:0, douseT:0,
    rise:d.rise||null, riseT:0, summon:d.summon||null, sumCd:d.summon?d.summon.every*0.5:0,
    boss:!!d.boss, heldBy:null, auraSlow:1, tarT:0, tarMul:1, shred:0, sw:d.sw||3,
    slowT:0, slowMul:1, stunT:0, vulnT:0, vuln:0, healT:0, wob:Math.random()*6, face:1 };
  if (at){ f.path=at.path; f.seg=at.seg; f.x=at.x; f.y=at.y; }
  S.foes.push(f); if (!at) bigFoe(type,'in');
  if (f.boss){ S.boss=f; if (!at){ SFX.boss(); setTimeout(()=>say(type,'arrive'),600); shake(9,0.55); showBanner(()=>t(weak?'bossBannerWeak':type==='jarl'?'bossBannerJarl':type==='nightking'?'bossBannerNK':'bossBanner'),true); } }
  return f; }
// Gold income (bounties, early-call bonus) after the hard-mode cut
function goldIn(g){ return g; } // hard mode cuts the starting Gold only (see startGold)
// the point projectiles aim at / hit (flyers are above their path position)
const aimY=(f)=>f.fly?f.y-FLY_ALT:f.y;
// distance a foe still has to walk to the gate (towers shoot the one closest to it)
const leftOf=(f)=>{ const n=f.path[f.seg+1]; return n?f.path.rem[f.seg+1]+Math.hypot(n.x-f.x,n.y-f.y):0; };
// all damage goes through here: armor (scaled by armorMul) cuts physical, magic resist cuts magic; a cultist's
// ward cuts magic further, tar makes physical hits worse. Returns the damage really dealt.
function hurt(f,dmg,kind,armorMul){ if (f.hp<=0||f.gone) return 0;
  const magic=kind==='magic', red=magic?f.mr:f.armor*(armorMul==null?1:armorMul);
  let k=(1-red)*(f.vulnT>0?1+f.vuln:1);
  // a shieldbearer's shield soaks up physical hits first (armor does not apply to the shield itself)
  if (!magic&&f.shield>0){ const m=(f.vulnT>0?1+f.vuln:1)*(f.tarT>0?1+f.shred:1), raw=dmg*m, ab=Math.min(f.shield,raw);
    f.shield-=ab; if (f.shield<=0.01){ f.shield=0; shieldBreak(f); } if (raw-ab<=0) return 0; dmg=(raw-ab)/m; }
  if (magic&&f.wardT>0) k*=f.wardMul; else if (!magic&&f.tarT>0) k*=1+f.shred;
  const v=dmg*k, dealt=Math.min(f.hp,v); f.hp-=v;
  if (f.hp<=0){ S.gold+=f.reward; SFX.kill(); bigFoe(f.type,'out'); if (f.boss&&(!f.rise||laidToRest(f))) say(f.type,'death'); goldFloat(f.reward,f.x,f.y-(f.fly?FLY_ALT:0)-f.r*1.6); dustPuff(f.x,f.fly?f.y-FLY_ALT:f.y,3,26);
    if (FOES[f.type].spawn) S.spawnQ.push(f);
    if (f.rise){ if (laidToRest(f)){ S.fx.push({ kind:'rest', x:f.x, y:f.y, t:0, max:0.9, r:f.r*1.6 }); if (f.boss) achEvent('boss',f.type); } else S.riseQ.push(f); }
    else if (f.boss) achEvent('boss',f.type); }
  return dealt; }
// a revenant (or the Night King) stays down if it falls inside a Bell Tower's ring or while the Bell Toll marks it
function laidToRest(f){ if (f.vulnT>0) return true;
  for (const tw of S.towers) if (tw.type==='bell'&&Math.hypot(tw.x-f.x,tw.y-f.y)<=tw.st.range) return true; return false; }
// it gets up where it fell, stunned while it rises, with pct of its max HP; it does not rise a second time
function riseAgain(f){ const r=spawnFoe(f.type,f.hpMul,0,f), d=FOES[f.type].rise; r.hp=r.maxHp=Math.max(1,Math.round(f.maxHp*d.pct));
  r.rise=null; r.riseT=d.t; r.stunT=d.t; r.face=f.face; r.wob=f.wob; r.heldBy=null;
  if (r.summon) r.sumCd=d.t+1.5; if (r.boss) S.boss=r;
  S.fx.push({ kind:'raise', x:f.x, y:f.y, t:0, max:0.9, r:f.r*1.5 }); SFX.cry(); }
function shieldBreak(f){ S.fx.push({ kind:'shatter', x:f.x, y:f.y-f.r*0.6, t:0, max:0.55, r:f.r*1.4 }); SFX.boom(); }
// a plague-bearer's rats (or a sand golem's sandlings): they spill out where it fell, spread a little back along its road
function releaseRats(f){ const sp=FOES[f.type].spawn, n=sp.min+(S.ratSeq++%(sp.max-sp.min+1));
  for (let i=0;i<n;i++){ const r=spawnFoe(sp.type,f.hpMul,0,f); pushBack(r,i*9); r.x+=((i%3)-1)*5; r.wob=i; }
  S.fx.push({ kind:f.type==='golem'?'sand':'rats', x:f.x, y:f.y, t:0, max:0.5, r:f.type==='golem'?34:24 }); }
const keepFoe=(f)=>f.hp>0&&!f.gone, keepShot=(p)=>!p.dead, keepFx=(e)=>e.t<e.max, keepPool=(p)=>p.t<p.max;
// in-place filter (no new arrays every frame)
function compact(a,keep){ let j=0; for (let i=0;i<a.length;i++){ const x=a[i]; if (keep(x)) a[j++]=x; } a.length=j; }
// slow / stun that respect a heavy foe's resistance
const slowOf=(f,mul)=>1-(1-mul)*f.hv;
function stunFoe(f,s){ f.stunT=Math.max(f.stunT,s*f.hv); }

function update(dt){
  if (!S.running||S.over||S.paused) return;
  // under an info card the battle is paused, only the floating texts / effects finish
  if (S.card){ for (const e of S.fx) e.t+=dt; compact(S.fx,keepFx); return; }
  S.t+=dt; for (const k of AB_KEYS) if (S.ab[k].cd>0) S.ab[k].cd=Math.max(0,S.ab[k].cd-dt);
  if (hintTimer>0){ hintTimer-=dt; if(hintTimer<=0){ hintTimer=0; hintFn=null; defaultHint(); } }

  for (const sp of S.spawners){ sp.timer-=dt;
    if (sp.timer<=0 && sp.qIdx<sp.queue.length){ const s=sp.queue[sp.qIdx++]; spawnFoe(s.type,sp.hp,s.path); sp.timer=sp.interval; } }
  if (S.spawners.length) compact(S.spawners,(sp)=>sp.qIdx<sp.queue.length);
  // countdown to the next wave starts as soon as the current one has finished spawning
  if (S.waveIdx>0 && S.waveIdx<WAVES.length && S.spawners.length===0){
    if (S.nextT<0) S.nextT=LV.breakT;
    else { S.nextT-=dt; if (S.nextT<=0){ S.nextT=-1; beginWave(); if (S.card) { syncHud(); return; } } } }

  // bell towers: slowing aura on the foes, the Alarm-bell branch also stuns the ground foes in range
  for (const f of S.foes) f.auraSlow=1;
  for (const tw of S.towers){ if (tw.bannerT>0) tw.bannerT-=dt; if (tw.hitT>0) tw.hitT-=dt; if (tw.popT>0) tw.popT-=dt; if (tw.type!=='bell') continue; const st=tw.st;
    for (const f of S.foes) if (f.hp>0&&Math.hypot(f.x-tw.x,f.y-tw.y)<=st.range) f.auraSlow=Math.min(f.auraSlow,slowOf(f,st.aslow));
    if (st.toll){ tw.tollCd-=dt; if (tw.tollCd<=0){ let any=false;
      for (const f of S.foes) if (!f.fly&&f.hp>0&&Math.hypot(f.x-tw.x,f.y-tw.y)<=st.range){ stunFoe(f,st.toll.stun); any=true; }
      if (any){ tw.tollCd=st.toll.every; S.fx.push({ kind:'toll', x:tw.x, y:tw.y, r:st.range, t:0, max:0.8 }); SFX.toll(); } else tw.tollCd=0.5; } } }

  for (const f of S.foes){
    if (f.hp<=0) continue;
    if (f.slowT>0) f.slowT-=dt;
    if (f.vulnT>0) f.vulnT-=dt;
    if (f.wardT>0) f.wardT-=dt;
    if (f.hasteT>0) f.hasteT-=dt;
    if (f.tarT>0) f.tarT-=dt;
    if (f.douseT>0) f.douseT-=dt;
    if (f.riseT>0) f.riseT-=dt;
    f.wob+=dt*(f.fly?14:10)*(f.stunT>0?0.15:1);
    if (f.healT>0) f.healT-=dt;
    if (f.flashT>0) f.flashT-=dt;
    if (f.stunT>0){ f.stunT-=dt; continue; } // stunned: no walking, no healing, no attacking
    // the Night King raises revenants around him (they do not rise again)
    if (f.summon){ f.sumCd-=dt; if (f.sumCd<=0){ const m=f.summon; f.sumCd=m.every;
      for (let i=0;i<m.n;i++){ const r=spawnFoe(m.type,f.hpMul,0,f); r.rise=null; r.riseT=1; r.stunT=1; pushBack(r,18+i*16); r.x+=(i%2?1:-1)*6; r.wob=i*2; }
      S.fx.push({ kind:'raise', x:f.x, y:f.y, t:0, max:0.9, r:f.r*2 }); } }
    // auras of the support foes (they work while the foe is held, too)
    if (f.heal){ f.healCd-=dt; if (f.healCd<=0){ const h=f.heal; f.healCd=h.every; let any=false;
      for (const o of S.foes){ if (o===f||o.hp<=0||o.gone||o.hp>=o.maxHp) continue;
        if (Math.hypot(o.x-f.x,o.y-f.y)<=h.rad){ o.hp=Math.min(o.maxHp,o.hp+h.amt+o.maxHp*h.pct); o.healT=0.5; any=true; } }
      S.fx.push({kind:'heal',x:f.x,y:f.y,t:0,max:0.6,r:h.rad,strong:any}); } }
    if (f.ward){ f.wardCd-=dt; if (f.wardCd<=0){ const w=f.ward; f.wardCd=w.every;
      for (const o of S.foes) if (o.hp>0&&!o.gone&&Math.hypot(o.x-f.x,o.y-f.y)<=w.rad){ o.wardT=w.t; o.wardMul=w.mul; }
      S.fx.push({kind:'ward',x:f.x,y:f.y,t:0,max:0.7,r:w.rad}); } }
    if (f.cry){ f.cryCd-=dt; if (f.cryCd<=0){ const c=f.cry, k=f.weak?0.6:1; f.cryCd=c.every*(f.weak?1.25:1);
      for (const o of S.foes) if (o!==f&&o.hp>0&&!o.gone&&Math.hypot(o.x-f.x,o.y-f.y)<=c.rad){ o.hasteT=c.t; o.haste=c.haste*k; }
      S.fx.push({kind:'cry',x:f.x,y:f.y-20,t:0,max:0.9,r:c.rad}); SFX.cry(); shake(f.weak?3:5,0.3); } }
    // held by a palisade or by the hero: no walking, it attacks its blocker (the stakes bite back)
    const b=f.heldBy;
    if (b){ if (b===S.hero){ if (b.deadT>0||b.target!==f) f.heldBy=null;
        else { b.hp-=f.atk*dt; b.lastHit=S.t; if (b.hp<=0) heroDie(); continue; } }
      else if (b.broken||b.sold) f.heldBy=null;
      else { b.hp-=f.atk*dt; b.hitT=0.15; hurt(f,b.st.thorn*dt,'phys',0.5);
        if (b.hp<=0){ b.hp=0; b.broken=true; S.fx.push({ kind:'hit', x:b.x, y:b.y-10, t:0, max:0.4 }); SFX.boom(); }
        if (S.menu===b) menuKey=''; continue; } }
    let spd=f.speed*(f.slowT>0?f.slowMul:1)*f.auraSlow*(f.tarT>0?f.tarMul:1)*(f.hasteT>0?1+f.haste:1);
    const P=f.path, tgt=P[f.seg+1];
    if (!tgt){ f.reached=true; continue; }
    let step=spd*dt;
    // palisades on this foe's road: it walks up to the stakes and stops there
    if (!f.fly) for (const tw of S.towers){ if (tw.type!=='palisade'||tw.broken) continue;
      for (const bl of tw.spot.blocks){ if (bl.path!==P) continue;
        const arcF=P.rem[0]-leftOf(f), stop=bl.arc-(f.r+12);
        if (arcF<bl.arc-4 && arcF+step>=stop){ step=Math.max(0,stop-arcF); f.heldBy=tw; } } }
    const dx=tgt.x-f.x,dy=tgt.y-f.y,d=Math.hypot(dx,dy);
    if (Math.abs(dx)>0.5) f.face=dx<0?-1:1;
    if (d<=step){ f.x=tgt.x; f.y=tgt.y; f.seg++; if (!P[f.seg+1]) f.reached=true; } else if (step>0){ f.x+=dx/d*step; f.y+=dy/d*step; }
  }
  updateCharges(dt);
  for (const f of S.foes){ if (f.reached&&!f.gone){ f.gone=true; S.leaked=true; if (f===S.boss) S.boss=nextBoss(); S.life=Math.max(0,S.life-f.lives); gateHit(f.lives); if(S.life<=0) end(false); } }
  if (S.over) return;
  updateHero(dt); updateStorms(dt);
  // frost wraiths / the Ice Jarl: the towers around them reload slower (fire puts the chill out for a while)
  for (const tw of S.towers) tw.chill=1;
  for (const f of S.foes){ if (!f.chill||f.hp<=0||f.gone||f.douseT>0) continue; const c=f.chill;
    for (const tw of S.towers) if (tw.chill>c.mul&&Math.hypot(tw.x-f.x,tw.y-f.y)<=c.rad) tw.chill=c.mul; }

  for (const tw of S.towers){ const st=tw.st; if (st.kind==='aura'||st.kind==='wall') continue;
    tw.cd-=dt*tw.chill; if (tw.cd>0) continue;
    const ground=st.kind==='stone'||st.kind==='oil';
    // targets: the foe(s) closest to the gate in range (the volley branch shoots up to st.multi of them)
    let b1=null,l1=1e9,b2=null,l2=1e9,b3=null,l3=1e9;
    for (const f of S.foes){ if (f.hp<=0||f.gone||f.reached) continue;
      if (f.fly && ground) continue; // catapults and oil cannot hit flyers
      if (Math.hypot(f.x-tw.x,f.y-tw.y)>st.range) continue; const l=leftOf(f);
      if (l<l1){ b3=b2; l3=l2; b2=b1; l2=l1; b1=f; l1=l; } else if (st.multi>1&&l<l2){ b3=b2; l3=l2; b2=f; l2=l; } else if (st.multi>2&&l<l3){ b3=f; l3=l; } }
    if (!b1) continue;
    tw.cd=st.rate/(1+tw.haste); if (st.kind==='arrow') SFX.arrow(); else if (st.kind==='frost') SFX.frost(); const dmg=st.dmg*(tw.bannerT>0?1+ABILITIES.banner.dmg:1);
    if (st.kind==='stone'||st.kind==='oil'){ S.shots.push({kind:st.kind,x:tw.x,y:tw.y-14,sx:tw.x,sy:tw.y-14,tx:b1.x,ty:b1.y,
        t0:0,dur:Math.hypot(b1.x-tw.x,b1.y-tw.y)/st.proj+0.15,dmg,splash:st.splash,ang:0,st,stun:st.stun,src:tw}); continue; }
    for (const tg of [b1,b2,b3]){ if (!tg) break;
      S.shots.push({kind:st.kind,x:tw.x,y:tw.y-14,target:tg,dmg,speed:st.proj,slow:st.slow,slowT:st.slowT,ang:0,
        armorMul:1-Math.min(1,st.pierce),area:st.area,lance:st.lance}); if (st.multi<2) break; }
  }

  for (const p of S.shots){ if (p.dead) continue;
    if (p.kind==='stone'||p.kind==='oil'){ p.t0+=dt; const k=Math.min(1,p.t0/p.dur);
      p.x=p.sx+(p.tx-p.sx)*k; p.y=p.sy+(p.ty-p.sy)*k;
      if (k>=1){ p.dead=true;
        if (p.kind==='oil'){ const st=p.st; S.pools.push({ kind:st.tarSlow?'tar':'oil', x:p.tx, y:p.ty, r:st.pool, t:0, max:st.poolT,
            dps:p.dmg, armorMul:OIL_ARMOR_MUL, tarSlow:st.tarSlow, shred:st.shred }); SFX.splash(); }
        else { explode(p.tx,p.ty,p.splash,p.dmg,p.stun);
          const bn=p.st.burn; if (bn) S.pools.push({ kind:'fire', x:p.tx, y:p.ty, r:bn.r*TILE, t:0, max:bn.t, dps:bn.dps*(1+bo('catDmg')), armorMul:0.5, tarSlow:0, shred:0 }); } }
      continue; }
    const tg=p.target;
    if (!tg||tg.hp<=0||tg.gone){ p.dead=true; continue; }
    const dx=tg.x-p.x,dy=aimY(tg)-p.y,d=Math.hypot(dx,dy),step=p.speed*dt; p.ang=Math.atan2(dy,dx);
    if (d<=step+tg.r){ p.dead=true;
      if (p.hero){ heroHit(p,tg); continue; }
      if (p.kind==='frost'&&p.area){ // ice storm: the bolt bursts, every foe around takes the hit and is slowed
        for (const o of S.foes){ if (o.hp<=0||o.gone||Math.hypot(o.x-tg.x,o.y-tg.y)>p.area+o.r) continue;
          o.slowT=p.slowT; o.slowMul=slowOf(o,p.slow); hurt(o,p.dmg,'magic'); flashFoe(o); }
        S.fx.push({ kind:'ice', x:tg.x, y:aimY(tg), r:p.area, t:0, max:0.45 }); continue; }
      if (p.kind==='frost'){ tg.slowT=p.slowT; tg.slowMul=slowOf(tg,p.slow); }
      hurt(tg,p.dmg,DMG_KIND[p.kind],p.armorMul); flashFoe(tg);
    } else { p.x+=dx/d*step; p.y+=dy/d*step; } }

  // burning oil, tar and fire pots on the road: damage over time to the ground foes inside
  for (const pl of S.pools){ pl.t+=dt;
    for (const f of S.foes){ if (f.fly||f.hp<=0||f.gone) continue; if (Math.hypot(f.x-pl.x,f.y-pl.y)>pl.r+f.r*0.5) continue;
      if (pl.tarSlow){ f.tarT=0.25; f.tarMul=slowOf(f,pl.tarSlow); f.shred=pl.shred; }
      // fire (burning oil, pitch, fire pots; not the tar) burns a frost foe harder and puts its chill out
      let dps=pl.dps; if (f.douse&&pl.kind!=='tar'){ dps*=f.fireMul; if (f.douseT<=0) S.fx.push({ kind:'steam', x:f.x, y:f.y-f.r, t:0, max:0.7, r:f.r }); f.douseT=f.douse; }
      hurt(f,dps*dt,'phys',pl.armorMul); } }

  for (const e of S.fx){ e.t+=dt; } compact(S.fx,keepFx); pfxUpdate(dt);
  if (S.spawnQ.length){ for (const f of S.spawnQ) releaseRats(f); S.spawnQ.length=0; }
  if (S.riseQ.length){ for (const f of S.riseQ) riseAgain(f); S.riseQ.length=0; }
  if (S.boss&&S.boss.hp<=0) S.boss=nextBoss();
  compact(S.foes,keepFoe); compact(S.shots,keepShot); compact(S.pools,keepPool);

  S.waveActive = S.spawners.length>0 || S.foes.length>0;
  if (!S.over && S.waveIdx>=WAVES.length && !S.waveActive) end(true);
  syncHud();
}
function explode(x,y,radius,dmg,stun){ S.fx.push({x,y,t:0,max:0.35,r:radius}); SFX.boom(); dustPuff(x,y,stun?6:4,stun?60:40);
  for (const f of S.foes){ if (f.hp<=0||f.gone) continue;
    if (f.fly) continue; // the stone lands on the road
    if (Math.hypot(f.x-x,f.y-y)<=radius+f.r){ hurt(f,dmg,'phys',SPLASH_ARMOR_MUL); flashFoe(f); if (stun&&f.hp>0) stunFoe(f,stun); } } }

// ---- the hero ----
function heroStats(l,key){ const d=HEROES[key||heroKey()]; return { hp:Math.round((d.hp+d.hpLv*(l-1))*(1+bo('heroHp'))), dmg:Math.round((d.dmg+d.dmgLv*(l-1))*(1+bo('heroDmg'))) }; }
function makeHero(){ const p0=PATHS[0], q=pointAlong(p0,Math.max(0,p0.rem[0]-1.3*TILE));
  const h={ key:heroKey(), d:HEROES[heroKey()], x:q.x, y:q.y, rx:q.x, ry:q.y, home:{ x:q.x, y:q.y }, lvl:1, xp:0, hp:0, maxHp:0, dmg:0, cd:0, target:null,
    deadT:0, lastHit:-9, face:-1, moving:false, wob:0, swing:0, lvT:0 };
  const s=heroStats(1); h.maxHp=h.hp=s.hp; h.dmg=s.dmg; return h; }
function heroAt(x,y){ const h=S.hero; return !!h&&h.deadT<=0&&S.running&&!S.over&&Math.hypot(h.x-x,h.y-12-y)<=Math.max(HERO.tapR, 24*W/Math.max(1,cv.clientWidth)); } // at least ~48 css px wide on any screen
// rally: the hero rides to the road point nearest to the tap (the same reach as the charge)
function moveHero(x,y){ const h=S.hero; if (!h||h.deadT>0) return false; const n=nearestRoad(x,y); if (!n||n.d>ABILITIES.charge.tapR) return false;
  const q=pointAlong(PATHS[n.pi],n.a); h.rx=q.x; h.ry=q.y; releaseHeroTarget(h); h.moving=true;
  S.fx.push({ kind:'rally', x:q.x, y:q.y, t:0, max:0.8 }); return true; }
function releaseHeroTarget(h){ if (h.target&&h.target.heldBy===h) h.target.heldBy=null; h.target=null; }
function heroDie(){ const h=S.hero; releaseHeroTarget(h); h.hp=0; h.deadT=HERO.respawn; h.moving=false; say(h.key,'fall');
  S.fx.push({ kind:'hit', x:h.x, y:h.y-14, t:0, max:0.4 }); if (S.aim==='hero'||HERO_ABS.includes(S.aim)) cancelAim(); }
function gainXp(n){ const h=S.hero; h.xp+=n;
  while (h.lvl<HERO.xp.length && h.xp>=HERO.xp[h.lvl]){ h.lvl++; const s=heroStats(h.lvl); h.hp=Math.min(s.hp,h.hp+(s.hp-h.maxHp)); h.maxHp=s.hp; h.dmg=s.dmg; h.lvT=1.2;
    S.fx.push({ kind:'txt', x:h.x, y:h.y-50, text:t('lv')+' '+h.lvl, t:0, max:1.2, small:true }); SFX.lvup(); say(h.key,'level'); sparkTower(h,false); achEvent('hero',h.lvl); } }
function updateHero(dt){ const h=S.hero; if (!h) return;
  if (h.swing>0) h.swing-=dt; if (h.lvT>0) h.lvT-=dt;
  // a ranged hero draws back just before each shot and eases forward after it (h.lean 0..1, drawHero)
  if (h.d.range){ const want=!h.moving&&h.cd>0&&h.cd<0.24?1:0; h.lean=(h.lean||0)+(want-(h.lean||0))*Math.min(1,dt*(want?11:16)); }
  if (h.deadT>0){ h.deadT-=dt; if (h.deadT<=0){ h.deadT=0; h.x=h.home.x; h.y=h.home.y; h.hp=h.maxHp; h.moving=true; } return; }
  const D=h.d; let tg=h.target;
  if (tg&&(tg.hp<=0||tg.gone||tg.reached||Math.hypot(tg.x-h.rx,tg.y-h.ry)>D.leash)){ releaseHeroTarget(h); tg=null; }
  if (!tg&&!h.moving){ let best=null, bd=D.engage;
    for (const f of S.foes){ if (f.fly||f.hp<=0||f.gone||f.reached) continue; const d=Math.hypot(f.x-h.x,f.y-h.y); if (d<bd){ bd=d; best=f; } }
    if (best){ h.target=tg=best; } }
  let dx=0, dy=0, go=false;
  if (D.range&&!h.moving){ if (tg&&!tg.heldBy) tg.heldBy=h; heroShoot(h,dt); }
  else if (tg){ const d=Math.hypot(tg.x-h.x,tg.y-h.y);
    if (d>D.reach+tg.r*0.6){ dx=tg.x-h.x; dy=tg.y-h.y; go=true; }
    else { if (!tg.heldBy) tg.heldBy=h; // he holds one foe at a time
      if (Math.abs(tg.x-h.x)>2) h.face=tg.x<h.x?-1:1;
      h.cd-=dt; if (h.cd<=0){ h.cd=D.rate; const was=tg.hp>0; const dealt=hurt(tg,h.dmg,D.dk); h.swing=0.22; flashFoe(tg);
        gainXp(dealt+(was&&tg.hp<=0?20:0)); } } }
  else if (Math.hypot(h.rx-h.x,h.ry-h.y)>1.5){ dx=h.rx-h.x; dy=h.ry-h.y; go=true; }
  else h.moving=false;
  if (go){ const d=Math.hypot(dx,dy), step=D.speed*dt; if (Math.abs(dx)>1) h.face=dx<0?-1:1;
    if (d<=step){ h.x+=dx; h.y+=dy; } else { h.x+=dx/d*step; h.y+=dy/d*step; } }
  if (S.t-h.lastHit>HERO.regenDelay && h.hp<h.maxHp) h.hp=Math.min(h.maxHp,h.hp+h.maxHp*HERO.regen*dt); }
// a ranged hero shoots the foe that fights him, else the one closest to the gate in range (as the towers do)
function heroShoot(h,dt){ const D=h.d; h.cd-=dt; if (h.cd>0) return; let tg=h.target;
  if (!tg){ let bl=1e9; for (const f of S.foes){ if (f.hp<=0||f.gone||f.reached||Math.hypot(f.x-h.x,f.y-h.y)>D.range) continue; const l=leftOf(f); if (l<bl){ bl=l; tg=f; } } }
  if (!tg){ h.cd=0; return; }
  h.cd=D.rate; h.swing=0.22; if (Math.abs(tg.x-h.x)>2) h.face=tg.x<h.x?-1:1;
  if (D.splash) SFX.zap(); else SFX.bow();
  S.shots.push({ kind:D.splash?'frost':'arrow', hero:h, x:h.x+h.face*D.muz[0], y:h.y+D.muz[1], target:tg, dmg:h.dmg, speed:D.proj, ang:0, area:D.splash||0 }); }
function heroHit(p,tg){ let xp=0; const hit=(f)=>{ const dealt=hurt(f,p.dmg,p.hero.d.dk); flashFoe(f); xp+=dealt+(f.hp<=0?20:0); };
  if (p.area){ for (const o of S.foes) if (o.hp>0&&!o.gone&&Math.hypot(o.x-tg.x,o.y-tg.y)<=p.area+o.r) hit(o);
    S.fx.push({ kind:'ice', x:tg.x, y:aimY(tg), r:p.area, t:0, max:0.45 }); }
  else hit(tg);
  gainXp(xp); }
const heroUp=()=>!!S.hero&&S.hero.deadT<=0;
// Arrow Rain / Hailstorm: a storm over the tapped point
function castStorm(k,x,y){ if (!abUsable()||!abReady(k)||!heroUp()) return false; const a=ABILITIES[k], st=abStats(k);
  S.storms.push({ kind:k, x, y, r:st.rad, t:0, max:a.ticks*a.every, n:0 });
  S.ab[k].cd=st.cd; S.ab[k].full=st.cd; if (k==='rain') SFX.rain(); else SFX.hail(); say(S.hero.key,'ability'); syncHud(); achEvent('abil',k); return true; }
function updateStorms(dt){ for (const c of S.storms){ const a=ABILITIES[c.kind]; c.t+=dt;
    while (c.n<a.ticks&&c.t>=(c.n+0.5)*a.every){ c.n++;
      for (const f of S.foes){ if (f.hp<=0||f.gone||Math.hypot(f.x-c.x,f.y-c.y)>c.r+f.r) continue;
        if (a.slow){ f.slowMul=f.slowT>0?Math.min(f.slowMul,slowOf(f,a.slow)):slowOf(f,a.slow); f.slowT=Math.max(f.slowT,a.slowT); }
        hurt(f,a.dmg,a.dk); flashFoe(f); } } }
  if (S.storms.length) compact(S.storms,(c)=>c.t<c.max); }
// the ring on the ground, and arrows or hailstones falling into it (drawn over the foes)
function drawStorm(c){ const rain=c.kind==='rain', a=Math.min(1,c.t*5,(c.max-c.t)*4);
  ctx.save(); ctx.globalAlpha=Math.max(0,a);
  ctx.fillStyle=rain?'rgba(255,214,110,.13)':'rgba(170,220,255,.22)'; ctx.strokeStyle=rain?'rgba(255,214,110,.75)':'rgba(215,242,255,.85)'; ctx.lineWidth=2;
  ctx.beginPath(); ctx.arc(c.x,c.y,c.r,0,7); ctx.fill(); ctx.stroke();
  const n=rain?26:22, fall=rain?0.24:0.34;
  for (let i=0;i<n;i++){ const ph=c.t/fall+i*0.618, k=ph%1, sd=i*2.4+Math.floor(ph)*1.7, rr=c.r*0.92*Math.sqrt((Math.sin(sd*7.13)+1)/2);
    const gx=c.x+Math.cos(sd)*rr, gy=c.y+Math.sin(sd)*rr, up=(1-k)*(rain?120:95), x=gx-up*0.22, y=gy-up;
    if (rain){ ctx.strokeStyle='#5a3d1e'; ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(x-4,y-18); ctx.lineTo(x,y); ctx.stroke();
      ctx.fillStyle='#e6e0d0'; ctx.beginPath(); ctx.moveTo(x+1,y+5); ctx.lineTo(x-3.4,y-2); ctx.lineTo(x+2.6,y-3.4); ctx.closePath(); ctx.fill(); }
    else { const z=2.4+(i%3)*1.1; ctx.fillStyle='#e8f8ff'; ctx.strokeStyle='#5aa9d6'; ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(x,y-z*1.5); ctx.lineTo(x+z,y); ctx.lineTo(x,y+z*1.5); ctx.lineTo(x-z,y); ctx.closePath(); ctx.fill(); ctx.stroke(); } }
  ctx.restore(); }
function castBanner(){ const h=S.hero; if (!abUsable()||!abReady('banner')||!h||h.deadT>0) return false; const st=abStats('banner');
  for (const tw of S.towers) if (Math.hypot(tw.x-h.x,tw.y-h.y)<=st.rad) tw.bannerT=st.t;
  S.fx.push({ kind:'banner', x:h.x, y:h.y, r:st.rad, t:0, max:1.0 });
  S.ab.banner.cd=st.cd; S.ab.banner.full=st.cd; SFX.banner(); say(h.key,'ability'); syncHud(); achEvent('abil','banner'); return true; }
function end(won){ S.over=true; S.won=won; S.running=false; closeMenu(); S.nextT=-1;
  if (LV.endless){ S.prevBest=endlessBest(); S.record=recordEndless(S.waveIdx); achEvent('end',false); cancelAim(); ovMode='lose'; renderOverlay(); $overlay.classList.remove('hidden'); SFX.lose(); return; }
  S.stars=won&&MODE==='normal'?starsFor(LV,S.life):0;
  if (won&&MODE==='normal') recordWin(LV.id,S.stars);
  if (won&&MODE!=='normal') S.medal=recordMedal(LV.id,MODE)||true;
  achEvent('end',won); cancelAim();
  ovMode=won?'win':'lose'; renderOverlay(); $overlay.classList.remove('hidden'); won?SFX.win():SFX.lose(); }


// ---- active abilities: casting, riders, bell ring ----
// arc length from the path start to point i, and the point at arc length a
function arcAt(path,i){ return path.rem[0]-path.rem[i]; }
function pointAlong(path,a){ a=Math.max(0,Math.min(path.rem[0],a));
  for (let i=0;i<path.length-1;i++){ const a0=arcAt(path,i), a1=arcAt(path,i+1);
    if (a<=a1||i===path.length-2){ const k=a1>a0?(a-a0)/(a1-a0):0, p=path[i], q=path[i+1];
      return { x:p.x+(q.x-p.x)*k, y:p.y+(q.y-p.y)*k, dx:q.x-p.x, dy:q.y-p.y }; } }
  return { x:path[0].x, y:path[0].y, dx:1, dy:0 }; }
// nearest road point to (x,y): { pi, a (arc length), d (distance) }
function nearestRoad(x,y){ let best=null;
  PATHS.forEach((path,pi)=>{ for (let i=0;i<path.length-1;i++){ const p=path[i], q=path[i+1], dx=q.x-p.x, dy=q.y-p.y, l=dx*dx+dy*dy;
    let k=l?((x-p.x)*dx+(y-p.y)*dy)/l:0; k=Math.max(0,Math.min(1,k));
    const d=Math.hypot(x-p.x-dx*k,y-p.y-dy*k);
    if (!best||d<best.d-0.5) best={ pi, a:arcAt(path,i)+Math.sqrt(l)*k, d }; } });
  return best; }
// a foe pushed back along its own path by dist units (toward its cave)
function pushBack(f,dist){ while (dist>0){ const prev=f.path[f.seg]; const d=Math.hypot(f.x-prev.x,f.y-prev.y);
  if (d>=dist){ f.x+=(prev.x-f.x)/d*dist; f.y+=(prev.y-f.y)/d*dist; return; }
  f.x=prev.x; f.y=prev.y; dist-=d; if (f.seg>0) f.seg--; else return; } }
const abReady=(k)=>abAvail(k)&&S.ab[k].cd<=0;
function abUsable(){ return S.running&&!S.over&&!S.card; }
function castCharge(x,y){ if (!abUsable()||!abReady('charge')) return false;
  const a=ABILITIES.charge, n=nearestRoad(x,y); if (!n||n.d>a.tapR) return false;
  const st=abStats('charge');
  S.charges.push({ path:PATHS[n.pi], a0:n.a, d:0, max:Math.min(a.len,n.a), hit:new Set(), dmg:st.dmg });
  S.ab.charge.cd=st.cd; S.ab.charge.full=st.cd; SFX.charge(); syncHud(); achEvent('abil','charge'); return true; }
function castBell(x,y){ if (!abUsable()||!abReady('bell')) return false;
  const st=abStats('bell');
  for (const f of S.foes){ if (f.hp<=0||f.gone) continue;
    if (Math.hypot(f.x-x,f.y-y)<=st.rad+f.r){ stunFoe(f,st.stun); f.vulnT=st.vulnT; f.vuln=st.vuln; } }
  S.fx.push({ kind:'bell', x, y, r:st.rad, t:0, max:1.1 });
  S.ab.bell.cd=st.cd; S.ab.bell.full=st.cd; SFX.bell(); syncHud(); achEvent('abil','bell'); return true; }
function cast(k,x,y){ return k==='charge'?castCharge(x,y):k==='banner'?castBanner():k==='bell'?castBell(x,y):castStorm(k,x,y); }
function updateCharges(dt){ const a=ABILITIES.charge;
  for (const c of S.charges){ c.d+=a.speed*dt;
    for (let i=0;i<a.riders;i++){ const ride=c.d-i*a.gap; if (ride<0||ride>c.max) continue;
      const pos=pointAlong(c.path,c.a0-ride);
      if (i===0 && Math.random()<dt*14) S.fx.push({ kind:'dust', x:pos.x+(Math.random()-0.5)*14, y:pos.y+10, t:0, max:0.5 });
      for (const f of S.foes){ if (f.fly||f.hp<=0||f.gone||c.hit.has(f)) continue;
        if (Math.hypot(f.x-pos.x,f.y-pos.y)<=a.hitR+f.r){ c.hit.add(f); hurt(f,c.dmg,'phys'); flashFoe(f);
          if (f.hp>0){ if (f.hv>=1&&!f.heldBy) pushBack(f,a.knock); stunFoe(f,a.stun); }
          S.fx.push({ kind:'hit', x:f.x, y:f.y-6, t:0, max:0.3 }); } } } }
  S.charges=S.charges.filter((c)=>c.d-(a.riders-1)*a.gap<=c.max); }
function drawCharges(){ const a=ABILITIES.charge;
  for (const c of S.charges) for (let i=a.riders-1;i>=0;i--){ const ride=c.d-i*a.gap; if (ride<0||ride>c.max) continue;
    const pos=pointAlong(c.path,c.a0-ride), left=pos.dx>0.5?true:pos.dx<-0.5?false:(i%2===0);
    // riders gallop against the path direction; a small bob for the gait
    const bob=Math.abs(Math.sin((ride+i*9)/9))*3, fx=pos.x, fy=pos.y+14-bob;
    ctx.fillStyle='rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(pos.x,pos.y+13,20,6,0,0,7); ctx.fill();
    if (ART.hero) sprite(ART.hero,fx,fy,50,left);
    else drawRiderVec(fx,fy,left); } }
function drawRiderVec(x,y,left){ ctx.save(); ctx.translate(x,y); if (left) ctx.scale(-1,1);
  ctx.strokeStyle='#5a5148'; ctx.lineWidth=3; ctx.lineCap='round';
  ctx.beginPath(); ctx.moveTo(-11,-14); ctx.lineTo(-14,0); ctx.moveTo(-6,-14); ctx.lineTo(-4,0); ctx.moveTo(7,-14); ctx.lineTo(9,0); ctx.moveTo(12,-14); ctx.lineTo(16,-1); ctx.stroke();
  ctx.fillStyle='#e9e4da'; ctx.strokeStyle='#5a5148'; ctx.lineWidth=1.5; ctx.beginPath(); ctx.ellipse(0,-18,16,8,0,0,7); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(12,-22); ctx.lineTo(21,-33); ctx.lineTo(25,-29); ctx.lineTo(17,-17); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle='#b8322a'; ctx.beginPath(); ctx.ellipse(-2,-21,10,4,0,0,7); ctx.fill();
  ctx.fillStyle='#c9ced6'; ctx.strokeStyle='#4a4f58'; ctx.beginPath(); ctx.ellipse(0,-30,5,8,0,0,7); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(1,-40,4.5,0,7); ctx.fill(); ctx.stroke();
  ctx.strokeStyle='#6b4a1f'; ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(-6,-30); ctx.lineTo(28,-38); ctx.stroke();
  ctx.restore(); }
// status marks over the foes: spinning sparks while stunned, a red ring while they take extra damage
function drawFoeStatus(f){ const top=f.fly?f.y-FLY_ALT-f.r-14:f.y-f.r*2.1-6;
  // cultist ward: a violet bubble; war-cry haste: red speed streaks behind the foe
  if (f.wardT>0){ const cy=f.fly?f.y-FLY_ALT:f.y-f.r*0.6; ctx.fillStyle='rgba(170,110,255,'+(0.12+0.06*Math.sin(S.t*6))+')'; ctx.strokeStyle='rgba(200,150,255,.7)'; ctx.lineWidth=1.5;
    ctx.beginPath(); ctx.arc(f.x,cy,f.r*1.45,0,7); ctx.fill(); ctx.stroke(); }
  if (f.hasteT>0&&!f.fly){ ctx.strokeStyle='rgba(230,60,40,.75)'; ctx.lineWidth=2; ctx.beginPath();
    for (let i=0;i<3;i++){ const yy=f.y-f.r*0.3-i*6, xx=f.x-(f.face||1)*(f.r+4); ctx.moveTo(xx,yy); ctx.lineTo(xx-(f.face||1)*(8+i*3),yy); } ctx.stroke(); }
  if (f.vulnT>0){ ctx.strokeStyle='rgba(255,90,70,'+(0.45+0.25*Math.sin(S.t*8))+')'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.ellipse(f.x,f.y+f.r*0.8,f.r*1.25,f.r*0.45,0,0,7); ctx.stroke(); }
  if (f.stunT>0){ for (let i=0;i<3;i++){ const an=S.t*5+i*2.094, sx=f.x+Math.cos(an)*f.r*0.8, sy=top+Math.sin(an)*3;
    ctx.fillStyle='#ffe066'; ctx.strokeStyle='#6a4a00'; ctx.lineWidth=1; ctx.beginPath();
    for (let j=0;j<8;j++){ const rr=j%2?1.6:4, aa=j*Math.PI/4; ctx.lineTo(sx+Math.cos(aa)*rr,sy+Math.sin(aa)*rr); }
    ctx.closePath(); ctx.fill(); ctx.stroke(); } } }
function drawBellFx(e){ const k=e.t/e.max;
  for (let i=0;i<3;i++){ const kk=Math.max(0,Math.min(1,k*1.4-i*0.18)); if (kk<=0||kk>=1) continue;
    ctx.strokeStyle='rgba(255,214,110,'+(0.9*(1-kk))+')'; ctx.lineWidth=4-i;
    ctx.beginPath(); ctx.arc(e.x,e.y,e.r*kk,0,7); ctx.stroke(); }
  ctx.fillStyle='rgba(255,214,110,'+(0.16*(1-k))+')'; ctx.beginPath(); ctx.arc(e.x,e.y,e.r,0,7); ctx.fill();
  ctx.save(); ctx.globalAlpha=Math.max(0,1-k*1.3); ctx.translate(e.x,e.y-8); ctx.rotate(Math.sin(e.t*22)*0.35*(1-k)); bellShape(ctx,0,0,14); ctx.restore(); }
// a bell drawn in code (button-free uses: ring effect, fallback picture)
function bellShape(g,x,y,r){ g.fillStyle='#e2b23c'; g.strokeStyle='#5a3d10'; g.lineWidth=Math.max(1,r*0.12);
  g.beginPath(); g.moveTo(x-r*0.95,y+r*0.75); g.quadraticCurveTo(x-r*0.72,y+r*0.5,x-r*0.66,y-r*0.2);
  g.quadraticCurveTo(x-r*0.6,y-r*0.95,x,y-r*0.98); g.quadraticCurveTo(x+r*0.6,y-r*0.95,x+r*0.66,y-r*0.2);
  g.quadraticCurveTo(x+r*0.72,y+r*0.5,x+r*0.95,y+r*0.75); g.closePath(); g.fill(); g.stroke();
  g.fillStyle='#5a3d10'; g.beginPath(); g.arc(x,y+r*0.86,r*0.17,0,7); g.fill();
  g.fillStyle='rgba(255,255,255,.35)'; g.beginPath(); g.ellipse(x-r*0.3,y-r*0.3,r*0.12,r*0.38,0.2,0,7); g.fill(); }
// picture of an ability on any canvas (info card, encyclopedia)
function drawAbilityPic(c,k){ const g=c.getContext('2d'), w=c.width, h=c.height; g.setTransform(1,0,0,1,0,0); g.clearRect(0,0,w,h);
  if (k==='banner'){ bannerShape(g,w/2,h*0.55,w*0.36); return; }
  if (k==='rain'||k==='hail'){ const s=w/128, save=ctx; ctx=g; try{ g.setTransform(s,0,0,s,0,0);
    drawStorm({ kind:k, x:64, y:76, r:44, t:0.6, max:2 }); } finally { ctx=save; } return; }
  // the Bell Toll is drawn in code (art/bell.png is the Bell Tower)
  const im=k==='charge'?ART.hero:null;
  if (im){ const s=Math.min(w/im.width,h/im.height)*0.9, iw=im.width*s, ih=im.height*s; g.drawImage(im,(w-iw)/2,(h-ih)/2,iw,ih); return; }
  if (k==='bell'){ bellShape(g,w/2,h/2,w*0.32); return; }
  const save=ctx; ctx=g; try{ g.setTransform(w/64,0,0,h/64,0,0); drawRiderVec(30,54,false); } finally { ctx=save; } }

// ---- ability buttons and targeting ----
const abBtns={}; document.querySelectorAll('.abil').forEach((b)=>{ abBtns[b.dataset.ab]=b;
  b.addEventListener('click',()=>{ const k=b.dataset.ab; if (k==='banner'){ ac(); if (S.aim) cancelAim(); castBanner(); return; }
    if (S.aim===k){ cancelAim(); return; } startAim(k); }); });
// aiming: an ability waits for its target tap; 'hero' waits for the road point the hero rides to
function startAim(k){ if (!abUsable()) return; if ((k==='hero'||HERO_ABS.includes(k))&&!heroUp()) return; if (k!=='hero'&&!abReady(k)) return;
  closeMenu(); S.aim=k; if (k==='hero') aimMsg=null;
  const bar=document.getElementById('aimBar'); if (bar){ bar.classList.remove('hidden'); renderAim(); }
  document.getElementById('stage').classList.add('aiming'); syncAbilities(); }
function cancelAim(msg){ if (S) S.aim=null; const bar=document.getElementById('aimBar'); if (bar) bar.classList.add('hidden');
  const st=document.getElementById('stage'); if (st) st.classList.remove('aiming'); aimMsg=null; if (S&&Object.keys(abBtns).length) syncAbilities(); }
let aimMsg=null;
function renderAim(){ if (!S||!S.aim) return; const h=S.hero;
  document.getElementById('aimTxt').textContent=aimMsg?t(aimMsg):S.aim==='hero'&&h?t('aim_hero').replace('{n}',ht('hero_short',h.key)).replace('{l}',h.lvl).replace('{h}',Math.ceil(h.hp)).replace('{m}',h.maxHp):t('aim_'+S.aim);
  document.getElementById('aimX').textContent=t('cancel'); }
document.getElementById('aimX').addEventListener('click',()=>cancelAim());
document.addEventListener('keydown',(e)=>{ if (e.key==='Escape'&&S&&S.aim){ cancelAim(); e.preventDefault(); } });
let abKey='';
function syncAbilities(){ let any=false, key=curLang()+'|'+(S.aim||'');
  for (const k of AB_KEYS){ const b=abBtns[k]; if (!b) continue; const av=abAvail(k); b.classList.toggle('hidden',!av); if (!av) continue; any=true;
    const ab=S.ab[k], full=ab.full||abStats(k).cd, dead=HERO_ABS.includes(k)&&!heroUp();
    const frac=dead?1:ab.cd>0?ab.cd/full:0, ready=ab.cd<=0&&!dead;
    b.style.setProperty('--cd',frac.toFixed(3));
    b.disabled=!abUsable()||!ready; b.classList.toggle('ready',ready&&abUsable()); b.classList.toggle('aiming',S.aim===k);
    const sec=ready?'':dead?String(Math.ceil(S.hero?S.hero.deadT:0)):String(Math.ceil(ab.cd)); const cdEl=b.querySelector('.ab-cd'); if (cdEl.textContent!==sec) cdEl.textContent=sec;
    key+='|'+k+(ready?'r':sec); }
  const row=document.getElementById('abilRow'); if (row&&row.classList.contains('hidden')===any){ row.classList.toggle('hidden',!any); fitSide(); }
  if (key!==abKey){ abKey=key; for (const k of AB_KEYS){ const b=abBtns[k]; if (!b) continue;
    const ab=S.ab[k]; b.setAttribute('aria-label',t('ab_'+k)+': '+(ab.cd<=0?t('abReady'):t('abWait').replace('{n}',Math.ceil(ab.cd))));
    b.title=t('ab_'+k); b.setAttribute('aria-pressed',S.aim===k?'true':'false'); } } }
// ability intro cards: shown once, when a level with a new ability starts
// order: abilities, the hero (each one's card comes once, it also explains his ability), then new towers
function nextAbilityCard(){ const k=['charge','bell'].find((x)=>abAvail(x)&&!PROG.abil[x]); if (k) return 'ab:'+k;
  if (heroAvail()&&!PROG.abil['hero_'+heroKey()]) return 'hero';
  const ty=TOWER_KEYS.find((x)=>TOWER_UNLOCK[x]>1&&towerAvail(x)&&!PROG.abil['tw_'+x]&&(x!=='palisade'||LV.road.length>0||LV.id>=TOWER_UNLOCK[x]));
  return ty?'tw:'+ty:null; }
function maybeAbilityCard(){ const k=nextAbilityCard(); if (k) openCard(k); }

// ---- ads (Android build only) ----
// window.NKGAds is set by ads-bridge.js, which only the Android wrapper loads. On the web it is missing:
// Ads.available is false and no ad UI exists at all (the buttons are never created).
// Rewarded (player-chosen, normal mode only, once per level attempt): +25% start Gold on the level-start
// panel; on the defeat panel "Continue": the same battle resumes with 5 lives, foes near the gate pushed back.
// Interstitial: only when a result panel (win / defeat) is left by Map or Next level, once level 4 is
// unlocked, at most every 3rd level end, at least 3 minutes after the last ad of any kind (and after app start).
const Ads = window.NKGAds || { available:false, rewarded: async()=>true, interstitial: async()=>{} };
const AD_GOLD=0.25, AD_LIVES=5, AD_EVERY=3, AD_FROM_LEVEL=4, AD_GAP_MS=180000, AD_NEAR=3*TILE, AD_PUSH=2*TILE;
// busy: an ad is on screen (the loop and the audio wait); lastAt: the last ad of any kind (app start counts);
// ends: level ends since the last interstitial; gold / cont: rewards used in this level attempt
const AD={ busy:false, lastAt:performance.now(), ends:0, gold:false, cont:false };
const VIDEO_SVG='<svg class="ad-ico" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="2" y="5.5" width="14" height="13" rx="2.6" fill="currentColor"/>'+
  '<path d="M17 10.2l5-3v9.6l-5-3z" fill="currentColor"/><path d="M7.2 9.3v5.4l4.4-2.7z" fill="#2a2414"/></svg>';
let $ovAd=null;
const adGoldBonus=()=>Math.round(startGold()*AD_GOLD);
const adLives=()=>Math.min(AD_LIVES,LV.lives);
function adOffer(){ if (!Ads.available||!S||MODE!=='normal') return null;
  if (ovMode==='intro'&&!S.running&&!S.over&&!AD.gold) return 'gold';
  if (ovMode==='lose'&&S.over&&!S.won&&!AD.cont) return 'cont';
  return null; }
function renderAdBtn(){ if (!Ads.available) return;
  if (!$ovAd){ const row=document.createElement('div'); row.className='ov-btns ov-ad';
    $ovAd=document.createElement('button'); $ovAd.id='ovAd'; $ovAd.type='button'; $ovAd.className='btn ad-btn';
    $ovAd.addEventListener('click',adReward); row.appendChild($ovAd);
    const btns=$ovBtn.parentNode; btns.parentNode.insertBefore(row,btns); }
  const k=adOffer(); $ovAd.parentNode.classList.toggle('hidden',!k); if (!k) return;
  const txt=k==='gold'?t('ad_gold').replace('{g}',adGoldBonus()):t('ad_cont').replace('{n}',adLives());
  $ovAd.innerHTML=VIDEO_SVG+'<span>'+txt+'</span>'; $ovAd.setAttribute('aria-label',txt); $ovAd.disabled=AD.busy; }
// shows one ad: the game loop and the WebAudio pause until it is over
async function adRun(fn){ AD.busy=true; if ($ovAd) $ovAd.disabled=true; acCall('suspend');
  try{ return await fn(); }catch(e){ return false; }
  finally{ AD.busy=false; last=0; if (soundOn&&!document.hidden) acCall('resume'); renderAdBtn(); } }
async function adReward(){ const k=adOffer(); if (!k||AD.busy) return; const s=S;
  const ok=await adRun(()=>Ads.rewarded(k)); AD.lastAt=performance.now();
  if (S!==s||adOffer()!==k) return; // the panel changed meanwhile (left, restarted): no reward
  if (!ok){ showToast(t('ad_none'),2.8); return; }
  if (k==='gold'){ AD.gold=true; const g=adGoldBonus(); S.gold+=g; hudKey=''; syncHud(); renderOverlay(); showToast(t('ad_goldGot').replace('{g}',g),2.2); }
  else continueLevel(); }
// "Continue" after a defeat: the same battle (towers, waves, Gold, foes) goes on with a few lives;
// foes close to the gate are pushed back along their road so the gate does not fall again at once
function continueLevel(){ AD.cont=true; S.over=false; S.won=false; S.stars=0; S.life=adLives();
  for (const f of S.foes){ if (f.gone||f.hp<=0||!f.path||!f.path.rem) continue; if (leftOf(f)<AD_NEAR) pushBack(f,AD_PUSH); }
  $overlay.classList.add('hidden'); S.running=true; hudKey=''; syncHud(); pulseLives();
  showToast(t('ad_contGot').replace('{n}',S.life),2.2); }
// a result panel is left: counts as a level end; show=true (Map / Next level) may show an interstitial
function adLevelEnd(show){ AD.ends++; if (!show||!Ads.available||AD.busy) return;
  if (AD.ends<AD_EVERY||!isUnlocked(AD_FROM_LEVEL)||performance.now()-AD.lastAt<AD_GAP_MS) return;
  adRun(()=>Ads.interstitial()).then((shown)=>{ if (shown!==false){ AD.ends=0; AD.lastAt=performance.now(); } }); }
// Google UMP privacy options: where the player's region requires it, a Privacy button on the map header
// reopens the consent form (the bridge fires 'nkgads-consent' once the consent status is known)
let $privBtn=null;
function renderPrivacyBtn(){ if (!Ads.available||typeof Ads.privacyOptionsRequired!=='function') return;
  const need=!!Ads.privacyOptionsRequired();
  if (need&&!$privBtn){ $privBtn=document.createElement('button'); $privBtn.id='privBtn'; $privBtn.type='button'; $privBtn.className='btn ghost priv-btn';
    $privBtn.addEventListener('click',()=>{ if (!AD.busy) adRun(()=>Ads.privacyOptions()).then(renderPrivacyBtn); });
    const ml=$('mapLang'); ml.parentNode.insertBefore($privBtn,ml); }
  if ($privBtn){ $privBtn.classList.toggle('hidden',!need); $privBtn.textContent=t('privacy'); } }
if (Ads.available) window.addEventListener('nkgads-consent',renderPrivacyBtn);

// ---- overlay panel: level start ('intro'), result ('win' / 'lose') ----
let ovMode='intro';
const starHtml=(n,cls)=>'<span class="stars '+(cls||'')+'" aria-hidden="true">'+[0,1,2].map((i)=>'<i class="'+(i<n?'on':'')+'">\u2605</i>').join('')+'</span>';
const medalHtml=(m,on,cls)=>'<span class="medal m-'+m+(on?' on':'')+(cls?' '+cls:'')+'" aria-hidden="true"></span>';
function modeText(m){ if (m==='normal') return t('lvInfo').replace('{w}',LV.waves.length).replace('{l}',LV.lives)+' '+t('starRule').replace('{n}',Math.ceil(LV.lives*0.9));
  return t('md_'+m).replace('{g}',startGold()); }
function renderModes(){ const box=$('ovModes'); if (!box) return;
  box.classList.toggle('hidden',ovMode!=='intro'||!!LV.endless); if (ovMode!=='intro'||LV.endless) return;
  if (!modesOpen(LV.id)){ box.innerHTML='<p class="ov-chlock">'+t('chLocked')+'</p>'; return; }
  box.innerHTML='<div class="ov-chtitle">'+t('challenges')+'</div><div class="mode-chips">'+['normal'].concat(MODES).map((m)=>
    '<button class="mode-chip'+(MODE===m?' sel':'')+'" data-mode="'+m+'" aria-pressed="'+(MODE===m)+'"'+
    (m!=='normal'?' aria-label="'+t('m_'+m)+(hasMedal(LV.id,m)?' ('+t('medalHave')+')':'')+'"':'')+'>'+
    (m!=='normal'?medalHtml(m,hasMedal(LV.id,m)):'')+'<span>'+t('m_'+m)+'</span></button>').join('')+'</div>';
  box.querySelectorAll('.mode-chip').forEach((b)=>b.addEventListener('click',()=>{ if (ovMode!=='intro'||S.running) return;
    loadLevel(LV.id,b.dataset.mode); if (AD.gold&&MODE==='normal') S.gold+=adGoldBonus(); renderOverlay(); hudKey=''; syncHud(); })); }
// hero choice on the level panel (every mode and Endless), from the level where the hero is available
function renderHeroes(){ const box=$('ovHero'); if (!box) return; const on=ovMode==='intro'&&heroAvail();
  box.classList.toggle('hidden',!on); $('ovPanel').classList.toggle('two',on); if (!on) return; const cur=heroKey();
  box.innerHTML='<div class="ov-chtitle">'+t('heroPick')+'</div><div class="hero-row" role="radiogroup" aria-label="'+t('heroPick')+'">'+HERO_KEYS.map((k)=>
    '<button type="button" class="hero-pick'+(k===cur?' sel':'')+'" data-hero="'+k+'" role="radio" aria-checked="'+(k===cur)+'" aria-label="'+esc(ht('hero_name',k)+': '+ht('hero_role',k))+'">'+
    '<img src="art/'+HEROES[k].art+'.png" alt=""><span>'+esc(ht('hero_short',k))+'</span></button>').join('')+'</div>'+
    '<p class="hero-role"><b>'+esc(ht('hero_name'))+'</b> '+esc(ht('hero_role'))+'</p>';
  box.querySelectorAll('.hero-pick').forEach((b)=>b.addEventListener('click',()=>{ if (ovMode!=='intro'||!chooseHero(b.dataset.hero)) return;
    ac(); SFX.ui(); voPreload(); say(heroKey(),'start'); renderHeroes(); syncHud(); const f=box.querySelector('.hero-pick.sel'); if (f) f.focus({preventScroll:true}); })); }
function renderOverlay(){ if (!LV) return;
  const nextLv=LEVELS.find((l)=>l.id===LV.id+1);
  $ovKicker.textContent=LV.endless?t('endless'):regionName(LV.region)+' \u00b7 '+t('levelN').replace('{n}',LV.id)+(MODE!=='normal'?' \u00b7 '+t('m_'+MODE):'');
  renderModes(); renderHeroes();
  $ovMap.textContent=t('map');
  $ovBtn2.classList.toggle('hidden',ovMode!=='win');
  // when the main button already goes to the map (last level, challenge win), the extra Map button is hidden
  $ovMap.classList.toggle('hidden',ovMode==='win'&&(!nextLv||MODE!=='normal'));
  $ovTip.classList.toggle('hidden',ovMode!=='intro');
  $ovStars.classList.toggle('hidden',ovMode==='lose');
  if (LV.endless){ const b=endlessBest(); $ovStars.classList.add('hidden'); $ovTitle.textContent=ovMode==='intro'?levelName(LV):t('loseTitle');
    if (ovMode==='intro'){ $ovText.textContent=b?t('endlessBest').replace('{n}',b):t('endlessNone'); $ovTip.textContent=L(LV.tip); $ovBtn.textContent=t('begin'); }
    else { $ovText.textContent=t('endlessLose').replace('{n}',S.waveIdx)+' '+(S.record?t('endlessRecord'):t('endlessBest').replace('{n}',b)); $ovBtn.textContent=t('retry'); }
    $ovStars.setAttribute('role','img'); renderAdBtn(); return; }
  if (ovMode==='intro'){
    $ovTitle.textContent=levelName(LV);
    const best=starsOf(LV.id);
    $ovStars.innerHTML=starHtml(best,'small'); $ovStars.setAttribute('aria-label',t('best')+': '+best+'/3');
    $ovText.textContent=modeText(MODE);
    $ovTip.textContent=L(LV.tip);
    $ovBtn.textContent=t('begin');
  } else if (ovMode==='win' && MODE!=='normal'){
    $ovTitle.textContent=t('winTitle');
    $ovStars.innerHTML=medalHtml(MODE,true,'big'); $ovStars.setAttribute('aria-label',t('m_'+MODE));
    $ovText.textContent=levelName(LV)+': '+t('medalWon').replace('{m}',t('m_'+MODE));
    $ovBtn.textContent=t('map'); $ovBtn2.textContent=t('retry');
  } else if (ovMode==='win'){
    $ovTitle.textContent=t('winTitle');
    $ovStars.innerHTML=starHtml(S.stars,'big'); $ovStars.setAttribute('aria-label',S.stars+'/3');
    $ovText.textContent=levelName(LV)+': '+t('winText')+(nextLv?'':' '+t('allDone'));
    $ovBtn.textContent=nextLv?t('nextLevel'):t('map');
    $ovBtn2.textContent=t('retry');
  } else {
    $ovTitle.textContent=t('loseTitle'); $ovText.textContent=t('loseText');
    $ovBtn.textContent=t('retry');
  }
  $ovStars.setAttribute('role','img'); renderAdBtn(); }
$ovBtn.addEventListener('click',()=>{ ac();
  if (ovMode==='intro'){ $overlay.classList.add('hidden'); S.running=true; syncHud(); voPreload(); if (S.hero) say(S.hero.key,'start'); flashHint(()=>L(LV.tip),7); maybeAbilityCard(); return; }
  if (ovMode==='win'&&MODE!=='normal'){ leaveToMap(); adLevelEnd(true); return; }
  if (ovMode==='win'){ const n=LEVELS.find((l)=>l.id===LV.id+1); if (n) openLevel(n.id); else leaveToMap(); adLevelEnd(true); return; }
  openLevel(LV.id,MODE); adLevelEnd(false); });
$ovBtn2.addEventListener('click',()=>{ openLevel(LV.id,MODE); adLevelEnd(false); });
$ovMap.addEventListener('click',()=>{ const res=ovMode!=='intro'&&S.over; leaveToMap(); if (res) adLevelEnd(true); });
// HUD map button: a battle in progress is paused and asks first
// ---- game speed (1x / 2x, saved) and the pause panel (resume, restart, map; also opened by the back button) ----
let SPEED=localStorage.getItem('ih_speed')==='2'?2:1;
function updSpeedBtn(){ const b=$('speedBtn'); if (!b) return; b.textContent=SPEED+'\u00d7'; b.classList.toggle('on',SPEED===2);
  b.setAttribute('aria-pressed',SPEED===2?'true':'false'); b.setAttribute('aria-label',t('speed')+': '+SPEED+'\u00d7'); b.title=t('speed'); }
$('speedBtn').addEventListener('click',()=>{ SPEED=SPEED===2?1:2; try{ localStorage.setItem('ih_speed',String(SPEED)); }catch(e){} updSpeedBtn(); SFX.ui(); });
$('pauseBtn').addEventListener('click',()=>{ if (confirmOpen()) closeConfirm(); else openConfirm(); });
$('cfRestart').addEventListener('click',()=>{ closeConfirm(true); openLevel(LV.id,MODE); });
$('cfSound').addEventListener('click',toggleSound);
$('cfSfx').addEventListener('input',(e)=>setVol('sfx',+e.target.value)); $('cfSfx').addEventListener('change',()=>SFX.ui());
$('cfMus').addEventListener('input',(e)=>setVol('mus',+e.target.value));
// P (or Escape when nothing is being aimed) pauses and resumes
document.addEventListener('keydown',(e)=>{ if (e.defaultPrevented||e.repeat||!inLevelView()||!(e.key==='p'||e.key==='P'||e.key==='Escape')) return;
  if (confirmOpen()) closeConfirm(); else if (S.running&&!S.over&&!S.card) openConfirm(); });

// ---- navigation history: map (base) > encyclopedia / upgrades / level. The browser or Android back button goes
// one screen up; in a battle it pauses and asks; on the map the first back only warns (a second one exits).
const NAV=!!(window.history&&history.pushState);
let navSilent=false, exitArmed=0, navBusy=false, navQueue=null;
// an in-app back: the screen is already switched, the history entry is unwound without a second reaction;
// taps that would push a new entry meanwhile wait for the popstate (navQueue)
function navBack(){ navSilent=true; navBusy=true; history.back(); setTimeout(()=>{ if (navBusy){ navBusy=false; runNavQueue(); } },600); }
function runNavQueue(){ const q=navQueue; navQueue=null; if (q) q(); }
const navState=()=>(NAV&&history.state&&history.state.ih)||'root';
function navPush(s){ if (NAV) history.pushState({ ih:s },''); }
const inLevelView=()=>$map.classList.contains('hidden');
function battleOn(){ return inLevelView()&&S.running&&!S.over&&S.waveIdx>0; }
// in-app "back to the map" from a level: unwinds the history entry, popstate shows the map
function leaveToMap(){ closeConfirm(true); showMap(); if (NAV&&navState()==='level') navBack(); }
function openConfirm(){ if (!inLevelView()||!S.running||S.over) return; S.paused=true; cancelAim(); closeMenu(); renderConfirm(); $('confirm').classList.remove('hidden');
  setTimeout(()=>{ try{ $('cfStay').focus({preventScroll:true}); }catch(e){} },0); }
function renderConfirm(){ $('cfTitle').textContent=t('cfTitle'); $('cfText').textContent=t('cfText'); $('cfLeave').textContent=t('cfLeave'); $('cfStay').textContent=t('cfStay'); $('cfRestart').textContent=t('cfRestart'); }
function closeConfirm(keepPaused){ $('confirm').classList.add('hidden'); if (S&&!keepPaused) S.paused=false; }
const confirmOpen=()=>!$('confirm').classList.contains('hidden');
$('cfStay').addEventListener('click',()=>closeConfirm());
$('cfLeave').addEventListener('click',()=>leaveToMap());
window.addEventListener('popstate',(e)=>{ const s=(e.state&&e.state.ih)||'root', silent=navSilent; navSilent=false;
  if (silent){ navBusy=false; runNavQueue(); return; }
  if (s==='root'){ // back on the map: warn first, a second back within 2.5 s really leaves
    if (performance.now()-exitArmed<2500){ history.back(); return; }
    exitArmed=performance.now(); navPush('map'); if (inLevelView()) showMap(); else { hideScreens(); renderMapText(); }
    showToast(t('exitAgain'),2.5); return; }
  if (s==='map'){
    if (inLevelView()){
      if (battleOn() && !confirmOpen()){ navPush('level'); openConfirm(); return; }
      closeConfirm(true); showMap(); return; }
    if (SCREENS.some((id)=>!$(id).classList.contains('hidden'))){ hideScreens(); renderMapText(); layoutMap(); }
    return; }
  // forward navigation into a screen that is no longer open: step back to where we are
  if (s==='level' && !inLevelView()){ navBack(); return; }
  if (SCREENS.includes(s) && !inLevelView() && $(s).classList.contains('hidden')) openScreen(s,true); });

// ---- screens ----
function openLevel(id,mode){ if (+id===ENDLESS_ID?!endlessOpen():!isUnlocked(id)) return; AD.gold=false; AD.cont=false;
  if (mode&&mode!=='normal'&&!modesOpen(id)) mode='normal';
  loadLevel(id,mode||'normal'); closeMenu(); cancelAim(); $card.classList.add('hidden'); hintTimer=0; hintFn=null; defaultHint();
  $map.classList.add('hidden'); ovMode='intro'; renderOverlay(); $overlay.classList.remove('hidden');
  if (+id!==ENDLESS_ID) try{ localStorage.setItem('ih_last',String(id)); }catch(e){}
  hudKey=''; syncHud(); fitCanvas(); }
function showMap(){ if (S){ S.running=false; S.paused=false; } hideBanner(); closeMenu(); cancelAim(); hideScreens(); closeConfirm(true); $card.classList.add('hidden'); if (S&&S.card) S.card=null;
  $overlay.classList.add('hidden'); $map.classList.remove('hidden'); layoutMap(); }

// ---- render ----
function roundRect(x,y,w,h,r){ ctx.beginPath(); ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r);
  ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); }
function drawRoad(){ const pass=[['#5c4428',0.80],['#8a6a3f',0.60],['rgba(120,92,52,.9)',0.46]];
  for (const [col,wd] of pass) strokePaths(ctx,PATHS,TILE*wd,col); }
// tier-4 badge: a pennant on a pole, blue for branch a, crimson for branch b, with a small emblem
function branchBadge(x,y,b,type){ const col=b==='a'?'#2f6fc4':'#b8322a';
  ctx.strokeStyle='#4a3420'; ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(x,y+14); ctx.lineTo(x,y-12); ctx.stroke();
  ctx.fillStyle=col; ctx.strokeStyle='#fff3d6'; ctx.lineWidth=1.4; ctx.beginPath(); ctx.moveTo(x,y-12); ctx.lineTo(x+18,y-7); ctx.lineTo(x,y-1); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle='#fff3d6'; ctx.beginPath(); if (b==='a') ctx.arc(x+6,y-6.5,2.2,0,7); else { ctx.moveTo(x+3,y-9); ctx.lineTo(x+9,y-6.5); ctx.lineTo(x+3,y-4); } ctx.fill(); }
// the palisade stands across the road; broken it is a heap of stumps; an HP bar while damaged
function drawPalisade(x,y,scale,ghost,level,tw,im){ const broken=tw&&tw.broken, k=scale*(1+Math.min(level,MAXLVL)*0.06)*(level>MAXLVL?1.08:1);
  ctx.fillStyle='rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(x,y+14,34*k,9*k,0,0,7); ctx.fill();
  const shake=tw&&tw.hitT>0?Math.sin(S.t*80)*1.5:0;
  if (im){ if (broken){ ctx.save(); ctx.globalAlpha=0.5; ctx.translate(x,y+18); ctx.scale(1,0.45); ctx.drawImage(im,-34*k,-im.height*68*k/im.width,68*k,im.height*68*k/im.width); ctx.restore(); }
    else sprite(im,x+shake,y+18,70*k,false,ghost?0.6:null); }
  else { ctx.fillStyle=broken?'#6b5536':'#8a6a3f'; ctx.strokeStyle='#3a2812'; ctx.lineWidth=1.5;
    for (let i=-2;i<=2;i++){ const h=broken?8:26; ctx.beginPath(); ctx.moveTo(x+i*11-4+shake,y+14); ctx.lineTo(x+i*11-4+shake,y+14-h); ctx.lineTo(x+i*11+shake,y+14-h-7); ctx.lineTo(x+i*11+4+shake,y+14-h); ctx.lineTo(x+i*11+4+shake,y+14); ctx.closePath(); ctx.fill(); ctx.stroke(); } }
  if (tw&&tw.branch) branchBadge(x+24,y-24,tw.branch,'palisade');
  if (tw&&tw.maxHp&&tw.hp<tw.maxHp){ const w=46, f=Math.max(0,tw.hp/tw.maxHp); ctx.fillStyle='rgba(0,0,0,.6)'; ctx.fillRect(x-w/2,y-34,w,5);
    ctx.fillStyle=f>0.4?'#e0c07a':'#ff6b6b'; ctx.fillRect(x-w/2,y-34,w*f,5); }
  if (broken){ const p=0.6+0.4*Math.sin(S.t*5); ctx.save(); ctx.globalAlpha=p; ctx.translate(x,y-12); ctx.rotate(-0.6); // repair hammer mark
    ctx.fillStyle='#ffcf4d'; ctx.strokeStyle='#3a2708'; ctx.lineWidth=1.5; ctx.fillRect(-2,-4,4,16); ctx.strokeRect(-2,-4,4,16);
    ctx.fillRect(-8,-9,16,7); ctx.strokeRect(-8,-9,16,7); ctx.restore(); } }
// tw (optional): the live tower, for its branch badge, bell glow, palisade damage
function drawTower(x,y,scale,ghost,type,level,tw){ const im=ART[TOWER_ART[type]||type];
  if (type==='palisade'){ drawPalisade(x,y,scale,ghost,level||0,tw,im); return; }
  if (im){ const lv=Math.min(level||0,MAXLVL), k=scale*(1+lv*0.09)*(level>MAXLVL?1.06:1);
    if (tw&&tw.bannerT>0){ ctx.fillStyle='rgba(255,90,60,'+(0.18+0.1*Math.sin(S.t*8))+')'; ctx.beginPath(); ctx.ellipse(x,y+20,34*k,13*k,0,0,7); ctx.fill(); }
    if (tw&&tw.haste>0){ ctx.strokeStyle='rgba(255,214,110,.55)'; ctx.lineWidth=1.5; ctx.beginPath(); ctx.ellipse(x,y+22,29*k,10*k,0,0,7); ctx.stroke(); }
    if (tw&&tw.chill<1){ ctx.fillStyle='rgba(170,225,255,.45)'; ctx.beginPath(); ctx.ellipse(x,y+22,31*k,11*k,0,0,7); ctx.fill(); }
    ctx.fillStyle='rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(x,y+22,27*k,9*k,0,0,7); ctx.fill();
    const sw=(type==='bell'?72:type==='oil'?64:66)*k;
    sprite(im,x,y+26,sw,false,ghost?0.6:null);
    if (tw&&tw.chill<1) frostIco(x-sw*0.34,y-sw*im.height/im.width*0.62+30);
    if (tw&&tw.branch) branchBadge(x+sw*0.34,y-sw*im.height/im.width*0.62+26,tw.branch,tw.type);
    // tower level: small gold chevrons (stars are kept for the level rating)
    if (lv>0){ for(let i=0;i<lv;i++){ const sx=x, sy=y+31-i*5;
      ctx.fillStyle='#ffcf4d'; ctx.strokeStyle='#5a3d10'; ctx.lineWidth=1.3; ctx.beginPath();
      ctx.moveTo(sx-8,sy-3); ctx.lineTo(sx,sy+2); ctx.lineTo(sx+8,sy-3); ctx.lineTo(sx+8,sy+1); ctx.lineTo(sx,sy+6); ctx.lineTo(sx-8,sy+1); ctx.closePath();
      ctx.fill(); ctx.stroke(); } }
    return; }
  const col=TOWERS[type].color;
  ctx.save(); if (ghost) ctx.globalAlpha=0.55;
  ctx.fillStyle='rgba(0,0,0,.22)'; ctx.beginPath(); ctx.ellipse(x,y+18*scale,18*scale,7*scale,0,0,7); ctx.fill();
  const g=ctx.createLinearGradient(x-14*scale,0,x+14*scale,0);
  g.addColorStop(0,shade(col,-18)); g.addColorStop(.5,shade(col,14)); g.addColorStop(1,shade(col,-24));
  ctx.fillStyle=g; roundRect(x-14*scale,y-14*scale,28*scale,32*scale,5*scale); ctx.fill();
  ctx.strokeStyle='rgba(60,50,35,.35)'; ctx.lineWidth=1;
  for(let i=1;i<3;i++){ ctx.beginPath(); ctx.moveTo(x-14*scale,y-14*scale+i*11*scale); ctx.lineTo(x+14*scale,y-14*scale+i*11*scale); ctx.stroke(); }
  ctx.fillStyle=shade(col,20); for(let i=-1;i<=1;i++) ctx.fillRect(x+i*10*scale-4*scale,y-22*scale,8*scale,8*scale);
  // emblem per type
  if (type==='archer'){ ctx.fillStyle='#3a3226'; ctx.fillRect(x-2.5*scale,y-8*scale,5*scale,11*scale); }
  else if (type==='catapult'){ ctx.strokeStyle='#4a3420'; ctx.lineWidth=3*scale; ctx.beginPath(); ctx.moveTo(x-7*scale,y+4*scale); ctx.lineTo(x+6*scale,y-7*scale); ctx.stroke(); ctx.fillStyle='#3a2a18'; ctx.beginPath(); ctx.arc(x+6*scale,y-7*scale,3.5*scale,0,7); ctx.fill(); }
  else { ctx.fillStyle='#bfe6f5'; ctx.beginPath(); for(let a=0;a<6;a++){ const an=a/6*Math.PI*2; ctx.lineTo(x+Math.cos(an)*6*scale,y-2*scale+Math.sin(an)*6*scale); } ctx.closePath(); ctx.fill(); }
  // banner
  ctx.fillStyle='#c0392b'; ctx.beginPath(); ctx.moveTo(x+12*scale,y-22*scale); ctx.lineTo(x+24*scale,y-19*scale); ctx.lineTo(x+12*scale,y-12*scale); ctx.closePath(); ctx.fill();
  ctx.strokeStyle='#6b4a1f'; ctx.lineWidth=1.5*scale; ctx.beginPath(); ctx.moveTo(x+12*scale,y-24*scale); ctx.lineTo(x+12*scale,y-10*scale); ctx.stroke();
  ctx.restore();
}
// a chilled tower: a small snowflake by its top
function frostIco(x,y){ ctx.save(); ctx.strokeStyle='#2a5a86'; ctx.lineWidth=4; ctx.lineCap='round';
  const arm=()=>{ ctx.beginPath(); for (let i=0;i<3;i++){ const a=i*Math.PI/3; ctx.moveTo(x-Math.cos(a)*6,y-Math.sin(a)*6); ctx.lineTo(x+Math.cos(a)*6,y+Math.sin(a)*6); } ctx.stroke(); };
  arm(); ctx.strokeStyle='#dff4ff'; ctx.lineWidth=2; arm(); ctx.restore(); }
function shade(hex,amt){ const n=parseInt(hex.slice(1),16); let r=(n>>16)+amt,g=((n>>8)&255)+amt,b=(n&255)+amt;
  r=Math.max(0,Math.min(255,r)); g=Math.max(0,Math.min(255,g)); b=Math.max(0,Math.min(255,b));
  return 'rgb('+r+','+g+','+b+')'; }
function drawKeep(x,y){ if (ART.keep){ ctx.fillStyle='rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(W-62,y+36,50,12,0,0,7); ctx.fill(); sprite(ART.keep,W-62,y+44,124); return; }
  ctx.fillStyle='rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(x,y+26,34,9,0,0,7); ctx.fill();
  ctx.fillStyle='#b9b2a2'; roundRect(x-30,y-28,60,54,4); ctx.fill();
  ctx.strokeStyle='rgba(90,80,60,.4)'; ctx.lineWidth=1; for(let i=1;i<4;i++){ ctx.beginPath(); ctx.moveTo(x-30,y-28+i*13); ctx.lineTo(x+30,y-28+i*13); ctx.stroke(); }
  ctx.fillStyle='#cdc6b6'; for(let i=-2;i<=2;i++) ctx.fillRect(x+i*12-4,y-38,8,10);
  ctx.fillStyle='#5a3d1e'; ctx.beginPath(); ctx.moveTo(x-12,y+26); ctx.lineTo(x-12,y-4); ctx.arc(x,y-4,12,Math.PI,0); ctx.lineTo(x+12,y+26); ctx.closePath(); ctx.fill();
  ctx.strokeStyle='#3a2710'; ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(x,y-16); ctx.lineTo(x,y+26); ctx.stroke();
  ctx.strokeStyle='#6b4a1f'; ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(x,y-38); ctx.lineTo(x,y-52); ctx.stroke();
  ctx.fillStyle='#c0392b'; ctx.beginPath(); ctx.moveTo(x,y-52); ctx.lineTo(x+16,y-48); ctx.lineTo(x,y-44); ctx.closePath(); ctx.fill(); }
function drawFoe(f){ const bob=Math.sin(f.wob)*1.5; const y=f.y+bob; const big=f.r; if (f.type==='jarl') jarlArt(); else if (f.type==='nightking') nightArt(); const im=ART[FOE_ART[f.type]||f.type];
  if (f.type==='nightking'&&f.hp>0) nightAura(f,y,false);
  if (f.riseT>0) riseDirt(f);
  if (f.chill) drawChill(f);
  if (f.type==='jarl'&&f.hp>0) jarlAura(f,y,false);
  if (im && f.fly){ // painted flyer: shadow on the road, body FLY_ALT above it
    const sw=big*4.4, sh=sw*im.height/im.width, fy=f.y-FLY_ALT+Math.sin(f.wob*0.5)*2.5;
    ctx.fillStyle='rgba(0,0,0,.20)'; ctx.beginPath(); ctx.ellipse(f.x,f.y+big*0.6,big*1.2,big*0.35,0,0,7); ctx.fill();
    if (f.slowT>0){ ctx.strokeStyle='rgba(190,235,255,.95)'; ctx.lineWidth=2; ctx.beginPath(); ctx.ellipse(f.x,f.y+big*0.6,big*1.4,big*0.45,0,0,7); ctx.stroke(); }
    const fsh=walkSheet('flyer'); if (fsh){ const n=WALK_FR.flyer, fw=fsh.width/n, fi=Math.floor(((f.wob||0)*0.9/(2*Math.PI))%1*n)%n;
      ctx.save(); ctx.translate(f.x,fy+sh*0.5); if ((f.face||1)<0) ctx.scale(-1,1); ctx.drawImage(fsh,fi*fw,0,fw,fsh.height,-sw/2,-sh,sw,sh); ctx.restore(); }
    else sprite(im,f.x,fy+sh*0.5,sw,(f.face||1)<0);
    if (f.flashT>0) hitFlash(f.x,fy,sw*0.3,sh*0.32,f.flashT/0.1);
    if (f.healT>0) healGlow(f.x,fy,big);
    drawBar(f,fy-sh*0.5-4,big*1.8); return; }
  if (im){ ctx.fillStyle='rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(f.x,f.y+big*0.9,big*1.05,big*0.38,0,0,7); ctx.fill();
    const sw=big*f.sw;
    if (f.slowT>0){ ctx.save(); ctx.globalAlpha=0.45; ctx.fillStyle='#9fd8ff'; ctx.beginPath(); ctx.ellipse(f.x,f.y+big*0.9,big*1.3,big*0.5,0,0,7); ctx.fill(); ctx.restore();
      ctx.strokeStyle='rgba(190,235,255,.95)'; ctx.lineWidth=2; ctx.beginPath(); ctx.ellipse(f.x,f.y+big*0.9,big*1.3,big*0.5,0,0,7); ctx.stroke(); }
    // rising from the grave: the body comes up out of the ground (clipped at the feet)
    const up=f.riseT>0?Math.max(0,f.riseT/FOES[f.type].rise.t):0;
    if (up>0){ ctx.save(); ctx.beginPath(); ctx.rect(f.x-sw,f.y+big*1.05-sw*3,sw*2,sw*3); ctx.clip(); ctx.translate(0,up*sw*im.height/im.width*0.8); }
    walkSprite(im,f,GAIT_OF[f.type]||'biped',f.x,f.y+big*1.05,sw,(f.face||1)<0,FOE_ART[f.type]||f.type);
    if (up>0) ctx.restore();
    if (f.type==='jarl') jarlAura(f,y,true);
    if (f.type==='nightking') nightAura(f,y,true);
    const sh=sw*im.height/im.width, top=f.y-sh*0.95+big*1.05-(f.walkT||0)*GAIT[GAIT_OF[f.type]||'biped'].hop*big;
    if (f.flashT>0) hitFlash(f.x,y+big*1.05-sh*0.45,sw*0.3,sh*0.36,f.flashT/0.1);
    if (f.healT>0) healGlow(f.x,y,big);
    drawBar(f,top-6,big*1.9); return; }
  if (f.type==='bat'){ drawBat(f); return; }
  if (f.type==='healer'){ drawHealer(f,y); return; }
  ctx.fillStyle='rgba(0,0,0,.22)'; ctx.beginPath(); ctx.ellipse(f.x,f.y+big-1,big*0.9,big*0.4,0,0,7); ctx.fill();
  // ears
  ctx.fillStyle=f.edge;
  ctx.beginPath(); ctx.moveTo(f.x-big+2,y-3); ctx.lineTo(f.x-big-6,y-9); ctx.lineTo(f.x-big+4,y+2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(f.x+big-2,y-3); ctx.lineTo(f.x+big+6,y-9); ctx.lineTo(f.x+big-4,y+2); ctx.fill();
  const g=ctx.createRadialGradient(f.x-4,y-4,2,f.x,y,big+2);
  g.addColorStop(0,shade(f.color,26)); g.addColorStop(1,shade(f.color,-28));
  ctx.fillStyle=g; ctx.beginPath(); ctx.arc(f.x,y,big,0,7); ctx.fill();
  ctx.lineWidth=2; ctx.strokeStyle=f.edge; ctx.stroke();
  ctx.fillStyle='#fff'; const ex=big*0.33; ctx.beginPath(); ctx.arc(f.x-ex,y-2,big*0.2,0,7); ctx.arc(f.x+ex,y-2,big*0.2,0,7); ctx.fill();
  ctx.fillStyle='#b01818'; ctx.beginPath(); ctx.arc(f.x-ex,y-2,big*0.09,0,7); ctx.arc(f.x+ex,y-2,big*0.09,0,7); ctx.fill();
  if (f.slowT>0){ ctx.strokeStyle='rgba(150,210,245,.9)'; ctx.lineWidth=2; ctx.beginPath(); ctx.arc(f.x,y,big+3,0,7); ctx.stroke(); }
  if (f.flashT>0) hitFlash(f.x,y,big,big,f.flashT/0.1);
  if (f.healT>0) healGlow(f.x,y,big);
  drawBar(f,f.y-big-10,big*1.8); }
// the Ice Jarl's frost aura: a cold glow around his body, a frost patch under his feet, a slowly turning ring of ice
// shards (the back half behind the sprite, the front half over it) and snow motes drifting up. No state: everything
// follows S.t; reduced motion keeps the glow and the frost patch only.
function jarlAura(f,y,front){ const r=f.r, cy=y-r*0.9, t=S.t, pulse=0.5+0.5*Math.sin(t*2.4+f.wob), fy=f.y+r*0.95;
  ctx.save();
  if (!front){
    // painted normally (not additive), so it still shows on the white glacier ground
    const g=ctx.createRadialGradient(f.x,cy,r*0.4,f.x,cy,r*2.6);
    g.addColorStop(0,'rgba(60,150,240,'+(0.6+0.15*pulse)+')'); g.addColorStop(0.55,'rgba(50,130,225,'+(0.3+0.1*pulse)+')'); g.addColorStop(1,'rgba(40,110,210,0)');
    ctx.fillStyle=g; ctx.beginPath(); ctx.arc(f.x,cy,r*2.6,0,7); ctx.fill();
    ctx.fillStyle='rgba(225,245,255,.75)'; ctx.strokeStyle='rgba(40,120,200,.9)'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.ellipse(f.x,fy,r*1.55,r*0.55,0,0,7); ctx.fill(); ctx.stroke(); }
  if (!RMOTION){
    ctx.fillStyle='#eefaff'; ctx.strokeStyle='#2468b0'; ctx.lineWidth=1.5; ctx.lineJoin='round';
    for (let i=0;i<6;i++){ const a=t*0.9+i*1.0472; if ((Math.sin(a)>0)!==!!front) continue;
      const ex=f.x+Math.cos(a)*r*1.5, ey=cy+r*0.45+Math.sin(a)*r*0.55, s=r*0.24;
      ctx.beginPath(); ctx.moveTo(ex,ey-s*1.6); ctx.lineTo(ex+s*0.55,ey); ctx.lineTo(ex,ey+s*0.7); ctx.lineTo(ex-s*0.55,ey); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    if (front){ ctx.fillStyle='#e4f6ff'; ctx.strokeStyle='rgba(36,104,176,.85)'; ctx.lineWidth=1;
      for (let i=0;i<8;i++){ const k=(t*0.45+i/8)%1, sx=f.x+Math.sin(i*2.39+t*1.3)*r*(0.6+0.7*((i*37)%10)/10);
        ctx.globalAlpha=0.9*(1-k)*Math.min(1,k*5); ctx.beginPath(); ctx.arc(sx,cy+r*0.8-k*r*2.6,r*(0.08+0.04*(i%3)),0,7); ctx.fill(); ctx.stroke(); } }
  }
  ctx.restore(); }
// the Night King's aura: a dark violet shroud with a pale grave-green core, a ring of ghost lights turning around him
// (the back half behind the sprite, the front half over it) and smoke wisps rising. Like jarlAura, state-free.
function nightAura(f,y,front){ const r=f.r, cy=y-r*0.9, t=S.t, pulse=0.5+0.5*Math.sin(t*2.1+f.wob), fy=f.y+r*0.95;
  ctx.save();
  if (!front){
    const g=ctx.createRadialGradient(f.x,cy,r*0.3,f.x,cy,r*2.7);
    g.addColorStop(0,'rgba(120,60,170,'+(0.55+0.15*pulse)+')'); g.addColorStop(0.55,'rgba(60,20,90,'+(0.35+0.1*pulse)+')'); g.addColorStop(1,'rgba(30,10,50,0)');
    ctx.fillStyle=g; ctx.beginPath(); ctx.arc(f.x,cy,r*2.7,0,7); ctx.fill();
    ctx.fillStyle='rgba(20,10,30,.6)'; ctx.strokeStyle='rgba(150,230,170,'+(0.5+0.3*pulse)+')'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.ellipse(f.x,fy,r*1.6,r*0.56,0,0,7); ctx.fill(); ctx.stroke(); }
  if (!RMOTION){
    for (let i=0;i<6;i++){ const a=-t*0.8+i*1.0472; if ((Math.sin(a)>0)!==!!front) continue;
      const ex=f.x+Math.cos(a)*r*1.55, ey=cy+r*0.4+Math.sin(a)*r*0.55;
      const gl=ctx.createRadialGradient(ex,ey,0,ex,ey,r*0.32); gl.addColorStop(0,'rgba(220,255,225,.95)'); gl.addColorStop(1,'rgba(120,220,150,0)');
      ctx.fillStyle=gl; ctx.beginPath(); ctx.arc(ex,ey,r*0.32,0,7); ctx.fill(); }
    if (front){ for (let i=0;i<6;i++){ const k=(t*0.4+i/6)%1, sx=f.x+Math.sin(i*2.1+t)*r*0.9;
        ctx.globalAlpha=0.55*(1-k)*Math.min(1,k*5); ctx.fillStyle='#2a1a38'; ctx.beginPath(); ctx.arc(sx,cy+r*0.6-k*r*2.4,r*(0.18+k*0.25),0,7); ctx.fill(); } }
  }
  ctx.restore(); }
// a revenant rising: a pale-green glow and a mound of grave earth at its feet
function riseDirt(f){ const k=Math.max(0,f.riseT/FOES[f.type].rise.t), r=f.r, fy=f.y+r*0.95;
  ctx.save(); ctx.fillStyle='rgba(150,240,170,'+(0.35*k)+')'; ctx.beginPath(); ctx.ellipse(f.x,fy,r*1.8,r*0.7,0,0,7); ctx.fill();
  ctx.fillStyle='#4a3a2a'; ctx.beginPath(); ctx.ellipse(f.x,fy,r*1.15,r*0.38,0,0,7); ctx.fill();
  ctx.fillStyle='#6a5640'; ctx.beginPath(); ctx.ellipse(f.x-r*0.2,fy-r*0.08,r*0.7,r*0.2,0,0,7); ctx.fill(); ctx.restore(); }
// a frost foe's chill: a faint icy ring on the ground (its reach over the towers); put out by fire: rising steam
function drawChill(f){ if (f.douseT>0){ for (let i=0;i<3;i++){ const k=((S.t*0.9+i/3)%1);
      ctx.fillStyle='rgba(235,240,245,'+(0.45*(1-k))+')'; ctx.beginPath(); ctx.arc(f.x+(i-1)*f.r*0.5,f.y-f.r*(1.2+k*1.6),f.r*(0.25+k*0.3),0,7); ctx.fill(); } return; }
  const c=f.chill, a=0.16+0.06*Math.sin(S.t*3+f.wob);
  ctx.fillStyle='rgba(120,190,245,'+(a*0.7)+')'; ctx.strokeStyle='rgba(50,130,205,'+(a*3)+')'; ctx.lineWidth=2; ctx.setLineDash([7,6]);
  ctx.beginPath(); ctx.ellipse(f.x,f.y+f.r*0.6,c.rad,c.rad*0.62,0,0,7); ctx.fill(); ctx.stroke(); ctx.setLineDash([]); }
// HP bar plus small resist icons at its left end: grey shield = armor, violet star = magic resist
function drawBar(f,top,w){ if (f.noBar) return;
  const hpw=w*Math.max(0,f.hp/f.maxHp);
  ctx.fillStyle='rgba(0,0,0,.55)'; ctx.fillRect(f.x-w/2,top,w,4);
  ctx.fillStyle=hpw>w*.4?'#9fe07a':'#ff6b6b'; ctx.fillRect(f.x-w/2,top,hpw,4);
  // a shieldbearer's shield: a bronze bar right above the HP bar while it holds
  if (f.shield>0&&f.maxShield>0){ ctx.fillStyle='rgba(0,0,0,.55)'; ctx.fillRect(f.x-w/2,top-4,w,3); ctx.fillStyle='#e0a83a'; ctx.fillRect(f.x-w/2,top-4,w*f.shield/f.maxShield,3); }
  let ix=f.x-w/2-6; const iy=top+2;
  if (f.armor>0){ shieldIco(ix,iy); ix-=10; }
  if (f.mr>0) starIco(ix,iy); }
function shieldIco(x,y){ ctx.fillStyle='#d9d4c6'; ctx.strokeStyle='#3a352c'; ctx.lineWidth=1.2; ctx.beginPath();
  ctx.moveTo(x-4,y-4); ctx.lineTo(x+4,y-4); ctx.lineTo(x+4,y); ctx.quadraticCurveTo(x+3,y+4,x,y+5.5); ctx.quadraticCurveTo(x-3,y+4,x-4,y); ctx.closePath(); ctx.fill(); ctx.stroke(); }
function starIco(x,y){ ctx.fillStyle='#c49bff'; ctx.strokeStyle='#3a2160'; ctx.lineWidth=1.2; ctx.beginPath();
  for(let a=0;a<8;a++){ const rr=a%2?2:5, an=-Math.PI/2+a*Math.PI/4; ctx.lineTo(x+Math.cos(an)*rr,y+Math.sin(an)*rr); }
  ctx.closePath(); ctx.fill(); ctx.stroke(); }
function healGlow(x,y,r){ ctx.save(); ctx.globalAlpha=0.55; ctx.strokeStyle='#8dff9a'; ctx.lineWidth=2.5;
  ctx.beginPath(); ctx.arc(x,y,r+4,0,7); ctx.stroke(); ctx.restore(); }
// flyer: shadow on the road, body FLY_ALT higher, flapping wings
function drawBat(f){ const big=f.r, x=f.x, y=f.y-FLY_ALT+Math.sin(f.wob*0.5)*2, flap=Math.sin(f.wob)*0.5+0.5;
  ctx.fillStyle='rgba(0,0,0,.20)'; ctx.beginPath(); ctx.ellipse(x,f.y+big*0.6,big*1.2,big*0.35,0,0,7); ctx.fill();
  if (f.slowT>0){ ctx.strokeStyle='rgba(190,235,255,.95)'; ctx.lineWidth=2; ctx.beginPath(); ctx.ellipse(x,f.y+big*0.6,big*1.4,big*0.45,0,0,7); ctx.stroke(); }
  ctx.fillStyle=shade(f.color,-10); ctx.strokeStyle=f.edge; ctx.lineWidth=1.5;
  for (const s of [-1,1]){ const tip=y-big*(0.2+flap*0.9);
    ctx.beginPath(); ctx.moveTo(x+s*big*0.4,y-2); ctx.lineTo(x+s*big*2.1,tip); ctx.lineTo(x+s*big*1.7,y+big*0.2);
    ctx.lineTo(x+s*big*1.25,y-big*0.05); ctx.lineTo(x+s*big*0.9,y+big*0.45); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  const g=ctx.createRadialGradient(x-3,y-3,1,x,y,big); g.addColorStop(0,shade(f.color,30)); g.addColorStop(1,shade(f.color,-25));
  ctx.fillStyle=g; ctx.beginPath(); ctx.ellipse(x,y,big*0.62,big*0.78,0,0,7); ctx.fill(); ctx.stroke();
  ctx.fillStyle=f.edge; ctx.beginPath(); ctx.moveTo(x-big*0.5,y-big*0.5); ctx.lineTo(x-big*0.32,y-big*1.05); ctx.lineTo(x-big*0.08,y-big*0.62);
  ctx.moveTo(x+big*0.5,y-big*0.5); ctx.lineTo(x+big*0.32,y-big*1.05); ctx.lineTo(x+big*0.08,y-big*0.62); ctx.fill();
  ctx.fillStyle='#ffd24a'; ctx.beginPath(); ctx.arc(x-big*0.22,y-big*0.2,big*0.13,0,7); ctx.arc(x+big*0.22,y-big*0.2,big*0.13,0,7); ctx.fill();
  if (f.healT>0) healGlow(x,y,big);
  drawBar(f,y-big*1.25-6,big*1.8); }
// healer: hooded robe, staff with a glowing green charm
function drawHealer(f,y){ const big=f.r, x=f.x, fc=f.face||1;
  ctx.fillStyle='rgba(0,0,0,.22)'; ctx.beginPath(); ctx.ellipse(x,f.y+big-1,big*1.0,big*0.4,0,0,7); ctx.fill();
  if (f.slowT>0){ ctx.strokeStyle='rgba(190,235,255,.95)'; ctx.lineWidth=2; ctx.beginPath(); ctx.ellipse(x,f.y+big-1,big*1.25,big*0.5,0,0,7); ctx.stroke(); }
  // staff
  ctx.strokeStyle='#5a3d1e'; ctx.lineWidth=2.5; ctx.beginPath(); ctx.moveTo(x+fc*big*0.85,y+big*0.9); ctx.lineTo(x+fc*big*0.85,y-big*1.25); ctx.stroke();
  const pulse=0.6+0.4*Math.sin(f.wob*0.6);
  ctx.fillStyle='rgba(120,255,140,'+(0.35*pulse)+')'; ctx.beginPath(); ctx.arc(x+fc*big*0.85,y-big*1.35,big*0.55,0,7); ctx.fill();
  ctx.fillStyle='#7dff8e'; ctx.strokeStyle='#1f5a28'; ctx.lineWidth=1.2; ctx.beginPath(); ctx.arc(x+fc*big*0.85,y-big*1.35,big*0.24,0,7); ctx.fill(); ctx.stroke();
  // robe
  const g=ctx.createLinearGradient(x-big,0,x+big,0); g.addColorStop(0,shade(f.color,-26)); g.addColorStop(.5,shade(f.color,18)); g.addColorStop(1,shade(f.color,-30));
  ctx.fillStyle=g; ctx.strokeStyle=f.edge; ctx.lineWidth=1.8; ctx.beginPath();
  ctx.moveTo(x-big*0.85,y+big*0.95); ctx.lineTo(x-big*0.55,y-big*0.35); ctx.quadraticCurveTo(x,y-big*1.45,x+big*0.55,y-big*0.35);
  ctx.lineTo(x+big*0.85,y+big*0.95); ctx.closePath(); ctx.fill(); ctx.stroke();
  // face in the hood
  ctx.fillStyle='#2a2014'; ctx.beginPath(); ctx.ellipse(x+fc*big*0.06,y-big*0.32,big*0.34,big*0.3,0,0,7); ctx.fill();
  ctx.fillStyle='#ffe27a'; ctx.beginPath(); ctx.arc(x+fc*big*0.06-big*0.13,y-big*0.34,big*0.07,0,7); ctx.arc(x+fc*big*0.06+big*0.13,y-big*0.34,big*0.07,0,7); ctx.fill();
  // satchel strap with a green cross
  ctx.fillStyle='#e9e2c8'; ctx.fillRect(x-big*0.18,y+big*0.15,big*0.36,big*0.36);
  ctx.fillStyle='#3aa64a'; ctx.fillRect(x-big*0.05,y+big*0.19,big*0.1,big*0.28); ctx.fillRect(x-big*0.14,y+big*0.28,big*0.28,big*0.1);
  if (f.healT>0) healGlow(x,y,big);
  drawBar(f,y-big*1.95-4,big*1.8); }
function drawShot(p){ if (p.kind==='stone'){ const k=Math.min(1,p.t0/p.dur); const arc=Math.sin(k*Math.PI)*34;
    ctx.fillStyle=p.st.burn?'#c8401c':'#4a3a28'; ctx.beginPath(); ctx.arc(p.x,p.y-arc,p.st.stun?8:5,0,7); ctx.fill();
    if (p.st.burn){ ctx.fillStyle='rgba(255,170,60,.8)'; ctx.beginPath(); ctx.arc(p.x,p.y-arc-3,3,0,7); ctx.fill(); } return; }
  if (p.kind==='oil'){ const k=Math.min(1,p.t0/p.dur); const arc=Math.sin(k*Math.PI)*22;
    ctx.fillStyle=p.st.tarSlow?'#1e1a14':'#d98a2a'; ctx.beginPath(); ctx.ellipse(p.x,p.y-arc,5,3.5,0,0,7); ctx.fill(); return; }
  ctx.save(); ctx.translate(p.x,p.y); ctx.rotate(p.ang);
  if (p.kind==='frost'&&p.lance){ ctx.fillStyle='#e6f7ff'; ctx.strokeStyle='#5aa9d6'; ctx.lineWidth=1.5; ctx.beginPath(); ctx.moveTo(12,0); ctx.lineTo(-10,-4); ctx.lineTo(-6,0); ctx.lineTo(-10,4); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); return; }
  if (p.kind==='frost'){ ctx.fillStyle='#bfe6f5'; ctx.beginPath(); ctx.arc(2,0,p.area?5.5:4,0,7); ctx.fill();
    ctx.strokeStyle='rgba(160,220,250,.8)'; ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(-8,0); ctx.lineTo(2,0); ctx.stroke(); ctx.restore(); return; }
  ctx.strokeStyle='#5a3d1e'; ctx.lineWidth=2.5; ctx.beginPath(); ctx.moveTo(-10,0); ctx.lineTo(6,0); ctx.stroke();
  ctx.fillStyle='#d7d2c4'; ctx.beginPath(); ctx.moveTo(10,0); ctx.lineTo(4,-4); ctx.lineTo(4,4); ctx.closePath(); ctx.fill();
  ctx.restore(); }

// ---- procedural level backgrounds (region-tinted ground, road along the paths, props off the road) ----
function rng(seed){ let s=(seed>>>0)||1; return ()=>{ s=(Math.imul(s,1664525)+1013904223)>>>0; return s/4294967296; }; }
function newCanvas(w,h){ const c=document.createElement('canvas'); c.width=w; c.height=h; return c; }
function strokePaths(g,paths,width,col){ g.lineCap='round'; g.lineJoin='round'; g.strokeStyle=col; g.lineWidth=width;
  for (const p of paths){ g.beginPath(); g.moveTo(p[0].x,p[0].y); for (let i=1;i<p.length;i++) g.lineTo(p[i].x,p[i].y); g.stroke(); } }
// Road mask of a level: white road (0.8 tile wide) on black, optional build plots in grey.
// Used to paint the level backgrounds: window.__LK.roadMask(id, {scale:2}) (with ?debug=1 in the URL).
function roadMask(levelId,opts){ opts=opts||{}; const lv=levelById(levelId), k=opts.scale||1;
  const c=newCanvas(Math.round(W*k),Math.round(H*k)), g=c.getContext('2d'); g.setTransform(k,0,0,k,0,0);
  if (opts.bg!==null){ g.fillStyle=opts.bg||'#000'; g.fillRect(0,0,W,H); }
  strokePaths(g,lv.paths.map(toPts),TILE*(opts.width||0.8),opts.fg||'#fff');
  if (opts.spots){ g.fillStyle=opts.spotColor||'#808080'; for (const [c2,r2] of lv.spots){ g.beginPath(); g.ellipse(px(c2),py(r2)+4,28,19,0,0,7); g.fill(); } }
  return c; }

function buildBg(lv){
  const c=newCanvas(W*RES,H*RES), g=c.getContext('2d'); g.setTransform(RES,0,0,RES,0,0);
  const st=REGION_STYLE[lv.region]||REGION_STYLE.meadow, R=rng(lv.id*7919+101);
  const paths=lv.paths.map(toPts), spots=lv.spots.map(([sc,sr])=>({x:px(sc),y:py(sr)}));
  const gate=paths[0][paths[0].length-1], entries=lv.paths.map(entryInfo);
  // is a prop of radius rad at (x,y) clear of the road, the plots, the keep and the caves?
  const free=(x,y,rad)=>{ if (distToPaths(paths,x,y)<TILE*0.5+rad) return false;
    for (const s of spots) if (Math.hypot(s.x-x,(s.y-y)*1.2)<TILE*0.62+rad) return false;
    if (x>W-150-rad && Math.abs(y-gate.y)<120+rad) return false;
    for (const e of entries) if (Math.hypot(e.x-x,e.y-y)<64+rad) return false;
    return true; };
  const place=(n,radFn,draw)=>{ let k=0; for (let tries=0;tries<n*12&&k<n;tries++){ const x=R()*W,y=R()*H,rad=radFn();
    if (free(x,y,rad)){ draw(x,y,rad); k++; } } };
  // ground
  const gr=g.createLinearGradient(0,0,W*0.3,H); gr.addColorStop(0,st.g1); gr.addColorStop(1,st.g2);
  g.fillStyle=gr; g.fillRect(0,0,W,H);
  for (let i=0;i<70;i++){ const x=R()*W,y=R()*H,r=40+R()*130, col=st.blot[i%st.blot.length];
    const rg=g.createRadialGradient(x,y,0,x,y,r); rg.addColorStop(0,hexA(col,0.35)); rg.addColorStop(1,hexA(col,0));
    g.fillStyle=rg; g.fillRect(x-r,y-r,r*2,r*2); }
  // region ground features that sit under the road
  if (lv.region==='marsh') place(9,()=>26+R()*34,(x,y,r)=>pond(g,x,y,r,R));
  if (lv.region==='ruins') place(7,()=>34+R()*22,(x,y,r)=>flagstones(g,x,y,r,R));
  if (lv.region==='snow') place(4,()=>24+R()*20,(x,y,r)=>ice(g,x,y,r,R));
  if (lv.region==='desert') place(26,()=>22+R()*26,(x,y,r)=>dune(g,x,y,r));
  if (lv.region==='glacier') place(8,()=>28+R()*26,(x,y,r)=>ice(g,x,y,r,R));
  // fine texture
  for (let i=0;i<900;i++){ const x=R()*W,y=R()*H; g.fillStyle=R()<0.5?'rgba(0,0,0,.05)':'rgba(255,255,255,.05)'; g.fillRect(x,y,2,2); }
  // road: soft shadow, edge, body, lighter crown, wheel ruts, then pebble texture clipped to the road
  strokePaths(g,paths,TILE*0.98,'rgba(0,0,0,.16)');
  strokePaths(g,paths,TILE*0.84,st.road[0]);
  strokePaths(g,paths,TILE*0.70,st.road[1]);
  strokePaths(g,paths,TILE*0.44,hexA(st.road[2],0.8));
  strokePaths(g,paths,TILE*0.36,hexA(st.road[0],0.22)); strokePaths(g,paths,TILE*0.30,hexA(st.road[2],0.9));
  const tex=newCanvas(W*RES,H*RES), tg=tex.getContext('2d'); tg.setTransform(RES,0,0,RES,0,0);
  if (lv.region==='ruins'){ // cobbles
    for (let y=0;y<H;y+=11) for (let x=(y/11%2)*7;x<W;x+=14){ tg.fillStyle=R()<0.5?'rgba(40,36,30,.35)':'rgba(170,160,145,.28)';
      roundRectOn(tg,x+R()*2,y+R()*2,11,8,3); tg.fill(); } }
  for (let i=0;i<2600;i++){ const x=R()*W,y=R()*H,r=0.8+R()*2.2; tg.fillStyle=R()<0.55?hexA(st.road[0],0.55):'rgba(255,245,220,.25)';
    tg.beginPath(); tg.arc(x,y,r,0,7); tg.fill(); }
  if (lv.region==='marsh') for (let i=0;i<60;i++){ const x=R()*W,y=R()*H; tg.fillStyle='rgba(70,90,95,.45)'; tg.beginPath(); tg.ellipse(x,y,6+R()*8,3+R()*3,0,0,7); tg.fill(); }
  if (lv.region==='snow') for (let i=0;i<500;i++){ const x=R()*W,y=R()*H; tg.fillStyle='rgba(255,255,255,.55)'; tg.beginPath(); tg.arc(x,y,1+R()*2.5,0,7); tg.fill(); }
  tg.globalCompositeOperation='destination-in'; tg.setTransform(1,0,0,1,0,0);
  tg.drawImage(roadMask(lv.id,{scale:RES,bg:null,width:0.72}),0,0);
  g.setTransform(1,0,0,1,0,0); g.drawImage(tex,0,0); g.setTransform(RES,0,0,RES,0,0);
  // props, by region
  const tufts=(n,col)=>place(n,()=>4,(x,y)=>tuft(g,x,y,3+R()*4,col));
  if (lv.region==='meadow'){ tufts(170,st.tuft);
    place(26,()=>8,(x,y)=>flowers(g,x,y,R,['#ffd84a','#f04a4a','#ffffff','#b48cff'][Math.floor(R()*4)]));
    place(9,()=>14+R()*8,(x,y,r)=>bush(g,x,y,r,'#3f6e2c','#5e9443'));
    place(6,()=>8+R()*6,(x,y,r)=>rock(g,x,y,r,st.stone,false));
    place(2,()=>34,(x,y,r)=>treeCluster(g,x,y,r,R,['#2f5a26','#3f7431','#5a9444'],2)); }
  else if (lv.region==='forest'){ tufts(90,st.tuft);
    place(14,()=>36+R()*16,(x,y,r)=>treeCluster(g,x,y,r,R,['#1f3d1c','#2d5a28','#477d3a'],3+Math.floor(R()*3)));
    place(10,()=>18,(x,y,r)=>treeCluster(g,x,y,r,R,['#1f3d1c','#2d5a28','#477d3a'],1));
    place(5,()=>9,(x,y)=>stump(g,x,y));
    place(18,()=>8,(x,y)=>fern(g,x,y,R));
    place(6,()=>7,(x,y,r)=>rock(g,x,y,r,st.stone,false)); }
  else if (lv.region==='marsh'){ tufts(70,st.tuft);
    place(34,()=>10,(x,y)=>reeds(g,x,y,R));
    place(6,()=>16,(x,y,r)=>bush(g,x,y,r,'#3b4a2a','#5b6b3a'));
    place(5,()=>22,(x,y,r)=>treeCluster(g,x,y,r,R,['#2e3d24','#46583a','#62754c'],1));
    place(5,()=>6,(x,y,r)=>rock(g,x,y,r,st.stone,false)); }
  else if (lv.region==='snow'){
    place(16,()=>18+R()*14,(x,y,r)=>drift(g,x,y,r));
    place(14,()=>16+R()*8,(x,y,r)=>pine(g,x,y,r,true));
    place(5,()=>30,(x,y,r)=>{ for (let i=0;i<3;i++) pine(g,x+(R()-0.5)*r*1.4,y+(R()-0.5)*r,14+R()*6,true); });
    place(12,()=>8+R()*8,(x,y,r)=>rock(g,x,y,r,st.stone,true));
    tufts(30,st.tuft); }
  else if (lv.region==='ruins'){ tufts(80,st.tuft);
    place(8,()=>30,(x,y)=>wallPiece(g,x,y,R));
    place(16,()=>10,(x,y)=>rubble(g,x,y,R,st.stone));
    place(5,()=>16,(x,y,r)=>bush(g,x,y,r,'#4b5a36','#6b7a48'));
    place(3,()=>20,(x,y)=>deadTree(g,x,y,R)); }
  else if (lv.region==='coast'){ tufts(90,st.tuft);
    place(6,()=>30+R()*20,(x,y,r)=>tidePool(g,x,y,r,R));
    place(14,()=>10,(x,y)=>rubble(g,x,y,R,st.stone));
    place(6,()=>16,(x,y,r)=>bush(g,x,y,r,'#5d7a3e','#86a05a'));
    place(4,()=>18,(x,y)=>driftwood(g,x,y,R)); }
  else if (lv.region==='dark'){
    place(10,()=>14+R()*10,(x,y,r)=>lavaCrack(g,x,y,r,R));
    place(7,()=>14,(x,y,r)=>spire(g,x,y,r*1.6));
    place(16,()=>10,(x,y)=>rubble(g,x,y,R,st.stone));
    place(3,()=>20,(x,y)=>deadTree(g,x,y,R)); }
  else if (lv.region==='desert'){ tufts(40,st.tuft);
    place(9,()=>14,(x,y,r)=>cactus(g,x,y,r));
    place(12,()=>10,(x,y)=>rubble(g,x,y,R,st.stone));
    place(5,()=>14,(x,y)=>bones(g,x,y,R));
    place(3,()=>26,(x,y)=>sandPillar(g,x,y,R)); }
  else if (lv.region==='glacier'){
    place(14,()=>16+R()*12,(x,y,r)=>drift(g,x,y,r));
    place(10,()=>12+R()*6,(x,y,r)=>crystal(g,x,y,r,R));
    place(12,()=>8+R()*8,(x,y,r)=>rock(g,x,y,r,st.stone,true));
    tufts(20,st.tuft); }
  else if (lv.region==='barrow'){ tufts(70,st.tuft);
    place(7,()=>26+R()*14,(x,y,r)=>barrowMound(g,x,y,r));
    place(6,()=>14,(x,y)=>standingStone(g,x,y,R));
    place(9,()=>10,(x,y)=>rubble(g,x,y,R,st.stone));
    place(6,()=>14,(x,y)=>bones(g,x,y,R));
    place(4,()=>14,(x,y)=>deadTree(g,x,y,R)); }
  // soft vignette
  const vg=g.createRadialGradient(W/2,H/2,H*0.45,W/2,H/2,W*0.62); vg.addColorStop(0,'rgba(0,0,0,0)'); vg.addColorStop(1,'rgba(0,0,0,.22)');
  g.fillStyle=vg; g.fillRect(0,0,W,H);
  return c; }
function hexA(hex,a){ if (hex[0]!=='#') return hex; const n=parseInt(hex.slice(1),16); return 'rgba('+(n>>16)+','+((n>>8)&255)+','+(n&255)+','+a+')'; }
function roundRectOn(g,x,y,w,h,r){ g.beginPath(); g.moveTo(x+r,y); g.arcTo(x+w,y,x+w,y+h,r); g.arcTo(x+w,y+h,x,y+h,r); g.arcTo(x,y+h,x,y,r); g.arcTo(x,y,x+w,y,r); g.closePath(); }
function tuft(g,x,y,s,col){ g.strokeStyle=col; g.lineWidth=1.6; g.lineCap='round'; g.beginPath();
  g.moveTo(x,y); g.lineTo(x,y-s); g.moveTo(x-2,y); g.lineTo(x-3.5,y-s*0.8); g.moveTo(x+2,y); g.lineTo(x+3.5,y-s*0.8); g.stroke(); }
function flowers(g,x,y,R,col){ for (let i=0;i<4;i++){ const fx=x+(R()-0.5)*16,fy=y+(R()-0.5)*10;
  g.fillStyle='rgba(30,60,20,.5)'; g.beginPath(); g.arc(fx+1,fy+1.5,2.6,0,7); g.fill();
  g.fillStyle=col; g.beginPath(); g.arc(fx,fy,2.4,0,7); g.fill(); g.fillStyle='#f6d36a'; g.beginPath(); g.arc(fx,fy,0.9,0,7); g.fill(); } }
function bush(g,x,y,r,dark,light){ g.fillStyle='rgba(0,0,0,.22)'; g.beginPath(); g.ellipse(x+3,y+r*0.55,r*1.1,r*0.5,0,0,7); g.fill();
  for (const [ox,oy,k,col] of [[-r*0.45,0,0.7,dark],[r*0.45,0.1*r,0.68,dark],[0,-r*0.25,0.8,dark],[-r*0.2,-r*0.35,0.5,light],[r*0.25,-r*0.1,0.42,light]]){
    g.fillStyle=col; g.beginPath(); g.arc(x+ox,y+oy,r*k,0,7); g.fill(); } }
function rock(g,x,y,r,cols,snowy){ g.fillStyle='rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(x+2,y+r*0.45,r*1.1,r*0.45,0,0,7); g.fill();
  g.fillStyle=cols[1]; g.beginPath(); g.moveTo(x-r,y+r*0.3); g.lineTo(x-r*0.7,y-r*0.5); g.lineTo(x+r*0.1,y-r*0.8); g.lineTo(x+r,y-r*0.2); g.lineTo(x+r*0.8,y+r*0.4); g.closePath(); g.fill();
  g.fillStyle=cols[0]; g.beginPath(); g.moveTo(x-r*0.7,y-r*0.5); g.lineTo(x+r*0.1,y-r*0.8); g.lineTo(x+r*0.5,y-r*0.3); g.lineTo(x-r*0.4,y-r*0.05); g.closePath(); g.fill();
  if (snowy){ g.fillStyle='#ffffff'; g.beginPath(); g.moveTo(x-r*0.75,y-r*0.45); g.quadraticCurveTo(x,y-r*1.05,x+r*0.7,y-r*0.35); g.quadraticCurveTo(x,y-r*0.45,x-r*0.75,y-r*0.45); g.fill(); } }
function treeCluster(g,x,y,r,R,cols,n){ const trees=[]; for (let i=0;i<n;i++){ const a=R()*7, d=n>1?R()*r*0.7:0; trees.push([x+Math.cos(a)*d,y+Math.sin(a)*d*0.7,(n>1?14:16)+R()*8]); }
  trees.sort((a,b)=>a[1]-b[1]);
  for (const [tx,ty,tr] of trees){ g.fillStyle='rgba(0,0,0,.28)'; g.beginPath(); g.ellipse(tx+tr*0.35,ty+tr*0.55,tr*1.05,tr*0.55,0,0,7); g.fill(); }
  for (const [tx,ty,tr] of trees){ g.fillStyle='#4a3420'; g.fillRect(tx-2,ty,4,tr*0.45);
    g.fillStyle=cols[0]; g.beginPath(); g.arc(tx,ty-tr*0.2,tr,0,7); g.fill();
    g.fillStyle=cols[1]; g.beginPath(); g.arc(tx-tr*0.18,ty-tr*0.38,tr*0.74,0,7); g.fill();
    g.fillStyle=cols[2]; g.beginPath(); g.arc(tx-tr*0.35,ty-tr*0.55,tr*0.38,0,7); g.fill(); } }
function stump(g,x,y){ g.fillStyle='rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(x+2,y+4,9,4,0,0,7); g.fill();
  g.fillStyle='#5a3d22'; g.fillRect(x-7,y-4,14,8); g.fillStyle='#b48a5a'; g.beginPath(); g.ellipse(x,y-4,7,3.5,0,0,7); g.fill();
  g.strokeStyle='#7a5530'; g.lineWidth=1; g.beginPath(); g.ellipse(x,y-4,4,2,0,0,7); g.stroke(); }
function fern(g,x,y,R){ g.strokeStyle='#3d7a33'; g.lineWidth=1.6; g.lineCap='round';
  for (let i=0;i<5;i++){ const a=-Math.PI/2+(i-2)*0.5; g.beginPath(); g.moveTo(x,y); g.quadraticCurveTo(x+Math.cos(a)*6,y+Math.sin(a)*8,x+Math.cos(a)*11,y+Math.sin(a)*9+3); g.stroke(); } }
function reeds(g,x,y,R){ g.lineCap='round'; for (let i=0;i<6;i++){ const ox=(R()-0.5)*12, h=10+R()*12, lean=(R()-0.5)*5;
  g.strokeStyle=R()<0.5?'#6f7f3c':'#8a9450'; g.lineWidth=1.5; g.beginPath(); g.moveTo(x+ox,y); g.quadraticCurveTo(x+ox,y-h*0.6,x+ox+lean,y-h); g.stroke();
  if (R()<0.5){ g.fillStyle='#6b4a2a'; g.beginPath(); g.ellipse(x+ox+lean,y-h-2,1.8,4,0,0,7); g.fill(); } } }
function pond(g,x,y,r,R){ const blobs=[]; for (let i=0;i<3;i++) blobs.push([x+(R()-0.5)*r*0.9,y+(R()-0.5)*r*0.5,r*(0.55+R()*0.4),r*(0.35+R()*0.25)]);
  g.fillStyle='#3c4a30'; for (const [bx,by,rx,ry] of blobs){ g.beginPath(); g.ellipse(bx,by,rx+4,ry+3,0,0,7); g.fill(); }
  g.fillStyle='#3e5f63'; for (const [bx,by,rx,ry] of blobs){ g.beginPath(); g.ellipse(bx,by,rx,ry,0,0,7); g.fill(); }
  g.fillStyle='rgba(150,190,190,.35)'; for (const [bx,by,rx,ry] of blobs){ g.beginPath(); g.ellipse(bx-rx*0.25,by-ry*0.35,rx*0.4,ry*0.18,0,0,7); g.fill(); }
  for (let i=0;i<3;i++){ const [bx,by,rx,ry]=blobs[i]; const lx=bx+(R()-0.5)*rx, ly=by+(R()-0.5)*ry*0.8;
    g.fillStyle='#5f8a3c'; g.beginPath(); g.arc(lx,ly,3.5,0.4,Math.PI*2); g.lineTo(lx,ly); g.fill(); } }
function flagstones(g,x,y,r,R){ const n=Math.round(r/9); for (let i=-n;i<n;i++) for (let j=-n;j<n;j++){
  const sx=x+i*12+(j%2)*6, sy=y+j*9; if (Math.hypot(sx-x,(sy-y)*1.3)>r||R()<0.22) continue;
  g.fillStyle=R()<0.5?'#8f8a7c':'#a39e8f'; roundRectOn(g,sx,sy,11,8,2); g.fill(); g.fillStyle='rgba(0,0,0,.15)'; g.fillRect(sx,sy+7,11,1.5); } }
function ice(g,x,y,r,R){ g.fillStyle='rgba(160,200,230,.55)'; g.beginPath(); g.ellipse(x,y,r,r*0.55,0,0,7); g.fill();
  g.strokeStyle='rgba(255,255,255,.8)'; g.lineWidth=1.5; g.beginPath(); g.moveTo(x-r*0.5,y-r*0.1); g.lineTo(x+r*0.2,y-r*0.25); g.moveTo(x-r*0.1,y+r*0.15); g.lineTo(x+r*0.5,y); g.stroke(); }
function drift(g,x,y,r){ g.fillStyle='rgba(120,150,185,.35)'; g.beginPath(); g.ellipse(x+2,y+r*0.25,r*1.05,r*0.38,0,0,7); g.fill();
  g.fillStyle='#ffffff'; g.beginPath(); g.ellipse(x,y,r,r*0.36,0,Math.PI,0); g.quadraticCurveTo(x,y+r*0.25,x-r,y); g.fill();
  g.fillStyle='rgba(200,220,240,.8)'; g.beginPath(); g.ellipse(x+r*0.2,y-r*0.05,r*0.5,r*0.12,0,0,7); g.fill(); }
function pine(g,x,y,r,snowy){ g.fillStyle='rgba(60,80,110,.28)'; g.beginPath(); g.ellipse(x+r*0.4,y+r*0.2,r*0.9,r*0.35,0,0,7); g.fill();
  g.fillStyle='#4a3420'; g.fillRect(x-2,y-r*0.3,4,r*0.5);
  for (let i=0;i<3;i++){ const w=r*(0.95-i*0.25), top=y-r*(0.5+i*0.55), base=y-r*(0.1+i*0.5);
    g.fillStyle=i%2?'#2c5236':'#24452d'; g.beginPath(); g.moveTo(x-w,base); g.lineTo(x,top-r*0.25); g.lineTo(x+w,base); g.closePath(); g.fill();
    g.fillStyle='rgba(255,255,255,.12)'; g.beginPath(); g.moveTo(x,top-r*0.25); g.lineTo(x+w,base); g.lineTo(x+w*0.3,base); g.closePath(); g.fill();
    if (snowy){ g.fillStyle='#f4f8fc'; g.beginPath(); g.moveTo(x-w*0.9,base-1); g.quadraticCurveTo(x,base-r*0.28,x+w*0.9,base-1); g.quadraticCurveTo(x,base-r*0.12,x-w*0.9,base-1); g.fill(); } }
  if (snowy){ g.fillStyle='#ffffff'; g.beginPath(); g.arc(x,y-r*1.85,r*0.14,0,7); g.fill(); } }
function wallPiece(g,x,y,R){ const n=3+Math.floor(R()*3), bw=12, bh=8; g.fillStyle='rgba(0,0,0,.28)'; g.fillRect(x-n*bw/2+4,y+2,n*bw,7);
  for (let i=0;i<n;i++){ const rows=1+Math.floor(R()*3)+(i===0||i===n-1?0:1);
    for (let j=0;j<rows;j++){ const bx=x-n*bw/2+i*bw+(j%2?3:0), by=y-j*bh-bh;
      g.fillStyle=R()<0.5?'#a39d8e':'#b8b2a3'; g.fillRect(bx,by,bw-1,bh-1); g.fillStyle='rgba(0,0,0,.18)'; g.fillRect(bx,by+bh-2.5,bw-1,1.5);
      g.fillStyle='rgba(255,255,255,.18)'; g.fillRect(bx,by,bw-1,1.5); } }
  g.fillStyle='rgba(80,110,50,.55)'; g.beginPath(); g.ellipse(x-n*bw/2+4,y-2,5,2.5,0,0,7); g.fill(); }
// coast and dark realm props (level backgrounds and world map)
function tidePool(g,x,y,r,R){ g.fillStyle='rgba(225,205,150,.9)'; g.beginPath(); g.ellipse(x,y,r*1.15,r*0.62,0,0,7); g.fill();
  g.fillStyle='#3f86a0'; g.beginPath(); g.ellipse(x,y,r*0.85,r*0.42,0,0,7); g.fill();
  g.fillStyle='rgba(190,235,245,.55)'; g.beginPath(); g.ellipse(x-r*0.25,y-r*0.12,r*0.35,r*0.1,0,0,7); g.fill();
  for (let i=0;i<3;i++){ g.fillStyle='#8f897b'; g.beginPath(); g.arc(x+(R()-0.5)*r*1.6,y+(R()-0.5)*r*0.7,2+R()*3,0,7); g.fill(); } }
function driftwood(g,x,y,R){ const a=(R()-0.5)*0.8; g.save(); g.translate(x,y); g.rotate(a);
  g.fillStyle='rgba(0,0,0,.2)'; g.fillRect(-15,3,32,4); g.fillStyle='#b9a585'; roundRectOn(g,-16,-3,32,6,3); g.fill();
  g.strokeStyle='#7d6b50'; g.lineWidth=1.2; g.beginPath(); g.moveTo(-10,0); g.lineTo(12,0); g.moveTo(4,-2); g.lineTo(9,-7); g.stroke(); g.restore(); }
function waves(g,x,y,r){ g.strokeStyle='rgba(60,120,160,.75)'; g.lineWidth=1.6; g.lineCap='round';
  for (let i=0;i<2;i++){ g.beginPath(); g.arc(x+i*r*1.2,y+i*3,r*0.6,Math.PI*1.1,Math.PI*1.9); g.stroke(); } }
function spire(g,x,y,r){ g.fillStyle='rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(x+r*0.3,y+2,r*0.7,r*0.22,0,0,7); g.fill();
  g.fillStyle='#1b1820'; g.beginPath(); g.moveTo(x-r*0.42,y); g.lineTo(x-r*0.12,y-r*1.7); g.lineTo(x,y-r*2.1); g.lineTo(x+r*0.12,y-r*1.7); g.lineTo(x+r*0.42,y); g.closePath(); g.fill();
  g.fillStyle='#3a3442'; g.beginPath(); g.moveTo(x-r*0.42,y); g.lineTo(x-r*0.12,y-r*1.7); g.lineTo(x,y-r*2.1); g.lineTo(x-r*0.05,y); g.closePath(); g.fill();
  g.fillStyle='#ff7a2a'; g.fillRect(x-1.2,y-r*1.2,2.4,3); }
function lavaCrack(g,x,y,r,R){ const pts=[[x-r,y+(R()-0.5)*r*0.4]]; for (let i=1;i<=4;i++) pts.push([x-r+i*r*0.5,y+(R()-0.5)*r*0.7]);
  g.lineCap='round'; g.lineJoin='round';
  for (const [w,col] of [[5,'rgba(255,90,20,.25)'],[2.6,'#e2531c'],[1.1,'#ffd27a']]){ g.strokeStyle=col; g.lineWidth=w; g.beginPath(); g.moveTo(pts[0][0],pts[0][1]); for (const p of pts.slice(1)) g.lineTo(p[0],p[1]); g.stroke(); } }
// Scorched Sands props: wind ripples on the dunes, saguaro-like cacti, bleached bones, sandstone pillars
function dune(g,x,y,r){ g.lineCap='round';
  for (let i=0;i<3;i++){ g.strokeStyle=i%2?'rgba(255,236,190,.45)':'rgba(140,90,40,.32)'; g.lineWidth=2;
    g.beginPath(); g.arc(x,y+i*5,r*(1-i*0.18),Math.PI*1.15,Math.PI*1.85); g.stroke(); } }
function cactus(g,x,y,r){ g.fillStyle='rgba(0,0,0,.22)'; g.beginPath(); g.ellipse(x+5,y+2,r*0.7,r*0.22,0,0,7); g.fill();
  g.strokeStyle='#3e6a34'; g.lineCap='round'; g.lineWidth=r*0.42; g.beginPath(); g.moveTo(x,y); g.lineTo(x,y-r*1.7); g.stroke();
  g.lineWidth=r*0.3; g.beginPath(); g.moveTo(x,y-r*0.7); g.lineTo(x-r*0.6,y-r*0.7); g.lineTo(x-r*0.6,y-r*1.25);
  g.moveTo(x,y-r*1.0); g.lineTo(x+r*0.55,y-r*1.0); g.lineTo(x+r*0.55,y-r*1.45); g.stroke();
  g.strokeStyle='rgba(150,200,120,.55)'; g.lineWidth=r*0.1; g.beginPath(); g.moveTo(x-r*0.08,y-r*0.2); g.lineTo(x-r*0.08,y-r*1.6); g.stroke(); }
function bones(g,x,y,R){ g.strokeStyle='#efe6d2'; g.lineCap='round'; g.lineWidth=2.4;
  for (let i=0;i<3;i++){ const a=R()*Math.PI, l=6+R()*6, cx=x+(R()-0.5)*14, cy=y+(R()-0.5)*8;
    g.beginPath(); g.moveTo(cx-Math.cos(a)*l,cy-Math.sin(a)*l*0.5); g.lineTo(cx+Math.cos(a)*l,cy+Math.sin(a)*l*0.5); g.stroke(); }
  g.fillStyle='#efe6d2'; g.beginPath(); g.ellipse(x+8,y-3,5,4,0,0,7); g.fill(); g.fillStyle='#5a4630'; g.fillRect(x+6,y-4,1.6,1.6); g.fillRect(x+9,y-4,1.6,1.6); }
function sandPillar(g,x,y,R){ const h=22+R()*16, w=11; g.fillStyle='rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(x+8,y+2,w*1.4,4,0,0,7); g.fill();
  g.fillStyle='#b9895a'; g.fillRect(x-w/2,y-h,w,h); g.fillStyle='#d8aa72'; g.fillRect(x-w/2,y-h,w*0.45,h);
  g.fillStyle='#a27447'; g.fillRect(x-w/2-2,y-h-4,w+4,5); for (let i=1;i<3;i++){ g.fillStyle='rgba(90,60,30,.35)'; g.fillRect(x-w/2,y-h+i*h/3,w,1.5); } }
// Frozen North props: a cluster of cyan ice crystals
function crystal(g,x,y,r,R){ g.fillStyle='rgba(40,80,120,.25)'; g.beginPath(); g.ellipse(x+3,y+2,r*0.9,r*0.3,0,0,7); g.fill();
  for (let i=0;i<3;i++){ const ox=(i-1)*r*0.42, h=r*(0.9+R()*0.9), w=r*0.24;
    g.fillStyle='#5fb0e0'; g.beginPath(); g.moveTo(ox+x-w,y); g.lineTo(ox+x,y-h); g.lineTo(ox+x+w,y); g.closePath(); g.fill();
    g.fillStyle='#d6f3ff'; g.beginPath(); g.moveTo(ox+x-w,y); g.lineTo(ox+x,y-h); g.lineTo(ox+x-w*0.1,y); g.closePath(); g.fill(); } }
// Barrow Moors props: a grassy burial mound with a dark doorway, and a leaning standing stone
function barrowMound(g,x,y,r){ g.fillStyle='rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(x+4,y+3,r*1.1,r*0.35,0,0,7); g.fill();
  g.fillStyle='#5f6a48'; g.beginPath(); g.ellipse(x,y-r*0.15,r,r*0.55,0,Math.PI,0); g.closePath(); g.fill();
  g.fillStyle='#76825a'; g.beginPath(); g.ellipse(x-r*0.2,y-r*0.28,r*0.6,r*0.3,0,Math.PI,0); g.closePath(); g.fill();
  g.fillStyle='#8a8678'; g.fillRect(x-r*0.22,y-r*0.42,r*0.44,r*0.32); g.fillStyle='#1c1814'; g.fillRect(x-r*0.14,y-r*0.34,r*0.28,r*0.24); }
function standingStone(g,x,y,R){ const h=20+R()*14, w=9+R()*4, a=(R()-0.5)*0.25; g.fillStyle='rgba(0,0,0,.28)'; g.beginPath(); g.ellipse(x+7,y+2,w*1.3,4,0,0,7); g.fill();
  g.save(); g.translate(x,y); g.rotate(a); g.fillStyle='#7d7b72'; g.beginPath(); g.moveTo(-w/2,0); g.lineTo(-w*0.42,-h); g.quadraticCurveTo(0,-h-5,w*0.42,-h); g.lineTo(w/2,0); g.closePath(); g.fill();
  g.fillStyle='#9e9c90'; g.fillRect(-w*0.42,-h+2,w*0.3,h-2); g.fillStyle='rgba(90,120,70,.6)'; g.fillRect(-w/2,-6,w,6); g.restore(); }
function rubble(g,x,y,R,cols){ for (let i=0;i<4;i++) rock(g,x+(R()-0.5)*16,y+(R()-0.5)*8,3+R()*4,cols,false); }
function deadTree(g,x,y,R){ g.fillStyle='rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(x+8,y+3,14,4,0,0,7); g.fill();
  g.strokeStyle='#4a3a2a'; g.lineCap='round'; g.lineWidth=4; g.beginPath(); g.moveTo(x,y); g.lineTo(x,y-26); g.stroke();
  g.lineWidth=2.2; g.beginPath(); g.moveTo(x,y-14); g.lineTo(x-10,y-24); g.moveTo(x,y-20); g.lineTo(x+9,y-30); g.moveTo(x,y-26); g.lineTo(x-4,y-36); g.stroke(); }

// ---- build plots ----
// road plot (Palisade only): a frame of short posts across the road and a dashed wooden ring
function drawRoadPlot(s,hl){ if (S.towerAt[s.key]) return; const x=s.x, y=s.y;
  const on=S.sel==='palisade', ok=on&&S.gold>=costOf('palisade'), pulse=0.5+0.5*Math.sin(S.t*3+s.i);
  ctx.fillStyle='rgba(60,40,18,.32)'; ctx.beginPath(); ctx.ellipse(x,y+4,27,15,0,0,7); ctx.fill();
  ctx.strokeStyle=hl?'rgba(255,224,120,.95)':ok?'rgba(255,214,110,'+(0.5+0.35*pulse)+')':'rgba(240,220,180,'+(on?0.55:0.4)+')';
  ctx.lineWidth=hl?3:2.2; ctx.setLineDash([7,5]); ctx.beginPath(); ctx.ellipse(x,y+4,24,13,0,0,7); ctx.stroke(); ctx.setLineDash([]);
  for (let i=-2;i<=2;i++){ const sx=x+i*9, sy=y+4-Math.sqrt(Math.max(0,1-(i*9/24)**2))*0; ctx.fillStyle='#7a5530'; ctx.strokeStyle='#3a2812'; ctx.lineWidth=1;
    ctx.beginPath(); ctx.moveTo(sx-2.5,sy+3); ctx.lineTo(sx-2.5,sy-5); ctx.lineTo(sx,sy-9); ctx.lineTo(sx+2.5,sy-5); ctx.lineTo(sx+2.5,sy+3); ctx.closePath(); ctx.fill(); ctx.stroke(); } }
function drawPlot(s,hl){ if (s.road){ if (towerAvail('palisade')) drawRoadPlot(s,hl); return; }
  const x=s.x, y=s.y+6, st=REGION_STYLE[LV.region]||REGION_STYLE.meadow;
  if (ART[LV.bgKey]){ ctx.fillStyle='rgba(20,16,8,.30)'; ctx.beginPath(); ctx.ellipse(x+1,y+1,35,23,0,0,7); ctx.fill(); }
  ctx.fillStyle='rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(x+2,y+3,30,19,0,0,7); ctx.fill();
  ctx.fillStyle=st.road[0]; ctx.beginPath(); ctx.ellipse(x,y,28,17.5,0,0,7); ctx.fill();
  ctx.fillStyle=st.road[1]; ctx.beginPath(); ctx.ellipse(x,y-1,23,13.5,0,0,7); ctx.fill();
  // ring of rim stones
  for (let i=0;i<12;i++){ const a=i/12*Math.PI*2, sx=x+Math.cos(a)*26, sy=y+Math.sin(a)*16;
    ctx.fillStyle=i%2?st.stone[0]:st.stone[1]; ctx.beginPath(); ctx.ellipse(sx,sy,5.2,3.6,a,0,7); ctx.fill(); }
  ctx.strokeStyle='rgba(0,0,0,.18)'; ctx.lineWidth=1; ctx.beginPath(); ctx.ellipse(x,y-1,23,13.5,0,0,7); ctx.stroke();
  // on a painted background (busy ground, rubble on the ruins) the plot gets a light outer rim to stay readable
  if (ART[LV.bgKey]){ ctx.strokeStyle='rgba(255,244,214,.55)'; ctx.lineWidth=2; ctx.beginPath(); ctx.ellipse(x,y,31,20,0,0,7); ctx.stroke(); }
  if (S.towerAt[s.key]) return;
  // subtle marker: a faint gold ring that brightens when the selected tower is affordable
  const ok=S.gold>=costOf(S.sel), pulse=0.5+0.5*Math.sin(S.t*3+s.i);
  ctx.strokeStyle=hl?'rgba(255,224,120,.95)':(ok?'rgba(255,214,110,'+(0.35+0.25*pulse)+')':'rgba(255,240,210,.22)');
  ctx.lineWidth=hl?3:2; ctx.setLineDash([5,4]); ctx.beginPath(); ctx.ellipse(x,y-1,16,9.5,0,0,7); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle=ok?'rgba(255,214,110,.75)':'rgba(255,240,210,.35)'; ctx.beginPath(); ctx.arc(x,y-1,2.6,0,7); ctx.fill(); }

// entrance cave per path (shown once the path has been opened), red warning before a path's first wave
// a top / bottom cave is 84 px wide, narrower when build plots sit right beside it in the edge rows, so it does not
// cover their rims (L27 south rift between the plots [10,8] and [12,8]: 66 px)
function caveW(e){ let dx=1e9; const rows=e.side==='top'?[0,1]:[ROWS-1,ROWS-2];
  for (const s of SPOTS) if (!s.road&&rows.includes(s.r)) dx=Math.min(dx,Math.abs(s.x-e.x));
  return Math.max(56,Math.min(84,2*(dx-TILE/2+1))); }
function drawEntrance(pi){ const e=ENTRIES[pi];
  if (ART.cave){ if (e.side==='left') sprite(ART.cave,44,e.y+30,92);
    else if (e.side==='top') sprite(ART.cave,e.x,e.y+52,caveW(e));
    else sprite(ART.cave,e.x,H+2,caveW(e)); } // bottom: the whole cave on the board (it used to hang 16 px off)
  else { ctx.fillStyle='#2e2016'; ctx.beginPath(); ctx.ellipse(e.side==='left'?e.x-22:e.x,e.side==='top'?e.y-14:e.side==='bottom'?e.y+14:e.y,16,20,0,0,7); ctx.fill(); } }
function drawWarning(pi){ const e=ENTRIES[pi], k=0.5+0.5*Math.sin(S.t*6+performance.now()/160);
  const x=Math.max(34,Math.min(W-34,e.side==='left'?e.x+52:e.x)), y=e.side==='top'?e.y+44:e.side==='bottom'?e.y-44:e.y-40;
  ctx.save(); ctx.globalAlpha=0.55+0.45*k;
  ctx.fillStyle='rgba(200,30,30,.35)'; ctx.beginPath(); ctx.arc(x,y,24+k*6,0,7); ctx.fill();
  ctx.fillStyle='#d23b2b'; ctx.strokeStyle='#fff3d6'; ctx.lineWidth=3; ctx.beginPath(); ctx.arc(x,y,17,0,7); ctx.fill(); ctx.stroke();
  ctx.fillStyle='#fff3d6'; ctx.font='900 24px "Segoe UI",system-ui,sans-serif'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText('!',x,y+1);
  ctx.restore(); }

function render(){
  // painted background when loaded (it has the road and the props painted in); else the procedural one
  const painted=ART[LV.bgKey];
  // screen shake: the whole board is offset (the background is drawn a little larger so no edge shows)
  let sm=0; if (shakeT>0&&!RMOTION){ const a=shakeA*Math.min(1,shakeT/shakeDur); sm=a+2;
    ctx.setTransform(RES,0,0,RES,(Math.random()*2-1)*a*RES,(Math.random()*2-1)*a*RES); }
  if (!painted&&!bgCache) bgCache=buildBg(LV);
  ctx.drawImage(painted||bgCache,-sm,-sm,W+2*sm,H+2*sm);
  const hoverFree=(!S.over&&S.running&&pendSpot())||(S.hover&&!S.over&&S.running&&!S.towerAt[S.hover.key||S.hover.c+','+S.hover.r]&&fitsSpot(S.hover,S.sel)?S.hover:null);
  for (const s of SPOTS) drawPlot(s,s===hoverFree);
  // burning oil / tar / fire pools on the road (under everything that walks)
  for (const pl of S.pools) drawPool(pl);
  // entrances: a path's cave appears with its first wave; the red mark warns one wave ahead
  for (let pi=0;pi<PATHS.length;pi++){ const op=OPENS[pi];
    if (pi===0 || S.waveIdx>=op) drawEntrance(pi);
    if (pi>0 && !S.over && S.waveIdx===op) drawWarning(pi); }
  drawKeep(GATE.x-18,GATE.y);
  if (hoverFree){ const tt=TOWERS[S.sel];
    ctx.fillStyle=S.gold>=costOf(S.sel)?'rgba(255,255,255,.10)':'rgba(255,107,107,.14)';
    ctx.beginPath(); ctx.arc(hoverFree.x,hoverFree.y,tt.range[0]*(S.sel==='archer'?1+bo('archerRange'):1),0,7); ctx.fill();
    ctx.strokeStyle='rgba(255,255,255,.25)'; ctx.lineWidth=1; ctx.stroke(); drawTower(hoverFree.x,hoverFree.y,1,true,S.sel,0); }
  if (S.menu){ const st=S.menu.st; ctx.strokeStyle=S.menu.type==='bell'?'rgba(255,214,110,.8)':'rgba(255,207,77,.7)'; ctx.lineWidth=2;
    if (S.menu.type==='bell') ctx.setLineDash([6,5]);
    ctx.beginPath(); ctx.arc(S.menu.x,S.menu.y,st.range,0,7); ctx.stroke(); ctx.setLineDash([]); }
  // the hero's rally point while he is selected
  const H0=S.hero; if (H0&&S.aim==='hero'){ ctx.strokeStyle='rgba(255,224,120,.85)'; ctx.lineWidth=2; ctx.setLineDash([5,5]);
    ctx.beginPath(); ctx.arc(H0.rx,H0.ry,H0.d.range||H0.d.engage,0,7); ctx.stroke(); ctx.setLineDash([]); }
  // depth sort: towers, foes and the hero drawn by their foot y so tall sprites overlap correctly
  // (one reused list, no new arrays per frame)
  let n=0; for (const tw of S.towers){ tw._z=tw.y+(tw.type==='palisade'?14:20); ents[n++]=tw; }
  for (const f of S.foes){ f._z=f.y+f.r+(f.fly?10000:0); ents[n++]=f; }
  if (H0){ H0._z=H0.y+HERO.r; ents[n++]=H0; }
  ents.length=n; ents.sort(byZ);
  for (let i=0;i<n;i++){ const o=ents[i]; if (o===H0) drawHero(o); else if (o.st) drawTower(o.x,o.y,popScale(o),false,o.type,o.level,o); else drawFoe(o); }
  // lives lost: a red glow over the keep
  if (gateFlashT>0){ ctx.save(); ctx.globalCompositeOperation='lighter'; ctx.fillStyle='#c0281c';
    for (let i=0;i<3;i++){ ctx.globalAlpha=0.16*(gateFlashT/0.45); ctx.beginPath(); ctx.arc(GATE.x-30,GATE.y,40+i*28,0,7); ctx.fill(); } ctx.restore(); }
  drawCharges();
  for (const f of S.foes) if (f.stunT>0||f.vulnT>0||f.wardT>0||f.hasteT>0) drawFoeStatus(f);
  for (const p of S.shots) drawShot(p);
  for (const c of S.storms) drawStorm(c);
  for (const e of S.fx){ const k=e.t/e.max;
    if (e.kind==='txt'){ ctx.save(); ctx.globalAlpha=Math.min(1,(1-k)*2); ctx.font=e.small?'800 18px "Segoe UI",system-ui,sans-serif':'800 30px "Segoe UI",system-ui,sans-serif';
      ctx.textAlign='center'; ctx.lineWidth=e.small?4:5; ctx.strokeStyle='#3a2708'; ctx.fillStyle='#ffcf4d';
      const ty=e.y-k*36; ctx.strokeText(e.text,e.x,ty); ctx.fillText(e.text,e.x,ty);
      if (!e.small){ ctx.beginPath(); ctx.arc(e.x+ctx.measureText(e.text).width/2+14,ty-10,8,0,7); ctx.stroke(); ctx.fill(); } ctx.restore(); continue; }
    if (e.kind==='bell'){ drawBellFx(e); continue; }
    if (e.kind==='dust'){ ctx.fillStyle='rgba(150,120,80,'+(0.45*(1-k))+')'; ctx.beginPath(); ctx.arc(e.x,e.y-k*6,4+k*8,0,7); ctx.fill(); continue; }
    if (e.kind==='hit'){ ctx.strokeStyle='rgba(255,240,200,'+(1-k)+')'; ctx.lineWidth=2.5; ctx.beginPath();
      for (let i=0;i<6;i++){ const an=i*1.047; ctx.moveTo(e.x+Math.cos(an)*6,e.y+Math.sin(an)*6); ctx.lineTo(e.x+Math.cos(an)*(10+k*8),e.y+Math.sin(an)*(10+k*8)); } ctx.stroke(); continue; }
    if (e.kind==='heal'){ ctx.strokeStyle='rgba(125,255,142,'+((e.strong?0.75:0.35)*(1-k))+')'; ctx.lineWidth=3;
      ctx.beginPath(); ctx.arc(e.x,e.y,e.r*(0.25+0.75*k),0,7); ctx.stroke(); continue; }
    if (e.kind==='ward'){ ctx.strokeStyle='rgba(196,140,255,'+(0.7*(1-k))+')'; ctx.lineWidth=3; ctx.setLineDash([4,4]);
      ctx.beginPath(); ctx.arc(e.x,e.y,e.r*(0.3+0.7*k),0,7); ctx.stroke(); ctx.setLineDash([]); continue; }
    if (e.kind==='cry'){ for (let i=0;i<2;i++){ const kk=Math.min(1,k*1.3-i*0.2); if (kk<=0) continue; ctx.strokeStyle='rgba(220,40,30,'+(0.75*(1-kk))+')'; ctx.lineWidth=4-i*1.5;
        ctx.beginPath(); ctx.arc(e.x,e.y+20,e.r*kk,0,7); ctx.stroke(); } continue; }
    if (e.kind==='toll'){ ctx.strokeStyle='rgba(255,214,110,'+(0.8*(1-k))+')'; ctx.lineWidth=3; ctx.beginPath(); ctx.arc(e.x,e.y,e.r*(0.2+0.8*k),0,7); ctx.stroke(); continue; }
    if (e.kind==='ice'){ ctx.fillStyle='rgba(190,235,255,'+(0.35*(1-k))+')'; ctx.strokeStyle='rgba(220,245,255,'+(0.9*(1-k))+')'; ctx.lineWidth=2;
      ctx.beginPath(); ctx.arc(e.x,e.y,e.r*(0.5+0.5*k),0,7); ctx.fill(); ctx.stroke(); continue; }
    if (e.kind==='raise'){ ctx.strokeStyle='rgba(150,240,170,'+(0.85*(1-k))+')'; ctx.lineWidth=3; ctx.beginPath(); ctx.ellipse(e.x,e.y+8,e.r*(0.4+0.8*k),e.r*(0.15+0.3*k),0,0,7); ctx.stroke();
      ctx.fillStyle='rgba(200,255,210,'+(0.5*(1-k))+')'; for (let i=0;i<5;i++){ const a=i*1.2566; ctx.beginPath(); ctx.arc(e.x+Math.cos(a)*e.r*0.6*k,e.y-k*26-Math.sin(a)*6,3,0,7); ctx.fill(); } continue; }
    if (e.kind==='rest'){ ctx.strokeStyle='rgba(255,224,130,'+(0.9*(1-k))+')'; ctx.lineWidth=2.5; ctx.beginPath(); ctx.arc(e.x,e.y-k*20,e.r*(0.4+0.6*k),0,7); ctx.stroke();
      ctx.fillStyle='rgba(255,240,190,'+(0.7*(1-k))+')'; ctx.beginPath(); ctx.arc(e.x,e.y-10-k*34,4,0,7); ctx.fill(); continue; }
    if (e.kind==='steam'){ ctx.fillStyle='rgba(240,244,248,'+(0.6*(1-k))+')'; ctx.beginPath(); ctx.arc(e.x,e.y-k*18,e.r*(0.6+k*0.8),0,7); ctx.fill(); continue; }
    if (e.kind==='sand'){ ctx.fillStyle='rgba(214,170,96,'+(0.55*(1-k))+')'; ctx.beginPath(); ctx.arc(e.x,e.y,e.r*(0.5+k),0,7); ctx.fill(); continue; }
    if (e.kind==='shatter'){ ctx.strokeStyle='rgba(230,180,80,'+(1-k)+')'; ctx.lineWidth=3; ctx.lineCap='round';
      for (let i=0;i<6;i++){ const a=i*1.047+0.3, r1=e.r*(0.3+k*0.6), r2=e.r*(0.55+k*0.9); ctx.beginPath(); ctx.moveTo(e.x+Math.cos(a)*r1,e.y+Math.sin(a)*r1); ctx.lineTo(e.x+Math.cos(a)*r2,e.y+Math.sin(a)*r2); ctx.stroke(); }
      continue; }
    if (e.kind==='rats'){ ctx.fillStyle='rgba(120,130,60,'+(0.4*(1-k))+')'; ctx.beginPath(); ctx.arc(e.x,e.y,e.r*(0.5+k),0,7); ctx.fill(); continue; }
    if (e.kind==='rally'){ ctx.strokeStyle='rgba(255,224,120,'+(1-k)+')'; ctx.lineWidth=2.5; ctx.beginPath(); ctx.ellipse(e.x,e.y+4,10+k*14,5+k*7,0,0,7); ctx.stroke(); continue; }
    if (e.kind==='banner'){ ctx.strokeStyle='rgba(255,90,60,'+(0.8*(1-k))+')'; ctx.lineWidth=3; ctx.beginPath(); ctx.arc(e.x,e.y,e.r*(0.15+0.85*k),0,7); ctx.stroke();
      ctx.save(); ctx.globalAlpha=Math.max(0,1-k); bannerShape(ctx,e.x,e.y-40-k*10,16); ctx.restore(); continue; }
    ctx.strokeStyle='rgba(255,180,90,'+(0.8*(1-k))+')'; ctx.lineWidth=3;
    ctx.beginPath(); ctx.arc(e.x,e.y,e.r*k,0,7); ctx.stroke(); }
  pfxDraw();
  // targeting preview under the pointer (desktop): the ring of the bell or a storm, or the charge start on the road
  if (S.aim && S.aim!=='hero' && S.hoverPt){ const hp=S.hoverPt;
    if (S.aim!=='charge'){ const r=abStats(S.aim).rad; ctx.fillStyle='rgba(255,214,110,.14)'; ctx.strokeStyle='rgba(255,214,110,.8)'; ctx.lineWidth=2;
      ctx.setLineDash([8,6]); ctx.beginPath(); ctx.arc(hp.x,hp.y,r,0,7); ctx.fill(); ctx.stroke(); ctx.setLineDash([]); }
    else { const n=nearestRoad(hp.x,hp.y), ok=n&&n.d<=ABILITIES.charge.tapR;
      if (ok){ const path=PATHS[n.pi], len=Math.min(ABILITIES.charge.len,n.a);
        ctx.strokeStyle='rgba(255,230,150,.55)'; ctx.lineWidth=TILE*0.34; ctx.lineCap='round'; ctx.beginPath();
        for (let a=0;a<=len;a+=12){ const q=pointAlong(path,n.a-a); if (!a) ctx.moveTo(q.x,q.y); else ctx.lineTo(q.x,q.y); } ctx.stroke(); }
      ctx.fillStyle=ok?'rgba(255,214,110,.9)':'rgba(255,107,107,.8)'; ctx.beginPath(); ctx.arc(hp.x,hp.y,7,0,7); ctx.fill(); } }
  if (S.aim==='hero' && S.hoverPt){ const n=nearestRoad(S.hoverPt.x,S.hoverPt.y), ok=n&&n.d<=ABILITIES.charge.tapR;
    if (ok){ const q=pointAlong(PATHS[n.pi],n.a); ctx.strokeStyle='rgba(255,224,120,.8)'; ctx.lineWidth=2; ctx.beginPath(); ctx.ellipse(q.x,q.y+4,14,7,0,0,7); ctx.stroke(); } }
  if (sm) ctx.setTransform(RES,0,0,RES,0,0);
  drawBossBar();
  if (S.menu){ positionMenu(); }
}
const ents=[]; const byZ=(a,b)=>a._z-b._z;
// burning ground: oil (orange), tar (black, glossy), fire pots (red); fades out at the end
function drawPool(pl){ const k=pl.t/pl.max, a=Math.min(1,(1-k)*3)*Math.min(1,pl.t*6), r=pl.r;
  ctx.save(); ctx.globalAlpha=a;
  ctx.fillStyle=pl.kind==='tar'?'rgba(22,18,14,.72)':'rgba(70,40,10,.55)'; ctx.beginPath(); ctx.ellipse(pl.x,pl.y+4,r,r*0.62,0,0,7); ctx.fill();
  const fl=pl.kind==='tar'?'rgba(120,110,90,.35)':pl.kind==='fire'?'rgba(255,90,40,.55)':'rgba(255,160,50,.5)';
  ctx.fillStyle=fl; ctx.beginPath(); ctx.ellipse(pl.x,pl.y+4,r*0.72,r*0.42,0,0,7); ctx.fill();
  if (pl.kind!=='tar') for (let i=0;i<5;i++){ const an=i*1.257+pl.t*1.3, fx=pl.x+Math.cos(an)*r*0.55, fy=pl.y+4+Math.sin(an)*r*0.32, h=7+5*Math.sin(S.t*9+i*2);
    ctx.fillStyle=pl.kind==='fire'?'rgba(255,70,30,.8)':'rgba(255,190,60,.8)'; ctx.beginPath(); ctx.moveTo(fx-3,fy); ctx.quadraticCurveTo(fx,fy-h*1.4,fx+3,fy); ctx.closePath(); ctx.fill(); }
  else { ctx.fillStyle='rgba(255,255,255,.18)'; ctx.beginPath(); ctx.ellipse(pl.x-r*0.25,pl.y,r*0.22,r*0.08,0,0,7); ctx.fill(); }
  ctx.restore(); }
// the warlord's HP bar, at the top of the board (at the bottom while an ability is being aimed: the aim bar is on top)
// The label is at least ~11.5 css px and the bar ~6 css px tall on any screen (board units scale with cssK).
let bossFontPx=0, bossFont='';
function drawBossBar(){ const b=S.boss; if (!b||b.hp<=0) return;
  const fs=Math.max(13,Math.round(11.5/cssK)), h=Math.max(12,Math.round(6/cssK)), w=Math.min(W-60,Math.max(380,Math.round(190/cssK))), x=(W-w)/2, pad=Math.round(fs*0.45);
  const boxH=fs+h+pad*3, top=S.aim?H-boxH-6:6, y=top+pad*2+fs;
  if (fs!==bossFontPx){ bossFontPx=fs; bossFont='800 '+fs+'px "Segoe UI",system-ui,sans-serif'; }
  ctx.fillStyle='rgba(20,12,10,.8)'; roundRect(x-10,top,w+20,boxH,8); ctx.fill();
  const ice=b.type==='jarl', nk=b.type==='nightking'; // the Ice Jarl's bar is frost blue, the Night King's grave green
  ctx.fillStyle=ice?'#123050':nk?'#1c1028':'#4a1410'; ctx.fillRect(x,y,w,h); ctx.fillStyle=ice?'#58b8f0':nk?'#7ad89a':'#d8322a'; ctx.fillRect(x,y,w*Math.max(0,b.hp/b.maxHp),h);
  ctx.strokeStyle=ice?'#d4f0ff':nk?'#d8c8f0':'#ffcf4d'; ctx.lineWidth=1.5; ctx.strokeRect(x,y,w,h);
  ctx.font=bossFont; ctx.textAlign='center'; ctx.textBaseline='alphabetic'; ctx.fillStyle=ice?'#cfeeff':nk?'#e4dcf4':'#ffe0a0';
  ctx.fillText(t(ice?'fo_jarl':nk?'fo_nightking':'fo_warlord')+(nk&&b.rise?' \u21bb':'')+(b.weak?'':' \u2620'),W/2,y-pad); }
// the hero: his sprite with shadow, HP bar, level shield; a fallen hero leaves his banner and a respawn timer
function drawHero(h){ const sel=S.aim==='hero';
  if (h.deadT>0){ const x=h.home.x, y=h.home.y; ctx.save(); ctx.globalAlpha=0.8; bannerShape(ctx,x,y-14,12); ctx.restore();
    ctx.font='800 14px "Segoe UI",system-ui,sans-serif'; ctx.textAlign='center'; ctx.lineWidth=3; ctx.strokeStyle='#2a1a08'; ctx.fillStyle='#ffe0a0';
    const s=String(Math.ceil(h.deadT)); ctx.strokeText(s,x,y+16); ctx.fillText(s,x,y+16); return; }
  const bob=Math.sin(S.t*(h.moving||h.target?12:3))*(h.moving?2:0.8);
  if (sel){ ctx.strokeStyle='rgba(255,224,120,'+(0.6+0.3*Math.sin(S.t*6))+')'; ctx.lineWidth=3; ctx.beginPath(); ctx.ellipse(h.x,h.y+12,24,8,0,0,7); ctx.stroke(); }
  ctx.fillStyle='rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(h.x,h.y+12,20,6,0,0,7); ctx.fill();
  const D=h.d, im=ART[D.art];
  const lunge=h.swing>0&&!D.range?h.face*4:0; // the melee jab; an archer or a mage keeps his feet still
  if (im){ if (h.r==null) h.r=18; ctx.save();
    if (D.range&&h.lean){ ctx.translate(h.x,h.y+14); ctx.rotate(-h.face*0.075*h.lean); ctx.translate(-h.x,-h.y-14); }
    walkSprite(im,h,D.gait,h.x+lunge,h.y+14,D.w,h.face<0,D.art); ctx.restore(); } else drawHeroVec(h.key,h.x+lunge,h.y+14-bob,h.face<0);
  if (h.lvT>0){ ctx.strokeStyle='rgba(255,224,120,'+h.lvT/1.2+')'; ctx.lineWidth=3; ctx.beginPath(); ctx.arc(h.x,h.y-10,30+(1.2-h.lvT)*20,0,7); ctx.stroke(); }
  const w=40, top=h.y-D.top, f=Math.max(0,h.hp/h.maxHp);
  ctx.fillStyle='rgba(0,0,0,.6)'; ctx.fillRect(h.x-w/2,top,w,5); ctx.fillStyle=f>0.4?'#7ec8ff':'#ff6b6b'; ctx.fillRect(h.x-w/2,top,w*f,5);
  // level shield at the bar's left end
  const sx=h.x-w/2-8, sy=top+2; ctx.fillStyle='#2f6fc4'; ctx.strokeStyle='#fff3d6'; ctx.lineWidth=1.3; ctx.beginPath();
  ctx.moveTo(sx-6,sy-6); ctx.lineTo(sx+6,sy-6); ctx.lineTo(sx+6,sy+1); ctx.quadraticCurveTo(sx+5,sy+6,sx,sy+8); ctx.quadraticCurveTo(sx-5,sy+6,sx-6,sy+1); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle='#fff3d6'; ctx.font='900 9px "Segoe UI",system-ui,sans-serif'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText(String(h.lvl),sx,sy+0.5); ctx.textBaseline='alphabetic'; }
// a banner on a pole (hero skill, fallen-hero marker)
function bannerShape(g,x,y,r){ g.strokeStyle='#4a3420'; g.lineWidth=Math.max(1.5,r*0.16); g.lineCap='round';
  g.beginPath(); g.moveTo(x-r*0.55,y+r*1.3); g.lineTo(x-r*0.55,y-r*1.2); g.stroke();
  g.fillStyle='#b8322a'; g.strokeStyle='#5a1410'; g.lineWidth=Math.max(1,r*0.08); g.beginPath();
  g.moveTo(x-r*0.5,y-r*1.1); g.lineTo(x+r*0.95,y-r*1.1); g.lineTo(x+r*0.95,y+r*0.25); g.lineTo(x+r*0.22,y-r*0.15); g.lineTo(x-r*0.5,y+r*0.25); g.closePath(); g.fill(); g.stroke();
  g.fillStyle='#ffcf4d'; g.beginPath(); g.arc(x+r*0.22,y-r*0.55,r*0.25,0,7); g.fill(); }
// hero picture on any canvas (card, encyclopedia)
function drawHeroPic(c,key){ const g=c.getContext('2d'), w=c.width, h=c.height; g.setTransform(1,0,0,1,0,0); g.clearRect(0,0,w,h);
  const im=ART[HEROES[key].art]; if (im){ const s=Math.min(w/im.width,h/im.height)*0.92, iw=im.width*s, ih=im.height*s; g.drawImage(im,(w-iw)/2,(h-ih)/2,iw,ih); return; }
  const save=ctx; ctx=g; try{ g.setTransform(w/64,0,0,h/64,0,0); drawHeroVec(key,30,54,false); } finally { ctx=save; } }
// fallback until the painted sprite is there: the rider, or a figure with a bow or a staff
function drawHeroVec(key,x,y,left){ if (key==='captain'){ drawRiderVec(x,y,left); return; } const bow=key==='archer';
  ctx.save(); ctx.translate(x,y); if (left) ctx.scale(-1,1);
  ctx.fillStyle=bow?'#c9962e':'#2c4a86'; ctx.strokeStyle='#2a2018'; ctx.lineWidth=1.5; ctx.beginPath(); ctx.moveTo(-10,0); ctx.lineTo(-6,-26); ctx.lineTo(6,-26); ctx.lineTo(10,0); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle='#e8c39a'; ctx.beginPath(); ctx.arc(0,-32,7,0,7); ctx.fill(); ctx.stroke();
  ctx.strokeStyle='#6b4a1f'; ctx.lineWidth=2.5; ctx.beginPath(); if (bow) ctx.arc(2,-18,14,-1.2,1.2); else { ctx.moveTo(14,0); ctx.lineTo(14,-38); } ctx.stroke();
  if (!bow){ ctx.fillStyle='#9fe4ff'; ctx.beginPath(); ctx.arc(14,-41,4,0,7); ctx.fill(); }
  ctx.restore(); }

// ---- world map: one column (landscape) or band (portrait) per region, the level nodes along a snaking route.
// Regions with 4 levels keep the original node layout; 5-level regions use a denser one. When the columns or
// bands would get too cramped (small phones), the map area scrolls instead (horizontally in landscape,
// vertically in portrait) and opens scrolled to the current level.
const MAP_LAND={ fx:[0.27,0.73,0.29,0.71], fy:[0.80,0.61,0.42,0.24] };
const MAP_PORT={ fx:[0.15,0.38,0.62,0.85], fy:[0.64,0.50,0.64,0.50] };
const MAP_LAND5={ fx:[0.27,0.73,0.27,0.73,0.27], fy:[0.84,0.67,0.50,0.33,0.16] };
const MAP_PORT5={ fx:[0.12,0.31,0.50,0.69,0.88], fy:[0.64,0.50,0.64,0.50,0.64] };
const MAP_MIN_COL=128, MAP_MIN_BAND=104;
let mapGeo=null, mapScrolled=false;
const mapNodeEls=[]; const mapRegEls=[];
(function buildMapDom(){ if (!$mapNodes) return;
  REGIONS.forEach((r)=>{ const el=document.createElement('div'); el.className='map-reg'; el.dataset.region=r.id; $mapNodes.append(el); mapRegEls.push(el); });
  LEVELS.forEach((lv)=>{ const b=document.createElement('button'); b.className='mnode'; b.dataset.id=lv.id;
    b.innerHTML='<span class="mn-medals"></span><span class="mn-num">'+lv.id+'</span><span class="mn-stars"></span>';
    b.addEventListener('click',()=>{ if (!isUnlocked(lv.id)) return; const go=()=>{ navPush('level'); openLevel(lv.id); };
      if (navBusy) navQueue=go; else go(); });
    $mapNodes.append(b); mapNodeEls.push(b); }); })();
// w x h = the visible map area; returns the (possibly larger) content size, the region rects and one point per
// level, in LEVELS order (levels are grouped by region in levels.js)
function mapPositions(w,h){ const land=w>=h*1.05, N=REGIONS.length, pts=[], regs=[];
  const cw=land?Math.max(w/N,MAP_MIN_COL):w, ch=land?h:Math.max(h/N,MAP_MIN_BAND);
  const W2=land?cw*N:w, H2=land?h:ch*N;
  REGIONS.forEach((r,ri)=>{ const rect=land?{ x:cw*ri, y:0, w:cw, h:H2 }:{ x:0, y:ch*(N-1-ri), w:W2, h:ch };
    regs.push(rect);
    const n=LEVELS.filter((l)=>l.region===r.id).length, LA=n>4?MAP_LAND5:MAP_LAND, PO=n>4?MAP_PORT5:MAP_PORT;
    for (let k=0;k<n;k++){ let fx,fy;
      if (land){ fx=LA.fx[k%LA.fx.length]; fy=ri%2?LA.fy[n-1-k]:LA.fy[k]; }
      // portrait: odd bands run right to left, mirrored in fx AND fy, so the leftmost node of every band sits on the
      // lower row, under the region label in the band's top-left corner (QA13 J3; 5-level bands are symmetric anyway)
      else { const kk=ri%2?n-1-k:k; fx=PO.fx[kk]; fy=PO.fy[kk%PO.fy.length]; }
      pts.push({ x:rect.x+rect.w*fx, y:rect.y+rect.h*fy }); } });
  return { land, pts, regs, w:W2, h:H2, vw:w, vh:h, scroll:W2>w+1||H2>h+1 }; }
function layoutMap(){ if (!$mapArea||$map.classList.contains('hidden')) return;
  let w=$mapArea.clientWidth, h=$mapArea.clientHeight; if (!w||!h) return;
  const land=w>=h*1.05;
  $mapArea.classList.toggle('scroll-x',land&&w/REGIONS.length<MAP_MIN_COL);
  $mapArea.classList.toggle('scroll-y',!land&&h/REGIONS.length<MAP_MIN_BAND);
  w=$mapArea.clientWidth; h=$mapArea.clientHeight; // a scrollbar may have taken some room
  mapGeo=mapPositions(w,h);
  for (const el of [$mapCv,$mapNodes]){ el.style.width=Math.round(mapGeo.w)+'px'; el.style.height=Math.round(mapGeo.h)+'px'; }
  const node=Math.max(44,Math.min(58,Math.round(Math.min(w,h)*(mapGeo.land?0.12:0.1))));
  $mapNodes.style.setProperty('--node',node+'px');
  mapNodeEls.forEach((b,i)=>{ const p=mapGeo.pts[i]; b.style.left=Math.round(p.x)+'px'; b.style.top=Math.round(p.y)+'px'; });
  // labels sit in the region's top-left corner. The last region holds the keep behind its last node: in portrait,
  // when the keep stands at the band's left end, that band's label goes to the top-right corner (QA13 J3); in
  // landscape, when the keep stands in the column's upper half, that column's label goes to its bottom-left corner.
  const kp=mapGeo.pts[mapGeo.pts.length-1];
  mapRegEls.forEach((el,i)=>{ const r=mapGeo.regs[i], last=i===mapRegEls.length-1;
    const right=last&&!mapGeo.land&&kp.x<r.x+r.w/2, low=last&&mapGeo.land&&kp.y<r.y+r.h/2;
    el.style.left=right?'auto':Math.round(r.x+8)+'px'; el.style.right=right?Math.round(mapGeo.w-r.x-r.w+8)+'px':'auto';
    el.style.textAlign=right?'right':''; el.style.maxWidth=Math.round(r.w-16)+'px';
    el.style.top=low?'auto':Math.round(r.y+6)+'px'; el.style.bottom=low?Math.round(mapGeo.h-r.y-r.h+6)+'px':'auto'; });
  renderMapText(); drawMap();
  if (mapGeo.scroll&&!mapScrolled){ mapScrolled=true; mapScrollToCurrent(); } }
// a scrolling map opens on the current level (the first open one without stars, else the last open one)
function mapScrollToCurrent(){ if (!mapGeo||!mapGeo.scroll) return;
  const cur=LEVELS.find((l)=>isUnlocked(l.id)&&!starsOf(l.id))||LEVELS.reduce((a,l)=>isUnlocked(l.id)?l:a,LEVELS[0]);
  const p=mapGeo.pts[LEVELS.indexOf(cur)]; if (!p) return;
  if (mapGeo.land) $mapArea.scrollLeft=Math.max(0,p.x-mapGeo.vw/2); else $mapArea.scrollTop=Math.max(0,p.y-mapGeo.vh/2); }
function renderMapText(){ if (!$mapNodes) return;
  { const mt=$('mapTitle'), tt=t('title'), i=tt.indexOf(': '); mt.textContent=''; if (i<0) mt.textContent=tt; else { const a=document.createElement('span'), b=document.createElement('span'); a.className='mt1'; a.textContent=tt.slice(0,i+1)+' '; b.className='mt2'; b.textContent=tt.slice(i+2); mt.append(a,b); } }
  $('mapStars').innerHTML='\u2605 '+totalStars()+'<span class="ms-max">/'+LEVELS.length*3+'</span>'+(totalMedals()?' <span class="ms-med">'+medalHtml('any',true,'tiny')+totalMedals()+'</span>':'');
  $('mapStars').setAttribute('aria-label',t('starsTotal')+': '+totalStars()+(totalMedals()?', '+t('medals')+': '+totalMedals():''));
  $('codexBtn').setAttribute('aria-label',t('codex')); $('codexBtn').title=t('codex');
  { const eb=$('endlessBtn'), on=endlessOpen(), b=endlessBest(); eb.classList.toggle('locked',!on);
    const lab=t('endless')+(on?(b?' ('+t('endlessBest').replace('{n}',b).replace(/\.$/,'')+')':''):' ('+t('locked')+')');
    eb.setAttribute('aria-label',lab); eb.title=lab; $('endlessBadge').textContent=on&&b?b:''; $('endlessBadge').classList.toggle('hidden',!(on&&b)); }
  const fr=upFree(); $('upgBtn').setAttribute('aria-label',t('upg')+(fr>0?' ('+t('upgPts').replace('{n}',fr)+')':'')); $('upgBtn').title=t('upg');
  $('upgBadge').textContent=fr>0?fr:''; $('upgBadge').classList.toggle('hidden',!(fr>0));
  { const lab=t('ach_title')+' ('+achCount()+'/'+ACHS.length+')'; $('achBtn').setAttribute('aria-label',lab); $('achBtn').title=lab; }
  mapRegEls.forEach((el)=>{ el.textContent=regionName(el.dataset.region); });
  const cur=LEVELS.find((l)=>isUnlocked(l.id)&&!starsOf(l.id));
  mapNodeEls.forEach((b)=>{ const id=+b.dataset.id, lv=levelById(id), un=isUnlocked(id), st=starsOf(id);
    b.disabled=!un; b.classList.toggle('locked',!un); b.classList.toggle('cur',!!cur&&cur.id===id);
    b.querySelector('.mn-stars').innerHTML=un?[0,1,2].map((i)=>'<i class="'+(i<st?'on':'')+'">\u2605</i>').join(''):'';
    b.querySelector('.mn-num').textContent=un?id:'';
    const mo=un&&modesOpen(id), md=medalsOf(id);
    b.querySelector('.mn-medals').innerHTML=mo?MODES.map((m)=>medalHtml(m,hasMedal(id,m))).join(''):'';
    b.setAttribute('aria-label',t('levelN').replace('{n}',id)+': '+levelName(lv)+(un?' ('+st+'/3'+(mo?', '+t('medals')+' '+md+'/3':'')+')':' ('+t('locked')+')'));
    b.title=levelName(lv); }); }
function drawMap(){ const g0=$mapCv; if (!g0||!mapGeo) return; const dpr=Math.min(2,window.devicePixelRatio||1);
  const {w,h,regs,pts}=mapGeo; g0.width=Math.round(w*dpr); g0.height=Math.round(h*dpr);
  const g=g0.getContext('2d'); g.setTransform(dpr,0,0,dpr,0,0);
  // region grounds, softly blended into each other
  g.save(); try{ g.filter='blur('+Math.round(Math.min(w,h)*0.03)+'px)'; }catch(e){}
  REGIONS.forEach((r,i)=>{ const st=REGION_STYLE[r.id], rc=regs[i];
    const gr=g.createLinearGradient(rc.x,rc.y,rc.x+rc.w,rc.y+rc.h); gr.addColorStop(0,st.g1); gr.addColorStop(1,st.g2);
    g.fillStyle=gr; g.fillRect(rc.x-(mapGeo.land&&i>0?20:0),rc.y-(!mapGeo.land&&i<REGIONS.length-1?20:0),rc.w+(mapGeo.land?40:0),rc.h+(!mapGeo.land?40:0)); });
  g.restore();
  const R=rng(4242), nearRoute=(x,y,pad)=>{ for (let i=0;i<pts.length;i++){ if (Math.hypot(pts[i].x-x,pts[i].y-y)<pad+30) return true;
    if (i<pts.length-1 && segDist(x,y,pts[i],pts[i+1])<pad+12) return true; } return false; };
  const sc=Math.max(0.55,Math.min(1.2,Math.min(w,h)/520));
  REGIONS.forEach((r,i)=>{ const rc=regs[i], st=REGION_STYLE[r.id]; const n=Math.round(rc.w*rc.h/2600);
    for (let k=0,tries=0;k<n&&tries<n*8;tries++){ const x=rc.x+R()*rc.w, y=rc.y+18+R()*(rc.h-18); if (nearRoute(x,y,14*sc)) continue; k++;
      if (r.id==='meadow'){ if (R()<0.7) tuft(g,x,y,4*sc,st.tuft); else flowers(g,x,y,R,R()<0.5?'#ffd84a':'#f04a4a'); }
      else if (r.id==='forest'){ treeCluster(g,x,y,10*sc,R,['#1f3d1c','#2d5a28','#477d3a'],1+Math.floor(R()*2)); }
      else if (r.id==='marsh'){ if (R()<0.35) pond(g,x,y,14*sc,R); else reeds(g,x,y,R); }
      else if (r.id==='snow'){ if (R()<0.4) mountain(g,x,y,18*sc+R()*10*sc); else pine(g,x,y,9*sc,true); }
      else if (r.id==='coast'){ const q=R(); if (q<0.35) waves(g,x,y,7*sc); else if (q<0.7) rubble(g,x,y,R,st.stone); else tuft(g,x,y,4*sc,st.tuft); }
      else if (r.id==='dark'){ const q=R(); if (q<0.3) spire(g,x,y,10*sc+R()*6*sc); else if (q<0.65) lavaCrack(g,x,y,8*sc,R); else rubble(g,x,y,R,st.stone); }
      else if (r.id==='glacier'){ const q=R(); if (q<0.35) mountain(g,x,y,16*sc+R()*10*sc); else if (q<0.7) crystal(g,x,y,8*sc,R); else drift(g,x,y,9*sc); }
      else if (r.id==='barrow'){ const q=R(); if (q<0.3) barrowMound(g,x,y,12*sc); else if (q<0.55) standingStone(g,x,y,R); else if (q<0.7) deadTree(g,x,y,R); else if (q<0.85) bones(g,x,y,R); else tuft(g,x,y,4*sc,st.tuft); }
      else if (r.id==='desert'){ const q=R(); if (q<0.45) dune(g,x,y,12*sc); else if (q<0.7) cactus(g,x,y,8*sc); else if (q<0.85) bones(g,x,y,R); else rubble(g,x,y,R,st.stone); }
      else { if (R()<0.4) wallPiece(g,x,y,R); else rubble(g,x,y,R,st.stone); } } });
  // route: dark edge, parchment road, dashes; the part past the last unlocked level is faded
  const lastUn=LEVELS.reduce((a,l)=>isUnlocked(l.id)?l.id:a,1);
  const seg=(from,to,alpha)=>{ if (to<=from) return; g.save(); g.globalAlpha=alpha; g.lineCap='round'; g.lineJoin='round';
    const tracePts=()=>{ g.beginPath(); g.moveTo(pts[from].x,pts[from].y);
      for (let i=from+1;i<=to;i++){ const a=pts[i-1], b=pts[i], mx=(a.x+b.x)/2, my=(a.y+b.y)/2, bend=(i%2?1:-1)*0.12;
        g.quadraticCurveTo(mx-(b.y-a.y)*bend,my+(b.x-a.x)*bend,b.x,b.y); } };
    tracePts(); g.strokeStyle='rgba(40,28,12,.55)'; g.lineWidth=11*sc+2; g.stroke();
    tracePts(); g.strokeStyle='#d9c08a'; g.lineWidth=8*sc; g.stroke();
    tracePts(); g.strokeStyle='rgba(110,80,40,.55)'; g.lineWidth=2; g.setLineDash([6,7]); g.stroke(); g.restore(); };
  seg(0,lastUn-1,1); seg(lastUn-1,pts.length-1,0.45);
  // region borders: a faint line
  g.strokeStyle='rgba(0,0,0,.12)'; g.lineWidth=1;
  regs.forEach((rc,i)=>{ if (!i) return; g.beginPath(); if (mapGeo.land){ g.moveTo(rc.x,0); g.lineTo(rc.x,h); } else { g.moveTo(0,rc.y+rc.h); g.lineTo(w,rc.y+rc.h); } g.stroke(); });
  // the keep at the end of the route
  // the keep stands right behind the last node (the node button is drawn over its gate)
  const lp=pts[pts.length-1]; if (ART.keep){
    const nr=parseFloat(getComputedStyle($mapNodes).getPropertyValue('--node'))/2||24;
    const kw=Math.min(96,nr*3.1), kh=kw*ART.keep.height/ART.keep.width, foot=Math.max(kh+2,lp.y+nr*0.35);
    g.drawImage(ART.keep,lp.x-kw/2,foot-kh,kw,kh); } }
function mountain(g,x,y,r){ g.fillStyle='rgba(60,80,110,.25)'; g.beginPath(); g.ellipse(x,y+2,r*1.1,r*0.25,0,0,7); g.fill();
  g.fillStyle='#8d99a8'; g.beginPath(); g.moveTo(x-r,y); g.lineTo(x,y-r*1.1); g.lineTo(x+r,y); g.closePath(); g.fill();
  g.fillStyle='#6f7b8a'; g.beginPath(); g.moveTo(x,y-r*1.1); g.lineTo(x+r,y); g.lineTo(x+r*0.2,y); g.closePath(); g.fill();
  g.fillStyle='#ffffff'; g.beginPath(); g.moveTo(x-r*0.38,y-r*0.68); g.lineTo(x,y-r*1.1); g.lineTo(x+r*0.4,y-r*0.66); g.lineTo(x+r*0.12,y-r*0.74); g.lineTo(x-r*0.08,y-r*0.6); g.closePath(); g.fill(); }

// ---- encyclopedia and upgrade tree screens (opened from the world map) ----
const SCREENS=['codex','upg','ach'];
function hideScreens(){ SCREENS.forEach((id)=>{ const el=$(id); if (el) el.classList.add('hidden'); }); }
function openScreen(id,noPush){ if (navBusy&&!noPush){ navQueue=()=>openScreen(id); return; } if (!noPush) navPush(id); hideScreens(); $(id).classList.remove('hidden'); if (id==='codex') renderCodex(); else if (id==='ach') renderAch(); else renderUpg();
  const body=$(id).querySelector('.scr-body'); if (body) body.scrollTop=0; }
function closeScreen(){ hideScreens(); renderMapText(); layoutMap(); if (NAV&&SCREENS.includes(navState())) navBack(); }
const fmt=(n)=>{ const v=String(Math.round(n*100)/100); return curLang()==='hu'?v.replace('.',','):v; };
const secU=()=>curLang()==='hu'?'mp':'s';
const esc=(x)=>String(x).replace(/[&<>"]/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function statChips(list){ return '<div class="cx-stats">'+list.map(([k,v])=>'<span class="cx-chip"><i>'+esc(k)+'</i> '+esc(v)+'</span>').join('')+'</div>'; }
function speedWord(sp){ return t(sp<60?'sp_slow':sp<100?'sp_mid':'sp_fast'); }
// a level is reached when it is open on the map (level 1, or the one before it has been won):
// what unlocks there is listed in the encyclopedia even before its intro card was seen (migrated saves)
const reachedLv=(n)=>n<=1||Object.keys(PROG.stars).some((k)=>+k>=n-1&&PROG.stars[k]>0);
function codexEntries(){ const out={ towers:[], foes:[], hero:[], abil:[] };
  for (const ty of TOWER_KEYS){ const d=TOWERS[ty], st=[0,1,2].map((l)=>towerStats({type:ty,level:l}));
    const open=TOWER_UNLOCK[ty]<=1||!!PROG.abil['tw_'+ty]||reachedLv(TOWER_UNLOCK[ty]);
    if (!open){ out.towers.push({ pic:'lock', name:'?', chips:[[t('unlockAt').replace('{n}',TOWER_UNLOCK[ty]),'']], desc:t('cx_lockedTw'), tip:'', locked:true }); continue; }
    const chips=[[t('st_cost'),costOf(ty)]];
    if (ty==='bell') chips.push([t('s_haste'),st.map((x)=>'+'+Math.round(x.haste*100)+'%').join('/')],[t('s_slow'),st.map((x)=>Math.round((1-x.aslow)*100)+'%').join('/')],[t('st_radius'),fmt(st[0].range/TILE)+'\u2013'+fmt(st[2].range/TILE)]);
    else if (ty==='palisade') chips.push([t('st_hp'),st.map((x)=>x.hp).join('/')],[t('s_thorn'),st.map((x)=>x.thorn).join('/')+'/'+secU()]);
    else { chips.push([t('st_dmg'),st.map((x)=>x.dmg).join('/')+(ty==='oil'?'/'+secU():'')+' ('+t(DMG_KIND[d.kind]==='magic'?'s_magic':'s_phys')+')'],
      [t('st_range'),fmt(st[0].range/TILE)+'\u2013'+fmt(st[2].range/TILE)],[t('st_rate'),fmt(st[0].rate)+'\u2013'+fmt(st[2].rate)+' '+secU()]);
      if (d.splash) chips.push([t('s_splash'),fmt(st[0].splash/TILE)+'\u2013'+fmt(st[2].splash/TILE)]);
      if (d.slow) chips.push([t('s_slow'),Math.round((1-d.slow[0])*100)+'\u2013'+Math.round((1-d.slow[2])*100)+'%']); }
    // tier 4: both branches with their numbers
    const extra=['a','b'].map((b)=>{ const bs=towerStats({ type:ty, level:MAXLVL+1, branch:b });
      return '<b>'+esc(t('lv')+' 4 \u00b7 '+brName(ty,b))+'</b> ('+esc('\u25cf '+Math.round(BRANCHES[ty][b].cost*costMul(ty)))+'): '+esc(t('br4d_'+BRANCHES[ty][b].id))+' <span class="cx-num">'+esc(statLine(bs))+'</span>'; });
    out.towers.push({ pic:'tower:'+ty, name:t('tw_'+ty), chips, desc:t('td_'+ty), tip:t('tc_'+ty), extra }); }
  for (const ty of Object.keys(FOES)){ const d=FOES[ty], met=PROG.met.includes(ty);
    if (!met){ out.foes.push({ pic:'lock', name:'?', chips:[], desc:t('cx_locked'), tip:'', locked:true }); continue; }
    const tags=[t(d.fly?'cx_air':'cx_ground')]; if (d.heal) tags.push(t('healing').toLowerCase()); if (d.boss) tags.push(t('bossTag').toLowerCase());
    const chips=[[t('st_hp'),d.hp],[t('st_armor'),Math.round(d.armor*100)+'%'],[t('st_mr'),Math.round(d.mr*100)+'%'],
      [t('st_speed'),speedWord(d.speed)+' ('+d.speed+')'],[t('st_type'),tags.join(', ')],[t('st_reward'),d.reward]];
    if (d.lives>1) chips.push([t('st_lives'),d.lives]);
    if (d.shield) chips.push([t('st_shield'),d.shield]);
    if (d.chill) chips.push([t('st_chill'),'\u2212'+Math.round((1-d.chill.mul)*100)+'%'],[t('st_radius'),fmt(d.chill.rad/TILE)]);
    if (d.fire) chips.push([t('st_fire'),'\u00d7'+d.fire.mul]);
    if (d.rise) chips.push([t('st_rise'),Math.round(d.rise.pct*100)+'%']);
    if (d.summon) chips.push([t('st_summon'),d.summon.n+' \u00d7 '+t('fo_'+d.summon.type)]);
    if (d.spawn&&ty==='golem') chips.push([t('st_splits'),d.spawn.min+' \u00d7 '+t('fo_'+d.spawn.type)]);
    out.foes.push({ pic:'foe:'+ty, name:t('fo_'+ty), chips, desc:t('cd_'+ty), tip:t('cc_'+ty) }); }
  for (const k of HERO_KEYS){ const open=!!PROG.abil.hero||reachedLv(HERO.unlock), D=HEROES[k], s1=heroStats(1,k), s5=heroStats(5,k);
    out.hero.push(open?{ pic:'hero:'+k, name:ht('hero_name',k), chips:[[t('st_hp'),s1.hp+'\u2013'+s5.hp],[t('st_dmg'),s1.dmg+'\u2013'+s5.dmg+' ('+t(D.dk==='magic'?'s_magic':'s_phys')+')']]
      .concat(D.range?[[t('st_range'),fmt(D.range/TILE)]]:[],D.splash?[[t('s_splash'),fmt(D.splash/TILE)]]:[],
      [[t('st_rate'),fmt(D.rate)+' '+secU()],[t('st_respawn'),HERO.respawn+' '+secU()],[t('st_maxlv'),HERO.xp.length]]), desc:ht('hero_desc',k), tip:ht('hero_use',k) }
      :{ pic:'lock', name:'?', chips:[[t('unlockAt').replace('{n}',HERO.unlock),'']], desc:t('cx_lockedHero'), tip:'', locked:true }); }
  for (const k of AB_KEYS){ const a=ABILITIES[k], st=abStats(k), open=!!PROG.abil[k]||reachedLv(a.unlock);
    const chips=[[t('st_cd'),Math.round(st.cd)+' '+secU()]];
    if (k==='charge') chips.unshift([t('st_dmg'),st.dmg+' ('+t('s_phys')+')']);
    else { chips.unshift([t('st_radius'),fmt(st.rad/TILE)]); if (a.ticks) chips.unshift([t('st_dmg'),st.dmg+' ('+t(a.dk==='magic'?'s_magic':'s_phys')+')']); }
    chips.push([t('unlockAt').replace('{n}',a.unlock),'']);
    out.abil.push({ pic:open?'ab:'+k:'lock', name:t('ab_'+k), chips:open?chips:[[t('unlockAt').replace('{n}',a.unlock),'']],
      desc:open?abText(k,'abd'):t('cx_lockedAb'), tip:open?t('abc_'+k):'', locked:!open }); }
  return out; }
function renderCodex(){ $('codexTitle').textContent=t('codex'); $('codexBack').setAttribute('aria-label',t('back')); $('codexBack').title=t('back');
  const e=codexEntries(), sec=(key,list)=>'<section class="cx-sec"><h2>'+t(key)+'</h2><div class="cx-grid">'+list.map((x,i)=>
    '<article class="cx-card'+(x.locked?' locked':'')+'"><canvas class="cx-pic" width="112" height="112" data-pic="'+x.pic+'" aria-hidden="true"></canvas>'+
    '<div class="cx-body"><h3>'+esc(x.name)+'</h3>'+(x.chips.length?statChips(x.chips.map(([a,b])=>[a,b])):'')+
    '<p>'+esc(x.desc)+'</p>'+(x.tip?'<p class="cx-tip">'+esc(x.tip)+'</p>':'')+(x.extra?x.extra.map((h)=>'<p class="cx-br">'+h+'</p>').join(''):'')+'</div></article>').join('')+'</div></section>';
  $('codexBody').innerHTML=sec('cx_towers',e.towers)+sec('cx_foes',e.foes)+sec('cx_hero',e.hero)+sec('cx_abil',e.abil)+'<section class="cx-sec"><h2>'+t('music')+'</h2><p class="cx-credit">'+esc(MUSIC_BY)+'</p></section>';
  $('codexBody').querySelectorAll('canvas.cx-pic').forEach(drawCodexPic); }
function drawCodexPic(c){ const pic=c.dataset.pic, g=c.getContext('2d');
  if (pic==='lock'){ g.clearRect(0,0,c.width,c.height); g.fillStyle='rgba(255,255,255,.35)'; g.font='900 64px "Segoe UI",system-ui,sans-serif';
    g.textAlign='center'; g.textBaseline='middle'; g.fillText('?',c.width/2,c.height/2+4); return; }
  const [kind,id]=pic.split(':');
  if (kind==='hero') drawHeroPic(c,id);
  else if (kind==='foe') drawPortrait(c,id);
  else if (kind==='ab') drawAbilityPic(c,id);
  else { const k=c.width/64; g.setTransform(1,0,0,1,0,0); g.clearRect(0,0,c.width,c.height); g.setTransform(k,0,0,k,0,0);
    const save=ctx; ctx=g; try{ drawTower(32,id==='palisade'?36:30,0.8,false,id,0); } finally { ctx=save; } } }
// node description with its numbers filled in from the data (seconds for the two timing effects, else percent)
function upText(n){ const v=Object.entries(n.fx).map(([k,x])=>(k==='frostSlowT'||k==='bellStun')?fmt(x):k==='bellHaste'?String(Math.round(x*100)):String(Math.round(x*100)));
  return t('ud_'+n.id).replace('{a}',v[0]).replace('{b}',v[1]||''); }
function renderUpg(){ $('upgTitle').textContent=t('upg'); $('upgBack').setAttribute('aria-label',t('back')); $('upgBack').title=t('back');
  const free=upFree(); $('upgPts').textContent=t('upgPts').replace('{n}',free);
  $('upgReset').textContent=t('respec'); $('upgReset').disabled=!PROG.up.length;
  $('upgNote').textContent=t('upgNote');
  $('upgBody').innerHTML=UPGRADES.map((br)=>'<section class="up-br"><h2>'+t('br_'+br.id)+'</h2>'+br.nodes.map((n,i)=>{
    const own=PROG.up.includes(n.id), prevOk=i===0||PROG.up.includes(br.nodes[i-1].id), can=!own&&prevOk&&free>=n.cost;
    const cls=own?'own':can?'can':prevOk?'poor':'lock';
    const state=own?t('owned'):prevOk?'':t('needPrev');
    return '<button class="up-node '+cls+'" data-id="'+n.id+'"'+(can?'':' aria-disabled="true"')+' aria-label="'+esc(t('u_'+n.id)+': '+upText(n)+'. '+(own?t('owned'):'\u2605 '+n.cost+(state?', '+state:'')))+'">'+
      '<span class="up-cost">'+(own?'\u2713':'\u2605'+n.cost)+'</span><span class="up-txt"><b>'+esc(t('u_'+n.id))+'</b><small>'+esc(upText(n))+'</small></span></button>'; }).join('')+'</section>').join('');
  $('upgBody').querySelectorAll('.up-node.can').forEach((b)=>b.addEventListener('click',()=>{ buyUp(b.dataset.id); })); }

// ---- achievements: toast and screen ----
// icons: small inline SVGs (24 x 24), drawn in currentColor so a locked entry is simply greyed out
const ACH_IC={
  flag:'<path d="M6 21V3"/><path d="M6 4h11l-2.5 4L17 12H6"/>',
  crown:'<path d="M3 18h18l-1.5-10-4.5 4-3-6-3 6-4.5-4z"/><path d="M4 21h16"/>',
  star:'<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  star3:'<path d="M12 2.5l1.8 3.7 4 .6-2.9 2.8.7 4L12 11.7l-3.6 1.9.7-4-2.9-2.8 4-.6z"/><path d="M6 13.5l1.2 2.4 2.6.4-1.9 1.8.5 2.6L6 19.5l-2.4 1.2.5-2.6-1.9-1.8 2.6-.4z"/><path d="M18 13.5l1.2 2.4 2.6.4-1.9 1.8.5 2.6-2.4-1.2-2.4 1.2.5-2.6-1.9-1.8 2.6-.4z"/>',
  castle:'<path d="M4 21V9h3V6h2v3h2V6h2v3h2V6h2v3h3v12z"/><path d="M10 21v-5h4v5"/>',
  skull:'<path d="M12 3a7.5 7.5 0 0 0-7.5 7.5c0 2.7 1.4 4.4 3 5.4V20h9v-4.1c1.6-1 3-2.7 3-5.4A7.5 7.5 0 0 0 12 3z"/><circle cx="9" cy="11" r="1.6"/><circle cx="15" cy="11" r="1.6"/><path d="M10.5 20v-2.5M13.5 20v-2.5"/>',
  ice:'<path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7"/><path d="M9.5 3.5L12 6l2.5-2.5M9.5 20.5L12 18l2.5 2.5M3.6 10.3L7 9.2 6 5.7M17 14.8l3.4-1.1-1-3.5M3.6 13.7L7 14.8l-1 3.5M17 9.2l3.4 1.1"/>',
  shield:'<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  medal:'<circle cx="12" cy="14.5" r="5.5"/><path d="M8.5 9.8L6 3h4l2 4.5L14 3h4l-2.5 6.8"/>',
  heart:'<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
  ram:'<path d="M3 15h13l3-3h2v6h-2l-1-1H3z"/><circle cx="7" cy="19" r="1.8"/><circle cx="14" cy="19" r="1.8"/><path d="M6 15V9h8v6"/>',
  loop:'<path d="M12 12c-2-2.6-3.6-4-5.5-4a4 4 0 0 0 0 8c1.9 0 3.5-1.4 5.5-4zm0 0c2 2.6 3.6 4 5.5 4a4 4 0 0 0 0-8c-1.9 0-3.5 1.4-5.5 4z"/>',
  tower:'<path d="M6 21V8h12v13z"/><path d="M5 8V4h3v2h2V4h4v2h2V4h3v4"/><path d="M10.5 21v-4.5h3V21"/>',
  up:'<path d="M12 3l7 7h-4v5H9v-5H5z"/><path d="M8 18h8M9 21h6"/>',
  bolt:'<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  horse:'<path d="M5 20l2-7c-1-1-1.6-2.3-1.6-3.8 0-3 2.6-5.2 6-5.2l3-2 .6 2.4 3.4 4.2-1.6 1.6-2.3-1.2-1.5 2V20"/><circle cx="14.5" cy="7" r=".8"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  tree:'<circle cx="12" cy="4.5" r="2"/><circle cx="6" cy="12" r="2"/><circle cx="18" cy="12" r="2"/><circle cx="12" cy="19.5" r="2"/><path d="M12 6.5v11M10.6 5.9L7.4 10.6M13.4 5.9l3.2 4.7"/>',
};
const achSvg=(ic,cls)=>'<svg class="'+(cls||'')+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(ACH_IC[ic]||ACH_IC.star)+'</svg>';
// toast: a small card at the top right, one at a time (several unlocks at once queue up); pointer-events off
const achQ=[]; let achBusy=false;
function achToast(id){ const x=ACHS.find((a)=>a.id===id); if (x) achToastPush({ ic:x.ic, kick:()=>t('ach_new'), name:()=>t('ach_'+id) }); }
function achToastText(txt){ achToastPush({ ic:'medal', kick:()=>t('ach_title'), name:()=>txt }); }
function achToastPush(item){ if (typeof document==='undefined') return; achQ.push(item); if (!achBusy) achToastNext(); }
function achToastNext(){ const el=document.getElementById('achToast'); const it=achQ.shift();
  if (!el||!el.classList||!it){ achBusy=false; return; } achBusy=true;
  el.innerHTML=achSvg(it.ic,'at-ico')+'<span class="at-txt"><small></small><b></b></span>';
  el.querySelector('small').textContent=it.kick(); el.querySelector('b').textContent=it.name();
  el.classList.remove('hidden','out'); void el.offsetWidth; el.classList.add('in'); if (typeof SFX!=='undefined'&&SFX.ach) SFX.ach();
  setTimeout(()=>{ el.classList.remove('in'); el.classList.add('out');
    setTimeout(()=>{ el.classList.add('hidden'); el.classList.remove('out'); achToastNext(); },320); },achQ.length>2?1600:2800); } // a long queue moves faster
function achDate(ms){ if (!(ms>1)) return ''; try{ return new Date(ms).toLocaleDateString(curLang()==='hu'?'hu-HU':'en-GB'); }catch(e){ return ''; } }
function renderAch(){ $('achTitle').textContent=t('ach_title'); $('achBack').setAttribute('aria-label',t('back')); $('achBack').title=t('back');
  const got=achCount(), all=ACHS.length; $('achPts').textContent=got+'/'+all;
  $('achNote').textContent=t('ach_note');
  $('achBar').style.width=Math.round(got/all*100)+'%'; $('achBarWrap').setAttribute('aria-label',got+'/'+all);
  $('achBody').innerHTML=ACHS.map((x)=>{ const on=achHas(x.id), need=achNum(x.need), have=x.have?Math.min(achNum(x.have),need):0;
    const prog=!on&&x.have&&need?'<div class="ach-prog"><i style="width:'+Math.round(have/need*100)+'%"></i></div><span class="ach-num">'+have+'/'+need+'</span>':'';
    const date=on?achDate(ACH.got[x.id]):'';
    return '<article class="ach-card'+(on?' on':'')+'" aria-label="'+esc(t('ach_'+x.id)+': '+t('achd_'+x.id)+' ('+(on?t('ach_done'):t('locked'))+')')+'">'+
      '<span class="ach-ico">'+achSvg(x.ic)+'</span><div class="ach-body"><h3>'+esc(t('ach_'+x.id))+'</h3><p>'+esc(t('achd_'+x.id))+'</p>'+
      (on?'<span class="ach-ok">\u2713 '+esc(t('ach_done'))+(date?' \u00b7 '+esc(date):'')+'</span>':prog)+'</div></article>'; }).join(''); }
function buyUp(id){ const br=UPGRADES.find((b)=>b.nodes.some((n)=>n.id===id)); if (!br) return false;
  const i=br.nodes.findIndex((n)=>n.id===id), n=br.nodes[i];
  if (PROG.up.includes(id)||(i>0&&!PROG.up.includes(br.nodes[i-1].id))||upFree()<n.cost) return false;
  PROG.up.push(id); saveProg(); BONUS=calcBonus(PROG.up); if (!$('upg').classList.contains('hidden')) renderUpg(); achCheck(); return true; }
function respec(){ PROG.up=[]; saveProg(); BONUS=calcBonus(PROG.up); if (!$('upg').classList.contains('hidden')) renderUpg(); }
$('codexBtn').addEventListener('click',()=>openScreen('codex'));
$('endlessBtn').addEventListener('click',()=>{ ac(); if (!endlessOpen()){ showToast(t('endlessLocked').replace('{n}',ENDLESS_UNLOCK),2.5); return; }
  const go=()=>{ navPush('level'); openLevel(ENDLESS_ID); }; if (navBusy) navQueue=go; else go(); });
$('upgBtn').addEventListener('click',()=>openScreen('upg'));
$('codexBack').addEventListener('click',closeScreen);
$('upgBack').addEventListener('click',closeScreen);
$('achBtn').addEventListener('click',()=>openScreen('ach'));
$('achBack').addEventListener('click',closeScreen);
$('upgReset').addEventListener('click',respec);
document.addEventListener('keydown',(e)=>{ if (e.key==='Escape' && SCREENS.some((id)=>!$(id).classList.contains('hidden'))) closeScreen(); });
if (window.ResizeObserver && $mapArea) new ResizeObserver(()=>layoutMap()).observe($mapArea);
window.addEventListener('resize',()=>layoutMap());

// ---- layout: keep the canvas 16:9, fit-contain inside #stage (letterboxed by the stage background) ----
// The page height follows the visible viewport (visualViewport, else innerHeight) through --app-h, so a WebView or
// browser whose layout viewport is taller than what is on screen cannot push the board's bottom row off screen.
// Short landscape (phones): the board is exactly 16:9 at the full safe height and the menu column (#hud over
// #buildbar) takes exactly the width that is left (--side-w), so there is no empty strip and no frame.
// When the leftover is under SIDE_MIN (an 18:9 phone leaves 80 px, a 16:9 screen none), the board
// has to give up room, and the layout that wastes less screen area wins (data-lay on #game):
//   'side': the board shrinks to (aw - SIDE_MIN) wide; waste = that width x the strip left above/below it.
//   'bar' : a one-row bottom bar BAR_H tall (only where the full row fits, aw >= BAR_MIN_W); the board fills the
//           height above it; waste = the strips left beside it.
const SIDE_MIN=120, SIDE_MAX=320, SIDE_NARROW=150, SIDE_WIDE=176, BAR_H=52, BAR_MIN_W=820;
function chooseLayout(aw,ah){ const full=ah*W/H, left=aw-full;
  if (left>=SIDE_MIN){ const bw=Math.floor(full); return { lay:'side', side:Math.min(SIDE_MAX,aw-bw), waste:0, board:[bw,Math.floor(bw*H/W)] }; }
  const sw=aw-SIDE_MIN, sideWaste=sw*(ah-sw*H/W);
  const side={ lay:'side', side:SIDE_MIN, waste:Math.round(sideWaste), board:[Math.floor(sw),Math.floor(sw*H/W)] };
  if (aw<BAR_MIN_W) return side;
  const bh=ah-BAR_H, bw=Math.min(aw,bh*W/H), barWaste=aw*bh-bw*bw*H/W;
  return barWaste<sideWaste?{ lay:'bar', side:0, waste:Math.round(barWaste), board:[Math.floor(bw),Math.floor(bw*H/W)] }:side; }
// var, not const: fitSide may be reached (through fitPickNames / syncAbilities) before this block runs
var $game=$('game'), $hudEl=$('hud'), $bbEl=$('buildbar'), fitBusy=false, layNow=null;
const insetProbe=document.createElement('div');
insetProbe.style.cssText='position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;'+
  'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
if (document.body) document.body.appendChild(insetProbe);
function safeInsets(){ const c=getComputedStyle(insetProbe);
  return { t:parseFloat(c.paddingTop)||0, r:parseFloat(c.paddingRight)||0, b:parseFloat(c.paddingBottom)||0, l:parseFloat(c.paddingLeft)||0 }; }
const isShortLand=()=>!!(window.matchMedia&&window.matchMedia('(orientation:landscape) and (max-height:540px)').matches);
const isSideLayout=()=>isShortLand()&&$game.dataset.lay!=='bar';
function fitViewport(){ const vv=window.visualViewport;
  const h=Math.round(vv&&vv.scale<=1.01?Math.min(window.innerHeight,vv.height):window.innerHeight);
  const de=document.documentElement; if (h>0&&de&&de.style) de.style.setProperty('--app-h',h+'px');
  const ins=safeInsets(), aw=window.innerWidth-ins.l-ins.r, ah=h-ins.t-ins.b;
  if (aw>0&&ah>0&&isShortLand()){ const L=chooseLayout(aw,ah); layNow=L;
    if ($game.dataset.lay!==L.lay) $game.dataset.lay=L.lay;
    $game.style.setProperty('--side-w',Math.round(L.side||SIDE_MIN)+'px');
    const nar=L.lay==='side'&&L.side<SIDE_NARROW?'1':'0'; if ($game.dataset.narrow!==nar) $game.dataset.narrow=nar;
    const wide=L.lay==='side'&&L.side>=SIDE_WIDE?'1':'0'; if ($game.dataset.wide!==wide) $game.dataset.wide=wide; }
  else { layNow=null; delete $game.dataset.lay; delete $game.dataset.narrow; delete $game.dataset.wide; } }
// the side column steps down through compact levels (data-fit 1..3) until every control is visible without scrolling
function fitSide(){ if (fitBusy||!$game) return; fitBusy=true;
  try { if ($game.dataset.lay==='bar'){ if ($game.dataset.fit) delete $game.dataset.fit;
      // safety net: a bar whose row does not fit (BAR_MIN_W is the measured worst case) gives way to the side column
      if ($bbEl.scrollWidth>$bbEl.clientWidth+1||$hudEl.scrollWidth>$hudEl.clientWidth+1){ $game.dataset.lay='side'; $game.dataset.narrow='1';
        $game.dataset.wide='0'; $game.style.setProperty('--side-w',SIDE_MIN+'px'); if (layNow) layNow.lay='side*'; } else return; }
    if (!isSideLayout()){ if ($game.dataset.fit) delete $game.dataset.fit; return; }
    const over=()=>$bbEl.scrollHeight>$bbEl.clientHeight+1||$hudEl.scrollHeight>$hudEl.clientHeight+1;
    let lv=0; $game.dataset.fit='0';
    while (over()&&lv<3){ lv++; $game.dataset.fit=String(lv); }
  } finally { fitBusy=false; } }
function fitCanvas(){ const cs=getComputedStyle($stage);
  const aw=$stage.clientWidth-(parseFloat(cs.paddingLeft)||0)-(parseFloat(cs.paddingRight)||0),
    ah=$stage.clientHeight-(parseFloat(cs.paddingTop)||0)-(parseFloat(cs.paddingBottom)||0); if(aw<=0||ah<=0) return;
  let w=Math.min(aw,ah*W/H), h=w*H/W;
  w=Math.floor(w); h=Math.floor(h);
  cv.style.width=w+'px'; cv.style.height=h+'px'; cssK=w/W;
  if (S.menu) positionMenu(); fitPickNames(); }
function relayout(){ fitViewport(); fitCanvas(); }
window.addEventListener('resize',relayout);
if (window.visualViewport) window.visualViewport.addEventListener('resize',relayout);
window.addEventListener('orientationchange',()=>setTimeout(()=>{ relayout(); layoutMap(); },60));
if (window.ResizeObserver) new ResizeObserver(fitCanvas).observe($stage);
fitViewport();
fitCanvas();
// portrait "rotate your phone" tip; dismissal is remembered
const $rot=$('rotTip');
if (localStorage.getItem('ih_rot')==='0') $rot.classList.add('off');
$('rotX').addEventListener('click',()=>{ $rot.classList.add('off'); localStorage.setItem('ih_rot','0'); fitCanvas(); });

// ---- loop ----
let last=0,acc=0; const STEP=1/60;
function frame(ts){ if (AD.busy){ last=0; requestAnimationFrame(frame); return; } // an ad is on screen
  if(!last) last=ts; let dt=(ts-last)/1000; last=ts; if(dt>0.25) dt=0.25;
  acc+=dt*SPEED; while(acc>=STEP){ update(STEP); acc-=STEP; } if ($map.classList.contains('hidden')) render(); requestAnimationFrame(frame); }
applyLang(); syncHud();
if (NAV){ history.replaceState({ ih:'root' },''); history.pushState({ ih:'map' },''); }
showMap(); requestAnimationFrame(frame);
achBoot(); renderMapText();
// the map's keep picture may arrive after the first draw
(function waitKeep(n){ if (ART.keep) { layoutMap(); return; } if (n>0) setTimeout(()=>waitKeep(n-1),250); })(20);

// test / tools hook: only with ?debug=1 in the URL (the balance simulator sets it too)
if (/[?&]debug=1(&|$)/.test((window.location&&location.search)||'')) window.__LK={ musicPlan:()=>LEVELS.map(musOf).join(' '), get gains(){ return { sfx:master&&master.gain.value, mus:musBus&&musBus.gain.value, vo:voBus&&voBus.gain.value }; }, musicEnd:(sec)=>{ const el=musCur.el; el.currentTime=el.duration-sec; return el.duration; }, get music(){ const c=musCur; return { cur:c&&c.k, want:musicWant(), n:musAll.length, t:c&&c.el.currentTime, paused:musAll.every((m)=>m.el.paused), g:c&&c.g.gain.value }; }, get S(){return S;}, get LV(){return LV;}, get SPOTS(){return SPOTS;}, get PATHS(){return PATHS;},
  reset, startWave, callWave, closeCard, update, buildable, isPath, build, upgrade, spotAt,
  TOWERS, FOES, get WAVES(){return WAVES;}, LEVELS, REGIONS, loadLevel, openLevel, showMap, starsFor,
  start(){ if (ovMode==='intro'&&!S.running){ $overlay.classList.add('hidden'); S.running=true; syncHud(); } },
  get PROG(){return PROG;}, setStars(id,n){ PROG.stars[id]=n; saveProg(); renderMapText(); if (!$map.classList.contains('hidden')) drawMap(); },
  resetProgress(){ PROG=migrateProg({}); saveProg(); renderMapText(); },
  roadMask, towerStats, buildQueue, earlyReward, get BREAK_T(){return LV.breakT;}, hurt, applyLang, setLang,
  ABILITIES, UPGRADES, MODES, castCharge, castBell, startAim, cancelAim, abStats, abReady, nearestRoad, pointAlong, leftOf,
  get MODE(){return MODE;}, setMode(m){ MODE=m; }, buyUp, respec, upFree, costOf, calcBonus, migrateProg, openScreen, closeScreen,
  setUpgrades(ids){ PROG.up=ids.slice(); saveProg(); BONUS=calcBonus(PROG.up); }, get BONUS(){return BONUS;},
  setMedal(id,m){ recordMedal(id,m); renderMapText(); }, get GOLD0(){ return startGold(); },
  BRANCHES, HERO, TOWER_KEYS, TOWER_UNLOCK, specialise, repair, sell, refreshTower, HEROES, heroKey, chooseHero, castStorm, get hero(){ return S.hero; }, moveHero, castBanner, heroStats, spawnFoe, towerAvail, heroAvail,
  get LAY(){ return layNow; }, chooseLayout, get ACH(){ return ACH; }, ACHS, achCheck, achGrant, achCount, renderAch, gainXp,
  say, voLog, voNext, voBag, voPreload, clips, get voCur(){ return voCur; }, get actx(){ return actx; }, VO, BIG_FOES,
  render, renderMenu, openMenu, closeMenu, get pools(){ return S.pools; }, AD, Ads, adOffer, continueLevel, end };
