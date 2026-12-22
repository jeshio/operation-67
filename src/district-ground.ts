import { tunnelSites } from './mine-shape';
import { apronHeight, harbourHeight, millHeight, mineHeight, oilHeight, stationHeight, worksHeight, quarterHeight, drains, puddles } from './district-height';
import { textureCanvas, type TextureContext } from './texture-canvas';
import * as THREE from 'three';
import {DISTRICTS,FIELDS,PAD_RADIUS,lightCount,lightRadius,foundryField,polarField,launchField,type Field,type ArenaId} from './arenas';
import { paintTable, serviceTrack } from './launch-yard';
import { TABLE } from './launch-table';
import { decks, riverDrop } from './crossing-terrain';
import { brokenFields, crossingHeight, deckHalfWidth, river } from './crossing-height';
import type { Obstacle } from './config';

type Ctx=TextureContext;
type Random=()=>number;
const palette=[
  ['#507f9b','#a1d5e0','#4787ac'],['#182b4b','#62799b','#2d435f'],['#ada9ae','#d3d5d2','#727786'],
  ['#4e4353','#85818a','#454555'],['#205580','#bcd9ec','#639ebd'],['#164e6b','#8da4a7','#526776'],
  ['#99bec4','#b0cbd0','#9d825e'],['#352945','#827497','#494363'],['#263d63','#a0b2c8','#394d67'],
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
  if(id===0||id===5||id===4){
    for(let i=0;i<1300;i++){
      const x=rand()*90-45,z=rand()*86-43;
      stripe(c,x,z,.5+rand()*2,.045,i%2?'#8aeaff56':'#082e554d');
    }
    if(id===5)for(const v of field.water){
      wash(c,v.x,v.z,6,'#40bcccbb');
      for(let j=0;j<74;j++){
        const x=v.x+(rand()-.5)*v.w,z=v.z+(rand()-.5)*v.d;
        stripe(c,x,z,.14+rand()*.83,.068,j%4?'#d1ffff6b':'#0b3767a4');
      }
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
  }else if(id===6){
    stripe(c,0,-23,78,5.7,'#518ba3');
    for(let i=0;i<175;i++)stripe(c,rand()*70-35,rand()*5-25.5,rand()*2,.14,'#c5e3e9aa');
  }else{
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

// Two winding logging roads cross on a plank apron. Dashes follow the
// curve itself so the tread marks turn with both sets of ruts.
function loggingRoads(c:Ctx,rand:Random,walls:readonly Obstacle[]){
  for(let i=0;i<190;i++){
    const x=rand()*48-24,z=rand()*36-18;
    wash(c,x,z,1+rand()*3,i%3?'#f2faffb0':'#52706767');
  }
  for(const s of [-1,1]){
    const path=(offset:number,width:number,color:string,dash:number[]=[])=>{
      c.beginPath();c.moveTo(-26,s*10+offset);
      c.bezierCurveTo(-12,s*10+offset,-12,-s*5+offset,0,-s*3+offset);
      c.bezierCurveTo(10,-s*2+offset,11,s*11+offset,26,s*9+offset);
      c.lineWidth=width;c.setLineDash(dash);c.strokeStyle=color;c.stroke();
    };
    path(0,5.6,'#effaff');path(0,4.8,'#a9977f');path(0,4.36,'#c5af91');
    for(const k of [-1,1]){
      path(k*1.13,.62,'#76594d69');
      path(k*1.13,.44,'#67493966',[.17,.16]);
      path(k*2,.18,'#ede5cb88',[1.2,.33,.4,.15]);
    }
    path(0,.32,'#e4d0ac99');
    c.setLineDash([]);
  }
  for(const side of [-1,1]){
    c.save();c.translate(0,side*3.38);
    stripe(c,0,0,6,2.68,'#634a3f');
    for(let i=0;i<16;i++){
      const x=(i-7.5)*.37;
      stripe(c,x,0,.335,2.56,i%3?'#bf8f60':'#d39e6a');
      for(const k of [-1,1]){
        stripe(c,x,k,.077,.084,'#503c34');
        stripe(c,x,k*.73,.34,.29,'#693c322c');
      }
    }
    c.restore();
  }
  for(const o of walls){
    wash(c,o.x,o.z,Math.max(o.w,o.d),o.w>o.d?'#c5884abf':'#28555396');
    for(let j=0;j<38;j++){
      const x=o.x+(rand()-.5)*(o.w+1.72),z=o.z+(rand()-.5)*(o.d+1.43);
      stripe(c,x,z,.09+rand()*.3,.072,o.w>o.d?'#f1c17d':'#41585297');
    }
  }
}

function rollingShop(c:Ctx,rand:Random,field:Field){
  const {halfWidth:w,halfDepth:h}=field;
  const large=field===foundryField;
  // A darker apron makes the chevrons and the two controls legible at a
  // shallow angle. The wide hall has transverse tracks under the real rails.
  stripe(c,0,1.72,large?20:6.2,12.21,'#403e49ad');
  if(large){
    for(const z of [-14,-7,0,10.6,17.4]){
      stripe(c,0,z,58,2.44,'#25233696');
      for(const d of [-1,1])stripe(c,0,z+d*1.27,58,.075,'#dba56299');
    }
  }else{
    for(const side of [-1,1]){
      tracks(c,side*11,0);
      stripe(c,side*15,0,4.78,33,'#46374577');
      for(const d of [-1,1]){
        stripe(c,side*15+d*.77,0,.28,33,'#252e4233');
        for(let j=-15;j<=15;j+=.32)stripe(c,side*15+d*.77,j,.39,.15,'#28273042');
      }
      for(let j=-14;j<15;j+=2.1)stripe(c,side*15,j,.09,1.2,'#ffe4aed6');
    }
  }
  for(const d of [-1,1]){
    const edge=large?9.62:2.93;
    stripe(c,d*edge,1.75,.12,11.8,'#ffe2a0cc');
    for(let i=-3.9;i<7.7;i+=1.27)stripe(c,d*(edge+.12),i,.21,.58,'#e69532c7');
    for(const z of [-5.1,8.58]){
      stripe(c,d*1.65,z,1.85,.54,'#263340');
      for(let j=-2;j<=2;j++){
        c.save();c.translate(d*1.65+j*.35,z);c.rotate(d*.49);
        stripe(c,0,0,.16,.54,'#ffc355');c.restore();
      }
    }
    // Recessed grilles and service hatch covers along the walkways.
    for(let j=-1;j<=1;j++){
      const x=(w-2.38)*d,z=j*(h-4.1);
      stripe(c,x,z,.89,3.32,'#384155');
      for(let n=-7;n<=7;n++)stripe(c,x,z+n*.21,.71,.09,'#84929a');
      for(const k of [-1,1])stripe(c,x+k*.49,z,.06,3.31,'#ffde93');
    }
    for(const k of [-1,1]){
      const x=6.4*d,z=(h-2.55)*k;
      stripe(c,x,z,2.8,2.02,'#5c5960');
      stripe(c,x,z,2.57,1.83,'#737382');
      for(const j of [-1,1])for(const u of [-1,1])circle(c,x+j*1.05,z+u*.68,.09,.07,'#393946');
    }
    wash(c,12*d,-h*d,7,'#ff7e2896');
  }
  for(let i=0;i<76;i++){
    c.save();c.translate((rand()*2-1)*w,(rand()*2-1)*h);c.scale(1,.44);
    wash(c,0,0,.77+rand()*2,i%2?'#34273881':'#b4c2d155');c.restore();
  }
}

function quay(c:Ctx,rand:Random,asphalt:string){
  road(c,0,0,Math.PI*.5,5.1,asphalt);
  for(const d of [-1,1]){
    stripe(c,0,d*1.27,64,.52,'#182d4280');
    stripe(c,0,d*7,64,.12,'#ffe9b0');
    for(let i=-30;i<=30;i+=6){
      stripe(c,i,d*10.47,.11,6.94,'#eaf6ff9a');
      stripe(c,i,d*7.28,.65,.2,'#fff9d2');
      wash(c,i,d*14,3.4,'#ebffffda');
    }
    for(const n of [3.12,3.38]){
      stripe(c,0,d*n,64,.12,'#1d3a4f9e');
      stripe(c,0,d*(n+.08),64,.066,'#efffffab');
    }
  }
  for(let i=0;i<95;i++){
    c.save();c.translate(rand()*64-32,(i%2?1:-1)*(rand()*5+.35));c.scale(1,.22);
    wash(c,0,0,.6+rand()*2,i%4?'#87bfca6c':'#c4eef2a8');c.restore();
  }
  for(const [i,v] of FIELDS[5].water.entries()){
    c.save();c.translate(v.x,v.z);if(v.z<0)c.rotate(Math.PI);
    stripe(c,0,0,5.2,7.17,'#293e4d');
    for(const side of [-1,1]){
      for(let j=0;j<9;j++){
        c.save();c.translate(side*2.3,-2.76+j*.68);c.rotate(side*.5);
        stripe(c,0,0,.53,.34,'#ffbf48');c.restore();
      }
      circle(c,side*3,-3.9,.29,.13,'#536778');
    }
    for(let j=-3;j<=3;j++){
      c.save();c.translate(j*.67,-3.29);c.rotate(.5);
      stripe(c,0,0,.34,.49,'#ffbf48');c.restore();
    }
    c.save();c.translate(0,-5.66);c.scale(.05,.05);c.rotate(Math.PI);
    c.font='bold 32px Arial';c.textAlign='center';c.fillStyle='#f6f1d4d9';c.fillText('0'+(i+1),0,11);c.restore();
    c.restore();
  }
}

// Wind-scoured blue ice, thin fractures under the snow and packed tread
// paths. Shared by the regular station and the two larger arenas.
function iceSheet(c:Ctx,rand:Random,field:Field,asphalt:string){
  const wide=field===polarField,w=field.halfWidth;
  for(let i=0;i<145;i++){
    c.save();c.translate((rand()*2-1)*w,(rand()*2-1)*w);
    c.rotate(-.31+rand()*.23);c.scale(1,.13+rand()*.25);
    wash(c,0,0,1.5+rand()*6,i%3?'#f8ffff94':'#297eaa76');c.restore();
  }
  for(let i=0;i<34;i++){
    let x=(rand()*2-1)*w,z=(rand()*2-1)*w;
    c.beginPath();c.moveTo(x,z);
    for(let j=0;j<6;j++){
      x+=.28+rand()*1.14;z+=rand()-.75;c.lineTo(x,z);
      if(j===3){c.lineTo(x-.21,z+1);c.moveTo(x,z);}
    }
    c.strokeStyle='#3c93b67a';c.lineWidth=.09;c.stroke();
    c.strokeStyle='#f5ffff';c.lineWidth=.04;c.stroke();
  }
  for(const r of (wide?[6,13,lightRadius,27.6]:[6,13,19])){
    circle(c,0,0,r,2.4,asphalt+'9c');
    for(const d of [-1,1]){
      circle(c,0,0,r+d*1.15,.1,'#e8ffffb8');
      c.setLineDash([.18,.16]);circle(c,0,0,r+d*.71,.29,'#22477439');c.setLineDash([]);
    }
    c.setLineDash([.6,.9]);circle(c,0,0,r,.12,'#ffffff');c.setLineDash([]);
  }
  const rays=wide?lightCount:12;
  for(let i=0;i<rays;i++){
    c.save();c.rotate(-i*tau/rays);
    if(wide){
      circle(c,0,lightRadius,2.12,.14,'#3a718e');
      for(const x of [-.27,.27])stripe(c,x,24.2,.095,4.6,'#327f9291');
      for(let j=0;j<3;j++)for(const k of [-1,1]){
        c.save();c.translate(k*.32,16+j*.73);c.rotate(-k*.54);
        stripe(c,0,0,.78,.16,'#ffffffda');c.restore();
      }
    }else stripe(c,0,17,.22,6,'#327f926b');
    c.restore();
  }
  for(const sign of [-1,1]){
    c.save();c.translate(sign*13.6,0);c.scale(1,1.22);
    wash(c,0,0,6.8,'#ffffffbf');c.restore();
  }
}

function mineRoads(c:Ctx,rand:Random,walls:readonly Obstacle[],asphalt:string){
  // Packed snow on the benches, worn ore dust along the haul routes.
  for(const d of [-1,1]){
    wash(c,15.5*d,0,9,'#dedbffcd');
    for(let j=0;j<26;j++)wash(c,d*(10+rand()*11),rand()*32-16,1+rand()*3,'#c7c4f86e');
  }
  for(const r of [8.8,15.4]){
    circle(c,0,0,r,4.2,asphalt+'c2');
    for(const d of [-1,1]){
      circle(c,0,0,r+d*1.96,.09,'#f0c29585');
      c.setLineDash([.18,.21]);circle(c,0,0,r+d*.76,.35,'#26213952');c.setLineDash([]);
    }
    c.setLineDash([.8,1.15]);circle(c,0,0,r,.105,'#ffd394ad');c.setLineDash([]);
  }
  for(let i=0;i<320;i++){
    c.save();c.translate(rand()*44-22,rand()*36-18);c.rotate(rand()-.5);
    stripe(c,0,0,rand()*.64,.04+rand()*.08,i%3?'#d9d3fa4a':'#231f414d');c.restore();
  }
  // East-west rails link the two actual tunnel approaches.
  const z=tunnelSites[0].z;
  stripe(c,0,z,45,2.64,'#32283fab');
  for(let x=-22;x<22;x+=.71){
    stripe(c,x,z,.29,2.17,'#312138');
    stripe(c,x,z,.21,2.1,'#8c6558');
    for(const s of [-1,1])stripe(c,x,z+s*.91,.1,.11,'#2d2942');
  }
  for(const s of [-1,1]){
    stripe(c,0,z+.7*s,45,.21,'#242239');
    stripe(c,0,z+.7*s,45,.11,'#c6b8cc');
    for(const x of [13,18])wash(c,s*x,z,3.4,'#ffaf4a4a');
    for(let i=0;i<7;i++)stripe(c,s*20.65,z+(i-3)*.52,.36,.24,'#ffcb78');
  }
  for(const {x,z,w,d} of walls){
    wash(c,x,z,Math.max(w,d)+1.13,'#c87affaa');
    for(let i=0;i<18;i++){
      const a=rand()*tau,t=.58+rand()*.25;
      c.save();c.translate(x+w*t*Math.sin(a),z+d*t*Math.cos(a));c.rotate(a);
      stripe(c,0,0,.09+rand()*.19,.08+rand()*.18,i%4?'#3d305970':'#dfabffbc');c.restore();
    }
  }
}

function runway(c:Ctx,rand:Random){
  for(const side of [-1,1]){
    // Recessed drains and inset approach lights follow the centreline.
    const x=side*3.95;
    stripe(c,x,0,.42,38,'#768499');
    stripe(c,x,0,.29,38,'#34445c');
    for(let j=-75;j<=75;j++)stripe(c,x,j/4,.31,.08,'#9eacbb');
    for(let j=-5;j<=5;j++){
      stripe(c,x*.78,j*3.4,.32,.74,'#1f3046');
      stripe(c,x*.78,j*3.4,.17,.47,'#94ebff');
      wash(c,x*.78,j*3.4,.83,'#76dfff75');
    }
    // Ploughed strips and double tyre tracks on the outer service ramps.
    stripe(c,side*23,0,8,27,'#657fa131');
    for(const edge of [19,26.55]){
      stripe(c,side*edge,0,.11,25,'#fff6cbb0');
      for(let i=0;i<110;i++)stripe(c,side*(edge+rand()*1.6-.8),rand()*25-12.5,.04+rand()*.25,.45+rand()*2,'#ebfaff45');
    }
    for(let i=-45;i<46;i++){
      for(const d of [-1,1])stripe(c,side*(23.65+d*.8+Math.sin(i*.06)*.7),i*.27,.44,.19,'#34486836');
    }
    for(let j=0;j<24;j++){
      const z=rand()*37-18.5;
      wash(c,side*(4+rand()*1.1),z,1+rand()*2,'#edfafe77');
      stripe(c,side*(3-rand()*.48),z,.07+rand()*.28,rand()*2,'#a9bdce54');
    }
    for(let j=0;j<9;j++){
      const z=side*(6.6+j*.37);
      stripe(c,side*2.43,z,.75,.14,'#ffbb617d');
    }
  }
  circle(c,0,0,4.66,.33,'#42597d80');
  c.setLineDash([.85,.32]);circle(c,0,0,4.66,.11,'#fff6d7bf');c.setLineDash([]);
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
      rollingShop(c,rand,field);
    }else if(id===5){
      quay(c,rand,asphalt);
    }else{
      road(c,0,0,0,7,asphalt);
      serviceTrack(c,-h+3,6);
      runway(c,rand);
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
    iceSheet(c,rand,field,asphalt);
  }else if(id===6){
    loggingRoads(c,rand,walls);
  }else{
    mineRoads(c,rand,walls,asphalt);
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
export function millFloor(){return reliefFloor(6,millHeight);}
let mill:THREE.PlaneGeometry|undefined;
export function harbourFloor(){return reliefFloor(5,harbourHeight);}
let harbour:THREE.PlaneGeometry|undefined;
export function worksFloor(){return reliefFloor(3,worksHeight);}
let works:THREE.PlaneGeometry|undefined;
export function stationFloor(){return reliefFloor(4,stationHeight);}
let station:THREE.PlaneGeometry|undefined;
export function mineFloor(){return reliefFloor(7,mineHeight);}
let mine:THREE.PlaneGeometry|undefined;
export function apronFloor(){return reliefFloor(8,apronHeight);}
let apron:THREE.PlaneGeometry|undefined;
function reliefFloor(id:ArenaId,height:(x:number,z:number)=>number){
  const {halfWidth:w,halfDepth:h}=FIELDS[id];
  const floor=new THREE.PlaneGeometry(2*w,2*h,Math.ceil(4*w),id===0?2*h:Math.ceil(4*h));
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
    id===1&&!outer?(quarter??=quarterFloor()):id===2&&!outer?(oil??=oilFloor()):
    id===3&&field!==foundryField&&!outer?(works??=worksFloor()):
    id===4&&field!==polarField&&!outer?(station??=stationFloor()):
    id===8&&field!==launchField&&!outer?(apron??=apronFloor()):
    id===7&&!outer?(mine??=mineFloor()):
    id===5&&!outer?(harbour??=harbourFloor()):id===6&&!outer?(mill??=millFloor()):plane;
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
