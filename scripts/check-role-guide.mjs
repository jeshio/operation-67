import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
import {createServer} from 'vite';

const vite=await createServer({envFile:false,cacheDir:'node_modules/.vite-role-guide',optimizeDeps:{entries:['index.html','qa-interface.html']},server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;
try{
  await vite.listen();
  const url='http://127.0.0.1:'+vite.httpServer.address().port;
  browser=await chromium.launch({channel:'chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const errors=[];
  for(const [width,height] of [[320,568],[844,390],[1280,800]]){
    const mobile=width<1000;
    const page=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile});
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(12000);
    await page.goto(url);
    await page.locator('#compare-roles').waitFor();
    assert.equal(await page.locator('#hangar-role [data-role=recruit][aria-pressed=true]').count(),1);
    const locked=page.locator('#hangar-role [data-lock]');
    assert.deepEqual(await locked.evaluateAll(async buttons=>Promise.all(buttons.map(async b=>{
      const img=b.querySelector('.boss-portrait');
      await img.decode();
      return [b.dataset.role,b.dataset.lock,img.getAttribute('src')];
    }))),[
      ['assault','5','/icons/boss-drill.webp'],['engineer','15','/icons/boss-factory.webp'],
      ['scout','35','/icons/boss-saw.webp'],['artillery','50','/icons/boss-hail.webp'],
      ['guardian','55','/icons/boss-barrier.webp'],
    ]);
    assert.ok(await locked.evaluateAll(buttons=>buttons.every(b=>b.scrollWidth<=b.clientWidth+1)));
    await page.screenshot({path:'test-artifacts/recruit-'+width+'.png'});
    await page.locator('#hangar-role [data-role=engineer]').click();
    assert.equal(await page.locator('.detail-title button').isDisabled(),true);
    assert.match(await page.locator('.detail-context').textContent(),/Завод.*15-й/);
    await page.locator('.detail-roles button[aria-label=Разведчик]').click();
    assert.ok(await page.locator('.detail-context').isVisible());
    assert.match(await page.locator('.detail-context').textContent(),/Победи Пилу на 35-й волне/);
    assert.equal(await page.locator('.detail-context img').getAttribute('src'),'/icons/boss-saw.webp');
    await page.screenshot({path:'test-artifacts/locked-scout-'+width+'.png'});
    await page.locator('.detail-roles button[aria-label=Защитник]').click();
    assert.match(await page.locator('.detail-context').textContent(),/Победи Барьер на 55-й волне/);
    await page.screenshot({path:'test-artifacts/locked-guardian-'+width+'.png'});
    await page.locator('.detail-close').click();
    await page.locator('#compare-roles').click();
    const cards=page.locator('.role-guide [data-choice]');
    await cards.first().waitFor();
    assert.equal(await cards.count(),6);
    assert.equal(await page.locator('.role-guide [data-choice]:disabled').count(),5);
    assert.equal(await cards.locator('meter').count(),24);
    assert.ok(await cards.evaluateAll(cards=>cards.every(b=>b.scrollWidth<=b.clientWidth+1)));
    await page.screenshot({path:'test-artifacts/role-guide-'+width+'.png'});
    await page.keyboard.press('Escape');
    await page.locator('.role-guide').waitFor({state:'detached'});
    const scene=url+'/qa-interface.html?case=talent&reward'+(mobile?'':'&desktop=1');
    // Freeze the three-second presentation while WebGL screenshots are encoded.
    const now=Date.now();
    await page.clock.install({time:now});
    await page.clock.pauseAt(now+1000);
    const showReward=async wave=>{
      await page.goto(scene+'&wave='+wave+(wave===5?'&recruit':''));
      await page.clock.runFor(32);
    };
    await showReward(5);
    const reward=page.locator('.role-unlock:visible');
    const triumph=page.locator('.role-triumph');
    const capture=async (name,boss)=>{
      await triumph.waitFor();
      assert.equal(await triumph.locator('.victory-award strong').textContent(),name);
      assert.equal(await triumph.locator('button').count(),0);
      assert.equal(await triumph.locator('.victory-award b').textContent(),'Технология захвачена!');
      assert.equal(await triumph.locator('.victory-ribbon text').textContent(),boss.toUpperCase());
      assert.ok((await reward.textContent()).includes(boss+'! Открыт '+name));
      assert.equal(await reward.evaluate(el=>getComputedStyle(el).opacity),'0');
      const fits=await triumph.evaluate(node=>{
        const animations=node.getAnimations({subtree:true});
        for(const animation of animations){animation.pause();animation.currentTime=1250;}
        const {left,top,right,bottom}=node.querySelector('.victory-award').getBoundingClientRect();
        return animations.length>0&&left>=0&&right<=innerWidth&&top>=0&&bottom<=innerHeight;
      });
      assert(fits,'Animated award fits '+width);
      await page.screenshot({path:'test-artifacts/role-triumph-'+name+'-'+width+'.png'});
    };
    await capture('Штурмовик','Бур повержен');
    assert.equal(await triumph.evaluate(el=>getComputedStyle(el).pointerEvents),'none');
    await page.clock.fastForward(3000);
    await triumph.waitFor({state:'detached'});
    await reward.waitFor();
    assert.equal(await reward.evaluate(el=>getComputedStyle(el).opacity),'1');
    assert.match(await reward.innerText(),/Штурмовик/);
    assert.match(await reward.innerText(),/перед следующим забегом/);
    assert.equal(await page.locator('#tactic-offer:visible,#decision-reopen:visible').count(),0);
    assert.equal(await page.getByRole('button',{name:/Пересесть|Сменить танк/}).count(),0);
    assert.ok(await reward.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await page.screenshot({path:'test-artifacts/role-unlock-'+width+'.png',animations:'disabled'});
    await showReward(15);
    await capture('Инженер','Завод повержен');
    await triumph.click({position:{x:width*.75,y:height*.62}});
    await triumph.waitFor({state:'detached'});
    await reward.waitFor();
    assert.match(await reward.innerText(),/Инженер/);
    assert.equal(await page.locator('#tactic-offer .role-unlock[role=status]').count(),1);
    const perks=page.locator('#tactic-offer .decision');
    assert.equal(await perks.count(),2);
    assert.equal(await perks.nth(1).getAttribute('aria-pressed'),'false');
    await perks.nth(1).click();
    await page.clock.runFor(32);
    await page.locator('#tactic-offer .decision:nth-child(2)[aria-pressed=true]').waitFor();
    assert.equal(await perks.nth(1).getAttribute('aria-pressed'),'true');
    await page.screenshot({path:'test-artifacts/role-talent-'+width+'.png',animations:'disabled'});
    await page.keyboard.press('Escape');
    await page.clock.runFor(32);
    await page.locator('#context-slot .role-unlock').waitFor();
    assert.equal(await triumph.count(),0);
    if(width===320){
      await page.emulateMedia({reducedMotion:'reduce'});
      await showReward(50);
      await triumph.waitFor();
      assert.equal(await triumph.locator('strong').textContent(),'Артиллерист');
      assert.equal(await triumph.locator('.victory-ribbon text').textContent(),'ГРАД ПОВЕРЖЕН');
      assert.equal(await triumph.evaluate(el=>el.getAnimations({subtree:true}).length),0);
      assert(await triumph.locator('strong').evaluate(el=>el.getBoundingClientRect().right<=innerWidth));
      await page.keyboard.press('Escape');
      await triumph.waitFor({state:'detached'});
      assert(await page.locator('#tactic-offer').isVisible());
      await page.emulateMedia({reducedMotion:'no-preference'});
    }
    await showReward(27);
    assert.equal(await triumph.count(),0);
    assert.equal(await reward.count(),0);
    assert.equal(await page.locator('#tactic-offer:visible,#decision-reopen:visible').count(),0);
    await showReward(35);
    await capture('Разведчик','Пила повержена');
    assert.equal(await page.locator('#tactic-offer .role-triumph').count(),1);
    if(width===1280){
      await showReward(50);
      await capture('Артиллерист','Град повержен');
    }
    await showReward(55);
    await capture('Защитник','Барьер повержен');
    assert.equal(await page.locator('#tactic-offer .role-triumph').count(),1);
    await page.clock.fastForward(3000);
    await triumph.waitFor({state:'detached'});
    assert.ok(await page.locator('#tactic-offer .decision').first().isVisible());
    await page.clock.resume();
    await page.goto(url+'/?room=0042&match=demo');
    assert.equal(await page.locator('.role-guide').count(),0);
    assert.equal(await page.locator('#net-code').inputValue(),'0042');
    await page.evaluate(()=>localStorage.setItem('roma-online-v1',JSON.stringify({record:{wave:31,time:5,score:80}})));
    await page.goto(url);
    await page.locator('#hangar-role [data-role=engineer]').click();
    await page.reload();
    await page.locator('#hangar-role [data-role=engineer][aria-pressed=true]').waitFor();
    assert.equal(await page.locator('#hangar-role [data-role=engineer] .pilot-mark svg').count(),1);
    assert.equal(await page.locator('#hangar-role .boss-portrait').count(),3);
    await page.locator('#quick-entry').click();
    await page.locator('#net-name').waitFor();
    await page.close();
  }
  // Exercise the standalone Eclipse planner without waiting for an unlocked account.
  const planner=await browser.newPage({viewport:{width:360,height:640},hasTouch:true});
  planner.on('pageerror',e=>errors.push(e.message));
  await planner.goto(url);
  await planner.locator('#compare-roles').waitFor();
  await planner.evaluate(async()=>{
    const {ChallengeLobby}=await import('/src/challenge-lobby.ts');
    const root=document.createElement('div');
    const overlay=document.createElement('div');overlay.id='net-overlay';
    overlay.style.zIndex='100';
    const card=document.createElement('div');card.className='net-card night-lobby';
    document.body.append(overlay);overlay.append(card);card.append(root);
    root.id='challenge';
    const room={matchId:'night',revision:1,countdown:40,players:['guardian','guardian','engineer','scout']
      .map((role,i)=>({role,name:'P'+i,id:-i-1,present:true,connected:true,foreground:true}))};
    const lobby=new ChallengeLobby(root,{room,id:-1,selectPlan(){}},{favorites:{}});
    lobby.update(room,true);
  });
  const panel=planner.locator('#challenge');
  await panel.locator('[data-role=guardian][data-taken="2"]').waitFor();
  await panel.locator('[data-role=artillery].suggested').click();
  assert.match(await panel.locator('.crew-advice').innerText(),/Заряд \+15%/);
  await panel.locator('summary').click();
  assert.match(await panel.locator('.crew-advice').innerText(),/Грозовые дроны/);
  assert.equal(await panel.locator('.crew-pairs .pair-copy').count(),6);
  assert.equal(await panel.locator('.crew-pairs .crew-effect').count(),6);
  assert.ok(await panel.locator('.crew-pairs').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await planner.close();
  assert.deepEqual(errors,[]);
  console.log('PASS recruit, locked previews, first-unlock celebration, reduced motion, boss reward for the next run, quick entry, invitation, persisted role, phone, desktop and Eclipse planner');
}finally{await browser?.close();await vite.close();}
