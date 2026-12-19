import type { Bullet,Enemy,Point,Simulation,Tank } from './simulation';
import type { CoopSimulation,Member } from './coop';
import type { Kit } from './skills';
import { ENEMY_META,type Obstacle } from './config';
import { isHidden,echoWaiting } from './eclipse';
import { damageGate } from './living-world';
import { interceptSeeker } from './hurricane';
import { HURRICANE, canIntercept, seekersOf, type Seeker } from './hurricane-shape';
import { panelHit,coverHitTime,enemyHitTime,segmentCircle } from './tank-shape';
import { recordPair,PRECISION } from './pairings';
import { supporting } from './squad-support';

export const ASSAULT={charge:2,range:24,speed:90,minDamage:55,maxDamage:180,
  exposure:5,bonus:.35,thresholds:[4,12,24],boost:1.2,
  recovery:2,allyRecovery:1.5,overheat:2,hotSpeed:.75,hotRate:.7,coolingPlume:.45} as const;
export type Slug=Point&{at:number;angle:number;charge:number;distance:number;power:number;
  hits:number[];precision?:true;stopped?:number};
export type Plate={side:number;at:number;until:number};
export const chargeLevel=(start:number,now:number)=>Math.max(0,Math.min(1,(now-start)/ASSAULT.charge));
export const breakerDamage=(charge:number)=>ASSAULT.minDamage+(ASSAULT.maxDamage-ASSAULT.minDamage)*charge;

// The opening is fixed to the hull. Rotating the turret never moves the weak side.
export function exposedSide(e:Enemy,from:Point,now:number,bullet?:Bullet){
  const p=e.plate;
  if(!p||p.until<=now)return false;
  const x=bullet?-bullet.vx:from.x-e.x,z=bullet?-bullet.vz:from.z-e.z;
  const angle=e.bodyAngle+p.side*Math.PI/2;
  return x*Math.sin(angle)+z*Math.cos(angle)>.5*Math.hypot(x,z);
}
export function cannonAngle(t:Point&{angle?:number},p:Point){
  const x=p.x-t.x,z=p.z-t.z;
  return Math.hypot(x,z)<.01?(t.angle??0):Math.atan2(x,z);
}
export const along=(p:Point,a:number,d:number)=>({x:p.x+Math.sin(a)*d,z:p.z+Math.cos(a)*d});

// All non-destructible scenery blocks the round, even if it is close to the muzzle.
export function clearRange(s:Simulation,p:Point,angle:number,showShields=false){
  let range:number=ASSAULT.range;
  const end=along(p,angle,range);
  for(const o of s.obstacles)if(o.kind==='cover'){
    const at=coverHitTime(p,end,o);
    if(at!==undefined)range=Math.min(range,at*ASSAULT.range);
  }
  if(showShields)for(const e of s.enemies){
    const op=s.expedition?.operation;
    if(op?.ranged?.kind==='barrier'&&op.ranged.source===e.id){
      const hit=panelHit(p,end,op.ranged,op.tick,op.vise);
      if(hit!==undefined)range=Math.min(range,hit*ASSAULT.range);
      continue;
    }
    if(e.hp<=0||isHidden(e)||echoWaiting(e)||!s.blocksHit(e,p))continue;
    const at=enemyHitTime(p,end,e,s.expedition?.operation);
    if(at!==undefined)range=Math.min(range,at*ASSAULT.range);
  }
  return range;
}

export function fireBreaker(s:Simulation,t:Tank,power:number){
  const k=t.kit!,now=s.elapsed,angle=cannonAngle(t,k.field!);
  const charge=chargeLevel(k.last,now);
  k.slug={x:t.x,z:t.z,at:now,angle,charge,distance:0,power,hits:[]};
  delete k.field;delete k.cooledAt;
  k.overheatUntil=now+ASSAULT.overheat;
  s.emit('scenery',t,undefined,'event',{actorId:t.id,weapon:'breaker',amount:charge});
}

// Sweep the actual segment travelled this tick, in contact order. A checkpoint
// taken between targets carries the origin, damage roll and already hit IDs.
export function advanceBreaker(s:Simulation,t:Tank,onHit:(e:Enemy,first:boolean)=>void){
  const k=t.kit!,b=k.slug;
  if(!b)return;
  if(b.stopped!==undefined){
    if(s.elapsed-b.stopped>.32)delete k.slug;
    return;
  }
  const reach=Math.min(ASSAULT.range,(s.elapsed-b.at)*ASSAULT.speed);
  if(reach<=b.distance)return;
  const from=along(b,b.angle,b.distance),to=along(b,b.angle,reach);
  const contacts:{u:number;target:Enemy|Obstacle|Seeker}[]=[];
  const guided=seekersOf(s.expedition?.operation);
  if(guided)for(const q of guided){
    if(!canIntercept(q,s.expedition!.operation!.tick))continue;
    const u=segmentCircle(from,to,q,HURRICANE.seekerRadius+.2);
    if(u!==undefined)contacts.push({u,target:q});
  }
  for(const o of s.obstacles){
    const u=coverHitTime(from,to,o);
    if(u!==undefined)contacts.push({u,target:o});
  }
  for(const e of s.enemies){
    if(e.hp<=0||isHidden(e)||echoWaiting(e)||b.hits.includes(e.id))continue;
    const u=enemyHitTime(from,to,e,s.expedition?.operation);
    if(u!==undefined)contacts.push({u,target:e});
  }
  const stop=(u:number)=>{
    b.distance+=(reach-b.distance)*u;
    b.stopped=s.elapsed;
  };
  for(const {u,target:e} of contacts.sort((a,b)=>a.u-b.u)){
    if(!('kind' in e)){
      interceptSeeker(s,guided!.indexOf(e),t.id);continue;
    }
    if(e.kind==='cover'){
      stop(u);
      s.emit('hit',along(b,b.angle,b.distance),undefined,undefined,{weapon:'breaker'});
      return;
    }
    if(!('bodyAngle' in e)){
      damageGate(s,e,e.hp,false,'breaker');
      continue;
    }
    if(e.hp<=0)continue;
    const scout=s.markingScout(e.id),ice=(e.chilled??0)>s.elapsed;
    const decay=k.spec===1||s.wave>60?1:Math.max(.4,.85**b.hits.length);
    const amount=breakerDamage(b.charge)*b.power*decay*(ice?1.5:1)*(scout?1.25:1);
    const origin=(e.kind==='barrier'||e.kind==='factory'||e.kind==='citadel'&&s.expedition?.operation?.siege)&&s.expedition?.operation?along(b,b.angle,b.distance+(reach-b.distance)*u):b;
    if(!s.hurtEnemy(e,amount,origin,'roma',t.id,'breaker',false)){stop(u);return;}
    if(ice)delete e.chilled;
    if(scout&&!b.precision){
      b.precision=true;
      if(k.overheatUntil!==undefined)k.overheatUntil=Math.min(k.overheatUntil,b.at+ASSAULT.overheat/2);
      recordPair(s,t,scout,PRECISION);
    }
    if(e.hp>0&&ENEMY_META[e.kind].tier!=='regular'&&(e.plate?.until??0)<=s.elapsed){
      const side=(Math.round((b.angle+Math.PI-e.bodyAngle)*2/Math.PI)%4+4)%4;
      e.plate={side,at:s.elapsed,until:s.elapsed+2+b.charge*(ASSAULT.exposure-2)};
      s.emit('scenery',e,undefined,'event',{actorId:t.id,target:e.id,weapon:'plate',amount:side});
    }
    b.hits.push(e.id);
    onHit(e,b.hits.length===1);
  }
  b.distance=reach;
  if(reach>=ASSAULT.range)b.stopped=s.elapsed;
}
export type Heat={hits:number;spent?:true};
// Distances are measured from the hull at launch to each target at contact.
export function assaultShotFactor(metres:number){
  const blend=(start:number)=>{const u=Math.min(1,Math.max(0,metres-start));return u*u*(3-2*u);};
  return 1+.15*(1-blend(5))+.1*(1-blend(10))+.05*(1-blend(14));
}

// The incoming vector points towards the source. Each side occupies a 90° sector.
export type HullSide='front'|'left'|'right'|'rear';
export function hullSide(yaw:number,x:number,z:number):HullSide{
  const forward=Math.sin(yaw)*x+Math.cos(yaw)*z;
  const lateral=Math.cos(yaw)*x-Math.sin(yaw)*z;
  const side=Math.abs(lateral)+1e-8;
  return forward>side?'front':forward< -side?'rear':lateral>0?'left':'right';
}
export function armorMultiplier(side:HullSide,fury:boolean){
  if(side==='rear')return 1.3;
  if(side==='front')return fury?0.4:0.9;
  return fury?0.7:1;
}
export function hullFactor(yaw:number,x:number,z:number,fury=false){
  return armorMultiplier(hullSide(yaw,x,z),fury);
}
export function stages(t:Tank){
  const h=t.kit?.heat;
  if(!h||h.spent)return 0;
  let level=0;
  for(const threshold of ASSAULT.thresholds)if(h.hits>=threshold)level++;
  return level;
}
export function dashWait(t:Tank,now:number,cooldown:number){
  // The personal boost takes priority. An ally's longer boost can outlast it.
  const own=Math.min(cooldown/ASSAULT.recovery,Math.max(0,(t.kit?.sprintUntil??0)-now));
  const left=Math.max(0,cooldown-own*ASSAULT.recovery);
  const shared=Math.min(left/ASSAULT.allyRecovery,Math.max(0,(t.kit?.rallyUntil??0)-now-own));
  return own+shared+Math.max(0,left-shared*ASSAULT.allyRecovery);
}
export const rallying=(t:Tank,now:number)=>(t.kit?.rallyUntil??0)>now;
export const sprinting=(t:Tank,now:number)=>(t.kit?.sprintUntil??0)>now;

export const overheatLeft=(t:Tank,now:number)=>Math.max(0,(t.kit?.overheatUntil??0)-now);
export function dashRecovery(t:Tank,now:number){
  return sprinting(t,now)?ASSAULT.recovery:rallying(t,now)?ASSAULT.allyRecovery:1;
}

// Only the first direct contact of a powered round can fill the gauge.
export function recordHeat(s:CoopSimulation,m:Member,b:Bullet){
  const t=m.tank,k=t.kit;
  if(!s.expedition||!k||t.role!=='assault'||!supporting(m)||m.powerTime<=0||
    !b.power||b.owner!=='roma'||b.weapon!=='roma'||b.hitIds?.length)return;
  const h:Heat=k.heat??={hits:0};
  if(h.spent||h.hits>=ASSAULT.thresholds.at(-1)!)return;
  h.hits++;
  if(ASSAULT.thresholds.some(n=>h.hits===n))
    s.emit('scenery',t,undefined,'event',{actorId:m.id,weapon:'heat',amount:stages(t)});
}

// Apply after all drivers have moved. Overlapping boosts use the later expiry,
// so neither roster order nor simultaneous activations can multiply recovery.
export function overdrive(s:CoopSimulation,m:Member,press:boolean){
  const t=m.tank,k=t.kit;
  if(!k||!s.expedition||s.breakTime||s.opening||!supporting(m)||t.role!=='assault')return;
  const seconds=stages(t);
  if(seconds&&(press||m.powerTime<=0)){
    k.heat!.spent=true;
    k.sprintUntil=s.elapsed+seconds;
    for(const q of s.members.values())if(supporting(q)&&q.tank.kit)
      q.tank.kit.rallyUntil=Math.max(q.tank.kit.rallyUntil??0,k.sprintUntil);
    s.emit('scenery',t,undefined,'event',{actorId:t.id,weapon:'overdrive',amount:seconds,powered:m.powerTime>0});
  }
  if(m.powerTime<=0)delete k.heat;
}

export function clearAssault(k:Kit){
  delete k.slug;delete k.overheatUntil;delete k.cooledAt;delete k.heat;delete k.sprintUntil;delete k.rallyUntil;
}
