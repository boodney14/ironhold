const {best,run}=require('./sim.js'); const id=+process.argv[2];
const b=best(id), a=run(id,'archersUp'), w=run(id,'archers'), i=run(id,b.mode,{instant:true}), n=run(id,'none');
const f=(r)=>r.won?r.life:'lose@w'+r.wave;
console.log(JSON.stringify({id,best:f(b),mode:b.mode,stars:b.stars,archersUp:f(a),archersLv1:f(w),instant:f(i),none:f(n)}));
