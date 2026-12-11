import * as THREE from 'three';
import { RACE, raceGatePoint, railPoint } from './race';
import { RACE_HOLIDAY_TREES } from './race-map';
import { SceneryBatch, raceCylinder, racePaint } from './race-scenery';

const pine=racePaint(0x175748), tips=racePaint(0x24735e), snow=racePaint(0xdce9ef), bark=racePaint(0x573d37);
const red=racePaint(0x99362f), green=racePaint(0x246e59), gold=racePaint(0xd7a557,.48);
const wire=racePaint(0x26423d), post=racePaint(0x40525c,.48);
const bulbs=[0xffd485,0xff6c61,0x78edc1,0x91ceff].map(color=>new THREE.MeshBasicMaterial({color,toneMapped:false}));
const lit=new THREE.MeshBasicMaterial({color:0xffe6a1,toneMapped:false});
const cone=new THREE.ConeGeometry(1,1,10);
const bulb=new THREE.IcosahedronGeometry(1,0);
const star=new THREE.Shape();
for(let i=0;i<10;i++){
  const angle=i*Math.PI/5, radius=i%2?.46:1;
  const x=Math.sin(angle)*radius,y=Math.cos(angle)*radius;
  if(i===0)star.moveTo(x,y);else star.lineTo(x,y);
}
star.closePath();
const topper=new THREE.ExtrudeGeometry(star,{depth:.19,bevelEnabled:false});
const poolPlane=new THREE.PlaneGeometry(1,1);

function warmPool(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=64;
  const ctx=canvas.getContext('2d')!;
  const glow=ctx.createRadialGradient(32,32,1,32,32,31);
  glow.addColorStop(0,'rgba(255,176,77,.53)');
  glow.addColorStop(.28,'rgba(255,167,66,.23)');
  glow.addColorStop(1,'rgba(255,154,53,0)');
  ctx.fillStyle=glow;
  ctx.fillRect(0,0,64,64);
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false});
}

function gift(batch:SceneryBatch,x:number,z:number,size:number,index:number){
  const y=size*.46;
  const colors=[red,green,gold];
  batch.put(x,y,z,size,y*2,size,colors[index%colors.length]);
  batch.put(x,y*2+.055,z,size+.05,.11,size+.05,colors[index%colors.length]);
  batch.put(x,y*2+.112,z,size+.057,.021,size*.17,index%2?snow:gold,{shadow:false});
  batch.put(x,y*2+.114,z,size*.17,.023,size+.057,index%2?snow:gold,{shadow:false});
  batch.put(x,y*2+.19,z,size*.26,.13,size*.19,gold,{yaw:.44,geometry:bulb});
}

function decoratedTree(batch:SceneryBatch,x:number,z:number,size:number,phase:number,glow:THREE.Material){
  batch.put(x,.62*size,z,.34*size,1.24*size,.34*size,bark,{geometry:raceCylinder});
  batch.put(x,.074,z,6*size,6*size,1,glow,{tilt:-Math.PI/2,geometry:poolPlane,shadow:false});
  for(let tier=0;tier<4;tier++){
    const radius=(1.9-tier*.37)*size, y=(1.42+tier*.89)*size, height=(1.94-tier*.18)*size;
    batch.put(x,y,z,radius,height,radius,tier%2?tips:pine,{geometry:cone,yaw:phase});
    batch.put(x,y+.27*size,z-.035*size,radius*.79,height*.72,radius*.79,snow,{geometry:cone,yaw:phase});
    for(let i=0;i<14;i++){
      const angle=i*2*Math.PI/14+phase+tier*.33;
      const bx=x+Math.sin(angle)*radius*.84,bz=z+Math.cos(angle)*radius*.84;
      const by=y-height*.36+Math.sin(angle*2.9)*.095;
      batch.put(bx,by,bz,.12*size,.15*size,.12*size,bulbs[(i+tier)%bulbs.length],{geometry:bulb,shadow:false});
      if(i%3===0)batch.put(x+Math.sin(angle)*radius*.65,by+.19*size,z+Math.cos(angle)*radius*.65,
        .205*size,.237*size,.205*size,i%2?red:gold,{geometry:bulb,shadow:false});
    }
  }
  batch.put(x,5.01*size,z,.50*size,.50*size,.5*size,lit,{geometry:topper,yaw:phase,shadow:false});
  batch.put(x,5.01*size,z,.50*size,.50*size,.5*size,lit,{geometry:topper,yaw:phase+Math.PI/2,shadow:false});
  for(let i=0;i<4;i++){
    const a=phase+i*1.46;
    gift(batch,x+Math.cos(a)*1.48*size,z+Math.sin(a)*1.48*size,(.46+i*.11)*size,i);
  }
}

function garland(batch:SceneryBatch,x:number,z:number,width:number,height:number,sag:number,phase:number,xOffset=0){
  let last:[number,number,number]=[x,height,z-width/2];
  const bulbsCount=Math.round(width/.49);
  for(let i=1;i<=bulbsCount;i++){
    const u=i/bulbsCount, y=height-sag*Math.sin(u*Math.PI), depth=z+(u-.5)*width;
    const here:[number,number,number]=[x+xOffset*u,y,depth];
    batch.beam(...last,...here,.043,wire,false);
    batch.put(here[0],y-.089,depth,.113,.177,.113,bulbs[(i+phase)%bulbs.length],{geometry:bulb,shadow:false});
    last=here;
  }
}

export function buildRaceHolidayScenery(root:THREE.Group){
  const batch=new SceneryBatch(), glow=warmPool();
  RACE_HOLIDAY_TREES.forEach(({x,z,size},index)=>decoratedTree(batch,x,z,size,index*1.57,glow));
  for(const [index,stop] of RACE.stops.entries()){
    for(let slot=0;slot<RACE.lanes.length;slot++){
      const point=raceGatePoint(index,slot), height=[3.04,4.52,4.12,4.96][index];
      garland(batch,point.x-.66,point.z,RACE.gate.opening+.82,height,.45,index+slot);
      const near=railPoint(slot,stop.x-14);
      batch.put(near.x,.054,near.z,4.7,4.7,1,glow,{tilt:-Math.PI/2,geometry:poolPlane,shadow:false});
    }
  }

  for(const [index,x] of [RACE.start+3,-151,-56,46,145,RACE.finish-1].entries()){
    for(let slot=0;slot<RACE.lanes.length;slot++){
      const {z}=railPoint(slot,x), height=index===0?4.7:4.15;
      for(const side of [-1,1]){
        batch.put(x,height/2,z+side*3.27,.14,height,.14,post,{geometry:raceCylinder,shadow:false});
        batch.put(x,height,z+side*3.27,.245,.18,.245,gold,{geometry:raceCylinder,shadow:false});
        batch.put(x,height+.15,z+side*3.27,.19,.23,.19,bulbs[0],{geometry:bulb,shadow:false});
      }
      garland(batch,x,z,6.54,height,.57,slot+index);
      if(index===0||index===5)garland(batch,x+.18,z,6.54,height-.15,.83,slot+index+1);
      batch.put(x,.064,z,6.9,6.9,1,glow,{tilt:-Math.PI/2,geometry:poolPlane,shadow:false});
    }
  }
  batch.mount(root);
}
