import type { Simulation, Enemy, Point, Tank } from './simulation';
import type { Operation } from './operation';
import { CONFIG } from './config';
import { tankStats } from './modules';
import { FORTRESS_SLOW_PERCENT } from './roles';
import { ASSAULT, overheatLeft } from './assault';
import type { CoopSimulation } from './coop';
import { onField, launchField } from './arenas';
import { plinthId, TABLE } from './launch-table';
import { breakLightCover } from './living-world';
import { segmentCircle } from './tank-shape';
import { hullRepair, mount, localAngle, sector, SERVICE, SIEGE, type Siege } from './siege-shape';
import { WALK, at, bearing, centerAt, loaded, cylinder, beamClock, moveDuration, lane, waveRadius,
  arcClock, beamBank, beamOff, beamDamage, freshGrid, generators, GRID, lostLegs, overheat, plateAt, venting,
  repairActive, repairPoint, stepDamage, strideLength, transformers, type Grid,
  pulseRadius, safeGap, chassisHeight, footPose, salvoTick, shotPose, type Walker, type Maneuver } from './walker-shape';

const dist=(p:Point,q:Point)=>Math.hypot(q.x-p.x,q.z-p.z);
const pos=({x,z}:Point)=>({x,z});
const sound=(s:Simulation,p:Point,weapon:string)=>s.emit('scenery',p,undefined,'citadel',{weapon:'siege-'+weapon});
function order(e:Enemy,move:Maneuver,since:number,cycle=0,grid:Grid=freshGrid()):Walker{
  return {move,since,cycle,grid,spacing:16,origin:pos(e),goal:pos(e),stamp:pos(e),leg:0,angle:0,target:0,hit:[],gaps:[],stress:0};
}
export function engage(op:Operation,e:Enemy,phase:2|3){
  const v=op.siege!,previous=v.walk;
  op.phase=phase;
  v.kits=phase===2?SERVICE.kits:0;
  v.walk=order(e,phase===2?'rise':'shed',Math.max(op.tick,SIEGE.entry),0,previous?.grid);
  if(previous&&(previous.move==='fault'||previous.move==='stride')){
    // Keep the actual knee heights through an interrupt, including on a new host.
    v.walk.landing={height:chassisHeight(previous,op.tick),feet:v.units.map((_,i)=>footPose(previous,op.tick,i))};
  }
  if(phase===3){
    for(const u of v.units){u.recharge=0;u.shield=0;}
    for(const r of v.walk.grid.coils)r.until=0;
    if(previous?.move==='fault')v.walk.grid.legs[previous.leg] ||= op.tick;
  }
}
export function damageFloor(op:Operation){
  return op.phase===1?SIEGE.stop:op.phase===2?WALK.critical:0;
}
export function walkerImpact(s:Simulation,v:Siege,t:number,p:Point,damage:number){
  const w=v.walk!;
  if(w.move==='rise'||w.move==='shed')return 0;
  if(w.move==='fault'){
    if(repairActive(w,t)&&dist(repairPoint(w),p)<=GRID.droneRadius+.18){
      w.repair=Math.max(0,w.repair!-damage*SIEGE.gun/v.hp);
      if(!w.repair){
        w.grid.legs[w.leg]=t;
        sound(s,p,'sever');
      }else s.emit('hit',p,undefined,'enemy',{weapon:'siege-drone'});
      return 0;
    }
    return damage*2;
  }
  if(overheat(w,t)||venting(v))return damage*1.5;
  if(loaded(w,t)&&dist(cylinder(w),p)<=WALK.ram+.4){
    w.stress=Math.min(1,w.stress+damage/(WALK.load*v.hp/SIEGE.gun));
    v.driveHit=t;
    if(w.stress>=1){
      w.broken=t-w.since;
      w.since=t;w.move='fault';w.repair=GRID.drone;
      sound(s,p,'collapse');
    }else sound(s,p,'jam');
    return damage;
  }
  return undefined;
}
function lead(op:Operation,p:Tank,eta:number){
  const q=op.siege!.tracks.find(q=>q.id===p.id);
  if(!q||op.base!.down&1)return pos(p);
  const x=p.x+q.vx*eta,z=p.z+q.vz*eta;
  return onField(launchField,x,z,.7)?{x,z}:pos(p);
}
// Only freight can be crushed. Test the whole route of the skirt against
// concrete, reserving enough space to pass a heavy tank on the field edge.
function planStep(s:Simulation,w:Walker,target:Point){
  const r=dist(w.origin,target),a=bearing(w.origin,target);
  const crew=s.targetPlayers();
  const walls=s.obstacles.filter(o=>o.id<plinthId&&o.kind==='cover');
  const sign=w.cycle%4===1?1:-1;
  const stride=strideLength(w);
  route: for(const d of [stride,stride*.59])for(const turn of [0,1,-1,2,-2,3,-3,4,-4,5,-5,6]){
    const q=at(w.origin,a+sign*turn*Math.PI/6,d);
    if(!onField(launchField,q.x,q.z,16)||!s.canDrive(w.origin,q,TABLE.radius+.38,walls))continue;
    if(crew.some(p=>segmentCircle(w.origin,q,p,Math.min(dist(w.origin,p)-.001,TABLE.radius+.72))!==undefined))continue;
    w.goal=q;break route;
  }
  // A foot can reach around a bunker even if the hull has to sidestep.
  for(const turn of [0,1,-1,2,-2,3,-3,4,-4,5,-5,6]){
    const angle=localAngle(a+sign*turn*.26);
    const q=at(w.origin,angle,Math.max(13,Math.min(21.5,r)));
    if(!s.walkable(q.x,q.z,2.15,walls))continue;
    w.angle=angle;w.stamp=q;break;
  }
  if(!dist(w.stamp,w.origin)){
    w.angle=a;w.stamp=at(w.origin,a,13);
  }
  w.leg=sector(w.angle-SIEGE.side/2);
  if(w.grid.legs[w.leg]){
    // A crippled flank cannot reach across the hull. Use the roof silos
    // instead of playing another stomp with a destroyed leg.
    w.goal=pos(w.origin);w.stamp=pos(w.origin);w.move='reserve';
  }
}
function translate(s:Simulation,e:Enemy,w:Walker,t:number,crew:Tank[]){
  if(w.halt||t-w.since<=WALK.stomp||t-w.since>WALK.stomp+66)return;
  const next=centerAt(w,t);
  // Don't pin a driver in a closing pocket. Keep the current stomp and
  // gun cycle, and pick another route on the next step.
  if(crew.some(p=>dist(p,next)<TABLE.radius+CONFIG.player.radius&&dist(p,next)<dist(p,e))){
    w.halt=t-1;return;
  }
  Object.assign(e,next);
  for(const o of s.obstacles)if(o.id>=plinthId)Object.assign(o,next);
  breakLightCover(s,next,TABLE.radius);
  for(const q of s.enemies)if(q!==e&&dist(q,e)<11.3){
    for(const turn of [0,1,-1,2,-2,3,-3,4,-4,5,-5,6,-6]){
      const p=at(e,bearing(e,q)+.13*turn,11.4);
      if(s.walkable(p.x,p.z,.66)){Object.assign(q,p);break;}
    }
  }
}
// Budget for a normal drive after a short reaction, even on the inner rim.
// Prefer a straight chord, then a tangent or a detour around the plinth.
export function escape(s:Simulation,p:Tank,origin:Point,sign:number,last:number[]=[],cycle=0){
  const a=bearing(origin,p),r=dist(origin,p),radius=CONFIG.player.radius;
  const guard=p.role==='guardian'&&((s as CoopSimulation).members?.get(p.id)?.powerTime??0)>0;
  const speed=tankStats(p,true).speed*(guard?1-FORTRESS_SLOW_PERCENT/100:1)*
    (overheatLeft(p,s.elapsed)>0?ASSAULT.hotSpeed:1);
  const reach=Math.min(9,speed*(WALK.pulse/60-.28));
  const preferred=reach-Math.min(Math.max(0,reach-6),[0,.85,.28,1.21][Math.floor(cycle/2)%4]);
  // A stationary circle can sit in the bevel of a box, where the
  // conservative line test would reject every possible departure.
  const bevel=!s.canDrive(p,p,radius);
  function clear(q:Point){
    if(!s.walkable(q.x,q.z,radius))return false;
    if(!bevel)return s.canDrive(p,q,radius);
    const steps=Math.ceil(dist(p,q)/.1);
    for(let i=1;i<steps;i++)if(!s.walkable(p.x+(q.x-p.x)*i/steps,p.z+(q.z-p.z)*i/steps,radius))return false;
    return true;
  }
  let best=pos(p),score=-Infinity;
  for(const d of [preferred,reach,reach*.86,reach*.7,reach*.52,3.1]){
    for(const side of [sign,-sign])for(const bend of [0,.33,-.33,.64,-.64,1,-1]){
      const q=bend?at(p,a+side*(Math.PI/2+bend),d):at(origin,a+side*2*Math.asin(Math.min(1,d/(2*r))),r);
      const angle=bearing(origin,q),offset=Math.abs(r*Math.sin(angle-a));
      // Do not keep sending a driver back into the lane they just left.
      const repeat=last.some(old=>Math.abs(localAngle(old-angle))*r<WALK.gap*1.6);
      const value=Math.min(offset,preferred)-(repeat?2.7:0)-(side===sign?0:.4)-(bend ? .48 : 0)-Math.abs(d-preferred)*.52;
      if(value<=score||offset<=WALK.gap||!clear(q))continue;
      best=q;score=value;
    }
  }
  return best;
}
function choose(s:Simulation,e:Enemy,op:Operation,crew:Tank[]){
  const v=op.siege!,previous=v.walk!,cycle=previous.cycle,critical=op.phase===3,grid=previous.grid;
  if(previous.move==='fault'){
    // Even an intercepted drone spends its kit. Later welds can still
    // recover the strut, but never replenish the hull indefinitely.
    if(previous.repair){
      const amount=v.kits?hullRepair(e,true):0;
      e.hp+=amount;
      s.emit('scenery',repairPoint(previous),undefined,'citadel',{weapon:'siege-repaired',amount,target:e.id});
    }
    if(v.kits)v.kits--;
  }
  const pattern:Maneuver[]=critical?['out','barrage','back','barrage']:['stride','low','stride','high'];
  const w=order(e,pattern[cycle%4],op.tick,cycle+1,grid);
  if(w.move==='barrage'){
    w.spacing=16-Math.min(3,v.units.filter(u=>!u.hp).length);
    w.lastGaps=previous.gaps.slice(0,previous.entryRadii!.length);
  }
  const first=(cycle+Math.floor(cycle/4))%crew.length;
  const pilots=crew.slice(first).concat(crew.slice(0,first));
  // A pilot on the marked pad can deliberately take the next lock for
  // the team. The telegraph is fixed from that moment onward.
  const bait=w.move==='stride'&&pilots.find(p=>generators.some((g,i)=>
    !grid.cuts[i]&&dist(g,p)<=GRID.plate&&dist(e,g)>=12&&dist(e,g)<=23));
  const target=bait||pilots[0];
  w.target=target.id;
  const q=bait?generators.find((g,i)=>!grid.cuts[i]&&dist(g,bait)<=GRID.plate)!:
    lead(op,target,w.move==='stride' ? .79 : .52);
  w.angle=bearing(e,q);
  if(w.move==='stride')planStep(s,w,q);
  if(w.move==='low'||w.move==='high'){
    // A charged coil attracts the next pass only if the beam can reach it.
    // The actual intersection is tested again during the live attack.
    const live=transformers.map((p,i)=>({p,until:grid.coils[i].until}))
      .filter(r=>r.until>op.tick).sort((a,b)=>b.until-a.until);
    for(const {p} of live){
      const a=bearing(e,p),ray=lane(e,a,w.move==='low'?s.obstacles:undefined);
      if(segmentCircle(ray.start,ray.end,p,1.32)===undefined)continue;
      w.angle=a;
      break;
    }
  }
  if(w.move==='out'||w.move==='back'){
    const side=(cycle%4===0?1:-1)*(cycle%8<4?1:-1);
    const entries=crew.map(p=>escape(s,p,e,side,previous.lastGaps,cycle));
    w.gaps=entries.map(q=>bearing(e,q));
    w.entryRadii=entries.map(q=>dist(e,q));
    for(const [i,cut] of grid.cuts.entries())if(cut){
      const a=bearing(e,generators[i]);
      if(w.gaps.every(b=>Math.abs(localAngle(b-a))>.01))w.gaps.push(a);
    }
  }
  v.walk=w;
  sound(s,e,w.move);
}
function damage(s:Simulation,e:Enemy,p:Tank,w:Walker,n:number,origin:Point){
  if(w.hit.includes(p.id))return;
  w.hit.push(p.id);
  s.damageTank(p,n,e.id,'citadel',{x:origin.x-p.x,z:origin.z-p.z});
}
function stomp(s:Simulation,e:Enemy,w:Walker,t:number,crew:Tank[]){
  translate(s,e,w,t,crew);
  const age=t-w.since,dt=age-WALK.stomp;
  if(dt<0||dt>WALK.shock)return;
  if(!dt){
    breakLightCover(s,w.stamp,WALK.radius+.5);sound(s,w.stamp,'stamp');
    const i=plateAt(w);
    if(i>=0){
      w.grid.cuts[i]=w.grid.legs[w.leg]=t;
      const panel=s.expedition!.operation!.siege!.units[i];
      panel.shield=panel.recharge=0;
      w.halt=t;sound(s,generators[i],'short');
    }
  }
  for(const p of crew){
    const d=dist(p,w.stamp);
    if(w.hit.includes(p.id)||d>waveRadius(age)+.4||dt&&d<waveRadius(age)-.6)continue;
    const crush=d<WALK.radius,dir=d<.1?e:w.stamp;
    const hp=p.hp;
    damage(s,e,p,w,stepDamage(w,crush),w.stamp);
    if(p.hp>0&&p.hp<hp)s.pushTank(e,p,{x:p.x-dir.x,z:p.z-dir.z},'citadel',{speed:crush?15:10,duration:.21});
  }
}
function floorGrid(s:Simulation,e:Enemy,w:Walker,t:number,crew:Tank[]){
  for(const [i,r] of w.grid.coils.entries()){
    if(r.trip)continue;
    if(crew.some(p=>dist(p,transformers[i])<=GRID.coil)){
      if(!r.until)sound(s,transformers[i],'prime');
      r.until=t+GRID.charge;
    }else if(r.until<=t)r.until=0;
  }
  for(const [i,cut] of w.grid.cuts.entries())if(cut){
    const p=generators[i],clock=arcClock(cut,t);
    if(clock===-GRID.warning)sound(s,p,'charge');
    if(clock!==0)continue;
    sound(s,p,'arc');
    for(const q of crew)if(dist(q,p)<=GRID.arc)s.damageTank(q,17,e.id,'citadel',{x:p.x-q.x,z:p.z-q.z});
  }
}
function lasers(s:Simulation,e:Enemy,w:Walker,t:number,crew:Tank[]){
  const b=beamClock(w,t);
  if(!b.live||overheat(w,t))return;
  if(b.age===b.fire){w.hit=[];sound(s,e,b.low?'beam':'flash');}
  for(let i=0;i<b.count;i++){
    if(beamOff(w,i))continue;
    const ray=lane(e,b.yaw+i*2*Math.PI/b.count,b.low?s.obstacles:undefined);
    const coil=w.grid.coils.findIndex((r,j)=>r.until>t&&segmentCircle(ray.start,ray.end,transformers[j],1.32)!==undefined);
    if(coil>=0){
      w.grid.coils[coil]={until:0,trip:t,bank:beamBank(w,i)};
      sound(s,transformers[coil],'reflect');
      continue;
    }
    for(const p of crew){
      if(segmentCircle(ray.start,ray.end,p,.91)!==undefined)damage(s,e,p,w,beamDamage(w),e);
    }
  }
}
function pulse(s:Simulation,e:Enemy,w:Walker,t:number,crew:Tank[]){
  const dt=t-w.since-WALK.pulse;
  if(dt<0||dt>WALK.sweep)return;
  if(!dt)sound(s,e,w.move==='out'?'pulse':'inward');
  if(dt===WALK.sweep&&w.move==='back')sound(s,e,'absorb');
  const r=pulseRadius(w,t),sign=w.move==='out'?1:-1;
  for(const p of crew){
    if(w.hit.includes(p.id)||Math.abs(dist(p,e)-r)>.98||safeGap(w,p))continue;
    const hp=p.hp;
    damage(s,e,p,w,34,e);
    if(p.hp>0&&p.hp<hp)s.pushTank(e,p,{x:(p.x-e.x)*sign,z:(p.z-e.z)*sign},'citadel',{speed:10,duration:.18});
  }
}
function batteries(s:Simulation,e:Enemy,op:Operation,w:Walker,crew:Tank[]){
  const v=op.siege!,t=op.tick,age=t-w.since;
  const salvo=w.move==='barrage',fire=salvoTick(w);
  const shot=age-fire;
  const active=salvo||w.move==='stride'||w.move==='reserve';
  const turn=lostLegs(w)>=2 ? .052 : .084;
  let fired=false;
  for(const [i,u] of v.units.entries()){
    if(!u.hp)continue;
    const axis=i*SIEGE.side;
    const p=crew.find(p=>p.id===w.target&&sector(bearing(e,p))===i)??crew.find(p=>sector(bearing(e,p))===i);
    if(!active||age<fire-28){
      const m=mount(i),pivot={x:e.x+m.x,z:e.z+m.z};
      const q=p&&lead(op,p,.47+Math.max(0,dist(p,pivot)-6)/SIEGE.shellSpeed);
      const aim=q?bearing(pivot,q):axis;
      u.aim+=Math.min(turn,Math.max(-turn,localAngle(aim-u.aim)));
    }
    if(!active||shot<0||shot>(salvo?2*w.spacing:0)||shot%w.spacing)continue;
    const {tip,angle}=shotPose(w,i,u.aim,shot/w.spacing);
    s.shoot({...e,x:tip.x,z:tip.z},'enemy',13,false,'citadel-shell',angle,undefined,tip);
    u.fired=t;u.barrel=tip.barrel;fired=true;
  }
  if(fired)sound(s,e,'fire');
  if((salvo||w.move==='reserve')&&age===26){
    // The roof silos survive even a complete loss of the side turrets.
    for(const p of crew){
      const from=at(e,bearing(e,p),5.96);
      s.launchArtillery(e.id,{...from,y:8},lead(op,p,.69),
        {style:'rocket',radius:2.36,duration:1.18,damage:25,linger:.12});
    }
    sound(s,e,'rockets');
  }
}
export function advanceWalker(s:Simulation,e:Enemy,op:Operation,crew:Tank[]){
  const v=op.siege!,t=op.tick;
  let w=v.walk!;
  if(t<w.since)return;
  if(op.phase===2)floorGrid(s,e,w,t,crew);
  if(t-w.since>=moveDuration(w)){
    choose(s,e,op,crew);
    w=v.walk!;
  }
  const age=t-w.since;
  if(w.move==='rise'&&[12,24,36,48].includes(age))sound(s,at(e,((age-12)/12+.5)*SIEGE.side,10),'clamp');
  if(w.move==='shed'&&age===8)sound(s,e,'shed');
  if(w.move==='fault'&&age===GRID.deploy)sound(s,repairPoint(w),'weld');
  const warning=overheat(w,t)?0:w.move==='stride'?WALK.stomp:w.move==='barrage'||w.move==='reserve'?salvoTick(w):
    w.move==='low'||w.move==='high'?beamClock(w,t).fire:w.gaps.length?WALK.pulse:0;
  e.state=age<warning?'windup':warning?'execute':'move';
  e.stateTime=Math.max(0,warning-age)/60;
  if(w.move==='stride')stomp(s,e,w,t,crew);
  else if(w.move==='low'||w.move==='high'||w.move==='barrage')lasers(s,e,w,t,crew);
  else if(w.move==='back'||w.move==='out')pulse(s,e,w,t,crew);
  if(w.move!=='fault')batteries(s,e,op,w,crew);
}
