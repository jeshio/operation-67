import * as THREE from 'three';
import { buildPole } from './pole-model';
import { buildHurricane } from './hurricane-model';
import { buildSquall } from './squall-model';
import { buildVise } from './vise-model';
import { rigScale, sizes } from './boss-size';
import { CONFIG } from './config';
import { circle, miniature } from './miniature';
import { clamp01 } from './melee-shape';
import { RACK, pursuitCount, pursuitStep, socket, type Gunner } from './ranged-shape';
import type { Operation } from './operation';
import type { Enemy, Point, Portal } from './simulation';

const steel=0x526681,ink=0x101929,rim=0x9bafbd,paint=0xd4471d,orange=0xff7924,ivory=0xffedba;
const lit=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
const ease=(n:number)=>{const x=clamp01(n);return x*x*(3-2*x);};
const scale=rigScale('hail');
const bay=socket(1,1),mount=Math.abs(bay.x)*scale;
const top=RACK.y*sizes.hail.height;
function cassette(side:number){
  const frame=new THREE.Group();
  const box=miniature('thunder/cassette',m=>{
    m.block(ink,0,-.71,0,2.68,1.39,3.39,.21,.11);
    m.block(paint,0,-.61,0,2.73,1.11,3.44,.22,.09);
    m.block(steel,0,-.1,0,2.72,.28,3.45,.22,.08);
    for(const k of [-1,1]){
      m.block(rim,0,-.75,k*1.7,2.33,.23,.1);
      m.block(ink,k*1.36,-.7,0,.095,.65,2.9);
      for(let j=-3;j<=3;j++)m.block(orange,k*1.42,-.69,j*.39,.05,.42,.17);
    }
    for(let i=0;i<9;i++){
      const at=socket(i,3),x=(at.x-Math.sign(at.x)*Math.abs(bay.x))*scale,z=(at.z-bay.z)*scale;
      m.drum(ink,x,.04,z,.407,.21,'y',12);
      m.drum(rim,x,.15,z,.359,.07,'y',12);
      m.drum(ink,x,.19,z,.301,.05,'y',12);
    }
  });
  const hunter=miniature('thunder/hunter',m=>{
    m.loft('y',0,0,0,ink,[[0,circle(.31,10)],[.19,circle(.31,10),ivory],[.27,circle(.3,10),0xff2918],[.55,circle(.21,10)],[.83,circle(.04,10)]]);
  },lit);
  hunter.visible=false;frame.add(hunter);
  const rows=[0,1,2].map(i=>{
    const z=(socket(i*3,3).z-bay.z)*scale;
    const cover=miniature('thunder/shutter/'+side,m=>{
      m.block(ink,-side*1.32,0,0,2.64,.13,1.04,.09,.035);
      m.block(paint,-side*1.32,.07,0,2.54,.17,.94,.09,.045);
      for(const k of [-1,1])m.block(orange,-side*1.32+k*.97,.17,0,.12,.06,.79);
      m.block(ivory,-side*1.32,.18,0,1.14,.06,.2);
    });
    cover.position.set(side*1.32,.34,z);
    const rounds=miniature('thunder/tips',m=>{
      for(let i=-1;i<=1;i++){
        const x=i*.36*scale;
        m.loft('y',x,0,0,ivory,[[0,circle(.235,10)],[.2,circle(.23,10)],[.36,circle(.14,10),orange],[.52,circle(.04,10),0xff3413]]);
      }
    },lit);
    rounds.position.z=z;
    frame.add(cover,rounds);
    return {cover,rounds};
  });
  frame.add(box);
  frame.position.set(side*mount,top-.72,bay.z*scale);
  return {side,frame,rows,hunter};
}

// The first battery is a short eight-wheel city carrier. Tube positions
// and the launch origins use the same local grid.
export function buildGunner(kind:Gunner,variant=1){
  if(kind==='squall')return buildSquall(variant);
  if(kind==='barrier')return buildVise(variant);
  if(variant===2)return buildHurricane();
  if(variant===3)return buildPole();
  const body=new THREE.Group(),turret=new THREE.Group(),gun=new THREE.Group(),powerGuns=new THREE.Group();
  body.name='operation-hail';
  const hull=miniature('thunder/hull',m=>{
    m.block(ink,0,.84,0,4.84,1.33,7.1,.51,.11);
    m.block(steel,0,1.36,0,5.39,.41,6.88,.45,.13);
    m.block(paint,0,1.84,2.47,4.91,1.31,1.98,.39,.16);
    m.block(ink,0,2.46,2.51,4.52,1.22,1.64,.37,.13);
    m.block(paint,0,3.06,2.47,4.66,.26,1.83,.37,.1);
    m.block(ink,0,1.05,3.49,5.36,.44,.48,.18);
    m.block(steel,0,1.59,3.46,2.35,.8,.22,.12);
    for(let i=-4;i<=4;i++)m.block(ink,i*.223,1.61,3.6,.145,.56,.07);
    for(const k of [-1,1]){
      m.block(0x256580,k*1.01,2.53,3.328,1.74,.71,.12,.06);
      m.block(0x8bd2e3,k*1.01,2.79,3.401,1.61,.09,.03);
      m.block(steel,k*1.61,3.23,2.47,.83,.12,1.21,.16);
      m.block(ink,k*2.39,1.41,-.32,.9,.31,5.97,.14);
      for(const z of [-2.54,-.82,.88,2.56]){
        const start=m.vertices;
        m.drum(ink,k*2.47,.76,z,.76,.82,'x',12);
        m.drum(steel,k*2.89,.76,z,.49,.08,'x',12);
        m.drum(paint,k*2.95,.76,z,.29,.1,'x');
        m.wheel(start,z,.76,.76,2.47);
      }
      for(let j=0;j<4;j++)m.block(j%2?ink:ivory,k*(1.32+j*.34),1.09,3.74,.32,.29,.05);
      m.drum(steel,k*1.49,1.9,-.34,.83,.87,'y',12);
    }
    m.block(ink,0,1.96,-2.83,4.44,.91,1.16,.21,.1);
    for(let j=-5;j<=5;j++)m.block(steel,j*.34,2.43,-2.79,.21,.14,.97);
    m.drum(steel,0,3.43,2.39,.18,.74);
  });
  const lamps=miniature('thunder/lights',m=>{
    for(const k of [-1,1]){
      m.block(0xfff8c7,k*1.8,1.67,3.47,.85,.28,.09);
      m.block(0xff3d10,k*2,1.56,-3.43,.52,.21,.08);
    }
  },lit);
  const radar=miniature('thunder/sensor',m=>{
    m.block(ink,0,0,0,1.58,.65,.55,.11,.08);
    m.block(orange,0,.31,0,1.43,.13,.47);
    m.drum(0x51eafa,0,0,.29,.251,.12,'z',12);
    for(const k of [-1,1])m.block(ivory,k*.53,0,.29,.18,.34,.1);
  });
  const vents=miniature('thunder/heat',m=>{
    for(let j=-5;j<5;j++)m.block(0xff6411,.17+j*.34,2.48,-2.79,.13,.07,.91);
    for(const k of [-1,1])m.block(0xffc82f,k*1.46,3.32,2.49,1,.13,.89,.05);
  },lit);
  const legs=[-1,1].map(side=>{
    const leg=miniature('thunder/leg',m=>{
      for(const z of [-2.12,1.31]){
        m.block(steel,0,1.12,z,1.5,.31,.51);
        m.drum(ink,0,.73,z,.24,1.27);
        m.drum(orange,0,.97,z,.28,.41);
        m.block(ink,0,.1,z,1.01,.2,.89,.18);
      }
    });
    hull.add(leg);return (u:number)=>leg.position.set(side*(2.06+1.28*u),.77*(1-u),0);
  });
  const banks=[cassette(-1),cassette(1)];
  hull.add(lamps,radar,vents,...banks.map(q=>q.frame));body.add(hull);
  function enter(p:Portal,t:number,angle:number,reduced:boolean){
    const u=1-p.remaining/CONFIG.waves.warning;
    body.visible=reduced||u>.04;body.rotation.y=angle;
    const travel=reduced?0:-3*(1-ease(u/.91));
    body.position.set(Math.sin(angle)*travel,0,Math.cos(angle)*travel);
    hull.position.y=reduced?0:.065*Math.sin(23*u);
    radar.position.set(0,3.14+.76*ease(u),2.39);radar.rotation.y=reduced?0:t*.086;
    for(const leg of legs)leg(0);
    vents.visible=false;
    for(const bank of banks)for(const row of bank.rows)row.rounds.visible=false;
  }
  function update(e:Enemy,op:Operation,reduced:boolean){
    const t=op.tick,g=op.ranged?.kind==='hail'?op.ranged:undefined,locks=op.thunder?.locks;
    const lift=g?ease((t-g.start)/30)*ease((g.recover-t)/24):0;
    body.visible=true;body.position.set(0,0,0);
    hull.position.y=0;hull.rotation.x=reduced?0:e.recoil*.039;
    radar.position.set(0,3.9,2.39);
    radar.rotation.y=reduced?0:g&&locks&&t<g.fire?Math.atan2(g.center.x-e.x,g.center.z-e.z)-g.angle:.93*Math.sin(t*.054);
    vents.visible=!!g&&t>=g.end;
    if(vents.visible)vents.scale.x=reduced?1:.95+.05*Math.cos(t*.29);
    for(const leg of legs)leg(lift);
    const count=locks?pursuitCount(op.phase,locks.length):0;
    for(const {frame,side,rows,hunter} of banks){
      const active=g&&(side<0||g.rows===3||count>1);
      const rise=active?lift:0;
      frame.position.y=top-.72+.72*rise;
      frame.rotation.z=0;
      hunter.visible=false;
      if(g&&locks&&t<g.end){
        const step=pursuitStep(locks.length);
        for(let k=side<0?0:1;k<count;k+=2){
          const remaining=g.fire+k*step-t;
          if(locks[k%locks.length]===null||remaining<=0)continue;
          const feed=k<2?rise:ease((2*step-remaining)/28);
          hunter.position.y=-.68+.89*feed;
          hunter.visible=feed>.42;
          break;
        }
      }
      for(const [i,{cover,rounds}] of rows.entries()){
        const ready=locks?i===1:g?.rows===3?(i===1?side>0:side<0):i===1&&side<0;
        const open=g&&ready?rise*ease((t-g.start-3-i*3)/19):0;
        cover.rotation.z=-side*open*1.67;
        rounds.position.y=-.36+.56*open;
        rounds.visible=!!g&&!locks&&t<g.fire&&open>.47;
      }
    }
  }
  function retire(_e:Point,age:number,reduced:boolean){
    body.visible=true;body.position.set(0,0,0);
    const fall=ease((age-RACK.rupture)/.91);
    hull.rotation.x=0;hull.rotation.z=reduced?0:.11*ease(age/.72);
    hull.position.y=-.44*ease(age/.66)-2.89*fall;
    lamps.visible=age<.34;vents.visible=age<RACK.rupture;
    radar.position.set(0,3.9-2.35*ease(age/1.61),2.39);
    radar.rotation.z=-1.59*ease(age/.82);
    for(const leg of legs)leg(1-ease(age/.83));
    for(const {side,frame,hunter} of banks){
      hunter.visible=false;
      const u=clamp01((age-(side<0 ? .52 : 1.22))/1.36);
      frame.position.x=side*(mount+(reduced?0:2.38*u));
      frame.position.y=top-.52-3.06*u+(reduced?0:Math.sin(Math.PI*u)*1.89);
      frame.rotation.z=side*u*2.54;
    }
  }
  return {body,turret,gun,powerGuns,vents:undefined,enter,update,retire};
}
