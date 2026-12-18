import * as THREE from 'three';
import { sizes } from './boss-size';
import { circle, miniature, type XY } from './miniature';
import { clamp01, DISC, RAM, mountedBlade, sawSpec, type Machine } from './melee-shape';
import type { Enemy } from './simulation';
import type { Operation } from './operation';
import { millRig } from './sawmill-rig';

const black=0x132031,rubber=0x253347,steel=0x557086,silver=0xbfdfeb,ice=0xe4fcff;
const paint=0xe54b1e,gold=0xffb42d,hot=0xff5520;
const luminous=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
function teeth(){
  return miniature('saw/carbide',m=>{
    const rim:XY[]=[];
    for(let i=0;i<16;i++)for(const [f,r] of [[0,.62],[.6,DISC.radius],[.65,.65]]){
      const a=(i+f)*Math.PI/8;
      rim.push([r*Math.cos(a),r*Math.sin(a)]);
    }
    m.loft('y',0,0,0,ice,[[-.07,rim],[.07,rim]]);
    m.drum(steel,0,.08,0,.55,.05,'y',24);
    m.drum(black,0,.115,0,.4,.05,'y',16);
    m.drum(gold,0,.15,0,.25,.07);
    for(let i=0;i<6;i++){
      const x=Math.cos(i*Math.PI/3),z=Math.sin(i*Math.PI/3);
      m.drum(black,x*.48,.116,z*.48,.06,.03);
      m.drum(silver,x*.32,.15,z*.32,.038,.03);
    }
    m.drum(black,0,.2,0,.105,.07);
  });
}
function auger(index:number){
  const start=[.58,.45,.32][index],end=[.42,.29,.025][index];
  return miniature('drill/bit/'+index,m=>{
    m.loft('z',0,0,0,steel,[[0,circle(start*.87,16)],[.51,circle(end*.8,16)]]);
    for(let j=0;j<2;j++)for(let i=0;i<12;i++){
      const vertex=(t:number,outer:boolean):[number,number,number]=>{
        const angle=j*Math.PI+t*3.9,r=(start+(end-start)*t)*(outer?1:.74);
        return [Math.cos(angle)*r,Math.sin(angle)*r,.48*t+(outer?.045:0)];
      };
      const u=i/12,v=(i+1)/12;
      m.face(j?ice:gold,vertex(u,false),vertex(u,true),vertex(v,true),vertex(v,false));
      m.face(j?ice:gold,vertex(v,false),vertex(v,true),vertex(u,true),vertex(u,false));
    }
    m.drum(silver,0,0,.025,start,.05,'z',16);
  });
}
export function buildMachine(kind:Machine){
  const saw=kind==='saw',size=sizes[kind].radius,height=sizes[kind].height;
  const body=new THREE.Group(),turret=new THREE.Group(),gun=new THREE.Group(),powerGuns=new THREE.Group();
  body.name='operation-'+kind;
  const shell=miniature('operation/hull/'+kind,m=>{
    m.block(black,0,.35,0,1.34,.48,1.72,.18,.05);
    m.block(saw?paint:gold,0,.67,0,1.36,.4,1.65,.26,.11);
    for(const i of [-1,1]){
      m.block(rubber,i*.73,.34,0,.4,.57,1.57,.1,.05);
      for(let k=0;k<9;k++)m.block(steel,i*.73,.63,-.69+k*.17,.39,.06,.074);
      for(const z of [-.48,0,.48]){
        m.drum(black,i*.94,.33,z,.21,.04,'x');
        m.drum(steel,i*.97,.33,z,.11,.04,'x');
      }
      m.block(black,i*.53,.76,-.49,.22,.38,.72,.055);
      m.drum(steel,i*.53,.98,-.7,.098,.28);
      m.drum(black,i*.53,1.13,-.7,.07,.03);
      m.block(ice,i*.52,.67,.81,.23,.11,.06);
      m.block(paint,i*.77,.72,.21,.27,.13,.55,.04,.04);
      for(const z of [.04,.2,.36])m.block(black,i*.77,.79,z,.25,.02,.06);
    }
    m.block(black,0,.84,-.57,.8,.25,.7,.08);
    m.drum(black,0,.91,.19,.49,.25);
    m.drum(silver,0,1.05,.19,.42,.07);
    m.drum(steel,0,1.11,.19,.33,.11);
    if(!saw){
      m.block(paint,0,1,.25,.9,.38,.84,.12,.07);
      m.block(black,0,1.19,.24,.62,.1,.29,.05);
      m.block(ice,0,1.25,.27,.46,.025,.105);
    }
  });
  shell.scale.set(size,height,size);body.add(shell);
  const core=miniature('operation/core',m=>{
    for(let i=-2;i<=2;i++)m.block(i%2?hot:gold,i*.13,1,-.61,.09,.08,.53);
    for(const x of [-1,1]){
      m.block(ice,.46*x,1.08,-.61,.055,.05,.73);
      for(const z of [-.96,-.26])m.block(ice,.4*x,1.08,z,.16,.05,.05);
    }
  },luminous);
  core.scale.set(size,height,size);body.add(core);
  const doors=[-1,1].map(side=>{
    const d=miniature('operation/louvre',m=>{
      m.block(steel,0,0,0,.38,.09,.64,.03);
      for(let k=0;k<4;k++)m.block(black,0,.055,-.22+k*.14,.3,.05,.075);
    });
    d.scale.set(size,height,size);body.add(d);return {side,d};
  });
  const tool=new THREE.Group();
  body.add(tool);
  const rotors:THREE.Mesh[]=[];
  const arm=new THREE.Group(),guard=new THREE.Group();
  let rig:ReturnType<typeof millRig>|undefined;
  const braces:THREE.Mesh[]=[],cutters:THREE.Group[]=[];
  if(saw){
    const disk=teeth();tool.add(disk);rotors.push(disk);
    const boom=miniature('operation/boom',m=>{
      m.block(black,0,0,.5,.4,.2,1,.04);
      m.block(gold,0,.1,.48,.29,.12,.83,.045,.025);
      for(const x of [-.15,.15])m.block(rubber,x,.19,.52,.052,.04,.92);
      for(const z of [.1,.9])m.drum(silver,0,.19,z,.135,.09);
    });
    arm.add(boom);body.add(arm);
    const shroud=miniature('operation/shroud',m=>{
      for(let i=0;i<10;i++){
        const a=(i-5)*.26,b=a+.26;
        const p=(a:number,r:number):[number,number,number]=>[Math.sin(a)*r,.25,-Math.cos(a)*r];
        m.face(i%3?paint:black,p(a,.42),p(b,.42),p(b,.82),p(a,.82));
        m.face(gold,p(a,.82),p(b,.82),p(b,.42),p(a,.42));
      }
    });
    guard.scale.setScalar(DISC.radius/.78);guard.add(shroud);body.add(guard);
  }else{
    const bitScale=RAM.bit/.58;
    tool.scale.setScalar(bitScale);
    tool.position.set(0,1.48,RAM.tip+RAM.bit-1.55*bitScale);
    for(let i=0;i<3;i++){
      const rotor=auger(i);rotor.position.z=i*.51;tool.add(rotor);rotors.push(rotor);
    }
    for(const side of [-1,1]){
      const cutter=new THREE.Group();
      for(let i=0;i<3;i++){
        const bit=auger(i);bit.position.z=.51*i;cutter.add(bit);
      }
      cutter.scale.setScalar(.92);cutter.rotation.y=side*Math.PI/2;
      body.add(cutter);cutters.push(cutter);
      const brace=miniature('operation/brake',m=>{
        m.block(black,0,0,0,.5,.36,1.23,.1,.06);
        m.block(gold,0,.17,0,.44,.19,1.12,.08,.055);
        for(const z of [-.33,0,.33])m.block(steel,0,.25,z,.44,.07,.14);
      });
      brace.scale.set(1.86,1.55,1.86);brace.position.set(side,.75,0);body.add(brace);braces.push(brace);
    }
  }
  function update(e:Enemy,op:Operation,reduced:boolean,death=0){
    const move=op.melee,t=op.tick;
    const jammed=saw&&(op.works?.jamUntil??0)>t;
    const open=jammed||!!move&&t>=move.end&&(saw||!e.attackHit);
    const raising=move?clamp01((t-move.start)/(move.lock-move.start)):0;
    const redline=saw&&op.variant>1&&e.hp<=e.maxHp*.2;
    const phase=op.phase>1?1:op.changingUntil?clamp01(1-(op.changingUntil-t)/(saw?sawSpec(op.variant).transition:72)):0;
    const rpm=reduced||death||jammed?0:saw?t*.052+(move?Math.max(0,Math.min(t,move.end)-move.start)*.26:0):
      (move?Math.max(0,Math.min(t,move.end)-move.start)*.35:t*.032);
    const vent=saw&&move?clamp01(Math.min((t-move.end)/9,(move.recover-t)/12)):open?1:0;
    core.visible=open&&!death;
    for(const {side,d} of doors){
      d.position.set(side*(.19+vent*.27)*size,(1.02+vent*.12)*height,-.59*size);
      d.rotation.z=side*vent*1.27;
    }
    if(saw){
      const m=move?.kind==='saw'?move:undefined;
      const {angle,distance,extension}=mountedBlade(m,t);
      arm.rotation.y=angle;arm.scale.z=m?.mill.mode==='chain'?Math.min(1.9,distance):distance;
      arm.position.y=jammed?.84:1.92-.49*extension;
      tool.position.set(Math.sin(angle)*distance,arm.position.y-.11,Math.cos(angle)*distance);
      tool.position.y*=1-.85*death;rotors[0].rotation.y=rpm;
      guard.position.copy(tool.position);guard.rotation.y=angle;
      guard.position.y+=phase*.65;
      arm.visible=death<.25;
      rig??=millRig(body,arm,tool,op.variant);
      rig(m,t,phase,redline,rpm,distance,reduced,death);
      guard.visible=phase<.97&&!(m?.mill.mode==='chain'&&distance>1.92);
      guard.rotation.z=0;
      if(!reduced&&phase>0&&phase<1){
        guard.position.x+=phase*2.7;guard.position.y+=Math.sin(phase*Math.PI)*1.6-phase*phase*2.1;
        guard.rotation.z=phase*4;
      }
    }else{
      tool.rotation.x=-.24+.24*raising+.4*death;
      rotors.forEach((r,i)=>{r.rotation.z=(i===1?-1:1)*(rpm*(1+i*.14)+i);});
      cutters.forEach((bit,i)=>{
        bit.visible=!!op.mine&&!death;
        if(!bit.visible)return;
        const d=move?.kind==='drill'&&move.wings.length?
          move.wings[i]*clamp01((t-move.end+RAM.push)/RAM.push)*clamp01((move.end+14-t)/14):0;
        const side=i?1:-1;
        bit.position.set(side*Math.max(1.46,d-.9),1.16,.93);
        bit.children.forEach(b=>b.rotation.z=side*rpm);
      });
      braces.forEach((b,i)=>{
        const side=i?1:-1;
        b.position.x=side*(1.92+.64*phase);b.position.y=1.31-.45*phase-.2*death;
        b.rotation.z=side*phase*-.42;
      });
    }
    shell.position.y=-.08*(saw&&move?raising*clamp01((move.recover-t)/22):raising)-.22*death;
    shell.position.z=-e.recoil*.11;
    body.rotation.x=death*.18+(reduced?0:open?.018*Math.sin(t*.41):e.recoil*.05);
  }
  return {body,turret,gun,powerGuns,vents:undefined,update};
}
