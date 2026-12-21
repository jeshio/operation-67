import {artilleryPosition} from './artillery';
import type {CoopSimulation,Member} from './coop';
import type {Point} from './simulation';
import {supporting} from './squad-support';
import {echoWaiting,isHidden} from './eclipse';

export const MAX_DRONES=6;
export const droneCount=(wave:number,powered:boolean)=>Math.min(MAX_DRONES,
  1+Number(wave>20)+Number(wave>50)+Number(wave>60)+(powered?2:0));
export type Beam=Point&{unit:number;target?:number;y?:number;kind:'repair'|'cool'|'arc'|'catch'};
export interface Flight{next:number;beams:Beam[];kills:number;blocks:number}
const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);

// The host resolves one short volley. The view needs only the endpoints.
export function flyDrones(s:CoopSimulation,m:Member){
  const t=m.tank,k=t.kit;
  if(!s.expedition||t.role!=='engineer'||!k)return;
  const f=k.flight??={next:s.elapsed+1,beams:[],kills:0,blocks:0};
  if(!supporting(m)||s.breakTime||s.opening){f.beams=[];return;}
  if(f.next>s.elapsed)return;
  f.next=s.elapsed+1.2;f.beams=[];
  const mechanic=k.spec===0||s.wave>60,combat=k.spec===1||s.wave>60;
  const count=droneCount(s.wave,m.powerTime>0&&!k.airlift);
  const targets=s.enemies.filter(e=>e.hp>0&&!isHidden(e)&&!echoWaiting(e)&&dist(t,e)<=11&&s.lineOfSight(t,e,.05))
    .sort((a,b)=>dist(t,a)-dist(t,b));
  const ally=[...s.members.values()].filter(q=>q!==m&&supporting(q)&&(q.tank.hp<q.tank.maxHp||(q.tank.kit?.overheatUntil??0)>s.elapsed)&&
    dist(t,q.tank)<=7&&s.lineOfSight(t,q.tank,.05))
    .sort((a,b)=>a.tank.hp/a.tank.maxHp-b.tank.hp/b.tank.maxHp)[0];
  let intercepted=false;
  for(let unit=0;unit<count;unit++){
    if(unit===0&&ally){
      const target=ally.tank;
      // Within a workshop the beam represents its continuous repair.
      // Outside it, one drone can extend the repair out to seven metres.
      if(target.hp<target.maxHp&&(ally.repairingUntil??0)<=s.elapsed){
        const amount=Math.min(target.maxHp-target.hp,mechanic?5:3);
        target.hp+=amount;k.repaired+=amount;
        ally.repairingUntil=s.elapsed+.6;
      }
      const cool=target.kit&&(target.kit.overheatUntil??0)>s.elapsed;
      if(cool){
        delete target.kit!.overheatUntil;
        target.kit!.cooledAt=s.elapsed;
        s.emit('scenery',target,undefined,'event',{actorId:m.id,target:target.id,weapon:'coolant'});
      }
      f.beams.push({unit,target:target.id,x:target.x,z:target.z,kind:cool?'cool':'repair'});
      continue;
    }
    if(s.wave>30&&!intercepted){
      if(s.expedition.operation){
        const incoming=s.hazards.filter(h=>h.kind==='circle'&&h.artillery?.style==='rocket'&&h.delay>0&&dist(t,h)<4)
          .sort((a,b)=>a.delay-b.delay);
        for(const h of incoming){
          const flight=h.artillery!,at=artilleryPosition(flight,h,1-h.delay/flight.duration);
          if(dist(t,at)>=4)continue;
          s.hazards.splice(s.hazards.indexOf(h),1);
          f.beams.push({unit,y:at.y,x:at.x,z:at.z,kind:'catch'});
          s.emit('hit',at,undefined,'enemy',{weapon:'rocket',y:at.y});
          f.blocks++;intercepted=true;break;
        }
        if(intercepted)continue;
      }
      const i=s.bullets.findIndex(b=>b.owner==='enemy'&&dist(t,b)<4);
      if(i>=0){
        const [b]=s.bullets.splice(i,1);f.blocks++;intercepted=true;
        f.beams.push({unit,y:b.y??.75,x:b.x,z:b.z,kind:'catch'});
        continue;
      }
    }
    const foe=targets.find(e=>e.hp>0);
    if(!foe)break;
    f.beams.push({unit,x:foe.x,z:foe.z,kind:'arc'});
    s.hurtEnemy(foe,combat?11:7,t,'roma',m.id,'drone',false);
    if(foe.hp<=0)f.kills++;
  }
  if(f.beams.length)s.emit('scenery',t,undefined,'event',{actorId:m.id,weapon:'drone'});
}
