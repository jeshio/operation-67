import { onLand } from './arenas';
import { sizes } from './boss-size';
import { CONFIG } from './config';
import { advanceKnockback } from './knockback';
import { drillRock } from './mine';
import { loose } from './mine-shape';
import { damageGate } from './living-world';
import { ALIGN, RAM, drive, offset, ramNose, wingStart, type Charge } from './melee-shape';
import type { Operation } from './operation';
import type { Enemy, Point, Simulation, Tank } from './simulation';
import { obstacleClearance, segmentCircle } from './tank-shape';
import { bossScale } from './waves';

const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
const direction=(a:Point,b:Point)=>Math.atan2(b.x-a.x,b.z-a.z);
const hull=CONFIG.player.radius;
function cue(s:Simulation,e:Enemy,weapon:string,p:Point=e){
  s.emit('scenery',p,undefined,e.kind,{source:e.id,weapon});
}
function clear(s:Simulation,p:Point,r:number,crush:boolean){
  return onLand(s.expedition!.arena,p.x,p.z,r)&&
    !s.obstacles.some(o=>(!crush||o.kind==='cover'&&!(s.expedition?.operation?.mine&&loose(o.id)))&&obstacleClearance(p.x,p.z,o)<r-1e-7);
}
// Sweep both footprints. A short nose may reach a tank before the chassis
// reaches the end of its lane. Water and the district outline stop both.
function lane(s:Simulation,o:Point,a:number,max:number,r:number,tip=0){
  const free=(d:number)=>clear(s,offset(o,a,d),r,true);
  let length=0;
  for(let i=0;i<=Math.ceil((max+tip)*16);i++){
    const d=Math.min(max+tip,i/16);
    if(!free(d))break;
    length=d;
  }
  return Math.max(0,length-tip);
}
// Entry selection must test the same terrain as the drive. Breakable
// shutters and crates do not prevent the drill from starting its run.
export function viableDrillEntry(s:Simulation,from:Point,target:Point){
  const a=direction(from,target),d=dist(from,target);
  const near=d-RAM.tip-RAM.bit-hull;
  return near>.15&&lane(s,from,a,near,RAM.radius)>=near
    &&lane(s,from,a,near,RAM.bit,RAM.tip)>=near-1e-6;
}
function lockPose(s:Simulation,m:Charge,angle:number,phase:number){
  m.angle=angle;
  m.length=Math.min(lane(s,m.origin,angle,RAM.run,RAM.radius),lane(s,m.origin,angle,RAM.run,RAM.bit,RAM.tip));
  m.wall=m.length<RAM.run;
  const stop=offset(m.origin,angle,m.length);
  m.wings=phase===1?[]:[-1,1].map(side=>lane(s,stop,angle+side*Math.PI/2,RAM.wing,RAM.width));
}
function ramTouches(a:Point,b:Point,angle:number,p:Point,r:number){
  return segmentCircle(a,b,p,RAM.radius+r)!==undefined||
    segmentCircle(ramNose(a,angle),ramNose(b,angle),p,RAM.bit+r)!==undefined;
}
function threatens(m:Charge,p:Point){
  return m.length>.15&&ramTouches(m.origin,drive(m,wingStart(m)),m.angle,p,hull);
}
function escape(s:Simulation,p:Tank,m:Charge){
  // Check walking routes from the target. No dash or special ability required.
  for(let i=0;i<16;i++){
    const end=offset(p,m.angle+i*Math.PI/8,3.5);
    if(!s.walkable(end.x,end.z,hull)||!s.canDrive(p,end,hull)||threatens(m,end))continue;
    const radius=sizes[m.kind].radius+hull;
    if(dist(p,m.origin)>radius&&segmentCircle(p,end,m.origin,radius)!==undefined)continue;
    if(dist(p,m.origin)<=radius&&(end.x-p.x)*(p.x-m.origin.x)+(end.z-p.z)*(p.z-m.origin.z)<0)continue;
    if(s.enemies.some(q=>q.id!==m.source&&segmentCircle(p,end,q,CONFIG.enemy[q.kind].radius+hull)!==undefined))continue;
    return true;
  }
  return false;
}
function proposed(s:Simulation,e:Enemy,op:Operation,p:Tank,second:boolean):Charge{
  const start=op.tick,lock=start+ALIGN,fire=lock+RAM.warning;
  const end=fire+RAM.drive+(op.phase===2?RAM.push:0);
  const m:Charge={kind:'drill',start,lock,fire,origin:{x:e.x,z:e.z},source:e.id,target:p.id,angle:0,hit:[],
    repeat:second,end,recover:end+RAM.open,length:0,wall:false,wings:[],pushed:[]};
  lockPose(s,m,direction(e,p),op.phase);
  return m;
}
function align(s:Simulation,e:Enemy,op:Operation,m:Charge,p:Tank){
  lockPose(s,m,direction(e,p),op.phase);
  e.bodyAngle=e.angle=m.angle;e.target={x:p.x,z:p.z};e.targetId=p.id;
}
export function approach(s:Simulation,e:Enemy,op:Operation,dt:number,second=false){
  if(advanceKnockback(e,dt,RAM.radius,(x,z,r)=>s.walkable(x,z,r)))return;
  const targets=s.targetPlayers().sort((a,b)=>dist(e,a)-dist(e,b));
  const p=targets.find(t=>s.lineOfSight(e,t,.1))??targets[0];
  if(!p)return;
  const d=dist(e,p),near=RAM.run+RAM.tip;
  e.angle=direction(e,p);
  // The closest driver can be behind a bridge too narrow for the tracks.
  // Try all available lanes before committing the chassis to a detour.
  if(op.tick>=op.next)for(const target of targets){
    const gap=dist(e,target);
    if(gap>near)continue;
    const m=proposed(s,e,op,target,second);
    if(threatens(m,target)&&escape(s,target,m)){
      op.melee=m;e.attack++;e.attackHit=false;e.state='windup';e.stateTime=(m.fire-op.tick)/60;
      e.target={x:target.x,z:target.z};e.targetId=target.id;e.angle=e.bodyAngle=m.angle;
      cue(s,e,'spin');return;
    }
  }
  if(op.tick<op.next&&d<=near)return;
  const x=e.x,z=e.z;
  s.steer(e,p,dt);
  if(x===e.x&&z===e.z){
    // Look for a nearby angle around cover, without shrinking the chassis.
    for(const side of [-1,1]){
      const q=offset(e,e.angle+side*Math.PI/2,2.6);
      if(s.canDrive(e,q,RAM.radius+.05)&&s.walkable(q.x,q.z,RAM.radius+.05)&&viableDrillEntry(s,q,p)){
        s.steer(e,q,dt);break;
      }
    }
  }
}
function charge(s:Simulation,e:Enemy,m:Charge,op:Operation){
  const now=op.tick,stop=wingStart(m);
  if(now<stop){
    const a=drive(m,now),b=drive(m,now+1),nose=ramNose(b,m.angle);
    for(const o of s.obstacles)if(o.kind==='crate'&&(obstacleClearance(b.x,b.z,o)<=RAM.radius||
      obstacleClearance(nose.x,nose.z,o)<=RAM.bit))damageGate(s,o,o.hp);
    if(op.mine){drillRock(s,b,RAM.radius);drillRock(s,nose,RAM.bit);}
    e.x=b.x;e.z=b.z;
    const roster=s.targetPlayers();
    for(const p of [...roster,...s.enemies]){
      const ally='kind' in p?p as Enemy:undefined;
      if(p.id===e.id||p.hp<=0||!s.lineOfSight(e,p,0))continue;
      if(m.hit.includes(p.id)){
        // Carry the hull clear of the tracks without another damage or impulse event.
        const r=ally?CONFIG.enemy[ally.kind].radius:hull;
        const gap=dist(b,p);
        if(gap<RAM.radius+r+.08){
          const bearing=gap<.01?m.angle:direction(b,p);
          const d=RAM.radius+r+.08-gap;
          s.move(p,Math.sin(bearing)*d,Math.cos(bearing)*d,r);
        }
        continue;
      }
      if(!ramTouches(a,b,m.angle,p,ally?CONFIG.enemy[ally.kind].radius:hull))continue;
      m.hit.push(p.id);
      if(!ally){
        const hp=p.hp;
        s.damageTank(p,CONFIG.enemy.drill.damage*bossScale(s.wave).damage,e.id,e.kind,{x:-Math.sin(m.angle),z:-Math.cos(m.angle)});
        e.attackHit ||= hp>p.hp;
      }
      s.pushTank(e,p,offset({x:0,z:0},m.angle,1),e.kind);
    }
    if(now+1===stop){
      e.recoil=1;cue(s,e,'brake',nose);
      if(e.attackHit)m.recover=m.end+(canRepeat(m,op)?RAM.turn:RAM.reset);
    }
  }else{
    for(const [i,d] of m.wings.entries()){
      const angle=m.angle+(i?1:-1)*Math.PI/2;
      const from=offset(e,angle,d*(now-stop)/RAM.push),to=offset(e,angle,d*(now-stop+1)/RAM.push);
      if(op.mine)drillRock(s,to,RAM.width);
      for(const p of s.targetPlayers()){
        if(d<=RAM.radius||m.pushed.includes(p.id)||!s.lineOfSight(e,p,0))continue;
        const rear=(p.x-e.x)*Math.sin(m.angle)+(p.z-e.z)*Math.cos(m.angle);
        if(rear< -RAM.width||segmentCircle(from,to,p,RAM.width+hull)===undefined)continue;
        m.pushed.push(p.id);s.pushTank(e,p,offset({x:0,z:0},angle,1),'outrigger');
      }
    }
  }
}
const canRepeat=(m:Charge,op:Operation)=>op.variant>=2&&op.phase===2&&!m.repeat&&!m.wall;
export function advanceMelee(s:Simulation,e:Enemy,op:Operation,m:Charge,dt:number){
  const now=op.tick;
  // Braced chassis cannot store a player's ram for a delayed post-attack launch.
  delete e.knockback;
  if(now<m.lock){
    const p=s.targetPlayers().find(p=>p.id===m.target);
    if(p)align(s,e,op,m,p);
  }
  if(now===m.lock){
    const p=s.targetPlayers().find(p=>p.id===m.target);
    if(!p||!threatens(m,p)||!escape(s,p,m)){
      delete op.melee;op.next=now+12;e.state='move';return;
    }
    cue(s,e,'lock');
  }
  e.angle=e.bodyAngle=m.angle;
  e.state=now<m.fire?'windup':now<m.end?'execute':'recover';
  e.stateTime=(now<m.fire?m.fire-now:now<m.end?m.end-now:m.recover-now)/60;
  if(now===m.fire){e.recoil=1;cue(s,e,'surge');}
  if(now>=m.fire&&now<m.end)charge(s,e,m,op);
  if(now>=m.end&&e.attackHit&&canRepeat(m,op)){
    const p=s.targetPlayers().find(p=>p.id===m.target);
    if(p){
      const diff=direction(e,p)-m.angle;
      e.bodyAngle=e.angle=m.angle+Math.atan2(Math.sin(diff),Math.cos(diff))*(now-m.end)/RAM.turn;
    }
  }
  if(now===m.end&&!e.attackHit)cue(s,e,'open');
  if(now===m.recover-12)cue(s,e,'restart');
  if(now<m.recover)return;
  delete op.melee;e.state='move';op.firstDone=true;
  if(e.attackHit&&canRepeat(m,op)&&!op.pending){
    approach(s,e,op,dt,true);
    if(op.melee)return;
  }
  op.next=now+90;
}
