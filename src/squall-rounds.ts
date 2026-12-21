import * as THREE from 'three';
import { CONFIG } from './config';
import { clamp01 } from './melee-shape';
import { circle, Miniature } from './miniature';
import { ROTOR, rotarySpec } from './squall-shape';
import type { Bullet, GameEvent, Point } from './simulation';

// The leading point of this mesh sits at the leading edge of the swept
// projectile. Even at 30 Hz per bank the tracer ends before the next nose.
const slug=new Miniature();
slug.loft('z',0,0,0,0xff2d35,[
  [-.54,circle(.012,8)],[-.27,circle(.085,8),0xff4934],
  [-.23,circle(.132,8),0xff9420],[-.18,circle(.141,8),0xfff1a0],
  [-.135,circle(.144,8),0x651331],[.01,circle(.14,8),0xdd541d],
  [.066,circle(.113,8),0xffb323],[.15,circle(.021,8),0xffffdc],
]);
const metal=new Miniature();
metal.drum(0xffb42c,0,0,0,.065,.29,'z');
metal.drum(0xffec88,0,0,-.13,.078,.037,'z');
metal.drum(0x713119,0,0,.146,.051,.006,'z');
const fire=new Miniature();
fire.loft('z',0,0,0,0xffab29,[
  [-.08,circle(.07,6)],[.12,circle(.24,6),0xfffbc5],[.39,circle(.13,6),0xffbe35],[.73,circle(.012,6),0xff6021],
]);
const glow=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
const shadow=new THREE.MeshBasicMaterial({color:0x2e1435,transparent:true,opacity:.34,depthWrite:false});
const smoke=new THREE.MeshBasicMaterial({color:0xdfdde1,transparent:true,opacity:.18,depthWrite:false});
const brass=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.43});
const facet=new THREE.OctahedronGeometry(1);
const light=new THREE.MeshBasicMaterial({color:0xffb437,toneMapped:false});
const roundGeometry=slug.geometry(),caseGeometry=metal.geometry(),flareGeometry=fire.geometry();
const haze=new THREE.DodecahedronGeometry(1);

type Shot=NonNullable<GameEvent['muzzles']>[number];
interface Impact extends Point {y:number;at:number;seed:number}

// All visible rounds share one draw call. Flashes and ejected cases come
// from confirmed shots only, including on a client receiving batched events.
export class SquallRounds{
  readonly root=new THREE.Group();
  private rounds=new THREE.InstancedMesh(roundGeometry,glow,CONFIG.limits.bullets);
  private marks=new THREE.InstancedMesh(facet,shadow,CONFIG.limits.bullets);
  private fires=new THREE.InstancedMesh(flareGeometry,glow,8);
  private cases=new THREE.InstancedMesh(caseGeometry,brass,80);
  private sparks=new THREE.InstancedMesh(facet,light,96);
  private fog=new THREE.InstancedMesh(haze,smoke,18);
  private batches=[this.rounds,this.marks,this.fires,this.cases,this.sparks,this.fog];
  private transform=new THREE.Object3D();
  private recent:{tip:Shot;at:number}[]=[];
  private impacts:Impact[]=[];
  get count(){return this.rounds.count;}
  constructor(){
    for(const b of this.batches){b.count=0;b.frustumCulled=false;this.root.add(b);}
    this.root.visible=false;
  }
  reset(){
    this.recent.length=this.impacts.length=0;
    this.root.visible=false;
    for(const b of this.batches)b.count=0;
  }
  event(e:GameEvent,time:number){
    if(e.type==='shot')for(const tip of e.muzzles??[]){
      if(this.recent.length>=80)this.recent.shift();
      this.recent.push({tip,at:time});
    }
    if(e.type==='hit'||e.type==='shield'){
      if(this.impacts.length>=24)this.impacts.shift();
      this.impacts.push({x:e.x,z:e.z,y:e.y??1.1,at:time,seed:e.eventId??0});
    }
  }
  private put(b:THREE.InstancedMesh,x:number,y:number,z:number,yaw:number,pitch:number,w:number,h:number,d:number){
    if(b.count>=b.instanceMatrix.count)return;
    const o=this.transform;
    o.position.set(x,y,z);o.rotation.set(pitch,yaw,0,'YXZ');o.scale.set(w,h,d);o.updateMatrix();
    b.setMatrixAt(b.count++,o.matrix);
  }
  private scale=1;
  begin(time:number,reduced:boolean,variant=2){
    const spec=rotarySpec(variant);
    this.scale=spec.scale;
    for(const b of this.batches)b.count=0;
    while(this.recent.length&&time-this.recent[0].at>1.16)this.recent.shift();
    while(this.impacts.length&&time-this.impacts[0].at>.19)this.impacts.shift();
    for(const {tip:p,at} of this.recent){
      const t=Math.max(0,time-at),a=Math.atan2(p.vx,p.vz);
      const x=Math.sin(a),z=Math.cos(a),side=p.barrel===0?-1:1;
      if(t<.065&&!reduced){
        const k=spec.scale*(1-clamp01((t-.02)/.045));
        this.put(this.fires,p.x,p.y,p.z,a,0,k,k,k);
      }
      if(reduced)continue;
      if(t<.29&&p.bulletId%3===0){
        const r=.4*Math.sin(Math.PI*t/.29);
        this.put(this.fog,p.x+x*t*2.1,p.y+1.9*t,p.z+z*t*2.1,a,t*3,r,r,r);
      }
      // The brass leaves the outboard chute, bounces once, then settles.
      const seed=Math.sin(p.bulletId*31.7);
      const bounce=Math.max(0,t-ROTOR.caseDrop);
      const y=bounce ? 0.1+Math.max(0,bounce*(1.9-8*bounce)) : 0.1+(ROTOR.caseDrop-t)*(2.7+8*t);
      const travel=side*(.93*spec.scale+(t-bounce*.63)*(3.2+.61*seed));
      const back=spec.length+t*(1.38+.51*seed),k=clamp01((1.16-t)*6);
      this.put(this.cases,p.x-x*back+z*travel,.1+(y-.1)*spec.scale,p.z-z*back-x*travel,a+t*6,seed+t*10,k,k,k);
    }
    if(!reduced)for(const hit of this.impacts){
      const t=Math.max(0,time-hit.at),k=1-t/.19;
      for(let i=0;i<4;i++){
        const a=i*2.4+hit.seed,d=t*(3+i);
        this.put(this.sparks,hit.x+Math.sin(a)*d,hit.y+t*(i+2-11*t),hit.z+Math.cos(a)*d,
          a,-.75+t*3,.053*k,.053*k,.34*k);
      }
    }
  }
  add(b:Bullet,p:Point){
    const a=Math.atan2(b.vx,b.vz);
    const k=.5+.5*this.scale;
    this.put(this.rounds,p.x,b.y??1.1,p.z,a,0,k,k,k);
    this.put(this.marks,p.x,.067,p.z,a,0,.139,.015,.26);
  }
  flush(){
    this.root.visible=false;
    for(const b of this.batches){
      b.visible=b.count>0;
      if(b.visible){b.instanceMatrix.needsUpdate=true;this.root.visible=true;}
    }
  }
}
