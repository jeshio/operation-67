import * as THREE from 'three';
import type { TankAnimation } from './tank-animation';
import { damageStage } from './support';
import type { Point, Tank } from './simulation';
import type { Surface } from './crossing-height';
import { onDeck } from './crossing-terrain';
import { HULL } from './tank-shape';

const ground={
  snow:{color:0xe2f5ff,amount:1},ice:{color:0x98e9ff,amount:.4},
  soil:{color:0xbe9463,amount:.85},metal:{color:0x99a0aa,amount:.08},
  asphalt:{color:0x8993a2,amount:.3},
};
export function terrain(arena?:number,at?:Point){
  if(arena===5||arena===7||(arena===0&&at&&onDeck(at.x,at.z)))return ground.metal;
  if(arena===4)return ground.ice;
  if(arena===2||arena===6)return ground.soil;
  if(arena===1||arena===3||arena===8)return ground.asphalt;
  return ground.snow;
}

export class Emitter {
  fuel=.45;
  grit=0;
  strength=0;
  previous=0;
  side=1;
  dustSide=1;
  left=0;
  right=0;
}

const capacity=96;
const puff=()=>({x:0,y:0,z:0,vx:0,vy:0,vz:0,age:0,life:0,color:0,size:0,smoke:false,owner:0,side:0});
// World-space particles have a dedicated bounded pool, independent of combat events.
export class Exhaust {
  readonly mesh=new THREE.InstancedMesh(new THREE.OctahedronGeometry(1,0),
    new THREE.MeshBasicMaterial({transparent:true,opacity:.35,depthWrite:false}),capacity);
  private pool=Array.from({length:capacity},puff);
  private count=0;
  private outlet=new THREE.Vector3();
  private pose=new THREE.Object3D();
  private color=new THREE.Color();
  constructor(scene:THREE.Scene){
    this.mesh.name='vehicle-exhaust';
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled=false;
    this.mesh.count=0;
    this.mesh.visible=false;
    scene.add(this.mesh);
  }
  clear(){
    this.mesh.visible=false;
    this.count=this.mesh.count=0;
  }
  hide(id:number){
    for(let i=0;i<this.count;i++)if(this.pool[i].owner===id)this.pool[i].age=Infinity;
  }
  emit(e:Emitter,t:Tank,at:THREE.Vector3,yaw:number,scale:number,m:TankAnimation,dt:number,
    intensity:number,spray:boolean,arena?:number,surface?:Surface,outlet?:{node:THREE.Object3D;point:THREE.Vector3}){
    if(dt<=0)return;
    const accel=Math.min(1,Math.max(0,m.speed-e.previous)/Math.max(.01,dt*24));
    e.previous=m.speed;
    e.strength+=Math.sign(intensity-e.strength)*Math.min(Math.abs(intensity-e.strength),dt/.38);
    const load=Math.min(1,m.speed/7),boost=m.speed>10;
    const rate=1.35+load*4+accel*9+(boost?9:0);
    e.fuel+=dt*rate*e.strength;
    const floor=terrain(arena,at);
    e.grit+=spray?dt*floor.amount*(load*6+accel*12+Math.abs(m.left-m.right)*.6):0;
    const sin=Math.sin(yaw),cos=Math.cos(yaw);
    for(let k=0;k<2;k++){
      const smoke=k===0;
      if(smoke?e.fuel<1:e.grit<1)continue;
      if(smoke)e.fuel%=1;else e.grit%=1;
      if(this.count===capacity)break;
      const side=smoke?(e.side*=-1):(e.dustSide*=-1);
      const direction=(side<0?m.left:m.right)<0?-1:1;
      const x=side*scale*(smoke ? 0.52 : HULL.trackX);
      const z=scale*(smoke?-1.04:-direction*.87);
      const p=this.pool[this.count++];
      p.owner=t.id;p.side=side;p.age=0;p.smoke=smoke;
      p.x=at.x+x*cos+z*sin;p.z=at.z-x*sin+z*cos;
      p.y=smoke?at.y+.68*scale:(surface?.(p.x,p.z)??0)+.11;
      if(smoke&&outlet){
        const start=this.outlet.copy(outlet.point);
        start.x*=side;
        outlet.node.localToWorld(start);
        p.x=start.x;p.y=start.y;p.z=start.z;
      }
      const back=smoke ? 0.4+.4*load : direction*.8;
      p.vx=-sin*back+side*.38*cos;p.vz=-cos*back-side*.38*sin;
      p.vy=smoke ? 0.45+Math.random()*.32 : 0.7+Math.random()*.7;
      p.size=scale*(smoke?(.145+.098*load+.065*accel)*e.strength:.09);
      p.life=smoke ? 0.72+.19*Math.random() : 0.34;
      p.color=smoke?(damageStage(t.hp,t.maxHp)>=2?0x495060:0x71869c):floor.color;
    }
  }
  draw(dt:number){
    const {pose,mesh}=this;
    for(let i=0;i<this.count;){
      const p=this.pool[i];
      p.age+=dt;
      if(p.age>=p.life){
        this.pool[i]=this.pool[--this.count];this.pool[this.count]=p;
        continue;
      }
      p.x+=dt*p.vx;p.z+=dt*p.vz;p.y+=dt*p.vy;
      if(!p.smoke)p.vy-=dt*10;
      const f=p.age/p.life;
      pose.position.set(p.x,p.y,p.z);
      pose.scale.setScalar(p.size*(.45+2*f)*Math.min(1,(1-f)*3));
      pose.rotation.set(f*2,p.side,f);pose.updateMatrix();
      mesh.setMatrixAt(i,pose.matrix);
      mesh.setColorAt(i++,this.color.setHex(p.color));
    }
    mesh.count=this.count;mesh.visible=this.count>0;
    if(this.count){
      mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    }
  }
}
