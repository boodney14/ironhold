// ih13 HP scan of one level (node scan13.js <id> <from> <to> <step>): lives left of the mixed build and the
// upgrade-first build (both with the ability policy, no upgrade-tree points) per level-wide HP multiplier.
const {run}=require('./sim.js'); const id=+process.argv[2], a=+process.argv[3], b=+process.argv[4], st=+process.argv[5]||0.05;
const f=(r)=>r.won?r.life:'L'+r.wave; const out=[];
for (let hp=a;hp<=b+1e-9;hp=Math.round((hp+st)*100)/100){ const A={ab:true,hp}; out.push(hp+':'+f(run(id,'mix',A))+'/'+f(run(id,'upfirst',A))); }
console.log(id,out.join(' '));
