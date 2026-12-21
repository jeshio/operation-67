import * as THREE from 'three';
import { clamp01 } from './melee-shape';
import { miniature } from './miniature';
import type { Operation } from './operation';
import { POLAR } from './polar-shape';
import type { Enemy } from './simulation';
import { ROTOR, chamber, rotarySpec, rotaryHeat, rotorRay, volley } from './squall-shape';

const ink=0x15182c,steel=0x48506a,silver=0xcad5df;
const brass=0xffad38,ivory=0xfff3cd,orange=0xff5426;
const luminous=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
const haze=new THREE.MeshBasicMaterial({transparent:true,opacity:.31,color:0xe3fdff,depthWrite:false});
const vapor=new THREE.DodecahedronGeometry(1);

export function buildSquall(variant:number){
  const spec=rotarySpec(variant),polar=variant===3,street=variant===1;
  const shell=polar?0xd5eaff:street?0xde482b:0xa42587;
  const violet=polar?0x184478:street?0x852738:0x61215f;
  const accent=polar?0x45edff:street?0xffda54:brass;
  const part=(name:string)=>'rotary/'+variant+'/'+name;
  const body=new THREE.Group(),turret=new THREE.Group(),gun=new THREE.Group(),powerGuns=new THREE.Group();
  body.name='operation-squall';
  body.scale.setScalar(spec.scale);
  const hull=miniature(part('hull'),m=>{
    m.block(ink,0,.74,0,5.06,1.08,5.34,.62,.16);
    m.block(violet,0,1.24,.08,4.64,.62,4.96,.67,.14);
    m.block(steel,0,1.1,2.53,3.28,.57,.64,.18,.09);
    m.block(ink,0,1.4,2.41,2.85,.18,.51,.08);
    for(let j=-3;j<=3;j++)m.block(silver,j*.35,1.51,2.4,.11,.08,.35);
    for(const i of [-1,1]){
      const x=i*2.1;
      m.block(ink,x,.71,0,1.16,1.37,5.75,.29,.14);
      for(let j=-7;j<=7;j++)m.block(j%3?steel:0x728093,x,1.396,j*.365,1.16,.126,.25,.04);
      for(let j=-3;j<=3;j++){
        const start=m.vertices;
        m.drum(steel,i*2.67,.68,j*.72,.33,.12,'x');
        m.drum(j%3?shell:silver,i*2.74,.68,j*.72,.17,.06,'x');
        m.wheel(start,j*.72,.68,.33,2.1);
      }
      m.block(shell,x,1.53,-.22,1.14,.34,3.52,.23,.08);
      m.block(shell,x,1.46,2.24,1.08,.42,1.12,.24,.09);
      m.block(silver,x,1.68,2.26,.95,.05,.19,.02);
      m.block(brass,x,1.42,2.82,.61,.21,.12,.04);
      m.drum(ink,i*ROTOR.pivot,1.72,ROTOR.mount,1.04,.38,'y',12);
      m.drum(silver,i*ROTOR.pivot,1.94,ROTOR.mount,.87,.12,'y',12);
      // Linked brass feed from the rear drums.
      m.drum(ink,i*1.84,1.86,-2.21,.59,1.28,'x',12);
      for(const k of [-1,1])m.drum(brass,i*1.84+k*.39,1.86,-2.21,.605,.14,'x',12);
      m.drum(steel,i*2.49,1.86,-2.21,.47,.13,'x');
      for(let j=0;j<7;j++)m.drum(brass,i*(2.2+.27*Math.sin(j*.52)),2.37,-2.04+j*.18,.076,.38,'x');
      m.block(ink,i*.44,1.74,-2,.72,.43,1.37,.12);
    }
    m.block(ink,0,1.8,.54,1.52,1.12,2.52,.41,.12);
    m.block(silver,0,2.29,.48,1.38,.36,2.06,.37,.08);
    m.block(violet,0,2.51,.32,1.24,.27,1.52,.34,.08);
    m.block(ink,0,2.57,1,.97,.22,.49,.16);
    // Rank stripes and the front silhouette stay readable from overhead.
    for(let j=0;j<variant;j++)m.block(ivory,(j-(variant-1)/2)*.3,2.66,.27,.13,.06,.65,.02);
    if(polar){
      for(const side of [-1,1]){
        m.block(violet,side*.91,1.15,2.84,1.83,.68,.33,.1,.06);
        m.block(shell,side*.91,1.52,2.84,1.81,.16,.35,.07,.04);
        for(let n=0;n<4;n++)m.block(orange,side*(.28+n*.4),.85,3.04,.19,.34,.14,.04);
        m.block(steel,side*2.52,1.29,-1.36,.44,.8,2.43,.14);
        m.block(shell,side*2.52,1.73,-1.36,.42,.13,2.34,.1);
      }
    }else if(street){
      m.block(ink,0,1.58,2.5,1.76,.27,.37,.06);
      for(let i=-2;i<=2;i++)m.block(brass,.35*i,1.72,2.5,.21,.04,.34);
      for(const i of [-1,1])m.drum(silver,i*.47,2.09,-2.61,.21,.81);
    }
    m.drum(steel,0,2.13,-.9,.58,.4);
    m.drum(ink,0,2.37,-.9,.48,.16);
  });
  const visor=miniature(part('visor'),m=>{
    m.block(0xff4e37,0,2.68,1.12,.77,.085,.19,.04);
    m.block(ivory,0,2.71,1.17,.31,.06,.11);
    m.drum(0xff5a24,0,2.46,-.9,.34,.06);
    if(polar)for(const side of [-1,1]){
      m.block(accent,side*2.1,1.71,2.05,.83,.07,.16,.03);
      m.block(accent,side*.91,1.31,3.03,1.37,.08,.05);
    }
  },luminous);
  body.add(hull,visor);
  const alarm=miniature('rotary/alarm',m=>{
    for(const side of [-1,1]){
      m.block(0xff2409,side*2.12,1.74,-.22,.63,.09,2.8,.1);
      for(let j=0;j<3;j++)m.block(0xffda62,side*2.12,1.8,-.91+j*.69,.54,.05,.15);
    }
    m.drum(0xff2912,0,2.79,.31,.39,.23);
    m.drum(ivory,0,2.93,.31,.21,.07);
  },luminous);
  alarm.visible=false;body.add(alarm);
  const turbine=miniature('rotary/turbine',m=>{
    m.drum(ink,0,0,0,.49,.12,'y',12);
    for(let j=0;j<8;j++){
      const a=j*Math.PI/4;
      m.drum(j%2?ivory:brass,.33*Math.sin(a),.07,.33*Math.cos(a),.106,.044);
    }
    m.drum(0xff3d16,0,.085,0,.174,.09);
  },luminous);
  body.add(turbine);
  const scanner=polar?miniature('rotary/polar-scanner',m=>{
    m.drum(steel,0,-.27,0,.115,.6);
    m.block(ink,0,0,0,1.72,.46,.38,.12,.065);
    m.block(shell,0,.22,0,1.63,.12,.38,.09);
    for(const side of [-1,1]){
      m.block(accent,0,.04,side*.2,1.27,.18,.044,.02);
      m.drum(orange,side*.8,.25,0,.093,.13);
    }
  }):undefined;
  if(scanner)body.add(scanner);
  const banks=[-1,1].map(side=>{
    const bank=new THREE.Group();
    bank.position.set(ROTOR.pivot*side,ROTOR.height,ROTOR.mount);body.add(bank);
    const jacket=miniature(part('cowl'),m=>{
      m.block(ink,0,0,-.16,1.69,1.1,2.13,.28,.17);
      m.block(shell,0,.23,-.26,1.78,1.04,1.96,.27,.16);
      m.block(steel,0,.77,-.33,1.19,.12,1.5,.21);
      m.block(ink,0,.85,-.33,1.03,.12,1.41,.15);
      m.drum(ink,0,0,.85,.64,.48,'z',12);
      m.drum(silver,0,0,1.03,.65,.11,'z',12);
      for(const k of [-1,1]){
        m.block(silver,k*.737,.715,-.4,.116,.054,.99,.04);
        m.block(brass,k*.81,.35,.52,.16,.44,.29,.06);
      }
      for(let j=0;j<5;j++)m.block(steel,0,.938,-.83+j*.25,.78,.07,.14,.02);
      if(polar){
        for(const k of [-1,1]){
          m.block(violet,k*.66,.65,-.1,.32,.32,2.21,.1);
          m.block(accent,k*.66,.82,.42,.16,.05,.94,.025);
        }
        m.drum(violet,0,0,1.24,.73,.42,'z',12);
      }
      if(street)for(const k of [-1,1])m.block(brass,k*.63,.79,-.27,.24,.1,1.72,.06);
    });
    const gauge=miniature('rotary/gauge',m=>{
      for(let j=0;j<5;j++)m.block([0xffcd44,0xffab21,0xff6726,0xff4321,0xff2345][j],0,.987,j*.25,.79,.04,.144,.02);
    },luminous);
    gauge.position.z=-.83;
    const rotor=miniature(part('barrels'),m=>{
      m.drum(ink,0,0,2.02,.22,2.06,'z');
      for(let j=0;j<spec.barrels;j++){
        const a=j*2*Math.PI/spec.barrels,x=ROTOR.drumRadius*Math.sin(a),y=ROTOR.drumRadius*Math.cos(a);
        const r=polar ? 0.126 : street ? 0.181 : 0.139;
        m.drum(j%2?steel:0x7689a5,x,y,2.05,r,2.24,'z');
        m.drum(street?brass:silver,x,y,3.13,r*1.1,.17,'z');
        m.drum(ink,x,y,3.22,r*.72,.024,'z');
      }
      for(const z of street?[1.31,2.82]:[1.31,2.48,2.87]){
        m.drum(ink,0,0,z,.57,.185,'z',12);
        m.drum(z===2.87?accent:silver,0,0,z+.076,.58,.056,'z',12);
      }
    });
    const coils=miniature(part('coils'),m=>{
      for(let j=0;j<spec.barrels;j++){
        const a=j*2*Math.PI/spec.barrels;
        m.drum(polar?0xff3516:0xff7018,ROTOR.drumRadius*Math.sin(a),ROTOR.drumRadius*Math.cos(a),.48,.146,.96,'z');
      }
    },luminous);
    coils.position.z=1.42;rotor.add(coils);
    const guard=miniature(part('fin'),m=>{
      m.block(shell,0,.27,0,.34,.62,1.94,.12,.06);
      m.block(silver,0,.61,.23,.21,.08,.93,.04);
      m.block(brass,0,.61,-.44,.21,.08,.19,.03);
    });
    guard.position.set(side*.77,.26,-.25);
    const fins=miniature('rotary/fins',m=>{
      m.block(ink,0,.42,0,.17,.97,1.64,.075);
      for(let j=-2;j<=2;j++){
        m.block(brass,0,.8,j*.31,.21,.26,.22,.06);
        m.block(0xff552d,0,.49,j*.31,.22,.29,.12);
      }
    },luminous);
    fins.position.set(side*.86,.31,-.36);
    bank.add(jacket,rotor,gauge,guard,fins);
    const lid=miniature(part('lid'),m=>{
      m.block(violet,0,0,0,1.01,.23,1.35,.12,.044);
      for(let j=-2;j<=2;j++)m.block(silver,0,.142,j*.22,.68,.08,.104);
    });
    const core=miniature('rotary/core',m=>{
      for(let j=-2;j<=2;j++)m.block(j%2?0xff6c16:0xffec91,0,0,j*.23,.72,.14,.135);
    },luminous);
    core.position.set(side*.53,2.02,-2.01);
    body.add(lid,core);
    const fault=polar?miniature('rotary/fault',m=>{
      for(const sign of [-1,1])for(let j=-3;j<=3;j++)m.block(0xff3516,sign*j*.17,1.12,j*.17,.25,.08,.25);
    },luminous):undefined;
    if(fault)bank.add(fault);
    return {side,bank,jacket,gauge,rotor,coils,guard,fins,lid,core,fault};
  });
  const steam=new THREE.InstancedMesh(vapor,haze,24),stamp=new THREE.Object3D();
  steam.frustumCulled=false;body.add(steam);
  let last=-1,spin=0,rpm=0;
  function update(e:Enemy,op:Operation,reduced:boolean,death=0){
    const t=op.tick,g=op.ranged&&'mode' in op.ranged?op.ranged:undefined;
    const dt=last<0?0:Math.min(6,Math.max(0,t-last));last=t;
    const heat=g?rotaryHeat(g,t):op.changingUntil?0:(e.attack%2)*.5;
    const spinFire=g?.mode==='spin';
    alarm.visible=spinFire&&!death;
    alarm.position.y=spinFire&&!reduced ? 0.04*(1+Math.sin(t*.25)) : 0;
    const cooling=polar&&g?.hot&&t>=g.end;
    const brake=op.polar?op.polar.stoppedUntil-t:0;
    const elapsed=brake>0?POLAR.brake-brake:t-(g?.end??t);
    const open=brake>0?clamp01(Math.min(elapsed,brake)/8):
      g?.hot&&t>=g.end?clamp01(Math.min(t-g.end,g.recover-t)/(spinFire?4:12)):0;
    const phase=op.phase===2?1:op.changingUntil?clamp01(1-(op.changingUntil-t)/48):0;
    const speed=g&&t<g.end ? 0.28*clamp01((t-g.start)/28)+.28*heat : 0;
    rpm+=(speed-rpm)*(1-Math.exp(-dt/7));spin+=rpm*dt;
    const recoil=g&&!reduced?e.recoil:0;
    hull.position.z=-recoil*.072;hull.position.y=-death*.86;visor.visible=!death;
    if(scanner){
      scanner.position.set(0,3.19+.69*phase-death*1.6,-.88);
      scanner.rotation.y=reduced||brake>0?0:spinFire?-g.side*t*.15:Math.sin(t*.058)*(phase?1.48:.92);
      scanner.rotation.z=death*1.62;
      scanner.rotation.x=brake>0 ? 0.79 : 0;
    }
    turbine.visible=phase>0&&!death;
    turbine.position.set(0,2.4+.52*phase,-.9);
    turbine.rotation.y=reduced?0:spin*.54;
    steam.count=0;
    let shot=-1;
    if(g){
      const shots=volley(g);
      while(shot+1<shots.length&&shots[shot+1]<=t-g.fire)shot++;
    }
    for(const {side,bank,jacket,gauge,rotor,coils,guard,fins,lid,core,fault} of banks){
      const feed=op.polar?.guns?.[side<0?0:1];
      const jam=!!feed&&!feed.hp,remaining=jam?feed.repairAt-t:0;
      const restarting=jam&&remaining<=POLAR.restart;
      const droop=jam?clamp01(Math.min((POLAR.repair-remaining)/13,remaining/POLAR.restart)):0;
      if(fault){fault.visible=jam&&!death;fault.rotation.y=restarting&&!reduced?t*.14:0;}
      const kick=!jam&&shot>=0&&(shot%2?1:-1)===side?recoil:0;
      const rest=side*(.085+phase*.08);
      if(!death){
        const home=spinFire?0:g?clamp01((t-g.end)/21):1;
        bank.rotation.y=jam?rest:g?(rotorRay(g,side,t,op).angle-g.angle)*(1-home)+rest*home:rest;
      }
      const fall=clamp01((death-(side<0 ? 0.17 : 0.43))/.53);
      bank.rotation.x=fall*(side<0 ? 0.91 : 0.62)+droop*.42;
      bank.rotation.z=side*fall*.52;
      bank.position.y=ROTOR.height-1.47*fall;
      jacket.position.z=-.17*kick;
      if(reduced)rotor.rotation.z=0;
      else if(restarting)rotor.rotation.z+=side*.24*dt*(1-droop);
      else if(!jam&&brake>0)rotor.rotation.z+=side*dt*.43*Math.exp(-elapsed/8);
      else if(!jam&&g)rotor.rotation.z=chamber(g,side,t);
      else if(death)rotor.rotation.z=side*(spin+Math.min(death,side<0 ? 0.78 : 0.45)*6);
      guard.rotation.z=-side*(phase*1.21+.42*open+.72*droop);
      fins.visible=phase>0&&!death;
      fins.scale.y=phase;
      fins.rotation.z=-side*phase*.75;
      gauge.scale.z=Math.max(.035,heat);gauge.visible=!!heat&&!death&&!jam;
      coils.scale.z=cooling?1.68*clamp01(heat*2):clamp01(heat*1.72-.19);
      coils.visible=coils.scale.z>.01&&!death&&!jam;
      lid.position.set(side*(.55+.67*open),2.14+.3*open-death,-2.01);
      lid.rotation.z=side*(1.16*open+death);core.visible=open>0&&!death;
      if(reduced||!open)continue;
      for(let j=0;j<12;j++){
        const u=(elapsed/36+j/12)%1,a=side*j*2.4;
        const r=open*Math.sin(Math.PI*u)*(.25+.27*u)*(cooling?1.42:1);
        stamp.position.set(side*(.53+u*.81)+.29*Math.sin(a),2.19+2.3*u,-2-u*.94+.33*Math.cos(a));
        stamp.scale.set(r,r*1.36,r);stamp.rotation.set(a,u*2,0);stamp.updateMatrix();
        steam.setMatrixAt(steam.count++,stamp.matrix);
      }
    }
    steam.visible=steam.count>0;steam.instanceMatrix.needsUpdate=true;
  }
  return {body,turret,gun,powerGuns,vents:undefined,update};
}
