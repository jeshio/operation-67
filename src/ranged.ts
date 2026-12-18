import { aimOrbital, orbital } from './polar';
import { POLAR } from './polar-shape';
import { sizes } from './boss-size';
import { CONFIG, BALANCE } from './config';
import { advanceKnockback } from './knockback';
import { offset } from './melee-shape';
import type { Operation } from './operation';
import { RACK, localPoint, rocket, type Salvo } from './ranged-shape';
import type { Enemy, Point, Simulation, Tank } from './simulation';
import { bossScale } from './waves';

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
function pattern(e:Enemy,p:Tank,op:Operation,angle:number):Salvo{
  const start=op.tick,base={start,source:e.id,target:p.id,origin:copy(e),angle};
  const advanced=op.variant>=2,split=op.phase===2;
  const special=!!op.polar&&orbital(op);
  const rows=split?(advanced?2:3):1,fire=start+RACK.lift+(special?POLAR.signal:0);
  const end=fire+RACK.flight+(rows-1)*RACK.step;
  return {...base,kind:'hail',rows,center:copy(p),fire,end,recover:end+RACK.cool,
    ...(special?{orbital:{returned:0,armed:false}}:{})};
}

export function approachRanged(s:Simulation,e:Enemy,op:Operation,dt:number){
  const radius=sizes.hail.radius;
  if(advanceKnockback(e,dt,radius,(x,z,r)=>s.walkable(x,z,r)))return;
  const players=s.targetPlayers().sort((a,b)=>dist(e,a)-dist(e,b));
  const p=players[0];
  if(!p)return;
  const d=dist(e,p),a=bearing(e,p),step=dt*3.8;
  e.angle+=Math.max(-step,Math.min(step,delta(e.angle,a)));
  e.bodyAngle=e.angle;
  if(d>CONFIG.enemy.hail.range){
    s.steer(e,p,dt);return;
  }
  const close=7;
  if(d<close||op.tick<op.next){
    const side=e.attack%2?1:-1;
    for(const turn of [0,side*.72,-side*.72,side*1.4,-side*1.4]){
      const goal=offset(e,a+(d<close?Math.PI:side*1.82)+turn,1.2);
      if(!s.walkable(goal.x,goal.z,radius)||!s.canDrive(e,goal,radius+.05))continue;
      s.steer(e,goal,dt);return;
    }
    if(op.tick<op.next)return;
  }
  if(Math.abs(delta(e.angle,a))>step)return;
  const g=pattern(e,p,op,a);
  if(s.hazards.length+3*g.rows>BALANCE.hazards)return;
  op.ranged=g;
  e.bodyAngle=e.angle=a;e.attack++;e.targetId=p.id;e.target=copy(p);
  e.state='windup';e.stateTime=(g.fire-op.tick)/60;
  cue(s,e,g.orbital?'orbital':'prime');
}

function lockSalvo(s:Simulation,g:Salvo){
  const p=s.targetPlayers().find(t=>t.id===g.target);
  if(p&&!g.orbital)g.center=copy(p);
  if(g.rows>1&&!g.orbital?.returned){
    const travel=RACK.spacing+RACK.radius+.42;
    const exits=g.rows===2?[travel,-travel].map(x=>localPoint(g.center,g.angle,x,0)):
      [travel,-travel].map(z=>localPoint(g.center,g.angle,0,z));
    if(!exits.some(exit=>road(s,g.center,exit))){
      g.rows=1;g.end=g.fire+RACK.flight;g.recover=g.end+RACK.cool;
    }
  }
}
function launch(s:Simulation,e:Enemy,g:Salvo,damage:number){
  if(!g.orbital)lockSalvo(s,g);
  for(let i=0;i<3*g.rows;i++){
    const {point,from,delay}=rocket(g,i);
    const h=s.launchArtillery(e.id,from,point,{style:'rocket',radius:RACK.radius,duration:delay/60,damage});
    // updateHazards runs later in the very same host step.
    if(h)h.delay+=1/60;
  }
  e.recoil=1;
}
export function advanceRanged(s:Simulation,e:Enemy,op:Operation,g:Salvo){
  const t=op.tick,damage=CONFIG.enemy[g.kind].damage*bossScale(s.wave).damage;
  if(g.orbital){
    aimOrbital(s,op,g);
    if(t===g.fire-RACK.lift)lockSalvo(s,g);
  }
  if(t===g.fire)launch(s,e,g,damage);
  else if(t>g.fire&&t<=g.end){
    const inbound=s.hazards.find(h=>h.source===e.id&&h.artillery&&Math.abs(h.delay-.35)<.001);
    if(inbound)cue(s,e,'incoming',inbound);
  }
  if(t===g.end)cue(s,e,'vent');
  e.state=t<g.fire?'windup':t<g.end?'execute':'recover';
  e.stateTime=((t<g.fire?g.fire:t<g.end?g.end:g.recover)-t)/60;
  if(t<g.recover)return;
  delete op.ranged;op.firstDone=true;e.state='move';
  op.next=t+65;
}
