import type { Surface } from './crossing-height';
import * as THREE from 'three';
import { miniature, circle } from './miniature';
import { NET } from './net/config';
import { FLARE, POLE } from './pole-shape';
import { HURRICANE as H, seekerY, thrust, type Seeker } from './hurricane-shape';

const lit=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
const red=0xff2532,coal=0x181923,white=0xffefc9,steel=0x747784;
const hot=new THREE.Color(0xff7632),cold=new THREE.Color(0x555161);
const length=58;
function surface(color:number){
  const body=miniature('hunt/skin'+color,m=>{
    m.drum(color,0,0,.36,.37,.32,'z');
    m.loft('z',0,0,0,color,[[.83,circle(.36,10)],[1.2,circle(.29,10)],[1.57,circle(.085,10),white]]);
    for(const k of [-1,1])m.block(color,k*.48,.013,-.86,.55,.11,.47);
  },lit);
  body.visible=false;return body;
}
function predator(){
  const root=new THREE.Group();
  root.add(miniature('hunt/body',m=>{
    m.drum(coal,0,0,-.15,.34,2.07,'z');
    m.drum(steel,0,0,-1.15,.35,.23,'z');
    m.drum(red,0,0,.36,.35,.28,'z');
    m.drum(white,0,0,.12,.35,.09,'z');
    m.loft('z',0,0,0,red,[[.85,circle(.34,10)],[1.19,circle(.27,10)],[1.56,circle(.065,10),coal]]);
    for(const side of [-1,1])m.block(steel,side*.26,.18,-.43,.08,.07,1.08);
  },lit));
  const fins=miniature('hunt/fins',m=>{
    for(const k of [-1,1]){
      m.block(red,k*.51,0,-.85,.62,.084,.45,.04);
      m.block(red,0,k*.51,-.85,.084,.62,.45,.04);
      m.block(white,k*.78,0,-.85,.1,.087,.46);
    }
  },lit);
  const beacon=miniature('hunt/beacon',m=>{
    m.drum(0xff0019,0,0,0,.31,.26,'z');
    m.drum(white,0,0,.16,.16,.16,'z');
  },lit);
  beacon.position.z=1.45;
  const flame=miniature('hunt/motor',m=>{
    m.loft('z',0,0,0,white,[[-1.72,circle(.025,8),red],[-.67,circle(.25,8),0xff9528],[-.3,circle(.35,8)],[0,circle(.27,8)]]);
  },lit);
  flame.position.z=-1.23;
  const lead=surface(0x277aff),flank=surface(0xffce0c);
  root.add(fins,beacon,flame,lead,flank);
  return {root,lead,flank,fins,beacon,flame,start:-1,last:-1,path:Array.from({length},()=>new THREE.Vector3())};
}

// Trails are view-only. Each ring buffer belongs to one launch slot, so a
// destroyed missile never hands its smoke trail to the next one.
export class HuntView {
  readonly root=new THREE.Group();
  private rigs=Array.from({length:FLARE.firstSlot+NET.players},predator);
  private smoke=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1),
    new THREE.MeshBasicMaterial({transparent:true,opacity:.54,depthWrite:false,toneMapped:false}),this.rigs.length*length);
  private scratch=new THREE.Object3D();
  private tint=new THREE.Color();
  constructor(){
    this.smoke.frustumCulled=false;this.smoke.renderOrder=2;
    this.root.add(this.smoke,...this.rigs.map(r=>r.root));
  }
  update(shots:Seeker[],t:number,reduced:boolean,ground?:Surface){
    this.root.visible=!!shots.length;
    for(const r of this.rigs)r.root.visible=false;
    const puff=this.scratch,smoke=this.smoke;
    smoke.count=0;
    for(const q of shots){
      const rig=this.rigs[q.slot],{root,fins,beacon,flame,path}=rig;
      const age=t-q.start,dy=seekerY(age+1,q)-seekerY(age,q);
      root.visible=true;
      rig.lead.visible='mode' in q&&q.mode==='lead';rig.flank.visible='mode' in q&&q.mode==='flank';
      root.position.set(q.x,seekerY(age,q)+(ground?.(q.x,q.z)??0),q.z);
      root.rotation.set(-Math.atan2(dy,thrust(age)*('mode' in q?POLE.hunterSpeed:H.seekerSpeed)/60),q.angle,0,'YXZ');
      const spread=.31+.69*Math.min(1,Math.max(0,(age-9)/15));
      fins.scale.set(spread,spread,1);
      beacon.scale.setScalar(reduced?1:1+.33*Math.cos(age*.5));
      flame.scale.z=reduced ? 0.78 : 1+.19*Math.sin(age*1.4);
      const tail=path[age%length];
      tail.set(0,0,-1.68).applyQuaternion(root.quaternion).add(root.position);
      const gap=age-rig.last;
      if(rig.start!==q.start||gap>=length||gap<0){
        rig.start=q.start;
        for(const v of path)v.copy(tail);
      }else if(gap>1){
        const before=path[rig.last%length];
        for(let i=1;i<gap;i++)path[(rig.last+i)%length].lerpVectors(before,tail,i/gap);
      }
      rig.last=age;
      const span=ground||'mode' in q?length:32;
      for(let i=0;i<Math.min(age,reduced?5:span);i+=2){
        const u=i/span;
        puff.position.copy(path[(age-i)%length]);puff.position.y+=u*.37;
        puff.rotation.set(i*.3,age*.03,i);
        puff.scale.setScalar((.26+u*.49)*(1-u*u));
        puff.updateMatrix();
        smoke.setMatrixAt(smoke.count,puff.matrix);
        smoke.setColorAt(smoke.count++,this.tint.copy(hot).lerp(cold,Math.min(1,u*2.75)));
      }
    }
    if(smoke.count){smoke.instanceMatrix.needsUpdate=true;smoke.instanceColor!.needsUpdate=true;}
  }
}
