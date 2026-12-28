// Headless balance sim: loads i18n.js, levels.js, game.js in a vm with a stub DOM and drives the real update loop.
const fs=require('fs'), vm=require('vm');
const path=require('path');
const ROOT=process.env.IH_ROOT||path.resolve(__dirname,'../..')+'/';
function makeCtx(){ return new Proxy({}, { get(t,k){ if (k in t) return t[k];
  if (k==='createLinearGradient'||k==='createRadialGradient') return ()=>({ addColorStop(){} });
  if (k==='measureText') return ()=>({ width:0 }); if (k==='getImageData') return ()=>({data:[]});
  return ()=>{}; }, set(t,k,v){ t[k]=v; return true; } }); }
function el(){ const e={ style:{ setProperty(){} }, classList:{ add(){}, remove(){}, toggle(){}, contains(){ return k==='hidden'; } },
  dataset:{}, addEventListener(){}, setAttribute(){}, append(){}, appendChild(){}, querySelector(){ return el(); }, querySelectorAll(){ return []; },
  getContext(){ return makeCtx(); }, getBoundingClientRect(){ return {left:0,top:0,width:1024,height:576}; }, contains(){ return false; },
  focus(){}, clientWidth:1024, clientHeight:576, offsetWidth:100, offsetHeight:50, width:0, height:0, textContent:'', innerHTML:'' };
  var k=''; return e; }
function makeWorld(){
  const store={};
  const ctx={ console, Math, JSON, Object, Array, Set, Map, Number, String, Error, Proxy, setTimeout:()=>0, clearTimeout(){},
    performance:{ now:()=>0 }, requestAnimationFrame(){}, navigator:{ language:'en' },
    localStorage:{ getItem:(k)=>k in store?store[k]:null, setItem:(k,v)=>{ store[k]=String(v); }, removeItem:(k)=>{ delete store[k]; } },
    document:{ getElementById:()=>el(), querySelectorAll:()=>[], createElement:()=>el(), documentElement:{}, addEventListener(){} },
    Image:function(){ return {}; }, addEventListener(){}, devicePixelRatio:1, getComputedStyle:()=>({ display:'block' }),
    location:{ search:'?debug=1', href:'http://x/?debug=1' }, history:{ pushState(){}, replaceState(){}, back(){}, state:null } };
  ctx.window=ctx; vm.createContext(ctx);
  let code=['i18n.js','levels.js','game.js'].map((f)=>fs.readFileSync(ROOT+f,'utf8')).join('\n;\n');
  vm.runInContext(code,ctx,{ filename:'bundle.js' });
  store.ih_seen='["wolf","ogre","bat","healer"]';
  return ctx; }

// coverage-ranked plots; generic build: 4 towers, then alternate upgrade / new tower
const PATTERN=['archer','frost','catapult','archer','catapult','frost','archer','catapult','archer','frost','catapult','archer','frost','archer'];
function plan(LK,mode,opts){ opts=opts||{}; const lv=LK.LV, spots=LK.SPOTS.filter((s)=>!s.road), roads=LK.SPOTS.filter((s)=>s.road), paths=LK.PATHS;
  const samples=[]; for (const p of paths) for (let i=0;i<p.length-1;i++){ const a=p[i],b=p[i+1],n=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/16);
    for (let s=0;s<n;s++) samples.push([a.x+(b.x-a.x)*s/n,a.y+(b.y-a.y)*s/n,1]); }
  if (lv.flyDirect) for (const wp of lv.paths){ const a={x:(wp[0][0]+.5)*64,y:(wp[0][1]+.5)*64}, b={x:(wp[wp.length-1][0]+.5)*64,y:(wp[wp.length-1][1]+.5)*64};
    const n=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/16); for (let s=0;s<n;s++) samples.push([a.x+(b.x-a.x)*s/n,a.y+(b.y-a.y)*s/n,0.6]); }
  for (const s of spots){ s.cov=0; for (const [x,y,w] of samples) if (Math.hypot(x-s.x,y-s.y)<=2.6*64) s.cov+=w; }
  spots.sort((a,b)=>b.cov-a.cov);
  // road plots ranked by how many good plots see them
  for (const r of roads){ r.cov=0; for (const s of spots.slice(0,6)) if (Math.hypot(s.x-r.x,s.y-r.y)<=2.7*64) r.cov++; }
  roads.sort((a,b)=>b.cov-a.cov);
  const acts=[];
  // mixed build with the phase-4 content: oil / bell in the pattern, palisades on the road plots, the hero
  // sent to the best road plot (or next to the best plot), and every tower specialised after level 3
  if (mode==='mix'||mode==='mixUp'){ const av=(ty)=>LK.towerAvail(ty);
    const BR=opts.br||{ archer:'a', catapult:'a', frost:'b', oil:'b', bell:'a', palisade:'a' };
    const MIX=(opts.mixPat||['archer','frost','catapult','archer','oil','frost','archer','bell','catapult','archer','frost','oil','catapult','archer']).map((t)=>av(t)?t:(t==='oil'?'catapult':'archer'));
    const n=spots.length, usePal=av('palisade')&&roads.length>0&&!opts.noPal;
    if (LK.S.hero){ const tgt=usePal?roads[0]:spots[0]; acts.push(['h',tgt.x,tgt.y]); }
    if (mode==='mixUp'){ // upgrade-first flavour: each tower to level 3 before the next one
      spots.forEach((s,i)=>{ acts.push(['b',s,MIX[i%MIX.length]]); acts.push(['u',s]); acts.push(['u',s]);
        if (i===1&&usePal) acts.push(['b',roads[0],'palisade']); if (i===3) acts.push(['x',spots[0],BR[MIX[0]]]); });
      spots.forEach((s,i)=>acts.push(['x',s,BR[MIX[i%MIX.length]]])); return acts; }
    let bi=0; for (;bi<Math.min(4,n);bi++) acts.push(['b',spots[bi],MIX[bi]]);
    const palAt=opts.palAt||6;
    let ui=0; const upq=[]; for (let lvl=1;lvl<=2;lvl++) for (let i=0;i<n;i++) upq.push(i);
    while (bi<n||ui<upq.length){ if (ui<upq.length){ const i=upq[ui]; if (i<bi){ acts.push(['u',spots[i]]); ui++; } else if (bi>=n) ui++; }
      if (bi<n){ acts.push(['b',spots[bi],MIX[bi%MIX.length]]); bi++; if (bi===palAt&&usePal) acts.push(['b',roads[0],'palisade']); if (bi===palAt+3&&usePal&&roads[1]) acts.push(['b',roads[1],'palisade']); } }
    for (let i=0;i<n;i++) acts.push(['x',spots[i],BR[MIX[i%MIX.length]]]);
    if (usePal) acts.push(['u',roads[0]],['u',roads[0]],['x',roads[0],BR.palisade]);
    return acts; }
  if (mode==='archers'){ spots.forEach((s)=>acts.push(['b',s,'archer'])); return acts; }
  // upgrade first (Pixel's qa6 order): archer/catapult/archer/frost on the best plots, each one taken to Lv3
  // before the next tower is built
  if (mode==='upfirst'||mode==='upfirstAF'){ const P=mode==='upfirst'?['archer','catapult','archer','frost']:['archer','frost','archer','catapult'];
    spots.forEach((s,i)=>{ acts.push(['b',s,P[i%4]]); acts.push(['u',s]); acts.push(['u',s]); }); return acts; }
  // spread: a tower on every plot first (mixed), upgrades only after that
  if (mode==='spread'){ spots.forEach((s,i)=>acts.push(['b',s,PATTERN[i%PATTERN.length]])); for (let k=0;k<2;k++) spots.forEach((s)=>acts.push(['u',s])); return acts; }
  if (mode==='adapt'){ // counter-pick by the level's enemy mix: frost vs armor, catapult vs ground packs, archers vs flyers
    const all=lv.waves.flatMap((w)=>w.lanes.flat()); const hp={}; let tot=0;
    for (const s of all){ const h=LK.FOES[s.type].hp; hp[s.type]=(hp[s.type]||0)+h; tot+=h; }
    const arm=((hp.ogre||0)+(hp.healer||0)*0.5)/tot, fly=(hp.bat||0)/tot;
    const nf=Math.round(12*Math.min(0.42,0.12+arm*0.8)), nc=Math.round(12*Math.max(0.08,0.3*(1-fly*2.2)));
    var PATA=[]; for (let i=0;i<12;i++) PATA.push('archer');
    for (let i=0;i<nf;i++) PATA[(1+i*3)%12]='frost'; for (let i=0;i<nc;i++){ let k=(2+i*4)%12; while(PATA[k]!=='archer') k=(k+1)%12; PATA[k]='catapult'; } }
  const PAT={ adapt:PATA, smart:PATTERN, archersUp:['archer'], af:['archer','archer','frost'], aaf:['archer','archer','frost','archer'], ac:['archer','catapult','archer','frost'] }[mode]||PATTERN;
  const n=spots.length; let bi=0;
  for (;bi<Math.min(4,n);bi++) acts.push(['b',spots[bi],PAT[bi%PAT.length]]);
  let ui=0; const upq=[]; for (let lvl=1;lvl<=2;lvl++) for (let i=0;i<n;i++) upq.push([i,lvl]);
  while (bi<n||ui<upq.length){ if (ui<upq.length){ const [i]=upq[ui]; if (i<bi){ acts.push(['u',spots[i]]); ui++; } else if (bi>=n) ui++; }
    if (bi<n) { acts.push(['b',spots[bi],PAT[bi%PAT.length]]); bi++; } }
  return acts; }
// opts: hp, gold (overrides), lv (level field overrides), mode ('normal'|'hard'|'one'|'siege'), up (array of upgrade node ids or 'all'),
// ab (true: a simple ability policy casts Cavalry Charge, Bell Toll and the hero's ability), hero, heroDef (see run), instant (call every wave at once)
const ALL_UP=['a1','a2','a3','a4','a5','b1','b2','b3','b4','b5','c1','c2','c3','c4','c5','d1','d2','d3','d4','d5'];
function abPolicy(LK,opts){ opts=opts||{}; const S=LK.S, T=64; const ground=S.foes.filter((f)=>!f.fly&&f.hp>0&&!f.gone);
  const all=S.foes.filter((f)=>f.hp>0&&!f.gone); if (!all.length) return;
  const lead=all.reduce((a,f)=>LK.leftOf(f)<LK.leftOf(a)?f:a,all[0]);
  if (LK.abReady('charge') && ground.length){ const gl=ground.reduce((a,f)=>LK.leftOf(f)<LK.leftOf(a)?f:a,ground[0]);
    if (ground.length>=4 || LK.leftOf(gl)<4*T) LK.castCharge(gl.x,gl.y); }
  if (LK.abReady('bell')){ const r=LK.abStats('bell').rad; let best=null,bn=0;
    for (const c of all){ let n=0; for (const f of all) if (Math.hypot(f.x-c.x,f.y-c.y)<=r) n++; if (n>bn){ bn=n; best=c; } }
    if (bn>=5 || (LK.leftOf(lead)<3*T)) LK.castBell((bn>=5?best:lead).x,(bn>=5?best:lead).y); }
  const h=S.hero; if (h&&h.deadT<=0&&LK.abReady('banner')){ let n=0; for (const f of all) if (Math.hypot(f.x-h.x,f.y-h.y)<=2*T) n++;
    if (n>=4||(S.boss&&Math.hypot(S.boss.x-h.x,S.boss.y-h.y)<=2.5*T)) LK.castBanner(); }
  // the huntress's Arrow Rain / the stormcaller's Hailstorm: on the densest group (4+), else on a boss or on the leader near the gate
  for (const k of ['rain','hail']) if (h&&h.deadT<=0&&LK.abReady(k)){ const r=LK.abStats(k).rad; let best=null, bn=0;
    for (const c of all){ let n=0; for (const f of all) if (Math.hypot(f.x-c.x,f.y-c.y)<=r) n++; if (n>bn){ bn=n; best=c; } }
    const c=bn>=4?best:S.boss?S.boss:LK.leftOf(lead)<3*T?lead:null; if (c) LK.castStorm(k,c.x,c.y); }
  // repair broken palisades between hits when Gold allows
  if (!opts.noFix) for (const tw of S.towers) if (tw.type==='palisade'&&tw.broken&&S.gold>=80) LK.repair(tw); }
function run(id,mode,opts){ opts=opts||{}; const w=makeWorld(), LK=w.__LK;
  if (opts.up) LK.setUpgrades(opts.up==='all'?ALL_UP:opts.up);
  // hero: 'captain' (default) | 'archer' | 'mage'; heroDef: stat overrides for tuning (abil: of his ability)
  if (opts.heroDef) for (const k in opts.heroDef){ const { abil, ...d }=opts.heroDef[k]; Object.assign(LK.HEROES[k],d); if (abil) Object.assign(LK.ABILITIES[LK.HEROES[k].ab],abil); }
  if (opts.hero&&LK.chooseHero) LK.chooseHero(opts.hero);
  LK.setMode(opts.mode||'normal'); LK.loadLevel(id);
  if (opts.hp) LK.LV.hp=opts.hp; if (opts.gold!=null){ LK.LV.gold=opts.gold; LK.reset(); }
  if (opts.lv){ Object.assign(LK.LV,opts.lv); LK.reset(); } // per-level overrides, e.g. { hardHp:1.3 }
  const S=()=>LK.S; S().running=true;
  const acts=mode==='none'?[]:plan(LK,mode,opts); let ai=0;
  let t=0; const dt=1/60;
  while (!S().over && t<3000){
    if (ai<acts.length){ const a=acts[ai];
      if (a[0]==='b'){ if (S().towerAt[a[1].c+','+a[1].r]||!LK.towerAvail(a[2])) ai++; else if (LK.build(a[1],a[2])) ai++; }
      else if (a[0]==='h'){ LK.moveHero(a[1],a[2]); ai++; }
      else if (a[0]==='x'){ const tw=S().towerAt[a[1].c+','+a[1].r]; if (!tw||tw.level>2) ai++; else if (tw.level<2){ if (LK.upgrade(tw)) {} } else if (LK.specialise(tw,a[2])) ai++; }
      else { const tw=S().towerAt[a[1].c+','+a[1].r]; if (!tw) ai++; else if (tw.level>=2) ai++; else if (LK.upgrade(tw)) ai++; } }
    if (S().waveIdx===0) LK.callWave();
    if (opts.instant && S().nextT>0) LK.callWave();
    if (S().card) LK.closeCard();
    if (opts.ab && (Math.round(t/dt)%12===0)) abPolicy(LK,opts);
    LK.update(dt); t+=dt; if (opts.log && Math.round(t/dt)%(opts.logN||300)===0) opts.log(LK,t,ai,acts); }
  return { won:S().won, life:S().life, wave:S().waveIdx, t:Math.round(t), stars:LK.starsFor(LK.LV,S().life) }; }
const MODES=['adapt','smart','af','aaf','ac','upfirst','upfirstAF','mix','mixUp'];
function best(id,opts){ let b=null; for (const m of MODES){ const r=run(id,m,opts); r.mode=m; if (!b||r.life>b.life||(r.life===b.life&&r.won&&!b.won)) b=r; } return b; }
module.exports={ run, makeWorld, best, MODES, ALL_UP, plan, abPolicy };
if (require.main===module){ const ids=process.argv[2]?process.argv[2].split(',').map(Number):Array.from({length:20},(_,i)=>i+1);
  for (const id of ids){ const a=run(id,'smart'), b=run(id,'archers'), c=run(id,'none');
    console.log(id, 'smart', a.won?'WIN':'lose', a.life, 'w'+a.wave, '| archers', b.won?'WIN':'lose', b.life, 'w'+b.wave, '| none', c.won?'WIN':'lose','w'+c.wave, a.t+'s'); } }
