import type { CoopSimulation } from './coop';
import type { Operation } from './operation';
import type { Point, Simulation } from './simulation';
import { segmentCircle } from './tank-shape';
import { BASE, baseState, launchDistance, mechanisms, shortcut, systems, unlockedBase } from './launch-shape';

export const demoGate={id:850,x:-6,z:3,w:1,d:3.8,hp:Infinity,kind:'cover' as const};
export const reservedBase=(id:number)=>id===3000||id===3001||id===813||id===814||id===815||id===816;
function cue(s:Simulation,p:Point,weapon:string){
  s.emit('scenery',p,undefined,'citadel',{weapon});
}
export function prepareLaunch(s:CoopSimulation,op:Operation,prev?:Operation){
  const inherit=s.wave>=66&&prev?.base?.round===s.campaignRound;
  const down=inherit?prev!.base!.down:0;
  const base=op.base=baseState(s.campaignRound,down,2+2*s.peak);
  op.objects=mechanisms(base);
  s.obstacles=s.obstacles.filter(o=>!reservedBase(o.id)&&o.id!==850&&
    (s.wave!==67||![802,803,804].includes(o.id)));
  if(s.capture)Object.assign(s.capture,{x:0,z:4.65,name:'Узел разведки'});
  if(s.wave===63){
    if(s.lootParticipants().some(p=>Math.abs(p.x+6)<1.22&&Math.abs(p.z-3)<2.65))base.opened=1;
    else s.obstacles.push({...demoGate});
  }
  if(s.wave===67){
    // The core deploys on the launch table. Clear the centre before the portal
    // and keep the ordinary walkable bypass on both sides of the fortress.
    for(const m of s.members.values())if(m.present&&Math.hypot(m.tank.x,m.tank.z)<7){
      const a=Math.atan2(m.tank.x,m.tank.z);
      s.spawn(m,m.tank.hp,{x:9*Math.sin(a),z:9*Math.cos(a)});
    }
    for(const p of s.pickups)if(Math.hypot(p.x,p.z)<5)Object.assign(p,s.landingSpot({x:0,z:8},2,0));
  }
}
function atPanel(s:CoopSimulation,p:Point){
  return [...s.members.values()].some(m=>m.present&&m.connected&&!m.away&&m.tank.hp>0&&launchDistance(m.tank,p)<=BASE.radius);
}
export function advanceLaunch(s:CoopSimulation,op:Operation){
  const b=op.base!;
  if(s.wave===63&&!b.opened){
    b.demo=atPanel(s,shortcut)?b.demo+1:0;
    if(b.demo===BASE.hold){
      b.opened=op.tick;s.obstacles=s.obstacles.filter(o=>o.id!==850);
      for(const e of s.enemies){e.pathTimer=0;e.path=[];}
      cue(s,shortcut,'unlock');
    }
  }
  if(s.wave!==65||b.closed)return;
  for(const [i,o] of op.objects.entries()){
    if(!o.hp||o.activeUntil>op.tick)continue;
    if(o.activeUntil){o.activeUntil=0;cue(s,o,'lock-base');}
    o.held=atPanel(s,systems[i].panel)?o.held+1:0;
    if(o.held===BASE.hold){
      o.activeUntil=op.tick+BASE.open;o.held=0;cue(s,o,'unlock');
    }
  }
}
// Called after projectile resolution and the last-player death check, but
// before a portal can materialise on the final tick.
export function secureLaunch(s:CoopSimulation,op:Operation){
  const b=op.base!;
  if(b.closed||op.tick<BASE.limit&&b.down!==7)return;
  b.closed=op.tick;
  for(const o of op.objects){o.held=0;o.activeUntil=0;}
  s.remainingToSpawn=0;s.portals=[];
  cue(s,s.targetPlayers()[0],'secured');
}
export function systemHit(op:Operation,a:Point,b:Point,r:number){
  if(!op.base||op.base.closed||op.settled)return;
  let best:{time:number;index:number}|undefined;
  for(const [index,o] of op.objects.entries()){
    if(!unlockedBase(op,index))continue;
    const time=segmentCircle(a,b,o,BASE.hit+r);
    if(time!==undefined&&(!best||time<best.time))best={time,index};
  }
  return best;
}
export function hitSystem(s:Simulation,index:number){
  const op=s.expedition!.operation!,o=op.objects[index];
  if(s.wave!==65||!unlockedBase(op,index))return;
  if(--o.hp===0){
    o.activeUntil=0;op.base!.down|=1<<index;
    cue(s,o,'offline');
  }else cue(s,o,'system-hit');
}
export function systemStrike(s:Simulation,p:Point){
  const op=s.expedition?.operation;
  const hit=s.wave===65&&op&&systemHit(op,p,p,0);
  if(!hit)return false;
  hitSystem(s,hit.index);return true;
}
