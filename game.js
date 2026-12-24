'use strict';
/* Ironhold - tower-defense (canvas 2D, no framework). Medieval. 3 towers, 5 foes, upgrades,
 * 20 levels (levels.js) on fixed build plots, a world map and stars per level. */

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
};
const MAXLVL = 2;
// damage type per projectile kind: armor reduces physical, magic resist reduces magic.
// Catapult splash ignores half of the target's armor.
const DMG_KIND = { arrow:'phys', stone:'phys', frost:'magic' };
const SPLASH_ARMOR_MUL = 0.5;

// ---- enemies ----
// armor / mr = fraction of physical / magic damage removed. fly: catapults cannot target or splash it.
// heal: a healer restores `amt` HP (+ `pct` of max HP) to every other foe within `rad` every `every` s.
const FOES = {
  goblin: { hp:46,  speed:72,  r:15, reward:7,  armor:0,    mr:0,   color:'#6fb24a', edge:'#2f4a1e' },
  wolf:   { hp:26,  speed:124, r:12, reward:5,  armor:0,    mr:0,   color:'#8a8178', edge:'#3a352e' },
  ogre:   { hp:170, speed:46,  r:23, reward:22, armor:0.6,  mr:0,   color:'#b65a46', edge:'#5a2518' },
  bat:    { hp:50,  speed:90,  r:13, reward:8,  armor:0,    mr:0,   color:'#5b4a6e', edge:'#241a30', fly:true },
  healer: { hp:110, speed:56,  r:15, reward:18, armor:0.1,  mr:0.5, color:'#8c7a4e', edge:'#3e3218',
            heal:{ every:2.0, rad:1.9*TILE, amt:14, pct:0.08 } },
};
const FLY_ALT = 30; // flyers are drawn (and hit) this many units above their path position
// foes that get an info card the first time they appear (the goblin is the baseline)
const CARD_FOES = ['wolf','ogre','bat','healer'];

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
};
const AB_KEYS = ['charge','bell'];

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
  return { cd:a.cd*(1-bo('cdAll')), rad:a.rad*(1+bo('bellRad')), stun:a.stun+bo('bellStun'), vuln:a.vuln+bo('bellVuln'), vulnT:a.vulnT }; }
// build price of a tower type with the upgrade discounts
function costMul(type){ return 1-(type==='archer'?bo('archerCost'):bo('cfCost')); }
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
function loadLevel(id,mode){ LV=levelById(id); if (mode!==undefined) MODE=mode;
  if (MODE!=='normal' && !MODES.includes(MODE)) MODE='normal';
  BONUS=calcBonus(PROG.up);
  PATHS=LV.paths.map(toPts);
  FLYPATHS=LV.paths.map((wp)=>toPts([wp[0],wp[wp.length-1]]));
  WAVES=MODE==='siege'?[siegeWave(LV)]:LV.waves; pathCells=cellsOf(LV.paths);
  OPENS=MODE==='siege'?LV.paths.map(()=>0):LV.opens;
  ENTRIES=LV.paths.map(entryInfo);
  const g=PATHS[0][PATHS[0].length-1]; GATE={ x:g.x, y:g.y };
  SPOTS=LV.spots.map(([c,r],i)=>({ c, r, i, x:px(c), y:py(r) }));
  // info cards: the first wave of this level that contains a carded foe type
  const met=new Set(); WAVES.forEach((w)=>{ w.intros=[];
    for (const s of w.lanes.flat()) if (CARD_FOES.includes(s.type) && !met.has(s.type)){ met.add(s.type); w.intros.push(s.type); } });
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
const FOE_ART={ bat:'flyer' };
const ART={}, ART_TRY={};
function loadArt(k,ext){ if (ART_TRY[k]) return; ART_TRY[k]=1; if (typeof Image==='undefined') return;
  const im=new Image(); im.onload=()=>{ ART[k]=im; }; im.onerror=()=>{ ART_TRY[k]=2; }; im.src='art/'+k+(ext||'.png'); }
['archer','catapult','frost','goblin','wolf','ogre','keep','cave','flyer','healer','hero','bell'].forEach((k)=>loadArt(k));
function sprite(im,x,footY,w,flip,alpha){ const h=w*im.height/im.width;
  ctx.save(); if(alpha!=null) ctx.globalAlpha=alpha;
  if(flip){ ctx.translate(x,0); ctx.scale(-1,1); ctx.drawImage(im,-w/2,footY-h,w,h); }
  else ctx.drawImage(im,x-w/2,footY-h,w,h);
  ctx.restore(); }
let S;
// waveIdx = number of waves started; spawners = wave lanes still spawning (they may overlap after an
// early call); nextT = seconds until the next wave starts by itself (-1 = no countdown running).
function startGold(){ let g=LV.gold; if (MODE==='hard') g*=HARD_GOLD; if (MODE==='siege') g*=SIEGE_GOLD;
  return Math.round(g*(1+bo('startGold'))); }
function reset(){ S={ level:LV.id, mode:MODE, gold:startGold(), life:MODE==='one'?1:LV.lives, waveIdx:0, running:false, over:false, won:false,
  foes:[], towers:[], shots:[], fx:[], towerAt:{}, spawners:[], nextT:-1, card:null, stars:0, medal:false,
  waveActive:false, sel:(S&&S.sel)||'archer', hover:null, menu:null, t:0,
  ab:{ charge:{ cd:0 }, bell:{ cd:0 } }, aim:null, charges:[] }; }

// ---- progress (stars per level; a level is unlocked when the one before it has at least 1 star) ----
// save format v2 (key ih_prog): { v:2, stars:{id:n}, medals:{id:{hard,one,siege}}, up:[node ids], abil:{key:1}
// (ability intro card seen), met:[foe types met] }. A phase-2 save ({stars}) is migrated in place: the stars
// are kept, met foes are taken from the old ih_seen card list.
const PROG_KEY='ih_prog', PROG_V=2;
function migrateProg(p){ p=(p&&typeof p==='object')?p:{};
  const out={ v:PROG_V, stars:{}, medals:{}, up:[], abil:{}, met:[] };
  if (p.stars&&typeof p.stars==='object') for (const k in p.stars){ const n=+p.stars[k]; if (n>0) out.stars[k]=Math.min(3,n); }
  if (p.medals&&typeof p.medals==='object') for (const k in p.medals){ const m=p.medals[k]||{}; out.medals[k]={};
    MODES.forEach((md)=>{ if (m[md]) out.medals[k][md]=1; }); }
  if (Array.isArray(p.up)) out.up=p.up.filter((id)=>UP_NODES.some((n)=>n.id===id));
  if (p.abil&&typeof p.abil==='object') AB_KEYS.forEach((k)=>{ if (p.abil[k]) out.abil[k]=1; });
  let seen=[]; try{ seen=JSON.parse(localStorage.getItem('ih_seen')||'[]'); }catch(e){}
  out.met=[...new Set([...(Array.isArray(p.met)?p.met:[]),...(Array.isArray(seen)?seen:[])])].filter((x)=>x in FOES);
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
const abAvail=(k)=>!!LV&&(LV.id>=ABILITIES[k].unlock||!!PROG.abil[k]);
function markMet(type){ if (PROG.met.includes(type)) return; PROG.met.push(type); saveProg(); }

// per-region look of the procedural level backgrounds and of the world map
const REGION_STYLE = {
  meadow:{ g1:'#6a9c49', g2:'#4c7b34', blot:['#7fb257','#43702d','#5d8f3f'], road:['#5c4428','#8a6a3f','#a07d4b'], tuft:'rgba(40,70,25,.5)', stone:['#bdb7a8','#8f897b'] },
  forest:{ g1:'#41703a', g2:'#2c5228', blot:['#4f8143','#26472a','#5a6b2e'], road:['#46331d','#6e5230','#82623a'], tuft:'rgba(20,45,20,.55)', stone:['#a9a596','#7b776a'] },
  marsh: { g1:'#67734a', g2:'#4b5736', blot:['#7a8452','#3f4a2f','#5d5a3a'], road:['#4a3d2a','#6f5e40','#857250'], tuft:'rgba(40,52,28,.55)', stone:['#a3a08f','#77745f'] },
  snow:  { g1:'#eef3f8', g2:'#cfdbe7', blot:['#ffffff','#bccbdb','#dfe8f1'], road:['#7d7468','#a39a8c','#b9b0a2'], tuft:'rgba(120,140,160,.35)', stone:['#d6d9de','#99a0aa'] },
  ruins: { g1:'#7d7f6c', g2:'#5f6253', blot:['#8d8f78','#55584a','#6f7a5a'], road:['#4d4840','#7b746a','#8f887c'], tuft:'rgba(50,58,40,.5)', stone:['#c3bdb0','#8a8478'] },
};

loadLevel(1);

// ---- UI refs ----
const $=(id)=>document.getElementById(id);
const $gold=$('gold'),$life=$('life'),$wave=$('wave'),$waveBtn=$('waveBtn'),$hint=$('hint'),
  $overlay=$('overlay'),$ovTitle=$('ovTitle'),$ovText=$('ovText'),$ovBtn=$('ovBtn'),
  $menu=$('towerMenu'),$tmTitle=$('tmTitle'),$tmStats=$('tmStats'),$tmUp=$('tmUp'),$tmSell=$('tmSell');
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
  picks.forEach(p=>{ p.querySelector('.t-name').textContent = t('tw_'+p.dataset.tower); });
  renderOverlay();
  if (S.card) renderCard();
  document.querySelectorAll('.lang-btn').forEach((lb)=>{
    lb.querySelectorAll('[data-l]').forEach(sp=>sp.classList.toggle('on',sp.dataset.l===curLang()));
    lb.setAttribute('aria-label',t('lang')+': '+curLang().toUpperCase()); });
  $('hudLang').textContent=curLang().toUpperCase(); $('hudLang').setAttribute('aria-label',t('lang')+': '+curLang().toUpperCase());
  $('rotTxt').textContent=t('rotate'); $('rotX').setAttribute('aria-label',t('close'));
  $('soundBtn').setAttribute('aria-label',t('sound'));
  $('mapBtn').setAttribute('aria-label',t('map')); $('mapBtn').title=t('map');
  if (S.menu){ renderMenu(); positionMenu(); }
  renderMapText();
  if (!$('codex').classList.contains('hidden')) renderCodex();
  if (!$('upg').classList.contains('hidden')) renderUpg();
  renderAim(); abKey=''; renderConfirm();
  hudKey=''; syncHud();
}
document.querySelectorAll('.lang-btn,#hudLang').forEach((b)=>b.addEventListener('click',()=>{ setLang(curLang()==='hu'?'en':'hu'); applyLang(); }));

// ---- sound (WebAudio, synthesized; no asset files) ----
let soundOn = localStorage.getItem('ih_sound') !== '0';
let actx=null, lastShoot=0;
function ac(){ if(!actx){ try{ actx=new (window.AudioContext||window.webkitAudioContext)(); }catch(e){} } return actx; }
function beep(freq,dur,type,gain,slideTo){ if(!soundOn) return; const a=ac(); if(!a) return;
  const o=a.createOscillator(), g=a.createGain(); o.type=type||'square';
  o.frequency.setValueAtTime(freq,a.currentTime);
  if(slideTo) o.frequency.exponentialRampToValueAtTime(slideTo,a.currentTime+dur);
  g.gain.setValueAtTime(gain||0.08,a.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001,a.currentTime+dur);
  o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime+dur); }
const SFX={
  shoot:()=>{ if(S.t-lastShoot>0.07){ lastShoot=S.t; beep(620,0.06,'square',0.035);} },
  kill:()=>beep(360,0.14,'sawtooth',0.05,120),
  boom:()=>beep(140,0.22,'sawtooth',0.09,60),
  build:()=>{beep(440,0.07,'square',0.06);setTimeout(()=>beep(660,0.09,'square',0.06),70);},
  up:()=>{beep(520,0.07,'square',0.06);setTimeout(()=>beep(820,0.1,'square',0.06),70);},
  win:()=>{[523,659,784,1046].forEach((f,i)=>setTimeout(()=>beep(f,0.18,'triangle',0.08),i*120));},
  lose:()=>beep(200,0.5,'sawtooth',0.09,70),
  charge:()=>{[0,90,180,270].forEach((d)=>setTimeout(()=>beep(150+d/3,0.07,'triangle',0.07,90),d)); setTimeout(()=>beep(392,0.25,'square',0.05,523),40);},
  bell:()=>{ beep(330,1.1,'sine',0.12,326); beep(660,0.8,'triangle',0.05,655); beep(990,0.5,'sine',0.03); } };
const SVG_SPK='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+
  '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/>';
const SVG_ON=SVG_SPK+'<path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/></svg>';
const SVG_OFF=SVG_SPK+'<path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>';
function updSoundBtn(){ const b=$('soundBtn'); b.innerHTML = soundOn?SVG_ON:SVG_OFF; b.classList.toggle('off',!soundOn);
  b.setAttribute('aria-pressed',soundOn?'true':'false'); }
$('soundBtn').addEventListener('click',()=>{ soundOn=!soundOn; localStorage.setItem('ih_sound',soundOn?'1':'0'); updSoundBtn(); if(soundOn){ ac(); beep(660,0.08,'square',0.06);} });
updSoundBtn();

// ---- service worker ----
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(()=>{});

// the wave can be called when nothing is spawning (the first wave waits for the player)
function canCall(){ return S.running&&!S.over&&!S.card&&S.waveIdx<WAVES.length&&S.spawners.length===0; }
let hudKey='';
function syncHud(){
  $gold.textContent=S.gold; $life.textContent=S.life;
  $wave.textContent=Math.min(S.waveIdx,WAVES.length)+'/'+WAVES.length;
  $waveBtn.disabled=!canCall();
  const bonus=S.nextT>0?earlyReward(S.nextT):0;
  const key=curLang()+'|'+S.waveIdx+'|'+bonus;
  if (key!==hudKey){ hudKey=key;
    $waveBtn.innerHTML='';
    $waveBtn.append(S.waveIdx===0?t('start'):t('next'));
    if (bonus>0){ const b=document.createElement('span'); b.className='wb-bonus'; b.textContent='+'+bonus; $waveBtn.append(b); }
    $waveBtn.setAttribute('aria-label',(S.waveIdx===0?t('start'):t('next'))+(bonus>0?' (+'+bonus+' '+t('gold')+')':'')); }
  // countdown bar along the bottom of the button
  $waveBtn.style.setProperty('--cd', S.nextT>0 ? (S.nextT/LV.breakT).toFixed(3) : '0');
  picks.forEach(p=>{ const c=costOf(p.dataset.tower); p.style.opacity=S.gold>=c?1:.5;
    const b=p.querySelector('.t-cost b'); if (b && b.textContent!==String(c)) b.textContent=c; });
  syncAbilities();
}

// ---- tower helpers ----
function towerStats(tw){ const d=TOWERS[tw.type],l=tw.level, ty=tw.type;
  const dm = ty==='archer'?bo('archerDmg'):ty==='catapult'?bo('catDmg'):bo('frostDmg');
  return { range:d.range[l]*(ty==='archer'?1+bo('archerRange'):1), dmg:Math.round(d.dmg[l]*(1+dm)),
           rate:d.rate[l]*(ty==='archer'?1/(1+bo('archerRate')):1), splash:d.splash?d.splash[l]*(1+bo('catSplash')):0,
           slow:d.slow?d.slow[l]:0, slowT:(d.slowT||0)+(ty==='frost'?bo('frostSlowT'):0), proj:d.proj, kind:d.kind,
           pierce:ty==='archer'?bo('archerPierce'):0 }; }
function upCost(tw){ const d=TOWERS[tw.type]; return tw.level<MAXLVL?Math.round(d.up[tw.level+1]*costMul(tw.type)):0; }

// ---- input: towers stand on the level's fixed plots ----
function evtPos(e){ const r=cv.getBoundingClientRect();
  return { x:(e.clientX-r.left)*(W/r.width), y:(e.clientY-r.top)*(H/r.height), rect:r }; }
const SPOT_HIT=TILE*0.98; // tap radius around a plot centre (plots are >= 2 tiles apart, so taps never overlap)
function spotAt(x,y){ let best=null,bd=SPOT_HIT; for (const s of SPOTS){ const d=Math.hypot(s.x-x,s.y-y); if (d<=bd){ bd=d; best=s; } } return best; }
const spotAtCell=(c,r)=>SPOTS.find((s)=>s.c===c&&s.r===r)||null;
function buildable(c,r){ return !!spotAtCell(c,r)&&!S.towerAt[c+','+r]; }
// place a tower on a plot (used by taps and by the test hook); returns the tower or null
function build(spot,type){ type=type||S.sel; const cost=costOf(type);
  if (!spot||S.towerAt[spot.c+','+spot.r]||S.gold<cost) return null;
  S.gold-=cost;
  const tw={ c:spot.c,r:spot.r,x:spot.x,y:spot.y,type,level:0,spent:cost,cd:0 };
  S.towers.push(tw); S.towerAt[spot.c+','+spot.r]=tw; return tw; }
function upgrade(tw){ if (!tw||tw.level>=MAXLVL) return false; const uc=upCost(tw); if (S.gold<uc) return false;
  S.gold-=uc; tw.level++; tw.spent+=uc; return true; }

cv.addEventListener('pointermove',(e)=>{ const p=evtPos(e); S.hover=spotAt(p.x,p.y); S.hoverPt=p; });
cv.addEventListener('pointerleave',()=>{ S.hover=null; S.hoverPt=null; });
cv.addEventListener('pointerdown',(e)=>{
  if (S.over||!S.running) return;
  const p=evtPos(e);
  // targeting mode: the tap casts the ability; a charge needs the road (the bar says so and stays open)
  if (S.aim){ ac(); if (cast(S.aim,p.x,p.y)) cancelAim(); else if (S.aim==='charge'){ aimMsg='aimNoRoad'; renderAim(); } return; }
  const spot=spotAt(p.x,p.y);
  const existing=spot&&S.towerAt[spot.c+','+spot.r];
  if (existing){ openMenu(existing); return; }
  closeMenu();
  if (!spot){ flashHint(()=>t('hintNoBuild')); return; }
  if (S.gold<costOf(S.sel)){ flashHint(()=>t('hintNoGold')); return; }
  ac(); build(spot,S.sel); SFX.build(); syncHud();
});
// flashHint takes a function that returns the text (so it can be re-rendered in another language)
// default hint: two sentences; the second one is hidden on short landscape screens to save height
function defaultHint(){ $hint.textContent=''; const a=document.createElement('span'), b=document.createElement('span');
  a.textContent=t('hintBuild'); b.className='hint2'; b.textContent=' '+t('hintBuild2'); $hint.append(a,b); }
let hintTimer=0, hintFn=null; function flashHint(fn,dur){ hintFn=fn; $hint.textContent=fn(); hintTimer=dur||2.2;
  // short messages also go to a toast when the hint line is hidden (short landscape with the ability row)
  if ((dur||2.2)<=3 && getComputedStyle($hint).display==='none') showToast(fn(),dur||2.2); }
let toastT=0;
function showToast(text,dur){ const el=$('toast'); el.textContent=text; el.classList.remove('hidden');
  clearTimeout(toastT); toastT=setTimeout(()=>el.classList.add('hidden'),(dur||2.2)*1000); }

// tower menu: positioned in #stage coordinates (the menu's offset parent), just above the tower;
// flips below it near the top edge and is clamped inside the stage.
function openMenu(tw){ S.menu=tw; renderMenu(); $menu.classList.remove('hidden'); positionMenu(); }
function positionMenu(){ const tw=S.menu; if(!tw) return;
  const cr=cv.getBoundingClientRect(), sr=$stage.getBoundingClientRect(), k=cr.height/H;
  const sx=cr.left-sr.left+tw.x*(cr.width/W), sy=cr.top-sr.top+tw.y*k;
  const mw=$menu.offsetWidth, mh=$menu.offsetHeight, pad=4, sw=$stage.clientWidth, shh=$stage.clientHeight;
  const above=sy-Math.max(14,50*k)-mh, below=sy+Math.max(14,36*k);
  let top=above>=pad?above:(below+mh<=shh-pad?below:above);
  top=Math.max(pad,Math.min(shh-mh-pad,top));
  const left=Math.max(pad,Math.min(sw-mw-pad,sx-mw/2));
  $menu.style.left=Math.round(left)+'px'; $menu.style.top=Math.round(top)+'px'; }
function closeMenu(){ S.menu=null; $menu.classList.add('hidden'); }
function renderMenu(){ const tw=S.menu; if(!tw) return; const st=towerStats(tw);
  $tmTitle.textContent=towerName(tw.type)+'  '+t('lv')+' '+(tw.level+1);
  let s=t('s_dmg')+' '+st.dmg+' ('+t(DMG_KIND[st.kind]==='magic'?'s_magic':'s_phys')+') · '+t('s_range')+' '+Math.round(st.range/TILE*10)/10;
  if (st.splash) s+=' · '+t('s_splash'); if (st.slow) s+=' · '+t('s_slow');
  $tmStats.textContent=s;
  if (tw.level<MAXLVL){ const uc=upCost(tw); $tmUp.textContent=t('upgrade')+' ● '+uc;
    $tmUp.disabled=S.gold<uc; } else { $tmUp.textContent=t('max'); $tmUp.disabled=true; }
  $tmSell.textContent=t('sell')+' ● '+Math.floor(tw.spent*0.6);
}
$tmUp.addEventListener('click',()=>{ if (upgrade(S.menu)){ SFX.up(); renderMenu(); syncHud(); } });
$tmSell.addEventListener('click',()=>{ const tw=S.menu; if(!tw) return;
  S.gold+=Math.floor(tw.spent*0.6); delete S.towerAt[tw.c+','+tw.r];
  S.towers=S.towers.filter(x=>x!==tw); closeMenu(); syncHud(); });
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
  const modeHp=MODE==='hard'?HARD_HP:1;
  if (w.parts) for (const pt of w.parts) S.spawners.push({ queue:pt.queue, qIdx:0, timer:pt.delay, interval:pt.interval, hp:pt.hp*(LV.hp||1)*modeHp });
  else for (const lane of w.lanes) S.spawners.push({ queue:lane, qIdx:0, timer:0, interval:w.interval, hp:(w.hp||1)*(LV.hp||1)*modeHp });
  S.waveIdx++; S.nextT=-1; S.waveActive=true; syncHud(); }

// ---- intro cards: shown once per foe type (remembered in localStorage), pause the game ----
function seenList(){ try{ return JSON.parse(localStorage.getItem('ih_seen')||'[]'); }catch(e){ return []; } }
function seenCard(type){ return seenList().includes(type); }
function openCard(type){ S.card=type; closeMenu(); renderCard(); $card.classList.remove('hidden'); syncHud();
  setTimeout(()=>{ try{ $cardBtn.focus({preventScroll:true}); }catch(e){} },0); }
function abText(k,key){ const st=abStats(k);
  return t(key+'_'+k).replace('{d}',st.dmg).replace('{s}',String(Math.round(st.stun*10)/10).replace('.',curLang()==='hu'?',':'.'))
    .replace('{v}',Math.round((st.vuln||0)*100)).replace('{t}',st.vulnT); }
function renderCard(){ const type=S.card; if(!type) return;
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
  $('cardTags').textContent=tags.join(' \u00b7 ');
  $cardBtn.textContent=t('gotIt'); $card.setAttribute('aria-label',t('fo_'+type));
  drawPortrait($('cardPic'),type); }
function closeCard(){ const type=S.card; if(!type) return;
  if (type.startsWith('ab:')){ PROG.abil[type.slice(3)]=1; saveProg(); S.card=null; $card.classList.add('hidden');
    const nx=nextAbilityCard(); if (nx) openCard('ab:'+nx); else syncHud(); return; }
  const l=seenList(); if(!l.includes(type)){ l.push(type); try{ localStorage.setItem('ih_seen',JSON.stringify(l)); }catch(e){} }
  S.card=null; $card.classList.add('hidden'); beginWave(); }
$cardBtn.addEventListener('click',closeCard);
function drawPortrait(c,type){ const k=c.width/64, g=c.getContext('2d'); const d=FOES[type];
  g.setTransform(1,0,0,1,0,0); g.clearRect(0,0,c.width,c.height); g.setTransform(k,0,0,k,0,0);
  const f={ type, x:32, y:d.fly?(ART.flyer?62:44):36, r:Math.min(d.r,17), color:d.color, edge:d.edge, hp:1, maxHp:1,
    armor:0, mr:0, wob:0, face:1, slowT:0, fly:d.fly, noBar:true };
  const save=ctx; ctx=g; try{ drawFoe(f); } finally { ctx=save; } }

// ---- spawning & update ----
// hpMul: per-wave toughness (wave hp x level hp), so later waves are not just longer.
// Bats on a flyDirect level take the straight line from their entrance to the gate.
function spawnFoe(type,hpMul,pathIdx){ const d=FOES[type], hp=Math.round(d.hp*(hpMul||1));
  const pi=Math.min(pathIdx||0,PATHS.length-1);
  const path=(d.fly&&LV.flyDirect)?FLYPATHS[pi]:PATHS[pi];
  markMet(type);
  S.foes.push({ type, path, x:path[0].x, y:path[0].y, seg:0, hp, maxHp:hp, speed:d.speed,
    reward:goldIn(d.reward), r:d.r, color:d.color, edge:d.edge, armor:d.armor||0, mr:d.mr||0, fly:!!d.fly,
    heal:d.heal||null, healCd:d.heal?d.heal.every*0.6:0, slowT:0, slowMul:1, stunT:0, vulnT:0, vuln:0, wob:Math.random()*6 }); }
// Gold income (bounties, early-call bonus) after the hard-mode cut
function goldIn(g){ return g; } // hard mode cuts the starting Gold only (see startGold)
// the point projectiles aim at / hit (flyers are above their path position)
const aimY=(f)=>f.fly?f.y-FLY_ALT:f.y;
// distance a foe still has to walk to the gate (towers shoot the one closest to it)
const leftOf=(f)=>{ const n=f.path[f.seg+1]; return n?f.path.rem[f.seg+1]+Math.hypot(n.x-f.x,n.y-f.y):0; };
// all damage goes through here: armor (scaled by armorMul) cuts physical, magic resist cuts magic
function hurt(f,dmg,kind,armorMul){ if (f.hp<=0||f.gone) return;
  const red = kind==='magic' ? f.mr : f.armor*(armorMul==null?1:armorMul);
  f.hp-=dmg*(1-red)*(f.vulnT>0?1+f.vuln:1);
  if (f.hp<=0){ S.gold+=f.reward; SFX.kill(); } }

function update(dt){
  if (!S.running||S.over||S.paused) return;
  // under an info card the battle is paused, only the floating texts / effects finish
  if (S.card){ for (const e of S.fx) e.t+=dt; S.fx=S.fx.filter(e=>e.t<e.max); return; }
  S.t+=dt; for (const k of AB_KEYS) if (S.ab[k].cd>0) S.ab[k].cd=Math.max(0,S.ab[k].cd-dt);
  if (hintTimer>0){ hintTimer-=dt; if(hintTimer<=0){ hintTimer=0; hintFn=null; defaultHint(); } }

  for (const sp of S.spawners){ sp.timer-=dt;
    if (sp.timer<=0 && sp.qIdx<sp.queue.length){ const s=sp.queue[sp.qIdx++]; spawnFoe(s.type,sp.hp,s.path); sp.timer=sp.interval; } }
  S.spawners=S.spawners.filter(sp=>sp.qIdx<sp.queue.length);
  // countdown to the next wave starts as soon as the current one has finished spawning
  if (S.waveIdx>0 && S.waveIdx<WAVES.length && S.spawners.length===0){
    if (S.nextT<0) S.nextT=LV.breakT;
    else { S.nextT-=dt; if (S.nextT<=0){ S.nextT=-1; beginWave(); if (S.card) { syncHud(); return; } } } }

  for (const f of S.foes){
    if (f.hp<=0) continue;
    if (f.slowT>0) f.slowT-=dt;
    if (f.vulnT>0) f.vulnT-=dt;
    f.wob+=dt*(f.fly?14:10)*(f.stunT>0?0.15:1);
    if (f.stunT>0){ f.stunT-=dt; if (f.healT>0) f.healT-=dt; continue; } // stunned: no walking, no healing
    const spd=f.speed*(f.slowT>0?f.slowMul:1);
    const P=f.path, tgt=P[f.seg+1];
    if (!tgt){ f.reached=true; continue; }
    const dx=tgt.x-f.x,dy=tgt.y-f.y,d=Math.hypot(dx,dy),step=spd*dt;
    if (Math.abs(dx)>0.5) f.face=dx<0?-1:1;
    if (d<=step){ f.x=tgt.x; f.y=tgt.y; f.seg++; if (!P[f.seg+1]) f.reached=true; } else { f.x+=dx/d*step; f.y+=dy/d*step; }
    if (f.heal){ f.healCd-=dt; if (f.healCd<=0){ const h=f.heal; f.healCd=h.every; let any=false;
      for (const o of S.foes){ if (o===f||o.hp<=0||o.gone||o.hp>=o.maxHp) continue;
        if (Math.hypot(o.x-f.x,o.y-f.y)<=h.rad){ o.hp=Math.min(o.maxHp,o.hp+h.amt+o.maxHp*h.pct); o.healT=0.5; any=true; } }
      S.fx.push({kind:'heal',x:f.x,y:f.y,t:0,max:0.6,r:h.rad,strong:any}); } }
    if (f.healT>0) f.healT-=dt;
  }
  updateCharges(dt);
  for (const f of S.foes){ if (f.reached&&!f.gone){ f.gone=true; S.life=Math.max(0,S.life-1); if(S.life<=0) end(false); } }
  if (S.over) return;

  for (const tw of S.towers){ tw.cd-=dt; if (tw.cd>0) continue;
    const st=towerStats(tw);
    let best=null,bl=1e9;
    for (const f of S.foes){ if (f.hp<=0||f.gone||f.reached) continue;
      if (f.fly && st.kind==='stone') continue; // catapults cannot hit flyers
      if (Math.hypot(f.x-tw.x,f.y-tw.y)<=st.range){ const l=leftOf(f); if (l<bl){ bl=l; best=f; } } }
    if (best){ tw.cd=st.rate; SFX.shoot();
      if (st.kind==='stone'){ S.shots.push({kind:'stone',x:tw.x,y:tw.y-14,sx:tw.x,sy:tw.y-14,tx:best.x,ty:best.y,
        t0:0,dur:Math.hypot(best.x-tw.x,best.y-tw.y)/st.proj+0.15,dmg:st.dmg,splash:st.splash,ang:0}); }
      else { S.shots.push({kind:st.kind,x:tw.x,y:tw.y-14,target:best,dmg:st.dmg,speed:st.proj,
        slow:st.slow,slowT:st.slowT,ang:0,armorMul:1-st.pierce}); } }
  }

  for (const p of S.shots){ if (p.dead) continue;
    if (p.kind==='stone'){ p.t0+=dt; const k=Math.min(1,p.t0/p.dur);
      p.x=p.sx+(p.tx-p.sx)*k; p.y=p.sy+(p.ty-p.sy)*k;
      if (k>=1){ explode(p.tx,p.ty,p.splash,p.dmg); p.dead=true; } continue; }
    const tg=p.target;
    if (!tg||tg.hp<=0||tg.gone){ p.dead=true; continue; }
    const dx=tg.x-p.x,dy=aimY(tg)-p.y,d=Math.hypot(dx,dy),step=p.speed*dt; p.ang=Math.atan2(dy,dx);
    if (d<=step+tg.r){
      if (p.kind==='frost'){ tg.slowT=p.slowT; tg.slowMul=p.slow; }
      hurt(tg,p.dmg,DMG_KIND[p.kind],p.armorMul); p.dead=true;
    } else { p.x+=dx/d*step; p.y+=dy/d*step; } }

  for (const e of S.fx){ e.t+=dt; } S.fx=S.fx.filter(e=>e.t<e.max);
  S.foes=S.foes.filter(f=>f.hp>0&&!f.gone); S.shots=S.shots.filter(p=>!p.dead);

  S.waveActive = S.spawners.length>0 || S.foes.length>0;
  if (!S.over && S.waveIdx>=WAVES.length && !S.waveActive) end(true);
  syncHud();
}
function explode(x,y,radius,dmg){ S.fx.push({x,y,t:0,max:0.35,r:radius}); SFX.boom();
  for (const f of S.foes){ if (f.hp<=0||f.gone) continue;
    if (f.fly) continue; // the stone lands on the road
    if (Math.hypot(f.x-x,f.y-y)<=radius+f.r) hurt(f,dmg,'phys',SPLASH_ARMOR_MUL); } }
function end(won){ S.over=true; S.won=won; S.running=false; closeMenu(); S.nextT=-1;
  S.stars=won&&MODE==='normal'?starsFor(LV,S.life):0;
  if (won&&MODE==='normal') recordWin(LV.id,S.stars);
  if (won&&MODE!=='normal') S.medal=recordMedal(LV.id,MODE)||true;
  cancelAim();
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
  S.ab.charge.cd=st.cd; S.ab.charge.full=st.cd; SFX.charge(); syncHud(); return true; }
function castBell(x,y){ if (!abUsable()||!abReady('bell')) return false;
  const st=abStats('bell');
  for (const f of S.foes){ if (f.hp<=0||f.gone) continue;
    if (Math.hypot(f.x-x,f.y-y)<=st.rad+f.r){ f.stunT=Math.max(f.stunT,st.stun); f.vulnT=st.vulnT; f.vuln=st.vuln; } }
  S.fx.push({ kind:'bell', x, y, r:st.rad, t:0, max:1.1 });
  S.ab.bell.cd=st.cd; S.ab.bell.full=st.cd; SFX.bell(); syncHud(); return true; }
function cast(k,x,y){ return k==='charge'?castCharge(x,y):castBell(x,y); }
function updateCharges(dt){ const a=ABILITIES.charge;
  for (const c of S.charges){ c.d+=a.speed*dt;
    for (let i=0;i<a.riders;i++){ const ride=c.d-i*a.gap; if (ride<0||ride>c.max) continue;
      const pos=pointAlong(c.path,c.a0-ride);
      if (i===0 && Math.random()<dt*14) S.fx.push({ kind:'dust', x:pos.x+(Math.random()-0.5)*14, y:pos.y+10, t:0, max:0.5 });
      for (const f of S.foes){ if (f.fly||f.hp<=0||f.gone||c.hit.has(f)) continue;
        if (Math.hypot(f.x-pos.x,f.y-pos.y)<=a.hitR+f.r){ c.hit.add(f); hurt(f,c.dmg,'phys');
          if (f.hp>0){ pushBack(f,a.knock); f.stunT=Math.max(f.stunT,a.stun); }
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
  const im=ART[k==='charge'?'hero':'bell'];
  if (im){ const s=Math.min(w/im.width,h/im.height)*0.9, iw=im.width*s, ih=im.height*s; g.drawImage(im,(w-iw)/2,(h-ih)/2,iw,ih); return; }
  if (k==='bell'){ bellShape(g,w/2,h/2,w*0.32); return; }
  const save=ctx; ctx=g; try{ g.setTransform(w/64,0,0,h/64,0,0); drawRiderVec(30,54,false); } finally { ctx=save; } }

// ---- ability buttons and targeting ----
const abBtns={}; document.querySelectorAll('.abil').forEach((b)=>{ abBtns[b.dataset.ab]=b;
  b.addEventListener('click',()=>{ const k=b.dataset.ab; if (S.aim===k){ cancelAim(); return; } startAim(k); }); });
function startAim(k){ if (!abUsable()||!abReady(k)) return; closeMenu(); S.aim=k;
  const bar=document.getElementById('aimBar'); if (bar){ bar.classList.remove('hidden'); renderAim(); }
  document.getElementById('stage').classList.add('aiming'); syncAbilities(); }
function cancelAim(msg){ if (S) S.aim=null; const bar=document.getElementById('aimBar'); if (bar) bar.classList.add('hidden');
  const st=document.getElementById('stage'); if (st) st.classList.remove('aiming'); aimMsg=null; if (S&&Object.keys(abBtns).length) syncAbilities(); }
let aimMsg=null;
function renderAim(){ if (!S||!S.aim) return; document.getElementById('aimTxt').textContent=aimMsg?t(aimMsg):t('aim_'+S.aim);
  document.getElementById('aimX').textContent=t('cancel'); }
document.getElementById('aimX').addEventListener('click',()=>cancelAim());
document.addEventListener('keydown',(e)=>{ if (e.key==='Escape'&&S&&S.aim) cancelAim(); });
let abKey='';
function syncAbilities(){ let any=false, key=curLang()+'|'+(S.aim||'');
  for (const k of AB_KEYS){ const b=abBtns[k]; if (!b) continue; const av=abAvail(k); b.classList.toggle('hidden',!av); if (!av) continue; any=true;
    const ab=S.ab[k], full=ab.full||abStats(k).cd, frac=ab.cd>0?ab.cd/full:0, ready=ab.cd<=0;
    b.style.setProperty('--cd',frac.toFixed(3));
    b.disabled=!abUsable()||!ready; b.classList.toggle('ready',ready&&abUsable()); b.classList.toggle('aiming',S.aim===k);
    const sec=ready?'':String(Math.ceil(ab.cd)); const cdEl=b.querySelector('.ab-cd'); if (cdEl.textContent!==sec) cdEl.textContent=sec;
    key+='|'+k+(ready?'r':Math.ceil(ab.cd)); }
  const row=document.getElementById('abilRow'); if (row) row.classList.toggle('hidden',!any);
  if (key!==abKey){ abKey=key; for (const k of AB_KEYS){ const b=abBtns[k]; if (!b) continue;
    const ab=S.ab[k]; b.setAttribute('aria-label',t('ab_'+k)+': '+(ab.cd<=0?t('abReady'):t('abWait').replace('{n}',Math.ceil(ab.cd))));
    b.title=t('ab_'+k); b.setAttribute('aria-pressed',S.aim===k?'true':'false'); } } }
// ability intro cards: shown once, when a level with a new ability starts
function nextAbilityCard(){ return AB_KEYS.find((k)=>abAvail(k)&&!PROG.abil[k]); }
function maybeAbilityCard(){ const k=nextAbilityCard(); if (k) openCard('ab:'+k); }

// ---- overlay panel: level start ('intro'), result ('win' / 'lose') ----
let ovMode='intro';
const starHtml=(n,cls)=>'<span class="stars '+(cls||'')+'" aria-hidden="true">'+[0,1,2].map((i)=>'<i class="'+(i<n?'on':'')+'">\u2605</i>').join('')+'</span>';
const medalHtml=(m,on,cls)=>'<span class="medal m-'+m+(on?' on':'')+(cls?' '+cls:'')+'" aria-hidden="true"></span>';
function modeText(m){ if (m==='normal') return t('lvInfo').replace('{w}',LV.waves.length).replace('{l}',LV.lives)+' '+t('starRule').replace('{n}',Math.ceil(LV.lives*0.9));
  return t('md_'+m).replace('{g}',startGold()); }
function renderModes(){ const box=$('ovModes'); if (!box) return;
  box.classList.toggle('hidden',ovMode!=='intro'); if (ovMode!=='intro') return;
  if (!modesOpen(LV.id)){ box.innerHTML='<p class="ov-chlock">'+t('chLocked')+'</p>'; return; }
  box.innerHTML='<div class="ov-chtitle">'+t('challenges')+'</div><div class="mode-chips">'+['normal'].concat(MODES).map((m)=>
    '<button class="mode-chip'+(MODE===m?' sel':'')+'" data-mode="'+m+'" aria-pressed="'+(MODE===m)+'"'+
    (m!=='normal'?' aria-label="'+t('m_'+m)+(hasMedal(LV.id,m)?' ('+t('medalHave')+')':'')+'"':'')+'>'+
    (m!=='normal'?medalHtml(m,hasMedal(LV.id,m)):'')+'<span>'+t('m_'+m)+'</span></button>').join('')+'</div>';
  box.querySelectorAll('.mode-chip').forEach((b)=>b.addEventListener('click',()=>{ if (ovMode!=='intro'||S.running) return;
    loadLevel(LV.id,b.dataset.mode); renderOverlay(); hudKey=''; syncHud(); })); }
function renderOverlay(){ if (!LV) return;
  const nextLv=LEVELS.find((l)=>l.id===LV.id+1);
  $ovKicker.textContent=regionName(LV.region)+' \u00b7 '+t('levelN').replace('{n}',LV.id)+(MODE!=='normal'?' \u00b7 '+t('m_'+MODE):'');
  renderModes();
  $ovMap.textContent=t('map');
  $ovBtn2.classList.toggle('hidden',ovMode!=='win');
  // when the main button already goes to the map (last level, challenge win), the extra Map button is hidden
  $ovMap.classList.toggle('hidden',ovMode==='win'&&(!nextLv||MODE!=='normal'));
  $ovTip.classList.toggle('hidden',ovMode!=='intro');
  $ovStars.classList.toggle('hidden',ovMode==='lose');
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
  $ovStars.setAttribute('role','img'); }
$ovBtn.addEventListener('click',()=>{ ac();
  if (ovMode==='intro'){ $overlay.classList.add('hidden'); S.running=true; syncHud(); flashHint(()=>L(LV.tip),7); maybeAbilityCard(); return; }
  if (ovMode==='win'&&MODE!=='normal'){ showMap(); return; }
  if (ovMode==='win'){ const n=LEVELS.find((l)=>l.id===LV.id+1); if (n) openLevel(n.id); else showMap(); return; }
  openLevel(LV.id,MODE); });
$ovBtn2.addEventListener('click',()=>{ openLevel(LV.id,MODE); });
$ovMap.addEventListener('click',()=>leaveToMap());
// HUD map button: a battle in progress is paused and asks first
$('mapBtn').addEventListener('click',()=>{ if (battleOn()) openConfirm(); else leaveToMap(); });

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
function openConfirm(){ if (!battleOn()) return; S.paused=true; cancelAim(); closeMenu(); renderConfirm(); $('confirm').classList.remove('hidden');
  setTimeout(()=>{ try{ $('cfStay').focus({preventScroll:true}); }catch(e){} },0); }
function renderConfirm(){ $('cfTitle').textContent=t('cfTitle'); $('cfText').textContent=t('cfText'); $('cfLeave').textContent=t('cfLeave'); $('cfStay').textContent=t('cfStay'); }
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
  if ((s==='codex'||s==='upg') && !inLevelView() && $(s).classList.contains('hidden')) openScreen(s,true); });

// ---- screens ----
function openLevel(id,mode){ if (!isUnlocked(id)) return;
  if (mode&&mode!=='normal'&&!modesOpen(id)) mode='normal';
  loadLevel(id,mode||'normal'); closeMenu(); cancelAim(); $card.classList.add('hidden'); hintTimer=0; hintFn=null; defaultHint();
  $map.classList.add('hidden'); ovMode='intro'; renderOverlay(); $overlay.classList.remove('hidden');
  try{ localStorage.setItem('ih_last',String(id)); }catch(e){}
  hudKey=''; syncHud(); fitCanvas(); }
function showMap(){ if (S){ S.running=false; S.paused=false; } closeMenu(); cancelAim(); hideScreens(); closeConfirm(true); $card.classList.add('hidden'); if (S&&S.card) S.card=null;
  $overlay.classList.add('hidden'); $map.classList.remove('hidden'); layoutMap(); }

// ---- render ----
function roundRect(x,y,w,h,r){ ctx.beginPath(); ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r);
  ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); }
function drawRoad(){ const pass=[['#5c4428',0.80],['#8a6a3f',0.60],['rgba(120,92,52,.9)',0.46]];
  for (const [col,wd] of pass) strokePaths(ctx,PATHS,TILE*wd,col); }
function drawTower(x,y,scale,ghost,type,level){ const im=ART[type];
  if (im){ const lv=level||0, k=scale*(1+lv*0.09);
    ctx.fillStyle='rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(x,y+22,27*k,9*k,0,0,7); ctx.fill();
    sprite(im,x,y+26,66*k,false,ghost?0.6:null);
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
function drawFoe(f){ const bob=Math.sin(f.wob)*1.5; const y=f.y+bob; const big=f.r; const im=ART[FOE_ART[f.type]||f.type];
  if (im && f.fly){ // painted flyer: shadow on the road, body FLY_ALT above it
    const sw=big*4.4, sh=sw*im.height/im.width, fy=f.y-FLY_ALT+Math.sin(f.wob*0.5)*2.5;
    ctx.fillStyle='rgba(0,0,0,.20)'; ctx.beginPath(); ctx.ellipse(f.x,f.y+big*0.6,big*1.2,big*0.35,0,0,7); ctx.fill();
    if (f.slowT>0){ ctx.strokeStyle='rgba(190,235,255,.95)'; ctx.lineWidth=2; ctx.beginPath(); ctx.ellipse(f.x,f.y+big*0.6,big*1.4,big*0.45,0,0,7); ctx.stroke(); }
    sprite(im,f.x,fy+sh*0.5,sw,(f.face||1)<0);
    if (f.healT>0) healGlow(f.x,fy,big);
    drawBar(f,fy-sh*0.5-4,big*1.8); return; }
  if (im){ ctx.fillStyle='rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(f.x,f.y+big*0.9,big*1.05,big*0.38,0,0,7); ctx.fill();
    const sw=big*(f.type==='wolf'?4.2:f.type==='ogre'?2.45:f.type==='healer'?3.1:3.0);
    if (f.slowT>0){ ctx.save(); ctx.globalAlpha=0.45; ctx.fillStyle='#9fd8ff'; ctx.beginPath(); ctx.ellipse(f.x,f.y+big*0.9,big*1.3,big*0.5,0,0,7); ctx.fill(); ctx.restore();
      ctx.strokeStyle='rgba(190,235,255,.95)'; ctx.lineWidth=2; ctx.beginPath(); ctx.ellipse(f.x,f.y+big*0.9,big*1.3,big*0.5,0,0,7); ctx.stroke(); }
    sprite(im,f.x,y+big*1.05,sw,(f.face||1)<0);
    const top=y-sw*im.height/im.width*0.95+big*1.05;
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
  if (f.healT>0) healGlow(f.x,y,big);
  drawBar(f,f.y-big-10,big*1.8); }
// HP bar plus small resist icons at its left end: grey shield = armor, violet star = magic resist
function drawBar(f,top,w){ if (f.noBar) return;
  const hpw=w*Math.max(0,f.hp/f.maxHp);
  ctx.fillStyle='rgba(0,0,0,.55)'; ctx.fillRect(f.x-w/2,top,w,4);
  ctx.fillStyle=hpw>w*.4?'#9fe07a':'#ff6b6b'; ctx.fillRect(f.x-w/2,top,hpw,4);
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
    ctx.fillStyle='#4a3a28'; ctx.beginPath(); ctx.arc(p.x,p.y-arc,5,0,7); ctx.fill(); return; }
  ctx.save(); ctx.translate(p.x,p.y); ctx.rotate(p.ang);
  if (p.kind==='frost'){ ctx.fillStyle='#bfe6f5'; ctx.beginPath(); ctx.arc(2,0,4,0,7); ctx.fill();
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
function rubble(g,x,y,R,cols){ for (let i=0;i<4;i++) rock(g,x+(R()-0.5)*16,y+(R()-0.5)*8,3+R()*4,cols,false); }
function deadTree(g,x,y,R){ g.fillStyle='rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(x+8,y+3,14,4,0,0,7); g.fill();
  g.strokeStyle='#4a3a2a'; g.lineCap='round'; g.lineWidth=4; g.beginPath(); g.moveTo(x,y); g.lineTo(x,y-26); g.stroke();
  g.lineWidth=2.2; g.beginPath(); g.moveTo(x,y-14); g.lineTo(x-10,y-24); g.moveTo(x,y-20); g.lineTo(x+9,y-30); g.moveTo(x,y-26); g.lineTo(x-4,y-36); g.stroke(); }

// ---- build plots ----
function drawPlot(s,hl){ const x=s.x, y=s.y+6, st=REGION_STYLE[LV.region]||REGION_STYLE.meadow;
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
  if (S.towerAt[s.c+','+s.r]) return;
  // subtle marker: a faint gold ring that brightens when the selected tower is affordable
  const ok=S.gold>=costOf(S.sel), pulse=0.5+0.5*Math.sin(S.t*3+s.i);
  ctx.strokeStyle=hl?'rgba(255,224,120,.95)':(ok?'rgba(255,214,110,'+(0.35+0.25*pulse)+')':'rgba(255,240,210,.22)');
  ctx.lineWidth=hl?3:2; ctx.setLineDash([5,4]); ctx.beginPath(); ctx.ellipse(x,y-1,16,9.5,0,0,7); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle=ok?'rgba(255,214,110,.75)':'rgba(255,240,210,.35)'; ctx.beginPath(); ctx.arc(x,y-1,2.6,0,7); ctx.fill(); }

// entrance cave per path (shown once the path has been opened), red warning before a path's first wave
function drawEntrance(pi){ const e=ENTRIES[pi];
  if (ART.cave){ if (e.side==='left') sprite(ART.cave,44,e.y+30,92);
    else if (e.side==='top') sprite(ART.cave,e.x,e.y+52,84);
    else sprite(ART.cave,e.x,H+16,84); }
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
  if (painted) ctx.drawImage(painted,0,0,W,H);
  else { if (!bgCache) bgCache=buildBg(LV); ctx.drawImage(bgCache,0,0,W,H); }
  const hoverFree=S.hover&&!S.over&&S.running&&!S.towerAt[S.hover.c+','+S.hover.r]?S.hover:null;
  for (const s of SPOTS) drawPlot(s,s===hoverFree);
  // entrances: a path's cave appears with its first wave; the red mark warns one wave ahead
  for (let pi=0;pi<PATHS.length;pi++){ const op=OPENS[pi];
    if (pi===0 || S.waveIdx>=op) drawEntrance(pi);
    if (pi>0 && !S.over && S.waveIdx===op) drawWarning(pi); }
  drawKeep(GATE.x-18,GATE.y);
  if (hoverFree){ const tt=TOWERS[S.sel];
    ctx.fillStyle=S.gold>=costOf(S.sel)?'rgba(255,255,255,.10)':'rgba(255,107,107,.14)';
    ctx.beginPath(); ctx.arc(hoverFree.x,hoverFree.y,tt.range[0]*(S.sel==='archer'?1+bo('archerRange'):1),0,7); ctx.fill();
    ctx.strokeStyle='rgba(255,255,255,.25)'; ctx.lineWidth=1; ctx.stroke(); drawTower(hoverFree.x,hoverFree.y,1,true,S.sel,0); }
  if (S.menu){ const st=towerStats(S.menu); ctx.strokeStyle='rgba(255,207,77,.7)'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.arc(S.menu.x,S.menu.y,st.range,0,7); ctx.stroke(); }
  // depth sort: towers and foes drawn by their foot y so tall sprites overlap correctly
  const ents=[]; for (const tw of S.towers) ents.push([tw.y+20,0,tw]); for (const f of S.foes) ents.push([f.y+f.r+(f.fly?10000:0),1,f]);
  ents.sort((a,b)=>a[0]-b[0]);
  for (const [,k,o] of ents){ if (k===0) drawTower(o.x,o.y,1,false,o.type,o.level); else drawFoe(o); }
  drawCharges();
  for (const f of S.foes) if (f.stunT>0||f.vulnT>0) drawFoeStatus(f);
  for (const p of S.shots) drawShot(p);
  for (const e of S.fx){ const k=e.t/e.max;
    if (e.kind==='txt'){ ctx.save(); ctx.globalAlpha=Math.min(1,(1-k)*2); ctx.font='800 30px "Segoe UI",system-ui,sans-serif';
      ctx.textAlign='center'; ctx.lineWidth=5; ctx.strokeStyle='#3a2708'; ctx.fillStyle='#ffcf4d';
      const ty=e.y-k*36; ctx.strokeText(e.text,e.x,ty); ctx.fillText(e.text,e.x,ty);
      ctx.beginPath(); ctx.arc(e.x+ctx.measureText(e.text).width/2+14,ty-10,8,0,7); ctx.stroke(); ctx.fill(); ctx.restore(); continue; }
    if (e.kind==='bell'){ drawBellFx(e); continue; }
    if (e.kind==='dust'){ ctx.fillStyle='rgba(150,120,80,'+(0.45*(1-k))+')'; ctx.beginPath(); ctx.arc(e.x,e.y-k*6,4+k*8,0,7); ctx.fill(); continue; }
    if (e.kind==='hit'){ ctx.strokeStyle='rgba(255,240,200,'+(1-k)+')'; ctx.lineWidth=2.5; ctx.beginPath();
      for (let i=0;i<6;i++){ const an=i*1.047; ctx.moveTo(e.x+Math.cos(an)*6,e.y+Math.sin(an)*6); ctx.lineTo(e.x+Math.cos(an)*(10+k*8),e.y+Math.sin(an)*(10+k*8)); } ctx.stroke(); continue; }
    if (e.kind==='heal'){ ctx.strokeStyle='rgba(125,255,142,'+((e.strong?0.75:0.35)*(1-k))+')'; ctx.lineWidth=3;
      ctx.beginPath(); ctx.arc(e.x,e.y,e.r*(0.25+0.75*k),0,7); ctx.stroke(); continue; }
    ctx.strokeStyle='rgba(255,180,90,'+(0.8*(1-k))+')'; ctx.lineWidth=3;
    ctx.beginPath(); ctx.arc(e.x,e.y,e.r*k,0,7); ctx.stroke(); }
  // targeting preview under the pointer (desktop): the bell ring, or the charge start on the road
  if (S.aim && S.hoverPt){ const hp=S.hoverPt;
    if (S.aim==='bell'){ const r=abStats('bell').rad; ctx.fillStyle='rgba(255,214,110,.14)'; ctx.strokeStyle='rgba(255,214,110,.8)'; ctx.lineWidth=2;
      ctx.setLineDash([8,6]); ctx.beginPath(); ctx.arc(hp.x,hp.y,r,0,7); ctx.fill(); ctx.stroke(); ctx.setLineDash([]); }
    else { const n=nearestRoad(hp.x,hp.y), ok=n&&n.d<=ABILITIES.charge.tapR;
      if (ok){ const path=PATHS[n.pi], len=Math.min(ABILITIES.charge.len,n.a);
        ctx.strokeStyle='rgba(255,230,150,.55)'; ctx.lineWidth=TILE*0.34; ctx.lineCap='round'; ctx.beginPath();
        for (let a=0;a<=len;a+=12){ const q=pointAlong(path,n.a-a); if (!a) ctx.moveTo(q.x,q.y); else ctx.lineTo(q.x,q.y); } ctx.stroke(); }
      ctx.fillStyle=ok?'rgba(255,214,110,.9)':'rgba(255,107,107,.8)'; ctx.beginPath(); ctx.arc(hp.x,hp.y,7,0,7); ctx.fill(); } }
  if (S.menu){ positionMenu(); }
}

// ---- world map: 5 regions, 20 level nodes along a route (columns in landscape, bands in portrait) ----
const MAP_LAND={ fx:[0.27,0.73,0.29,0.71], fy:[0.80,0.61,0.42,0.24] };
const MAP_PORT={ fx:[0.15,0.38,0.62,0.85], fy:[0.64,0.50,0.64,0.50] };
let mapGeo=null;
const mapNodeEls=[]; const mapRegEls=[];
(function buildMapDom(){ if (!$mapNodes) return;
  REGIONS.forEach((r)=>{ const el=document.createElement('div'); el.className='map-reg'; el.dataset.region=r.id; $mapNodes.append(el); mapRegEls.push(el); });
  LEVELS.forEach((lv)=>{ const b=document.createElement('button'); b.className='mnode'; b.dataset.id=lv.id;
    b.innerHTML='<span class="mn-medals"></span><span class="mn-num">'+lv.id+'</span><span class="mn-stars"></span>';
    b.addEventListener('click',()=>{ if (!isUnlocked(lv.id)) return; const go=()=>{ navPush('level'); openLevel(lv.id); };
      if (navBusy) navQueue=go; else go(); });
    $mapNodes.append(b); mapNodeEls.push(b); }); })();
function mapPositions(w,h){ const land=w>=h*1.05, pts=[], regs=[];
  REGIONS.forEach((r,ri)=>{ let rect;
    if (land) rect={ x:w*ri/5, y:0, w:w/5, h };
    else rect={ x:0, y:h*(4-ri)/5, w, h:h/5 };
    regs.push(rect);
    for (let k=0;k<4;k++){ let fx,fy;
      if (land){ fx=MAP_LAND.fx[k]; fy=ri%2?MAP_LAND.fy[3-k]:MAP_LAND.fy[k]; }
      else { fx=ri%2?MAP_PORT.fx[3-k]:MAP_PORT.fx[k]; fy=MAP_PORT.fy[k]; }
      pts.push({ x:rect.x+rect.w*fx, y:rect.y+rect.h*fy }); } });
  return { land, pts, regs, w, h }; }
function layoutMap(){ if (!$mapArea||$map.classList.contains('hidden')) return;
  const w=$mapArea.clientWidth, h=$mapArea.clientHeight; if (!w||!h) return;
  mapGeo=mapPositions(w,h);
  const node=Math.max(44,Math.min(58,Math.round(Math.min(w,h)*(mapGeo.land?0.12:0.1))));
  $mapNodes.style.setProperty('--node',node+'px');
  mapNodeEls.forEach((b,i)=>{ const p=mapGeo.pts[i]; b.style.left=Math.round(p.x)+'px'; b.style.top=Math.round(p.y)+'px'; });
  mapRegEls.forEach((el,i)=>{ const r=mapGeo.regs[i]; el.style.left=Math.round(r.x+8)+'px'; el.style.top=Math.round(r.y+6)+'px'; el.style.maxWidth=Math.round(r.w-16)+'px'; });
  renderMapText(); drawMap(); }
function renderMapText(){ if (!$mapNodes) return;
  $('mapTitle').textContent=t('title');
  $('mapStars').innerHTML='\u2605 '+totalStars()+'<span class="ms-max">/'+LEVELS.length*3+'</span>'+(totalMedals()?' <span class="ms-med">'+medalHtml('any',true,'tiny')+totalMedals()+'</span>':'');
  $('mapStars').setAttribute('aria-label',t('starsTotal')+': '+totalStars()+(totalMedals()?', '+t('medals')+': '+totalMedals():''));
  $('codexBtn').setAttribute('aria-label',t('codex')); $('codexBtn').title=t('codex');
  const fr=upFree(); $('upgBtn').setAttribute('aria-label',t('upg')+(fr>0?' ('+t('upgPts').replace('{n}',fr)+')':'')); $('upgBtn').title=t('upg');
  $('upgBadge').textContent=fr>0?fr:''; $('upgBadge').classList.toggle('hidden',!(fr>0));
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
    g.fillStyle=gr; g.fillRect(rc.x-(mapGeo.land&&i>0?20:0),rc.y-(!mapGeo.land&&i<4?20:0),rc.w+(mapGeo.land?40:0),rc.h+(!mapGeo.land?40:0)); });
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
const SCREENS=['codex','upg'];
function hideScreens(){ SCREENS.forEach((id)=>{ const el=$(id); if (el) el.classList.add('hidden'); }); }
function openScreen(id,noPush){ if (navBusy&&!noPush){ navQueue=()=>openScreen(id); return; } if (!noPush) navPush(id); hideScreens(); $(id).classList.remove('hidden'); if (id==='codex') renderCodex(); else renderUpg();
  const body=$(id).querySelector('.scr-body'); if (body) body.scrollTop=0; }
function closeScreen(){ hideScreens(); renderMapText(); layoutMap(); if (NAV&&(navState()==='codex'||navState()==='upg')) navBack(); }
const fmt=(n)=>{ const v=String(Math.round(n*100)/100); return curLang()==='hu'?v.replace('.',','):v; };
const secU=()=>curLang()==='hu'?'mp':'s';
const esc=(x)=>String(x).replace(/[&<>"]/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function statChips(list){ return '<div class="cx-stats">'+list.map(([k,v])=>'<span class="cx-chip"><i>'+esc(k)+'</i> '+esc(v)+'</span>').join('')+'</div>'; }
function speedWord(sp){ return t(sp<60?'sp_slow':sp<100?'sp_mid':'sp_fast'); }
function codexEntries(){ const out={ towers:[], foes:[], abil:[] };
  for (const ty of Object.keys(TOWERS)){ const d=TOWERS[ty], st=[0,1,2].map((l)=>towerStats({type:ty,level:l}));
    const chips=[[t('st_cost'),costOf(ty)],[t('st_dmg'),st.map((x)=>x.dmg).join('/')+' ('+t(DMG_KIND[d.kind]==='magic'?'s_magic':'s_phys')+')'],
      [t('st_range'),fmt(st[0].range/TILE)+'\u2013'+fmt(st[2].range/TILE)],[t('st_rate'),fmt(st[0].rate)+'\u2013'+fmt(st[2].rate)+' '+secU()]];
    if (d.splash) chips.push([t('s_splash'),fmt(st[0].splash/TILE)+'\u2013'+fmt(st[2].splash/TILE)]);
    if (d.slow) chips.push([t('s_slow'),Math.round((1-d.slow[0])*100)+'\u2013'+Math.round((1-d.slow[2])*100)+'%']);
    out.towers.push({ pic:'tower:'+ty, name:t('tw_'+ty), chips, desc:t('td_'+ty), tip:t('tc_'+ty) }); }
  for (const ty of Object.keys(FOES)){ const d=FOES[ty], met=PROG.met.includes(ty);
    if (!met){ out.foes.push({ pic:'lock', name:'?', chips:[], desc:t('cx_locked'), tip:'', locked:true }); continue; }
    const chips=[[t('st_hp'),d.hp],[t('st_armor'),Math.round(d.armor*100)+'%'],[t('st_mr'),Math.round(d.mr*100)+'%'],
      [t('st_speed'),speedWord(d.speed)+' ('+d.speed+')'],[t('st_type'),t(d.fly?'cx_air':'cx_ground')+(d.heal?', '+t('healing').toLowerCase():'')],[t('st_reward'),d.reward]];
    out.foes.push({ pic:'foe:'+ty, name:t('fo_'+ty), chips, desc:t('cd_'+ty), tip:t('cc_'+ty) }); }
  for (const k of AB_KEYS){ const a=ABILITIES[k], st=abStats(k), open=!!PROG.abil[k];
    const chips=[[t('st_cd'),Math.round(st.cd)+' '+secU()]];
    if (k==='charge') chips.unshift([t('st_dmg'),st.dmg+' ('+t('s_phys')+')']);
    else chips.unshift([t('st_radius'),fmt(st.rad/TILE)]);
    chips.push([t('unlockAt').replace('{n}',a.unlock),'']);
    out.abil.push({ pic:open?'ab:'+k:'lock', name:t('ab_'+k), chips:open?chips:[[t('unlockAt').replace('{n}',a.unlock),'']],
      desc:open?abText(k,'abd'):t('cx_lockedAb'), tip:open?t('abc_'+k):'', locked:!open }); }
  return out; }
function renderCodex(){ $('codexTitle').textContent=t('codex'); $('codexBack').setAttribute('aria-label',t('back')); $('codexBack').title=t('back');
  const e=codexEntries(), sec=(key,list)=>'<section class="cx-sec"><h2>'+t(key)+'</h2><div class="cx-grid">'+list.map((x,i)=>
    '<article class="cx-card'+(x.locked?' locked':'')+'"><canvas class="cx-pic" width="112" height="112" data-pic="'+x.pic+'" aria-hidden="true"></canvas>'+
    '<div class="cx-body"><h3>'+esc(x.name)+'</h3>'+(x.chips.length?statChips(x.chips.map(([a,b])=>[a,b])):'')+
    '<p>'+esc(x.desc)+'</p>'+(x.tip?'<p class="cx-tip">'+esc(x.tip)+'</p>':'')+'</div></article>').join('')+'</div></section>';
  $('codexBody').innerHTML=sec('cx_towers',e.towers)+sec('cx_foes',e.foes)+sec('cx_abil',e.abil);
  $('codexBody').querySelectorAll('canvas.cx-pic').forEach(drawCodexPic); }
function drawCodexPic(c){ const pic=c.dataset.pic, g=c.getContext('2d');
  if (pic==='lock'){ g.clearRect(0,0,c.width,c.height); g.fillStyle='rgba(255,255,255,.35)'; g.font='900 64px "Segoe UI",system-ui,sans-serif';
    g.textAlign='center'; g.textBaseline='middle'; g.fillText('?',c.width/2,c.height/2+4); return; }
  const [kind,id]=pic.split(':');
  if (kind==='foe') drawPortrait(c,id);
  else if (kind==='ab') drawAbilityPic(c,id);
  else { const k=c.width/64; g.setTransform(1,0,0,1,0,0); g.clearRect(0,0,c.width,c.height); g.setTransform(k,0,0,k,0,0);
    const save=ctx; ctx=g; try{ drawTower(32,30,0.8,false,id,0); } finally { ctx=save; } } }
// node description with its numbers filled in from the data (seconds for the two timing effects, else percent)
function upText(n){ const v=Object.entries(n.fx).map(([k,x])=>(k==='frostSlowT'||k==='bellStun')?fmt(x):String(Math.round(x*100)));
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
function buyUp(id){ const br=UPGRADES.find((b)=>b.nodes.some((n)=>n.id===id)); if (!br) return false;
  const i=br.nodes.findIndex((n)=>n.id===id), n=br.nodes[i];
  if (PROG.up.includes(id)||(i>0&&!PROG.up.includes(br.nodes[i-1].id))||upFree()<n.cost) return false;
  PROG.up.push(id); saveProg(); BONUS=calcBonus(PROG.up); if (!$('upg').classList.contains('hidden')) renderUpg(); return true; }
function respec(){ PROG.up=[]; saveProg(); BONUS=calcBonus(PROG.up); if (!$('upg').classList.contains('hidden')) renderUpg(); }
$('codexBtn').addEventListener('click',()=>openScreen('codex'));
$('upgBtn').addEventListener('click',()=>openScreen('upg'));
$('codexBack').addEventListener('click',closeScreen);
$('upgBack').addEventListener('click',closeScreen);
$('upgReset').addEventListener('click',respec);
document.addEventListener('keydown',(e)=>{ if (e.key==='Escape' && SCREENS.some((id)=>!$(id).classList.contains('hidden'))) closeScreen(); });
if (window.ResizeObserver && $mapArea) new ResizeObserver(()=>layoutMap()).observe($mapArea);
window.addEventListener('resize',()=>layoutMap());

// ---- layout: keep the canvas 16:9, fit-contain inside #stage (letterboxed by the stage background) ----
function fitCanvas(){ const aw=$stage.clientWidth, ah=$stage.clientHeight; if(!aw||!ah) return;
  let w=Math.min(aw,ah*W/H), h=w*H/W;
  w=Math.floor(w); h=Math.floor(h);
  cv.style.width=w+'px'; cv.style.height=h+'px';
  if (S.menu) positionMenu(); }
window.addEventListener('resize',fitCanvas);
window.addEventListener('orientationchange',()=>setTimeout(()=>{ fitCanvas(); layoutMap(); },60));
if (window.ResizeObserver) new ResizeObserver(fitCanvas).observe($stage);
fitCanvas();
// portrait "rotate your phone" tip; dismissal is remembered
const $rot=$('rotTip');
if (localStorage.getItem('ih_rot')==='0') $rot.classList.add('off');
$('rotX').addEventListener('click',()=>{ $rot.classList.add('off'); localStorage.setItem('ih_rot','0'); fitCanvas(); });

// ---- loop ----
let last=0,acc=0; const STEP=1/60;
function frame(ts){ if(!last) last=ts; let dt=(ts-last)/1000; last=ts; if(dt>0.25) dt=0.25;
  acc+=dt; while(acc>=STEP){ update(STEP); acc-=STEP; } if ($map.classList.contains('hidden')) render(); requestAnimationFrame(frame); }
applyLang(); syncHud();
if (NAV){ history.replaceState({ ih:'root' },''); history.pushState({ ih:'map' },''); }
showMap(); requestAnimationFrame(frame);
// the map's keep picture may arrive after the first draw
(function waitKeep(n){ if (ART.keep) { layoutMap(); return; } if (n>0) setTimeout(()=>waitKeep(n-1),250); })(20);

// test / tools hook: only with ?debug=1 in the URL (the balance simulator sets it too)
if (/[?&]debug=1(&|$)/.test((window.location&&location.search)||'')) window.__LK={ get S(){return S;}, get LV(){return LV;}, get SPOTS(){return SPOTS;}, get PATHS(){return PATHS;},
  reset, startWave, callWave, closeCard, update, buildable, isPath, build, upgrade, spotAt,
  TOWERS, FOES, get WAVES(){return WAVES;}, LEVELS, REGIONS, loadLevel, openLevel, showMap, starsFor,
  start(){ if (ovMode==='intro'&&!S.running){ $overlay.classList.add('hidden'); S.running=true; syncHud(); } },
  get PROG(){return PROG;}, setStars(id,n){ PROG.stars[id]=n; saveProg(); renderMapText(); if (!$map.classList.contains('hidden')) drawMap(); },
  resetProgress(){ PROG={stars:{}}; saveProg(); renderMapText(); },
  roadMask, towerStats, buildQueue, earlyReward, get BREAK_T(){return LV.breakT;}, hurt, applyLang, setLang,
  ABILITIES, UPGRADES, MODES, castCharge, castBell, startAim, cancelAim, abStats, abReady, nearestRoad, pointAlong, leftOf,
  get MODE(){return MODE;}, setMode(m){ MODE=m; }, buyUp, respec, upFree, costOf, calcBonus, migrateProg, openScreen, closeScreen,
  setUpgrades(ids){ PROG.up=ids.slice(); saveProg(); BONUS=calcBonus(PROG.up); }, get BONUS(){return BONUS;},
  setMedal(id,m){ recordMedal(id,m); renderMapText(); }, get GOLD0(){ return startGold(); } };
