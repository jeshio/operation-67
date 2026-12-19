import { polarField, withinOutline } from './arenas';
import { HURRICANE, relative, thrust } from './hurricane-shape';
import type { Operation } from './operation';
import { dist, POLE, veiled, type Pole, type Hunter, type MotionSample } from './pole-shape';
import type { Point, Simulation, Tank } from './simulation';
import { coverHitTime } from './tank-shape';

const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
const bearing=(from:Point,to:Point)=>Math.atan2(to.x-from.x,to.z-from.z);
const clamp=(x:number,r:number)=>Math.max(-r,Math.min(r,x));

// Measure the path the tank really drove. A smooth turn changes the bearing
// every tick. Keyboard drivers instead take a sequence of straight legs.
export function observe(p:Pole,crew:Tank[]){
  p.motion=crew.map(({id,x,z}):MotionSample=>{
    const last=p.motion.find(q=>q.id===id);
    const v:MotionSample={id,x,z,vx:0,vz:0,turn:0};
    if(!last)return v;
    const dx=x-last.x,dz=z-last.z,d=Math.hypot(dx,dz);
    if(d<.001||d>.5)return v; // stopped or respawned
    const before=Math.hypot(last.vx,last.vz);
    const speed=Math.min(POLE.trackSpeed,d*60);
    const smooth=before*.78+speed*.22;
    v.vx=dx*smooth/d;v.vz=dz*smooth/d;
    if(before<1||speed<1||speed>=POLE.trackSpeed)return v;
    const delta=wrap(Math.atan2(dx,dz)-Math.atan2(last.vx,last.vz));
    const corner=last.corner;
    if(Math.abs(delta)<.08){
      v.turn=last.turn*.85+clamp(delta*60,POLE.trackTurn)*.15;
      if(Math.abs(v.turn)<.001)v.turn=0;
      if(corner&&corner.age+1<(corner.period||POLE.cornerMemory)&&Math.abs(v.turn)<.08)
        v.corner={...corner,age:corner.age+1};
    }else if(Math.abs(delta)>.5&&Math.abs(delta)<1.7){
      // Only repeat a corner after seeing two similar turns in the same
      // direction. Missing the predicted turn clears that pattern.
      const period=corner&&corner.age>=14&&Math.abs(delta-corner.angle)<.12?corner.age+1:0;
      v.corner={angle:delta,age:0,period};
    }
    return v;
  });
}
function forecast(v:MotionSample,seconds:number){
  const c=v.corner;
  if(c?.period){
    let remaining=seconds,leg=(c.period-c.age)/60,angle=0,x=v.x,z=v.z;
    while(remaining>0){
      const dt=Math.min(leg,remaining),cos=Math.cos(angle),sin=Math.sin(angle);
      x+=(v.vx*cos+v.vz*sin)*dt;z+=(v.vz*cos-v.vx*sin)*dt;
      remaining-=dt;angle+=c.angle;leg=c.period/60;
    }
    return {x,z};
  }
  // Integrate the curved path up to impact, using the chord of the arc.
  const half=Math.abs(v.turn)>.05?v.turn*seconds/2:0;
  const time=half?seconds*Math.sin(half)/half:seconds;
  const cos=Math.cos(half),sin=Math.sin(half);
  return {x:v.x+(v.vx*cos+v.vz*sin)*time,z:v.z+(v.vz*cos-v.vx*sin)*time};
}
export function ahead(s:Simulation,op:Operation,q:Tank,seconds:number){
  const p=op.pole!,v=p.motion.find(a=>a.id===q.id);
  let at={x:q.x,z:q.z};
  if(!v||p.suppress>op.tick||veiled(op,q)||Math.hypot(v.vx,v.vz)<.2)return at;
  // A damaged dish leaves only the short-range sights on the launchers.
  const time=seconds*(p.hp[4]?1:.74);
  // Check the arc itself. Its chord can cut through a wall the tank skirts.
  for(let i=1;i<=10;i++){
    const next=forecast(v,time*i/10);
    if(!s.walkable(next.x,next.z,.64)||!s.canDrive(at,next,.64))break;
    at=next;
  }
  return at;
}

// An arcing launch clears the rear bank and the intervening stacks.
// Once low, a missile can be shot or led into cover or its own carrier.
export function diveTime(from:Point,target:Point){
  return Math.min(POLE.maxDive,Math.max(HURRICANE.low,Math.round(21+(dist(from,target)-8)*60/POLE.hunterSpeed)));
}
function openCourse(s:Simulation,q:Hunter,course:number,range:number,age:number){
  const look=Math.min(5.7,Math.max(2.8,range));
  const avoid=range>4.8&&age>=q.dive-14;
  const clear=(a:number)=>{
    const end=relative(q,a,0,look);
    if(!withinOutline(polarField,end.x,end.z,.31))return false;
    return !avoid||s.obstacles.every(o=>coverHitTime(q,end,o,.47)===undefined);
  };
  if(clear(course))return course;
  // Prefer the side already being taken, even when skirting a long wall.
  const side=wrap(q.angle-course)>0?1:-1;
  for(const turn of [.34,.66,.98,1.28,1.6]){
    for(const k of [side,-side])if(clear(course+turn*k))return course+turn*k;
  }
  return course;
}
export function hunterStep(s:Simulation,op:Operation,q:Hunter,target:Tank|undefined,age:number){
  const p=op.pole!,radar=!!p.hp[4],motor=POLE.hunterSpeed*thrust(age)/60;
  let angle=q.angle;
  if(target&&p.suppress<=op.tick){
    const d=dist(q,target),v=p.motion.find(v=>v.id===q.target);
    if(!veiled(op,target)){
      const lead=q.mode==='lead' ? 1 : q.mode==='flank' ? .42 : .16;
      const time=Math.min(.96,d/POLE.hunterSpeed)*lead*(radar?1:.54);
      const intercept=v?forecast(v,time):target;
      q.aim={x:target.x+clamp(intercept.x-target.x,6.6),z:target.z+clamp(intercept.z-target.z,6.6)};
    }
    const range=dist(q,q.aim),direct=bearing(q,q.aim);
    const side=q.slot%2?1:-1,delta=wrap(direct-angle);
    const closing=Math.abs(delta)<1.28;
    // Weave on approach. Commit to the last two metres, then bank hard
    // on a miss so a second pass is possible even near the edge of the ice.
    if(age>15&&(!closing||range>2.15)){
      const wide=Math.min(1,Math.max(0,(range-3.4)/5.6));
      const wave=Math.sin((age-15)*.105+q.slot*.92);
      const arc=q.mode==='flank'&&age<q.dive+14 ? .85 : q.mode==='lead' ? .24*wave : .66*wave;
      const desired=direct+(closing?side*wide*arc:0);
      const course=openCourse(s,q,desired,range,age);
      const turn=(closing ? .088 : .136)*(radar ? 1 : .71);
      angle=wrap(angle+clamp(wrap(course-angle),turn));
    }
  }
  return {...relative(q,angle,0,motor),angle};
}
