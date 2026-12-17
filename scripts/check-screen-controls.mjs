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
    localStorage.setItem('roma-online-profile',JSON.stringify({name:'Снежок',skin:2,role:'guardian',nameConfirmed:true}));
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
  await page.waitForFunction(() => document.querySelector('.hangar-logo .brand-mark')?.getBBox().width > 0);
  assert.ok(await page.locator('.hangar-logo .brand-mark').evaluate(svg => {
    const box = svg.getBBox(), view = svg.viewBox.baseVal;
    return box.x >= view.x && box.y >= view.y &&
      box.x + box.width <= view.x + view.width && box.y + box.height <= view.y + view.height;
  }), 'The entire emblem fits inside its viewBox');
  for (const [width,height] of [[1280,720],[320,568],[390,844],[568,320],[667,275],[844,320]]) {
    await page.setViewportSize({width,height});
    await page.waitForFunction(() => document.querySelector('#app').clientHeight === innerHeight);
    await shot(width);
    const clipped = await page.evaluate(() => {
      const bad = [];
      const logo = document.querySelector('.hangar-logo .brand-mark').getBoundingClientRect();
      if (logo.width < 40 || logo.height !== logo.width || logo.left < 0 || logo.top < 0 ||
          logo.right > document.querySelector('.hangar-tools').getBoundingClientRect().left) bad.push('emblem');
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
    assert.equal(await page.locator('#app.ios-standalone').count(),0);
    const help = page.locator('.screen-help');
    await help.waitFor();
    assert.match(await help.innerText(),/Поделиться/);
    assert.match(await help.innerText(),/Гостевой прогресс/);
    await shot('help');
    assert.ok(await help.evaluate(el => el.scrollHeight <= el.clientHeight+1));
    await help.locator('button').tap();
    await help.waitFor({state:'detached'});
    await page.addInitScript(() => Object.defineProperty(navigator,'standalone',{value:true}));
    // Playwright WebKit has no native status bar. Simulate both viewport geometries
    // in the served stylesheet, keeping the app's positioning and breakpoints intact.
    await page.route('**/assets/*.css',async route => {
      const response = await route.fetch();
      const body = (await response.text()).replace(/env\(safe-area-inset-(top|bottom)\)/g,'var(--test-$1,0px)');
      await route.fulfill({response,body});
    });
    for (const [width,height,inset] of [[390,797,0],[375,812,44],[390,844,47],[393,852,59]]) {
      await page.setViewportSize({width,height});
      await page.reload();
      await page.locator('#quick-entry').waitFor();
      await page.evaluate(top => {
        document.documentElement.style.setProperty('--test-top',top+'px');
        document.documentElement.style.setProperty('--test-bottom','34px');
      },inset);
      await shot('installed-'+inset);
      const top = await page.locator('.hangar-logo').boundingBox();
      assert.equal(top.y,inset ? inset+44 : 14,'Home Screen toolbar at '+width+'×'+height);
      const preview = await page.locator('#hangar-preview').boundingBox();
      assert.ok(preview.height>=72,'tank preview still fits at '+width+'×'+height);
      const rooms = await page.locator('.hangar-rooms').boundingBox();
      assert.ok(rooms.y+rooms.height<=height-34);
      for (const id of ['career-open','account-open','menu-settings']) {
        const target = page.locator('#'+id);
        const rect = await target.boundingBox();
        assert.ok(rect.y>=top.y && rect.height>=44 && rect.x+rect.width<=width,id);
        await target.tap({trial:true});
      }
    }
    await page.setViewportSize({width:844,height:390});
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
