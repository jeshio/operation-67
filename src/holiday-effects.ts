import * as THREE from 'three';
import { holidayShield, holidayStrength, HOLIDAY_EFFECTS, type HolidayEvent } from './holiday';
import { NET } from './net/config';
import { RACE, railPoint, railYaw, type RaceState } from './race';
import type { Tank } from './simulation';

const ring=new THREE.RingGeometry(.89,1,48);
const dome=new THREE.SphereGeometry(1,24,12,0,Math.PI*2,0,Math.PI*.54);
const gem=new THREE.OctahedronGeometry(1);
const streak=new THREE.BoxGeometry(1,1,1);
const glow=()=>new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,toneMapped:false});

export class HolidayEffects {
  readonly root=new THREE.Group();
  private rim=glow();
  private shell=glow();
  private spark=glow();
  private rail=glow();
  private auras=Array.from({length:NET.players},()=>{
    const root=new THREE.Group(), base=new THREE.Mesh(ring,this.rim), halo=new THREE.Mesh(ring,this.spark);
    base.rotation.x=halo.rotation.x=-Math.PI/2;
    base.position.y=.17;
    const field=new THREE.Mesh(dome,this.shell);
    field.position.y=.23;
    field.scale.set(1.7,1.8,1.7);
    const sparks=Array.from({length:8},()=>new THREE.Mesh(gem,this.spark));
    root.add(base,halo,field,...sparks);
    this.root.add(root);
    return {root,base,halo,field,sparks};
  });
  private lines=RACE.lanes.map(()=>{
    const root=new THREE.Group();
    const bolts=Array.from({length:18},()=>new THREE.Mesh(streak,this.rail));
    const head=new THREE.Mesh(ring,this.rim);
    head.rotation.x=-Math.PI/2;
    root.add(head,...bolts);
    this.root.add(root);
    return {root,bolts,head};
  });

  update(event:HolidayEvent|undefined,time:number,race:RaceState|undefined,drivers:readonly Tank[],mobile:boolean,reducedMotion:boolean){
    const effect=event?.effect;
    this.root.visible=effect!==undefined&&effect!=='blizzard';
    if(!this.root.visible||!event)return;
    const level=holidayStrength(event,time), age=time-event.from;
    const pulse=reducedMotion?1:.5+.5*Math.sin(age*5);
    const color=HOLIDAY_EFFECTS[event.effect].color;
    this.rim.color.set(color);
    this.spark.color.set(effect==='repair'?0xf0ffb3:effect==='tailwind'?0xb2f6ff:0xffe6a1);
    this.shell.color.set(color);
    this.rail.color.set(color);
    this.rim.opacity=(.68+.26*pulse)*level;
    this.spark.opacity=(.77+.23*pulse)*level;
    this.shell.opacity=.27*level;
    this.rail.opacity=.92*level;
    const glowing=effect==='express'?[]:drivers.filter(tank=>tank.hp>0&&(effect!=='repair'||holidayShield(event,time,tank)>0));
    for(const [index,aura] of this.auras.entries()){
      const tank=glowing[index];
      aura.root.visible=!!tank;
      if(!tank)continue;
      aura.root.position.set(tank.x,0,tank.z);
      aura.field.visible=effect==='repair';
      aura.base.scale.setScalar(1.52+.22*level);
      aura.halo.scale.setScalar(1.23+.46*pulse);
      aura.halo.position.y=.35+(1-pulse)*.92;
      for(const [i,spark] of aura.sparks.entries()){
        spark.visible=!mobile||i%2===0;
        if(effect==='tailwind'){
          const wake=(i*.39+(reducedMotion?0:age*4.8))%2.8;
          const yaw=tank.bodyAngle, side=i%2 ? 0.83 : -.83;
          spark.position.set(Math.cos(yaw)*side-Math.sin(yaw)*wake,.25+(i%3)*.17,-Math.sin(yaw)*side-Math.cos(yaw)*wake);
          spark.rotation.y=yaw;
          spark.scale.set(.092,.074,.41);
        }else{
          const angle=i*Math.PI/4+(reducedMotion?0:age*(effect==='rapid'?2.9:1.75));
          spark.position.set(Math.cos(angle)*1.71,.86+Math.sin(angle*2)*.49,Math.sin(angle)*1.71);
          spark.rotation.y=angle;
          spark.scale.set(.12,.22,.12);
        }
      }
    }
    for(const [slot,line] of this.lines.entries()){
      const cart=race?.carts[slot];
      line.root.visible=effect==='express'&&!!cart?.active;
      if(!line.root.visible||!cart)continue;
      const point=railPoint(slot,cart.x,race?.map);
      line.head.position.set(point.x,.21,point.z);
      line.head.scale.setScalar(2.07+.35*pulse);
      const travel=reducedMotion?0:age*(cart.moving?8.6:4.6);
      for(const [i,bolt] of line.bolts.entries()){
        bolt.visible=!mobile||i<12;
        const distance=(i>>1)*1.74+travel%1.74;
        const x=cart.x+distance-8.3, point=railPoint(slot,x,race?.map);
        bolt.position.set(point.x,.172,point.z+(i%2?1:-1)*.84);
        bolt.rotation.y=railYaw(slot,x,race?.map);
        bolt.scale.set((.38+.96*level)*(1-distance/27),.045,.16);
      }
    }
  }
}
