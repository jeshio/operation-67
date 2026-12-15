// Run against the local build. The iPhone case exercises the fallback UI, not iOS installation.
import assert from 'node:assert/strict';
import { chromium, webkit, devices } from '@playwright/test';
import { createGameServer } from '../dist-server/index.js';

const apple = process.argv[2] === 'webkit';
const app = createGameServer({origins:[],production:false,qa:false});
await app.listen(0);
const base = 'http://127.0.0.1:' + app.http.address().port;
let browser;
try {
  browser = apple ? await webkit.launch() : await chromium.launch({
    channel:'chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']
  });
  const page = await browser.newPage({
    ...devices[apple ? 'iPhone 13' : 'Pixel 5'],deviceScaleFactor:1
  });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror',err => errors.push(err.message));
  await page.addInitScript(apple => {
    if (apple) Object.defineProperty(document,'fullscreenEnabled',{value:false});
    localStorage.setItem('roma-online-profile',JSON.stringify({name:'Снежок',skin:2,nameConfirmed:true}));
  },apple);
  await page.goto(base);
  const menu = page.locator('#menu-screen');
  const tap = selector => page.locator(selector).tap();
  const shot = async name => {
    // A resized WebGL canvas can still be blank before WebKit presents its next frame.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.screenshot({path:'test-artifacts/screen-'+browser.browserType().name()+'-'+name+'.png'});
  };
  await menu.waitFor();
  assert.equal(await page.locator('link[rel=manifest]').getAttribute('href'),'/game.webmanifest');
  assert.equal(await page.locator('.screen-help').count(),0);
  if (!apple) {
    const session = await page.context().newCDPSession(page);
    const manifest = await session.send('Page.getAppManifest');
    assert.deepEqual(manifest.errors,[]);
    assert.equal(JSON.parse(manifest.data).start_url,'/');
    await session.detach();
  }
  for (const [width,height] of [[320,568],[390,844],[568,320],[667,275],[844,320]]) {
    await page.setViewportSize({width,height});
    await page.waitForFunction(() => document.querySelector('#app').clientHeight === innerHeight);
    await shot(width);
    const clipped = await page.evaluate(() => {
      const bad = [];
      for (const el of document.querySelectorAll('.hangar-tools button,#quick-entry,#code-entry')) {
        const r = el.getBoundingClientRect();
        if (r.left < 0 || r.right > innerWidth+1 || r.y < 0 || r.bottom > innerHeight+1 ||
            !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))) bad.push(el.id);
      }
      return bad;
    });
    assert.deepEqual(clipped,[],width+'×'+height+' '+clipped);
  }
  // Exercise the extra row a returning player sees without creating a saved session.
  await page.locator('#resume-entry').evaluate(el => el.hidden = false);
  await page.setViewportSize({width:667,height:275});
  await page.waitForFunction(() => document.querySelector('#app').clientHeight === innerHeight);
  await shot('return');
  assert.ok(await page.evaluate(() => {
    const actions = document.querySelector('.hangar-actions');
    return actions.getBoundingClientRect().top >= document.querySelector('#menu-screen').getBoundingClientRect().bottom &&
      ['#code-entry','#resume-entry','#menu-screen'].every(selector => {
        const el = document.querySelector(selector), r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
      });
  }));
  await page.setViewportSize({width:844,height:320});
  await page.locator('#resume-entry').evaluate(el => el.hidden = true);

  await menu.tap();
  if (apple) {
    const help = page.locator('.screen-help');
    await help.waitFor();
    assert.match(await help.innerText(),/Поделиться/);
    assert.match(await help.innerText(),/Гостевой прогресс/);
    await shot('help');
    assert.ok(await help.evaluate(el => el.scrollHeight <= el.clientHeight+1));
    await help.locator('button').tap();
    await help.waitFor({state:'detached'});
    await page.addInitScript(() => Object.defineProperty(navigator,'standalone',{value:true}));
    await page.reload();
    await page.locator('#quick-entry').waitFor();
    assert.ok(await menu.isHidden());
    await tap('#menu-settings');
    assert.ok(await page.locator('#install-help').isHidden());
  } else {
    const fullscreen = active => page.waitForFunction(active =>
      (document.fullscreenElement === document.documentElement) === active &&
      document.querySelector('#menu-screen').title === (active ? 'Выйти из полноэкранного режима' : 'На весь экран'),active);
    await fullscreen(true);
    await page.evaluate(() => document.exitFullscreen());
    await fullscreen(false);
    await tap('#menu-settings');
    await tap('#install-help');
    await page.locator('.screen-help').getByText(/Установить/).waitFor();
    await tap('.screen-help button');
    await tap('#settings-close');
    await menu.tap();
    await fullscreen(true);
    await tap('#online-entry');
    await tap('#net-confirm-create');
    await page.locator('#net-screen').waitFor();
    assert.equal(await page.locator('#net-screen').getAttribute('aria-label'),'Выйти из полноэкранного режима');
    await page.locator('#net-start').click();
    // Slow software rendering can cause the game to offer resume after a reconnect.
    await page.locator('#pause').waitFor({timeout:30000});
    if (await page.locator('#net-overlay').isHidden()) await tap('#pause');
    await page.locator('#net-back:enabled').waitFor();
    await shot('battle-menu');
    await tap('#net-screen');
    await fullscreen(false);
    await page.evaluate(() => {document.documentElement.requestFullscreen = () => Promise.reject(new TypeError());});
    await tap('#net-screen');
    await page.locator('.screen-help').getByText(/не разрешил/).waitFor();
    await tap('.screen-help button');
    await tap('#net-back');
    await page.locator('#net-overlay').waitFor({state:'hidden'});
    await tap('#pause');
    await tap('#net-leave');
    await menu.waitFor();
  }
  assert.deepEqual(errors,[]);
  console.log('PASS screen controls, mobile layouts, '+(apple ? 'iPhone help and standalone mode' : 'fullscreen, system exit, battle menu, denial'));
} finally {
  await browser?.close();
  await app.close();
}
