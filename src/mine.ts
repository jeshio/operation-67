import type { CoopSimulation } from './coop';
import type { Operation } from './operation';
import type { Point, Simulation } from './simulation';
import { blockadePassages, occupied, restorePassages } from './passages';
import { cutVisePower } from './vise';
import { CONFIG, type Obstacle } from './config';
import { obstacleClearance, segmentCircle } from './tank-shape';
import { GRID, pulseLeft, inLane, anchors, eastPillar, cargoMask, drops, junction, lift, loose, MINE, partition, relays, cleared, seam, seamMask, under, unlocked } from './mine-shape';

const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
function signal(s:Simulation,p:Point,weapon:string){
  s.emit('scenery',p,undefined,s.wave<=55?'barrier':'drill',{weapon});
}
function invalidate(s:Simulation){
  for(const e of s.enemies){e.path=[];e.pathTimer=0;}
}
export function prepareMine(s:CoopSimulation,op:Operation){
  // On 55 the central cut and both return lanes fit the deployed Barrier.
  // Open the centre and the northeast for the 7.10 m hull on wave 60.
  // Both load-bearing pillars (701, 702) and the western detour stay intact.
  s.obstacles=s.obstacles.filter(o=>!cleared(s.wave,o.id)&&!loose(o.id)&&o.id!==750&&o.id!==751);
  // The mine is shared until wave 60. Only restore a retracted section
  // when its footprint is clear at the end of the Blockade.
  if(s.wave===56)restorePassages(s,7,blockadePassages);
  if(s.wave===60)for(const o of s.obstacles)if(o.id===706)Object.assign(o,eastPillar);
  op.mine!.rock=0;
  if(s.life)s.life.holds=[];
  if(s.capture)Object.assign(s.capture,s.wave===52?junction:lift,{name:s.wave===52?'Развилка':'Подъёмник'});
  for(const i of [0,1]){
    if(!(seamMask(s.wave)&(1<<i)))continue;
    const o=seam(i);
    if(occupied(s,o))continue;
    op.mine!.rock|=1<<i;s.obstacles.push(o);
  }
}
export function tunnelEntry(s:Simulation,r:number,players:Point[],occupied:Point[]){
  if(s.wave!==52&&s.wave!==53&&s.wave!==56&&s.wave!==58)return;
  const side=s.spawnIndex%2?1:-1;
  const sites=s.wave===56?[{x:side*1.35,z:-3.8},{x:side*6.7,z:-5}]:
    [{x:side*11.8,z:1.25},{x:side*15,z:-3},{x:side*14,z:6.7}];
  return sites.find(p=>players.every(q=>distance(p,q)>6)&&occupied.every(q=>distance(p,q)>2.8)&&
    (!s.capture||distance(s.capture,p)>r+3)&&s.walkable(p.x,p.z,r));
}
export function clearLine(s:Simulation,op:Operation,i:number,cut=false){
  const w=op.mine!;
  if(w.lines[i]<=0)return;
  w.lines[i]=cut?-1:0;
  s.obstacles=s.obstacles.filter(o=>o.id!==750+i);
  if(cut&&op.vise)cutVisePower(s,op,i);
  invalidate(s);signal(s,relays[i],cut?'relay-cut':'wall-down');
}
export function clearWalls(s:Simulation,op:Operation){
  for(const i of [0,1])clearLine(s,op,i);
}
function close(s:CoopSimulation,op:Operation,i:number){
  const o=partition(i);
  if(occupied(s,o))return clearLine(s,op,i);
  // Verify an actual hull-width detour between opposite faces with the other
  // wall in place. findPath may return a partial route, so check the last leg.
  s.obstacles.push(o);
  const a={x:o.x,z:o.z-1.5},b={x:o.x,z:o.z+1.5},r=CONFIG.player.radius;
  const path=s.findPath(a,b,r);
  if(!path.length||!s.canDrive(path.at(-1)!,b,r))return clearLine(s,op,i);
  invalidate(s);signal(s,o,'wall-on');
}
function pulse(s:Simulation,i:number){
  const wall=partition(i);
  signal(s,wall,'grid-pulse');
  for(const p of s.targetPlayers())if(inLane(s,p,wall))
    s.damageTank(p,GRID.damage,undefined,'barrier',{x:0,z:wall.z-p.z});
}
function lines(s:CoopSimulation,op:Operation){
  const w=op.mine!,t=op.tick,boss=s.wave===55;
  if(boss&&!s.enemies.some(e=>e.kind==='barrier')&&!s.portals.some(e=>e.kind==='barrier'))return;
  const warn=(i:number)=>{
    if(w.lines[i]!==0)return;
    w.lines[i]=t;signal(s,relays[i],'wall-warn');
  };
  if((!w.next&&t>=(boss?1:MINE.tutorial))||(boss&&t===w.next)){
    const first=w.cycle%2;
    warn(w.lines[first]===-1?1-first:first);
    w.cycle++;w.next=t+MINE.interval;
  }
  if(boss&&op.phase===2&&t===w.next-MINE.interval+MINE.stagger)warn(w.cycle%2);
  for(const [i,start] of w.lines.entries()){
    if(start<=0)continue;
    const age=t-start;
    if(age===MINE.warning)close(s,op,i);
    if(boss&&pulseLeft(op,i)===0)pulse(s,i);
    if(s.wave!==53&&age===MINE.warning+MINE.active)clearLine(s,op,i);
  }
}
export function shatter(s:Simulation,o:Obstacle){
  const op=s.expedition?.operation;
  if(!op?.mine||!loose(o.id)||!(op.mine.rock&(1<<(o.id-752))))return;
  op.mine.rock&=~(1<<(o.id-752));
  s.obstacles=s.obstacles.filter(q=>q.id!==o.id);
  invalidate(s);signal(s,o,'seam-break');
}
export function drillRock(s:Simulation,p:Point,r:number){
  for(const o of s.obstacles)if(loose(o.id)&&obstacleClearance(p.x,p.z,o)<=r)shatter(s,o);
}
function collapse(s:Simulation,op:Operation,i:number){
  const w=op.mine!,p=drops[i],source=w.operators[i];
  w.loads[i]=-op.tick;w.operators[i]=0;
  signal(s,p,'rockfall');
  if(s.wave===59)return;
  for(const t of s.targetPlayers())if(under(t,i,CONFIG.player.radius))s.damageTank(t,26,undefined,'rockfall');
  const e=s.enemies.find(e=>e.kind==='drill');
  if(!e||e.excavator?.buried||!under(e,i))return;
  const damage=Math.min(e.hp,e.maxHp*.08);
  e.hp-=damage;s.creditDamage(source,damage);
  s.emit('hit',e,undefined,'roma',{source,target:e.id,damage,weapon:'rockfall'});
  if(e.hp<=0)s.killEnemy(e,'roma',source);
}
export function advanceMine(s:CoopSimulation,op:Operation){
  if(s.wave>=53&&s.wave<=55&&!op.issued)lines(s,op);
  for(const [i,due] of op.mine!.loads.entries())if(due===op.tick)collapse(s,op,i);
}
export function mineHit(wave:number,op:Operation,a:Point,b:Point,r:number){
  if(op.settled||op.issued)return;
  const w=op.mine!,cargo=cargoMask(wave);
  if(cargo&&!unlocked(wave,op))return;
  let best:{index:number;time:number}|undefined;
  for(const i of [0,1]){
    if(cargo?!(cargo&(1<<i))||w.loads[i]!==0:w.lines[i]<=0)continue;
    const p=cargo?anchors[i]:relays[i];
    const time=segmentCircle(a,b,p,r+(cargo?MINE.pin:MINE.reach));
    if(time!==undefined&&(!best||time<best.time))best={index:i,time};
  }
  return best;
}
export function hitMine(s:Simulation,i:number,source:number){
  const op=s.expedition!.operation!,w=op.mine!;
  if(cargoMask(s.wave)){
    if(w.loads[i]!==0)return;
    w.loads[i]=op.tick+MINE.fall;w.operators[i]=source;
    signal(s,anchors[i],'pin-shot');
  }else clearLine(s,op,i,true);
}
export function mineStrike(s:Simulation,p:Point,source:number){
  const op=s.expedition?.operation;
  if(!op?.mine)return false;
  const hit=mineHit(s.wave,op,p,p,0);
  if(!hit)return false;
  hitMine(s,hit.index,source);return true;
}
