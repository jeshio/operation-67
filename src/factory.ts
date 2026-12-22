import { settleOrder } from './foundry-production';
import { resetControls, stopLine } from './works';
import { WORKS } from './works-shape';
import { sizes } from './boss-size';
import { CONFIG } from './config';
import { bearing, distance, wrap } from './arsenal-shape';
import { damageGate } from './living-world';
import { bay, bombLimit, capacity, exposed, hinge, reserved, rim, FACTORY, FIREBOX, firebox, firingWindow, nozzle, progress, spread, steamHitsShutter, valve,
  type Batch, type Line, type Production, type Steam } from './factory-shape';
import { offset } from './melee-shape';
import type { Operation } from './operation';
import type { Enemy, Point, Simulation } from './simulation';
import { obstacleClearance, obstacleHitTime, segmentCircle } from './tank-shape';
import { bossScale } from './waves';

const point=(p:Point)=>({x:p.x,z:p.z});
function cue(s:Simulation,source:number,weapon:string,p:Point){
  s.emit('scenery',p,undefined,'factory',{source,weapon});
}
function vent(s:Simulation,e:Enemy,op:Operation,frames:number){
  const a=op.boiler!;
  a.hot=Math.max(a.hot,op.tick+frames);delete a.volley;
  a.next=a.hot+4;
  cue(s,e.id,'overheat',firebox(e));
}

// Track between volleys, then keep the announced bearing. Breaking a
// hinge dumps pressure and cancels the remaining rounds.
export function pressureGun(s:Simulation,e:Enemy,op:Operation){
  const a=op.boiler!,t=op.tick,g=op.production!.cycle;
  const players=s.targetPlayers().sort((l,r)=>distance(e,l)-distance(e,r));
  const p=players.find(q=>s.lineOfSight(e,q))??players[0];
  if(!p)return;
  if(!a.born){
    a.born=t;a.next=t+95;a.gun=bearing(e,p);
    cue(s,e.id,'dock',e);
  }
  const prev=a.last;
  a.last=point(p);
  // Once the steam dissipates the gun covers the move to the next berth,
  // even if both bays are full and a new order cannot be started.
  const end=firingWindow(a.hot,g,op.next);
  if(op.changingUntil||op.pending&&!g||t>=end||a.hot>t){
    delete a.volley;
    return;
  }
  if(!a.volley){
    const lead=prev&&distance(p,prev)<.24?Math.min(32,distance(e,p)*1.7):0;
    const aim=bearing(e,{x:p.x+(p.x-(prev?.x??p.x))*lead,z:p.z+(p.z-(prev?.z??p.z))*lead});
    const delta=wrap(aim-a.gun);
    a.gun=wrap(a.gun+Math.max(-.058,Math.min(.058,delta)));
    if(t<a.next||Math.abs(delta)>.13||t+FIREBOX.lock+op.phase*FIREBOX.interval>=end||!s.lineOfSight(e,p))return;
    a.volley={at:t+FIREBOX.lock,angle:a.gun};
    cue(s,e.id,'rivet-ready',e);
  }
  const delay=t-a.volley.at;
  if(delay<0||delay%FIREBOX.interval)return;
  const i=delay/FIREBOX.interval;
  a.shot=t;a.barrel=i%2?1:-1;
  const angle=a.volley.angle+(op.phase===2?[0,-.105,.105][i]:0);
  s.shoot(e,'enemy',op.phase===1?8:9,false,'factory',angle,undefined,
    {...nozzle(e,a.gun,a.barrel),y:3.42,barrel:i%2,speed:FIREBOX.speed});
  if(i>=op.phase){delete a.volley;a.next=t+55;}
}
function occupied(s:Simulation,g:Batch,l:Line){
  const q=bay(g,l),r=CONFIG.enemy[l.product].radius;
  return !s.walkable(q.x,q.z,r+.1)||!s.canDrive(g.origin,q,r)
    ||s.targetPlayers().some(p=>distance(p,q)<r+CONFIG.player.radius+.35)
    ||[...s.enemies,...s.portals].some(p=>p.id!==g.source&&distance(p,q)<r+CONFIG.enemy[p.kind].radius+.25);
}
function selectBatch(s:Simulation,e:Enemy,op:Operation,f:Production,target:Point){
  const start=op.tick+(op.works?WORKS.supply:0);
  const pair=op.phase===2||op.variant>1;
  const first:Line['side']=f.batches%2?1:-1;
  const lines:Line[]=[{side:first,product:'medic',start,hits:0,result:'pending'}];
  if(pair&&s.remainingToSpawn>=2)lines.push({side:first===1?-1:1,
    product:'light',start:start+FACTORY.stagger,hits:0,result:'pending'});
  const end=lines.at(-1)!.start+FACTORY.build;
  const g:Batch={kind:'batch',source:e.id,origin:point(e),angle:0,start:op.tick,end,recover:end+FACTORY.cool,lines};
  if(op.works){g.angle=Math.PI;return g;}
  const face=bearing(e,target);
  let best=face,score=-Infinity;
  for(let i=0;i<24;i++){
    const turn=Math.ceil(i/2)*Math.PI/12*(i%2?1:-1);
    g.angle=face+turn;
    let value=-Math.abs(turn);
    for(const l of lines){
      const h=hinge(g,l);
      if(!occupied(s,g,l))value+=12;
      if(s.walkable(h.x,h.z,.35)&&s.lineOfSight(e,h,.15))value+=5;
      if(s.lineOfSight(target,h,.15))value+=2;
    }
    if(value>score){best=g.angle;score=value;}
    if(score===19*lines.length)break;
  }
  g.angle=Math.atan2(Math.sin(best),Math.cos(best));
  return g;
}
function steam(s:Simulation,e:Enemy,t:number,p:Point):Steam{
  const angle=bearing(e,p),end=t+FACTORY.warning+FACTORY.jet;
  const g:Steam={kind:'steam',source:e.id,origin:point(e),angle,side:e.attack%2?1:-1,
    direction:angle,start:t,end,recover:end+FACTORY.cool,ranges:[],hit:[]};
  const v=valve(g);
  g.direction=bearing(v,p);
  if(distance(v,p)>FACTORY.range-1)g.lance=true;
  const range=g.lance?FIREBOX.range:FACTORY.range;
  for(let i=0;i<=FACTORY.slices;i++){
    const to=offset(v,g.direction+(i/FACTORY.slices-.5)*spread(g),range);
    let d:number=s.lineOfSight(e,v,.1)?range:0;
    for(const o of s.obstacles){
      const hit=obstacleHitTime(v,to,o,0);
      if(hit!==undefined)d=Math.min(d,hit*range);
    }
    g.ranges.push(d);
  }
  return g;
}
// The driver's tile may be unreachable for a platform this wide. Steer to
// a clear stopping point on the approach, crushing only wooden obstacles.
function relocate(s:Simulation,e:Enemy,p:Point,dt:number,phase:number){
  const r=sizes.factory.radius,players=s.targetPlayers();
  const aim=bearing(e,p),side=e.attack%2?1:-1;
  const drive=aim+(distance(e,p)<7.2?side*1.75:0);
  const solid=s.obstacles.filter(o=>o.kind!=='crate');
  const free=(q:Point)=>s.walkable(q.x,q.z,r,solid)&&players.every(v=>distance(v,q)>r+CONFIG.player.radius+.28||distance(v,q)>=distance(v,e));
  for(const turn of [0,.52,-.52,1.08,-1.08,1.57,-1.57,2.18,-2.18]){
    const angle=drive+side*turn;
    if(!free(offset(e,angle,.65)))continue;
    const q=offset(e,angle,dt*(phase===1?3.3:4.5));
    if(!free(q))continue;
    for(const o of s.obstacles)if(o.kind==='crate'&&obstacleClearance(q.x,q.z,o)<r)damageGate(s,o,o.hp,false,'factory');
    s.move(e,q.x-e.x,q.z-e.z,r,false);
    break;
  }
  e.bodyAngle=e.angle=wrap(e.bodyAngle+Math.max(-.05,Math.min(.05,wrap(aim-e.bodyAngle))));
}
export function startFactory(s:Simulation,e:Enemy,op:Operation,dt:number){
  const f=op.production!;
  const p=s.targetPlayers().sort((a,b)=>distance(a,e)-distance(b,e))[0];
  if(!p)return;
  if(op.tick<op.next)return relocate(s,e,p,dt,op.phase);
  const limit=capacity(op.variant,s.peak);
  const slots=op.phase===2&&s.remainingToSpawn>=2?2:1;
  const canBuild=s.remainingToSpawn>0&&f.built.length<limit&&f.batches<limit&&
    (op.phase===2?e.attack%3!==2:e.attack%2===0)&&s.enemies.length+s.portals.length+slots<=s.pacing().maxActive&&
    s.enemies.filter(q=>f.built.includes(q.id)).length<s.peak+1;
  const g=f.cycle=canBuild?selectBatch(s,e,op,f,p):steam(s,e,op.tick,p);
  if(g.kind==='batch')f.batches++;
  e.bodyAngle=e.angle=g.angle;e.attack++;e.state='windup';e.stateTime=(g.end-op.tick)/60;
  cue(s,e.id,g.kind==='steam'?'vent-ready':'conveyor',e);
}

export function steamHint(s:Simulation,g:Steam,p:Point){
  const v=valve(g);
  if(!s.lineOfSight(v,p,0)){
    const gate=s.obstacles.some(o=>o.id>=3000&&obstacleHitTime(v,p,o,0)!==undefined&&steamHitsShutter(g,o));
    return gate?'ВОРОТА ДЕРЖАТ':'ЗА УКРЫТИЕМ';
  }
  return g.lance?'СТРУЯ · ВБОК!':'ВЫЙДИ ИЗ ПАРА';
}
function inCone(g:Steam,p:Point){
  const from=valve(g),angle=bearing(from,p)-g.direction;
  const u=(Math.atan2(Math.sin(angle),Math.cos(angle))/spread(g)+.5)*FACTORY.slices;
  if(u>=0&&u<=FACTORY.slices&&distance(from,p)<=g.ranges[Math.round(u)])return true;
  const r=CONFIG.player.radius;
  if(segmentCircle(from,rim(g,0),p,r)!==undefined||segmentCircle(from,rim(g,FACTORY.slices),p,r)!==undefined)return true;
  for(let i=0;i<FACTORY.slices;i++)if(segmentCircle(rim(g,i),rim(g,i+1),p,r)!==undefined)return true;
  return false;
}
export function advanceFactory(s:Simulation,e:Enemy,op:Operation,f:Production){
  const g=f.cycle!,t=op.tick;
  if(g.kind==='steam'){
    const fire=g.start+FACTORY.warning;
    if(t===fire)cue(s,e.id,'vent-open',valve(g));
    if(t===g.end){
      // Keep line of sight blocked for the entire advertised damage window.
      if(op.boiler)for(const o of s.obstacles)if(steamHitsShutter(g,o))damageGate(s,o,o.hp,true);
      vent(s,e,op,FACTORY.cool);
    }
    if(t>=fire&&t<g.end)for(const p of s.targetPlayers()){
      if(g.hit.includes(p.id)||!inCone(g,p)||!s.lineOfSight(valve(g),p,0))continue;
      g.hit.push(p.id);
      s.damageTank(p,(g.lance?16:21)*bossScale(s.wave).damage,e.id,'factory');
    }
    e.state=t<fire?'windup':t<g.end?'execute':'recover';
  }else{
    for(const l of g.lines){
      if(t===l.start&&l.result==='pending')cue(s,e.id,'weld',hinge(g,l));
    }
    e.state=t>=g.end?'recover':t>=g.lines[0].start?'execute':'windup';
  }
  e.stateTime=((t<g.end?g.end:g.recover)-t)/60;
  if(t<g.recover)return;
  resetControls(op);
  delete f.cycle;op.firstDone=true;op.next=t+FACTORY.travel;e.state='move';
}

// Reservations are included in remainingToSpawn until one terminal outcome.
// Direct projectiles finish their sweep before a ready product can leave the bay.
function consume(s:Simulation){
  s.remainingToSpawn--;s.spawnIndex++;
}
export function settleBatch(s:Simulation,op:Operation){
  const f=op.production,g=f?.cycle;
  if(!f||g?.kind!=='batch')return;
  if(op.foundry)return settleOrder(s,op,g);
  for(const l of g.lines){
    if(l.result==='pending'&&f.built.length>=capacity(op.variant,s.peak)){
      // If two workshops competed for the final launch, immediately retract
      // the other line. It cannot award points for an impossible delivery.
      l.result='returned';f.returned++;
      cue(s,g.source,'return',bay(g,l));continue;
    }
    const due=l.start+(l.frames??FACTORY.build);
    if(l.result!=='pending'||op.tick<due)continue;
    const full=l.product==='dockBomb'&&s.enemies.filter(e=>e.kind==='dockBomb').length>=bombLimit(s.peak)||
      s.enemies.length+s.portals.length>=s.pacing().maxActive||
      s.enemies.filter(e=>f.built.includes(e.id)).length>=(op.arsenal?5+s.peak:1+s.peak);
    if(full||occupied(s,g,l)){
      if(op.tick<due+FACTORY.wait){
        g.end=Math.max(g.end,op.tick+1);g.recover=Math.max(g.recover,g.end+(g.mobile?36:FACTORY.cool));
        continue;
      }
      l.result='returned';f.returned++;
      cue(s,g.source,'return',bay(g,l));continue;
    }
    const e=s.createEnemy(l.product,bay(g,l));
    e.angle=e.bodyAngle=g.angle;
    if(g.mobile)e.cooldown=l.product==='dockBomb' ? .7 : .85;
    s.enemies.push(e);f.built.push(e.id);consume(s);l.result='built';
    cue(s,g.source,'motor',e);
  }
}
export function hitHinge(s:Simulation,at:Point,margin:number){
  const op=s.expedition?.operation,f=op?.production,g=f?.cycle;
  if(!op||!f||op.arsenal||g?.kind!=='batch')return false;
  const l=g.lines.find(l=>exposed(l,op.tick)&&distance(at,hinge(g,l))<=FACTORY.hingeRadius+margin+1e-6);
  if(!l)return false;
  if(l.hits===0)l.hits=1;
  else{
    stopLine(s,l);
    if(op.boiler){
      const boss=s.enemies.find(q=>q.id===g.source);
      if(boss)vent(s,boss,op,FIREBOX.open);
      if(l.product==='medic'&&progress(l,op.tick)>=FIREBOX.salvage)s.launchPickup(bay(g,l),'heal',{life:14});
    }
    if(g.heavy&&op.foundry){
      op.foundry.hot=op.tick+145;
      const boss=s.enemies.find(q=>q.id===g.source);
      if(boss)s.hurtEnemy(boss,380,at,'roma',undefined,'collapse',false);
    }
  }
  cue(s,g.source,l.hits===1?'dent':'snap',hinge(g,l));
  return true;
}
export function closeFactory(s:Simulation,op:Operation){
  const f=op.production;
  if(!f)return;
  const count=reserved(f);
  for(let i=0;i<count;i++)consume(s);
  f.closed+=count;resetControls(op);delete f.cycle;
}
