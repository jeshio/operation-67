// Exercise the real controls and renderer in a local battle, without a room.
import assert from 'node:assert/strict';
import { chromium, webkit } from '@playwright/test';
import { createServer } from 'vite';

const engine=process.argv[2]==='webkit'?webkit:chromium;
const server=await createServer({envFile:false,optimizeDeps:{entries:['qa-interface.html']},server:{host:'127.0.0.1',port:0,hmr:false}});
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
    page.on('console',m=>{if(m.type()==='error'&&/WebGL|shader error/i.test(m.text()))errors.push(m.text());});
    const camera=page.locator('#battle-camera');
    const openBattle=async(query='')=>{
      await page.goto(base+query+(touch?'':'&desktop=1'));
      await page.waitForFunction(()=>document.querySelector('#layout-report')?.textContent);
      assert.equal(await camera.getAttribute('data-mode'),'chase');
      assert(await page.evaluate(()=>!!JSON.parse(document.querySelector('#layout-report').textContent).lens),
        'first frame uses the chase lens without switching cameras');
    };
    await openBattle('&framing=hud');
    const focus=page.locator('.chase-hp.focused:visible');
    await focus.waitFor({timeout:3500});
    assert.equal(await focus.textContent(),'75 / 100');
    assert.equal(await page.locator('.chase-hp:visible').count(),3);
    assert(await page.locator('.chase-focus').isVisible());
    const guides=page.locator('.chase-guide:visible');
    assert.deepEqual((await guides.evaluateAll(els=>els.map(el=>el.dataset.kind))).sort(),['ally','charge','heal']);
    assert(await page.locator('#point-marker').isVisible());
    assert(await page.evaluate(()=>{
      const buttons=[...document.querySelectorAll('#move-stick,.touch-abilities button,.chase-radar')].map(el=>el.getBoundingClientRect());
      for(const el of document.querySelectorAll('.chase-guide:not([hidden]),#point-marker')){
        const r=el.getBoundingClientRect();
        if(getComputedStyle(el).pointerEvents!=='none'||r.x<0||r.y<0||r.right>innerWidth||r.bottom>innerHeight)return false;
        if(buttons.some(b=>b.width&&b.left<r.right&&b.right>r.x&&b.top<r.bottom&&b.bottom>r.y))return false;
        buttons.push(r);
      }
      return true;
    }),'guide icons stay clear of each other and the controls');
    if(touch){
      const pad=await page.locator('#move-stick').boundingBox();
      const arcButtons=()=>page.locator('.touch-abilities button').evaluateAll(buttons=>buttons.map(el=>{
        const b=el.getBoundingClientRect(),x=b.left+b.width/2,y=b.top+b.height/2;
        const halo=el.nextElementSibling,light=halo.getBoundingClientRect();
        if(!!light.width!==(el.getAttribute('aria-disabled')==='false')||getComputedStyle(halo).pointerEvents!=='none')
          throw Error(el.id+' readiness light');
        if(light.width&&(Math.hypot(light.left+light.width/2-x,light.top+light.height/2-y)>1||
          getComputedStyle(halo,'::before').backgroundImage==='none'))throw Error(el.id+' missing or misplaced glow');
        if(!el.contains(document.elementFromPoint(x,y)))throw Error(el.id+' missed tap');
        const turn=parseFloat(getComputedStyle(el).rotate);
        const label=parseFloat(getComputedStyle(el.querySelector('.action-face')).rotate);
        if(Math.abs(turn+label)>.01)throw Error(el.id+' rotated label');
        return {x,y,right:b.right,bottom:b.bottom,shape:getComputedStyle(el).clipPath};
      }));
      const arc=await arcButtons(),[skill,dash,power]=arc;
      assert(dash.x<skill.x&&skill.x<power.x&&power.y<skill.y&&skill.y<dash.y,'right thumb arc');
      assert(skill.x>(dash.x+power.x)/2&&skill.y>(dash.y+power.y)/2,'middle sector bows towards the bottom right');
      assert(Math.abs(width-power.right-16)<1&&Math.abs(height-dash.bottom-14)<1,'arc reaches both safe edges');
      const centre={x:Math.round(dash.x),y:Math.round(power.y)};
      assert(await page.evaluate(({x,y})=>[0,22.5,67.5].every(angle=>{
        const a=angle*Math.PI/180,d=angle?90:0;
        return document.elementFromPoint(x+d*Math.sin(a),y+d*Math.cos(a))?.matches('#arena canvas');
      }),centre),'the centre and both gaps are open for aiming');
      const [shot]=await Promise.all([
        page.waitForFunction(()=>{
          if(JSON.parse(document.querySelector('#layout-report').textContent).cooldown>0)
            return {hidden:document.querySelector('.chase-reload').hidden};
        },null,{timeout:3000}),
        page.touchscreen.tap(centre.x,centre.y),
      ]);
      assert((await shot.jsonValue()).hidden,'no reload ring during a normal shot');
      await page.waitForFunction(()=>{
        const {targetHp}=JSON.parse(document.querySelector('#layout-report').textContent);
        return targetHp<75&&document.querySelector('.chase-hp.focused span')?.textContent===Math.ceil(targetHp)+' / 100'&&
          document.querySelector('.hull-hit:not([hidden]):not(.incoming) b')?.textContent==='−'+(75-Math.ceil(targetHp));
      },null,{timeout:2000});
      await camera.tap();
      const withStick=await arcButtons(),[middle,left,top]=withStick;
      assert(middle.x<(left.x+top.x)/2&&middle.y<(left.y+top.y)/2,'classic arc curves around the aim stick');
      assert(withStick.every((button,i)=>button.shape===arc[i].shape),'both views share the sector shapes');
      const classic=await page.locator('#move-stick').boundingBox();
      const dx=pad.x-classic.x,dy=classic.y-pad.y;
      assert(dx>=9&&dx<=20&&dy>=6&&dy<=17,'chase pad is just inside the classic position');
    }else await page.keyboard.press('c');
    await page.locator('#chase-awareness').waitFor({state:'hidden',timeout:1500});
    assert.equal(await guides.count(),0);
    console.log('PASS',engine.name(),width,height,'target, armor bars, offscreen guides and view switch');
    await openBattle();
    if(!touch)await page.mouse.click(width/2,height*.48);
    if(!touch&&engine===chromium)await page.waitForFunction(()=>document.pointerLockElement?.matches('#arena canvas'),null,{timeout:2200});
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
      if(engine===chromium){
        // Pass the right edge of the browser window without firing.
        await page.mouse.move(width+160,330,{steps:4});
        const across=await read(3);
        const yaw=before.cameraYaw-(width+160-640)*.24*Math.PI/180;
        assert(!across.input.fire&&Math.abs(angle(across.cameraYaw,yaw))<.01,'relative aim continues beyond the window');
        await page.mouse.move(640,330,{steps:4});
        assert(Math.abs(angle((await read(3)).cameraYaw,before.cameraYaw))<.01);
      }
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
      await stick('move','down',0,-1);
      const pad=page.locator('#move-stick'),heldPad=await pad.boundingBox();
      await field('down',.65);
      await camera.tap();
      assert.equal(await camera.getAttribute('data-mode'),'classic');
      assert(await page.locator('#aim-stick').isVisible());
      assert(!(await read()).input.fire,'switching from a held swipe must stop firing');
      await field('up',.65);
      await pad.evaluate((el,r)=>el.dispatchEvent(new PointerEvent('pointermove',{
        pointerType:'touch',pointerId:10,bubbles:true,clientX:r.x+r.width/2,clientY:r.y+1,
      })),heldPad);
      assert.equal(await pad.evaluate(el=>parseFloat(el.style.getPropertyValue('--stick-x'))),0,
        'switching view under a held finger must not introduce steering');
      await stick('move','up',0,0);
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
    if(touch){
      const still=width>height;
      await page.emulateMedia({reducedMotion:still?'reduce':'no-preference'});
      await openBattle('&target');
      const swipeGain=async()=>{
        const before=await read();
        await field('down',.49);
        await field('move',.49+1/width);
        await field('up',.49+1/width);
        const after=await read();
        aligned(after);
        return angle(before.cameraYaw,after.cameraYaw)*Math.min(width,height)/Math.PI;
      };
      const gain=await swipeGain();
      assert(gain>=.69&&gain<.75,'fine adjustment on a visible enemy');
      await page.locator('#pause').tap();
      await page.locator('#net-settings').tap();
      const assist=page.locator('#aim-assist'),slider=page.locator('#swipe-sensitivity');
      assert.equal(await assist.getAttribute('aria-pressed'),'true');
      assert.equal(await slider.inputValue(),'100');
      const bar=await slider.boundingBox();
      assert(bar&&bar.y+bar.height<=height);
      await page.touchscreen.tap(Math.round(bar.x+bar.width*.75),Math.round(bar.y+bar.height/2));
      const percent=Number(await slider.inputValue());
      assert(percent>100);
      assert.equal(await page.locator('#swipe-value').innerText(),percent+'%');
      await assist.tap();
      assert.equal(await assist.getAttribute('aria-pressed'),'false');
      await page.locator('#settings-close').tap();
      await page.locator('#net-back').tap();
      await camera.waitFor();
      assert(Math.abs(await swipeGain()-percent/100)<1e-6,'unassisted swipe uses the new sensitivity immediately');
      console.log('PASS',engine.name(),width,height,'touch aim gain',gain,'then',percent+'% without assist');
      await openBattle('&target');
      const aim=await read();
      for(const result of ['hit','kill']){
        await page.touchscreen.tap(Math.round(width*.65),Math.round(height*.45));
        const mark=page.locator('.shot-confirm[data-result='+result+']');
        await mark.waitFor({state:'attached',timeout:3000});
        const style=await mark.evaluate(el=>({
          flash:getComputedStyle(el,'::before').display,
          cross:getComputedStyle(el,'::after').opacity,
          pointer:getComputedStyle(el).pointerEvents,
        }));
        assert.equal(style.pointer,'none');
        assert.equal(style.flash==='none',still);
        if(still)assert.equal(style.cross,'1','reduced motion must retain the static marker');
        const sample=await read(1);
        aligned(sample);
        assert(Math.abs(angle(sample.cameraYaw,aim.cameraYaw))<1e-6,'shooting must not steer the camera');
        await mark.waitFor({state:'detached',timeout:2000});
      }
      console.log('PASS',engine.name(),width,height,'hit then kill',still?'reduced motion':'flash');
      const framing=async scene=>{
        await openBattle('&framing='+scene);
        return read();
      };
      await framing('artillery');
      await page.touchscreen.tap(Math.round(width*.5),Math.round(height*.48));
      await page.waitForFunction(()=>{
        const ring=document.querySelector('.chase-reload:not([hidden])');
        const offset=Number(ring?.querySelector('circle:last-child').getAttribute('stroke-dashoffset'));
        return offset>0&&offset<100&&ring.getBoundingClientRect().width===28;
      },null,{timeout:3000});
      await page.locator('.chase-reload').waitFor({state:'hidden',timeout:3000});
      console.log('PASS',engine.name(),width,height,'compact ring only on long reloads');
      const normal=await framing('normal');
      assert.equal(normal.drive.snow,0);
      assert.equal(normal.drive.wave,false);
      const dashButton=page.locator('#touch-dash');
      // Observe the actual tap synchronously, before the short pulse can expire.
      await dashButton.evaluate(el=>el.addEventListener('pointerdown',()=>{
        const pulse=el.nextElementSibling.nextElementSibling;
        el.dataset.tapObserved=String(!!pulse.offsetWidth&&getComputedStyle(pulse,'::before').animationName!=='none');
      },{once:true}));
      await dashButton.tap();
      assert.equal(await dashButton.getAttribute('data-tap-observed'),String(!still),'tap follows reduced motion preference');
      await page.waitForFunction(()=>JSON.parse(document.querySelector('#layout-report').textContent).dash>0);
      assert(await page.locator('#touch-dash + .action-halo').isHidden(),'dash glow goes out on cooldown');
      const dash=await read(2);
      aligned(dash);
      assert(dash.drive.speed>0);
      if(still){
        assert.equal(dash.lens.fov,normal.lens.fov);
        assert.equal(dash.drive.pitch,dash.drive.gradePitch,'reduced motion follows the road without suspension pitch');
        assert.equal(dash.drive.roll,dash.drive.gradeRoll,'reduced motion follows the road without suspension roll');
        assert.equal(dash.drive.snow,0);
        assert.equal(dash.drive.wave,false);
      }else{
        assert(dash.lens.fov>normal.lens.fov);
        assert(dash.drive.snow>0&&dash.drive.snow<=40&&dash.drive.wave);
        await page.waitForFunction(()=>{
          const {drive}=JSON.parse(document.querySelector('#layout-report').textContent);
          return !drive.wave&&drive.speed<.01&&!drive.snow;
        },null,{timeout:7500});
        await stick('move','down',0,-1);
        await read(6);
        await stick('move','move',1,0);
        await page.waitForFunction(()=>{
          const {drive}=JSON.parse(document.querySelector('#layout-report').textContent);
          return Math.abs(drive.roll)>.01&&drive.snow>0;
        },null,{timeout:3500});
        const turning=await read(0);
        aligned(turning);
        assert(Math.abs(angle(turning.cameraYaw,normal.cameraYaw))<1e-6);
        await stick('move','up',1,0);
      }
      assert(Math.abs(angle(dash.cameraYaw,normal.cameraYaw))<1e-6);
      const wall=await framing('wall');
      assert(wall.lens.pitch>55,'cover must not hide the player');
      aligned(wall);
      await framing('surrounded');
      if(!still)await page.waitForFunction(pitch=>
        JSON.parse(document.querySelector('#layout-report').textContent).lens.pitch>pitch+4,normal.lens.pitch);
      const crowd=await read();
      aligned(crowd);
      if(still)assert.equal(crowd.lens.pitch,normal.lens.pitch);
      const boss=await framing('boss');
      aligned(boss);
      if(still)assert.equal(boss.lens.distance,normal.lens.distance);
      else assert(boss.lens.distance>normal.lens.distance*1.1);
      await page.touchscreen.tap(Math.round(width*.54),Math.round(height*.4));
      const offer=page.locator('#tactic-offer'),early=page.locator('#decision-reopen');
      if(!still){
        await early.waitFor({state:'visible',timeout:4000});
        assert(await offer.isHidden(),'the skill panel should leave the blast visible');
      }
      await offer.waitFor({state:'visible',timeout:6000});
      assert(await early.isHidden());
      console.log('PASS',engine.name(),width,height,'dash, wall, encirclement, boss and skill panel');
    }
    await openBattle('&flanks');
    const arc=page.locator('.incoming-fire path').first();
    await arc.waitFor({state:'visible',timeout:5000});
    const incoming=page.locator('.hull-hit.incoming:not([hidden]) b');
    await incoming.waitFor({timeout:1800});
    if(touch)assert((await incoming.boundingBox()).x>width/2,'a hit on the right shows damage by the right track');
    const turn=await arc.evaluate(el=>el.transform.baseVal.getItem(0).angle*Math.PI/180);
    const facing=(await read(0)).cameraYaw;
    assert(Math.abs(angle(turn,facing-Math.PI/2))<.001,'the arc must point at the shooter relative to the actual camera');
    if(touch)assert(Math.abs(turn-Math.PI/2)<.001,'a shot from the right must light up the right arc');
    const rear=page.locator('.rear-alert'),radar=page.locator('.chase-radar');
    assert.equal(await rear.isVisible(),(-1.8*Math.sin(facing)+2.8*Math.cos(facing))<-.5*Math.hypot(1.8,2.8));
    assert.equal(await radar.isVisible(),touch);
    if(touch){
      assert((await rear.boundingBox()).y>(await read(0)).player.y,'rear warning below the tank');
      assert.equal(await radar.locator('.radar-blips circle:visible').count(),3);
      const r=await radar.boundingBox();
      assert(r&&r.x>=0&&r.y>=0&&r.y+r.height<(await page.locator('#move-stick').boundingBox()).y);
      assert(await page.evaluate(({x,y,width,height})=>
        document.elementFromPoint(x+width/2,y+height/2)?.matches('#arena canvas'),r),'radar passes taps through');
      await field('down',.69);
      await field('move',.69-.5*Math.min(width,height)/width);
      await field('up',.69-.5*Math.min(width,height)/width);
      await rear.waitFor({state:'hidden',timeout:1500});
      await page.waitForFunction(()=>{
        const side=document.querySelector('.radar-blips circle');
        return side&&Number(side.getAttribute('cy'))>20;
      },null,{timeout:1500});
      await camera.tap();
    }else await page.keyboard.press('c');
    await page.locator('#chase-awareness').waitFor({state:'hidden',timeout:1500});
    console.log('PASS',engine.name(),width,height,'incoming direction, rear warning and radar');
    assert.deepEqual(errors,[]);
    console.log('PASS',engine.name(),width,height,touch?'instant camera-relative movement':'pivot, forward, reverse',
      'camera on barrel, simultaneous controls, release');
    await page.close();
  }
}finally{
  await browser?.close();
  await server.close();
}
