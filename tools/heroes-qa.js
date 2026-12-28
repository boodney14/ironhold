// Heroes + voices QA in an own headless Chrome (not the shared browser MCP).
// node tools/heroes-qa.js [layout,play,audio,offline]   env: PW = path of playwright-core, BASE = server of the repo, OUT = screenshot prefix
const { chromium }=require(process.env.PW||'/home/attila/marveen/node_modules/playwright-core');
const BASE=process.env.BASE||'http://127.0.0.1:8791/', OUT=process.env.OUT||'/mnt/e/zoe/playwright-output/heroes-';
const parts=(process.argv[2]||'layout,play,audio,offline').split(','); let bad=0;
const ok=(c,name,x)=>{ if (!c) bad++; console.log((c?'  ok   ':'  FAIL ')+name+(x!==undefined?'  '+(typeof x==='string'?x:JSON.stringify(x)):'')); };
const MET=['goblin','wolf','ogre','bat','healer','merc','plague','rat','cultist','ram','warlord','shield','golem','sandling','wraith','jarl','revenant','nightking'];
const SEEN={ hero:1, hero_captain:1, hero_archer:1, hero_mage:1, rain:1, hail:1, banner:1, charge:1, bell:1, tw_oil:1, tw_palisade:1, tw_bell:1 };
const wait=(ms)=>new Promise((r)=>setTimeout(r,ms));
(async()=>{
  const br=await chromium.launch({ executablePath:'/usr/bin/google-chrome', headless:true, args:['--autoplay-policy=user-gesture-required'] });
  async function page(size,opt){ const ctx=await br.newContext(Object.assign({ serviceWorkers:'block', viewport:{ width:size[0], height:size[1] } },opt||{})); const p=await ctx.newPage(); p.errors=[];
    p.on('console',(m)=>{ if (m.type()==='error') p.errors.push(m.text()); }); p.on('pageerror',(e)=>p.errors.push('PAGEERR '+e.message)); return p; }
  async function load(p,lang,prog,ls){ await p.goto(BASE+'?debug=1'); await p.evaluate(([lang,prog,met,ls])=>{ localStorage.clear(); localStorage.setItem('ih_lang',lang); localStorage.setItem('ih_rot','0');
      localStorage.setItem('ih_seen',JSON.stringify(met)); if (prog) localStorage.setItem('ih_prog',JSON.stringify(prog)); for (const k in ls||{}) localStorage.setItem(k,ls[k]); },[lang,prog,prog?MET:[],ls]);
    await p.reload(); await p.waitForFunction(()=>window.__LK&&document.readyState==='complete'); await wait(400); }
  const prog=(o)=>{ const st={}; for (let i=1;i<=44;i++) st[i]=3; return Object.assign({ v:3, stars:st, medals:{}, up:[], abil:SEEN, met:MET },o); };
  // tap a board point with the mouse
  const tap=async(p,x,y)=>{ const q=await p.evaluate(([x,y])=>{ const r=document.getElementById('c').getBoundingClientRect(); return [r.left+x*r.width/1024,r.top+y*r.height/576]; },[x,y]); await p.mouse.click(q[0],q[1]); };

  if (parts.includes('layout')){ console.log('LAYOUT');
    for (const lang of ['hu','en']) for (const size of [[1920,1080],[1280,720],[1024,768],[844,390],[640,360],[390,844],[360,640]]){ const p=await page(size,size[0]<900?{ hasTouch:true, isMobile:true, deviceScaleFactor:2 }:{});
      await load(p,lang,prog({ hero:'archer' })); const tag=size.join('x')+'-'+lang;
      for (const hero of ['archer','mage','captain']){ await p.evaluate(()=>__LK.openLevel(20)); await wait(500); await p.click('.hero-pick[data-hero='+hero+']'); await wait(120);
        const r=await p.evaluate(()=>{ const pn=document.getElementById('ovPanel'), R=pn.getBoundingClientRect(), pk=[...document.querySelectorAll('.hero-pick')];
          const b=document.getElementById('ovBtn').getBoundingClientRect();
          return { picks:pk.map((e)=>{ const q=e.getBoundingClientRect(); return Math.round(q.width)+'x'+Math.round(q.height); }).join(' '), min:Math.min(...pk.map((e)=>Math.min(e.getBoundingClientRect().width,e.getBoundingClientRect().height))),
            clip:pk.filter((e)=>{ const s=e.querySelector('span'); const fs=parseFloat(getComputedStyle(s).fontSize); return (!/ /.test(s.textContent)&&s.getBoundingClientRect().height>fs*1.7)||s.scrollWidth>s.clientWidth+1||s.getBoundingClientRect().right>e.getBoundingClientRect().right+1; }).length,
            imgs:pk.every((e)=>e.querySelector('img').naturalWidth>0), out:R.left<-1||R.right>innerWidth+1||R.top<-1||R.bottom>innerHeight+1, scroll:pn.scrollHeight-pn.clientHeight, hscroll:pn.scrollWidth-pn.clientWidth,
            btn:b.top>=0&&b.bottom<=innerHeight, sel:document.querySelector('.hero-pick.sel').dataset.hero, key:__LK.heroKey(), on:__LK.S.hero.key }; });
        ok(r.min>=44&&!r.clip&&r.imgs&&!r.out&&r.hscroll<=0&&r.sel===hero&&r.key===hero&&r.on===hero,tag+' '+hero,'picks '+r.picks+' scroll '+r.scroll+' startBtnVisible '+r.btn);
        if (hero==='archer'||size[0]===360) await p.screenshot({ path:OUT+'pick-'+tag+(hero==='archer'?'':'-'+hero)+'.png' });
        if (hero==='mage'){ await p.click('#ovBtn'); await wait(300); const a=await p.evaluate(()=>{ const v=(id)=>{ const e=document.getElementById(id), r=e.getBoundingClientRect(); return !e.classList.contains('hidden')&&r.width>0?Math.round(r.width)+'x'+Math.round(r.height)+(r.right<=innerWidth+1&&r.bottom<=innerHeight+1?'':' OUT'):''; }; return { banner:v('abBanner'), rain:v('abRain'), hail:v('abHail') }; });
          ok(!a.banner&&!a.rain&&a.hail&&!/OUT/.test(a.hail),tag+' only the hail button',a.hail); await p.evaluate(()=>{ __LK.showMap(); }); } }
      await p.evaluate(()=>__LK.openScreen('codex')); await wait(250); const cx=await p.evaluate(()=>{ const b=document.querySelector('#codex .scr-body'), t=b.textContent; const wide=[...b.querySelectorAll('*')].filter((e)=>e.scrollWidth>e.clientWidth+2&&getComputedStyle(e).overflowX!=='visible').length; return { wide, h:b.scrollWidth-b.clientWidth, names:['Boróka','Boroka'].some((n)=>t.includes(n))&&/Ambrus/.test(t)&&/Szil/.test(t) }; });
      ok(cx.names&&cx.h<=0&&!cx.wide,tag+' encyclopedia',cx); if (size[0]===1280||size[0]===360){ await p.evaluate(()=>{ const e=[...document.querySelectorAll('#codex *')].find((e)=>e.children.length===0&&/Bor[oó]ka/.test(e.textContent)); if (e) e.scrollIntoView({ block:'center' }); }); await wait(150); await p.screenshot({ path:OUT+'codex-'+tag+'.png' }); }
      ok(!p.errors.length,tag+' console',p.errors); await p.context().close(); } }

  if (parts.includes('play')){ console.log('PLAY');
    for (const lang of ['hu','en']){ const p=await page([1280,720]);
      // a new player: no hero and no chooser on levels 1-2, the captain from level 3
      await load(p,lang,null); await p.evaluate(()=>__LK.openLevel(1)); await wait(400);
      ok(await p.evaluate(()=>!__LK.S.hero&&document.getElementById('ovHero').classList.contains('hidden')),lang+' level 1: no hero, no chooser');
      await load(p,lang,{ v:3, stars:{ 1:3, 2:3 }, medals:{}, up:[], abil:{}, met:['goblin','wolf'] }); await p.evaluate(()=>__LK.openLevel(3)); await wait(400);
      ok(await p.evaluate(()=>__LK.S.hero.key==='captain'&&!document.getElementById('ovHero').classList.contains('hidden')&&document.querySelector('.hero-pick.sel').dataset.hero==='captain'),lang+' level 3, fresh: chooser, captain by default');
      // an old save (v3 before the heroes, and a v2 one)
      for (const [nm,o] of [['old v3 save',{ abil:{ hero:1, banner:1, charge:1, bell:1, tw_oil:1, tw_palisade:1, tw_bell:1 } }],['old v2 save',{ v:2, abil:{ hero:1 } }],['bad hero value',{ hero:'dragon' }]]){
        await load(p,lang,prog(o)); await p.evaluate(()=>__LK.openLevel(10)); await wait(400); await p.click('#ovBtn'); await wait(300);
        const r=await p.evaluate(()=>({ h:__LK.S.hero.key, card:__LK.S.card, stars:Object.keys(__LK.PROG.stars).length, run:__LK.S.running })); ok(r.h==='captain'&&r.stars===44&&r.run&&(nm!=='old v3 save'||!r.card),lang+' '+nm,r); }
      // first choice of the archer in an old save: her card comes, then battle
      await load(p,lang,prog({ abil:{ hero:1, banner:1, charge:1, bell:1, tw_oil:1, tw_palisade:1, tw_bell:1 } })); await p.evaluate(()=>__LK.openLevel(10)); await wait(400); await p.click('.hero-pick[data-hero=archer]'); await p.click('#ovBtn'); await wait(300);
      let c=await p.evaluate(()=>({ card:__LK.S.card, name:document.getElementById('cardName').textContent, text:document.getElementById('cardText').textContent.length })); ok(c.card==='hero'&&/Bor[oó]ka/.test(c.name)&&c.text>50,lang+' the archer\'s first card',c); await p.screenshot({ path:OUT+'card-archer-'+lang+'.png' });
      for (let i=0;i<4&&await p.evaluate(()=>!!__LK.S.card);i++){ await p.click('#cardBtn'); await wait(200); }
      ok(await p.evaluate(()=>!__LK.S.card),lang+' cards closed');
      await p.reload(); await wait(700); ok(await p.evaluate(()=>__LK.heroKey()==='archer'),lang+' reload keeps the choice');
      for (const hero of ['captain','archer','mage']){ await load(p,lang,prog({ hero })); await p.evaluate(()=>__LK.openLevel(14)); await wait(400); await p.click('#ovBtn'); await wait(300); const T=lang+' '+hero+' ';
        // move with two real taps: the hero, then the road
        const q=await p.evaluate(()=>{ const L=__LK, h=L.S.hero, P=L.PATHS[0], z=L.pointAlong(P,P.rem[0]-6*64); return { x:h.x, y:h.y-12, tx:z.x, ty:z.y }; });
        await tap(p,q.x,q.y); await wait(80); ok(await p.evaluate(()=>__LK.S.aim==='hero'),T+'tap selects'); await tap(p,q.tx,q.ty); await wait(120);
        ok(await p.evaluate(()=>__LK.S.aim===null&&__LK.S.hero.moving),T+'tap on the road sends him');
        const m=await p.evaluate(()=>{ const L=__LK; for (let i=0;i<900&&L.S.hero.moving;i++) L.update(1/60); const h=L.S.hero; return Math.hypot(h.x-h.rx,h.y-h.ry); }); ok(m<2,T+'arrives',m.toFixed(1));
        // a flyer, then a ground foe
        const f=await p.evaluate(()=>{ const L=__LK, h=L.S.hero, out={}; const put=(ty,dx)=>{ const f=L.spawnFoe(ty,8,0); f.speed=0.01; f.x=h.x+dx; f.y=h.y; return f; };
          const b=put('bat',60), hp=b.hp; for (let i=0;i<240;i++) L.update(1/60); out.fly=hp-b.hp; b.gone=true; L.S.foes.length=0;
          const g=put('goblin',20), gp=g.hp; for (let i=0;i<240;i++) L.update(1/60); out.ground=gp-g.hp; out.held=g.heldBy===h; out.hurt=h.maxHp-h.hp; g.gone=true; L.S.foes.length=0; return out; });
        ok((hero==='captain')===(f.fly===0)&&f.ground>0&&f.held&&f.hurt>0,T+'flyer / ground foe / held / hurt',f);
        // the ability through its button (and a tap on the board)
        const id={ captain:'abBanner', archer:'abRain', mage:'abHail' }[hero], ab={ captain:'banner', archer:'rain', mage:'hail' }[hero];
        const pre=await p.evaluate(()=>{ const L=__LK, h=L.S.hero; L.S.ab.rain.cd=L.S.ab.hail.cd=L.S.ab.banner.cd=0; const a=L.spawnFoe('merc',8,0), b=L.spawnFoe('bat',8,0); for (const f of [a,b]){ f.speed=0.01; f.x=h.x-150; f.y=h.y; } return { hp:[a.hp,b.hp], x:a.x, y:a.y }; });
        await wait(250); await p.click('#'+id); await wait(100);
        if (hero!=='captain'){ ok(await p.evaluate((ab)=>__LK.S.aim===ab,ab),T+'aiming',await p.evaluate(()=>document.getElementById('aimTxt').textContent)); await tap(p,pre.x,pre.y); await wait(100); }
        const po=await p.evaluate((ab)=>{ const L=__LK; const hero=L.S.hero; const cd=L.S.ab[ab].cd; for (let i=0;i<260;i++) L.update(1/60); return { cd, hp:L.S.foes.slice(-2).map((f)=>Math.round(f.hp)), storms:L.S.storms.length }; },ab);
        ok(po.cd>20&&po.storms===0&&(hero==='captain'||(po.hp[0]<pre.hp[0]&&po.hp[1]<pre.hp[1])),T+'ability',{ before:pre.hp, after:po.hp, cd:po.cd });
        // level up, death, respawn
        const d=await p.evaluate(()=>{ const L=__LK, h=L.S.hero; L.S.foes.length=0; const o={}; o.hp1=h.maxHp; o.d1=h.dmg; L.gainXp(3000); o.lvl=h.lvl; o.hp5=h.maxHp; o.d5=h.dmg;
          const g=L.spawnFoe('ogre',50,0); g.atk=4000; g.speed=0.01; g.x=h.x+15; g.y=h.y; for (let i=0;i<600&&h.deadT<=0;i++) L.update(1/60); o.dead=h.deadT; L.S.foes.length=0; o.castDead=L.castStorm('rain',300,300)||L.castStorm('hail',300,300)||L.castBanner(); for (let i=0;i<60*14;i++) L.update(1/60); o.still=h.deadT>0; for (let i=0;i<150;i++) L.update(1/60); o.back=h.deadT===0&&h.hp===h.maxHp; o.lvl2=h.lvl; return o; });
        ok(d.lvl===5&&d.hp5>d.hp1&&d.d5>d.d1&&d.dead>14&&!d.castDead&&d.still&&d.back,T+'level 5, death, respawn after 15 s',d);
        ok(!p.errors.length,T+'console',p.errors); }
      // endless and a challenge mode; the choice is on their panel too
      await load(p,lang,prog({ hero:'mage' })); const eid=await p.evaluate(()=>{ const e=document.getElementById('endlessBtn'); e.click(); return !!e; }); await wait(700);
      ok(await p.evaluate(()=>!!__LK.LV.endless&&__LK.S.hero.key==='mage'&&!document.getElementById('ovHero').classList.contains('hidden')),lang+' endless: chooser, mage'); await p.click('.hero-pick[data-hero=archer]'); await p.click('#ovBtn');
      const e=await p.evaluate(()=>{ const L=__LK; for (let k=0;k<60*220&&!L.S.over;k++){ if (L.S.card) L.closeCard(); if (k%600===0) L.callWave(); if (k%240===0&&L.abReady('rain')&&L.S.foes[0]) L.castStorm('rain',L.S.foes[0].x,L.S.foes[0].y); L.update(1/60); } return { wave:L.S.waveIdx, over:L.S.over, hero:L.S.hero.key }; }); ok(e.hero==='archer'&&e.wave>3,lang+' endless battle',e);
      await p.evaluate(()=>{ __LK.openLevel(20,'hard'); }); await wait(500); ok(await p.evaluate(()=>__LK.MODE==='hard'&&!document.getElementById('ovHero').classList.contains('hidden')),lang+' hard mode: chooser');
      ok(!p.errors.length,lang+' console',p.errors); await p.context().close(); } }

  if (parts.includes('audio')){ console.log('AUDIO');
    for (const lang of ['hu','en']){ const p=await page([1280,720]); const got=[]; p.on('request',(r)=>{ if (/\/sfx\//.test(r.url())) got.push(r.url().replace(/.*\/sfx\//,'')); });
      await load(p,lang,prog({ hero:'mage' })); ok(got.length===0&&await p.evaluate(()=>!__LK.actx||__LK.actx.state!=='running'),lang+' nothing is fetched or played before a tap',got.length);
      await p.evaluate(()=>__LK.openLevel(45)); await wait(500); await p.click('.hero-pick[data-hero=archer]'); await wait(1300);
      let r=await p.evaluate(()=>({ log:__LK.voLog.slice(), cur:__LK.voCur&&__LK.voCur.who, st:__LK.actx.state })); ok(/^archer_start_/.test(r.log[0]||''),lang+' choosing speaks',r);
      await p.click('#ovBtn'); await wait(2500); ok(await p.evaluate(()=>__LK.voLog.length===1),lang+' the start line is not said twice in 8 s');
      const files=[...new Set(got)]; ok(files.every((f)=>f.startsWith(lang+'/')||f.startsWith('fx/')||f.startsWith('music/')),lang+' only this language is fetched',files.length+' files');
      const dec=await p.evaluate(()=>{ const v=Object.entries(__LK.clips); return { n:v.length, ready:v.filter(([u,c])=>c.buf).length, bad:v.filter(([u,c])=>c.bad).map(([u])=>u) }; }); ok(dec.ready===dec.n&&dec.n>25,lang+' all clips of this battle decoded',dec);
      // the boss cuts in; a lower rank does not
      r=await p.evaluate(async()=>{ const L=__LK, w=(ms)=>new Promise((r)=>setTimeout(r,ms)), o={}; if (L.S.card) L.closeCard(); L.S.ab.rain.cd=0; await w(300); L.castStorm('rain',500,300); await w(150); o.ab=L.voCur&&L.voCur.ev; o.move=L.say('archer','move'); L.spawnFoe('nightking',1,0); await w(900); o.boss=L.voCur&&(L.voCur.who+' '+L.voCur.ev); o.lvl=L.say('archer','level'); await w(4500); o.end=L.voCur; o.log=L.voLog.slice(); return o; });
      ok(r.ab==='ability'&&r.move===true&&r.boss==='nightking arrive'&&r.lvl===false&&!r.end,lang+' ranks: ability, an order cuts in, boss cuts in, lower ranks wait',r);
      // every order is answered: four quick move orders speak four times, one given during the boss's line speaks right after it
      r=await p.evaluate(async()=>{ const L=__LK, w=(ms)=>new Promise((r)=>setTimeout(r,ms)), o={ quick:0 }; for (let i=0;i<4;i++){ const n=L.voLog.length; L.say('archer','move'); await w(250); if (L.voLog.length===n+1&&/archer_move/.test(L.voLog[n])) o.quick++; }
        L.say('nightking','arrive'); await w(200); o.boss=L.voCur&&L.voCur.ev; const n=L.voLog.length; o.now=L.say('archer','move'); await w(4600); o.after=L.voLog.slice(n); await w(2500); return o; });
      ok(r.quick===4&&r.boss==='arrive'&&r.now===false&&r.after.length===1&&/archer_move/.test(r.after[0]),lang+' every move order speaks, after a boss line too',r);
      // the king's first fall is silent (he rises), the second speaks
      r=await p.evaluate(async()=>{ const L=__LK, w=(ms)=>new Promise((r)=>setTimeout(r,ms)), n=()=>L.voLog.filter((x)=>/nightking_death/.test(x)).length, o={}; let k=L.S.foes.find((f)=>f.type==='nightking'); L.hurt(k,1e6,'phys'); await w(400); o.first=n(); for (let i=0;i<240;i++) L.update(1/60); k=L.S.foes.find((f)=>f.type==='nightking'&&f.hp>0); o.rose=!!k; if (k) L.hurt(k,1e6,'phys'); await w(400); o.second=n(); return o; }); ok(r.first===0&&r.rose&&r.second===1,lang+' the Night King\'s last words come at his second fall',r);
      // language switch in battle, mute
      r=await p.evaluate(async()=>{ const L=__LK, w=(ms)=>new Promise((r)=>setTimeout(r,ms)), o={}; await w(3500); const b=document.getElementById('hudLang'); (b.offsetWidth?b:document.querySelector('.lang-btn')).click(); await w(900); o.other=Object.keys(L.clips).filter((u)=>!/fx/.test(u)).every((u)=>u.includes('/'+(localStorage.getItem('ih_lang'))+'/')); o.lang=localStorage.getItem('ih_lang'); const n=L.voLog.length; L.S.ab.rain.cd=0; await w(3000); L.castStorm('rain',400,300); await w(300); o.spoke=L.voLog.length>n; o.playing=!!L.voCur;
        document.getElementById('soundBtn').click(); await w(200); o.cut=!L.voCur; o.state=L.actx.state; const m=L.voLog.length; await w(6500); L.S.ab.rain.cd=0; L.castStorm('rain',400,300); L.say('archer','fall'); await w(500); o.muted=L.voLog.length===m; document.getElementById('soundBtn').click(); await w(500); o.back=L.actx.state; return o; });
      ok(r.other&&r.lang!==lang&&r.spoke&&r.cut&&r.muted&&r.back==='running',lang+' language switch, mute cuts and stays silent, unmute',r);
      ok(!p.errors.length,lang+' console',p.errors); await p.context().close(); }
    // shuffle bag: 4000 draws per event, no repeat before the bag is empty, never twice in a row; it lives across levels
    { const p=await page([1280,720]); await load(p,'hu',prog()); const r=await p.evaluate(()=>{ const L=__LK; let twice=0, uneven=0; for (const who in L.VO) for (const ev in L.VO[who]){ const n=L.VO[who][ev], seq=[]; for (let i=0;i<n*300;i++){ const x=L.voNext(who,ev), b=L.voBag[who+'_'+ev]; b.left.shift(); b.last=x; seq.push(x); } for (let i=1;i<seq.length;i++) if (seq[i]===seq[i-1]) twice++; for (let i=0;i<seq.length;i+=n) if (new Set(seq.slice(i,i+n)).size!==n) uneven++; } return { twice, uneven }; }); ok(!r.twice&&!r.uneven,'shuffle bags',r);
      const k=await p.evaluate(()=>{ const a=JSON.stringify(__LK.voBag); __LK.openLevel(5); __LK.openLevel(9); return a===JSON.stringify(__LK.voBag); }); ok(k,'bags survive a level change'); await p.context().close(); }
    // missing files, broken files, very slow files, no AudioContext at all: the game goes on
    for (const mode of ['404','garbage','slow','noaudio']){ const p=await page([1280,720]); await p.route(/\/sfx\//,async(rt)=>{ if (mode==='404') return rt.fulfill({ status:404, body:'' }); if (mode==='garbage') return rt.fulfill({ status:200, contentType:'audio/mpeg', body:'not an mp3' }); if (mode==='slow') await wait(4000); return rt.continue().catch(()=>{}); });
      if (mode==='noaudio') await p.addInitScript(()=>{ delete window.AudioContext; delete window.webkitAudioContext; });
      await load(p,'en',prog({ hero:'mage' })); await p.evaluate(()=>__LK.openLevel(45)); await wait(400); await p.click('.hero-pick[data-hero=archer]'); await p.click('#ovBtn'); await wait(500);
      const r=await p.evaluate(async()=>{ const L=__LK; if (L.S.card) L.closeCard(); L.S.ab.rain.cd=0; const t=performance.now(); const c=L.castStorm('rain',500,300); L.spawnFoe('nightking',1,0); L.spawnFoe('golem',1,0); const ms=performance.now()-t; for (let i=0;i<300;i++) L.update(1/60); await new Promise((r)=>setTimeout(r,2500)); return { cast:c, ms:Math.round(ms), log:L.voLog.length, t:L.S.t>4 }; });
      const pe=p.errors.filter((e)=>!(mode==='404'&&/404/.test(e))); ok(r.cast&&r.log===0&&r.t&&!pe.length&&r.ms<60,'files '+mode+': the game runs on',Object.assign(r,{ errors:pe })); await p.context().close(); } }

  if (parts.includes('offline')){ console.log('OFFLINE');
    const p=await page([1280,720],{ serviceWorkers:'allow' }); await p.goto(BASE+'?debug=1'); await p.waitForFunction(()=>navigator.serviceWorker&&navigator.serviceWorker.controller,null,{ timeout:60000 }).catch(()=>{});
    let n=0; for (let i=0;i<60;i++){ n=await p.evaluate(async()=>{ const k=await caches.keys(); let n=0; for (const c of k) n+=(await (await caches.open(c)).keys()).filter((r)=>/\/sfx\//.test(r.url)).length; return n; }); if (n>=158) break; await wait(500); }
    ok(n===158,'sounds in the offline cache',n); await p.context().setOffline(true); await p.reload(); await wait(1500);
    await p.evaluate(()=>{ for (let i=1;i<=44;i++) __LK.PROG.stars[i]=3; __LK.PROG.abil.hero=1; __LK.openLevel(20); }); await wait(500); await p.click('.hero-pick[data-hero=mage]'); await wait(1200);
    ok(await p.evaluate(()=>__LK.voLog.length===1&&document.querySelector('.hero-pick[data-hero=mage] img').naturalWidth>0),'offline: the mage has a picture and a voice',await p.evaluate(()=>__LK.voLog)); await p.context().close(); }
  await br.close(); console.log(bad?bad+' FAILED':'ALL OK'); process.exit(bad?1:0);
})().catch((e)=>{ console.error('THROW',e); process.exit(2); });
