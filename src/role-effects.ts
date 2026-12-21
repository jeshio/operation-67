import { ScoutView } from './scout-view';
import type { Surface } from './crossing-height';
import { FortressView } from './fortress-view';
import { chargeFromPeak } from './fortress-front';
import { EnergyView } from './energy-view';
import type { Member } from './coop';
import { WorkshopView } from './workshop-view';
import { TempestView } from './tempest-view';
import { AssaultView } from './assault-view';
import { ASSAULT,overheatLeft,sprinting } from './assault';
import { DroneView } from './drone-view';
import * as THREE from 'three';
import { WallView } from './wall-view';
import { sheltered } from './wall';
import { NET } from './net/config';
import { powerDuration, fortressRadius, fortressBlast } from './roles';
import { BoundaryTracker, skillSupport, supportFields } from './skill-zones';
import { ZoneView, type AimArea } from './zone-view';
import { roleField, personalField } from './role-fields';
import { RoleParticles } from './role-particles';
import type { GameEvent, Point, Tank } from './simulation';

export const powerFields={
  artillery:personalField(0xff5743),assault:personalField(0xff811b),guardian:personalField(0x33baff),
  engineer:personalField(0x2dff9d),scout:personalField(0xb275ff),
};

type Dome={id:number|string;center:Point;r:number;left:number;duration:number;fortress:boolean;charge:number};

function domes(friends:Tank[],fields:ReturnType<typeof supportFields>,elapsed:number,point:(t:Tank)=>Point){
  const result:Dome[]=[];
  for(const t of friends){
    const left=t.netPower??0;
    if(t.role!=='guardian'||t.netInactive||t.hp<=0||left<=0)continue;
    result.push({id:t.id,center:point(t),r:fortressRadius(t),left,
      duration:powerDuration(t),fortress:true,
      charge:THREE.MathUtils.clamp((t.kit?.core?.energy??0)/fortressBlast.capacity,0,1)});
  }
  for(const f of fields){
    if(f.kind!=='shield')continue;
    result.push({id:f.id,center:f.center,r:f.r,left:f.until-elapsed,duration:4,fortress:false,charge:0});
  }
  return result;
}

/** Bounded, reusable shapes. Ranges follow the same loadout as the host. */
export class RoleEffects {
  private fields:ReturnType<typeof roleField>[]=[];
  private trail:{x:number;z:number;at:number}[]=[];
  private particles:RoleParticles;
  private fortress:FortressView;
  private walls:WallView;
  private hits=new Map<Dome['id'],{at:number;x:number;z:number}>();
  private heat=new Map<Dome['id'],number>();
  private dashUntil=new Map<number,number>();
  private last=-1;
  private cursor=0;
  private scouts:ScoutView;
  readonly energy:EnergyView;
  private drones:DroneView;
  private workshop:WorkshopView;
  readonly tempest:TempestView;
  readonly assault:AssaultView;
  private boundary=new BoundaryTracker();
  private guidance:ZoneView;
  constructor(scene:THREE.Scene){
    this.fortress=new FortressView(scene);
    this.walls=new WallView(scene);
    this.guidance=new ZoneView(scene);
    this.particles=new RoleParticles(scene);
    this.scouts=new ScoutView(scene);
    this.energy=new EnergyView(scene);
    this.drones=new DroneView(scene);
    this.workshop=new WorkshopView(scene);
    this.tempest=new TempestView(scene);
    this.assault=new AssaultView(scene);
    // One power and one independent skill per player, reused between waves.
    for(let i=0;i<2*NET.players;i++)this.fields.push(roleField(scene));
    this.reset();
  }
  reset(){
    this.fortress.reset();this.walls.reset();this.boundary.reset();this.guidance.hide();
    this.scouts.reset();this.energy.reset();this.drones.reset();this.workshop.reset();
    this.tempest.reset();
    this.assault.reset();
    for(const f of this.fields)f.shell.visible=false;
    this.last=-1;this.cursor=0;this.trail.length=0;this.hits.clear();this.dashUntil.clear();
    this.heat.clear();this.particles.flush();
  }

  // The final hit and the core reset can arrive in the same snapshot.
  discharge(id:number,peak?:number){this.heat.set(id,chargeFromPeak(peak));}

  dash(id:number,clock:number){this.dashUntil.set(id,clock+.36);}

  block(event:GameEvent,friends:Tank[],clock:number,elapsed=0){
    if(event.weapon==='wall'||event.weapon==='wall-break'){this.walls.impact(event,clock);return;}
    // Skill blocks identify the protected tank via target; power blocks use actorId.
    const target=friends.find(t=>t.id===(event.target??event.actorId));
    if(!target||target.hp<=0||(target.netShield??0)>0)return;
    const active=domes(friends,supportFields(friends,elapsed),elapsed,t=>t);
    const covers=(d:Dome)=>Math.hypot(event.x-d.center.x,event.z-d.center.z)<=d.r+.01;
    const shield=active.find(d=>d.fortress===(event.actorId!==undefined)&&covers(d))??active.find(covers);
    if(!shield||shield.id!==target.id&&target.role!=='assault'&&(target.netPower??0)>0)return;
    this.hits.set(shield.id,{at:clock,x:(event.x-shield.center.x)/shield.r,z:(event.z-shield.center.z)/shield.r});
  }

  private paintDomes(active:Dome[],clock:number,reduced:boolean,surface?:Surface){
    let n=0;
    for(const id of this.heat.keys())if(!active.some(d=>d.fortress&&d.id===id))this.heat.delete(id);
    for(const d of active){
      if(n===this.fields.length)break;
      const field=this.fields[n++],{shell,uniforms:u}=field;
      const age=Math.max(0,d.duration-d.left);
      const height=d.fortress?1.08:reduced ? 0.82 : 0.82-.24*Math.max(0,1-age/.22)**2;
      // Freeze the last known charge during release, even without an event
      // (e.g. prediction). Slots may change when another Guardian expires.
      const releasing=d.fortress&&d.left<=fortressBlast.lead;
      if(d.fortress&&!releasing)this.heat.set(d.id,d.charge);
      // In reduced motion hold the lit cracks before any glass detaches.
      u.fracture.value=releasing ? (reduced ? .2 : 1-d.left/fortressBlast.lead) : 0;
      const dt=clock-u.time.value;
      const smooth=!reduced&&!releasing&&d.fortress&&shell.visible&&field.owner===d.id&&dt>=0&&dt<.3;
      u.charge.value=releasing?this.heat.get(d.id)??d.charge:
        smooth?THREE.MathUtils.damp(u.charge.value,d.charge,16,dt):d.charge;
      field.owner=d.id;
      shell.visible=true;
      shell.position.set(d.center.x,.075+(surface?.(d.center.x,d.center.z)??0),d.center.z);
      shell.scale.set(d.r,d.r*height,d.r);
      u.fortress.value=d.fortress;
      u.time.value=reduced?0:clock;
      u.surge.value=reduced?0:Math.max(0,1-age*(d.fortress?1.6:3.6));
      // Preserve hull contrast where fields intersect.
      let layers=0;
      for(const other of active){
        if(other===d)continue;
        const gap=Math.hypot(d.center.x-other.center.x,d.center.z-other.center.z);
        layers+=Math.max(0,1-gap/((d.r+other.r)*.8));
      }
      const fade=reduced||d.fortress?1:Math.min(1,d.left/.24);
      u.strength.value=fade/(1+layers*.62);
      const hit=this.hits.get(d.id);
      u.age.value=hit&&!reduced?clock-hit.at:1;
      if(hit)u.impact.value.set(hit.x,Math.sqrt(Math.max(0,1-hit.x**2-hit.z**2)),hit.z);
    }
    for(;n<this.fields.length;n++)this.fields[n].shell.visible=false;
  }

  rescue(id:number,clock:number){this.drones.rescue(id,clock);}
  update(friends:Tank[],clock:number,reduced:boolean,solo=false,point:(t:Tank)=>Point=t=>t,wave=1,elapsed=0,
    guide?:{id:number;aim?:AimArea},members:readonly Member[]=[],surface?:Surface,driver?:number,sim?:import('./simulation').Simulation){
    this.scouts.update(friends,point,clock,reduced,elapsed,sim,surface);
    this.fortress.update(friends,reduced,point);
    this.energy.update(friends,clock,reduced,point);
    this.workshop.update(friends,clock,reduced,point,elapsed,guide?.id,members);
    this.drones.update(friends,clock,reduced,point,wave,elapsed,this.workshop.carriers,surface,driver,members,solo);
    this.tempest.update(friends,clock,reduced,point,elapsed,guide?.id);
    this.assault.update(friends,clock,reduced,point,elapsed);
    const fields=supportFields(friends,elapsed);
    const local=guide&&friends.find(t=>t.id===guide.id&&t.hp>0&&!t.netInactive);
    this.walls.update(friends,clock,reduced,elapsed,point,local?guide?.aim:undefined);
    const hint=this.boundary.update(fields,local,elapsed);
    if(local)this.guidance.update(point(local),hint,guide?.aim,surface);
    else this.guidance.hide();
    this.paintDomes(domes(friends,fields,elapsed,point),clock,reduced,surface);
    const sample=!reduced&&clock-this.last>=.08;
    for(const t of friends){
      if(t.hp<=0||t.netInactive)continue;
      const p=point(t),power=t.netPower??0;
      const {shield,repair}=skillSupport(fields,t);
      const fade=t===local&&!reduced&&hint?.afterglow?hint:undefined;
      const guardLight=shield?1:fade?.field.kind==='shield'?fade.afterglow:0;
      const patch=friends.some(g=>g.role==='guardian'&&g.hp>0&&!g.netInactive&&g.kit?.bonds?.some(b=>b.index===0&&b.until>elapsed)&&sheltered(g,t,elapsed));
      const repairLight=repair||patch||t.netRepairing?1:fade?.field.kind==='repair'?fade.afterglow:0;
      if(guardLight)this.particles.guard(p,clock,reduced,guardLight);
      if(repairLight&&(t.netRepairing||t.hp<t.maxHp))this.particles.repair(p,clock,reduced,repairLight,repair);
      else if(repairLight)this.particles.cross(p,1,repairLight);

      if(!reduced&&t.role==='assault'){
        const left=overheatLeft(t,elapsed);
        const cooled=t.kit?.cooledAt,shot=t.kit?.slug;
        if(left)this.particles.steam(p,t.bodyAngle,shot?elapsed-shot.at:ASSAULT.overheat-left,left,power>0||sprinting(t,elapsed));
        else if(cooled!==undefined&&elapsed>=cooled&&elapsed-cooled<ASSAULT.coolingPlume)
          this.particles.coolant(p,t.bodyAngle,(elapsed-cooled)/ASSAULT.coolingPlume);
        else if(power>0)this.particles.sparks(p,clock);
      }
      if(sample&&t.role==='scout'&&(power>0||(this.dashUntil.get(t.id)??0)>clock||(t.kit?.dodge?.last??-1)>elapsed-.42)){
        const i=this.cursor++%24;
        const mark=this.trail[i]??={x:0,z:0,at:0};
        mark.x=p.x;mark.z=p.z;mark.at=clock;
      }
    }
    for(const [id,hit] of this.hits)if(clock-hit.at>.54)this.hits.delete(id);
    for(const [id,end] of this.dashUntil)if(clock>=end)this.dashUntil.delete(id);
    if(sample)this.last=clock;
    if(!reduced)for(const p of this.trail){
      const life=1-(clock-p.at)/.46;
      if(life>0)this.particles.ghost(p,life);
    }
    this.particles.flush();
  }
}
