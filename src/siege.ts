import type { Enemy, GameEvent, Point, Simulation, Tank } from './simulation';
import type { Operation } from './operation';
import { advanceWalker, damageFloor, engage, walkerImpact } from './walker';
import { centerAt } from './walker-shape';
import { launchField, onField } from './arenas';
import { actions, BAY, bayClose, bayRelease, gunDronePoint, exitPose, FAN, fanPorts, fanShift,
  firingPoint, firingWindow, guardBatch, guardLimit, guardTypes, gunCenter, localAngle,
  hullRepair, mechanism, mount, polar, schedule, sector, SERVICE, shieldCenter, SIEGE, supportingOrder, type Action, type Siege, type SiegeOrder } from './siege-shape';

const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
const heading=(p:Point)=>Math.atan2(p.x,p.z);
const radial=(p:Point)=>Math.hypot(p.x,p.z);
const clamp=(x:number,r:number)=>Math.max(-r,Math.min(r,x));
function sound(s:Simulation,p:Point,weapon:string){
  s.emit('scenery',p,undefined,'citadel',{weapon});
}
export function sampleDrivers(v:Siege,crew:Tank[]){
  v.tracks=crew.map(({id,x,z})=>{
    const old=v.tracks.find(q=>q.id===id);
    const speed=(a:number,b:number,last:number)=>last*.78+.22*clamp((a-b)*60,10);
    return {id,x,z,vx:old?speed(x,old.x,old.vx):0,vz:old?speed(z,old.z,old.vz):0};
  });
}
function predict(v:Siege,p:Tank,seconds:number){
  const track=v.tracks.find(q=>q.id===p.id);
  if(!track||seconds===0)return {x:p.x,z:p.z};
  // Resolve velocity into radial and tangential components. A driver
  // circling the plinth keeps curving instead of flying off on a tangent.
  const r=Math.max(1,radial(p)),{vx,vz}=track;
  const radialSpeed=(vx*p.x+vz*p.z)/r,omega=(vx*p.z-vz*p.x)/(r*r);
  for(const f of [1,.75,.5,.25]){
    const q=polar(heading(p)+omega*seconds*f,Math.max(11,r+radialSpeed*seconds*f));
    if(onField(launchField,q.x,q.z,.35))return q;
  }
  return {x:p.x,z:p.z};
}
const opening:Action[]=['salvo','rockets','sweep','salvo','rockets'];
const crossfire:Action[]=['sweep','salvo','rockets','salvo','rockets'];
const silos:Action[]=['sweep','rockets','salvo','sweep','rockets'];
function start(s:Simulation,op:Operation,v:Siege,crew:Tank[]){
  const n=v.sequence++;
  const turnNumber=Math.floor(n/opening.length);
  // Keep the first pass predictable. With half the turrets down the roof
  // takes over one battery slot, exposing the drive a second time.
  const cycle=turnNumber%2===0?opening:v.units.filter(u=>u.hp).length>=3?crossfire:silos;
  // Rotate the opening driver too, so even-sized crews take turns
  // baiting the fan rather than drawing the same job for the whole fight.
  const p=crew[(n+turnNumber)%crew.length],index=sector(heading(p));
  let kind=cycle[n%cycle.length];
  if(kind==='salvo'&&radial(p)<(n===0?13:15.7))kind='burst';
  const angle=kind==='sweep'?heading(p):v.units[index].aim;
  const turn=localAngle(angle-v.yaw);
  v.order={kind,start:op.tick,target:p.id,gun:index,from:v.yaw,angle,
    turn:kind==='sweep'?(Math.abs(turn)<1.15?turn+(turn>0?-1:1)*Math.PI*2:turn):0,jam:0};
  if((kind==='salvo'||kind==='burst')&&!v.units[index].hp){
    const other=partner(v,v.order,p,!(op.base!.down&1),0,actions[kind].aim);
    if(other===undefined){delete v.order;v.next=op.tick+32;return;}
    v.order.gun=other;v.order.angle=v.units[other].aim;
  }
  sound(s,gunCenter(v.order.gun),'siege-'+kind);
}
function deflection(v:Siege,a:SiegeOrder,p:Tank,radar:boolean,index:number,gun:number){
  const origin=mount(gun),burst=a.kind==='burst',axis=gun*SIEGE.side;
  const eta=Math.max(0,dist(origin,p)-(burst?3.94:SIEGE.barrel))/(burst?33:SIEGE.shellSpeed);
  const lead=burst ? .6 : ((index?21:actions.salvo.warning)/60+eta);
  const at=predict(v,p,radar?lead:0);
  const dx=at.x-origin.x,dz=at.z-origin.z;
  // Offset the aim so each of the two bores crosses the intended point.
  const offset=burst?0:(index?-1:1)*Math.atan2(SIEGE.bore,Math.hypot(dx,dz));
  return localAngle(Math.atan2(dx,dz)+offset-axis);
}
function partner(v:Siege,a:SiegeOrder,p:Tank,radar:boolean,index:number,remaining:number){
  for(const gun of [(a.gun+1)%4,(a.gun+3)%4]){
    const u=v.units[gun];
    if(!u.hp)continue;
    const turn=deflection(v,a,p,radar,index,gun);
    if(Math.abs(turn)>SIEGE.traverse)continue;
    const delta=localAngle(gun*SIEGE.side+turn-u.aim);
    if(Math.abs(delta)<=remaining*SIEGE.slew+.025)return gun;
  }
}
function steerFan(v:Siege,a:SiegeOrder,p:Tank,t:number,radar:boolean){
  const {lock,fire}=schedule(a,t);
  if(a.jam||t>=lock-10)return;
  const eta=(fire-t)/60+Math.max(0,radial(p)-11)/SIEGE.shellSpeed;
  const goal=heading(predict(v,p,radar?Math.min(eta,1.25):0));
  const correction=clamp(localAngle(goal-a.angle),.045);
  a.turn+=correction;
  a.angle=localAngle(a.angle+correction);
}
function volley(s:Simulation,e:Enemy,v:Siege,a:SiegeOrder,t:number){
  const {fire,index}=firingWindow(a,t),age=t-fire;
  const u=v.units[a.gun],burst=a.kind==='burst',sweep=a.kind==='sweep';
  if(age<0||(burst?age%5!==0||age>40:age!==0))return;
  const barrel=burst?(age/5)%2:index%2;
  const base=a.angle+(sweep?fanShift(a)*index:burst?(age/5-4)*.029:0);
  for(const offset of sweep?fanPorts:[0]){
    const angle=base+offset,tip=firingPoint(a,angle,barrel);
    s.shoot({...e,x:tip.x,z:tip.z},'enemy',burst?5:sweep?12:16,false,burst?'siege-mg':'citadel-shell',
      angle,undefined,{...tip,speed:burst?33:SIEGE.shellSpeed});
  }
  if(!sweep){u.fired=t;u.barrel=barrel;}
  // One report per pulse instead of twelve overlapping sound effects.
  sound(s,firingPoint(a,base,barrel),burst?'siege-rattle':sweep?'siege-fan':'siege-fire');
}
function rockets(s:Simulation,e:Enemy,op:Operation,v:Siege,crew:Tank[],target:Tank){
  const radar=!(op.base!.down&1);
  const shots=radar?Math.min(5,crew.length+2):crew.length;
  for(let i=0;i<shots;i++){
    const p=i<crew.length?crew[i]:target;
    const lead=!radar?0:i<crew.length?SIEGE.guideUntil:i===crew.length ? .12 : 1.31;
    const spot=predict(v,p,lead);
    let flank=0;
    if(i>=crew.length&&dist(p,spot)<2.5){
      flank=i===crew.length?1:-1;
      Object.assign(spot,polar(heading(p)+flank*3.8/radial(p),radial(p)));
    }
    const from=polar((i+.5)*SIEGE.side,5.95);
    const h=s.launchArtillery(e.id,{...from,y:5.84},spot,
      {style:'rocket',radius:2.05,duration:1.18+i*.057,damage:31,linger:.12});
    if(h&&radar&&!flank)v.locks.push({id:h.id,target:p.id,lead});
  }
}
function guide(s:Simulation,v:Siege,crew:Tank[]){
  v.locks=v.locks.filter(lock=>{
    const h=s.hazards.find(h=>h.id===lock.id),p=crew.find(q=>q.id===lock.target);
    if(!p||!h||h.delay<=SIEGE.guideUntil)return false;
    const at=predict(v,p,lock.lead),fraction=Math.min(1,.24/Math.max(.01,dist(at,h)));
    h.x+=(at.x-h.x)*fraction;h.z+=(at.z-h.z)*fraction;
    return true;
  });
}
function dispatch(s:Simulation,op:Operation,v:Siege,crew:Tank[]){
  if(op.base!.down&4)return;
  const t=op.tick;
  if(!v.bay&&t>=v.nextBay){
    const size=Math.min(guardBatch(crew.length),guardLimit(crew.length)-(s.enemies.length-1));
    if(size<=0){v.nextBay=t+60;return;}
    v.bay={start:t,size,ids:[]};
    v.nextBay=t+BAY.period;
    sound(s,{x:0,z:10},'siege-hangar');
  }
  const b=v.bay;
  if(!b)return;
  const i=b.ids.length;
  if(i<b.size&&t===bayRelease(b,i)){
    const p=exitPose(b,i,t);
    const unit=s.createEnemy(guardTypes[i],{x:p.x,z:p.z});
    unit.angle=unit.bodyAngle=0;
    unit.cooldown=.48;
    b.ids.push(unit.id);s.enemies.push(unit);
    sound(s,p,'siege-roll');
    if(i===0&&v.kits>0){
      const gun=v.units.reduce((best,u,j)=>u.hp&&(!v.units[best].hp||u.hp<v.units[best].hp)?j:best,0);
      if(v.units[gun].hp){
        v.kits--;
        v.drone={gun,start:t,hp:SIEGE.drone};
      }
    }
  }
  if(t>=bayClose(b)+BAY.close)delete v.bay;
}
// Use the actual tank from the first frame inside the door. It can be
// shot on the ramp but does not steer through the building or fire inside.
export function driveOut(e:Enemy,op:Operation){
  const b=op.siege?.bay;
  if(!b)return false;
  const i=b.ids.indexOf(e.id);
  if(i<0||op.tick-bayRelease(b,i)>BAY.roll)return false;
  const p=exitPose(b,i,op.tick);
  e.x=p.x;e.z=p.z;e.angle=e.bodyAngle=p.angle;
  return true;
}
function service(s:Simulation,v:Siege,t:number,e:Enemy){
  for(const [i,u] of v.units.entries()){
    if(!u.shield&&u.recharge&&t>=u.recharge){
      u.shield=v.armor;u.recharge=0;
      const p=shieldCenter(i);
      sound(s,{x:p.x+e.x,z:p.z+e.z},'siege-charge');
    }
  }
  const drone=v.drone;
  if(!drone)return;
  const u=v.units[drone.gun],age=t-drone.start;
  if(!u.hp||age>SERVICE.period*SERVICE.pulses){delete v.drone;return;}
  if(drone.flight){
    if(t-drone.flight.start<SIEGE.flight)return;
    delete drone.flight;
  }
  if(u.hp===v.hp){
    const damaged=v.units.findIndex(q=>q.hp&&q.hp<v.hp);
    if(damaged>=0){
      drone.flight={from:drone.gun,start:t};
      drone.gun=damaged;
      return;
    }
    if(e.hp>=e.maxHp)return;
  }
  if(age>0&&age%SERVICE.period===0){
    const amount=hullRepair(e,false);
    e.hp+=amount;
    u.hp=Math.min(v.hp,u.hp+Math.ceil(v.hp*SERVICE.gun));
    s.emit('scenery',gunCenter(drone.gun),undefined,'citadel',{weapon:'siege-weld',amount,target:e.id});
  }
}
export function advanceSiege(s:Simulation,e:Enemy,op:Operation){
  const v=op.siege!,t=op.tick;
  delete e.knockback;
  if(v.done)return;
  const crew=s.targetPlayers();
  if(!crew.length)return;
  sampleDrivers(v,crew);service(s,v,t,e);
  if(v.walk)return advanceWalker(s,e,op,crew);
  guide(s,v,crew);dispatch(s,op,v,crew);
  if(!v.order&&t>=v.next)start(s,op,v,crew);
  const a=v.order;
  if(!a)return;
  const {lock,fire,end,index}=firingWindow(a,t),target=crew.find(p=>p.id===a.target)??crew[0];
  const radar=!(op.base!.down&1);
  if(a.kind==='sweep')steerFan(v,a,target,t,radar);
  const battery=a.kind==='burst'||a.kind==='salvo',cannon=battery||a.kind==='sweep';
  // Reconsider the overlap only while the yellow guides are moving.
  // Once locked, both rounds follow their red lines even if the tank turns.
  if(battery&&t<lock){
    const other=partner(v,a,target,radar,index,lock-t);
    if(other===undefined)delete a.support;
    else if(Math.abs(deflection(v,a,target,radar,index,a.gun))>SIEGE.traverse){
      // A crossing target can leave the original traverse before the lock.
      a.gun=other;delete a.support;
    }
    else a.support=other;
  }
  e.state=t<fire?'windup':t<end?'execute':'move';
  e.stateTime=Math.max(0,(t<fire?fire-t:end-t)/60);
  for(const [i,u] of v.units.entries()){
    if(!u.hp)continue;
    const axis=i*SIEGE.side;
    if(battery&&(i===a.gun||i===a.support)){
      if(t<lock){
        const goal=axis+clamp(deflection(v,a,target,radar,index,i),SIEGE.traverse);
        u.aim+=clamp(localAngle(goal-u.aim),SIEGE.slew);
      }
      if(i===a.gun&&t<=lock)a.angle=u.aim;
    }else{
      const closest=crew.find(p=>sector(heading(p))===i);
      const goal=closest?axis+clamp(deflection(v,a,closest,false,0,i),SIEGE.traverse):axis;
      u.aim+=clamp(localAngle(goal-u.aim),.026);
    }
  }
  if(battery&&!v.units[a.gun].hp){
    delete v.order;v.next=t+40;e.state='move';return;
  }
  if(cannon&&t===lock)sound(s,a.kind==='sweep'?polar(a.angle,11):gunCenter(a.gun),'target-lock');
  if(t>=fire&&t<end){
    if(cannon){
      volley(s,e,v,a,t);
      const other=supportingOrder(v,a);
      if(other)volley(s,e,v,other,t);
    }
    else if(t===fire)rockets(s,e,op,v,crew,target);
  }
  // Shorter reloads never shorten the lock warning of the next salvo.
  const recovery=battery?Math.min(15,v.units.filter(u=>!u.hp).length*7):0;
  if(t>=end+actions[a.kind].rest-recovery){
    if(a.kind==='sweep')v.yaw=localAngle(mechanism(v,t).yaw);
    delete v.order;v.next=t+1;
  }
}

// One surface owns each impact. A piercing round cannot score both a
// disabled attachment and another hull hit on the back of the same table.
export function siegeImpact(s:Simulation,op:Operation,p:Point,damage:number):{damage:number;siegeHit?:GameEvent['siegeHit']}|undefined{
  const v=op.siege!,t=op.tick;
  if(v.done||t<SIEGE.entry)return;
  let contact=p;
  if(v.walk){
    const impact=walkerImpact(s,v,t,p,damage);
    if(impact!==undefined)return impact>0?{damage:impact,siegeHit:'breach'}:undefined;
    const center=centerAt(v.walk,t);
    contact={x:p.x-center.x,z:p.z-center.z};
  }
  const angle=heading(contact),i=sector(angle),unit=v.units[i],joint=mechanism(v,t);
  if(v.drone&&dist(p,gunDronePoint(v.drone,t))<1.32){
    v.drone.hp-=damage;
    if(v.drone.hp<=0){delete v.drone;sound(s,p,'siege-break');}
    else s.emit('hit',p,undefined,'enemy',{weapon:'siege-drone'});
    return;
  }
  // Exposed machinery and disabled shield sectors bypass the skirt.
  const scale=op.phase===1?SIEGE.hull.siege:op.phase===2?SIEGE.hull.walk:SIEGE.hull.emergency;
  if(radial(contact)<8)return {damage:damage*scale,siegeHit:'plate'};
  if(joint.open&&Math.abs(localAngle(angle-joint.yaw))<=SIEGE.driveArc){
    if(!v.order!.jam){v.order!.jam=t;sound(s,p,'siege-jam');}
    v.driveHit=t;
    return {damage:damage*1.8,siegeHit:'breach'};
  }
  if(unit.hp&&Math.abs(localAngle(angle-i*SIEGE.side))<=SIEGE.gunArc){
    unit.hit=t;unit.hp=Math.max(0,unit.hp-damage);
    if(!unit.hp){
      if(v.drone?.gun===i)delete v.drone;
      const a=v.order;
      if(a?.support!==undefined){
        if(a.support===i)delete a.support;
        else if(a.gun===i){
          a.gun=a.support;a.angle=v.units[a.gun].aim;
          delete a.support;
        }
      }
      sound(s,p,'siege-break');
    }
    return {damage:damage*.48};
  }
  const side=sector(angle-SIEGE.side/2),panel=v.units[side];
  const onPanel=Math.abs(localAngle(angle-(side+.5)*SIEGE.side))<=SIEGE.shieldArc;
  if(panel.shield&&onPanel){
    panel.shield=Math.max(0,panel.shield-damage);
    if(!panel.shield){
      panel.recharge=op.base!.down&2?0:t+SIEGE.recharge;
      sound(s,p,'siege-shatter');
    }else s.emit('shield',p,undefined,'enemy',{target:v.source,weapon:'citadel'});
    return;
  }
  if(onPanel&&v.walk?.grid.cuts[side])return {damage,siegeHit:'breach'};
  return {damage:damage*scale,siegeHit:'plate'};
}
export function finishSiege(s:Simulation,e:Enemy,op:Operation){
  const v=op.siege!;
  e.hp=e.maxHp*damageFloor(op);
  v.yaw=localAngle(mechanism(v,op.tick).yaw);
  delete v.order;delete v.drone;v.locks=[];
  s.bullets=[];s.hazards=[];s.portals=[];
  e.state='move';e.stateTime=0;
  if(v.full&&op.phase!==3){
    // Guards already off the ramp stay in play. Retract the rest with the ramp.
    const b=v.bay;
    if(b)s.enemies=s.enemies.filter(q=>!b.ids.includes(q.id)||op.tick-bayRelease(b,b.ids.indexOf(q.id))>=BAY.roll);
    delete v.bay;
    engage(op,e,op.phase===1?2:3);
    // Grant once on crossing the threshold, never on a phase preview or host restore.
    for(const p of s.targetPlayers()){
      const amount=Math.min(SIEGE.repair,p.maxHp-p.hp);
      if(p.hp<=0||amount<=0)continue;
      p.hp+=amount;
      s.emit('zoneRepair',p,`+${Math.round(amount*10)/10} К БРОНЕ`,'roma',{actorId:p.id,target:p.id,amount});
    }
    sound(s,e,op.phase===2?'siege-rise':'siege-overheat');
    return;
  }
  delete v.bay;v.done=op.tick;s.enemies=[e];
  sound(s,e,v.full?'siege-orbit-fall':'siege-stop');
}
