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
  for(const scene of ['phone','roles']){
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
        for(const id of ['move-stick','aim-stick','touch-skill','touch-dash','touch-power','touch-power-name','district-map']){
          const el=document.getElementById(id),r=el.getBoundingClientRect();
          if(!r.width||!r.height||r.left<side-1||r.right>innerWidth-side+1||r.top<0||r.bottom>innerHeight-bottom+1)
            issues.push(id+' clipped or missing');
          for(const [other,b] of boxes){
            if(r.left<b.right&&b.left<r.right&&r.top<b.bottom&&b.top<r.bottom)issues.push(id+' overlaps '+other);
          }
          boxes.push([id,r]);
          if(id==='district-map'||id==='touch-power-name')continue;
          if(Math.min(r.width,r.height)<44||!el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)))
            issues.push(id+' touch target');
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
