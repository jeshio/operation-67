import * as THREE from 'three';
import { Miniature, circle } from './miniature';
import { FACTORY, FIREBOX } from './factory-shape';
import type { Operation } from './operation';

const steel=0x34465d,rust=0xaf5239,honey=0xffb341,ice=0xe2eef1;
const tau=2*Math.PI;
type Vertex=[number,number,number];
const polar=(a:number,r:number,y:number):Vertex=>[r*Math.sin(a),y,-r*Math.cos(a)];

// Use the same simulation clock as the valve and the collapsing stacks.
// No additional timers to transfer when the driver takes over as host.
export function pressure(op?:Operation){
  if(!op?.boiler)return {load:0,jet:false,drive:1};
  const g=op.production?.cycle,t=op.tick;
  if(op.wreck){
    const drive=Math.max(0,1-(t-op.wreck.start)/(60*FIREBOX.rupture));
    return {load:0,jet:false,drive};
  }
  const load=g?.kind==='steam'&&t<g.end?THREE.MathUtils.clamp((t-g.start)/FACTORY.warning,0,1):0;
  return {load,jet:load===1,drive:op.phase===2?1.4:1};
}

// One continuous pair of ridgelines. Per-vertex colour keeps the sunrise
// independent of the arena lights and avoids a full-screen shader pass.
function horizon(){
  const m=new Miniature();
  let seed=6767;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const levels=[-6,7,14,21,29,50,90,140];
  for(let i=0;i<72;i++)for(let j=1;j<levels.length;j++){
    const a=tau*i/72,b=tau*(i+1)/72,lo=levels[j-1],hi=levels[j];
    m.face(0,polar(a,116,lo),polar(b,116,lo),polar(b,116,hi),polar(a,116,hi));
  }
  const sky=m.vertices;
  m.face(0xfffbd4,...circle(6.4,36).map(([x,y]):Vertex=>[39+x,21+y,-103]));
  for(const far of [true,false]){
    const r=far?87:59,n=far?74:56;
    const peaks=Array.from({length:n},(_,i)=>{
      const a=i*tau/n;
      return (far?10:4)+(far?7:4)*rand()+2*Math.sin(7*a)+1.7*Math.cos(4*a);
    });
    for(let i=0;i<n;i++){
      const a=i*tau/n,b=(i+1)*tau/n,h=peaks[i],k=peaks[(i+1)%n];
      const p=polar(a,r,h),q=polar(b,r,k),foot=polar(a,r,-2),end=polar(b,r,-2);
      const fold=polar((a+b)*.5,r-4,(h+k)*.31);
      m.face(far?0xc68e8e:0x877f8b,foot,end,q,p);
      m.face(far?0xe9a68b:0x9e949e,foot,fold,p);
      m.face(far?0xd3948d:0x898390,fold,end,q);
      m.face(far?0xffcfad:0xc6bcc0,p,fold,q);
    }
  }
  for(let i=0;i<130;i++){
    const a=tau*(i+rand())/130,r=45+rand()*9,h=2.6+rand()*3.8;
    m.face(i%2?0x646c7c:0x5f6577,polar(a-.032,r,-1),polar(a+.032,r,-1),polar(a,r,h));
    m.face(0xa5aab7,polar(a-.012,r-.04,h*.63),polar(a+.012,r-.04,h*.63),polar(a,r-.04,h));
  }
  const g=m.geometry(),{position,color}=g.attributes;
  const mist=new THREE.Color(0xff9b72),peach=new THREE.Color(0xffceb0),blue=new THREE.Color(0x6386b1);
  const tint=new THREE.Color(),sun=new THREE.Color(0xffee9f);
  for(let i=0;i<sky;i++){
    const y=position.getY(i),d=Math.hypot(position.getX(i)-41,y-22,position.getZ(i)+108);
    tint.copy(mist).lerp(peach,THREE.MathUtils.smoothstep(y,5,20))
      .lerp(blue,THREE.MathUtils.smoothstep(y,15,49)).lerp(sun,.87*Math.exp(-d*d/360));
    color.setXYZ(i,tint.r,tint.g,tint.b);
  }
  return g;
}

// Lattice legs and diagonal braces are strips rather than dozens of
// cylinders. Each face is seen from both sides through the open tower.
function derrick(m:Miniature,x:number,z:number){
  for(let i=0;i<5;i++){
    const y=4*i,b=4.2-.6*i,a=b-.6;
    for(const side of [-1,1]){
      const at=(u:number,h:number):Vertex=>[x+u,y+h,z+side*(b-h*.15)];
      for(const k of [-1,1]){
        m.face(honey,at(k*b,0),at(k*a,4),at(k*(a-.46),4),at(k*(b-.46),0));
        m.face(i%2?rust:honey,at(k*b,0),at(-k*a,4),at(-k*(a-.37),4),at(k*(b-.37),0));
        const end=(h:number,v:number):Vertex=>[x+side*(b-h*.15),y+h,z+v];
        m.face(rust,end(0,k*b),end(4,-k*a),end(4,-k*(a-.35)),end(0,k*(b-.35)));
      }
    }
    m.block(steel,x,y+4,z,2*a+.62,.36,2*a+.62);
    m.block(honey,x,y+4.18,z,2*a+.65,.11,2*a+.65);
  }
  m.block(rust,x,20.9,z,3.6,1.5,3.6);
  m.block(ice,x,21.7,z,3.9,.22,3.9);
  for(const d of [-1,1])m.block(steel,x+d*.5,10,z,.12,20,.12);
  m.block(steel,x,1.4,z,10,4.6,9);
  for(let j=-3;j<=3;j++)m.block(0xffdfa0,x+j,2.7,z+4.53,.7,.55,.1);
}

function refinery(){
  const m=new Miniature();
  derrick(m,-13,-34);
  // Southern compressor hall with a painted seven-segment district number.
  m.block(steel,0,3.9,32,24,9.6,8);
  m.block(ice,0,8.8,32,24.4,.33,8.5);
  for(let j=-8;j<=8;j++)m.block(0xffd699,j*1.35,6,27.94,1.05,1.4,.1);
  m.block(rust,0,8.3,28,7.7,5.5,1);
  for(const side of [-1,1]){
    const x=side*1.56;
    for(const k of side>0?[-1,0,1]:[1])m.block(ice,x,8.3+k*1.9,27.46,2.36,.47,.1);
    for(const k of [-1,1])m.block(ice,x+1.02*side,8.3+k*.94,27.46,.48,1.84,.1);
    if(side>0)m.block(ice,x-1.02,7.36,27.46,.48,1.84,.1);
    for(let j=0;j<3;j++){
      const u=side*(14+j*2.76),h=11+(j%2)*5;
      m.drum(0x768393,u,h/2-1,33,1.15,h);
      for(const v of [h-2,h-4])m.drum(rust,u,v,33,1.2,1.18);
      m.drum(ice,u,h-1,33,1.28,.22);
    }
    // Condensers and a pipe rack behind the tanker road.
    for(let i=0;i<2;i++){
      const x=side*(39+i*4),z=side*(i*10-7),h=12+i*4;
      m.loft('y',x,0,z,0x7d8696,[[-1,circle(5.8,12)],[h*.64,circle(3,12)],[h,circle(3.6,12),0xa7a9ae]]);
      m.drum(ice,x,h,z,3.73,.44,'y',12);
    }
    for(let j=-4;j<=4;j++){
      m.block(steel,side*34,1.6,j*6,.55,5,.66);
      m.block(honey,side*34,4,j*6,2.65,.32,.72);
    }
    for(const k of [-1,1])m.drum(k>0?rust:0x8195ac,side*34+k*.62,4.62,0,.44,50,'z');
    for(const end of [-1,1]){
      m.block(0x516075,side*31,2.15,end*28,9,6,9);
      m.block(ice,side*31,5.19,end*28,9.4,.33,9.4);
      m.block(rust,side*31,1.32,end*28,9.2,1.6,9.2);
      m.block(0x243142,side*31,1.1,end*23.36,4.5,4.1,.22);
      m.block(honey,side*31,3.23,end*23.36,5,.21,.22);
      for(let j=-2;j<=2;j++){
        m.block(0xffd59a,side*26.42,3.42,end*28+j*1.64,.18,1.06,1.2);
        m.block(steel,side*26.31,1.94,end*28+j*1.64+.79,.24,5.94,.21);
      }
    }
  }
  // Bake directional shading for the large flat faces of the distant plant.
  const geometry=m.geometry(),{normal,color}=geometry.attributes;
  for(let i=0;i<normal.count;i++){
    const light=.78+.19*normal.getX(i)+.21*normal.getY(i);
    color.setXYZ(i,color.getX(i)*light,color.getY(i)*light,color.getZ(i)*light);
  }
  return geometry;
}

function tanker(){
  const m=new Miniature();
  m.block(steel,0,.8,0,2.6,.6,8.2);
  m.block(honey,0,1.89,3,2.62,2.3,2.34,.14,.16);
  m.block(steel,0,2.25,3.2,2.65,.95,2.01,.14);
  m.drum(ice,0,2,-1.2,1.22,5.6,'z',12);
  for(const z of [-3.4,-.7,.94])m.drum(rust,0,2,z,1.25,.34,'z',12);
  for(const z of [-3.4,-2.1,3])m.drum(0x253349,0,.55,z,.64,2.9,'x');
  for(const d of [-1,1])m.block(0xfff3b7,d*.93,1.42,4.18,.48,.34,.1);
  return m.geometry();
}

export class OilView {
  root=new THREE.Group();
  private paint=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false,fog:false,side:THREE.DoubleSide});
  private sky=new THREE.Mesh(horizon(),this.paint);
  private plant=new THREE.Mesh(refinery(),this.paint);
  private truck=new THREE.Mesh(tanker(),this.paint);
  private returnTrip=this.truck.clone();
  private hoist=new THREE.Mesh(new THREE.BoxGeometry(1.8,2,1.7),new THREE.MeshBasicMaterial({color:honey}));
  private beacons=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial({color:0xff823d,toneMapped:false}),3);
  private pose=new THREE.Object3D();
  constructor(){
    this.returnTrip.rotation.y=Math.PI;
    this.beacons.frustumCulled=false;
    this.root.add(this.sky,this.plant,this.truck,this.returnTrip,this.hoist,this.beacons);
  }
  update(t:number,drive:number,load:number){
    this.hoist.position.set(-13,11+drive*3.6*Math.sin(t*.8),-34);
    const light=(i:number,x:number,y:number,z:number,r:number)=>{
      this.pose.position.set(x,y,z);this.pose.scale.setScalar(r);this.pose.updateMatrix();
      this.beacons.setMatrixAt(i,this.pose.matrix);
    };
    light(0,-13,22.22,-34,.72+.16*Math.sin(t*4));
    // Loop inside the two garages at the ends of each service road.
    for(const side of [-1,1]){
      const truck=side>0?this.truck:this.returnTrip;
      const z=side*((t*5+(side>0?26:37))%56-28);
      truck.position.set(side*31,-.81,z);
      light(side>0?1:2,side*31,2.45,z+side*3,.45+.16*Math.sin(t*7));
    }
    this.beacons.material.color.setHex(load>.6?0xff4022:0xffab32);
    this.beacons.instanceMatrix.needsUpdate=true;
  }
  dispose(){
    this.root.removeFromParent();
    for(const mesh of [this.sky,this.plant,this.hoist,this.truck,this.beacons])mesh.geometry.dispose();
    this.beacons.dispose();this.beacons.material.dispose();this.paint.dispose();this.hoist.material.dispose();
  }
}
