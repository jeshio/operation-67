import { distance, DOCK, type Arsenal, type DockDriver } from './arsenal-shape';
import { dockTank, FUSE, type DockTank } from './factory-shape';
import type { Operation } from './operation';
import type { Enemy, Simulation, Tank } from './simulation';

function driver(a:Arsenal,t:number,p:Tank):DockDriver{
  const known=a.drivers.find(d=>d.id===p.id);
  if(known)return known;
  const d={id:p.id,x:p.x,z:p.z,stillSince:t,damage:[]};
  a.drivers.push(d);
  return d;
}

export function trackDrivers(a:Arsenal,t:number,crew:Tank[]){
  a.drivers=a.drivers.filter(d=>crew.some(p=>p.id===d.id));
  for(const p of crew){
    const d=driver(a,t,p);
    // Accumulate slow movement against an anchor, ignoring small bumps.
    if(distance(d,p)>.45){d.x=p.x;d.z=p.z;d.stillSince=t;}
    if(d.weak!==undefined&&t-d.weak>=DOCK.memory)delete d.weak;
    while(d.damage.length&&t-d.damage[0].at>=DOCK.memory)d.damage.shift();
  }
}

// Sabotage bypasses normal armour. Only actual lost HP counts for the carrier,
// while a disrupted assembly with no hull damage still interests the ram.
export function recordAttack(s:Simulation,source:number|undefined,amount:number,weak=false){
  const op=s.expedition?.operation;
  if(!op?.arsenal||!source)return;
  const p=s.targetPlayers().find(p=>p.id===source);
  if(!p)return;
  const d=driver(op.arsenal,op.tick,p);
  if(weak)d.weak=op.tick;
  if(amount<=0)return;
  const last=d.damage.at(-1);
  if(last&&op.tick-last.at<DOCK.groupHits)last.amount+=amount;
  else d.damage.push({at:op.tick,amount});
}

export function carrierTarget(a:Arsenal,e:Enemy,crew:Tank[]){
  let best:Tank|undefined,most=0;
  for(const p of crew){
    const dealt=a.drivers.find(d=>d.id===p.id)?.damage.reduce((n,h)=>n+h.amount,0)??0;
    if(!best||dealt>most||dealt===most&&distance(e,p)<distance(e,best)){
      best=p;most=dealt;
    }
  }
  return best;
}

export function dockTarget(s:Simulation,op:Operation,e:Enemy,kind:DockTank,visible:Tank[]){
  if(visible.length<2)return visible[0];
  const a=op.arsenal!,boss=s.enemies.find(q=>q.kind==='factory');
  let best:Tank|undefined,lowest=Infinity;
  for(const p of visible){
    const d=a.drivers.find(v=>v.id===p.id);
    const range=distance(e,p);
    let cost=range;
    switch(kind){
      case 'dockWelder':
        if(boss)cost=.35*range+distance(boss,p);
        break;
      case 'dockRam':
        if(boss&&d?.weak!==undefined)cost-=14;
        break;
      case 'dockRiveter':
        if(p.role==='artillery')cost-=9;
        if(d&&op.tick-d.stillSince>=DOCK.stationary)cost-=8;
        break;
      case 'dockBomb':{
        let neighbours=0,alone=true;
        for(const ally of visible)if(ally!==p){
          const gap=distance(ally,p);
          if(gap<7)alone=false;
          if(gap<=FUSE.range&&s.lineOfSight(p,ally))neighbours++;
        }
        cost-=neighbours?10+3*(neighbours-1):alone?5:0;
        break;
      }
    }
    // A second pursuer needs a reason to double up. A small preference for
    // the current pursuit keeps crossing drivers from swapping every frame.
    if(boss&&a.hot<=op.tick&&a.last?.id===p.id)cost+=2.5;
    for(const q of s.enemies)if(q!==e&&dockTank(q.kind)&&q.targetId===p.id)cost+=10;
    if(e.targetId===p.id)cost-=1.5;
    if(!s.lineOfSight(e,p))cost+=4;
    if(cost<lowest){best=p;lowest=cost;}
  }
  return best;
}
