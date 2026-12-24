// v1.1 challenge gold scan (node chalscan11.js <id> <mode> <f1,f2,..>): best strategy with all upgrade points and the
// mixed build with all points, per extra start-gold factor for that challenge (the hardGold / oneGold / siegeGold knob).
const {best,run,makeWorld}=require('./sim.js'); const id=+process.argv[2], mode=process.argv[3];
const fs=process.argv[4].split(',').map(Number); const f=(r)=>r.won?r.life:'L'+r.wave;
const w=makeWorld(); w.__LK.loadLevel(id); const g0=w.__LK.LV.gold; const out=[];
for (const k of fs){ const U={ab:true,mode,up:'all',gold:Math.round(g0*k)}; const b=best(id,U); out.push(k+':'+f(b)+'('+b.mode+')/mix '+f(run(id,'mix',U))); }
console.log(id,mode,out.join(' | '));
