// QA13 J1/J2 table for one level (node j13.js <id> [json level overrides]) -> one JSON line.
// Normal mode: every sim strategy without upgrade points (ability policy on), plus best with all points (U).
// Challenges: best / U best per mode. Cells = lives left, 'L<n>' = lost in wave n; w4 = lives lost in wave 4 (best strategy).
const {best,run,MODES}=require('./sim.js'); const id=+process.argv[2]; const lv=process.argv[3]?JSON.parse(process.argv[3]):undefined;
const f=(r)=>r.won?r.life:'L'+r.wave; const o={id};
for (const m of MODES) o[m]=f(run(id,m,{ab:true,lv}));
o.best=f(best(id,{ab:true,lv})); o.U=f(best(id,{ab:true,up:'all',lv}));
for (const m of ['hard','one','siege']){ o[m]=f(best(id,{ab:true,mode:m,lv})); o['U_'+m]=f(best(id,{ab:true,mode:m,up:'all',lv})); }
console.log(JSON.stringify(o));
