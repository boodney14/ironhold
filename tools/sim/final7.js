// Phase-3 balance table for one level (node final7.js <id> -> one JSON line). Numbers = lives left (of 20; one-life
// mode: of 1), 'L<n>' = lost in wave n. ab = the simple ability policy in sim.js casts Cavalry Charge / Bell Toll.
const {best,run}=require('./sim.js'); const id=+process.argv[2]; const f=(r)=>r.won?r.life:'L'+r.wave;
const o={id}, A={ab:true}, U={ab:true,up:'all'};
o.smart0=f(run(id,'smart')); o.upfirst0=f(run(id,'upfirst'));
o.smart=f(run(id,'smart',A)); o.spread=f(run(id,'spread',A)); o.upfirst=f(run(id,'upfirst',A)); o.archUp=f(run(id,'archersUp',A));
const b=best(id,A); o.best=f(b); o.bestMode=b.mode; o.instant=f(run(id,b.mode,{ab:true,instant:true}));
o.U_best=f(best(id,U)); o.U_smart=f(run(id,'smart',U)); o.U_upfirst=f(run(id,'upfirst',U)); o.U_archUp=f(run(id,'archersUp',U)); o.U_archLv1=f(run(id,'archers',U));
for (const m of ['hard','one','siege']){ o[m]=f(best(id,{ab:true,mode:m})); o['U_'+m]=f(best(id,{ab:true,mode:m,up:'all'})); }
console.log(JSON.stringify(o));
