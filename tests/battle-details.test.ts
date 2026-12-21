import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {Flybys,overRiver,impactMaterial} from '../src/battle-contact';
import {BattleDetails} from '../src/battle-details';
import {DroneView} from '../src/drone-view';
import {CoopSimulation} from '../src/coop';
import {crossingHeight} from '../src/crossing-height';

function crew(){
  const s=new CoopSimulation();
  const a=s.addMember(-1,'A',0),b=s.addMember(-2,'B',1);
  s.start(false);s.assignRole(a,'engineer');s.localId=a.id;
  s.player=a.tank;s.allies=[a.tank,b.tank];s.breakTime=0;
  Object.assign(a.tank,{x:0,z:0,angle:0,bodyAngle:0});
  Object.assign(b.tank,{x:-5,z:0,angle:0,bodyAngle:0});
  return {s,a,b};
}

test('river contacts exclude intact decks and both banks',()=>{
  const {s}=crew();
  assert(overRiver(s,{x:-6,z:-5}));
  assert(!overRiver(s,{x:-6,z:0}));
  assert(!overRiver(s,{x:-10,z:-5}));
  assert(!overRiver(s,{x:-2,z:-5}));
  assert.equal(impactMaterial(s,{type:'hit',x:-19,z:2.1}),'snow');
  assert.equal(impactMaterial(s,{type:'hit',x:-15.2,z:2.4}),'brick');
  assert.equal(impactMaterial(s,{type:'hit',x:-19,z:2.1,target:1}),undefined);
});

test('flyby waits for the projectile to pass, filters hits and throttles bursts',()=>{
  const {s}=crew(),f=new Flybys();
  const shot={x:1.5,z:-.2,vx:0,vz:10,damage:1,power:false,id:10,life:3,owner:'enemy' as const};
  s.bullets=[shot];s.elapsed=1;
  assert(!f.sample(s));
  s.elapsed+=.035;shot.z=.15;assert.equal(f.sample(s),shot);
  s.bullets=[{...shot,id:11}];s.elapsed+=.15;assert(!f.sample(s));
  s.elapsed+=1;s.bullets[0].x=.45;assert(!f.sample(s));
  s.elapsed+=.1;s.bullets[0].x=-1.7;assert.equal(f.sample(s),s.bullets[0]);
});

test('repair beam follows the displayed moving hull and its elevation, even after host sample',()=>{
  const {a,b}=crew(),scene=new THREE.Scene(),view=new DroneView(scene);
  a.tank.kit!.flight={next:2.2,beams:[{kind:'repair',unit:0,target:b.id,x:-5,z:0}],kills:0,blocks:0};
  const lights=scene.getObjectByName('drone-lights') as THREE.InstancedMesh;
  for(const x of [-5,-6.5]){
    view.update([a.tank,b.tank],1,false,t=>t.id===b.id?{x,z:0}:t,1,1.42,[],crossingHeight,a.id);
    const beam=new THREE.Matrix4();lights.getMatrixAt(0,beam);
    const contact=new THREE.Vector3(0,0,.5).applyMatrix4(beam);
    assert(Math.abs(contact.x-(x+.62+.08*Math.sin(5)))<.002);
    assert(Math.abs(contact.y-(.93+crossingHeight(contact.x,-.51)))<.002);
    assert(lights.count<=lights.instanceMatrix.count);
  }
  view.reset();assert(!lights.visible);
});

test('detail batches stay bounded through repeated splashes and clear on reduced motion',()=>{
  const {s}=crew(),scene=new THREE.Scene(),view=new BattleDetails(scene);
  for(let i=0;i<100;i++)view.splash({type:'explode',x:-6,z:4},{x:-6,z:4},0);
  view.update(s,.35,true,undefined,[],t=>t,crossingHeight);
  assert(scene.children.some(q=>q.visible));
  for(const q of scene.children)assert((q as THREE.InstancedMesh).count<=(q as THREE.InstancedMesh).instanceMatrix.count);
  view.update(s,.36,false,undefined,[],t=>t,crossingHeight);
  assert(!scene.children.some(q=>q.visible));
});

test('alternating barrels change presentation only and rejoin the original shot',()=>{
  const {s}=crew(),view=new BattleDetails(new THREE.Scene());
  const tip={x:0,z:1.25,y:.75,vx:0,vz:10,barrel:0,bulletId:6};
  const event={x:0,z:0,type:'shot' as const,owner:'enemy',weapon:'shooter',source:2,muzzles:[tip]};
  view.handle(event,s,0,[]);
  const first=view.muzzle(event,tip,0);
  view.handle(event,s,.18,[]);
  const second=view.muzzle(event,tip,.18);
  assert(first.x<0&&second.x>0);
  assert.equal(tip.x,0);assert.equal(tip.z,1.25);
  const shot=new THREE.Mesh();view.offset(6,shot,.18);
  assert(Math.abs(shot.position.x-second.x)<.001);
  shot.position.set(0,0,0);view.offset(6,shot,.4);assert.equal(shot.position.length(),0);
});

test('a solo repair emits a weld on the hull and keeps the drone off the sightline',()=>{
  const {a}=crew(),scene=new THREE.Scene(),view=new DroneView(scene);
  const lights=scene.getObjectByName('drone-lights') as THREE.InstancedMesh;
  const craft=scene.getObjectByName('drone-hulls') as THREE.InstancedMesh;
  a.tank.hp=50;
  const draw=(yaw:number)=>{
    a.tank.angle=yaw;
    view.update([a.tank],yaw,false,t=>t,1,yaw,[],undefined,a.id,[a],true);
    const m=new THREE.Matrix4();craft.getMatrixAt(0,m);
    const p=new THREE.Vector3().setFromMatrixPosition(m);
    assert(Math.abs(p.x*Math.cos(yaw)-p.z*Math.sin(yaw))>1);
  };
  draw(0);const idle=lights.count;
  a.tank.netRepairing=true;
  for(let i=0;i<24;i++){draw(i*.3);assert(lights.count>idle);}
  a.tank.netRepairing=false;draw(8);assert.equal(lights.count,idle);
});
