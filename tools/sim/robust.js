// Robust normal-mode summary (the sim is deterministic and chaotic at the margin, so each strategy also runs with the
// start gold nudged by -10 / +10): node robust.js <id> [mode]
// -> wins/27, median lives left (a loss counts 0), early = mean lives lost by the end of wave 5, worst wave = the wave
//    with the largest mean loss.
const {run,MODES}=require('./sim.js'); const id=+process.argv[2], mode=process.argv[3]||'normal';
const lives=[], per={}; let wins=0, early=0, n=0;
for (const m of MODES) for (const dg of [-10,0,10]){ const w0=require('./sim.js').makeWorld().__LK; w0.loadLevel(id); const g=w0.LV.gold+dg;
  let lastL=null; const r=run(id,m,{ab:true,mode,gold:g,logN:30,log:(LK)=>{ const S=LK.S; if (lastL===null) lastL=S.life; const d=lastL-S.life; if (d>0){ per[S.waveIdx]=(per[S.waveIdx]||0)+d; if (S.waveIdx<=5) early+=d; } lastL=S.life; }});
  n++; if (r.won) wins++; lives.push(r.won?r.life:0); }
lives.sort((a,b)=>a-b); const worst=Object.keys(per).reduce((a,k)=>per[k]>(per[a]||0)?k:a,null);
console.log(JSON.stringify({id,mode,wins:wins+'/'+n,median:lives[n>>1],early:+(early/n).toFixed(1),worstWave:worst,worstLoss:worst?+(per[worst]/n).toFixed(1):0}));
