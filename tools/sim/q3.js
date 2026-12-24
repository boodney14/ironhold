const {run}=require('./sim.js'); const id=+process.argv[2]; const f=(r)=>r.won?r.life:'L'+r.wave;
const o={id}; o.smart=f(run(id,'smart',{ab:true})); o.mix=f(run(id,'mix',{ab:true})); o.mixP4=f(run(id,'mix',{ab:true,palAt:4})); o.mixNP=f(run(id,'mix',{ab:true,noPal:true})); o.mixUp=f(run(id,'mixUp',{ab:true}));
console.log(JSON.stringify(o));
