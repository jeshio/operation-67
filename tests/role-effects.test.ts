import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { FortressWaves } from '../src/fortress-waves';
import { crossingFloor } from '../src/district-ground';
import { travelTime } from '../src/fortress-front';
import { fortressBlast, fortressDamage, powerDuration } from '../src/roles';
import { fortressPhase, stowTurret } from '../src/fortress-view';
import { RoleEffects } from '../src/role-effects';
import { aimArea, paintSkills } from '../src/skill-view';
import { BoundaryTracker, skillSupport, supportFields } from '../src/skill-zones';
import { StreetMeshes } from '../src/street-models';
import { beginSkill } from '../src/skills';
import { CoopSimulation } from '../src/coop';
import { NET } from '../src/net/config';

function party(){
  const s=new CoopSimulation(),scene=new THREE.Scene(),effects=new RoleEffects(scene);
  const members=(['guardian','engineer','scout','assault'] as const).map((role,i)=>{
    const m=s.addMember(-1-i,'P'+i,i);s.assignRole(m,role);return m;
  });
  s.start();
  const friends=members.map((m,i)=>{
    m.shield=0;
    return Object.assign(m.tank,{x:i*2,z:0});
  });
  const fields=scene.children.filter(g=>g.name==='squad-field');
  const motes=scene.getObjectByName('role-particles') as THREE.Mesh<THREE.InstancedBufferGeometry>;
  const surface=(i:number)=>(fields[i] as THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>);
  return {s,members,friends,scene,effects,fields,motes,surface};
}

test('overheated exhaust clears with the timer and respects reduced motion',()=>{
  const {friends,effects,motes}=party(),t=friends[3];
  t.kit!.overheatUntil=3;
  const count=(now:number,still=false)=>{
    effects.update([t],now,still,true,q=>q,1,now);
    const g=motes.geometry,style=g.getAttribute('style');
    return motes.visible?Array.from({length:g.instanceCount},(_,i)=>style.getZ(i)).filter(z=>z>=5).length:0;
  };
  assert.equal(count(2),10);assert.equal(count(2.1,true),0);
  assert.equal(count(2.4),10);assert.equal(count(3),0);
  delete t.kit!.overheatUntil;t.kit!.cooledAt=3;
  assert.equal(count(3.15),12);assert.equal(count(3.2,true),0);assert.equal(count(3.5),0);
});

test('skills and aim leave the ground clear while incoming attacks keep their warnings',()=>{
  const {s,friends}=party();
  s.player=friends[0];s.allies=friends;s.breakTime=0;s.elapsed=10;
  const b=new StreetMeshes();
  for(const t of friends){
    t.kit!.last=s.elapsed;
    beginSkill(t,{x:7,z:3},s.elapsed,s.wave);
  }
  const draw=()=>{
    b.begin();paintSkills(b,s,true,aimArea(s,{x:1,z:1},true));b.end();
    return b.root.children.filter(m=>m.visible&&(m as THREE.Mesh).geometry.type==='RingGeometry') as THREE.InstancedMesh[];
  };
  assert.deepEqual(draw(),[]);
  friends[1].cast={x:4,z:2,r:3,until:10.2,damage:30,echo:true};
  assert.equal(draw()[0]?.count,2);
  delete friends[1].cast;
  assert.deepEqual(draw(),[]);
});

test('walls do not grant radial protection, unlike a shielded copy',()=>{
  const {friends,effects,motes}=party();
  const [guard,engineer,scout,target]=friends;
  beginSkill(guard,guard,9,1);
  engineer.kit!.field={x:2,z:0,r:4,until:16};
  const read=()=>skillSupport(supportFields(friends,10),target);
  assert.deepEqual(read(),{shield:false,repair:false});
  target.x=4;
  assert.deepEqual(read(),{shield:false,repair:true});
  guard.x=-4;
  assert.deepEqual(read(),{shield:false,repair:true});
  guard.kit!.mods[50]=0;
  assert.deepEqual(read(),{shield:false,repair:true});
  target.x=10;
  scout.kit!.bonds=[2,4].map(index=>({index,mate:index===2?guard.id:engineer.id,x:10,z:0,until:12,next:11}));
  assert.deepEqual(read(),{shield:true,repair:true});
  scout.netInactive=true;
  assert.deepEqual(read(),{shield:false,repair:false});
  const draw=(now:number)=>effects.update(friends,now,true,false,t=>t,1,now);
  draw(10);assert(motes.visible);
  draw(16);assert(!motes.visible);
});

test('boundary hints need proximity and a live crossing before pointing back',()=>{
  const {friends}=party();
  const [guard,driver]=friends;
  guard.role='engineer';
  const station=guard.kit!.field={x:0,z:0,r:5.5,until:13};
  const tracker=new BoundaryTracker();
  const at=(x:number,now:number)=>{
    driver.x=x;return tracker.update(supportFields(friends,now),driver,now);
  };
  assert.equal(at(6,8)?.arrow,0); // first snapshot already outside
  assert.equal(at(1,9),undefined);
  assert.equal(at(4,10)?.opacity,1);
  assert.equal(at(5.49,10.1)?.arrow,0);
  assert.equal(at(5.6,10.2)?.arrow,1);
  const fading=at(6,10.3)!;
  assert(fading.afterglow>0&&fading.afterglow<1);
  assert.equal(at(6,10.5)?.afterglow,0);
  assert.equal(at(6,11.4)?.arrow,0);
  assert.equal(at(4,11.6)?.arrow,0);
  station.x=-2; // the moving station can cross a stationary driver
  assert.equal(at(4,11.7)?.arrow,1);
  assert.equal(at(9,11.8),undefined);
  assert.equal(at(2,12)?.arrow,0);
  assert.equal(at(4,13),undefined);
});

test('overlapping repair stations hide internal seams and cancel a return on re-entry',()=>{
  const {friends}=party(),tracker=new BoundaryTracker();
  const [other,engineer,driver]=friends;
  other.role='engineer';
  other.kit!.field={x:0,z:0,r:4,until:16};
  engineer.kit!.field={x:5,z:0,r:4,until:16};
  const at=(x:number,now:number)=>{
    driver.x=x;return tracker.update(supportFields(friends,now),driver,now);
  };
  assert.equal(at(3.6,10),undefined);
  assert.equal(at(4.4,10.1),undefined);
  assert.equal(at(8,11)?.arrow,0);
  assert.equal(at(9,11.1)?.arrow,1);
  assert.equal(at(8.9,11.2)?.arrow,0);
  assert.equal(at(9.1,11.3)?.arrow,1);
  tracker.reset();
  assert.equal(at(9.1,11.4)?.arrow,0);
  driver.hp=0;
  assert.equal(at(9.1,11.5),undefined);
});

test('ground preview and local cues share one reusable mesh, clear on cancel and respect the aim clamp',()=>{
  const {s,friends,effects,scene}=party(),[guard,driver]=friends;
  s.player=driver;guard.role='engineer';guard.kit!.field={x:0,z:0,r:4,until:20};
  const mesh=scene.getObjectByName('skill-guidance') as THREE.Mesh;
  const draw=(preview=false)=>effects.update(friends,10,true,false,t=>t,1,10,
    {id:driver.id,aim:preview?aimArea(s,{x:102,z:0},true):undefined});
  const initial=scene.children.length;
  draw();assert(mesh.visible);assert.equal(mesh.position.x,2);
  draw(true);assert.equal(mesh.position.x,19);assert.equal(mesh.scale.x,4);
  driver.x=0;draw();assert(!mesh.visible);
  draw(true);effects.reset();assert(!mesh.visible);
  assert.equal(scene.children.length,initial);
});

test('the outpost preview shares the curved wall surface and vanishes on cast or cancel',()=>{
  const {s,friends,scene,effects}=party(),[guard]=friends;
  s.player=guard;guard.kit!.mods[50]=0;
  const preview=scene.getObjectByName('energy-wall-preview') as THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>;
  const wall=scene.getObjectByName('energy-wall') as typeof preview;
  const target={x:10,z:3},aim=aimArea(s,target,true);
  const draw=(show:boolean)=>effects.update(friends,1,true,false,t=>t,1,1,{id:guard.id,aim:show?aim:undefined});
  draw(true);assert(preview.visible&&!wall.visible);
  assert.equal(preview.geometry,wall.geometry);
  assert.equal(preview.material.fragmentShader,wall.material.fragmentShader);
  assert(preview.material.uniforms.fade.value<1);
  draw(false);assert(!preview.visible);
  draw(true);beginSkill(guard,target,0,1);draw(false);
  assert(wall.visible&&!preview.visible);
  assert.deepEqual(wall.position,preview.position);
  assert.equal(wall.rotation.y,preview.rotation.y);
  assert.equal(wall.scale.x,preview.scale.x);
});

test('the wall tracks aim, flashes, shatters once and resets without leaving a dome',()=>{
  const {friends,effects,scene,fields}=party(),[guard]=friends;
  guard.angle=0;beginSkill(guard,{x:0,z:5},0,1);
  const wall=scene.getObjectByName('energy-wall') as THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>;
  const pieces=scene.getObjectByName('wall-fragments') as THREE.InstancedMesh;
  const draw=(now:number,reduced=false)=>effects.update(friends,now,reduced,false,t=>({x:t.x+.25,z:t.z}),1,now);
  draw(1);
  assert(wall.visible);assert.equal(wall.position.x,.25);assert.equal(wall.position.z,2.15);
  assert(fields.every(f=>!f.visible));
  guard.angle=Math.PI/2;draw(1.2);assert.equal(wall.position.x,2.4);
  const hit={type:'shield' as const,x:2.15,z:0,actorId:guard.id,weapon:'wall'};
  effects.block(hit,friends,1.25);draw(1.5);
  assert.equal(wall.material.uniforms.age.value,.25);
  draw(1.51,true);assert.equal(wall.material.uniforms.age.value,1);
  delete guard.kit!.field;
  effects.block({...hit,weapon:'wall-break',impacts:[{x:2,z:-4},{x:2,z:4}]},friends,2);
  draw(2.1);assert(!wall.visible);assert(pieces.visible&&pieces.count>0);
  draw(2.6);assert(!pieces.visible);
  beginSkill(guard,guard,3,1);
  draw(7.9);assert(wall.material.uniforms.fade.value<1);
  draw(8);assert(!wall.visible);
});

test('a deployed wall, fortress and copy coexist with exactly two domes',()=>{
  const {friends,effects,fields,surface}=party();
  const [guard,,scout]=friends;
  guard.netPower=4;
  beginSkill(guard,guard,0,1);
  const draw=()=>effects.update(friends,1,false,false,t=>t,1,1);
  draw();
  assert.equal(fields.filter(f=>f.visible).length,1);
  assert.equal(surface(0).material.uniforms.fortress.value,true);
  guard.kit!.mods[50]=0;
  guard.x=8;
  scout.kit!.bonds=[{index:2,x:10,z:-3,until:4,next:2,mate:guard.id}];
  draw();
  assert.deepEqual(fields.filter(f=>f.visible).map(f=>[f.position.x,f.scale.x]),[[8,7],[10,2.5]]);
  assert.equal(surface(1).material.uniforms.fortress.value,false);
  guard.netInactive=true;scout.hp=0;
  draw();assert(fields.every(f=>!f.visible));
});

test('fortress tint follows each core independently and never transfers to another shield',()=>{
  const {friends,effects,surface}=party();
  const [guard,second,scout]=friends;
  second.role='guardian';
  guard.netPower=second.netPower=5;
  const a=guard.kit!.core={energy:0,shot:false,dash:false,waves:0,reflected:0};
  second.kit!.core={...a,energy:150};
  scout.kit!.bonds=[{index:2,x:10,z:-3,until:4,next:2,mate:guard.id}];
  const draw=(clock:number,still=false)=>{
    effects.update(friends,clock,still,false,t=>t,16,1);
    return [0,1,2].filter(i=>surface(i).visible).map(i=>surface(i).material.uniforms.charge.value);
  };
  assert.deepEqual(draw(1),[0,1,0]);
  a.energy=75;
  const warming=draw(1.04)[0];
  assert(warming>0&&warming<.5);
  assert.equal(draw(1.04)[0],warming);
  assert.deepEqual(draw(1.05,true),[.5,1,0]);
  a.energy=150;
  assert.deepEqual(draw(1.06,true),[1,1,0]);
  a.energy=0;guard.netPower=fortressBlast.lead;
  assert.deepEqual(draw(1.07,true),[1,1,0]);
  guard.netPower=0;
  assert.deepEqual(draw(1.08),[1,0]);
  second.netPower=0;
  assert.deepEqual(draw(1.09),[0]);
  effects.reset();
  guard.netPower=powerDuration(guard);
  assert.deepEqual(draw(1.1),[0,0]);
});

test('the released shell keeps the final hit through a slot change and fractures only on the host timer',()=>{
  const {friends,effects,surface}=party();
  const [first,guard,scout]=friends;
  guard.role='guardian';
  first.netPower=guard.netPower=5;
  guard.kit!.core={energy:75,shot:false,dash:false,waves:0,reflected:0};
  scout.kit!.bonds=[{index:2,x:10,z:-3,until:4,next:2,mate:guard.id}];
  const draw=(clock:number,still=false)=>effects.update(friends,clock,still,false,t=>t,16,1);
  const state=(i:number)=>{
    const u=surface(i).material.uniforms;
    return [u.charge.value,u.fracture.value];
  };
  draw(1);
  const glass=surface(1).geometry;
  assert.deepEqual(state(1),[.5,0]);
  guard.kit.core.energy=0;
  guard.netPower=fortressBlast.lead;
  effects.discharge(guard.id,fortressDamage(150).center);
  draw(1.01);
  assert.deepEqual(state(1),[1,0]);
  guard.netPower=fortressBlast.lead/2;
  first.netPower=0;
  draw(1.36);
  assert.equal(surface(0).geometry,glass);
  assert.deepEqual(state(0),[1,.5]);
  assert.deepEqual(state(1),[0,0]);
  draw(2);
  assert.deepEqual(state(0),[1,.5]);
  draw(2.1,true);
  const fixed=state(0);
  assert(fixed[0]===1&&fixed[1]>0&&fixed[1]<.29);
  guard.netPower=.01;
  draw(2.2,true);
  assert.deepEqual(state(0),fixed);
  guard.netPower=0;
  draw(2.3);
  assert.deepEqual(state(0),[0,0]);
  guard.netPower=powerDuration(guard);
  draw(2.4);
  assert.deepEqual(state(0),[0,0]);
});

test('shards meet on a closed hemisphere before release, with only the ground edge open',()=>{
  const {surface}=party();
  const geometry=surface(0).geometry,index=geometry.index!;
  const {position,shard}=geometry.attributes;
  const point=(i:number)=>new THREE.Vector3().fromBufferAttribute(position,index.getX(i));
  const key=(p:THREE.Vector3)=>p.toArray().map(x=>Math.round(x*1e5)).join(',');
  const seams=new Map<string,number>();
  for(let i=0;i<index.count;i+=3){
    const a=point(i),b=point(i+1),c=point(i+2);
    const normal=new THREE.Triangle(a,b,c).getNormal(new THREE.Vector3());
    assert(normal.dot(a)>0);
    const pivot=new THREE.Vector4().fromBufferAttribute(shard,index.getX(i));
    for(let j=0;j<3;j++){
      const p=point(i+j),q=point(i+(j+1)%3);
      assert(Math.abs(p.length()-1)<1e-5&&p.y>=-1e-5);
      assert(pivot.equals(new THREE.Vector4().fromBufferAttribute(shard,index.getX(i+j))));
      if(Math.max(p.y,q.y)<1e-5)continue;
      const edge=[key(p),key(q)].sort().join(':');
      seams.set(edge,(seams.get(edge)??0)+1);
    }
  }
  assert(seams.size>0&&[...seams.values()].every(count=>count===2));
});

test('a weak finale lifts less ground than deployment, a full one lifts more at the same range',()=>{
  const scene=new THREE.Scene(),waves=new FortressWaves(scene);
  const floor=new THREE.Mesh(new THREE.PlaneGeometry());
  floor.scale.set(44,32,1);
  const rocks=scene.getObjectByName('fortress-rubble') as THREE.InstancedMesh;
  const front=scene.getObjectByName('fortress-shock') as THREE.Mesh<THREE.PlaneGeometry,THREE.ShaderMaterial>;
  const sample=(peak:number,final=true)=>{
    waves.update([{x:0,z:0,at:0,reach:final?11:7,peak,final}],.4*travelTime(final),false,false,floor);
    const pos=floor.geometry.attributes.position,u=front.material.uniforms;
    return {height:Math.max(...Array.from({length:pos.count},(_,i)=>pos.getZ(i))),
      heat:u.heat.value,count:rocks.count,edge:u.edge.value};
  };
  const weak=sample(50),opening=sample(80,false),half=sample(200),full=sample(350);
  for(const key of ['height','heat','count'] as const){
    assert(weak[key]<opening[key]&&opening[key]<full[key],key);
    assert(weak[key]<half[key]&&half[key]<full[key],key);
  }
  assert.equal(weak.edge,full.edge);
});

test('Fortress raises the crossing on top of the road grade without flattening or accumulating height',()=>{
  const waves=new FortressWaves(new THREE.Scene()),base=crossingFloor(),floor=new THREE.Mesh(base);
  const blast=[{x:8,z:1,at:1,final:true,reach:11}];
  waves.update(blast,1.32,false,false,floor);
  const p=floor.geometry.attributes.position,b=base.attributes.position;
  assert.equal(p.count,b.count);
  let raised=0;
  for(let i=0;i<p.count;i++){
    assert.equal(p.getX(i),b.getX(i));assert.equal(p.getY(i),b.getY(i));
    assert(p.getZ(i)>=b.getZ(i));
    if(p.getX(i)===-6)assert.equal(p.getZ(i),b.getZ(i));
    if(p.getZ(i)>b.getZ(i))raised++;
  }
  assert(raised>0);
  const first=p.array.slice();
  waves.update(blast,1.32,false,false,floor);
  assert.deepEqual(p.array,first);
  waves.reset();assert.equal(floor.geometry,base);
});

test('Fortress raises the actual arena floor, releases fragments and leaves the original mesh intact',()=>{
  const scene=new THREE.Scene(),waves=new FortressWaves(scene);
  const flat=new THREE.PlaneGeometry(),floor=new THREE.Mesh(flat);
  floor.scale.set(44,32,1);
  const blasts=Array.from({length:NET.players},(_,x)=>({x,z:0,at:1,final:true,reach:11}));
  const rocks=scene.getObjectByName('fortress-rubble') as THREE.InstancedMesh;
  const fronts=scene.children.filter(m=>m.name==='fortress-shock');
  waves.update(blasts,1.32,false,false,floor);
  assert.equal(fronts.filter(m=>m.visible).length,NET.players);
  assert(rocks.count>0&&rocks.count<=rocks.instanceMatrix.count);
  assert.notEqual(floor.geometry,flat);
  const pos=floor.geometry.attributes.position;
  assert(Array.from({length:pos.count},(_,i)=>pos.getZ(i)).some(z=>z>1));
  waves.update(undefined,4,false,false,floor);
  assert.equal(floor.geometry,flat);
  assert(!rocks.visible&&fronts.every(m=>!m.visible));
  waves.update(blasts,1.3,true,true,floor);
  assert.equal(floor.geometry,flat);assert(!rocks.visible);
  assert(fronts.some(m=>m.visible));
  waves.reset();assert(fronts.every(m=>!m.visible));
});

test('Fortress reverses its hinged plates before expiry and follows the extended power timer',()=>{
  const {friends,effects,scene}=party(),guard=friends[0];
  guard.talents=['anchor'];
  const duration=powerDuration(guard);
  const part=(name:string)=>scene.getObjectByName('fortress-'+name) as THREE.InstancedMesh;
  const draw=(left:number,reduced=false)=>{
    guard.netPower=left;
    effects.update(friends,13,reduced);
  };
  const pose=(partName:string)=>new THREE.Matrix4().fromArray(part(partName).instanceMatrix.array);
  draw(duration);
  assert(!part('plates').visible);
  assert.equal(stowTurret(fortressPhase(guard,false)),0);
  draw(duration-.1);
  assert.equal(part('plates').count,2);
  draw(duration-1.35*.5);
  assert.equal(part('plates').count,8);
  assert.equal(part('roof').count,8);
  const half=pose('roof');
  assert(!part('eye').visible);
  draw(duration-1.94);
  assert(!half.equals(pose('roof')));
  assert.equal(stowTurret(fortressPhase(guard,false)),1);
  assert(part('eye').visible&&part('lens').visible&&part('glow').visible);
  const eye=pose('eye'),plate=pose('plates');
  guard.angle+=1;
  draw(duration-2.4);
  assert(!eye.equals(pose('eye')));
  assert(plate.equals(pose('plates')));
  assert(!part('glow').visible);
  draw(1.05*.5);
  assert(half.equals(pose('roof')));
  assert(!part('eye').visible);
  draw(0);
  assert(!part('plates').visible&&!part('roof').visible&&!part('beacon').visible);
});

test('Fortress can stay fully deployed without blinking, and clears on disconnect or reset',()=>{
  const {friends,effects,scene}=party();
  const part=(name:string)=>scene.getObjectByName('fortress-'+name) as THREE.InstancedMesh;
  const draw=(left:number)=>{
    for(const t of friends){t.role='guardian';t.netPower=left;}
    effects.update(friends,1,true);
  };
  draw(6);
  assert.equal(part('plates').count,NET.players*8);
  assert.equal(part('glow').count,NET.players);
  const start=part('beacon').instanceColor!.array.slice();
  draw(.01);
  assert.deepEqual(part('beacon').instanceColor!.array,start);
  friends[0].netInactive=true;friends[1].hp=0;
  draw(5);
  assert.equal(part('plates').count,16);
  assert.equal(part('glow').count,2);
  effects.reset();
  assert(scene.children.filter(m=>m.name.startsWith('fortress-')).every(m=>!m.visible));
});

test('Fortress follows the displayed hull and host radius, ripples on blocks, then clears on reset',()=>{
  const {s,members,friends,effects,fields,surface}=party();
  const [guard,engineer]=friends;
  guard.talents=['canopy'];guard.netPower=members[0].powerTime=3;
  effects.update(friends,1,false,false,t=>({x:t.x+.1,z:t.z-.1}));
  assert.equal(fields[0].position.x,.1);
  assert.equal(fields[0].scale.x,9);assert.equal(fields[0].scale.z,9);
  assert(surface(0).visible);assert(!surface(0).material.depthWrite);
  s.damageTank(engineer,5);
  const blocked=s.drainEvents().find(e=>e.type==='shield')!;
  effects.block(blocked,friends,1);
  effects.update(friends,1.25,false);
  const u=surface(0).material.uniforms;
  assert.equal(u.age.value,.25);assert.equal(u.impact.value.x,2/9);
  effects.update(friends,1.3,true);
  assert.equal(u.time.value,0);assert.equal(u.age.value,1);assert.equal(u.surge.value,0);
  effects.reset();
  assert(fields.every(g=>!g.visible));
  effects.update(friends,1.4,false);assert.equal(u.age.value,1);
  guard.netPower=0;
  effects.update(friends,1.45,false);
  assert(fields.every(g=>!g.visible));
});

test('workshop and actual healing are distinct signals even with reduced motion',()=>{
  const {friends,effects,fields,motes}=party();
  const [patient,engineer,scout,attacker]=friends;
  patient.hp-=1;engineer.talents=['field'];
  effects.update(friends,1,false);
  assert(!fields[0].visible);
  assert.equal(motes.geometry.instanceCount,0,'a wounded teammate does not imply a repair');
  patient.netRepairing=true;
  effects.update(friends,2,true);
  assert.equal(motes.geometry.instanceCount,3,'only the patient shows the repair');
  patient.netRepairing=false;patient.hp=patient.maxHp;
  scout.netPower=attacker.netPower=4;
  effects.update(friends,3,false);
  assert(!fields[0].visible);assert(motes.geometry.instanceCount>3);
  effects.update(friends,3.2,true);
  assert(!motes.visible);
});

test('overlapping domes attenuate without growing the scene or leaving stale particles',()=>{
  const {scene,friends,effects,fields,motes,surface}=party();
  const initial=scene.children.length;
  for(const t of friends){t.role='guardian';t.netPower=5;}
  effects.update(friends,1,false);
  assert.equal(fields.filter(g=>g.visible).length,NET.players);
  assert(surface(0).material.uniforms.strength.value<1);
  friends[0].netInactive=true;friends[1].hp=0;
  effects.update(friends,2,false);
  assert.equal(fields.filter(g=>g.visible).length,2);
  for(const t of friends){t.role='scout';t.netInactive=false;t.hp=10;}
  for(let i=0;i<600;i++)effects.update(friends,3+i*.1,false);
  assert.equal(scene.children.length,initial);
  assert(motes.visible);assert(motes.geometry.instanceCount<=24);
  effects.reset();assert(!motes.visible);assert(fields.every(g=>!g.visible));
});

test('four powered engineers and four scouts fit the shared meshes at maximum level',()=>{
  const {scene,friends,effects}=party(),initial=scene.children.length;
  const mesh=(name:string)=>scene.getObjectByName(name) as THREE.InstancedMesh;
  for(const t of friends){
    t.role='engineer';t.netPower=5;
    t.kit!.flight={next:11.2,blocks:0,kills:0,beams:Array.from({length:6},(_,unit)=>({unit,x:unit,z:4,kind:'arc'}))};
  }
  effects.update(friends,1,false,false,t=>t,61,10);
  const hulls=mesh('drone-hulls'),lights=mesh('drone-lights');
  const rotors=mesh('drone-rotors');
  assert.equal(hulls.count,24);
  assert.equal(rotors.count,24*4);
  assert.equal(lights.count,24*4);
  for(const batch of [hulls,rotors,lights]){
    assert(batch.count<=batch.instanceMatrix.count);
    assert(batch.instanceMatrix.array.every(Number.isFinite));
  }
  for(const t of friends)t.role='scout';
  effects.update(friends,2,false);
  assert(!lights.visible&&!hulls.visible&&!rotors.visible);
  const ghosts=mesh('ghost-crew');
  assert.equal(ghosts.count,12*5);
  assert(ghosts.count<=ghosts.instanceMatrix.count);
  effects.reset();
  assert(!ghosts.visible);
  assert.equal(scene.children.length,initial);
});

test('scout dash leaves a brief trail even without a perfect evade',()=>{
  const {friends,effects,motes}=party();
  effects.dash(friends[2].id,1);
  effects.update(friends,1.1,false);
  assert(motes.visible);
  effects.update(friends,2,false);
  assert(!motes.visible);
  effects.dash(friends[2].id,3);
  effects.update(friends,3.1,true);
  assert(!motes.visible);
});

test('Guardian third light stays visible during the discharge, then shows the reset counter',()=>{
  const {friends,scene,effects}=party();
  const light=scene.getObjectByName('core-charge') as THREE.InstancedMesh;
  const color=new THREE.Color();
  const third=(at:number)=>{
    effects.update(friends,at,false);
    light.getColorAt(2,color);
    return color.getHex();
  };
  const off=third(1);
  effects.energy.event({x:0,z:0,type:'scenery',weapon:'core',actorId:friends[0].id,blastRadius:6},1);
  assert.notEqual(third(1.2),off);
  assert.equal(third(1.5),off);
});

test('Scout renders host poses, hides blocked lanes and fits four full teams of projections without new meshes',()=>{
  const {scene,effects,friends}=party();
  const mesh=(name:string)=>scene.getObjectByName(name) as THREE.InstancedMesh;
  const count=scene.children.length;
  for(const t of friends){
    t.role='scout';t.netPower=5;
    t.kit!.wing={start:9,heading:0,units:[0,1,2].map(i=>({
      x:t.x+3*i,z:3,angle:1,bodyAngle:0,hidden:false,
    }))};
    t.kit!.field={x:t.x,z:5,r:4,until:12};
    t.kit!.phantom={x:t.x,z:-5,r:5,until:12};
  }
  const draw=(reduced=false)=>effects.update(friends,2,reduced,false,t=>t,61,10);
  draw();
  const byName={'ghost-crew':60,'scout-lures':40,'scout-lights':80,'scout-projectors':32};
  for(const [name,n] of Object.entries(byName)){
    const instances=mesh(name);
    assert.equal(instances.count,n);assert(instances.count<=instances.instanceMatrix.count);
  }
  const matrix=new THREE.Matrix4();
  mesh('ghost-crew').getMatrixAt(5,matrix);
  assert.equal(matrix.elements[12],friends[0].x+3);assert.equal(matrix.elements[14],3);
  friends[0].kit!.wing!.units[1].hidden=true;draw(true);
  assert.equal(mesh('ghost-crew').count,55);
  effects.reset();
  for(const name of Object.keys(byName))assert(!mesh(name).visible);
  assert.equal(scene.children.length,count);
});

test('Scout projections ease host steps over the shortest turn and reset after obstruction and swap',()=>{
  const {scene,effects,friends}=party(),t=friends[2];
  t.netPower=5;
  const g={x:1,z:3,bodyAngle:Math.PI-.1,angle:Math.PI-.05,hidden:false};
  const wing=t.kit!.wing={start:1,heading:0,units:[g]};
  const mesh=scene.getObjectByName('ghost-crew') as THREE.InstancedMesh;
  const pose=(clock:number)=>{
    effects.update([t],clock,false,false,q=>q,12,clock);
    const m=new THREE.Matrix4();mesh.getMatrixAt(0,m);
    return {x:m.elements[12],yaw:Math.atan2(m.elements[8],m.elements[10])};
  };
  pose(2);
  g.x=1.6;g.bodyAngle=-Math.PI+.1;
  const first=pose(2.016),second=pose(2.032);
  assert(first.x>1&&first.x<second.x&&second.x<1.6);
  assert(Math.abs(first.yaw)>3&&Math.abs(second.yaw)>3);
  assert.equal(g.x,1.6);assert.equal(g.bodyAngle,-Math.PI+.1);
  g.hidden=true;pose(2.05);assert.equal(mesh.count,0);
  g.hidden=false;g.x=2;assert.equal(pose(2.06).x,2);
  wing.start=2.07;g.x=3;assert.equal(pose(2.09).x,3);
  effects.reset();g.x=4;assert.equal(pose(2.1).x,4);
});
