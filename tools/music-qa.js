// Music QA in an own headless Chrome: the right track plays, it loops, and it is silent when it must be.
// node tools/music-qa.js [switch|loop|layout|stuck]   (the parts are independent: run them side by side)   env: PW = path of playwright-core, BASE = server of the repo, OUT = screenshot prefix
// Only checks the switching, not the sound. The loop part jumps to the end of the track.
const { chromium }=require(process.env.PW||'/home/attila/marveen/node_modules/playwright-core');
const BASE=process.env.BASE||'http://127.0.0.1:8791/'; const part=process.argv[2]||'all', want=(k)=>part==='all'||part===k; let bad=0;
const ok=(c,n,x)=>{ if (!c) bad++; console.log((c?'  ok   ':'  FAIL ')+n+(x!==undefined?'  '+JSON.stringify(x):'')); };
const wait=(ms)=>new Promise((r)=>setTimeout(r,ms));
const MET=['goblin','wolf','ogre','bat','healer','merc','plague','rat','cultist','ram','warlord','shield','golem','sandling','wraith','jarl','revenant','nightking'];
const SEEN={ hero:1, hero_captain:1, hero_archer:1, hero_mage:1, rain:1, hail:1, banner:1, charge:1, bell:1, tw_oil:1, tw_palisade:1, tw_bell:1 };
(async()=>{
  const br=await chromium.launch({ executablePath:'/usr/bin/google-chrome', headless:true, args:['--autoplay-policy=user-gesture-required'] });
  const p=await (await br.newContext({ serviceWorkers:'block', viewport:{ width:844, height:390 } })).newPage(), errs=[];
  p.on('pageerror',(e)=>errs.push(e.message));
  await p.goto(BASE+'?debug=1');
  await p.evaluate(([met,seen])=>{ localStorage.clear(); localStorage.setItem('ih_lang','hu'); localStorage.setItem('ih_rot','0'); localStorage.setItem('ih_seen',JSON.stringify(met));
    const st={}; for (let i=1;i<=44;i++) st[i]=3; localStorage.setItem('ih_prog',JSON.stringify({ v:3, stars:st, medals:{}, up:[], met, abil:seen })); },[MET,SEEN]);
  await p.reload(); await p.waitForFunction(()=>window.__LK&&document.readyState==='complete'); await wait(600);
  const M=()=>p.evaluate(()=>__LK.music);
  const click=(id)=>p.evaluate((id)=>document.getElementById(id).click(),id);
  const start=async(l)=>{ await p.evaluate((l)=>__LK.openLevel(l),l); await wait(300); await click('ovBtn'); await wait(1200); };
  let m=await M(); ok(!m.cur,'nothing before the first gesture',m);
  await p.mouse.click(5,200); await wait(1500); m=await M(); ok(m.cur==='map'&&!m.paused&&m.t>0,'map track after a tap',m);
  if (want('switch')){
  await start(19); m=await M(); ok(m.cur==='build'&&!m.paused,'level: build track',m);
  await wait(2800); m=await M(); ok(m.n===1&&m.g>0.95,'cross-fade finished, one voice left',m);
  const plan=(await p.evaluate(()=>__LK.musicPlan())).split(' '); ok(plan.length===45&&plan.map((k,i)=>k==='boss'?i+1:0).filter(Boolean).join()==='4,8,12,16,20,25,30,35,40,45','the ten boss levels have the boss track',plan.join(' '));
  await p.evaluate(()=>{ __LK.S.waveIdx=5; __LK.S.waveActive=true; __LK.spawnFoe('goblin',50,0); __LK.spawnFoe('warlord',50,0); }); await wait(900); m=await M(); ok(m.cur===plan[18]&&m.n===1,'late wave and a boss foe: the track does not change',m);
  await start(21); m=await M(); ok(m.cur==='build','level 21',m); await start(22); m=await M(); ok(m.cur==='battle','level 22: the other track',m);
  await start(20); m=await M(); ok(m.cur==='boss'&&!m.paused,'boss level: boss track from the first second',m);
  const slide=(id,v)=>p.evaluate(([id,v])=>{ const e=document.getElementById(id); e.value=v; e.dispatchEvent(new Event('input',{ bubbles:true })); },[id,v]);
  // releasing the slider plays a click: a channel with nothing on it does not refresh its gain value in Chrome
  const beep=async()=>{ await p.evaluate(()=>document.getElementById('cfSfx').dispatchEvent(new Event('change',{ bubbles:true }))); await wait(60); };
  await slide('cfMus',0); await wait(3500); m=await M(); ok(!m.cur&&m.n===0,'music off: silent',m);
  ok(await p.evaluate(()=>localStorage.getItem('ih_vol_mus')==='0'&&localStorage.getItem('ih_sound')!=='0'),'effects stay on');
  await slide('cfSfx',0); await slide('cfMus',100); await wait(1500); await beep(); let g=await p.evaluate(()=>__LK.gains); ok(g.sfx<0.01&&g.mus>0.6,'effects at 0, music at 100: only the music is heard',g);
  await slide('cfSfx',80); await slide('cfMus',70); await wait(1500); await beep(); g=await p.evaluate(()=>__LK.gains); ok(Math.abs(g.sfx-0.3)<0.02&&Math.abs(g.mus-0.34)<0.02,'defaults: the old effect volume',g); m=await M(); ok(m.cur==='boss'&&!m.paused,'music on again',m);
  await click('cfSound'); await wait(600); m=await M(); ok(m.paused,'sound off stops the music too',m);
  await slide('cfMus',60); await wait(900); m=await M(); ok(!m.paused&&!!m.cur&&await p.evaluate(()=>localStorage.getItem('ih_sound')==='1'),'a moved slider switches the sound on',m);
  await start(43); m=await M(); ok(m.cur==='north','Barrow Moors: frozen track',m);
  }
  if (want('loop')){ await start(19); await wait(2800);
    for (let n=1;n<=2;n++){ const d=await p.evaluate(()=>__LK.musicEnd(5)); const seen=[]; for (let i=0;i<16;i++){ await wait(500); m=await M(); seen.push([m.n,+(m.t||0).toFixed(1),m.paused?1:0]); }
      ok(d>10&&m.cur==='build'&&!m.paused&&m.n===1&&m.t<9&&m.g>0.95&&seen.some((q)=>q[0]===2),'loop '+n+' cross-fades into a new copy',{ d, seen, m }); } }
  if (want('layout')) for (const s of [[844,390],[640,360],[390,844],[360,640]]){
    await p.setViewportSize({ width:s[0], height:s[1] }); await p.evaluate(()=>__LK.showMap()); await start(20); await p.keyboard.press('Escape'); await wait(400);
    const r=await p.evaluate(()=>{ const c=document.getElementById('confirm'); if (c.classList.contains('hidden')) return null;
      const q=document.getElementById('cfMus').getBoundingClientRect(), n=c.querySelector('.panel').getBoundingClientRect();
      return { l:Math.round(q.left-n.left), r:Math.round(n.right-q.right), b:Math.round(n.bottom-q.bottom), page:Math.round(innerHeight-n.bottom), top:Math.round(n.top) }; });
    ok(!!r&&r.l>=0&&r.r>=0&&r.b>=0&&r.page>=0&&r.top>=0,'pause panel '+s.join('x'),r);
    if (process.env.OUT) await p.screenshot({ path:process.env.OUT+s.join('x')+'.png' });
  }
  if (want('stuck')){ let calls=0; await p.route((u)=>u.pathname.endsWith('/north.mp3'),(r)=>{ if (++calls>1) r.continue(); }); // the first request never answers
    await start(43); await wait(3000); m=await M(); const t0=m.t; await wait(6000); m=await M(); ok(t0===0&&calls>1&&m.cur==='north'&&m.t>0&&!m.paused,'a track that never starts is tried again',{ t0, calls, m }); }
  if (want('switch')){ await p.route((u)=>u.pathname.endsWith('/map.mp3'),(r)=>r.abort());
  await p.evaluate(()=>__LK.showMap()); await wait(3500); m=await M(); ok(!m.cur,'missing file: silence, no crash',m); }
  ok(!errs.length,'no page errors',errs); console.log(bad?bad+' FAILED':'ALL OK');
  await br.close(); process.exit(bad?1:0);
})();
