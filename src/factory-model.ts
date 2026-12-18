import * as THREE from 'three';
import { FACTORY as F, exposed, progress, type Product } from './factory-shape';
import { clamp01 } from './melee-shape';
import { miniature } from './miniature';
import type { Operation } from './operation';
import type { Enemy } from './simulation';

const ink=0x142030,iron=0x516278,steel=0xb4ccd4,paint=0x147d73,top=0x36b39d;
const gold=0xffb823,hot=0xff5725,white=0xf2ffff;
const lit=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});

function workshop(side:number){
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
  const symbols=(['medic','flanker','light'] as Product[]).map(kind=>{
    const mesh=miniature('shop/icon/'+kind,m=>{
      if(kind==='medic'){
        m.block(white,0,0,0,1.14,.08,.37);m.block(white,0,0,0,.37,.09,1.14);
      }else if(kind==='flanker'){
        for(const z of [-.38,.23])for(let j=-3;j<=3;j++)
          m.block(gold,j*.18,0,z+.32-Math.abs(j)*.14,.21,.1,.36);
      }else m.drum(gold,0,0,0,.39,.11,'y',6);
    },lit);
    machine.add(mesh);return {kind,mesh};
  });
  machine.add(base,tracks,turret);root.add(machine);
  function update(op:Operation,t:number,dead:number,reduced:boolean){
    const g=op.production?.cycle;
    const l=g?.kind==='batch'?g.lines.find(q=>q.side===side):undefined;
    const fold=g?.kind==='batch'?clamp01((g.recover-t)/F.fold):0;
    const lift=l&&g?clamp01((t-g.start+1)/18)*fold:0;
    root.visible=!!l&&lift>0;
    if(!l||!g||!root.visible)return;
    const moving=exposed(l,t),u=progress(l,t);
    belt.scale.x=lift;belt.position.set(side*(2.92+1.62*lift),0,F.bayZ);
    shutter.position.set(side*3.05,1.27+lift*1.08,F.bayZ);
    tread.position.x=side*((moving&&!reduced?(t%14)/14:0)-.5)*.31;
    const broken=l.result==='stopped';
    joint.position.set(side*F.hingeX,1.4,F.hingeZ);
    joint.rotation.z=broken?side*1.58:0;
    joint.scale.setScalar(broken?.56:moving?1:lift);
    target.visible=moving;target.scale.setScalar(l.hits?1.35:1);
    torch.position.y=.29;torch.rotation.y=-side*(broken?.08:.52+u*.34);
    spark.visible=moving&&!reduced&&t%7<5;
    machine.visible=l.result==='pending'&&t>=l.start&&!dead;
    machine.position.set(side*(4.16+.99*u),.73,F.bayZ);
    tracks.visible=u>=.32;turret.visible=u>=.65;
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
  const crane=new THREE.Group();
  crane.position.set(0,3,-.23);
  crane.add(miniature('shop/crane',m=>{
    m.drum(iron,0,.85,0,.4,1.74);
    m.block(ink,0,1.57,-.91,1.11,.9,1.48,.12);
    for(const y of [1.45,1.96])m.block(gold,0,y,2.64,.47,.16,5.5);
    for(let i=0;i<8;i++)m.block(gold,0,1.72,.36+i*.66,.28,.49,.14);
    m.block(ink,0,1.75,5.22,.61,.77,.52,.06);
  }));
  const load=miniature('shop/load',m=>{
    m.drum(ink,0,.73,0,.045,1.46);
    m.block(iron,0,0,0,1.1,.55,1.1,.06);
    m.block(gold,0,.26,0,.34,.13,1.13);
  });
  crane.add(load);body.add(crane);
  function update(e:Enemy,op:Operation,reduced:boolean,death=0){
    const t=op.tick,g=op.production?.cycle;
    for(const shop of shops)shop.update(op,t,death,reduced);
    stacks.forEach(({tube,lamp},i)=>{
      const fall=clamp01((death-i*.28)*1.8);
      tube.scale.y=1-.92*fall;tube.rotation.z=(i?1:-1)*fall*.59;
      lamp.visible=!death&&(op.phase===2||op.variant===2||g?.kind==='batch'&&g.lines.some(l=>l.side===(i?1:-1)));
    });
    crane.visible=op.variant===2;
    if(crane.visible&&g?.kind==='batch'){
      const [a,b]=g.lines;
      const l=b&&t>=b.start-F.supply?b:a;
      const swing=clamp01(1-(l.start-t)/F.supply);
      crane.rotation.y=l.side*1.39*(swing-(l===a?0:1-swing));
      load.visible=t<l.start;load.position.set(0,.11-1.16*swing,5.18);
    }else{crane.rotation.y=0;load.visible=false;}
    deck.position.y=-death*.62;
  }
  return {body,turret,gun,powerGuns,vents:undefined,update};
}
