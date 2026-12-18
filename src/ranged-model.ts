import * as THREE from 'three';
import { rigScale, sizes } from './boss-size';
import { miniature } from './miniature';
import { clamp01 } from './melee-shape';
import { FAN, GATE, RACK, fanIndex, fanRay, gatePanel, redirect, socket, type Gunner } from './ranged-shape';
import type { Operation } from './operation';
import type { Enemy } from './simulation';

const steel=0x536981,ink=0x101b2d,rim=0xbfd9ed,orange=0xff761f,ice=0x5defff,pink=0xff53ac;
const lit=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
export function buildGunner(kind:Gunner){
  const body=new THREE.Group(),turret=new THREE.Group(),gun=new THREE.Group(),powerGuns=new THREE.Group();
  const scale=rigScale(kind);
  body.scale.set(scale,sizes[kind].height,scale);
  body.name='operation-'+kind;
  const hail=kind==='hail',fan=kind==='squall',x=fan?.9:hail?1.25:1,z=x*(hail?1.28:1.08);
  const paint=fan?0x9e278b:hail?0xd25521:0x246699;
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
    if(kind==='barrier'){
      m.drum(steel,0,.87,0,.68,.43);
      m.block(ink,0,.91,.74,.94,.75,.64,.1);
      m.drum(orange,0,1.3,.77,.33,.08);
      m.drum(ink,0,1.36,.77,.16,.05);
    }
  });
  body.add(hull);
  const updates:((op:Operation,t:number,dead:number,reduced:boolean)=>void)[]=[];
  for(const side of [-1,1]){
    if(fan){
      const bank=new THREE.Group();body.add(bank);bank.position.set(side*FAN.pivot/scale,FAN.y,0);
      bank.add(miniature('fan/housing',m=>{
        m.block(paint,0,0,-.17,.67,.52,1.13,.15,.06);
        m.drum(ink,0,0,.36,.27,.21,'z');
        m.drum(rim,0,0,.47,.22,.07,'z');
      }));
      const heat=miniature('fan/heat',m=>{
        for(let j=0;j<4;j++)m.block(pink,0,.28,-.55+.15*j,.47,.05,.085);
      },lit);
      bank.add(heat);
      const barrels=[0,1].map(()=>{
        const b=miniature('fan/rotor',m=>{
          m.drum(ink,0,0,.8,.12,.72,'z');
          for(let i=0;i<3;i++){
            const a=i*2*Math.PI/3;
            m.drum(rim,.12*Math.cos(a),.12*Math.sin(a),.82,.055,.8,'z');
          }
          m.drum(ink,0,0,FAN.tip/scale-.09,.185,.18,'z');
          m.drum(pink,0,0,FAN.tip/scale-.05,.19,.055,'z');
        });
        bank.add(b);return b;
      });
      updates.push((op,t,dead,reduced)=>{
        const g=op.ranged?.kind==='squall'?op.ranged:undefined;
        const repeat=!!g?.second&&t>=redirect(g);
        bank.rotation.y=g?fanRay(g,fanIndex(g,side,t,repeat),repeat).angle-g.angle:side*.12;
        const raised=op.phase===2?1:op.changingUntil?clamp01(1-(op.changingUntil-t)/48):0;
        barrels[1].position.y=.33*raised;barrels[1].visible=raised>.1;
        const heatLevel=g?clamp01((t-g.start)/60)*clamp01((g.recover-t)/78):0;
        heat.scale.x=Math.max(.01,heatLevel);heat.visible=heatLevel>.05;
        bank.rotation.x=dead*(side>0?.52:.23);
        const elapsed=g?Math.min(g.end,t)-g.start:0;
        const spin=elapsed<FAN.spin?elapsed*elapsed/(2*FAN.spin):elapsed-FAN.spin/2;
        for(const b of barrels)b.rotation.z=reduced?0:side*(spin*.33+Math.min(dead,side>0?.85:.38)*7);
      });
    }else if(!hail){
      const panel=new THREE.Group();body.add(panel);
      panel.add(miniature('gate/panel',m=>{
        m.block(ink,0,0,0,GATE.width/scale,1.46,GATE.depth/scale,.08,.04);
        for(let i=-1;i<=1;i++)m.block(steel,.48*i,0,.09,.44,1.36,.13,.04);
        for(const y of [-.55,.55])m.block(rim,0,y,.14,1.48,.09,.06);
      }));
      const arc=miniature('gate/arc',m=>{
        m.block(0xfffddb,0,.81,0,.22,.1,.32);
        m.block(0xfffddb,0,0,.21,.18,1.48,.06);
      },lit);
      arc.name='gate-arc-'+side;arc.visible=false;panel.add(arc);
      const field=miniature('gate/field',m=>{
        m.block(ice,0,.74,0,GATE.width/scale,.09,.23);
        for(let i=-1;i<=1;i++)m.block(ice,i*.48,0,.17,.12,1.28,.045);
      },lit);panel.add(field);
      const piston=miniature('gate/strut',m=>{
        m.drum(steel,0,0,.52,.165,1.24,'z');
        m.drum(rim,0,0,1.17,.097,.8,'z');
        m.drum(orange,0,0,.96,.17,.14,'z');
      });
      body.add(piston);
      const barrel=miniature('gate/cannon',m=>{
        m.block(paint,0,0,.16,.53,.5,1.13,.12,.04);
        m.drum(steel,0,0,1.17,.19,1.4,'z');
        m.drum(ink,0,0,1.77,.27,.36,'z');
        m.drum(ice,0,0,1.86,.28,.07,'z');
      });
      body.add(barrel);
      updates.push((op,t,dead)=>{
        const g=op.ranged?.kind==='barrier'?op.ranged:undefined;
        const {x,lift,active}=g?gatePanel(g,side,t):{x:side*GATE.width/2,lift:0,active:false};
        panel.position.set(x/scale+side*dead,.18+lift*.69,GATE.z/scale);
        panel.rotation.z=side*dead*1.24;panel.scale.y=.12+.88*lift;
        field.visible=active;
        const hit=t-(arc.userData.tick??-100);
        arc.visible=active&&hit>=0&&hit<12;
        if(arc.visible)arc.position.x=(arc.userData.x*(1-hit/12)+arc.userData.edge*hit/12)/scale;
        piston.position.set(x/scale,.43+lift*.36,0);piston.scale.z=.54+lift*.46;
        barrel.position.set(side*GATE.cannon/scale,GATE.y,0);
        const age=g?t-g.fire-(side<0?24:54):-1;
        barrel.position.z=age>0&&age<12?-.19*Math.sin(age*Math.PI/12):0;
      });
    }else{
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
  }
  function update(e:Enemy,op:Operation,reduced:boolean,death=0){
    for(const pose of updates)pose(op,op.tick,death,reduced);
    hull.position.z=-e.recoil*.08;
  }
  return {body,turret,gun,powerGuns,vents:undefined,update};
}
