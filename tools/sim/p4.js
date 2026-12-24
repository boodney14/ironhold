// Phase-4 balance row for one level (node p4.js <id> -> one JSON line). Numbers = lives left (of 20; one-life: of 1),
// 'L<n>' = lost in wave n. All runs use the ability policy (charge, bell toll, rally banner) and the hero (from level 3).
const {best,run}=require('./sim.js'); const id=+process.argv[2]; const f=(r)=>r.won?r.life:'L'+r.wave;
const A={ab:true}, U={ab:true,up:'all'}, o={id};
o.none=f(run(id,'none')); o.smart=f(run(id,'smart',A)); o.mix=f(run(id,'mix',A)); o.mixUp=f(run(id,'mixUp',A)); o.upfirst=f(run(id,'upfirst',A));
o.archUp=f(run(id,'archersUp',A)); o.spread=f(run(id,'spread',A)); const b=best(id,A); o.best=f(b); o.bestMode=b.mode;
o.U_mix=f(run(id,'mix',U)); o.U_upfirst=f(run(id,'upfirst',U)); o.U_archLv1=f(run(id,'archers',U));
for (const m of ['hard','one','siege']){ o[m]=f(best(id,{ab:true,mode:m})); o['U_'+m]=f(best(id,{ab:true,mode:m,up:'all'})); }
console.log(JSON.stringify(o));
