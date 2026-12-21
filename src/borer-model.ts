import * as THREE from 'three';
import { borerEffects } from './borer-effects';
import { borerWreck } from './borer-wreck';
import { CONFIG } from './config';
import { surfaceTick, BORER as B, boreSpec, FAULT, borerCues as cue, breakerDeath, boreRun, type Charge, clamp01, tunnel, wingStart } from './melee-shape';
import { circle, miniature } from './miniature';
import type { Operation } from './operation';
import type { Enemy, Point, Portal } from './simulation';

const iron=0x243044,steel=0x556677,black=0x111b29,silver=0xc4dfeb;
const lit=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
const ember=0xff4316;

// Independent helical flights with a stepped shoulder at each bearing.
function auger(index:number,glow=false,river=false){
  const wide=[1.08,.84,.56][index],narrow=[.8,.52,.055][index];
  const flights=river?2:3;
  return miniature((river?'dredger':'excavator')+'/flight/'+index+(glow?'/heat':''),m=>{
    if(!glow){
      m.loft('z',0,0,0,steel,[[0,circle(.76*wide,16)],[1.12,circle(.76*narrow,16)]]);
      m.drum(black,0,0,.065,wide*.89,.13,'z',16);
      m.drum(0xffbf36,0,0,.14,wide*.85,.042,'z',16);
    }
    for(let j=0;j<flights;j++)for(let k=0;k<12;k++){
      const at=(u:number,out:number,z:number):[number,number,number]=>{
        const a=j*2*Math.PI/flights+u*(river?4.57:3.7),r=(wide+(narrow-wide)*u)*out;
        return [Math.cos(a)*r,Math.sin(a)*r,u*1.01+z];
      };
      const u=k/12,v=(k+1)/12;
      if(glow){
        if(k%4!==3)m.face(k%4===0?0xfff396:0xff7b19,at(u,1.012,.1),at(v,1.012,.1),at(v,1.012,.2),at(u,1.012,.2));
        continue;
      }
      m.face(j===1?(river?0xffcf32:0xffbf36):silver,at(u,.7,.2),at(u,1,.2),at(v,1,.2),at(v,.7,.2));
      m.face(k%4?iron:river?0xffc631:0xf16a19,at(u,1,.05),at(v,1,.05),at(v,1,.2),at(u,1,.2));
      m.face(steel,at(v,.7,.05),at(v,1,.05),at(u,1,.05),at(u,.7,.05));
    }
  },glow?lit:undefined);
}
function head(river=false){
  const g=new THREE.Group();
  for(let j=0;j<3;j++){
    const bit=auger(j,false,river);bit.position.z=j*1.08;g.add(bit);
  }
  return g;
}
export function buildBorer(variant=2){
  const spec=boreSpec(variant),river=variant===1,mine=variant===3,scale=spec.radius/B.radius;
  const paint=river?0xffb415:mine?0xbf1b38:0xf16a19,edge=river?0xffe482:mine?0xe3eef3:0xffbf36;
  const key=river?'dredger/':mine?'breaker/':'excavator/';
  const body=new THREE.Group(),turret=new THREE.Group(),gun=new THREE.Group(),powerGuns=new THREE.Group();
  const hull=new THREE.Group(),bit=head(river);
  hull.scale.setScalar(scale);
  const spindle=(spec.tip+spec.bit)/scale-3.37;
  if(river){
    // Low armoured cab, twin work lights and black bars over the windscreen.
    hull.add(miniature(key+'cab',m=>{
      m.block(iron,0,2.71,.82,2.24,.96,1.69,.28,.15);
      m.block(paint,0,3.26,.79,2.35,.22,1.78,.28,.07);
      m.block(black,0,3.39,.67,1.69,.06,1.14,.14);
      m.block(paint,0,3.44,.67,.21,.055,.91);
      for(const i of [-1,1]){
        m.block(paint,i*1.1,2.88,1.16,.2,.87,.73,.05);
        m.block(iron,i*1.45,2.42,1.88,.69,.49,.49,.1);
        m.block(paint,i*1.45,2.7,1.86,.72,.12,.58,.07);
        m.drum(black,i*.88,3.42,.24,.16,.12);
      }
      for(let k=-2;k<=2;k++)m.block(black,k*.37,2.8,1.76,.065,.72,.08);
    }));
    hull.add(miniature(key+'lights',m=>{
      m.block(0x59ddf9,0,2.85,1.69,1.83,.42,.09);
      for(const i of [-1,1]){
        m.drum(0xff7024,i*.88,3.57,.24,.107,.18);
        m.block(0xfffad2,i*1.45,2.46,2.14,.48,.22,.08);
      }
    },lit));
  }
  if(mine){
    // Each ring stays attached to its own counter-rotating flight on a kill.
    bit.children.forEach((section,j)=>{
      const radius=[1.13,.86,.56][j];
      section.add(miniature(key+'carbide/'+j,m=>{
        m.drum(black,0,0,.19,radius*.94,.29,'z',16);
        m.drum(paint,0,0,.31,radius*.98,.12,'z',16);
        for(let k=0;k<10;k++){
          const a=k*Math.PI/5,point=(da:number,r:number,z:number):[number,number,number]=>
            [radius*r*Math.sin(a+da),radius*r*Math.cos(a+da),z];
          const l=point(-.26,.92,.19),r=point(.26,.92,.19),v=point(.12,1.06,.62),c=point(0,.85,.59);
          m.face(k%2?edge:silver,l,v,r);
          m.face(steel,r,v,c);m.face(paint,l,c,v);
        }
      }));
    });
    hull.add(miniature(key+'mantle',m=>{
      m.block(iron,0,2.8,-.13,2.12,.68,2.16,.51,.12);
      m.drum(black,0,3.1,-.14,.87,.35,'y',12);
      m.drum(paint,0,3.27,-.14,.73,.26,'y',12);
      m.drum(iron,0,3.4,-.14,.61,.1,'y',12);
      for(const i of [-1,1]){
        m.block(paint,2.45*i,1.76,-1.82,1.04,.62,1.13,.18,.12);
        m.block(steel,2.45*i,2.12,-1.82,.86,.16,.86,.18);
        for(let k=0;k<3;k++)m.block(edge,2.45*i,2.24,-2.08+k*.26,.55,.09,.12);
        m.drum(steel,1.55*i,3.08,-2.06,.36,.87);
        m.drum(black,1.55*i,3.5,-2.06,.29,.06);
      }
    }));
    hull.add(miniature(key+'pressure',m=>{
      for(const i of [-1,1]){
        m.block(0x54eafa,i*.74,3.19,.17,.16,.14,1.13);
        for(let j=0;j<4;j++)m.block(0x54eafa,i*3.067,.98,j*.82-1.23,.06,.19,.45);
      }
    },lit));
  }
  const teeth=bit.children.map((section,j)=>{
    const glow=auger(j,true,river);glow.castShadow=false;section.add(glow);return glow;
  });
  const belly=miniature(key+'intake',m=>{
    for(let j=-3;j<=3;j++)m.block(j%2?0xffdd7a:ember,j*.39,.91,2.47,.19,1.06,.15);
    for(const i of [-1,1])m.block(edge,i*1.83,.86,2.32,.2,.66,.24);
  },lit);
  hull.add(belly);
  hull.rotation.order='YXZ';
  body.name='operation-excavator';body.add(hull);hull.add(bit);
  hull.add(miniature(key+'tracks',m=>{
    m.block(black,0,.72,-.08,4.5,1.15,4.92,.57,.14);
    m.block(steel,0,1.37,0,4.34,.75,4.75,.43,.12);
    // Rear drive and tread links are exposed when the machine tips forward.
    m.block(iron,0,.83,-2.48,3.44,.86,.15,.06);
    for(let j=-4;j<=4;j++)m.block(j%2?black:steel,j*.28,.82,-2.59,.18,.57,.11);
    for(const i of [-1,1]){
      m.block(paint,i*1.62,.92,-2.56,.38,.64,.17,.05);
      for(let j=0;j<4;j++)m.block(steel,i*2.42,.19+j*.33,-2.44,1.12,.17,.16,.04);
      for(let j=-2;j<=2;j++)m.block(steel,i*2.42,.04,j*.83,1.06,.15,.38,.045);
    }
    m.block(iron,0,1.98,-.15,3.85,.58,4.22,.6,.15);
    m.drum(black,0,1.42,2.01,1.29,.94,'z',16);
    m.drum(paint,0,1.42,2.39,1.23,.32,'z',16);
    m.drum(iron,0,1.42,2.61,1.12,.18,'z',16);
    for(const i of [-1,1]){
      m.block(black,i*2.42,.71,0,1.15,1.36,4.85,.24,.14);
      for(let j=-6;j<=6;j++){
        m.block(steel,i*2.42,1.38,j*.36,1.24,.15,.22,.04);
        m.block(iron,i*2.42,1.47,j*.36,.55,.05,.16);
      }
      for(let j=-2;j<=2;j++){
        const start=m.vertices;
        m.drum(iron,2.97*i,.63,j*.91,.46,.14,'x');
        m.drum(paint,3.04*i,.63,j*.91,.22,.05,'x');
        m.wheel(start,j*.91,.63,.46,2.42);
      }
      m.block(black,i*1.37,1.96,.6,.89,.8,3.12,.21,.11);
      for(let j=-3;j<=3;j++)m.block(j%2?ember:steel,i*1.37,2.39,.69+j*.36,.54,.13,.16);
      m.block(black,i*1.55,1.94,-1.69,.78,1.26,1.47,.15);
      for(const z of [-2.06,-1.4]){
        m.drum(steel,i*1.55,2.63,z,.305,.89);
        m.drum(silver,i*1.55,3.04,z,.35,.18);
        m.drum(black,i*1.55,3.14,z,.25,.04);
      }
    }
    m.block(black,0,2.33,.15,1.82,.45,1.94,.3);
    m.block(paint,0,2.66,.12,1.73,.36,1.78,.29,.12);
    m.block(black,0,2.88,.23,1.4,.16,.56,.09);
    m.block(iron,0,2.19,-1.72,2.12,.5,1.86,.22);
  }));
  hull.add(miniature(key+'engine',m=>{
    for(let i=-3;i<=3;i++)m.block(i%2?edge:ember,i*.25,2.49,-1.72,.17,.1,1.48);
    for(const i of [-1,1])m.block(0xfff3bf,i*1.49,2.04,2.26,.49,.21,.12);
  },lit));
  const heat=[-1,0,1].map(i=>{
    const led=miniature(key+'gauge/'+i,m=>m.block(i===1?ember:edge,i*(mine ? 0.33 : 0.42),river?3.44:mine?3.51:3,river?1.42:mine?-.14:.23,.28,.11,mine ? 0.6 : 0.34),lit);
    hull.add(led);return led;
  });
  const sides=[-1,1].map(i=>{
    const plate=miniature(key+'armour',m=>{
      m.block(paint,0,0,0,.94,.96,3.25,.24,.12);
      m.block(black,0,.51,.1,.68,.1,1.9,.08);
      for(let j=-2;j<=2;j++)m.block(edge,0,.6,.1+j*.34,.55,.1,.13);
    });
    const door=miniature('excavator/vent',m=>{
      m.block(steel,0,0,0,.99,.21,1.77,.14);
      for(let j=-2;j<=2;j++)m.block(black,0,.13,j*.29,.76,.06,.15);
    });
    const skid=miniature(key+'jack',m=>{
      m.block(iron,0,0,0,.66,.85,1.63,.12,.1);
      m.block(edge,0,.47,0,.62,.18,1.51,.08);
      for(let j=-1;j<=1;j++)m.block(black,0,.58,j*.39,.54,.08,.17);
      for(const z of [-.61,.61])m.drum(silver,0,-.57,z,.15,.88);
      m.block(steel,0,-1.02,0,.72,.23,1.74,.12);
      if(mine){
        m.drum(iron,0,.78,0,.51,.68);
        m.drum(paint,0,1.12,0,.45,.25);
        m.drum(black,0,1.28,0,.36,.12);
        m.block(edge,0,1.37,0,.52,.08,.19);
        for(const z of [-.62,0,.62])m.block(black,0,-1.24,z,.54,.23,.32,.05);
      }
    });
    const cutter=river?new THREE.Group():head();
    if(river)cutter.add(miniature(key+'blade/'+i,m=>{
      m.block(iron,0,0,0,.63,1.57,1.86,.13,.09);
      m.block(paint,i*.28,.04,0,.3,1.54,1.83,.07,.06);
      m.block(silver,i*.45,-.67,0,.28,.24,1.94,.06);
      for(let j=-2;j<=2;j++){
        m.block(j%2?black:paint,.02*i,.85,j*.34,.73,.14,.34,.02);
        m.block(steel,.54*i,-.81,j*.35,.31,.25,.23,.04);
      }
      for(const z of [-.58,.58])m.block(black,.44*i,.13,z,.09,1.23,.15);
    }));
    const rod=miniature('excavator/piston',m=>m.drum(silver,.5,0,0,.24,1,'x'));
    hull.add(door,skid,cutter,rod,plate);
    return {door,skid,cutter,rod,plate,i};
  });
  const effects=borerEffects(body,variant);
  let rotor=0,previous=-1,yaw=0,entering=false;
  let wreck:ReturnType<typeof borerWreck>|undefined;
  function spin(g:THREE.Group){
    g.children.forEach((c,j)=>c.rotation.z=(j===1?-1.23:j===2?1.69:1)*rotor);
  }
  function enter(p:Portal,t:number,angle:number,reduced:boolean){
    const u=clamp01(1-p.remaining/CONFIG.waves.warning);
    const rise=ease((u-.23)/.44),level=ease((u-cue.breakthrough)/(cue.land-cue.breakthrough));
    const arc=Math.sin(level*Math.PI),land=Math.sin(Math.PI*clamp01((u-cue.land)/(1-cue.land)));
    entering=true;
    body.rotation.y=yaw=angle;previous=t;
    rotor=reduced?0:28*u;
    hull.visible=u>=.23;
    hull.rotation.x=reduced?0:-1.31*(1-level)+.071*land;
    hull.position.set(0,reduced?0:scale*(-6.15+rise*4.36+level*1.79+1.71*arc-.38*land),-scale*.52*(1-level));
    if(reduced)hull.visible=u>=cue.land;
    bit.position.set(0,1.42,spindle);
    bit.rotation.x=-.14*level;spin(bit);
    belly.visible=false;
    heat.forEach(v=>v.visible=false);
    teeth.forEach(v=>v.visible=u<cue.land);
    attachments(undefined,t,reduced?0:arc*.78+land*.43,0,0);
    effects.entry(p,t,p.remaining,reduced);
  }
  function retire(e:Point,age:number,reduced:boolean){
    const death=mine?breakerDeath:cue;
    if(!wreck&&previous<0){
      // A spectator may first see this rig after the lethal tick.
      bit.position.set(0,1.42,spindle);
      attachments(undefined,0,0,0,1);
    }
    wreck??=borerWreck(body,hull,bit,sides,mine);
    heat.forEach((v,k)=>v.visible=!reduced&&age<death.shear-.05*k);
    teeth.forEach(v=>v.visible=!reduced&&age<death.rupture);
    belly.visible=false;
    wreck(age,reduced);
    effects.wreck(e,previous+age*60,age,reduced);
  }
  function update(e:Enemy,op:Operation,reduced:boolean){
    const m=op.melee?.kind==='drill'?op.melee:undefined,t=op.tick,motor=e.excavator!;
    const diving=m?.bore&&tunnel(m.bore.mode);
    const exit=diving?t-surfaceTick(m):Infinity;
    const age=m?t-m.start:0,run=m?t-boreRun(m):0,brake=m?t-wingStart(m):0;
    const thrust=m?.length?ease(run/7)*(1-ease(brake/5)):0;
    const recoil=m?.length&&brake>=0?Math.sin(Math.min(brake,16)*Math.PI/8)*Math.exp(-brake/9):0;
    const brace=m?ease(age/14)*(1-ease(1+(t-(diving?m.start+B.dig:m.fire))/10)):0;
    const vent=motor.vent==='engine'&&m?ease(Math.min(t-m.end,m.recover-t)/10):0;
    const power=m?ease(age/20)*(1-ease((t-m.end)/18)):0;
    if(previous>=0&&!reduced){
      rotor+=Math.max(0,Math.min(t-previous,6))*(.064+power*.3)*(1-vent*.92);
    }
    // On the spawn tick the host has not started aiming yet.
    if(entering&&!m&&e.attack===0)body.rotation.y=yaw;
    entering=false;
    const planted=diving&&age>=B.dig*.32&&age<B.dig;
    const delta=Math.atan2(Math.sin(yaw-body.rotation.y),Math.cos(yaw-body.rotation.y));
    hull.rotation.y=previous<0||motor.buried||m&&t>=m.lock?0:planted?delta:
      reduced?0:delta*Math.exp(-Math.max(0,t-previous)/3);
    yaw=body.rotation.y+hull.rotation.y;
    previous=t;
    // Plant the point, lever the tracks off the ground, then drive down
    // the drill axis. The tail clears the surface on the last dig tick.
    const dig=diving?clamp01(age/B.dig):0;
    const bite=ease((dig-.09)/.28),tip=ease((dig-.32)/.42);
    const plunge=clamp01((dig-.49)/.51)**1.45;
    const grinding=bite*(1-plunge),turn=ease((exit+18)/10);
    const pierce=ease((exit+8)/10),level=ease((exit-1)/13);
    const dive=plunge*(1-pierce),lift=plunge*pierce*(1-level);
    const flight=diving?Math.sin(Math.PI*clamp01(exit/B.rise)):0;
    const settle=diving?Math.sin(Math.PI*clamp01((exit-B.rise+3)/11)):0;
    const motion=reduced?0:1;
    hull.visible=!motor.buried||exit>=-8;
    hull.rotation.x=((bite*.22+tip*.86)*(1-turn)-turn*1.04)*(1-level)
      +motion*(.13*recoil-.055*thrust-.115*brace*(1-bite)+.05*settle);
    hull.rotation.z=motion*grinding*.026*Math.sin(age*1.74);
    hull.position.y=-dive*(3.78+1.92*ease((age-B.dig)/7))-lift*1.76+grinding*(.34+1.27*tip)
      +motion*(1.53*flight-.32*settle-.17*brace-.12*recoil);
    hull.position.z=-lift*1.67+tip*(1-turn)*1.12+motion*(.16*thrust-.23*brace-.35*recoil);
    hull.position.multiplyScalar(scale);
    bit.position.set(0,1.42,spindle+motion*(.23*brace-.27*recoil+.085*Math.sin(age*1.42)*grinding));
    bit.rotation.x=(diving ? 0.26*grinding : 0.29*brace)-.14*(1-power);
    spin(bit);
    teeth.forEach((glow,j)=>glow.visible=power>.21+j*.24);
    belly.visible=motor.vent==='belly';
    heat.forEach((v,k)=>v.visible=motor.heat>k);
    const shed=op.phase===2?1:op.changingUntil?clamp01(1-(op.changingUntil-t)/72):0;
    attachments(m,t,brace*(1-tip),vent,reduced?Math.floor(shed):shed,settle);
    effects.fight(e,m,t,reduced,yaw);
  }
  function attachments(m:Charge|undefined,t:number,brace:number,vent:number,f:number,settle=0){
    const brake=m?t-wingStart(m):0;
    const quake=m?.bore?.mode==='fault'?ease((t-m.fire)/FAULT.delay)*(1-ease((t-m.end)/16)):0;
    const piston=m&&quake>0?ease((t-m.end+6)/6):0;
    for(const {door,skid,cutter,rod,plate,i} of sides){
      plate.visible=f<1;
      plate.position.set(i*(1.37+f*3.8),1.96+Math.sin(f*Math.PI)*2.3-f*f*2,.6-f*1.5);
      plate.rotation.z=i*f*4.8;
      door.position.set(i*(.51+.48*vent),2.62+.45*vent,-1.72);
      door.rotation.z=-i*vent*1.15;
      skid.position.set(i*(2.24+brace*.6+1.05*quake),2.04-.74*brace+.16*settle+quake*(1.02-1.82*piston),-.67);
      skid.rotation.z=i*brace*.3;
      const length=m?.wings[i<0?0:1]??0;
      const retract=m?ease((m.end+14-t)/14):0;
      const pivot=length>spec.radius?ease((brake+18)/18)*retract:0;
      const d=length*clamp01(brake/B.push)*retract/scale;
      if(river){
        const reach=Math.max(2.35+f*.52,d);
        cutter.position.set(i*reach,1.88-.65*pivot,1.08*(1-pivot));
        cutter.rotation.z=-i*(1-pivot)*.32;
        rod.visible=reach>2.9;
        rod.rotation.y=i<0?Math.PI:0;
        rod.position.set(i*1.3,1.25,0);rod.scale.x=reach-1.3;
        continue;
      }
      const mount=Math.max(2.27-pivot*1.02,d-1.82);
      cutter.scale.setScalar(.54);cutter.rotation.y=i*pivot*Math.PI/2;
      cutter.position.set(i*mount,1.86-.26*pivot,1.18*(1-pivot));
      rod.visible=mount>2.27;
      rod.rotation.y=i<0?Math.PI:0;
      rod.position.set(i*1.35,1.6,0);rod.scale.x=Math.max(.01,mount-1.35);
      spin(cutter);
    }
  }
  return {outlet:{node:hull,point:new THREE.Vector3(1.55,3.16,-2.06)},body,hull,turret,gun,powerGuns,vents:undefined,update,enter,retire};
}
function ease(value:number){
  const u=clamp01(value);
  return u*u*(3-2*u);
}
