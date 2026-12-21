// Run after pnpm verify. Use only the local game server and fresh browser contexts.
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { createGameServer } from '../dist-server/index.js';

const server=createGameServer({origins:[],production:false,qa:false});
await server.listen(0,'127.0.0.1');
const url='http://127.0.0.1:'+server.http.address().port;
async function waitForBattle(page){
  // SwiftShader can stall the host long enough to offer a resume during startup.
  await page.locator('#pause').waitFor({timeout:35000});
  await page.waitForFunction(()=>{
    const resume=document.querySelector('#net-back:enabled');
    if(resume?.offsetWidth)resume.click();
    return document.querySelector('#battle-camera')?.offsetWidth>0;
  },null,{timeout:35000});
}

async function checkIndependentViews(browser){
  const host=await browser.newPage({viewport:{width:1024,height:640}});
  const guest=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors=[];
  for(const page of [host,guest]){
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(name=>{
      localStorage.setItem('roma-online-profile',JSON.stringify({name,role:'recruit',nameConfirmed:true}));
    },page===host?'Север':'Иней');
    await page.goto(url);
  }
  await host.locator('#online-entry').click();
  await host.locator('#net-confirm-create').click();
  await host.locator('#lobby-role').waitFor();
  await guest.locator('#code-entry').tap();
  await guest.locator('#net-code').fill(await host.locator('#room-digits').innerText());
  await guest.locator('#net-join').tap();
  await guest.locator('#lobby-role').waitFor();
  await host.locator('#net-start').click();
  await Promise.all([host,guest].map(waitForBattle));
  const modes=async()=>Promise.all([host,guest].map(p=>p.locator('#battle-camera').getAttribute('data-mode')));
  // A primary touch switches views on the synthesized click, which can arrive
  // after tap() resolves when both clients are rendering a battle.
  const switchGuest=async mode=>{
    await guest.locator('#battle-camera').tap();
    await guest.locator('#battle-camera[data-mode='+mode+']').waitFor({timeout:3000});
  };
  assert.deepEqual(await modes(),['chase','chase']);
  await switchGuest('classic');
  assert.deepEqual(await modes(),['chase','classic']);
  await host.keyboard.press('c');
  assert.deepEqual(await modes(),['classic','classic']);
  await switchGuest('chase');
  assert.deepEqual(await modes(),['classic','chase']);
  assert.deepEqual(errors,[]);
  await Promise.all([guest.close(),host.close()]);
  console.log('PASS independent cameras for a fresh host and a first-time guest joining by code');
}
let browser;
try{
  browser=await chromium.launch({channel:'chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  await checkIndependentViews(browser);
  for(const [width,height] of [[844,390],[390,844],[1280,720]]){
    const touch=width<1000;
    const page=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:1});
    page.setDefaultTimeout(20000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,180));});
    await page.addInitScript(()=>{
      localStorage.setItem('roma-online-profile',JSON.stringify({name:'Снежок',skin:2,role:'recruit',nameConfirmed:true}));
    });
    await page.goto(url);
    const button=page.locator('#battle-camera');
    const press=target=>touch?target.tap():target.click();
    await page.locator('#online-entry').waitFor();
    assert(await button.isHidden());
    for(const id of ['online-entry','net-confirm-create','net-start'])await press(page.locator('#'+id));
    await waitForBattle(page);
    const check=async mode=>{
      await page.locator('#battle-camera[data-mode='+mode+']').waitFor();
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      await page.screenshot({path:'test-artifacts/battle-camera/game-'+width+'-'+mode+'.jpg',quality:88});
      const hit=await button.evaluate(el=>{
        const r=el.getBoundingClientRect(),target=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
        if(r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&el.contains(target))return true;
        return {rect:r.toJSON(),target:target?.id,classes:document.body.className,controls:document.body.dataset.controls};
      });
      assert.equal(hit,true,width+' '+mode+' '+JSON.stringify(hit));
    };
    await check('chase');
    if(touch)assert(await page.locator('#aim-stick').isHidden());
    await press(button);
    await check('classic');
    if(!touch){
      await page.keyboard.down('w');
      await page.mouse.move(width*.57,height*.45);
      await page.mouse.down();
      await page.keyboard.down('c');
      await page.keyboard.down('c'); // auto-repeat must not advance twice
      await page.keyboard.up('c');
    }
    if(touch){
      // A finger on each stick, then a third finger switches the camera.
      const session=await page.context().newCDPSession(page);
      const points=[];
      for(const [id,selector,dx,dy] of [[1,'#move-stick',0,-32],[2,'#aim-stick',30,-24],[3,'#battle-camera',0,0]]){
        const r=await page.locator(selector).boundingBox();
        points.push({id,x:r.x+r.width/2+dx,y:r.y+r.height/2+dy});
        await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points});
        if(id===2)assert.equal(await page.locator('.stick.engaged').count(),2);
      }
      await check('chase');
      assert.equal(await page.locator('.stick.engaged').count(),1);
      assert(await page.locator('#aim-stick').isHidden());
      await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      const move=points[0],aim={id:4,x:width*.25,y:height*.48};
      await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[move,aim]});
      await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[move,{...aim,x:width*.73}]});
      assert.equal(await page.locator('#move-stick.engaged').count(),1);
      await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await session.detach();
    }else{
      await check('chase');
      await page.mouse.up();
      await page.keyboard.up('w');
    }
    if(touch)await press(button);
    else{
      assert(await page.evaluate(()=>document.pointerLockElement?.matches('#arena canvas')),'windowed chase captures the mouse');
      await page.keyboard.press('c');
      await page.waitForFunction(()=>!document.pointerLockElement);
    }
    await page.locator('#battle-camera[data-mode=classic]').waitFor();
    if(touch)assert(await page.locator('#aim-stick').isVisible());
    await press(page.locator('#pause'));
    await page.locator('#net-overlay').waitFor();
    await page.keyboard.press('c');
    assert.equal(await button.getAttribute('data-mode'),'classic');
    assert(await button.isHidden());
    await press(page.locator('#net-back'));
    await button.waitFor();
    assert.equal(await button.getAttribute('data-mode'),'classic');
    assert.deepEqual(errors,[]);
    console.log('PASS',width,height,'chase by default, both switches, held controls, menu and resume');
    await page.close();
  }
}finally{
  await browser?.close();
  await server.close();
}
