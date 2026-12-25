// achievements browser QA (Playwright MCP, own context, service workers blocked). Server: python3 -m http.server 8765 in the repo.
// 1) an old save (no ih_ach) gets its derivable achievements on first load, with one summary toast;
// 2) a fresh player wins level 1 for real (fast-forwarded update loop) and level 3 with the abilities and a level-4 tower;
// 3) the achievements screen and the world map header at 1920x1080, 1280x720 and 390x844, HU and EN.
async (page) => {
  const OUT='/mnt/e/zoe/playwright-output/ach-', BASE='http://127.0.0.1:8765/';
  const ctx=await page.context().browser().newContext({ serviceWorkers:'block' });
  const p=await ctx.newPage(); const errors=[]; const res={};
  p.on('console',(m)=>{ if (m.type()==='error') errors.push(m.text()); }); p.on('pageerror',(e)=>errors.push('PAGEERR '+e.message));
  const met=['goblin','wolf','ogre','bat','healer','merc','plague','rat','cultist','ram','warlord','shield','golem','sandling','wraith','jarl'];
  const oldSave=(lang)=>{ const st={}; for (let i=1;i<=39;i++) st[i]=i<=12?3:2; const md={ 4:{ hard:1 }, 8:{ one:1, siege:1 } };
    return { lang, prog:JSON.stringify({ v:3, stars:st, medals:md, up:['a1','a2','a3','a4','a5'], abil:{ hero:1, banner:1, charge:1, bell:1, tw_oil:1, tw_palisade:1, tw_bell:1 }, met }) }; };
  try {
    // ---- 1) old save, first load ----
    await p.setViewportSize({ width:1280, height:720 });
    await p.goto(BASE+'?debug=1');
    await p.evaluate((o)=>{ localStorage.clear(); localStorage.setItem('ih_lang',o.lang); localStorage.setItem('ih_rot','0');
      localStorage.setItem('ih_prog',o.prog); localStorage.setItem('ih_endless',JSON.stringify({ best:24 })); localStorage.setItem('ih_seen',JSON.stringify(['ogre','bat'])); }, oldSave('hu'));
    await p.reload(); await p.waitForTimeout(700);
    await p.screenshot({ path:OUT+'boot-toast-hu.png' });
    res.boot=await p.evaluate(()=>({ got:Object.keys(__LK.ACH.got), toast:document.getElementById('achToast').textContent,
      progKept:JSON.parse(localStorage.getItem('ih_prog')).stars[12]===3, saved:!!localStorage.getItem('ih_ach') }));
    // a second load must not grant or toast again
    await p.reload(); await p.waitForTimeout(500);
    res.reload=await p.evaluate(()=>({ n:Object.keys(__LK.ACH.got).length, toastHidden:document.getElementById('achToast').classList.contains('hidden') }));

    // ---- 2) fresh player plays ----
    await p.evaluate(()=>{ localStorage.clear(); localStorage.setItem('ih_lang','en'); localStorage.setItem('ih_rot','0'); });
    await p.reload(); await p.waitForTimeout(500);
    res.fresh=await p.evaluate(()=>Object.keys(__LK.ACH.got).length);
    const play=async (id, extra)=>p.evaluate(([id,extra])=>{ const L=__LK; L.openLevel(id); L.start(); const S=L.S;
      // every intro card is closed as it comes; towers on every plot that fits, archers first, frost and catapults after
      S.gold+=5000; const types=extra?['archer','catapult','frost','oil','bell','archer','catapult','frost','archer','catapult','frost','archer']:['archer','catapult','frost'];
      let i=0; for (const sp of L.SPOTS){ if (sp.road) continue; L.build(sp,types[i++%types.length]); }
      if (extra){ const pal=L.SPOTS.find((sp)=>sp.road); if (pal) L.build(pal,'palisade');
        const tw=S.towers.find((t)=>t.type==='archer'); L.upgrade(tw); L.upgrade(tw); L.specialise(tw,'a'); }
      let guard=0, cast=false;
      while (!S.over&&guard++<200000){ if (S.card) L.closeCard(); if (L.callWave) L.callWave();
        if (extra&&!cast&&S.foes.some((f)=>f.hp>0&&!f.gone&&f.x>200)){ const f=S.foes.find((f)=>f.hp>0&&!f.gone&&f.x>200);
          const a=L.castCharge(f.x,f.y), b=L.castBell(f.x,f.y), c=L.castBanner(); cast=a&&b&&c; }
        L.update(1/60); }
      return { over:S.over, won:S.won, life:S.life, leaked:!!S.leaked, got:Object.keys(L.ACH.got), towers:L.ACH.n.towers }; },[id,extra]);
    res.l1=await play(1,false);
    await p.waitForTimeout(300); await p.screenshot({ path:OUT+'toast-win-en.png' });
    await p.evaluate(()=>{ __LK.setStars(1,3); __LK.setStars(2,3); });
    res.l3=await play(3,true);
    await p.waitForTimeout(400); await p.screenshot({ path:OUT+'toast-l3-en.png' });
    await p.evaluate(()=>__LK.showMap()); await p.waitForTimeout(9000);

    // ---- 3) screen and map header at three sizes, HU and EN (old save + the fresh counters) ----
    for (const lang of ['hu','en']) for (const [w,h] of [[1920,1080],[1280,720],[390,844]]){
      const tag=w+'x'+h+'-'+lang; await p.setViewportSize({ width:w, height:h });
      await p.evaluate(()=>{ localStorage.setItem('ih_rot','0'); });
      await p.evaluate((l)=>{ __LK.setLang(l); __LK.applyLang(); }, lang); await p.waitForTimeout(300);
      const head=await p.evaluate(()=>{ const hd=document.getElementById('mapHead'), r=hd.getBoundingClientRect();
        const kids=[...hd.children].filter((e)=>e.offsetWidth).map((e)=>{ const q=e.getBoundingClientRect(); return { id:e.id||e.className, l:Math.round(q.left), r:Math.round(q.right), w:Math.round(q.width) }; });
        let ov=0; for (let i=0;i<kids.length;i++) for (let j=i+1;j<kids.length;j++) if (kids[i].l<kids[j].r&&kids[j].l<kids[i].r&&kids[i].w&&kids[j].w) ov++;
        return { fits:hd.scrollWidth<=hd.clientWidth+1&&kids.every((k)=>k.r<=r.right+1), overlap:ov }; });
      await p.screenshot({ path:OUT+'map-'+tag+'.png' });
      await p.click('#achBtn'); await p.waitForTimeout(300);
      const scr=await p.evaluate(()=>{ const b=document.getElementById('achBody'), cards=[...b.querySelectorAll('.ach-card')];
        const clipped=cards.filter((c)=>c.scrollWidth>c.clientWidth+1).length, head=document.querySelector('#ach .scr-head');
        return { cards:cards.length, on:b.querySelectorAll('.ach-card.on').length, clipped, headFits:head.scrollWidth<=head.clientWidth+1,
          title:document.getElementById('achTitle').textContent, pts:document.getElementById('achPts').textContent,
          hscroll:document.querySelector('#ach .scr-body').scrollWidth>document.querySelector('#ach .scr-body').clientWidth+1 }; });
      await p.screenshot({ path:OUT+'screen-'+tag+'.png' });
      res[tag]={ head, scr };
      await p.click('#achBack'); await p.waitForTimeout(700);
    }
  } finally { await ctx.close(); }
  return { res, errors };
}
