import { CONFIG } from './config';
import { chassis } from './foundry-shape';
import { sabotage } from './arsenal';
import { bearing, distance, dockHull, DOCK, partMount, wrap } from './arsenal-shape';
import { dockTank, FUSE, ramSpeed, SPECIAL, type DockTank } from './factory-shape';
import { damageGate } from './living-world';
import { offset } from './melee-shape';
import { localPoint } from './ranged-shape';
import type { Operation } from './operation';
import type { Enemy, Point, Simulation, Tank } from './simulation';
import { obstacleClearance, obstacleHitTime, segmentCircle } from './tank-shape';

const weldingTime=1.2;
const hull=(s:Simulation,boss:Enemy)=>s.expedition?.operation?.foundry?chassis(boss):dockHull(boss);
function cue(s:Simulation,e:Enemy,weapon:string,at:Point=e){
  s.emit('scenery',at,undefined,'factory',{weapon,source:e.id});
}
function rest(e:Enemy,delay:number){
  delete e.dockPart;delete e.targetId;
  e.state='recover';e.stateTime=delay;e.burst=0;e.cooldown=CONFIG.enemy[e.kind].cooldown;
}
function explode(s:Simulation,e:Enemy,boss:Enemy|undefined){
  // A self-detonation consumes a launched machine, never a player kill or a second slot.
  s.enemies=s.enemies.filter(q=>q!==e);
  cue(s,e,'detonation');
  const players=s.targetPlayers();
  for(const p of players)if(distance(e,p)<=FUSE.range&&s.lineOfSight(e,p))
    s.damageTank(p,CONFIG.enemy.dockBomb.damage,e.id,e.kind);
  for(const o of s.obstacles)if(obstacleClearance(e.x,e.z,o)<FUSE.range)damageGate(s,o,o.hp,false,'factory');
  if(boss&&obstacleClearance(e.x,e.z,hull(s,boss))<=FUSE.range){
    const bait=players.find(p=>p.id===e.targetId)??players[0];
    sabotage(s,boss,bait?.id??0,FUSE.backfire);
  }
}
function straight(s:Simulation,e:Enemy,boss:Enemy|undefined,dt:number){
  const bomb=e.kind==='dockBomb',r=CONFIG.enemy[e.kind].radius;
  const q=offset(e,e.angle,(bomb?FUSE.speed:ramSpeed)*dt);
  const blocked=!s.walkable(q.x,q.z,r)||boss&&obstacleClearance(q.x,q.z,hull(s,boss))<=r;
  if(!blocked)Object.assign(e,q);
  const hit=s.targetPlayers().find(p=>distance(e,p)<r+CONFIG.player.radius+.15&&s.lineOfSight(e,p));
  if(!blocked&&!hit&&e.stateTime>0)return;
  if(bomb)return explode(s,e,boss);
  if(hit){
    s.damageTank(hit,CONFIG.enemy.dockRam.damage,e.id,e.kind);
    s.pushTank(e,hit,{x:Math.sin(e.angle),z:Math.cos(e.angle)},e.kind,{speed:13,duration:.21});
  }
  cue(s,e,'bumper');rest(e,blocked ? .95 : .65);
}
function rivet(s:Simulation,e:Enemy){
  const side=e.burst%2?1:-1;
  const muzzle=localPoint(e,e.angle,side*.29,1.45);
  s.shoot(e,'enemy',CONFIG.enemy.dockRiveter.damage,false,e.kind,e.angle,undefined,
    {...muzzle,y:.97,barrel:side===1?1:0,speed:17});
  e.burst++;
}
// A welder must remain attached to one broken mount for the entire weld.
// The roof mount cannot be accelerated during its initial construction.
function repair(s:Simulation,e:Enemy,boss:Enemy|undefined,op:Operation){
  const a=op.arsenal!,i=e.dockPart!,part=a.parts[i];
  if(!boss||!part||part.hp||e.knockback)return rest(e,.25);
  const at=partMount(boss,i);
  if(distance(e,at)>8.5||!s.lineOfSight(e,at))return rest(e,.25);
  e.target=at;e.angle=bearing(e,at);
  if(e.stateTime>0)return;
  part.until=Math.max(op.tick+1,part.until-105);
  cue(s,e,'patch',at);rest(e,.4);
}
function seek(s:Simulation,e:Enemy,p:Point,boss:Enemy|undefined,dt:number){
  if(boss&&obstacleHitTime(e,p,hull(s,boss),.8)!==undefined){
    // Follow the nearer edge of the moving carrier instead of hiding inside it.
    const outward=bearing(boss,e),turn=wrap(bearing(boss,p)-outward);
    const next=offset(boss,outward+Math.sign(turn||1)*.62,s.expedition?.operation?.foundry?10.2:7.3);
    if(s.walkable(next.x,next.z,.75))p=next;
  }
  s.steer(e,p,dt);
}
export function runDockTank(s:Simulation,e:Enemy,k:DockTank,op:Operation,p:Tank|undefined,dt:number){
  const boss=s.enemies.find(q=>q.kind==='factory'),a=op.arsenal!,spec=SPECIAL[k],cfg=CONFIG.enemy[k];
  e.cooldown=Math.max(0,e.cooldown-dt);e.pathTimer-=dt;
  e.recoil=Math.max(0,e.recoil-6*dt);e.stateTime=Math.max(0,e.stateTime-dt);
  if(e.dockPart!==undefined)return repair(s,e,boss,op);
  if(e.state==='recover'){
    if(e.stateTime>0)return;
    e.state='move';
  }
  if(e.state==='windup'){
    if(k==='dockBomb'&&e.stateTime>0&&e.stateTime<=.52&&e.stateTime+dt>.52)cue(s,e,'fuse');
    if(e.stateTime>0)return;
    e.state='execute';e.stateTime=spec.active;
    if(k==='dockRam'||k==='dockBomb')cue(s,e,k==='dockBomb'?'fuse':'piston');
    if(k==='dockWelder'){
      cue(s,e,'arc');
      const end=offset(e,e.angle,cfg.range);
      for(const q of s.targetPlayers())if(segmentCircle(e,end,q,.94)!==undefined&&s.lineOfSight(e,q))
        s.damageTank(q,cfg.damage,e.id,k);
    }
  }
  if(e.state==='execute'){
    if(k==='dockBomb'||k==='dockRam')return straight(s,e,boss,dt);
    if(k==='dockRiveter'&&e.burst<3&&spec.active-e.stateTime>=e.burst*.135)rivet(s,e);
    if(e.stateTime<=0)rest(e,.32);
    return;
  }
  if(e.knockback)return;
  if(k==='dockWelder'&&boss&&op.foundry&&e.cooldown<=0){
    const damaged=op.foundry.guns.find(q=>q.hp<=0);
    if(damaged&&distance(e,boss)<11){damaged.hp=64;e.cooldown=4;cue(s,e,'patch');return;}
  }
  if(k==='dockWelder'&&a&&boss&&e.cooldown<=0){
    const part=a.parts.findIndex((v,i)=>!v.hp&&v.until-op.tick>75&&(i!==4||op.tick>=a.born+DOCK.forge+180)
      &&!s.enemies.some(q=>q.dockPart===i));
    if(part>=0){
      delete e.targetId;
      const at=partMount(boss,part);
      if(distance(e,at)<=7.5&&s.lineOfSight(e,at)){
        e.dockPart=part;e.state='windup';e.stateTime=weldingTime;
        e.angle=bearing(e,at);e.target=at;cue(s,e,'torch');return;
      }
      seek(s,e,at,boss,dt);return;
    }
  }
  if(!p){delete e.targetId;return;}
  if(e.targetId!==p.id)e.pathTimer=0;
  e.targetId=p.id;
  const d=distance(e,p),visible=s.lineOfSight(e,p),ranged=k==='dockRiveter';
  e.angle=bearing(e,p);
  const other=s.enemies.filter(q=>q!==e&&dockTank(q.kind)&&q.dockPart===undefined&&
    (q.state==='windup'||q.state==='execute')).length;
  const heavy=a?.load&&!a.load.cut&&a.load.fire-op.tick<32;
  if(d<=cfg.range&&visible&&e.cooldown<=0&&other<Math.ceil(s.peak/2)&&!(s.soloCrew&&heavy)){
    e.attack++;e.state='windup';e.stateTime=spec.wind;
    e.target=offset(e,e.angle,k==='dockBomb'?FUSE.speed*spec.active:k==='dockRam'?ramSpeed*spec.active:cfg.range);
    if(k==='dockBomb'||k==='dockRam')e.bodyAngle=e.angle;
    cue(s,e,k==='dockBomb'?'fuse':k==='dockRam'?'piston':ranged?'ratchet':'torch');
    return;
  }
  if(ranged&&visible&&d<13){
    const q=offset(e,e.angle+(e.id%2?1:-1)*(d<6?2.33:1.36),2.25);
    if(s.canDrive(e,q,cfg.radius))s.steer(e,q,dt);
  }else if(!visible||d>cfg.range*.72)seek(s,e,p,boss,dt);
}
