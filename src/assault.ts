import type { Bullet,Point,Simulation,Tank } from './simulation';
import type { CoopSimulation,Member } from './coop';
import type { Kit } from './skills';
import { CONFIG } from './config';
import { isHidden } from './eclipse';
import { supporting } from './squad-support';

export const ASSAULT={window:2.6,range:6,min:2,speed:30,thresholds:[4,12,24],boost:1.2} as const;
export type Breach=Point&{at:number;spent?:true};
export type Run=Point&{at:number;to:Point};
export type Heat={hits:number;spent?:true};
export function stages(t:Tank){
  const h=t.kit?.heat;
  if(!h||h.spent)return 0;
  let level=0;
  for(const threshold of ASSAULT.thresholds)if(h.hits>=threshold)level++;
  return level;
}
export function dashWait(t:Tank,now:number,cooldown:number){
  const remaining=Math.max(0,(t.kit?.rallyUntil??0)-now);
  return Math.max(cooldown/2,cooldown-remaining);
}
export const rallying=(t:Tank,now:number)=>(t.kit?.rallyUntil??0)>now;
export const sprinting=(t:Tank,now:number)=>(t.kit?.sprintUntil??0)>now;

export function breachWindow(t:Tank,now:number){
  const k=t.kit,b=k?.breach;
  return t.role==='assault'&&!!k&&!!b&&!b.spent&&now<k.next&&now-b.at<ASSAULT.window;
}

// Find a clear stopping point on the route. Water, cover and live enemies
// interrupt the move. The host checks it again at each movement step.
function clear(s:Simulation,t:Tank,p:Point){
  const r=CONFIG.player.radius;
  return s.walkable(p.x,p.z,r)&&s.canDrive(t,p,r)&&s.enemies.every(e=>
    e.hp<=0||isHidden(e)||Math.hypot(e.x-p.x,e.z-p.z)>=r+CONFIG.enemy[e.kind].radius);
}

export function route(s:Simulation,t:Tank):Point|undefined{
  const b=t.kit?.breach;
  if(!b||!breachWindow(t,s.elapsed)||s.breakTime||s.opening||!s.expedition||t.hp<=0)return;
  const dx=b.x-t.x,dz=b.z-t.z,d=Math.hypot(dx,dz);
  const length=Math.min(d,ASSAULT.range);
  if(length<ASSAULT.min)return;
  let end:Point|undefined;
  for(let i=1;i<=Math.ceil(length*2);i++){
    const step=Math.min(length,i*.5);
    const p={x:t.x+dx*step/d,z:t.z+dz*step/d};
    if(!clear(s,t,p))break;
    if(step>=ASSAULT.min)end=p;
  }
  return end;
}

export function startRun(s:Simulation){
  const t=s.player;
  if(s.dashTime>0||s.dashCooldown>0)return;
  const to=route(s,t);
  if(!to||!s.activateDash({x:to.x-t.x,z:to.z-t.z,aim:to,fire:false,dash:true,power:false}))return;
  // A cooldown reset can start another salvo before this dash has stopped.
  t.kit!.breach!.spent=true;
  t.kit!.run={x:t.x,z:t.z,at:s.elapsed,to};
  s.emit('scenery',t,undefined,'event',{actorId:t.id,weapon:'breach',impacts:[to]});
}
export function previewRun(s:Simulation){
  if(s.player.role==='assault'&&s.dashTime<=0&&s.dashCooldown<=0)return route(s,s.player);
}

export function runStep(s:Simulation,dt:number,d:Point){
  const t=s.player,run=t.kit?.run;
  if(!run||s.elapsed-run.at>.25)return false;
  const remaining=(run.to.x-t.x)*d.x+(run.to.z-t.z)*d.z;
  const step=Math.min(ASSAULT.speed*dt,remaining);
  if(step>0&&clear(s,t,{x:t.x+d.x*step,z:t.z+d.z*step}))
    s.move(t,d.x*step,d.z*step,CONFIG.player.radius);
  return true;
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
  delete k.breach;delete k.run;delete k.heat;delete k.sprintUntil;delete k.rallyUntil;
}
