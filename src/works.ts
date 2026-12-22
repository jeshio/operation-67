import { coil, cylinders, pressMissed } from './foundry-shape';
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
  if(op.foundry){
    // Start together outside the rail bed, clear of the overhead cranes.
    const crew=s.targetPlayers();
    crew.forEach((p,i)=>Object.assign(p,{x:(i-(crew.length-1)/2)*3,z:-5.25}));
    // Keep the district's opened spans. Free the rail bed and the four feed lanes.
    s.obstacles=s.obstacles.filter(o=>[305,307].includes(o.id));
    for(const [i,[x,z,w,d]] of [[-17,-3,4,2],[17,-3,4,2],[-17,6,5,2],[17,6,5,2],
        [-5,-10,4,1.6],[5,-10,4,1.6],[-11,-16,5,1.5],[11,-16,5,1.5],[-23,10,2,6],[23,10,2,6]].entries()){
      if(s.targetPlayers().some(p=>Math.abs(p.x-x)<w/2+1&&Math.abs(p.z-z)<d/2+1))continue;
      s.obstacles.push({x,z,w,d,id:360+i,kind:i>=8?'cover':'crate',hp:i>=8?Infinity:136});
    }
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
  const under=(q:Point,r:number)=>Math.hypot(Math.max(0,Math.abs(p.x-q.x)-WORKS.halfLength),Math.max(0,Math.abs(p.z-q.z)-WORKS.halfWidth))<=r;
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
    let first:WorkHit|undefined;
    if(l&&op.tick<=l.start+(l.frames??FACTORY.build)){
      const time=segmentCircle(from,to,generator,.79+r);
      if(time!==undefined)first={time,index:0};
    }
    const a=op.foundry;
    if(a?.pull&&a.pull>op.tick){
      const time=segmentCircle(from,to,coil,.77+r);
      if(time!==undefined&&(!first||time<first.time))first={time,index:-1};
    }
    const press=a?.zones.find(z=>pressMissed(z,op.tick));
    if(press)for(const p of cylinders(press)){
      const time=segmentCircle(from,to,p,.68+r);
      if(time!==undefined&&(!first||time<first.time))first={time,index:-2};
    }
    for(const q of a?.scrap??[])if(!q.carrier){
      const time=segmentCircle(from,to,q,.72+r);
      if(time!==undefined&&(!first||time<first.time))first={time,index:q.id};
    }
    return first;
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
  if(op.foundry&&hit.index){
    const a=op.foundry,e=s.enemies.find(v=>v.kind==='factory');
    if(hit.index===-1&&e&&a.pull>op.tick){
      a.pull=0;a.hot=op.tick+120;a.broken=op.tick+480;
      cue(s,coil,'shear');cue(s,e,'overheat');
      s.hurtEnemy(e,110,e,'roma',undefined,'overload',false);
      return;
    }
    if(hit.index===-2&&e){
      const press=a.zones.find(z=>pressMissed(z,op.tick));
      if(press){
        a.zones=a.zones.filter(z=>z!==press);cue(s,press,'shear');
        s.hurtEnemy(e,125,e,'roma',undefined,'collapse',false);
      }
      return;
    }
    const q=a.scrap.find(v=>v.id===hit.index);
    if(q&&!--q.hp){
      a.scrap=a.scrap.filter(v=>v!==q);cue(s,q,'snap');
      if(e&&a.pull>op.tick&&Math.hypot(e.x-q.x,e.z-q.z)<10){
        a.pull=0;a.hot=op.tick+140;a.broken=op.tick+390;cue(s,e,'overheat');
        s.hurtEnemy(e,150,e,'roma',undefined,'overload',false);
      }
    }
    return;
  }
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
