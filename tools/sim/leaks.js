// which foes reach the gate, by wave (normal mode unless a mode is given): node leaks.js <id> <strategy> [mode] [json level overrides]
const {run}=require('./sim.js'); const id=+process.argv[2], m=process.argv[3]||'smart', mode=process.argv[4]||'normal', lv=process.argv[5]?JSON.parse(process.argv[5]):undefined;
const by={}; let prev=[];
const r=run(id,m,{ab:true,mode,lv,logN:1,log:(LK)=>{ for (const f of prev) if (f.reached){ if (f._c) continue; f._c=1; const k='w'+LK.S.waveIdx; by[k]=by[k]||{}; by[k][f.type]=(by[k][f.type]||0)+(f.lives||1); } prev=LK.S.foes.slice(); }});
console.log(m.padEnd(9), (r.won?'WIN '+r.life:'LOST w'+r.wave).padEnd(8), JSON.stringify(by));
