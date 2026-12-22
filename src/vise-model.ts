import * as THREE from 'three';
import { miniature } from './miniature';
import { clamp01 } from './melee-shape';
import type { Operation } from './operation';
import type { Enemy } from './simulation';
import { VISE, viseSpec, coreOpen, clutchExposed, surge as waveFront, gunWindow, chaseCannon, indexOfArm, isStroke, pullStage, wing } from './vise-shape';

const black=0x141c2b,gunmetal=0x38465d,steel=0x91abc3,rim=0xd9e9ef;
const rust=0xa73112,orange=0xff6814,gold=0xffba20,ice=0x52edff,white=0xfff8b3,red=0xff2912;
const light=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
const field=new THREE.MeshBasicMaterial({color:ice,transparent:true,opacity:.4,depthWrite:false,toneMapped:false});
const film=new THREE.BoxGeometry(VISE.wing-.25,1.88,.09);

const cobalt=0x135bea,navy=0x102959,patrolWhite=0xf6fbff;

// A shallow pool of reflected light, shared by both track skirts.
const reflection=new THREE.CircleGeometry(1,24);
reflection.setAttribute('color',new THREE.Float32BufferAttribute(
  Array.from({length:reflection.getAttribute('position').count*3},(_,i)=>i<3?1:0),3));
const reflected=[0xff1236,0x086aff].map(color=>new THREE.MeshBasicMaterial({color,vertexColors:true,
  blending:THREE.AdditiveBlending,transparent:true,opacity:.54,toneMapped:false,depthWrite:false}));

// The lenses stay coloured between pulses. Only the small LED cores and
// their local glow alternate, keeping the red drive targets readable.
function patrolBar(){
  const roof=new THREE.Group();
  roof.name='patrol-bar';
  roof.add(miniature('screen/bar',m=>{
    for(const k of [-1,1])m.block(black,k*1.16,-.23,0,.38,.48,.56,.08);
    m.block(black,0,0,0,4.16,.23,.9,.21,.06);
    m.block(rim,0,.14,0,4,.1,.8,.15);
    m.block(white,0,.37,0,.48,.41,.74,.08,.04);
    for(let i=-1;i<=1;i++)m.block(gunmetal,0,.581,.16*i,.36,.04,.08);
  }));
  const pixels=new Uint8Array(32*32*4);
  for(let i=0;i<32*32;i++){
    const r=Math.hypot(i%32-15.5,Math.floor(i/32)-15.5)/16;
    pixels.set([255,255,255,Math.round(255*Math.max(0,1-r)**2)],i*4);
  }
  const texture=new THREE.DataTexture(pixels,32,32);
  texture.magFilter=THREE.LinearFilter;texture.needsUpdate=true;
  const lamps=[-1,1].map(side=>{
    const color=side<0?0xff1833:0x1285ff;
    const lens=miniature('screen/lens/'+side,m=>{
      m.block(color,0,0,0,1.68,.46,.81,.14,.06);
      for(const x of [-.42,0,.42])m.block(side<0?0xb70924:0x1140af,x,0,0,.05,.47,.82);
    },light);
    const leds=miniature('screen/leds',m=>{
      for(const x of [-.62,-.21,.21,.62]){
        m.block(white,x,.24,0,.31,.055,.47,.025);
        for(const k of [-1,1])m.block(white,x,0,k*.411,.31,.21,.04);
      }
    },light);
    const halo=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,color,depthWrite:false,
      blending:THREE.AdditiveBlending,toneMapped:false}));
    halo.position.y=.38;
    lens.add(leds,halo);lens.position.set(side*1.13,.38,0);roof.add(lens);
    const pool=new THREE.Mesh(reflection,reflected[indexOfArm(side)]);
    pool.rotation.x=-Math.PI/2;roof.add(pool);
    return {side,leds,halo,pool};
  });
  return {roof,update(t:number,phase:number,reduced:boolean,death:number){
    roof.visible=!death;
    roof.position.set(0,3.15+.14*phase,-1.93);
    const cycle=Math.cos(2*Math.PI*t/(40-10*phase));
    for(const {side,leds,halo,pool} of lamps){
      const glow=reduced ? 0.55 : clamp01(.48+side*cycle);
      pool.position.set(side*2.7,.06-roof.position.y,.2);
      pool.scale.set(2.6*glow,2.25*glow,1);
      leds.visible=glow>.45;
      halo.material.opacity=glow;
      halo.scale.setScalar(2.1+3.1*glow);
    }
  }};
}

// Paired high-voltage stacks rise with their wall circuits. The arm and
// its stack share a side; an interrupted circuit folds down with the ram.
function inductionStack(side:number){
  const root=new THREE.Group();
  const frame=miniature('blockade/stack',m=>{
    m.block(black,0,0,0,1.26,.66,1.63,.24,.1);
    m.block(steel,0,.32,0,1.19,.17,1.52,.17,.04);
    m.drum(gunmetal,0,.94,0,.48,1.14);
    for(let j=0;j<4;j++)m.drum(0xc46730,0,.52+j*.26,0,.56,.12,'y',12);
    m.drum(black,0,1.55,0,.62,.27);
    m.drum(gold,0,1.72,0,.51,.11);
    m.drum(black,0,1.8,0,.35,.11);
    for(const k of [-1,1])m.block(gunmetal,0,.91,k*.64,.45,1.41,.19,.055);
  });
  const charge=miniature('blockade/ion',m=>{
    for(let j=0;j<4;j++)m.drum(ice,0,.65+j*.26,0,.5,.1,'y',12);
    m.drum(white,0,1.91,0,.25,.2);
  },light);
  const fork=miniature('blockade/contact',m=>{
    for(const k of [-1,1]){
      m.block(black,k*.36,.24,0,.21,.48,.34,.05);
      m.block(ice,k*.36,.51,0,.17,.13,.32,.04);
    }
  },light);
  fork.position.y=1.79;
  root.add(frame,charge,fork);root.position.set(side*2.04,2,-1.77);
  return {root,charge,fork};
}
export function buildVise(variant=2){
  const patrol=variant===1,heavy=variant===3,scale=viseSpec(variant).scale;
  const paint=patrol?patrolWhite:heavy?0x246293:orange;
  const series=patrol?'screen/':heavy?'blockade/':'vise/';
  const body=new THREE.Group(),turret=new THREE.Group(),gun=new THREE.Group(),powerGuns=new THREE.Group();
  body.name='operation-barrier';
  body.scale.setScalar(scale);
  const hull=miniature(series+'hull',m=>{
    m.block(black,0,.84,0,5.34,1.4,5.76,.65,.18);
    m.block(patrol?cobalt:rust,0,1.32,-.22,4.6,.78,5.12,.48,.14);
    m.block(paint,0,1.77,.08,3.84,.58,4.81,.37,.16);
    for(const k of [-1,1]){
      const x=k*2.25;
      m.block(black,x,.77,0,1.29,1.42,6.13,.27,.17);
      for(let j=-7;j<=7;j++)m.block(gunmetal,x,1.45,j*.385,1.23,.15,.29,.04);
      for(let j=-3;j<=3;j++){
        const start=m.vertices;
        m.drum(steel,k*2.87,.76,.78*j,.37,.08,'x');
        m.drum(black,k*2.92,.76,.78*j,.23,.07,'x');
        m.drum(patrol?rim:orange,k*2.97,.76,.78*j,.12,.04,'x');
        m.wheel(start,.78*j,.76,.37,2.25);
      }
      m.block(paint,x,1.71,-.4,1.32,.48,4.15,.19,.07);
      for(let j=-2;j<3;j++)m.block(black,x,1.97,-1.48+j*.2,.93,.05,.11);
      if(patrol){
        m.block(cobalt,x,1.99,-1.33,1.33,.21,1.82,.14,.04);
        m.block(cobalt,k*2.9,1.72,-.35,.07,.3,3.9,.02);
        for(let j=0;j<4;j++)for(const row of [-1,1]){
          m.badge(patrolWhite,x+row*.285,2.10,-1.88+.37*j+.18*row,.54,.35);
        }
        m.block(cobalt,x,1.98,-.12,1.31,.08,.29,.04);
        m.block(patrolWhite,x,1.79,2.69,1.3,.42,.8,.11,.06);
        m.block(navy,x,1.85,3.09,1.06,.31,.09,.04);
        m.block(black,k*.64,2.37,-1.88,1.22,.47,.97,.16,.06);
        m.block(steel,k*.62,2.65,-1.88,1.16,.14,.83,.17,.04);
      }
      m.block(steel,x,1.66,2.55,1.14,.33,.61,.14,.06);
      m.drum(black,k*VISE.mount,2,VISE.breech,.84,.24);
      m.drum(steel,k*VISE.mount,2.16,VISE.breech,.72,.15);
      m.drum(gunmetal,k*1.23,2.06,-2,.32,.96);
      m.drum(black,k*1.23,2.56,-2,.21,.04);
      m.block(gold,k*1.3,1.01,2.56,.68,.94,.83,.1,.06);
      m.block(gunmetal,k*.54,1.55,-2.64,.92,.61,.61,.08);
      m.block(red,k*.54,1.91,-2.64,.66,.13,.38);
    }
    m.block(black,0,2.07,-.32,2.53,.5,3.24,.46,.1);
    m.drum(steel,0,2.31,-.34,1.22,.22,'y',12);
    m.drum(black,0,2.45,-.34,1.04,.16,'y',12);
    m.block(black,0,1.65,2.53,1.92,1.31,.82,.18,.09);
    m.drum(steel,0,1.72,2.93,.72,.18,'z');
    m.drum(black,0,1.72,3.04,.55,.12,'z');
  });
  const engine=miniature('vise/engine',m=>{
    m.drum(red,0,2.57,-.34,.86,.15,'y',12);
    m.drum(white,0,2.69,-.34,.54,.12);
    for(let j=-3;j<=3;j++)m.block(j%2?orange:gold,j*.22,2.34,-2.0,.13,.14,.53);
  },light);
  const clutch=miniature('vise/clutch',m=>{
    m.drum(red,0,1.72,3.14,.49,.08,'z');
    m.drum(white,0,1.72,3.19,.25,.035,'z');
    for(const k of [-1,1])m.block(white,k*.33,2.4,2.52,.29,.17,.77);
  },light);
  const coils=miniature('vise/field-coils',m=>{
    for(const side of [-1,1])for(let j=0;j<4;j++){
      m.block(j===3?0xf6dbff:0xc982ff,side*.86,2.39,1.73+j*.35,.31,.14,.19);
    }
  },light);
  body.add(hull,engine,clutch,coils);
  // Repeat the roof opening on the nose and rear grilles. At turret
  // height the two raised shutters otherwise hide the exposed engine.
  const exposed=heavy?miniature('blockade/open',m=>{
    m.drum(0x52ffca,0,1.72,3.145,.5,.08,'z');
    m.drum(white,0,1.72,3.195,.24,.06,'z');
    for(const k of [-1,1]){
      m.block(0x52ffca,k*.54,1.58,-2.98,.82,.19,.09);
      m.block(0x52ffca,k*2.94,1.74,-.4,.11,.12,1.65);
    }
  },light):undefined;
  if(exposed){exposed.name='blockade-open';exposed.visible=false;body.add(exposed);}
  const beacon=patrol?patrolBar():undefined;
  if(beacon)body.add(beacon.roof);
  const arms=[-1,1].map(side=>{
    const key=(id:string)=>series+side+'/'+id;
    const stack=heavy?inductionStack(side):undefined;
    if(stack)body.add(stack.root);
    const lid=miniature(key('lid'),m=>{
      m.block(paint,0,0,0,1.08,.44,2.15,.2,.1);
      if(patrol)return;
      m.block(black,0,.211,0,.6,.09,1.5,.1);
      m.block(rim,-side*.23,.27,0,.15,.065,1.15);
    });
    const mount=new THREE.Group(),barrel=miniature(series+'cannon',m=>{
      m.drum(gunmetal,0,0,0,.58,1.3,'x');
      m.block(patrol?cobalt:paint,0,.15,.22,1.28,1.09,1.61,.24,.15);
      m.block(patrol?patrolWhite:gold,0,.63,.29,1.04,.17,.64,.06);
      m.drum(black,0,0,1.44,.4,1.46,'z');
      m.drum(steel,0,0,2.22,.27,1.38,'z');
      m.drum(black,0,0,2.87,.44,.86,'z');
      for(let j=0;j<3;j++)m.drum(j===2?(patrol?rim:gold):steel,0,0,2.56+j*.31,.46,.108,'z');
      if(heavy)for(const k of [-1,1]){
        m.block(gunmetal,k*.35,.19,1.82,.24,.47,1.82,.08,.04);
        m.block(gold,k*.35,.45,1.78,.17,.08,1.49,.04);
        m.block(steel,k*.63,.22,.22,.21,.83,1.48,.065,.046);
      }
      m.drum(steel,0,0,3.3,.367,.04,'z');
      m.drum(black,0,0,3.33,.254,.04,'z');
    });
    const sight=miniature('vise/gun-hot',m=>{
      m.drum(red,0,0,3.36,.2,.04,'z');
      m.block(white,0,.757,.3,.48,.045,.24);
    },light);
    const stump=miniature('vise/stump',m=>{
      m.drum(black,0,0,0,.49,.68,'z');
      m.drum(rust,0,0,.36,.39,.12,'z');
      m.drum(orange,0,0,.435,.2,.05,'z');
    });
    mount.position.set(side*VISE.mount,VISE.height,VISE.breech);
    mount.add(barrel,sight,stump);
    const ram=new THREE.Group();
    const tube=miniature('vise/tube',m=>{
      m.drum(black,0,0,.5,.23,1,'z');
      m.drum(gold,0,0,.42,.245,.66,'z');
      m.drum(steel,0,0,.94,.255,.12,'z');
    });
    const rod=miniature('vise/rod',m=>{
      m.drum(rim,0,0,.5,.148,1,'z');
      m.drum(gunmetal,0,0,.94,.23,.12,'z');
    });
    ram.position.set(side*1.3,1.11,2.26);
    ram.add(tube,rod);
    const joint=new THREE.Group(),plate=new THREE.Group();
    joint.name=key('hinge');
    joint.add(plate);
    const armor=miniature(key('shield'),m=>{
      for(const k of [-1,1]){
        m.block(black,0,k*1.04,0,4.5,.49,.52,.12,.04);
        m.block(patrol?cobalt:gold,0,k*1.08,.088,4.28,.34,.48,.08,.04);
        m.block(steel,k*2.08,0,0,.32,2.24,.52,.07);
        for(let j=-4;j<=4;j++)m.block(black,j*.432,k*1.085,.332,.21,.31,.05,.035);
      }
      for(let j=-1;j<=1;j++){
        m.block(gunmetal,j*1.17,0,0,.32,1.9,.36,.06);
        m.block(steel,j*1.17,0,.2,.13,1.55,.09);
      }
      if(patrol)for(const k of [-1,1]){
        m.block(cobalt,0,k*.84,.29,4.34,.34,.22,.09,.04);
        m.block(cobalt,0,k*1.02,-.26,4.28,.33,.08,.04);
        for(let j=-2;j<=2;j++)m.block(patrolWhite,j*.82,k*1.02,-.306,.4,.31,.028);
        m.block(rim,0,k*1.22,.11,4.36,.19,.47,.07,.025);
        for(const j of [-1,0,1]){
          const x=j*1.06;
          m.face(patrolWhite,[x-.48,k*.84-.14,.414],[x-.14,k*.84-.14,.414],
            [x+.19,k*.84+.14,.414],[x-.15,k*.84+.14,.414]);
        }
      }
      if(heavy){
        for(const k of [-1,1]){
          m.block(paint,0,k*.72,.32,3.94,.31,.22,.06);
          for(let j=-3;j<=3;j++){
            const x=j*.45;
            m.face(gold,[x-.18,k*.72-.13,.44],[x+.055,k*.72-.13,.44],
              [x+.215,k*.72+.13,.44],[x-.02,k*.72+.13,.44]);
          }
        }
        for(let j=-2;j<=2;j++){
          m.block(black,j*.65,1.39,-.13,.48,.27,.38,.045);
          m.block(steel,j*.65,1.54,-.13,.35,.06,.33,.04);
        }
      }
      m.block(orange,side*1.7,0,.1,.95,2.37,.51,.14,.07);
      m.drum(black,side*1.7,.12,.36,.52,.18,'z');
      m.drum(steel,side*1.7,.12,.47,.39,.08,'z');
      m.drum(rust,side*1.7,1.26,0,.4,.22);
    });
    const energy=miniature('vise/traces',m=>{
      for(let j=-4;j<=4;j++)m.block(ice,j*.44,0,0,.07,1.8,.49);
      for(const k of [-1,1])m.block(ice,0,k*.825,0,4,.09,.56);
      m.block(ice,0,1.29,0,4.09,.055,.33,.03);
    },light);
    const pod=miniature(key('pod'),m=>{
      m.drum(red,side*1.7,.12,.54,.32,.09,'z');
      m.drum(white,side*1.7,.12,.604,.15,.045,'z');
      m.drum(red,side*1.7,1.42,0,patrol ? 0.46 : 0.34,.14);
      if(patrol){
        for(const k of [-1,1])m.block(red,side*1.7,k*.82,.44,.69,.17,.08,.04);
        m.block(red,side*2.16,0,.32,.16,2.35,.22,.035);
      }
      m.drum(white,side*1.7,1.51,0,.18,.07);
    },light);
    const glass=new THREE.Mesh(film,field);glass.position.z=.14;
    const arc=miniature('vise/arc',m=>{
      m.block(white,0,0,.4,.24,2.48,.11);m.block(white,0,1.29,0,.31,.12,.62);
    },light);
    arc.name='gate-arc-'+side;
    const meter=miniature('vise/capacitor',m=>{
      for(let j=0;j<7;j++)m.block([ice,ice,white,gold,orange,red,red][j],.237+j*.434,1.349,0,.36,.105,.41,.03);
    },light);
    meter.position.x=-side*2.12;
    plate.add(armor,energy,glass,arc,pod,meter);
    body.add(lid,mount,ram,joint);
    return {side,stack,lid,mount,barrel,sight,stump,ram,tube,rod,joint,plate,energy,glass,arc,pod,meter};
  });
  function update(e:Enemy,op:Operation,reduced:boolean,death=0){
    const v=op.vise,t=op.tick,g=isStroke(op.ranged)?op.ranged:undefined;
    if(!v)return;
    const phase=op.phase===2?1:op.changingUntil?clamp01(1-(op.changingUntil-t)/48):0;
    const open=g&&coreOpen(g,t)?clamp01(Math.min(t-g.end,g.recover-t)/9):0;
    if(exposed)exposed.visible=!!g&&!death&&coreOpen(g,t)&&t<g.recover;
    const crush=g&&clutchExposed(g,t);
    const surge=!g?.press.jam&&g?.press.action==='discharge'&&t<g.end;
    const shock=death||!g||reduced?0:Math.sin(Math.PI*clamp01((t-g.fire)/13));
    beacon?.update(t,phase,reduced,death);
    clutch.visible=!!crush&&!death;engine.visible=!death;
    coils.visible=!!g&&!death&&pullStage(g,t,v)==='active';
    hull.position.set(0,-.6*death,-.21*shock);
    for(const a of arms){
      const i=indexOfArm(a.side),arm=v.arms[i],side=a.side;
      const fall=clamp01((death-(side<0 ? 0.06 : 0.31))/.62);
      if(a.stack){
        const start=op.mine!.lines[i],energized=start>0&&arm.hp>0;
        const extension=surge?1:energized?clamp01((t-start)/33):.22*phase;
        const {root,charge,fork}=a.stack;
        root.position.y=1.95+.65*extension-.56*fall;
        root.rotation.z=-side*(.12*extension+1.29*fall);
        charge.visible=!!arm.hp&&!death&&(energized||!!surge||v.charge>=50);
        fork.visible=charge.visible;
        fork.rotation.y=reduced?0:t*(surge ? 0.16 : 0.05);
      }
      a.lid.position.set(side*(.56+.19*phase+.76*open),2.81+.18*open-.68*death,-.34);
      a.lid.rotation.z=side*(.14*phase+open+fall);
      const pose=g?wing(g,side,t):undefined;
      const repair=arm.repair-t;
      const strength=arm.hp?1:1-clamp01(Math.min(VISE.repair-repair,repair)/22);
      const lift=(pose?.lift??0)*strength;
      if(!death){
        // Stow the mine rig along the tracks in transit. Sweep the hinges
        // around the nose before the plate becomes solid, and only fold it
        // back once the ram has returned from its stroke.
        const fold=!heavy?0:!g?1:t<g.end?
          1-clamp01((pose?.lift??0)/VISE.solidLift):clamp01((t-g.end-VISE.retract)/21);
        const swing=fold*fold*(3-2*fold)*Math.PI/2;
        const x=pose?pose.x/scale:side*VISE.wing/2,z=pose?pose.z/scale:VISE.front;
        a.joint.position.set(x*Math.cos(swing)+side*3.06*Math.sin(swing),1.37,z-2.65*Math.sin(swing));
        a.joint.rotation.y=(pose?.yaw??0)+side*swing;
        const lowered=(1-lift)*(1-fold);
        a.plate.rotation.x=lowered*1.46;
        a.plate.position.y=-.89*lowered;
      }else{
        a.plate.rotation.x=fall*1.57;a.plate.position.y=-fall;
        a.plate.position.x=side*fall*1.8;a.mount.rotation.x=fall*.94;
      }
      const active=!!arm.hp&&pose?.active&&!death;
      a.glass.visible=a.energy.visible=!!active;
      a.pod.visible=!!arm.hp&&!death&&(!heavy||!!active);
      const wind=g&&patrol?waveFront(g,side,t).age:undefined;
      const energy=wind!==undefined?(wind>0?0:clamp01(1+wind/VISE.pressLock)):surge?1:v.charge/VISE.capacity;
      a.meter.visible=!!active&&energy>0;
      a.meter.scale.x=side*energy;
      const age=t-(a.arc.userData.tick??-100);
      a.arc.visible=!!active&&age<12&&age>=0;
      if(a.arc.visible)a.arc.position.x=a.arc.userData.x+(a.arc.userData.edge-a.arc.userData.x)*age/12;
      const dx=a.joint.position.x-a.ram.position.x,dz=a.joint.position.z-a.ram.position.z;
      const length=Math.hypot(dx,dz),outer=Math.min(length*.79,2.1);
      a.ram.rotation.y=Math.atan2(dx,dz);
      a.tube.scale.z=outer;a.rod.position.z=outer;a.rod.scale.z=length-outer;
      a.ram.visible=!death||fall<.6;
      const shots=g&&gunWindow(g,side,t);
      const chase=v.chase?.side===side?v.chase:undefined;
      const recoil=chase&&t>=chase.fire?t-chase.fire:shots?.last?t-shots.last:Infinity;
      const firing=!!arm.gun&&(recoil<=2||!!chase&&t<chase.fire||!!shots?.next&&t>=shots.next-VISE.gunLock);
      a.mount.rotation.y=chase?chaseCannon(e,chase).aim:g?.press.aim[i]??0;
      a.barrel.visible=!!arm.gun;a.stump.visible=!arm.gun;
      a.sight.visible=firing&&!death;
      a.barrel.position.z=!arm.gun||reduced||recoil>=14?0:-.39*Math.sin(Math.PI*recoil/14);
    }
  }
  return {body,turret,gun,powerGuns,vents:undefined,update};
}
