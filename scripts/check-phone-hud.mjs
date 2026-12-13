// node scripts/check-phone-hud.mjs [webkit] — real battle UI on a local dev server.
import assert from 'node:assert/strict';
import {chromium,webkit} from '@playwright/test';
import {createServer} from 'vite';

const engine=process.argv[2]==='webkit'?webkit:chromium;
const server=await createServer({envFile:false,server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;
try{
  await server.listen();
  const url='http://127.0.0.1:'+server.httpServer.address().port+'/qa-interface.html?arena=0&case=';
  browser=await engine.launch(engine===webkit?{}:{channel:'chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({isMobile:true,hasTouch:true,deviceScaleFactor:3,viewport:{width:390,height:645}});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  for(const scene of ['phone','roles','clutter']){
    await page.goto(url+scene);
    await page.waitForFunction(()=>document.querySelector('#layout-report')?.textContent);
    await page.addStyleTag({content:'#app>details{display:none}'});
    // Resize one page through the Safari toolbar threshold and a full rotation.
    for(const [width,height,bottom=14,side=16] of [
      [320,500],[320,568],[349,640],[350,640],[360,640],[375,667],[390,645],
      [390,740],[390,741],[390,844,34],[430,932,34],[540,360],[568,320],[667,375],[844,390,21,47],[390,645],
    ]){
      await page.evaluate(({bottom,side})=>{
        for(const [key,px] of Object.entries({bottom,left:side,right:side}))
          document.body.style.setProperty('--safe-'+key,px+'px');
      },{bottom,side});
      await page.setViewportSize({width,height});
      const failures=await page.evaluate(async({scene,bottom,side})=>{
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
          if(!r.width||!r.height||r.left<side-1||r.right>innerWidth-side+1||r.top<0||r.bottom>innerHeight-bottom+1)
            issues.push(id+' clipped or missing');
          for(const [other,b] of boxes){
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
        const {player,free}=JSON.parse(document.querySelector('#layout-report').textContent);
        if(player.y<free.top||player.y>free.bottom)issues.push('player outside battlefield');
        for(const id of ['objective','holiday-banner','point-marker']){
          const r=document.getElementById(id).getBoundingClientRect();
          if(scene==='phone'&&id!=='point-marker'&&!r.width)issues.push(id+' missing');
          if(r.bottom>player.y-24&&r.top<player.y+24&&r.left<player.x+24&&r.right>player.x-24)issues.push(id+' covers tank');
        }
        return issues;
      },{scene,bottom,side});
      assert.deepEqual(failures,[],scene+' '+width+'x'+height+' '+failures.join(', '));
    }
    console.log(engine.name(),scene,'OK');
  }
  const fixture=async name=>{
    await page.goto(url+name);
    await page.waitForFunction(()=>document.querySelector('#layout-report')?.textContent);
    await page.addStyleTag({content:'#app>details{display:none}'});
  };
  await fixture('clutter&help&power');
  assert.match(await page.locator('#crew-rescue').innerText(),/Рома/);
  assert.ok(await page.locator('.rescue-marker').isVisible());
  assert.ok(await page.locator('#touch-power.burst').isVisible());
  assert.equal(await page.locator('#power-banner:visible,#achievement:visible,#support-status:visible').count(),0);
  assert.ok(await page.locator('#battle-stack').evaluate(el=>el.offsetHeight<=36));
  await page.locator('#pause').tap();
  await page.locator('#net-roster #net-team').waitFor();
  assert.match(await page.locator('#net-room-hint').innerText(),/10\s250 очков/);
  assert.match(await page.locator('#net-roster').innerText(),/Рома/);
  await page.locator('#signal-guide summary').tap();
  assert.ok(await page.locator('#signal-guide .crew-guide').isVisible());
  assert.ok(await page.locator('#signal-guide .dial-guide').isHidden());
  await page.locator('#net-back').tap();
  await page.locator('#crew-mates #net-team').waitFor();
  assert.equal(await page.locator('#crew-mates .role-dial:visible').count(),3);
  await fixture('clutter&pickup');
  assert.equal(await page.locator('#pickup-note').innerText(),'+3 брони');
  assert.ok(await page.locator('#pickup-note').isVisible());
  assert.equal(await page.evaluate(()=>JSON.parse(document.querySelector('#layout-report').textContent).stats.pickupNotices),0);
  await fixture('clutter&new');
  assert.equal(await page.locator('.stick small:visible').count(),2);
  await fixture('boss');
  assert.equal(await page.locator('.boss-bar:visible').count(),4);
  assert.ok(await page.locator('#battle-stack').evaluate(el=>el.offsetHeight<=40));
  await fixture('clutter&desktop=1');
  assert.ok(await page.locator('#crew-strip').isHidden());
  assert.ok(await page.locator('#run-stats').isVisible());
  assert.ok(await page.locator('#district-map').isVisible());
  await page.touchscreen.tap(200,300);
  await page.locator('#district-map').waitFor({state:'detached'});
  console.log(engine.name(),'rescue, power, menu, onboarding, bosses and desktop OK');
  await page.goto(url+'phone&live');
  await page.locator('#break-note').waitFor();
  const skill=page.locator('#touch-skill');
  const positions=()=>page.locator('.touch-abilities button').evaluateAll(buttons=>buttons.map(button=>{
    const {x,y,width,height}=button.getBoundingClientRect();
    return [x,y,width,height];
  }));
  const duringBreak=await positions();
  assert.ok(await page.locator('#holiday-banner').isVisible());
  assert.ok(await skill.isVisible()&&await skill.isDisabled());
  assert.equal(await skill.locator('small').innerText(),'Залп');
  assert.ok(await page.evaluate(()=>document.querySelector('#break-note strong').textContent.includes(
    document.getElementById('skill-time').textContent+' с')));
  const [x,y,w,h]=duringBreak[0];
  const tapSkill=()=>page.touchscreen.tap(x+w/2,y+h/2);
  await tapSkill();
  await page.locator('#break-note').waitFor({state:'hidden'});
  assert.deepEqual(await positions(),duringBreak,'Wave change shifted the touch targets');
  assert.ok(await skill.isEnabled()&&await page.locator('#touch-skill.ready').isVisible());
  await tapSkill();
  await page.locator('#touch-skill[aria-disabled=true]').waitFor({timeout:3000});
  assert.ok(Number(await page.locator('#skill-time').textContent())>0);
  assert.deepEqual(await positions(),duringBreak,'Cooldown shifted the touch targets');
  console.log(engine.name(),'Santa, wave change and skill tap OK');
  assert.deepEqual(errors,[]);
}finally{
  await browser?.close();
  await server.close();
}
