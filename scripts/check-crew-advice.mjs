import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {createGameServer} from '../dist-server/index.js';
const app=createGameServer({origins:[],production:false,qa:false});
await app.listen(0);
const url='http://127.0.0.1:'+app.http.address().port;
let browser;
try{
  browser=await chromium.launch({channel:'chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const errors=[],pages=[];
  for(let i=0;i<2;i++){
    const page=await browser.newPage({viewport:i?{width:360,height:640}:{width:1120,height:740},hasTouch:!!i});
    pages.push(page);
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(15000);
    await page.addInitScript(i=>localStorage.setItem('roma-online-profile',JSON.stringify({role:'assault',name:'Игрок '+i,nameConfirmed:true})),i);
    await page.goto(url);
    await page.locator(i?'#code-entry':'#online-entry').click();
    if(i){
      await page.locator('#net-code').fill(await pages[0].locator('#room-digits').innerText());
      await page.locator('#net-join').click();
    }else await page.locator('#net-confirm-create').click();
    await page.locator('#lobby-role .crew-advice').waitFor();
  }
  for(const page of pages){
    await page.locator('#lobby-role [data-role=assault][data-taken="2"]').waitFor();
    assert.equal(await page.locator('#lobby-role .suggested').count(),2);
  }
  await pages[1].locator('#lobby-role [data-role=guardian]').click();
  for(const page of pages){
    const advice=page.locator('.crew-advice');
    await advice.getByText(/Слаженность · 2/).waitFor();
    assert.match(await advice.innerText(),/Заряд \+5%/);
    await advice.locator('summary').click();
    assert.match(await advice.innerText(),/Защитник.*Штурмовик|Штурмовик.*Защитник/);
    assert.equal(await advice.locator('.pair-copy b').innerText(),'Пробитие');
    assert.match(await advice.locator('.crew-effect').innerText(),/пробивает две цели/);
    assert.ok(await advice.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  }
  await pages[1].screenshot({path:'test-artifacts/crew-advice.png'});
  assert.deepEqual(errors,[]);
  console.log('PASS duplicate picks, recommendations and live combo on both devices');
}finally{await browser?.close();await app.close();}
