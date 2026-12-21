import * as THREE from 'three';
import { RACE_BOSSES, turnDistance, type RaceBossKind } from './race-boss';
import { raceBox, raceCylinder, racePaint } from './race-scenery';
import type { Enemy } from './simulation';
import { TankAnimation, animatedTracks } from './tank-animation';
import { corners, miniature } from './miniature';
import { batchRigid } from './render-batches';
import { GUN } from './weapons';

const iron=racePaint(0x3f5159,.55);
const edge=racePaint(0x879a9d,.49), black=racePaint(0x111b20), yellow=racePaint(0xe8a849);
const cream=racePaint(0xdacfb3), brake=racePaint(0x642e2d,.36);
const viewport=new THREE.MeshBasicMaterial({color:0xb8f7ed,toneMapped:false});
const bulb=new THREE.MeshBasicMaterial({color:0xff9b54,toneMapped:false});
const danger=new THREE.MeshBasicMaterial({color:0xff4933,toneMapped:false});
const targetRing=new THREE.RingGeometry(.94,1,48);
const paints={
  railShield:racePaint(0xc29b52,.38),
  railWrecker:racePaint(0xb35a34,.4),
  railSwitcher:racePaint(0x3d6692,.38),
  railTitan:racePaint(0x963b33,.43),
};

const bevel=new THREE.ExtrudeGeometry(new THREE.Shape([
  new THREE.Vector2(-.5,-.5),new THREE.Vector2(.5,-.5),new THREE.Vector2(.4,.5),new THREE.Vector2(-.4,.5),
]),{depth:1,bevelEnabled:false});
bevel.translate(0,0,-.5);

function mesh(geometry:THREE.BufferGeometry,paint:THREE.Material,x:number,y:number,z:number,w:number,h:number,d:number){
  const part=new THREE.Mesh(geometry,paint);
  part.position.set(x,y,z);
  part.scale.set(w,h,d);
  part.castShadow=true;
  part.receiveShadow=true;
  return part;
}
const block=(paint:THREE.Material,x:number,y:number,z:number,w:number,h:number,d:number)=>mesh(raceBox,paint,x,y,z,w,h,d);
const plate=(paint:THREE.Material,x:number,y:number,z:number,w:number,h:number,d:number)=>mesh(bevel,paint,x,y,z,w,h,d);
function cylinder(paint:THREE.Material,x:number,y:number,z:number,r:number,length:number,axis:'x'|'y'|'z'='y'){
  const part=mesh(raceCylinder,paint,x,y,z,r,length,r);
  if(axis==='x')part.rotation.z=Math.PI/2;
  if(axis==='z')part.rotation.x=Math.PI/2;
  return part;
}

interface GunView { pivot:THREE.Group; barrel:THREE.Group; }

export class RaceBossView {
  readonly root=new THREE.Group();
  private hull=new THREE.Group();
  private guns: GunView[];
  private radar?:THREE.Group;
  private rack?:THREE.Group;
  private shields:THREE.Group[]=[];
  private marker?:THREE.Mesh;
  private health:THREE.Mesh;

  private motion:TankAnimation;
  constructor(private kind:RaceBossKind) {
    const {width,length,height,guns}=RACE_BOSSES[kind], paint=paints[kind];
    this.root.add(this.hull);
    this.motion=new TankAnimation(kind==='railTitan' ? 0.439 : 0.334,width/2);
    this.carriage(width,length,paint.color.getHex());
    this.guns=guns.map((mount,index)=>this.makeGun(mount,paint,kind==='railTitan'&&index===0));
    if(kind==='railShield')this.makeShields();
    if(kind==='railWrecker')this.makeWinch();
    if(kind==='railSwitcher')this.makeRadar();
    if(kind==='railTitan')this.makeTitan();
    // Keep hinges, radar, and recoil pivots independent.
    batchRigid(this.hull);
    for(const shield of this.shields)batchRigid(shield);
    for(const {barrel,pivot} of this.guns){batchRigid(barrel);batchRigid(pivot);}
    if(this.rack)batchRigid(this.rack,new Set(),true);
    if(this.radar)batchRigid(this.radar);
    this.health=block(danger,0,height+.5,0,width*.65,.084,.085);
    this.health.castShadow=this.health.visible=false;
    const target=new THREE.Mesh(targetRing,danger);
    target.rotation.x=-Math.PI/2;
    target.scale.set(length*.67,width*.71,1);
    target.position.y=.19-GUN.rootY;
    this.root.add(this.health);this.hull.add(target);
  }

  private carriage(width:number,length:number,paint:number){
    const tall=this.kind==='railTitan',w=tall ? 0.95 : .63,n=tall?7:5;
    const material=animatedTracks(this.motion.phase,.529);
    this.root.userData.ownedMaterials=[material];
    this.hull.add(miniature('rail/'+this.kind,m=>{
      m.block(0x26374a,0,.794,0,width*.78,1.1,length*.88,.35,.12);
      m.block(paint,0,1.336,.08,width*.82,.64,length*.86,.395,.15);
      for(const side of [-1,1]){
        const x=side*(width-w)/2;
        const tread=corners(length,1.055,.33);
        m.loft('x',x,.55,0,0x1d2c3d,[[-w/2,tread],[w/2,tread]]);
        m.block(paint,x,1.132,0,w+.035,.327,length*.883,.173,.086);
        m.block(0xffedb5,x,1.302,length*.24,w*.78,.035,.28);
        for(let i=0;i<n;i++){
          const z=length*.76*(i/(n-1)-.5),radius=tall ? 0.439 : .334;
          const start=m.vertices;
          m.drum(0x4d6374,side*width/2,.529,z,radius,.119,'x');
          m.drum(i===0||i===n-1?0xb7c9d4:paint,side*(width/2+.065),.529,z,radius*.57,.064,'x');
          m.tagTread(start,1,z);
        }
        m.block(0x26374a,x,.51,length/2,.48,.175,.064);
        m.block(0xffc462,side*.54,.915,length*.443,.46,.188,.071);
      }
    },material));
  }

  private makeGun(mount:typeof RACE_BOSSES[RaceBossKind]['guns'][number],paint:THREE.Material,heavy:boolean):GunView {
    const size=heavy?1.18:.82, radius=heavy ? 0.23 : .15;
    this.hull.add(cylinder(black,mount.x,mount.y-.42,mount.z,size*.66,.23));
    const pivot=new THREE.Group(), barrel=new THREE.Group();
    pivot.position.set(mount.x,mount.y,mount.z);
    pivot.add(plate(paint,0,-.1,-.06,size*1.35,.67,size*1.45),
      block(iron,0,.28,-.26,size*.83,.13,size*.52),block(viewport,0,.15,size*.63,size*.68,.083,.05),
      block(edge,size*.26,.35,-.19,size*.26,.07,size*.4),barrel);
    barrel.add(block(iron,0,0,size*.53,size*.57,.38,size*.56),
      cylinder(edge,0,0,mount.length*.57,radius,mount.length*.67,'z'),
      cylinder(iron,0,0,mount.length-.135,radius*1.5,.27,'z'),
      cylinder(black,0,0,mount.length-.018,radius*.77,.037,'z'));
    this.hull.add(pivot);
    return {pivot,barrel};
  }

  private makeShields(){
    for(const side of [-1,1]){
      const arm=new THREE.Group();
      arm.position.set(side*.91,1.39,1.65);
      arm.add(plate(iron,0,0,-.025,1.64,1.76,.49),
        plate(paints.railShield,0,.07,.217,1.47,1.53,.145),
        block(cream,0,-.21,.298,1.17,.23,.069),block(black,0,.33,.298,.88,.13,.075),
        block(viewport,0,.34,.34,.61,.045,.045),block(iron,0,-.76,.24,1.5,.14,.12));
      arm.add(block(yellow,0,-.17,.347,.35,.72,.087));
      this.hull.add(arm);
      this.shields.push(arm);
    }
    this.hull.add(block(yellow,0,1.67,-1.16,1.86,.13,.58),block(iron,0,1.76,-1.17,1.43,.075,.29));
  }

  private makeWinch(){
    for(const side of [-1,1]){
      const leg=block(iron,side*.95,1.96,-1.1,.22,1.72,.23);
      leg.rotation.x=.44;
      const brace=block(yellow,side*.95,2.1,-1.18,.15,1.37,.13);
      brace.rotation.x=-.58;
      this.hull.add(leg,brace,block(cream,side*1.08,1.52,-.65,.18,.35,.77));
    }
    this.hull.add(cylinder(iron,0,2.63,-1.55,.29,1.94,'x'),
      cylinder(edge,0,2.63,-1.55,.24,1.31,'x'),block(yellow,0,2.47,-1.9,1.82,.19,.16),
      block(iron,0,1.38,-1.96,.97,.45,.28),block(bulb,-.75,2.81,-1.55,.21,.19,.21));
    for(const x of [-.5,.5])this.hull.add(cylinder(yellow,x,2.63,-1.55,.267,.18,'x'));
    this.rack=new THREE.Group();
    const mount=RACE_BOSSES.railWrecker.mortar;
    this.rack.position.set(mount.x,mount.y,mount.z);
    this.rack.add(cylinder(yellow,0,0,0,.42,.3));
    const tube=new THREE.Group();
    tube.rotation.x=-mount.pitch;
    tube.add(cylinder(iron,0,0,.5,.25,mount.tip,'z'),cylinder(black,0,0,mount.tip-.016,.183,.032,'z'));
    this.rack.add(tube);
    this.hull.add(this.rack);
  }

  private makeRadar(){
    this.radar=new THREE.Group();
    this.radar.position.set(0,2.18,-1.0);
    this.radar.add(cylinder(iron,0,.28,0,.16,.66),plate(iron,0,.71,0,2.096,.38,.45),
      block(viewport,0,.73,.226,1.63,.19,.09),block(iron,-.68,1.04,-.11,.087,.58,.087),
      block(bulb,-.68,1.34,-.11,.125,.11,.125));
    for(const side of [-1,1]){
      this.hull.add(block(cream,side*1.16,1.58,-1.35,.32,.1,.79),
        block(viewport,side*1.15,1.28,1.99,.28,.107,.12));
    }
    this.hull.add(this.radar);
  }

  private makeTitan(){
    for(const side of [-1,1]){
      const armor=plate(brake,side*2.15,1.38,.05,1.04,.63,4.9);
      armor.rotation.z=side*-.12;
      this.hull.add(armor,block(iron,side*2.05,1.72,-1.89,.71,.18,1.76),
        block(edge,side*2.18,1.66,1.35,.46,.085,1.9),
        block(cream,side*2.1,1.33,2.53,.31,.14,.81));
      for(const z of [-2.4,-1.93,-1.46])this.hull.add(block(yellow,side*2.06,1.83,z,.48,.14,.225));
    }
    const plow=plate(iron,0,.69,3.12,4.46,1.08,.83);
    plow.rotation.x=-.24;
    this.hull.add(plow,plate(brake,0,1.33,2.91,3.77,.35,.65));
    for(let i=-3;i<=3;i++){
      const tooth=plate(i%2?edge:iron,i*.54,.47,3.51,.38,.48,.21);
      tooth.rotation.z=Math.PI;
      this.hull.add(tooth);
    }
    for(const x of [-1.56,1.56])this.hull.add(block(bulb,x,1.2,3.42,.51,.19,.16));
    this.marker=block(danger,0,1.45,3.19,1.44,.15,.13);
    this.hull.add(this.marker,plate(paints.railTitan,0,1.84,.58,2.48,.66,3.12),
      cylinder(iron,0,2.22,-2.69,.75,.91));
    const mount=RACE_BOSSES.railTitan.rack, tubes=new THREE.Group();
    this.rack=new THREE.Group();
    this.rack.position.set(mount.x,mount.y,mount.z);
    tubes.rotation.x=-mount.pitch;
    tubes.add(plate(brake,0,0,.26,1.63,.43,1.5),block(edge,0,-.2,.37,1.47,.15,1.51));
    for(let i=0;i<4;i++){
      const x=(i-1.5)*.32;
      tubes.add(cylinder(iron,x,0,.46,.153,1.52,'z'),cylinder(edge,x,0,1.145,.162,.17,'z'),
        cylinder(black,x,0,1.224,.117,.02,'z'),cylinder(brake,x,0,-.301,.127,.065,'z'));
    }
    this.rack.add(tubes);
    this.hull.add(this.rack);
  }

  update(enemy:Enemy,pose:Pick<Enemy,'x'|'z'|'bodyAngle'>,dt:number,time:number,reducedMotion:boolean){
    const combat=enemy.raceBoss;
    this.root.position.set(pose.x,GUN.rootY,pose.z);
    this.hull.rotation.y=pose.bodyAngle;
    if(!reducedMotion)this.motion.move(pose,pose.bodyAngle,dt);
    else this.motion.reset();
    this.health.visible=enemy.hp<enemy.maxHp;
    this.health.scale.x=RACE_BOSSES[this.kind].width*.65*enemy.hp/enemy.maxHp;
    if(!combat)return;
    const blend=reducedMotion?1:1-Math.exp(-dt*23);
    this.guns.forEach(({pivot,barrel},i)=>{
      const gun=combat.guns[i];
      pivot.rotation.y+=turnDistance(pivot.rotation.y,gun.angle-pose.bodyAngle)*blend;
      barrel.position.z=-.21*gun.recoil;
    });
    this.shields.forEach((shield,i)=>{
      shield.rotation.y=THREE.MathUtils.lerp(shield.rotation.y,combat.move?(i===0?-.44:.44):0,blend);
      shield.rotation.x=THREE.MathUtils.lerp(shield.rotation.x,combat.move?-.44:0,blend);
    });
    if(this.radar)this.radar.rotation.y=reducedMotion?-.75:time*1.8;
    if(this.rack)this.rack.rotation.y=turnDistance(pose.bodyAngle,combat.launcherAngle);
    if(this.marker)this.marker.visible=!!combat.charge&&(reducedMotion||enemy.state==='execute'||Math.floor(time*8)%2===0);
  }
}
