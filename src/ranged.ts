import { aimOrbital, delayFlank, orbital } from './polar';
import { POLAR } from './polar-shape';
import { sizes } from './boss-size';
import { shells } from './attack-capacity';
import { CONFIG, BALANCE } from './config';
import { advanceKnockback } from './knockback';
import { offset } from './melee-shape';
import type { Operation } from './operation';
import { FAN, GATE, RACK, fanDelay, fanOrder, fanRay, gateShot, localPoint, pulseLanes, redirect, rocket,
  type Fan, type Gate, type Gunner, type Ranged, type Salvo } from './ranged-shape';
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
function pattern(s:Simulation,e:Enemy,p:Tank,op:Operation,kind:Gunner,angle:number):Ranged{
  const start=op.tick,base={start,source:e.id,target:p.id,origin:copy(e),angle};
  const advanced=op.variant>=2,split=op.phase===2,sign=e.attack%2?-1:1;
  if(kind==='squall'){
    const range=dist(e,p),fire=start+FAN.spin;
    const gap=[sign*1.55,-sign*1.55].find(x=>road(s,p,localPoint(e,angle,x,range)))??0;
    // A shifted opening must not still contain the tail of the previous pair.
    const shift=advanced&&split?-gap:0;
    const second=split?fire+FAN.length+fanDelay(range,shift):0;
    const end=(second||fire)+FAN.length;
    return {...base,kind,range,gap,shift,second,fire,end,recover:end+FAN.cool};
  }
  if(kind==='barrier'){
    const fire=start+GATE.lock;
    return {...base,kind,split,first:advanced?sign:0,delayed:false,fire,end:fire,recover:fire+GATE.open};
  }
  const special=!!op.polar&&orbital(op);
  const rows=split?(advanced?2:3):1,fire=start+RACK.lift+(special?POLAR.signal:0);
  const end=fire+RACK.flight+(rows-1)*RACK.step;
  return {...base,kind,rows,center:copy(p),fire,end,recover:end+RACK.cool,
    ...(special?{orbital:{returned:0,armed:false}}:{})};
}

export function approachRanged(s:Simulation,e:Enemy,op:Operation,kind:Gunner,dt:number){
  if(op.polar&&kind==='squall'&&op.firstDone&&delayFlank(s,e,op))return;
  const cfg=CONFIG.enemy[kind],radius=sizes[kind].radius;
  if(advanceKnockback(e,dt,radius,(x,z,r)=>s.walkable(x,z,r)))return;
  const players=s.targetPlayers().sort((a,b)=>dist(e,a)-dist(e,b));
  const p=kind==='hail'?players[0]:players.find(t=>s.lineOfSight(e,t))??players[0];
  if(!p)return;
  const d=dist(e,p),a=bearing(e,p),step=dt*(kind==='barrier'?1.25:3.8);
  e.angle+=Math.max(-step,Math.min(step,delta(e.angle,a)));
  e.bodyAngle=e.angle;
  const far=kind==='barrier'?GATE.range:cfg.range;
  if(d>far||kind!=='hail'&&!s.lineOfSight(e,p)){
    s.steer(e,p,dt);return;
  }
  const close=kind==='squall'?5:kind==='hail'?7:4;
  if(d<close||op.tick<op.next){
    const side=e.attack%2?1:-1;
    for(const turn of [0,side*.72,-side*.72,side*1.4,-side*1.4]){
      const goal=offset(e,a+(d<close?Math.PI:side*1.82)+turn,1.2);
      if(!s.walkable(goal.x,goal.z,radius)||!s.canDrive(e,goal,radius+.05))continue;
      s.steer(e,goal,dt);return;
    }
    if(op.tick<op.next||kind==='squall'&&d<4)return;
  }
  if(Math.abs(delta(e.angle,a))>step)return;
  const g=pattern(s,e,p,op,kind,a);
  if(s.bullets.length+shells(g,op.tick)>CONFIG.limits.bullets||
    g.kind==='hail'&&s.hazards.length+3*g.rows>BALANCE.hazards)return;
  op.ranged=g;
  e.bodyAngle=e.angle=a;e.attack++;e.targetId=p.id;e.target=copy(p);
  e.state='windup';e.stateTime=(g.fire-op.tick)/60;
  cue(s,e,g.kind==='hail'&&g.orbital?'orbital':'prime');
}

function burst(s:Simulation,e:Enemy,f:Fan,t:number,damage:number){
  const second=!!f.second&&t>=redirect(f);
  if(second&&t===redirect(f))cue(s,e,'prime');
  const age=t-(second?f.second:f.fire);
  if(age<0||age>=FAN.length||age%FAN.step)return;
  const ray=fanRay(f,fanOrder[Math.floor(age/(2*FAN.step))],second);
  s.shoot(e,'enemy',damage,false,e.kind,ray.angle,undefined,ray.tip);
}
function repel(s:Simulation,e:Enemy,g:Gate,t:number,damage:number){
  const age=t-g.fire;
  if(!age){
    cue(s,e,'repel');
    for(const p of s.targetPlayers()){
      const dx=p.x-e.x,dz=p.z-e.z,c=Math.cos(g.angle),sn=Math.sin(g.angle);
      const x=dx*c-dz*sn,z=dx*sn+dz*c;
      if(z<0||z>GATE.range||!pulseLanes(g).some(l=>Math.abs(x-l.x)<=l.width/2)||!s.lineOfSight(e,p))continue;
      s.pushTank(e,p,{x:sn,z:c},'barrier');
    }
  }
  if(age===24||age===54){
    s.shoot(e,'enemy',damage,false,e.kind,g.angle,undefined,gateShot(g,age===24?-1:1));
  }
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
export function advanceRanged(s:Simulation,e:Enemy,op:Operation,g:Ranged){
  const t=op.tick,damage=CONFIG.enemy[g.kind].damage*bossScale(s.wave).damage;
  if(g.kind==='hail'&&g.orbital){
    aimOrbital(s,op,g);
    if(t===g.fire-RACK.lift)lockSalvo(s,g);
  }
  if(g.kind==='squall')burst(s,e,g,t,damage);
  else if(g.kind==='barrier')repel(s,e,g,t,damage);
  else if(t===g.fire)launch(s,e,g,damage);
  else if(t>g.fire&&t<=g.end){
    const inbound=s.hazards.find(h=>h.source===e.id&&h.artillery&&Math.abs(h.delay-.35)<.001);
    if(inbound)cue(s,e,'incoming',inbound);
  }
  if(t===g.end&&g.kind!=='barrier')cue(s,e,'vent');
  e.state=t<g.fire?'windup':t<g.end?'execute':'recover';
  e.stateTime=((t<g.fire?g.fire:t<g.end?g.end:g.recover)-t)/60;
  if(t<g.recover)return;
  delete op.ranged;op.firstDone=true;e.state='move';
  op.next=t+(g.kind==='barrier'?0:g.kind==='hail'?65:43);
}
