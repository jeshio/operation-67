// Run against a local, empty page so neither the real game loop nor a server
// controls the exact frame of the first quality change or district arrival.
import assert from 'node:assert/strict';
import {chromium,webkit} from '@playwright/test';
import {createServer} from 'vite';

const engine=process.argv[2]==='webkit'?webkit:chromium;
const server=await createServer({envFile:false,server:{host:'127.0.0.1',port:0,hmr:false}});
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
    return {districts:CAMPAIGN.length-1,disposed};
  });
  assert.deepEqual(errors,[]);
  console.log(engine.name(),'mobile shadows, campaign arrivals, cancellation and cover OK',result);
}finally{
  await browser?.close();
  await server.close();
}
