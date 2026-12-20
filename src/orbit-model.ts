import * as THREE from 'three';
import { circle, miniature, type Miniature } from './miniature';

const night=0x0c1024,iron=0x283452,steel=0x667ca0,rim=0xa3c4db,ivory=0xf4f5e5;
const copper=0xfca54a,light=0x85fff9,core=0xd294ff;
const paints=[0xf44d24,0x22badc,0xffb42d,0x9963ff];
const tau=Math.PI*2;

// Broken ring and feet, inset into the dorsal armour of the orbital key.
function crest(m:Miniature,r:number,y:number){
  const p=(a:number,d:number):[number,number,number]=>[Math.sin(a)*d*r,y,-Math.cos(a)*d*r];
  for(let i=-13;i<13;i++){
    const a=i*.193,b=a+.193;
    m.face(core,p(a,1),p(a,.72),p(b,.72),p(b,1));
  }
  for(const side of [-1,1])m.block(core,side*r*.74,y,r*.75,r*.62,.035,r*.23);
}

export function orbitalKey(armor:THREE.Material,lit:THREE.Material){
  const root=new THREE.Group(),clamps:THREE.Group[]=[];
  root.add(miniature('omega-keel',m=>{
    m.loft('y',0,0,0,iron,[[-2.8,circle(1.92,12)],[-1.41,circle(3.52,12),steel],
      [-.88,circle(3.66,12),night],[.84,circle(3,12)],[1.35,circle(2.78,12),ivory]]);
    for(const y of [-1.24,-.54,.51,1.05])m.drum(y===.51?copper:night,0,y,0,3.42-.32*y,.22,'y',24);
    m.drum(rim,0,1.56,0,2.89,.36,'y',24);
    m.drum(night,0,1.83,0,2.59,.24,'y',24);
    m.drum(iron,0,1.97,0,2.09,.22,'y',24);
  },armor),miniature('omega-keel-fire',m=>{
    m.drum(core,0,-.89,0,3.62,.24,'y',24);
    m.drum(light,0,1.81,0,2.74,.115,'y',32);
    crest(m,1.73,2.12);
  },lit));
  for(let i=0;i<8;i++){
    const arm=new THREE.Group(),hinge=new THREE.Group();root.add(hinge);hinge.rotation.y=i*tau/8;
    hinge.add(arm);arm.position.set(0,-.35,2.76);clamps.push(arm);
    arm.add(miniature('omega-clamp',m=>{
      m.block(steel,0,0,.95,1.33,1.28,2.76,.26,.13);
      m.block(night,0,.61,1.1,1.46,.43,2.16,.19);
      m.block(ivory,0,.96,1.18,1.2,.38,2.28,.21,.09);
      m.block(copper,0,1.16,1.83,1.08,.04,.32);
      m.drum(night,0,-.11,2.15,.57,1.65,'x',10);
      m.block(iron,0,-.72,2.39,1.32,1.24,1,.18);
      m.block(rim,0,-1.52,2.15,1.14,.53,1.34,.21,.11);
    },armor));
  }
  return {root,clamps};
}

function weapon(m:Miniature,i:number){
  for(const side of [-1,1]){
    if(i===0){ // Alpha's twin rail barrels.
      const x=side*1.18;
      m.block(iron,x,.53,2.12,1.2,1.38,3.9,.3,.15);
      m.block(paints[0],x,1.29,1.83,1.08,.34,3,.19,.11);
      m.drum(steel,x,.57,4.24,.4,2.55,'z',10);
      m.drum(night,x,.57,5.39,.53,1.28,'z',10);
      m.drum(copper,x,.57,5.64,.55,.27,'z',10);
      m.drum(iron,x,.57,6.04,.3,.05,'z',10);
    }else if(i===1){ // Beta folds two full-height shield leaves around the bow.
      const x=side*1.6;
      m.block(night,x,.45,3.74,3.13,3.2,1.44,.47,.16);
      m.block(ivory,x,.63,4.18,2.84,3.2,1.07,.33,.19);
      m.block(steel,x,.55,4.7,2.56,2.42,.24,.12);
      m.block(paints[1],x,.56,4.82,1.94,2.35,.13);
      m.block(paints[1],x,2.26,4.23,1.94,.09,.7);
      m.drum(iron,x+side*1.45,.38,3.75,.36,3.78);
    }else if(i===2){
      m.block(night,side*1.67,1.02,2.1,2.08,1.47,3.64,.32);
      for(let n=0;n<3;n++)for(let j=0;j<2;j++){
        const x=side*(1.24+j*.84),z=1.05+n*1.05;
        m.drum(steel,x,1.94,z,.42,.7);
        m.drum(paints[i],x,2.31,z,.28,.1);
      }
    }else{
      m.drum(iron,side*1.77,1.34,2.14,.39,2.1);
      m.drum(rim,side*1.77,2.25,2.14,.67,.5);
      m.drum(paints[i],side*1.77,2.66,2.14,.46,.6);
      m.block(steel,side*2.31,1.29,2.41,.26,3.46,1.14,.12,.08);
    }
  }
}

export function machine(i:number,armor:THREE.Material,lit:THREE.Material,hot:THREE.Material){
  const root=new THREE.Group(),paint=paints[i],wings:THREE.Group[]=[];
  root.add(miniature('omega-unit-'+i,m=>{
    m.block(night,0,-.39,0,5.1,1.94,6.9,.92,.3);
    m.block(steel,0,.08,0,5.42,1.33,6.44,1.06,.18);
    m.block(iron,0,.73,-.47,4.81,1.22,5.08,.91,.27);
    m.block(ivory,0,1.34,-.58,3.93,.65,4.88,.7,.22);
    m.block(paint,0,1.67,-1,1.48,.14,4.05,.24);
    for(const s of [-1,1]){
      m.block(iron,s*2.31,.78,-.53,.7,.86,4.52,.21,.12);
      for(let n=0;n<6;n++)m.block(rim,s*2.32,1.21,-2.21+.56*n,.54,.085,.16);
      m.drum(steel,s*2.6,.1,-1,.8,1.19,'x',10);
      m.block(paint,s*2.05,-.6,2.54,1.47,.84,1.61,.43,.14);
    }
    weapon(m,i);
    m.drum(night,0,1.8,-.73,1.48,.46,'y',12);
    m.drum(rim,0,2.05,-.73,1.29,.1,'y',12);
    m.drum(iron,0,2.18,-.73,1.04,.21,'y',12);
  },armor),miniature('omega-signal-'+i,m=>{
    m.drum(paint,0,2.14,-.73,1.24,.12,'y',16);
    m.drum(0xffffff,0,2.29,-.73,.69,.12,'y',12);
    m.block(light,0,.53,3.5,1.03,.26,.25);
    if(i===1)for(const s of [-1,1])m.block(light,s*1.6,.78,4.91,1.88,.18,.1);
    if(i===0)for(const s of [-1,1])m.drum(0xffbe51,s*1.18,.57,6.09,.25,.07,'z');
  },hot));
  for(const side of [-1,1]){
    const wing=new THREE.Group();wings.push(wing);root.add(wing);
    wing.position.set(side*2.39,.1,-.99);
    wing.scale.x=side;
    wing.add(miniature('omega-drive-'+i,m=>{
      m.block(night,1.04,0,0,2.24,.91,1.64,.26);
      m.drum(steel,1.24,.25,0,.17,2.1,'x');
      m.drum(iron,2.03,0,0,1.13,2.83,'y',12);
      m.drum(paint,2.03,.9,0,1.2,.48,'y',12);
      m.drum(ivory,2.03,1.38,0,1.15,.69,'y',12);
      m.drum(night,2.03,1.76,0,.82,.14,'y',12);
      for(let j=-2;j<=2;j++)m.block(steel,2.03,1.88,j*.26,1.17,.05,.11);
      m.drum(night,2.03,-1.28,0,1.17,.45,'y',12);
      m.drum(rim,2.03,-1.62,0,.95,.28,'y',12);
      m.block(paint,2.03,.65,-1.59,1.26,1.2,1.93,.4,.14);
    },armor),miniature('omega-burner',m=>{
      m.drum(light,2.03,-1.71,0,1,.19,'y',12);
      m.drum(core,2.03,.29,0,1.15,.22,'y',12);
    },lit));
  }
  return {root,wings};
}
