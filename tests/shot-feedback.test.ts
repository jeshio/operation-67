import test from 'node:test';
import assert from 'node:assert/strict';
import { OrthographicCamera, Vector3 } from 'three';
import { ArenaCamera, cameraFrame } from '../src/camera';
import { bossBlastAge, ShotFeedback } from '../src/feedback';
import { Simulation, type GameEvent } from '../src/simulation';
import { calculateLayout } from '../src/view';

const shot:GameEvent={type:'shot',x:0,z:0,owner:'roma',source:-1,weapon:'roma'};
const hit:GameEvent={...shot,type:'hit',target:7,damage:25};
const kill:GameEvent={type:'explode',owner:'roma',tier:'regular',target:7,x:0,z:0,weapon:'light'};

test('boss breakup starts at quarter speed and regains real time after 600 ms at any frame rate',()=>{
  assert.equal(bossBlastAge(-.01),0);
  for(const hz of [30,60,120,144]){
    let age=0;
    for(let i=1;i<=hz;i++){
      const step=bossBlastAge(i/hz)-bossBlastAge((i-1)/hz);
      assert(step*hz>=.25&&step*hz<1.00001);
      if(i===1)assert(step*hz<.28);
      if((i-1)/hz>=.6)assert(Math.abs(step*hz-1)<1e-7);
      age+=step;
    }
    assert(Math.abs(age-.775)<1e-7);
  }
});

test('a real solo gun confirms damage and destruction only after the shell arrives',()=>{
  const s=new Simulation(),effects=new ShotFeedback();
  s.start(false);s.obstacles=[];s.drainEvents();
  const target=s.createEnemy('shooter',{x:s.player.x,z:s.player.z-7});
  target.hp=50;s.enemies=[target];
  for(const result of ['hit','kill']){
    s.shoot(s.player,'roma',25);
    assert.equal(effects.handle(s.drainEvents(),s.localId),undefined);
    assert(effects.advance(1/30)>0);
    for(let i=0;i<60&&s.bullets.length;i++)s.updateBullets(1/60);
    assert.equal(effects.handle(s.drainEvents(),s.localId),result);
    effects.advance(.3);
  }
  assert.equal(s.enemies.length,0);
});

test('allies, incoming rounds, shields, cover, decoys and drone damage cannot confirm a gun hit',()=>{
  const effects=new ShotFeedback();
  const events:GameEvent[]=[
    {...shot,source:-2},{...shot,weapon:'copy'},{...hit,source:-2},{...hit,target:0},
    {...hit,target:-1},{...hit,type:'shield'},{...hit,damage:0},{...hit,target:undefined},
    {...hit,weapon:'copy'},{...hit,weapon:'drone'},kill,
  ];
  assert.equal(effects.handle(events,-1),undefined);
  assert.equal(effects.advance(.03),0);
  assert.equal(effects.handle([hit,{...hit,source:-2},kill],-1),'hit');
  assert.equal(effects.handle([hit,{...kill,target:8}],-1),'hit');
  assert.equal(effects.handle([kill],-1),undefined);
});

test('piercing and splash damage preserve the kill marker, including PvP and artillery',()=>{
  const effects=new ShotFeedback();
  assert.equal(effects.handle([hit,{...hit,weapon:'splash',target:9},kill,hit],-1),'kill');
  effects.advance(.08);
  assert.equal(effects.handle([hit],-1),undefined);
  effects.advance(.12);
  assert.equal(effects.handle([hit],-1),'hit');
  assert.equal(effects.handle([{...hit,target:-2,weapon:'arc'},{...kill,target:-2,actorId:-2}],-1),'kill');
  effects.advance(.45);
  assert.equal(effects.markTime,0);
});

test('recoil varies by gun and stays bounded across rapid fire, double barrels and resets',()=>{
  const effects=new ShotFeedback();
  const peaks=(['scout','engineer','recruit','assault','guardian','artillery'] as const).map(role=>{
    effects.handle([shot],-1,role);
    return effects.advance(.036);
  });
  assert(peaks.every((v,i)=>v>0&&v<.03&&(!i||v>peaks[i-1])));
  for(let i=0;i<20;i++){
    effects.handle([{...shot,powered:true},{...shot,powered:true}],-1,'assault');
    assert.equal(effects.advance(.036),peaks[3]*1.15);
  }
  assert.equal(effects.advance(.15),0);
  effects.handle([shot,hit,kill],-1);
  effects.reset();
  assert.equal(effects.advance(.03),0);
  assert.equal(effects.markTime,0);
});

test('the chase camera recoils along the sightline, matches the worker and respects reduced motion',()=>{
  const rig=new ArenaCamera(new OrthographicCamera()),worker=new ArenaCamera(new OrthographicCamera());
  const layout=calculateLayout(390,844,true);
  rig.configure(layout);
  const view={player:{x:2,z:-3},angle:1.64,zoom:1,obstacles:[]};
  const resting=rig.perspective(view,1/60);
  const position=resting.position.clone(),forward=resting.getWorldDirection(new Vector3());
  const original=cameraFrame(resting);
  const kicked=rig.perspective({...view,recoil:.029},1/60);
  const displacement=position.sub(kicked.position);
  assert(displacement.length()>.1&&displacement.normalize().dot(forward)>.999999);
  assert(kicked.getWorldDirection(new Vector3()).distanceTo(forward)<1e-8);
  const copy=worker.restore(cameraFrame(kicked),layout);
  assert.deepEqual(cameraFrame(copy),cameraFrame(kicked));
  assert.deepEqual(cameraFrame(rig.perspective({...view,recoil:.029},1/60,true)),original);
  assert.deepEqual(cameraFrame(rig.perspective(view,1/60)),original);
});
