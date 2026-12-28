// Hero comparison, run in parallel processes (all cores but two).
// node heroes.js run OUT.jsonl <heroes: captain,archer,mage> <ids: 3-45 or 20,30> [modes: normal,hard,one,siege] [json run opts] [strategies]
//   27 runs per hero x level x mode (9 strategies x start gold -10/0/+10, ability policy on, as r10robust.js), one JSON line per strategy.
//   Run opts are those of sim.js, e.g. {"up":"all"} or {"heroDef":{"archer":{"dmg":12}}} (hero stat overrides for tuning).
// node heroes.js table OUT.jsonl        -> per level: wins/27, mean and best lives of every hero, then the totals
// node heroes.js diff A.jsonl B.jsonl   -> are the captain's runs of two files identical (e.g. main against this branch; IH_ROOT picks the code)
const fs=require('fs'), { fork }=require('child_process'), os=require('os');
const { run, MODES, makeWorld }=require('./sim.js');
const ids=(s)=>s.split(',').flatMap((x)=>{ const [a,b]=x.split('-').map(Number); return b?Array.from({length:b-a+1},(_,i)=>a+i):[a]; });
const read=(f)=>fs.readFileSync(f,'utf8').trim().split('\n').map((l)=>JSON.parse(l));
if (process.argv[2]==='worker'){ const gold={};
  process.on('message',(j)=>{ if (!gold[j.id]){ const w=makeWorld().__LK; w.loadLevel(j.id); gold[j.id]=w.LV.gold; }
    const r=[-10,0,10].map((dg)=>run(j.id,j.strat,Object.assign({ab:true,mode:j.mode,hero:j.hero,gold:gold[j.id]+dg},j.opts)));
    process.send({ hero:j.hero, id:j.id, mode:j.mode, strat:j.strat, life:r.map((x)=>x.won?x.life:0), wave:r.map((x)=>x.wave) }); });
} else if (process.argv[2]==='run'){ const [,,,out,hs,lv,ms,op,st]=process.argv; const jobs=[], opts=op?JSON.parse(op):{};
  for (const id of ids(lv).reverse()) for (const mode of (ms||'normal').split(',')) for (const strat of st?st.split(','):MODES) for (const hero of hs.split(',')) jobs.push({ hero, id, mode, strat, opts });
  const n=Math.max(1,Math.min(+process.env.JOBS||os.cpus().length-2,jobs.length)); let next=0, live=n; const f=fs.createWriteStream(out);
  for (let i=0;i<n;i++){ const c=fork(__filename,['worker']); const go=()=>{ if (next<jobs.length) c.send(jobs[next++]); else { c.disconnect(); if (!--live) f.end(); } };
    c.on('message',(m)=>{ f.write(JSON.stringify(m)+'\n'); go(); }); go(); }
} else if (process.argv[2]==='table'){ const R=read(process.argv[3]), heroes=[...new Set(R.map((r)=>r.hero))].sort((a,b)=>['captain','archer','mage'].indexOf(a)-['captain','archer','mage'].indexOf(b));
  const pad=(s,n)=>String(s).padEnd(n), key=[...new Set(R.map((r)=>r.id*10+['normal','hard','one','siege'].indexOf(r.mode)))].sort((a,b)=>a-b), T={};
  console.log(pad('id',4)+pad('mode',8)+heroes.map((h)=>pad(h+' wins mean best',26)).join('')+'best wins');
  for (const h of heroes) T[h]={ w:0, l:0, b:0, n:0, solo:0 };
  const lost=[];
  for (const k of key){ const id=Math.floor(k/10), mode=['normal','hard','one','siege'][k%10]; const c=heroes.map((h)=>{ const l=R.filter((r)=>r.hero===h&&r.id===id&&r.mode===mode).flatMap((r)=>r.life); return { h, n:l.length, w:l.filter((x)=>x>0).length, m:l.reduce((a,x)=>a+x,0)/l.length, b:Math.max(...l) }; });
    c.forEach((x)=>{ const t=T[x.h]; t.w+=x.w; t.l+=x.m; t.b+=x.b>0; t.n+=x.n; });
    const top=Math.max(...c.map((x)=>x.m)), lead=c.filter((x)=>x.m>top-0.5); if (lead.length===1) T[lead[0].h].solo++;
    if (c[0].b>0) c.slice(1).forEach((x)=>{ if (!x.b) lost.push(id+' '+mode+' '+x.h); });
    console.log(pad(id,4)+pad(mode,8)+c.map((x)=>pad(x.w+'/'+x.n+'  '+x.m.toFixed(1)+'  '+x.b,26)).join('')+(lead.length===1?lead[0].h:'-')); }
  console.log(heroes.map((h)=>h+': '+T[h].w+'/'+T[h].n+' wins, mean lives '+(T[h].l/key.length).toFixed(2)+', winnable '+T[h].b+'/'+key.length+', best hero (by 0.5+ mean lives) on '+T[h].solo).join('\n'));
  console.log('winnable with the first hero but with no build of another: '+(lost.join(', ')||'none'));
} else { const k=(r)=>[r.hero,r.id,r.mode,r.strat].join(), A=new Map(read(process.argv[3]).filter((r)=>r.hero==='captain').map((r)=>[k(r),r])); let n=0, d=0;
  for (const r of read(process.argv[4])){ const a=A.get(k(r)); if (!a) continue; n++; if (a.life.join()!==r.life.join()||a.wave.join()!==r.wave.join()){ d++; console.log('DIFF',k(r),a.life,r.life); } }
  console.log(n+' captain rows compared, '+d+' different'); }
