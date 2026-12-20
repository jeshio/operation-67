import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {arenaId,arenaObstacles} from '../src/arenas';
import {Career} from '../src/career';
import {POINTS} from '../src/config';
import {HostSimulation} from '../src/net/host';
import {validCheckpoint,validSnapshot} from '../src/net/validation';
import {MobileQuality} from '../src/mobile-quality';
import {TankShadows} from '../src/tank-shadows';
import {batchRigid,ParticleBatches} from '../src/render-batches';
import type {Commit} from '../src/protocol';

test('fixed start keeps spawn and objective paths clear and survives a host switch with destroyed crates',()=>{
  const matchId='winter';
  const maps=new Set<number>();
  for(let round=1;round<=3;round++){
    const assignment={matchId,round,host:-1,hostEpoch:1,nonce:'n',checkpoint:null,
      players:[-1,-2,-3,-4].map(id=>({id,name:'Player',skin:0,connected:true,present:true,foreground:true}))};
    const h=new HostSimulation();h.load(assignment);
    const id=0;
    maps.add(id);
    assert.deepEqual(h.sim.obstacles,arenaObstacles(id));
    for(const {tank:t} of h.sim.members.values())assert(h.sim.walkable(t.x,t.z,.64));
    for(const site of POINTS){
      assert(h.sim.walkable(site.x,site.z,2.6));
      for(const entry of [{x:-17,z:0},{x:17,z:0},{x:0,z:-13},{x:0,z:13}]){
        const path=h.sim.findPath(entry,site,1.3);
        const end=path.at(-1)!;
        assert(end&&Math.hypot(end.x-site.x,end.z-site.z)<2,`arena ${id} blocked at ${site.name}`);
      }
    }
    h.sim.obstacles=h.sim.obstacles.filter(o=>o.kind!=='crate');
    const cp=h.checkpoint();
    assert(validCheckpoint(cp,h.context));
    const other=new HostSimulation();other.load({...assignment,host:-2,hostEpoch:2,checkpoint:cp});
    assert.deepEqual(other.sim.obstacles,h.sim.obstacles);
    assert.equal(arenaId(other.sim.obstacles),id);
    assert(validSnapshot(other.snapshot(),other.context));
  }
  assert.deepEqual([...maps],[0]);
});

const commit=(elapsed:number,score=0,wave=1,round=1):Commit=>({
  matchId:'local',round,hostEpoch:1,tick:elapsed*60,names:[],state:{elapsed,score,wave,phase:'playing'}
});
const storage=()=>{
  const data=new Map<string,string>();
  return {getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v);}};
};
test('career credits confirmed increments once across reload, host migration, rollback and a replay',()=>{
  const db=storage(),c=new Career(db,'player');
  const today=new Date(2026,11,12,10);
  assert(!c.equip(3));assert(c.equip(1));
  c.observe(commit(1),'coop',today);
  c.observe(commit(180,1500,4),'coop',today);
  assert.equal(c.xp,60+30+45+40);
  assert.equal(c.daily(today).value,c.daily(today).goal);
  assert.equal(c.level,2);assert(c.equip(2));
  const restored=new Career(db,'player');
  assert.equal(restored.equipped,2);
  restored.observe({...commit(150,0,3),hostEpoch:2},'coop',today);
  restored.observe(commit(180,1500,4),'coop',today);
  assert.equal(restored.xp,c.xp);
  restored.observe(commit(195,1750,5),'coop',today);
  assert.equal(restored.earned('local',1),c.xp+25);
  restored.observe(commit(0,0,1,2),'coop',today);
  restored.observe(commit(15,0,1,2),'coop',today);
  assert.equal(restored.earned('local',2),5);
  assert.equal(new Career(db,'qa').xp,0);
});
test('late join excludes previous play, day rollover preserves lifetime XP and PvP gives time only',()=>{
  const c=new Career(null,'p');
  const date=new Date(2026,11,12,12);
  for(let i=0;i<3;i++){
    date.setDate(12+i);
    assert.equal(c.daily(date).value,0);
    c.observe(commit(300,3000,6,i+1),'coop',date);
    const xp=c.xp;
    c.observe(commit(480,4500,9,i+1),'coop',date);
    assert.equal(c.xp-xp,175);
  }
  assert(c.badges.find(b=>b.name==='Вахта')!.earned);
  c.observe(commit(1,0,1,5),'race',date);
  c.observe(commit(30,3000,12,5),'race',date);
  assert.equal(c.earned('local',5),10);
});
test('invalid saved kit cannot bypass level locks, blocked storage keeps the career usable',()=>{
  const db=storage();db.setItem('slot','{"kit":3,"xp":-1,"recent":[null]}');
  const c=new Career(db,'slot');assert.equal(c.equipped,0);assert(!c.equip(1.5));
  const memory=new Career({getItem(){throw Error();},setItem(){throw Error();}},'slot');
  assert(memory.equip(1));assert.equal(memory.equipped,1);
});
function play(quality:MobileQuality,fps:number,seconds:number){
  const transitions:number[]=[];
  for(let i=0;i<fps*seconds;i++)if(quality.sample(1/fps))transitions.push(quality.level);
  return transitions;
}
test('mobile quality sheds shadows before pixels and keeps a clear image at 30 FPS',()=>{
  const quality=new MobileQuality();
  for(const dt of [0,-1,NaN,Infinity,.2,.09])assert.equal(quality.sample(dt),false);
  assert.deepEqual(play(quality,60,3),[]);
  assert.equal(quality.simplified,false);
  assert.deepEqual(play(quality,40,5),[1]);
  assert.equal(quality.scale,1.25);assert.equal(quality.particles,96);
  assert.equal(quality.simplified,true);
  assert.deepEqual(play(quality,30,30),[2]);
  assert.equal(quality.scale,1);assert.equal(quality.particles,64);
  assert.deepEqual(play(quality,50,4),[1]);
  assert.equal(quality.scale,1.25);
  assert.deepEqual(play(quality,60,9),[]);
  assert.deepEqual(play(quality,60,1),[0]);
  assert.equal(quality.simplified,false);
});
test('emergency resolution recovers even with a 30 FPS cap and resists repeated failed upgrades',()=>{
  const quality=new MobileQuality();
  assert.deepEqual(play(quality,24,6),[1,2,3]);
  assert.equal(quality.scale,.85);assert.equal(quality.particles,48);
  assert.deepEqual(play(quality,30,3),[]);
  assert.deepEqual(play(quality,30,1),[2]);
  assert.equal(quality.scale,1);
  assert.deepEqual(play(quality,25,2),[3]);
  assert.deepEqual(play(quality,30,29),[]);
  assert.deepEqual(play(quality,30,1),[2]);
  assert.deepEqual(play(quality,50,4),[1]);
  assert.equal(quality.scale,1.25);
});
test('mobile quality ignores isolated stalls and resets partial samples between battles',()=>{
  const quality=new MobileQuality();
  play(quality,25,1);
  quality.resetSamples();
  for(let i=0;i<5;i++){
    assert.deepEqual(play(quality,25,1),[]);
    assert.deepEqual(play(quality,60,1),[]);
  }
  assert.equal(quality.level,0);
});
test('tank shadows reuse a bounded batch and clear stale vehicles between frames',()=>{
  const shadows=new TankShadows(),mesh=shadows.mesh,buffer=mesh.instanceMatrix;
  assert.equal(mesh.visible,false);
  shadows.add({x:2,z:3},0,1);shadows.flush();
  assert.equal(mesh.count,1);assert.equal(mesh.visible,true);
  assert.equal(mesh.material.depthWrite,false);assert(mesh.renderOrder<0);
  const m=new THREE.Matrix4();mesh.getMatrixAt(0,m);
  assert(Math.abs(m.elements[12]-2.26)<.001&&Math.abs(m.elements[14]-2.84)<.001);
  shadows.clear();
  for(let i=0;i<buffer.count+2;i++)shadows.add({x:i,z:0},1,2);
  shadows.flush();
  assert.equal(mesh.count,buffer.count);assert.equal(mesh.instanceMatrix,buffer);
  shadows.clear();shadows.flush();
  assert.equal(mesh.count,0);assert.equal(mesh.visible,false);
});
test('rigid batches preserve local poses and moving subtrees, particle buffers reuse their peak',()=>{
  const group=new THREE.Group(),arm=new THREE.Group(),base=new THREE.Group();
  group.position.x=9;group.add(arm,base);base.position.x=3;
  const geometry=new THREE.BoxGeometry(),material=new THREE.MeshStandardMaterial({color:0x12abab});
  const a=new THREE.Mesh(geometry,material),b=a.clone(),c=a.clone();
  a.position.x=1;arm.add(c);base.add(a,b);
  batchRigid(group,new Set([arm]),true);
  assert.equal(c.parent,arm);
  const batch=group.children.find(o=>o instanceof THREE.InstancedMesh) as THREE.InstancedMesh;
  const m=new THREE.Matrix4();batch.getMatrixAt(0,m);
  assert.equal(batch.count,2);assert.equal(m.elements[12],4);
  const scene=new THREE.Scene(),particles=new ParticleBatches(scene,10);
  particles.update([{mesh:a},{mesh:b}]);particles.update([]);assert(!scene.children[0].visible);
  particles.update([{mesh:a}]);assert.equal(scene.children.length,1);
  assert.equal((scene.children[0] as THREE.InstancedMesh).count,1);
});

test('exact squad score counts for medals and partial XP carries across rounds without crediting a late join',()=>{
  const c=new Career(null,'p');
  const now=new Date(2026,11,12,10);
  c.observe(commit(90,200),'coop',now);
  c.observe(commit(90,300),'coop',now);
  assert.equal(c.xp,0);
  c.observe(commit(0,0,1,2),'coop',now);
  c.observe(commit(5,150,1,2),'coop',now);
  assert.equal(c.xp,5);
  c.observe(commit(7,6600,1,2),'coop',now);
  assert(c.badges.find(b=>b.name==='Отряд 67')!.earned);
});
