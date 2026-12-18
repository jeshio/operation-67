// Keep a frame still while checking the HUD at small sizes. For moving attacks
// and host/client agreement use check-campaign.mjs.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from '@playwright/test';
import {createServer} from 'vite';

const dir='test-artifacts/campaign';
mkdirSync(dir,{recursive:true});
const server=await createServer({envFile:false,optimizeDeps:{entries:['qa-interface.html','qa-eclipse.html']},
  server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;
try{
  await server.listen();
  const base='http://127.0.0.1:'+server.httpServer.address().port+'/';
  browser=await chromium.launch({channel:'chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  for(const [width,height] of [[360,500],[667,375],[1280,720]]){
    const mobile=width<900,errors=[];
    const page=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile});
    page.on('pageerror',e=>errors.push(e.message));
    for(const reduced of [false,true]){
      await page.emulateMedia({reducedMotion:reduced?'reduce':'no-preference'});
      const tag=width+'-'+(reduced?'reduced':'full');
      for(const scene of ['boss','final']){
        await page.goto(base+'qa-interface.html?arena=0&case='+scene+(mobile?'':'&desktop=1'));
        await page.waitForFunction(()=>document.querySelector('#layout-report')?.textContent);
        const bar=page.locator('.boss-bar:visible');
        await bar.waitFor({timeout:7000});
        assert.equal(await bar.count(),1);
        const box=await bar.boundingBox();
        const info=await page.locator('#layout-report').evaluate(el=>JSON.parse(el.textContent));
        const text=await bar.innerText();
        console.log(tag,scene,JSON.stringify({box,text,draws:info.stats.drawCalls,particles:info.stats.particles}));
        await page.screenshot({path:dir+'/'+tag+'-'+scene+'.png'});
        assert.ok(box.x>=0&&box.y>=0&&box.x+box.width<=width+1&&box.y+box.height<=height);
        assert.ok(info.player.y>box.y+box.height);
        assert.ok(await bar.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      }
      await page.goto(base+'qa-eclipse.html?wave=65');
      const sound=page.locator('#practice-sound');
      if(reduced)await sound.click();
      assert.equal(await sound.innerText(),reduced?'Звук выключен':'Звук включён');
      await page.click('[data-start=campaign]');
      await page.waitForFunction(()=>document.querySelector('#world-hint')?.textContent.includes('Диверсия'));
      await page.screenshot({path:dir+'/'+tag+'-65.png'});
    }
    assert.deepEqual(errors,[]);
    await page.close();
  }
}finally{
  await browser?.close();
  await server.close();
}
