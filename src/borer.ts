import { FIELDS, onLand } from './arenas';
import { deckAt, decks, gaps, river } from './crossing-height';
import { radiusOf } from './boss-size';
import { CONFIG, type Obstacle } from './config';
import { damageGate } from './living-world';
import { advanceKnockback } from './knockback';
import { BRIDGE, boreSpec, FAULT, inFault, boreAlign, boreEnd, boreOpen, borePosition, boreRun, boreVent, boreHold,
  drive, offset, submerged, tunnel, wingStart, type BoreMode, type Charge } from './melee-shape';
import { loose } from './mine-shape';
import { shatter } from './mine';
import type { Operation } from './operation';
import type { Enemy, Point, Simulation, Tank } from './simulation';
import { obstacleClearance, obstacleHitTime, segmentCircle } from './tank-shape';

const player=CONFIG.player.radius;
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
const angle=(a:Point,b:Point)=>Math.atan2(b.x-a.x,b.z-a.z);
const point=({x,z}:Point)=>({x,z});
const signal=(s:Simulation,e:Enemy,weapon:string,p:Point=e)=>s.emit('scenery',p,undefined,'drill',{source:e.id,weapon});
type Spec=ReturnType<typeof boreSpec>;
const solid=(o:Obstacle)=>o.kind==='cover'&&!loose(o.id);
const ground=(B:Spec,p:Point,walls:Obstacle[])=>onLand(B.arena,p.x,p.z,B.radius)&&
  walls.every(o=>obstacleClearance(p.x,p.z,o)>=B.radius);

// Intersect the swept hull and bit separately. Bridges are narrow, so
// each footprint has to clear the river as well as the district outline.
function lane(B:Spec,o:Point,a:number,r:number,len:number,walls:Obstacle[]){
  const end=offset(o,a,len);
  let u=1;
  for(const {nx,nz,offset:k} of FIELDS[B.arena].sides){
    const delta=(o.x-end.x)*nx+(o.z-end.z)*nz;
    if(delta>0)u=Math.min(u,(o.x*nx+o.z*nz-k-r)/delta);
  }
  for(const w of FIELDS[B.arena].water)u=Math.min(u,obstacleHitTime(o,end,w,r)??1);
  for(const w of walls)u=Math.min(u,obstacleHitTime(o,end,w,r)??1);
  return u>=1?len:Math.max(0,len*u-.005);
}
function geometry(B:Spec,mode:BoreMode,o:Point,a:number,phase:number,walls:Obstacle[]){
  const max=mode==='ram'?B.run:mode==='breach'?8:0;
  const length=max?Math.max(0,Math.min(lane(B,o,a,B.radius,max,walls),
    lane(B,o,a,B.bit,max+B.tip,walls)-B.tip)):0;
  const stop=offset(o,a,length);
  const wings=mode==='flank'||phase===2&&(mode==='ram'||B.arena===7&&mode==='breach')?
    [-1,1].map(side=>lane(B,stop,a+side*Math.PI/2,B.width,B.wing,walls)):[];
  return {length,wall:max>0&&length<max-.01,wings};
}
// On the river, the portal needs the same swept turn radius as the charge
// or a bridge abutment can force a dive before the first lesson.
export function riverRun(from:Point,target:Point,obs:Obstacle[]){
  const B=boreSpec(1);
  const run=geometry(B,'ram',from,angle(from,target),1,obs.filter(solid));
  const gap=distance(from,target)-B.tip-B.bit-player;
  return gap>.15&&run.length>=Math.max(1,gap);
}
function barriers(obs:Obstacle[],broken?:number){
  const walls=obs.filter(solid);
  if(broken!==undefined)walls.push(gaps[broken]);
  return walls;
}
// Preserve the same return site across host changes. When starting on a
// deck the rig has to emerge on a bank even if the bridge is still intact.
function bridgeExit(B:Spec,from:Point,i:number,walls:Obstacle[]){
  const bank=from.x<river.x?-1:1;
  if(Math.abs(from.x-river.x)>=river.w/2+B.radius&&ground(B,from,walls))return from;
  for(const side of [bank,-bank])for(const dx of [6.4,9,12])for(const dz of [0,3,-3,6,-6]){
    const q={x:river.x+side*dx,z:decks[i].z+dz};
    if(ground(B,q,walls))return q;
  }
}
export function validBorePath(m:Charge,phase:number,obs:Obstacle[],e:Point,t:number,broken?:number){
  const walls=barriers(obs,broken),b=m.bore,B=boreSpec(b.variant);
  if(b.mode==='bridge'){
    const i=b.deck!;
    if(b.variant!==1||!Number.isInteger(i)||!decks[i]||b.careful||b.crossings.length||
      (i===broken&&t<m.fire+BRIDGE.collapse)||!ground(B,b.from,obs.filter(solid))||
      Math.abs(m.angle-angle(b.from,decks[i]))>1e-5)return false;
    const exit=bridgeExit(B,b.from,i,walls);
    return !!exit&&distance(exit,m.origin)<1e-5&&!m.length&&m.wall===false&&!m.wings.length&&distance(e,borePosition(m,t))<1e-5;
  }
  if(b.deck!==undefined)return false;
  if(!ground(B,m.origin,walls)||!ground(B,b.from,walls))return false;
  if(b.mode==='ford'&&(distance(b.from,m.origin)<6.4-1e-5||Math.abs(m.angle-angle(b.from,m.origin))>1e-5))return false;
  if(!tunnel(b.mode)){
    const roll=b.variant!==1&&b.mode==='ram'?B.speed*Math.max(0,Math.min(t-m.start,m.lock-m.start-1))/60:0;
    if(distance(m.origin,b.from)>roll+1e-5)return false;
  }
  const g=geometry(B,b.mode,m.origin,m.angle,phase,walls);
  return Math.abs(g.length-m.length)<1e-5&&g.wall===m.wall&&g.wings.length===m.wings.length&&
    g.wings.every((d,i)=>Math.abs(d-m.wings[i])<1e-5)&&distance(e,borePosition(m,t))<1e-5;
}
function wing(m:Charge,i:number,t:number){
  const B=boreSpec(m.bore.variant);
  return offset(drive(m,wingStart(m)),m.angle+(i?1:-1)*Math.PI/2,
    m.wings[i]*Math.max(0,Math.min(1,(t-wingStart(m))/B.push)));
}
function contact(m:Charge,p:Point,r:number,t:number){
  const B=boreSpec(m.bore.variant),a=drive(m,t-1),b=drive(m,t);
  return segmentCircle(a,b,p,B.radius+r)!==undefined||
    segmentCircle(offset(a,m.angle,B.tip),offset(b,m.angle,B.tip),p,B.bit+r)!==undefined;
}
// Sample the slowest driver's walk from lock. A narrow lane may need a
// longer warning. Do not force contact just because a target is near cover.
function escape(s:Simulation,m:Charge,p:Tank){
  const B=boreSpec(m.bore.variant),dive=tunnel(m.bore.mode),end=wingStart(m);
  const fault=m.bore.mode==='fault';
  // A driver already crossed before lock can only be hit by the exit.
  const mound=dive&&!m.bore.crossings.some(q=>q.id===p.id);
  for(let i=0;i<16;i++){
    const a=m.angle+i*Math.PI/8;
    let safe=true,q:Point=p;
    for(let t=m.lock+1;t<=m.end;t++){
      // On a fault the driver can brake between the eruption and the
      // outer ring, or continue outwards if already beyond the safe band.
      if(fault&&t>m.fire&&!inFault(distance(q,m.origin),player))break;
      const step=offset(q,a,4.3/60);
      if(s.walkable(step.x,step.z,player))q=step;
      if(fault&&t===m.end&&inFault(distance(q,m.origin),player)||
        mound&&t<=m.fire&&segmentCircle(borePosition(m,t-1),borePosition(m,t),q,B.mound+player)!==undefined||
        (!dive||t>=m.fire)&&distance(q,drive(m,t))<(dive&&t===m.fire?B.blast:B.radius)+player||
        t>boreRun(m)&&t<=end&&contact(m,q,player,t)||
        t>end&&m.wings.some((_,j)=>segmentCircle(wing(m,j,t-1),wing(m,j,t),q,B.width+player)!==undefined)){
        safe=false;break;
      }
    }
    if(safe)return true;
  }
  return false;
}
function forecast(e:Enemy,p:Tank,ticks:number,limit:number){
  const d=distance(e.target,p);
  return e.targetId!==p.id||d>.35||d<.001?p:offset(p,angle(e.target,p),Math.min(limit,d*ticks));
}
// Search outward from the intercept, even across solid cover. The machine
// travels below the obstacle but its full chassis must fit at the exit.
function landing(B:Spec,goal:Point,walls:Obstacle[],from:Point,mode:BoreMode){
  // A stationary exit against a pillar can leave a driver inside the hull.
  // Cut across the pocket instead. If there is no room, hit it with the ring.
  const cross=B.arena===7&&mode!=='breach';
  const fits=(q:Point)=>(!cross||distance(from,q)>=B.radius+player)&&ground(B,q,walls);
  if(fits(goal))return point(goal);
  const limit=cross?B.blast+player:10;
  for(let r=.6;r<=limit;r+=.6)for(let i=0;i<24;i++){
    const q=offset(goal,i*Math.PI/12,r);
    if(fits(q))return q;
  }
  if(mode==='fault')return ringLanding(B,goal,walls,from);
}
function ringLanding(B:Spec,goal:Point,walls:Obstacle[],from:Point){
  const mid=(FAULT.inner+FAULT.outer)/2;
  const fits=(q:Point)=>distance(from,q)>=B.radius+player&&ground(B,q,walls);
  for(const r of [mid,mid+1,mid-1,FAULT.outer,FAULT.inner])for(let i=0;i<32;i++){
    const q=offset(goal,i*Math.PI/16,r);
    if(fits(q))return q;
  }
  // Back out of a dead end under the ridge and set up a fresh run.
  for(let r=FAULT.outer+1;r<=16;r++)for(let i=0;i<24;i++){
    const q=offset(goal,i*Math.PI/12,r);
    if(fits(q))return q;
  }
}
// Tunnel past the driver and surface on a bank facing a clear lane.
// If the opposite bank is blocked, approach from the side of the bridge.
function farBank(B:Spec,from:Point,aim:Point,walls:Obstacle[]){
  const heading=angle(from,aim);
  for(const spread of [0,1,-1,2,-2,3,-3,4,-4,5,-5,6,-6,7,-7,8,-8])for(const d of [8,6.4,10]){
    const q=offset(aim,heading+spread*Math.PI/16,d);
    if(!ground(B,q,walls))continue;
    const g=geometry(B,'ram',q,angle(q,aim),1,walls);
    if(g.length>=d-B.tip-B.bit-player)return q;
  }
}
function pose(s:Simulation,e:Enemy,p:Tank,op:Operation,m:Charge){
  const b=m.bore,mode=b.mode,from=b.from,B=boreSpec(b.variant);
  const walls=barriers(s.obstacles,op.bridges?.broken);
  if(mode==='bridge'){
    const i=deckAt(p.x,p.z);
    if(i<0||i===op.bridges?.broken||!ground(B,from,walls))return false;
    const deck=decks[i],exit=bridgeExit(B,from,i,walls);
    if(!exit)return false;
    b.deck=i;m.angle=angle(from,deck);m.origin=point(exit);
    m.fire=m.lock+boreHold(m);m.end=boreEnd(m);
    m.recover=m.end+boreOpen(m,op.phase,e.excavator!.heat);
    return true;
  }
  const aim=mode==='cutoff'?forecast(e,p,50,6):mode==='hunt'||mode==='fault'||mode==='ford'?forecast(e,p,21,2.6):
    mode==='breach'?forecast(e,p,38,4.6):mode==='flank'?p:forecast(e,p,19,1.65);
  let a=angle(from,aim),o=from;
  if(mode==='flank')a=Math.atan2(Math.sin(a+Math.PI/2),Math.cos(a+Math.PI/2));
  if(tunnel(mode)){
    const goal=mode==='breach'?offset(aim,a,-7):aim;
    const site=mode==='ford'?farBank(B,from,goal,walls):landing(B,goal,walls,from,mode);
    if(!site)return false;
    o=site;
    if(mode==='breach')a=angle(o,aim);
    if(mode==='ford')a=angle(from,o);
  }
  if(mode==='ram'&&b.variant!==1&&op.tick>m.start){
    // The tracks creep forward during alignment. The line and the chassis
    // stop tracking together at lock, even when the driver reverses.
    o=point(e);
    const q=offset(e,a,B.speed/60);
    if(distance(e,p)>7.4&&ground(B,q,walls))o=q;
    a=angle(o,aim);
  }
  const g=geometry(B,mode,o,a,op.phase,walls);
  if((mode==='ram'||mode==='breach')&&g.length<1)return false;
  if(mode==='ram'&&distance(o,p)>g.length+B.tip+B.bit+player)return false;
  if(mode==='flank'&&distance(o,p)>g.wings[0]+B.width+player)return false;
  Object.assign(m,g,{origin:o,angle:a});
  b.careful=false;
  m.fire=m.lock+boreHold(m);
  m.end=boreEnd(m);
  if(!escape(s,m,p)){
    b.careful=true;
    m.fire=m.lock+boreHold(m);m.end=boreEnd(m);
    if(!escape(s,m,p)){
      // Even when the chassis fits, a bank may block every escape from
      // the blast. Place the driver on the ring and leave time to turn.
      if(mode!=='fault'||distance(o,aim)>B.blast+player)return false;
      const site=ringLanding(B,aim,walls,from);
      if(!site)return false;
      m.origin=site;
      if(!escape(s,m,p))return false;
    }
  }
  m.recover=m.end+boreOpen(m,op.phase,e.excavator!.heat);
  return true;
}
function remember(e:Enemy,p:Tank){e.target=point(p);e.targetId=p.id;}
function begin(s:Simulation,e:Enemy,op:Operation,p:Tank,mode:BoreMode,repeat=false){
  const start=op.tick,from=point(e);
  const m:Charge={kind:'drill',source:e.id,target:p.id,start,lock:start+boreAlign(mode),
    origin:from,angle:0,fire:0,end:0,recover:0,length:0,wall:false,hit:[],pushed:[],wings:[],repeat,
    bore:{variant:op.variant,from,mode,careful:false,crossings:[]}};
  const motor=e.excavator!;
  motor.heat++;
  if(!pose(s,e,p,op,m)){motor.heat--;return false;}
  op.melee=m;e.attack++;e.attackHit=false;e.state='windup';e.stateTime=(m.fire-start)/60;
  e.path=[];e.pathTimer=0;
  e.angle=e.bodyAngle=m.angle;remember(e,p);
  signal(s,e,tunnel(mode)?'dig':mode==='flank'?'outrigger':'spin');
  return true;
}
export function startBorer(s:Simulation,e:Enemy,op:Operation,dt:number,repeat=false){
  const B=boreSpec(op.variant);
  if(advanceKnockback(e,dt,B.radius,(x,z,r)=>s.walkable(x,z,r)))return;
  const targets=s.targetPlayers().sort((a,b)=>distance(e,a)-distance(e,b));
  const p=targets[0];if(!p)return;
  const d=distance(e,p);
  if(op.tick>=op.next){
    const river=op.variant===1;
    const camper=river&&!repeat?targets.find(t=>{
      const i=deckAt(t.x,t.z);
      return i>=0&&i!==op.bridges?.broken;
    }):undefined;
    // Preserve the opening charge. After it, a parked driver takes priority
    // even if another tank on the bank is closer to the drill.
    if(camper&&op.firstDone&&begin(s,e,op,camper,'bridge'))return;
    const ambush=river?(e.attack%4===1||d<5?'ford':'hunt'):op.phase===2&&e.attack%3===2?'breach':
      op.variant===3&&(op.phase===2||e.attack%4===1)?'fault':e.attack%4===1?'hunt':'cutoff';
    const dive=!repeat&&(op.phase===2?(river?e.attack%3===1:e.attack%3!==0):e.attack%2===1);
    if(!dive){
      for(const t of targets){
        const gap=distance(e,t);
        if(gap>B.run+B.tip)continue;
        const flank=!river&&gap<5.85&&!repeat&&targets.length===1;
        if(begin(s,e,op,t,flank?'flank':'ram',repeat))return;
        if(op.variant===3&&!repeat&&!flank&&gap<=B.wing+B.width&&begin(s,e,op,t,'flank'))return;
      }
    }
    if(repeat)return;
    if(camper&&!op.firstDone&&begin(s,e,op,camper,'bridge'))return;
    const fallback=op.variant===3?'fault':'hunt';
    if((dive||d<=B.run+B.tip||op.tick-op.next>=(river?90:45))&&
      (begin(s,e,op,p,ambush)||ambush!==fallback&&begin(s,e,op,p,fallback)))return;
  }
  e.angle=e.bodyAngle=angle(e,p);remember(e,p);
  if(op.variant===1&&op.tick<op.next&&d<=B.run+B.tip)return;
  if(d<=7&&op.tick>=op.next){
    // Leave the pocket when a pinned driver has no legal walking escape.
    const q=offset(e,e.angle,-B.speed*dt);
    if(s.walkable(q.x,q.z,B.radius,s.obstacles.filter(solid))){
      crush(s,e,q,B.radius);s.move(e,q.x-e.x,q.z-e.z,B.radius);
    }
    op.next=op.tick+5;
  }else if(d>7){
    const q=offset(e,e.angle,B.speed*dt);
    if(s.walkable(q.x,q.z,B.radius,s.obstacles.filter(solid))){
      crush(s,e,q,B.radius);s.move(e,q.x-e.x,q.z-e.z,B.radius);
    }
  }
}
function crush(s:Simulation,a:Point,b:Point,r:number){
  for(const o of s.obstacles){
    if(o.kind!=='crate'&&!loose(o.id)||obstacleHitTime(a,b,o,r)===undefined)continue;
    if(loose(o.id))shatter(s,o);
    else damageGate(s,o,o.hp,false,'drill');
  }
}
// Only the moving crown displaces a tank. The collapsed trench behind it
// is safe. Test the swept segment, including the last step before eruption.
function crossTanks(s:Simulation,e:Enemy,m:Charge,previous:Point,t:number){
  const b=m.bore,B=boreSpec(b.variant),dx=e.x-previous.x,dz=e.z-previous.z,len=Math.hypot(dx,dz);
  if(len<1e-6)return;
  for(const p of s.targetPlayers()){
    if(b.crossings.some(q=>q.id===p.id)||
       segmentCircle(previous,e,p,B.mound+player)===undefined)continue;
    b.crossings.push({id:p.id,tick:t});
    // Push off the nearer shoulder. A head-on crossing has no preferred
    // side, so use the side with more room by the bank or a tree bed.
    const side=(p.x-e.x)*dz-(p.z-e.z)*dx<0?-1:1;
    let a=Math.atan2(dx,dz)+side*Math.PI/2;
    const lateral=Math.abs((p.x-e.x)*dz-(p.z-e.z)*dx)/len;
    if(lateral<.25){
      const q=offset(p,a,2.7);
      if(!s.walkable(q.x,q.z,player))a+=Math.PI;
    }
    const hp=p.hp;
    s.damageTank(p,B.passDamage,e.id,e.kind);
    if(p.hp===hp||p.hp<=0)continue; // A protected dodge also evades the impulse.
    s.pushTank(e,p,offset({x:0,z:0},a,1),'burrow');
    signal(s,e,'heave',p);
  }
}
function strike(s:Simulation,e:Enemy,m:Charge,p:Tank,dmg:number,a:number){
  const B=boreSpec(m.bore.variant);
  if(m.hit.includes(p.id)||m.bore.crossings.some(q=>q.id===p.id&&
    s.expedition!.operation!.tick-q.tick<B.passGuard))return;
  m.hit.push(p.id);
  const hp=p.hp;
  s.damageTank(p,dmg,e.id,e.kind,{x:-Math.sin(a),z:-Math.cos(a)});
  e.attackHit ||= p.hp<hp;
  s.pushTank(e,p,offset({x:0,z:0},a,1),'drill');
}
function impact(s:Simulation,e:Enemy,m:Charge,t:number){
  const b=m.bore,B=boreSpec(b.variant);
  if(b.mode==='fault'&&t===m.end){
    signal(s,e,'fault');
    for(const p of s.targetPlayers()){
      if(inFault(distance(e,p),player))strike(s,e,m,p,FAULT.damage,angle(e,p));
    }
  }
  if(t===m.fire&&tunnel(b.mode)){
    crush(s,e,e,B.blast);
    signal(s,e,'erupt');
    for(const p of s.targetPlayers()){
      const gap=distance(e,p);
      if(gap>B.blast+player||!s.lineOfSight(e,p,0))continue;
      const a=angle(e,p);
      strike(s,e,m,p,B.blastDamage,a);
      if(gap<B.radius+player){
        // A driver pressed against a rock must be able to slide off the
        // shoulder. Check the entire path before displacing the tank.
        const r=B.radius+player+.04;
        if(b.variant===2){
          const delta=offset({x:0,z:0},a,r-gap);
          s.move(p,delta.x,delta.z,player);
          continue;
        }
        for(let i=0;i<13;i++){
          const q=offset(e,a+(i%2?1:-1)*Math.ceil(i/2)*Math.PI/12,r);
          if(!s.walkable(q.x,q.z,player)||!s.canDrive(p,q,player))continue;
          s.move(p,q.x-p.x,q.z-p.z,player);
          if(distance(p,e)>=B.radius+player)break;
        }
      }
    }
  }
  if(t>boreRun(m)&&t<=wingStart(m)){
    const prev=drive(m,t-1);
    crush(s,prev,e,B.radius);crush(s,offset(prev,m.angle,B.tip),offset(e,m.angle,B.tip),B.bit);
    for(const p of [...s.targetPlayers(),...s.enemies]){
      if(p.id===e.id||p.hp<=0||!s.lineOfSight(e,p,0))continue;
      const ally='kind' in p;
      const r=ally?CONFIG.enemy[(p as Enemy).kind].radius:player;
      if(!m.hit.includes(p.id)&&contact(m,p,r,t)){
        if(ally){m.hit.push(p.id);s.pushTank(e,p,offset({x:0,z:0},m.angle,1),'drill');}
        else strike(s,e,m,p,B.ramDamage,m.angle);
      }
      const gap=distance(e,p);
      if(gap<B.radius+r){
        const delta=offset({x:0,z:0},angle(e,p),B.radius+r+.02-gap);
        s.move(p,delta.x,delta.z,r);
      }
    }
    if(t===wingStart(m))signal(s,e,'brake');
  }
  if(t>wingStart(m))m.wings.forEach((len,i)=>{
    if(len<=B.radius)return;
    const a=wing(m,i,t-1),b=wing(m,i,t),dir=angle(e,b);
    crush(s,a,b,B.width);
    for(const p of s.targetPlayers()){
      if(m.pushed.includes(p.id)||!s.lineOfSight(e,p,0)||segmentCircle(a,b,p,B.width+player)===undefined)continue;
      m.pushed.push(p.id);
      if(!m.hit.includes(p.id))strike(s,e,m,p,B.wingDamage,dir);
      else s.pushTank(e,p,offset({x:0,z:0},dir,1),'outrigger');
    }
  });
}

// With the warning locked the entire span is dangerous, not the path to it.
// A shield or well-timed dash still works. No second hit on the return trip.
function hitDeck(s:Simulation,e:Enemy,op:Operation,m:Charge){
  const i=m.bore.deck!,state=op.bridges??={damaged:0};
  state.damaged|=1<<i;
  signal(s,e,'bridge',decks[i]);
  for(const p of s.targetPlayers()){
    if(deckAt(p.x,p.z)!==i)continue;
    const hp=p.hp,x=p.x<river.x?-1:1;
    s.damageTank(p,BRIDGE.damage,e.id,e.kind); // vertical impact bypasses directional plates
    if(p.hp>=hp)continue;
    m.hit.push(p.id);e.attackHit=true;
    s.pushTank(e,p,{x,z:0},'bridge');
  }
}

// After the shove, clear stragglers (including protected tanks and late
// arrivals) before exposing the new water cutout to the next movement tick.
function collapse(s:Simulation,e:Enemy,op:Operation,i:number){
  const gap=gaps[i],moves:{p:Point;to:Point}[]=[];
  const evacuate=(p:Point,r:number)=>{
    if(Math.abs(p.x-gap.x)>=gap.w/2+r||Math.abs(p.z-gap.z)>=gap.d/2+r)return true;
    const side=p.x<gap.x?-1:1;
    for(const dir of [side,-side])for(let j=0;j<20;j++){
      const x=gap.x+dir*(gap.w/2+r+.12+j*.5);
      for(const z of [p.z,gap.z,gap.z-1.5,gap.z+1.5]){
        if(!s.walkable(x,z,r))continue;
        moves.push({p,to:{x,z}});return true;
      }
    }
    return false;
  };
  for(const p of s.lootParticipants())if(!evacuate(p,player))return;
  for(const q of [...s.enemies,...s.portals])if(q!==e&&!evacuate(q,radiusOf(q.kind,true,s.wave)))return;
  for(const p of s.pickups)if(!evacuate(p,.3))return;
  for(const {p,to} of moves)Object.assign(p,to);
  op.bridges!.broken=i;
  for(const q of s.enemies){q.path=[];q.pathTimer=0;}
  signal(s,e,'collapse',decks[i]);
}

export function advanceBorer(s:Simulation,e:Enemy,op:Operation,m:Charge){
  const t=op.tick,b=m.bore,motor=e.excavator!,B=boreSpec(b.variant);
  delete e.knockback;
  const p=s.targetPlayers().find(q=>q.id===m.target);
  if(t<m.lock&&p){
    // Preserve the last valid plan if a turning tank breaks line of sight.
    const next={...m,bore:{...b}};
    if(pose(s,e,p,op,next)&&(!motor.buried||distance(e,borePosition(next,t))<=.62))Object.assign(m,next);
    remember(e,p);
  }
  const previous=point(e);
  Object.assign(e,borePosition(m,t));
  if(b.mode==='ram'&&t<m.lock)crush(s,previous,e,B.radius);
  motor.buried=submerged(m,t);
  e.angle=e.bodyAngle=m.angle;
  e.state=t<m.fire?'windup':t<m.end?'execute':'recover';
  const bridge=b.mode==='bridge';
  if(bridge&&t===m.fire)hitDeck(s,e,op,m);
  if(bridge&&op.phase===2&&op.bridges?.broken===undefined&&t===m.fire+BRIDGE.collapse)
    collapse(s,e,op,b.deck!);
  if(!bridge&&tunnel(b.mode)&&t>m.start+B.dig&&t<=m.fire)crossTanks(s,e,m,previous,t);
  if(motor.buried){
    if(!bridge)crush(s,previous,e,B.radius*.72);
    if((t-m.start-B.dig)%18===0)signal(s,e,'rumble');
  }
  if(t===m.lock)signal(s,e,'lock',m.origin);
  if(t===m.fire){e.recoil=1;if(!tunnel(b.mode))signal(s,e,'surge');}
  if(!bridge&&t>=m.fire&&t<=m.end)impact(s,e,m,t);
  motor.vent=boreVent(m,t,motor.heat,e.attackHit);
  if(t===m.end&&b.variant===1)m.recover=t+boreOpen(m,op.phase,motor.heat,e.attackHit);
  e.stateTime=((t<m.fire?m.fire:t<m.end?m.end:m.recover)-t)/60;
  const turn=b.variant!==1&&b.mode==='ram'&&op.phase===2&&!m.repeat&&!m.wall&&motor.heat<3&&!op.pending;
  if(b.variant===1&&t===wingStart(m)&&m.wings.some(d=>d>B.radius))signal(s,e,'plough');
  if(t===m.end&&motor.vent==='engine')signal(s,e,'open');
  if((turn||b.mode==='ford')&&t>=m.end&&p){
    const diff=angle(e,p)-m.angle;
    e.angle=e.bodyAngle=m.angle+Math.atan2(Math.sin(diff),Math.cos(diff))*Math.min(1,(t-m.end)/B.turn);
  }
  if(t===m.recover-12)signal(s,e,'restart');
  if(t<m.recover)return;
  if(motor.vent==='engine')motor.heat=0;
  motor.vent='closed';
  delete op.melee;e.state='move';op.firstDone=true;
  if(turn){
    startBorer(s,e,op,1/60,true);
    if(op.melee)return;
  }
  op.next=t+(b.variant===1?20:8);
}
