import { textureCanvas, type TextureContext } from './texture-canvas';
import * as THREE from 'three';
import {DISTRICTS,FIELDS,PAD_RADIUS,lightCount,lightRadius,polarField,launchField,type ArenaId} from './arenas';
import { paintTable, serviceTrack } from './launch-yard';
import { TABLE } from './launch-table';
import type { Obstacle } from './config';

type Ctx=TextureContext;
type Random=()=>number;
const palette=[
  ['#507f9b','#a1d5e0','#4787ac'],['#182b4b','#62799b','#2d435f'],['#90806d','#d5c2a8','#8e7c66'],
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
function road(c:Ctx,x:number,z:number,angle:number,w:number,color:string,crossings=false){
  c.save();c.translate(x,z);c.rotate(angle);
  stripe(c,0,0,w+.65,90,'#dae9e3aa');
  stripe(c,0,0,w,90,color);
  for(const s of [-1,1]){
    stripe(c,s*(w/2-.16),0,.085,90,'#f8eabd99');
    for(let i=-35;i<35;i+=.3)stripe(c,s*.83,i,.34,.185,'#101f361f');
  }
  for(let i=-34;i<35;i+=2.6)stripe(c,0,i,.09,1.3,'#fff6ced9');
  if(crossings)for(const d of [-11.5,-3.8,3.8,11.5])for(let i=-2.2;i<=2.3;i+=.55)stripe(c,i,d,.32,1,'#e1f4ffff');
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
    if(id===0)for(const d of [-1,1]){
      stripe(c,d*32-6,0,54,104,'#ccedf5dd');
      stripe(c,d*6-6,0,1.3,104,'#8bd4e4cc');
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
      road(c,d*(w+5),0,0,5,palette[id][2]);
      road(c,0,d*(h+6),Math.PI/2,5,palette[id][2]);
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
function yard(c:Ctx,id:ArenaId,rand:Random,dark:boolean,walls:readonly Obstacle[],field=FIELDS[id]){
  const {halfWidth:w,halfDepth:h}=field,path=districtPath(id,field);
  c.clip(path,'evenodd');
  const [,ground,asphalt]=palette[id];
  c.fillStyle=ground;c.fillRect(-w,-h,2*w,2*h);
  for(let i=0;i<90;i++)wash(c,(rand()*2-1)*w,(rand()*2-1)*h,2+rand()*5,i%2?'#ffffff42':'#1534492c');
  if(id===0){
    for(let i=0;i<54;i++){
      const x=(rand()*2-1)*w,z=(rand()*2-1)*h;
      c.beginPath();c.moveTo(x,z);c.lineTo(x+1.6,z+.7);c.lineTo(x+1.25,z+1.1);c.lineTo(x+3,z+2);
      c.lineWidth=.11;c.strokeStyle='#508aab8a';c.stroke();c.lineWidth=.045;c.strokeStyle='#faffff';c.stroke();
    }
    for(const [z,d] of [[-10,6],[0,6],[8,6]]){
      stripe(c,-6,z,9.7,d,'#304d61');
      for(let x=-10.55;x< -1.2;x+=.5)stripe(c,x,z,.44,d-.4,x%1<-.5?'#b98a5c':'#d6a86f');
      for(const s of [-1,1])stripe(c,-6,z+s*2.35,9.7,.15,'#654738');
    }
  }else if(id===1){
    for(const x of [-9.7,0,9.7])road(c,x,0,0,5,asphalt);
    road(c,0,0,Math.PI/2,6,asphalt,true);
    for(const x of [-9.7,0,9.7])for(const z of [-3.35,3.35])
      for(let j=-2;j<=2;j+=.55)stripe(c,x+j,z,.29,1,'#e1f4ffbe');
    if(!dark)for(const x of [-16,-5,5,16])wash(c,x,0,5,x<0?'#64eeff88':'#ffb13599');
  }else if(id===2){
    road(c,0,1,-.28,5,asphalt+'9d');road(c,0,0,Math.PI*.5,4,asphalt+'a6');
    for(const d of [-1,1]){
      for(let k=0;k<4;k++)circle(c,15*d,9*d,3+k*.64,.22,'#86644364');
      stripe(c,12*d,0,.2,36,'#d78945');
    }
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
    if(!dark&&(id===1||id===3||id===8))wash(c,b.x,b.z,4,id===3?'#ff8b38a6':'#9aeaff8c');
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
export function ground(id:ArenaId,outer:boolean,dark:boolean,rand:Random,walls:readonly Obstacle[],field=FIELDS[id]){
  const w=outer?144:field.halfWidth*2,h=outer?144:field.halfDepth*2;
  const canvas=textureCanvas();
  canvas.width=outer?768:field===launchField?2048:1024;canvas.height=Math.round(canvas.width*h/w);
  const c=canvas.getContext('2d')!;
  c.translate(canvas.width/2,canvas.height/2);c.scale(canvas.width/w,canvas.height/h);
  if(outer)outside(c,id,rand,field);else yard(c,id,rand,dark,walls,field);
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
  const mesh=new THREE.Mesh(plane,new THREE.MeshStandardMaterial({map,roughness:.92,alphaTest:outer?0:.5}));
  // The wide reveal of the launch tower can see past the scenery texture.
  // Extend only its perimeter texels, keeping the rails at world scale.
  const extent=outer&&id===8?2:1;
  if(extent>1){
    map.repeat.set(extent,extent);
    map.offset.setScalar((1-extent)/2);
  }
  mesh.scale.set(w*extent,h*extent,1);mesh.rotation.x=-Math.PI/2;mesh.position.y=outer?-.89:-.015;mesh.receiveShadow=true;
  return mesh;
}
