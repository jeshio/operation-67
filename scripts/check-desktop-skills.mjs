// Exercise real mouse button transitions against the local skill fixture.
import assert from 'node:assert/strict';
import { chromium, webkit } from '@playwright/test';
import { createServer } from 'vite';

const engine=process.argv[2]==='webkit'?webkit:chromium;
const server=await createServer({envFile:false,server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;
try{
  await server.listen();
  const url='http://127.0.0.1:'+server.httpServer.address().port;
  browser=await engine.launch(engine===webkit?{}:{channel:'chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1100,height:720}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const load=async role=>{
    await page.goto(url+'/qa-interface.html?case=skill&desktop=1&arena=0&freeze&role='+role);
    await page.waitForFunction(()=>document.querySelector('#layout-report')?.textContent);
    await page.mouse.move(720,310);
  };
  const read=()=>page.evaluate(async()=>{
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    return JSON.parse(document.querySelector('#layout-report').textContent);
  });
  const mouse=page.mouse,right={button:'right'};
  await load('assault');
  await mouse.down();
  const aiming=await read();
  assert(aiming.input.fire);
  await mouse.down(right);
  await mouse.move(750,325,{steps:4});
  const charging=await read();
  assert(charging.input.fire&&charging.field&&!charging.slug,'one press starts charging during continuous fire');
  assert.equal(aiming.guidance,false,'no area marker when aiming the cannon');
  assert.equal(charging.guidance,false,'no area marker while charging');
  await mouse.up(right);
  assert((await read()).input.fire);
  await mouse.down(right);
  const shot=await read();
  assert(shot.input.fire&&shot.slug&&!shot.field,'second press fires the breaker early');
  await mouse.up();
  assert(!(await read()).input.fire,'releasing left stops fire even while right is down');
  await mouse.up(right);

  await load('artillery');
  await mouse.down(right);
  assert((await read()).field,'right alone casts the skill');
  await mouse.down();
  const aimingShell=await read();
  assert(aimingShell.input.fire&&aimingShell.guidance,'artillery keeps its area marker and can start firing second');
  await mouse.up(right);
  assert((await read()).input.fire);
  await mouse.up();
  assert(!(await read()).input.fire);
  assert.deepEqual(errors,[]);
  console.log(engine.name(),'desktop aim and simultaneous mouse buttons passed');
}finally{
  await browser?.close();
  await server.close();
}
