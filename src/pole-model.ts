import * as THREE from 'three';
import { CONFIG } from './config';
import { clamp01 } from './melee-shape';
import { miniature, circle } from './miniature';
import type { Operation } from './operation';
import { FLARE, flareDelay, flareShots, POLE, poleMount, poleSalvo, hasPack, hatch, jammed, reactor } from './pole-shape';
import type { Enemy, Point, Portal } from './simulation';

const ink=0x101d31,tyre=0x22334a,steel=0x526882,frost=0xaccdde,snow=0xeaf9ff,
  sky=0x1688e2,ice=0x44f6ff,gold=0xffae26,hot=0xff5627;
const glow=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
const ease=(x:number)=>{const u=clamp01(x);return u*u*(3-2*u);};
const colors=[0xf15c39,0xef5244,sky,gold];

function bank(i:number){
  const pivot=new THREE.Group(),pod=new THREE.Group(),at=poleMount(i);
  pivot.position.set(at.x,3.13,at.z);pivot.add(pod);
  const color=colors[i];
  pod.add(miniature('pole/bank'+i,m=>{
    m.block(ink,0,0,0,3.14,2.32,3.74,.28,.13);
    m.block(snow,0,0,-.17,3.17,2.36,2.67,.26,.14);
    for(const k of [-1,1]){
      m.block(steel,0,0,k*1.3,3.28,2.46,.42,.18);
      m.block(color,0,0,k*1.36,3.31,2.48,.19,.19);
      m.drum(tyre,1.58*k,0,0,.63,.3,'x');
      m.drum(frost,1.73*k,0,0,.39,.12,'x');
      m.block(frost,1.28*k,1.17,0,.15,.16,2.33);
    }
    for(let j=0;j<=i;j++)m.block(tyre,(j-i/2)*.4,1.191,0,.22,.04,1.18);
    for(let x=-1;x<=1;x++)for(const y of [-.5,.5]){
      m.drum(steel,x*.94,y,1.91,.461,.53,'z',12);
      m.drum(ink,x*.94,y,2.18,.372,.05,'z',12);
      m.drum(tyre,x*.94,y,-1.91,.395,.15,'z');
    }
  }));
  const tips=miniature('pole/tips'+i,m=>{
    for(let x=-1;x<=1;x++)for(const y of [-.5,.5]){
      m.loft('z',x*.94,y,0,color,[[2.18,circle(.27,10)],[2.43,circle(.23,10)],[2.61,circle(.068,10),snow]]);
    }
  },glow);
  const damage=miniature('pole/damage',m=>{
    m.block(tyre,0,1.21,0,2,.1,1.8,.18);
    for(let j=-2;j<=2;j++)m.block(hot,j*.36,1.27,0,.19,.04,1.25);
  },glow);
  pod.add(tips,damage);damage.visible=false;
  return {at,pivot,pod,damage,tips};
}

export function buildPole(){
  const body=new THREE.Group(),turret=new THREE.Group(),gun=new THREE.Group(),powerGuns=new THREE.Group();
  body.name='pole';
  const hull=miniature('pole/hull',m=>{
    m.block(ink,0,1.05,0,8.42,1.74,13.41,.95,.23);
    m.block(steel,0,1.85,0,8.83,.62,13.38,.68,.16);
    m.block(snow,0,2.13,0,8.78,.26,13.23,.63,.09);
    for(const k of [-1,1]){
      m.block(tyre,0,1.13,k*6.7,7.07,.59,.58,.15);
      m.block(tyre,0,2.32,k*4.32,1.83,.31,3.62,.25);
      for(let j=0;j<6;j++)m.block(steel,0,2.54,k*(3.05+j*.42),1.66,.11,.18);
      for(const h of [-1,1]){
        const x=k*4.16,z=h*3.95;
        m.block(ink,x,.9,z,1.62,1.86,5.99,.35,.21);
        for(let j=-5;j<=5;j++)m.block(tyre,x,1.78,z+.49*j,1.7,.27,.36,.04);
        for(let j=-2;j<=2;j++){
          const start=m.vertices;
          m.drum(steel,x+.77*k,.88,z+j*1.03,.52,.18,'x');
          m.drum(ink,x+.88*k,.88,z+j*1.03,.31,.14,'x');
          m.wheel(start,z+j*1.03,.88,.52,4.16);
          m.block(gold,x*.68+j*.33,1.48,h*6.98,.17,.15,.08);
        }
        m.block(frost,x,2,z,1.52,.36,5.38,.22,.1);
        m.block(sky,x,2.2,z,1.34,.12,1.05);
        const rail=k*FLARE.mountX,base=h*FLARE.mountZ;
        m.block(ink,rail,2.39,base,.55,.39,1.42,.08);
        for(let j=0;j<4;j++){
          const tube=base+(j-1.5)*.32;
          m.drum(steel,rail,2.56,tube,.152,.21,'y',8);
          m.drum(gold,rail,FLARE.mountY,tube,.097,.05,'y',8);
        }
        m.drum(tyre,k*2.67,2.53,h*3.31,1.46,.63);
      }
    }
    m.block(snow,0,2.86,6.01,4.3,1.23,1.56,.49,.16);
    m.block(ink,0,2.95,6.46,4.35,.57,.91,.25);
    for(const k of [-1,1])m.block(sky,k*.98,2.99,6.85,1.68,.38,.13,.05);
    m.drum(ink,0,2.74,0,2.25,1.1,'y',12);
    m.drum(steel,0,3.44,0,1.94,.42);
    m.drum(tyre,0,4.12,0,.64,1.68);
  });
  const lights=miniature('pole/beacons',m=>{
    for(const k of [-1,1]){
      m.block(ice,k*2.94,2.29,6.59,1.25,.33,.23);
      for(let j=0;j<5;j++)m.block(gold,k*(2.34+j*.35),2.32,-6.25,.16,.07,.55);
      for(const h of [-1,1])m.block(ice,4.71*k,2.04,5.88*h,.31,.21,.91);
    }
  },glow);
  hull.add(lights);body.add(hull);
  const dishes=new THREE.Group(),disk=miniature('pole/dish',m=>{
    m.loft('y',0,0,0,frost,[[-1.03,circle(.49,28)],[-.58,circle(1.57,28),steel],
      [.26,circle(2.48,28),sky],[.42,circle(2.48,28),frost],[.46,circle(2.32,28),snow],
      [.06,circle(1.91,28),sky],[-.49,circle(1.09,28)],[-.64,circle(.35,28),ink]]);
    m.drum(ink,0,.31,0,.105,1.97);
    m.drum(gold,0,1.29,0,.32,.47);
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6;
      m.drum(steel,2.37*Math.sin(a),.43,2.37*Math.cos(a),.081,.15);
    }
  });
  const signal=miniature('pole/signal',m=>{
    m.drum(ice,0,1.56,0,.245,.19);
    m.drum(ice,0,-.46,0,.96,.063);
  },glow);
  disk.add(signal);dishes.add(disk);body.add(dishes);dishes.position.y=5.41;
  const core=miniature('pole/core',m=>{
    m.drum(hot,0,3.66,0,1.91,.58);
    m.drum(gold,0,4.03,0,1.39,.33);
    m.drum(snow,0,4.25,0,.86,.16);
  },glow);core.visible=false;body.add(core);
  const sides=[-1,1].map(k=>{
    const gen=miniature('pole/capacitor',m=>{
      m.block(ink,0,0,0,2.46,1.18,2.4,.22);
      for(const x of [-.66,0,.66]){
        m.drum(gold,x,.42,0,.32,1.92,'z');
        m.drum(steel,x,.42,.7,.344,.22,'z');m.drum(steel,x,.42,-.7,.344,.22,'z');
      }
    });
    gen.position.set(k*3.57,2.51,0);
    const plate=miniature('pole/plate',m=>{
      m.block(frost,0,0,0,.62,.97,2.43,.12);
      m.block(sky,0,.49,0,.64,.09,1.65);
    });
    plate.position.set(k*1.99,3.06,0);body.add(gen,plate);
    return {k,gen,plate};
  });
  const banks=Array.from({length:4},(_,i)=>{
    const b=bank(i),rack=miniature('pole/support',m=>{
      m.block(steel,-.9,.8,0,2.05,.49,.72);
      m.drum(ink,0,.73,0,.39,1.45);
      m.drum(gold,0,1.29,0,.44,.29);
      m.block(tyre,0,.15,0,1.3,.31,1.42,.17);
    });
    rack.rotation.y=i%2?0:Math.PI;body.add(rack,b.pivot);
    return {...b,rack};
  });
  function brace(u:number){
    for(const {at,rack} of banks)rack.position.set(Math.sign(at.x)*(4.06+1.9*u),1.03*(1-u),at.z*1.34);
  }
  const repair=miniature('pole/hatch',m=>{
    m.block(ink,0,0,0,1.81,.24,1.81,.21);
    m.block(gold,0,.15,0,1.46,.06,.39);m.block(gold,0,.15,0,.39,.06,1.46);
  },glow);repair.visible=false;body.add(repair);
  function enter(p:Portal,t:number,angle:number,reduced:boolean){
    const u=1-p.remaining/CONFIG.waves.warning,travel=reduced?0:-6.2*(1-ease(u/.86));
    body.rotation.y=angle;body.position.set(Math.sin(angle)*travel,0,Math.cos(angle)*travel);
    body.visible=true;lights.visible=u>.21;signal.visible=u>.56;
    dishes.rotation.y=reduced?0:t*.047;disk.rotation.x=.43;
    dishes.position.y=3.26+2.15*ease((u-.21)/.58);
    brace(ease((u-.76)/.24));
    for(const q of banks)q.pod.rotation.x=-.27*ease((u-.38)/.62);
  }
  function update(e:Enemy,op:Operation,reduced:boolean){
    const b=op.pole!,t=op.tick,g=poleSalvo(op),o=b.order;
    const lift=g?ease((t-g.start)/57)*(1-ease((t-g.end)/34)):0;
    body.position.set(0,0,0);lights.visible=true;body.visible=true;
    brace(op.phase===1?1:o?.action==='orbit'?lift:0);
    const open=reactor(op),down=!b.hp[4]||open;
    dishes.position.set(0,down?3.28:5.41,down?-1.94:0);
    dishes.rotation.y=down?Math.PI:reduced?0:t*.047;
    disk.rotation.x=down?1.28:.43+lift*.29;
    signal.visible=!jammed(op)&&!open;
    core.visible=open;core.scale.y=reduced?1:1+.053*Math.sin(t*.21);
    repair.visible=b.fixing>=0;
    if(repair.visible){
      const i=hatch(b.fixing),pt=poleMount(i);
      repair.position.set(pt.x,5.43,pt.z);
      repair.scale.setScalar(reduced?1:1+.11*Math.sin(t*.19));
    }
    const f=b.flare,targets=f?.targets.length??0;
    const age=f?t-f.start:0,last=targets?flareDelay(targets,flareShots(targets)-1):0;
    const defence=targets?ease((age-FLARE.burst)/21)*(1-ease((age-last)/26)):0;
    for(const [i,q] of banks.entries()){
      const broken=!b.hp[i],active=!!o&&(i===0?o.action==='trace':i===1?['curtain','divide'].includes(o.action):hasPack(o.action,op.phase));
      const raise=i>=2?Math.max(lift,defence):lift;
      const firing=active||i>=2&&defence>0;
      const aim=g?Math.atan2(g.center.x-e.x,g.center.z-e.z)-e.bodyAngle:0;
      const sway=Math.atan2(Math.sin(aim),Math.cos(aim));
      q.pivot.rotation.y=broken?0:raise*(firing?Math.max(-.51,Math.min(.51,sway)):.16*Math.sign(q.at.x));
      q.pod.rotation.x=broken ? 0.17 : -.27-(firing?1.02:.26)*raise;
      q.pod.rotation.z=broken ? 0.37*Math.sign(q.at.x) : 0;
      const shot=i>=2&&b.guided.find(r=>r.slot>=FLARE.firstSlot&&t-r.start<12&&
        (r.slot%2===i-2||!b.hp[i^1]));
      const recoil=shot ? 1-(t-shot.start)/12 : active&&g&&t>=g.fire?Math.max(0,Math.cos((t-g.fire)*.63)):0;
      q.pod.position.y=broken?-.43:reduced?0:-.16*recoil;
      q.damage.visible=broken;q.tips.visible=!broken;
    }
    for(const [j,q] of sides.entries()){
      q.gen.visible=!!b.hp[5+j];
      const u=op.pending===3&&op.changingUntil?ease(1-(op.changingUntil-t)/60):0;
      q.plate.visible=op.phase!==3&&u<1;
      q.plate.position.set(q.k*(1.99+(reduced?0:u*6)),3.06+Math.sin(Math.PI*u)*2-3*u,0);
      q.plate.rotation.z=q.k*u*4;
    }
  }
  const shock=new THREE.Mesh(new THREE.RingGeometry(.95,1,64),new THREE.MeshBasicMaterial({
    transparent:true,depthWrite:false,color:ice,toneMapped:false}));
  shock.rotation.x=-Math.PI/2;shock.visible=false;body.add(shock);
  // Derive each burst from wreck age, including for a client joining midway.
  const cloud=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),
    new THREE.MeshLambertMaterial({flatShading:true,toneMapped:false}),84);
  const puff=new THREE.Object3D(),tint=new THREE.Color();
  cloud.frustumCulled=false;cloud.visible=false;body.add(cloud);
  function burst(age:number,reduced:boolean){
    cloud.count=0;
    for(let i=0;i<84;i++){
      const small=i<24,chip=i>=60,j=small?i%6:i-24;
      const start=small ? 0.51+.58*Math.floor(i/6) : POLE.rupture;
      const seed=(j*11%19)/19,a=j*2.4;
      const t=(age-start-(chip?0:seed*.17))/(small ? 0.76 : chip ? 0.97 : 1.17);
      if(t<0||t>=1||reduced&&(chip||i%3!==0))continue;
      const at=small?banks[Math.floor(i/6)].at:{x:0,z:0};
      const radius=(reduced ? 0.54 : 1)*(small?1.72:chip?14:6.42)*(.11+.89*seed)*Math.sqrt(t);
      const y=chip?2+(.72+seed)*14*t-19*t*t:2.36+(small?2.93:6.4)*t*(.54+seed);
      if(y<0)continue;
      puff.position.set(at.x+Math.sin(a)*radius,y,at.z+Math.cos(a)*radius);
      const r=chip ? 0.17*(1-t) : (.61+.6*seed)*(small?1.1:1.97)*Math.sin(Math.PI*Math.sqrt(t));
      puff.scale.set(r,chip?r*4:r*1.24,r);
      puff.rotation.set(a+t*1.68,a,chip?-a:t*2.16);
      puff.updateMatrix();cloud.setMatrixAt(cloud.count,puff.matrix);
      const heat=t+.35*((j*5%17)/17)-.06;
      const color=chip?i%3?ice:gold:heat<.22?0xfffacc:heat<.39?gold:heat<.55?hot:heat<.63?0xb13624:heat<.81?0x394356:0x708396;
      cloud.setColorAt(cloud.count++,tint.setHex(color));
    }
    cloud.visible=cloud.count>0;cloud.instanceMatrix.needsUpdate=true;
    if(cloud.instanceColor)cloud.instanceColor.needsUpdate=true;
  }
  function retire(_e:Point,age:number,reduced:boolean){
    const hit=age-POLE.rupture,u=ease(hit/1.37);
    repair.visible=false;lights.visible=false;signal.visible=false;core.visible=true;
    brace(1-ease(age));body.visible=true;body.position.set(0,0,0);
    hull.position.y=-.72*ease(age/2);hull.rotation.z=reduced?0:.13*ease(age);
    const fall=ease((age-1.63)/1.53);
    dishes.position.set(0,3.28-2.13*fall,-1.94-4.18*fall);
    dishes.rotation.y=Math.PI;disk.rotation.x=1.28+1.98*fall;
    for(const [i,q] of banks.entries()){
      const f=clamp01((age-.51-i*.58)/1.15),k=Math.sign(q.at.x);
      q.tips.visible=false;q.damage.visible=true;
      q.pivot.position.set(q.at.x+k*f*(reduced?0:3.8),3.13-3.2*f+(reduced?0:2.52*Math.sin(f*Math.PI)),q.at.z);
      q.pivot.rotation.z=reduced?0:k*f*3.78;q.pivot.visible=f<1;
    }
    const v=clamp01(hit/1.15);
    shock.visible=!reduced&&v>0&&v<1;shock.position.y=.49;shock.material.opacity=1-v;
    shock.scale.setScalar((2+v*18)/Math.max(.03,1-u));
    core.visible=hit<.13;core.scale.setScalar(1);
    burst(age,reduced);cloud.scale.setScalar(1/Math.max(.14,1-u));
    body.scale.setScalar(1-u);
  }
  return {body,turret,gun,powerGuns,vents:undefined,update,enter,retire};
}
