const {best,run}=require('./sim.js'); const id=+process.argv[2]; const f=(r)=>r.won?r.life:'L'+r.wave;
const o={id};
for (const m of ['spread','smart','upfirst','upfirstAF']){ o[m]=f(run(id,m)); o[m+'Ab']=f(run(id,m,{ab:true})); }
console.log(JSON.stringify(o));
