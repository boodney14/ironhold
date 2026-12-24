// Hard-challenge HP scan: node hardscan.js <id> <hardHp,...> -> best / U best (all upgrade points) / U mix per value
const {best,run}=require('./sim.js'); const id=+process.argv[2]; const f=(r)=>r.won?r.life:'L'+r.wave;
for (const h of process.argv[3].split(',').map(Number)){ const lv={hardHp:h};
  console.log(id,'hardHp',h, f(best(id,{ab:true,mode:'hard',lv})), f(best(id,{ab:true,mode:'hard',up:'all',lv})), f(run(id,'mix',{ab:true,mode:'hard',up:'all',lv}))); }
