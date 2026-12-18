import * as THREE from 'three';
import { buildSquall } from './squall-model';
import { buildVise } from './vise-model';
import { rigScale, sizes } from './boss-size';
import { miniature } from './miniature';
import { clamp01 } from './melee-shape';
import { RACK, socket, type Gunner } from './ranged-shape';
import type { Operation } from './operation';
import type { Enemy } from './simulation';

const steel=0x536981,ink=0x101b2d,rim=0xbfd9ed,orange=0xff761f;
const lit=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
export function buildGunner(kind:Gunner,variant=1){
  if(kind==='squall')return buildSquall(variant);
  if(kind==='barrier')return buildVise(variant);
  const body=new THREE.Group(),turret=new THREE.Group(),gun=new THREE.Group(),powerGuns=new THREE.Group();
  const scale=rigScale(kind);
  body.scale.set(scale,sizes[kind].height,scale);
  body.name='operation-'+kind;
  const x=1.25,z=x*1.28,paint=0xd25521;
  const hull=miniature('battery/'+kind,m=>{
    m.block(ink,0,.36,0,1.8*x,.52,1.91*z,.25,.06);
    m.block(paint,0,.62,0,1.61*x,.32,1.87*z,.18,.07);
    for(const side of [-1,1]){
      const track=side*(x-.19);
      m.block(ink,track,.32,0,.42,.57,2*z,.13,.04);
      for(let i=-4;i<=4;i++)m.block(steel,track,.61,i*z*.21,.43,.095,.13);
      m.block(paint,track,.67,-z*.39,.46,.17,z,.09,.04);
      m.block(rim,track,.76,-z*.56,.42,.04,.14);
      m.block(0xffe282,track,.56,z,.25,.15,.04);
    }
    m.block(ink,0,.79,-.1,1.28,.17,1.36,.22);
    for(let i=-2;i<=2;i++)m.block(steel,.17*i,.88,-.61,.09,.08,.26);
  });
  body.add(hull);
  const updates:((op:Operation,t:number,dead:number,reduced:boolean)=>void)[]=[];
  for(const side of [-1,1]){
    const rack=new THREE.Group();body.add(rack);rack.position.x=side*.71;
    rack.add(miniature('rack/base',m=>{
      m.block(steel,0,0,0,1.23,.68,1.55,.09,.06);
      m.block(paint,0,.29,0,1.24,.13,1.57,.08);
      for(let i=0;i<9;i++){
        const {x,z}=socket(i,3);
        m.drum(ink,x+.71,.36,z,.18,.07);
      }
    }));
    const caps=[0,1,2].map(j=>{
      const cap=miniature('rack/cover',m=>{
        m.block(ink,0,0,0,1.22,.09,.46,.05);
        for(const x of [-.39,0,.39])m.block(orange,x,.065,0,.24,.045,.35);
      });rack.add(cap);cap.position.set(0,.46,.48*(j-1));return cap;
    });
    const rounds=[0,1,2].map(j=>{
      const row=miniature('rack/rounds',m=>{
        for(const x of [-.39,0,.39])m.drum(0xffdf82,x,0,0,.115,.16);
      },lit);rack.add(row);row.position.set(0,.42,.48*(j-1));return row;
    });
    const leg=miniature('rack/leg',m=>{
      m.drum(rim,0,.46,0,.1,.85);
      m.block(ink,0,.12,0,.46,.18,.48,.09);
    });body.add(leg);
    updates.push((op,t,dead)=>{
      const g=op.ranged?.kind==='hail'?op.ranged:undefined;
      const active=g&&(side<0||g.rows===2);
      const lift=g?clamp01((t-g.start)/26)*clamp01((g.recover-t)/42):0;
      rack.position.y=.9+(active?lift:0)*(RACK.y-.5-.9)-dead*.45;
      rack.rotation.z=side*dead*.51;leg.position.set(side*(.99+.54*lift),.44*(1-lift),-1.06);
      caps.forEach((cap,i)=>{
        const open=active?clamp01((t-g.start-5*i)/22)*lift:0;
        cap.scale.x=1-.96*open;cap.position.x=side*.59*open;
        rounds[i].visible=!!active&&open>.5&&t<g.fire&&(g.rows===3||i===(g.rows===1?0:1));
      });
    });
  }
  function update(e:Enemy,op:Operation,reduced:boolean,death=0){
    for(const pose of updates)pose(op,op.tick,death,reduced);
    hull.position.z=-e.recoil*.08;
  }
  return {body,turret,gun,powerGuns,vents:undefined,update};
}
