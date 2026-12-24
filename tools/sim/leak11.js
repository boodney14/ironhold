// Leak inspector (node leak11.js <id> <strategy> <mode> [gold]): plays like sim.run with all upgrade points and
// prints every foe that reaches the gate (wave, type, path), to see what breaks the One Life / Hard challenges.
const {makeWorld,plan,ALL_UP,abPolicy}=require('./sim.js'); const id=+process.argv[2], strat=process.argv[3], mode=process.argv[4];
const w=makeWorld(), LK=w.__LK; LK.setUpgrades(ALL_UP); LK.setMode(mode); LK.loadLevel(id);
if (process.argv[5]){ LK.LV.gold=+process.argv[5]; LK.reset(); }
const S=()=>LK.S; S().running=true; const acts=plan(LK,strat,{}); let ai=0,t=0; const dt=1/60; const seen=new Set(); const leaks=[];
// the same ability policy as sim.run({ab:true})
while(!S().over&&t<3000){ if (ai<acts.length){ const a=acts[ai];
    if (a[0]==='b'){ if (S().towerAt[a[1].c+','+a[1].r]||!LK.towerAvail(a[2])) ai++; else if (LK.build(a[1],a[2])) ai++; }
    else if (a[0]==='h'){ LK.moveHero(a[1],a[2]); ai++; }
    else if (a[0]==='x'){ const tw=S().towerAt[a[1].c+','+a[1].r]; if (!tw||tw.level>2) ai++; else if (tw.level<2){ LK.upgrade(tw); } else if (LK.specialise(tw,a[2])) ai++; }
    else { const tw=S().towerAt[a[1].c+','+a[1].r]; if (!tw) ai++; else if (tw.level>=2) ai++; else if (LK.upgrade(tw)) ai++; } }
  if (S().waveIdx===0) LK.callWave(); if (S().card) LK.closeCard(); if (Math.round(t/dt)%12===0) abPolicy(LK,{});
  LK.update(dt); t+=dt; for (const f of S().foes) if (f.reached&&!seen.has(f)){ seen.add(f); { leaks.push('w'+S().waveIdx+':'+f.type+'/'+Math.round(t)+'s'); if (leaks.length===1) leaks.push('['+S().towers.map((x)=>x.type[0]+x.level+(x.branch||'')+'@'+x.c+','+x.r).join(' ')+'] gold '+Math.round(S().gold)+' acts '+ai+'/'+acts.length); } } }
console.log(id,strat,mode,S().won?'WIN '+S().life:'LOSE w'+S().waveIdx, leaks.slice(0,30).join(' '));
