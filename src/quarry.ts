import * as THREE from 'three';
import { amethyst } from './district-models';
import { Miniature, circle, corners } from './miniature';
import { pulseLeft, tunnelSites } from './mine-shape';
import type { Operation } from './operation';

const ink=0x251d36,iron=0x443552,rock=0x55436f,snow=0xdad5ff;
const wood=0x955135,beam=0xca7741,lamp=0xffbd5a,steel=0x77738e;
const sides=[-1,1],tau=Math.PI*2;
type Vertex=[number,number,number];
const at=(a:number,r:number,y:number):Vertex=>[Math.sin(a)*r,y,-Math.cos(a)*r];

// The sun is down in the west cut. Snow catches the last light on one
// side of the ridges. The open pit below them is already in shadow.
function rim(){
  const m=new Miniature();
  let seed=6751;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const levels=[-4,5,11,16,21,27,35,47,66,105];
  for(let i=0;i<84;i++){
    const a=tau*i/84,b=tau*(i+1)/84;
    for(let j=1;j<levels.length;j++){
      const lo=levels[j-1],hi=levels[j];
      m.face(0,at(a,113,lo),at(b,113,lo),at(b,113,hi),at(a,113,hi));
    }
  }
  const sky=m.vertices;
  for(let i=0;i<45;i++){
    const a=tau*random(),y=22+random()*15,d=.1+random()*.43;
    m.face(i%3?0x824886:0xb45b92,at(a,104,y),at(a+d,104,y+.81),at(a+d*.61,104,y+1.41));
  }
  for(let j=0;j<22;j++){
    const a=tau*j/22,b=tau*(j+1)/22,h=8+random()*13;
    const top=at(a+.13,85,h),spur=at(a+.17,74,h*.26);
    const l=at(a-.14,85,-3),r=at(b+.17,85,-3);
    m.face(0x7663ae,l,spur,top);m.face(0x594687,spur,r,top);
    m.face(0xffadbb,at(a+.015,81,h*.52),at(a+.105,78,h*.67),top);
    m.face(0xcb9bd9,at(a+.105,78,h*.67),at(a+.158,78,h*.42),top);
    m.face(0xa189c9,at(a+.158,78,h*.42),at(b-.05,81,h*.62),top);
  }
  // Stepped benches with a winding snow lip, broken seams and pines.
  for(let row=0;row<3;row++){
    const r=61-row*11;
    const crest=(a:number)=>7.5-row*2.5+1.45*Math.sin(3*a+row)+.51*Math.cos(7*a);
    for(let j=0;j<64;j++){
      const a=tau*j/64,b=tau*(j+1)/64,y=crest(a),z=crest(b);
      const shade=[0x554276,0x43305d,0x332441][row];
      m.face(j%3?shade:shade+0x080612,at(a,r,-6),at(b,r,-6),at(b,r,z),at(a,r,y));
      m.face(0x9b89ba,at(a,r,y),at(b,r,z),at(b,r,z+.32),at(a,r,y+.32));
      if(row===0&&j%3!==1)for(let i=0;i<4;i++){
        const k=a+.025*i,h=crest(k)+.23;
        const pine=1+random()*3;
        for(let tier=0;tier<3;tier++){
          const w=.014-.003*tier,y=h+tier*pine*.25;
          m.face(0x392d56,at(k-w,r,y),at(k+w,r,y),at(k,r,y+pine*.5));
        }
      }
      if(row===1&&j%4===1)for(let i=0;i<4;i++){
        const v=a+.013*i;
        m.face(0xb267e3,at(v,r-2,0),at(v+.013,r-2,0),at(v+.022,r-2,1+random()*3));
      }
    }
  }
  const g=m.geometry(),{position,color}=g.attributes;
  const base=new THREE.Color(0xffad81),glow=new THREE.Color(0xe572a2),
    dusk=new THREE.Color(0x643985),night=new THREE.Color(0x1c1a45),c=new THREE.Color();
  for(let i=0;i<sky;i++){
    const a=Math.atan2(position.getX(i),position.getZ(i));
    const y=position.getY(i)+5*Math.sin(a+.5)+1.5*Math.cos(6*a);
    c.copy(base).lerp(glow,THREE.MathUtils.smoothstep(y,9,20))
      .lerp(dusk,THREE.MathUtils.smoothstep(y,17,33)).lerp(night,THREE.MathUtils.smoothstep(y,30,66));
    color.setXYZ(i,c.r,c.g,c.b);
  }
  return new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false}));
}

// Both gallery mouths line up with the side approaches. Receding timber
// frames, rails and lamps create depth without adding playable passages.
export function galleries(m:Miniature,l:Miniature){
  for(const d of sides){
    const z=tunnelSites[0].z;
    m.block(ink,d*31,1.58,z,.2,5.6,5.5);
    m.block(iron,d*26,-.54,z,8,.97,5.8);
    for(const sign of sides)m.block(steel,d*26,.02,z+sign*.7,8,.12,.14);
    for(let i=0;i<4;i++){
      const x=d*(22.85+i*2.3);
      for(const sign of sides){
        m.block(wood,x,1.86,z+sign*2.42,.76,5.52,.64,.07);
        m.block(ink,x,.47,z+sign*2.42,.82,1.18,.69);
        m.block(ink,x,3.64,z+sign*2.42,.82,.29,.72);
      }
      m.block(beam,x,4.32,z,.82,.76,6.49);
      m.block(snow,x,4.8,z,.96,.24,6.52);
      for(const side of sides){
        const y=side*2.46;
        m.block(wood,x-d*.4,3.42,z+y*.74,.16,.23,1.62);
        l.block(lamp,x-d*.41,2.76,z+y,.13,.28,.23);
      }
      m.block(ink,x,3.84,z,.62,.43,.84);
      l.block(lamp,x,3.5,z,.39,.54,.57);
    }
    for(let j=0;j<15;j++){
      const a=(j+.5)*Math.PI/15;
      const x=d*26*Math.cos(a),v=d*22*Math.sin(a);
      if(Math.abs(v-z)<5||v<0&&Math.abs(x)<14)continue;
      const h=1.73+3.36*Math.sin(j*4+d)**2;
      m.loft('y',x,0,v,rock,[[-1,circle(3.6,6)],[h*.73,circle(2.74,6)],
        [h,circle(2.08,6),iron],[h+.24,circle(1.87,6),snow]]);
      if(j%2)for(let k=-1;k<=1;k++)amethyst(l,x+k*.89,h,v,.63,k?1.74:3.41,k*.77);
    }
  }
}

function viaduct(m:Miniature,l:Miniature){
  const z=-27;
  for(let i=-4;i<=4;i++){
    const x=i*4.5;
    m.block(iron,x,1.26,z,.54,4.7,1.82);
    m.face(wood,[x,0,z+1],[x+.45,0,z+1],[x+4.5,3.12,z+1],[x+4.05,3.12,z+1]);
    l.block(lamp,x,3.52,z+1.26,.26,.26,.21);
  }
  m.block(ink,0,3.21,z,42,.56,2.48);
  m.block(snow,0,3.55,z,42,.15,2.48);
  for(const d of sides){
    m.block(steel,0,3.68,z+d*.68,42,.15,.13);
    m.block(rock,d*25,2.66,z,13,8,6,1,.52);
    m.block(snow,d*25,6.69,z,12.5,.4,5.7,.72);
    m.block(ink,d*18.45,5,z,.25,3,3);
  }
  // Headframe and winch above the western approach.
  const x=-25,v=-8.5;
  for(const d of sides){
    m.block(ink,x,5,v+d*1.59,.61,12.6,.54);
    m.block(wood,x-d*1.16,5,v,.37,12.6,.39);
    for(let j=0;j<4;j++){
      const y=1+2.6*j;
      m.block(steel,x,y,v,3.1,.2,3.86);
      m.face(wood,[x+1.29,y,v+d*1.6],[x+1.29,y+.34,v+d*1.6],
        [x+1.29,y+2.6,v-d*1.6],[x+1.29,y+2.26,v-d*1.6]);
    }
  }
  m.block(iron,x,11.47,v,3.44,.36,4.53);
  m.block(wood,x,12.26,v,2.7,1.34,3.58);
  l.block(lamp,x,12.44,v,2.78,.56,2.98);
  m.block(snow,x,13.04,v,3.36,.25,4.21);
  for(const d of sides)m.block(iron,x+1.45,5,v+d*.91,.07,12,.07);
}

function hoppers(){
  const m=new Miniature();
  for(let i=-1;i<=1;i++){
    const x=i*3.16;
    m.loft('y',x,0,0,wood,[[.41,corners(2,1.52,.13)],[1.41,corners(2.87,1.98,.14)],
      [1.61,corners(2.94,2,.14),ink]]);
    for(const d of sides){
      m.drum(ink,x+d*.74,.31,0,.34,1.78,'z');
      m.drum(steel,x+d*.74,.31,0,.14,1.82,'z');
      m.block(ink,x+d*.86,1,0,.15,1.04,1.94);
      amethyst(m,x+d*.66,1.57,0,.36,.7,d*.17);
    }
    amethyst(m,x,1.57,0,.45,1.14,.23);
  }
  m.block(iron,0,.53,0,9,.19,.24);
  m.block(0xffdd83,4.5,1.24,0,.28,.35,.94);
  return m.geometry();
}

export class Quarry{
  readonly root=new THREE.Group();
  private horizon=rim();
  private paint=new THREE.MeshStandardMaterial({vertexColors:true});
  private lit=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
  readonly train=new THREE.Mesh(hoppers(),this.lit);
  readonly cage:THREE.Mesh;
  private beacons:THREE.Mesh;
  constructor(){
    const m=new Miniature(),l=new Miniature(),lift=new Miniature();
    viaduct(m,l);
    lift.block(beam,0,0,0,1.31,1.47,2.3,.1);
    lift.block(ink,0,.54,0,1.37,.49,2.37);
    for(const d of sides)lift.block(lamp,.71,.54,d*.51,.06,.33,.64);
    this.cage=new THREE.Mesh(lift.geometry(),this.lit);
    this.beacons=new THREE.Mesh(l.geometry(),this.lit);
    this.root.add(this.horizon,new THREE.Mesh(m.geometry(),this.paint),this.beacons,this.train,this.cage);
    this.update(0);
  }
  update(time:number,op?:Operation){
    // The wrap point stays inside the two rock cuts.
    this.train.position.set((time*4.4+20)%50-25,3.79,-27);
    this.cage.position.set(-23.19,5.4-4.25*Math.cos(time*.52),-8.5);
    const warning=op?.mine&&(op.mine.loads.some(t=>t>0)||op.mine.lines.some((_,i)=>(pulseLeft(op,i)??0)>0));
    this.beacons.visible=!warning||time===0||Math.sin(time*8)>-.3;
  }
  dispose(){
    for(const mesh of this.root.children)if(mesh instanceof THREE.Mesh)mesh.geometry.dispose();
    this.paint.dispose();this.lit.dispose();this.horizon.material.dispose();
  }
}
