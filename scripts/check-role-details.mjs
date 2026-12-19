import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium,webkit} from '@playwright/test';
import {createServer} from 'vite';

const engine=process.argv.includes('webkit')?webkit:chromium;
const server=await createServer({envFile:false,cacheDir:'node_modules/.vite-roles',optimizeDeps:{entries:['index.html']},
  server:{host:'127.0.0.1',port:0,hmr:false}});
const out='test-artifacts/role-details/'+engine.name();
const roles=[
  ['Артиллерист','67,5–101,25','50','Гроза'],['Штурмовик','25–32,5','200','Разрушитель брони'],
  ['Защитник','25','200','Стена'],['Инженер','25','200','Ремонт'],['Разведчик','25','200','Копия'],
];
let browser;
try{
  await mkdir(out,{recursive:true});
  await server.listen();
  const url='http://127.0.0.1:'+server.httpServer.address().port;
  browser=await engine.launch(engine===webkit?{}:{channel:'chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const errors=[];
  for(const [width,height] of [[1280,800],[390,844],[320,568],[568,275],[844,390]]){
    const mobile=width<1000;
    const page=await browser.newPage({viewport:{width,height},hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce'});
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(12000);
    const press=locator=>mobile?locator.tap():locator.click();
    const dialog=page.locator('.role-details');
    const panel=dialog.locator('[role=tabpanel]:visible');
    const tabs=dialog.getByRole('tab');
    const saved=()=>page.locator('#hangar-role').getAttribute('data-job');
    const trigger=page.locator('#role-details');
    const shot=label=>page.screenshot({path:out+'/'+width+'-'+label+'.png'});
    await page.addInitScript(()=>localStorage.setItem('roma-online-v1',JSON.stringify({clearedWave:55})));
    await page.goto(url,{timeout:60000});
    await page.locator('#hangar-role').waitFor();
    assert.equal(await saved(),'recruit');
    await press(page.locator('.next-role'));
    await dialog.waitFor();
    assert.ok(await dialog.locator('.detail-title button').isVisible());
    await press(dialog.locator('.detail-close'));
    await dialog.waitFor({state:'detached'});
    assert.equal(await saved(),'recruit');
    await press(page.locator('#hangar-role [data-role=assault]'));
    if(width===1280||width===320)await shot('hangar');
    if(!mobile)await page.emulateMedia({reducedMotion:'no-preference'});
    await press(trigger);
    await dialog.waitFor();
    const activeArt=()=>dialog.locator('.role-art').evaluate(svg=>svg.getAnimations({subtree:true}).length);
    if(!mobile){
      assert.ok(await activeArt()>0);
      await page.emulateMedia({reducedMotion:'reduce'});
    }
    assert.equal(await activeArt(),0);
    assert.equal(await tabs.count(),4);
    assert.equal(await dialog.locator('h2').textContent(),'Штурмовик');
    await shot('overview');
    for(const [i,[name,damage,rpm,skill]] of roles.entries()){
      await press(dialog.locator('.detail-roles').getByRole('button',{name,exact:true}));
      assert.equal(await dialog.locator('h2').textContent(),name);
      assert.equal(await saved(),'assault');
      assert.equal(await dialog.locator('.detail-title button').isVisible(),i!==1);
      if(i)assert.equal(await tabs.nth(3).getAttribute('aria-selected'),'true');
      for(let tab=0;tab<4;tab++){
        await press(tabs.nth(tab));
        if(tab===0){
          assert.equal(await panel.locator('.measure').count(),6);
          assert.equal(await panel.locator('dl').isVisible(),false);
          assert.equal(await panel.locator('select option').count(),5);
          const stats=await panel.locator('dd').allTextContents();
          assert.equal(stats[0],damage);
          assert.equal(stats[1],rpm+' выстр./мин');
          assert.equal(stats[7],i===4?'2':'1');
        }
        if(tab===1){
          assert.ok((await panel.innerText()).includes(skill));
          assert.deepEqual(await panel.locator('.action-keys kbd').allTextContents(),
            ['E','ПКМ',...[['Гроза','Сдвиг'],['Пробой','Выстрел'],['Стена'],['Ремонт','Вылет'],['Копия','Обмен']][i]]);
          const demo=panel.locator('.demo-box');
          assert.equal(await demo.locator('canvas').isVisible(),true);
          assert.equal(await demo.locator('button, [role=progressbar], progress, .demo-time').count(),0);
          if(i===0){
            await page.emulateMedia({reducedMotion:'no-preference'});
            const canvas=demo.locator('canvas');
            const first=await canvas.evaluate(c=>c.toDataURL());
            await page.waitForFunction(before=>document.querySelector('.demo-box canvas').toDataURL()!==before,first,{polling:100});
            await page.emulateMedia({reducedMotion:'reduce'});
          }
          if(!mobile){
            await press(panel.locator('[data-lesson=power]'));
            assert.deepEqual(await panel.locator('.action-keys kbd').allTextContents(),
              ['Пробел','67',...[['Разряд'],['Форсаж'],['Раньше'],['Спасти'],[]][i]]);
            await press(panel.locator('[data-lesson=passive]'));
            assert.equal(await panel.locator('.auto-keys').count(),1);
            await press(panel.locator('[data-lesson=skill]'));
          }
        }
        if(tab===2){
          const track=panel.locator('[data-wave]');
          const options=panel.locator('.growth-copy h4 span');
          const current=panel.locator('[data-wave][aria-pressed=true]');
          assert.deepEqual(await track.allTextContents(),['10','15','20','30','50','60']);
          assert.equal(await current.textContent(),'10');
          const branches=await options.allTextContents();
          assert.equal(new Set(branches).size,2);
          assert.equal(await panel.locator('.growth-pair canvas').count(),2);
          assert.equal(await panel.locator('.growth-pair button').count(),0);
          const powers=await panel.locator('.growth-power span').allTextContents();
          if(!mobile||i===2){
            const cards=[];
            for(const wave of [15,20,30,50,60]){
              await press(panel.locator('[data-wave="'+wave+'"]'));
              assert.equal(await current.textContent(),String(wave));
              assert.equal(await options.count(),2);
              if(wave===20){
                assert.deepEqual(await options.allTextContents(),powers);
                if(!mobile){
                  await page.keyboard.press('ArrowLeft');
                  assert.equal(await current.textContent(),'15');
                  await page.keyboard.press('ArrowRight');
                  assert.equal(await current.textContent(),'20');
                }
              }else if(wave===60){
                assert.deepEqual(await options.allTextContents(),branches);
                assert.equal(await panel.locator('.growth-power').count(),2);
              }else cards.push(...await options.allTextContents());
              if(i===3&&wave>=20)assert.match(await panel.locator('.growth-bonus').textContent(),/дрон/i);
            }
            assert.equal(new Set(cards).size,6);
            await press(panel.locator('summary'));
            assert.equal(await panel.locator('.talent-sets dt:visible').count(),6);
            assert.equal(await panel.locator('ol li:visible').count(),3);
            await press(panel.locator('summary'));
            await press(track.first());
          }
          assert.equal(await saved(),'assault');
        }
        if(tab===3){
          const mates=panel.getByRole('button');
          assert.equal(await mates.count(),4);
          if(width===1280||i===1){
            const pairs=new Set();
            for(const b of await mates.all()){
              await press(b);
              pairs.add(await panel.locator('h3').textContent());
              assert.equal(await panel.locator('.pair-tank b').first().textContent(),name);
            }
            assert.equal(pairs.size,4);
          }
        }
        if((width===1280||width===390)&&(tab===0||i===2||i===1))await shot(i+'-'+tab);
        if(!mobile&&tab===0){
          const pick=panel.locator('select');
          const peer=await pick.locator('option').nth(1).getAttribute('value');
          await pick.selectOption(peer);
          await press(panel.locator('summary'));
          assert.equal(await panel.locator('.side-by-side').isVisible(),true);
          assert.equal(await panel.locator('.exact-head dd').first().innerText(),name);
          await press(panel.locator('summary'));
          await pick.selectOption('');
        }
        const issues=await dialog.evaluate(d=>{
          const problems=[];
          const r=d.getBoundingClientRect();
          if(r.x<0||r.y<0||r.right>innerWidth+1||r.bottom>innerHeight+1)problems.push('outside viewport');
          for(const n of d.querySelectorAll('button,header,[role=tabpanel],h3,dl,.pair-scene')){
            if(!n.clientWidth)continue;
            if(n.scrollWidth>n.clientWidth+1)problems.push('overflow '+(n.className||n.tagName));
            if(n.tagName==='BUTTON'&&!n.closest('[role=tabpanel]')){
              const b=n.getBoundingClientRect();
              if(!n.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)))problems.push('obscured '+n.textContent);
            }
          }
          const view=d.querySelector('[role=tabpanel]:not([hidden])');
          view.scrollTop=view.scrollHeight;
          if(view.scrollTop+view.clientHeight<view.scrollHeight-1)problems.push('cannot scroll');
          return problems;
        });
        if(issues.length)errors.push({width,name,tab,issues});
      }
    }
    if(!mobile){
      await tabs.last().focus();
      await page.keyboard.press('ArrowRight');
      assert.equal(await tabs.first().getAttribute('aria-selected'),'true');
      await page.keyboard.press('End');
      assert.equal(await tabs.last().getAttribute('aria-selected'),'true');
      await page.keyboard.press('Escape');
    }else await press(dialog.locator('.detail-close'));
    await dialog.waitFor({state:'detached'});
    assert.equal(await saved(),'assault');
    if(!mobile)assert.ok(await trigger.evaluate(el=>el===document.activeElement));
    for(const i of [1,2,3]){
      const shortcut=page.locator('#menu [data-topic="'+i+'"]');
      await press(shortcut);
      await dialog.waitFor();
      assert.equal(await tabs.nth(i).getAttribute('aria-selected'),'true');
      if(i===3)assert.equal(await panel.locator('h3').textContent(),await page.locator('.combo-example b').textContent());
      await press(dialog.locator('.detail-close'));
      await dialog.waitFor({state:'detached'});
      assert.equal(await saved(),'assault');
      if(!mobile)assert.ok(await shortcut.evaluate(el=>el===document.activeElement));
    }
    // The title remains a second way to open the same card.
    await press(page.locator('.role-heading strong'));
    await press(dialog.locator('.detail-roles').getByRole('button',{name:'Защитник',exact:true}));
    await press(dialog.locator('.detail-title button'));
    await dialog.waitFor({state:'detached'});
    assert.equal(await saved(),'guardian');
    if(!mobile){
      await page.reload({timeout:60000});
      await page.locator('#hangar-role[data-job=guardian]').waitFor();
    }
    await page.close();
    console.log('Checked',width,height);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS tank details',engine.name());
}finally{await browser?.close();await server.close();}
