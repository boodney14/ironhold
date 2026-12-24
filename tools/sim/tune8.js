// Phase-4 HP retune of one level (node tune8.js <id>): scales the level HP in 4% steps until the mixed build
// ("mix": every tower type, palisades, hero, branches) wins with lo..hi lives and the upgrade-first build keeps
// >= 10 lives (2+ stars). Prints {id, hp0, hp, mix, upfirst, mixUp}.
const {run,makeWorld}=require('./sim.js'); const id=+process.argv[2];
const lo=+(process.argv[3]||4), hi=+(process.argv[4]||16);
const hp0=makeWorld().__LK.LEVELS.find((l)=>l.id===id).hp; let hp=hp0, dir=0, res;
const ev=(h)=>{ const A={ab:true,hp:h}; const m=run(id,'mix',A), u=run(id,'upfirst',A), x=run(id,'mixUp',A);
  return { m, u, x, ml:m.won?m.life:0, ul:u.won?u.life:0 }; };
for (let k=0;k<14;k++){ res=ev(hp);
  const tooHard=res.ml<lo||res.ul<10, tooEasy=res.ml>hi&&res.ul>=10;
  if (tooHard){ if (dir>0){ hp=Math.round(hp/1.04*100)/100; res=ev(hp); break; } dir=-1; hp=Math.round(hp*0.96*100)/100; continue; }
  if (tooEasy){ if (dir<0) break; dir=1; hp=Math.round(hp*1.04*100)/100; continue; }
  break; }
const f=(r)=>r.won?r.life:'L'+r.wave;
console.log(JSON.stringify({id,hp0,hp,mix:f(res.m),upfirst:f(res.u),mixUp:f(res.x)}));
