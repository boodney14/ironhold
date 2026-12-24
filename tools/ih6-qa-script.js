async (page) => {
  const OUT='/mnt/e/zoe/playwright-output/';
  const sizes=[[390,844],[360,640],[844,390],[640,360],[1280,720]];
  const errors=[]; page.on('console',(m)=>{ if (m.type()==='error') errors.push(m.text()); }); page.on('pageerror',(e)=>errors.push('PAGEERR '+e.message));
  const res=[];
  for (const lang of ['hu','en']) for (const [w,h] of sizes){
    const tag='ih6-'+w+'x'+h+'-'+lang;
    await page.setViewportSize({ width:w, height:h });
    await page.goto('http://127.0.0.1:8736/');
    await page.evaluate((lg)=>{ localStorage.setItem('ih_lang',lg); localStorage.setItem('ih_rot','0'); localStorage.setItem('ih_seen','["wolf","ogre","bat","healer"]');
      const st={}; for (let i=1;i<=11;i++) st[i]=(i%3)+1; localStorage.setItem('ih_prog',JSON.stringify({stars:st})); }, lang);
    await page.reload(); await page.waitForTimeout(700);
    const map=await page.evaluate(()=>{ const a=document.getElementById('mapArea').getBoundingClientRect();
      const nodes=[...document.querySelectorAll('.mnode')].map((b)=>b.getBoundingClientRect());
      const out=nodes.filter((r)=>r.left<a.left-1||r.right>a.right+1||r.top<a.top-1||r.bottom>a.bottom+1).length;
      let overlap=0; for (let i=0;i<nodes.length;i++) for (let j=i+1;j<nodes.length;j++){ const p=nodes[i],q=nodes[j]; if (p.left<q.right&&q.left<p.right&&p.top<q.bottom&&q.top<p.bottom) overlap++; }
      return { out, overlap, minNode:Math.round(Math.min(...nodes.map((r)=>r.width))), docScroll:document.documentElement.scrollWidth>innerWidth||document.documentElement.scrollHeight>innerHeight,
        title:document.getElementById('mapTitle').textContent, reg:document.querySelector('.map-reg').textContent }; });
    await page.screenshot({ path:OUT+tag+'-map.png' });
    // tap a level node for real, the intro panel must fit
    await page.click('.mnode[data-id="11"]'); await page.waitForTimeout(300);
    const intro=await page.evaluate(()=>{ const p=document.querySelector('#overlay .panel').getBoundingClientRect(); return { fits:p.top>=0&&p.bottom<=innerHeight&&p.left>=0&&p.right<=innerWidth, kicker:document.getElementById('ovKicker').textContent, name:document.getElementById('ovTitle').textContent }; });
    if (w===1280 || (w===390&&lang==='hu') || (w===640&&lang==='en')) await page.screenshot({ path:OUT+tag+'-intro11.png' });
    await page.click('#ovBtn'); await page.waitForTimeout(200);
    // real taps on 3 plots, slightly off centre
    const pts=await page.evaluate(()=>{ const r=document.getElementById('c').getBoundingClientRect(); const k=r.width/1024;
      return __LK.SPOTS.slice(0,3).map((s)=>[r.left+s.x*k+18*k, r.top+s.y*k+12*k, Math.round(64*k)]); });
    for (const [x,y] of pts){ await page.mouse.click(x,y); await page.waitForTimeout(80); }
    const built=await page.evaluate(()=>__LK.S.towers.length);
    await page.mouse.click(pts[0][0],pts[0][1]); await page.waitForTimeout(150);
    const menu=await page.evaluate(()=>!document.getElementById('towerMenu').classList.contains('hidden'));
    const hud=await page.evaluate(()=>{ const hd=document.getElementById('hud'), bb=document.getElementById('buildbar'); return { hudOverflow:hd.scrollWidth>hd.clientWidth+1, buildOverflow:bb.scrollHeight>bb.clientHeight+1, docScroll:document.documentElement.scrollWidth>innerWidth||document.documentElement.scrollHeight>innerHeight }; });
    const sizes44=await page.evaluate(()=>['#waveBtn','#mapBtn','#soundBtn','#tmUp','#tmSell'].map((q)=>{ const e=document.querySelector(q); const r=e.getBoundingClientRect(); return q+':'+Math.round(r.height); }).join(' '));
    // in-game language switch (buildbar button, or the compact HUD toggle on short landscape)
    const lsel=await page.evaluate(()=>getComputedStyle(document.getElementById('gameLang')).display==='none'?'#hudLang':'#gameLang');
    const before=await page.evaluate(()=>document.getElementById('hint').textContent+' | '+document.getElementById('waveLbl').textContent);
    await page.click(lsel); await page.waitForTimeout(150);
    const after=await page.evaluate(()=>document.getElementById('hint').textContent+' | '+document.getElementById('waveLbl').textContent+' | '+document.querySelector('.tower-pick .t-name').textContent);
    await page.click(lsel); await page.waitForTimeout(100);
    // render the milestone levels mid-battle
    const lvShots=(w===1280&&lang==='hu')?[1,6,11,16,20]:(w===1280?[6]:(lang==='hu'?[16]:[20]));
    for (const id of lvShots){
      await page.evaluate((id)=>{ const L=__LK; for (let k=1;k<id;k++) if (!L.PROG.stars[k]) L.PROG.stars[k]=1; L.openLevel(id); L.start(); L.S.gold=600;
        const order=['archer','frost','catapult','archer','archer','catapult','frost']; L.SPOTS.slice(0,7).forEach((s,i)=>{ const tw=L.build(s,order[i]); if (tw&&i<3) { L.upgrade(tw); } });
        L.callWave(); const until=Math.min(L.WAVES.length,id===6||id===16?(L.LV.opens[1]||2)+1:3);
        for (let i=0;i<60*400&&L.S.waveIdx<until&&!L.S.over;i++){ if (L.S.card) L.closeCard(); L.update(1/60); }
        for (let i=0;i<60*6;i++){ L.update(1/60); } }, id);
      await page.waitForTimeout(400); await page.screenshot({ path:OUT+tag+'-level'+id+'.png' }); }
    // back to the map via the HUD button (two taps while a battle runs)
    const inBattle=await page.evaluate(()=>__LK.S.running&&!__LK.S.over&&__LK.S.waveIdx>0);
    if (!inBattle) await page.evaluate(()=>{ __LK.openLevel(__LK.LV.id); __LK.start(); __LK.callWave(); });
    await page.click('#mapBtn'); await page.waitForTimeout(150);
    const armed=await page.evaluate(()=>document.getElementById('map').classList.contains('hidden')&&document.getElementById('hint').textContent);
    if (armed) { await page.click('#mapBtn'); await page.waitForTimeout(200); }
    const back=await page.evaluate(()=>!document.getElementById('map').classList.contains('hidden'));
    // language switch on the map updates region names and title
    await page.click('#mapLang'); await page.waitForTimeout(150);
    const switched=await page.evaluate(()=>document.querySelector('.map-reg').textContent+' | '+document.querySelector('.mnode[data-id="2"]').getAttribute('aria-label'));
    await page.click('#mapLang');
    res.push({ tag, map, intro, built, menu, hud, lsel, before, after, sizes44, armed, back, switched });
  }
  return JSON.stringify({ res, errors }, null, 1);
}
