import { GameAudio } from '../src/audio';
import { quarterAlert } from '../src/quarter-alert';
import assert from 'node:assert/strict';
import test from 'node:test';
import { Matrix4, OrthographicCamera } from 'three';
import { ArenaCamera, groundPoint, projectPoint } from '../src/camera';
import { calculateLayout } from '../src/view';
import { crossingHeight, deckRise, maxGrade } from '../src/crossing-height';
import { districtSurface, quarterHeight, puddles, wetRoad, worksHeight } from '../src/district-height';
import { quarterFloor } from '../src/district-ground';
import { QuarterView } from '../src/night-quarter';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { RangedWarning } from '../src/ranged-warning';

test('Night Quarter asphalt follows the driver surface and stays within the warning height bounds',()=>{
  assert.equal(districtSurface(0),crossingHeight);
  assert.equal(districtSurface(1),quarterHeight);
  assert.equal(districtSurface(3),worksHeight);
  assert.equal(districtSurface(),undefined);
  assert(quarterHeight(0,0)>.25);
  const floor=quarterFloor(),p=floor.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=-p.getY(i),h=quarterHeight(x,z);
    assert(Math.abs(p.getZ(i)-h)<1e-6);
    assert(h>=0&&h<=deckRise);
    if(Math.abs(x)>=17||Math.abs(z)>=16)assert.equal(h,0);
    const dx=quarterHeight(x+.01,z)-h,dz=quarterHeight(x,z+.01)-h;
    assert(Math.hypot(dx,dz)<=.01*maxGrade);
  }
  floor.dispose();
  for(const p of puddles)assert(wetRoad(p.x,p.z));
  assert(!wetRoad(0,0));
});

test('both cameras aim through the raised junction and down the side streets',()=>{
  for(const [w,h] of [[390,844],[844,390],[1280,720]]){
    const layout=calculateLayout(w,h,w<1000),rig=new ArenaCamera(new OrthographicCamera());
    rig.configure(layout);
    const player={x:0,z:7};
    rig.update(player,'playing',1/60);
    const lens=rig.perspective({player,elevation:quarterHeight(0,7),angle:Math.PI,zoom:1,obstacles:[]},0,true);
    for(const camera of [rig.camera,lens])for(const target of [{x:0,z:0},{x:1,z:-12},{x:9.7,z:0},{x:-5,z:1}]){
      const at=projectPoint(camera,layout,target,.75+quarterHeight(target.x,target.z));
      const hit=groundPoint(camera,layout,at,quarterHeight);
      assert(Math.hypot(target.x-hit.x,target.z-hit.z)<.0001);
    }
  }
});

test('Squall warnings clear the avenue crest all the way to the end of each ray',()=>{
  const {sim:s,driver}=practiceCampaign('assault',6);
  Object.assign(driver.tank,{x:0,z:4});
  s.obstacles=[];s.spawnTimer=999;
  s.enemies=[s.createEnemy('squall',{x:0,z:-4})];s.spawnIndex=1;s.remainingToSpawn--;
  s.updateAll(1/60,new Map());
  const view=new RangedWarning(),m=new Matrix4();
  view.update(s);
  for(const batch of [view.marks,view.wash]){
    assert(batch.count>0);
    for(let i=0;i<batch.count;i++){
      batch.getMatrixAt(i,m);
      const v=m.elements;
      for(let j=-10;j<=10;j++){
        const x=v[12]+v[8]*j/20,z=v[14]+v[10]*j/20;
        assert(v[13]>quarterHeight(x,z));
      }
    }
  }
});

test('train crosses the raised track in both directions and respects camera and motion settings',()=>{
  const view=new QuarterView(),train=view.root.children[1];
  view.update(0,true,false,true);
  assert(train.visible&&train.position.z>16);
  view.update(1,true,false,true);
  assert(train.position.x>0);
  view.update(25,true,false,true);
  assert(train.position.x<0);
  view.update(26,true,true,true);
  assert(!train.visible);
  view.update(27,false,false,true);
  assert(!view.root.visible);
  view.dispose();
});

test('air raid empties the streets, completes the last train and restores service after the wreck',()=>{
  const {sim:s}=practiceCampaign('assault',10);
  const op=s.expedition!.operation!,view=new QuarterView(),train=view.root.children[1];
  const update=(t:number)=>{
    const {alarm,groups,dark}=quarterAlert(op);
    view.update(t,true,false,true,alarm,dark);
    return groups;
  };
  assert.equal(update(0),0);
  assert(train.visible);
  op.tick=48;assert.equal(update(.8),2);
  assert(train.visible&&train.position.x>0);
  op.tick=1440;assert.equal(update(24),4);
  assert(!train.visible);
  op.phase=2;
  assert.equal(update(25),6);
  assert.equal(quarterAlert(op).dark,1);
  op.issued=true;
  op.wreck={id:100,x:0,z:0,angle:0,start:op.tick};
  op.tick+=84;assert.equal(update(26),3);
  op.tick+=96;assert.equal(update(28),0);
  assert.equal(quarterAlert(op).dark,0);
  assert(train.visible&&train.position.x<0);
  view.dispose();
});

test('district siren sounds once per cycle, yields to lock-on and fades on the kill',()=>{
  const {sim:s}=practiceCampaign('assault',10);
  const op=s.expedition!.operation!;
  let alarms=0,fades=0;
  const ctx={state:'running',currentTime:0,createOscillator:()=>({
    frequency:{setValueAtTime(){},exponentialRampToValueAtTime(){}}
  })};
  const audio=new GameAudio({muted:false,musicMuted:true,narratorMuted:true});
  Object.assign(audio,{ctx,engine:{},buses:{},play(){
    alarms++;
    return {gain:{cancelScheduledValues(){},setTargetAtTime(){fades++;}}};
  }});
  audio.update(s);audio.update(s);assert.equal(alarms,1);
  op.tick=720;op.thunder!.locks=[-1];audio.update(s);assert.equal(alarms,1);
  delete op.thunder!.locks;op.tick=1440;audio.update(s);assert.equal(alarms,2);
  op.issued=true;audio.update(s);audio.update(s);assert.equal(fades,1);
  const muted=new GameAudio({muted:true,musicMuted:true,narratorMuted:true});
  Object.assign(muted,{ctx,engine:{},buses:{},play(){assert.fail('muted siren');}});
  op.issued=false;muted.update(s);
});
