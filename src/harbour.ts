import * as THREE from 'three';
import { Miniature, circle } from './miniature';
import { harbourShip } from './district-models';
import { FIELDS } from './arenas';
import { hunt, barrage } from './hurricane-shape';
import { radiatorOpen } from './squall-shape';
import { isStroke, pullStage } from './vise-shape';
import { vulnerableCable } from './arsenal-shape';
import type { Operation } from './operation';

const tau=Math.PI*2;
const white=0xe0f5ff,blue=0x326b91,steel=0x263959,amber=0xffb141,rust=0xb93c2b;
type Vertex=[number,number,number];
const polar=(a:number,r:number,y:number):Vertex=>[r*Math.sin(a),y,-r*Math.cos(a)];

// A single curved sky, fjord and distant navigation lights. Bake the
// northern lights into the vertex colours to keep the sea lanes clear.
function fjord(){
  const m=new Miniature();
  let seed=2115;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const levels=[-6,3,8,14,19,24,29,36,44,56,74,110,135];
  for(let i=0;i<96;i++){
    const a=i*tau/96,b=(i+1)*tau/96;
    for(let j=1;j<levels.length;j++){
      const lo=levels[j-1],hi=levels[j];
      m.face(0,polar(a,112,lo),polar(b,112,lo),polar(b,112,hi),polar(a,112,hi));
    }
  }
  const sky=m.vertices;
  for(let i=0;i<145;i++){
    const a=random()*tau,y=12+random()*52,d=.082+random()*.11;
    m.face(white,polar(a-.0012,108,y),polar(a,108,y-d),polar(a+.0012,108,y),polar(a,108,y+d));
  }
  m.face(0xfff3ce,...circle(4.55,32).map(([x,y]):Vertex=>[36+x,18+y,-97]));
  for(const r of [86,63]){
    const far=r>70,n=far?63:45;
    const heights=Array.from({length:n},(_,i)=>Math.max(.4,(far?6:2.4)+random()*4.7+Math.sin(i*tau*4/n)*3.3));
    for(let i=0;i<n;i++){
      const a=i*tau/n,b=(i+1)*tau/n,h=heights[i],k=heights[(i+1)%n];
      const p=polar(a,r,h),q=polar(b,r,k),foot=polar((a+b)/2,r-4,-2);
      m.face(far?0x6473a3:0x364d74,polar(a,r,-2),polar(b,r,-2),q,p);
      m.face(far?0x8494b7:0x486284,p,foot,q);
      if(far&&h>6)m.face(0xc8cee9,p,polar((a+b)*.5,r-2.1,(h+k)*.32),q);
      if(far)continue;
      for(let j=0;j<4;j++){
        const angle=a+random()*(b-a);
        m.face(j%3?0xffd091:0x93e5ff,polar(angle-.004,54,.15),polar(angle+.004,54,.15),
          polar(angle+.004,54,.52),polar(angle-.004,54,.52));
      }
    }
  }
  const g=m.geometry(),{position,color}=g.attributes;
  const dusk=new THREE.Color(0xffb5a0),blue=new THREE.Color(0x526da3),night=new THREE.Color(0x102a59);
  const green=new THREE.Color(0x55e6ce),tint=new THREE.Color();
  for(let i=0;i<sky;i++){
    const y=position.getY(i),a=Math.atan2(position.getX(i),-position.getZ(i));
    const ribbon=23+6*Math.sin(3*a)+4*Math.cos(8*a);
    const glow=Math.exp(-((y-ribbon)**2)/103)*(.39+.19*Math.sin(a*4)+.07*Math.sin(31*a));
    tint.copy(dusk).lerp(blue,THREE.MathUtils.smoothstep(y,2,17)).lerp(night,THREE.MathUtils.smoothstep(y,10,41))
      .lerp(green,glow);
    color.setXYZ(i,tint.r,tint.g,tint.b);
  }
  return new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false,fog:false}));
}

const beacon={x:-21.6,z:-38,y:12.6};
export function wharf(m:Miniature,l:Miniature){
  const {x,z}=beacon;
  m.loft('y',x,0,z,0x385275,[[-1,circle(9,11)],[1.65,circle(6.7,11)],[2,circle(6.3,11),white]]);
  m.loft('y',x,0,z,white,[[2,circle(2.32,12)],[5,circle(2,12)],[7.4,circle(1.72,12),rust],
    [9.53,circle(1.52,12)],[11.1,circle(1.42,12),rust]]);
  m.drum(steel,x,11.25,z,2.33,.55,'y',12);
  l.drum(0xffe1a5,x,beacon.y,z,1.34,2.05,'y',12);
  for(const [u,v] of circle(1.41,8))m.block(steel,x+u,12.5,z+v,.16,2.21,.16);
  m.loft('y',x,0,z,rust,[[13.56,circle(1.96,12)],[15,circle(.44,12)]]);
  m.drum(steel,x,15.67,z,.12,1.7);
  for(const side of [-1,1]){
    // West container terminal, east customs sheds.
    m.block(steel,side*45,.03,0,13,1.98,43);
    m.block(white,side*45,1.08,0,13.1,.2,43);
    for(let i=-2;i<=2;i++){
      const y=3.6+(i%2?1.42:0),v=i*8;
      if(side<0){
        for(let j=0;j<(i%2?3:2);j++){
          const c=[0x226897,0xb94732,0xcc8926,0x238581][(i+2+j*3)%4];
          m.block(c,-43,2.29+j*2.3,v,6,2.24,7.5,.09);
          for(let k=-3;k<=3;k++)m.block(c,-39.96,2.29+j*2.3,v+k,.14,1.99,.42);
          m.block(white,-43,3.41+j*2.3,v,6.1,.12,7.56);
        }
      }else{
        m.block(i%2?blue:0x704053,45,y+.6,v,9,2*y-1,7.93);
        m.block(white,45,y*2+.22,v,9.5,.29,8.1);
        m.block(steel,40.42,2.75,v,.21,3.3,4.69);
        for(const k of [-1,0,1])l.block(0xffcb75,40.42,y*2-1.27,v+2.1*k,.21,1.22,1.58);
        m.block(amber,40.23,4.42,v,.4,.2,4.94);
      }
    }
    // Side-facing rubber fenders, ladders and coded lights on each slip.
    for(const v of FIELDS[5].water){
      const x=v.x+side*(v.w/2-.16);
      for(const k of [-1,1]){
        m.drum(steel,x,-.34,v.z+k*1.79,.53,.25,'x');
        m.drum(amber,x-side*.14,-.34,v.z+k*1.79,.28,.08,'x');
        m.block(amber,x,-.24,v.z+k*.45,.13,1.38,.1);
      }
      for(let j=0;j<4;j++)m.block(amber,x,.29-j*.32,v.z,.12,.09,.92);
      m.block(steel,x+side*.44,.25,v.z+Math.sign(v.z)*2.27,.46,.8,.46);
      l.block(side<0?0xff5942:0x47ffbf,x+side*.44,.74,v.z+Math.sign(v.z)*2.27,.38,.24,.38);
    }
  }
}

export function harbourSignal(op?:Operation){
  if(!op||op.wreck)return 'idle';
  const g=op.ranged,t=op.tick,m=op.arsenal?.load;
  if(op.hurricane){
    const b=barrage(op);
    if(op.hurricane.guided.length||b&&hunt(b.battery)&&t<b.end)return 'hunt';
  }
  if(m&&vulnerableCable(m,t))return 'lift';
  if(g&&isStroke(g)&&op.vise&&pullStage(g,t,op.vise)!=='off')return 'pull';
  if(g?.kind==='squall'&&radiatorOpen(op,g.source))return 'cool';
  if(g&&t>=g.fire&&t<g.end)return 'fire';
  return 'idle';
}
const colours={idle:0xffd581,hunt:0xff4585,lift:0xffab27,pull:0xc797ff,cool:0x73ffe7,fire:0xff6031};

function coaster(){
  const m=new Miniature();
  harbourShip(m,m,0,0);
  for(const k of [-1,0,1]){
    m.block([blue,rust,amber][k+1],3.55,2.33,k*1.41,5.3,1.61,1.37);
    m.block(white,3.55,3.18,k*1.41,5.34,.12,1.39);
  }
  m.block(steel,-2,3.5,-1.88,3.84,.53,.13);
  for(const k of [-1,0,1])m.block(0xffdc94,-2+k*1.09,3.5,-1.97,.87,.46,.1);
  return new THREE.Mesh(m.geometry(),new THREE.MeshStandardMaterial({vertexColors:true}));
}

export class Harbour {
  root=new THREE.Group();
  private sky=fjord();
  private ship=coaster();
  private beam=new THREE.Mesh(new THREE.ConeGeometry(3.75,26,14,1,true).rotateZ(Math.PI/2).translate(13,0,0),
    new THREE.MeshBasicMaterial({color:0xffefc5,opacity:.15,depthWrite:false,transparent:true,side:THREE.DoubleSide}));
  private lamps=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial({toneMapped:false}),8);
  private foam=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial({color:0xbdeaff}),64);
  private pose=new THREE.Object3D();
  constructor(){
    this.root.add(this.sky,this.ship,this.lamps,this.foam,this.beam);
    this.beam.position.set(beacon.x,beacon.y,beacon.z);
    this.lamps.frustumCulled=this.foam.frustumCulled=false;
  }
  update(t:number,op?:Operation){
    this.beam.rotation.y=t*.72;
    const signal=harbourSignal(op);
    this.lamps.material.color.setHex(colours[signal]);
    const o=this.pose;
    const box=(mesh:THREE.InstancedMesh,i:number,x:number,y:number,z:number,w:number,h:number,d:number,a=0)=>{
      o.position.set(x,y,z);o.rotation.set(0,a,0);o.scale.set(w,h,d);o.updateMatrix();mesh.setMatrixAt(i,o.matrix);
    };
    let i=0;
    for(const side of [-1,1])for(const sign of [-1,1]){
      const pulse=signal==='idle'?0:.18*(1+Math.sin(t*6+sign));
      box(this.lamps,i++,sign*14,7.58,side*19,.39+pulse,.46+pulse,.39+pulse);
    }
    // The same lamps can be seen below the HUD when looking down a slip.
    for(const v of FIELDS[5].water){
      box(this.lamps,i++,v.x,.39,v.z-Math.sign(v.z)*v.d/2,.22,.18,.22);
    }
    // Approach the terminal and turn outside the cargo lane, without
    // teleporting a boat across the view when the motion loops.
    const a=t*.087+.31;
    this.ship.position.set(33*Math.sin(a),.1*Math.sin(1.41*t),34-6*Math.cos(a));
    this.ship.rotation.set(.012*Math.sin(t),Math.atan2(-6*Math.sin(a),33*Math.cos(a)),.018*Math.cos(1.51*t),'YXZ');
    i=0;
    for(const side of [-1,1])for(let j=0;j<10;j++){
      const u=(t*.47+j*.1)%1,f=a-u*.23;
      const yaw=Math.atan2(-6*Math.sin(f),33*Math.cos(f)),w=side*(1.8+u*2.8);
      box(this.foam,i++,33*Math.sin(f)-7*Math.cos(yaw)+w*Math.sin(yaw),-.83,
        34-6*Math.cos(f)+7*Math.sin(yaw)+w*Math.cos(yaw),1.55*(1-u),.06,.25,yaw+side*.28);
    }
    for(const v of FIELDS[5].water)for(let j=0;j<8;j++){
      const u=(t*.29+j*.125)%1;
      box(this.foam,i++,v.x+Math.sin(j*2.31)*1.44,-.81+Math.sin(t*2+j)*.04,
        v.z+Math.sign(v.z)*(3.7-u*6.36),.86*Math.sin(Math.PI*u),.038,.115,.21*Math.sin(j));
    }
    this.foam.count=i;
    this.lamps.instanceMatrix.needsUpdate=this.foam.instanceMatrix.needsUpdate=true;
  }
  dispose(){
    this.root.removeFromParent();
    for(const mesh of [this.sky,this.ship,this.beam,this.lamps,this.foam]){
      mesh.geometry.dispose();mesh.material.dispose();
    }
    this.foam.dispose();this.lamps.dispose();
  }
}
