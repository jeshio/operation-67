import { FIELDS } from './arenas';
import { sizes } from './boss-size';
import { CONFIG, type Obstacle } from './config';
import { advanceKnockback } from './knockback';
import { damageGate } from './living-world';
import { DISC, blade, firstPassEnd, millLength, millOpen, millRepeat, offset, passTicks, reach, returnAt,
  sawAngle, sawBase, sawSpec, steeringTicks, guiding, sweepTicks, swingAt, type Mill, type MillMove, type Sweep } from './melee-shape';
import { cutSupport } from './works';
import { partition, spans } from './works-shape';
import type { Operation } from './operation';
import type { Enemy, Point, Simulation, Tank } from './simulation';
import { obstacleHitTime, segmentCircle } from './tank-shape';

const hull=sizes.saw.radius,player=CONFIG.player.radius;
const secondStep=.4;
// Inside this range the industrial saw needs a close attack or a new angle.
const chainClearance=6.5;
const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
const direction=(a:Point,b:Point)=>Math.atan2(b.x-a.x,b.z-a.z);
function cue(s:Simulation,e:Enemy,weapon:string,p:Point=e){
  s.emit('scenery',p,undefined,'saw',{source:e.id,weapon});
}

// Preserve the locked outline until the next attack if a beam opens a gate.
// The live disc cannot jump through a newly opened gap on the impact tick.
function gates(walls:Obstacle[]){
  return Number(walls.some(o=>o.id===350))+2*Number(walls.some(o=>o.id===351));
}
function boundary(walls:Obstacle[],mill:Mill){
  const fixed=walls.filter(o=>o.kind==='cover');
  if(mill.home){
    const missing=mill.home.gates&~gates(walls);
    for(const i of [0,1])if(missing&(1<<i))fixed.push(partition(i));
  }
  return fixed;
}
function lane(variant:number,walls:Obstacle[],p:Point,angle:number,length:number,r:number){
  const field=FIELDS[sawSpec(variant).arena];
  const end=offset(p,angle,length);
  for(const w of field.sides){
    const projection=Math.sin(angle)*w.nx+Math.cos(angle)*w.nz;
    if(projection<0)length=Math.min(length,(p.x*w.nx+p.z*w.nz-w.offset-r)/-projection);
  }
  const span=dist(p,end);
  for(const o of field.water){
    const t=obstacleHitTime(p,end,o,r);
    if(t!==undefined)length=Math.min(length,t*span);
  }
  for(const o of walls){
    const t=obstacleHitTime(p,end,o,r);
    if(t!==undefined)length=Math.min(length,t*span);
  }
  return Math.max(0,length-.002);
}

function trace(walls:Obstacle[],m:Sweep,back=false){
  const path:number[]=[],{variant,mode}=m.mill;
  const range=mode==='chain'?lane(variant,walls,m.origin,m.angle,m.length,DISC.radius):0;
  const seat=hull+.25;
  for(let i=0;i<=DISC.sweep;i++){
    const u=i/DISC.sweep;
    if(mode==='chain')path.push(Math.min(seat,range)+(range-Math.min(seat,range))*u);
    else{
      const length=m.length-DISC.radius+(back ? .34*(1-u):0);
      path.push(lane(variant,walls,sawBase(m,u,back),sawAngle(m,u),length,DISC.radius));
    }
  }
  // Fold ahead of a corner instead of snapping the tip through it.
  for(let i=1;i<path.length;i++)path[i]=Math.min(path[i],path[i-1]+.37);
  for(let i=path.length-2;i>=0;i--)path[i]=Math.min(path[i],path[i+1]+.37);
  return path;
}

// Rebuild the same path from the validated snapshot on a host transfer.
export function validMillPath(obstacles:Obstacle[],m:Sweep,now:number,phase:number){
  const {variant,mode,travel,back,home}=m.mill;
  const walls=boundary(obstacles,m.mill);
  const run=mode==='intercept'||mode==='rush';
  const limit=run?sawSpec(variant).run:back?secondStep:0;
  if(travel>limit||run&&travel<2.5||travel&&travel>lane(variant,walls,m.origin,m.angle,limit,hull)+1e-6)return false;
  if(home){
    const steps=steerSteps(m,now);
    if((gates(obstacles)&~home.gates)!==0||dist(home,m.origin)>Math.min(steerLimit,steps*steerSpeed(m,phase))+1e-6)return false;
  }
  const matches=(path:number[],second=false)=>trace(walls,m,second).every((v,i)=>Math.abs(v-path[i])<1e-5);
  return matches(m.path)&&(!back||matches(back,true));
}

function plan(s:Simulation,e:Enemy,op:Operation,p:Tank,mode:MillMove,aim:Point,previous?:Sweep){
  const variant=op.variant,spec=sawSpec(variant);
  const start=previous?.start??op.tick,lock=start+spec.align,fire=lock+spec.warning[mode];
  const origin=previous?.origin??{x:e.x,z:e.z},angle=direction(origin,aim);
  const repeat=millRepeat(variant,mode,op.phase);
  const redline=previous?.mill.redline??(variant>1&&e.hp<=e.maxHp*.2);
  let side:1|-1=previous?.mill.side??(e.attack%2?-1:1);
  // Start the blade on the side the target is driving into. Keep that
  // choice through the wind-up so the arrows never swap during a pass.
  if(!previous&&variant===3&&(mode==='cut'||mode==='circle')&&e.targetId===p.id){
    const lateral=(p.x-e.target.x)*Math.cos(angle)-(p.z-e.target.z)*Math.sin(angle);
    if(Math.abs(lateral)>.025&&dist(e.target,p)<.35)side=lateral>0?-1:1;
  }
  const run=mode==='intercept'||mode==='rush';
  const travel=run?Math.min(spec.run,Math.max(6,(dist(origin,aim)-2.3)*1.62)):repeat&&mode==='cut'?secondStep:0;
  const mill:Mill={variant,mode,side,redline,travel:0};
  if(variant===3)mill.home={...origin,gates:gates(s.obstacles)};
  const walls=boundary(s.obstacles,mill);
  if(travel)mill.travel=lane(variant,walls,origin,angle,travel,hull);
  if(repeat&&mode==='cut')mill.back=[];
  const length=millLength(variant,mode,op.phase);
  const m:Sweep={kind:'saw',source:e.id,target:p.id,origin,angle,start,lock,fire,end:0,recover:0,
    length,repeat,hit:[],path:[],mill};
  m.path=trace(walls,m);
  if(mill.back)m.mill.back=trace(walls,m,true);
  m.end=repeat?returnAt(m)+sweepTicks(m):firstPassEnd(m);
  m.recover=m.end+millOpen(mill);
  return m;
}

function threatened(m:Sweep,p:Point){
  for(let i=0;i<=DISC.sweep;i++)if(dist(blade(m,i/DISC.sweep),p)<=DISC.radius+player)return true;
  return false;
}

// canDrive inflates a box by the tank radius on both axes. A tank resting
// against a rounded corner can be inside that box yet free to drive away.
// Check the same footprints as movement, including the first step out.
function walkOut(s:Simulation,p:Tank,q:Point,speed:number,checkCorners:boolean){
  if(!s.walkable(q.x,q.z,player))return false;
  if(s.canDrive(p,q,player))return true;
  if(!checkCorners)return false;
  const steps=Math.ceil(dist(p,q)/speed);
  for(let i=1;i<steps;i++){
    if(!s.walkable(p.x+(q.x-p.x)*i/steps,p.z+(q.z-p.z)*i/steps,player))return false;
  }
  return true;
}

// The tank can keep moving while the blade crosses the arc. Test its position
// at each sample. By the return pass it has reached the end of this short walk.
function exit(s:Simulation,m:Sweep,p:Tank){
  const speed=4.3/60,warning=m.fire-m.lock,duration=sweepTicks(m);
  const full=Math.min(3.5,(warning+duration)*speed);
  const industrial=m.mill.variant===3;
  const lengths=industrial?[full,2.5]:[full];
  for(const length of lengths)for(let i=0;i<16;i++){
    const angle=m.angle+i*Math.PI/8,q=offset(p,angle,length);
    if(!walkOut(s,p,q,speed,industrial))continue;
    if(dist(m.origin,p)>hull+player&&segmentCircle(p,q,m.origin,hull+player)!==undefined)continue;
    if(s.enemies.some(e=>e.id!==m.source&&segmentCircle(p,q,e,CONFIG.enemy[e.kind].radius+player)!==undefined))continue;
    if(segmentCircle(m.origin,offset(m.origin,m.angle,m.mill.travel),q,hull+player)!==undefined)continue;
    let clear=true;
    for(let j=0;j<=DISC.sweep;j++){
      const u=j/DISC.sweep;
      const pos=offset(p,angle,Math.min(length,(warning+duration*u)*speed));
      if(dist(blade(m,u),pos)<DISC.radius+player+.08||
        m.mill.travel&&dist(sawBase(m,u),pos)<hull+player||
        m.repeat&&dist(blade(m,u,true),q)<DISC.radius+player+.08){
        clear=false;break;
      }
    }
    if(clear)return true;
  }
  return false;
}

function lead(e:Enemy,p:Tank,op:Operation,mode:MillMove='intercept'){
  if(op.variant===1&&op.phase===1)return p;
  const delta=dist(p,e.target);
  if(p.id!==e.targetId||delta<.008||delta>.35)return p;
  const spec=sawSpec(op.variant);
  if(op.variant===2)mode='intercept';
  // A tether reaches a nearby driver before it reaches mid-pass.
  const seat=hull+.25;
  const fraction=mode==='chain'?Math.min(1,Math.max(0,(dist(e,p)-seat)/(spec.chain-seat))):.5;
  const ticks=op.variant===1?22:spec.warning[mode]+Math.floor(passTicks(op.variant,mode)*fraction);
  return offset(p,direction(e.target,p),Math.min(6,delta*ticks));
}
function track(e:Enemy,p:Tank){
  e.target={x:p.x,z:p.z};e.targetId=p.id;
}
function turn(e:Enemy,angle:number,ticks=6){
  const delta=angle-e.bodyAngle;
  e.angle=angle;
  e.bodyAngle+=Math.atan2(Math.sin(delta),Math.cos(delta))/Math.min(6,ticks);
  e.bodyAngle=Math.atan2(Math.sin(e.bodyAngle),Math.cos(e.bodyAngle));
}

function lure(op:Operation,p:Point){
  return spans.find((span,i)=>i<2&&op.works?.spans[i]===0&&dist(p,span)<1.6);
}
function select(s:Simulation,e:Enemy,op:Operation,p:Tank,steel?:Obstacle[]){
  const d=dist(e,p),aim=lead(e,p,op),across=aim!==p&&Math.abs(Math.sin(direction(e,aim)-direction(e,p)))>.23;
  const spec=sawSpec(op.variant),close=d<=reach(op.phase)+.4;
  const modes:MillMove[]=[];
  // Beside an intact support, close for a physical cut instead of spending
  // the tether from afar. The driver can lure the chassis under the beam.
  const bait=lure(op,p);
  const flank=bait&&Math.abs(e.z-bait.z)>2.2;
  const last=op.works?.lastSaw;
  const hidden=steel&&!s.lineOfSight(e,p,.04);
  const charged=last==='rush'||last==='intercept';
  const ring=!charged&&(e.attack%3===2||!close&&d<5.1||last==='cut');
  if(!bait&&!hidden&&last!=='circle'&&op.variant>1&&d<=6&&d>=3.15&&ring)modes.push('circle');
  if(close&&!flank&&(last!=='cut'||bait))modes.push('cut');
  const run=!bait&&d>4&&d<=spec.run+2&&(!!steel||e.attack%4!==3)&&dist(e,aim)<d+3;
  // After a charge use the chain against a retreat, intercept a sideways
  // escape or close the remaining distance on tracks for a short cut.
  if(run&&(!charged||across||hidden))modes.push(across?'intercept':'rush');
  // With a clear approach, run down the gap after throwing the chain.
  // Keep the tether available across a narrow opening in solid cover.
  const closeIn=steel&&(last==='chain'||hidden&&d>spec.run+2)&&canClose(s,e,p,steel);
  // At point-blank range a fast outbound disc can catch even a tank
  // walking from lock. Use the boom or tracks until the chain has room.
  if(!bait&&!closeIn&&d<=spec.chain+player&&d>(steel?chainClearance:3))modes.push('chain');
  let riskyRing:Sweep|undefined;
  for(const mode of modes){
    const moving=mode==='rush'||mode==='intercept';
    const target=mode==='chain'?lead(e,p,op,mode):moving?aim:p;
    const m=plan(s,e,op,p,mode,target);
    if(moving&&m.mill.travel<2.5)continue;
    if(mode==='chain'&&m.path[DISC.sweep]<3)continue;
    if(!threatened(m,p)&&!threatened(m,target))continue;
    if(!exit(s,m,p))continue;
    // Prefer a directed strike when a full turn would cut a support
    // behind the saw. Keep the ring if there is no other viable attack.
    if(mode==='circle'&&spans.some((span,i)=>i<2&&op.works?.spans[i]===0&&dist(p,span)>4&&threatened(m,span))){
      riskyRing=m;continue;
    }
    return m;
  }
  return riskyRing;
}

// Leave room for the tank at the far end. A target hugging a wall often
// cannot be reached by the centre of the much wider chassis.
function canClose(s:Simulation,e:Enemy,p:Tank,steel:Obstacle[]){
  const stop=offset(e,direction(e,p),Math.max(0,dist(e,p)-hull-player-.1));
  return s.canDrive(e,stop,hull,steel);
}

function clearTracks(s:Simulation,e:Enemy,end:Point){
  for(const o of s.obstacles)if(o.kind==='crate'&&obstacleHitTime(e,end,o,hull)!==undefined){
    damageGate(s,o,o.hp,false,'saw');cue(s,e,'brake',o);
  }
}

// Choose a reachable firing position instead of driving to a blocked tank cell.
// Keep the chosen route between replans, even when the nearest corner changes.
function route(s:Simulation,e:Enemy,p:Tank,op:Operation){
  const variant=op.variant,bait=lure(op,p);
  const direct=direction(p,e);
  const solid=s.obstacles.filter(o=>o.kind==='cover');
  const choices:Point[]=[];
  const flank=variant===3&&!bait&&dist(e,p)<=chainClearance;
  const ranges=bait?[2.6,3.15]:flank?[reach(op.phase)+.15,4.9,7.5]:[3.15,6.4,10];
  for(const radius of ranges)for(let i=0;i<16;i++){
    const q=offset(p,direct+i*Math.PI/8,radius);
    if(dist(e,q)<.55||!s.walkable(q.x,q.z,hull+.05,solid))continue;
    if(!s.lineOfSight(q,p,.04,undefined,solid))continue;
    if(lane(variant,solid,q,direction(q,p),radius,DISC.radius)<radius-1.17)continue;
    choices.push(q);
  }
  const cost=(q:Point)=>dist(q,e)+dist(q,p)+(bait?Math.abs(q.z-bait.z)*3:0);
  choices.sort((a,b)=>cost(a)-cost(b));
  // A long second-phase boom can pin a driver against the boundary. Choose
  // a firing position with a real escape lane before committing to a flank.
  for(const q of choices){
    if(!s.canDrive(e,q,hull,solid))continue;
    if(!flank||select(s,{...e,...q,target:p},op,p,solid))return [q];
  }
  for(const q of choices.slice(0,4)){
    const path=s.findPath(e,q,hull+.05,Infinity,solid);
    if(path.length&&s.canDrive(path[path.length-1],q,hull,solid))return [...path,q];
  }
  return s.findPath(e,p,hull+.05,Infinity,solid);
}

export function huntMill(s:Simulation,e:Enemy,op:Operation,dt:number){
  if(advanceKnockback(e,dt,hull,(x,z,r)=>s.walkable(x,z,r)))return;
  const targets=s.targetPlayers().sort((a,b)=>dist(a,e)-dist(b,e));
  const steel=op.variant===3?s.obstacles.filter(o=>o.kind==='cover'):undefined;
  const p=targets.find(t=>s.lineOfSight(e,t,.1,undefined,steel))??targets[0];
  if(!p)return;
  if(op.tick>=op.next){
    for(const t of targets){
      const m=select(s,e,op,t,steel);
      if(!m)continue;
      if(op.works)op.works.lastSaw=m.mill.mode;
      op.melee=m;e.attack++;e.attackHit=false;e.state='windup';e.stateTime=(m.fire-op.tick)/60;
      turn(e,m.angle);e.path=[];e.pathTimer=0;track(e,t);
      cue(s,e,'spin');return;
    }
    op.next=op.tick+(steel&&dist(e,p)<=chainClearance?1:7);
  }
  const d=dist(p,e),a=direction(e,p);
  const speed=sawSpec(op.variant).speed[op.variant>1&&e.hp<=e.maxHp*.2?2:op.phase-1]!;
  const switched=e.targetId!==p.id;
  track(e,p);
  if(steel&&!lure(op,p)&&(d>chainClearance||!e.path.length)){
    // Keep the gap wide enough for the next pass. If the tank is pinned
    // against cover, back off and give it a way out instead of idling.
    const last=op.works?.lastSaw;
    const room=last==='circle'?4.85:last==='cut'?4.3:reach(op.phase)-.25;
    const advance=d>chainClearance&&canClose(s,e,p,steel);
    if(advance||d<room){
      const end=offset(e,a,(advance?1:-1)*speed*dt);
      if(s.walkable(end.x,end.z,hull,steel)){
        e.path=[];e.pathTimer=0;turn(e,a);
        clearTracks(s,e,end);
        s.move(e,end.x-e.x,end.z-e.z,hull);
        return;
      }
    }
  }
  if(e.pathTimer<=0||switched||steel&&!e.path.length){
    e.path=route(s,e,p,op);
    e.pathTimer=steel?(d<=chainClearance ? .55 : .2):.65;
  }
  const next=e.path[0];
  turn(e,next&&d>3.6?direction(e,next):a);
  if(d<2.25||op.variant===2&&d<3.9&&e.attack%3===2){
    if(steel)clearTracks(s,e,offset(e,a,-speed*dt));
    s.move(e,-Math.sin(a)*speed*dt,-Math.cos(a)*speed*dt,hull);
  }else if(next){
    const path=e.path;
    // A normal navigation waypoint stops 30 cm short. At a narrow
    // opening those last centimetres decide whether the swing fits.
    const distance=dist(e,next);
    const end=distance<=speed*dt?next:offset(e,direction(e,next),speed*dt);
    clearTracks(s,e,end);
    if(steel&&path.length===1){
      s.move(e,end.x-e.x,end.z-e.z,hull);
      if(end===next)e.path=[];
    }else s.follow(e,path,speed,hull,dt);
  }
}

const steerLimit=2.4;
const steerSpeed=(m:Sweep,phase:number)=>(m.mill.redline?5.6:phase===2?5:4.5)/60;
function steerSteps(m:Sweep,now:number){
  const pass=(start:number)=>Math.max(0,Math.min(now-start,steeringTicks(m)));
  return pass(m.fire)+(m.repeat?pass(returnAt(m)):0);
}

// Keep the locked swing angle. Translate the chassis towards the driver's new
// course for the first part of each pass, then commit to the finish.
function steerCut(s:Simulation,e:Enemy,m:Sweep,op:Operation,u:number,back:boolean){
  const {home,travel}=m.mill;
  if(!home||!guiding(m,op.tick-1))return;
  const p=s.targetPlayers().find(t=>t.id===m.target);
  if(!p)return;
  const walls=boundary(s.obstacles,m.mill);
  if(!s.lineOfSight(e,p,.04,undefined,walls))return;
  const delta=dist(e.target,p);
  // Follow the predicted crossing, not the position the driver has just
  // left. Lateral corrections take priority over reeling in a long chain.
  const remaining=(back?u:1-u)*sweepTicks(m);
  const ahead=Math.min(14,remaining);
  const aim=e.targetId===p.id&&delta<.35?offset(p,direction(e.target,p),delta*ahead):p;
  const x=Math.sin(m.angle),z=Math.cos(m.angle);
  const across=(aim.x-e.x)*z-(aim.z-e.z)*x;
  // Keep the target on the cutting edge as the phase-two boom extends.
  const gap=m.mill.mode==='chain'?hull+player:m.length-DISC.radius-.35;
  const forward=travel>1?0:Math.min(m.mill.mode==='chain'?1:Infinity,Math.max(0,(aim.x-e.x)*x+(aim.z-e.z)*z-gap));
  const d=Math.hypot(across,forward);
  if(d<.01)return;
  const step=Math.min(1,steerSpeed(m,op.phase)/d);
  const origin={x:m.origin.x+(forward*x+across*z)*step,z:m.origin.z+(forward*z-across*x)*step};
  if(dist(home,origin)>steerLimit||!s.walkable(origin.x,origin.z,hull+.001,walls))return;
  if(travel&&lane(3,walls,origin,m.angle,travel+.01,hull)<travel-1e-6)return;
  const next={...m,origin,mill:{...m.mill}};
  if(!s.canDrive(e,sawBase(next,u,back),hull,walls))return;
  next.path=trace(walls,next);
  if(next.mill.back)next.mill.back=trace(walls,next,true);
  // A small course correction must not teleport the disc round a corner.
  if(dist(blade(next,u,back),blade(m,u,back))>.18)return;
  Object.assign(m,next);
}

function impact(s:Simulation,e:Enemy,m:Sweep,op:Operation){
  const now=op.tick;
  const back=m.repeat&&now>returnAt(m);
  if(now<=m.fire||now>firstPassEnd(m)&&!back)return;
  const u=swingAt(m,now),prev=swingAt(m,now-1);
  const a=blade(m,prev,back);
  if(m.mill.home)steerCut(s,e,m,op,u,back);
  const b=blade(m,u,back);
  const base=sawBase(m,u,back);
  const mill=m.mill,moving=dist(e,base)>1e-8;
  if(mill.home)cutSupport(s,a,b);
  for(const o of s.obstacles)if(o.kind==='crate'&&(
    obstacleHitTime(a,b,o,DISC.radius)!==undefined||
    moving&&obstacleHitTime(e,base,o,hull)!==undefined)){
    damageGate(s,o,o.hp,false,'saw');
  }
  e.x=base.x;e.z=base.z;
  if(mill.mode!=='chain'&&b.distance<m.length-DISC.radius-.1&&now%9===0)cue(s,e,'metal',b);
  for(const p of s.targetPlayers()){
    if(!m.hit.includes(p.id)&&segmentCircle(a,b,p,DISC.radius+player)!==undefined&&s.lineOfSight(b,p,0)&&s.lineOfSight(base,p,0)){
      m.hit.push(p.id);
      const damage=sawSpec(mill.variant).damage[back&&mill.mode==='cut'?'reverse':mill.mode];
      s.damageTank(p,damage,e.id,e.kind,{x:b.x-p.x,z:b.z-p.z});
      cue(s,e,'metal',b);
    }
    if(moving&&dist(e,p)<hull+player){
      const away=offset({x:0,z:0},direction(e,p),hull+player-dist(e,p)+.01);
      s.move(p,away.x,away.z,player);
    }
  }
}

export function advanceMill(s:Simulation,e:Enemy,op:Operation,m:Sweep){
  delete e.knockback;
  const now=op.tick;
  if(now<m.lock){
    const p=s.targetPlayers().find(t=>m.target===t.id);
    if(p){
      const mode=m.mill.mode;
      const aim=mode==='circle'||mode==='cut'?p:lead(e,p,op,mode);
      const next=plan(s,e,op,p,mode,aim,m);
      if((mode!=='chain'||next.path[DISC.sweep]>=3)
        &&(mode!=='rush'&&mode!=='intercept'||next.mill.travel>=2.5)&&exit(s,next,p))Object.assign(m,next);
      track(e,p);
    }
  }
  if(now<m.lock)turn(e,m.angle,m.lock-now);
  else e.angle=e.bodyAngle=m.angle;
  e.state=now<m.fire?'windup':now<m.end?'execute':'recover';
  e.stateTime=((now<m.fire?m.fire:now<m.end?m.end:m.recover)-now)/60;
  if(now===m.lock)cue(s,e,'lock');
  if(now===m.fire){
    e.recoil=1;
    cue(s,e,m.mill.mode==='chain'?'chain':m.mill.travel&&!m.repeat?'surge':'cut');
  }
  if(m.repeat&&now===returnAt(m)){
    m.hit=[];cue(s,e,m.mill.mode==='chain'?'reel':'cut',blade(m,1));
  }
  if(now<=m.end)impact(s,e,m,op);
  if(m.mill.home&&now>=m.lock&&now<m.end){
    const p=s.targetPlayers().find(t=>m.target===t.id);
    if(p)track(e,p);
  }
  if(now===m.end)cue(s,e,'open');
  if(now===m.recover-12)cue(s,e,'restart');
  if(now<m.recover)return;
  delete op.melee;e.state='move';op.firstDone=true;
  // Use the pause to close after a throw or make room for a full turn.
  if(op.variant===3){
    op.next=now+(m.mill.mode==='chain'||m.mill.mode==='circle'?15:m.mill.redline?1:op.phase===2?4:8);
    return;
  }
  const reposition=m.mill.mode==='chain'?40:e.attack%3===2?15:0;
  const rest=op.variant===1?(op.phase===2?21:33):m.mill.redline?1:op.phase===2?7:16;
  op.next=now+Math.max(reposition,rest);
}
