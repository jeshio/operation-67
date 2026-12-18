import { worksFreight } from './arenas';
import { FACTORY, type Line } from './factory-shape';
import { DISC } from './melee-shape';
import type { Operation } from './operation';
import type { Point, Simulation } from './simulation';
import { segmentCircle } from './tank-shape';
import { boiler, canSwitch, feed, generator, panel, partition, spans, trialCart, WORKS } from './works-shape';

function cue(s:Simulation,p:Point,weapon:string){
  s.emit('scenery',p,undefined,'factory',{weapon});
}
export function prepareWorks(s:Simulation,op:Operation){
  // The old crate stood across the exit of the western production line.
  // Demolition opens the north aisle. The old pocket at (-5,-10) had
  // neither a way in for the chassis nor a line for the tether.
  s.obstacles=s.obstacles.filter(o=>o.id!==313&&(s.wave<35||o.id!==306)&&(o.id<350||o.id>352));
  // Only surviving freight becomes solid again. A cleared lane must stay
  // open even if a driver ends the fight in the container's footprint.
  if(s.wave===35||s.wave===36)for(const o of s.obstacles){
    const freight=worksFreight.find(box=>box.id===o.id);
    if(!freight)continue;
    o.kind=s.wave===35?'crate':'cover';
    o.hp=s.wave===35?freight.hp:Infinity;
  }
  op.works!.spans.forEach((state,i)=>{if(state!==-1)s.obstacles.push(partition(i));});
  if(s.capture)Object.assign(s.capture,{x:0,z:1.5,name:s.wave===32?'Перекрёсток':'Узел подачи'});
}
function drop(s:Simulation,op:Operation,i:number){
  op.works!.spans[i]=op.tick+WORKS.fall;
  cue(s,spans[i],'beam-cut');
}
export function cutSupport(s:Simulation,a:Point,b:Point){
  const op=s.expedition?.operation;
  if(s.wave!==35||!op?.works)return;
  for(const i of [0,1]){
    const p=spans[i];
    if(op.works.spans[i]===0&&segmentCircle(a,b,p,DISC.radius+.36)!==undefined&&s.lineOfSight(b,p,0))drop(s,op,i);
  }
}
function impact(s:Simulation,op:Operation,i:number){
  const w=op.works!,p=spans[i];
  w.spans[i]=-1;
  s.obstacles=s.obstacles.filter(o=>o.id!==350+i);
  for(const e of s.enemies){e.path=[];e.pathTimer=0;}
  cue(s,p,'beam-down');
  if(i===2)return;
  const under=(q:Point,r:number)=>Math.hypot(Math.max(0,Math.abs(p.x-q.x)-4.2),Math.max(0,Math.abs(p.z-q.z)-.8))<=r;
  for(const t of s.targetPlayers())if(under(t,.64))s.damageTank(t,24,undefined,'beam');
  const saw=s.enemies.find(e=>e.kind==='saw');
  if(!saw||!under(saw,1.65))return;
  w.jamUntil=op.tick+WORKS.jam;
  delete op.melee;
  op.firstDone=true;saw.state='recover';saw.stateTime=WORKS.jam/60;
  cue(s,saw,'jam');
}
// Separate these from player damage. A machine stopped here has never entered
// the enemy list and cannot grant kills, splash credit or a second reward.
export function stopLine(s:Simulation,l:Line){
  if(l.result!=='pending')return;
  l.hits=2;l.result='stopped';
  s.remainingToSpawn--;s.spawnIndex++;
  s.expedition!.operation!.production!.stopped++;s.score+=100;
}
export function resetControls(op:Operation){
  if(op.works)Object.assign(op.works,{held:0,switched:0,hits:0,hotUntil:0});
}
export function advanceWorks(s:Simulation,op:Operation){
  const w=op.works!;
  if(s.wave===34&&op.tick===120)drop(s,op,2);
  for(const [i,due] of w.spans.entries())if(due===op.tick)impact(s,op,i);
  if(canSwitch(s.wave,op)){
    const present=s.targetPlayers().some(p=>Math.hypot(p.x-panel.x,p.z-panel.z)<=WORKS.radius);
    w.held=present?w.held+1:0;
    if(w.held===WORKS.hold){
      w.switched=op.tick;cue(s,panel,'reverse');
    }
  }else if(!w.switched)w.held=0;
  if(s.wave!==40||!w.switched||op.tick!==w.switched+WORKS.divert)return;
  const right=feed(op,-1);
  if(!right)return;
  stopLine(s,right);w.hotUntil=op.tick+WORKS.hot;
  const cycle=op.production!.cycle!;
  cycle.recover=Math.max(cycle.recover,w.hotUntil);
  cue(s,boiler,'overheat');
}
export interface WorkHit {time:number; index:number}
export function workHit(wave:number,op:Operation,from:Point,to:Point,r:number):WorkHit|undefined{
  if(!op.works||op.settled)return;
  if(wave===40){
    const l=feed(op,1);
    if(!l||op.tick>l.start+FACTORY.build)return;
    const time=segmentCircle(from,to,generator,.79+r);
    if(time!==undefined)return {time,index:0};
  }else if(wave===39){
    let result:WorkHit|undefined;
    for(const index of [0,1]){
      const q=trialCart(wave,op,index);
      if(!q)continue;
      const time=segmentCircle(from,to,q,.73+r);
      if(time!==undefined&&(!result||time<result.time))result={time,index};
    }
    return result;
  }
}
export function hitWork(s:Simulation,hit:WorkHit){
  const op=s.expedition!.operation!,w=op.works!;
  if(s.wave===39){
    const p=trialCart(s.wave,op,hit.index);
    if(p){
      w.caught|=1<<hit.index;cue(s,p,'snap');
    }
  }else{
    const l=feed(op,1);
    if(!l)return;
    w.hits++;
    if(w.hits===2)stopLine(s,l);
    cue(s,generator,w.hits===2?'snap':'dent');
  }
}
export function workStrike(s:Simulation,p:Point){
  const op=s.expedition?.operation;
  const hit=op?.works&&workHit(s.wave,op,p,p,0);
  if(!hit)return false;
  hitWork(s,hit);return true;
}
