import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {arenaId,arenaObstacles,FIELDS} from '../src/arenas';
import {crossingLandscape} from '../src/crossing-landscape';
import {crossingTerrain,decks} from '../src/crossing-terrain';
import {crossingHeight,deckHalfWidth,markerHeight,maxGrade,river} from '../src/crossing-height';
import {crossingFloor} from '../src/district-ground';
import {Miniature} from '../src/miniature';
import {Career} from '../src/career';
import {POINTS} from '../src/config';
import {HostSimulation} from '../src/net/host';
import {validCheckpoint,validSnapshot} from '../src/net/validation';
import {MobileQuality} from '../src/mobile-quality';
import {TankShadows} from '../src/tank-shadows';
import {ArenaScene,batchRigid,ParticleBatches} from '../src/render-batches';
import type {Commit} from '../src/protocol';

test('the ice banks leave all three decks and horizontal firing lines open',()=>{
  const solids=new Miniature(),walls=arenaObstacles(0).filter(o=>o.kind==='cover');
  crossingTerrain(solids,walls);
  const mesh=new THREE.Mesh(solids.geometry(crossingHeight),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
  const ray=new THREE.Raycaster();
  const direction=new THREE.Vector3(0,-1,0);
  assert.deepEqual(decks.map(d=>d.z),[-10,0,8]);
  for(const {z} of decks){
    for(const offset of [-1.75,0,1.75]){
      for(let x=-10.5;x<=-1.5;x+=.5){
        ray.set(new THREE.Vector3(x,2,z+offset),direction);
        assert(!ray.intersectObject(mesh).some(hit=>hit.point.y>0));
      }
    }
    const peak=crossingHeight(river.x,z);
    assert(peak>=.36&&peak<=.39);
    for(const side of [-1,1]){
      const mid=crossingHeight(river.x+side*deckHalfWidth/2,z);
      assert(mid>0&&mid<peak);
      assert(crossingHeight(river.x+side*deckHalfWidth,z)<1e-7);
      ray.set(new THREE.Vector3(river.x,2,z+side*2.99),direction);
      assert(ray.intersectObject(mesh).some(hit=>hit.point.y>peak+.7),'raised centre post');
    }
  }
  ray.far=18;
  for(const gap of FIELDS[0].water){
    ray.set(new THREE.Vector3(-15,.75,gap.z),new THREE.Vector3(1,0,0));
    assert.equal(ray.intersectObject(mesh).length,0);
  }
  mesh.geometry.dispose();mesh.material.dispose();
});

test('snow and decks stay within a centimetre of the driving surface and below seven degrees',()=>{
  const floor=crossingFloor(),p=floor.attributes.position,index=floor.index!;
  const {halfWidth:w,halfDepth:h}=FIELDS[0];
  assert.equal(floor.parameters.width,2*w);assert.equal(floor.parameters.height,2*h);
  const a=new THREE.Vector3(),b=a.clone(),c=a.clone();
  let west=0,east=0,steepest=0;
  for(let i=0;i<index.count;i+=3){
    a.fromBufferAttribute(p,index.getX(i));
    b.fromBufferAttribute(p,index.getX(i+1));
    c.fromBufferAttribute(p,index.getX(i+2));
    const x=(a.x+b.x+c.x)/3,z=-(a.y+b.y+c.y)/3;
    assert(Math.abs((a.z+b.z+c.z)/3-crossingHeight(x,z))<.01);
    if(x<river.x-deckHalfWidth)west=Math.max(west,a.z);
    if(x>river.x+deckHalfWidth)east=Math.max(east,a.z);
    const normal=b.sub(a).cross(c.sub(a)).normalize();
    steepest=Math.max(steepest,Math.acos(normal.z));
  }
  assert(west>.23&&east>.25);
  assert(steepest>6.5*Math.PI/180&&steepest<=Math.atan(maxGrade));
  assert(Math.atan(maxGrade)<7*Math.PI/180);
  floor.dispose();
});

test('a warning centred on an incline clears the uphill side of the deck',()=>{
  const x=river.x-deckHalfWidth/2;
  const y=markerHeight(crossingHeight,x,0,1,.05);
  assert(y>=crossingHeight(x+1,0));
});

test('the crossing backdrop surrounds every heading without entering the chase camera path',()=>{
  const mesh=crossingLandscape();
  const {halfWidth:w,halfDepth:h}=FIELDS[0];
  const {index,attributes:{position}}=mesh.geometry;
  assert(index);
  const box=new THREE.Box3(),v=new THREE.Vector3();
  // Check whole triangles, including the long spans over the river.
  for(let i=0;i<index.count;i+=3){
    box.makeEmpty();
    for(let k=0;k<3;k++)box.expandByPoint(v.fromBufferAttribute(position,index.getX(i+k)));
    const dx=Math.max(0,box.min.x-w,-box.max.x-w),dz=Math.max(0,box.min.z-h,-box.max.z-h);
    assert(Math.hypot(dx,dz)>9.5);
  }
  const ray=new THREE.Raycaster();
  ray.far=180;
  for(const x of [-w,w])for(const z of [-h,h])for(let i=0;i<16;i++){
    const a=i*Math.PI/8;
    ray.ray.origin.set(x,8,z);
    ray.ray.direction.set(Math.sin(a),.25,Math.cos(a)).normalize();
    assert(ray.intersectObject(mesh).length>0);
  }
  mesh.geometry.dispose();mesh.material.dispose();
});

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
function play(quality:MobileQuality,fps:number,seconds:number,squadDpr?:number){
  const transitions:number[]=[];
  for(let i=0;i<fps*seconds;i++)if(quality.sample(1/fps,squadDpr))transitions.push(quality.level);
  return transitions;
}
test('squad restores sharpness on CPU-limited phones and keeps cheaper shadows and particles',()=>{
  for(const fps of [24,30]){
    const q=new MobileQuality();
    play(q,fps,2,2);assert(q.simplified);assert.equal(q.scale,1.25);
    play(q,fps,2,2);assert.equal(q.scale,1);
    play(q,fps,2,2);assert.equal(q.scale,1.25);
    assert.equal(q.particles,fps===24?48:64);
    assert.deepEqual(play(q,fps,20,2),[]);
    play(q,18,2,2);assert.equal(q.scale,1,'a sustained new slowdown bypasses the retry delay');
  }
});
test('squad measures each resolution step and rolls back only the unhelpful one',()=>{
  for(const final of [25,30]){
    const q=new MobileQuality();
    play(q,20,4,2);play(q,24,2,2);assert.equal(q.scale,1);
    play(q,24,2,2);assert.equal(q.scale,.85);
    play(q,final,2,2);assert.equal(q.scale,final===25?1:.85);
    play(q,50,8,2);assert.equal(q.scale,1.25);
  }
});
test('squad rechecks sharpness under a 30 FPS cap and backs off after a costly upgrade',()=>{
  for(const sharp of [24,30]){
    const q=new MobileQuality();
    play(q,24,4,2);play(q,30,31,2);assert.equal(q.scale,1);
    play(q,30,1,2);assert.equal(q.scale,1.25);
    play(q,sharp,2,2);assert.equal(q.scale,sharp===30?1.25:1);
    for(let i=0;i<20;i++){
      play(q,30,1,2);
      assert.equal(q.scale,sharp===30?1.25:1);
    }
  }
});
test('squad skips identical pixel ratios and cancels a trial on reset or mode change',()=>{
  const q=new MobileQuality();
  play(q,23,6,1);assert.equal(q.scale,.85);
  play(q,23,2,1);assert.equal(Math.min(1,q.scale),1);
  q.resetSamples();
  play(q,23,2,2);assert.equal(q.scale,1);
  q.resetSamples();
  assert.equal(q.scale,1.25);assert.equal(q.particles,48);
  assert.equal(q.sample(1/60,2),false);
  assert(q.sample(1/60));assert.equal(q.scale,.85);
});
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
test('arena skips hidden branches, refreshes reappearing poses and respects custom and manual matrices',()=>{
  const scene=new ArenaScene(),branch=new THREE.Group(),child=new THREE.Object3D();
  scene.add(branch);branch.add(child);
  scene.position.x=10;branch.position.x=2;child.position.x=3;
  branch.visible=false;
  scene.updateMatrixWorld();
  assert.equal(child.matrixWorld.elements[12],15);
  scene.visibleOnly=true;
  branch.position.x=6;child.position.x=-2;
  scene.updateMatrixWorld();
  assert.equal(branch.matrix.elements[12],2);assert.equal(child.matrix.elements[12],3);
  branch.visible=true;
  scene.updateMatrixWorld();
  assert.equal(child.matrixWorld.elements[12],14);
  assert.equal(child.matrix.elements[12],-2);
  const camera=new THREE.PerspectiveCamera();
  child.add(camera);
  child.matrixAutoUpdate=false;child.matrix.makeTranslation(4,0,0);
  scene.updateMatrixWorld();
  assert.equal(camera.matrixWorldInverse.elements[12],-20);
  child.matrixWorldAutoUpdate=false;child.matrixWorld.makeTranslation(30,0,0);
  scene.updateMatrixWorld();
  assert.equal(camera.matrixWorldInverse.elements[12],-30);
  branch.visible=false;branch.position.x=7;
  scene.updateMatrixWorld(true);
  assert.equal(branch.matrixWorld.elements[12],17);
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
