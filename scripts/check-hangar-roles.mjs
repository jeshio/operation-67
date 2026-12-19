import {chromium,webkit} from '@playwright/test';
import {createServer} from 'vite';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const engine=process.argv.includes('webkit')?webkit:chromium;
const server=await createServer({envFile:false,cacheDir:'node_modules/.vite-hangar',optimizeDeps:{entries:['index.html']},server:{host:'127.0.0.1',port:0,hmr:false}});
const out='test-artifacts/hangar-'+engine.name();
const errors=[];
// This runs in an isolated page. Show the optional buttons without joining a room.
function measure(){
  const get=s=>document.querySelector(s);
  const box=s=>get(s).getBoundingClientRect();
  const issues=[];
  function checkLayout(extra){
    const controls='#menu button:not([hidden])';
    for(const item of document.querySelectorAll(controls)){
      const r=item.getBoundingClientRect();
      if(!r.width&&item.matches('[data-topic]')&&get('#hangar-role').dataset.job==='recruit')continue;
      if(r.left<0||r.top<0||r.right>innerWidth+1||r.bottom>innerHeight+1||
          !item.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))
        issues.push(extra+(item.id||item.dataset.role||item.dataset.skin||'topic '+item.dataset.topic));
      if(item.scrollWidth>item.clientWidth+1)issues.push(extra+'overflow '+(item.id||item.dataset.role||item.dataset.topic));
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
  const recruit=get('#hangar-role').dataset.job==='recruit';
  if(recruit?box('.next-role').height<36:box('#role-details').height<36||get('#role-details').getAttribute('aria-label')!=='Характеристики')
    issues.push('tank details');
  if(box('#compare-roles').height<44||parseFloat(getComputedStyle(get('#compare-roles')).fontSize)<13)
    issues.push('small action');
  if(box('.hangar-logo').right>box('.hangar-tools').left)issues.push('logo');
  if(box('.role-heading').right>box('.hangar-topics').left+1&&box('.role-heading').bottom>box('.hangar-topics').top)
    issues.push('title');
  if(get('#menu').scrollWidth>get('#menu').clientWidth+1)issues.push('menu width');
  const topics=[...document.querySelectorAll('#menu [data-topic]')];
  if(topics.length!==4||topics.some(b=>b.getAttribute('aria-haspopup')!=='dialog'))issues.push('missing topic');
  if(!recruit&&(get('.combo-heading small').textContent!=='4'||!get('.combo-example b').textContent))issues.push('pair');
  return {issues,card:Math.round(box('#hangar-role').height),name:get('.role-heading strong').textContent,
    skill:get('.tank-chapters [data-topic="1"] small').textContent,role:get('#hangar-role [aria-pressed=true]')?.dataset.role};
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
  const tanks={recruit:values(100,100,5,0),assault:values(100,100,10,3),guardian:values(160,85,5,10),scout:values(80,130,6,8),
    artillery:values(85,90,9,5),engineer:values(90,100,5,10)};
  const sizes=[[1280,720],[390,844],[320,568],[568,320],[667,275],[844,390],[1440,900],[1024,768],
    [390,645],[360,740],[768,1024],[900,600],[915,412],[740,360],[800,450],[1024,660],[375,667],
    [812,375],[640,384],[1280,800],[1280,640],[414,896],[1180,820],[568,275],[1366,768],[360,800],
    [1536,864],[1366,690],[1024,600],[932,480],[390,700],[320,640],[1920,1080],[1048,1201]];
  await page.locator('#hangar-role .boss-portrait').evaluateAll(images=>Promise.all(images.map(img=>img.decode())));
  assert.equal(await page.locator('#hangar-role .boss-portrait').count(),5);
  for(const [width,height] of sizes){
    await page.setViewportSize({width,height});
    await page.waitForFunction(()=>document.querySelector('#app').clientHeight===innerHeight);
    const {issues}=await page.evaluate(measure);
    if(issues.length)errors.push([width,height,'locked',issues]);
  }
  await page.evaluate(()=>localStorage.setItem('roma-online-v1',JSON.stringify({clearedWave:55})));
  await page.reload();
  await page.locator('#hangar-role').waitFor();
  assert.equal(await page.locator('#hangar-role .boss-portrait').count(),0);
  for(const [width,height] of sizes){
    await page.setViewportSize({width,height});
    await page.waitForFunction(()=>document.querySelector('#app').clientHeight===innerHeight);
    const cards=[];
    for(const [role,stats] of Object.entries(tanks)){
      await page.locator('#hangar-role [data-role='+role+']').tap();
      const metrics=await page.evaluate(measure);
      assert.equal(metrics.role,role);
      assert.ok(metrics.name&&(role==='recruit'||metrics.skill.includes(' · ')));
      if(metrics.issues.length)errors.push([width,height,role,...metrics.issues]);
      cards.push(metrics.card);
      if(role==='engineer'||role==='assault'&&[1280,390,320].includes(width)||role==='artillery'&&[568,390].includes(width)){
        // The WebGL preview updates on the next frame after a role change.
        await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
        await page.screenshot({path:out+'/'+width+'-'+height+'-'+role+'.png'});
        if(role==='engineer'&&[1280,390,568,320].includes(width)){
          await page.locator('#compare-roles').tap();
          await page.locator('.role-card[data-choice=engineer][aria-pressed=true]').waitFor();
          assert.equal(await page.locator('.role-card meter').count(),24);
          assert.equal(await page.locator('.selected-abilities').isVisible(),width>height&&height<=383);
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
  if(errors.length)console.error(JSON.stringify(errors));
  assert.deepEqual(errors,[]);
  console.log('PASS hangar sizes and roles',engine.name(),sizes.length);
}finally{await browser?.close();await server.close();}
