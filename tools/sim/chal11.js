// v1.1 challenge table for one level (node chal11.js <id> [json level overrides]) -> one JSON line.
// best = sim best strategy without upgrade-tree points, U_ = with all points, Umix_ = the mixed build with all points.
// Numbers = lives left (20 lives; One Life: of 1), 'L<n>' = lost in wave n.
const {best,run,makeWorld}=require('./sim.js'); const id=+process.argv[2];
const f=(r)=>r.won?r.life:'L'+r.wave; const o={id};
for (const m of ['hard','one','siege']){ const A={ab:true,mode:m}, U={ab:true,mode:m,up:'all'};
  o[m]=f(best(id,A)); const b=best(id,U); o['U_'+m]=f(b); o['U_'+m+'_by']=b.mode; o['Umix_'+m]=f(run(id,'mix',U)); }
console.log(JSON.stringify(o));
