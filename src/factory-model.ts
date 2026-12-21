import * as THREE from 'three';
import { CONFIG, ENEMY_META } from './config';
import { buildTankModel } from './tank-model';
import { enemyModelScale } from './tank-shape';
import { dockTank, FIREBOX, FACTORY as F, shopOffset, exposed, progress, type DockTank, type Product } from './factory-shape';
import { clamp01 } from './melee-shape';
import { miniature } from './miniature';
import type { Operation } from './operation';
import type { Enemy, Point, Portal } from './simulation';

const ink=0x142030,iron=0x516278,steel=0xb4ccd4,paint=0x147d73,top=0x36b39d;
const gold=0xffb823,hot=0xff5725,white=0xf2ffff;
const lit=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});

const finishes=new Map<DockTank,THREE.MeshStandardMaterial>();
export function workshop(side:number){
  const root=new THREE.Group();
  const belt=miniature('shop/belt',m=>{
    m.block(ink,0,.39,0,3.24,.28,2.3,.12);
    for(const z of [-1,1]){
      m.block(gold,0,.62,z,3.24,.2,.2);
      for(let i=-3;i<=3;i++)m.block(ink,i*.43,.74,z,.19,.05,.22);
    }
  });
  const tread=miniature('shop/tread',m=>{
    for(let i=-4;i<=4;i++)m.drum(iron,i*.31,.58,0,.14,1.8,'z');
  });
  belt.add(tread);root.add(belt);
  const shutter=miniature('shop/door',m=>{
    m.block(ink,0,0,0,.23,1.5,2.12);
    for(let i=-2;i<=2;i++)m.block(steel,.02,.28*i,0,.3,.22,2);
    m.block(gold,0,-.71,0,.36,.13,2.13);
  });
  root.add(shutter);
  const joint=new THREE.Group();
  const arm=miniature('shop/arm',m=>{
    m.block(ink,0,0,0,.91,.42,1.18,.08);
    m.drum(steel,0,.23,0,.65,.23);
    m.drum(ink,0,.39,0,.56,.14);
    m.drum(gold,0,.52,0,.48,.14);
  });
  const target=miniature('shop/target',m=>{
    m.drum(hot,0,.66,0,.37,.15);
    for(const p of [-1,1]){
      m.block(white,p*.62,.69,0,.36,.1,.15);m.block(white,0,.69,p*.62,.15,.1,.36);
    }
  },lit);
  const torch=miniature('shop/torch',m=>{
    m.block(gold,0,0,-.88,.31,.29,1.78,.05);
    m.drum(ink,0,-.31,-1.61,.23,.77);
    m.drum(steel,0,-.75,-1.61,.11,.22);
  });
  const spark=miniature('shop/weld',m=>m.drum(0x88faff,0,-.95,-1.61,.23,.27),lit);
  torch.add(spark);joint.add(arm,target,torch);root.add(joint);
  const machine=new THREE.Group();
  const base=miniature('shop/product-base',m=>{
    m.block(paint,0,.42,0,1.21,.6,1.52,.19,.06);
    m.block(iron,0,.76,0,1.12,.17,1.23,.1);
  });
  const tracks=miniature('shop/product-tracks',m=>{
    for(const x of [-.78,.78]){
      m.block(ink,x,.34,0,.48,.55,1.96,.13);
      for(let i=-3;i<=3;i++)m.block(iron,x,.63,i*.25,.44,.08,.14);
    }
  });
  const turret=miniature('shop/product-top',m=>{
    m.block(top,0,1,0,1.07,.39,.95,.17);
    m.drum(ink,0,1,.99,.12,1.22,'z');
  });
  const symbols=(['medic','light'] as Product[]).map(kind=>{
    const mesh=miniature('shop/icon/'+kind,m=>{
      if(kind==='medic'){
        m.block(white,0,0,0,1.14,.08,.37);m.block(white,0,0,0,.37,.09,1.14);
      }else m.drum(gold,0,0,0,.39,.11,'y',6);
    },lit);
    machine.add(mesh);return {kind,mesh};
  });
  machine.add(base,tracks,turret);root.add(machine);
  let kit:{kind:DockTank;model:ReturnType<typeof buildTankModel>}|undefined;
  function update(op:Operation,t:number,dead:number,reduced:boolean){
    const g=op.production?.cycle;
    const l=g?.kind==='batch'?g.lines.find(q=>q.side===side):undefined;
    const fold=g?.kind==='batch'?clamp01((g.recover-t)/F.fold):0;
    const lift=l&&g?clamp01((t-g.start+1)/18)*fold:0;
    root.position.set(op.arsenal?side*shopOffset.x:0,op.arsenal ? 0.25 : 0,op.arsenal?shopOffset.z:0);
    root.visible=!!l&&lift>0;
    if(!l||!g||!root.visible)return;
    const moving=exposed(l,t),u=progress(l,t);
    belt.scale.x=lift;belt.position.set(side*(2.92+1.62*lift),0,F.bayZ);
    shutter.position.set(side*3.05,1.27+lift*1.08,F.bayZ);
    tread.position.x=side*((moving&&!reduced?(t%14)/14:0)-.5)*.31;
    const broken=l.result==='stopped';
    joint.position.set(side*F.hingeX,1.4,F.hingeZ);
    joint.rotation.z=broken?side*1.58:0;
    joint.scale.setScalar(broken ? 0.56 : moving?1:lift);
    target.visible=moving;target.scale.setScalar(l.hits?1.35:1);
    if(op.arsenal)target.position.y=.33;
    torch.position.y=.29;torch.rotation.y=-side*(broken ? 0.08 : 0.52+u*.34);
    spark.visible=moving&&!reduced&&t%7<5;
    machine.visible=l.result==='pending'&&t>=l.start&&!dead;
    machine.position.set(side*(4.16+.99*u),.73,F.bayZ);
    if(dockTank(l.product)){
      if(kit?.kind!==l.product){
        if(kit)machine.remove(kit.model.body,kit.model.turret);
        const kind=l.product;
        if(!finishes.has(kind))finishes.set(kind,new THREE.MeshStandardMaterial({color:ENEMY_META[kind].color}));
        kit={kind,model:buildTankModel(kind,false,finishes.get(kind)!,0,false)};
        machine.add(kit.model.body,kit.model.turret);
      }
      machine.scale.setScalar(enemyModelScale(l.product));
      base.visible=u<.29;
      tracks.visible=turret.visible=false;
      kit.model.body.visible=!base.visible;
      kit.model.turret.visible=u>=.6;
      kit.model.turret.scale.y=clamp01((u-.6)*6.7);
    }else{
      tracks.visible=u>=.32;turret.visible=u>=.65;
    }
    for(const {mesh,kind} of symbols){mesh.visible=l.product===kind;mesh.position.y=1.34;}
  }
  return {root,update};
}
export function buildFactory(){
  const body=new THREE.Group(),turret=new THREE.Group(),gun=new THREE.Group(),powerGuns=new THREE.Group();
  body.name='operation-factory';
  const deck=miniature('shop/hull',m=>{
    m.block(ink,0,.57,0,F.width,.97,F.length,.4,.09);
    m.block(paint,0,1.09,0,5.78,.94,5.22,.38,.09);
    for(const s of [-1,1]){
      for(let j=-4;j<=4;j++)m.block(iron,s*2.64,.79,.56*j,1.04,.77,.45,.07);
      m.block(ink,s*2.64,1.28,.57,.81,1.64,2.68,.16);
      m.block(top,s*2.64,2.13,.57,.92,.16,2.86,.05);
      m.block(iron,s*1.62,1.63,-1.3,2.12,.92,2.25,.24,.07);
      m.drum(ink,s*1.76,2.17,-1.39,.89,.21);
      m.drum(steel,s*2.76,1.08,2.35,.45,.76,'z');
      m.drum(ink,s*2.76,1.08,2.74,.34,.05,'z');
      for(let j=0;j<4;j++)m.block(gold,s*(.46+j*.5),1.28,2.59,.21,.38,.17);
    }
    m.block(ink,0,1.9,.68,3.84,1.22,2.61,.32,.13);
    m.block(paint,0,2.49,.71,3.94,.38,2.67,.27,.13);
    for(let j=-2;j<=2;j++)m.block(0x84edff,j*.6,2.03,2,.48,.26,.12);
    for(let j=-3;j<=3;j++)m.block(iron,j*.39,2.7,1.26,.23,.08,.79);
    m.drum(ink,0,2.76,-.23,.86,.23);
    m.drum(gold,0,2.92,-.23,.68,.15);
  });
  body.add(deck);
  const shops=[workshop(-1),workshop(1)];
  const stacks=[-1,1].map((s,i)=>{
    body.add(shops[i].root);
    const tube=miniature('shop/stack',m=>{
      m.drum(iron,0,1,0,.55,2);
      for(let j=0;j<4;j++)m.drum(j%2?white:hot,0,.54+j*.4,0,.57,.39);
      m.drum(ink,0,2.03,0,.68,.22);
      m.drum(hot,0,2.15,0,.5,.03);
    });
    tube.position.set(s*1.76,2.12,-1.39);
    const lamp=miniature('shop/gate-lamp',m=>m.block(gold,0,0,0,.51,.19,1.84),lit);
    lamp.position.set(s*2.62,2.24,.61);
    body.add(tube,lamp);return {tube,lamp};
  });
  const copper=0xc0642b;
  const drum=miniature('shop/boiler',m=>{
    m.drum(ink,0,1.4,2.64,1.21,.42,'z',16);
    m.drum(copper,0,1.4,2.84,1.07,.17,'z',16);
    m.drum(ink,0,1.4,2.94,.89,.1,'z',16);
    for(let j=0;j<12;j++){
      const a=j*Math.PI/6;
      m.drum(gold,.98*Math.sin(a),1.4+.98*Math.cos(a),2.97,.075,.09,'z',6);
    }
    for(const k of [-1,1]){
      m.drum(copper,k*1.45,1.57,2.51,.16,1.95);
      m.drum(gold,k*1.45,2.36,2.51,.21,.17);
      m.drum(copper,k*2,2.54,1.42,.18,2.4,'z');
      for(const z of [.43,1.45,2.34])m.drum(gold,k*2,2.54,z,.24,.15,'z');
      m.block(ink,k*2.55,1.5,-1.76,.84,.47,2.02,.15);
      for(let j=0;j<6;j++)m.block(steel,k*2.55,1.75,-2.48+j*.3,.79,.1,.11);
      for(let j=0;j<5;j++){
        const start=m.vertices;
        m.drum(iron,k*3.1,.65,-2+j,.39,.23,'x',10);
        m.wheel(start,-2+j,.65,.39,2.55);
      }
    }
  });
  const fire=miniature('shop/coals',m=>{
    m.drum(hot,0,0,0,.83,.1,'z',16);
    m.drum(gold,0,0,.08,.61,.1,'z',16);
    m.drum(white,0,0,.14,.36,.1,'z',12);
  },lit);
  fire.position.set(0,1.4,3.01);
  const hatch=miniature('shop/grille',m=>{
    m.drum(ink,0,0,0,.9,.19,'z',16);
    for(let i=-3;i<=3;i++)m.block(i%2?steel:iron,i*.21,0,.14,.12,1.51-.065*i*i,.11);
    m.drum(gold,0,0,.22,.31,.12,'z',8);
    m.drum(copper,0,0,.31,.2,.11,'z',8);
  });
  const head=new THREE.Group();
  const housing=miniature('shop/cannon',m=>{
    m.drum(ink,0,-.41,0,.93,.23);
    m.block(paint,0,0,0,2.18,.91,1.7,.32,.1);
    m.block(ink,0,.49,0,1.86,.17,1.4,.22);
    for(let i=-2;i<=2;i++)m.block(i%2?gold:copper,i*.29,.6,0,.17,.1,1.13);
    for(const k of [-1,1]){
      m.drum(iron,1.05*k,0,0,.37,1.26,'z');
      m.drum(gold,1.05*k,0,.6,.39,.15,'z');
    }
  });
  head.add(housing);body.add(head,drum,fire,hatch);
  const barrels=[-1,1].map(side=>{
    const stem=miniature('shop/ramrod',m=>{
      m.drum(iron,0,0,1.46,.24,2.25,'z');
      m.drum(copper,0,0,1.14,.31,.61,'z');
      m.drum(ink,0,0,2.47,.32,.51,'z',8);
      m.drum(gold,0,0,2.63,.34,.12,'z',8);
      m.drum(iron,0,0,2.74,.16,.06,'z');
    });
    const flint=miniature('shop/ramrod-glow',m=>m.drum(gold,0,0,2.79,.15,.08,'z'),lit);
    stem.add(flint);head.add(stem);stem.position.x=.42*side;
    return {side,stem,flint};
  });
  function enter(p:Portal,_t:number,angle:number,reduced:boolean){
    const rise=clamp01(1-p.remaining/CONFIG.waves.warning);
    body.rotation.y=angle;
    body.position.y=reduced?0:-2.35*(1-rise)**2;
    head.position.y=1.65+rise*1.77;
    hatch.position.set(0,1.4,3.29);
    fire.visible=false;
    for(const q of shops)q.root.visible=false;
    for(const {tube} of stacks)tube.scale.y=.18+.82*rise;
  }
  function update(_e:Enemy,op:Operation,reduced:boolean){
    const t=op.tick,a=op.boiler!,g=op.production?.cycle;
    const exposed=a.hot>t,active=g?.kind==='batch'&&t<g.end;
    const lift=op.changingUntil?clamp01(1-(op.changingUntil-t)/72):op.phase===2?1:0;
    body.position.y=reduced?0:.14*Math.sin(lift*Math.PI);
    for(const shop of shops)shop.update(op,t,0,reduced);
    stacks.forEach(({tube,lamp},i)=>{
      tube.scale.y=1+lift*.22;
      lamp.visible=exposed||active&&g.lines.some(l=>l.side===(i?1:-1)&&l.result==='pending');
      lamp.scale.x=!reduced&&a.volley?1+.4*Math.sin(t*.38):1;
    });
    fire.visible=exposed;
    fire.scale.setScalar(reduced?1:1+.09*Math.sin(t*.45));
    const open=exposed?clamp01((a.hot-t)/12):0;
    hatch.position.set(0,1.4+1.84*open,3.29);
    hatch.rotation.z=open*1.26;
    head.position.y=3.42+.24*lift;
    head.rotation.y=a.gun-_e.bodyAngle;
    for(const {side,stem,flint} of barrels){
      const recoil=a.barrel===side&&a.shot?clamp01(1-(t-a.shot)/11):0;
      stem.position.z=-recoil*.43;
      flint.visible=!!a.volley||recoil>.5;
      flint.scale.setScalar(recoil>.5&&!reduced?2:1);
    }
  }
  function retire(_p:Point,age:number,reduced:boolean){
    const fall=clamp01((age-FIREBOX.rupture)/(FIREBOX.clear-FIREBOX.rupture));
    body.position.y=-4.2*fall*fall;body.rotation.z=reduced?0:fall*.21;
    for(const [i,q] of shops.entries()){
      q.root.visible=false;
      const {tube,lamp}=stacks[i];
      lamp.visible=false;
      tube.rotation.z=(i?1:-1)*clamp01((age-.32-i*.46)/.75)**2*1.86;
    }
    for(const {flint} of barrels)flint.visible=false;
    head.position.y=3.42-clamp01(age/1.75)*.78;
    head.rotation.x=.42*clamp01(age/1.5);
    fire.visible=age<FIREBOX.rupture;
    fire.scale.setScalar(1+clamp01(age/FIREBOX.rupture)*.68);
    hatch.position.set(0,1.4+clamp01(age*3)*1.82,3.29);
  }
  return {body,turret,gun,powerGuns,vents:undefined,enter,update,retire};
}
