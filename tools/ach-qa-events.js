// run with: browser_run_code_unsafe (filename); server: python3 -m http.server 8765 in the repo
// achievements QA part 2: battle events (abilities, arsenal, hero level 5, boss and Ice Jarl kills, Endless waves,
// challenge win, campaign/stars from progress), the toast queue, and a portrait toast shot.
async (page) => {
  const ctx=await page.context().browser().newContext({ serviceWorkers:'block', viewport:{width:1280,height:720} });
  const p=await ctx.newPage(); const errors=[]; const res={};
  p.on('console',(m)=>{ if (m.type()==='error') errors.push(m.text()); }); p.on('pageerror',(e)=>errors.push('PAGEERR '+e.message));
  try{
    await p.goto('http://127.0.0.1:8765/?debug=1');
    await p.evaluate(()=>{ localStorage.clear(); localStorage.setItem('ih_lang','hu'); localStorage.setItem('ih_rot','0');
      const st={}; for (let i=1;i<=39;i++) st[i]=1; localStorage.setItem('ih_prog',JSON.stringify({ v:3, stars:st, medals:{}, up:[], abil:{ hero:1, banner:1, charge:1, bell:1, tw_oil:1, tw_palisade:1, tw_bell:1 }, met:[] }));
      localStorage.setItem('ih_seen',JSON.stringify(['goblin','wolf','ogre','bat','healer','merc','plague','rat','cultist','ram','warlord','shield','golem','sandling','wraith','jarl'])); });
    await p.reload(); await p.waitForTimeout(500);
    res.boot=await p.evaluate(()=>Object.keys(__LK.ACH.got));
    // level 12: every tower type, the three abilities, hero xp to level 5, a warlord killed
    res.l12=await p.evaluate(()=>{ const L=__LK; L.openLevel(12); L.start(); const S=L.S; S.gold+=9000;
      const ty=['archer','catapult','frost','oil','bell']; let i=0; for (const sp of L.SPOTS){ if (sp.road) L.build(sp,'palisade'); else L.build(sp,ty[i++%5]); }
      L.callWave(); for (let k=0;k<400;k++){ if (S.card) L.closeCard(); L.update(1/60); }
      const f=S.foes.find((x)=>x.hp>0&&!x.gone)||{x:300,y:300};
      const a=L.castCharge(f.x,f.y), b=L.castBell(f.x,f.y), c=L.castBanner();
      const h=S.hero; for (let k=0;k<6;k++){ /* xp the way battles do */ h.xp+=0; }
      return { a,b,c, abil:Object.assign({},L.ACH.n.abil), types:Object.keys(L.ACH.n.types) }; });
    res.hero=await p.evaluate(()=>{ const L=__LK, S=L.S; const h=S.hero; const lv0=h.lvl;
      // gainXp is internal: damage dealt by the hero is what feeds it, so give him a lot of xp via a long melee
      const seen=[]; for (let k=0;k<5&&h.lvl<5;k++){ L.gainXp(400); seen.push(h.lvl); }
      return { lv0, seen, lvl:h.lvl, hero5:!!L.ACH.got.hero5 }; });
    res.boss=await p.evaluate(()=>{ const L=__LK, S=L.S; const w=S.foes.find((f)=>f.boss&&f.hp>0)||L.spawnFoe('warlord',1,0); L.hurt(w,1e9,'magic');
      const j=L.spawnFoe('jarl',1,0); L.hurt(j,1e9,'magic'); return Object.keys(L.ACH.got); });
    await p.waitForTimeout(200); await p.screenshot({ path:'/mnt/e/zoe/playwright-output/ach-toast-queue-hu.png' });
    // endless: waves 20, 30 and 40 started
    res.endless=await p.evaluate(()=>{ const L=__LK; L.setStars(10,1); L.openLevel(100); L.start(); const S=L.S; const out=[];
      while (L.WAVES.length<45) L.WAVES.push(L.WAVES[L.WAVES.length-1]); for (const n of [19,29,39]){ S.waveIdx=n; S.spawners=[]; S.nextT=-1; if (S.card) L.closeCard(); L.callWave(); if (S.card){ L.closeCard(); } out.push(S.waveIdx); }
      return { waves:out, got:['endless20','endless30','endless40'].filter((k)=>L.ACH.got[k]) }; });
    // a Hard challenge won (end(true) in hard mode), then the campaign and every star from progress
    res.hard=await p.evaluate(()=>{ const L=__LK; L.setStars(1,3); L.openLevel(1,'hard'); L.start(); L.end(true); return { mode:L.MODE, hard:!!L.ACH.got.hard }; });
    res.all=await p.evaluate(()=>{ const L=__LK; for (let i=1;i<=40;i++) L.PROG.stars[i]=3; L.achCheck(); return ['campaign','stars_all','stars60','region','jarl'].filter((k)=>L.ACH.got[k]); });
    res.count=await p.evaluate(()=>__LK.achCount()+'/'+__LK.ACHS.length);
    await p.evaluate(()=>__LK.showMap());
    await p.setViewportSize({ width:390, height:844 }); await p.waitForTimeout(300);
    await p.evaluate(()=>__LK.achGrant('towers100')); await p.waitForTimeout(400);
    await p.screenshot({ path:'/mnt/e/zoe/playwright-output/ach-toast-portrait-hu.png' });
    await p.waitForTimeout(20000);
    res.queueDrained=await p.evaluate(()=>document.getElementById('achToast').classList.contains('hidden'));
  } finally { await ctx.close(); }
  return { res, errors };
}
