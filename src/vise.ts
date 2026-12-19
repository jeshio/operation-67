import { shells } from './attack-capacity';
import { barrierSize } from './boss-size';
import { CONFIG, type Obstacle } from './config';
import { advanceKnockback } from './knockback';
import { breakLightCover, damageGate } from './living-world';
import { offset } from './melee-shape';
import type { Operation } from './operation';
import type { Enemy, Point, Simulation, Tank } from './simulation';
import { boxesOverlap, obstacleClearance, viseContact } from './tank-shape';
import { BULLET_LIFETIME } from './weapons';
import { VISE, SURGE, surge, clutchExposed, viseSpec, cannon, chaseCannon, chaseMount, chaseReload, coreOpen, dischargeSectors, gunWindow, indexOfArm, inPullField, isStroke, jamTime, local, pullStage, schedule, wing, type Action, type Stroke } from './vise-shape';

const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
const angle=(a:Point,b:Point)=>Math.atan2(b.x-a.x,b.z-a.z);
const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
const limit=(v:number,n:number)=>Math.max(-n,Math.min(n,v));
const point=(p:Point)=>({x:p.x,z:p.z});

function sound(s:Simulation,e:Enemy,weapon:string,p:Point=e){
  s.emit('scenery',p,undefined,'barrier',{source:e.id,weapon});
}
export function repairVise(s:Simulation,e:Enemy,op:Operation){
  for(const arm of op.vise!.arms)if(!arm.hp&&arm.repair<=op.tick){
    arm.hp=viseSpec(op.variant).drive;arm.repair=0;sound(s,e,'restore');
  }
}
// Angle the first half of the split shield towards the target. Leave the
// gap on a reachable stretch of road, even beside a building.
function aimScreen(s:Simulation,e:Enemy,p:Point,first:number){
  const d=distance(e,p),a=angle(e,p);
  const gap=offset(e,a-first*Math.min(.41,Math.asin(Math.min(1,3.1/d))),d);
  return s.canDrive(p,gap,CONFIG.player.radius)&&s.lineOfSight(e,gap,.06)?gap:p;
}
function face(e:Enemy,p:Point,rate:number,tolerance=.09){
  const turn=wrap(angle(e,p)-e.angle);
  e.angle=e.bodyAngle=wrap(e.angle+limit(turn,rate/60));
  return Math.abs(turn)<tolerance;
}
// The patrol chassis pivots during the phase change with both plates down.
// The gap itself is aimed only in the next windup.
const pivotRate=(d:number)=>Math.min(4.2,Math.max(2.45,VISE.trackSpeed/d));
export function turnScreen(s:Simulation,e:Enemy){
  const targets=s.targetPlayers().sort((a,b)=>distance(a,e)-distance(b,e));
  const p=targets.find(p=>s.lineOfSight(e,p))??targets[0];
  if(p)face(e,p,pivotRate(distance(e,p)));
}
function drive(s:Simulation,e:Enemy,a:number,step:number,radius:number){
  const q=offset(e,a,step);
  if(s.targetPlayers().some(p=>distance(p,q)<radius+CONFIG.player.radius&&distance(p,q)<distance(e,p)))return;
  breakLightCover(s,q,radius+.05);
  s.move(e,q.x-e.x,q.z-e.z,radius);
  e.bodyAngle=e.angle;
}
const approachSpeed=(variant:number,fast:boolean)=>variant===1?3:fast?4.5:3.6;

// Check the whole stroke, including the tracked advance before the bearing
// locks. A clear line between the two centres can be much too narrow.
function pressLane(from:Point,p:Point,walls:Obstacle[],fast:boolean){
  const spec=viseSpec(3),yaw=angle(from,p);
  const steps=schedule('press',fast,0).fire-VISE.pressLock-VISE.approach;
  const advance=Math.min(steps*approachSpeed(3,fast)/60,Math.max(0,distance(from,p)-spec.standOff));
  const travel=advance+spec.travel;
  const sweep={...offset(from,yaw,spec.front+travel/2),yaw,w:2*spec.wing,d:travel+spec.depth,
    kind:'cover' as const,hp:Infinity,id:0};
  const end=offset(from,yaw,advance),radius=barrierSize(3).radius;
  return !walls.some(o=>boxesOverlap(sweep,o)||obstacleClearance(end.x,end.z,o)<radius);
}

// True while manoeuvring, false when the gunner can commit to a shot.
function approachBlockade(s:Simulation,e:Enemy,p:Tank,walls:Obstacle[],fast:boolean,dt:number,action:Action){
  const r=barrierSize(3).radius,range=action==='discharge'?VISE.reach:VISE.pull.far;
  const sight=(q:Point)=>distance(q,p)<range&&s.lineOfSight(q,p,.25,undefined,walls);
  const firingPosition=(q:Point)=>sight(q)&&(action!=='press'||distance(q,p)>=VISE.pull.near&&pressLane(q,p,walls,fast));
  if(firingPosition(e))return false;
  // Stick to an open flank. Reversing at every small movement of the
  // driver used to send the tracks back and forth around the same pillar.
  const close=sight(e),last=e.path.at(-1);
  const usable=last&&(close?firingPosition(last):sight(last));
  if(e.targetId!==p.id||e.pathTimer<=0&&!usable){
    // A metre grid fits the diagonal passages around the two outer pillars.
    // If the driver hugs cover, keep a line for the guns even when neither
    // flank offers enough space for the entire shield.
    const width=CONFIG.player.radius*2;
    const avoid=close?[...walls,{...point(p),id:p.id,w:width,d:width,kind:'cover' as const,hp:Infinity}]:walls;
    // Bias the search towards the driver's next corner on a long chase.
    // The actual attack still requires sight of the current position.
    const cutting=!close&&e.targetId===p.id&&distance(e.target,p)>.04;
    const goal=cutting?motion(s,p,e.target)(1.35):p;
    const arrive=cutting?(q:Point)=>distance(q,goal)<10&&s.lineOfSight(q,goal,.25,undefined,walls):firingPosition;
    // Once in reach, only allow a short adjustment for the press.
    // Use the jaws rather than circling a second time for the whole shield.
    e.path=s.findPath(e,goal,r+.03,Infinity,avoid,arrive,1);
    const end=e.path.at(-1);
    if(!end||!arrive(end))e.path=close?[]:s.findPath(e,p,r+.03,Infinity,walls,sight,1);
    e.pathTimer=close ? .48 : .9;
  }
  if(close&&e.path.length>5)e.path=[];
  while(e.path.length&&distance(e,e.path[0])<1e-6)e.path.shift();
  const next=e.path[0];
  if(!next)return !sight(e);
  const before=point(e);
  drive(s,e,angle(e,next),Math.min(distance(e,next),dt*(fast?5.2:4.5)),r);
  if(distance(before,e)>1e-6)return true;
  e.path=[];e.pathTimer=.48;
  return !sight(e);
}
export function huntVise(s:Simulation,e:Enemy,op:Operation,dt:number){
  const radius=barrierSize(op.variant).radius;
  const v=op.vise!;
  if(advanceKnockback(e,dt,radius,(x,z,r)=>s.walkable(x,z,r))){delete v.chase;return;}
  const walls=s.obstacles.filter(o=>o.kind==='cover');
  const players=s.targetPlayers().sort((a,b)=>distance(a,e)-distance(b,e));
  const visible=(a:Point,b:Point)=>s.lineOfSight(a,b,.25,undefined,walls);
  const p=players.find(p=>visible(e,p))??players[0];
  if(!p){delete v.chase;return;}
  const d=distance(e,p),fast=op.phase===2;
  // At track-to-track range a tight orbit can outrun ordinary traverse.
  // The lighter chassis can start lifting before the final short turn.
  const splitScreen=op.variant===1&&fast;
  const count=e.attack+1,variant=op.variant;
  const full=v.charge===VISE.capacity;
  // A repaired emitter must never add a new sector just before impact.
  const pulse=variant===3?(full||count%3===0)&&v.arms.some(a=>a.hp)&&
    !v.arms.some(a=>a.repair&&a.repair<=schedule('discharge',fast,op.tick).fire):full;
  const canClamp=v.arms.some(a=>a.hp),clamp=canClamp&&count%2===0;
  const range=variant===1?SURGE.range+1:17;
  const ready=splitScreen?face(e,p,pivotRate(d),.32):face(e,p,fast?2.45:1.95);
  if(variant===3){
    const planned=pulse?'discharge':clamp?'clamp':'press';
    const moving=approachBlockade(s,e,p,walls,fast,dt,planned);
    // Let an announced shot finish before deploying the plates.
    if(moving||!ready||v.chase&&v.chase.fire>=op.tick){
      chaseFire(s,e,op,p,e.targetId===p.id?e.target:p);
      e.target=point(p);e.targetId=p.id;
      return;
    }
    delete v.chase;
  }else if(!visible(e,p)||d>range){
    if(e.pathTimer<=0||!e.path.length){
      e.path=s.findPath(e,p,radius+.03,Infinity,walls,q=>distance(q,p)<range-1&&visible(q,p));
      e.pathTimer=.48;
    }
    while(e.path.length&&distance(e,e.path[0])<.14)e.path.shift();
    drive(s,e,angle(e,e.path[0]??p),dt*(fast?5.2:4.5),radius);
    return;
  }
  if(!ready||op.tick<op.next)return;
  // If the driver is tucked against a rock, use the jaws from the flank.
  const blocked=variant===3&&d<VISE.pull.far&&canClamp&&!pressLane(e,p,walls,fast);
  const action=variant===1?'repel':pulse&&d<=VISE.reach?'discharge':
    (clamp||blocked)&&d<VISE.pull.far?'clamp':'press';
  const g:Stroke={kind:'barrier',source:e.id,target:p.id,origin:point(e),angle:e.angle,
    split:fast,first:count%2?1:-1,...schedule(action,fast,op.tick),
    // Even at point-blank range there must be room between the hull and the inner exit.
    press:{variant,action,reach:Math.min(10.5,Math.max(viseSpec(variant).minReach,d)),clutch:0,aim:[0,0],sights:[null,null],hit:[]}};
  if(s.bullets.length+shells(g,op.tick,v)>CONFIG.limits.bullets)return;
  if(variant===3){e.path=[];e.pathTimer=0;}
  if(action==='discharge')v.charge=0;
  op.ranged=g;e.targetId=p.id;e.target=point(p);e.attack=count;
  e.state='windup';e.stateTime=(g.fire-op.tick)/60;
  sound(s,e,count===1?'deploy':action);
}
function jam(s:Simulation,e:Enemy,op:Operation,g:Stroke,why:'wall'|'drive'){
  const t=op.tick;
  g.press.sights.fill(null);
  g.press.jam=why;g.end=t;g.recover=t+jamTime;
  if(g.press.variant===1)for(const arm of op.vise!.arms)if(!arm.hp)arm.repair=g.recover;
  e.state='recover';e.stateTime=jamTime/60;
  sound(s,e,'seize');
}
export function cutVisePower(s:Simulation,op:Operation,i:number){
  const v=op.vise!,g=op.ranged;
  v.charge=0;
  delete v.chase;
  v.arms[i].hp=0;v.arms[i].repair=op.tick+VISE.repair;
  if(!isStroke(g)||op.tick>=g.end)return;
  const boss=s.enemies.find(e=>e.id===g.source);
  if(boss)jam(s,boss,op,g,'drive');
}
// Shield contact, drive damage and the hull all use the impact point of
// the same swept projectile. A splash at a stopped shell adds no charge.
export function hitVise(s:Simulation,op:Operation,e:Enemy,from:Point,damage:number,direct:boolean){
  const g=op.ranged,v=op.vise!,t=op.tick;
  const {x,z}=local(e,e.bodyAngle,from),spec=viseSpec(op.variant),k=spec.scale;
  if(isStroke(g)){
    const hit=viseContact(from,direct?from:e,g,t,v);
    if(hit){
      const {side}=hit,arm=v.arms[indexOfArm(side)];
      const panel=wing(g,side,t).box;
      const contact=local(panel,panel.yaw,from);
      if(direct&&side*contact.x>(VISE.wing/2-1.13)*k){
        arm.hp=Math.max(0,arm.hp-Math.max(1,Math.round(damage)));
        if(!arm.hp){
          arm.repair=op.variant===1?g.recover:t+VISE.repair;sound(s,e,'drive-off',from);
          if(!v.arms.some(a=>a.hp)&&(g.press.action!=='discharge'||op.variant===3))jam(s,e,op,g,'drive');
        }
      }else if(direct&&op.variant!==1&&g.press.action!=='discharge'){
        const before=v.charge;
        v.charge=Math.min(VISE.capacity,before+Math.max(1,Math.round(damage*.42)));
        if(before<VISE.capacity&&v.charge===VISE.capacity)sound(s,e,'charged');
      }
      const spot=direct?from:{x:from.x+(e.x-from.x)*hit.time,z:from.z+(e.z-from.z)*hit.time};
      s.emit('shield',spot,undefined,'enemy',{source:e.id,weapon:'barrier'});
      return 0;
    }
    if(coreOpen(g,t))return 2;
    if(direct&&clutchExposed(g,t)&&Math.abs(x)<1.3*k&&z>k){
      g.press.clutch=Math.min(spec.clutch,g.press.clutch+Math.round(damage));
      if(g.press.clutch===spec.clutch)jam(s,e,op,g,'drive');
    }
  }
  if(z< -1.65*k)return 1.75;
  if(direct&&Math.abs(x)>1.45*k&&z>-.65*k){
    const arm=v.arms[indexOfArm(x)];
    if(arm.gun){
      arm.gun=Math.max(0,arm.gun-Math.round(damage));
      if(!arm.gun){
        if(isStroke(g))g.press.sights[indexOfArm(x)]=null;
        if(v.chase&&indexOfArm(v.chase.side)===indexOfArm(x))delete v.chase;
        sound(s,e,'gun-off',from);
      }
      return .5;
    }
  }
  return 1;
}

const advancing=(g:Stroke)=>g.press.action==='press'||g.press.action==='repel';
function motion(s:Simulation,p:Point,previous:Point){
  // Extrapolate ordinary driving, not a teleport or a whole second of dash.
  const dx=p.x-previous.x,dz=p.z-previous.z;
  const rate=Math.min(60,VISE.trackSpeed/Math.max(.001,Math.hypot(dx,dz)));
  const vx=dx*rate,vz=dz*rate;
  const {halfWidth,halfDepth}=s.arenaBounds;
  return (seconds:number)=>({
    x:limit(p.x+vx*seconds,halfWidth-CONFIG.player.radius),
    z:limit(p.z+vz*seconds,halfDepth-CONFIG.player.radius),
  });
}
function intercept(root:Point,forecast:ReturnType<typeof motion>,ticks:number,spec:typeof VISE){
  // Bullets step on the firing tick. The shell is faster than the tracked
  // velocity, so there is a single intercept even when the tank reaches an edge.
  const delay=(ticks-1)/60;
  let low=0,high=BULLET_LIFETIME;
  for(let j=0;j<14;j++){
    const flight=(low+high)/2;
    if(distance(root,forecast(delay+flight))>spec.barrel+spec.speed*flight)low=flight;
    else high=flight;
  }
  return forecast(delay+(low+high)/2);
}
function aimGun(s:Simulation,g:Stroke,side:number,t:number,shot:number,p:Point,previous:Point){
  const spec=viseSpec(g.press.variant),forecast=motion(s,p,previous);
  // While the bearing is locked the chassis can still advance.
  const start=Math.max(t+1,g.start+VISE.approach);
  const steps=advancing(g)?Math.max(0,Math.min(shot+1,g.fire-VISE.pressLock)-start):0;
  const atShot=forecast((shot-t)/60);
  const advance=Math.min(steps*approachSpeed(g.press.variant,g.split)/60,Math.max(0,distance(g.origin,atShot)-spec.standOff));
  const root=offset(cannon(g,side).root,g.angle,advance);
  const goal=intercept(root,forecast,shot-t,spec);
  const bearing=wrap(angle(root,goal)-g.angle);
  const i=indexOfArm(side);
  g.press.aim[i]=limit(bearing,VISE.traverse);
  if(shot-t===VISE.gunLock){
    // Keep the announced line in world space while the hull moves into position.
    const tip=offset(root,g.angle+g.press.aim[i],spec.barrel);
    const range=distance(root,goal)-spec.barrel;
    g.press.sights[i]={...tip,range:Math.abs(bearing)<=VISE.traverse&&range>0&&range<=VISE.sight?range:0};
  }
}
// The shield and the two mounts do not need the same opening. Alternate
// guns when possible, but prefer the side that can see past the rock.
function chaseFire(s:Simulation,e:Enemy,op:Operation,p:Tank,previous:Point){
  const v=op.vise!,t=op.tick,last=v.chase;
  if(last&&t<=last.fire){
    if(t===last.fire){
      const ray=chaseCannon(e,last);
      if(ray.aligned&&s.lineOfSight(ray.root,ray.tip)&&s.lineOfSight(e,ray.tip))
        s.shoot(e,'enemy',last.side<0?10:12,false,'barrier',ray.angle,undefined,ray.tip);
      else delete v.chase;
    }
    return;
  }
  if(last&&t-last.fire<chaseReload(op.phase))return;
  delete v.chase;
  if(s.bullets.length>=CONFIG.limits.bullets||distance(e,p)>VISE.sight)return;
  const forecast=motion(s,p,previous),first=last?-last.side:1;
  for(const side of [first,-first]){
    if(!v.arms[indexOfArm(side)].gun)continue;
    const root=chaseMount(e,side);
    const goal=intercept(root,forecast,VISE.gunLock,viseSpec(3));
    const shot={...goal,side,source:e.id,fire:t+VISE.gunLock};
    const ray=chaseCannon(e,shot);
    if(!ray.aligned||!s.lineOfSight(e,ray.tip)||!s.lineOfSight(root,ray.tip))continue;
    // A covered exit can still receive suppressive fire. The physical
    // projectile and the warning both stop at the first solid surface.
    const clear=s.lineOfSight(ray.tip,goal);
    if(!v.chase||clear)v.chase=shot;
    if(clear)break;
  }
  if(v.chase)sound(s,e,'lock',chaseMount(e,v.chase.side));
}
function guns(s:Simulation,e:Enemy,op:Operation,g:Stroke,p?:Tank){
  const t=op.tick;
  for(const side of [-1,1]){
    const i=indexOfArm(side),{next,last}=gunWindow(g,side,t);
    if(!next||!op.vise!.arms[i].gun)continue;
    const left=next-t;
    if(p&&left>=VISE.gunLock&&(!last||t-last>=4))aimGun(s,g,side,t,next,p,e.target);
    if(left===VISE.gunLock){
      const {root,tip}=cannon(g,side);
      // A lost target leaves the gun on its last bearing, without a lead marker.
      g.press.sights[i]??={x:tip.x,z:tip.z,range:0};
      sound(s,e,'lock',root);
    }
    if(left===0){
      const {angle:a,tip}=cannon(g,side);
      s.shoot(e,'enemy',(side===g.first?8:10)+(g.press.variant-2)*2,false,'barrier',a,undefined,tip);
      g.press.sights[i]=null;
    }
  }
  if(p)e.target=point(p);
}
// A short drift during the fixed part of the windup. Leave steering and
// hull armour facing entirely under the driver's control.
export function applyVisePull(s:Simulation,op:Operation,dt:number){
  const g=op.ranged,p=s.player;
  if(!isStroke(g)||pullStage(g,op.tick,op.vise!)!=='active'||!inPullField(s,g,p))return;
  const d=distance(p,g.origin);
  const step=Math.min(VISE.pull.speed*dt,d-VISE.pull.near)/d;
  s.move(p,(g.origin.x-p.x)*step,(g.origin.z-p.z)*step,CONFIG.player.radius,false);
}
const impactDamage={press:48,clamp:52,discharge:36,wave:22,repel:34};
function strike(s:Simulation,e:Enemy,g:Stroke,p:Tank,kind:keyof typeof impactDamage){
  if(g.press.hit.includes(p.id)||!s.lineOfSight(e,p,.06))return;
  const a=g.press.action==='discharge'?angle(e,p):g.angle;
  const dir={x:Math.sin(a),z:Math.cos(a)};
  const wall=offset(p,a,1.65);
  const pinned=(kind==='press'||kind==='clamp')&&!s.canDrive(p,wall,CONFIG.player.radius,s.obstacles.filter(o=>o.kind==='cover'));
  g.press.hit.push(p.id);
  const hp=p.hp;
  s.damageTank(p,impactDamage[kind]+(pinned?8:0),e.id,'barrier',{x:e.x-p.x,z:e.z-p.z});
  if(p.hp>=hp||p.hp<=0)return;
  s.pushTank(e,p,dir,'barrier',VISE.impulse);
  if(pinned)sound(s,e,'crush',p);
}
function impact(s:Simulation,e:Enemy,op:Operation,g:Stroke){
  const t=op.tick,v=op.vise!,players=s.targetPlayers();
  const action=g.press.action,spec=viseSpec(g.press.variant);
  if(action==='repel'){
    for(const side of [-1,1]){
      if(!v.arms[indexOfArm(side)].hp)continue;
      const front=surge(g,side,t);
      if(!front.active)continue;
      if(!front.age&&(g.split||side===g.first||!v.arms[indexOfArm(-side)].hp))sound(s,e,'wave',wing(g,side,t).box);
      for(const p of players){
        const {x,z}=local(e,g.angle,p);
        if(side*x<front.inner||side*x>front.outer||z>SURGE.range||Math.abs(z-front.z)>CONFIG.player.radius)continue;
        const from=offset(e,g.angle+Math.PI/2,x);
        if(s.lineOfSight(from,p,.06))strike(s,e,g,p,front.age<=SURGE.stroke?'repel':'wave');
      }
    }
    return;
  }
  if(t===g.fire)sound(s,e,action==='discharge'?'pulse':'slam');
  if(action==='discharge'){
    const sectors=dischargeSectors(g,v);
    for(const p of players){
      const a=wrap(angle(e,p)-g.angle);
      if(distance(e,p)<=VISE.reach&&sectors.some(({from,to})=>a>=from&&a<=to))strike(s,e,g,p,'discharge');
    }
    return;
  }
  for(const side of [-1,1]){
    if(!v.arms[indexOfArm(side)].hp)continue;
    const {box}=wing(g,side,t);
    for(const o of s.obstacles)if(boxesOverlap(box,o)){
      if(o.kind==='crate')damageGate(s,o,o.hp);
      else if(action==='press'){
        jam(s,e,op,g,'wall');return;
      }
    }
    for(const p of players){
      const at=local(e,g.angle,p);
      if(obstacleClearance(p.x,p.z,box)<=CONFIG.player.radius)
        strike(s,e,g,p,action);
      else if(action==='press'&&t===g.end-1&&at.z>=spec.front&&at.z<=10.5&&at.x*side>=0&&at.x*side<=spec.wing)
        strike(s,e,g,p,'wave');
    }
  }
}
export function advanceVise(s:Simulation,e:Enemy,op:Operation,g:Stroke,dt:number){
  const t=op.tick,action=g.press.action,spec=viseSpec(g.press.variant);
  const radius=barrierSize(op.variant).radius;
  const p=s.targetPlayers().find(q=>q.id===g.target);
  const moving=advanceKnockback(e,dt,radius,(x,z,r)=>s.walkable(x,z,r));
  if(t<g.end&&p){
    const advance=advancing(g)&&t<g.fire-VISE.pressLock;
    const lock=[-1,1].some(side=>{
      const {next}=gunWindow(g,side,t);
      return op.vise!.arms[indexOfArm(side)].gun&&next&&next-t<VISE.gunLock;
    });
    if(action==='repel'&&g.split){
      // Turn only as the plates rise, before either cannon's aim locks.
      if(t<=g.start+SURGE.firstShot-VISE.gunLock)face(e,aimScreen(s,e,p,g.first),2.8);
    }else if(!lock&&(advance||action==='clamp'&&t<g.start+VISE.pull.windup)){
      face(e,p,g.split?1.26:.94);
    }
    if(advance&&!moving&&t>=g.start+VISE.approach){
      const room=distance(e,p)-spec.standOff;
      if(room>0)drive(s,e,g.angle,Math.min(room,dt*approachSpeed(g.press.variant,g.split)),radius);
    }
  }
  e.bodyAngle=e.angle;g.angle=e.angle;g.origin=point(e);
  if(t<g.end){
    guns(s,e,op,g,p);
    if(advancing(g)&&t>=g.start+22&&t<g.fire){
      for(const side of [-1,1]){
        if(!op.vise!.arms[indexOfArm(side)].hp)continue;
        const {box}=wing(g,side,t);
        for(const o of s.obstacles)if(o.kind==='crate'&&boxesOverlap(box,o))damageGate(s,o,o.hp);
      }
    }
    if(t>=g.fire)impact(s,e,op,g);
  }
  e.state=t>=g.end?'recover':t>=g.fire?'execute':'windup';
  e.stateTime=((t>=g.end?g.recover:t>=g.fire?g.end:g.fire)-t)/60;
  if(t<g.recover)return;
  if(op.variant===3)delete e.targetId;
  delete op.ranged;op.firstDone=true;op.next=t;e.state='move';e.stateTime=0;
}
