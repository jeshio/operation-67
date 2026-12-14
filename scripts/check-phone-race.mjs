import assert from 'node:assert/strict';
import { chromium, webkit } from '@playwright/test';
import { createServer } from 'vite';

const engine=process.argv[2]==='webkit'?webkit:chromium;
const server=await createServer({envFile:false,server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;
try{
  await server.listen();
  const base='http://127.0.0.1:'+server.httpServer.address().port+'/qa-interface.html?case=race';
  browser=await engine.launch(engine===webkit?{}:{channel:'chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:645}});
  const errors=[];
  page.on('pageerror',err=>{console.log(err.message);errors.push(err.message)});
  for(const [name,params] of [['yard','&stop=0'],['prize','&prize'],['boss','&lane=3&stop=3&far'],['return','&lane=3&stop=3&far&clear'],['landscape','&stop=1&lane=0&far']]){
    if(name==='landscape')await page.setViewportSize({width:844,height:390});
    await page.goto(base+params);
    await page.waitForFunction(()=>document.querySelector('#layout-report')?.textContent,undefined,{timeout:12000});
    await page.addStyleTag({content:'#app>details{display:none}'});
    await page.evaluate(async()=>{await document.fonts.ready;await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame)});
    await page.screenshot({path:'test-artifacts/cart-'+engine.name()+'-'+name+'.png'});
    const info=await page.evaluate(()=>{
      const {stats,free,player}=JSON.parse(document.querySelector('#layout-report').textContent);
      const el=document.querySelector('#point-marker'),r=el.getBoundingClientRect();
      return {text:el.innerText,visible:!!r.width,boss:el.classList.contains('race-boss-target'),
        fits:r.left>=0&&r.right<=innerWidth&&r.top>=free.top-1&&r.bottom<=free.bottom+1,
        bars:document.querySelector('#boss-bars').innerText,free,player,draws:stats.drawCalls};
    });
    console.log(name,info);
    assert.equal(await page.locator('#net-race-positions span').count(),4);
    if(name==='boss'||name==='landscape'){
      assert(info.boss&&info.visible&&info.fits);
      assert.match(info.text,/БОСС · \d+ м/);
    }
    if(name==='return')assert(info.visible&&!info.boss&&info.text.includes('⚑'));
    if(name==='prize')assert.match(await page.locator('#point-help').textContent(),/Форсаж в центре/);
    if(name==='yard')assert.match(info.bars,/Заслон/i);
  }
  assert.deepEqual(errors,[]);
}finally{
  await browser?.close();
  await server.close();
}
