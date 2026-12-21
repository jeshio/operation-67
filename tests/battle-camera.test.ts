import test from 'node:test';
import assert from 'node:assert/strict';
import { Mesh, OrthographicCamera, PerspectiveCamera, Vector3 } from 'three';
import { ArenaCamera, cameraFrame, cameraModes, groundPoint, projectPoint, stickDirection, viewWidth } from '../src/camera';
import { ChaseControls } from '../src/chase-controls';
import { coverFade } from '../src/cover-fade';
import { crossingHeight } from '../src/crossing-height';
import { MotionFrames } from '../src/motion';
import { calculateLayout, chaseSightY, fitHud, inside, targetingBounds } from '../src/view';

const player={x:3,z:-7};
const view={player,angle:Math.PI,zoom:1,obstacles:[]};
const close=(x:number,y:number)=>assert(Math.abs(x-y)<1e-7,`${x} != ${y}`);

test('a rise translates the chase lens smoothly without aiming up or rolling the horizon',()=>{
  for(const [width,height] of [[390,844],[844,390],[1280,720]]){
    const rig=new ArenaCamera(new OrthographicCamera()),worker=new ArenaCamera(new OrthographicCamera());
    const layout=calculateLayout(width,height,width<1000);
    rig.configure(layout);
    const start={...view,player:{x:-1.15,z:0},angle:-Math.PI/2};
    const lens=rig.perspective(start,1/60);
    const base=lens.position.y,orientation=lens.quaternion.clone();
    const peak={...start,player:{x:-6,z:0},elevation:crossingHeight(-6,0)};
    rig.perspective(peak,1/60);
    assert(lens.position.y>base&&lens.position.y<base+peak.elevation);
    const paused=cameraFrame(lens);
    rig.perspective(peak,0);
    assert.deepEqual(cameraFrame(lens),paused);
    for(let i=0;i<120;i++)rig.perspective(peak,1/60);
    close(lens.position.y,base+peak.elevation);
    close(lens.quaternion.angleTo(orientation),0);
    const restored=worker.restore(cameraFrame(lens),layout);
    assert.deepEqual(cameraFrame(restored),cameraFrame(lens));
    rig.update(peak.player,'playing',1/60);
    for(const camera of [restored,rig.camera]){
      const target={x:-9,z:1};
      const screen=projectPoint(camera,layout,target,.75+crossingHeight(target.x,target.z));
      const aimed=groundPoint(camera,layout,screen,crossingHeight);
      assert(Math.hypot(aimed.x-target.x,aimed.z-target.z)<.0001);
    }
    rig.perspective(start,1/60);
    close(lens.position.y,base);
    rig.perspective(peak,1/60,true);
    close(lens.position.y,base+peak.elevation);
  }
});

test('a distant ground target stays under the cursor on either side of the steeper deck',()=>{
  const layout=calculateLayout(1280,720,false),rig=new ArenaCamera(new OrthographicCamera());
  rig.configure(layout);
  for(const x of [9.5,-21.5]){
    const angle=x>0?-Math.PI/2:Math.PI/2;
    const lens=rig.perspective({...view,player:{x,z:0},angle,elevation:crossingHeight(x,0)},0,true);
    for(const tx of [-8.5,-7.5,-6,-4.5,-3.5]){
      const target={x:tx,z:0};
      const screen=projectPoint(lens,layout,target,.75+crossingHeight(tx,0));
      const aimed=groundPoint(lens,layout,screen,crossingHeight);
      assert(Math.hypot(aimed.x-tx,aimed.z)<.0001);
    }
  }
});

test('cover shares its fade shader without changing the paint used on tanks or the ground',()=>{
  const model=new Mesh();
  const wall=coverFade(model.clone()),block=coverFade(model.clone());
  assert.equal(model.material.transparent,false);
  assert.notEqual(wall.material,model.material);
  assert.equal(wall.material,block.material);
  assert.equal(wall.material.transparent,true);
  assert.equal(wall.material.depthWrite,true);
  assert.equal(wall.geometry,model.geometry);
});

test('dash, encirclement and boss framing keep the barrel centred and the worker in sync',()=>{
  for(const [width,height] of [[390,844],[844,390],[1280,720]]){
    const rig=new ArenaCamera(new OrthographicCamera()),worker=new ArenaCamera(new OrthographicCamera());
    const layout=calculateLayout(width,height,width<1000);
    rig.configure(layout);
    const portrait=height>width,base=portrait?93:64,distance=portrait?11:8.5;
    const pivot=new Vector3(player.x,.75,player.z);
    const lens=rig.perspective(view,1/60);
    const pitch=()=>Math.asin(lens.matrixWorld.elements[9])*180/Math.PI;
    const baseline=cameraFrame(lens),normal=pitch();
    close(lens.fov,base);
    close(normal,portrait?35:23);
    const target=projectPoint(lens,layout,{x:player.x,z:player.z-8},1.1);
    assert(Math.abs(target.y/height-chaseSightY)<.015,'the sight crosses the target at eight metres');
    const chase={...view,dashing:true,bossProximity:1,surrounding:1,angle:1.5};
    rig.perspective(chase,1/60);
    assert(lens.fov>base&&lens.fov<base+2);
    assert(pitch()>normal&&pitch()<normal+1);
    const first=cameraFrame(lens);
    rig.perspective({...view,angle:chase.angle},0);
    assert.deepEqual(cameraFrame(lens),first);
    for(let i=0;i<180;i++){
      const angle=chase.angle+i/50;
      rig.perspective({...chase,angle},1/60);
      close(projectPoint(lens,layout,{x:player.x+5*Math.sin(angle),z:player.z+5*Math.cos(angle)}).x,width/2);
      assert(inside(projectPoint(lens,layout,player),targetingBounds(layout)));
    }
    close(lens.fov,base+(portrait?5:6));
    assert(Math.abs(pitch()-normal-8)<.01);
    assert(Math.abs(lens.position.distanceTo(pivot)-distance/.85)<.01);
    const copy=worker.restore(cameraFrame(lens),layout);
    assert.deepEqual(copy.projectionMatrix.elements,lens.projectionMatrix.elements);
    assert.deepEqual(copy.matrixWorld.elements,lens.matrixWorld.elements);
    rig.perspective(view,1/60);
    assert(lens.fov>base&&lens.fov<base+(portrait?5:6));
    for(let i=0;i<320;i++)rig.perspective(view,1/60);
    assert(Math.abs(pitch()-normal)<.01);
    close(lens.fov,base);
    rig.perspective({...chase,angle:view.angle},1/60,true);
    assert.deepEqual(cameraFrame(lens),baseline);
    rig.perspective(chase,1/60);
    rig.update(player,'playing',1/60);
    rig.perspective(view,1/60);
    assert.deepEqual(cameraFrame(lens),baseline);
    rig.reset();
    rig.perspective({...chase,zoom:.8},1/60);
    close(lens.position.distanceTo(pivot),distance/.8);
  }
});

test('portrait chase leaves about 35% for sky and keeps the tank below the sight',()=>{
  const rig=new ArenaCamera(new OrthographicCamera());
  for(const [width,height,bottom] of [[390,844,699],[320,568,442]]){
    const layout=fitHud(calculateLayout(width,height,true),115,bottom);
    rig.configure(layout);
    const origin={x:0,z:0};
    const lens=rig.perspective({...view,player:origin},1/60);
    // From the centre of the district, the outer ground extends 72 m.
    const edge=projectPoint(lens,layout,{x:0,z:-72},-.89).y/height;
    const tank=projectPoint(lens,layout,origin).y/height;
    assert(Math.abs(edge-.35)<.015);
    assert(tank>=.60&&tank<=.62);
    const target=projectPoint(lens,layout,{x:0,z:-8},1.1);
    assert(Math.abs(target.y/height-chaseSightY)<.015);
  }
});

test('the chase lens keeps the tank in view, cursor and stick aligned, including after resize',()=>{
  const rig=new ArenaCamera(new OrthographicCamera());
  for(const [w,h] of [[1280,720],[390,844],[360,640],[844,390],[667,375]]){
    const layout=fitHud(calculateLayout(w,h,w<1000),120,h-180);
    rig.configure(layout);
    for(const angle of [0,-1.2,2,Math.PI]){
      rig.reset();
      const camera=rig.perspective({...view,angle},1/60,true);
      const origin=projectPoint(camera,layout,player);
      assert(inside(origin,targetingBounds(layout)));
      close(origin.x,w/2);
      const width=viewWidth(camera,player);
      assert(width>0&&width<100);
      for(let i=0;i<8;i++){
        const x=Math.cos(i*Math.PI/4), y=Math.sin(i*Math.PI/4);
        const direction=stickDirection(camera,layout,{x,y});
        const point={x:player.x+direction.x*.15,z:player.z+direction.z*.15};
        const screen=projectPoint(camera,layout,point);
        close((screen.x-origin.x)*y,(screen.y-origin.y)*x);
        assert((screen.x-origin.x)*x+(screen.y-origin.y)*y>0);
        const ground=groundPoint(camera,layout,screen);
        close(ground.x,point.x);close(ground.z,point.z);
      }
    }
  }
});

test('switching restores the classic projection and copies the exact active lens to the drawing worker',()=>{
  const layout=fitHud(calculateLayout(390,844,true),157,545);
  const rig=new ArenaCamera(new OrthographicCamera(-1,1,1,-1,.1,180));
  const worker=new ArenaCamera(new OrthographicCamera(-1,1,1,-1,.1,180));
  rig.configure(layout);
  rig.update(player,'playing',1/60);
  const original=cameraFrame(rig.camera);
  assert.deepEqual(cameraModes,['classic','chase']);
  for(const mode of [...cameraModes,'classic']){
    if(mode==='classic')rig.update(player,'playing',1/60);
    const lens=mode==='classic'?rig.camera:rig.perspective({...view,angle:.8},1/60);
    const copy=worker.restore(structuredClone(cameraFrame(lens)),layout);
    assert.equal(copy instanceof PerspectiveCamera,mode!=='classic');
    assert.deepEqual(lens.projectionMatrix.elements,copy.projectionMatrix.elements);
    for(const [i,n] of lens.matrixWorld.elements.entries())close(n,copy.matrixWorld.elements[i]);
  }
  assert.deepEqual(original,cameraFrame(rig.camera));
});

test('the chase horizon aims forward and rear targets never mirror into view',()=>{
  const layout=calculateLayout(1280,720,false);
  const rig=new ArenaCamera(new OrthographicCamera());
  rig.configure(layout);
  const lens=rig.perspective(view,1/60);
  const sky=groundPoint(lens,layout,{x:640,y:0});
  close(sky.x,player.x);assert(sky.z<player.z&&sky.z>player.z-100);
  const rear=projectPoint(lens,layout,{x:player.x+3,z:player.z+18});
  assert(rear.x>640&&rear.y>720&&Number.isFinite(rear.y));
});

const tank={...player,bodyAngle:Math.PI,angle:Math.PI};
const bearing=(aim:typeof player)=>Math.atan2(aim.x-player.x,aim.z-player.z);

test('the chase view stays aligned with the barrel even across wraparound and at zero delta',()=>{
  const rig=new ArenaCamera(new OrthographicCamera());
  rig.configure(calculateLayout(390,844,true));
  for(const angle of [0,Math.PI-.01,-Math.PI+.01,-1,1,0]){
    const lens=rig.perspective({...view,angle},0);
    const forward=lens.getWorldDirection(new Vector3());
    const length=Math.hypot(forward.x,forward.z);
    close(forward.x/length,Math.sin(angle));close(forward.z/length,Math.cos(angle));
  }
});

test('the chase gun and lens turn on every frame between 60 Hz ticks and stop immediately',()=>{
  for(const fps of [60,90,120,144])for(const network of [false,true]){
    const rig=new ArenaCamera(new OrthographicCamera());
    rig.configure(calculateLayout(1280,720,false));
    const motion=new MotionFrames(),controls=new ChaseControls();
    const local={...tank,id:-1,angle:-Math.PI+.1};
    let elapsed=0,expected=local.angle;
    controls.beginTouch(1,0,0,360);
    for(let frame=0;frame<fps+5;frame++){
      if(frame<fps)controls.moveTouch(1,300*(frame+1)/fps,0);
      const input=controls.readTouch(local,{x:1,y:0});
      const aim=Math.atan2(input.aim.x-local.x,input.aim.z-local.z);
      if(frame<fps)expected-=150*Math.PI/180/fps;
      elapsed+=60/fps;
      while(elapsed>=1){
        motion.capture([local]);
        local.x+=.05;local.bodyAngle-=.03;local.angle=aim;
        elapsed--;
      }
      const simulationAngle=local.angle;
      const pose=motion.sample(local,network?1:elapsed,false,aim);
      const lens=rig.perspective({...view,player:pose,angle:pose.angle!},1/fps);
      const forward=lens.getWorldDirection(new Vector3());
      close(Math.sin(pose.angle!),Math.sin(expected));
      close(Math.cos(pose.angle!),Math.cos(expected));
      close(Math.atan2(forward.x,forward.z),aim);
      close(local.angle,simulationAngle);
    }
  }
});

test('local sight leaves motion interpolation, paused poses and other tanks intact',()=>{
  const motion=new MotionFrames();
  const local={...tank,id:-1,x:0,bodyAngle:0,angle:0},other={...local,id:-2};
  motion.capture([local,other]);
  for(const t of [local,other])Object.assign(t,{x:2,bodyAngle:1,angle:2});
  const pose=motion.sample(local,.5,false,0);
  close(pose.x,1);close(pose.bodyAngle!,.5);close(pose.angle!,0);
  close(motion.sample(other,.5).angle!,1);
  close(motion.sample(local,1,true,2).angle!,0);
  close(motion.sample(local,.5).angle!,1);
});

test('mouse displacement turns the gun exactly once without steering, even when the body moves',()=>{
  const chase=new ChaseControls();
  chase.mouse(145,0);chase.mouse(230,0);
  const first=chase.readKeyboard(tank,0,1);
  assert(first.tankDrive);
  close(first.x,0);close(first.z,1);close(bearing(first.aim),Math.PI/2);
  for(let i=0;i<60;i++){
    const moving=chase.readKeyboard({...tank,angle:0},-.54,1);
    close(bearing(moving.aim),Math.PI/2);
    assert(moving.x<0);
  }
  chase.mouse(-375,40);
  const back=chase.readKeyboard(tank,0,-1);
  close(back.aim.x,player.x);assert(back.aim.z<player.z);
  close(back.x,0);close(back.z,-1);
  chase.mouse(500,0);chase.reset();
  close(bearing(chase.readKeyboard({...tank,angle:.27},0,0).aim),.27);
});

test('a tap fires once, a hold fires continuously and dragging only applies the owning finger’s displacement',()=>{
  const chase=new ChaseControls(),read=()=>chase.readTouch(tank,{x:0,y:0});
  assert(chase.beginTouch(0,305,220,360));
  chase.endTouch(0,false);
  const tap=read();
  assert(tap.firePressed&&!tap.fire);
  assert(!read().firePressed);
  assert(chase.beginTouch(1,30,445,360));
  assert(!chase.beginTouch(2,50,20,360));
  chase.moveTouch(2,200,300);chase.endTouch(2,false);
  const start=read();
  assert(start.firePressed&&start.fire);
  close(bearing(start.aim),Math.PI);
  chase.moveTouch(1,120,444);chase.moveTouch(1,210,390);
  const held=read();
  assert(held.fire&&!held.firePressed);
  close(bearing(held.aim),Math.PI/2);
  close(bearing(read().aim),Math.PI/2);
  chase.endTouch(1,false);
  assert(!read().fire);
  chase.beginTouch(3,200,90,360);chase.endTouch(3,true);
  assert(!read().firePressed);
  chase.beginTouch(4,100,220,360);chase.reset();
  const reset=read();
  assert(!reset.fire&&!reset.firePressed);
});

test('the left stick follows the live chase camera through a full turret turn, including angle wrap',()=>{
  const rig=new ArenaCamera(new OrthographicCamera());
  rig.configure(calculateLayout(390,844,true));
  for(const fps of [30,60,120])for(const side of [-1,1]){
    const chase=new ChaseControls();
    chase.beginTouch(1,0,0,360);
    for(let frame=0;frame<fps*3;frame++){
      const a=frame<fps?0:(frame-fps)*Math.PI/fps;
      const move={x:Math.sin(a),y:-Math.cos(a)};
      chase.moveTouch(1,side*300*(frame+1)/fps,0);
      const input=chase.readTouch(tank,move);
      const angle=bearing(input.aim);
      const lens=rig.perspective({...view,angle},1/fps);
      const m=lens.matrixWorld.elements;
      close(input.x*m[0]+input.z*m[2],move.x);
      close(input.x*m[2]-input.z*m[0],-move.y);
    }
    const held=chase.readTouch(tank,{x:0,y:-1});
    close(bearing(held.aim),side*Math.PI/2);
    close(held.x,side);close(held.z,0);
    chase.endTouch(1,false);
    const released=chase.readTouch(tank,{x:0,y:0});
    close(released.x,0);close(released.z,0);close(bearing(released.aim),bearing(held.aim));
  }
});

test('turning past a wall corner keeps the pitch continuous even with reduced motion',()=>{
  for(const yaw of [0,.8])for(const still of [false,true])for(const fps of [60,120]){
    const rig=new ArenaCamera(new OrthographicCamera());
    rig.configure(calculateLayout(1280,720,false));
    const wall={x:player.x+1.8*Math.sin(yaw),z:player.z+1.8*Math.cos(yaw),
      yaw,id:1,kind:'cover' as const,hp:Infinity,w:2,d:2};
    const resting=rig.perspective({...view,angle:yaw},1/fps,still);
    let previous=Math.asin(resting.matrixWorld.elements[9])*180/Math.PI,peak=0;
    for(let i=0;i<fps*3;i++){
      const lens=rig.perspective({...view,obstacles:[wall],angle:yaw+i/fps*Math.PI*2/3},1/fps,still);
      const pitch=Math.asin(lens.matrixWorld.elements[9])*180/Math.PI;
      assert(Math.abs(pitch-previous)<120/fps);
      peak=Math.max(peak,pitch);previous=pitch;
    }
    assert(peak>58);
  }
});

test('rear cover raises the chase lens',()=>{
  const rig=new ArenaCamera(new OrthographicCamera());
  rig.configure(calculateLayout(1280,720,false));
  const chase=rig.perspective(view,1/60);
  const height=chase.position.y;
  rig.perspective({...view,obstacles:[{...player,z:player.z+2,id:1,kind:'cover',hp:Infinity,w:4,d:2}]},.5);
  assert(chase.position.y>height+1);
  rig.perspective(view,3);
  assert(Math.abs(chase.position.y-height)<.01);
});
