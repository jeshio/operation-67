import { oilHeight, quarterHeight, drains, puddles } from './district-height';
import { textureCanvas, type TextureContext } from './texture-canvas';
import * as THREE from 'three';
import {DISTRICTS,FIELDS,PAD_RADIUS,lightCount,lightRadius,polarField,launchField,type ArenaId} from './arenas';
import { paintTable, serviceTrack } from './launch-yard';
import { TABLE } from './launch-table';
import { decks, riverDrop } from './crossing-terrain';
import { brokenFields, crossingHeight, deckHalfWidth, river } from './crossing-height';
import type { Obstacle } from './config';

type Ctx=TextureContext;
type Random=()=>number;
const palette=[
  ['#507f9b','#a1d5e0','#4787ac'],['#182b4b','#62799b','#2d435f'],['#ada9ae','#d3d5d2','#727786'],
  ['#543e42','#ae8271','#5b5055'],['#75b9cf','#dff7fc','#8ac6d5'],['#164e6b','#8da4a7','#526776'],
  ['#365c59','#c1ccac','#9d825e'],['#382e46','#8c7698','#574b66'],['#263d63','#a0b2c8','#394d67'],
];
const tau=Math.PI*2;
function wash(c:Ctx,x:number,z:number,r:number,color:string){
  const g=c.createRadialGradient(x,z,0,x,z,r);
  g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');
  c.fillStyle=g;c.fillRect(x-r,z-r,2*r,2*r);
}
function stripe(c:Ctx,x:number,z:number,w:number,h:number,color:string){
  c.fillStyle=color;c.fillRect(x-w/2,z-h/2,w,h);
}
function circle(c:Ctx,x:number,z:number,r:number,w:number,color:string){
  c.beginPath();c.arc(x,z,r,0,tau);c.lineWidth=w;c.strokeStyle=color;c.stroke();
}
function road(c:Ctx,x:number,z:number,angle:number,w:number,color:string){
  c.save();c.translate(x,z);c.rotate(angle);
  stripe(c,0,0,w+.65,90,'#dae9e3aa');
  stripe(c,0,0,w,90,color);
  for(const s of [-1,1]){
    stripe(c,s*(w/2-.16),0,.085,90,'#f8eabd99');
    for(let i=-35;i<35;i+=.3)stripe(c,s*.83,i,.34,.185,'#101f361f');
  }
  for(let i=-34;i<35;i+=2.6)stripe(c,0,i,.09,1.3,'#fff6ced9');
  c.restore();
}
function tracks(c:Ctx,x:number,angle:number){
  c.save();c.translate(x,0);c.rotate(angle);
  stripe(c,0,0,2.4,90,'#342b4185');
  for(let i=-34;i<=34;i+=.69)stripe(c,0,i,2,.22,'#674b41');
  for(const s of [-1,1])stripe(c,s*.68,0,.14,90,'#b1aaae');
  c.restore();
}
function scatter(c:Ctx,rand:Random,w:number,h:number,n:number){
  for(let i=0;i<n;i++){
    const x=(rand()-.5)*w,z=(rand()-.5)*h;
    stripe(c,x,z,.025+rand()*.16,.04+rand()*.045,i%3?'#ffffff52':'#17263c42');
  }
}
function outside(c:Ctx,id:ArenaId,rand:Random,field=FIELDS[id]){
  const {halfWidth:w,halfDepth:h}=field;
  c.fillStyle=palette[id][0];c.fillRect(-75,-75,150,150);
  for(let i=0;i<230;i++)wash(c,rand()*108-54,rand()*108-54,3+rand()*9,i%2?'#ffffff29':'#081f435b');
  if(id===0||id===5){
    for(let i=0;i<1300;i++){
      const x=rand()*90-45,z=rand()*86-43;
      stripe(c,x,z,.5+rand()*2,.045,i%2?'#8aeaff56':'#082e554d');
    }
    if(id===0){
      for(const d of [-1,1]){
        stripe(c,d*32+river.x,0,54,104,'#ccedf5dd');
        stripe(c,d*6+river.x,0,1.3,104,'#8bd4e4cc');
      }
      const x=river.x-river.w/2;
      const current=c.createLinearGradient(x,0,x+river.w,0);
      for(const [stop,color] of [[0,'#15344e'],[.18,'#24668c'],[.49,'#379ab5'],[.82,'#256182'],[1,'#10374e']] as const)
        current.addColorStop(stop,color);
      c.fillStyle=current;c.fillRect(x,-h,river.w,h*2);
      for(const [i,{z,halfDepth}] of decks.entries())if(field!==brokenFields[i])stripe(c,river.x,z,river.w,halfDepth*2+1.1,'#0d264e96');
    }
  }else if(id===8){
    for(const d of [-1,1]){
      c.save();c.translate(d*(w+5),0);c.scale(1,1.65);
      road(c,0,0,0,5,palette[id][2]);c.restore();
      c.save();c.translate(0,d*(h+6));c.scale(1.65,1);
      road(c,0,0,Math.PI/2,5,palette[id][2]);c.restore();
    }
    if(field!==launchField){
      // The launch apron continues past the far edge of the approach.
      c.save();c.translate(0,TABLE.approach);
      circle(c,0,0,10,19,'#536885');
      circle(c,0,0,19.4,.28,'#b4ccde');
      circle(c,0,0,15.9,.2,'#acc6dc');
      c.setLineDash([.68,.74]);circle(c,0,0,12.6,.72,'#e9a748');c.setLineDash([]);
      c.restore();
    }
    serviceTrack(c,0,144);
  }else if(id===7){
    for(let r=40;r>=21;r-=2.2)circle(c,0,0,r,1.65,r%4<2?'#534466':'#655874');
  }else if(id!==6&&id!==4){
    for(const d of [-1,1]){
      road(c,d*(w+(id===1?3.8:id===2?7:5)),0,0,5,palette[id][2]);
      road(c,0,d*(h+(id===1?4:6)),Math.PI/2,5,palette[id][2]);
    }
  }
  scatter(c,rand,100,100,3800);
}
export function districtPath(id:ArenaId,field=FIELDS[id]){
  const path=new Path2D();
  field.outline.forEach(([x,z],i)=>i?path.lineTo(x,z):path.moveTo(x,z));
  path.closePath();
  for(const b of field.water)path.rect(b.x-b.w/2,b.z-b.d/2,b.w,b.d);
  return path;
}
function crossingSnow(c:Ctx,rand:Random,w:number,h:number,walls:readonly Obstacle[]){
  c.save();
  // Thin scoured patches break up the undisturbed snow on the two banks.
  for(const [x,z,r] of [[-21,6,4.7],[-15,-4,3.1],[1,-6,3.2],[5,10,4.2],[13,-3,5.5],[22,9,5.4]]){
    c.save();c.translate(x,z);c.rotate(x*.7);c.scale(1,.63);
    wash(c,0,0,r,'#308cb8a6');
    for(let j=0;j<12;j++){
      const u=Math.sin(j*7)*r*.6,v=Math.cos(j*4)*r*.57;
      stripe(c,u,v,.4+.6*Math.abs(u),.05,'#eefaff96');
    }
    c.restore();
  }
  for(const wall of walls)wash(c,wall.x,wall.z,Math.max(wall.w,wall.d)*.92,'#244d75af');
  for(let i=0;i<54;i++){
    const x=(rand()*2-1)*w,z=(rand()*2-1)*h;
    c.save();c.translate(x,z);c.rotate(i*2.4);
    c.scale(1,.45);
    wash(c,0,0,2+i%4,i%3?'#ffffff54':'#4584a65e');
    c.restore();
    if(i%2)continue;
    c.save();c.translate(x,z);c.rotate(i*1.1);
    c.beginPath();c.moveTo(0,0);c.lineTo(1.6,.7);c.lineTo(1.25,1.1);c.lineTo(3,2);
    c.moveTo(1.25,1.1);c.lineTo(.8,1.8);
    c.lineWidth=.12;c.strokeStyle='#27618fa8';c.stroke();c.lineWidth=.045;c.strokeStyle='#faffff';c.stroke();
    c.restore();
  }
  // Compacted snow at the entrances. Treads fade into the open yard.
  for(const {z,halfDepth} of decks)for(const side of [-1,1]){
    c.save();
    // The southern bridge meets the corner of the western ice block.
    c.translate(river.x+side*deckHalfWidth,z+(side<0&&z>0?1.25:0));c.scale(side,1);
    const length=side<0?6:10,curve=z<0?-2.2:z===0?side*1.6:3;
    const fade=c.createLinearGradient(0,0,length,0);
    fade.addColorStop(0,'#255b80a8');fade.addColorStop(.6,'#3671916b');fade.addColorStop(1,'#49859900');
    c.strokeStyle=fade;
    for(const offset of [0,-.77,.77]){
      c.beginPath();c.moveTo(0,offset);c.quadraticCurveTo(length*.56,offset,length,curve+offset);
      c.globalAlpha=.22;c.lineWidth=offset ? .46 : 2.5;c.stroke();
      if(!offset)continue;
      c.globalAlpha=.62;c.setLineDash([.15,.14]);c.lineWidth=.38;c.stroke();c.setLineDash([]);
    }
    c.restore();
    for(const s of [-1,1])wash(c,river.x+side*deckHalfWidth,z+s*halfDepth,1.4,'#4b88ac99');
  }
  for(const {z,halfDepth} of decks){
    const d=halfDepth*2;
    stripe(c,river.x,z,deckHalfWidth*2,d,'#304d61');
    for(let i=-9;i<=9;i++){
      const x=river.x+i*.5;
      stripe(c,x,z,.46,d-.4,i%2?'#ad7952':'#c79560');
      stripe(c,x-.14,z,.045,d-.55,'#ffe0a970');
      for(const s of [-1,1])stripe(c,x,z+s*(halfDepth-.45),.1,.12,'#523e3d');
    }
    for(const s of [-1,1]){
      stripe(c,river.x,z+s*(halfDepth-.65),9.5,.15,'#654738');
      stripe(c,river.x,z+s*.77,9.5,.46,'#53373140');
      stripe(c,river.x+s*(deckHalfWidth-.18),z,.3,d-.16,'#425464');
      stripe(c,river.x+s*(deckHalfWidth-.15),z,.055,d-.2,'#a7c4cf');
    }
  }
  c.restore();
}

function quarterStreets(c:Ctx,rand:Random,asphalt:string,dark:boolean){
  // Paving slabs, kerbs and stop lines. Keep the pad decals on top.
  for(let i=-21;i<=21;i++)stripe(c,i,0,.034,32,'#253e624c');
  for(let j=-16;j<=16;j++)stripe(c,0,j,42,.034,'#253e624c');
  for(const x of [-9.7,0,9.7]){
    road(c,x,0,0,5,asphalt);
    for(const side of [-1,1]){
      for(let j=-15;j<16;j++)stripe(c,x+side*2.64,j,.26,.062,'#26375061');
      stripe(c,x+side*1.18,side*4.36,2.22,.13,'#fff1c4ba');
    }
  }
  road(c,0,0,Math.PI/2,6,asphalt);
  for(const x of [-9.7,0,9.7])for(const s of [-1,1]){
    stripe(c,x,3.13*s,4.9,.54,asphalt);
    for(let j=-2;j<=2;j+=.55)stripe(c,x+j,s*3.65,.29,.86,'#e1f4ffbe');
    for(let j=-2.2;j<=2.3;j+=.55)stripe(c,x+s*3.15,j,.88,.29,'#e1f4ffbe');
  }
  if(!dark)for(const x of [-16,-5,5,16])wash(c,x,0,4.8,x<0?'#64eeff76':'#ffb13585');
  for(const {x,z,rx,rz} of puddles){
    c.save();c.translate(x,z);c.scale(rx,rz);
    c.beginPath();
    for(let j=0;j<42;j++){
      const a=j*tau/42,r=.9+rand()*.18;
      c.lineTo(Math.cos(a)*r,Math.sin(a)*r);
    }
    c.closePath();c.clip();
    stripe(c,0,0,2.2,2.2,'#132849b5');
    wash(c,.06,-.32,1.39,dark?'#6a8ba588':x<0?'#65cfffaa':'#fc8ba7aa');
    for(let j=0;j<23;j++)stripe(c,rand()*1.46-.73,rand()*2-1,.09+rand()*.45,.025+rand()*.05,j%4?'#e7efff45':'#1d244388');
    c.restore();
  }
  for(const {x,z} of drains){
    circle(c,x,z,.31,.16,'#8796ab');
    stripe(c,x,z,.45,.45,'#12233b');
    for(let i=-2;i<=2;i++)stripe(c,x,z+.09*i,.5,.05,'#65788d');
  }
}

// Service roads, buried heating mains and the concrete loading apron.
// Keep the darkest markings at the sides, clear of the fire lanes.
function oilYard(c:Ctx,rand:Random,asphalt:string,walls:readonly Obstacle[]){
  for(const side of [-1,1]){
    road(c,side*14,0,0,4.4,asphalt+'b5');
    c.save();c.scale(side,side);
    for(let i=0;i<80;i++){
      const x=8+rand()*14,z=rand()*34-17;
      wash(c,x,z,.6+rand()*2.4,i%2?'#e8f3ffba':'#84726366');
    }
    c.restore();
  }
  road(c,0,0,0,5.4,asphalt+'cc');
  road(c,0,0,Math.PI/2,5,asphalt+'cb');
  stripe(c,0,0,9.6,10.8,'#adb0ab');
  for(let k=-1;k<=1;k++){
    for(const side of [-1,1]){
      stripe(c,side*1.6,k*1.8,.055,10.8/3,'#65707766');
      stripe(c,k*3.2,side*1.8,3.2,.05,'#65707766');
      stripe(c,side*4.62,k*3.6,.13,3.4,'#fff2c1');
    }
  }
  for(const side of [-1,1]){
    c.save();c.scale(side,side);
    for(const x of [0,14])for(const k of [-1,1]){
      stripe(c,x+k*.83,0,.43,36,'#473b3b23');
      for(let j=-18;j<18;j+=.29)stripe(c,x+k*.83,j,.38,.14,'#342b371f');
    }
    stripe(c,3.86,5.15,1.62,.21,'#ffd079');
    for(let i=0;i<6;i++)stripe(c,3.13+i*.29,4.84,.13,.24,'#fff9d5');
    // A pair of insulated pipes visible through slits in flush steel plates.
    stripe(c,10,11.6,1.44,13,'#384453');
    for(const k of [-1,1]){
      stripe(c,10+k*.28,11.6,.38,13,'#bb6338');
      stripe(c,9.94+k*.28,11.6,.095,13,'#ffd091');
      stripe(c,10+k*.65,11.6,.08,13,'#f8c974');
    }
    for(let j=5.1;j<18;j+=.27)stripe(c,10,j,1.24,.14,'#737982');
    for(let j=5.1;j<18;j+=1.89)stripe(c,10,j,1.44,.15,'#404853');
    for(let j=0;j<7;j++){
      const x=rand()*5+16.7,z=rand()*21-10;
      wash(c,x,z,1+rand(),'#574439b3');
      for(let i=0;i<9;i++){
        c.fillStyle=i%3?'#384250ad':'#656380ad';
        c.beginPath();c.ellipse(x+rand()-.5,z+rand()-.5,.2+rand()*.71,.12+rand()*.21,-.25,0,tau);c.fill();
      }
      stripe(c,x-.13,z,.57,.06,'#aacae5');
    }
    c.restore();
  }
  for(const o of walls){
    wash(c,o.x,o.z,Math.max(o.w,o.d)*.91,'#503523b0');
    for(const side of [-1,1]){
      stripe(c,o.x,o.z+side*(o.d/2+.18),o.w+.5,.12,'#ffcd72');
      stripe(c,o.x+side*(o.w/2+.18),o.z,.12,o.d+.5,'#ffcd72');
    }
  }
}

function yard(c:Ctx,id:ArenaId,rand:Random,dark:boolean,walls:readonly Obstacle[],field=FIELDS[id]){
  const {halfWidth:w,halfDepth:h}=field,path=districtPath(id,field);
  c.clip(path,'evenodd');
  const [,ground,asphalt]=palette[id];
  c.fillStyle=ground;c.fillRect(-w,-h,2*w,2*h);
  for(let i=0;i<90;i++)wash(c,(rand()*2-1)*w,(rand()*2-1)*h,2+rand()*5,i%2?'#ffffff42':'#1534492c');
  if(id===0){
    crossingSnow(c,rand,w,h,walls);
  }else if(id===1){
    quarterStreets(c,rand,asphalt,dark);
  }else if(id===2){
    oilYard(c,rand,asphalt,walls);
  }else if(field===launchField){
    paintTable(c,w,h);
  }else if(id===3||id===5||id===8){
    for(let x=-w;x<=w;x+=4)stripe(c,x,0,.058,52,'#17243c66');
    for(let z=-h;z<=h;z+=4)stripe(c,0,z,68,.058,'#17243c66');
    if(id===3){
      tracks(c,-11,0);tracks(c,11,0);
      for(const d of [-1,1])for(let z=-14;z<15;z+=1.2){
        c.save();c.translate(d*2,z);c.rotate(.55);
        stripe(c,0,0,.44,1,'#ffb146cc');c.restore();
      }
    }else if(id===5){
      road(c,0,0,Math.PI*.5,5.1,asphalt);
      for(const d of [-1,1]){
        stripe(c,0,d*7,64,.16,'#ffe9b0');
        for(let i=-30;i<=30;i+=3)stripe(c,i,d*11,.09,8,'#eaf6ff92');
      }
    }else{
      road(c,0,0,0,7,asphalt);
      serviceTrack(c,-h+3,6);
      for(const d of [-1,1]){
        const x=d*15;
        circle(c,x,0,7,1.5,'#527296a6');circle(c,x,0,6.6,.15,'#fff3ca');
        for(let n=0;n<12;n++){
          c.save();c.translate(x,0);c.rotate(n*tau/12);stripe(c,0,6.6,.32,1,'#fff5cd');c.restore();
        }
        stripe(c,x,0,6,.45,'#f5f3cd');stripe(c,x,0,.45,6,'#f5f3cd');
        for(let i=-2;i<=2;i++)stripe(c,i*1.1,15.8*d,.7,2.6,'#e9edef');
      }
    }
  }else if(id===4){
    for(const r of (field===polarField?[6,13,lightRadius,27.6]:[6,13,19])){
      circle(c,0,0,r,2.4,asphalt+'ac');circle(c,0,0,r+.96,.13,'#5e93a3');
      c.setLineDash([.6,.9]);circle(c,0,0,r,.12,'#ffffff');c.setLineDash([]);
    }
    const rays=field===polarField?lightCount:12;
    for(let i=0;i<rays;i++){
      c.save();c.rotate(i*tau/rays);stripe(c,0,17,.22,6,'#327f926b');
      if(field===polarField){
        circle(c,0,lightRadius,2.12,.14,'#b17a30');
        for(const x of [-.27,.27])stripe(c,x,24.2,.095,4.6,'#327f9291');
      }
      c.restore();
    }
  }else if(id===6){
    for(const d of [-1,1]){
      c.beginPath();c.moveTo(-26,12*d);c.bezierCurveTo(-11,10*d,-9,-8*d,3,-4*d);
      c.bezierCurveTo(10,0,11,12*d,26,9*d);
      for(const [width,col] of [[5,'#e6d9bb'],[4,asphalt+'c8'],[2.2,'#d8bd9a']] as const){
        c.lineWidth=width;c.strokeStyle=col;c.stroke();
      }
    }
    for(let i=0;i<90;i++)wash(c,rand()*48-24,rand()*36-18,rand()*2.2,'#50654388');
  }else{
    for(const r of [8.8,15.4]){
      circle(c,0,0,r,4.2,asphalt);circle(c,0,0,r+1.85,.13,'#e4ad55');
      c.setLineDash([.75,.9]);circle(c,0,0,r,.09,'#f6c190');c.setLineDash([]);
    }
    tracks(c,0,1.16);
  }
  scatter(c,rand,2*w,2*h,6000);
  for(const b of walls){
    stripe(c,b.x,b.z,b.w+.4,b.d+.4,'#10234044');
    if(!dark&&id===1)for(const side of [-1,1]){
      const neon=b.id%2?'#69dbff':'#ff839c';
      wash(c,b.x,b.z+side*b.d/2,2.7,neon+'91');
      wash(c,b.x+side*b.w/2,b.z,2.3,neon+'68');
    }
    if(!dark&&(id===3||id===8))wash(c,b.x,b.z,4,id===3?'#ff8b38a6':'#9aeaff8c');
  }
  c.strokeStyle='#1f3949';c.lineWidth=.52;c.stroke(path);
  c.setLineDash([1,.65]);c.lineWidth=.28;c.strokeStyle=id===0||id===4?'#318599':'#ffdc84';c.stroke(path);c.setLineDash([]);
  const pad=DISTRICTS[id];
  for(const n of [-1,1]){
    c.save();c.translate(n*pad.x,n*pad.z);
    const r=PAD_RADIUS;
    c.beginPath();c.arc(0,0,r,0,tau);c.fillStyle=pad.color+'78';c.fill();
    circle(c,0,0,r,.16,pad.color);c.setLineDash([.38,.22]);circle(c,0,0,r-.23,.08,'#fff9dc');c.setLineDash([]);
    stripe(c,0,0,4,.93,pad.color);
    c.fillStyle='#fff';c.textAlign='center';c.textBaseline='middle';
    c.font='bold 14px Arial';c.scale(.05,.05);c.fillText(pad.mark,0,1,73);c.restore();
  }
}

const plane=new THREE.PlaneGeometry(1,1);
export function crossingFloor(){return reliefFloor(0,crossingHeight);}
export function quarterFloor(){return reliefFloor(1,quarterHeight);}
export function oilFloor(){return reliefFloor(2,oilHeight);}
let oil:THREE.PlaneGeometry|undefined;
function reliefFloor(id:0|1|2,height:(x:number,z:number)=>number){
  const {halfWidth:w,halfDepth:h}=FIELDS[id];
  const floor=new THREE.PlaneGeometry(2*w,2*h,4*w,id===0?2*h:4*h);
  const p=floor.attributes.position;
  // Local +Z points up after the floor is rotated into the world.
  for(let i=0;i<p.count;i++)p.setZ(i,height(p.getX(i),-p.getY(i)));
  floor.computeVertexNormals();
  return floor;
}
let quarter:THREE.PlaneGeometry|undefined;
let crossing:THREE.PlaneGeometry|undefined;
// Lower only the water between the ice shelves. The banks, outer scenery
// and the separate playable surface keep their original world coordinates.
function riverBed(){
  const left=river.x-river.w/2,right=river.x+river.w/2,h=FIELDS[0].halfDepth;
  const xs=[-72,left,left+.4,right-.4,right,72],zs=[-72,-h-1,-h,h,h+1,72];
  const bed=new THREE.PlaneGeometry(144,144,xs.length-1,zs.length-1);
  zs.forEach((z,j)=>xs.forEach((x,i)=>{
    const n=j*xs.length+i;
    bed.attributes.position.setXYZ(n,x,-z,x>left&&x<right&&Math.abs(z)<=h?-riverDrop:0);
    bed.attributes.uv.setXY(n,.5+x/144,.5-z/144);
  }));
  bed.computeVertexNormals();
  return bed;
}
const bed=riverBed();
export function ground(id:ArenaId,outer:boolean,dark:boolean,rand:Random,walls:readonly Obstacle[],field=FIELDS[id]){
  const w=outer?144:field.halfWidth*2,h=outer?144:field.halfDepth*2;
  const canvas=textureCanvas();
  canvas.width=outer?768:field===launchField?2048:1024;canvas.height=Math.round(canvas.width*h/w);
  const c=canvas.getContext('2d')!;
  c.translate(canvas.width/2,canvas.height/2);c.scale(canvas.width/w,canvas.height/h);
  if(outer)outside(c,id,rand,field);else yard(c,id,rand,dark,walls,field);
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
  const surface=id===0?(outer?bed:(crossing??=crossingFloor())):
    id===1&&!outer?(quarter??=quarterFloor()):id===2&&!outer?(oil??=oilFloor()):plane;
  const mesh=new THREE.Mesh(surface,new THREE.MeshStandardMaterial({map,roughness:.92,alphaTest:outer?0:.5}));
  // The wide reveal of the launch tower can see past the scenery texture.
  // Extend only its perimeter texels, keeping the rails at world scale.
  const extent=outer&&id===8?2:1;
  if(extent>1){
    map.repeat.set(extent,extent);
    map.offset.setScalar((1-extent)/2);
  }
  if(mesh.geometry===plane)mesh.scale.set(w*extent,h*extent,1);
  mesh.rotation.x=-Math.PI/2;mesh.position.y=outer?-.89:-.015;mesh.receiveShadow=true;
  return mesh;
}
