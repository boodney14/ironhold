const {run}=require('./sim.js'); const id=+process.argv[2]; const f=(r)=>r.won?r.life:'L'+r.wave;
const o={id}; o.mix=f(run(id,'mix',{ab:true})); o.mixNP=f(run(id,'mix',{ab:true,noPal:true})); o.mixNoHero=f(run(id,'smart',{ab:true}));
o.mixBB=f(run(id,'mix',{ab:true,br:{archer:'b',catapult:'b',frost:'a',oil:'a',bell:'b',palisade:'b'}}));
console.log(JSON.stringify(o));
