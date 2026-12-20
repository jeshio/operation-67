import test from 'node:test';
import assert from 'node:assert/strict';
import { OrthographicCamera, PerspectiveCamera, Vector3 } from 'three';
import { ArenaCamera, cameraFrame, groundPoint, projectPoint, stickAxes, stickDirection, viewWidth } from '../src/camera';
import { calculateLayout, fitHud, inside, targetingBounds } from '../src/view';

const player={x:3,z:-7};
const view={mode:'chase' as const,player,angle:Math.PI,zoom:1,pressure:0,holdBearing:false,obstacles:[]};
const close=(x:number,y:number)=>assert(Math.abs(x-y)<1e-7,`${x} != ${y}`);

test('perspective lenses keep the tank in view, cursor and stick aligned, including after resize',()=>{
  const rig=new ArenaCamera(new OrthographicCamera());
  for(const [w,h] of [[1280,720],[390,844],[360,640],[844,390],[667,375]]){
    const layout=fitHud(calculateLayout(w,h,w<1000),120,h-180);
    rig.configure(layout);
    for(const mode of ['dynamic','chase'] as const)for(const angle of [0,-1.2,2,Math.PI]){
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

test('a held stick keeps its bearing as the chase view turns, and rear targets never mirror into view',()=>{
  const layout=calculateLayout(1280,720,false);
  const rig=new ArenaCamera(new OrthographicCamera());
  rig.configure(layout);
  const lens=rig.perspective(view,1/60);
  const sky=groundPoint(lens,layout,{x:640,y:0});
  close(sky.x,player.x);assert(sky.z<player.z&&sky.z>player.z-100);
  const rear=projectPoint(lens,layout,{x:player.x+3,z:player.z+18});
  assert(rear.x>640&&rear.y>720&&Number.isFinite(rear.y));
  const axes=stickAxes(lens);
  for(let i=0;i<100;i++){
    const dir=stickDirection(lens,layout,{x:1,y:0},axes);
    close(dir.x,20);close(dir.z,0);
    rig.perspective({...view,angle:Math.atan2(dir.x,dir.z)},1/60);
  }
  const forward=lens.getWorldDirection(new Vector3());
  assert(forward.x>.85&&Math.abs(forward.z)<.001);
  rig.perspective({...view,holdBearing:true},1);
  assert.deepEqual(forward,lens.getWorldDirection(new Vector3()));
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
