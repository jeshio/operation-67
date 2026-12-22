import { breachShop } from './quarter-alert';
import { RACK } from './ranged-shape';
import { hunterStep } from './pole-guidance';
import { POLE, protectedAt, type Hunter } from './pole-shape';
import { hurricaneSize } from './boss-size';
import { FIELDS, polarField, onLand, withinOutline } from './arenas';
import { pendingZones, reservedZones } from './attack-capacity';
import { BALANCE, CONFIG } from './config';
import { airtime, bank, barrage, battery, HURRICANE as H, ignition, inFuel, misfire, mortarCell, muzzle, payload,
  partHP, relative, rocketDamage, targetAt, timing, closeDefence, hunt, lockedDriver, missiles, stagger, stunned, overheated, huntArmor, lowFlight,
  seekersOf, thrust, type Seeker, type Barrage, type Hurricane } from './hurricane-shape';
import { damageGate } from './living-world';
import type { CoopSimulation } from './coop';
import { interceptGuard } from './guardian';
import type { Operation } from './operation';
import type { Enemy, Hazard, Point, Simulation, Tank } from './simulation';
import { coverHitTime, hurricaneHull, streetHull, obstacleClearance, obstacleHitTime, segmentCircle } from './tank-shape';
import { GUN } from './weapons';

const distance=(p:Point,q:Point)=>Math.hypot(p.x-q.x,p.z-q.z);
const bearing=(p:Point,q:Point)=>Math.atan2(q.x-p.x,q.z-p.z);
const copy=(p:Point)=>({x:p.x,z:p.z});
function cue(s:Simulation,e:Point&{id:number},weapon:string,at:Point=e){
  s.emit('scenery',at,undefined,'hail',{source:e.id,weapon});
}
function track(h:Hurricane,p:Tank){
  const last=h.motion;
  const smooth=(d:number,v:number)=>.77*v+.23*Math.max(-10,Math.min(10,d*60));
  h.motion={...copy(p),vx:last?smooth(p.x-last.x,last.vx):0,vz:last?smooth(p.z-last.z,last.vz):0};
}
function launch(s:Simulation,source:number,from:Point&{y:number},point:Point,flight:number,damage:number,radius:number){
  const zone=s.launchArtillery(source,from,point,{style:'rocket',radius,duration:flight/60,damage});
  // The launch tick also runs updateHazards.
  if(zone)zone.delay+=1/60;
  return zone;
}
function fuelRoute(s:Simulation,h:Hurricane,at:Point,angle:number){
  const r=CONFIG.player.radius;
  for(const half of [H.fireHalf,2.5,1.4]){
    const strip={...copy(at),angle,half};
    if(!onLand(5,at.x,at.z,H.fireRadius)||[-1,1].some(sign=>{
      const end=relative(at,angle,0,sign*half);
      return !onLand(5,end.x,end.z,H.fireRadius)||!s.canDrive(at,end,.18);
    }))continue;
    // Never lay a strip across the last driveable way out of a dock.
    if(s.targetPlayers().every(p=>{
      if(distance(p,at)>half+4)return true;
      for(let i=0;i<16;i++){
        const to=relative(p,i*Math.PI/8,0,2.8);
        if(!inFuel(to,strip,r)&&h.burns.every(f=>!inFuel(to,f,r))&&s.walkable(to.x,to.z,r)&&s.canDrive(p,to,r))return true;
      }
      return false;
    }))return half;
  }
  return 0;
}
function fireTube(s:Simulation,e:Enemy,op:Operation,g:Barrage,i:number){
  const h=op.hurricane!,b=g.battery,kind=payload(b,i),at=targetAt(g,i,h);
  const flight=airtime(b,i),damage=rocketDamage(b);
  const broken=!h.parts[1+bank(b,i)].hp;
  if(broken&&!misfire(b,i,broken))return;
  const from=muzzle(g,i,broken);
  const zone=launch(s,g.source,from,at,flight,kind==='cluster'?0:damage,kind==='cluster'?H.clusterRadius:H.radius);
  if(!zone)return;
  e.recoil=1;
  if(misfire(b,i,broken))s.emit('scenery',from,undefined,'hail',{weapon:'misfire',source:g.source,y:from.y});
  if(kind==='cluster'){
    zone.artillery!.payload=kind;
    zone.angle=g.angle;
  }else if(kind==='fuel'){
    const active=h.burns.filter(f=>f.until>op.tick+flight);
    const pending=s.hazards.filter(z=>z.artillery?.payload==='fuel'&&z.delay>0);
    if(active.length+pending.length>=H.fireLimit||[...active,...pending].some(f=>distance(f,at)<2))return;
    const half=fuelRoute(s,h,at,g.angle);
    if(half){
      zone.artillery!.payload=kind;
      zone.angle=g.angle;
      zone.length=half*2;
    }
  }
}
function split(s:Simulation,parent:Hazard){
  s.hazards.splice(s.hazards.indexOf(parent),1);
  const from={...copy(parent),y:H.splitHeight};
  s.emit('scenery',from,undefined,'hail',{weapon:'split',source:parent.source,y:from.y});
  for(let i=0;i<H.petals;i++){
    const at=i?relative(parent,parent.angle+i*Math.PI/3,0,4):copy(parent);
    const shot=launch(s,parent.source,from,at,H.fall,26,H.petalRadius);
    if(shot)shot.artillery!.payload='bomblet';
  }
}
function guard(s:Simulation,e:Enemy,op:Operation,p:Tank){
  const h=op.hurricane!,t=op.tick;
  h.guard=t;h.bearing=bearing(e,p);
  cue(s,e,'defence');
  for(let i=0;i<6;i++){
    const cell=mortarCell(i);
    const from={...relative(e,e.bodyAngle,cell.x,cell.z),y:GUN.rootY+1.98};
    launch(s,e.id,from,relative(e,h.bearing+i*Math.PI/3,0,5.66),H.guardFlight,28,H.guardRadius);
  }
}
const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
const limit=(v:number,max:number)=>Math.max(-max,Math.min(max,v));
function drive(s:Simulation,e:Enemy,op:Operation,p:Tank,g?:Barrage){
  const t=op.tick,h=op.hurricane!,d=distance(e,p);
  const chasing=g&&hunt(g.battery)&&t>=g.fire&&t<g.end;
  // Brake before the jacks take the weight. Wait for them to retract before moving.
  let brake=(op.next-t)/16;
  if(g){
    const set=g.start+(hunt(g.battery)?31:Math.min(24,g.fire-g.start));
    if(t<g.fire)brake=g.battery.pattern==='lastHunt'?0:(set-t)/16;
    else if(chasing)brake=t<g.fire+24?0:(g.end-t)/16;
    else brake=t>=g.end+29||t>=g.end&&hunt(g.battery)?(g.recover-t)/16:0;
  }
  const free=stunned(op)||overheated(op)?0:Math.max(0,Math.min(1,brake));
  const err=wrap(bearing(e,p)-e.bodyAngle);
  if(h.parts[1].hp){
    const locking=g&&hunt(g.battery)&&t<g.end;
    const spin=locking ? .06+.002*(t-g.start):op.phase===1 ? .05 : .095;
    h.radar=wrap(h.radar+(locking&&t>=g.fire-26?limit(wrap(err-h.radar),.15):spin));
  }
  const wanted=limit(err*.084,H.turn*free);
  h.turn+=limit(wanted-h.turn,.0015);
  const angle=wrap(e.bodyAngle+h.turn);
  const hull=hurricaneHull({...e,bodyAngle:angle}),drivers=s.targetPlayers();
  if(drivers.every(q=>obstacleClearance(q.x,q.z,hull)>=CONFIG.player.radius))e.bodyAngle=angle;
  else h.turn=0;
  e.angle=e.bodyAngle;
  const pace=(!g?-1:chasing?limit((d-12)*.32,1):0)*H.pace*free*Math.max(0,Math.cos(err));
  h.speed+=limit(pace-h.speed,.064);
  if(h.speed){
    const q=relative(e,e.angle,0,h.speed/60),r=hurricaneSize.clearance;
    if(s.walkable(q.x,q.z,r)&&drivers.every(driver=>distance(driver,q)>6.6)&&
        s.enemies.every(o=>o===e||distance(o,q)>r+CONFIG.enemy[o.kind].radius)){
      e.x=q.x;e.z=q.z;h.travel+=h.speed/60;
    }else h.speed=0;
  }
  if(g){
    g.angle=e.angle;g.origin=copy(e);
    const aim=t<=g.fire||chasing?limit(wrap(bearing(e,p)-e.angle),.74):t>=g.end?0:g.battery.aim;
    g.battery.aim+=limit(aim-g.battery.aim,.036);
  }
}
function deploy(s:Simulation,e:Enemy,op:Operation,p:Tank,final=false){
  const h=op.hurricane!,angle=e.bodyAngle,t=op.tick;
  const panic=op.phase===2&&e.hp<=e.maxHp*.2;
  // Let the previous salvo finish before starting the emergency barrage.
  if(panic&&!final&&(h.guided.length||s.hazards.some(q=>q.source===e.id&&q.delay>0)))return;
  const b=battery(op.phase,h.sequence,panic,final);
  if(final)b.aim=barrage(op)?.battery.aim??0;
  if(s.hazards.length+reservedZones(op,-1,s.hazards)+pendingZones(b)>BALANCE.hazards)return;
  if(hunt(b)){
    const crew=s.targetPlayers().sort((a,b)=>b.id-a.id);
    const first=h.hunts++%crew.length;
    p=crew[first];
    b.locks=[...crew.slice(first),...crew.slice(0,first)].map(q=>q.id);
  }
  const g:Barrage={kind:'hail',source:e.id,target:p.id,start:t,origin:copy(e),center:copy(p),
    angle,rows:1,battery:b,...timing(b,t)};
  op.ranged=g;h.sequence++;e.attack++;e.targetId=p.id;e.target=copy(p);
  e.angle=angle;e.state='windup';e.stateTime=(g.fire-t)/60;
  delete h.motion;
  cue(s,e,b.pattern);
}
function advance(s:Simulation,e:Enemy,op:Operation,g:Barrage,p:Tank){
  const h=op.hurricane!,b=g.battery,t=op.tick;
  const drivers=s.targetPlayers(),target=drivers.find(q=>q.id===g.target)??p;
  if(hunt(b)&&target.id!==g.target){
    g.target=target.id;e.targetId=target.id;
    delete h.motion;
  }
  drive(s,e,op,target,g);
  if(t<=g.fire||hunt(b)&&t<g.end){
    g.center=copy(target);
    if(b.pattern==='cross'){
      const r=CONFIG.player.radius;
      b.sweep=[b.first,-b.first].find(side=>{
        const exit=relative(g.center,g.angle,side*3.95,0);
        return s.walkable(exit.x,exit.z,r)&&s.canDrive(g.center,exit,r)&&
          distance(exit,e)>6.1&&h.burns.every(f=>!inFuel(exit,f,r));
      })??0;
    }
  }
  track(h,target);
  if((b.pattern==='track'||b.pattern==='front')&&t===g.fire+ignition(b,6)-18&&h.parts[1-b.first].hp)cue(s,e,'retarget',target);
  if(t===g.fire&&closeDefence(b)&&distance(e,p)<=H.guardRange)guard(s,e,op,p);
  if(hunt(b)&&t>=g.fire&&t<g.end){
    const slot=(t-g.fire)/stagger(b);
    if(Number.isInteger(slot)&&slot<missiles(b)){
      const pilot=drivers.find(q=>q.id===lockedDriver(b,slot));
      if(pilot)launchSeeker(s,e,op,g,pilot,slot);
    }
    if(slot>missiles(b)-1&&!h.guided.length){
      g.end=t;g.recover=t+(b.pattern==='lastHunt'?H.overheat:H.reload);
    }
  }
  for(let i=0;i<b.count;i++){
    if(t!==g.fire+ignition(b,i))continue;
    fireTube(s,e,op,g,i);
  }
  for(let i=0;i<b.count;i+=b.pattern==='front'?6:4){
    if(t===g.fire+ignition(b,i)+airtime(b,i)-21){
      const near=s.hazards.find(q=>q.source===e.id&&Math.abs(q.delay-22/60)<.001);
      if(near)cue(s,e,'incoming',near);
    }
  }
  if(t===g.end&&!stunned(op))cue(s,e,overheated(op)?'overheat':'feed');
  e.state=t<g.fire?'windup':t<g.end?'execute':'recover';
  e.stateTime=((t<g.fire?g.fire:t<g.end?g.end:g.recover)-t)/60;
  if(t<g.recover)return;
  h.stunUntil=0;delete op.ranged;delete h.motion;op.firstDone=true;e.state='move';
  op.next=t+1;
}
export function hurricaneTurn(s:Simulation,e:Enemy,op:Operation){
  const h=op.hurricane!,g=barrage(op);
  for(const [i,part] of h.parts.entries())if(part.until&&op.tick>=part.until){
    part.hp=partHP(i);part.until=0;cue(s,e,'restart');
  }
  const p=s.targetPlayers().sort((a,b)=>distance(e,a)-distance(e,b))[0];
  if(!p)return;
  if(!g&&op.tick<op.next)drive(s,e,op,p);
  if(!g&&op.tick>=op.next)deploy(s,e,op,p);
  if(g?.battery.pattern==='panic'&&op.tick===g.end&&h.parts[1].hp){
    const target=s.targetPlayers().find(q=>q.id===g.target)??p;
    deploy(s,e,op,target,true);
  }
  const current=barrage(op);
  if(current)advance(s,e,op,current,p);
}
export function hitBattery(s:Simulation,op:Operation,e:Enemy,hit:Point,damage:number){
  const dx=hit.x-e.x,dz=hit.z-e.z;
  const across=dx*Math.cos(e.bodyAngle)-dz*Math.sin(e.bodyAngle);
  const index=Math.abs(across)<1.03?1:across<0?0:2;
  const part=op.hurricane!.parts[index];
  if(e.state==='recover'&&index!==1)return 2;
  if(index!==1&&huntArmor(op)<1)return huntArmor(op);
  if(!part.hp)return huntArmor(op);
  part.hp=Math.max(0,part.hp-Math.round(damage));
  if(!part.hp){
    part.until=op.tick+(index===1?H.radarRepair:H.rackRepair);
    cue(s,e,index===1?'radar-off':'rack-off',hit);
  }
  return 1;
}
export function hurricaneImpact(s:Simulation,op:Operation,h:Hazard){
  const state=op.hurricane!;
  if(!onLand(5,h.x,h.z)){
    s.emit('scenery',h,undefined,'hail',{source:h.source,weapon:'splash'});
    return false;
  }
  for(const o of s.obstacles){
    if(o.kind==='crate'&&obstacleClearance(h.x,h.z,o)<=h.radius+.36)damageGate(s,o,82,false,'hail');
  }
  if(!op.issued&&h.artillery?.payload==='fuel'&&state.burns.length<H.fireLimit){
    state.burns.push({...copy(h),angle:h.angle,half:h.length/2,until:op.tick+H.fireLife,source:h.source});
    s.emit('scenery',h,undefined,'hail',{source:h.source,weapon:'ignite'});
  }
  return true;
}
export function acceptBlast(op:Operation,id:number){
  const h=op.pole??op.thunder??op.hurricane!;
  if(h.hits.some(q=>q.id===id&&q.until>op.tick))return false;
  h.hits.push({id,until:op.tick+H.grace});
  return true;
}
// Begin bending toward the target during the dive. On a miss, leave room
// for the return arc instead of orbiting a stationary tank.
function seekerStep(q:Point&{angle:number},age:number,target?:Point){
  let {angle}=q;
  if(target&&age>H.low-8){
    const delta=wrap(bearing(q,target)-angle);
    if(distance(q,target)>(Math.abs(delta)>1.45?H.coast+1:H.coast))
      angle=wrap(angle+limit(delta,H.seekerTurn));
  }
  return {...relative(q,angle,0,H.seekerSpeed/60*thrust(age)),angle};
}
const launchOffsets=[
  [0,.26,-.26,.52,-.52,.78,-.78],
  [.26,0,.52,-.26,.78,-.52,-.78],
  [.78,.52,.26,0,-.26,-.52,-.78],
] as const;
export function launchCourse(s:Simulation,from:Point,target:Tank,side:number,flank:number,radar:boolean){
  const field=s.expedition?.operation?.thunder?FIELDS[1]:FIELDS[5];
  const direct=bearing(from,target);
  // Test the actual turn and the first four metres at tank height. If the
  // preferred flank is blocked, narrow the spread before trying the other side.
  const offsets=[...launchOffsets[flank],.94,-.94];
  let best=direct,longest=-1;
  const horizon=H.low+Math.ceil(4*60/H.seekerSpeed);
  for(const offset of offsets){
    const angle=wrap(direct+offset*side);
    let at={...from,angle};
    for(let age=1;age<=horizon;age++){
      const next=seekerStep(at,age,radar?target:undefined);
      if(age>=H.low){
        if(!withinOutline(field,next.x,next.z,.35)||
           s.obstacles.some(o=>coverHitTime(at,next,o,.32)!==undefined))break;
        if(age===H.low&&distance(next,target)<2.5)break;
        if(age===horizon||distance(next,target)<CONFIG.player.radius+.28)return angle;
        if(age>longest){longest=age;best=angle;}
      }
      at=next;
    }
  }
  return best;
}
function launchSeeker(s:Simulation,e:Enemy,op:Operation,g:Barrage,p:Tank,slot:number){
  const side=slot%2?1:-1,port=mortarCell(side<0?2:5);
  const from=relative(e,e.bodyAngle,port.x,port.z);
  // Even-sized squads fire twice from the same tube at a given tank.
  // Approach from the other side on the repeat pass.
  const n=g.battery.locks!.length;
  const flank=slot>=n&&n%2===0?-side:side;
  const angle=launchCourse(s,from,p,flank,slot===2*n?0:g.battery.phase,!!op.hurricane!.parts[1].hp);
  op.hurricane!.guided.push({...from,source:e.id,target:p.id,slot,armed:false,start:op.tick,angle});
  cue(s,e,'seek',from);
}
function returned(s:Simulation,op:Operation,e:Enemy,q:Seeker){
  const h=op.hurricane!,g=barrage(op)!;
  h.guided=[];h.speed=h.turn=0;h.stunUntil=op.tick+H.reload;
  g.end=op.tick;g.recover=h.stunUntil;
  const across=(q.x-e.x)*Math.cos(e.bodyAngle)-(q.z-e.z)*Math.sin(e.bodyAngle);
  for(const i of [1,across<0?0:2]){
    h.parts[i].hp=0;h.parts[i].until=op.tick+(i===1?H.radarRepair:H.rackRepair);
  }
  cue(s,e,'backfire',q);
  // A returned warhead deals fixed damage before the double-damage opening.
  const damage=Math.min(e.hp,H.returnDamage);
  e.hp-=damage;s.creditDamage(q.target,damage);
  s.emit('hit',e,undefined,'roma',{source:q.target,target:e.id,damage,weapon:'backfire'});
  if(e.hp<=0)s.killEnemy(e,'roma',q.target);
}
export function interceptSeeker(s:Simulation,index:number,source?:number,shot?:Point){
  const op=s.expedition!.operation!,list=seekersOf(op)!;
  const q=list[index];if(!q)return;
  if(op.pole){
    const rocket=op.pole.guided[index];
    if(shot&&rocket.armor>1){
      const dx=shot.x-q.x,dz=shot.z-q.z;
      if(dx*Math.sin(q.angle)+dz*Math.cos(q.angle)>.64*Math.hypot(dx,dz)){
        rocket.armor--;cue(s,{...q,id:q.source},'armour',q);return;
      }
    }
    if(source&&source!==q.target){
      s.rewardCover(source);
      s.emit('scenery',q,'ПРИКРЫТИЕ +7','hail',{source,weapon:'saved'});
    }
  }
  list.splice(index,1);
  s.emit('scenery',q,undefined,'hail',{source:q.source,weapon:'intercept',y:1.1});
}
export function advanceSeekers(s:CoopSimulation,op:Operation,backfire=returned){
  const h=op.pole??op.thunder??op.hurricane!,drivers=s.targetPlayers(),boss=s.enemies.find(e=>op.pole?e.kind==='hail':e.id===op.ranged?.source);
  if(!boss)return;
  const hull=op.thunder?streetHull(boss):hurricaneHull(boss,!!op.pole);
  const field=op.pole?polarField:op.thunder?FIELDS[1]:FIELDS[5];
  const life=op.pole?POLE.hunterLife:op.thunder?RACK.life:H.seekerLife;
  for(const q of [...h.guided]){
    const age=op.tick-q.start,target=drivers.find(p=>p.id===q.target);
    const damage=op.thunder?RACK.damage:op.pole&&(q as Hunter).mode==='flank'?35:H.seekerDamage;
    const end=op.pole?hunterStep(s,op,q as Hunter,target,age):
      seekerStep(q,age,op.thunder||op.hurricane!.parts[1].hp?target:undefined);
    if(op.pole&&protectedAt(op,end)){interceptSeeker(s,h.guided.indexOf(q as Hunter));continue;}
    if(!lowFlight(q,op.tick)){
      if((op.pole||op.thunder)&&!withinOutline(field,end.x,end.z))h.guided.splice(h.guided.indexOf(q as Hunter),1);
      else Object.assign(q,end);
      continue;
    }
    q.angle=end.angle;
    if(obstacleClearance(q.x,q.z,hull)>.6)q.armed=true;
    const own=q.armed?obstacleHitTime(q,end,hull,.22):undefined;
    let first=own??Infinity,cover,victim;
    for(const o of s.obstacles){
      const t=coverHitTime(q,end,o,.22);
      if(t!==undefined&&t<first){first=t;cover=o;}
    }
    for(const p of drivers){
      const t=segmentCircle(q,end,p,CONFIG.player.radius+.28);
      if(t!==undefined&&t<first){first=t;victim=p;cover=undefined;}
    }
    const guard=interceptGuard(s,{...q,id:0,owner:'enemy',power:false,life:1,y:1.1,
      vx:(end.x-q.x)*60,vz:(end.z-q.z)*60,damage},end,first);
    const u=Math.min(1,first);
    q.x+=(end.x-q.x)*u;q.z+=(end.z-q.z)*u;
    if(!guard&&own===first){backfire(s,op,boss,q);return;}
    if(!guard&&!cover&&!victim&&age<life&&withinOutline(field,q.x,q.z))continue;
    h.guided.splice(h.guided.indexOf(q as Hunter),1);
    if(guard)continue;
    if(cover&&op.thunder&&cover.kind==='cover')breachShop(s,cover);
    else if(cover)damageGate(s,cover,op.pole?cover.hp:82,false,'hail');
    if(victim&&acceptBlast(op,victim.id))s.damageTank(victim,damage,q.source,'seeker');
    s.emit('explode',q,undefined,'hazard',{source:q.source,tier:'regular',weapon:'seeker',artillery:'rocket',blastRadius:1});
  }
}
export function advanceHurricane(s:CoopSimulation,op:Operation){
  const h=op.hurricane!;
  h.hits=h.hits.filter(q=>q.until>op.tick);
  for(const q of s.hazards.filter(q=>q.artillery?.payload==='cluster'&&q.delay<=1/60+1e-8))split(s,q);
  if(h.guided.length)advanceSeekers(s,op);
  h.burns=h.burns.filter(q=>q.until>op.tick);
  for(const fire of h.burns){
    if((fire.until-op.tick)%30!==0)continue;
    for(const p of s.targetPlayers())if(inFuel(p,fire)&&acceptBlast(op,p.id))
      s.damageTank(p,H.fireDamage,fire.source,'fire');
  }
}
