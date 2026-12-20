import type { Simulation, Enemy, Point, Tank } from './simulation';
import type { Operation } from './operation';
import { CONFIG } from './config';
import { onField, launchField } from './arenas';
import { plinthId, TABLE } from './launch-table';
import { breakLightCover } from './living-world';
import { segmentCircle } from './tank-shape';
import { mount, localAngle, sector, SIEGE, type Siege } from './siege-shape';
import { WALK, at, bearing, centerAt, loaded, cylinder, beamClock, duration, lane, waveRadius,
  pulseRadius, safeGap, chassisHeight, footPose, salvoTick, shotPose, type Walker, type Maneuver } from './walker-shape';

const dist=(p:Point,q:Point)=>Math.hypot(q.x-p.x,q.z-p.z);
const pos=({x,z}:Point)=>({x,z});
const sound=(s:Simulation,p:Point,weapon:string)=>s.emit('scenery',p,undefined,'citadel',{weapon:'siege-'+weapon});
function order(e:Enemy,move:Maneuver,since:number,cycle=0):Walker{
  return {move,since,cycle,origin:pos(e),goal:pos(e),stamp:pos(e),leg:0,angle:0,target:0,hit:[],gaps:[],stress:0};
}
export function engage(op:Operation,e:Enemy,phase:2|3){
  const v=op.siege!,previous=v.walk;
  op.phase=phase;
  v.walk=order(e,phase===2?'rise':'shed',Math.max(op.tick,SIEGE.entry));
  if(previous&&(previous.move==='fault'||previous.move==='stride')){
    // Keep the actual knee heights through an interrupt, including on a new host.
    v.walk.landing={height:chassisHeight(previous,op.tick),feet:v.units.map((_,i)=>footPose(previous,op.tick,i))};
  }
  if(phase===3)for(const u of v.units){u.recharge=0;u.shield=0;}
}
export function damageFloor(op:Operation){
  return op.phase===1?SIEGE.stop:op.phase===2?WALK.critical:0;
}
export function walkerImpact(s:Simulation,v:Siege,t:number,p:Point,damage:number){
  const w=v.walk!;
  if(w.move==='rise'||w.move==='shed')return 0;
  if(w.move==='fault')return damage*2;
  if(loaded(w,t)&&dist(cylinder(w),p)<=WALK.ram+.4){
    w.stress=Math.min(1,w.stress+damage/(WALK.load*v.hp/SIEGE.gun));
    v.driveHit=t;
    if(w.stress>=1){
      w.broken=t-w.since;
      w.since=t;w.move='fault';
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
  route: for(const d of [WALK.travel,2.45])for(const turn of [0,1,-1,2,-2,3,-3,4,-4,5,-5,6]){
    const q=at(w.origin,a+sign*turn*Math.PI/6,d);
    if(!onField(launchField,q.x,q.z,16)||!s.canDrive(w.origin,q,TABLE.radius+.38,walls))continue;
    if(crew.some(p=>segmentCircle(w.origin,q,p,Math.min(dist(w.origin,p)-.001,TABLE.radius+.72))!==undefined))continue;
    w.goal=q;break route;
  }
  // A foot can reach around a bunker even if the hull has to sidestep.
  for(const turn of [0,1,-1,2,-2,3,-3,4,-4,5,-5,6]){
    const angle=localAngle(a+sign*turn*.26);
    const q=at(w.origin,angle,Math.max(13,Math.min(19.8,r)));
    if(!s.walkable(q.x,q.z,2.15,walls))continue;
    w.angle=angle;w.stamp=q;break;
  }
  if(!dist(w.stamp,w.origin)){
    w.angle=a;w.stamp=at(w.origin,a,13);
  }
  w.leg=sector(w.angle-SIEGE.side/2);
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
// Prefer a reachable tangent on the driver's side of the obstruction.
// Near a corner the free heading may point back towards the keep.
export function escape(s:Simulation,p:Point,origin:Point,sign:number){
  const a=bearing(origin,p);
  for(const d of [4.65,3.7,3.05])for(const side of [sign,-sign])for(const bend of [0,.36,-.36,.66,-.66]){
    const q=at(p,a+side*(Math.PI/2+bend),d);
    if(s.walkable(q.x,q.z,.68)&&s.canDrive(p,q,.64))return bearing(origin,q);
  }
  return a;
}
function choose(s:Simulation,e:Enemy,op:Operation,crew:Tank[]){
  const v=op.siege!,cycle=v.walk!.cycle,critical=op.phase===3;
  const pattern:Maneuver[]=critical?['out','barrage','back','barrage']:['stride','low','stride','high'];
  const w=order(e,pattern[cycle%4],op.tick,cycle+1);
  const target=crew[(cycle+Math.floor(cycle/4))%crew.length];
  w.target=target.id;
  const q=lead(op,target,w.move==='stride'?.79:.52);
  w.angle=bearing(e,q);
  if(w.move==='stride')planStep(s,w,q);
  if(w.move==='out'||w.move==='back'){
    const side=(cycle%4===0?1:-1)*(cycle%8<4?1:-1);
    w.gaps=crew.map(p=>escape(s,p,e,side));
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
  if(!dt){breakLightCover(s,w.stamp,WALK.radius+.5);sound(s,w.stamp,'stamp');}
  for(const p of crew){
    const d=dist(p,w.stamp);
    if(w.hit.includes(p.id)||d>waveRadius(age)+.4||dt&&d<waveRadius(age)-.6)continue;
    const crush=d<WALK.radius,dir=d<.1?e:w.stamp;
    const hp=p.hp;
    damage(s,e,p,w,crush?52:22,w.stamp);
    if(p.hp>0&&p.hp<hp)s.pushTank(e,p,{x:p.x-dir.x,z:p.z-dir.z},'citadel',{speed:crush?15:10,duration:.21});
  }
}
function lasers(s:Simulation,e:Enemy,w:Walker,t:number,crew:Tank[]){
  const b=beamClock(w,t);
  if(!b.live)return;
  if(b.age===b.fire){w.hit=[];sound(s,e,b.low?'beam':'flash');}
  const count=b.low?4:8;
  for(let i=0;i<count;i++){
    const ray=lane(e,b.yaw+i*2*Math.PI/count,b.low?s.obstacles:undefined);
    for(const p of crew){
      if(segmentCircle(ray.start,ray.end,p,.91)!==undefined)damage(s,e,p,w,b.low?28:20,e);
    }
  }
}
function pulse(s:Simulation,e:Enemy,w:Walker,t:number,crew:Tank[]){
  const dt=t-w.since-WALK.pulse;
  if(dt<0||dt>WALK.sweep)return;
  if(!dt)sound(s,e,'pulse');
  for(const p of crew)if(Math.abs(dist(p,e)-pulseRadius(w,t))<=.98&&!safeGap(w,p))damage(s,e,p,w,34,e);
}
function batteries(s:Simulation,e:Enemy,op:Operation,w:Walker,crew:Tank[]){
  const v=op.siege!,t=op.tick,age=t-w.since;
  const salvo=w.move==='barrage',fire=salvoTick(w);
  const shot=age-fire;
  const active=salvo||w.move==='stride';
  let fired=false;
  for(const [i,u] of v.units.entries()){
    if(!u.hp)continue;
    const axis=i*SIEGE.side;
    const p=crew.find(p=>p.id===w.target&&sector(bearing(e,p))===i)??crew.find(p=>sector(bearing(e,p))===i);
    if(!active||age<fire-28){
      const m=mount(i),pivot={x:e.x+m.x,z:e.z+m.z};
      const q=p&&lead(op,p,.47+Math.max(0,dist(p,pivot)-6)/SIEGE.shellSpeed);
      const aim=q?bearing(pivot,q):axis;
      u.aim+=Math.min(.084,Math.max(-.084,localAngle(aim-u.aim)));
    }
    if(!active||shot<0||shot>(salvo?32:0)||shot%16)continue;
    const {tip,angle}=shotPose(w,i,u.aim,shot/16);
    s.shoot({...e,x:tip.x,z:tip.z},'enemy',13,false,'citadel-shell',angle,undefined,tip);
    u.fired=t;u.barrel=tip.barrel;fired=true;
  }
  if(fired)sound(s,e,'fire');
  if(salvo&&age===26){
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
  if(t-w.since>=duration[w.move]){
    choose(s,e,op,crew);
    w=v.walk!;
  }
  const age=t-w.since;
  if(w.move==='rise'&&[12,24,36,48].includes(age))sound(s,at(e,((age-12)/12+.5)*SIEGE.side,10),'clamp');
  if(w.move==='shed'&&age===8)sound(s,e,'shed');
  const warning=w.move==='stride'?WALK.stomp:w.move==='barrage'?salvoTick(w):
    w.move==='low'||w.move==='high'?beamClock(w,t).fire:w.gaps.length?WALK.pulse:0;
  e.state=age<warning?'windup':warning?'execute':'move';
  e.stateTime=Math.max(0,warning-age)/60;
  if(w.move==='stride')stomp(s,e,w,t,crew);
  else if(w.move==='low'||w.move==='high')lasers(s,e,w,t,crew);
  else if(w.move==='back'||w.move==='out')pulse(s,e,w,t,crew);
  if(w.move!=='fault')batteries(s,e,op,w,crew);
}
