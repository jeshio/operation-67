// Exercise the real controls and renderer in a local battle, without a room.
import assert from 'node:assert/strict';
import { chromium, webkit } from '@playwright/test';
import { createServer } from 'vite';

const engine=process.argv[2]==='webkit'?webkit:chromium;
const server=await createServer({envFile:false,server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;
try{
  await server.listen();
  const base='http://127.0.0.1:'+server.httpServer.address().port+'/qa-interface.html?case=phone&live';
  browser=await engine.launch(engine===webkit?{}:{channel:'chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  for(const [width,height] of [[1280,720],[390,844],[844,390]]){
    const touch=width<1000;
    const page=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(base+(touch?'':'&desktop=1'));
    await page.waitForFunction(()=>document.querySelector('#layout-report')?.textContent);
    const camera=page.locator('#battle-camera');
    if(touch)await camera.tap();else await page.keyboard.press('c');
    assert.equal(await camera.getAttribute('data-mode'),'chase');
    const read=(frames=2)=>page.evaluate(async frames=>{
      while(frames-->0)await new Promise(requestAnimationFrame);
      return JSON.parse(document.querySelector('#layout-report').textContent);
    },frames);
    await read();
    const stick=(id,type,x,y)=>page.locator('#'+id+'-stick').evaluate((el,{type,id,x,y})=>{
      const r=el.getBoundingClientRect();
      el.dispatchEvent(new PointerEvent('pointer'+type,{pointerType:'touch',pointerId:id==='move'?10:11,
        button:0,bubbles:true,clientX:r.x+r.width*(.5+x/2),clientY:r.y+r.height*(.5+y/2)}));
    },{type,id,x,y});
    const field=(type,x,y=.46)=>page.evaluate(({type,x,y})=>{
      const clientX=innerWidth*x,clientY=innerHeight*y;
      const target=document.elementFromPoint(clientX,clientY);
      if(type==='down'&&!target.matches('#arena canvas'))throw Error('Field blocked by '+target.tagName+'#'+target.id);
      target.dispatchEvent(new PointerEvent('pointer'+type,{pointerType:'touch',pointerId:12,
        button:0,bubbles:true,clientX,clientY}));
    },{type,x,y});
    const angle=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
    const heading=({hull})=>hull.angle;
    const aligned=sample=>{
      assert(Math.abs(angle(sample.cameraYaw,sample.turret))<1e-6,
        'camera must follow the displayed turret, including while driving');
      assert(Math.abs(angle(sample.cameraYaw,sample.bearing))<1e-6,
        'camera must use this frame’s input without waiting for the next simulation step');
    };
    const initial=await read();
    const followsStick=(sample,x,y)=>{
      aligned(sample);
      const {input,cameraYaw}=sample;
      assert(!input.tankDrive,'touch must send a movement vector without a reverse gear');
      const course=Math.atan2(input.x,input.z);
      assert(Math.abs(angle(cameraYaw-course,Math.atan2(x,-y)))<.003,'movement follows the current camera');
      assert(Math.hypot(input.x,input.z)>.98,'full stick speed even during a direction change');
    };
    if(touch){
      assert(await page.locator('#aim-stick').isHidden());
      assert(!initial.input.fire);
      let previous=initial;
      for(const [x,y] of [[1,0],[0,1],[-.4,.92],[.4,.92],[0,-1]]){
        await stick('move',previous===initial?'down':'move',x,y);
        const moving=await read(2);
        followsStick(moving,x,y);
        assert(Math.abs(angle(moving.cameraYaw,initial.cameraYaw))<1e-6,'left stick does not rotate the camera');
        const dx=moving.hull.x-previous.hull.x,dz=moving.hull.z-previous.hull.z;
        assert(dx*moving.input.x+dz*moving.input.z>0,'the tank moves without waiting to face the target');
        assert(Math.abs(angle(heading(moving),Math.atan2(moving.input.x,moving.input.z)))<.003,'no reversing');
        previous=moving;
      }
      await field('down',.18);
    }else{
      await page.keyboard.down('d');
      const pivot=await read(8);
      assert(Math.hypot(pivot.hull.x-initial.hull.x,pivot.hull.z-initial.hull.z)<1e-6,'pivot must not translate the tank');
      assert(angle(heading(initial),heading(pivot))>.02,'right alone turns in place');
      await page.keyboard.up('d');await page.keyboard.down('w');
      assert(Math.abs(angle(initial.cameraYaw,pivot.cameraYaw))<1e-6,'pivot must not steer the turret');
      const forward=await read(5);
      const travel=(a,b)=>(b.hull.x-a.hull.x)*Math.sin(a.hull.angle)+(b.hull.z-a.hull.z)*Math.cos(a.hull.angle);
      assert(travel(pivot,forward)>0,'forward follows the new heading');
      await page.keyboard.up('w');await page.keyboard.down('s');
      const backing=await read(2),reverse=await read(5);
      assert(travel(backing,reverse)<0,'reverse drives backwards');
      assert(Math.abs(angle(heading(forward),heading(reverse)))<1e-6,'reverse keeps the nose pointing forward');
      await page.keyboard.up('s');await page.keyboard.down('w');
      await page.mouse.move(640,330);
      const before=await read();
      await page.mouse.move(540,330,{steps:3});
      const aimed=await read(3);
      aligned(aimed);
      assert(!aimed.input.fire&&angle(before.cameraYaw,aimed.cameraYaw)<-.02,'mouse turns the gun without firing');
      await page.mouse.move(640,330,{steps:3});
      await page.mouse.down();
    }
    const start=await read(4);
    aligned(start);
    assert(start.input.fire&&Math.hypot(start.input.x,start.input.z)>.9);
    if(touch)await field('move',.43);
    else await page.mouse.move(780,330,{steps:4});
    const right=await read(6);
    aligned(right);
    assert(angle(start.cameraYaw,right.cameraYaw)>.02,'right must rotate the view clockwise');
    if(touch){
      followsStick(right,0,-1);
      assert(right.input.fire);
    }else assert(Math.abs(angle(heading(start),heading(right)))<1e-6,'mouse aim must not steer');
    const stopped=await read(2),still=await read(10);
    aligned(still);
    assert(Math.abs(angle(stopped.bearing,still.bearing))<1e-6,'no turn with a stationary mouse or finger');
    if(touch){
      followsStick(still,0,-1);
      await stick('move','move',.8,.6);
      followsStick(await read(2),.8,.6);
      await field('move',.29);
    }else{
      await page.keyboard.down('d');
      await page.mouse.move(500,330,{steps:4});
    }
    const counter=await read(7);
    aligned(counter);
    assert(counter.input.fire);
    if(touch)followsStick(counter,.8,.6);
    else assert(angle(heading(still),heading(counter))>.01,'steering right must turn the body clockwise');
    assert(angle(still.cameraYaw,counter.cameraYaw)<-.01,'the gun and camera must turn left while steering right');
    if(touch)await field('up',.29);
    else await page.mouse.up();
    const released=await read(),held=await read(8);
    aligned(held);
    assert(Math.abs(angle(released.bearing,held.bearing))<1e-6,'release must stop rotating');
    assert(Math.abs(angle(released.cameraYaw,held.cameraYaw))<.06,'hull steering must not drag the view');
    if(touch){
      followsStick(held,.8,.6);
      assert(!released.input.fire&&!held.input.fire,'lifting the aiming finger stops fire immediately');
      await stick('move','up',0,0);
      const stopped=await read();
      assert.equal(Math.hypot(stopped.input.x,stopped.input.z),0);
      await field('down',.83);
      const resumed=await read();
      assert(resumed.input.fire&&Math.abs(angle(resumed.cameraYaw,held.cameraYaw))<1e-6,'re-touch must not jump');
      await field('cancel',.83);
      assert(!(await read()).input.fire);
      await field('down',.65);
      await camera.tap();
      assert.equal(await camera.getAttribute('data-mode'),'classic');
      assert(await page.locator('#aim-stick').isVisible());
      assert(!(await read()).input.fire,'switching from a held swipe must stop firing');
      await field('up',.65);
      await stick('aim','down',0,-1);
      assert((await read()).input.fire,'classic stick still fires');
      await camera.tap();
      assert(!(await read()).input.fire,'switching from a held stick must stop firing');
      await stick('aim','up',0,0);
    }else{
      await page.keyboard.press('c');
      await read();
      assert(await page.evaluate(()=>document.pointerLockElement===null));
    }
    assert.deepEqual(errors,[]);
    console.log('PASS',engine.name(),width,height,touch?'instant camera-relative movement':'pivot, forward, reverse',
      'camera on barrel, simultaneous controls, release');
    await page.close();
  }
}finally{
  await browser?.close();
  await server.close();
}
