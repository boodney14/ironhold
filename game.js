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
let LV=null, PATHS=[], FLYPATHS=[], WAVES=[], SPOTS=[], pathCells=new Set(), ENTRIES=[], GATE={x:W,y:H/2}, bgCache=null;
const isPath=(c,r)=>pathCells.has(c+','+r);
const inGrid=(c,r)=>c>=0&&c<COLS&&r>=0&&r<ROWS;
function loadLevel(id){ LV=levelById(id);
  PATHS=LV.paths.map(toPts);
  FLYPATHS=LV.paths.map((wp)=>toPts([wp[0],wp[wp.length-1]]));
  WAVES=LV.waves; pathCells=cellsOf(LV.paths);
  ENTRIES=LV.paths.map(entryInfo);
  const g=PATHS[0][PATHS[0].length-1]; GATE={ x:g.x, y:g.y };
  SPOTS=LV.spots.map(([c,r],i)=>({ c, r, i, x:px(c), y:py(r) }));
  // info cards: the first wave of this level that contains a carded foe type
  const met=new Set(); WAVES.forEach((w)=>{ w.intros=[];
    for (const s of w.lanes.flat()) if (CARD_FOES.includes(s.type) && !met.has(s.type)){ met.add(s.type); w.intros.push(s.type); } });
  bgCache=buildBg(LV);
  reset(); }

// ---- state ----
const cv=document.getElementById('c'); let ctx=cv.getContext('2d');
// 2x backing store so painted sprites stay sharp on phones; all game code keeps using W x H units.
const RES=2; cv.width=W*RES; cv.height=H*RES; ctx.setTransform(RES,0,0,RES,0,0); ctx.imageSmoothingQuality='high';

// ---- painted art (falls back to the vector drawing until / unless an image loads) ----
// the bat uses art/flyer.png; until an image loads, drawFoe falls back to the vector drawing.
const FOE_ART={ bat:'flyer' };
const ART={}; ['bg','archer','catapult','frost','goblin','wolf','ogre','keep','cave','flyer','healer'].forEach((k)=>{
  const im=new Image(); im.onload=()=>{ ART[k]=im; }; im.src='art/'+k+(k==='bg'?'.jpg':'.png'); });
function sprite(im,x,footY,w,flip,alpha){ const h=w*im.height/im.width;
  ctx.save(); if(alpha!=null) ctx.globalAlpha=alpha;
  if(flip){ ctx.translate(x,0); ctx.scale(-1,1); ctx.drawImage(im,-w/2,footY-h,w,h); }
  else ctx.drawImage(im,x-w/2,footY-h,w,h);
  ctx.restore(); }
let S;
// waveIdx = number of waves started; spawners = wave lanes still spawning (they may overlap after an
// early call); nextT = seconds until the next wave starts by itself (-1 = no countdown running).
function reset(){ S={ level:LV.id, gold:LV.gold, life:LV.lives, waveIdx:0, running:false, over:false, won:false,
  foes:[], towers:[], shots:[], fx:[], towerAt:{}, spawners:[], nextT:-1, card:null, stars:0,
  waveActive:false, sel:(S&&S.sel)||'archer', hover:null, menu:null, t:0 }; }

// ---- progress (stars per level; a level is unlocked when the one before it has at least 1 star) ----
const PROG_KEY='ih_prog';
function loadProg(){ try{ const p=JSON.parse(localStorage.getItem(PROG_KEY)||'{}'); return { stars:(p&&p.stars)||{} }; }catch(e){ return { stars:{} }; } }
let PROG=loadProg();
function saveProg(){ try{ localStorage.setItem(PROG_KEY,JSON.stringify(PROG)); }catch(e){} }
const starsOf=(id)=>PROG.stars[id]||0;
const isUnlocked=(id)=>id===1||starsOf(id-1)>0;
const totalStars=()=>LEVELS.reduce((a,l)=>a+starsOf(l.id),0);
function recordWin(id,stars){ if (stars>starsOf(id)){ PROG.stars[id]=stars; saveProg(); } }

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
picks.forEach(p=>p.addEventListener('click',()=>{ selectTower(p.dataset.tower); closeMenu(); }));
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
  lose:()=>beep(200,0.5,'sawtooth',0.09,70) };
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
  picks.forEach(p=>{ const t=TOWERS[p.dataset.tower]; p.style.opacity=S.gold>=t.cost?1:.5; });
}

// ---- tower helpers ----
function towerStats(tw){ const d=TOWERS[tw.type],l=tw.level;
  return { range:d.range[l], dmg:d.dmg[l], rate:d.rate[l], splash:d.splash?d.splash[l]:0,
           slow:d.slow?d.slow[l]:0, slowT:d.slowT||0, proj:d.proj, kind:d.kind }; }
function upCost(tw){ const d=TOWERS[tw.type]; return tw.level<MAXLVL?d.up[tw.level+1]:0; }

// ---- input: towers stand on the level's fixed plots ----
function evtPos(e){ const r=cv.getBoundingClientRect();
  return { x:(e.clientX-r.left)*(W/r.width), y:(e.clientY-r.top)*(H/r.height), rect:r }; }
const SPOT_HIT=TILE*0.98; // tap radius around a plot centre (plots are >= 2 tiles apart, so taps never overlap)
function spotAt(x,y){ let best=null,bd=SPOT_HIT; for (const s of SPOTS){ const d=Math.hypot(s.x-x,s.y-y); if (d<=bd){ bd=d; best=s; } } return best; }
const spotAtCell=(c,r)=>SPOTS.find((s)=>s.c===c&&s.r===r)||null;
function buildable(c,r){ return !!spotAtCell(c,r)&&!S.towerAt[c+','+r]; }
// place a tower on a plot (used by taps and by the test hook); returns the tower or null
function build(spot,type){ type=type||S.sel; const td=TOWERS[type];
  if (!spot||S.towerAt[spot.c+','+spot.r]||S.gold<td.cost) return null;
  S.gold-=td.cost;
  const tw={ c:spot.c,r:spot.r,x:spot.x,y:spot.y,type,level:0,spent:td.cost,cd:0 };
  S.towers.push(tw); S.towerAt[spot.c+','+spot.r]=tw; return tw; }
function upgrade(tw){ if (!tw||tw.level>=MAXLVL) return false; const uc=upCost(tw); if (S.gold<uc) return false;
  S.gold-=uc; tw.level++; tw.spent+=uc; return true; }

cv.addEventListener('pointermove',(e)=>{ const p=evtPos(e); S.hover=spotAt(p.x,p.y); });
cv.addEventListener('pointerleave',()=>{ S.hover=null; });
cv.addEventListener('pointerdown',(e)=>{
  if (S.over||!S.running) return;
  const p=evtPos(e); const spot=spotAt(p.x,p.y);
  const existing=spot&&S.towerAt[spot.c+','+spot.r];
  if (existing){ openMenu(existing); return; }
  closeMenu();
  if (!spot){ flashHint(()=>t('hintNoBuild')); return; }
  if (S.gold<TOWERS[S.sel].cost){ flashHint(()=>t('hintNoGold')); return; }
  ac(); build(spot,S.sel); SFX.build(); syncHud();
});
// flashHint takes a function that returns the text (so it can be re-rendered in another language)
// default hint: two sentences; the second one is hidden on short landscape screens to save height
function defaultHint(){ $hint.textContent=''; const a=document.createElement('span'), b=document.createElement('span');
  a.textContent=t('hintBuild'); b.className='hint2'; b.textContent=' '+t('hintBuild2'); $hint.append(a,b); }
let hintTimer=0, hintFn=null; function flashHint(fn,dur){ hintFn=fn; $hint.textContent=fn(); hintTimer=dur||2.2; }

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
  let bonus=0; if (S.nextT>0){ bonus=earlyReward(S.nextT); S.gold+=bonus;
    if (bonus>0){ const e=ENTRIES[0]; S.fx.push({kind:'txt',x:Math.min(W-60,e.x+70),y:Math.max(50,e.y-44),text:'+'+bonus,t:0,max:1.4}); } }
  S.nextT=-1; beginWave(); return bonus; }
// kept for the test hook / old callers
function startWave(){ return callWave(); }
function beginWave(){ const w=WAVES[S.waveIdx]; if(!w) return;
  const intro=(w.intros||[]).find((type)=>!seenCard(type));
  if (intro){ openCard(intro); return; }
  launchWave(); }
function launchWave(){ const w=WAVES[S.waveIdx];
  for (const lane of w.lanes) S.spawners.push({ queue:lane, qIdx:0, timer:0, interval:w.interval, hp:(w.hp||1)*(LV.hp||1) });
  S.waveIdx++; S.nextT=-1; S.waveActive=true; syncHud(); }

// ---- intro cards: shown once per foe type (remembered in localStorage), pause the game ----
function seenList(){ try{ return JSON.parse(localStorage.getItem('ih_seen')||'[]'); }catch(e){ return []; } }
function seenCard(type){ return seenList().includes(type); }
function openCard(type){ S.card=type; closeMenu(); renderCard(); $card.classList.remove('hidden'); syncHud();
  setTimeout(()=>{ try{ $cardBtn.focus({preventScroll:true}); }catch(e){} },0); }
function renderCard(){ const type=S.card; if(!type) return; const d=FOES[type];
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
  S.foes.push({ type, path, x:path[0].x, y:path[0].y, seg:0, hp, maxHp:hp, speed:d.speed,
    reward:d.reward, r:d.r, color:d.color, edge:d.edge, armor:d.armor||0, mr:d.mr||0, fly:!!d.fly,
    heal:d.heal||null, healCd:d.heal?d.heal.every*0.6:0, slowT:0, slowMul:1, wob:Math.random()*6 }); }
// the point projectiles aim at / hit (flyers are above their path position)
const aimY=(f)=>f.fly?f.y-FLY_ALT:f.y;
// distance a foe still has to walk to the gate (towers shoot the one closest to it)
const leftOf=(f)=>{ const n=f.path[f.seg+1]; return n?f.path.rem[f.seg+1]+Math.hypot(n.x-f.x,n.y-f.y):0; };
// all damage goes through here: armor (scaled by armorMul) cuts physical, magic resist cuts magic
function hurt(f,dmg,kind,armorMul){ if (f.hp<=0||f.gone) return;
  const red = kind==='magic' ? f.mr : f.armor*(armorMul==null?1:armorMul);
  f.hp-=dmg*(1-red);
  if (f.hp<=0){ S.gold+=f.reward; SFX.kill(); } }

function update(dt){
  if (!S.running||S.over) return;
  // under an info card the battle is paused, only the floating texts / effects finish
  if (S.card){ for (const e of S.fx) e.t+=dt; S.fx=S.fx.filter(e=>e.t<e.max); return; }
  S.t+=dt; if (hintTimer>0){ hintTimer-=dt; if(hintTimer<=0){ hintTimer=0; hintFn=null; defaultHint(); } }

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
    const spd=f.speed*(f.slowT>0?f.slowMul:1);
    const P=f.path, tgt=P[f.seg+1];
    if (!tgt){ f.reached=true; continue; }
    const dx=tgt.x-f.x,dy=tgt.y-f.y,d=Math.hypot(dx,dy),step=spd*dt;
    if (Math.abs(dx)>0.5) f.face=dx<0?-1:1;
    if (d<=step){ f.x=tgt.x; f.y=tgt.y; f.seg++; if (!P[f.seg+1]) f.reached=true; } else { f.x+=dx/d*step; f.y+=dy/d*step; }
    f.wob+=dt*(f.fly?14:10);
    if (f.heal){ f.healCd-=dt; if (f.healCd<=0){ const h=f.heal; f.healCd=h.every; let any=false;
      for (const o of S.foes){ if (o===f||o.hp<=0||o.gone||o.hp>=o.maxHp) continue;
        if (Math.hypot(o.x-f.x,o.y-f.y)<=h.rad){ o.hp=Math.min(o.maxHp,o.hp+h.amt+o.maxHp*h.pct); o.healT=0.5; any=true; } }
      S.fx.push({kind:'heal',x:f.x,y:f.y,t:0,max:0.6,r:h.rad,strong:any}); } }
    if (f.healT>0) f.healT-=dt;
  }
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
        slow:st.slow,slowT:st.slowT,ang:0}); } }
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
      hurt(tg,p.dmg,DMG_KIND[p.kind]); p.dead=true;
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
  S.stars=won?starsFor(LV,S.life):0;
  if (won) recordWin(LV.id,S.stars);
  ovMode=won?'win':'lose'; renderOverlay(); $overlay.classList.remove('hidden'); won?SFX.win():SFX.lose(); }

// ---- overlay panel: level start ('intro'), result ('win' / 'lose') ----
let ovMode='intro';
const starHtml=(n,cls)=>'<span class="stars '+(cls||'')+'" aria-hidden="true">'+[0,1,2].map((i)=>'<i class="'+(i<n?'on':'')+'">\u2605</i>').join('')+'</span>';
function renderOverlay(){ if (!LV) return;
  const nextLv=LEVELS.find((l)=>l.id===LV.id+1);
  $ovKicker.textContent=regionName(LV.region)+' \u00b7 '+t('levelN').replace('{n}',LV.id);
  $ovMap.textContent=t('map');
  $ovBtn2.classList.toggle('hidden',ovMode!=='win');
  $ovTip.classList.toggle('hidden',ovMode!=='intro');
  $ovStars.classList.toggle('hidden',ovMode==='lose');
  if (ovMode==='intro'){
    $ovTitle.textContent=levelName(LV);
    const best=starsOf(LV.id);
    $ovStars.innerHTML=starHtml(best,'small'); $ovStars.setAttribute('aria-label',t('best')+': '+best+'/3');
    $ovText.textContent=t('lvInfo').replace('{w}',WAVES.length).replace('{l}',LV.lives)+' '+t('starRule').replace('{n}',Math.ceil(LV.lives*0.9));
    $ovTip.textContent=L(LV.tip);
    $ovBtn.textContent=t('begin');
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
  if (ovMode==='intro'){ $overlay.classList.add('hidden'); S.running=true; syncHud(); flashHint(()=>L(LV.tip),7); return; }
  if (ovMode==='win'){ const n=LEVELS.find((l)=>l.id===LV.id+1); if (n) openLevel(n.id); else showMap(); return; }
  openLevel(LV.id); });
$ovBtn2.addEventListener('click',()=>{ openLevel(LV.id); });
$ovMap.addEventListener('click',()=>showMap());
// HUD map button: leaving a battle in progress needs a second tap within a few seconds
let leaveArmed=0;
$('mapBtn').addEventListener('click',()=>{
  const inBattle=S.running&&!S.over&&S.waveIdx>0;
  if (inBattle && performance.now()-leaveArmed>3000){ leaveArmed=performance.now(); flashHint(()=>t('leaveAgain'),3); return; }
  leaveArmed=0; showMap(); });

// ---- screens ----
function openLevel(id){ if (!isUnlocked(id)) return;
  loadLevel(id); closeMenu(); $card.classList.add('hidden'); hintTimer=0; hintFn=null; defaultHint();
  $map.classList.add('hidden'); ovMode='intro'; renderOverlay(); $overlay.classList.remove('hidden');
  try{ localStorage.setItem('ih_last',String(id)); }catch(e){}
  hudKey=''; syncHud(); fitCanvas(); }
function showMap(){ if (S){ S.running=false; } closeMenu(); $card.classList.add('hidden'); if (S&&S.card) S.card=null;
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
// Meant for generating a painted background per level later: window.__LK.roadMask(id, {scale:2}).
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
  ctx.fillStyle='rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(x+2,y+3,30,19,0,0,7); ctx.fill();
  ctx.fillStyle=st.road[0]; ctx.beginPath(); ctx.ellipse(x,y,28,17.5,0,0,7); ctx.fill();
  ctx.fillStyle=st.road[1]; ctx.beginPath(); ctx.ellipse(x,y-1,23,13.5,0,0,7); ctx.fill();
  // ring of rim stones
  for (let i=0;i<12;i++){ const a=i/12*Math.PI*2, sx=x+Math.cos(a)*26, sy=y+Math.sin(a)*16;
    ctx.fillStyle=i%2?st.stone[0]:st.stone[1]; ctx.beginPath(); ctx.ellipse(sx,sy,5.2,3.6,a,0,7); ctx.fill(); }
  ctx.strokeStyle='rgba(0,0,0,.18)'; ctx.lineWidth=1; ctx.beginPath(); ctx.ellipse(x,y-1,23,13.5,0,0,7); ctx.stroke();
  if (S.towerAt[s.c+','+s.r]) return;
  // subtle marker: a faint gold ring that brightens when the selected tower is affordable
  const ok=S.gold>=TOWERS[S.sel].cost, pulse=0.5+0.5*Math.sin(S.t*3+s.i);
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
  if (LV.bg && ART[LV.bg]) ctx.drawImage(ART[LV.bg],0,0,W,H); else if (bgCache) ctx.drawImage(bgCache,0,0,W,H);
  else { ctx.fillStyle='#4c7b34'; ctx.fillRect(0,0,W,H); drawRoad(); }
  const hoverFree=S.hover&&!S.over&&S.running&&!S.towerAt[S.hover.c+','+S.hover.r]?S.hover:null;
  for (const s of SPOTS) drawPlot(s,s===hoverFree);
  // entrances: a path's cave appears with its first wave; the red mark warns one wave ahead
  for (let pi=0;pi<PATHS.length;pi++){ const op=LV.opens[pi];
    if (pi===0 || S.waveIdx>=op) drawEntrance(pi);
    if (pi>0 && !S.over && S.waveIdx===op) drawWarning(pi); }
  drawKeep(GATE.x-18,GATE.y);
  if (hoverFree){ const tt=TOWERS[S.sel];
    ctx.fillStyle=S.gold>=tt.cost?'rgba(255,255,255,.10)':'rgba(255,107,107,.14)';
    ctx.beginPath(); ctx.arc(hoverFree.x,hoverFree.y,tt.range[0],0,7); ctx.fill();
    ctx.strokeStyle='rgba(255,255,255,.25)'; ctx.lineWidth=1; ctx.stroke(); drawTower(hoverFree.x,hoverFree.y,1,true,S.sel,0); }
  if (S.menu){ const st=towerStats(S.menu); ctx.strokeStyle='rgba(255,207,77,.7)'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.arc(S.menu.x,S.menu.y,st.range,0,7); ctx.stroke(); }
  // depth sort: towers and foes drawn by their foot y so tall sprites overlap correctly
  const ents=[]; for (const tw of S.towers) ents.push([tw.y+20,0,tw]); for (const f of S.foes) ents.push([f.y+f.r+(f.fly?10000:0),1,f]);
  ents.sort((a,b)=>a[0]-b[0]);
  for (const [,k,o] of ents){ if (k===0) drawTower(o.x,o.y,1,false,o.type,o.level); else drawFoe(o); }
  for (const p of S.shots) drawShot(p);
  for (const e of S.fx){ const k=e.t/e.max;
    if (e.kind==='txt'){ ctx.save(); ctx.globalAlpha=Math.min(1,(1-k)*2); ctx.font='800 30px "Segoe UI",system-ui,sans-serif';
      ctx.textAlign='center'; ctx.lineWidth=5; ctx.strokeStyle='#3a2708'; ctx.fillStyle='#ffcf4d';
      const ty=e.y-k*36; ctx.strokeText(e.text,e.x,ty); ctx.fillText(e.text,e.x,ty);
      ctx.beginPath(); ctx.arc(e.x+ctx.measureText(e.text).width/2+14,ty-10,8,0,7); ctx.stroke(); ctx.fill(); ctx.restore(); continue; }
    if (e.kind==='heal'){ ctx.strokeStyle='rgba(125,255,142,'+((e.strong?0.75:0.35)*(1-k))+')'; ctx.lineWidth=3;
      ctx.beginPath(); ctx.arc(e.x,e.y,e.r*(0.25+0.75*k),0,7); ctx.stroke(); continue; }
    ctx.strokeStyle='rgba(255,180,90,'+(0.8*(1-k))+')'; ctx.lineWidth=3;
    ctx.beginPath(); ctx.arc(e.x,e.y,e.r*k,0,7); ctx.stroke(); }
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
    b.innerHTML='<span class="mn-num">'+lv.id+'</span><span class="mn-stars"></span>';
    b.addEventListener('click',()=>{ if (isUnlocked(lv.id)) openLevel(lv.id); });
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
  $('mapStars').textContent='\u2605 '+totalStars()+' / '+LEVELS.length*3; $('mapStars').setAttribute('aria-label',t('starsTotal')+': '+totalStars());
  mapRegEls.forEach((el)=>{ el.textContent=regionName(el.dataset.region); });
  const cur=LEVELS.find((l)=>isUnlocked(l.id)&&!starsOf(l.id));
  mapNodeEls.forEach((b)=>{ const id=+b.dataset.id, lv=levelById(id), un=isUnlocked(id), st=starsOf(id);
    b.disabled=!un; b.classList.toggle('locked',!un); b.classList.toggle('cur',!!cur&&cur.id===id);
    b.querySelector('.mn-stars').innerHTML=un?[0,1,2].map((i)=>'<i class="'+(i<st?'on':'')+'">\u2605</i>').join(''):'';
    b.querySelector('.mn-num').textContent=un?id:'';
    b.setAttribute('aria-label',t('levelN').replace('{n}',id)+': '+levelName(lv)+(un?' ('+st+'/3)':' ('+t('locked')+')'));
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
applyLang(); syncHud(); showMap(); requestAnimationFrame(frame);
// the map's keep picture may arrive after the first draw
(function waitKeep(n){ if (ART.keep) { layoutMap(); return; } if (n>0) setTimeout(()=>waitKeep(n-1),250); })(20);

window.__LK={ get S(){return S;}, get LV(){return LV;}, get SPOTS(){return SPOTS;}, get PATHS(){return PATHS;},
  reset, startWave, callWave, closeCard, update, buildable, isPath, build, upgrade, spotAt,
  TOWERS, FOES, get WAVES(){return WAVES;}, LEVELS, REGIONS, loadLevel, openLevel, showMap, starsFor,
  start(){ if (ovMode==='intro'&&!S.running){ $overlay.classList.add('hidden'); S.running=true; syncHud(); } },
  get PROG(){return PROG;}, setStars(id,n){ PROG.stars[id]=n; saveProg(); renderMapText(); if (!$map.classList.contains('hidden')) drawMap(); },
  resetProgress(){ PROG={stars:{}}; saveProg(); renderMapText(); },
  roadMask, towerStats, buildQueue, earlyReward, get BREAK_T(){return LV.breakT;}, hurt, applyLang, setLang };
