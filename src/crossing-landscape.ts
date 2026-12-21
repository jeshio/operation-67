import * as THREE from 'three';
import { circle, Miniature } from './miniature';

type Point=[number,number,number];
const tau=2*Math.PI;
const polar=(a:number,r:number,y:number):Point=>[r*Math.sin(a),y,-r*Math.cos(a)];
const snow=0xe5f3fa,slate=0x456380;

// Keep the sky, the two ridges and the shoreline in one static, unlit mesh.
// Its colours include the haze, so the playable area needs no extra fog.
function sky(m:Miniature){
  const levels=[-6,8,14,20,26,37,58,100];
  for(let i=0;i<64;i++){
    const a=tau*i/64,b=tau*(i+1)/64;
    for(let j=1;j<levels.length;j++){
      const lo=levels[j-1],hi=levels[j];
      m.face(0,polar(a,126,lo),polar(b,126,lo),polar(b,126,hi),polar(a,126,hi));
    }
  }
  const vertices=m.vertices;
  const sun:Point[]=[];
  for(const [x,y] of circle(4.3,24))sun.push([25+x,20+y*.78,-119]);
  m.face(0xfff7d3,...sun);
  return (geometry:THREE.BufferGeometry)=>{
    const {position,color}=geometry.attributes;
    const low=new THREE.Color(0xffe6ce),high=new THREE.Color(0x479ed1),glow=new THREE.Color(0xffcf87);
    const tint=new THREE.Color();
    for(let i=0;i<vertices;i++){
      const y=position.getY(i),d=Math.hypot(position.getX(i)-26,y-21,position.getZ(i)+123);
      tint.copy(low).lerp(high,THREE.MathUtils.smoothstep(y,6,31)).lerp(glow,.93*Math.exp(-d*d/340));
      color.setXYZ(i,tint.r,tint.g,tint.b);
    }
  };
}

function mountains(m:Miniature,random:()=>number){
  for(const far of [true,false]){
    const r=far?101:64,count=far?72:56;
    const ridge=Array.from({length:count},(_,i)=>{
      const a=tau*(i+random()*.58)/count;
      const height=far?6+random()*7+2*Math.cos(7*a):1+random()*4;
      return {peak:polar(a,r,height),line:polar(a+.024,r-7,height*(.54+random()*.34)),
        base:polar(a-.02,r-17,-3)};
    });
    for(const [i,p] of ridge.entries()){
      const q=ridge[(i+1)%count],sunny=p.peak[1]<q.peak[1];
      const rock=far?(sunny?0xb1c9e4:0x8aa5ca):(sunny?0x88abc3:0x6993b5);
      m.face(rock,p.base,q.base,q.line);
      m.face(far?0x9cb8d8:0x729dbd,p.base,q.line,p.line);
      m.face(sunny?0xfff4e8:0xc8d9ee,p.line,q.line,q.peak,p.peak);
    }
  }
}

// A tapered navigation light upstream and a steel trestle downstream make
// opposite ends of the river recognisable even when the hull turns away.
function landmarks(m:Miniature){
  const x=5.5,z=-36,paint=0xd58351;
  m.loft('y',x,0,z,slate,[[-1,circle(2.6,8)],[.4,circle(2,8)],[.6,circle(2,8),snow]]);
  m.loft('y',x,0,z,paint,[[.6,circle(1.48,10)],[3,circle(1.25,10)],
    [5,circle(1.06,10),snow],[7,circle(.91,10)]]);
  m.drum(slate,x,7.1,z,1.58,.35);
  m.drum(snow,x,7.3,z,1.6,.1);
  m.drum(0xffdb86,x,8,z,.91,1.5);
  for(const [u,v] of circle(.93,8))m.block(slate,x+u,8,z+v,.11,1.5,.11);
  m.loft('y',x,0,z,slate,[[8.7,circle(1.32,8)],[9.65,circle(.2,8)]]);
  m.drum(slate,x,10,z,.07,1);
  for(const y of [1.5,4,6])m.block(slate,x,y,z+1.52-y*.09,.37,.68,.22);
  for(const [dx,dz,r] of [[-3,1,1.4],[-1.6,2,1.2],[2.7,-1,2],[3,1,1.1]]){
    m.loft('y',x+dx,0,z+dz,0x7896ac,[[-1,circle(r,6)],[-.45,circle(r*.89,6)],[-.15,circle(r*.65,6),snow]]);
  }

  m.block(slate,-6,2.5,36,38,.6,3);
  m.block(snow,-6,2.86,36,38,.16,3.2);
  for(const side of [-1,1]){
    m.block(0x6f849d,-6+side*8,.6,36,1.25,3.2,2.6);
    m.loft('y',-6+side*21,0,36,0x8daabc,[[-1,circle(9,8)],[2.3,circle(6,8)],[2.84,circle(5.5,8),snow]]);
    const z=36+side*1.4;
    m.block(slate,-6,5.6,z,32,.25,.26);
    for(let i=0;i<16;i++){
      const x=-22+2*i,y=i%2?5.6:2.9,h=i%2?2.9:5.6;
      m.face(slate,[x-.17,y,z],[x+.17,y,z],[x+2.17,h,z],[x+1.83,h,z]);
    }
  }
}

function village(m:Miniature){
  for(const [x,z,c] of [[42,-8,0x986553],[39,0,0x486a87],[41,7,0xbc835d]]){
    m.block(c,x,.3,z,4,2.5,5);
    for(const s of [-1,1]){
      const v=z+s*2.85;
      m.face(snow,[x-2.5,1.34,v],[x+2.5,1.34,v],[x+2.5,3.65,z],[x-2.5,3.65,z]);
      m.face(c,[x+s*2,1.55,z-2.59],[x+s*2,1.55,z+2.59],[x+s*2,3.65,z]);
      m.face(snow,[x-2.5,1.08,v],[x-2.5,1.34,v],[x-2.5,3.65,z],[x-2.5,3.39,z]);
      m.block(0xffce84,x-2.02,.35,z+s*1.32,.1,.94,1.05);
      m.block(slate,x-2.1,.35,z+s*1.32,.1,1,.1);
      m.block(snow,x-2.11,-.15,z+s*1.32,.25,.14,1.24);
    }
    m.block(0xffce84,x-2.02,2.17,z,.1,.62,.68);
    m.block(slate,x-2.05,0,z,.1,1.86,.82);
    m.block(slate,x+.8,3.32,z+1.2,.56,2,.58);
    m.block(snow,x+.8,4.34,z+1.2,.72,.14,.74);
  }
}

function forest(m:Miniature,random:()=>number){
  const ring=circle(1,5);
  // Leave the camera room to swing behind a tank at the edge of the ice,
  // including during the longer boss pullback.
  for(let i=0;i<108;i++){
    const a=tau*(i+random()*.75)/108,r=43+random()*5-6*Math.cos(a)**4;
    const [x,,z]=polar(a,r,0);
    if(Math.abs(x+6)<6||Math.hypot(x-5.5,z+36)<5||x>0&&Math.abs(z)<12)continue;
    const h=2.5+random()*4,w=h*.29;
    const leaves=r>45?0x64899f:0x306975;
    m.face(0xb2d4e4,...ring.map(([u,v]):Point=>[x+w*(u*1.4+.5),-.86,z+w*v]).reverse());
    const trunk=(side:number,y:number):Point=>[x+side*w*.17*Math.cos(a),y,z+side*w*.17*Math.sin(a)];
    m.face(slate,trunk(-1,-.9),trunk(1,-.9),trunk(1,.5),trunk(-1,.5));
    for(const [y,radius] of [[.16,w],[.38,w*.79],[.6,w*.56]]){
      const layer=(i:number,t:number):Point=>[x+radius*ring[i][0]*(1-t),-.9+h*(y+t*.46),z+radius*ring[i][1]*(1-t)];
      for(let j=0;j<ring.length;j++){
        const k=(j+1)%ring.length;
        m.face(leaves,layer(j,0),layer(j,.21),layer(k,.21),layer(k,0));
        m.face(0xd6eafa,layer(j,.21),layer(j,1),layer(k,.21));
      }
    }
  }
  for(const side of [-1,1])for(let i=0;i<17;i++){
    const x=-9+random()*6,z=side*(32+i*1.07);
    m.drum(0xb4dae6,x,-.89,z,.35+random()*.64,.54,'y',5);
  }
}

export function crossingLandscape(){
  const m=new Miniature();
  // Independent of the seeded district build and the simulation.
  let seed=67;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const paintSky=sky(m);
  mountains(m,random);
  const shore=m.vertices;
  landmarks(m);
  village(m);
  forest(m,random);
  const geometry=m.geometry();
  paintSky(geometry);
  const {normal,color}=geometry.attributes;
  for(let i=shore;i<m.vertices;i++){
    const light=Math.min(1,.72-.28*normal.getX(i)+.28*normal.getY(i));
    color.setXYZ(i,color.getX(i)*light,color.getY(i)*light,color.getZ(i)*(.32+.68*light));
  }
  geometry.deleteAttribute('normal');
  const material=new THREE.MeshBasicMaterial({vertexColors:true,fog:false,side:THREE.DoubleSide});
  return new THREE.Mesh(geometry,material);
}
