import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { DriveMotion, engineNote, waveDuration } from '../src/drive-motion';
import { DriveEffects, suspendHull } from '../src/drive-effects';
import { buildTankModel } from '../src/tank-model';
import { crossingHeight } from '../src/crossing-height';
import { GUN } from '../src/weapons';
import { BALANCE } from '../src/config';

const close=(v:number,target:number,eps=1e-6)=>assert(Math.abs(v-target)<eps,`${v} != ${target}`);
function ride(hz=60){
  const motion=new DriveMotion(),tank={id:-1,x:0,z:0,bodyAngle:0,angle:1.4};
  const frame=motion.update(tank,1/hz,0);
  const advance=(speed:number,seconds:number,yawRate=0,dashing=false)=>{
    for(let i=0;i<Math.round(hz*seconds);i++){
      tank.bodyAngle+=yawRate/hz;
      tank.x+=Math.sin(tank.bodyAngle)*speed/hz;
      tank.z+=Math.cos(tank.bodyAngle)*speed/hz;
      motion.update(tank,1/hz,dashing?.2:0);
    }
  };
  return {motion,tank,advance,frame};
}

test('the hull lifts under power, dips under braking and settles without altering the turret',()=>{
  for(const hz of [30,60,90,120,144]){
    const {frame,advance,tank}=ride(hz);
    advance(7,.15);
    assert(frame.pitch<-.025&&frame.heave<0&&frame.spray>.4);
    advance(7,1);
    close(frame.roll,0);close(frame.speed,7);
    assert(frame.spray<.01);
    advance(0,.15);
    assert(frame.pitch>.02);
    advance(0,1.7);
    close(frame.pitch,0,.0001);close(frame.heave,0,.0001);
    assert.equal(tank.angle,1.4);
    advance(-7,.15);
    assert(frame.pitch>.025&&frame.forward<0);
  }
});

test('cornering loads the outer track, in-place turning and turret rotation produce no lateral acceleration',()=>{
  for(const sign of [-1,1]){
    for(const hz of [30,60,120]){
      const {advance,frame,motion,tank}=ride(hz);
      advance(0,.5,sign*2);
      assert(frame.turn*sign>1.8&&frame.spray>0);
      close(frame.roll,0);
      advance(7,1);
      advance(7,.65,sign*2);
      assert(frame.roll*sign>.045&&Math.abs(frame.roll)<.09);
      advance(0,1.9);
      tank.angle=-2;
      motion.update(tank,1/hz,0);
      close(frame.roll,0,.0001);close(frame.turn,0);
    }
  }
});

test('both tracks and the resting hull take the grade, independently of the turret and suspension',()=>{
  const root=new THREE.Group(),tracks=new THREE.Mesh(),body=new THREE.Group(),turret=new THREE.Group();
  root.add(tracks,body,turret);
  turret.rotation.y=.7;
  for(const direction of [-1,1]){
    for(const side of [-1,1]){
      const x=-6+side*2.4;
      root.position.set(x,GUN.rootY+crossingHeight(x,0),0);
      body.rotation.y=direction*Math.PI/2;
      suspendHull(body,turret,tracks,undefined,crossingHeight);
      assert(tracks.rotation.x*side*direction>.06);
      close(tracks.rotation.x,body.rotation.x);close(tracks.rotation.z,0);
      for(const z of [-1,1]){
        const point=tracks.localToWorld(new THREE.Vector3(0,0,z));
        close(point.y-GUN.rootY,crossingHeight(point.x,point.z),.004);
      }
      body.rotation.y=0;
      suspendHull(body,turret,tracks,undefined,crossingHeight);
      close(body.rotation.x,0);close(tracks.rotation.z,body.rotation.z);
      assert(body.rotation.z*side<-.06);
      close(turret.rotation.y,.7);close(turret.position.y,GUN.turretY);
      const {frame,advance}=ride();
      advance(7,.15);
      suspendHull(body,turret,tracks,frame,crossingHeight);
      close(tracks.rotation.x,0);close(body.rotation.x,frame.pitch);
      close(turret.position.y,GUN.turretY+frame.heave);
      suspendHull(body,turret,tracks);
      close(tracks.rotation.z,0);close(body.rotation.z,0);
    }
  }
});

test('a paused frame, respawn and a change of driver do not leave a false dash or lean',()=>{
  const {advance,frame,motion,tank}=ride();
  advance(BALANCE.dash.speed,.15,0,true);
  assert(frame.speed>20&&frame.dashAge<waveDuration);
  const paused=structuredClone(frame);
  motion.update(tank,0,0);
  assert.deepEqual(frame,paused);
  tank.x+=9;
  motion.update(tank,1/60,0);
  assert.equal(frame.speed+frame.spray+Math.abs(frame.pitch),0);
  assert.equal(frame.dashAge,waveDuration);
  advance(7,.2);
  tank.id=-3;
  motion.update(tank,1/60,0);
  assert.equal(frame.speed,0);
  advance(7,.2);
  motion.reset();
  assert.equal(frame.speed,0);
});

test('the engine follows actual speed in both directions and stays bounded through a dash',()=>{
  for(const dir of [-1,1]){
    const {frame,advance}=ride();
    let last=engineNote(frame);
    close(last.hz,34);
    for(const speed of [1,3.5,7,9,15,24]){
      advance(dir*speed,1);
      const next=engineNote(frame);
      assert(next.hz>last.hz&&next.gain>last.gain);
      last=next;
    }
    close(last.hz,101);
    advance(0,1);
    close(engineNote(frame).hz,34);
    advance(0,1,2);
    assert(engineNote(frame).hz>34);
  }
});

test('suspension keeps both treads level and preserves gun heading and shared miniature geometry',()=>{
  const paint=new THREE.MeshStandardMaterial();
  const model=buildTankModel('light',true,paint,0,false,'artillery',true);
  const classic=buildTankModel('light',true,paint,0,false,'artillery');
  const {body,tracks,turret}=model;
  assert(tracks&&!classic.tracks);
  const extents=(...parts:THREE.Object3D[])=>new THREE.Box3().setFromObject(new THREE.Group().add(...parts),true);
  const normal=extents(classic.body),split=extents(body,tracks);
  close(normal.min.distanceTo(split.min),0);close(normal.max.distanceTo(split.max),0);
  body.rotation.y=-2.9;turret.rotation.y=2.75;
  const {frame,advance}=ride();
  advance(7,.25,-2);
  suspendHull(body,turret,tracks,frame);
  close(body.rotation.y,tracks.rotation.y);
  assert(body.rotation.z<0);
  close(tracks.rotation.x,0);close(tracks.rotation.z,0);
  close(turret.rotation.y,2.75);close(turret.position.y,GUN.turretY+frame.heave);
  suspendHull(body,turret,tracks);
  close(body.position.length(),0);close(body.rotation.z,0);close(body.rotation.x,0);
  close(turret.position.y,GUN.turretY);
});

test('the dash wave travels with the hull, snow stays within one bounded batch and clears on switch',()=>{
  const scene=new THREE.Scene(),effects=new DriveEffects(scene);
  const {motion,tank}=ride();
  const wave=scene.getObjectByName('dash-wave')!,snow=scene.getObjectByName('tread-snow') as THREE.InstancedMesh;
  tank.x=.4;
  const frame=motion.update(tank,1/60,.2);
  effects.update(frame,tank,0,1/60,true);
  assert(wave.visible&&snow.visible);close(wave.rotation.y,Math.PI/2);
  const start=wave.scale.x;
  for(let i=0;i<120;i++){
    if(i<10)tank.x+=.4;
    motion.update(tank,1/60,i<10?.1:0);
    effects.update(frame,tank,0,1/60,true);
    if(i===9)assert(wave.scale.x>start);
    assert(snow.count<=40);
  }
  assert(!wave.visible&&!snow.visible);
  frame.dashAge=0;
  effects.update(frame,tank,0,.05,false);
  assert(wave.visible&&snow.visible);
  effects.clear();
  assert(!wave.visible&&!snow.visible&&snow.count===0);
});
