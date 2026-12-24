// ih13 quick table for the new levels (node p13.js [ids] [hp]): lives left on normal ('L<n>' = lost in wave n).
// mix = the mixed build (all towers, palisades, hero, branches) without upgrade-tree points; U_ = with all points.
const {run}=require('./sim.js'); const ids=(process.argv[2]||'21,22,23,24,25,26,27,28,29,30').split(',').map(Number);
const hp=process.argv[3]?+process.argv[3]:undefined; const f=(r)=>r.won?r.life:'L'+r.wave;
for (const id of ids){ const A={ab:true,hp}, U={ab:true,hp,up:'all'}, o={id};
  for (const m of ['mix','mixUp','upfirst','smart','archersUp']) o[m]=f(run(id,m,A));
  o.U_mix=f(run(id,'mix',U)); o.U_upfirst=f(run(id,'upfirst',U)); console.log(JSON.stringify(o)); }
