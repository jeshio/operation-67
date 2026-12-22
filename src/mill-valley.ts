import * as THREE from 'three';
import { circle, Miniature, corners } from './miniature';
import { firstPassEnd, returnAt, tunnel } from './melee-shape';
import type { Operation } from './operation';

const snow=0xe4f3f5,wood=0x854328,cedar=0xb35c36,steel=0x2e414c,brass=0xffb342;
const tau=2*Math.PI;
type Vertex=[number,number,number];
const polar=(a:number,r:number,y:number):Vertex=>[r*Math.sin(a),y,-r*Math.cos(a)];

// Three forested slopes with atmospheric colour baked into one distant mesh.
function taiga(){
  const m=new Miniature();
  let seed=4216;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const levels=[-5,4,14,23,34,56,90,135];
  for(let i=0;i<64;i++)for(let j=1;j<levels.length;j++){
    const a=tau*i/64,b=tau*(i+1)/64,lo=levels[j-1],hi=levels[j];
    m.face(0,polar(a,115,lo),polar(b,115,lo),polar(b,115,hi),polar(a,115,hi));
  }
  const sky=m.vertices;
  m.face(0xfff7d5,...circle(5,32).map(([x,y]):Vertex=>[47+x,24+y,-94]));
  for(let row=0;row<3;row++){
    const r=[89,61,40][row],tint=[0x94b6c4,0x5a8b9a,0x325d68][row];
    const h=(a:number)=>[11,6,2][row]+(2.1-row*.74)*Math.sin(5*a+row)+1.2*Math.sin(9*a+.35*row);
    for(let i=0;i<96;i++){
      const a=tau*i/96,b=tau*(i+1)/96;
      m.face(tint,polar(a,r,-3),polar(b,r,-3),polar(b,r,h(b)),polar(a,r,h(a)));
    }
    const count=row===0?110:136;
    for(let i=0;i<count;i++){
      const a=tau*(i+rand())/count,y=h(a)-1.15,u=(2.7+rand()*2.6)*(row===2?1.31:1);
      const w=.022+rand()*.018;
      const shade=row===0?0xa3c2cd:row===1?0x6d9aaa:0x43717b;
      for(let j=0;j<3;j++){
        const foot=y+j*u*.24,peak=foot+u*.52,span=w*(1-j*.22),z=r-.48-j*.08;
        m.face(j===2&&i%3===0?shade:tint,polar(a-span,z,foot),polar(a+span,z,foot),polar(a,z,peak));
      }
    }
  }
  const g=m.geometry(),{position,color}=g.attributes;
  const lake=new THREE.Color(0xffdeb6),blue=new THREE.Color(0x6db4cc),high=new THREE.Color(0x31587e);
  const glow=new THREE.Color(0xffefbd),ink=new THREE.Color();
  for(let i=0;i<sky;i++){
    const y=position.getY(i),d=Math.hypot(position.getX(i)-51,y-26,position.getZ(i)+103);
    ink.copy(lake).lerp(blue,THREE.MathUtils.smoothstep(y,6,36)).lerp(high,THREE.MathUtils.smoothstep(y,27,73))
      .lerp(glow,.84*Math.exp(-d*d/620));
    color.setXYZ(i,ink.r,ink.g,ink.b);
  }
  return new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false,fog:false}));
}

// The headrace runs outside the playable north bank. The load and the
// wheel rotate separately from the static workshop and its light circuit.
const axle={x:5,y:2.88,z:-23.4};
const railZ=25;
export function millBuildings(m:Miniature,l:Miniature){
  const barn=(x:number,z:number,w:number,h:number,d:number,paint:number)=>{
    m.block(paint,x,h/2-.5,z,w,h+1,d);
    m.loft('y',x,0,z,paint,[[h,rectangle(w,d)],[h+w*.23,rectangle(.24,d)]]);
    // Two pitched planes rather than a solid white triangle over the gable.
    const half=w/2+.56,peak=h+w*.23;
    for(const side of [-1,1]){
      const edge=x+side*half,front=z+side*(d/2+.51),back=z-side*(d/2+.51);
      m.face(snow,[edge,h,back],[x,peak+.37,back],[x,peak+.37,front],[edge,h,front]);
      m.face(snow,[x,peak+.37,front],[x,peak+.13,front],[edge,h-.24,front],[edge,h,front]);
      m.face(snow,[edge,h,back],[edge,h-.24,back],[x,peak+.13,back],[x,peak+.37,back]);
      m.block(snow,edge,h-.12,z,.13,.25,d+1);
      m.block(wood,x+side*(w/2+.06),1.13,z,.17,.39,d);
      for(let k=-1;k<=1;k++){
        m.block(wood,x+side*(w/2+.04),h*.56,z+k*d*.28,.12,1.99,1.66);
        m.block(steel,x+side*(w/2+.17),h*.55,z+k*d*.28,.09,1.68,.11);
      }
    }
    for(const side of [-1,1]){
      const front=z+side*(d/2+.04);
      m.block(wood,x,h-.34,front,w,.32,.15);
      for(const k of [-1,1]){
        m.block(wood,x+k*(w/2-.19),h*.5,front,.4,h,.26);
        m.block(steel,x+k*w*.28,h*.56,front,1.94,2,.19);
        for(const j of [-1,1])l.block(0xffcf79,x+k*w*.28+j*.41,h*.56,front+side*.12,.7,1.62,.09);
      }
      for(let k=-1;k<=1;k++)l.block(0xffd78d,x+side*(w/2+.11),h*.58,z+k*d*.28,.11,1.5,1.2);
    }
    m.block(steel,x,h*.32-.41,z,3.14,h*.64+.82,d+.24);
    for(let j=1;j<=5;j++)m.block(0x475358,x,h*.1*j,z,3.13,.05,d+.29);
    m.block(wood,x,h*.65,z,3.84,.35,d+.42);
    m.block(steel,x-w*.32,h+1.79,z-.7,.98,4,1.1);
    m.block(brass,x-w*.32,h+3.49,z-.7,1.13,.32,1.2);
  };
  barn(-5.4,-29,13.4,6.85,7.2,0xab3d31);
  barn(-32,1,8,6.3,11,0xb65932);
  barn(-31,-12,7,4.7,7,0x557887);
  barn(22,27,8.4,5,8,0x964931);
  // Loading deck above the mill stream.
  m.block(wood,-5.4,-.08,-24,13.9,.47,3.1);
  for(let i=-8;i<=8;i++)m.block(i%2?cedar:0xa35734,-5.4+i*.79,.18,-24,.75,.1,3.1);
  for(const side of [-1,1]){
    m.block(wood,-5.4+side*5.6,-.37,-22.65,.51,1.38,.51);
    for(const dz of [.24,1.47]){
      const x=-5.4+side*4.72;
      m.block(cedar,x,.84,-22.78-dz,1.24,1.26,1.15);
      for(const k of [-1,1])m.block(steel,x+k*.39,.84,-22.78-dz,.1,1.29,1.18);
    }
  }
  // The front gable carries a circular saw emblem.
  m.drum(steel,-5.4,7.48,-24.99,1.44,.25,'z',16);
  for(let i=0;i<12;i++){
    const a=tau*i/12;
    m.drum(snow,-5.4+Math.cos(a)*1.07,7.48+Math.sin(a)*1.07,-24.82,.25,.14,'z',4);
  }
  m.drum(snow,-5.4,7.48,-24.82,1,.13,'z',16);
  m.drum(wood,-5.4,7.48,-24.72,.37,.17,'z');
  m.drum(steel,axle.x,axle.y,-26,.44,7,'z');
  m.block(wood,axle.x,1.4,-26.4,1.28,5,1.18);
  m.block(wood,12.64,5.72,-23.4,9.2,.52,1.37);
  for(const z of [-24.12,-22.68]){
    m.block(cedar,12.64,6.03,z,9.23,.73,.21);
    m.block(snow,12.64,6.46,z,9.23,.16,.29);
  }
  for(const x of [10,16])m.block(wood,x,2.4,-23.4,.59,6.6,1.37);

  // South loading gantry and the eastern lookout.
  for(const x of [-13,13]){
    for(const k of [-1,1])m.block(steel,x,4.65,railZ+k*1.35,.73,11,.68);
    m.block(brass,x,9.85,railZ,1.23,1.12,4.7);
    m.block(steel,x,1.1,railZ,1.4,4,4.1);
  }
  m.block(steel,0,9.12,railZ,28,.48,1.8);
  m.block(brass,0,10,railZ,29,1.3,1.84);
  m.block(snow,0,10.78,railZ,29.2,.25,1.93);
  for(let x=-12;x<=12;x+=1.6)m.block(wood,x,10,railZ-.95,.16,1.3,.16);
  for(const side of [-1,1])for(const k of [-1,1])
    m.block(wood,31+side*1.78,5,k*1.78,.58,12,.58);
  for(let i=1;i<=3;i++){
    m.block(steel,31,3.2*i,0,4.42,.37,4.42);
    const base=3.2*(i-1);
    for(const k of [-1,1]){
      const a=k*1.7;
      m.face(cedar,[29,base,a],[29,base,.8*a],[29,base+3.2,-a],[29,base+3.2,-.8*a]);
      m.face(cedar,[29,base+3.2,-.8*a],[29,base+3.2,-a],[29,base,.8*a],[29,base,a]);
    }
  }
  m.block(cedar,31,10.8,0,5,2.3,5);
  m.block(steel,31,12.65,0,4.55,1.86,4.55);
  for(let i=-1;i<=1;i++)l.block(0xffcd76,28.67,12.61,i*1.38,.09,1.36,1.12);
  m.loft('y',31,0,0,snow,[[13.6,rectangle(6.4,6.4)],[15.45,rectangle(.45,.45)]]);
  m.drum(steel,31,16,0,.12,2.5);
}
const rectangle=(w:number,d:number)=>corners(w,d,0);

function waterwheel(){
  const m=new Miniature();
  const point=(a:number,r:number,z:number):Vertex=>[r*Math.cos(a),r*Math.sin(a),z];
  for(let i=0;i<16;i++){
    const a=tau*i/16,b=tau*(i+1)/16;
    for(const side of [-1,1]){
      const z=side*.93;
      for(const [r,u,c] of [[3.04,3.56,wood],[3.37,3.5,brass]]){
        const face=z+(c===brass ? .02 : 0);
        m.face(c,point(a,r,face),point(a,u,face),point(b,u,face),point(b,r,face));
      }
      if(i%2===0)m.face(cedar,point(a-.12,.46,z),point(a-.055,3.14,z),point(a+.055,3.14,z),point(a+.12,.46,z));
    }
    m.face(cedar,point(a,3,-1),point(a,3.88,-1),point(a,3.88,1),point(a,3,1));
    m.face(wood,point(a,3.88,-1),point(a+.033,3.88,-1),point(a+.033,3.88,1),point(a,3.88,1));
  }
  m.drum(steel,0,0,0,.87,2,'z');
  m.drum(brass,0,0,1,.52,.28,'z');
  return m.geometry();
}
function bundle(){
  const m=new Miniature();
  for(const side of [-1,1]){
    m.drum(wood,0,0,side*.49,.51,6.8,'x');
    m.drum(0xffc57a,side*3.41,.71,0,.44,.05,'x');
    m.block(steel,side*2.25,.49,0,.19,2.16,2);
  }
  m.drum(cedar,0,.71,0,.51,6.77,'x');
  return m.geometry();
}

export function millSignal(op?:Operation){
  const m=op?.melee;
  if(!op||!m||op.tick>=m.end)return 0;
  if(m.kind==='saw')return m.repeat&&op.tick>=firstPassEnd(m)&&op.tick<returnAt(m)?2:1;
  return tunnel(m.bore.mode)&&op.tick>=m.lock&&op.tick<m.fire?2:1;
}

export class MillValley {
  root=new THREE.Group();
  private sky=taiga();
  private paint=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide});
  private wheel=new THREE.Mesh(waterwheel(),this.paint);
  private logs=new THREE.Mesh(bundle(),this.paint);
  private lines=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial({color:steel}),2);
  private spray=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial({color:0xb1ecf6}),24);
  private lamps=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial({toneMapped:false}),4);
  private obj=new THREE.Object3D();
  constructor(){
    this.wheel.position.copy(axle);
    this.spray.frustumCulled=this.lamps.frustumCulled=this.lines.frustumCulled=false;
    this.root.add(this.sky,this.wheel,this.logs,this.lines,this.lamps,this.spray);
  }
  update(t:number,op?:Operation){
    this.wheel.rotation.z=-t*.53;
    const a=t*.31,x=9*Math.sin(a),y=5.85-2.77*Math.sin(a)**6;
    this.logs.position.set(x,y,railZ);
    const box=(mesh:THREE.InstancedMesh,i:number,u:number,v:number,z:number,w:number,h:number)=>{
      this.obj.position.set(u,v,z);this.obj.scale.set(w,h,w);this.obj.updateMatrix();
      mesh.setMatrixAt(i,this.obj.matrix);
    };
    for(let i=0;i<2;i++){
      const dir=i?1:-1;
      box(this.lines,i,x+dir*2.25,(9+y)/2,railZ,.124,9-y);
      box(this.lamps,i,dir*13,10,railZ-2.39,.6,.51);
    }
    box(this.lamps,2,31,17.32,0,.5,.61);
    box(this.lamps,3,-5.4,5.05,-25.14,.7,.29);
    for(let i=0;i<24;i++){
      const u=(i*.371+t*1.23)%1;
      const z=axle.z+.34*(i%4-1.5);
      if(i<16)box(this.spray,i,8.1-.58*u,6.09-2.24*u*u,z,.18,.54+.36*u);
      else box(this.spray,i,7.58+u*1.53,4.01-4.39*u*u,z,.19,.28);
    }
    this.spray.instanceMatrix.needsUpdate=true;
    const alarm=millSignal(op);
    this.lamps.material.color.setHex(alarm===2?0xff4522:alarm?brass:0xffedb7);
    this.lamps.instanceMatrix.needsUpdate=this.lines.instanceMatrix.needsUpdate=true;
  }
  dispose(){
    this.root.removeFromParent();
    for(const mesh of [this.sky,this.wheel,this.logs,this.lamps,this.lines,this.spray])mesh.geometry.dispose();
    this.paint.dispose();this.sky.material.dispose();
    for(const mesh of [this.lamps,this.lines,this.spray]){mesh.material.dispose();mesh.dispose();}
  }
}
