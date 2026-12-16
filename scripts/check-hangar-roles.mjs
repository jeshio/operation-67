import {chromium,webkit} from '@playwright/test';
import {createServer} from 'vite';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const engine=process.argv.includes('webkit')?webkit:chromium;
const server=await createServer({envFile:false,server:{host:'127.0.0.1',port:0,hmr:false}});
const out='test-artifacts/hangar-'+engine.name();
const errors=[];
// This runs in an isolated page. Show the optional buttons without joining a room.
function measure(){
  const get=s=>document.querySelector(s);
  const box=s=>get(s).getBoundingClientRect();
  const issues=[];
  function checkLayout(extra){
    const controls='#hangar-role button,#menu-settings,#quick-entry,#resume-entry:not([hidden]),.hangar-rooms button:not([hidden]),#skin-picker button';
    for(const item of document.querySelectorAll(controls)){
      const r=item.getBoundingClientRect();
      if(r.left<0||r.top<0||r.right>innerWidth+1||r.bottom>innerHeight+1||
          !item.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))
        issues.push(extra+(item.id||item.dataset.role||item.dataset.skin));
    }
    if(box('#hangar-role').top<box('.hangar-header').bottom-1)issues.push(extra+'header');
    if(box('#hangar-preview').height<40)issues.push(extra+'preview');
    if(box('.hangar-rooms').bottom>innerHeight+1)issues.push(extra+'rooms');
  }
  checkLayout('');
  const options=[get('#resume-entry'),get('#eclipse-entry')];
  const hidden=options.map(el=>el.hidden);
  options.forEach(el=>el.hidden=false);
  checkLayout('extra ');
  options.forEach((el,i)=>el.hidden=hidden[i]);
  if(box('#compare-roles').height<44||parseFloat(getComputedStyle(get('#compare-roles')).fontSize)<13)
    issues.push('small action');
  for(const el of document.querySelectorAll('#hangar-role, .role-heading, .tank-attribute, .role-abilities>div, #hangar-role button'))
    if(el.scrollWidth>el.clientWidth+1)issues.push(el.className||el.id||el.dataset.role);
  if(box('.hangar-stats').right>box('#hangar-role').right)issues.push('overflow');
  const attributes=[...document.querySelectorAll('.tank-attribute')];
  const stats=attributes.map(item=>{
    const value=item.querySelector('strong');
    if(!value.getBoundingClientRect().width)issues.push('hidden stat');
    return item.querySelector('span').textContent+' '+value.textContent;
  });
  if(innerHeight>317&&attributes.some(item=>item.offsetTop!==attributes[0].offsetTop))
    issues.push('attributes wrap');
  return {issues,stats,
    card:Math.round(box('#hangar-role').height),abilities:box('.role-abilities').height>0};
}

let browser;
try{
  await mkdir(out,{recursive:true});
  await server.listen();
  const url='http://127.0.0.1:'+server.httpServer.address().port;
  browser=await engine.launch(engine===webkit?{}:{channel:'chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({hasTouch:true,isMobile:true,deviceScaleFactor:1});
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url);
  await page.locator('#hangar-role').waitFor();
  const values=(hp,speed,damage,support)=>['Броня '+hp,'Скорость '+speed+'%','Урон '+damage+'/10','Помощь '+support+'/10'];
  const tanks={assault:values(100,100,10,3),guardian:values(160,85,5,10),scout:values(80,130,6,8),
    artillery:values(85,90,9,5),engineer:values(90,100,5,10)};
  const sizes=[[1280,720],[390,844],[320,568],[568,320],[667,275],[844,390],[1440,900],[1024,768],
    [390,645],[360,740],[768,1024],[900,600],[915,412],[740,360],[800,450],[1024,660],[375,667],
    [812,375],[640,384],[1280,800],[1280,640],[414,896],[1180,820],[568,275],[1366,768],[360,800],
    [1536,864],[1366,690],[1024,600],[932,480],[390,700],[320,640],[1920,1080],[1048,1201]];
  for(const [width,height] of sizes){
    await page.setViewportSize({width,height});
    await page.waitForFunction(()=>document.querySelector('#app').clientHeight===innerHeight);
    const cards=[];
    for(const [role,stats] of Object.entries(tanks)){
      await page.locator('#hangar-role [data-role='+role+']').tap();
      const metrics=await page.evaluate(measure);
      assert.deepEqual(metrics.stats,stats,role+' '+width+'x'+height);
      if(metrics.issues.length)errors.push([width,height,role,...metrics.issues]);
      cards.push(metrics.card);
      if(role==='engineer'||role==='assault'&&[1280,390,320].includes(width)||role==='artillery'&&[568,390].includes(width)){
        // The WebGL preview updates on the next frame after a role change.
        await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
        await page.screenshot({path:out+'/'+width+'-'+height+'-'+role+'.png'});
        if(role==='engineer'&&[1280,390,568,320].includes(width)){
          await page.locator('#compare-roles').tap();
          await page.locator('.role-card[data-choice=engineer][aria-pressed=true]').waitFor();
          assert.equal(await page.locator('.role-card meter').count(),20);
          assert.equal(await page.locator('.selected-abilities').isVisible(),!metrics.abilities);
          const comparison=await page.locator('.role-card').evaluateAll(cards=>Object.fromEntries(cards.map(card=>
            [card.dataset.choice,[...card.querySelectorAll('meter')].map(m=>m.getAttribute('aria-label')+' '+m.getAttribute('aria-valuetext'))])));
          assert.deepEqual(comparison,tanks);
          await page.screenshot({path:out+'/'+width+'-'+height+'-guide.png'});
          await page.locator('.role-guide .guide-close').tap();
        }
      }
    }
    if(Math.max(...cards)-Math.min(...cards)>1)errors.push([width,height,'card changed height',cards]);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS hangar sizes and roles',engine.name(),sizes.length);
}finally{await browser?.close();await server.close();}
