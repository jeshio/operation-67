import * as THREE from 'three';
import type { Yard } from './intercept';
import { RACE, RACE_ROUTES, raceStart, railYaw, raceSwitch, railPoint } from './race';
import { RACE_COVER, routeStructures, RACE_DISTRICT_BOUNDS } from './race-map';

export const raceBox = new THREE.BoxGeometry(1,1,1);
export const raceCylinder = new THREE.CylinderGeometry(1,1,1,12);
const cone = new THREE.ConeGeometry(1,1,7);
const rock = new THREE.IcosahedronGeometry(1,0);
export const racePaint = (color:number, metalness=0,roughness=.82) => new THREE.MeshStandardMaterial({color,metalness,roughness});
const snow = racePaint(0xe5ecf2), shade = racePaint(0xa6bac4), timber = racePaint(0x815b3c);
const gable = racePaint(0x435769), pine = racePaint(0x284741), needles = racePaint(0x3c5a51), bark = racePaint(0x604837);
const steel = racePaint(0x33444d,.48,.66), bright = racePaint(0x8c9faa,.6,.54), rust = racePaint(0x8e564a,.26);
const blue = racePaint(0x334f66), navy = racePaint(0x243b4d), silver = racePaint(0x677e8f,.3);
const amber = racePaint(0xdb9239,.26), oxide = racePaint(0x75514e), maroon = racePaint(0x7d3935);
const stone = racePaint(0x5d7788), paleStone = racePaint(0x7796a6), deck = racePaint(0x4c6979), asphalt = racePaint(0x414b51);
const glass = new THREE.MeshStandardMaterial({color:0xb8deee,emissive:0x5494b0,emissiveIntensity:.39,roughness:.65});
const warm = new THREE.MeshStandardMaterial({color:0xffd69a,emissive:0xfe9d37,emissiveIntensity:1.55,roughness:.72});
const mint = new THREE.MeshStandardMaterial({color:0xbbe8ef,emissive:0x68b6d2,emissiveIntensity:.9,roughness:.6});
const tooth = racePaint(0x3c4248), linePaint = racePaint(0xcbb27a), whiteLine = racePaint(0xc4d2d7);

export type RaceDecal = (text:string,w:number,d:number,color?:string)=>THREE.Mesh;

// A batch per material and map chunk lets the renderer cull scenery beyond the current yard.
export class SceneryBatch {
  private object = new THREE.Object3D();
  private batches = new Map<string,{material:THREE.Material;geometry:THREE.BufferGeometry;shadow:boolean;matrices:THREE.Matrix4[]}>();
  put(x:number,y:number,z:number,w:number,h:number,d:number,material:THREE.Material,
      options:{yaw?:number;roll?:number;tilt?:number;geometry?:THREE.BufferGeometry;shadow?:boolean}={}){
    const {geometry=raceBox,shadow=true,yaw=0,roll=0,tilt=0}=options;
    const key=`${Math.floor(x/44)}:${Math.floor(z/44)}:${geometry.id}:${material.uuid}:${Number(shadow)}`;
    let batch=this.batches.get(key);
    if(!batch){batch={material,geometry,shadow,matrices:[]};this.batches.set(key,batch);}
    this.object.position.set(x,y,z);this.object.scale.set(w,h,d);this.object.rotation.set(tilt,yaw,roll);this.object.updateMatrix();
    batch.matrices.push(this.object.matrix.clone());
  }
  beam(x:number,y:number,z:number,ax:number,ay:number,az:number,thickness:number,material:THREE.Material,shadow=true){
    const direction=new THREE.Vector3(ax-x,ay-y,az-z);
    this.object.position.set((x+ax)/2,(y+ay)/2,(z+az)/2);this.object.scale.set(thickness,direction.length(),thickness);
    this.object.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),direction.normalize());this.object.updateMatrix();
    const key=`${Math.floor(x/44)}:${Math.floor(z/44)}:${raceBox.id}:${material.uuid}:${Number(shadow)}`;
    let batch=this.batches.get(key);
    if(!batch){batch={material,geometry:raceBox,shadow,matrices:[]};this.batches.set(key,batch);}
    batch.matrices.push(this.object.matrix.clone());
  }
  mount(group:THREE.Group){
    for(const {material,geometry,shadow,matrices} of this.batches.values()){
      const meshes=new THREE.InstancedMesh(geometry,material,matrices.length);
      matrices.forEach((matrix,index)=>meshes.setMatrixAt(index,matrix));
      meshes.castShadow=shadow;meshes.receiveShadow=true;meshes.computeBoundingSphere();group.add(meshes);
    }
  }
}

function grain(seed:number){
  let value=seed|0;
  return ()=>{value=(Math.imul(value,1664525)+1013904223)|0;return (value>>>0)/4294967296;};
}

function surface(tint:[number,number,number], contraste:number, repeatX:number, repeatZ:number, seed:number){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=192;
  const ctx=canvas.getContext('2d')!, data=ctx.createImageData(192,192), random=grain(seed);
  const noise=(size:number)=>{
    const values=Array.from({length:size*size},()=>random()*2-1);
    const at=(x:number,y:number)=>values[(y%size)*size+x%size];
    return (x:number,y:number)=>{
      const u=x*size/192,v=y*size/192,i=Math.floor(u),j=Math.floor(v),t=u-i,s=v-j;
      const a=t*t*(3-2*t),b=s*s*(3-2*s);
      return (at(i,j)*(1-a)+at(i+1,j)*a)*(1-b)+(at(i,j+1)*(1-a)+at(i+1,j+1)*a)*b;
    };
  };
  const drift=noise(5), gravel=noise(18);
  for(let y=0;y<192;y++)for(let x=0;x<192;x++){
    const variation=contraste*(drift(x,y)*.75 + gravel(x,y)*.29 + (random()-.5)*.6);
    for(let i=0;i<3;i++)data.data[(y*192+x)*4+i]=tint[i]+variation;
    data.data[(y*192+x)*4+3]=255;
  }
  ctx.putImageData(data,0,0);
  const texture=new THREE.CanvasTexture(canvas);texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.repeat.set(repeatX,repeatZ);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;
  return new THREE.MeshStandardMaterial({map:texture,roughness:.93});
}

function plane(group:THREE.Group, x:number,z:number,w:number,d:number,y:number,material:THREE.Material){
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,d),material);
  mesh.rotation.x=-Math.PI/2;mesh.position.set(x,y,z);mesh.receiveShadow=true;group.add(mesh);
}

function tree(batch:SceneryBatch,x:number,z:number,size:number,salt:number){
  const yaw=salt*2.39;
  batch.put(x,size*.62,z,size*.14,size*1.24,size*.14,bark,{geometry:raceCylinder,yaw});
  for(let level=0;level<3;level++){
    const radius=size*(.87-level*.19), y=size*(1.12+level*.59);
    batch.put(x,y,z,radius,size*(1.22-level*.12),radius,level===0?pine:needles,{geometry:cone,yaw});
    batch.put(x+size*.04,y+size*.24,z-size*.04,radius*.79,size*(.81-level*.09),radius*.82,snow,{geometry:cone,yaw});
  }
}

function lotLight(batch:SceneryBatch,x:number,z:number,h=6,side=1,lantern=warm){
  batch.put(x,.22,z,.83,.44,.83,stone);
  batch.put(x,h/2,z,.17,h,.17,steel);
  batch.put(x,h-.16,z+side*.66,.17,.15,1.35,steel);
  batch.put(x,h-.23,z+side*1.28,.43,.28,.7,steel);
  batch.put(x,h-.39,z+side*1.29,.34,.044,.54,lantern,{shadow:false});
}

function timberPile(batch:SceneryBatch,{x,z,w,d}:typeof RACE_COVER[number]){
  const radius=.38;
  for(let side=-d/2+radius;side<=d/2-radius;side+=.74){
    for(let level=0;level<3;level++){
      const oz=side+(level%2?.28:0);
      if(oz>d/2-radius)continue;
      const length=w-(.4+.22*Math.sin(side*10+level));
      batch.put(x,.41+level*.6,z+oz,radius,length,radius,timber,{geometry:raceCylinder,roll:Math.PI/2});
      for(const end of [-1,1])batch.put(x+end*length*.503,.41+level*.6,z+oz,radius*.8,.032,radius*.8,amber,{geometry:raceCylinder,roll:Math.PI/2});
    }
  }
  batch.put(x,1.72,z,w-.22,.19,d-.15,snow);
  for(const end of [-.38,.38])batch.put(x+w*end,.86,z,.13,1.7,d+.03,steel);
}

function building(batch:SceneryBatch,{x,z,w,d,model,theme}:typeof RACE_COVER[number]){
  const mill=model==='mill', terminal=theme==='terminal';
  const high=mill?4.1:terminal?6.7:w>17?6.1:4.15;
  const wall=mill?timber:terminal?maroon:blue, trim=mill?gable:terminal?oxide:navy;
  const doorWidth=mill?2.45:3.3, doorH=mill?2.6:3.35;
  batch.put(x,high/2,z,w,high,d,wall);
  batch.put(x,.32,z,w+.2,.64,d+.17,shade);
  batch.put(x,high-.09,z,w+.5,.27,d+.48,trim);
  if(terminal){
    batch.put(x,high+.11,z,w-.52,.11,d-.53,snow);
    batch.put(x-w*.27,high+.81,z+.9,w*.32,1.3,d*.38,asphalt);
    batch.put(x-w*.27,high+1.49,z+.9,w*.35,.14,d*.41,snow);
  }else{
    for(const side of [-1,1]){
      const tilt=side*.19;
      batch.put(x,high+.3,z+side*d*.245,w+.64,.27,d*.56,trim,{tilt});
      batch.put(x,high+.476,z+side*d*.245,w+.53,.27,d*.51,snow,{tilt});
    }
    batch.put(x,high+d*.047,z,w+.64,.26,.4,snow);
  }
  const intervals=Math.max(1,Math.floor(w/(doorWidth+2.55)));
  for(let i=0;i<intervals;i++)for(const side of [-1,1]){
    const panelX=x-w/2+w*(i+.5)/intervals, face=z+side*d/2;
    batch.put(panelX,doorH/2,face+side*.07,doorWidth+.36,doorH+.11,.25,trim);
    batch.put(panelX,doorH/2,face+side*.21,doorWidth,doorH-.11,.07,mill?bark:silver);
    for(let strip=.35;strip<doorH;strip+=.44)batch.put(panelX,strip,face+side*.267,doorWidth,.045,.045,trim);
    batch.put(panelX,doorH+.4,face+side*.26,doorWidth*.63,.19,.077,mill||terminal?warm:glass,{shadow:false});
    if(high>4.5){
      batch.put(panelX,high-.93,face+side*.18,w/intervals*.69,.88,.17,trim);
      for(let pane=-1;pane<=1;pane++)batch.put(panelX+pane*w/intervals*.22,high-.93,face+side*.29,w/intervals*.195,.61,.09,glass,{shadow:false});
    }
  }
  for(const side of [-1,1])for(const end of [-1,1])batch.put(x+end*(w/2-.17),high/2,z+side*d/2,.27,high,.29,trim);
  if(!mill && w>17){
    for(const end of [-1,1]){
      batch.put(x+end*w*.36,high+1.44,z+d*.18,.29,2.7,.29,silver,{geometry:raceCylinder});
      batch.put(x+end*w*.36,high+2.76,z+d*.18,.45,.17,.45,steel,{geometry:raceCylinder});
    }
  }
}

function container(batch:SceneryBatch,x:number,z:number,w:number,d:number,height:number,terminal:boolean,stack=false){
  const color=terminal?maroon:navy;
  const units=stack?2:1;
  for(let level=0;level<units;level++){
    const mid=level*height+height*.5;
    batch.put(x,mid,z,w,height,d,color);
    for(const side of [-1,1])for(let index=0,spacing=Math.max(.54,w/32);index<Math.floor(w/spacing);index++){
      batch.put(x-w*.5+index*spacing+.24,mid,z+side*d/2,.12,height*.82,.085,terminal?oxide:blue);
    }
    for(const end of [-1,1]){
      const ex=x+end*w/2;
      batch.put(ex,mid,z,.1,height*.83,d*.86,terminal?oxide:blue);
      for(const width of [-.32,.32])batch.put(ex+end*.08,mid,z+d*width,.08,height*.81,.095,steel);
      batch.put(ex+end*.09,mid-.08,z,.07,.07,d*.17,amber);
    }
  }
  batch.put(x,units*height+.066,z,w+.08,.13,d+.1,snow);
}

function retaining(batch:SceneryBatch,{x,z,w,d}:typeof RACE_COVER[number]){
  batch.put(x,1.18,z,w,2.36,d,stone);
  for(let offset=-w/2+1.1;offset<w/2;offset+=2.5){
    const scale=1+Math.cos(offset*2.7)*.18;
    batch.put(x+offset,1.65,z,2.13,3.8*scale,d*.58,paleStone,{geometry:rock,yaw:offset*.64});
    batch.put(x+offset,2.7*scale,z-.13,1.8,1.17,d*.51,snow,{geometry:rock,yaw:offset*.64});
  }
  for(const side of [-1,1]){
    batch.put(x,1.39,z+side*d*.48,w,.14,.12,deck);
    for(let offset=-w/2+.7;offset<w/2;offset+=2.7)batch.put(x+offset,1.23,z+side*d*.49,.3,2.45,.34,deck);
  }
}

function pier(batch:SceneryBatch,x:number,z:number,w:number,d:number){
  batch.put(x,.31,z,w,.62,d,paleStone);
  batch.put(x,2.4,z,w*.63,4.1,d*.67,stone);
  batch.put(x,4.41,z,w,.53,d,deck);
  batch.put(x,4.71,z,w+.17,.18,d+.15,snow);
  for(const side of [-1,1])batch.put(x,1.03,z+side*d*.34,w*.66,.24,.062,amber);
}

function bridge(batch:SceneryBatch,x:number,z:number,length:number){
  for(const side of [-1,1]){
    const beamZ=z+side*1.83;
    for(const elevation of [4.57,6.42])batch.put(x,elevation,beamZ,length,.26,.25,steel);
    const sections=Math.round(length/3.2), spacing=length/sections;
    for(let i=0;i<sections;i++){
      const px=x-length/2+i*spacing;
      batch.beam(px,4.57,beamZ,px+spacing,6.42,beamZ,.16,bright);
      batch.beam(px+.16,4.57,beamZ,px+.16,6.42,beamZ,.16,steel);
    }
  }
  batch.put(x,4.47,z,length,.18,3.92,deck);
  batch.put(x,4.61,z,length,.11,3.55,snow);
}

function gateLandmark(batch:SceneryBatch,index:number){
  const stop=RACE.stops[index], x=stop.x+RACE.gate.offset;
  if(index===0){
    for(const side of [-1,1]){
      const z=side*16.8;
      batch.put(x-6,5.63,z,.46,.54,16.3,amber);
      batch.put(x-6,5.91,z,.49,.11,16.38,snow);
      batch.put(x-6,2.8,z-side*7.9,.35,5.6,.33,steel);
      batch.put(x-6,2.8,z+side*7.9,.35,5.6,.33,steel);
      batch.put(x-6,4.74,z+side*3,.83,.47,.69,steel);
      batch.beam(x-6,4.51,z+side*3,x-6,2.8,z+side*3,.09,steel);
    }
  }
  if(index===1){
    for(const side of [-1,1]){
      const z=side*16.1;
      batch.put(x+1.7,5.77,z,.42,.49,18.3,navy);
      batch.put(x+1.7,6.07,z,.55,.15,18.4,snow);
      for(const delta of [-8.85,8.85])batch.put(x+1.7,2.9,z+delta,.32,5.75,.31,navy);
      for(const delta of [-4,0,4])batch.put(x+1.7,5.48,z+delta,.66,.08,.23,mint,{shadow:false});
    }
    const craneX=stop.x-11.3;
    for(const z of [-18.2,18.2]){
      batch.put(craneX,3.98,z,.59,7.95,.58,amber);
      batch.beam(craneX,1.4,z,craneX-2.85,7.28,z,.19,navy);
      batch.put(craneX-1.42,7.48,z,3.61,.39,.33,navy);
    }
    for(const x of [craneX-2.7,craneX])batch.put(x,7.53,0,.49,.56,36.9,amber);
    batch.put(craneX-1.33,7.07,-5.7,3.31,.42,1.26,navy);
    batch.beam(craneX-1.33,6.85,-5.7,craneX-1.33,4.4,-5.7,.065,steel);
    batch.put(craneX-1.33,4.32,-5.7,.34,.18,.47,amber);
  }
  if(index===2){
    for(const side of [-1,1])bridge(batch,stop.x-1,side*21,19.5);
    for(const side of [-1,1])bridge(batch,stop.x-1,side*48,27.5);
  }
  if(index===3){
    for(const side of [-1,1]){
      const z=side*16.1;
      batch.put(x+.4,6.3,z,.91,.65,19.9,maroon);
      batch.put(x+.4,6.7,z,.98,.15,19.9,snow);
      for(const end of [-9.55,9.55])batch.put(x+.4,3.19,z+end,.72,6.4,.74,oxide);
      for(const delta of [-5,0,5])batch.put(x-.16,6.06,z+delta,.045,.21,.49,warm,{shadow:false});
    }
  }
}

function engine(batch:SceneryBatch,x:number,z:number,w:number){
  for(const side of [-1,1])batch.put(x-w*.53,.055,z+side*.83,w*2.15,.082,.10,bright,{shadow:false});
  for(let rail=x-w*1.6;rail<x+w*.5;rail+=.82)batch.put(rail,.023,z,.19,.085,2.52,timber,{shadow:false});
  batch.put(x,.74,z,w,1.02,3.07,navy);
  batch.put(x-w*.16,1.74,z,5.7,1.13,3.22,steel);
  batch.put(x+w*.16,2.1,z,.91,w*.54,.91,oxide,{geometry:raceCylinder,roll:Math.PI/2});
  batch.put(x+w*.22,2.94,z,.34,1.03,.34,steel,{geometry:raceCylinder});
  batch.put(x+w*.22,3.45,z,.45,.19,.45,steel,{geometry:raceCylinder});
  batch.put(x-w*.33,2.8,z,3.38,1.94,3.42,maroon);
  batch.put(x-w*.33,3.87,z,3.75,.28,3.64,snow);
  for(const side of [-1,1]){
    for(let i=0;i<5;i++)batch.put(x-w*.36+i*w*.18,.52,z+side*1.26,.57,.27,.57,steel,{geometry:raceCylinder,tilt:Math.PI/2});
    batch.put(x-w*.32,3.25,z+side*1.72,1.86,.68,.055,warm,{shadow:false});
  }
  batch.put(x+w*.501,1.83,z,.07,.63,.77,warm,{shadow:false});
}

export function buildRaceScenery(root:THREE.Group,decal:RaceDecal,map:Yard){
  const route=RACE_ROUTES[map];
  const batch=new SceneryBatch(), random=grain(6702);
  const themes=[
    {ice:[187,204,205],yard:[140,143,131],color:'#edf3e6'},
    {ice:[173,195,207],yard:[87,110,128],color:'#e4f5ff'},
    {ice:[157,194,212],yard:[92,129,150],color:'#e4f8ff'},
    {ice:[174,189,200],yard:[72,85,96],color:'#fff3df'},
  ] as const;
  const {halfDepth}=RACE.arena;
  themes.forEach(({ice,yard,color},index)=>{
    const left=RACE_DISTRICT_BOUNDS[index],right=RACE_DISTRICT_BOUNDS[index+1],stop=RACE.stops[index];
    const base=ice.map((c,i)=>Math.round(.56*c+.44*((route.tint>>(16-8*i))&255))) as [number,number,number];
    plane(root,(left+right)/2,0,right-left,halfDepth*2,-.026,surface(base,20,(right-left)/15,halfDepth/7,670+index+map*47));
    plane(root,stop.x-.8,0,32,104,-.004,surface([...yard],26,4.25,8,710+index));
    plane(root,(left+right)/2,-halfDepth-9,right-left,18,-1.25,surface(index===2?[74,126,153]:[119,153,172],30,7,2,810+index));
    plane(root,(left+right)/2,halfDepth+9,right-left,18,-1.25,surface(index===2?[74,126,153]:[119,153,172],30,7,2,810+index));
    for(const side of [-1,1]){
      batch.put((left+right)/2,-.6,side*halfDepth,right-left,1.12,.66,index===2?stone:shade,{shadow:false});
      for(let x=left+5;x<right-3;x+=5.2){
        const z=side*(halfDepth-1.6);
        batch.put(x,.64,z,.16,1.28,.16,steel);batch.put(x+2.6,.9,z,5.28,.085,.075,bright,{shadow:false});
        if(index<2&&random()>.29)tree(batch,x+(random()-.5)*2,z+side*.6,1.45+random()*1.04,x);
        if(index===2){
          for(let extra=0;extra<3;extra++){
            batch.put(x+random()*3,-.25,side*(halfDepth+3+random()*8),2.1+random()*2,1.5+random(),3.4,stone,{geometry:rock,yaw:random()*3});
          }
        }
      }
      for(const z of [40,58]){
        const label=decal(stop.name.toUpperCase(),z===40?12:15,2.2,color);
        label.position.set(stop.x-6,.039,side*z);root.add(label);
      }
      lotLight(batch,stop.x-13,side*37,index===3?8:6, -side,index===2?mint:warm);
      lotLight(batch,stop.x+10,side*13,5.2,-side,index===2?mint:warm);
    }
    const point=raceSwitch(index);
    batch.put(point.x,.021,point.z,8.85,.042,8.85,index===0?stone:asphalt,{shadow:false});
    for(const side of [-1,1]){
      batch.put(point.x,.05,side*4.29,8.55,.034,.09,linePaint,{shadow:false});
      batch.put(point.x+side*4.29,.05,0,.09,.034,8.55,linePaint,{shadow:false});
    }
    const number=decal(`0${index+1}`,2.6,1.7,color);number.position.set(point.x-2.85,.067,0);root.add(number);
    const pad=decal('СТРЕЛКА',3.3,.86,color);pad.position.set(point.x,.067,3.1);root.add(pad);
    gateLandmark(batch,index);
    const kind=route.legs[index];
    const paint=kind==='chain'?mint:kind==='express'?warm:kind==='fall'?oxide:amber;
    for(let slot=0;slot<4;slot++){
      for(let d=32;d<70;d+=kind==='raid'?4:6){
        const x=raceStart(index)+d,p=railPoint(slot,x,map),yaw=railYaw(slot,x,map);
        for(const side of [-1,1]){
          const z=p.z+side*1.72;
          batch.put(x,.146,z,.92,.035,.28,paint,{yaw:yaw+side*.66,shadow:false});
          batch.put(x-.58,.146,z,.92,.035,.28,paint,{yaw:yaw+side*.66,shadow:false});
        }
      }
    }
  });

  for(const item of routeStructures[map]){
    const {x,z,w,d,model,theme}=item;
    if(model==='woods'){
      for(let j=0;j<w/1.6;j++){
        const px=x-w/2+.8+j*1.63;
        batch.put(px,.1,z+random()*d*.3-d*.15,2.4,.28,d*.62,snow,{geometry:rock,yaw:random()*3});
        tree(batch,px,z-d*.32+random()*d*.64,1.45+random()*.91,j+20);
        if(j%3===0)tree(batch,px+.42,z+d*.25,.8+random()*.46,j+2);
      }
    }else if(model==='logs')timberPile(batch,item);
    else if(model==='hall'||model==='mill')building(batch,item);
    else if(model==='freight')container(batch,x,z,w,d,2.2,theme==='terminal',theme==='terminal'&&w>7);
    else if(model==='retaining')retaining(batch,item);
    else if(model==='pier')pier(batch,x,z,w,d);
    else if(model==='engine')engine(batch,x,z,w);
    else {
      building(batch,{...item,model:'hall'});
      batch.put(x,6.7,z,1.9,4.1,1.75,navy);
      batch.put(x,8.94,z,2.45,.29,2.34,snow);
      batch.put(x,8.36,z+1,.92,.4,.08,warm,{shadow:false});
    }
  }

  for(let x=RACE.start+7;x<RACE.finish;x+=13){
    for(let slot=0;slot<RACE.lanes.length;slot++){
      const {z}=railPoint(slot,x,map), side=slot<2?-1:1;
      batch.put(x,.33,z+side*2.46,.11,.66,.11,steel);
      batch.put(x,.71,z+side*2.46,.16,.13,.14,(Math.round(x/13)+slot)%3===0?warm:mint,{shadow:false});
    }
  }
  for(let z=-49;z<50;z+=.85)batch.put(RACE.finish,.024,z,.86,.04,.86,Math.round((z+49)/.85)%2?whiteLine:tooth,{shadow:false});
  const start=decal(route.name.toUpperCase(),18,2.4,'#314e5a');start.position.set(RACE.start+4,.04,0);root.add(start);
  const finish=decal('ФИНИШ',7,1.6,'#ffe5af');finish.rotation.z=Math.PI/2;finish.position.set(224,.05,0);root.add(finish);
  batch.mount(root);
}
