import { azimuth, beams, bearing, CORE, pattern, port, ringTouches, safeGap, signed, spans, touches, warnings,
  type Strike } from './citadel-shape';
import { disabled, launchDistance } from './launch-shape';
import { offset } from './melee-shape';
import type { Operation } from './operation';
import type { Enemy, Point, Simulation, Tank } from './simulation';
import { shells } from './attack-capacity';
import { CONFIG, BALANCE } from './config';
import { bossScale } from './waves';

function cue(s:Simulation,e:Enemy,weapon:string){
  s.emit('scenery',e,undefined,'citadel',{source:e.id,weapon});
}
function aim(s:Simulation,a:Strike,p:Tank,sign:number){
  const angle=bearing(a.origin,p);
  if(a.kind!=='ring'){a.angle=angle;return;}
  // The nearest driver can reach the centre of the opening without a dash.
  // Standing still is safe when neither lateral approach has room.
  const d=launchDistance(p,a.origin);
  for(const u of [1,-1,.5,-.5,0]){
    const candidate=angle+sign*u*Math.min(.42,3.1/Math.max(d,1));
    const q=offset(a.origin,candidate,d);
    if(s.walkable(q.x,q.z,.67)&&s.canDrive(p,q,.64)){
      a.angle=signed(candidate);return;
    }
  }
  a.angle=angle;
}
function arc(s:Simulation,a:Strike,sign:number){
  // Limit the travelling edge if an obstruction intrudes on the inner orbit.
  let angle=0;
  for(let i=1;i<=30;i++){
    const turn=sign*i*Math.PI/60;
    if([0,1,2,3].some(j=>{
      const p=offset(a.origin,a.angle+turn+j*Math.PI/2,6);
      return !s.walkable(p.x,p.z,.7);
    }))break;
    angle=turn;
  }
  return angle;
}
export function startCore(s:Simulation,e:Enemy,op:Operation){
  const f=op.fort!,start=op.tick;
  if(start<op.next)return;
  const target=s.targetPlayers().sort((a,b)=>launchDistance(a,e)-launchDistance(b,e))[0];
  if(!target)return;
  if(f.stage!==op.phase){f.stage=op.phase;f.since=start;f.series=0;}
  const kind=pattern(op.phase,f.series+1),lock=start+CORE.align,fire=lock+warnings[kind],end=fire+spans[kind];
  const a:Strike={kind,start,lock,fire,end,recover:end+CORE.open,hit:[],angle:0,sweep:0,
    source:e.id,target:target.id,origin:{x:e.x,z:e.z}};
  if(s.bullets.length+shells(a,start)>CONFIG.limits.bullets
    ||s.hazards.length+(disabled(op,0)?1:2)>BALANCE.hazards)return;
  f.series++;
  aim(s,a,target,f.direction);
  if(kind==='turn')a.sweep=arc(s,a,f.direction);
  f.angle=a.angle;op.attack=a;e.attack++;e.targetId=target.id;e.angle=e.bodyAngle=0;e.state='windup';e.stateTime=(fire-start)/60;
  cue(s,e,kind);
}
function radar(s:Simulation,e:Enemy,op:Operation){
  const targets=s.targetPlayers(),first=targets[(e.attack-1)%targets.length];
  if(!first)return;
  const damaged=disabled(op,0),duration=damaged?2.2:1.5;
  if(s.hazards.length+(damaged?1:2)>BALANCE.hazards)return;
  const pair=targets.find(p=>launchDistance(p,first)>3.5);
  for(let j=0;j<(damaged?1:2);j++){
    let q:Point=j&&pair?pair:first;
    if(j&&!pair){
      for(const d of [0,Math.PI/2,-Math.PI/2,Math.PI]){
        const p=offset(first,bearing(e,first)+d,3.2);
        if(s.walkable(p.x,p.z,.4)){q=p;break;}
      }
    }
    s.launchArtillery(e.id,{x:e.x+(j?1:-1)*1.95,y:3.65,z:e.z},q,
      {style:'rocket',duration,radius:1.6,damage:CONFIG.enemy.citadel.damage*bossScale(s.wave).damage});
  }
  cue(s,e,'radar');
  op.next=op.tick+Math.round(duration*60)+27;
}
function reinforce(s:Simulation,e:Enemy,op:Operation){
  const f=op.fort!;
  const batch=disabled(op,2)?['light'] as const:['light','shooter'] as const;
  if(f.guards||s.enemies.length+s.portals.length+batch.length>s.pacing().maxActive)return;
  for(const kind of batch){
    if(s.queueEnemy(kind))f.guards++;
  }
  cue(s,e,'hangar');
  op.next=op.tick+144;
}
export function advanceCore(s:Simulation,e:Enemy,op:Operation,a:Strike){
  const t=op.tick,f=op.fort!;
  if(t<a.lock){
    const p=s.targetPlayers().find(p=>p.id===a.target);
    if(p)aim(s,a,p,f.direction);
    if(a.kind==='turn')a.sweep=arc(s,a,f.direction);
  }
  if(t===a.lock)cue(s,e,'target-lock');
  e.state=t<a.fire?'windup':t<a.end?'execute':'recover';
  e.stateTime=(t<a.fire?a.fire-t:t<a.end?a.end-t:a.recover-t)/60;
  f.angle=azimuth(a,t);
  if(t>=a.fire&&t<a.end){
    const damage=CONFIG.enemy.citadel.damage*bossScale(s.wave).damage;
    if(t===a.fire)cue(s,e,'core-fire');
    if(a.kind==='salvo'){
      const i=(t-a.fire)/CORE.step;
      if(Number.isInteger(i)&&i<4){
        const tip=port(a.origin,a.angle,i);
        s.shoot(e,'enemy',damage,false,'citadel-shell',a.angle+i*Math.PI/2,undefined,tip);
      }
    }else{
      const rays=a.kind==='ring'?[]:beams(s,a,t);
      for(const p of s.targetPlayers()){
        if(a.hit.includes(p.id))continue;
        if(a.kind==='ring'?!ringTouches(a,t,p):!rays.some(ray=>touches(ray,p)))continue;
        a.hit.push(p.id);
        s.damageTank(p,damage,e.id,'citadel',{x:e.x-p.x,z:e.z-p.z});
      }
    }
  }
  if(t===a.end)cue(s,e,'core-open');
  if(t===a.recover-42&&a.kind==='ring')cue(s,e,'release');
  if(t<a.recover)return;
  if(a.kind==='ring')for(const p of s.targetPlayers()){
    if(launchDistance(e,p)<7.8&&!safeGap(a,p))s.pushTank(e,p,{x:p.x-e.x,z:p.z-e.z},'release');
  }
  e.state='move';op.firstDone=true;f.direction*=-1;
  delete op.attack;
  if(op.phase===2&&!f.guards)reinforce(s,e,op);
  else if(!op.pending)radar(s,e,op);
}
