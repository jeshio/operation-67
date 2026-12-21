import * as THREE from 'three';
import type { Point } from './simulation';
import type { Obstacle } from './config';
import { sectorReach } from './aim-sector';
import type { Surface } from './crossing-height';

export interface TrailShot extends Point {id:number;y:number;vx:number;vz:number;power:boolean;heavy?:boolean;tint?:number;}
interface Trail extends Point {travel:number;life:number;visible:boolean;matrix:THREE.Matrix4;color:THREE.Color;}
const LIMIT=32,FADE=.12;
const vertexShader=`
  attribute vec4 ink;
  varying vec2 vUv;
  varying vec4 vInk;
  void main(){
    vUv=uv;
    vInk=ink;
    gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0);
  }`;
const fragmentShader=`
  varying vec2 vUv;
  varying vec4 vInk;
  void main(){
    float side=abs(vUv.x-.5)*2.0;
    gl_FragColor=vec4(vInk.rgb,exp(-side*side*7.0)*pow(vUv.y,1.4)*vInk.a);
  }`;

/** One batch of flat traces. A released projectile fades at its last pose. */
export class ShotTrails {
  readonly root=new THREE.Group();
  private active=new Map<number,Trail>();
  private pool:Trail[]=[];
  private ids=new Set<number>();
  private size=new THREE.Vector3();
  private ink=new THREE.InstancedBufferAttribute(new Float32Array(4*LIMIT),4).setUsage(THREE.DynamicDrawUsage);
  private batch:THREE.InstancedMesh;

  constructor(){
    const geometry=new THREE.PlaneGeometry(.3,1).rotateX(Math.PI/2).translate(0,0,.5);
    geometry.setAttribute('ink',this.ink);
    const material=new THREE.ShaderMaterial({vertexShader,fragmentShader,transparent:true,depthWrite:false,
      side:THREE.DoubleSide,forceSinglePass:true,toneMapped:false});
    this.batch=new THREE.InstancedMesh(geometry,material,LIMIT);
    this.batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.batch.frustumCulled=false;
    this.root.add(this.batch);
    this.reset();
  }

  reset(){
    for(const t of this.active.values())this.pool.push(t);
    this.active.clear();
    this.batch.count=0;
    this.batch.visible=false;
  }

  update(shots:TrailShot[],obstacles:Obstacle[],dt:number,reducedMotion=false,surface?:Surface){
    this.ids.clear();
    for(const s of shots)this.ids.add(s.id);
    for(const [id,t] of this.active)if(!this.ids.has(id)){
      t.life=reducedMotion?0:t.life-dt;
      if(t.life<=0){this.active.delete(id);this.pool.push(t);}
    }
    for(const s of shots){
      let t=this.active.get(s.id);
      if(!t){
        if(this.active.size>=LIMIT)continue;
        t=this.pool.pop()??{matrix:new THREE.Matrix4(),color:new THREE.Color(),x:s.x,z:s.z,travel:0,life:0,visible:false};
        t.x=s.x;t.z=s.z;t.travel=0;
        this.active.set(s.id,t);
      }
      const moved=Math.hypot(s.x-t.x,s.z-t.z),maxLength=s.heavy?2.45:s.tint?1.95:1.4;
      t.travel=moved>4?0:Math.min(maxLength,t.travel+moved);t.x=s.x;t.z=s.z;t.life=FADE;
      const angle=Math.atan2(s.vx,s.vz),length=sectorReach(s,angle+Math.PI,obstacles,Math.min(reducedMotion ? 0.65 : maxLength,t.travel));
      t.visible=length>.025;
      if(!t.visible)continue;
      t.matrix.makeRotationY(angle).scale(this.size.set(s.heavy?1.9:1,1,length));
      const x=s.x-Math.sin(angle)*length,z=s.z-Math.cos(angle)*length;
      const tail=surface?.(x,z)??0;
      // Local Z runs from 0 to 1. Lift the two ends independently without
      // moving the head or extending the clipped tail through a wall.
      t.matrix.elements[9]=(surface?.(s.x,s.z)??0)-tail;
      t.matrix.setPosition(x,s.y+tail,z);
      t.color.setHex(s.tint??(s.heavy?0xffac63:s.power?0xffd38e:0x8eefdd));
    }
    let count=0;
    for(const t of this.active.values())if(t.visible){
      this.batch.setMatrixAt(count,t.matrix);
      this.ink.setXYZW(count++,t.color.r,t.color.g,t.color.b,.52*t.life/FADE);
    }
    this.batch.count=count;
    this.batch.visible=count>0;
    if(!count)return;
    for(const attr of [this.ink,this.batch.instanceMatrix]){
      attr.clearUpdateRanges();
      attr.addUpdateRange(0,count*attr.itemSize);
      attr.needsUpdate=true;
    }
  }

  stats(){return{active:this.active.size,allocated:this.active.size+this.pool.length};}
}
