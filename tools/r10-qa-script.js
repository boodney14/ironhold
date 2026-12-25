// r10 browser QA (Playwright MCP, own context): world map, level intros 41/45, the revenant info card in battle, the
// Night King in battle on 45, the encyclopedia, at 1920x1080, 1280x720 and 390x844 in HU and EN. Server: python3 -m http.server PORT in the repo.
async (page) => {
  const OUT='/mnt/e/zoe/playwright-output/r10-', BASE='http://127.0.0.1:PORT/';
  const ctx=await page.context().browser().newContext({ serviceWorkers:'block' });
  const p=await ctx.newPage(); const errors=[];
  p.on('console',(m)=>{ if (m.type()==='error') errors.push(m.text()); }); p.on('pageerror',(e)=>errors.push('PAGEERR '+e.message));
  const res=[];
  const met=['goblin','wolf','ogre','bat','healer','merc','plague','rat','cultist','ram','warlord','shield','golem','sandling','wraith','jarl'];
  try { for (const lang of ['hu','en']) for (const [w,h] of [[1920,1080],[1280,720],[390,844]]){
    const tag=w+'x'+h+'-'+lang, row={ tag };
    await p.setViewportSize({ width:w, height:h });
    await p.goto(BASE+'?debug=1');
    await p.evaluate(([lg,met])=>{ localStorage.setItem('ih_lang',lg); localStorage.setItem('ih_rot','0');
      const st={}; for (let i=1;i<=44;i++) st[i]=3;
      localStorage.setItem('ih_prog',JSON.stringify({ v:3, stars:st, medals:{}, up:[], abil:{ hero:1, banner:1, charge:1, bell:1, tw_oil:1, tw_palisade:1, tw_bell:1 }, met }));
      localStorage.setItem('ih_seen',JSON.stringify(met)); }, [lang,met]);
    await p.reload(); await p.waitForTimeout(900);
    Object.assign(row, await p.evaluate(()=>{ const a=document.getElementById('mapArea').getBoundingClientRect();
      const nodes=[...document.querySelectorAll('.mnode')].map((b)=>b.getBoundingClientRect());
      let overlap=0; for (let i=0;i<nodes.length;i++) for (let j=i+1;j<nodes.length;j++){ const q=nodes[i],r=nodes[j]; if (q.left<r.right&&r.left<q.right&&q.top<r.bottom&&r.top<q.bottom) overlap++; }
      const regs=[...document.querySelectorAll('.map-reg')], g=regs.find((e)=>e.dataset.region==='barrow');
      const gr=g.getBoundingClientRect(), clipped=regs.filter((e)=>e.scrollWidth>e.clientWidth+1).map((e)=>e.dataset.region);
      // label over a node?
      const labelHits=regs.filter((e)=>{ const r=e.getBoundingClientRect(); return nodes.some((n)=>n.left<r.right&&r.left<n.right&&n.top<r.bottom&&r.top<n.bottom); }).map((e)=>e.dataset.region);
      return { nodes:nodes.length, overlap, barrow:g.textContent, clipped, labelHits, scroll:document.getElementById('mapArea').className };
    }));
    // scroll the map so the new region is on screen for the shot
    await p.evaluate(()=>{ const n=document.querySelector('.mnode[data-id="43"]'); n.scrollIntoView({ block:'center', inline:'center' }); });
    await p.waitForTimeout(250); await p.screenshot({ path:OUT+tag+'-map.png' });
    for (const id of [41,45]){
      await p.click('.mnode[data-id="'+id+'"]'); await p.waitForTimeout(400);
      row['intro'+id]=await p.evaluate(()=>{ const q=document.querySelector('#overlay .panel').getBoundingClientRect();
        return { fits:q.top>=0&&q.bottom<=innerHeight&&q.left>=0&&q.right<=innerWidth, name:document.getElementById('ovTitle').textContent }; });
      if (id===45||w===390) await p.screenshot({ path:OUT+tag+'-intro'+id+'.png' });
      await p.evaluate(()=>{ __LK.showMap(); }); await p.waitForTimeout(300);
    }
    // L41 for real: start, build towers, call waves until the revenant card shows (wave 3)
    await p.click('.mnode[data-id="41"]'); await p.waitForTimeout(300); await p.click('#ovBtn'); await p.waitForTimeout(200);
    await p.evaluate(()=>{ const L=__LK; L.S.gold=2000; const sp=L.SPOTS.filter((s)=>!s.road);
      ['archer','oil','frost','catapult','bell'].forEach((ty,i)=>L.build(sp[i],ty)); });
    for (let k=0;k<3000;k++){ const st=await p.evaluate(()=>{ const L=__LK; if (!L.S.card&&L.S.waveIdx<3&&L.S.nextT!==0){ if (L.S.waveIdx===0||L.S.nextT>0) L.callWave(); }
        for (let i=0;i<30&&!L.S.card;i++) L.update(1/60); L.render(); return { card:L.S.card, w:L.S.waveIdx }; });
      if (st.card==='revenant'||st.w>3) { row.card=st.card; break; } }
    await p.waitForTimeout(300);
    row.cardFits=await p.evaluate(()=>{ const c=document.getElementById('card'); if (c.classList.contains('hidden')) return 'hidden'; const r=c.querySelector('*').getBoundingClientRect();
      return { fits:r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth, name:document.getElementById('cardName').textContent, tags:document.getElementById('cardTags').textContent }; });
    await p.screenshot({ path:OUT+tag+'-card.png' });
    await p.click('#cardBtn'); await p.waitForTimeout(150);
    // a few seconds of battle: revenants fall and rise (or are laid to rest by the bell)
    await p.evaluate(()=>{ const L=__LK; for (let i=0;i<600;i++) L.update(1/60); L.render(); });
    if (w!==390||lang==='en') await p.screenshot({ path:OUT+tag+'-battle41.png' });
    // L45: the Night King on the road with his aura, the grave-green boss bar and a raised revenant pair
    await p.evaluate(()=>{ __LK.showMap(); }); await p.waitForTimeout(300);
    await p.click('.mnode[data-id="45"]'); await p.waitForTimeout(300); await p.click('#ovBtn'); await p.waitForTimeout(200);
    row.boss=await p.evaluate(()=>{ const L=__LK; L.S.gold=2000; const sp=L.SPOTS.filter((s)=>!s.road); ['archer','bell','frost','catapult'].forEach((ty,i)=>L.build(sp[i],ty));
      const ls=JSON.parse(localStorage.getItem('ih_seen')||'[]'); ls.push('nightking','revenant'); localStorage.setItem('ih_seen',JSON.stringify(ls));
      L.S.running=true; const n=L.spawnFoe('nightking',2,0); for (let i=0;i<60*7;i++) L.update(1/60); L.render();
      return { boss:!!L.S.boss, type:L.S.boss&&L.S.boss.type, revs:L.S.foes.filter((f)=>f.type==='revenant').length, card:L.S.card }; });
    if (w!==390||lang==='en') await p.screenshot({ path:OUT+tag+'-battle45.png' });
    // encyclopedia: the revenant entry (and the Night King present)
    await p.evaluate(()=>{ __LK.showMap(); }); await p.waitForTimeout(300);
    await p.click('#codexBtn'); await p.waitForTimeout(400);
    row.codex=await p.evaluate((lg)=>{ const arts=[...document.querySelectorAll('#codexBody .cx-card')], name=lg==='hu'?'Visszajáró':'Revenant';
      const a=arts.find((x)=>x.querySelector('h3').textContent===name); if (!a) return 'missing';
      a.scrollIntoView({ block:'center' }); const r=a.getBoundingClientRect();
      return { fits:r.left>=0&&r.right<=innerWidth+1, chips:[...a.querySelectorAll('.cx-chip, li, span')].map((x)=>x.textContent).join('|').slice(0,200), king:arts.some((x)=>x.querySelector('h3').textContent===(lg==='hu'?'Éjkirály':'Night King')) }; }, lang);
    await p.waitForTimeout(200); await p.screenshot({ path:OUT+tag+'-codex.png' });
    res.push(row); } }
  finally { await ctx.close(); }
  return { res, errors };
}
