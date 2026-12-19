import { onLand } from './arenas';
import { carrierTarget, recordAttack } from './arsenal-targets';
import { DOCK as D, bearing, distance, dockHull, fixtures, freight, gunBase, gunTip, heavyTimes, loadAt, sweep, wrap,
  type Arsenal, type Lift, type Tool } from './arsenal-shape';
import { bay, capacity, exposed, hinge, portBatch } from './factory-shape';
import { damageGate } from './living-world';
import { offset } from './melee-shape';
import type { Operation } from './operation';
import type { Enemy, Point, Simulation, Tank } from './simulation';
import { obstacleClearance, obstacleHitTime, segmentCircle } from './tank-shape';
import { stopLine } from './works';

const copy=(p:Point)=>({x:p.x,z:p.z});
const limit=(n:number,d:number)=>Math.max(-d,Math.min(d,n));
function cue(s:Simulation,e:Enemy,weapon:string,p:Point=e){
  s.emit('scenery',p,undefined,'factory',{weapon,source:e.id});
}
function vent(s:Simulation,e:Enemy,op:Operation){
  const a=op.arsenal!;
  a.hot=op.tick+D.hot;a.heat=0;a.boost=0;a.speed=0;
  cue(s,e,'overheat');
}
export function sabotage(s:Simulation,e:Enemy,source:number,damage:number){
  const n=Math.min(e.hp,damage);
  recordAttack(s,source,n);
  s.creditDamage(source,n);e.hp-=n;
  s.emit('hit',e,undefined,'roma',{source,target:e.id,damage:n,weapon:'sabotage'});
  if(!e.hp)s.killEnemy(e,'roma',source);
}
// The shell has already been swept against the deck and all exposed fixtures.
// A shot that disrupts an assembly cannot also pierce the carrier.
export function strikeArsenal(s:Simulation,op:Operation,e:Enemy,p:Point,r:number,source:number,damage:number){
  const t=op.tick,a=op.arsenal!,m=a.load,g=op.production!.cycle;
  const hit=fixtures(op,e).find(q=>distance(p,q.p)<=q.r+r+1e-5);
  if(!hit)return false;
  recordAttack(s,source,0,true);
  if(hit.kind==='rope'&&m){
    m.cut={...loadAt(m,t),at:t,by:source};m.end=t+D.drop;
    cue(s,e,'cable',m.cut);return true;
  }
  if(hit.kind==='part'){
    const part=a.parts[hit.index];
    part.hp=Math.max(0,part.hp-damage);
    if(!part.hp){
      part.until=t+(hit.index===4?D.forge+180:D.repair);
      cue(s,e,'shear',hit.p);
    }
    return false;
  }
  if(g?.kind!=='batch')return false;
  const line=g.lines[hit.index];
  if(!exposed(line,t))return false;
  if(hit.kind==='tank'){
    stopLine(s,line);cue(s,e,'cookoff',bay(g,line));sabotage(s,e,source,152);
  }else{
    if(line.hits===0)line.hits=1;
    else stopLine(s,line);
    cue(s,e,line.hits===1?'dent':'snap',hinge(g,line));
  }
  return true;
}
function assemble(s:Simulation,e:Enemy,op:Operation){
  const t=op.tick,f=op.production!,a=op.arsenal!;
  const active=f.cycle;
  if(active?.kind==='batch'){
    active.angle=e.angle;active.origin=copy(e);
    for(const l of active.lines){
      if(t===l.start)cue(s,e,'weld',hinge(active,l));
      // The extended belt sweeps loose freight out of its lane. Water, tanks
      // and indestructible cover still block the launch and use the normal timeout.
      if(l.result!=='pending'||t<l.start)continue;
      const exit=bay(active,l);
      for(const o of s.obstacles)if(o.kind==='crate'&&obstacleHitTime(e,exit,o,.8)!==undefined)
        damageGate(s,o,o.hp,false,'factory');
    }
    if(t<active.recover)return;
    delete f.cycle;op.firstDone=true;op.next=t+(a.boost>t?1:48);
  }
  const limit=capacity(op.variant,s.peak),n=Math.min(2,s.remainingToSpawn,limit-f.built.length);
  if(n<=0||t<op.next||a.hot>t||f.batches>=limit||s.enemies.length+s.portals.length+n>s.pacing().maxActive)return;
  if(s.enemies.filter(q=>f.built.includes(q.id)).length>=5+s.peak)return;
  const lines=portBatch(t,f.batches++,a.boost>t,n,s.peak),last=lines.at(-1)!;
  const end=last.start+last.frames!;
  f.cycle={kind:'batch',mobile:true,crew:s.peak,source:e.id,start:t,origin:copy(e),angle:e.angle,end,recover:end+36,lines};
  cue(s,e,'conveyor');
}
function lead(s:Simulation,a:Arsenal,p:Tank){
  const prev=a.last;
  let vx=0,vz=0;
  if(prev?.id===p.id&&distance(p,prev)<.22){
    vx=prev.vx*.76+(p.x-prev.x)*14.4;
    vz=prev.vz*.76+(p.z-prev.z)*14.4;
  }
  a.last={...copy(p),id:p.id,vx,vz};
  return (seconds:number)=>{
    for(let i=4;i;i--){
      const q={x:p.x+vx*seconds*i/4,z:p.z+vz*seconds*i/4};
      if(s.walkable(q.x,q.z,.58)&&s.canDrive(p,q,.58))return q;
    }
    return copy(p);
  };
}
function cannons(s:Simulation,e:Enemy,op:Operation,p:Tank,aim:(n:number)=>Point){
  const t=op.tick,a=op.arsenal!,age=t-a.born;
  const cadence=op.phase===1?134:op.phase===2?115:97;
  const busy=a.load&&t>=a.load.fire-24&&t<=a.load.end+10;
  for(const [i,gun] of a.guns.entries()){
    const part=a.parts[i===2?4:i];
    if(!part.hp)continue;
    const base=gunBase(e,i);
    const desired=bearing(base,aim(Math.min(1.1,distance(base,p)/19)*.83));
    const error=wrap(desired-gun.angle);
    gun.angle=wrap(gun.angle+limit(error,.087));
    if(a.hot>t||age<42||busy||Math.abs(error)>.16||a.load?.cut)continue;
    const beat=(age-42)%cadence-i*29;
    if(beat!==0&&(beat!==10||i===2||op.phase===1))continue;
    const tip=gunTip(e,i,gun.angle);
    if(!s.lineOfSight(e,tip)||!s.lineOfSight(tip,p)&&distance(p,tip)>24)continue;
    if(s.shoot(e,'enemy',i===2?5:4,false,'factory',gun.angle,undefined,tip))gun.fired=t;
  }
}
function drive(s:Simulation,e:Enemy,op:Operation,p:Tank){
  const t=op.tick,a=op.arsenal!,m=a.load;
  const tracks=Number(!!a.parts[2].hp)+Number(!!a.parts[3].hp);
  const charging=m?.mode==='ram'&&t>=m.fire;
  const angle=m?.mode==='ram'?m.angle:bearing(e,p);
  e.angle=e.bodyAngle=wrap(e.bodyAngle+limit(wrap(angle-e.bodyAngle),tracks===2 ? .023 : tracks ? .012 : .004));
  const anchored=a.hot>t||m&&(m.mode==='swing'||m.mode==='weld'||m.mode==='press'||m.mode==='magnet'||m.cut);
  const gap=distance(e,p);
  const stopped=charging&&m.victims.length>0;
  const pace=anchored||stopped?0:charging?13:gap<7?-1.35:gap<10 ? .52 : 2.45+op.phase*.3;
  a.speed+=limit(pace*tracks/2-a.speed,charging ? .61 : .16);
  if(anchored||stopped)a.speed=0;
  const before=copy(e);
  for(const turn of charging?[0]:[0,.72,-.72,1.39,-1.39]){
    const q=offset(e,e.bodyAngle+turn,a.speed/60);
    if(!onLand(5,q.x,q.z,4.51))continue;
    const solid=dockHull({...q,bodyAngle:e.bodyAngle});
    if(s.targetPlayers().some(v=>obstacleClearance(v.x,v.z,solid)<.69&&distance(q,v)<distance(e,v)))continue;
    Object.assign(e,q);break;
  }
  a.travel+=distance(before,e);
  const hull=dockHull(e);
  for(const o of s.obstacles){
    if(o.kind!=='crate')continue;
    const x=limit(e.x-o.x,o.w/2),z=limit(e.z-o.z,o.d/2);
    if(obstacleClearance(o.x+x,o.z+z,hull)<.14)damageGate(s,o,o.hp,false,'factory');
  }
}
const sequence:Tool[][]=[
  ['throw','press','magnet','ram','weld'],
  ['ram','weld','throw','press','magnet'],
  ['swing','ram','magnet','swing','weld'],
];
function order(s:Simulation,e:Enemy,op:Operation,p:Tank){
  const a=op.arsenal!,t=op.tick,list=sequence[op.phase-1];
  let mode=list[a.order++%list.length];
  const cargo=s.obstacles.filter(o=>freight(o.id)&&o.kind==='crate')
    .sort((l,r)=>distance(e,l)-distance(e,r))[0];
  const d=distance(e,p);
  if((mode==='throw'||mode==='swing')&&!cargo)mode=d>12?'magnet':'press';
  if(mode==='swing'&&d>14)mode='throw';
  if((mode==='press'||mode==='weld')&&d>D.reach+1)mode='magnet';
  if(mode==='ram'&&(d<7||!a.parts[2].hp&&!a.parts[3].hp))mode=d>D.reach?'magnet':'weld';
  const [wind,active]=heavyTimes[mode];
  const m:Lift=a.load={mode,origin:copy(e),target:copy(p),start:t,angle:bearing(e,p),fire:t+wind,end:t+wind+active,victims:[]};
  if(cargo&&(mode==='throw'||mode==='swing')){
    m.cargo={id:cargo.id,x:cargo.x,z:cargo.z,w:cargo.w,d:cargo.d,hp:cargo.hp};
    s.obstacles=s.obstacles.filter(o=>o!==cargo);
    for(const enemy of s.enemies)enemy.pathTimer=0;
  }
  e.attack++;cue(s,e,mode,m.cargo??e);
}
function land(s:Simulation,e:Enemy,op:Operation,m:Lift){
  const q=m.cut??m.target,o=m.cargo!;
  cue(s,e,'slam',q);
  const own=obstacleClearance(q.x,q.z,dockHull(e))<1.4;
  if(m.cut&&own){
    vent(s,e,op);
    sabotage(s,e,m.cut.by,260);return;
  }
  // A container is one physical obstacle. If it would trap a tank or seal an
  // overlapping route it breaks up instead of teleporting the occupant.
  const box={...o,x:q.x,z:q.z,kind:'crate' as const};
  if(own||!s.walkable(q.x,q.z,Math.hypot(o.w,o.d)/2)||
     [...s.targetPlayers(),...s.enemies,...s.portals].some(v=>obstacleClearance(v.x,v.z,box)<1.4))return;
  s.obstacles.push(box);
  for(const enemy of s.enemies){enemy.path=[];enemy.pathTimer=0;}
}
function execute(s:Simulation,e:Enemy,op:Operation,m:Lift){
  const a=op.arsenal!,t=op.tick,mode=m.mode;
  const impact=m.cut?t===m.end:mode==='throw'?t===m.end:mode==='press'&&t===m.fire;
  const at=m.cut??m.target;
  if(impact){
    if(mode==='press')cue(s,e,'slam',at);
    for(const o of s.obstacles)if(obstacleClearance(at.x,at.z,o)<2.65)damageGate(s,o,o.hp,false,'factory');
  }
  if(!m.cut&&mode==='magnet'&&t===m.fire){
    cue(s,e,'scrap');
    for(let i=-4;i<=4;i++){
      const angle=m.angle+i*.115;
      s.shoot(e,'enemy',12,false,'factory',angle,undefined,{...offset(e,angle,3.7),y:2.72,barrel:0,speed:15});
    }
  }
  const load=mode==='swing'?loadAt(m,t):undefined;
  if(load&&!m.cut)for(const o of s.obstacles)if(obstacleClearance(load.x,load.z,o)<1.7)damageGate(s,o,o.hp,false,'factory');
  for(const p of s.targetPlayers()){
    if(m.victims.includes(p.id)||a.hits.some(h=>h.id===p.id))continue;
    let damage=0;
    if(impact&&distance(p,at)<=(mode==='press'?3.6:D.blast)){
      damage=mode==='press'?32:m.cut?38:55;
    }
    if(!m.cut){
      if(mode==='ram'&&a.speed>0&&obstacleClearance(p.x,p.z,dockHull(e))<1)damage=34;
      if(load&&distance(load,p)<2.25)damage=37;
      if(mode==='weld'&&segmentCircle(e,offset(e,sweep(m,t),D.reach),p,1.08)!==undefined&&s.lineOfSight(e,p))damage=25;
    }
    if(!damage)continue;
    m.victims.push(p.id);a.hits.push({id:p.id,until:t+D.grace});
    s.damageTank(p,damage,e.id,'factory');
    const angle=bearing(impact?at:e,p);
    if(p.hp>0)s.pushTank(e,p,{x:Math.sin(angle),z:Math.cos(angle)},'factory',{speed:14,duration:.23});
  }
  if(m.cargo&&t===m.end){
    if(mode==='swing'&&!m.cut)m.target=copy(loadAt(m,t));
    land(s,e,op,m);
  }
}
export function runArsenal(s:Simulation,e:Enemy,op:Operation){
  const a=op.arsenal!,t=op.tick;
  delete e.knockback;
  e.recoil=Math.max(0,e.recoil-7/60);
  const p=carrierTarget(a,e,s.targetPlayers());if(!p)return;
  if(!a.born){
    a.born=t;a.next=t+38;
    e.angle=e.bodyAngle=bearing(e,p);
    for(const gun of a.guns)gun.angle=e.angle;
    a.parts[4].until=t+D.forge+180;cue(s,e,'dock');
  }
  a.hits=a.hits.filter(h=>h.until>t);
  const phase=e.hp<=e.maxHp*.3?3:e.hp<=e.maxHp*.65?2:1;
  if(phase>op.phase){
    op.phase=phase;e.enraged=true;a.order=0;a.boost=t+D.boost;
    s.emit('phase',e,undefined,'enemy',{tier:'boss',weapon:'factory'});
    cue(s,e,'forge');
  }
  for(const [i,part] of a.parts.entries())if(part.until&&t>=part.until){
    part.hp=D.armour[i];part.until=0;cue(s,e,'motor');
  }
  const aim=lead(s,a,p);
  if(a.boost&&t>=a.boost&&!a.load)vent(s,e,op);
  if(!a.load&&t>=a.next&&t>=a.hot)order(s,e,op,p);
  drive(s,e,op,p);
  assemble(s,e,op);
  cannons(s,e,op,p,aim);
  const m=a.load;
  if(m){
    if(t<=m.fire&&!m.cut){
      m.origin=copy(e);
      if(t<m.fire-29){
        m.target=aim(m.mode==='throw' ? .92 : .42);
        m.angle=bearing(e,m.target);
      }
    }
    if(t>=(m.cut?m.end:m.fire))execute(s,e,op,m);
    if(!e.hp)return;
    if(t>=m.end){
      delete a.load;
      a.next=t+(op.phase===3?31:53);
      if(!m.cut&&!a.boost&&++a.heat>=2)vent(s,e,op);
    }
  }
  e.state=t<a.hot?'recover':!a.load?'move':t<a.load.fire?'windup':'execute';
  e.stateTime=Math.max(0,(t<a.hot?a.hot:a.load?a.load.end:a.next)-t)/60;
}
