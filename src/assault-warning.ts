import { hullSide } from './assault';
import { CONFIG } from './config';
import { holidayShield } from './holiday';
import { fortressRadius } from './roles';
import type { Simulation, Tank } from './simulation';
import { skillSupport, supportFields } from './skill-zones';
import { coverHitTime, PROJECTILE, segmentCircle } from './tank-shape';
import { wallContact, wallPose } from './wall';
import { HEAVY_SHELL, isHeavyShell } from './weapons';

const lead=0.65;

// Local forecast only. The host still resolves the actual side at contact.
export function rearThreat(world:Simulation,crew:Tank[]){
  const t=world.player,now=world.elapsed;
  if(t.role!=='assault'||!world.expedition||t.id!==world.localId||t.hp<=0||t.netInactive||
    world.phase!=='playing'||world.opening||world.breakTime)return false;
  const protectedAt=(dt:number)=>Math.max(t.netShield??0,world.dashTime)>dt||
    holidayShield(world.holiday.event??undefined,now+dt,t)===1||
    crew.some(g=>g.role==='guardian'&&g.hp>0&&!g.netInactive&&(g.netPower??0)>dt&&
      Math.hypot(g.x-t.x,g.z-t.z)<=fortressRadius(g))||
    skillSupport(supportFields(crew,now+dt),t).shield;

  for(const b of world.bullets){
    if(b.owner!=='enemy'||b.damage<=0||b.life<=0||b.source===t.id||
      (t.x-b.x)*b.vx+(t.z-b.z)*b.vz<=0||hullSide(t.bodyAngle,-b.vx,-b.vz)!=='rear')continue;
    const dt=Math.min(lead,b.life),end={x:b.x+b.vx*dt,z:b.z+b.vz*dt};
    const shell=isHeavyShell(b),radius=CONFIG.player.radius+(shell?HEAVY_SHELL.radius:PROJECTILE.radius);
    const hit=segmentCircle(b,end,t,radius);
    if(hit===undefined||protectedAt(hit*dt))continue;
    const cover=shell?HEAVY_SHELL.radius:PROJECTILE.coverRadius;
    if(world.obstacles.some(o=>(coverHitTime(b,end,o,cover)??Infinity)<=hit))continue;
    const blocked=crew.some(g=>{
      if(g.id===t.id||g.hp<=0||g.netInactive)return false;
      if((segmentCircle(b,end,g,radius)??Infinity)<hit)return true;
      if(g.role!=='guardian')return false;
      const dome=fortressRadius(g);
      if(Math.hypot(b.x-g.x,b.z-g.z)>=dome){
        const at=segmentCircle(b,end,g,dome);
        if(at!==undefined&&at<hit&&(g.netPower??0)>at*dt)return true;
      }
      const f=g.kit?.field;
      if(!f?.wall)return false;
      const at=wallContact(wallPose(g,f),b,end);
      return at!==undefined&&at<hit&&f.until>now+at*dt;
    });
    if(!blocked)return true;
  }
  for(const h of world.hazards){
    if(h.kind!=='line'||h.artillery||h.delay>lead||h.delay<=0||h.damage<=0||h.hitPlayers?.includes(t.id))continue;
    const x=t.x-h.x,z=t.z-h.z,s=Math.sin(h.angle),c=Math.cos(h.angle),along=x*s+z*c;
    if(along>=0&&along<=h.length&&Math.abs(x*c-z*s)<=h.radius+CONFIG.player.radius&&
      hullSide(t.bodyAngle,-s,-c)==='rear'&&(!h.blockedByCover||world.lineOfSight(h,t))&&!protectedAt(h.delay))return true;
  }
  return false;
}
