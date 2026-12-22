import * as THREE from 'three';
import { Miniature, circle } from './miniature';
import type { Operation } from './operation';

const steel=0x536888,ink=0x233454,snow=0xe1efff,orange=0xe45b38,light=0xffefbf;
const sides=[-1,1],tau=2*Math.PI;
type Vertex=[number,number,number];
const at=(a:number,r:number,y:number):Vertex=>[Math.sin(a)*r,y,-Math.cos(a)*r];

function horizon(){
  const m=new Miniature();
  let seed=6167;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const levels=[-5,6,13,17,21,27,35,46,64,110],sun=-.66;
  for(let i=0;i<100;i++){
    const a=tau*i/100,b=tau*(i+1)/100;
    for(let j=1;j<levels.length;j++){
      const lo=levels[j-1],hi=levels[j];
      m.face(0,at(a,110,lo),at(b,110,lo),at(b,110,hi),at(a,110,hi));
    }
  }
  const start=m.vertices;
  const disc=Array.from({length:36},(_,i)=>at(sun+.058*Math.cos(i*tau/36),106,17+6.15*Math.sin(i*tau/36)));
  m.face(0xfff4c6,...disc);
  for(let i=0;i<57;i++){
    const a=random()*tau,y=16+random()*20,r=101-i*.09,w=.08+random()*.42;
    const left=at(a,r,y),right=at(a+w,r,y+.91),p=at(a+.37*w,r,y+1.1);
    m.face(y>29?0x8998c9:0xffcfaa,left,right,p);
    m.face(y>29?0x7284bb:0xf2acaa,left,p,at(a+.6*w,r,y+1.9+random()*1.2));
  }
  // A lit snow cap and a blue lee face meet along each ridge.
  for(let i=0;i<32;i++){
    const a=(i+.5*random())*tau/32,h=6+random()*10;
    const top=at(a,84,h),ridge=at(a+.05,76,h*.34);
    const left=at(a-.24,85,-2),right=at(a+.21,85,-2);
    m.face(0x8d94c2,left,ridge,top);m.face(0x616ea0,ridge,right,top);
    m.face(0xffdbcb,at(a-.109,80,h*.47),at(a+.018,77,h*.63),top);
    m.face(0xc3c9e9,at(a+.018,77,h*.63),at(a+.089,80,h*.46),top);
  }
  for(let i=0;i<68;i++){
    const a=tau*i/68,b=tau*(i+1)/68,h=1.1+random()*3;
    m.face(0x414f79,at(a,62,-2),at(b,62,-2),at(b,62,h),at(a,62,h));
    m.face(0x91a9d0,at(a,62,h),at(b,62,h),at(b,62,h+.25),at(a,62,h+.25));
    for(let j=0;j<5;j++){
      const u=a+j*.017;
      m.face(0x414f79,at(u-.013,61,h),at(u+.013,61,h),at(u,61,h+random()*2.2));
    }
  }
  const g=m.geometry(),{position,color}=g.attributes;
  const peach=new THREE.Color(0xffcf94),pink=new THREE.Color(0xffa38a),blue=new THREE.Color(0x4479bc),
    night=new THREE.Color(0x172c68),aura=new THREE.Color(0xffe6a6),c=new THREE.Color();
  for(let i=0;i<start;i++){
    const a=Math.atan2(position.getX(i),-position.getZ(i));
    const y=position.getY(i)+2*Math.sin(3*a);
    c.copy(peach).lerp(pink,THREE.MathUtils.smoothstep(y,9,19))
      .lerp(blue,THREE.MathUtils.smoothstep(y,16,31)).lerp(night,THREE.MathUtils.smoothstep(y,30,55))
      .lerp(aura,.87*Math.exp(13*(Math.cos(a-sun)-1)-((y-15)**2)/142));
    color.setXYZ(i,c.r,c.g,c.b);
  }
  return g;
}

function depot(m:Miniature,x:number,z:number){
  m.block(steel,x,2.28,z,10,6.3,13,.32);
  m.block(snow,x,5.48,z,10.36,.44,13.4,.31);
  m.block(ink,x,1.85,z,5,4.2,13.1);
  for(const d of sides){
    m.block(orange,x+d*3.6,2.2,z,.48,5.9,13.21);
    for(let i=-5;i<=5;i++)m.block(light,x+d*5,4.53,z+i,.1,.39,.74);
  }
  m.block(light,x,4.26,z,4.6,.19,13.22);
}

// The road runs between two covered depots. Both ends hide the turnaround.
function tanker(){
  const m=new Miniature();
  m.block(ink,0,.5,0,1.9,.49,6.5);
  m.block(orange,0,1.14,2.36,2,1.76,1.96,.2,.07);
  m.block(ink,0,1.52,2.45,2.08,.57,1.86,.18);
  m.block(snow,0,2.09,2.34,2.08,.18,1.98,.16);
  m.block(0xffb336,0,2.29,2.3,.71,.23,.29);
  m.loft('z',0,1.49,-1,snow,[[-2.42,circle(.6,10)],[-2.11,circle(1,10)],[1.98,circle(1,10)],[2.2,circle(.71,10)]]);
  for(const d of sides){
    m.drum(steel,0,1.49,-1+1.36*d,1.04,.21,'z',10);
    m.block(light,d*.67,.82,3.36,.41,.32,.1);
    m.block(orange,d*.81,.65,-3.3,.21,.22,.1);
    for(const z of [-2.52,-1.48,2.32])m.drum(ink,d*.94,.48,z,.48,.34,'x',10);
  }
  return m.geometry();
}

export class Spaceport{
  readonly root=new THREE.Group();
  private paint=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false,fog:false});
  private signals=new THREE.MeshBasicMaterial({color:orange,toneMapped:false});
  private sky=horizon();
  private road=tanker();
  private yard:THREE.BufferGeometry;
  private lamps:THREE.BufferGeometry;
  private trucks=sides.map(()=>new THREE.Mesh(this.road,this.paint));
  constructor(){
    const m=new Miniature(),l=new Miniature();
    for(const d of sides){
      const x=33*d;
      for(const side of sides){
        depot(m,x,side*33);
        // Apron floodlights face inwards, away from the vehicle road.
        const u=d*29,z=side*15;
        m.block(ink,u,4,z,.49,10,.49);
        for(let j=1;j<=4;j++)m.block(j%2?steel:orange,u,j*2,z,.58,1.01,.58);
        m.block(ink,u,9.65,z,1,2.38,3.8);
        for(let i=-2;i<=2;i++)for(let j=-1;j<=1;j++)m.block(light,u,9.65+j*.68,z+i*.72,1.14,.5,.52);
        l.block(orange,u,11.06,z,.34,.45,.34);
        const a=d*44,b=side*13;
        for(let j=-1;j<=1;j++){
          const h=8+3*j*side;
          m.loft('y',a,0,b+j*5,steel,[[-1,circle(2,10)],[h-1,circle(2,10)],
            [h,circle(1.46,10),snow],[h+.44,circle(.5,10),snow]]);
          m.drum(orange,a,h-2,b+j*5,2.08,.52,'y',10);
        }
        m.block(ink,a,2.25,b,1,1,18);
        for(const end of sides)m.block(ink,a,.86,b+end*8.64,1,3.8,1);
        for(let j=-1;j<=1;j++){
          m.drum(ink,a,.5,b+5*j,2.16,2.9,'y',10);
          m.drum(0xa8b7c9,a,1.84,b+5*j,2.2,.22,'y',10);
          m.block(steel,a-d*2,2.85,b+5*j,.35,4.31,.18);
        }
      }
      m.block(steel,x,-.13,0,5.3,.16,53);
      for(let j=-10;j<=10;j++)m.block(light,x+d*2.5,.1,j*2.6,.22,.21,.43);
    }
    for(const d of sides)m.block(0x445978,d*43,-.76,0,28,1,98);
    this.yard=m.geometry();this.lamps=l.geometry();
    this.root.add(new THREE.Mesh(this.sky,this.paint),new THREE.Mesh(this.yard,this.paint),
      new THREE.Mesh(this.lamps,this.signals),...this.trucks);
    this.update(0);
  }
  update(t:number,op?:Operation){
    this.trucks.forEach((truck,i)=>{
      const u=(t/22+i*.51+.17)%2;
      truck.position.set(sides[i]*33,0,33-66*Math.abs(1-u));
      truck.rotation.y=u<1?0:Math.PI;
    });
    const attack=op?.attack;
    const locked=attack&&op.tick>=attack.lock&&op.tick<attack.end;
    this.signals.color.setHex(locked?0xff3217:Math.cos(t*3.2)>.43?0xffc554:0x853341);
  }
  dispose(){
    this.sky.dispose();this.road.dispose();this.yard.dispose();this.lamps.dispose();
    this.paint.dispose();this.signals.dispose();
  }
}
