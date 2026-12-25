// robust.js with level overrides (region 10 copy of r9robust.js), for tuning (node r9robust.js <id> [mode] [json level overrides] [json run opts])
// -> the same line as robust.js (27 runs: 9 strategies x start gold -10/0/+10), plus the overrides used.
const {run,MODES,makeWorld}=require('./sim.js'); const id=+process.argv[2], mode=process.argv[3]||'normal';
const lv=process.argv[4]?JSON.parse(process.argv[4]):{}, extra=process.argv[5]?JSON.parse(process.argv[5]):{};
const lives=[], per={}; let wins=0, early=0, n=0;
const w0=makeWorld().__LK; w0.loadLevel(id); const g0=lv.gold||w0.LV.gold;
for (const m of MODES) for (const dg of [-10,0,10]){
  let lastL=null; const r=run(id,m,Object.assign({ab:true,mode,lv:Object.assign({},lv,{gold:g0+dg}),logN:30,log:(LK)=>{ const S=LK.S; if (lastL===null) lastL=S.life; const d=lastL-S.life; if (d>0){ per[S.waveIdx]=(per[S.waveIdx]||0)+d; if (S.waveIdx<=5) early+=d; } lastL=S.life; }},extra));
  n++; if (r.won) wins++; lives.push(r.won?r.life:0); }
lives.sort((a,b)=>a-b); const worst=Object.keys(per).reduce((a,k)=>per[k]>(per[a]||0)?k:a,null);
console.log(JSON.stringify({id,mode,lv,wins:wins+'/'+n,median:lives[n>>1],early:+(early/n).toFixed(1),worstWave:worst,worstLoss:worst?+(per[worst]/n).toFixed(1):0}));
