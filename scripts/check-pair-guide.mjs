import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium,webkit } from '@playwright/test';
import { createServer } from 'vite';

const engine=process.argv.includes('webkit')?webkit:chromium;
const vite=await createServer({envFile:false,server:{host:'127.0.0.1',port:0,hmr:false}});
const out='test-artifacts/pairs-'+engine.name();
let browser;
try{
  await mkdir(out,{recursive:true});
  await vite.listen();
  const url='http://127.0.0.1:'+vite.httpServer.address().port;
  browser=await engine.launch(engine===webkit?{}:{channel:'chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const errors=[];
  const page=await browser.newPage({viewport:{width:1280,height:800},hasTouch:true,reducedMotion:'reduce'});
  page.on('pageerror',error=>errors.push(error.message));
  page.setDefaultTimeout(10000);
  await page.goto(url);
  const guide=page.locator('.role-guide');
  const open=()=>page.locator('#compare-roles').click();
  const pairs=guide.locator('[data-pair]');
  const shot=name=>page.screenshot({path:out+'/'+name+'.png'});
  const check=async()=>{
    assert.ok(await guide.evaluate(dialog=>dialog.scrollWidth<=dialog.clientWidth+1&&
      [...dialog.querySelectorAll('button,.pair-stage,.pair-tank,.pair-copy')].every(el=>
        !el.offsetWidth||el.scrollWidth<=el.clientWidth+1)),JSON.stringify(page.viewportSize()));
  };
  await open();
  await page.keyboard.press('ArrowRight');
  await guide.locator('#pairs-panel').waitFor();
  assert.equal(await pairs.count(),10);
  await guide.locator('[data-pair="9"]').click();
  assert.match(await guide.locator('.pair-scene').innerText(),/Раскол льда/);
  await page.keyboard.press('Escape');
  await guide.waitFor({state:'detached'});
  assert.equal(await page.locator('#hangar-role [aria-pressed=true]').count(),0);
  for(const role of ['engineer','scout','assault','artillery','guardian']){
    await page.locator('#hangar-role [data-role='+role+']').click();
    await open();
    await guide.locator('#pairs-tab').click();
    assert.equal(await pairs.count(),4);
    const name=await page.locator('.role-heading strong').textContent();
    for(const pair of await pairs.all()){
      await pair.click();
      assert.equal(await guide.locator('.pair-stage b').first().textContent(),name);
      assert.equal(await guide.locator('.pair-scene h3').textContent(),await pair.locator('b').textContent());
      assert.equal(await guide.locator('.pair-list [aria-pressed=true]').count(),1);
    }
    if(role==='guardian')break;
    await guide.locator('.guide-close').click();
    await guide.waitFor({state:'detached'});
  }
  for(const [width,height] of [[1280,800],[390,844],[320,568],[844,390],[568,320],[667,275]]){
    await page.setViewportSize({width,height});
    await guide.locator('[data-pair="0"]').tap();
    await shot(width+'-mine');
    await check();
    await guide.locator('[data-filter=all]').tap();
    assert.equal(await pairs.count(),10);
    await guide.evaluate(el=>el.scrollTop=0);
    await shot(width+'-all');
    await check();
    await guide.locator('[data-pair="8"]').tap();
    assert.match(await guide.locator('.pair-scene').innerText(),/Точное уничтожение/);
    assert.match(await guide.locator('.pair-rule').innerText(),/Разрушителя брони/);
    await check();
    await guide.locator('[data-pair="3"]').tap();
    assert.match(await guide.locator('.pair-rule').innerText(),/14 м/);
    assert.match(await guide.locator('.pair-scene').innerText(),/Грозовые дроны/);
    await shot(width+'-storm');
    await guide.locator('[data-filter=mine]').tap();
    assert.equal(await pairs.count(),4);
    await guide.locator('#roles-tab').tap();
    await shot(width+'-roles');
    await check();
    await guide.locator('#pairs-tab').tap();
  }
  await guide.locator('.guide-close').tap();
  await guide.waitFor({state:'detached'});
  assert.equal(await page.locator('#hangar-role [aria-pressed=true]').getAttribute('data-role'),'guardian');
  assert.deepEqual(errors,[]);
  console.log('PASS pair guide, all roles, filters, keyboard, mobile layout and unchanged choice',engine.name());
}finally{await browser?.close();await vite.close();}
