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
  if(load)roles.push('assault','engineer','scout','guardian','artillery','mixed');
  for(const width of [900,390]){
    const page=await browser.newPage({viewport:{width,height:width===900?540:740},hasTouch:width===390});
    page.on('pageerror',e=>errors.push(e.message));
    for(const role of roles.length?roles:['engineer','guardian','scout','artillery']){
      await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/qa-interface.html?case='+(load?'load':'evolution')+'&role='+role+(width===900?'&desktop=1':''));
      await page.waitForFunction(()=>document.querySelector('#layout-report')?.textContent,null,{timeout:12000});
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
      await page.addStyleTag({content:'#app>details{display:none}'});
      await page.screenshot({path:'test-artifacts/evolution-'+role+'-'+width+'.png'});
    }
    await page.close();
  }
  console.log('Role preview errors',errors);assert.deepEqual(errors,[]);
}finally{await browser?.close();await server.close();}
