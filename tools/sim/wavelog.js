// lives lost per wave for each sim strategy (normal mode, abilities on): node wavelog.js <id> [json level overrides]
const {run,MODES}=require('./sim.js'); const id=+process.argv[2]; const lv=process.argv[3]?JSON.parse(process.argv[3]):undefined;
for (const m of MODES){ const per=[]; let lastW=0,lastL=null;
  const r=run(id,m,{ab:true,lv,log:(LK)=>{ const S=LK.S; if (lastL===null) lastL=S.life; if (S.waveIdx!==lastW){ per[lastW]=(per[lastW]||0); lastW=S.waveIdx; }
    per[S.waveIdx]=(per[S.waveIdx]||0)+(lastL-S.life); lastL=S.life; }});
  console.log(m.padEnd(10), (r.won?'WIN '+r.life:'LOST w'+r.wave).padEnd(9), per.slice(1).map((x)=>x||0).join(' ')); }
