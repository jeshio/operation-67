import { sizes } from './boss-size';
import { CONFIG, BALANCE } from './config';
import type { CoopSimulation } from './coop';
import { advanceSeekers, launchCourse } from './hurricane';
import type { Seeker } from './hurricane-shape';
import { advanceKnockback } from './knockback';
import { offset } from './melee-shape';
import type { Operation } from './operation';
import { RACK, localPoint, pursuitCount, pursuitMount, pursuitStep, pursuitTimes, rocket, type Salvo } from './ranged-shape';
import type { Enemy, Point, Simulation, Tank } from './simulation';
import { obstacleClearance, streetHull } from './tank-shape';

const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
const bearing=(a:Point,b:Point)=>Math.atan2(b.x-a.x,b.z-a.z);
const delta=(a:number,b:number)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const copy=(p:Point)=>({x:p.x,z:p.z});
function road(s:Simulation,p:Point,to:Point){
  const r=CONFIG.player.radius;
  return s.walkable(to.x,to.z,r)&&s.canDrive(p,to,r);
}
function cue(s:Simulation,e:Enemy,weapon:string,at:Point=e){
  s.emit('scenery',at,undefined,e.kind,{source:e.id,weapon});
}

export function approachRanged(s:Simulation,e:Enemy,op:Operation,dt:number){
  const h=op.thunder!,radius=sizes.hail.radius;
  if(advanceKnockback(e,dt,radius,(x,z,r)=>s.walkable(x,z,r)))return;
  const crew=s.targetPlayers().sort((a,b)=>dist(e,a)-dist(e,b)||b.id-a.id);
  if(!crew.length)return;
  const hunt=e.attack%2===1;
  const p=crew.slice().sort((a,b)=>b.id-a.id)[Math.floor(e.attack/2)%crew.length];
  const a=bearing(e,p),step=dt*2.8;
  const heading=e.angle+Math.max(-step,Math.min(step,delta(e.angle,a)));
  e.angle=e.bodyAngle=delta(0,heading);
  // A short relocation between orders. Neither a blocked lane nor a tank
  // touching the bumper can postpone a launch once the timer has expired.
  if(op.tick<op.next){
    const away=bearing(e,crew[0])+Math.PI;
    const course=dist(e,crew[0])<8?away:a+(hunt?1:-1)*1.89;
    for(const turn of [0,.65,-.65,1.26,-1.26]){
      const goal=offset(e,course+turn,dt*2.65);
      if(!s.walkable(goal.x,goal.z,radius))continue;
      const hull=streetHull({...goal,bodyAngle:e.bodyAngle});
      if(crew.some(q=>obstacleClearance(q.x,q.z,hull)<.7))continue;
      Object.assign(e,goal);break;
    }
    return;
  }
  if(Math.abs(delta(e.angle,a))>step)return;
  const rows=!hunt&&op.phase===2?3:1;
  if(!hunt&&s.hazards.length+3*rows>BALANCE.hazards)return;
  const start=op.tick;
  const fire=start+(hunt?RACK.lock:RACK.lift);
  const end=hunt?pursuitTimes(start,op.phase,crew.length).end:fire+RACK.flight+(rows-1)*RACK.step;
  const g:Salvo={start,source:e.id,target:p.id,origin:copy(e),angle:a,kind:'hail',rows,center:copy(p),
    fire,end,recover:end+RACK.cool};
  if(hunt)h.locks=[p.id,...crew.filter(q=>q!==p).map(q=>q.id)];
  h.vx=h.vz=0;
  op.ranged=g;
  e.bodyAngle=e.angle=a;e.attack++;e.targetId=p.id;e.target=copy(p);
  e.state='windup';e.stateTime=(g.fire-op.tick)/60;
  cue(s,e,hunt?'hunt':rows===3?'front':'track');
}

// Follow the actual tank until ignition. A dash, respawn or sudden stop
// should not send the whole battery beyond the next city block.
function track(s:Simulation,op:Operation,g:Salvo){
  const h=op.thunder!,p=s.targetPlayers().find(q=>q.id===g.target);
  if(!p)return;
  const dx=p.x-g.center.x,dz=p.z-g.center.z;
  const speed=Math.hypot(dx,dz)*60;
  if(speed<.1||speed>12)h.vx=h.vz=0;
  else{
    h.vx=h.vx*.8+dx*12;
    h.vz=h.vz*.8+dz*12;
  }
  g.center=copy(p);
  if(op.tick!==g.fire||h.locks)return;
  const lead=op.phase===2?1.12:.84;
  for(let i=8;i>0;i--){
    const to={x:p.x+h.vx*lead*i/8,z:p.z+h.vz*lead*i/8};
    if(road(s,p,to)){g.center=to;break;}
  }
  if(g.rows===3){
    const travel=RACK.spacing+RACK.radius+.42;
    if(![travel,-travel].some(z=>road(s,p,localPoint(g.center,g.angle,0,z)))){
      g.rows=1;g.end=g.fire+RACK.flight;g.recover=g.end+RACK.cool;
    }
  }
}

function launch(s:Simulation,e:Enemy,g:Salvo){
  for(let i=0;i<3*g.rows;i++){
    const {point,from,delay}=rocket(g,i);
    const h=s.launchArtillery(e.id,from,point,{style:'rocket',radius:RACK.radius,duration:delay/60,damage:g.rows===3?28:24});
    if(h)h.delay+=1/60; // The host updates hazards later in the same tick.
  }
  e.recoil=1;
}
function pursuit(s:Simulation,e:Enemy,op:Operation,g:Salvo){
  const h=op.thunder!,locks=h.locks!,n=locks.length;
  const slot=(op.tick-g.fire)/pursuitStep(n);
  if(Number.isInteger(slot)&&slot<pursuitCount(op.phase,n)){
    const target=s.targetPlayers().find(p=>p.id===locks[slot%n]);
    if(target){
      const side=slot%2?1:-1;
      const from=pursuitMount(g,slot);
      const angle=launchCourse(s,from,target,side,op.phase-1,true);
      h.guided.push({...from,source:e.id,target:target.id,slot,start:op.tick,armed:false,angle});
      cue(s,e,'seek',from);e.recoil=1;
    }
  }
  if(slot>pursuitCount(op.phase,n)-1&&!h.guided.length){
    g.end=op.tick;g.recover=g.end+RACK.cool;
  }
}
function returned(s:Simulation,op:Operation,e:Enemy,q:Seeker){
  const g=op.ranged!;
  op.thunder!.guided=[];g.end=op.tick;g.recover=g.end+RACK.stun;
  cue(s,e,'backfire',q);
  const damage=Math.min(e.hp,RACK.returnDamage);
  e.hp-=damage;s.creditDamage(q.target,damage);
  s.emit('hit',e,undefined,'roma',{source:q.target,target:e.id,damage,weapon:'backfire'});
  if(!e.hp)s.killEnemy(e,'roma',q.target);
}
export function advanceThunder(s:CoopSimulation,op:Operation){
  const h=op.thunder!;
  h.hits=h.hits.filter(q=>q.until>op.tick);
  if(h.guided.length)advanceSeekers(s,op,returned);
}
export function advanceRanged(s:Simulation,e:Enemy,op:Operation,g:Salvo){
  const t=op.tick;
  if(t<=g.fire)track(s,op,g);
  if(op.thunder!.locks){
    if(t>=g.fire&&t<g.end)pursuit(s,e,op,g);
  }else if(t===g.fire)launch(s,e,g);
  else if(t>g.fire&&t<=g.end){
    const inbound=s.hazards.find(h=>h.source===e.id&&h.artillery&&Math.abs(h.delay-.35)<.001);
    if(inbound)cue(s,e,'incoming',inbound);
  }
  if(t===g.end)cue(s,e,'feed');
  e.state=t<g.fire?'windup':t<g.end?'execute':'recover';
  e.stateTime=((t<g.fire?g.fire:t<g.end?g.end:g.recover)-t)/60;
  if(t<g.recover)return;
  delete op.thunder!.locks;delete op.ranged;
  // Let the crew see a complete pursuit before escort portals start opening.
  op.firstDone=e.attack>=2;e.state='move';
  op.next=t+42;
}
