// quick normal-mode check: node quick.js <id> [hp]
const {run}=require('./sim.js'); const id=+process.argv[2], hp=process.argv[3]?+process.argv[3]:undefined; const f=(r)=>r.won?r.life:'L'+r.wave;
const A={ab:true,hp}; const o={id};
for (const m of ['none','smart','mix','mixUp','upfirst','archersUp']) o[m]=f(run(id,m,A));
console.log(JSON.stringify(o));
