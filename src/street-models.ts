import * as THREE from 'three';
import { coverFade } from './cover-fade';
import type { Surface } from './crossing-height';
import { Miniature, circle } from './miniature';
import type { PropKind } from './world-layout';

const steel=0x304558,dark=0x182b3a,snow=0xd6e8fa,yellow=0xffb534;
function buildProp(kind:PropKind){
  const m=new Miniature();
  switch(kind){
    case 'lamp':
      m.drum(steel,0,.2,0,.23,.4);
      m.drum(dark,0,1.3,0,.083,2.38);
      m.drum(yellow,0,.52,0,.101,.25);
      m.block(steel,.23,2.46,0,.66,.11,.14);
      m.block(steel,.51,2.43,0,.56,.18,.38,.07);
      m.block(snow,.5,2.55,0,.54,.08,.37,.09);break;
    case 'fence':
      for(const s of [-1,1])m.block(steel,s*.83,.39,0,.13,.86,.16);
      for(const y of [.25,.59])m.block(0x9c5c37,0,y,0,1.95,.2,.11);
      m.block(snow,0,.72,0,1.92,.08,.14);break;
    case 'tree':
      m.drum(0x5c4235,0,.4,0,.17,.8);
      for(let j=0;j<3;j++){
        const w=.85-j*.16,y=.43+j*.53;
        m.loft('y',0,y,0,j===0?0x164639:0x266456,[[0,circle(w,7)],[.31,circle(w*.67,7)]]);
        m.loft('y',0,y,0,snow,[[.27,circle(w*.8,7)],[.9,circle(.05,7)]]);
      }break;
    case 'shrub':
      for(const side of [-1,0,1]){
        const r=side===0 ? .41 : .31;
        m.loft('y',side*.37,0,side*.19,0x29675c,[[.03,circle(r,6)],[r,circle(r*1.1,6)],[r*1.5,circle(r*.6,6),snow]]);
      }break;
    case 'sign':
      m.drum(steel,0,.65,0,.07,1.3);
      m.block(steel,0,1.22,0,1.24,.61,.12);
      for(const sign of [-1,1]){
        m.block(yellow,0,1.22,sign*.066,1.13,.51,.02);
        m.block(dark,0,1.22,sign*.079,.7,.095,.02);
        m.face(dark,[.43,1.22,sign*.1],[.12,1.39,sign*.1],[.12,1.05,sign*.1]);
      }break;
  }
  return m.geometry();
}
export type Barrier='brick'|'wood'|'van'|'freight'|'logs';
export function barrierType(district:number,id:number):Barrier{
  if(id>=3000)return district===6?'wood':district===5||district===8?'freight':'brick';
  if(district===6)return 'wood';
  return (['wood','freight','van','brick'] as const)[id%4];
}
export const barrierHeight=(kind:Barrier)=>kind==='freight'?1.47:kind==='wood'||kind==='logs'?1.33:1.26;
function buildBarrier(kind:Barrier){
  // Unit footprint, scaled to the exact collision box. Amber seams mark breakable sections.
  const m=new Miniature();
  m.block(dark,0,.1,0,1,.2,1,.04);
  if(kind==='brick'){
    m.block(0x633f3e,0,.64,0,.96,1,.96);
    for(let i=0;i<4;i++)for(let j=0;j<3;j++){
      const color=[0xb56347,0xd58455,0xc96d49,0x9d503c][(i+j)%4];
      m.block(color,(j-1)*.33,.32+i*.24,0,.31,.215,.991,.018);
      m.block(color,0,.32+i*.24,(j-1)*.33,.99,.215,.31,.018);
    }
    m.block(snow,0,1.17,0,.98,.12,.98,.04);
  }else if(kind==='logs'){
    for(let row=0;row<3;row++)for(let i=0;i<3;i++){
      const z=(i-1)*.324,y=.38+row*.34;
      m.drum((row+i)%2?0x874127:0xad5b2c,0,y,z,.163,.99,'x',9);
      for(const side of [-1,1]){
        m.drum(0xffcf82,.498*side,y,z,.134,.014,'x',9);
        m.drum(0xa95b34,.507*side,y,z,.058,.008,'x',8);
      }
    }
    for(const x of [-.31,.31])m.block(0x313642,x,.73,0,.032,1.1,1);
  }else if(kind==='wood'){
    for(let i=0;i<5;i++)m.block(i%2?0xa46234:0xc6894a,(i-2)*.195,.64,0,.182,1,.98,.02);
    for(const z of [-.32,.32])m.block(0x724329,0,.68,z,1,1.23,.1);
    m.block(snow,0,1.19,0,.96,.08,.94,.06);
  }else if(kind==='van'){
    m.block(0x3f8098,0,.55,0,.95,.56,.89,.1,.05);
    m.block(0x163446,-.08,.94,0,.57,.45,.82,.1,.05);
    m.block(snow,-.08,1.19,0,.55,.09,.8,.08);
    for(const side of [-1,1]){
      m.block(0xffde9d,.481,.6,.3*side,.034,.14,.15);
      for(const x of [-.31,.31])m.drum(dark,x,.27,.446*side,.154,.1,'z');
    }
  }else{
    m.block(0x167983,0,.73,0,.96,1.25,.95,.04);
    for(let i=0;i<7;i++)m.block(0x369c9f,(i-3)*.153,.73,0,.064,1.17,.99);
    for(const n of [-1,1])m.block(steel,n*.455,.73,0,.088,1.32,1);
    m.block(snow,0,1.41,0,.98,.08,.92,.05);
  }
  return m.geometry();
}

const material=new THREE.MeshStandardMaterial({roughness:.83,vertexColors:true,side:THREE.DoubleSide});
const matte=new THREE.MeshStandardMaterial({roughness:.85});
const lit=new THREE.MeshBasicMaterial({toneMapped:false});
// Two small shared batches for skill silhouettes. They never mask warnings or pickups.
const ghost=new THREE.MeshBasicMaterial({transparent:true,opacity:.54,depthWrite:false,toneMapped:false});
const veil=new THREE.MeshBasicMaterial({transparent:true,opacity:.12,depthWrite:false,toneMapped:false});
const dome=new THREE.SphereGeometry(1,16,6,0,Math.PI*2,0,Math.PI/2);
const box=new THREE.BoxGeometry(),stone=new THREE.IcosahedronGeometry(1,0);
const pad=new THREE.CylinderGeometry(1,1,1,28);
const ring=new THREE.RingGeometry(.93,1,48).rotateX(-Math.PI/2);
// A pair of soft, tapered pools on the asphalt. No extra shadow maps.
const beam=new THREE.PlaneGeometry(1,1,10,8).rotateX(-Math.PI/2);
const rgba=[];
for(let i=0;i<beam.attributes.position.count;i++){
  const u=beam.attributes.position.getX(i),v=beam.attributes.position.getZ(i)+.5;
  beam.attributes.position.setX(i,u*(.34+.66*v));
  rgba.push(1,1,1,.75*(1-v)**1.25*(1-4*u*u)**2);
}
beam.setAttribute('color',new THREE.Float32BufferAttribute(rgba,4));
const headlight=new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false});
type Shape='beam'|PropKind|Barrier|'box'|'lit'|'stone'|'pad'|'ring'|'dome'|'holo'|'ghostPad';
const pool=new Map<Shape,THREE.BufferGeometry>();
function geometry(kind:Shape){
  if(kind==='beam')return beam;
  if(kind==='dome')return dome;
  if(kind==='box'||kind==='lit'||kind==='holo')return box;
  if(kind==='stone')return stone;
  if(kind==='pad'||kind==='ghostPad')return pad;
  if(kind==='ring')return ring;
  let g=pool.get(kind);
  if(!g){
    g=kind==='brick'||kind==='wood'||kind==='van'||kind==='freight'||kind==='logs'?buildBarrier(kind):buildProp(kind);
    pool.set(kind,g);
  }
  return g;
}

/** Fixed instance budgets shared by all maps. Shards, lights and dust never create per-frame meshes. */
export class StreetMeshes{
  constructor(private capacity:Partial<Record<Shape,number>>={},private fadeStructures=false){}
  readonly root=new THREE.Group();
  private pool=new Map<Shape,THREE.InstancedMesh>();
  private pose=new THREE.Object3D();
  private color=new THREE.Color();
  private surface?:Surface;
  begin(surface?:Surface){
    this.surface=surface;
    for(const mesh of this.pool.values())mesh.count=0;
  }
  put(kind:Shape,color:number,x:number,y:number,z:number,w=1,h=1,d=1,yaw=0,tilt=0,roll=0){
    let mesh=this.pool.get(kind);
    if(!mesh){
      const size=this.capacity[kind]??(kind==='lit'||kind==='box'?480:kind==='stone'?180:kind==='ring'?40:64);
      const paint=kind==='beam'?headlight:kind==='holo'||kind==='ghostPad'?ghost:kind==='dome'?veil:kind==='lit'||kind==='ring'?lit:kind==='box'||kind==='stone'||kind==='pad'?matte:material;
      mesh=new THREE.InstancedMesh(geometry(kind),paint,size);
      if(paint===material||this.fadeStructures&&(kind==='box'||kind==='lit'||kind==='stone'))coverFade(mesh);
      mesh.castShadow=paint===material;mesh.receiveShadow=paint===material||paint===matte;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled=false;mesh.count=0;
      this.pool.set(kind,mesh);this.root.add(mesh);
    }
    if(mesh.count>=mesh.instanceMatrix.count)return;
    const o=this.pose;
    o.position.set(x,y+(this.surface?.(x,z)??0),z);o.rotation.set(tilt,yaw,roll,'YXZ');o.scale.set(w,h,d);o.updateMatrix();
    mesh.setMatrixAt(mesh.count,o.matrix);
    mesh.setColorAt(mesh.count++,this.color.setHex(color));
  }
  end(){
    for(const mesh of this.pool.values()){
      mesh.visible=mesh.count>0;
      if(mesh.visible){
        mesh.instanceMatrix.needsUpdate=true;
        if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
      }
    }
  }
}
