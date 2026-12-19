import { foundryField, onLand } from './arenas';
import { bearing, distance, wrap } from './arsenal-shape';
import { closeFactory } from './factory';
import { attack, fitted, resolveZones, zone } from './foundry-attacks';
import { assignGuards, screenFactory } from './foundry-guard';
import { millCue, openDoor, reinforce, startOrder, support } from './foundry-production';
import { barrel, chassis, exitPoint, face, furnace, liveLimit, MILL, mounted, ports, socket } from './foundry-shape';
import { damageGate } from './living-world';
import { offset } from './melee-shape';
import type { Operation } from './operation';
import type { Enemy, Point, Simulation, Tank } from './simulation';
import { obstacleClearance } from './tank-shape';
import { bombLimit, capacity, type SteelTank } from './factory-shape';
import { CONFIG } from './config';

export function salvage(s:Simulation,op:Operation,e:Enemy){
  const a=op.foundry!;
  if(op.issued||a.panic)return;
  const carried=a.scrap.find(q=>q.carrier===e.id);
  if(carried){
    a.scrap=a.scrap.filter(q=>q!==carried);
    millCue(s,e,'detonation');
    for(const p of s.targetPlayers())if(distance(p,e)<3&&s.lineOfSight(e,p))s.damageTank(p,16,e.id,'recycler');
    for(const q of [...s.enemies])if(q!==e&&distance(q,e)<4)s.hurtEnemy(q,100,e,'roma',undefined,'scrap',false);
  }
  if(op.issued)return;
  if(a.scrap.length>=10)a.scrap.shift();
  a.scrap.push({id:e.id,x:e.x,z:e.z,hp:1,until:op.tick+1200});
}
function recycle(s:Simulation,op:Operation,e:Enemy){
  const a=op.foundry!,t=op.tick;
  if(op.phase===2&&a.broken<=t&&a.pull<=t&&a.scrap.length&&t-a.born>150&&
      (!a.pull||t>a.pull+240)){
    a.pull=t+MILL.magnet;millCue(s,e,'pull');
  }
  a.scrap=a.scrap.filter(q=>{
    if(q.until<=t)return false;
    if(q.carrier){
      const unit=s.enemies.find(v=>v.id===q.carrier);
      if(unit){q.x=unit.x;q.z=unit.z;}else delete q.carrier;
    }else if(a.pull>t&&a.broken<=t){
      const next=offset(q,bearing(q,e),.166);
      q.x=next.x;q.z=next.z;
    }else return true;
    if(obstacleClearance(q.x,q.z,chassis(e))>.9)return true;
    a.steel=Math.min(10,a.steel+1);a.boost=t+418;millCue(s,e,'recycle');
    return false;
  });
}

export function steelUnit(s:Simulation,e:Enemy,k:SteelTank,p:Tank|undefined,op:Operation,dt:number){
  const a=op.foundry!,boss=s.enemies.find(q=>q.kind==='factory'),cfg=CONFIG.enemy[k];
  e.cooldown=Math.max(0,e.cooldown-dt);e.pathTimer-=dt;e.recoil=Math.max(0,e.recoil-dt*6);
  if(e.knockback)return;
  if(k==='recycler'&&boss){
    const load=a.scrap.find(q=>q.carrier===e.id);
    const piece=load??a.scrap.filter(q=>!q.carrier).sort((l,r)=>distance(l,e)-distance(r,e))[0];
    if(piece){
      if(!load&&distance(piece,e)<1.4)piece.carrier=e.id;
      const goal=piece.carrier?boss:piece;
      e.angle=bearing(e,goal);s.steer(e,goal,dt);return;
    }
  }
  const protecting=k==='bastion'&&boss;
  if(protecting&&!screenFactory(s,e,boss,p,dt))return;
  if(!p)return;
  const gap=distance(e,p),visible=s.lineOfSight(e,p);
  if(!protecting){
    e.angle=bearing(e,p);
    if(!visible||gap>cfg.range*.78)s.steer(e,p,dt);
  }
  if(!visible||gap>cfg.range||e.cooldown)return;
  if(k==='burner'&&boss){
    if(a.free&&(a.zones.length||op.tick+172>a.next))return;
    const count=a.zones.length;
    zone(s,op,'torch',e,e,e.angle);
    if(count===a.zones.length)return;
  }else{
    for(const i of k==='juggernaut'?[-1,0,1]:[0]){
      const angle=e.angle+i*.17;
      s.shoot(e,'enemy',cfg.damage,false,k,angle,undefined,{...offset(e,angle,cfg.radius+.4),y:1,barrel:0,speed:15});
    }
  }
  e.cooldown=cfg.cooldown;e.attack++;
}
export function millImpact(s:Simulation,op:Operation,e:Enemy,p:Point,amount:number,overhead=false){
  const a=op.foundry!,t=op.tick;
  if(distance(p,furnace(e))<1.52&&(a.hot>t||a.panic))return a.panic?3:2.5;
  if(a.pull>t&&distance(p,furnace(e))<1.38){
    a.pull=0;a.broken=t+480;a.hot=t+120;millCue(s,e,'overheat');return 2;
  }
  for(const [i,part] of [...a.guns,...a.mounts].entries()){
    const at=i<2?barrel(e,i):socket(e,i-2);
    if(!part.hp||i>=2&&!mounted(a.mounts[i-2],t)||distance(at,p)>1.1)continue;
    part.hp=Math.max(0,part.hp-amount);
    if(!part.hp){
      millCue(s,at,'shear');
      if('kind' in part&&part.kind==='magnet'){a.broken=t+450;a.pull=0;}
    }
    return 1;
  }
  // The deck grille remains exposed from above even with frontal plating.
  if(overhead&&distance(p,e)<2.65)return 1.3;
  return fitted(a,'plate',t) ? .52 : 1;
}
function drive(s:Simulation,e:Enemy,op:Operation,p:Tank){
  const a=op.foundry!,t=op.tick,rail=!a.free;
  const z=a.zones.find(v=>v.kind==='ram'||v.kind==='crusher');
  const charging=z?.kind==='ram'&&t>=z.fire;
  if(rail&&Math.abs(e.x)>=MILL.track)a.rail=-Math.sign(e.x);
  const speed=rail?(op.phase===1?1.9:2.65)*a.rail:charging?14:z?0:a.panic?5.4:3.4;
  const stopped=a.hot>t||a.free&&t<a.free+MILL.breakout;
  a.speed=stopped?0:a.speed+Math.max(-.62,Math.min(.62,speed-a.speed));
  const turn=wrap(bearing(e,p)-e.bodyAngle);
  const angle=rail?Math.PI:z||stopped?e.bodyAngle:wrap(e.bodyAngle+Math.min(.022,Math.max(-.022,turn)));
  const q=rail?{x:e.x+a.speed/60,z:MILL.rail}:offset(e,angle,Math.abs(turn)>1.25&&!charging?0:a.speed/60);
  // Slide the rotated footprint along the map edge. A corner touching the
  // boundary must not strand the other five tracks when the driver turns.
  const corners=[-1,1].flatMap(k=>[-1,1].map(j=>face({x:0,z:0,bodyAngle:angle},7.5*k,5.5*j)));
  if(!rail)for(const {nx,nz,offset} of foundryField.sides){
    const gap=Math.min(...corners.map(v=>nx*(q.x+v.x)+nz*(q.z+v.z)-offset));
    if(gap<0){q.x-=nx*gap;q.z-=nz*gap;}
  }
  const box=chassis({...q,bodyAngle:angle}),old=chassis(e);
  const blocked=s.targetPlayers().some(v=>{
    const gap=obstacleClearance(v.x,v.z,box);
    return gap<.7&&gap<obstacleClearance(v.x,v.z,old);
  });
  if(!blocked){a.travel+=distance(e,q);Object.assign(e,q);e.angle=e.bodyAngle=angle;}
  else if(rail){a.rail*=-1;a.speed=0;}
  if(rail||stopped)return;
  const hull=chassis(e);
  for(const o of s.obstacles){
    const x=o.x+Math.max(-o.w/2,Math.min(o.w/2,e.x-o.x)),z=o.z+Math.max(-o.d/2,Math.min(o.d/2,e.z-o.z));
    if(obstacleClearance(x,z,hull)>.25)continue;
    if(o.kind==='crate')damageGate(s,o,o.hp,false,'factory');
    else if(o.id===350||o.id===351){
      op.works!.spans[o.id-350]=-1;s.obstacles=s.obstacles.filter(v=>v!==o);millCue(s,o,'beam-down');
    }
  }
}
function breakout(s:Simulation,e:Enemy,op:Operation){
  const a=op.foundry!;
  closeFactory(s,op);delete a.hatch;a.free=op.tick;a.pull=0;a.hot=0;a.speed=0;
  a.zones=[];s.obstacles=s.obstacles.filter(o=>o.id!==390);
  a.next=op.tick+MILL.breakout+12;
  millCue(s,e,'derail');
}
function meltdown(s:Simulation,e:Enemy,op:Operation){
  const a=op.foundry!,t=op.tick,f=op.production!;
  if(!a.panic){delete a.hatch;a.panic=t;a.scrap=[];a.hot=0;millCue(s,e,'meltdown');}
  if((t-a.panic)%MILL.melt)return;
  const part=a.mounts.find(v=>v.hp&&v.kind==='plate')??a.mounts.find(v=>v.hp);
  if(part){part.hp=0;millCue(s,e,'shear');}
  const minion=s.enemies.find(q=>q!==e&&q.kind!=='dockBomb'&&distance(q,e)<12);
  if(minion){s.enemies=s.enemies.filter(q=>q!==minion);millCue(s,minion,'recycle');}
  if(!s.remainingToSpawn||f.built.length>=capacity(3,s.peak)||s.enemies.length>=s.pacing().maxActive||
    s.enemies.filter(q=>q.kind==='dockBomb').length>=bombLimit(s.peak)||s.enemies.length-1>=liveLimit(s.peak))return;
  for(const port of ports.keys()){
    if(!openDoor(s,e,port))continue;
    const bomb=s.createEnemy('dockBomb',exitPoint(e,port));
    bomb.cooldown=.85;s.enemies.push(bomb);f.built.push(bomb.id);s.remainingToSpawn--;s.spawnIndex++;
    millCue(s,bomb,'fuse');break;
  }
}
export function runFoundry(s:Simulation,e:Enemy,op:Operation){
  const t=op.tick,a=op.foundry!,crew=s.targetPlayers();
  const p=crew.sort((l,r)=>distance(l,e)-distance(r,e))[0];
  if(!p)return;
  delete e.knockback;
  if(!a.born){
    a.born=t;a.seed=Math.floor(s.random()*6);a.next=t+138;e.bodyAngle=e.angle=Math.PI;
    millCue(s,e,'dock');
  }
  const phase=e.hp<=e.maxHp*.3?3:e.hp<=e.maxHp*.65?2:1;
  if(phase>op.phase){
    op.phase=phase;a.order=0;e.enraged=true;
    s.emit('phase',e,undefined,'enemy',{tier:'boss',weapon:'factory'});
    if(phase===3)breakout(s,e,op);
    else{a.boost=t+450;millCue(s,e,'forge');}
  }
  if(a.free&&t>=a.free+MILL.breakout&&e.hp<=e.maxHp*.1)meltdown(s,e,op);
  const prev=a.target;
  const lead=prev&&p.id===prev.id&&distance(p,prev)<.22?Math.min(36,distance(e,p)*2):0;
  const aim={x:p.x+(p.x-(prev?.x??p.x))*lead,z:p.z+(p.z-(prev?.z??p.z))*lead};
  a.target={id:p.id,x:p.x,z:p.z};
  support(s,op,e);if(!e.hp)return;
  drive(s,e,op,p);
  if(!a.free)startOrder(s,e,op);
  reinforce(s,e,op);
  assignGuards(s,e,crew);
  recycle(s,op,e);
  resolveZones(s,e,op);
  attack(s,e,op,p,onLand(3,aim.x,aim.z,0,40)?aim:p);
  const z=a.zones[0];
  e.state=a.hot>t?'recover':z?t<z.fire?'windup':'execute':'move';
  e.stateTime=Math.max(0,(z?.end??a.next)-t)/60;
}
