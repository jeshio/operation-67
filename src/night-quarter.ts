import type { Obstacle } from './config';
import * as THREE from 'three';
import { Miniature, circle } from './miniature';

const ink=0x19263f,rim=0x516588,snow=0xb6cce3,warm=0xffd198,ice=0x92d7ff;
const railZ=23,railY=3.9;
const tau=2*Math.PI;
type Vertex=[number,number,number];
const polar=(a:number,r:number,y:number):Vertex=>[Math.sin(a)*r,y,-Math.cos(a)*r];

// Haze is baked into each row of buildings. Only the last row has no
// windows, keeping a clear silhouette behind the lower street fronts.
function pane(m:Miniature,color:number,x:number,y:number,z:number,dx:number,dz:number,h:number){
  m.face(color,[x-dx,y-h,z-dz],[x+dx,y-h,z+dz],[x+dx,y+h,z+dz],[x-dx,y+h,z-dz]);
}

function panorama(){
  const m=new Miniature();
  const levels=[-5,5,13,23,42,80,135];
  for(let i=0;i<48;i++){
    const a=i*tau/48,b=(i+1)*tau/48;
    for(let j=1;j<levels.length;j++){
      const hi=levels[j],lo=levels[j-1];
      m.face(0,polar(a,117,lo),polar(b,117,lo),polar(b,117,hi),polar(a,117,hi));
    }
  }
  const sky=m.vertices;
  m.face(0xffefd0,...circle(5.3,32).map(([x,y]):Vertex=>[29+x,25+y,-104]));
  let seed=671;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let i=0;i<195;i++){
    const a=random()*tau,h=15+random()*57,r=.065+random()*.13;
    m.face(i%5?0x92ade3:0xfaffee,polar(a-.0013,113,h),polar(a,113,h-r),polar(a+.0013,113,h),polar(a,113,h+r));
  }
  for(const far of [true,false]){
    const count=far?62:39;
    for(let i=0;i<count;i++){
      const a=tau*(i+.32*random())/count;
      const [x,,z]=polar(a,(far?82:49)+random()*6,0);
      const moon=z<0&&Math.abs(x+z*.28)<12;
      const h=moon?(far?12:6):far?10+random()*13:5+random()*9,w=5+random()*3;
      const c=far?0x454578:i%2?0x26345a:0x303966;
      m.block(c,x,h/2-1,z,w,h+2,w);
      if(i%3===0)m.block(c,x,h+.9,z,w*.72,2,w*.72);
      if(far)continue;
      if(i%4===0)m.block(0x789cca,x,h-.4,z,w+.09,.15,w+.09);
      for(let j=2;j<h-.8;j+=1.2){
        const tint=random()<.65?0x5879ad:0xb69387;
        for(const k of [-1,0,1]){
          const u=k*w*.28;
          if(random()<.54)pane(m,tint,x+u,j,z-Math.sign(z)*(w/2+.035),-Math.sign(z)*.57,0,.18);
          if(random()<.54)pane(m,tint,x-Math.sign(x)*(w/2+.035),j,z+u,0,Math.sign(x)*.57,.18);
        }
      }
    }
  }
  const g=m.geometry(),{position,color}=g.attributes;
  const dusk=new THREE.Color(0xcd7690),blue=new THREE.Color(0x514887),night=new THREE.Color(0x101d41);
  const glow=new THREE.Color(0xffcdaa),tint=new THREE.Color();
  for(let i=0;i<sky;i++){
    const y=position.getY(i),d=Math.hypot(position.getX(i)-31,y-27,position.getZ(i)+112);
    tint.copy(dusk).lerp(blue,THREE.MathUtils.smoothstep(y,3,19))
      .lerp(night,THREE.MathUtils.smoothstep(y,12,42)).lerp(glow,.55*Math.exp(-d*d/144));
    color.setXYZ(i,tint.r,tint.g,tint.b);
  }
  return new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,fog:false,toneMapped:false}));
}

// The two street-facing sides of each block and the station clock share
// the existing neighbourhood lighting circuit, including outages.
export function quarterBlocks(m:Miniature,l:Miniature,random:()=>number){
  const circuits:{start:number;end:number;group:number}[]=[];
  function block(x:number,z:number,h:number,side:boolean,i:number){
    const start=l.vertices;
    const color=[0x594c69,0x334d6b,0x65516a,0x27536b][Math.abs(i+Math.round(x))%4];
    const sign=side?-Math.sign(x):-Math.sign(z);
    const facade=(part:Miniature,tint:number,u:number,y:number,w:number,b:number,d=.06,depth=0)=>{
      const v=sign*(2.5+depth);
      if(d<=.06){
        if(side)pane(part,tint,x+v+sign*d/2,y,z+u,0,-sign*w/2,b/2);
        else pane(part,tint,x+u,y,z+v+sign*d/2,sign*w/2,0,b/2);
      }else if(side)part.block(tint,x+v,y,z+u,d,b,w);
      else part.block(tint,x+u,y,z+v,w,b,d);
    };
    m.block(color,x,h/2-.5,z,5,h+1,5,.16);
    m.block(snow,x,h,z,5.2,.21,5.2);
    m.block(rim,x+.72,h+.39,z,1,.6,1.44);
    facade(m,ink,0,1,4.85,2);
    facade(l,i%2?0xffbb79:ice,0,1,4.36,1,.05,.064);
    for(let j=-1;j<=1;j++)facade(m,rim,j*1.14,1,.1,1.35,.13,.09);
    facade(m,i%2?0xb3555a:0x327e99,0,1.85,4.86,.35,.85,.3);
    for(let y=2.8;y<h-.54;y+=1.45){
      for(let k=-1;k<=1;k++){
        const u=k*1.38;
        facade(m,ink,u,y,1.1,.98);
        if(random()<.75)facade(l,random()<.68?warm:ice,u,y,.89,.72,.05,.05);
        facade(m,rim,u,y-.47,1.16,.12,.24,.08);
      }
    }
    if(i%3===0)facade(l,i%2?ice:0xffad89,-2.19,3.55,.18,3.4,.15,.12);
    circuits.push({start,end:l.vertices,group:(i+6+(side?2:0)+(sign<0?3:0))%6});
  }
  for(const side of [-1,1]){
    for(let i=-4;i<=4;i++){
      if(side===1||i!==-1)block(i*6.6,side>0?31:-26,3.9+random()*4.7,false,i);
    }
    for(let i=-3;i<=3;i++)block(side*31,i*6,4+random()*6.2,true,i);
  }
  const start=l.vertices,x=-6.6,z=-26;
  m.block(0x884b56,x,5,z,5.1,12,5.1,.18);
  for(const side of [-1,1])m.block(0xc39385,x+side*2.23,5,z+2.55,.29,11,.24);
  for(const y of [2.4,6.8,10.9])m.block(snow,x,y,z,5.54,.23,5.54,.11);
  for(const j of [-1,0,1])l.block(warm,x+1.23*j,4.5,z+2.56,.58,2.69,.1);
  m.drum(ink,x,8.8,z+2.62,1.76,.25,'z',24);
  l.drum(0xffdf9f,x,8.8,z+2.78,1.5,.09,'z',24);
  for(let i=0;i<12;i++)m.block(ink,x+1.23*Math.sin(i*tau/12),8.8+1.23*Math.cos(i*tau/12),z+2.86,.15,.17,.09);
  m.block(ink,x-.44,8.8,z+2.86,.97,.18,.11);
  m.block(ink,x,9.34,z+2.86,.17,1.2,.11);
  m.loft('y',x,0,z,0x307785,[[11,circle(3.36,4)],[14.4,circle(.41,4)]]);
  m.drum(ink,x,14.9,z,.08,1.5);
  l.drum(0xffc56c,x,15.7,z,.19,.35);

  circuits.push({start,end:l.vertices,group:5});
  // Elevated railway, clear of the camera even at the southern boundary.
  m.block(ink,0,railY-.46,railZ,114,.85,3.1);
  for(const s of [-1,1])m.block(rim,0,railY-.25,railZ+s*1.54,114,.27,.13);
  for(const s of [-1,1]){
    m.block(0x2c405e,s*43,3.42,railZ,27,8.82,5.2);
    m.block(snow,s*43,7.86,railZ,27.4,.17,5.44);
    for(let j=0;j<9;j++)l.block(ice,s*(31+3*j),5.2,railZ-2.62,2.28,.88,.08);
    m.block(ink,s*29.46,railY+1.3,railZ,.12,2.95,3.04);
  }
  for(let a=-54;a<=54;a+=9){
    m.block(rim,a,1,railZ,.86,4.1,1.14);
    m.block(ink,a,2.84,railZ,2.7,.45,2);
    l.block(warm,a,railY-.62,railZ-1.56,1.53,.1,.08);
  }
  return circuits;
}

function metro(){
  const m=new Miniature();
  for(const x of [-7,0,7]){
    m.block(ink,x,.22,0,6.91,.42,1.54);
    m.block(0x39718d,x,1.24,0,6.79,1.89,2,.22);
    m.block(0xc6dae7,x,2.18,0,6.65,.16,1.99,.21);
    m.block(0x34506c,x,2.33,0,2.1,.17,1.38);
    m.block(0xf59462,x,.74,0,6.82,.23,2.03,.22);
    for(const s of [-1,1]){
      m.block(ink,x,1.47,s,6.37,.94,.06);
      for(let j=-3;j<=3;j++)m.block((j+x)%4?0xffdd9c:0xffba76,x+j*.88,1.48,s*1.04,.72,.6,.06);
      m.block(ink,x+s*3.4,1.48,0,.08,.75,1.54);
      m.block(0xffffdc,x+s*3.43,.73,0,.09,.21,1.32);
    }
  }
  const mesh=new THREE.Mesh(m.geometry(),new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false}));
  mesh.position.set(0,railY,railZ);
  return mesh;
}

export class QuarterView{
  readonly root=new THREE.Group();
  private city=panorama();
  private train=metro();
  private stopped=false;
  private offset=7;
  private lastRun=Infinity;
  constructor(){this.root.add(this.city,this.train);}
  update(time:number,chase:boolean,still:boolean,power:boolean,alarm=false,dark=0,alertAge=0){
    // Let a train already in view coast into its tunnel, then hold all
    // departures. A fresh service enters from the tunnel after the all-clear.
    if(alarm!==this.stopped){
      if(alarm)this.lastRun=Math.floor((time+this.offset-alertAge)/24);
      else {this.offset=47-time;this.lastRun=Infinity;}
      this.stopped=alarm;
    }
    this.root.visible=chase;
    if(!chase)return;
    this.city.material.color.setScalar(1-.62*dark);
    const phase=(time+this.offset)%48;
    const x=((phase%24)-7)*5;
    this.train.visible=!still&&Math.floor((time+this.offset)/24)<=this.lastRun&&Math.abs(x)<44;
    this.train.material.color.setScalar(power?1:.26);
    this.train.position.x=phase<24?x:-x;
  }
  dispose(){
    for(const part of [this.city,this.train]){
      part.geometry.dispose();part.material.dispose();
    }
  }
}

// Keep roofs level on a slope. A deep plinth fills the gap at the low end.
export function storefront(m:Miniature,l:Miniature,o:Obstacle,y:number){
  const {x,z,w,d,id}=o,neon=id%2?0x61e9ff:0xff8d9e;
  m.block(ink,x,(y+.29)/2,z,w,y+.29,d,.15);
  m.block(id%2?0x365576:0x65476a,x,y+.84,z,w,1.26,d,.17);
  for(const s of [-1,1]){
    const front=z+s*d/2;
    m.block(ink,x,y+.82,front,w-.32,1.06,.08);
    for(const dir of [-1,1]){
      const a=x+dir*w*.286;
      l.block(dir>0?warm:neon,a,y+.84,front+s*.065,w*.28,.59,.05);
      m.block(rim,a,y+.84,front+s*.1,.066,.63,.055);
      m.block(snow,a,y+.52,front+s*.11,w*.3,.08,.13);
    }
    m.block(rim,x,y+.67,front+s*.064,.73,.93,.08);
    l.block(warm,x,y+.85,front+s*.12,.51,.42,.05);
    m.block(ink,x,y+1.31,front+s*.08,w-.26,.22,.34);
    l.block(neon,x,y+1.32,front+s*.255,w-.38,.092,.04);
    const edge=x+s*w/2;
    m.block(ink,edge,y+.84,z,.08,.84,d-.44);
    for(let k=-1;k<=1;k++){
      l.block(neon,edge+s*.059,y+.86,z+k*d*.27,.06,.55,d*.215);
      m.block(rim,edge+s*.09,y+.93,z+k*d*.27,.05,.055,d*.223);
    }
    m.block(snow,edge+s*.06,y+.46,z,.19,.087,d-.46);
  }
  m.block(ink,x,y+1.46,z,w+.08,.21,d+.08,.14);
  m.block(snow,x,y+1.6,z,w-.06,.12,d-.06,.19);
  const u=x-.68,v=z+.49;
  m.block(rim,u,y+1.77,v,1.07,.29,1.36,.1);
  m.drum(ink,u,y+1.93,v,.4,.067);
  for(let j=-2;j<=2;j++)m.block(0x63809a,u+j*.134,y+1.97,v,.062,.03,.68-j*j*.051);
  m.block(ink,x+.96,y+1.77,z-.82,.39,.43,.44);
  m.block(snow,x+.96,y+1.99,z-.82,.51,.09,.55);
}
