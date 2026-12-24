// v1.1 challenge HP scan (node hpscan11.js <id> <hard|one|siege> <field> <v1,v2,..>): per value of a level field
// (hardHp / oneHp / siegeGold), the best strategy with all upgrade points and the mixed build with all points.
const {best,run}=require('./sim.js'); const id=+process.argv[2], mode=process.argv[3], key=process.argv[4];
const vs=process.argv[5].split(',').map(Number); const f=(r)=>r.won?r.life:'L'+r.wave; const out=[];
for (const v of vs){ const U={ab:true,mode,up:'all',lv:{[key]:v}}; const b=best(id,U); out.push(v+':'+f(b)+'('+b.mode+')/mix '+f(run(id,'mix',U))); }
console.log(id,mode,key,out.join(' | '));
