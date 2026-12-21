import * as THREE from 'three';
import { miniature } from './miniature';
import { clamp01 } from './melee-shape';
import { CONFIG } from './config';
import { MILL, socketX, upgrades, upgradeLane, type Upgrade } from './foundry-shape';
import { progressAt } from './arsenal-shape';
import { bay, progress } from './factory-shape';
import type { Operation } from './operation';
import type { Enemy, Portal, Point } from './simulation';

const black=0x101b29,iron=0x384354,steel=0x98afbc,orange=0xe65518,gold=0xffb222,
  rust=0x963823,hot=0xff4314,cyan=0x55fcff,white=0xffefc2;
const lit=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
const sides=[-1,1];
function engine(){
  return miniature('mill/machine',m=>{
    m.block(black,0,1.6,0,13.8,2.15,10.5,1.05,.23);
    m.block(rust,0,2.25,0,14.6,1.65,10.85,.81,.27);
    m.block(iron,0,3.07,0,14.22,.39,10.39,.6,.1);
    m.block(black,0,3.7,-.69,6.9,1.45,5.46,.52,.25);
    m.block(orange,0,4.57,-1.23,6.21,1.22,3.72,.45,.24);
    m.block(iron,0,5.27,-1.23,6.24,.29,3.74,.4,.08);
    for(let j=-3;j<=3;j++){
      m.block(0x15445b,j*.81,4.65,.63,.68,.58,.15);
      m.block(0x7ce2df,j*.81,4.74,.74,.62,.21,.063);
      m.block(black,j*.81,5.48,-1.64,.58,.21,1.9);
      m.block(orange,j*.81,5.61,-1.64,.24,.08,1.64);
    }
    for(const k of sides){
      const x=k*4.8;
      m.block(black,k*6.8,3.4,-.4,.86,.34,8.32,.22);
      for(let j=-5;j<=5;j++){
        m.block(j%2?gold:black,k*6.8,3.58,j*.72-.3,.81,.06,.68);
        m.block(iron,k*7.18,2.27,j*.8,.4,1.52,.14);
      }
      for(let j=0;j<3;j++){
        m.drum(black,k*(3.8+j*.8),3.31,-.56,.31,4.23,'z');
        m.drum(j===1?orange:steel,k*(3.8+j*.8),3.4,-.55,.23,4.26,'z');
        for(const z of [-1.9,.73])m.drum(iron,k*(3.8+j*.8),3.41,z,.29,.19,'z');
      }
      m.block(orange,x,3.76,-3.42,3.76,1.05,2.65,.43,.12);
      m.block(black,x,4.27,-3.42,3.57,.26,2.32,.25);
      for(let j=0;j<6;j++){
        m.block(black,k*(2.18+j*.81),2.21,5.31,.77,1.67,.53,.1);
        m.block(j%2?gold:orange,k*(2.18+j*.81),2.62,5.58,.7,.36,.15);
      }
      m.drum(iron,k*2.66,3.32,2.32,1.06,.4,'y',16);
      m.block(iron,k*1.95,3.61,3.81,.62,.74,2.4,.15);
      m.block(gold,k*1.96,4.05,3.82,.48,.17,2.36);
    }
    for(let j=-4;j<=4;j++){
      m.block(black,j*1.37,2.54,-5.29,1.24,.96,.49,.15);
      m.block(orange,j*1.37,2.54,-5.54,1.13,.41,.08);
    }
  });
}
function track(){
  return miniature('mill/crawler',m=>{
    m.block(black,0,1,0,2.18,1.98,3.3,.38,.2);
    for(const side of sides){
      for(let j=-1;j<=1;j++){
        const start=m.vertices;
        m.drum(steel,side*1.06,.92,j*.93,.44,.24,'x',10);
        m.drum(black,side*1.17,.92,j*.93,.32,.15,'x');
        m.drum(orange,side*1.23,.92,j*.93,.16,.14,'x');
        m.wheel(start,j*.93,.92,.44,6.52);
      }
    }
    for(let j=-4;j<=4;j++)m.block(iron,0,1.99,j*.358,2.23,.21,.27,.055);
  });
}
function exhaust(){
  return miniature('mill/stack',m=>{
    m.drum(iron,0,1.96,0,.64,3.92,'y',12);
    for(let i=0;i<4;i++)m.drum(i%2?rust:steel,0,.68+i*.96,0,.67,.42,'y',12);
    for(const y of [.16,1.22,2.42,3.96])m.drum(black,0,y,0,.72,.19,'y',12);
    m.drum(orange,0,4.05,0,.6,.08,'y',12);
    m.drum(black,0,4.11,0,.5,.05,'y',12);
  });
}
function attachment(kind:Upgrade|'gun'){
  return miniature('mill/module/'+kind,m=>{
    m.drum(black,0,0,0,.83,.3,'y',12);
    m.drum(steel,0,.22,0,.72,.19,'y',12);
    m.block(iron,0,.64,0,1.32,.81,1.43,.22,.1);
    if(kind==='gun'||kind==='gatling'){
      m.block(kind==='gun'?gold:orange,0,1,0,1.49,.46,1.59,.18,.09);
      const n=kind==='gun'?2:6;
      for(let i=0;i<n;i++){
        const a=i*2*Math.PI/n;
        m.drum(black,Math.cos(a)*.36,.79+Math.sin(a)*.33,1.11,.14,1.8,'z');
        m.drum(steel,Math.cos(a)*.36,.79+Math.sin(a)*.33,1.81,.16,.16,'z');
      }
    }else if(kind==='rocket'){
      for(const x of [-.45,0,.45])for(const z of [-.34,.34]){
        m.drum(black,x,1,z,.22,1.13);
        m.drum(hot,x,1.64,z,.16,.21);
      }
    }else if(kind==='plate'){
      for(let j=0;j<3;j++)m.block(j===1?gold:steel,0,.39+.51*j,.37,2.07,.49,1.1,.09,.06);
    }else if(kind==='repair'){
      m.block(0x16b991,0,1,0,1.47,.6,1.55,.14);
      m.block(white,0,1.32,0,1.18,.07,.35);m.block(white,0,1.32,0,.35,.08,1.18);
    }else for(const d of sides){
      m.drum(kind==='torch'?orange:hot,d*.44,1,.41,.31,1.6,'z');
      m.drum(kind==='torch'?gold:cyan,d*.44,1,1.25,.3,.17,'z');
    }
  });
}
function welder(k:number){
  const root=new THREE.Group();
  const arm=miniature('mill/gantry',m=>{
    m.block(gold,0,0,.5,.45,.52,1);
    for(let i=0;i<8;i++)m.block(black,0,.28,(i+.5)/8,.41,.07,.042);
  });
  const post=miniature('mill/crane',m=>{
    m.drum(iron,0,4.3,0,.64,2.2);
    m.drum(orange,0,5.55,0,.56,.45);
    m.drum(gold,0,5.88,0,.4,.26);
  });
  const hand=miniature('mill/hand',m=>{
    m.drum(black,0,-.5,0,.15,1);
    m.drum(orange,0,-1,0,.48,.16);
    for(const s of sides)m.block(iron,s*.39,-1.16,0,.15,.4,.35);
  });
  const spark=miniature('mill/spark',m=>{
    m.drum(cyan,0,-1.46,0,.31,.38);
    for(const s of sides)m.block(white,0,-1.47,0,s===1?1.72:.1,.14,s===1 ? 0.1 : 1.72);
  },lit);
  root.position.set(2.7*k,0,2.31);root.add(arm,post,hand);hand.add(spark);
  const from=new THREE.Vector3(0,5.73,0),forward=new THREE.Vector3(0,0,1);
  function move(x:number,z:number,working:boolean,t:number,grip?:number){
    from.y=grip===undefined?5.73:Math.max(5.73,grip+1.42);
    post.scale.y=from.y/5.73;
    const span=new THREE.Vector3(x-2.7*k,0,z-2.31);
    arm.position.copy(from);arm.scale.z=span.length();arm.quaternion.setFromUnitVectors(forward,span.normalize());
    hand.position.set(x-2.7*k,from.y,z-2.31);
    hand.scale.y=grip!==undefined?(from.y-grip)/1.15:working?2.9+.17*Math.sin(t*.14):1;
    spark.visible=working&&t%8<5;spark.rotation.y=t*.51;
  }
  move(4*k,2,false,0);
  return {root,move};
}
export function buildFoundry(){
  const body=new THREE.Group(),turret=new THREE.Group(),gun=new THREE.Group(),powerGuns=new THREE.Group();
  body.name='operation-foundry';
  const deck=engine(),trucks=Array.from({length:6},()=>track());
  trucks.forEach((truck,i)=>truck.userData.axleSide=i%2?1:-1);
  const stacks=[-5.65,-3.94,3.94,5.65].map(x=>{
    const stack=exhaust();stack.position.set(x,4.34,-3.51);return stack;
  });
  const core=miniature('mill/fire',m=>{
    for(let i=0;i<4;i++)m.drum([black,hot,gold,white][i],0,0,0,1.68-i*.38,.12+i*.07,'y',18);
  },lit);
  core.position.set(0,3.4,3.65);
  const lid=miniature('mill/lid',m=>{
    m.drum(iron,0,0,0,1.65,.23,'y',16);
    for(let i=-3;i<=3;i++)m.block(black,i*.36,.13,0,.24,.09,2.58-.34*Math.abs(i));
  });
  const rolls=sides.map(d=>{
    const drum=miniature('mill/teeth',m=>{
      m.drum(black,0,0,0,.56,3.7,'x',12);
      for(let i=-4;i<=4;i++)m.drum(i%2?steel:orange,i*.41,0,0,.66,.23,'x',6);
    });
    drum.position.set(0,1.76+d*.71,5.46);return drum;
  });
  const arms=sides.map(welder);
  const bases=socketX.map((x,i)=>{
    const stand=miniature('mill/tower',m=>{
      m.block(black,0,.84,0,2.29,1.71,2.09,.16,.12);
      for(const k of sides){
        m.block(orange,k*.94,.92,0,.26,1.84,2.07);
        m.block(gold,0,1.39,k*1.06,1.55,.28,.14);
      }
      m.drum(steel,0,1.88,0,1.11,.44);
      m.drum(black,0,2.13,0,1.29,.18);
    });
    const halo=miniature('mill/weld',m=>{
      for(let j=0;j<12;j++){
        const x=Math.cos(j*Math.PI/6),z=Math.sin(j*Math.PI/6);
        m.drum(j%2?gold:cyan,1.35*x,0,1.35*z,.14,.18);
        m.block(j%2?white:gold,1.65*x,.55,1.65*z,.12,.65+(j%3)*.29,.12);
      }
    },lit);
    const root=new THREE.Group();
    root.add(stand,halo);root.position.set(x,3.09,i<2?3.82:4.1);
    root.visible=false;body.add(root);return {root,stand,halo};
  });
  const pods=Array.from({length:6},(_,i)=>{
    const root=new THREE.Group(),parts=i<2?[attachment('gun')]:upgrades.map(attachment);
    for(const q of parts)q.visible=i<2;
    root.add(...parts);root.position.set(i<2?(i?4.55:-4.55):socketX[i-2],3.1,4.65);
    const flash=miniature('mill/flash',m=>m.drum(white,0,.8,2.29,.34,.79,'z'),lit);
    flash.visible=false;root.add(flash);root.visible=i<2;return {root,parts,flash};
  });
  body.add(deck,core,lid,...stacks,...trucks,...rolls,...arms.map(a=>a.root),...pods.map(p=>p.root));
  function deploy(u:number){
    trucks.forEach((q,i)=>{
      q.scale.y=.42+.58*u;q.position.set((i%2?1:-1)*(5.8+.72*u),0,(Math.floor(i/2)-1)*3.52);
    });
  }
  deploy(0);lid.position.copy(core.position);lid.position.y+=.3;
  function enter(p:Portal,_t:number,_a:number,reduced:boolean){
    const u=clamp01(1-p.remaining/CONFIG.waves.warning);
    body.rotation.y=Math.PI;body.position.x=reduced?0:23*(1-u)**2;
    stacks.forEach((q,i)=>q.scale.y=clamp01(2*u-i*.25));
  }
  function update(e:Enemy,op:Operation,reduced:boolean){
    const a=op.foundry!,t=op.tick,g=op.production!.cycle;
    const u=a.free?progressAt(t,a.free,MILL.breakout):0;
    deploy(u);
    body.rotation.y=e.bodyAngle;body.position.set(0,reduced?0:.05*Math.sin(a.travel*6)+.41*Math.sin(u*Math.PI),0);
    body.rotation.z=reduced?0:.048*Math.sin(u*Math.PI)*Math.sin(t*.26);
    for(const q of stacks)q.scale.y=1;
    const open=a.panic||t<a.hot||t<a.pull;
    core.scale.setScalar(open?(a.panic?1.49:1.08)+(reduced?0:.07*Math.sin(t*.23)):.91);
    core.position.z=open?4.93:3.65;
    core.position.y=open?4.27:3.4;
    lid.position.z=3.65-(open?3.15:0);
    rolls.forEach((q,i)=>{q.rotation.x=reduced?0:t*(i ? 0.19 : -.19);q.position.z=5.46+u*.44;});
    const weapons=[...a.guns,...a.mounts];
    const busy=new Set<number>();
    pods.forEach(({root,parts,flash},i)=>{
      const v=weapons[i];
      root.visible=!!v?.hp;
      if(i>=2){
        const base=bases[i-2],part=a.mounts[i-2];
        base.root.visible=!!part;
        if(!part)return;
        const age=t-part.at,lift=reduced?1:clamp01(age/MILL.fit);
        const slide=THREE.MathUtils.smoothstep(lift,.24,.77);
        const rise=THREE.MathUtils.smoothstep(lift,0,.36);
        const drop=THREE.MathUtils.smoothstep(lift,.76,1);
        const lane=upgradeLane(part.kind,a.seed);
        const dest=base.root.position;
        const x=THREE.MathUtils.lerp(e.x+(lane===2?8:-8),dest.x,slide);
        const z=THREE.MathUtils.lerp(7.35,dest.z,slide);
        const y=1.2+6.44*rise-2.34*drop;
        base.stand.scale.y=part.hp ? 0.06+.94*THREE.MathUtils.smoothstep(lift,.14,.78) : 0.23;
        base.halo.visible=!!part.hp&&age<MILL.fit+40&&lift>.75;
        base.halo.position.y=2.36;
        base.halo.rotation.y=reduced?0:age*.15;
        root.position.set(x,y,z);
        root.scale.setScalar(1.36+.16*rise+.19*Math.sin(Math.PI*drop));
        if(!reduced&&part.hp&&age<MILL.fit+24){
          const arm=lane===2?1:0;
          const release=THREE.MathUtils.smoothstep(age,MILL.fit,MILL.fit+24);
          busy.add(arm);
          arms[arm].move(THREE.MathUtils.lerp(x,arm?4.1:-4.1,release),
            THREE.MathUtils.lerp(z,2.1,release),lift<.2||lift>.84&&release<.1,t,
            THREE.MathUtils.lerp(y+1.91,4.58,release)+Math.sin(release*Math.PI)*1.14);
        }
      }
      if(!v?.hp)return;
      root.rotation.y='kind' in v&&v.kind==='plate'?0:v.angle-e.bodyAngle;
      parts.forEach((q,j)=>q.visible=!('kind' in v)||v.kind===upgrades[j]);
      flash.visible=!!v.shot&&t-v.shot<4&&!reduced;
    });
    arms.forEach((arm,i)=>{
      if(busy.has(i))return;
      const lines=g?.kind==='batch'?g.lines.filter(q=>(g.heavy||q.side===(i?1:-1))&&q.result==='pending'&&t>=q.start):[];
      const l=lines.find(q=>q.upgrade&&progress(q,t)>.6)??lines[0];
      if(l&&g?.kind==='batch'){
        const at=bay(g,l),v=progress(l,t);
        arm.move(e.x-at.x+(g.heavy?(i?1.3:-1.3):0),7.33+Math.sin(v*13)*.4,!reduced,t);
      }else arm.move((i?1:-1)*(4.1+.8*u),2.1+2*u,false,t);
    });
  }
  function retire(_p:Point,age:number,reduced:boolean){
    const crash=progressAt(age,MILL.rupture,1.84);
    bases.forEach(({root,halo},i)=>{halo.visible=false;root.scale.y=1-progressAt(age,1.39+i*.5,1.22);});
    body.position.set(0,-.75*clamp01(age)-5.2*crash,0);
    body.rotation.z=reduced?0:.14*clamp01(age/4);
    stacks.forEach((q,i)=>{
      const fall=progressAt(age,1.24+i*.89,1.52);
      q.rotation.z=(i<2?1:-1)*1.83*fall;q.position.y=4.34-3.38*fall;
    });
    arms.forEach(({root,move},i)=>{move(i?3:-3,4,false,0);root.rotation.x=-1.35*progressAt(age,.46+i*.72,1.42);});
    pods.forEach(({root,flash},i)=>{flash.visible=false;root.position.y=3.1-3*progressAt(age,.24+i*.57,1.15);});
    lid.position.z=3.65-3.33*progressAt(age,3.2,1.42);
    core.scale.setScalar(1+1.9*progressAt(age,5,1.45));core.visible=age<MILL.rupture;
  }
  return {body,turret,gun,powerGuns,vents:undefined,enter,update,retire};
}
