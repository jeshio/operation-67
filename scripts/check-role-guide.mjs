import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
import {createServer} from 'vite';

const vite=await createServer({envFile:false,server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;
try{
  await vite.listen();
  const url='http://127.0.0.1:'+vite.httpServer.address().port;
  browser=await chromium.launch({channel:'chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const errors=[];
  for(const [width,height] of [[320,568],[844,390],[1280,800]]){
    const mobile=width<1000;
    const page=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile});
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(12000);
    await page.goto(url);
    await page.locator('#compare-roles').waitFor();
    assert.equal(await page.locator('#hangar-role [aria-pressed=true]').count(),0);
    await page.locator('#quick-entry').click();
    const cards=page.locator('.role-guide [data-choice]');
    await cards.first().waitFor();
    assert.equal(await cards.count(),5);
    assert.equal(await cards.locator('meter').count(),20);
    assert.ok(await cards.evaluateAll(cards=>cards.every(b=>b.scrollWidth<=b.clientWidth+1)));
    await page.screenshot({path:'test-artifacts/role-guide-'+width+'.png'});
    await page.keyboard.press('Escape');
    await page.locator('.role-guide').waitFor({state:'detached'});
    await page.goto(url+'/?room=0042&match=demo');
    await page.locator('[data-choice=engineer]').click();
    assert.equal(await page.locator('#net-code').inputValue(),'0042');
    await page.goto(url);
    await page.locator('#hangar-role [data-role=engineer][aria-pressed=true]').waitFor();
    await page.locator('#quick-entry').click();
    await page.locator('#net-name').waitFor();
    await page.close();
  }
  // Exercise the standalone Eclipse planner without waiting for an unlocked account.
  const planner=await browser.newPage({viewport:{width:360,height:640},hasTouch:true});
  planner.on('pageerror',e=>errors.push(e.message));
  await planner.goto(url);
  await planner.locator('#compare-roles').waitFor();
  await planner.evaluate(async()=>{
    const {ChallengeLobby}=await import('/src/challenge-lobby.ts');
    const root=document.createElement('div');
    const overlay=document.createElement('div');overlay.id='net-overlay';
    overlay.style.zIndex='100';
    const card=document.createElement('div');card.className='net-card night-lobby';
    document.body.append(overlay);overlay.append(card);card.append(root);
    root.id='challenge';
    const room={matchId:'night',revision:1,countdown:40,players:['guardian','guardian','engineer','scout']
      .map((role,i)=>({role,name:'P'+i,id:-i-1,present:true,connected:true,foreground:true}))};
    const lobby=new ChallengeLobby(root,{room,id:-1,selectPlan(){}},{favorites:{}});
    lobby.update(room,true);
  });
  const panel=planner.locator('#challenge');
  await panel.locator('[data-role=guardian][data-taken="2"]').waitFor();
  await panel.locator('[data-role=artillery].suggested').click();
  assert.match(await panel.locator('.crew-advice').innerText(),/Заряд \+15%/);
  await panel.locator('summary').click();
  assert.match(await panel.locator('.crew-advice').innerText(),/Грозовые дроны/);
  assert.equal(await panel.locator('.crew-pairs .pair-copy').count(),6);
  assert.equal(await panel.locator('.crew-pairs .crew-effect').count(),6);
  assert.ok(await panel.locator('.crew-pairs').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await planner.close();
  assert.deepEqual(errors,[]);
  console.log('PASS first choice, quick entry, invitation, persisted role, phone, desktop and Eclipse planner');
}finally{await browser?.close();await vite.close();}
