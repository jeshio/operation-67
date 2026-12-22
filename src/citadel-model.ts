import * as THREE from 'three';
import { CORE, shieldActive } from './citadel-shape';
import { disabled } from './launch-shape';
import { clamp01 } from './melee-shape';
import { miniature } from './miniature';
import type { Operation } from './operation';
import type { Enemy } from './simulation';

const ink=0x17152a,steel=0x494463,armor=0x786990,trim=0xbab9d6,gold=0xffb438;
const red=0xff3921,hot=0xffecac,blue=0x62eaff;
const light=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
const glass=new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.58,depthWrite:false});
const quarter=Math.PI/2;
export function buildCitadel(){
  const body=new THREE.Group(),turret=new THREE.Group(),gun=new THREE.Group(),powerGuns=new THREE.Group();
  body.name='operation-citadel';
  const chassis=miniature('citadel-base',m=>{
    m.drum(ink,0,.38,0,4.15,.76,'y',16);
    m.drum(steel,0,.78,0,4.08,.37,'y',16);
    m.drum(gold,0,1,0,3.84,.16,'y',16);
    m.drum(ink,0,1.32,0,3.68,.62,'y',16);
    for(let i=0;i<24;i++){
      const a=i*Math.PI/12;
      m.drum(i%3?armor:trim,Math.sin(a)*3.83,1,Math.cos(a)*3.83,.23,.56);
    }
  });
  const drive=miniature('citadel-drive',m=>{
    m.drum(armor,0,1.69,0,3.6,.29,'y',16);
    m.drum(ink,0,1.88,0,3.15,.18,'y',16);
    m.drum(gold,0,2,0,2.76,.12,'y',16);
    m.drum(steel,0,2.12,0,2.58,.22,'y',16);
  });
  const core=miniature('citadel-heart',m=>{
    m.drum(red,0,2.93,0,1.29,1.63,'y',12);
    for(const y of [2.7,3.06,3.42,3.8])m.drum(hot,0,y,0,1.32,.12,'y',12);
    m.drum(0xff6229,0,3.94,0,1.11,.22);
    m.drum(hot,0,4.09,0,.78,.16);
  },light);
  // Match the exposed heart to the boss bar, even when the driver is
  // close enough for the gun housing to obscure the centre of the tower.
  const exposed=miniature('citadel-exposed',m=>{
    m.drum(0x36ffc0,0,3.48,0,1.34,1.54,'y',12);
    for(const y of [3.32,3.72,4.12])m.drum(0xf1ffdd,0,y,0,1.36,.13,'y',12);
    m.drum(0xeaffc4,0,4.51,0,1.1,.48);
    for(let i=0;i<24;i++){
      const yaw=i*Math.PI/12;
      m.drum(0x59ffbf,Math.sin(yaw)*3.83,1.22,Math.cos(yaw)*3.83,.26,.17);
    }
  },light);
  exposed.name='citadel-exposed';
  exposed.visible=false;
  body.add(chassis,drive,core,exposed);
  const stations=Array.from({length:4},(_,i)=>{
    const mount=new THREE.Group();
    const barrel=miniature('citadel-beamer',m=>{
      m.block(ink,0,2.23,2.81,1.98,.83,1.9,.4,.1);
      m.block(steel,0,2.51,3.07,1.6,1.15,1.88,.26,.17);
      m.drum(ink,0,2.51,3.95,.62,1.09,'z');
      m.drum(gold,0,2.51,4.24,.67,.26,'z');
      m.drum(ink,0,2.51,4.42,.55,.19,'z');
      for(const side of [-1,1]){
        m.block(trim,.69*side,2.94,3.03,.36,.47,1.62,.11,.07);
        m.block(gold,.69*side,3.18,3.43,.3,.04,.42);
      }
      for(let j=0;j<4;j++)m.block(ink,0,3.11,2.45+j*.27,.79,.08,.14);
    });
    const lens=miniature('citadel-lens',m=>{
      m.drum(red,0,2.51,CORE.tip,.43,.045,'z');
      m.drum(hot,0,2.51,CORE.tip+.035,.25,.03,'z');
      m.block(red,0,3.18,3.54,.78,.12,.25);
    },light);
    barrel.add(lens);
    const lock=miniature('citadel-clamp',m=>m.block(gold,0,2.12,3.04,.85,.46,.72,.12,.08));
    lock.rotation.y=quarter/2;
    mount.add(barrel,lock);drive.add(mount);mount.rotation.y=i*quarter;
    return {barrel,lens,lock};
  });
  const plates=Array.from({length:12},(_,i)=>{
    const hinge=new THREE.Group(),plate=miniature('citadel-vane',m=>{
      m.block(steel,0,.68,0,.83,1.64,.48,.11,.07);
      m.block(armor,0,1.44,0,.89,.58,.72,.13,.09);
      m.block(gold,0,1.73,0,.57,.08,.52,.06);
      m.block(ink,0,.75,.25,.42,1.12,.12);
      m.block(red,0,.95,.32,.17,.67,.04);
    });
    hinge.rotation.y=(i+.5)*Math.PI/6;hinge.add(plate);drive.add(hinge);
    return plate;
  });
  // Two shuttered bays and the antenna are fixed to the hull, independent
  // of the rotating emitters. Damage stays visible even between attacks.
  const bays=[-1,1].map(side=>{
    const door=miniature('citadel-bay',m=>{
      m.block(ink,0,.74,4.04,1.69,1.36,.28,.09);
      for(let j=0;j<4;j++)m.block(steel,0,.28+j*.28,4.2,1.42,.21,.13);
      m.block(gold,0,1.37,4.18,1.57,.13,.19);
    });
    const weld=miniature('citadel-weld',m=>m.block(red,0,0,0,1.72,.19,.12),light);
    weld.position.set(0,.73,4.34);weld.rotation.z=.59;
    door.add(weld);door.rotation.y=.32*side;body.add(door);return weld;
  });
  const dish=miniature('citadel-dish',m=>{
    m.drum(steel,0,.85,0,.105,1.7);
    m.drum(trim,0,1.68,0,.55,.22,'z');
    m.drum(blue,0,1.68,.11,.4,.08,'z');
    m.drum(ink,0,1.68,.31,.09,.36,'z');
  });
  dish.position.set(-2.77,1.4,-2.51);body.add(dish);
  const shields=Array.from({length:6},(_,i)=>{
    const frame=new THREE.Group(),panel=miniature('citadel-screen',m=>{
      m.block(blue,0,1.94,4.27,2.08,3.12,.12,.04);
      m.block(0xffffff,0,3.56,4.27,2.1,.14,.2);
    },glass);
    frame.rotation.y=(i>2?-1:1)*quarter+(i%3-1)*.5;frame.add(panel);body.add(frame);return panel;
  });
  const flash=miniature('citadel-fade',m=>m.drum(hot,0,.4,0,1,.07,'y',32),glass);
  body.add(flash);
  function update(_e:Enemy,op:Operation,reduced:boolean,death=0){
    const f=op.fort;if(!f)return;
    const t=op.tick,a=op.attack,open=!!a&&t>=a.end;
    const lift=op.phase>=2?1:op.changingUntil?clamp01(1-(op.changingUntil-t)/96):0;
    drive.rotation.y=f.angle;
    drive.position.y=.37*lift-1.5*clamp01((death-.32)*3);
    stations.forEach(({barrel,lens,lock},i)=>{
      const extend=reduced||!a?0:clamp01(1-(t-a.start-(i%2)*8)/10);
      barrel.position.z=-.64*extend;
      barrel.position.y=-.37*lift-1.9*clamp01((death-i*.065)*4);
      lens.visible=!!a&&!open&&death===0&&(a.kind!=='salvo'||t<a.fire+CORE.step*i+6);
      lock.visible=lift<1;lock.position.y=lift*.9;
    });
    plates.forEach((plate,i)=>{
      plate.visible=op.phase<3||i!==0&&i!==11;
      const spread=open?1:op.phase===3 ? 0.54 : 0;
      plate.position.set(0,2.21-.52*spread,1.65+.34*spread);
      plate.rotation.x=.76*spread+.54*death;
    });
    bays[0].visible=disabled(op,2);bays[1].visible=false;
    dish.rotation.z=disabled(op,0)?1.24:death;
    dish.rotation.y=disabled(op,0)||reduced?1:t/53;
    shields.forEach((p,i)=>p.visible=shieldActive(op)&&(!disabled(op,1)||i%3!==1));
    core.position.y=(open ? 0.63 : op.phase===3 ? 0.32 : 0)-3*clamp01((death-.68)*3.4);
    exposed.visible=open&&death===0;
    core.visible=!exposed.visible&&death<.96;
    flash.visible=death>.75;flash.scale.setScalar(Math.max(.01,(death-.74)*23));
  }
  return {body,turret,gun,powerGuns,vents:undefined,update};
}
