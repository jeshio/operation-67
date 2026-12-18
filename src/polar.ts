import { outerShelters, polarFreight } from './arenas';
import type { CoopSimulation } from './coop';
import type { Operation } from './operation';
import { dish, junction, lightCooldown, lightOn, lightStage, panelsAvailable, POLAR, receiver, snow, stationPanels } from './polar-shape';
import { FAN, RACK, rocket, type Salvo } from './ranged-shape';
import type { Enemy, Hazard, Point, Simulation } from './simulation';

const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
const point=(p:Point)=>({x:p.x,z:p.z});
function signal(s:Simulation,p:Point,weapon:string){
  s.emit('scenery',p,undefined,lightStage(s.wave)?'squall':'hail',{weapon});
}
// Only the boss wave uses the outer ice. Return anything on it to the
// nearest free sector without respawning drivers or resetting their kits.
function leaveOuterIce(s:Simulation){
  s.obstacles=s.obstacles.filter(o=>!outerShelters.some(w=>w.id===o.id));
  const crew=s.lootParticipants();
  const spots:Point[]=[...crew,...s.pickups,...s.deliveries];
  if(s.repairZone)spots.push(s.repairZone);
  for(const p of spots){
    if(s.walkable(p.x,p.z,.64))continue;
    const a=Math.atan2(p.x,p.z);
    for(let i=0;i<96;i++){
      const angle=a+Math.ceil(i/2)*(i%2?1:-1)*Math.PI/48;
      const q={x:19*Math.sin(angle),z:19*Math.cos(angle)};
      if(!s.walkable(q.x,q.z,.8)||spots.some(other=>other!==p&&distance(other,q)<1.7))continue;
      Object.assign(p,q);
      break;
    }
  }
}
export function prepareStation(s:Simulation){
  if(s.wave===45)s.obstacles.push(...outerShelters.map(o=>({...o})));
  if(s.wave===46)leaveOuterIce(s);
  // Re-arm only surviving stacks: never rebuild cover under a tank.
  if(s.wave===45||s.wave===46)for(const o of s.obstacles){
    const stack=polarFreight.find(q=>q.id===o.id);
    if(!stack)continue;
    o.kind=s.wave===45?'crate':'cover';
    o.hp=s.wave===45?stack.hp:Infinity;
  }
  if(s.capture)Object.assign(s.capture,junction,{name:s.wave===43?'Генератор':'Радар'});
  if(s.wave===46)s.scatterRepair(junction,s.targetPlayers().length);
}
// Return only a clear approach. The usual portal search remains the fallback.
export function stationEntry(s:Simulation,r:number,players:Point[],occupied:Point[]){
  const i=s.spawnIndex;
  if(i>=2||s.wave!==41&&s.wave!==49)return;
  const side=i?1:-1;
  const choices=s.wave===41?[{x:side*3.16,z:-7},{x:side*3.16,z:-11.6}]:
    [{x:side*12,z:2},{x:side*9,z:-4},{x:side*11,z:9}];
  return choices.find(q=>players.every(p=>distance(p,q)>6)&&occupied.every(p=>distance(p,q)>2.8)&&s.walkable(q.x,q.z,r));
}
export function updateStation(s:CoopSimulation,op:Operation){
  const w=op.polar!,t=op.tick,wave=s.wave;
  const lights=lightStage(wave),duration=lights?POLAR.lightHold:POLAR.hold;
  const players=s.targetPlayers();
  if(panelsAvailable(wave,op)){
    for(const [i,at] of stationPanels(wave).entries()){
      const driver=players.find(p=>{
        const m=s.members.get(p.id);
        return m?.connected&&!m.away&&distance(p,at)<=POLAR.radius;
      });
      if(!driver){w.hold[i]=0;continue;}
      if(w.hold[i]>=duration||lightOn(op,i)||lightCooldown(op)||w.ready)continue;
      if(++w.hold[i]!==duration)continue;
      if(lights){
        w.until[i]=t+POLAR.light;
        if(wave===45){
          w.brake=true;
          w.hold.fill(duration);
        }
        signal(s,at,'light-on');
      }else{
        // The switches share one charge. Neither a second driver nor parking
        // on a panel produces another one without first leaving the circle.
        w.ready=driver.id;
        w.hold.fill(POLAR.hold);
        signal(s,at,'radar-ready');
      }
    }
  }
  if(w.guns){
    const boss=s.enemies.find(e=>e.kind==='squall');
    for(const gun of w.guns){
      if(!gun.repairAt)continue;
      if(boss&&gun.repairAt===t+POLAR.restart)signal(s,boss,'repair');
      if(gun.repairAt<=t){gun.repairAt=0;gun.hp=POLAR.gunHP;}
    }
    if(!snow(wave,op))delete w.track;
    else if(boss&&!w.track){
      const seen=players.find(p=>p.id===boss.targetId)??players.slice().sort((a,b)=>distance(a,boss)-distance(b,boss))[0];
      if(seen)w.track=point(seen);
    }
    if(boss&&w.brake){
      w.brake=false;w.stoppedUntil=t+POLAR.brake;
      const g=op.ranged;
      // Never steal a longer cooling window. An interrupted burst must
      // start with a fresh warning, even on the tick of a host transfer.
      if(g?.kind==='squall'&&t<g.end){
        delete op.ranged;
        op.firstDone=true;
      }
      op.next=Math.max(op.next,w.stoppedUntil);
      delete boss.targetId;
      boss.recoil=0;
      signal(s,boss,'light-lock');
    }
  }
  if(wave===44){
    if(t===POLAR.spin)signal(s,dish,'prime');
    const age=t-POLAR.spin-FAN.spin;
    if(age>=0&&age<FAN.length&&age%8===0)signal(s,dish,'training-pair');
  }
  if(wave===48){
    if(t===POLAR.practiceLock-POLAR.signal)signal(s,dish,'orbital');
    if(t===POLAR.practiceLock){
      w.training={center:point(w.ready?receiver:players[0]??junction),returned:!!w.ready};
      w.ready=0;signal(s,dish,w.training.returned?'redirected':'training-launch');
    }
    if(t===POLAR.practiceLock+POLAR.practiceFlight&&w.training)signal(s,w.training.center,'training-hit');
  }
}
export function orbital(op:Operation){
  const w=op.polar!;
  if(w.stage!==op.phase){w.series=0;w.stage=op.phase;}
  return ++w.series%2===1;
}
export function aimOrbital(s:Simulation,op:Operation,g:Salvo){
  const data=g.orbital!,w=op.polar!,lock=g.fire-RACK.lift;
  if(op.tick>lock)return;
  const p=s.targetPlayers().find(p=>p.id===g.target);
  if(p)g.center=point(p);
  if(op.tick!==lock||!w.ready)return;
  const bit=1<<(op.phase-1);
  data.returned=w.ready;data.armed=!(w.used&bit);
  w.used|=bit;w.ready=0;
  g.center=point(g.origin);
  signal(s,g.center,'redirected');
}
// Called only on an actual first impact, after interception. No weapon, role,
// vulnerability or per-rocket multipliers are applied to the environmental hit.
export function orbitalImpact(s:Simulation,h:Hazard){
  const op=s.expedition?.operation,g=op?.ranged;
  if(!op?.polar||g?.kind!=='hail'||!g.orbital?.armed||g.source!==h.source||h.artillery?.style!=='rocket')return;
  const e=s.enemies.find(q=>q.id===g.source);
  if(!e)return;
  for(let i=0;i<3*g.rows;i++){
    const {point,delay}=rocket(g,i);
    if(g.fire+delay!==op.tick||distance(h,point)>.001)continue;
    g.orbital.armed=false;
    op.polar.paid|=1<<(op.phase-1);
    const damage=Math.min(e.hp,e.maxHp*.08),source=g.orbital.returned;
    e.hp-=damage;s.creditDamage(source,damage);
    s.emit('hit',e,undefined,'roma',{source,target:e.id,damage,weapon:'orbital'});
    if(e.hp<=0)s.killEnemy(e,'roma',source);
    return;
  }
}
export function damageFeed(s:Simulation,op:Operation,e:Enemy,hit:Point,damage:number){
  const guns=op.polar?.guns;
  if(!guns)return;
  // Direct hits on the front and flanks reach the feed behind that side's
  // armour. A centre mass or rear hit only damages the main hull.
  const dx=hit.x-e.x,dz=hit.z-e.z,c=Math.cos(e.bodyAngle),sn=Math.sin(e.bodyAngle);
  const x=dx*c-dz*sn,z=dx*sn+dz*c;
  if(Math.abs(x)<.85||z< -1.75)return;
  const gun=guns[x<0?0:1];
  if(!gun.hp)return;
  gun.hp=Math.max(0,gun.hp-Math.round(damage));
  if(!gun.hp){
    gun.repairAt=op.tick+POLAR.repair;
    signal(s,hit,'jam');
  }
}
