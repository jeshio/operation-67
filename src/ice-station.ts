import * as THREE from 'three';
import { circle, Miniature } from './miniature';
import type { Operation } from './operation';
import { orbitSignal } from './pole-shape';

type Vertex=[number,number,number];
const point=(a:number,r:number,y:number):Vertex=>[r*Math.sin(a),y,-r*Math.cos(a)];
const tau=Math.PI*2,ink=0x203857,red=0xcf463a,ice=0xe5f8ff,steel=0x466584;

// The two curtains run around the whole cylinder. Only their vertices
// move. No noise textures or full-screen ray marching on mobile.
function aurora(){
  const sky=new THREE.CylinderGeometry(115,115,140,224,36,true);
  sky.translate(0,61,0);
  return new THREE.Mesh(sky,new THREE.ShaderMaterial({
    side:THREE.BackSide,toneMapped:false,uniforms:{time:{value:0}},
    vertexShader:`varying vec3 tint;
      uniform float time;
      void main(){
        float a=atan(position.x,position.z), h=position.y;
        float t=time*.21;
        float f=sin(a*4.+t)+.53*cos(a*9.-t*.7)+.28*sin(a*19.+t);
        float v=h-21.-6.2*f;
        float fold=.64+.28*sin(a*17.+2.*f+t)+.08*cos(a*51.-t);
        vec3 base=mix(vec3(.99,.74,.66),vec3(.24,.46,.69),smoothstep(0.,16.,h));
        base=mix(base,vec3(.054,.108,.31),smoothstep(10.,41.,h));
        tint=base+vec3(.08,.66,.43)*smoothstep(-3.,1.,v)*exp(-max(0.,v)*.084)*fold;
        float veil=h-38.+7.*sin(a*6.-t)-f*3.;
        tint+=vec3(.23,.13,.39)*exp(-abs(veil)*.117)*(.8-.24*sin(a*32.+t));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`varying vec3 tint;
      void main(){gl_FragColor=vec4(tint,1.);}`,
  }));
}

function fjord(w:number){
  const m=new Miniature();
  let seed=6741;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let i=0;i<185;i++){
    const a=tau*rand(),h=17+rand()*40,r=.0006+rand()*.0009;
    m.face(i%3?0x94cde4:ice,point(a-r,104,h),point(a,104,h-.14),point(a+r,104,h),point(a,104,h+.14));
  }
  m.face(0xfff3d2,...circle(4.9,36).map(([x,y]):Vertex=>[26+x,18+y,-94]));
  for(const [r,n] of [[86,22],[53,35]]){
    const far=r>60;
    for(let i=0;i<n;i++){
      const a=tau*i/n,b=tau*(i+1)/n,mid=a+(b-a)*(.26+rand()*.48);
      const h=far?6+rand()*11:1+rand()*4;
      const peak=point(mid,r,h),left=point(a-.063,r,0),right=point(b+.063,r,0);
      const ridge=point(mid+.042,r-6,-1.4);
      const snowLine=(p:Vertex,t:number):Vertex=>[
        p[0]+t*(peak[0]-p[0]),p[1]+t*(h-p[1]),p[2]+t*(peak[2]-p[2])];
      const l=snowLine(left,.58),k=snowLine(ridge,.36+.18*Math.sin(i)),v=snowLine(right,.65);
      m.face(far?0x6b86b2:0x4379a3,left,ridge,k,l);
      m.face(far?0x98b8d9:0x68a7c7,ridge,right,v,k);
      m.face(far?0xabcfe5:0x9ce1ed,l,k,peak);
      m.face(far?0xffe1d9:ice,k,v,peak);
      m.face(far?0x6b86b2:0x32628d,point(a,r,-4),point(b,r,-4),point(b,r,1),point(a,r,1));
    }
  }
  for(let i=0;i<62;i++){
    const a=tau*i/62,r=w+5+rand()*14,h=rand()*.86;
    m.loft('y',r*Math.sin(a),0,r*Math.cos(a),0x5ab9cc,
      [[-1,circle(2.8,6)],[h-.51,circle(2.34,6)],[h-.31,circle(2.08,6),0xcceafa]]);
  }
  return new THREE.Mesh(m.geometry(),new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false}));
}

// The north radio mast, south winter quarters and tethered weather
// balloon in the west give distinct bearings on an otherwise round field.
export function outpost(m:Miniature,l:Miniature,w:number){
  const z=-w-7;
  for(let j=0;j<5;j++){
    const r=1.07-j*.17,h=j*2.3;
    for(const d of [-1,1]){
      m.block(j%2?ice:red,9+d*r,h+.74,z,.26,2.64,.37);
    }
    m.face(j%2?ice:red,[9-r,h-.32,z],[9-r+.23,h-.32,z],[9+r,h+2,z],[9+r-.23,h+2,z]);
    m.block(ink,9,h-.39,z,2*r+.67,.15,1.36);
  }
  m.drum(steel,9,12,z,.14,3.4);l.drum(0xff6548,9,13.67,z,.31,.54);
  for(const [x,v] of [[9,z],[2,w+6],[w+7,-4]]){
    m.block(ink,x,.78,v,9,3.43,4.75,.28);
    m.block(red,x,1.7,v,9.13,1.81,4.85,.22);
    m.block(ice,x,2.85,v,9.44,.64,5.1,.33,.21);
    for(let i=-3;i<=3;i++){
      m.block(ink,x+i*1.18,1.72,v,.98,.93,4.91);
      l.block(0xffc476,x+i*1.18,1.72,v,.78,.66,4.94);
    }
    for(const k of [-1,1])l.block(0xffc476,x,1.72,v+k,9.15,.77,1.21);
  }
  for(let j=0;j<24;j++){
    const a=tau*j/24,x=Math.sin(a)*(w+1.15),v=Math.cos(a)*(w+1.15);
    m.drum(ink,x,.02,v,.13,1.92);
    l.drum(j%6?0x73edfc:0xffaf3d,x,.89,v,.15,.32);
  }
}

function sonde(){
  const m=new Miniature();
  m.drum(steel,0,5,0,.046,10,'y',4);
  m.block(ink,0,10,0,.92,.78,.72,.15);
  m.drum(red,0,10.4,0,.23,.55);
  m.loft('y',0,0,0,ice,[[10.6,circle(.32,12)],[12,circle(1.74,12)],
    [12.74,circle(1.93,12),red],[13.73,circle(1.65,12)],[14.48,circle(.75,12)]]);
  return new THREE.Mesh(m.geometry(),new THREE.MeshStandardMaterial({vertexColors:true}));
}

export class IceStation{
  readonly root=new THREE.Group();
  readonly sky=aurora();
  readonly balloon=sonde();
  private mountains:ReturnType<typeof fjord>;
  private signal=new THREE.Mesh(new THREE.OctahedronGeometry(.55),new THREE.MeshBasicMaterial({toneMapped:false}));
  constructor(w:number){
    this.mountains=fjord(w);
    this.balloon.position.set(-w-10,0,-10);
    this.signal.position.set(9,13.69,-w-7);
    this.root.add(this.sky,this.mountains,this.balloon,this.signal);
  }
  update(time:number,op?:Operation){
    this.sky.material.uniforms.time.value=time;
    this.balloon.rotation.z=-.19-.11*Math.sin(time*.48);
    this.balloon.rotation.x=.09*Math.cos(time*.37);
    const signal=op&&orbitSignal(op);
    this.signal.material.color.setHex(signal==='returned'?0x52ffe3:signal==='locked'?0xff4326:signal?0xffbf32:0xffdbc2);
    this.signal.scale.setScalar(signal?1.28:.65+.31*Math.sin(time*3.2));
  }
  dispose(){
    for(const part of [this.mountains,this.sky,this.balloon,this.signal]){
      part.geometry.dispose();part.material.dispose();
    }
  }
}
