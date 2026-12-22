import * as THREE from 'three';
import { harbourHeight } from './district-height';
import { DOCK as D, fireJet, loadAt, progressAt, vulnerableCable } from './arsenal-shape';
import { CONFIG } from './config';
import { workshop } from './factory-model';
import { portContainer } from './hurricane-model';
import { clamp01 } from './melee-shape';
import { miniature } from './miniature';
import type { Operation } from './operation';
import type { Enemy, Portal, Point } from './simulation';

const black=0x111a27,iron=0x344355,rim=0x9da8b5,paint=0xd64c13,orange=0xff8122,gold=0xffbe2f,
  ivory=0xffebbb,red=0xff3617,glass=0x45edff;
const lit=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
const up=new THREE.Vector3(0,1,0),forward=new THREE.Vector3(0,0,1);

function crawler(side:number){
  const unit=miniature('arsenal/truck',m=>{
    m.block(black,0,1,0,1.42,1.73,6.78,.33,.2);
    m.block(iron,0,1.92,0,1.53,.36,6.97,.21,.08);
    for(let i=-5;i<=5;i++)m.block(black,0,2.12,i*.563,1.44,.17,.43,.08);
    for(let k=-2;k<=2;k++){
      const start=m.vertices;
      m.drum(rim,0,.89,k*1.27,.614,1.51,'x',12);
      m.drum(black,0,.89,k*1.27,.52,1.56,'x',12);
      m.drum(paint,0,.89,k*1.27,.34,1.6,'x',12);
      m.drum(rim,0,.89,k*1.27,.14,1.65,'x');
      m.wheel(start,k*1.27,.89,.614,3.76);
    }
  });
  const guard=miniature('arsenal/fender',m=>{
    m.block(orange,0,2.25,-1.94,1.45,.28,2.41,.2,.09);
    for(let i=0;i<4;i++)m.block(black,0,2.41,-2.77+i*.57,1.28,.09,.23);
  });
  unit.userData.axleSide=side;
  unit.add(guard);
  return {unit,guard,side};
}
function turretPod(i:number){
  const pod=miniature('arsenal/pod',m=>{
    m.drum(black,0,-.44,0,1.04,.42,'y',12);
    m.drum(rim,0,-.26,0,.91,.14,'y',12);
    m.block(orange,0,.06,0,1.68,.76,1.71,.28,.14);
    m.block(black,0,.13,.64,1.21,.68,1.06,.14,.09);
    m.block(iron,0,.48,-.32,1.25,.16,.75,.1);
    for(let j=-1;j<=1;j++)m.block(black,j*.36,.58,-.34,.18,.06,.54);
    for(const k of [-1,1]){
      m.drum(black,k*.31,0,1.19,.173,.91,'z');
      m.drum(rim,k*.31,0,1.5,.203,.2,'z');
      m.block(ivory,k*.74,.27,0,.19,.17,1.04);
    }
  });
  const flash=miniature('arsenal/flash',m=>{
    for(const k of [-1,1])m.drum(0xffe893,k*.31,0,1.98,.24,.82,'z');
  },lit);
  pod.add(flash);
  if(i===2)pod.scale.setScalar(1.18);
  return {pod,flash};
}
function hoist(){
  const root=new THREE.Group();
  const mast=miniature('arsenal/mast',m=>{
    m.drum(black,0,3.33,0,1.14,1,'y',12);
    m.drum(gold,0,3.86,0,.91,.26,'y',12);
    m.drum(iron,0,4.98,0,.64,2.1);
    for(let i=-1;i<=1;i++)m.drum(orange,0,4.96+i*.72,0,.69,.24);
    m.block(black,0,6.08,0,1.63,1.17,1.68,.23,.13);
    m.block(orange,0,6.46,0,1.45,.53,1.69,.27,.09);
  });
  const beam=miniature('arsenal/jib',m=>{
    for(const side of [-1,1]){
      for(const y of [-.35,.35])m.block(gold,side*.43,y,.5,.17,.18,1);
      for(let j=0;j<=7;j++)m.block(paint,side*.43,0,j/7,.16,.79,.025);
      m.block(black,side*.44,.47,.5,.11,.11,1);
    }
    for(let j=0;j<=7;j++)m.block(orange,0,.33,j/7,.97,.14,.02);
  });
  const tip=miniature('arsenal/winch',m=>{
    m.block(black,0,0,0,1.33,1.04,1.18,.14,.08);
    m.drum(gold,0,0,0,.44,1.47,'x');
    m.drum(iron,0,0,0,.24,1.53,'x');
  });
  const line=miniature('arsenal/cables',m=>{
    for(const k of [-1,1])m.drum(black,k*.36,.5,0,.058,1);
    m.drum(red,0,.5,0,.078,1);
  },lit);
  const clamp=miniature('arsenal/clamp',m=>{
    m.block(black,0,0,0,2.42,.52,1.45,.13,.09);
    for(let j=-2;j<=2;j++)m.block(gold,j*.46,.26,0,.21,.08,1.37);
    for(const side of [-1,1])m.block(orange,side, -.33,0,.27,.49,1.6);
  });
  const press=miniature('arsenal/press',m=>{
    m.drum(iron,0,.41,0,1.56,.8,'y',12);
    m.drum(orange,0,.11,0,1.78,.22,'y',12);
    m.drum(black,0,1.08,0,1.12,.74,'y',12);
    for(let i=0;i<12;i++)m.drum(gold,1.39*Math.cos(i*Math.PI/6),.81,1.39*Math.sin(i*Math.PI/6),.113,.19);
  });
  const boxes=[0,1,2].map(id=>portContainer({id,w:6,d:2}));
  const arc=miniature('arsenal/weld',m=>m.drum(glass,0,0,.5,.18,1,'z'),lit);
  const direction=new THREE.Vector3(),at=new THREE.Vector3();
  const coils=Array.from({length:10},()=>{
    const scrap=miniature('arsenal/scrap',m=>m.block(rim,0,0,0,.38,.47,.82,.05));
    root.add(scrap);return scrap;
  });
  root.add(mast,beam,tip,clamp,line,press,arc,...boxes);
  const pivot=new THREE.Vector3(0,6.1,0),rest=new THREE.Vector3(0,6.43,-3.37);
  function update(e:Point&{bodyAngle:number},op?:Operation){
    const t=op?.tick??0,m=op?.arsenal?.load;
    const attached=!!m&&!m.cut&&(m.mode==='swing'||m.mode==='throw'&&t<m.fire);
    const load=m?.cargo&&loadAt(m,t),u=m?progressAt(t,m.start,m.fire-m.start):0;
    const local=(p:Point,y:number)=>at.set(p.x-e.x,y+harbourHeight(p.x,p.z)-harbourHeight(e.x,e.z),p.z-e.z).applyAxisAngle(up,-e.bodyAngle);
    press.visible=m?.mode==='press'||m?.mode==='magnet';
    arc.visible=m?.mode==='weld'&&t>=m.fire;
    line.visible=clamp.visible=attached||press.visible;
    tip.position.copy(rest);
    if(load&&m?.cargo){
      const mesh=boxes[m.cargo.id%3],{w,d}=m.cargo;
      mesh.position.copy(local(load,load.y));
      mesh.scale.set(Math.max(w,d)/6,1,Math.min(w,d)/2);
      mesh.rotation.y=(w>d?0:Math.PI/2)-e.bodyAngle;
      if(attached){
        const reach=progressAt(t,m.start,16);
        tip.position.copy(mesh.position).setY(Math.max(7,mesh.position.y+3.81)).lerp(rest,(1-reach)**2);
        clamp.position.copy(mesh.position).y+=2.33;
        clamp.position.lerp(tip.position,1-reach);
      }else{
        const release=m.cut??loadAt(m,m.fire);
        tip.position.copy(local(release,release.y+3.81)).lerp(rest,progressAt(t,m.cut?.at??m.fire,22));
      }
    }
    boxes.forEach((box,i)=>box.visible=!!m?.cargo&&i===m.cargo.id%3);
    if(press.visible&&m){
      const slam=m.mode==='press';
      const y=slam?4.72*(1-progressAt(t,m.fire-16,16)**3)+3.8*progressAt(t,m.fire+6,24):3.73;
      const reach=Math.min(progressAt(t,m.start,21),progressAt(m.end-t,0,17));
      if(slam)press.position.copy(local(m.target,y));
      else press.position.set(0,y,4.2);
      press.position.lerp(rest,(1-reach)**2);
      press.scale.setScalar(.08+.92*reach);
      tip.position.copy(press.position).y=6.43+1.77*reach;
      clamp.position.copy(press.position).y+=1.64*reach;
    }
    const length=tip.position.y-clamp.position.y;
    line.scale.y=Math.max(.01,length);line.position.copy(clamp.position);
    if(m?.mode==='weld'){
      const end=local(fireJet(m,t),.16);
      tip.position.set(end.x*.31,4.87,end.z*.31).lerp(rest,1-progressAt(t,m.start,18));
      direction.subVectors(end,tip.position);
      arc.position.copy(tip.position);arc.scale.z=direction.length();
      arc.quaternion.setFromUnitVectors(forward,direction.normalize());
    }
    for(const [i,chip] of coils.entries()){
      chip.visible=m?.mode==='magnet'&&u<1;
      if(!chip.visible)continue;
      const phase=(i*.84+u*3.7),r=(1-u)*6+1.6;
      chip.position.set(Math.cos(phase)*r,.36+u*3.72,4.2+Math.sin(phase)*r);
      chip.rotation.set(phase,phase,phase);
    }
    direction.subVectors(tip.position,pivot);
    beam.position.copy(pivot);beam.scale.z=direction.length();
    beam.quaternion.setFromUnitVectors(forward,direction.normalize());
    if(m?.cut)line.visible=clamp.visible=false;
  }
  return {root,update};
}

export function buildArsenal(){
  const body=new THREE.Group(),turret=new THREE.Group(),gun=new THREE.Group(),powerGuns=new THREE.Group();
  body.name='operation-arsenal';
  const deck=miniature('arsenal/deck',m=>{
    m.block(black,0,.97,0,7.49,1.49,6.88,.65,.18);
    m.block(paint,0,1.81,0,7.76,1.55,6.56,.55,.19);
    m.block(iron,0,2.53,-.26,7.38,.31,5.97,.58,.13);
    m.block(orange,0,2.78,.5,4.71,1.33,3.66,.39,.18);
    m.block(black,0,3.11,1.84,4.3,1.16,1.79,.32,.13);
    for(let j=-2;j<=2;j++)m.block(0x37869c,j*.73,3.14,2.727,.62,.65,.11);
    m.block(orange,0,3.8,1.87,4.49,.22,1.94,.36,.07);
    m.block(black,0,.81,3.45,6.46,.88,.43,.12,.09);
    for(let j=-6;j<=6;j++)m.block(j%2?gold:iron,j*.457,.93,3.68,.35,.47,.11);
    for(const k of [-1,1]){
      m.block(iron,k*3.61,1.73,.03,1.61,1.54,2.18,.17);
      m.block(black,k*3.64,2.51,.03,1.73,.21,2.61,.1);
      for(let j=-2;j<=2;j++)m.block(orange,k*3.64,2.65,j*.49,1.47,.12,.21);
      m.block(orange,k*2.67,2.39,-2.05,1.61,1.6,2.3,.32,.15);
      m.drum(black,k*2.67,3.36,-2.05,.79,.46,'y',12);
      m.block(iron,k*2.61,1.84,2.67,2.53,.52,2.03,.24);
      m.block(ivory,k*1.88,2.13,3.14,.41,.26,.85);
      for(let j=0;j<4;j++)m.block(rim,k*(.36+j*.4),1.95,3.29,.18,1.22,.13);
    }
    m.block(black,0,2.62,-2.16,3.22,.62,1.99,.23,.11);
    for(let j=-4;j<=4;j++)m.block(iron,j*.34,2.99,-2.2,.18,.11,1.66);
  });
  const core=miniature('arsenal/core',m=>{
    for(let i=-4;i<=4;i++)m.block(i%2?red:gold,i*.36,1.89,3.39,.19,1.06,.16);
    for(let j=-4;j<=4;j++)m.block(gold,j*.34,3.11,-2.2,.16,.12,1.66);
    for(const k of [-1,1])m.drum(red,k*2.67,3.8,-2.05,.57,.57);
  },lit);
  const sensor=miniature('arsenal/lights',m=>{
    for(let j=-2;j<=2;j++)m.block(glass,j*.73,3.28,2.79,.54,.23,.09);
    for(const k of [-1,1])m.block(0xfff4bc,k*2.22,1.57,3.49,.57,.31,.17);
  },lit);
  const cable=miniature('arsenal/release',m=>{
    m.drum(0x3fffc3,0,0,0,.69,.35,'z',12);
    m.drum(black,0,0,.19,.41,.12,'z');
    for(const k of [-1,1])m.block(0x3fffc3,k*.57,0,0,.19,.13,1.21);
  },lit);
  cable.position.set(-1.34,2.12,3.94);
  const crane=hoist(),shops=[workshop(-1),workshop(1)],trucks=[crawler(-1),crawler(1)];
  const pods=[0,1,2].map(turretPod);
  const pipes=[-1,1].map(side=>{
    const tube=miniature('arsenal/smokestack',m=>{
      m.drum(iron,0,1.12,0,.58,2.25,'y',12);
      for(let i=0;i<5;i++)m.drum(i%2?orange:ivory,0,.42+i*.37,0,.62,.3,'y',12);
      m.drum(black,0,2.21,0,.7,.26,'y',12);
      m.drum(red,0,2.35,0,.53,.04,'y',12);
    });
    tube.position.set(side*D.pipeX,3.48,D.pipeZ);return tube;
  });
  for(const {unit,side} of trucks)unit.position.x=side*3.76;
  for(const [i,{pod}] of pods.entries())pod.position.set(i===2?0:i?3.19:-3.19,i===2?4.4:2.72,i===2?2.97:3.39);
  body.add(deck,core,sensor,cable,crane.root,...pipes,...trucks.map(o=>o.unit),...pods.map(o=>o.pod),...shops.map(o=>o.root));
  function enter(p:Portal,t:number,a:number,reduced:boolean){
    const u=clamp01(1-p.remaining/CONFIG.waves.warning),d=reduced?0:-6*(1-u)**2;
    body.visible=u>.02;body.rotation.y=a;body.position.set(d*Math.sin(a),0,d*Math.cos(a));
    for(const shop of shops)shop.root.visible=false;
    pods[2].pod.visible=cable.visible=core.visible=false;
    crane.update({...p,bodyAngle:a});
    crane.root.scale.y=.38+.62*u;
    for(const [i,pipe] of pipes.entries())pipe.scale.y=clamp01(u*2.1-.42*i);
  }
  function update(e:Enemy,op:Operation,reduced:boolean){
    const a=op.arsenal!,t=op.tick;
    body.visible=true;body.position.set(0,0,0);body.rotation.y=e.bodyAngle;
    crane.root.scale.y=1;crane.update(e,op);
    cable.visible=!!a.load&&vulnerableCable(a.load,t);
    core.visible=a.hot>t||a.boost>t&&t%24<14;
    for(const pipe of pipes)pipe.scale.y=1;
    for(const [i,{unit,guard}] of trucks.entries()){
      guard.visible=a.parts[i+2].hp>0;
      unit.position.y=guard.visible&&!reduced ? 0.034*Math.sin(a.travel*9) : 0;
    }
    for(const [i,{pod,flash}] of pods.entries()){
      const part=a.parts[i===2?4:i],state=a.guns[i];
      const rise=part.hp?1:clamp01(1-(part.until-t)/(i===2?D.forge:115));
      pod.visible=rise>.04;
      pod.position.y=(i===2?4.4:2.72)-(1-rise)*(i===2?1.8:.95);
      pod.scale.y=rise*(i===2?1.18:1);
      pod.rotation.y=state.angle-e.bodyAngle;
      flash.visible=!!state.fired&&t-state.fired<5&&!reduced;
    }
    for(const shop of shops)shop.update(op,t,0,reduced);
  }
  function retire(e:Point,age:number,reduced:boolean){
    const fall=progressAt(age,D.rupture,1.12);
    body.visible=true;body.position.set(0,-.52*clamp01(age)-4.25*fall,0);
    body.rotation.z=reduced?0:.16*clamp01(age);
    sensor.visible=age<.3;cable.visible=false;
    core.visible=age<D.rupture;
    for(const shop of shops)shop.root.visible=false;
    crane.update({...e,bodyAngle:body.rotation.y});
    crane.root.rotation.x=-1.31*progressAt(age,.46,1.67);
    for(const [i,pipe] of pipes.entries()){
      pipe.rotation.z=(i?1:-1)*1.79*progressAt(age,.68+i*.6,1.17);
      pipe.position.y=3.48-2.71*progressAt(age,1.38+i*.59,.83);
    }
    for(const [i,{pod,flash}] of pods.entries()){
      flash.visible=false;pod.position.y=(i===2?4.4:2.72)-3*progressAt(age,.17+i*.35,.97);
    }
  }
  return {body,turret,gun,powerGuns,vents:undefined,enter,update,retire};
}
