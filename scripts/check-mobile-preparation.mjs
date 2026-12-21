// Run against a local, empty page so neither the real game loop nor a server
// controls the exact frame of the first quality change or district arrival.
import assert from 'node:assert/strict';
import {chromium,webkit} from '@playwright/test';
import {createServer} from 'vite';

const engine=process.argv[2]==='webkit'?webkit:chromium;
const server=await createServer({envFile:false,optimizeDeps:{entries:['qa-interface.html']},server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;
try{
  await server.listen();
  browser=await engine.launch(engine===webkit?{}:{channel:'chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:360,height:800},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/mobile-check',route=>route.fulfill({contentType:'text/html',
    body:'<meta name="viewport" content="width=device-width"><div id="arena" style="width:360px;height:800px"></div>'}));
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/mobile-check');
  const result=await page.evaluate(async()=>{
    const {GameRenderer}=await import('/src/render.ts');
    const {practiceCampaign}=await import('/src/qa-eclipse-scenario.ts');
    const {CAMPAIGN}=await import('/src/arenas.ts');
    const r=new GameRenderer(document.getElementById('arena')),web=r.renderer;
    web.debug.onShaderError=()=>{throw Error('WebGL shader compilation failed');};
    r.setMobile(true);
    const check=(condition,message)=>{if(!condition)throw Error(message);};
    const {sim,driver}=practiceCampaign('assault',1);
    const draw=()=>sim.inPlayer(driver,()=>r.render(sim,1/60,1,[driver]));
    const frame=()=>new Promise(requestAnimationFrame);
    for(let i=0;i<24;i++){draw();await frame();}
    check(r.sunlight.castShadow&&!r.tankShadows.mesh.visible,'warmup changed the displayed shadows');
    const count=web.info.programs.length;
    r.quality.level=1;r.applyQuality();draw();
    check(web.info.programs.length===count,'first switch compiled additional programs');
    check(!r.sunlight.castShadow&&r.tankShadows.mesh.visible&&web.getPixelRatio()===1.25,'contact shadows or scale');
    r.quality.level=0;r.applyQuality();draw();
    check(r.sunlight.castShadow&&!r.tankShadows.mesh.visible,'full shadows did not return');

    const uploads=[],init=web.initTexture.bind(web);
    web.initTexture=texture=>{uploads.push(texture);init(texture);};
    for(const {first,arena} of CAMPAIGN.slice(1)){
      r.reset();
      const {sim:s,driver:d}=practiceCampaign('assault',first-1);
      s.breakTime=3;
      const render=()=>s.inPlayer(d,()=>r.render(s,1/60,1,[d]));
      uploads.length=0;
      for(let i=0;i<7;i++){
        const before=uploads.length;
        render();
        check(uploads.length-before<=1&&r.north.id!==arena,'preview leaked into the battle');
      }
      check(uploads.length===2,'expected exactly two preloaded textures at '+first);
      s.beginWave();render();
      check(r.north.id===arena&&r.north.floor.material.map===uploads[1],'missed district reuse at '+first);
      check(web.getContext().getError()===0,'WebGL error at '+first);
    }
    // Cancel a partial preview, then reject a completed one if the host
    // reports different cover. Both paths must release the uploaded maps.
    const preview=r.districtPreview;
    let disposed=0;
    for(let i=0;i<3;i++)preview.step(5,web);
    uploads.at(-1).addEventListener('dispose',()=>disposed++);
    r.reset();
    for(let i=0;i<5;i++)preview.step(5,web);
    for(const texture of uploads.slice(-2))texture.addEventListener('dispose',()=>disposed++);
    const {sim:next}=practiceCampaign('assault',6);
    const changed=preview.take(1,next.districtField,[],false,false,false,false);
    check(disposed===3&&!uploads.includes(changed.floor.material.map),'stale district resources');
    changed.dispose();

    // Draw only the traces so the WebGL call count is independent of the map.
    const {ShotTrails}=await import('/src/shot-trails.ts');
    const trails=new ShotTrails();
    const shots=[1,2,3].map(id=>({id,x:id,y:1,z:0,vx:0,vz:30,power:false}));
    trails.update(shots,[],.016);
    trails.update(shots.map(s=>({...s,z:1})),[],.016);
    web.render(trails.root,r.camera);
    check(web.info.render.calls===1&&web.info.render.triangles===6,'expected three traces in one draw');
    check(web.getContext().getError()===0,'WebGL error drawing traces');
    // Force the mobile quality threshold, but use the real canvas transfer,
    // module worker, projection and WebGL renderer for the second surface.
    const {ArenaThread}=await import('/src/arena-thread.ts');
    const input=web.domElement,host=input.parentElement;
    let worker;
    r.reset();r.quality.level=1;r.applyQuality();
    r.thread=new ArenaThread(input,()=>worker=new Worker('/src/arena-worker.ts',{type:'module'}));
    draw();
    check(input.style.opacity!=='0','input hidden before first worker frame');
    const waitForDraw=async()=>{
      const before=r.thread.frame;
      const until=performance.now()+18000;
      while(r.thread.available&&r.thread.frame===before&&performance.now()<until){
        await frame();draw();
      }
      return r.thread.active&&r.thread.frame!==before;
    };
    const threaded=await waitForDraw();
    if(threaded){
      const overlay=input.nextElementSibling;
      check(overlay.tagName==='CANVAS'&&overlay.style.pointerEvents==='none'&&input.style.opacity==='0','touch surface replaced');
      const stats=r.stats();
      check(stats.threaded&&stats.drawCalls>0&&stats.triangles>0&&stats.pixelRatio===1.25,'no worker WebGL frame');
      check(stats.vehicles.levels[0]>=1,'missing driver detail in worker');
      host.style.width='740px';host.style.height='360px';r.resize();
      for(let i=0;i<3;i++)check(await waitForDraw(),'worker stalled after rotation');
      check(overlay.width===925&&overlay.height===450,'worker canvas size after rotation');
      worker.dispatchEvent(new MessageEvent('messageerror'));
    }
    draw();
    check(!r.thread.active&&input.style.opacity!=='0','input surface not restored');
    check(web.info.render.calls>0,'missing recovery draw');
    check(host.querySelectorAll('canvas').length===1,'extra canvas after fallback');
    r.thread=new ArenaThread(input,()=>{throw Error('worker unavailable');});
    draw();
    check(!r.thread.available&&!r.thread.active&&input.style.opacity!=='0','worker creation failure');
    return {districts:CAMPAIGN.length-1,disposed,threaded};
  });
  if(engine===chromium)assert.equal(result.threaded,true,'expected Chromium to use the arena worker');
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/qa-interface.html?arena=0&case=clutter&help&build');
  await page.locator('#crew-mates #net-team').waitFor();
  await page.evaluate(async()=>{
    const digits=document.getElementById('room-digits');
    digits.textContent='test';
    for(let i=0;i<4;i++)await new Promise(requestAnimationFrame);
    if(digits.textContent!=='test')throw Error('hidden lobby repainted during combat');
  });
  assert.match(await page.locator('#crew-rescue').innerText(),/Рома/);
  await page.locator('#pause').tap();
  await page.locator('#net-roster #net-team').waitFor();
  assert.equal(await page.locator('#room-digits').textContent(),'0001');
  assert.match(await page.locator('#net-room-hint').innerText(),/10\s250 очков/);
  await page.locator('#net-back').tap();
  await page.locator('#crew-mates #net-team').waitFor();
  assert.equal(await page.locator('#crew-mates .role-dial:visible').count(),3);
  assert.deepEqual(errors,[]);
  console.log(engine.name(),'mobile shadows, campaign arrivals, cancellation, cover, trails and squad menu OK',result);
}finally{
  await browser?.close();
  await server.close();
}
