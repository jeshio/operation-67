import * as THREE from 'three';
import { circle, miniature } from './miniature';
import { eyeTexture } from './eclipse-world';
import { isHidden, type Shade } from './eclipse';
import type { Enemy } from './simulation';

const ink=0x170e1e,steel=0x35243d,bone=0xe6b78a,scar=0x982135;
const glow=new THREE.MeshBasicMaterial({color:0xff3527,toneMapped:false});
const veil=new THREE.MeshStandardMaterial({color:0x502447,transparent:true,opacity:.58});
const plate=new THREE.PlaneGeometry(1,1);
let iris:THREE.MeshBasicMaterial|undefined;
const sides=[-1,1];

/** Separate articulated shells keep each silhouette recognizable at phone scale. */
export function shadeModel(type:Shade,body:THREE.Group,turret:THREE.Group,gun:THREE.Group){
  const echo=type==='echo',legs=type==='hound'||type==='crimson'||type==='spawn';
  const face=type!=='faceless';
  if(!echo){
    body.clear();turret.clear();turret.add(gun);gun.clear();
    const base=miniature('abyss/base/'+type,m=>{
      m.loft('y',0,0,0,ink,[[.06,circle(.41,8)],[.36,circle(.73,8),steel],[.64,circle(.53,8)]]);
      if(!legs)for(const d of sides){
        m.block(ink,.55*d,.27,0,.37,.49,1.53,.1,.05);
        for(let i=0;i<5;i++)m.block(steel,d*.59,.49,-.57+i*.28,.36,.15,.19,.04);
      }
      if(type==='maw'||type==='hound')for(let i=-2;i<=2;i++)
        m.loft('y',i*.21,0,.71, bone,[[.12,circle(.01,5)],[.45,circle(.105,5)]]);
    });
    if(type==='phantom')base.material=veil;
    body.add(base);
    const top=miniature('abyss/head/'+type,m=>{
      m.drum(steel,0,.15,0,.53,.38,'y',8);
      if(type==='bell'){
        m.loft('y',0,0,0,0xd3873c,[[.11,circle(.69,12)],[.22,circle(.68,12),0x93542b],[.32,circle(.52,12)],[.92,circle(.36,12),bone],[1.04,circle(.18,12)]]);
        for(const d of sides)m.block(ink,d*.68,.55,0,.13,1.44,.2);
        m.block(ink,0,1.22,0,1.6,.15,.18);
      }else if(type==='mother'||type==='hive'){
        for(let i=0;i<8;i++){
          const a=i*Math.PI/4;
          m.loft('y',Math.sin(a)*.5,0,Math.cos(a)*.5,i%2?scar:steel,
            [[-.08,circle(.13,7)],[.42,circle(.26,7)],[.78+i%3*.14,circle(.08,7)]]);
        }
        m.drum(ink,0,.69,0,.35,.74);
      }else if(type==='watcher'||type==='faceless'){
        m.loft('y',0,0,0,ink,[[0,circle(.47,12)],[.43,circle(.64,12)],[.95,circle(.42,12)],[1.1,circle(.12,12)]]);
      }else if(type==='mourner'){
        m.drum(steel,0,.71,0,.18,1.3);
        m.block(bone,0,1.3,0,.64,.59,.56,.14,.12);
        m.block(ink,0,1.18,.27,.25,.37,.08);
      }else{
        m.block(steel,0,.37,.05,.92,.6,.85,.16,.12);
        if(type==='crimson')m.drum(scar,0,.71,0,.47,.77,'y',6);
        for(const d of sides)m.loft('y',d*.44,0,-.16,bone,[[.2,circle(.16,6)],[type==='crimson'?1.5:.94,circle(.012,6)]]);
      }
    });
    if(type==='phantom')top.material=veil;
    turret.add(top);
  }
  const stride:THREE.Group[]=[];
  if(legs)for(const d of sides)for(const z of sides){
    const limb=new THREE.Group();
    limb.position.set(d*.48,.44,z*.39);
    const thigh=miniature('abyss/thigh',m=>m.block(steel,0,0,0,.66,.23,.23,.055));
    thigh.rotation.z=d*.52;thigh.position.set(d*.2,.04,0);
    const claw=miniature('abyss/claw',m=>m.loft('y',0,0,0,ink,[[0,circle(.04,5)],[.58,circle(.16,5),bone],[.72,circle(.11,5)]]));
    claw.position.set(d*.68,-.46,0);claw.rotation.z=d*.32;
    limb.add(thigh,claw);stride.push(limb);body.add(limb);
  }
  const veins=miniature('abyss/veins/'+type,m=>{
    for(const d of sides){
      m.block(scar,d*.52,.5,.08,.08,.08,.86);
      m.block(scar,d*.43,.51,.44,.2,.08,.08);
      if(type==='crimson'||type==='mother')for(let i=0;i<3;i++)m.drum(scar,d*.48,.34,-.32+i*.32,.096,.9,'y',6);
    }
  },glow);
  body.add(veins);
  const eyes:THREE.Mesh[]=[];
  if(face){
    iris??=new THREE.MeshBasicMaterial({map:eyeTexture(),transparent:true,depthWrite:false,toneMapped:false});
    const many=type==='mother'||type==='crimson';
    for(let i=0;i<(many?5:1);i++){
      const eye=new THREE.Mesh(plate,iris);
      eye.position.set(i?Math.sin(i*1.571)*.56:0,i ? 0.75 : type==='mourner'?1.59:type==='watcher'?1.15:many?1.18:.82,i?Math.cos(i*1.571)*.54:.18);
      eye.rotation.x=-Math.PI/2;turret.add(eye);eyes.push(eye);
    }
  }
  return (e:Enemy,time:number,reduced:boolean)=>{
    const t=reduced?0:time,walk=t*11+e.id;
    stride.forEach((limb,i)=>{
      const step=Math.sin(walk+(i===0||i===3?0:Math.PI));
      limb.rotation.y=step*.36;limb.position.y=.44+.16*Math.max(0,step);
    });
    veins.scale.x=1+.09*Math.sin(t*5+e.id);
    veins.scale.y=1+.12*Math.sin(t*4);
    turret.rotation.y+=reduced?0:Math.pow(Math.max(0,Math.sin(t*3+e.id)),30)*.28*Math.sin(t*45);
    eyes.forEach((eye,i)=>{
      const w=i ? 0.52 : type==='watcher'?1.6:1;
      const blink=reduced?0:Math.pow(Math.max(0,Math.sin(t*2.35+e.id+i)),48);
      eye.scale.set(w,w*(1-.98*blink),1);
    });
    if(type==='maw')body.scale.setScalar(1+(e.shade?.growth??0)*.085);
    return !isHidden(e);
  };
}
