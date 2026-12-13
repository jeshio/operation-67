import * as THREE from 'three';
import { CONFIG } from './config';
import { NET } from './net/config';
import { powerBonus, repairRadius, shieldRadius } from './roles';
import { roleField, personalField } from './role-fields';
import { RoleParticles } from './role-particles';
import type { GameEvent, Point, Tank } from './simulation';

export const powerFields={
  artillery:personalField(0xff5743),assault:personalField(0xff811b),guardian:personalField(0x33baff),
  engineer:personalField(0x2dff9d),scout:personalField(0xb275ff),
};

/** Bounded, reusable shapes. Ranges follow the same loadout as the host. */
export class RoleEffects {
  private fields:ReturnType<typeof roleField>[]=[];
  private trail:{x:number;z:number;at:number}[]=[];
  private particles:RoleParticles;
  private hits=new Map<number,{at:number;x:number;z:number}>();
  private last=-1;
  private cursor=0;
  private drone=new THREE.Group();
  constructor(scene:THREE.Scene){
    this.particles=new RoleParticles(scene);
    const body=new THREE.BoxGeometry(),shell=new THREE.MeshStandardMaterial({color:0x19504e});
    const lamp=new THREE.MeshBasicMaterial({color:0x69ffba,toneMapped:false});
    for(const [x,y,w,h,d] of [[0,0,.68,.28,.46],[-.41,0,.12,.17,.62],[.41,0,.12,.17,.62],[0,.16,.13,.06,.4],[0,.16,.4,.06,.13]]){
      const part=new THREE.Mesh(body,y||x?lamp:shell);
      part.position.set(x,y,0);part.scale.set(w,h,d);this.drone.add(part);
    }
    this.drone.visible=false;scene.add(this.drone);
    // A squad has at most four players. Materials and geometries persist between waves.
    for(let i=0;i<NET.players;i++)this.fields.push(roleField(scene));
    this.reset();
  }
  reset(){
    this.drone.visible=false;
    for(const f of this.fields)f.group.visible=false;
    this.last=-1;this.cursor=0;this.trail.length=0;this.hits.clear();
    this.particles.flush();
  }

  block(event:GameEvent,friends:Tank[],clock:number){
    const target=friends.find(t=>t.id===event.actorId);
    if(!target||target.hp<=0||(target.netShield??0)>0)return;
    for(const t of friends){
      if(t.role!=='guardian'||t.netInactive||t.hp<=0||(t.netPower??0)<=0)continue;
      if(t!==target&&(target.netPower??0)>0)continue;
      const radius=shieldRadius(t);
      const x=(event.x-t.x)/radius,z=(event.z-t.z)/radius;
      if(x*x+z*z>1.05)continue;
      this.hits.set(t.id,{at:clock,x,z});
      return;
    }
  }

  update(friends:Tank[],clock:number,reduced:boolean,solo=false,point:(t:Tank)=>Point=t=>t){
    const pilot=friends[0];
    this.drone.visible=solo&&pilot?.role==='engineer'&&pilot.hp>0;
    if(this.drone.visible){
      const p=point(pilot);
      this.drone.position.set(p.x+1.15,1.5+(reduced?0:.14*Math.sin(clock*4)),p.z+.6);
    }
    let n=0;
    const sample=!reduced&&clock-this.last>=.08;
    for(const t of friends){
      if(t.hp<=0||t.netInactive)continue;
      const p=point(t),power=t.netPower??0;
      const protect=t.role==='guardian'&&power>0;
      const workshop=t.role==='engineer'&&!solo&&friends.some(a=>a!==t&&a.hp>0&&a.hp<a.maxHp);
      if((protect||workshop)&&n<this.fields.length){
        const f=this.fields[n++],u=f.uniforms;
        const radius=protect?shieldRadius(t):repairRadius(t);
        f.group.visible=true;
        f.group.position.set(p.x,.075,p.z);
        f.group.scale.set(radius,1.08*radius,radius);
        f.shell.visible=protect;
        u.repair.value=!protect;
        u.time.value=reduced?0:clock;
        const duration=CONFIG.power.duration+powerBonus(t);
        u.surge.value=reduced||!protect?0:THREE.MathUtils.clamp(1-(duration-power)*1.6,0,1);
        // Preserve hull contrast when friends of the same role overlap.
        let layers=0;
        for(const other of friends){
          if(t===other||other.hp<=0||other.netInactive||t.role!==other.role)continue;
          if(protect&&(other.netPower??0)<=0)continue;
          layers+=Math.max(0,1-Math.hypot(t.x-other.x,t.z-other.z)/(radius*1.6));
        }
        const fade=protect&&!reduced ? .65+.35*Math.min(1,power*2) : 1;
        u.strength.value=fade/(1+layers*.62);
        const hit=this.hits.get(t.id);
        u.age.value=hit&&!reduced?clock-hit.at:1;
        if(hit)u.impact.value.set(hit.x,Math.sqrt(Math.max(0,1-hit.x**2-hit.z**2)),hit.z);
      }
      if(t.netRepairing)this.particles.repair(p,clock,reduced);
      if(!reduced&&power>0&&t.role==='assault')this.particles.sparks(p,clock);
      if(sample&&power>0&&t.role==='scout'){
        const i=this.cursor++%24;
        const mark=this.trail[i]??={x:0,z:0,at:0};
        mark.x=p.x;mark.z=p.z;mark.at=clock;
      }
    }
    for(;n<this.fields.length;n++)this.fields[n].group.visible=false;
    for(const [id,hit] of this.hits)if(clock-hit.at>.54)this.hits.delete(id);
    if(sample)this.last=clock;
    if(!reduced)for(const p of this.trail){
      const life=1-(clock-p.at)/.46;
      if(life>0)this.particles.ghost(p,life);
    }
    this.particles.flush();
  }
}
