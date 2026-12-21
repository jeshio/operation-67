// node scripts/check-phone-hud.mjs [webkit] — real battle UI on a local dev server.
import assert from 'node:assert/strict';
import {chromium,webkit} from '@playwright/test';
import {createServer} from 'vite';

const engine=process.argv[2]==='webkit'?webkit:chromium;
const server=await createServer({envFile:false,optimizeDeps:{entries:['qa-interface.html']},server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;
try{
  await server.listen();
  const url='http://127.0.0.1:'+server.httpServer.address().port+'/qa-interface.html?arena=0&case=';
  browser=await engine.launch(engine===webkit?{}:{channel:'chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({isMobile:true,hasTouch:true,deviceScaleFactor:3,viewport:{width:390,height:645}});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  const setFrame=async(width,height,top,bottom,side)=>{
    await page.setViewportSize({width,height});
    await page.evaluate(({top,bottom,side})=>{
      for(const [key,px] of Object.entries({top,bottom,left:side,right:side}))
        document.documentElement.style.setProperty('--screen-'+key,px+'px');
      window.dispatchEvent(new Event('resize'));
    },{top,bottom,side});
  };
  for(const scene of ['phone','roles','clutter']){
    await page.goto(url+scene);
    await page.waitForFunction(()=>document.querySelector('#layout-report')?.textContent);
    await page.addStyleTag({content:'#app>details{display:none}'});
    // Resize one page through the Safari toolbar threshold and a full rotation.
    for(const [width,height,bottom=14,side=16,top=8] of [
      [320,500],[320,568],[349,640],[350,640],[360,640],[375,667],[390,645],
      [390,740],[390,741],[390,844,34],[393,852,34,16,103],[390,844,34,16,91],
      [430,932,34],[540,360],[568,320],[667,375],[844,390,21,47],[390,645],
    ]){
      await setFrame(width,height,top,bottom,side);
      const failures=await page.evaluate(async({scene,top,bottom,side})=>{
        for(let i=0;i<4;i++)await new Promise(requestAnimationFrame);
        const issues=[],boxes=[];
        const visible=selector=>!!document.querySelector(selector)?.getBoundingClientRect().width;
        if(!visible('#crew-strip')||visible('#run-stats')||visible('.health-panel')||visible('#touch-power-name'))
          issues.push('expected the compact co-op HUD');
        if(!visible('#touch-power-value')||!visible('#skill-name')||!visible('#touch-dash-value'))issues.push('missing ability labels');
        if(scene==='clutter'){
          if(!visible('#crew-streak.hot')||visible('#achievement')||visible('#holiday-detail')||visible('.stick small'))
            issues.push('streak, bonus or stick labels');
          if(document.querySelectorAll('#crew-mates .role-dial').length!==4||visible('#crew-mates .self')||visible('#crew-mates b'))
            issues.push('crew icons');
          if(document.querySelector('#battle-stack').getBoundingClientRect().height>0)issues.push('unexpected persistent notice');
          if(!visible('#net-names .self svg')||visible('#net-names b'))issues.push('tank markers');
        }
        if(document.querySelector('#district-map'))issues.push('touch mode created a minimap');
        const controls=['move-stick','aim-stick','touch-skill','touch-dash','touch-power','crew-strip','pause'];
        if(visible('#skill-tip'))controls.push('skill-tip');
        if(scene!=='roles')controls.push('holiday-banner');
        for(const id of controls){
          const el=document.getElementById(id),r=el.getBoundingClientRect();
          if(!r.width||!r.height||r.left<side-1||r.right>innerWidth-side+1||r.top<top-1||r.bottom>innerHeight-bottom+1)
            issues.push(id+' clipped or missing');
          for(const [other,b] of boxes){
            // Rotated sector bounds include transparent corners. Check their actual hit areas below.
            if(id.startsWith('touch-')&&(other.startsWith('touch-')||other==='aim-stick'))continue;
            if(r.left<b.right&&b.left<r.right&&r.top<b.bottom&&b.top<r.bottom)issues.push(id+' overlaps '+other);
          }
          boxes.push([id,r]);
          if(id==='crew-strip'&&r.height>44)issues.push('header too tall');
          if(id==='skill-tip'||id==='crew-strip'||id==='holiday-banner')continue;
          if(Math.min(r.width,r.height)<44||!el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)))
            issues.push(id+' touch target');
        }
        const center=id=>{
          const {x,y,width,height}=document.getElementById(id).getBoundingClientRect();
          return {x:x+width/2,y:y+height/2};
        };
        const aim=center('aim-stick'),dash=center('touch-dash'),skill=center('touch-skill'),power=center('touch-power');
        if(!(dash.x<skill.x&&skill.x<aim.x&&power.y<skill.y&&skill.y<aim.y&&
          Math.abs(power.x-aim.x)<16&&Math.abs(dash.y-aim.y)<16))issues.push('right thumb arc');
        for(const target of [dash,skill,power]){
          if(Math.hypot(target.x-aim.x,target.y-aim.y)>112)issues.push('action too far from aim');
        }
        const hit=(angle,radius)=>{
          const a=angle*Math.PI/180;
          return document.elementFromPoint(aim.x-Math.sin(a)*radius,aim.y-Math.cos(a)*radius);
        };
        for(const [angle,id] of [[0,'touch-power'],[45,'touch-skill'],[90,'touch-dash']]){
          const halo=document.querySelector('#'+id+' + .action-halo');
          const ready=document.getElementById(id).getAttribute('aria-disabled')==='false';
          if(!halo||!!halo.offsetWidth!==ready||getComputedStyle(halo).pointerEvents!=='none')
            issues.push(id+' readiness light');
          for(const offset of [-15,0,15])for(const radius of [69,90,113]){
            if(!document.getElementById(id).contains(hit(angle+offset,radius)))issues.push(id+' missed '+offset+'/'+radius);
          }
          if(!document.getElementById('aim-stick').contains(hit(angle,40)))issues.push('blocked aim '+angle);
        }
        for(const angle of [22.5,67.5])for(const radius of [69,90,113]){
          if(hit(angle,radius)?.closest('.touch-abilities button'))issues.push('gap triggers action '+angle+'/'+radius);
        }
        const {player,free}=JSON.parse(document.querySelector('#layout-report').textContent);
        if(player.y<free.top||player.y>free.bottom)issues.push('player outside battlefield');
        for(const id of ['objective','holiday-banner','point-marker']){
          const r=document.getElementById(id).getBoundingClientRect();
          if(scene==='phone'&&id!=='point-marker'&&!r.width)issues.push(id+' missing');
          if(r.bottom>player.y-24&&r.top<player.y+24&&r.left<player.x+24&&r.right>player.x-24)issues.push(id+' covers tank');
        }
        return issues;
      },{scene,top,bottom,side});
      assert.deepEqual(failures,[],scene+' '+width+'x'+height+' '+failures.join(', '));
    }
    console.log(engine.name(),scene,'OK');
  }
  // The static clutter fixture ends in portrait with no contextual notice.
  // A new notice can change the camera bounds without a window resize.
  const geometry=await page.evaluate(async()=>{
    const stack=document.querySelector('#battle-stack');
    const next=async()=>{for(let i=0;i<5;i++)await new Promise(requestAnimationFrame);};
    const top=()=>JSON.parse(document.querySelector('#layout-report').textContent).free.top;
    await next();
    const initial=top();
    const observer=new MutationObserver(records=>{changes+=records.length;});
    let changes=0;
    for(const el of document.querySelectorAll('#net-overlay,#edge-markers .edge-marker'))
      observer.observe(el,{attributeFilter:['hidden']});
    await next();
    observer.disconnect();
    stack.style.minHeight='52px';
    await next();
    const raised=top();
    stack.style.removeProperty('min-height');
    await next();
    return {initial,raised,restored:top(),changes};
  });
  assert.equal(geometry.changes,0,'stable markers and closed lobby must not toggle every frame');
  assert.equal(geometry.raised,geometry.initial+52,'new notice reserves space');
  assert.equal(geometry.restored,geometry.initial,'clearing the notice restores the field');
  console.log(engine.name(),'stable markers and changing HUD bounds OK');
  const fixture=async name=>{
    await page.goto(url+name);
    await page.waitForFunction(()=>document.querySelector('#layout-report')?.textContent);
    await page.addStyleTag({content:'#app>details{display:none}'});
  };
  for(const [scene,selector] of [['talent','#tactic-offer'],['tactic','#decision-reopen'],
    ['victory','#tactic-offer'],['lost','#net-overlay .net-card']]){
    await fixture(scene);
    const card=page.locator(selector);
    await card.waitFor({timeout:5000});
    for(const [width,height,top,bottom,side] of [[390,844,91,34,0],[844,390,0,21,47]]){
      await setFrame(width,height,top,bottom,side);
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const r=await card.boundingBox();
      assert.ok(r.y>=top-1&&r.y+r.height<=height-bottom+1&&r.x>=side-1&&r.x+r.width<=width-side+1,
        scene+' '+width+'×'+height+' '+JSON.stringify(r));
      assert.ok(await card.evaluate(el=>el.scrollWidth<=el.clientWidth+1),scene+' horizontal overflow');
    }
  }
  console.log(engine.name(),'safe areas for wave choices, victory and results OK');
  await page.setViewportSize({width:390,height:645});
  await fixture('skill&role=guardian&charged&freeze');
  const power=page.locator('#touch-power');
  await power.tap();
  await page.locator('#touch-power.release.ready').waitFor({timeout:3000});
  assert.equal(await power.locator('b').innerText(),'РАНЬШЕ');
  assert.match(await power.locator('small').innerText(),/авто/i);
  assert.match(await power.getAttribute('aria-label'),/Раскрыться раньше. Волна автоматически/);
  await power.tap();
  await page.locator('#touch-power[aria-disabled=true]').waitFor({timeout:3000});
  assert.equal(await power.locator('b').innerText(),'67');
  await fixture('skill&role=guardian&charged&freeze&desktop=1');
  await page.keyboard.press('Space');
  await page.locator('#power-label').filter({hasText:'ДО ВТОРОЙ ВОЛНЫ'}).waitFor({timeout:3000});
  assert.equal(await page.locator('#power-key').innerText(),'ПРОБЕЛ · РАНЬШЕ');
  assert.match(await page.locator('#power-action').innerText(),/Центр 50 · край 20/i);
  await page.keyboard.press('Space');
  await page.locator('#power-action').filter({hasText:'Крепость раскрывается'}).waitFor({timeout:3000});
  console.log(engine.name(),'Fortress release by touch and keyboard OK');
  await fixture('clutter&help&power&build');
  assert.match(await page.locator('#crew-rescue').innerText(),/Рома/);
  assert.ok(await page.locator('.rescue-marker').isVisible());
  assert.ok(await page.locator('#touch-power.burst').isVisible());
  assert.equal(await page.locator('#touch-power-icon').innerText(),'СПАСТИ');
  assert.ok(await page.locator('#touch-power + .action-halo').isVisible(),'Engineer can rescue the fallen ally');
  assert.equal(await page.locator('#power-banner:visible,#achievement:visible,#support-status:visible').count(),0);
  assert.ok(await page.locator('#battle-stack').evaluate(el=>el.offsetHeight<=36));
  await page.locator('#pause').tap();
  await page.locator('#net-roster #net-team').waitFor();
  assert.match(await page.locator('#net-room-hint').innerText(),/10\s250 очков/);
  assert.match(await page.locator('#net-roster').innerText(),/Рома/);
  assert.equal(await page.locator('#net-tactic details:visible').count(),3);
  assert.match(await page.locator('#net-tactic').innerText(),/Мощь \+3/);
  assert.equal(await page.locator('#net-tactic dl:visible').count(),0);
  const skills=page.locator('#net-tactic details').first();
  assert.ok(await skills.locator('dl').isHidden());
  await skills.locator('summary').tap();
  await skills.locator('dl').waitFor();
  assert.match(await skills.innerText(),/Касание/);
  assert.ok(await page.locator('#net-supply').isVisible());
  assert.ok(await page.locator('.net-card').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await page.locator('#net-tactic summary').last().tap();
  assert.match(await page.locator('#net-tactic').innerText(),/Защита/);
  await page.locator('#signal-guide > summary').tap();
  assert.ok(await skills.locator('dl').isHidden());
  assert.ok(await page.locator('#signal-guide .crew-guide').isVisible());
  assert.ok(await page.locator('#signal-guide .dial-guide').isHidden());
  await page.locator('#net-back').tap();
  await page.locator('#crew-mates #net-team').waitFor();
  assert.equal(await page.locator('#crew-mates .role-dial:visible').count(),3);
  assert.equal(await page.locator('details[name=battle-info][open]').count(),0);
  await fixture('lost');
  await page.locator('.survival-panel').waitFor();
  assert.equal(await page.locator('#net-heading').innerText(),'Итоги Затмения');
  assert.doesNotMatch(await page.locator('#net-results').innerText(),/победа/i);
  assert.match(await page.locator('.survival-panel').innerText(),/08:43/);
  await fixture('clutter&pickup');
  assert.equal(await page.locator('#pickup-note').innerText(),'+3 брони');
  assert.ok(await page.locator('#pickup-note').isVisible());
  assert.equal(await page.evaluate(()=>JSON.parse(document.querySelector('#layout-report').textContent).stats.pickupNotices),0);
  await fixture('clutter&new');
  assert.equal(await page.locator('.stick small:visible').count(),2);
  const note=page.locator('#combo-note');
  for(const [size,width,height,bonus,gain] of [[2,390,645,15,2],[3,320,500,25,5],[4,568,320,35,8]]){
    await page.setViewportSize({width,height});
    await page.emulateMedia({reducedMotion:size===4?'reduce':'no-preference'});
    await fixture('combo&freeze&size='+size);
    const button=page.locator('#touch-skill');
    const halo=page.locator('#touch-skill + .action-halo');
    const bloom=()=>halo.evaluate(el=>getComputedStyle(el,'::after').animationName);
    assert.equal(await button.evaluate(el=>getComputedStyle(el,'::after').content),'none');
    assert.equal(await bloom(),size===4?'none':'combo-bloom');
    assert.ok(await halo.evaluate(el=>{
      const light=getComputedStyle(el,'::after');
      return light.backgroundImage!=='none'&&parseFloat(light.top)+parseFloat(light.height)<=0;
    }),'combo light stays outside the button');
    assert.equal(await page.locator('#touch-power-icon').getAttribute('data-boost'),'+15%');
    assert.match(await note.innerText(),/Жми «Ремонт»/);
    await button.tap();
    await page.locator('#combo-note.confirmed').waitFor({timeout:3000});
    assert.equal(await bloom(),'none');
    assert.equal(await note.locator('b').innerText(),'✓ Комбо ×'+size);
    assert.match(await note.innerText(),new RegExp(bonus+'%'));
    assert.equal(await note.locator('strong').innerText(),'Заряд +'+gain);
    assert.equal(await page.locator('#touch-power-value').innerText(),(37+gain)+' / 67');
    assert.ok(await note.evaluate(el=>{
      const r=el.getBoundingClientRect();
      return r.left>=0&&r.top>=0&&r.bottom<=innerHeight&&r.right<=innerWidth&&
        [...document.querySelectorAll('.stick,.touch-abilities button')].every(button=>{
          const b=button.getBoundingClientRect();
          return b.left>=r.right||b.right<=r.left||b.top>=r.bottom||b.bottom<=r.top;
        });
    }),'combo caption clear of controls');
  }
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.setViewportSize({width:390,height:645});
  console.log(engine.name(),'combo bloom, reduced motion and confirmed rewards OK');
  // The drill has one status line. Squall III adds a row for both guns in either view.
  for(const [scene,maxHeight] of [['opening',40],['boss',50],['boss&live',50]]){
    await fixture(scene);
    const bar=page.locator('#battle-stack .boss-bar:visible');
    assert.equal(await bar.count(),1,scene+' boss bar');
    const height=await page.locator('#battle-stack').evaluate(el=>el.offsetHeight);
    assert.ok(height<=maxHeight,scene+' boss HUD is '+height+'px, limit '+maxHeight+'px');
    const row=bar.locator('.polar-feeds:visible');
    if(scene==='opening'){
      assert.equal(await row.count(),0);
      continue;
    }
    assert.deepEqual(await row.locator(':scope > :visible').allInnerTexts(),
      ['ЛЕВ · 100%','ЦЕЛЬСЯ В СТВОЛЫ','ПРАВ · 100%'],scene+' gun indicators and aim hint');
    assert.ok(await row.evaluate(el=>[el,...el.children].every(item=>
      item.scrollWidth<=item.clientWidth+1&&item.scrollHeight<=item.clientHeight+1)),
      scene+' gun status row must fit without clipping');
  }
  await fixture('clutter&desktop=1');
  assert.ok(await page.locator('#crew-strip').isHidden());
  assert.ok(await page.locator('#run-stats').isVisible());
  assert.ok(await page.locator('#district-map').isVisible());
  await page.touchscreen.tap(200,300);
  await page.locator('#district-map').waitFor({state:'detached'});
  console.log(engine.name(),'rescue, power, menu, onboarding, bosses and desktop OK');
  await page.goto(url+'phone&live&camera=classic');
  await page.locator('#break-note').waitFor();
  const skill=page.locator('#touch-skill');
  const skillHalo=page.locator('#touch-skill + .action-halo');
  const positions=()=>page.locator('.touch-abilities button').evaluateAll(buttons=>buttons.map(button=>{
    const {x,y,width,height}=button.getBoundingClientRect();
    return [x,y,width,height];
  }));
  const duringBreak=await positions();
  assert.ok(await page.locator('#holiday-banner').isVisible());
  assert.ok(await skill.isVisible()&&await skill.isDisabled());
  assert.ok(await skillHalo.isHidden());
  assert.equal(await skill.locator('small').innerText(),'Пробой');
  assert.ok(await page.evaluate(()=>document.querySelector('#break-note strong').textContent.includes(
    document.getElementById('skill-time').textContent+' с')));
  const [x,y,w,h]=duringBreak[0];
  const tapSkill=()=>page.touchscreen.tap(x+w/2,y+h/2);
  await tapSkill();
  await page.locator('#break-note').waitFor({state:'hidden'});
  assert.deepEqual(await positions(),duringBreak,'Wave change shifted the touch targets');
  assert.ok(await skill.isEnabled()&&await page.locator('#touch-skill.ready').isVisible());
  assert.ok(await skillHalo.isVisible());
  await tapSkill();
  await page.locator('#touch-skill.charging').waitFor({timeout:3000});
  assert.equal(await skill.locator('small').innerText(),'Выстрел');
  assert.ok(await skillHalo.isVisible());
  await tapSkill();
  await page.locator('#touch-skill[aria-disabled=true]').waitFor({timeout:3000});
  assert.ok(Number(await page.locator('#skill-time').textContent())>0);
  assert.ok(await skillHalo.isHidden());
  assert.deepEqual(await positions(),duringBreak,'Cooldown shifted the touch targets');
  const dashHalo=page.locator('#touch-dash + .action-halo');
  assert.ok(await dashHalo.isVisible());
  await page.locator('#touch-dash').tap();
  await dashHalo.waitFor({state:'hidden',timeout:3000});
  console.log(engine.name(),'Santa, wave change, skill tap and readiness lights OK');
  assert.deepEqual(errors,[]);
}finally{
  await browser?.close();
  await server.close();
}
