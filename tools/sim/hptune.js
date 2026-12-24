// lowest-change HP retune: scale a level's hp down in 3% steps until the mixed "smart" build wins with >=3 lives
// and the upgrade-first build keeps >=10 lives (both with the ability policy). Prints {id, hp0, hp}.
const {run,makeWorld}=require('./sim.js'); const id=+process.argv[2];
const hp0=makeWorld().__LK.LEVELS.find((l)=>l.id===id).hp;
let hp=hp0, r1, r2;
for (let k=0;k<20;k++){ r1=run(id,'smart',{ab:true,hp}); r2=run(id,'upfirst',{ab:true,hp});
  if (r1.won&&r1.life>=3&&r2.won&&r2.life>=10) break; hp=Math.round(hp*0.97*100)/100; }
console.log(JSON.stringify({id,hp0,hp,smart:r1.won?r1.life:'L'+r1.wave,up:r2.won?r2.life:'L'+r2.wave}));
