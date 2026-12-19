import { shells } from './attack-capacity';
import { rotarySize } from './boss-size';
import { CONFIG, type Obstacle } from './config';
import { advanceKnockback } from './knockback';
import { breakLightCover } from './living-world';
import { offset } from './melee-shape';
import type { Operation } from './operation';
import type { Enemy, Point, Simulation, Tank } from './simulation';
import { lightOn } from './polar-shape';
import { gunOffline, patternAt, rotarySpec, rotorRay, runaway, spinSide, spinTravel, timing, volley, type Pattern, type Rotary } from './squall-shape';

const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
const angle=(a:Point,b:Point)=>Math.atan2(b.x-a.x,b.z-a.z);
const limit=(v:number,n:number)=>Math.max(-n,Math.min(n,v));
const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
const aimDistance=(d:number)=>Math.max(3.2,Math.min(20,d));

function face(e:Enemy,a:number,speed:number){
  const delta=wrap(a-e.angle);
  e.angle=e.bodyAngle=wrap(e.angle+limit(delta,speed/60));
  return Math.abs(delta)<=speed/60;
}
function battery(s:Simulation,e:Enemy,op:Operation,p:Point & Pick<Tank,'id'>,mode:Pattern,side:number,replace=false){
  const count=e.attack+(replace?0:1),hot=mode==='spin'||count%2===0;
  const g:Rotary={kind:'squall',variant:op.variant,mode,side,hot,source:e.id,target:p.id,origin:{x:e.x,z:e.z},
    angle:e.angle,range:aimDistance(dist(e,p)),...timing(mode,op.phase,op.tick,hot,op.variant)};
  if(s.bullets.length+shells(g,op.tick)>CONFIG.limits.bullets)return false;
  op.ranged=g;
  e.attack=count;e.targetId=p.id;e.target={x:p.x,z:p.z};e.state='windup';e.stateTime=(g.fire-op.tick)/60;
  s.emit('scenery',e,undefined,'squall',{source:e.id,weapon:mode==='spin'?'runaway':mode==='escape'?'reverse':'spool'});
  return true;
}

// The polar dozer can commit to a flank through a shelter. Keep it on
// the ice even when the opposite direction has more free space.
function lane(s:Simulation,e:Enemy,a:number,side:number,radius:number,steel?:Obstacle[]){
  for(const d of [4,2,1])for(const k of [side,-side]){
    const q=offset(e,a+k*Math.PI/2,d);
    if(steel&&!s.walkable(q.x,q.z,radius+.02,steel))continue;
    if(s.canDrive(e,q,radius+.02,steel))return k;
  }
  return side;
}
function drive(s:Simulation,e:Enemy,a:number,speed:number,dt:number,radius:number){
  const q=offset(e,a,speed*dt);
  if(s.targetPlayers().some(p=>dist(p,q)<radius+CONFIG.player.radius&&dist(p,q)<dist(p,e)))return;
  if(!s.walkable(q.x,q.z,radius))breakLightCover(s,q,radius);
  s.move(e,q.x-e.x,q.z-e.z,radius);
}
export function huntSquall(s:Simulation,e:Enemy,op:Operation,dt:number){
  const station=op.polar;
  if(station&&(station.stoppedUntil>op.tick||station.guns?.every(gun=>!gun.hp))){
    e.state='recover';e.stateTime=Math.max(0,station.stoppedUntil-op.tick)/60;
    return;
  }
  if(station&&e.state==='recover'){e.state='move';e.stateTime=0;}
  const radius=rotarySize(op.variant).radius;
  if(advanceKnockback(e,dt,radius,(x,z,r)=>s.walkable(x,z,r)))return;
  const crew=s.targetPlayers().sort((a,b)=>dist(e,a)-dist(e,b));
  // A blind sweep needs neither a firing lane nor a fresh target lock.
  // Keep the last radar fix in a whiteout, even in the targeting metadata.
  if(op.phase===2&&runaway(e.hp,e.maxHp)){
    const p=crew.find(q=>q.id===e.targetId)??crew[0];
    if(p)battery(s,e,op,station?.track?{...station.track,id:p.id}:p,'spin',spinSide(e.attack+1));
    return;
  }
  // A crate can be broken by the rounds. A concrete corner can still
  // obstruct both guns even when the centre of the chassis sees the player.
  const steel=s.obstacles.filter(o=>o.kind==='cover'),spec=rotarySpec(op.variant);
  const clear=(at:Point,target:Point,margin:number)=>{
    if(!s.lineOfSight(at,target,margin,undefined,steel))return false;
    if(op.variant===2)return true;
    const a=angle(at,target),mount=offset(at,a,spec.mount);
    return [-1,1].some(side=>{
      const pivot=offset(mount,a+Math.PI/2,side*spec.pivot);
      return s.lineOfSight(pivot,target,.32,undefined,steel);
    });
  };
  // No target changes, line-of-sight checks or pathing towards live
  // positions while the scanner is blind. All steering uses the last fix.
  const track=station?.track;
  const visible=track&&crew.length?{...track,id:crew.find(q=>q.id===e.targetId)?.id??crew[0].id}:crew.find(p=>clear(e,p,.12));
  const p=visible??crew[0];
  if(!p)return;
  const a=angle(e,p),d=dist(e,p),ready=face(e,a,5.8);
  if(!visible||d>20){
    if(e.pathTimer<=0||!e.path.length){
      e.path=s.findPath(e,p,radius+.05,Infinity,steel,q=>dist(q,p)<19.8&&clear(q,p,.24));
      e.pathTimer=.62;
    }
    while(e.path.length&&dist(e,e.path[0])<.11)e.path.shift();
    const goal=e.path[0]??p;
    drive(s,e,angle(e,goal),op.variant===1?4.3:op.phase===2?6.3:5.5,dt,radius);
    return;
  }
  if(op.tick<op.next){
    drive(s,e,a+(d<6?Math.PI:(e.attack%2?1:-1)*1.78),op.variant===1?3.6:4.9,dt,radius);
    return;
  }
  if(!ready)return;
  const mode=d<radius+2.7?'escape':patternAt(op.variant,op.phase,e.attack);
  battery(s,e,op,p,mode,lane(s,e,a,e.attack%2?1:-1,radius,op.polar?steel:undefined));
}

export function advanceSquall(s:Simulation,e:Enemy,op:Operation,g:Rotary,dt:number){
  const t=op.tick,spec=rotarySpec(g.variant),radius=rotarySize(g.variant).radius;
  const lit=!!op.polar?.until.some((_,i)=>lightOn(op,i));
  const crew=s.targetPlayers();
  const track=op.polar?.track;
  const p=track??crew.find(p=>p.id===g.target);
  const near=g.mode!=='spin'&&!track&&crew.find(q=>dist(q,e)<radius+2.4&&s.lineOfSight(e,q));
  // A rush can interrupt a long burst once, with a fresh warning. It
  // never cancels a cooling window or resets the accumulated heat.
  if(near&&t<g.end&&g.mode!=='escape'&&battery(s,e,op,near,'escape',g.side,true))return;
  const pushed=advanceKnockback(e,dt,radius,(x,z,r)=>s.walkable(x,z,r));
  if(g.mode==='spin'){
    if(t>g.fire&&t<=g.end)e.angle=wrap(e.angle+spinTravel(g,t)-spinTravel(g,t-1));
  }else if(p&&t<g.end){
    const d=dist(e,p),a=angle(e,p),charging=t<g.fire;
    const retreat=g.mode==='escape',orbit=g.mode==='orbit',tracking=g.mode==='rain'||orbit;
    const lock=g.variant===1?21:10;
    const rate=charging&&t<g.fire-lock?4.5:lit?0:retreat?1.16:orbit?(g.variant===3 ? .76 : .83):tracking ? .48 : 0;
    face(e,a,rate);
    if(!pushed&&retreat&&d<10)drive(s,e,a+Math.PI,g.variant===1?5.8:7.4,dt,radius);
    else if(!pushed&&!lit){
      if(orbit||g.mode==='rain'){
        const dir=a+g.side*(Math.PI/2+limit((9-d)*.18,.82));
        drive(s,e,dir,orbit?(g.variant===3?6.1:5.4):2.35,dt,radius);
      }else if(g.mode==='return')drive(s,e,a+g.side*Math.PI/2*(t<(g.fire+g.end)/2?1:-1),3.1,dt,radius);
      else if(charging&&d>12&&g.variant===2)drive(s,e,a,3.6,dt,radius);
    }
    if(tracking||retreat||charging)g.range=aimDistance(dist(e,p));
  }
  // Movement also turns a regular tank. This rig strafes with its guns
  // bearing on the target, including when sliding against a dock wall.
  e.bodyAngle=e.angle;
  g.origin={x:e.x,z:e.z};g.angle=e.angle;
  if(t>=g.fire&&t<g.end){
    const index=volley(g).indexOf(t-g.fire);
    const side=index%2?1:-1;
    if(index>=0&&!gunOffline(op,side)){
      const ray=rotorRay(g,side,t,op);
      s.shoot(e,'enemy',spec.damage,false,e.kind,ray.angle,undefined,ray.tip);
    }
  }
  if(g.mode==='return'&&t===(g.fire+g.end)/2-11)s.emit('scenery',e,undefined,'squall',{source:e.id,weapon:'turn'});
  if(t===g.end)s.emit('scenery',e,undefined,'squall',{source:e.id,weapon:g.mode==='spin'?'purge':g.hot?'steam':'coast'});
  e.state=t<g.fire?'windup':t<g.end?'execute':'recover';
  e.stateTime=((t<g.fire?g.fire:t<g.end?g.end:g.recover)-t)/60;
  if(t<g.recover)return;
  delete op.ranged;e.state='move';op.firstDone=true;op.next=t+12;
}
