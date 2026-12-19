import { distance, bearing, wrap } from './arsenal-shape';
import { bay, bombLimit, capacity, FACTORY, interceptPad, type Batch, type Line } from './factory-shape';
import { allyBox, assaultUnit, capturable, chassis, escortLimit, exitPoint, hatchCooldown, hatchStart, hatchTime,
  liveLimit, manifest, MILL, ports, type Benefit, type Foundry } from './foundry-shape';
import type { Operation } from './operation';
import type { Enemy, Point, Simulation } from './simulation';
import { obstacleClearance } from './tank-shape';
import { resetControls, stopLine } from './works';

export function millCue(s:Simulation,p:Point,weapon:string){
  s.emit('scenery',p,undefined,'factory',{weapon});
}
export function startOrder(s:Simulation,e:Enemy,op:Operation){
  const t=op.tick,f=op.production!,a=op.foundry!;
  const g=f.cycle;
  if(g){
    g.origin={x:e.x,z:e.z};
    if(t<g.recover)return;
    resetControls(op);delete f.cycle;op.firstDone=true;op.next=t+(a.boost>t?1:MILL.travel);
  }
  // Keep three batches for the forge even after a long first phase, plus
  // one final fuse per pair of crew members inside the wave's budget.
  const available=s.remainingToSpawn-Math.ceil(s.peak/2)-(op.phase===1?MILL.reserve:0);
  if(op.phase===3||t<op.next||f.batches>=capacity(3,s.peak)||available<=0)return;
  const heavy=op.phase===2&&!a.heavy&&a.steel>=2;
  const n=Math.min(heavy?1:MILL.lines,available);
  if(heavy){a.steel-=2;a.heavy=true;}
  const fast=!heavy&&a.boost>t;
  const lines=manifest(t,f.batches++,s.peak,a.seed,fast,heavy,n);
  const end=Math.max(...lines.map(l=>l.start+l.frames!));
  f.cycle={kind:'batch',mill:true,stage:op.phase,crew:s.peak,fast,heavy,origin:{x:e.x,z:e.z},source:e.id,
    angle:Math.PI,start:t,end,recover:end+MILL.cool,lines};
  millCue(s,e,heavy?'heavy-order':'conveyor');
}
export function openDoor(s:Simulation,e:Enemy,port:number){
  const p=exitPoint(e,port);
  return s.walkable(p.x,p.z,1)&&s.targetPlayers().every(q=>distance(p,q)>4.5)&&
    s.enemies.every(q=>q===e||distance(p,q)>2.2);
}
// Side workshops rebuild a small escort independently of the finite conveyor
// orders. Rebuilt units never spend wave slots or turn into loot or scrap.
export function reinforce(s:Simulation,e:Enemy,op:Operation){
  const a=op.foundry!,t=op.tick,f=op.production!,crew=s.peak;
  if(t<a.nextHatch||t<(a.free?a.free+MILL.breakout:a.born+hatchStart))return;
  // At meltdown use the last paid fuses first. Only replace a lost bomb
  // after that stock runs out, respecting the same limit on live fuses.
  if(a.panic&&(s.remainingToSpawn>0&&f.built.length<capacity(3,crew)||
      s.enemies.filter(q=>q.kind==='dockBomb').length>=bombLimit(crew))){
    delete a.hatch;return;
  }
  const count=s.enemies.length-1;
  const busy=f.cycle?.kind==='batch'&&!f.cycle.heavy&&f.cycle.lines.some(l=>l.result==='pending'&&!l.upgrade);
  const limit=escortLimit(crew);
  if(a.hatch){
    const {at,port,kind}=a.hatch;
    if(t<at)return;
    delete a.hatch;
    if(count>=limit||s.enemies.length+s.portals.length>=s.pacing().maxActive||!openDoor(s,e,port)){
      a.nextHatch=t+12;return;
    }
    const unit=s.createEnemy(kind,exitPoint(e,port));
    unit.rebuilt=true;unit.cooldown=.9;
    unit.angle=unit.bodyAngle=wrap(e.bodyAngle+ports[port].side*Math.PI/2);
    a.rebuilt++;s.enemies.push(unit);millCue(s,unit,a.panic?'fuse':'motor');
    a.nextHatch=t+hatchCooldown(crew,!!busy);
    return;
  }
  if(count>=(busy?limit-2:limit))return;
  // Try all four doors. The chase can pin both rear exits against crates.
  const port=ports.map((_,i)=>(i+a.rebuilt)%ports.length).find(i=>openDoor(s,e,i));
  if(port===undefined){a.nextHatch=t+18;return;}
  const guards=s.enemies.filter(q=>q.kind==='bastion').length;
  const protect=guards<2&&(guards===0||count>=3)&&a.rebuilt%2===0;
  const kind=a.panic?'dockBomb':protect?'bastion':assaultUnit(a.rebuilt,a.seed);
  a.hatch={port,kind,at:t+hatchTime};
}
function reward(s:Simulation,op:Operation,g:Batch,l:Line){
  const a=op.foundry!,p=interceptPad(l);
  const kind=l.upgrade==='plate'?'cover':l.upgrade==='repair'?'clinic':l.upgrade?'turret':'tank';
  const b:Benefit={kind,id:380+a.captured,until:op.tick+720,angle:0,shot:0,...p};
  if(kind==='cover'){
    // Never create solid armour over a driver. Try the opposite side of the pad.
    const z=[p.z+2.2,p.z-2.2].find(z=>{
      const box=allyBox({...b,z});
      return s.walkable(b.x,z,1.95)&&![...s.targetPlayers(),...s.enemies,...s.portals].some(q=>obstacleClearance(q.x,q.z,box)<1.4);
    });
    if(z===undefined)return;
    b.z=z;s.obstacles.push(allyBox(b));
  }
  a.captured++;a.allies.push(b);
  stopLine(s,l);millCue(s,bay(g,l),'reverse');
}
function install(a:Foundry,l:Line,t:number){
  const kind=l.upgrade!;
  const mount={kind,at:t,angle:Math.PI,shot:0,hp:kind==='plate'?280:135};
  const index=a.mounts.findIndex(v=>v.kind===kind);
  const free=index>=0?index:a.mounts.findIndex(v=>!v.hp);
  if(free>=0)a.mounts[free]=mount;
  else if(a.mounts.length<4)a.mounts.push(mount);
  else a.mounts[a.mounts.reduce((k,v,i)=>v.at<a.mounts[k].at?i:k,0)]=mount;
}
function launch(s:Simulation,e:Enemy,op:Operation,g:Batch,l:Line){
  const a=op.foundry!,f=op.production!,q=bay(g,l);
  if(l.upgrade){
    install(a,l,op.tick);l.result='installed';millCue(s,q,'mount');
  }else{
    const r=g.heavy?1.26:.87;
    if(f.built.length>=capacity(3,s.peak)-Math.ceil(s.peak/2)||s.enemies.length+s.portals.length>=s.pacing().maxActive||
      s.enemies.length-1>=liveLimit(s.peak)||
      !s.walkable(q.x,q.z,r)||obstacleClearance(q.x,q.z,chassis(e))<r||
      [...s.targetPlayers(),...s.enemies.filter(v=>v!==e)].some(v=>distance(v,q)<r+1.1))return false;
    const unit=s.createEnemy(l.product,q);
    unit.angle=unit.bodyAngle=Math.PI;unit.cooldown=.85;
    s.enemies.push(unit);f.built.push(unit.id);l.result='built';
    millCue(s,q,'motor');
  }
  s.remainingToSpawn--;s.spawnIndex++;return true;
}
// Resolve only after player projectiles and the existing boiler switch.
export function settleOrder(s:Simulation,op:Operation,g:Batch){
  const e=s.enemies.find(q=>q.id===g.source);
  if(!e)return;
  const a=op.foundry!,t=op.tick;
  for(const l of g.lines){
    if(l.result!=='pending')continue;
    const due=l.start+l.frames!;
    if(capturable(a,l,t)&&!(l.lane===1&&op.works!.switched)&&
        s.targetPlayers().some(p=>distance(p,interceptPad(l))<=1.35)){
      l.held=Math.min(MILL.hold,l.held!+1);
      if(l.held===MILL.hold){reward(s,op,g,l);if(l.hits===2)continue;}
    }else l.held=0;
    if(t<due||launch(s,e,op,g,l))continue;
    if(t>=due+FACTORY.wait){l.result='returned';op.production!.returned++;millCue(s,bay(g,l),'return');}
    else{g.end=Math.max(g.end,t+1);g.recover=Math.max(g.recover,g.end+MILL.cool);}
  }
}
export function clearMillWalls(s:Simulation){
  s.obstacles=s.obstacles.filter(o=>o.id<380||o.id>390);
}
export function support(s:Simulation,op:Operation,e:Enemy){
  const a=op.foundry!,t=op.tick;
  a.allies=a.allies.filter(b=>{
    if(t<b.until)return true;
    if(b.kind==='cover')s.obstacles=s.obstacles.filter(q=>q.id!==b.id);
    return false;
  });
  for(const b of a.allies){
    if(b.kind==='cover')continue;
    if(b.kind==='clinic'){
      if(t%30===0)for(const p of s.targetPlayers())if(distance(p,b)<5)p.hp=Math.min(p.maxHp,p.hp+3);
      continue;
    }
    b.angle=bearing(b,e);
    if(b.kind==='tank'&&obstacleClearance(b.x,b.z,chassis(e))>4){
      const x=b.x+.073*Math.sin(b.angle),z=b.z+.073*Math.cos(b.angle);
      if(s.walkable(x,z,.68)){b.x=x;b.z=z;}
    }
    if(t-b.shot>=(b.kind==='tank'?36:19)&&s.lineOfSight(b,e)){
      b.shot=t;millCue(s,b,'ratchet');
      s.hurtEnemy(e,b.kind==='tank'?23:12,b,'roma',undefined,'ally',false);
      if(!e.hp)return;
    }
  }
}
