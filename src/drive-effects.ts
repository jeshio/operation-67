import * as THREE from 'three';
import { BALANCE } from './config';
import { waveDuration, type DriveFrame } from './drive-motion';
import type { Point } from './simulation';
import { HULL } from './tank-shape';
import { GUN } from './weapons';
import { alignToSurface, type Surface } from './crossing-height';

// Keep both tracks on the ground. Rock the armour around its centre of mass
// and move the stabilised turret vertically without touching its aim.
export function suspendHull(body:THREE.Group,turret:THREE.Group,tracks:THREE.Mesh,drive?:DriveFrame,surface?:Surface){
  const height=drive?.heave??0,yaw=body.rotation.y;
  const at=tracks.parent?.position;
  alignToSurface(tracks.rotation,at?.x??0,at?.z??0,yaw,surface);
  body.rotation.set(tracks.rotation.x+(drive?.pitch??0),yaw,tracks.rotation.z+(drive?.roll??0),'YXZ');
  body.position.set(0,-.63,0).applyQuaternion(body.quaternion);
  body.position.y+=.63+height;
  turret.position.y=GUN.turretY+height;
}

/** Keep the steep artillery elevation, including its original recoil travel.
 * The visual shell and flash sample the surface at the tip, not at the pivot. */
export function seatArtillery(gun:THREE.Group,at:Point,yaw:number,surface?:Surface){
  if(!surface){gun.position.y=0;return;}
  const pitch=gun.rotation.x;
  const length=GUN.normalTip*gun.scale.z*Math.cos(pitch)+GUN.y*gun.scale.y*Math.sin(pitch)+gun.position.z;
  gun.position.y=surface(at.x+Math.sin(yaw)*length,at.z+Math.cos(yaw)*length)-surface(at.x,at.z);
}

// A low, open bow wave with a broad translucent wake and a narrow icy crest.
// Taper the ends so the effect cannot be mistaken for a circular damage zone.
function bowWave(){
  const vertices:number[]=[],colors:number[]=[],indices:number[]=[];
  const sections=40;
  const bands=[
    [.65,.02,0x22d8ff,0],[.88,.08,0x168bc3,.35],[.95,.2,0x36ceff,.88],
    [.98,.23,0xcaffff,1],[1,.24,0xf5ffff,.95],[1.035,.21,0x76ecff,0],
  ];
  const color=new THREE.Color(),stride=bands.length;
  for(let i=0;i<=sections;i++){
    const u=2*i/sections-1,a=2.34*u,f=1-u**4;
    for(const [j,[radius,y,tint,opacity]] of bands.entries()){
      vertices.push(radius*Math.sin(a),.035+y*f,radius*Math.cos(a));
      color.setHex(tint);
      colors.push(color.r,color.g,color.b,opacity*f);
      const n=i*stride+j;
      if(i&&j)indices.push(n-stride-1,n-stride,n,n-stride-1,n,n-1);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,4));
  geometry.setIndex(indices);
  const material=new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,side:THREE.DoubleSide,toneMapped:false});
  material.forceSinglePass=true;
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name='dash-wave';
  return mesh;
}

const capacity=64;
const flake=()=>({x:0,y:0,z:0,vx:0,vy:0,vz:0,size:0,spin:0,age:0});

export class DriveEffects {
  private readonly wave=bowWave();
  private readonly snow=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),
    new THREE.MeshLambertMaterial({flatShading:true}),capacity);
  private readonly flakes=Array.from({length:capacity},flake);
  private readonly pose=new THREE.Object3D();
  private count=0;
  private tint=0;
  private emissions=0;
  private side=1;
  constructor(scene:THREE.Scene){
    const snow=this.snow;
    snow.name='tread-snow';
    snow.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    snow.frustumCulled=false;
    const color=new THREE.Color();
    for(let i=0;i<capacity;i++)snow.setColorAt(i,color.setHex([0xfaffff,0xb4ebff,0xffffff,0x81c9ec][i%4]));
    scene.add(snow,this.wave);
    this.clear();
  }
  clear(){
    this.snow.visible=this.wave.visible=false;
    this.count=this.emissions=this.snow.count=0;
  }
  update(frame:DriveFrame,at:Point,yaw:number,dt:number,mobile:boolean,surface?:Surface,ground?:{amount:number;color:number}){
    const {wave,snow,pose,flakes}=this;
    const t=frame.dashAge/waveDuration;
    if(t<1){
      if(!wave.visible||frame.dashAge<=BALANCE.dash.duration)wave.position.set(at.x,surface?.(at.x,at.z)??0,at.z);
      alignToSurface(wave.rotation,wave.position.x,wave.position.z,frame.dashYaw,surface);
      const radius=1.28+3.55*t*(1.65-.65*t);
      wave.scale.set(radius,1+.7*Math.sin(t*Math.PI),radius*.86);
      wave.material.opacity=(1-t*t)*.94;
    }
    wave.visible=t<1;
    if(ground&&this.tint!==ground.color){
      this.tint=ground.color;
      const shade=new THREE.Color();
      for(let i=0;i<capacity;i++)snow.setColorAt(i,shade.setHex(this.tint).multiplyScalar(.82+.06*(i%5)));
      if(snow.instanceColor)snow.instanceColor.needsUpdate=true;
    }
    const boost=frame.dashAge<BALANCE.dash.duration;
    const force=boost?1:Math.max(0,(frame.spray-.14)/.86);
    const cos=Math.cos(yaw),sin=Math.sin(yaw);
    const limit=mobile?40:capacity;
    // Emit from alternating contact patches. Each track moves the opposite
    // way during a pivot, and both eject forward when reversing.
    this.emissions+=force*(ground?.amount??1)*dt*(mobile?96:148);
    while(this.emissions>=1&&this.count<limit){
      this.emissions--;
      const p=flakes[this.count++],side=this.side;
      this.side=-side;
      const speed=frame.forward-side*HULL.trackX*frame.turn;
      const direction=speed<0?-1:1;
      const x=side*(HULL.trackX+.05+Math.random()*.16);
      const z=-direction*(.62+Math.random()*.36);
      const across=side*(.45+Math.random()*1.75);
      const along=-direction*(.4+Math.random()*1.7+.1*Math.abs(speed));
      p.x=at.x+x*cos+z*sin;p.y=.12;p.z=at.z-x*sin+z*cos;
      p.vx=across*cos+along*sin;p.vz=-across*sin+along*cos;
      p.vy=(1.3+Math.random()*3.1)*(.56+.44*force);
      p.size=(.045+Math.random()*.105)*(.68+.32*force);
      p.spin=6+Math.random()*13;p.age=0;
    }
    this.emissions%=1;
    for(let i=0;i<this.count;){
      const p=flakes[i];
      p.age+=dt;p.x+=p.vx*dt;p.z+=p.vz*dt;
      p.y+=dt*(p.vy-9*dt);p.vy-=18*dt;
      if(p.y<=.01){
        flakes[i]=flakes[--this.count];flakes[this.count]=p;
        continue;
      }
      const radius=p.size*Math.min(1,p.y*6);
      pose.position.set(p.x,p.y+(surface?.(p.x,p.z)??0),p.z);
      pose.rotation.set(p.age*p.spin,p.spin,p.age*p.spin*.45);
      pose.scale.set(radius,radius*.68,radius*1.35);
      pose.updateMatrix();
      snow.setMatrixAt(i++,pose.matrix);
    }
    snow.visible=this.count>0;
    snow.count=this.count;
    if(this.count)snow.instanceMatrix.needsUpdate=true;
  }
}
