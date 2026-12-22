import * as THREE from 'three';
import { circle, Miniature } from './miniature';
import type { Operation } from './operation';
import { hot } from './works-shape';

const iron=0x293449,coal=0x1a2335,steel=0x63788b,rust=0xb64528,brass=0xeda530;
const fire=0xff6c19,cream=0xffde83,glass=0x7bdaeb,ice=0xcad5df;
const sides=[-1,1],tau=2*Math.PI;
type Vertex=[number,number,number];
const polar=(a:number,r:number,y:number):Vertex=>[r*Math.sin(a),y,-r*Math.cos(a)];

// Two belts of furnace stacks against the afterglow. Unlit vertex colour
// keeps these silhouettes quieter than the moving machinery in front.
function skyline(){
  const m=new Miniature();
  let seed=6740;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const levels=[-8,0,6,11,17,24,33,47,70,130];
  for(let i=0;i<72;i++){
    const a=tau*i/72,b=tau*(i+1)/72;
    for(let j=1;j<levels.length;j++){
      const lo=levels[j-1],hi=levels[j];
      m.face(0,polar(a,117,lo),polar(b,117,lo),polar(b,117,hi),polar(a,117,hi));
    }
  }
  const sky=m.vertices;
  m.face(0xffedb6,...circle(7,44).map(([x,y]):Vertex=>[-19+x,20+y,-99]));
  for(const [r,n] of [[88,86],[60,57]]){
    const far=r>70;
    for(let i=0;i<n;i++){
      const a=tau*i/n,b=tau*(i+1)/n,h=(far?5.3:2.6)+rand()*(far?5:3);
      const c=far?0xab5e53:i%3?0x513e50:0x624453;
      const strip=(x:number,z:number,y:number,k:number,color:number,d=0)=>
        m.face(color,polar(x,r-d,y),polar(z,r-d,y),polar(z,r-d,k),polar(x,r-d,k));
      strip(a,b,-5,h,c);
      if(rand()<.31){
        const high=h+3+rand()*8;
        strip(a+.017,a+.036,h,high,c);
        strip(a+.017,a+.036,high-.32,high,0xff9b56,.14);
        if(i%2)strip(a+.053,a+.07,h,high-1,c);
      }else if(!far){
        m.face(c,polar(a,r,h),polar(b,r,h),polar(b,r,h+1.1));
        for(let j=0;j<4;j++)strip(a+.012+j*.024,a+.029+j*.024,h-1.26,h-.62,rand()<.6?0xf39661:0x997074,.19);
      }
    }
  }
  const g=m.geometry(),{position,color}=g.attributes;
  const tint=new THREE.Color(),low=new THREE.Color(0xffb267),mid=new THREE.Color(0xcc6262),
    high=new THREE.Color(0x434163),top=new THREE.Color(0x152b4c);
  for(let i=0;i<sky;i++){
    const y=position.getY(i)+2*Math.sin(Math.atan2(position.getX(i),position.getZ(i))*4);
    tint.copy(low).lerp(mid,THREE.MathUtils.smoothstep(y,4,23))
      .lerp(high,THREE.MathUtils.smoothstep(y,14,41)).lerp(top,THREE.MathUtils.smoothstep(y,39,75));
    color.setXYZ(i,tint.r,tint.g,tint.b);
  }
  return new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false,fog:false}));
}

// North loading gantry, south furnace, east gas holders, west cooling towers.
export function furnaces(m:Miniature,l:Miniature,w:number,h:number){
  const z=-h-9;
  for(const d of sides){
    const u=12*d,v=-d*(h+4.3);
    m.block(iron,u,1.53,v,11.4,4.86,6,.24);
    m.block(steel,u,4.05,v,11.72,.29,6.16);
    for(let i=-4;i<=4;i++){
      m.block(rust,u+i,1.89,v,.95,3.58,6.12);
      l.block(i%3?fire:cream,u+i,2.73,v,.69,1.18,6.15);
    }
    for(const k of sides){
      m.block(iron,u+5.1*k,2.14,v,.45,4.6,6.5);
      m.block(brass,u+5.1*k,3.9,v,.49,.2,6.57);
      l.block(cream,u+k*5.75,2.15,v,.18,1.35,4.21);
    }
    m.block(coal,u,.72,v+d*3.12,5.8,1.98,.16);
    l.block(fire,u,.88,v+d*3.26,4.9,1.58,.15);
    for(let j=-2;j<=2;j++)m.block(steel,u+j,.89,v+d*3.39,.14,1.94,.17);

    const x=w+10;
    m.drum(iron,x,3.6,d*6,4.65,9,'y',16);
    for(let j=0;j<4;j++)m.drum(j===2?rust:steel,x,.9+j*2.28,d*6,4.79,.52,'y',16);
    m.loft('y',x,0,d*6,ice,[[8,circle(4.85,16)],[9.26,circle(2.45,16)]]);
    m.block(steel,x,10,d*6,.22,2.3,.22);
    l.block(fire,x,11.27,d*6,.32,.39,.32);
    m.loft('y',-x,0,d*8,steel,[[-1,circle(5.7,16)],[3,circle(5.2,16)],
      [7.5,circle(3.72,16)],[10,circle(3.45,16)],[13,circle(3.93,16),rust]]);
    m.drum(iron,-x,13,d*8,4.11,.44,'y',16);
    l.drum(cream,-x,12.57,d*8,3.93,.17,'y',16);
    for(let j=-3;j<=3;j++)m.block(iron,d*(w+2.98),-.05,j*4,3.75,.95,.46);

    // Crane legs straddle the rail. Nothing descends onto the driving surface.
    for(const k of sides){
      const a=-4+d*10.5;
      m.block(iron,a,3.5,z+k*2.05,.78,8.8,.72);
      m.block(brass,a,4.9,z+k*2.05,.86,5.72,.8);
      m.block(steel,a,7.66,z,1.52,.41,5.32);
      l.block(cream,a,7.3,z+k*2.06,1.1,.3,1);
    }
    m.block(brass,-4,8.22,z+d*1.39,25.7,.76,.46);
    m.block(steel,-4,8.77,z+d*1.4,25.94,.28,.61);
    m.block(iron,0,-.48,z+d*.94,98,.23,.21);
  }
  for(let i=-17;i<=17;i++)m.block(iron,i*2.6,-.72,z,.37,.28,2.64);
  // Main blast furnace and hot-blast mains behind the south shed.
  const a=4,b=h+11;
  m.loft('y',a,0,b,0x753c3a,[[-1,circle(5,12)],[4,circle(4.7,12)],[8,circle(3.5,12)],
    [11,circle(3.5,12)],[14,circle(2,12)],[15,circle(2,12)]]);
  for(const [y,r] of [[3,5],[7,4.22],[11,4.17],[14,2.37]]){
    m.drum(iron,a,y,b,r,.46,'y',12);l.drum(fire,a,y+.38,b,r-.12,.2,'y',12);
  }
  m.block(coal,a,5.24,b-4.27,5.2,2.78,.32);
  for(let i=-2;i<=2;i++)l.block(i%2?fire:cream,a+i*.89,5.24,b-4.48,.63,1.97,.17);
  for(const d of sides){
    m.drum(steel,a+d*3.68,6.47,b-2.54,.46,13.8);
    m.drum(steel,a+d*2.67,13.15,b-2.54,.46,2.91,'x');
    m.drum(rust,a+d*6.9,4.4,b,.74,10.75,'y',10);
    m.drum(iron,a+d*6.9,.18,b,1.24,2.13);
    m.drum(iron,a+d*5.25,9.54,b,.78,4.1,'x');
    for(let i=1;i<=4;i++)m.drum(brass,a+d*6.9,2*i,b,.81,.16);
  }
}

function wagon(){
  const m=new Miniature();
  m.block(coal,0,.39,0,8.32,.56,2.67);
  m.block(rust,0,.89,0,7.2,.7,2.47,.14);
  for(const k of sides){
    for(let j=-1;j<=1;j++)m.drum(iron,j*2.73,.08,k*1.15,.52,.36,'z',10);
    m.block(iron,k*3.48,1.56,0,.39,1.83,2.74);
    m.block(brass,k*3.48,2.22,0,.46,.26,2.86);
  }
  for(let i=0;i<3;i++)m.block(0xff5615,0,1.38+i*.36,0,6.37-i*.26,.31,2.21);
  return new THREE.Mesh(m.geometry(),new THREE.MeshBasicMaterial({vertexColors:true}));
}

export function worksSignal(op?:Operation){
  const w=op?.works;
  if(!op||!w||op.settled||op.wreck)return 'idle';
  if(hot(op)||w.jamUntil>op.tick||op.foundry&&op.foundry.hot>op.tick)return 'exposed';
  if(w.spans[2]>op.tick)return 'training';
  if(w.spans.some(t=>t>op.tick)||op.foundry?.zones.some(h=>h.fire>op.tick))return 'danger';
  if(op.foundry?.panic)return 'panic';
  return w.switched?'switched':'idle';
}
const tones={training:0x53ffcd,idle:0xffc35d,exposed:0x92ffec,danger:0xff4c24,panic:0xff4c24,switched:0x68f5d1};

export class Steelworks {
  readonly root=new THREE.Group();
  private sky=skyline();
  private car=wagon();
  private moving=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial({toneMapped:false}),48);
  private pose=new THREE.Object3D();
  private tint=new THREE.Color();
  constructor(private depth:number){
    this.root.add(this.sky,this.car,this.moving);
    this.moving.frustumCulled=false;
  }
  update(t:number,op?:Operation){
    const z=-this.depth-9,o=this.pose,mesh=this.moving;
    const signal=worksSignal(op);
    mesh.count=0;
    const box=(color:number,x:number,y:number,z:number,w:number,h:number,d:number,roll=0)=>{
      o.position.set(x,y,z);o.scale.set(w,h,d);o.rotation.z=roll;o.updateMatrix();
      mesh.setMatrixAt(mesh.count,o.matrix);mesh.setColorAt(mesh.count++,this.tint.setHex(color));
    };
    // Ease to a halt while the magnet lowers over the billets.
    const u=t*.34,dx=Math.sin(u);
    const x=-4+24*dx**3;
    this.car.position.set(x,0,z);
    const trolley=-4+6.3*dx**3,reach=2.2+2.48*Math.cos(u)**16;
    box(iron,trolley,8.07,z,3.32,1.14,3.6);
    for(const d of sides){
      box(steel,trolley+d*.91,7.62-reach/2,z,.081,reach,.09);
      box(tones[signal],-4+d*10.5,9.28,z,.51,.72,.51);
      box(tones[signal],d*12,4.55,-d*(this.depth+4.3),.55,.61,.55);
    }
    box(brass,trolley,7.52-reach,z,2.85,.45,1.55);
    box(coal,trolley,7.18-reach,z,2.37,.23,1.25);
    for(const d of sides){
      const x=d*12,b=-d*(this.depth+1.13);
      for(let j=0;j<16;j++){
        const f=(j/16+t*(signal==='panic'?1.61:.81))%1;
        const y=.34+f*(6.1+j%4)-6.5*f*f;
        box(j%3?fire:cream,x+1.25*Math.sin(j*7)+f*d,y,b+d*(.4+f*.49),.055,.24*(1-f),.07,.48-f);
      }
    }
    mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor!.needsUpdate=true;
  }
  dispose(){
    this.root.removeFromParent();
    for(const mesh of [this.sky,this.car,this.moving]){
      mesh.geometry.dispose();mesh.material.dispose();
    }
    this.moving.dispose();
  }
}
