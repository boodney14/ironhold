// r10 level layout check (node r9check.js [ids]): paths axis-aligned and ending at the gate, plots off the road and next to it,
// road plots on a road, every pair of plots (build and road) at least 1.96 tiles apart (tap radius), plus an ASCII map
// (T build plot, R road plot, = road, # shared road).
const fs=require('fs'), path=require('path');
const src=['levels.js'].map((f)=>fs.readFileSync(path.resolve(__dirname,'../..',f),'utf8')).join('\n');
const LEVEL_DEFS=new Function(src+'\nreturn LEVEL_DEFS;')();
const ids=(process.argv[2]||'41,42,43,44,45').split(',').map(Number);
for (const lv of LEVEL_DEFS.filter((d)=>ids.includes(d.id))){ const cells=new Map(), err=[], road=lv.road||[];
  lv.paths.forEach((p,pi)=>{ for (let i=0;i<p.length-1;i++){ const [x0,y0]=p[i],[x1,y1]=p[i+1];
    if (x0!==x1&&y0!==y1) err.push('diag p'+pi+' seg'+i);
    const steps=Math.round(Math.max(Math.abs(x1-x0),Math.abs(y1-y0))*2);
    for (let k=0;k<=steps;k++){ const x=Math.round(x0+(x1-x0)*k/steps), y=Math.round(y0+(y1-y0)*k/steps); if (x<0||x>15||y<0||y>8) continue;
      const key=x+','+y; const was=cells.get(key)||''; if (!was.includes(String(pi))) cells.set(key,was+pi); } }
    const e=p[p.length-1], g=lv.paths[0][lv.paths[0].length-1]; if (e[0]!==g[0]||e[1]!==g[1]) err.push('end p'+pi); });
  const all=lv.spots.map((q)=>[q[0],q[1],'s']).concat(road.map((q)=>[q[0],q[1],'r']));
  for (const [c,r,ty] of all){ const on=cells.has(c+','+r); if (ty==='s'&&on) err.push('plot on road '+c+','+r); if (ty==='r'&&!on) err.push('road plot off road '+c+','+r);
    if (ty==='s'){ let near=false; for (const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) if (cells.has((c+dx)+','+(r+dy))) near=true; if (!near) err.push('plot far '+c+','+r); } }
  for (let i=0;i<all.length;i++) for (let j=i+1;j<all.length;j++){ const d=Math.hypot(all[i][0]-all[j][0],all[i][1]-all[j][1]); if (d<1.96) err.push('close '+all[i].slice(0,2)+' '+all[j].slice(0,2)); }
  console.log('L'+lv.id,'plots',lv.spots.length,'road',road.length,'waves',lv.waves.length, err.length?err.join('; '):'OK');
  for (let y=0;y<9;y++){ let row=''; for (let x=0;x<16;x++){ const key=x+','+y, q=all.find((a)=>a[0]===x&&a[1]===y);
    row+=q?(q[2]==='s'?'T':'R'):cells.has(key)?(cells.get(key).length>1?'#':'='):'.'; } console.log('  '+row); } }
