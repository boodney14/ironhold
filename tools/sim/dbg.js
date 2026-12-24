const {run}=require('./sim.js'); const id=+process.argv[2], mode=process.argv[3]||'mix';
const r=run(id,mode,{ab:true,log:(LK,t,ai,acts)=>{ const S=LK.S; const c={}; for (const f of S.foes) c[f.type]=(c[f.type]||0)+1;
  console.log(Math.round(t),'w'+S.waveIdx,'life',S.life,'gold',S.gold,'act',ai+'/'+acts.length, acts[ai]&&acts[ai][0]+':'+(acts[ai][2]||''),
   'tw',S.towers.map(x=>x.type[0]+x.level+(x.branch||'')+(x.type==='palisade'?'('+Math.round(x.hp)+')':'')).join(','),'hero',S.hero&&(S.hero.lvl+':'+Math.round(S.hero.hp)), JSON.stringify(c)); }});
console.log(r);
