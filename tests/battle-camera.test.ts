import test from 'node:test';
import assert from 'node:assert/strict';
import { OrthographicCamera, PerspectiveCamera, Vector3 } from 'three';
import { ArenaCamera, cameraFrame, groundPoint, projectPoint, stickDirection, viewWidth } from '../src/camera';
import { ChaseControls } from '../src/chase-controls';
import { MotionFrames } from '../src/motion';
import { calculateLayout, fitHud, inside, targetingBounds } from '../src/view';

const player={x:3,z:-7};
const view={mode:'chase' as const,player,angle:Math.PI,zoom:1,pressure:0,obstacles:[]};
const close=(x:number,y:number)=>assert(Math.abs(x-y)<1e-7,`${x} != ${y}`);

test('perspective lenses keep the tank in view, cursor and stick aligned, including after resize',()=>{
  const rig=new ArenaCamera(new OrthographicCamera());
  for(const [w,h] of [[1280,720],[390,844],[360,640],[844,390],[667,375]]){
    const layout=fitHud(calculateLayout(w,h,w<1000),120,h-180);
    rig.configure(layout);
    for(const mode of ['dynamic','chase'] as const)for(const angle of [0,-1.2,2,Math.PI]){
      rig.reset();
      const camera=rig.perspective({...view,mode,angle},1/60,true);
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
  for(const mode of ['classic','dynamic','chase','classic'] as const){
    if(mode==='classic')rig.update(player,'playing',1/60);
    const lens=mode==='classic'?rig.camera:rig.perspective({...view,mode,angle:.8},1/60);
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
    for(let frame=0;frame<fps+5;frame++){
      const stick=frame<fps?{x:1,y:0}:undefined;
      const input=controls.readTouch(local,{x:1,y:0},stick,1/fps);
      const aim=Math.atan2(input.aim.x-local.x,input.aim.z-local.z);
      if(stick)expected-=150*Math.PI/180/fps;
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

test('the left stick follows the live chase camera through a full turret turn, including angle wrap',()=>{
  const rig=new ArenaCamera(new OrthographicCamera());
  rig.configure(calculateLayout(390,844,true));
  for(const fps of [30,60,120])for(const side of [-1,1]){
    const chase=new ChaseControls();
    for(let frame=0;frame<fps*3;frame++){
      const a=frame<fps?0:(frame-fps)*Math.PI/fps;
      const move={x:Math.sin(a),y:-Math.cos(a)};
      const input=chase.readTouch(tank,move,{x:side,y:0},1/fps);
      const angle=bearing(input.aim);
      const lens=rig.perspective({...view,angle},1/fps);
      const m=lens.matrixWorld.elements;
      close(input.x*m[0]+input.z*m[2],move.x);
      close(input.x*m[2]-input.z*m[0],-move.y);
    }
    const held=chase.readTouch(tank,{x:0,y:-1},{x:.04,y:-1},1/fps);
    close(bearing(held.aim),side*Math.PI/2);
    close(held.x,side);close(held.z,0);
    const released=chase.readTouch(tank,{x:0,y:0},undefined,1/fps);
    close(released.x,0);close(released.z,0);close(bearing(released.aim),bearing(held.aim));
  }
});

test('turning past a wall corner keeps the pitch continuous even with reduced motion',()=>{
  for(const yaw of [0,.8])for(const still of [false,true])for(const fps of [60,120]){
    const rig=new ArenaCamera(new OrthographicCamera());
    rig.configure(calculateLayout(1280,720,false));
    const wall={x:player.x+1.8*Math.sin(yaw),z:player.z+1.8*Math.cos(yaw),
      yaw,id:1,kind:'cover' as const,hp:Infinity,w:2,d:2};
    let previous=26,peak=0;
    for(let i=0;i<fps*3;i++){
      const lens=rig.perspective({...view,obstacles:[wall],angle:yaw+i/fps*Math.PI*2/3},1/fps,still);
      const pitch=Math.asin(lens.matrixWorld.elements[9])*180/Math.PI;
      assert(Math.abs(pitch-previous)<120/fps);
      peak=Math.max(peak,pitch);previous=pitch;
    }
    assert(peak>58);
  }
});

test('dynamic view widens under pressure and rear cover raises the chase lens',()=>{
  const rig=new ArenaCamera(new OrthographicCamera());
  rig.configure(calculateLayout(1280,720,false));
  const dynamic={...view,mode:'dynamic' as const};
  const open=viewWidth(rig.perspective(dynamic,0),player);
  const surrounded=viewWidth(rig.perspective({...dynamic,pressure:1},2),player);
  assert(surrounded>open*1.2);
  const chase=rig.perspective(view,1/60);
  const height=chase.position.y;
  rig.perspective({...view,obstacles:[{...player,z:player.z+2,id:1,kind:'cover',hp:Infinity,w:4,d:2}]},.5);
  assert(chase.position.y>height+1);
  rig.perspective(view,3);
  assert(Math.abs(chase.position.y-height)<.01);
});
