import * as THREE from 'three';
import { damageStage } from './support';
import type { Enemy,Tank } from './simulation';
import { ENEMY_META } from './config';
import { TankAnimation,bindWheels } from './tank-animation';
import { miniature } from './miniature';
const cube=new THREE.BoxGeometry(1,1,1),flame=new THREE.ConeGeometry(1,1,5),cloud=new THREE.IcosahedronGeometry(1,0);
const hot=new THREE.Color(0xec5933);
const impactColor=new THREE.Color(0xff9a55);
const scar=new THREE.MeshStandardMaterial({color:0x263737,roughness:1}),fire=new THREE.MeshBasicMaterial({color:0xffaa48,toneMapped:false}),core=new THREE.MeshBasicMaterial({color:0xffe1a4,toneMapped:false}),smoke=new THREE.MeshBasicMaterial({color:0x4b5558,transparent:true,opacity:.45,depthWrite:false});
const molten=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
// Each of the four removable covers is parented to the hull, never the turret.
function armorPanel(){
  const cover=miniature('breaker-cover',m=>{
    m.block(0x24354c,0,0,0,1.02,.24,.45,.07,.05);
    m.block(0x607591,0,.118,0,.94,.105,.4,.06,.038);
    for(const side of [-1,1]){
      m.block(0xffb642,side*.32,.175,0,.105,.026,.33);
      m.block(0xffb642,side*.32,.04,.222,.105,.2,.03);
      m.drum(0xb6c8d4,side*.21,.18,0,.04,.028);
    }
  });
  cover.name='armor-plate';
  return cover;
}
function openEngine(){
  const socket=new THREE.Group();
  socket.add(miniature('exposed-pistons',m=>{
    m.block(0x321827,0,-.08,0,1.07,.24,.51,.066);
    m.block(0xff3a0e,0,.046,0,.99,.065,.435,.035);
    for(const sign of [-1,1]){
      m.block(0xffb32f,sign*.46,.13,0,.07,.16,.49);
      m.block(0xff661c,0,.02,sign*.254,.82,.178,.04);
      for(let i=-2;i<=2;i++)m.block(0xffec80,i*.16,.04,sign*.279,.081,.13,.04);
    }
  },molten));
  for(const x of [-.205,.205]){
    const rotor=miniature('breaker-gear',m=>{
      m.drum(0xffad21,0,0,0,.194,.085);
      m.drum(0xfffaad,0,.053,0,.116,.055);
      m.drum(0x802208,0,.085,0,.052,.024);
      for(const side of [-1,1]){
        m.block(0xfffbc4,side*.161,.056,0,.094,.046,.061);
        m.block(0xfffbc4,0,.056,side*.161,.061,.046,.094);
      }
    },molten);
    rotor.position.set(x,.128,0);socket.add(rotor);
  }
  return socket;
}
function mounts(body:THREE.Group,kind:Enemy['kind']){
  return [0,1,2,3].map(side=>{
    const socket=new THREE.Group(),cover=armorPanel(),angle=side*Math.PI/2;
    const drill=side===0&&kind==='drill',factory=side===2&&kind==='factory';
    const machine=body.name==='operation-'+kind;
    const distance=machine?(kind==='factory'?(side%2?3.26:2.81):kind==='saw'?1.52:kind==='drill'?2.27:kind==='squall' ? 0.94 : kind==='barrier'?1.06:side%2===0?1.58:1.17):drill?1.14:factory?1.22:.94;
    if(machine)socket.scale.setScalar(kind==='saw'?1.24:kind==='drill'||kind==='factory'?1.46:.94);
    socket.rotation.y=angle;
    socket.position.set(Math.sin(angle)*distance,machine?(kind==='saw'?1.06:kind==='drill'||kind==='factory'?1.51:1.02):drill?1.34:factory?1.54:.94,Math.cos(angle)*distance);
    socket.add(cover);body.add(socket);
    return {socket,cover};
  });
}
/** Clone only mutable paint once per tank. Accent/name materials keep their identity. */
export class TankCondition {
 private paints:{material:THREE.MeshStandardMaterial;base:THREE.Color;emissive:THREE.Color;intensity:number;module:boolean}[]=[];
 private scars=new THREE.Group();private fire=new THREE.Group();private smoke=new THREE.Group();
 private panels?:ReturnType<typeof mounts>;
 private engine?:THREE.Group;
 readonly wheels?:TankAnimation;
 constructor(root:THREE.Group,private body:THREE.Group,turret:THREE.Group){
  const trucks=new Map<number,THREE.MeshStandardMaterial>();
  let wheels:TankAnimation|undefined;
  const clones=new Map<THREE.Material,THREE.MeshStandardMaterial>(),moduleClones=new Map<THREE.Material,THREE.MeshStandardMaterial>();
  for(const g of [body,turret])g.traverse(o=>{if(!(o instanceof THREE.Mesh)||!(o.material instanceof THREE.MeshStandardMaterial))return;
   // Glass, identifying accents and module inserts stay legible over hot metal.
   if(o.userData.identity)return;
   if(o.material.emissiveIntensity>.1&&o.material.emissive.getHex()!==0)return;
   const axle=o.geometry.userData.axle;
   const cache=o.userData.moduleId?moduleClones:clones;
   const side=o.userData.axleSide??0;
   let copy=axle?trucks.get(side):cache.get(o.material);
   if(!copy){
     copy=o.material.clone();
     if(axle){
       let scale=1;
       for(let node:THREE.Object3D|null=o;node&&node!==root;node=node.parent)scale*=node.scale.z;
       wheels??=new TankAnimation(axle.radius*scale,axle.spacing*scale);
       bindWheels(copy,wheels.phase,axle.height,side);
       trucks.set(side,copy);
     }else cache.set(o.material,copy);
     this.paints.push({material:copy,base:copy.color.clone(),emissive:copy.emissive.clone(),intensity:copy.emissiveIntensity,module:!!o.userData.moduleId});
   }
   o.material=copy;
  });
  this.wheels=wheels;
  root.userData.ownedMaterials=[...(root.userData.ownedMaterials??[]),...clones.values(),...moduleClones.values(),...trucks.values()];
  const add=(g:THREE.Group,geom:THREE.BufferGeometry,m:THREE.Material,x:number,y:number,z:number,sx:number,sy:number,sz:number)=>{const q=new THREE.Mesh(geom,m);q.position.set(x,y,z);q.scale.set(sx,sy,sz);g.add(q);return q;};
  for(const x of [-.63,.63]){add(this.scars,cube,scar,x,.6,-.28,.018,.24,.68);add(this.scars,cube,scar,x,.9,-.5,.14,.018,.55);}
  for(const x of [-.32,.3]){add(this.fire,flame,fire,x,1.18,-.83,.2,.8,.2);add(this.fire,flame,core,x,1.1,-.78,.11,.52,.11);}
  add(this.smoke,cloud,smoke,-.18,1.6,-.95,.3,.34,.3);add(this.smoke,cloud,smoke,.12,1.98,-1.05,.36,.27,.32);
  this.scars.visible=this.fire.visible=this.smoke.visible=false;body.add(this.scars,this.fire,this.smoke);
 }
 update(t:Tank,time:number,reduced:boolean,flash=false,impact=0,now=0){
  const e=t as Enemy,plate=e.plate,breached=plate&&plate.until>now;
  if(e.kind&&ENEMY_META[e.kind].tier!=='regular'&&!e.raceBoss&&e.shade?.type!=='echo'){
    const panels=this.panels??=mounts(this.body,e.kind);
    if(this.engine)this.engine.visible=false;
    for(const [side,{socket,cover}] of panels.entries()){
      if(!breached||plate.side!==side){
        cover.visible=true;cover.position.set(0,0,0);cover.rotation.set(0,0,0);
        continue;
      }
      const engine=this.engine??=openEngine();
      if(engine.parent!==socket)socket.add(engine);
      engine.visible=true;
      const age=Math.max(0,now-plate.at),u=Math.min(1,age/.61);
      engine.children[1].rotation.y=reduced?0:age*8;
      engine.children[2].rotation.y=reduced?0:-age*8;
      cover.visible=!reduced&&u<1;
      cover.position.set(-.55*u,4.7*u*(1-u)-1.2*u,2.08*u);
      cover.rotation.set(5.2*u,1.35*u,2.7*u);
    }
  }
  const stage=damageStage(t.hp,t.maxHp);this.scars.visible=stage>=1;this.smoke.visible=stage>=2;this.fire.visible=stage>=3;
  const fury=t.role==='assault'&&(t.netPower??0)>0;
  const heat=!!t.adrenaline&&t.hp>0;
  for(const p of this.paints){p.material.color.copy(p.base);p.material.emissive.copy(p.emissive);p.material.emissiveIntensity=p.intensity;
   if(heat){p.material.color.lerp(hot,.66);p.material.emissive.setHex(0x9d2307);p.material.emissiveIntensity=.4;}
   // Keep the driver's paint readable behind the illuminated armour.
   if(fury&&!heat&&!p.module){p.material.emissive.setHex(0xff8c25);p.material.emissiveIntensity=reduced?0.09:.09+.035*Math.sin(time*5);}
   if(flash&&p.module){p.material.emissive.copy(p.base);p.material.emissiveIntensity=.8;}
   if(breached){
    p.material.emissive.setHex(0xf63b03);p.material.emissiveIntensity=reduced ? 0.1 : 0.12+.05*Math.sin(time*8);
   }
   if(impact>0&&!p.module){
    const glow=impact * (reduced ? 0.32 : 1);
    p.material.emissive.lerp(impactColor,glow);
    p.material.emissiveIntensity=Math.max(p.material.emissiveIntensity,glow*.92);
   }
  }
  this.fire.scale.y=reduced?1:1+Math.sin(time*13+t.id)*.1;this.smoke.position.y=reduced?0:Math.sin(time*2+t.id)*.04;
 }
}
