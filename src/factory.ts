import { resetControls, stopLine } from './works';
import { WORKS } from './works-shape';
import { sizes } from './boss-size';
import { CONFIG } from './config';
import { bay, berths, capacity, exposed, hinge, reserved, rim, FACTORY, valve,
  type Batch, type Line, type Production, type Steam } from './factory-shape';
import { offset } from './melee-shape';
import type { Operation } from './operation';
import type { Enemy, Point, Simulation } from './simulation';
import { obstacleHitTime, segmentCircle } from './tank-shape';
import { bossScale } from './waves';

const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
const bearing=(a:Point,b:Point)=>Math.atan2(b.x-a.x,b.z-a.z);
const point=(p:Point)=>({x:p.x,z:p.z});
function cue(s:Simulation,source:number,weapon:string,p:Point){
  s.emit('scenery',p,undefined,'factory',{source,weapon});
}
function occupied(s:Simulation,g:Batch,l:Line){
  const q=bay(g,l),r=CONFIG.enemy[l.product].radius;
  return !s.walkable(q.x,q.z,r+.1)||!s.canDrive(g.origin,q,r)
    ||s.targetPlayers().some(p=>distance(p,q)<r+CONFIG.player.radius+.35)
    ||[...s.enemies,...s.portals].some(p=>p.id!==g.source&&distance(p,q)<r+CONFIG.enemy[p.kind].radius+.25);
}
function selectBatch(s:Simulation,e:Enemy,op:Operation,f:Production,target:Point){
  const port=op.variant===2;
  const start=op.tick+(op.works?WORKS.supply:port?FACTORY.supply:0);
  const pair=op.phase===2||op.variant>1;
  const first:Line['side']=f.batches%2?1:-1;
  const lines:Line[]=[{side:first,product:port&&first>0?'flanker':'medic',start,hits:0,result:'pending'}];
  if(pair&&s.remainingToSpawn>=2)lines.push({side:first===1?-1:1,
    product:port?(first>0?'medic':'flanker'):'light',start:start+FACTORY.stagger,hits:0,result:'pending'});
  const end=lines.at(-1)!.start+FACTORY.build;
  const g:Batch={kind:'batch',source:e.id,origin:point(e),angle:0,start:op.tick,end,recover:end+FACTORY.cool,lines};
  // Keep both hinges on the approach side where possible. On the pier the
  // crane and bays share this orientation until both deliveries resolve.
  if(op.works){g.angle=Math.PI;return g;}
  const dock=port&&berths.find(q=>distance(q,e)<.01);
  if(dock){
    g.angle=dock.angle;
    if(lines.every(l=>!occupied(s,g,l)))return g;
  }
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
  for(let i=0;i<=FACTORY.slices;i++){
    const to=offset(v,g.direction+(i/FACTORY.slices-.5)*FACTORY.arc,FACTORY.range);
    let d:number=s.lineOfSight(e,v,.1)?FACTORY.range:0;
    for(const o of s.obstacles){
      const hit=obstacleHitTime(v,to,o,0);
      if(hit!==undefined)d=Math.min(d,hit*FACTORY.range);
    }
    g.ranges.push(d);
  }
  return g;
}
export function startFactory(s:Simulation,e:Enemy,op:Operation,dt:number){
  const f=op.production!;
  const p=s.targetPlayers().sort((a,b)=>distance(a,e)-distance(b,e))[0];
  if(!p)return;
  if(op.tick<op.next){
    if(op.works)return;
    // Travel only after the last piece and the folded belts have cleared.
    if(distance(e,p)>9)s.steer(e,p,dt);
    else{
      const q=offset(e,bearing(e,p)+(e.attack%2?1:-1)*1.9,2);
      if(s.canDrive(e,q,sizes.factory.radius))s.steer(e,q,dt);
    }
    return;
  }
  const limit=capacity(op.variant);
  const canBuild=s.remainingToSpawn>0&&f.built.length<limit&&f.batches<(op.phase===1?1:limit);
  const slots=(op.phase===2||op.variant>1)&&s.remainingToSpawn>=2?2:1;
  if(canBuild&&s.enemies.length+s.portals.length+slots>s.pacing().maxActive)return;
  const g=f.cycle=canBuild?selectBatch(s,e,op,f,p):steam(s,e,op.tick,p);
  if(g.kind==='batch')f.batches++;
  e.bodyAngle=e.angle=g.angle;e.attack++;e.state='windup';e.stateTime=(g.end-op.tick)/60;
  cue(s,e.id,g.kind==='steam'?'vent-ready':op.variant===2?'hoist':'conveyor',e);
}

function inCone(g:Steam,p:Point){
  const from=valve(g),angle=bearing(from,p)-g.direction;
  const u=(Math.atan2(Math.sin(angle),Math.cos(angle))/FACTORY.arc+.5)*FACTORY.slices;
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
    if(t>=fire&&t<g.end)for(const p of s.targetPlayers()){
      if(g.hit.includes(p.id)||!inCone(g,p)||!s.lineOfSight(valve(g),p,0))continue;
      g.hit.push(p.id);
      s.damageTank(p,CONFIG.enemy.factory.damage*bossScale(s.wave).damage,e.id,'factory');
    }
    e.state=t<fire?'windup':t<g.end?'execute':'recover';
  }else{
    for(const l of g.lines){
      if(t===l.start&&l.result==='pending')cue(s,e.id,'weld',hinge(g,l));
      if(t===l.start-FACTORY.supply&&op.variant===2)cue(s,e.id,'hoist',e);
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
  for(const l of g.lines){
    if(l.result==='pending'&&f.built.length>=capacity(op.variant)){
      // If two workshops competed for the final launch, immediately retract
      // the other line. It cannot award points for an impossible delivery.
      l.result='returned';f.returned++;
      cue(s,g.source,'return',bay(g,l));continue;
    }
    const due=l.start+FACTORY.build;
    if(l.result!=='pending'||op.tick<due)continue;
    const full=s.enemies.length+s.portals.length>=s.pacing().maxActive||
      s.enemies.filter(e=>f.built.includes(e.id)).length>=2;
    if(full||occupied(s,g,l)){
      if(op.tick<due+FACTORY.wait){
        g.end=Math.max(g.end,op.tick+1);g.recover=Math.max(g.recover,g.end+FACTORY.cool);
        continue;
      }
      l.result='returned';f.returned++;
      cue(s,g.source,'return',bay(g,l));continue;
    }
    const e=s.createEnemy(l.product,bay(g,l));
    e.angle=e.bodyAngle=g.angle;
    s.enemies.push(e);f.built.push(e.id);consume(s);l.result='built';
    cue(s,g.source,'motor',e);
  }
}
export function hitHinge(s:Simulation,at:Point,margin:number){
  const op=s.expedition?.operation,f=op?.production,g=f?.cycle;
  if(!op||!f||g?.kind!=='batch')return false;
  const l=g.lines.find(l=>exposed(l,op.tick)&&distance(at,hinge(g,l))<=FACTORY.hingeRadius+margin+1e-6);
  if(!l)return false;
  if(l.hits===0)l.hits=1;
  else{
    stopLine(s,l);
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
