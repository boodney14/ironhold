// Endless mode check (node endless.js): wave reached by each sim strategy, with and without all upgrade-tree points.
const {run}=require('./sim.js'), vm=require('vm'), fs=require('fs');
const c={}; vm.createContext(c); vm.runInContext(fs.readFileSync(__dirname+'/../../levels.js','utf8')+';this.f=endlessWaveSrc;',c);
if (process.argv[2]==='waves'){ for (let n=0;n<+(process.argv[3]||30);n++) console.log(n+1, JSON.stringify(c.f(n))); process.exit(0); }
for (const m of (process.argv[2]||'mix,mixUp,upfirst,smart').split(',')){ const A=run(100,m,{ab:true}), U=run(100,m,{ab:true,up:'all'});
  console.log(m,'reached wave',A.wave,'t',A.t,'| all points: wave',U.wave,'t',U.t); }
