// Heroes: pictures of the chooser, a battle, the ability and the walk, in an own headless Chrome. node tools/heroes-qa-look.js
// env: PW, OUT as in heroes-qa.js. Server: python3 -m http.server 8791 in the repo.
const { chromium }=require(process.env.PW||'/home/attila/marveen/node_modules/playwright-core');
const shots=async (br) => {
  const OUT=process.env.OUT||'/mnt/e/zoe/playwright-output/heroes-', BASE='http://127.0.0.1:8791/';
  const ctx=await br.newContext({ serviceWorkers:'block', deviceScaleFactor:1.5, viewport:{ width:1280, height:720 } });
  const p=await ctx.newPage(); const errors=[], res=[];
  p.on('console',(m)=>{ if (m.type()==='error') errors.push(m.text()); }); p.on('pageerror',(e)=>errors.push('PAGEERR '+e.message));
  try { for (const [hero,lang,id] of [['captain','hu',20],['archer','hu',20],['mage','hu',36]]){
    await p.goto(BASE+'?debug=1');
    await p.evaluate(([lg,hero])=>{ const st={}; for (let i=1;i<=44;i++) st[i]=3; const met=['goblin','wolf','ogre','bat','healer','merc','plague','rat','cultist','ram','warlord','shield','golem','sandling','wraith','jarl','revenant','nightking'];
      localStorage.setItem('ih_lang',lg); localStorage.setItem('ih_rot','0'); localStorage.setItem('ih_seen',JSON.stringify(met));
      localStorage.setItem('ih_prog',JSON.stringify({ v:3, stars:st, medals:{}, up:[], hero, abil:{ hero:1, hero_captain:1, hero_archer:1, hero_mage:1, rain:1, hail:1, banner:1, charge:1, bell:1, tw_oil:1, tw_palisade:1, tw_bell:1 }, met })); }, [lang,hero]);
    await p.reload(); await p.waitForTimeout(900);
    await p.evaluate((id)=>{ __LK.openLevel(id); }, id); await p.waitForTimeout(5500); await p.screenshot({ path:OUT+hero+'-chooser.png' }); await p.click('#ovBtn'); await p.waitForTimeout(300);
    const info=await p.evaluate(()=>{ const L=__LK, S=L.S; S.gold=9000; if (S.card) L.closeCard(); const sp=L.SPOTS.filter((s)=>!s.road); sp.slice(0,8).forEach((s,i)=>L.build(s,['archer','catapult','frost'][i%3]));
      const h=S.hero, P=L.PATHS[0], q=L.pointAlong(P,P.rem[0]*0.62); L.moveHero(q.x,q.y); h.x=h.rx; h.y=h.ry; h.moving=false;
      const types=['goblin','merc','ogre','bat','wolf','goblin','shield','golem']; types.forEach((ty,i)=>{ const f=L.spawnFoe(ty,6,0); const z=L.pointAlong(P,P.rem[0]*(0.62-0.045*i-0.075)); f.x=z.x; f.y=z.y; let k=0; while (k<P.length-2&&P.rem[k+1]>L.leftOf(Object.assign({},f,{seg:k}))) k++; for (let s=0;s<P.length-1;s++){ const a=P[s],b=P[s+1], d=Math.hypot(b.x-a.x,b.y-a.y), e=Math.hypot(f.x-a.x,f.y-a.y)+Math.hypot(f.x-b.x,f.y-b.y); if (e-d<0.5){ f.seg=s; break; } } });
      return { hero:h.key, x:h.x, y:h.y }; });
    await p.waitForTimeout(900); await p.screenshot({ path:OUT+hero+'-battle.png' });
    await p.evaluate(()=>{ const L=__LK, h=L.S.hero; const f=L.S.foes.find((f)=>Math.hypot(f.x-h.x,f.y-h.y)<200)||L.S.foes[0]; if (h.key==='captain') L.castBanner(); else L.castStorm(h.d.ab,f.x,f.y); });
    await p.waitForTimeout(450); await p.screenshot({ path:OUT+hero+'-ability.png' });
    await p.evaluate(()=>{ const L=__LK, P=L.PATHS[0], q=L.pointAlong(P,P.rem[0]*0.45); L.S.foes.length=0; L.moveHero(q.x,q.y); }); await p.waitForTimeout(350); await p.screenshot({ path:OUT+hero+'-walk.png' });
    info.abFull=await p.evaluate(()=>JSON.stringify(__LK.S.ab)); res.push(info); }
  } catch(e){ errors.push('THROW '+e.message); }
  await ctx.close(); return JSON.stringify({ res, errors });
}
chromium.launch({ executablePath:'/usr/bin/google-chrome', headless:true }).then(async(br)=>{ console.log(await shots(br)); await br.close(); });
