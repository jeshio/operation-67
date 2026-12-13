// Local mobile WebKit / Chromium regression. No real accounts or public rooms.
import assert from 'node:assert/strict';
import {chromium,webkit} from '@playwright/test';
import {createServer} from 'vite';

const engine=process.argv[2]==='webkit'?webkit:chromium;
const server=await createServer({envFile:false,server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;
try{
  await server.listen();
  browser=await engine.launch(engine===webkit?{}:{channel:'chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:645}});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.addInitScript(()=>{
    // Sample a real output signal, independently of AudioContext.state.
    const connect=AudioNode.prototype.connect;
    let analyser;
    AudioNode.prototype.connect=function(destination,...args){
      const result=connect.call(this,destination,...args);
      if(destination===this.context.destination){
        window.ctx=this.context;
        analyser??=this.context.createAnalyser();
        analyser.fftSize=8192;
        connect.call(this,analyser);
      }
      return result;
    };
    const data=new Float32Array(8192);
    setInterval(()=>{
      if(!analyser||window.signal)return;
      analyser.getFloatTimeDomainData(data);
      if(data.some(sample=>Math.abs(sample)>.025))window.signal=true;
    },25);
  });
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/?qa&touch');
  const tap=id=>page.locator('#'+id).tap();
  await page.waitForSelector('#qa-panel');
  await tap('menu-settings');
  for(const id of ['music','narrator','sound'])await tap(id);
  assert(await page.locator('#sound-check').isDisabled());
  await tap('sound');
  await tap('sound-check');
  await page.waitForFunction(()=>window.signal===true,null,{timeout:6000});
  await page.waitForFunction(()=>window.ctx.state==='suspended');
  await tap('settings-close');
  await page.locator('#qa-panel summary').tap();
  await page.getByRole('button',{name:'Лазер: Поле',exact:true}).tap();
  await page.evaluate(()=>{
    [...document.querySelectorAll('#qa-buttons button')].find(el=>el.textContent==='Отпустить прицел').click();
    document.querySelector('#qa-panel').hidden=true;
  });
  await page.waitForFunction(()=>window.ctx.state==='running'&&document.body.dataset.phase==='playing');
  await page.evaluate(()=>window.ctx.suspend());
  await page.waitForSelector('#audio-retry');
  await tap('move-stick');
  await page.waitForFunction(()=>window.ctx.state==='running'&&document.querySelector('#audio-retry').hidden);
  await page.evaluate(()=>{
    window.signal=false;
    const damage=document.querySelector('#damage-flash');
    new MutationObserver(()=>{if(+damage.style.opacity>.2)window.hit=true;}).observe(damage,{attributes:true});
    [...document.querySelectorAll('#qa-buttons button')].find(el=>el.textContent==='Урон 55').click();
  });
  await page.waitForFunction(()=>window.hit,null,{timeout:6000});
  await page.waitForFunction(()=>window.signal,null,{timeout:6000});
  await page.waitForFunction(()=>document.querySelector('#damage-flash').style.opacity==='0');
  assert.deepEqual(errors,[]);
  console.log(engine.name(),'PASS: muted channels, audible preview signal, in-game resume on touch, armor impact and fade');
}finally{
  await browser?.close();
  await server.close();
}
