'use strict';
/* Ironhold - tower-defense (canvas 2D, no framework). Medieval. 3 towers, 3 foes, upgrades. */

const COLS = 16, ROWS = 9, TILE = 64;
const W = COLS * TILE, H = ROWS * TILE;

const WP = [[-0.5,4],[3,4],[3,1],[7,1],[7,7],[11,7],[11,3],[15.5,3]];
const px = (gx) => (gx + 0.5) * TILE;
const py = (gy) => (gy + 0.5) * TILE;
const PATH = WP.map(([gx,gy]) => ({ x: px(gx), y: py(gy) }));

// ---- towers (per-level stat arrays; index = level 0..2) ----
const TOWERS = {
  archer:   { name:'Íjász',     cost:50, kind:'arrow', color:'#cdc6b6',
    range:[2.6*TILE,2.9*TILE,3.1*TILE], dmg:[14,24,40], rate:[0.55,0.48,0.42], proj:620, up:[0,45,80] },
  catapult: { name:'Katapult',  cost:90, kind:'stone', color:'#b08a5a',
    range:[2.4*TILE,2.5*TILE,2.7*TILE], dmg:[22,36,56], rate:[1.4,1.25,1.1], proj:330,
    splash:[0.95*TILE,1.1*TILE,1.3*TILE], up:[0,80,140] },
  frost:    { name:'Fagymágus', cost:70, kind:'frost', color:'#7fb6d9',
    range:[2.3*TILE,2.5*TILE,2.7*TILE], dmg:[6,10,16], rate:[0.8,0.7,0.6], proj:480,
    slow:[0.5,0.42,0.35], slowT:1.3, up:[0,60,110] },
};
const MAXLVL = 2;

// ---- enemies ----
const FOES = {
  goblin: { name:'Goblin', hp:46,  speed:72,  r:15, reward:7,  color:'#6fb24a', edge:'#2f4a1e' },
  wolf:   { name:'Farkas', hp:26,  speed:124, r:12, reward:5,  color:'#8a8178', edge:'#3a352e' },
  ogre:   { name:'Ogre',   hp:150, speed:46,  r:23, reward:20, color:'#b65a46', edge:'#5a2518' },
};

// ---- waves (groups spawned in listed order) ----
const WAVES = [
  { interval:0.70, groups:[['goblin',12]] },
  { interval:0.60, groups:[['goblin',8],['wolf',8]] },
  { interval:0.62, groups:[['goblin',6],['ogre',2],['goblin',6]] },
  { interval:0.42, groups:[['wolf',16]] },
  { interval:0.48, groups:[['goblin',10],['ogre',3],['wolf',10]] },
];
function buildQueue(w){ const q=[]; for (const [type,n] of w.groups) for (let i=0;i<n;i++) q.push(type); return q; }

// ---- path cells ----
const pathCells = new Set();
(function(){ for (let i=0;i<WP.length-1;i++){ const [ax,ay]=WP[i],[bx,by]=WP[i+1];
  const steps=Math.ceil(Math.hypot(bx-ax,by-ay))*4+1;
  for (let s=0;s<=steps;s++){ const t=s/steps,gx=ax+(bx-ax)*t,gy=ay+(by-ay)*t;
    pathCells.add(Math.floor(gx)+','+Math.floor(gy)); pathCells.add(Math.round(gx)+','+Math.round(gy)); } } })();
const isPath=(c,r)=>pathCells.has(c+','+r);
const inGrid=(c,r)=>c>=0&&c<COLS&&r>=0&&r<ROWS;

const TUFTS=[]; (function(){ let s=1337; const rnd=()=>{s=(s*1103515245+12345)&0x7fffffff;return s/0x7fffffff;};
  for(let i=0;i<150;i++){ const x=rnd()*W,y=rnd()*H,c=Math.floor(x/TILE),r=Math.floor(y/TILE);
    if(!isPath(c,r)) TUFTS.push({x,y,s:3+rnd()*3}); } })();

// ---- state ----
const cv=document.getElementById('c'); const ctx=cv.getContext('2d');
// 2x backing store so painted sprites stay sharp on phones; all game code keeps using W x H units.
const RES=2; cv.width=W*RES; cv.height=H*RES; ctx.setTransform(RES,0,0,RES,0,0); ctx.imageSmoothingQuality='high';

// ---- painted art (falls back to the vector drawing until / unless an image loads) ----
const ART={}; ['bg','archer','catapult','frost','goblin','wolf','ogre','keep','cave'].forEach((k)=>{
  const im=new Image(); im.onload=()=>{ ART[k]=im; }; im.src='art/'+k+(k==='bg'?'.jpg':'.png'); });
function sprite(im,x,footY,w,flip,alpha){ const h=w*im.height/im.width;
  ctx.save(); if(alpha!=null) ctx.globalAlpha=alpha;
  if(flip){ ctx.translate(x,0); ctx.scale(-1,1); ctx.drawImage(im,-w/2,footY-h,w,h); }
  else ctx.drawImage(im,x-w/2,footY-h,w,h);
  ctx.restore(); }
let S;
function reset(){ S={ gold:100, life:20, waveIdx:0, running:false, over:false, won:false,
  foes:[], towers:[], shots:[], fx:[], towerAt:{}, queue:[], qIdx:0, spawnTimer:0, spawnInterval:0.7,
  waveActive:false, sel:'archer', hover:null, menu:null, t:0 }; }
reset();

// ---- UI refs ----
const $=(id)=>document.getElementById(id);
const $gold=$('gold'),$life=$('life'),$wave=$('wave'),$waveBtn=$('waveBtn'),$hint=$('hint'),
  $overlay=$('overlay'),$ovTitle=$('ovTitle'),$ovText=$('ovText'),$ovBtn=$('ovBtn'),
  $menu=$('towerMenu'),$tmTitle=$('tmTitle'),$tmStats=$('tmStats'),$tmUp=$('tmUp'),$tmSell=$('tmSell');
const $stage=$('stage');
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
function applyLang(){
  document.documentElement.lang = curLang();
  $('waveLbl').textContent = t('wave');
  if (!hintTimer) $hint.textContent = t('hintBuild');
  picks.forEach(p=>{ p.querySelector('.t-name').textContent = t('tw_'+p.dataset.tower); });
  if (S.over){ $ovTitle.textContent=S.won?t('winTitle'):t('loseTitle'); $ovText.textContent=S.won?t('winText'):t('loseText'); }
  else if (!S.running){ $ovTitle.textContent=t('title'); $ovText.textContent=t('intro'); }
  $ovBtn.textContent = S.over ? t('retry') : t('begin');
  const lb=$('langBtn'); lb.querySelectorAll('[data-l]').forEach(sp=>sp.classList.toggle('on',sp.dataset.l===curLang()));
  lb.setAttribute('aria-label',t('lang')+': '+curLang().toUpperCase());
  $('rotTxt').textContent=t('rotate'); $('rotX').setAttribute('aria-label',t('close'));
  $('soundBtn').setAttribute('aria-label',t('sound'));
  if (S.menu){ renderMenu(); positionMenu(); }
  syncHud();
}
$('langBtn').addEventListener('click',()=>{ setLang(curLang()==='hu'?'en':'hu'); applyLang(); });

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

function syncHud(){
  $gold.textContent=S.gold; $life.textContent=S.life;
  $wave.textContent=Math.min(S.waveIdx+(S.waveActive?1:0),WAVES.length)+'/'+WAVES.length;
  const canStart=!S.waveActive&&!S.over&&S.waveIdx<WAVES.length;
  $waveBtn.disabled=!canStart;
  $waveBtn.textContent=S.waveIdx===0&&!S.waveActive?t('start'):t('next');
  picks.forEach(p=>{ const t=TOWERS[p.dataset.tower]; p.style.opacity=S.gold>=t.cost?1:.5; });
}

// ---- tower helpers ----
function towerStats(tw){ const d=TOWERS[tw.type],l=tw.level;
  return { range:d.range[l], dmg:d.dmg[l], rate:d.rate[l], splash:d.splash?d.splash[l]:0,
           slow:d.slow?d.slow[l]:0, slowT:d.slowT||0, proj:d.proj, kind:d.kind }; }
function upCost(tw){ const d=TOWERS[tw.type]; return tw.level<MAXLVL?d.up[tw.level+1]:0; }

// ---- input ----
function evtPos(e){ const r=cv.getBoundingClientRect();
  return { x:(e.clientX-r.left)*(W/r.width), y:(e.clientY-r.top)*(H/r.height), rect:r }; }
function buildable(c,r){ return inGrid(c,r)&&!isPath(c,r)&&!S.towerAt[c+','+r]; }

cv.addEventListener('pointermove',(e)=>{ const p=evtPos(e); S.hover={c:Math.floor(p.x/TILE),r:Math.floor(p.y/TILE)}; });
cv.addEventListener('pointerleave',()=>{ S.hover=null; });
cv.addEventListener('pointerdown',(e)=>{
  if (S.over) return;
  const p=evtPos(e); const c=Math.floor(p.x/TILE), r=Math.floor(p.y/TILE); const key=c+','+r;
  const existing=S.towerAt[key];
  if (existing){ openMenu(existing); return; }
  closeMenu();
  const td=TOWERS[S.sel];
  if (!buildable(c,r)){ flashHint(t('hintNoBuild')); return; }
  if (S.gold<td.cost){ flashHint(t('hintNoGold')); return; }
  ac(); S.gold-=td.cost;
  const tw={ c,r,x:px(c),y:py(r),type:S.sel,level:0,spent:td.cost,cd:0 };
  S.towers.push(tw); S.towerAt[key]=tw; SFX.build(); syncHud();
});
let hintTimer=0; function flashHint(m){ $hint.textContent=m; hintTimer=2.2; }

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
  let s=t('s_dmg')+' '+st.dmg+' · '+t('s_range')+' '+Math.round(st.range/TILE*10)/10;
  if (st.splash) s+=' · '+t('s_splash'); if (st.slow) s+=' · '+t('s_slow');
  $tmStats.textContent=s;
  if (tw.level<MAXLVL){ const uc=upCost(tw); $tmUp.textContent=t('upgrade')+' ● '+uc;
    $tmUp.disabled=S.gold<uc; } else { $tmUp.textContent=t('max'); $tmUp.disabled=true; }
  $tmSell.textContent=t('sell')+' ● '+Math.floor(tw.spent*0.6);
}
$tmUp.addEventListener('click',()=>{ const tw=S.menu; if(!tw||tw.level>=MAXLVL) return; const uc=upCost(tw);
  if (S.gold<uc) return; S.gold-=uc; tw.level++; tw.spent+=uc; SFX.up(); renderMenu(); syncHud(); });
$tmSell.addEventListener('click',()=>{ const tw=S.menu; if(!tw) return;
  S.gold+=Math.floor(tw.spent*0.6); delete S.towerAt[tw.c+','+tw.r];
  S.towers=S.towers.filter(x=>x!==tw); closeMenu(); syncHud(); });
document.addEventListener('pointerdown',(e)=>{ if(S.menu && !$menu.contains(e.target) && e.target!==cv) closeMenu(); });

$waveBtn.addEventListener('click',startWave);
$ovBtn.addEventListener('click',()=>{ ac(); if(S.over){ reset(); selectTower('archer'); applyLang(); } $overlay.classList.add('hidden'); S.running=true; syncHud(); });
function startWave(){ if(S.waveActive||S.over||S.waveIdx>=WAVES.length) return;
  const w=WAVES[S.waveIdx]; S.queue=buildQueue(w); S.qIdx=0; S.spawnTimer=0; S.spawnInterval=w.interval;
  S.waveActive=true; syncHud(); }

// ---- spawning & update ----
function spawnFoe(type){ const d=FOES[type];
  S.foes.push({ type, x:PATH[0].x, y:PATH[0].y, seg:0, hp:d.hp, maxHp:d.hp, speed:d.speed,
    reward:d.reward, r:d.r, color:d.color, edge:d.edge, slowT:0, slowMul:1, wob:Math.random()*6 }); }

function update(dt){
  if (!S.running||S.over) return;
  S.t+=dt; if (hintTimer>0){ hintTimer-=dt; if(hintTimer<=0) $hint.textContent=''; }

  if (S.waveActive && S.qIdx<S.queue.length){ S.spawnTimer-=dt;
    if (S.spawnTimer<=0){ spawnFoe(S.queue[S.qIdx++]); S.spawnTimer=S.spawnInterval; } }

  for (const f of S.foes){
    if (f.hp<=0) continue;
    if (f.slowT>0) f.slowT-=dt;
    const spd=f.speed*(f.slowT>0?f.slowMul:1);
    const tgt=PATH[f.seg+1];
    if (!tgt){ f.reached=true; continue; }
    const dx=tgt.x-f.x,dy=tgt.y-f.y,d=Math.hypot(dx,dy),step=spd*dt;
    if (Math.abs(dx)>0.5) f.face=dx<0?-1:1;
    if (d<=step){ f.x=tgt.x; f.y=tgt.y; f.seg++; } else { f.x+=dx/d*step; f.y+=dy/d*step; }
    f.wob+=dt*10;
  }
  for (const f of S.foes){ if (f.reached&&!f.gone){ f.gone=true; S.life=Math.max(0,S.life-1); if(S.life<=0) end(false); } }

  for (const tw of S.towers){ tw.cd-=dt; if (tw.cd>0) continue;
    const st=towerStats(tw);
    let best=null,bp=-1;
    for (const f of S.foes){ if (f.hp<=0||f.gone) continue;
      if (Math.hypot(f.x-tw.x,f.y-tw.y)<=st.range){
        const prog=f.seg+1-Math.hypot(PATH[f.seg+1].x-f.x,PATH[f.seg+1].y-f.y)/1000;
        if (prog>bp){ bp=prog; best=f; } } }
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
    const dx=tg.x-p.x,dy=tg.y-p.y,d=Math.hypot(dx,dy),step=p.speed*dt; p.ang=Math.atan2(dy,dx);
    if (d<=step+tg.r){ tg.hp-=p.dmg;
      if (p.kind==='frost'){ tg.slowT=p.slowT; tg.slowMul=p.slow; }
      if (tg.hp<=0){ S.gold+=tg.reward; SFX.kill(); } p.dead=true;
    } else { p.x+=dx/d*step; p.y+=dy/d*step; } }

  for (const e of S.fx){ e.t+=dt; } S.fx=S.fx.filter(e=>e.t<e.max);
  S.foes=S.foes.filter(f=>f.hp>0&&!f.gone); S.shots=S.shots.filter(p=>!p.dead);

  if (S.waveActive && S.qIdx>=S.queue.length && S.foes.length===0){
    S.waveActive=false; S.waveIdx++; if (S.waveIdx>=WAVES.length) end(true); }
  syncHud();
}
function explode(x,y,radius,dmg){ S.fx.push({x,y,t:0,max:0.35,r:radius}); SFX.boom();
  for (const f of S.foes){ if (f.hp<=0||f.gone) continue;
    if (Math.hypot(f.x-x,f.y-y)<=radius+f.r){ f.hp-=dmg; if (f.hp<=0) S.gold+=f.reward; } } }
function end(won){ S.over=true; S.won=won; S.running=false; closeMenu();
  $ovTitle.textContent=won?t('winTitle'):t('loseTitle');
  $ovText.textContent=won?t('winText'):t('loseText');
  $ovBtn.textContent=t('retry'); $overlay.classList.remove('hidden'); won?SFX.win():SFX.lose(); }

// ---- render ----
function roundRect(x,y,w,h,r){ ctx.beginPath(); ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r);
  ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); }
function drawRoad(){ ctx.lineCap='round'; ctx.lineJoin='round';
  const pass=[['#5c4428',0.80],['#8a6a3f',0.60],['rgba(120,92,52,.9)',0.46]];
  for (const [col,wd] of pass){ ctx.strokeStyle=col; ctx.lineWidth=TILE*wd;
    ctx.beginPath(); ctx.moveTo(PATH[0].x,PATH[0].y); for(let i=1;i<PATH.length;i++) ctx.lineTo(PATH[i].x,PATH[i].y); ctx.stroke(); } }
function drawTower(x,y,scale,ghost,type,level){ const im=ART[type];
  if (im){ const lv=level||0, k=scale*(1+lv*0.09);
    ctx.fillStyle='rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(x,y+22,27*k,9*k,0,0,7); ctx.fill();
    sprite(im,x,y+26,66*k,false,ghost?0.6:null);
    if (lv>0){ for(let i=0;i<lv;i++){ const sx=x-(lv-1)*7+i*14, sy=y+27;
      ctx.fillStyle='#ffcf4d'; ctx.strokeStyle='#5a3d10'; ctx.lineWidth=1.5; ctx.beginPath();
      for(let a=0;a<10;a++){ const rr=a%2?2.6:6, an=-Math.PI/2+a*Math.PI/5; ctx.lineTo(sx+Math.cos(an)*rr,sy+Math.sin(an)*rr); }
      ctx.closePath(); ctx.fill(); ctx.stroke(); } }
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
function drawFoe(f){ const bob=Math.sin(f.wob)*1.5; const y=f.y+bob; const big=f.r; const im=ART[f.type];
  if (im){ ctx.fillStyle='rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(f.x,f.y+big*0.9,big*1.05,big*0.38,0,0,7); ctx.fill();
    const sw=big*(f.type==='wolf'?4.2:f.type==='ogre'?2.45:3.0);
    if (f.slowT>0){ ctx.save(); ctx.globalAlpha=0.45; ctx.fillStyle='#9fd8ff'; ctx.beginPath(); ctx.ellipse(f.x,f.y+big*0.9,big*1.3,big*0.5,0,0,7); ctx.fill(); ctx.restore();
      ctx.strokeStyle='rgba(190,235,255,.95)'; ctx.lineWidth=2; ctx.beginPath(); ctx.ellipse(f.x,f.y+big*0.9,big*1.3,big*0.5,0,0,7); ctx.stroke(); }
    sprite(im,f.x,y+big*1.05,sw,(f.face||1)<0);
    const hb=big*1.9, top=y-sw*im.height/im.width*0.95+big*1.05, hp=hb*Math.max(0,f.hp/f.maxHp);
    ctx.fillStyle='rgba(0,0,0,.55)'; ctx.fillRect(f.x-hb/2,top-6,hb,4);
    ctx.fillStyle=hp>hb*.4?'#9fe07a':'#ff6b6b'; ctx.fillRect(f.x-hb/2,top-6,hp,4); return; }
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
  const w=big*1.8, hpw=w*Math.max(0,f.hp/f.maxHp);
  ctx.fillStyle='rgba(0,0,0,.5)'; ctx.fillRect(f.x-w/2,f.y-big-10,w,4);
  ctx.fillStyle=hpw>w*.4?'#9fe07a':'#ff6b6b'; ctx.fillRect(f.x-w/2,f.y-big-10,hpw,4); }
function drawShot(p){ if (p.kind==='stone'){ const k=Math.min(1,p.t0/p.dur); const arc=Math.sin(k*Math.PI)*34;
    ctx.fillStyle='#4a3a28'; ctx.beginPath(); ctx.arc(p.x,p.y-arc,5,0,7); ctx.fill(); return; }
  ctx.save(); ctx.translate(p.x,p.y); ctx.rotate(p.ang);
  if (p.kind==='frost'){ ctx.fillStyle='#bfe6f5'; ctx.beginPath(); ctx.arc(2,0,4,0,7); ctx.fill();
    ctx.strokeStyle='rgba(160,220,250,.8)'; ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(-8,0); ctx.lineTo(2,0); ctx.stroke(); ctx.restore(); return; }
  ctx.strokeStyle='#5a3d1e'; ctx.lineWidth=2.5; ctx.beginPath(); ctx.moveTo(-10,0); ctx.lineTo(6,0); ctx.stroke();
  ctx.fillStyle='#d7d2c4'; ctx.beginPath(); ctx.moveTo(10,0); ctx.lineTo(4,-4); ctx.lineTo(4,4); ctx.closePath(); ctx.fill();
  ctx.restore(); }
function render(){
  if (ART.bg){ ctx.drawImage(ART.bg,0,0,W,H); } else {
  const bg=ctx.createLinearGradient(0,0,0,H); bg.addColorStop(0,'#5c8a40'); bg.addColorStop(1,'#426b2d');
  ctx.fillStyle=bg; ctx.fillRect(0,0,W,H);
  ctx.strokeStyle='rgba(40,70,25,.45)'; ctx.lineWidth=2; ctx.lineCap='round';
  for (const t of TUFTS){ ctx.beginPath(); ctx.moveTo(t.x,t.y); ctx.lineTo(t.x,t.y-t.s);
    ctx.moveTo(t.x-2,t.y); ctx.lineTo(t.x-3,t.y-t.s*0.8); ctx.moveTo(t.x+2,t.y); ctx.lineTo(t.x+3,t.y-t.s*0.8); ctx.stroke(); }
  drawRoad(); }
  ctx.fillStyle=ART.bg?'rgba(255,255,255,.10)':'rgba(255,255,255,.06)';
  for(let c=0;c<COLS;c++) for(let r=0;r<ROWS;r++) if(buildable(c,r)){ ctx.beginPath(); ctx.arc(px(c),py(r),3,0,7); ctx.fill(); }
  if (ART.cave) sprite(ART.cave,44,PATH[0].y+30,92); else { ctx.fillStyle='#2e2016'; ctx.beginPath(); ctx.ellipse(PATH[0].x+10,PATH[0].y,14,18,0,0,7); ctx.fill(); }
  drawKeep(PATH[PATH.length-1].x-18,PATH[PATH.length-1].y);
  if (S.hover && !S.over){ const {c,r}=S.hover; const t=TOWERS[S.sel];
    if (buildable(c,r)){ ctx.fillStyle=S.gold>=t.cost?'rgba(255,255,255,.10)':'rgba(255,107,107,.14)';
      ctx.beginPath(); ctx.arc(px(c),py(r),t.range[0],0,7); ctx.fill();
      ctx.strokeStyle='rgba(255,255,255,.25)'; ctx.lineWidth=1; ctx.stroke(); drawTower(px(c),py(r),1,true,S.sel,0); } }
  if (S.menu){ const st=towerStats(S.menu); ctx.strokeStyle='rgba(255,207,77,.7)'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.arc(S.menu.x,S.menu.y,st.range,0,7); ctx.stroke(); }
  // depth sort: towers and foes drawn by their foot y so tall sprites overlap correctly
  const ents=[]; for (const tw of S.towers) ents.push([tw.y+20,0,tw]); for (const f of S.foes) ents.push([f.y+f.r,1,f]);
  ents.sort((a,b)=>a[0]-b[0]);
  for (const [,k,o] of ents){ if (k===0) drawTower(o.x,o.y,1,false,o.type,o.level); else drawFoe(o); }
  for (const e of S.fx){ const k=e.t/e.max; ctx.strokeStyle='rgba(255,180,90,'+(0.8*(1-k))+')'; ctx.lineWidth=3;
    ctx.beginPath(); ctx.arc(e.x,e.y,e.r*k,0,7); ctx.stroke(); }
  for (const p of S.shots) drawShot(p);
  if (S.menu){ positionMenu(); }
}

// ---- layout: keep the canvas 16:9, fit-contain inside #stage (letterboxed by the stage background) ----
function fitCanvas(){ const aw=$stage.clientWidth, ah=$stage.clientHeight; if(!aw||!ah) return;
  let w=Math.min(aw,ah*W/H), h=w*H/W;
  w=Math.floor(w); h=Math.floor(h);
  cv.style.width=w+'px'; cv.style.height=h+'px';
  if (S.menu) positionMenu(); }
window.addEventListener('resize',fitCanvas);
window.addEventListener('orientationchange',()=>setTimeout(fitCanvas,60));
if (window.ResizeObserver) new ResizeObserver(fitCanvas).observe($stage);
fitCanvas();
// portrait "rotate your phone" tip; dismissal is remembered
const $rot=$('rotTip');
if (localStorage.getItem('ih_rot')==='0') $rot.classList.add('off');
$('rotX').addEventListener('click',()=>{ $rot.classList.add('off'); localStorage.setItem('ih_rot','0'); fitCanvas(); });

// ---- loop ----
let last=0,acc=0; const STEP=1/60;
function frame(ts){ if(!last) last=ts; let dt=(ts-last)/1000; last=ts; if(dt>0.25) dt=0.25;
  acc+=dt; while(acc>=STEP){ update(STEP); acc-=STEP; } render(); requestAnimationFrame(frame); }
applyLang(); syncHud(); requestAnimationFrame(frame);

window.__LK={ get S(){return S;}, reset, startWave, update, buildable, isPath, TOWERS, FOES, WAVES, towerStats, buildQueue };
