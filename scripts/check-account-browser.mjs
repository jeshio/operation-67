import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {createGameServer} from '../dist-server/index.js';

const app=createGameServer({origins:[],production:false,qa:false});
await app.listen(0);
const url='http://127.0.0.1:'+app.http.address().port;
let browser;
try{
  browser=await chromium.launch({channel:'chromium',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
  const page=await ctx.newPage(),errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.setDefaultTimeout(12000);
  await page.goto(url);
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  const panel=page.locator('.account-panel');
  const menu=page.locator('#account-open');
  const cloudOnly=async dialog=>{
    await dialog.getByRole('button',{name:'Продолжить из облака'}).waitFor();
    assert.equal(await dialog.getByText(/^У гостя/).count(),0);
    assert.equal(await dialog.getByRole('button',{name:/заменить|перенести/i}).count(),0);
  };
  await menu.waitFor();
  assert.equal(await panel.count(),0);
  await menu.click();
  await panel.getByText('Вход в аккаунт на этом сервере',{exact:false}).waitFor();
  await click('Продолжить гостем');
  await page.evaluate(()=>{
    localStorage.setItem('roma-online-profile',JSON.stringify({name:'Рома',role:'guardian',nameConfirmed:true,skin:2}));
    localStorage.setItem('roma-online-profile-career-v1',JSON.stringify({xp:414}));
  });
  const first={id:'00000000-0000-4000-8000-000000000001',provider:'yandex',name:null,save:null,revision:0};
  let account=null,stored=null,fail=false;
  await page.route('**/api/account**',async route=>{
    const req=route.request(),path=new URL(req.url()).pathname;
    const json=(data,status=200)=>route.fulfill({status,json:data});
    if(path==='/api/account')return json({providers:['yandex','vk'],account});
    const body=req.postDataJSON();
    if(path.endsWith('/start')){
      assert.equal(body.provider,'yandex');account=stored??{...first};
      return json({url:url+'/?return='+account.revision+'#account'});
    }
    if(path.endsWith('/logout')){stored=account;account=null;return json({ok:true});}
    if(path.endsWith('/save')){
      if(fail)return json({code:'UNAVAILABLE'},503);
      assert.equal(body.id,account.id);
      if(body.revision!==account.revision)return json({code:'CONFLICT'},409);
      account={...account,...body,suffix:'6742',revision:account.revision+1};
      return json({account});
    }
    return route.abort();
  });
  await page.reload();await menu.waitFor();
  assert.equal(await panel.count(),0);
  await page.screenshot({path:'test-artifacts/account-hangar.png'});
  await page.locator('#career-open').click();
  await click('Не сейчас');await page.keyboard.press('Escape');
  await page.reload();await page.locator('#career-open').click();
  assert.equal(await page.locator('.cloud-offer').count(),0);
  await page.keyboard.press('Escape');
  await menu.click();
  await panel.getByText('Войти через VK ID').waitFor();
  await page.screenshot({path:'test-artifacts/account-guest.png'});
  await click('Войти через Яндекс ID');
  await panel.locator('input').waitFor();
  assert.equal(await panel.locator('input').inputValue(),'Рома');
  await page.screenshot({path:'test-artifacts/account-import.png'});
  await click('Перенести прогресс · ур. 5');
  await page.locator('#account-status').getByText('#6742').waitFor({state:'attached'});
  assert.equal(account.save.career.xp,414);
  assert.equal(account.save.skin,2);
  // A Home Screen app can have the signed-in session but none of Safari's local storage.
  const installed=await browser.newPage({viewport:{width:844,height:390},hasTouch:true});
  try{
    await installed.addInitScript(()=>Object.defineProperty(navigator,'standalone',{value:true}));
    await installed.route('**/api/account',route=>route.fulfill({json:{providers:['yandex'],account}}));
    await installed.goto(url);
    await installed.locator('#account-open').waitFor();
    assert.ok(await installed.locator('#menu-screen').isHidden());
    assert.equal(await installed.locator('#career-level').textContent(),'1');
    await installed.locator('#account-open').click();
    await cloudOnly(installed.locator('.account-panel'));
    await installed.getByRole('button',{name:'Продолжить из облака'}).click();
    await installed.locator('#account-status').getByText('#6742').waitFor({state:'attached'});
    assert.equal(await installed.locator('#career-level').textContent(),'5');
    assert.equal(await installed.locator('[data-skin="2"]').first().getAttribute('aria-pressed'),'true');
  }finally{await installed.close();}
  await page.locator('[data-skin="3"]').first().click();
  await menu.click();
  await page.screenshot({path:'test-artifacts/account-signed.png'});
  await click('Синхронизировать');
  assert.equal(account.save.skin,3);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('roma-online-profile')).skin),2);
  await page.keyboard.press('Escape');
  await page.reload();await menu.waitFor();
  assert.equal(await page.locator('[data-skin="3"]').first().getAttribute('aria-pressed'),'true');
  ++account.revision;
  await page.locator('[data-skin="4"]').first().click();
  await menu.click();await click('Синхронизировать');
  await panel.getByText('Загрузить из облака').waitFor();
  assert.equal(account.save.skin,3);
  await click('Загрузить из облака');
  await page.locator('#account-status').getByText('#6742').waitFor({state:'attached'});
  assert.equal(await page.locator('[data-skin="3"]').first().getAttribute('aria-pressed'),'true');
  await page.locator('[data-skin="4"]').first().click();
  fail=true;
  await menu.click();await click('Синхронизировать');
  await panel.getByText('Нет связи с облаком.',{exact:false}).waitFor();
  fail=false;
  await click('Синхронизировать');
  assert.equal(account.save.skin,4);
  await click('Выйти из аккаунта');
  await page.locator('#account-status').getByText('Гость').waitFor({state:'attached'});
  assert.equal(await page.locator('[data-skin="2"]').first().getAttribute('aria-pressed'),'true');
  assert.equal(account,null);
  await page.setViewportSize({width:1180,height:760});
  await menu.click();await click('Войти через Яндекс ID');
  await cloudOnly(panel); // The guest only differs in appearance.
  await click('Продолжить из облака');
  await page.locator('#account-status').getByText('#6742').waitFor();
  assert.equal(await page.locator('[data-skin="4"]').first().getAttribute('aria-pressed'),'true');
  await page.screenshot({path:'test-artifacts/account-desktop.png'});
  await menu.click();await click('Выйти из аккаунта');
  await page.locator('#account-status').getByText('Гость').waitFor();
  // Returning on a phone with a level 1 guest must never offer to erase a level 61 save.
  await page.setViewportSize({width:390,height:844});
  stored.save.career.xp=6000;
  stored.save.online.record={score:46300,wave:15,time:500};
  ++stored.revision;
  const original=structuredClone(stored);
  await page.evaluate(()=>localStorage.removeItem('roma-online-profile-career-v1'));
  await page.reload();await menu.click();await click('Войти через Яндекс ID');
  await cloudOnly(panel);
  assert.equal(await page.locator('#career-level').textContent(),'61');
  await panel.getByText(/46\s300/).waitFor();
  await page.screenshot({path:'test-artifacts/account-cloud.png'});
  await click('Продолжить из облака');
  await page.locator('#account-status').getByText('#6742').waitFor({state:'attached'});
  await menu.click();await click('Выйти из аккаунта');
  await page.locator('#account-status').getByText('Гость').waitFor({state:'attached'});
  assert.deepEqual(stored,original);
  assert.equal(await page.locator('#career-level').textContent(),'1');
  // A guest who improved on the cloud save still has to confirm the transfer.
  await page.evaluate(()=>{
    localStorage.setItem('roma-online-profile-career-v1',JSON.stringify({xp:6100}));
    localStorage.setItem('roma-online-v1',JSON.stringify({record:{score:47500,wave:16,time:530}}));
  });
  await page.goto(url);await menu.click();await click('Войти через Яндекс ID');
  await panel.getByText('У гостя больше опыта').waitFor();
  await click('Заменить облачную копию гостевой');
  await click('Назад');
  assert.deepEqual(account,original);
  await click('Заменить облачную копию гостевой');
  await click('Заменить сохранение');
  await page.locator('#account-status').getByText('#6742').waitFor({state:'attached'});
  assert.equal(account.revision,original.revision+1);
  assert.equal(account.save.career.xp,6100);
  assert.equal(account.save.online.record.score,47500);
  assert.deepEqual(account.save.online.unlockedRoles,['assault','engineer']);
  assert.equal(account.save.online.clearedWave,15);
  await menu.click();await click('Выйти из аккаунта');
  await page.locator('#account-status').getByText('Гость').waitFor({state:'attached'});
  await page.goto(url+'/?room=0042&match=test');
  await page.locator('#net-code').waitFor();
  assert.equal(await page.locator('#net-code').inputValue(),'0042');
  assert.equal(await panel.count(),0);
  // A new cloud profile can skip the name prompt and receive room metadata
  // while the first host worker is still loading on a cold phone.
  stored=null;
  await page.setViewportSize({width:390,height:645});
  await page.goto(url);
  await menu.click();await click('Войти через Яндекс ID');
  await panel.locator('input').fill('Снежок');
  await click('Создать пустой профиль');
  await page.locator('#account-status').getByText('#6742').waitFor({state:'attached'});
  const worker=Promise.withResolvers();
  await page.route('**/assets/host-worker-*.js',async route=>{
    await worker.promise;
    await route.continue();
  },{times:1});
  try{
    await page.locator('#quick-entry').click();
    assert.equal(await page.locator('.role-guide').count(),0);
    await page.locator('[data-screen=loading] #net-joining').waitFor();
    assert.ok(await page.locator('#net-heading').innerText());
    assert.equal(await page.locator('#net-room, #lobby-role, #net-start, #net-back').filter({visible:true}).count(),0);
    await click('Отмена');
    await page.locator('#quick-entry').waitFor();
  }finally{worker.resolve();}
  await page.locator('#online-entry').click();
  await page.locator('#net-confirm-create').click();
  await page.locator('#lobby-role[data-value]').waitFor();
  assert.equal(await page.locator('#lobby-role [data-role]:visible').count(),6);
  assert.equal(await page.locator('#lobby-role [data-role]:disabled').count(),5);
  const rows=await page.locator('#lobby-role [data-role]').evaluateAll(buttons=>buttons.map(b=>b.offsetTop));
  assert.equal(new Set(rows).size,2);
  assert.deepEqual(await page.locator('#lobby-role [data-wave]').evaluateAll(buttons=>buttons.map(b=>b.dataset.wave)),['5','15','35','50','55']);
  assert.equal(await page.locator('#lobby-role [data-role="recruit"]').getAttribute('aria-pressed'),'true');
  await page.locator('#net-leave').click();
  assert.deepEqual(errors,[]);
  console.log('PASS guest, fifth level, persistent dismissal, sign-in UI, transfer, sync, conflict, retry, logout, protected cloud save, confirmed guest upgrade, invite, quick join loading, cancel and role selection');
}finally{await browser?.close();await app.close();}
