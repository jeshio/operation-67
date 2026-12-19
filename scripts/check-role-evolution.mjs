// Local development-only static fixtures. The production entry has no QA hooks.
import {chromium} from '@playwright/test';
import {createServer} from 'vite';
import assert from 'node:assert/strict';
const server=await createServer({envFile:false,server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({channel:'chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const load=process.argv.includes('--load');
  const roles=process.argv.slice(2).filter(r=>r!=='--load'),errors=[];
  if(load&&!roles.length)roles.push('assault','engineer','scout','guardian','artillery','mixed');
  for(const width of [900,390]){
    const page=await browser.newPage({viewport:{width,height:width===900?540:740},hasTouch:width===390});
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',e=>{if(e.type()==='error'&&/shader|webgl/i.test(e.text()))errors.push(e.text());});
    for(const role of roles.length?roles:['engineer','guardian','scout','artillery','assault']){
      const variant=role.replace('-','&');
      await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/qa-interface.html?case='+(load?'load':'evolution')+'&role='+variant+(width===900?'&desktop=1':''));
      await page.waitForFunction(()=>document.querySelector('#layout-report')?.textContent,null,{timeout:12000});
      if(role.endsWith('-turn')){
        await page.waitForFunction(()=>JSON.parse(document.querySelector('#layout-report').textContent).rotation.frames===60,null,{timeout:30000});
        const rotation=await page.evaluate(()=>JSON.parse(document.querySelector('#layout-report').textContent).rotation);
        console.log(width,role,rotation);
        assert(rotation.lag>.5,'the fixture must include sharp direction changes');
        assert(rotation.error<.00001,'mounts must turn in sync with the rendered hull');
        continue;
      }
      if(load){
        const sample=await page.evaluate(async()=>{
          const frames=[];
          for(let i=0;i<24;i++){
            const time=await new Promise(requestAnimationFrame);
            const {stats}=JSON.parse(document.querySelector('#layout-report').textContent);
            if(i>=4)frames.push({time,...stats});
          }
          const {geometries,textures,tanks,bullets,hazards}=frames[0];
          return {geometries,textures,tanks,bullets,hazards,
            stable:frames.every(f=>f.geometries===geometries&&f.textures===textures),
            calls:Math.max(...frames.map(f=>f.drawCalls)),triangles:Math.max(...frames.map(f=>f.triangles)),
            ms:Math.round((frames.at(-1).time-frames[0].time)/(frames.length-1))};
        });
        console.log(width,role,JSON.stringify(sample));
        assert.ok(sample.stable&&sample.tanks===16&&sample.bullets===160&&sample.hazards===36);
        continue;
      }
      if(role==='engineer-delivery'||role==='engineer-rescue'){
        const sample=await page.evaluate(()=>JSON.parse(document.querySelector('#layout-report').textContent));
        if(role==='engineer-delivery'){assert.equal(sample.delivery.to,-2);assert(!sample.field);}
        else {assert.equal(sample.airlift.to,-2);assert.equal(sample.airlift.mode,'rescue');assert(!sample.airlift.landed);}
      }
      if(role==='engineer')assert.equal(await page.locator('#skill-name').textContent(),'Вылет');
      if(role.startsWith('assault')){
        const sample=await page.evaluate(()=>JSON.parse(document.querySelector('#layout-report').textContent));
        assert.equal(sample.heat?.hits,24,JSON.stringify(sample.heat));
        if(role==='assault-impact'){
          assert(sample.slug.charge>.99&&sample.plate&&sample.dash===0);
        }
        if(role==='assault'){
          assert(sample.field&&!sample.slug);
          assert.equal(await page.locator('#skill-name').textContent(),'Выстрел');
          assert.equal(await page.locator('#touch-power-icon').textContent(),'ФОРСАЖ');
        }
        if(role==='assault-precision'){
          assert(sample.slug.precision);assert.equal(sample.overheat,sample.slug.at+1);
          const label=page.locator(width===390?'#combo-detail':'#skill-state');
          assert.match(await label.innerText(),/Точное уничтожение/);assert(await label.isVisible());
        }
        if(role==='assault-cool'){
          assert(sample.cooled>=sample.slug.at&&!sample.overheat);
          assert(!await page.locator('#move-stick').evaluate(el=>el.classList.contains('overheated')));
        }
        if(role==='assault-overheat'){
          assert.equal(sample.overheat,sample.slug.at+2);
          const label=page.locator(width===390?'#move-caption':'#power-action');
          assert.match(await label.innerText(),/перегрев/i);
          assert(await label.isVisible());
        }
      }
      if(role==='artillery-focus'||role==='artillery-strike'){
        const {circuit}=await page.evaluate(()=>JSON.parse(document.querySelector('#layout-report').textContent));
        assert.equal(circuit?.rods.length,1);
        assert.equal(circuit.rods[0].charge,3);
        assert.equal(!!circuit.fired,role==='artillery-strike');
      }else if(role.startsWith('artillery')){
        const sample=await page.evaluate(()=>JSON.parse(document.querySelector('#layout-report').textContent));
        assert.equal(sample.circuit?.rods.length,3,JSON.stringify(sample.circuit));
        assert.equal(!!sample.circuit.fired,role==='artillery-discharge');
        assert.equal(!!sample.field.drift,role==='artillery-shift');
        if(role==='artillery'){
          assert.equal(await page.locator('#skill-name').textContent(),'Сдвиг');
          assert.equal(await page.locator('#touch-power-icon').textContent(),'РАЗРЯД');
        }
      }
      if(role==='scout'){
        assert.equal(await page.locator('#skill-name').textContent(),'Обмен');
        assert.equal(await page.locator('#touch-skill').getAttribute('aria-disabled'),'false');
      }
      if(role==='scout-swap'){
        const field=await page.evaluate(()=>JSON.parse(document.querySelector('#layout-report').textContent).field);
        assert.equal(field.swap.x,-6);assert(field.x>0);
        assert.equal(await page.locator('#touch-skill').getAttribute('aria-disabled'),'true');
      }
      await page.addStyleTag({content:'#app>details{display:none}'});
      await page.screenshot({path:'test-artifacts/evolution-'+role+'-'+width+'.png'});
    }
    await page.close();
  }
  console.log('Role preview errors',errors);assert.deepEqual(errors,[]);
}finally{await browser?.close();await server.close();}
