// Local QA only — one browser context, no accounts or multiplayer services.
import assert from 'node:assert/strict';
import {chromium,webkit} from '@playwright/test';
import {createServer} from 'vite';
const engine=process.argv[2]==='webkit'?webkit:chromium;
const server=await createServer({envFile:false,server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;
try{
  await server.listen();
  const url='http://127.0.0.1:'+server.httpServer.address().port;
  browser=await engine.launch(engine===webkit?{}:{channel:'chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:645},deviceScaleFactor:1});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  const buttons={assault:'Пробой',guardian:'Стена',engineer:'Ремонт',scout:'Копия',artillery:'Гроза'};
  const shot=async label=>page.screenshot({path:'test-artifacts/skill-'+engine.name()+'-'+label+'.png'});
  // This scenario selects all five specialists. A fresh recruit can only preview them.
  await page.addInitScript(()=>localStorage.setItem('roma-online-qa',JSON.stringify({clearedWave:55})));
  await page.goto(url+'/?qa&touch');
  await page.addStyleTag({content:'#qa-multiplayer,#qa-panel{display:none!important}'});
  await page.locator('#hangar-role').waitFor();
  for(const [width,height] of [[320,568],[568,320],[390,645],[844,390],[390,844]]){
    await page.setViewportSize({width,height});
    for(const [role,name] of Object.entries(buttons)){
      await page.locator('#hangar-role button[data-role='+role+']').tap();
      assert.equal((await page.locator('#menu [data-topic="1"] small').textContent()).split(' · ')[0],role==='assault'?'Разрушитель брони':name);
      const issues=await page.evaluate(()=>{
        const issues=[];
        for(const selector of ['#quick-entry','#hangar-role','.hangar-rooms','#skin-picker']){
          const el=document.querySelector(selector),r=el.getBoundingClientRect();
          if(r.y<0||r.bottom>innerHeight+1||r.x<0||r.right>innerWidth+1)issues.push([selector,r.toJSON()]);
        }
        return issues;
      });
      assert.deepEqual(issues,[],role+' '+width+'x'+height+' '+JSON.stringify(issues));
    }
    await shot('hangar-'+width+'x'+height);
  }
  await page.setViewportSize({width:390,height:645});
  for(const [wave,count] of [[5,3],[15,2]]){
    await page.goto(url+'/qa-interface.html?arena=0&case=talent&wave='+wave);
    const dialog=page.locator('#tactic-offer'),cards=dialog.locator('.decision');
    await dialog.waitFor({timeout:10000});
    assert.equal(await cards.count(),count);
    const names=await cards.locator('strong').allTextContents();
    assert.deepEqual(await dialog.locator('footer button').allTextContents(),['К полю']);
    await cards.nth(1).tap();
    await dialog.getByText('Выбрано',{exact:true}).waitFor({timeout:3000});
    await dialog.locator('footer button').tap();
    await page.getByRole('button',{name:/Изменить выбор/}).tap({timeout:3000});
    assert.deepEqual(await cards.locator('strong').allTextContents(),names);
    assert.equal(await cards.nth(1).getAttribute('aria-pressed'),'true');
    await cards.first().tap();
    await cards.first().getByText('Выбрано',{exact:true}).waitFor({timeout:3000});
    assert.equal(await cards.nth(1).getAttribute('aria-pressed'),'false');
  }
  const skill=page.locator('#touch-skill');
  const load=async variant=>{
    await page.goto(url+'/qa-interface.html?arena=0&case=skill&freeze&role='+variant);
    await page.waitForFunction(()=>document.querySelector('#layout-report')?.textContent);
    await page.addStyleTag({content:'#app>details{display:none}'});
  };
  for(const [role,name] of Object.entries(buttons)){
    await load(role==='assault'?role+'&bonus':role);
    assert.equal(await skill.locator('small').innerText(),name);
    assert(await skill.locator('svg').isVisible());
    const glow=await skill.evaluate(button=>{
      const halo=button.nextElementSibling;
      return {
        role:getComputedStyle(button).getPropertyValue('--skill-color').trim(),
        light:getComputedStyle(halo).getPropertyValue('--action-color').trim(),
        background:getComputedStyle(halo,'::before').backgroundImage,
      };
    });
    assert.ok(glow.role&&glow.background!=='none',role+' readiness light');
    assert.equal(glow.light,glow.role,role+' light follows the role colour');
    await page.locator('#skill-tip').waitFor({timeout:4000});
    assert(await page.locator('#objective').isVisible());
    assert(await page.locator('#guide').isHidden());
    if(role==='assault')assert(await page.locator('#holiday-banner').isVisible());
    if(role==='engineer'||role==='assault'){
      for(const [width,height] of [[320,500],[568,320],[390,645]]){
        await page.setViewportSize({width,height});
        const issues=await page.evaluate(async()=>{
          await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
          const tip=document.querySelector('#skill-tip').getBoundingClientRect(),issues=[];
          if(!tip.width||tip.x<0||tip.y<0||tip.right>innerWidth||tip.bottom>innerHeight)issues.push('clipped tip');
          const {player}=JSON.parse(document.querySelector('#layout-report').textContent);
          if(tip.left<player.x+24&&player.x-24<tip.right&&tip.top<player.y+24&&player.y-24<tip.bottom)issues.push('covers player');
          for(const el of document.querySelectorAll('.stick,.touch-abilities button,#objective,#holiday-banner')){
            const r=el.getBoundingClientRect();
            if(tip.left<r.right&&r.left<tip.right&&tip.top<r.bottom&&r.top<tip.bottom)issues.push(el.id);
          }
          return issues;
        });
        assert.deepEqual(issues,[],role+' hint '+width+'x'+height+' '+issues.join(', '));
        if(role==='assault'&&width!==390)await shot('hint-'+width);
      }
      if(role==='engineer')await shot('hint');
    }
    await skill.tap();
    await page.locator('#touch-skill[data-state=active]').waitFor({timeout:3000});
    assert.equal(await page.locator('#touch-skill + .action-halo').isVisible(),role==='assault');
    assert(await page.locator('#skill-tip').isHidden());
    const field=await page.evaluate(()=>JSON.parse(document.querySelector('#layout-report').textContent).field);
    if(role==='assault'){
      // The light tank advances directly towards the player while the cannon tracks it.
      assert.equal(field.targeting,'auto');
      assert(field.x>4&&field.x<5&&Math.abs(6*field.x+5*(field.z-4))<.001);
    }else{
      assert.equal(field.x,role==='artillery'?5:0);
      assert.equal(field.z,role==='artillery'?-2:4);
    }
    if(role==='guardian'){
      assert.equal(field.wall.hp,200);
      assert.equal(await skill.locator('small').innerText(),'200');
    }
    await shot(role);
  }
  await load('assault');
  await skill.tap();
  await page.waitForFunction(()=>document.querySelector('#skill-name').textContent==='Выстрел');
  await skill.tap();
  await page.waitForFunction(()=>JSON.parse(document.querySelector('#layout-report').textContent).overheat);
  const fired=await page.evaluate(()=>JSON.parse(document.querySelector('#layout-report').textContent));
  assert(!fired.field&&fired.dash===0&&fired.slug.charge<1);
  assert.equal(await skill.getAttribute('aria-disabled'),'true');
  await load('assault&heat');
  const boost=page.locator('#touch-power');
  assert.equal(await page.locator('#touch-power-icon').textContent(),'ФОРСАЖ');
  await boost.tap();
  await page.waitForFunction(()=>JSON.parse(document.querySelector('#layout-report').textContent).heat?.spent);
  assert.equal(await boost.getAttribute('aria-disabled'),'true');
  await load('artillery&shift');
  assert.equal(await skill.locator('small').innerText(),'Сдвиг');
  await skill.tap();
  await page.waitForFunction(()=>JSON.parse(document.querySelector('#layout-report').textContent).field?.drift?.arrived);
  const relocated=await page.evaluate(()=>JSON.parse(document.querySelector('#layout-report').textContent).field);
  assert.equal(relocated.drift.to.x,5);
  assert.equal(relocated.drift.to.z,-2);
  assert.equal(await skill.getAttribute('aria-disabled'),'true');
  await load('artillery&rod');
  const discharge=page.locator('#touch-power');
  assert.equal(await page.locator('#touch-power-icon').textContent(),'РАЗРЯД');
  assert.equal(await discharge.getAttribute('aria-disabled'),'false');
  await discharge.tap();
  await page.waitForFunction(()=>JSON.parse(document.querySelector('#layout-report').textContent).circuit?.fired);
  assert.equal(await discharge.getAttribute('aria-disabled'),'true');
  await load('engineer&dispatch');
  await skill.tap();
  await page.waitForFunction(()=>document.querySelector('#skill-name').textContent==='Вылет');
  assert.equal(await skill.getAttribute('aria-disabled'),'false');
  await skill.tap();
  await page.waitForFunction(()=>{
    const report=JSON.parse(document.querySelector('#layout-report').textContent);
    return !report.field&&document.querySelector('#touch-skill').dataset.state==='cooling';
  });
  await load('engineer&charged');
  const armor=page.locator('#touch-power');
  await armor.tap();
  await page.waitForFunction(()=>document.querySelector('#touch-power-icon').textContent==='БРОНЯ');
  assert.equal(await armor.getAttribute('aria-disabled'),'false');
  await armor.tap();
  await page.waitForFunction(()=>JSON.parse(document.querySelector('#layout-report').textContent).reserve?.hp===20);
  assert.equal(await armor.getAttribute('aria-disabled'),'true');
  await load('scout&swap');
  assert.equal(await skill.locator('small').innerText(),'Обмен');
  assert.equal(await skill.getAttribute('aria-disabled'),'false');
  await skill.tap();
  await page.waitForFunction(()=>JSON.parse(document.querySelector('#layout-report').textContent).field?.swap);
  const exchanged=await page.evaluate(()=>JSON.parse(document.querySelector('#layout-report').textContent).field);
  assert.deepEqual([exchanged.x,exchanged.z,exchanged.swap.x,exchanged.swap.z],[6,4,0,4]);
  assert.equal(await skill.getAttribute('aria-disabled'),'true');
  assert.equal(await skill.locator('small').innerText(),'Копия');
  for(const role of ['assault','artillery','artillery&shift','engineer&remote','guardian&remote']){
    await load(role);
    const stick=async(selector,pointerId,type)=>page.locator(selector).evaluate((el,{pointerId,type})=>{
      const r=el.getBoundingClientRect();
      el.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'touch',pointerId,
        clientX:r.x+r.width*.9,clientY:r.y+r.height*.5}));
    },{pointerId,type});
    const pointer=async (type,x,y)=>skill.evaluate((el,{type,x,y})=>{
      const r=el.getBoundingClientRect();
      el.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'touch',pointerId:72,
        clientX:r.x+r.width/2+x,clientY:r.y+r.height/2+y}));
    },{type,x,y});
    const report=()=>page.evaluate(async()=>{
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      return JSON.parse(document.querySelector('#layout-report').textContent);
    });
    await stick('#move-stick',70,'pointerdown');
    await stick('#aim-stick',71,'pointerdown');
    for(const end of ['pointercancel','lostpointercapture','pointerup']){
      await pointer('pointerdown',0,0);
      await pointer('pointermove',-105,0);
      const {cursor,free}=await report();
      assert(cursor&&cursor.x>=free.left-.01&&cursor.x<=free.right+.01);
      if(end==='pointerup')await pointer('pointermove',0,0);
      await pointer(end,0,end==='pointerup'?0:-45);
      assert.equal(await page.locator('#touch-skill:is(.pressed,.tap)').count(),0,end);
      assert(!(await report()).preview);
      assert(await skill.isEnabled());
    }
    await pointer('pointerdown',0,0);
    await pointer('pointermove',10,-42);
    const {preview}=await report();
    assert(await page.locator('#skill-tip').isHidden());
    if(role==='artillery')await shot('drag');
    await pointer('pointerup',10,-42);
    const {field}=await report();
    assert(field&&Math.hypot(field.x-preview.x,field.z-preview.z)<.01,role);
    if(role==='artillery&shift')assert(field.drift?.arrived);
    assert.equal(await page.locator('.stick.engaged').count(),2);
    await stick('#aim-stick',71,'pointerup');
    assert(await page.locator('#move-stick.engaged').isVisible());
    await stick('#move-stick',70,'pointerup');
  }
  // A tap shorter than one frame still compresses the face, never the hit target.
  await load('guardian&charged');
  for(const action of ['skill','dash','power']){
    const button=page.locator('#touch-'+action);
    const press=await button.evaluate(el=>{
      const rect=()=>JSON.stringify(el.getBoundingClientRect());
      const before=rect(),r=el.getBoundingClientRect();
      const send=type=>el.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,
        pointerType:'touch',pointerId:53,clientX:r.x+r.width/2,clientY:r.y+r.height/2}));
      send('pointerdown');
      const held=el.classList.contains('pressed');
      send('pointerup');
      const face=getComputedStyle(el.querySelector('.action-face'));
      const pulse=getComputedStyle(el.nextElementSibling.nextElementSibling,'::before');
      return {held,released:!el.classList.contains('pressed'),stable:before===rect(),
        compressed:new DOMMatrix(face.transform).a<.9,pulse:pulse.animationName};
    });
    assert.deepEqual(press,{held:true,released:true,stable:true,compressed:true,pulse:'action-pulse'},action);
    await page.waitForFunction(id=>!document.getElementById(id).matches('.tap,.pressed'),'touch-'+action,{timeout:2000});
  }
  // Two thumbs: keep driving, lift off aim, then tap the role button with that thumb.
  await load('guardian');
  const {held,cast,after}=await page.evaluate(async()=>{
    const send=(id,type,pointerId,offset=0)=>{
      const el=document.getElementById(id),r=el.getBoundingClientRect();
      el.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'touch',pointerId,
        clientX:r.x+r.width/2+offset,clientY:r.y+r.height/2}));
    };
    const next=async()=>{
      await new Promise(requestAnimationFrame);
      return JSON.parse(document.querySelector('#layout-report').textContent).input;
    };
    send('move-stick','pointerdown',1,40);
    send('aim-stick','pointerdown',2,-40);
    const held=await next();
    send('aim-stick','pointerup',2,-40);
    send('touch-skill','pointerdown',3);
    send('touch-skill','pointerup',3);
    const cast=await next();
    await new Promise(resolve=>setTimeout(resolve,320));
    const after=await next();
    send('move-stick','pointerup',1);
    return {held,cast,after};
  });
  assert(held.fire&&cast.fire&&cast.skill&&!cast.firePressed&&!after.fire&&!after.skill);
  assert.deepEqual(cast.aim,held.aim);
  assert(Math.hypot(held.x,held.z)>.1);
  for(const input of [cast,after])assert.deepEqual([input.x,input.z],[held.x,held.z]);
  assert.deepEqual(errors,[]);
  console.log(engine.name(),'hangar, skill taps, role hints, targeting, cancellation and two-thumb handoff OK');
}finally{
  await browser?.close();
  await server.close();
}
