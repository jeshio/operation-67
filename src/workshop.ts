import type { CoopSimulation,Member } from './coop';
import type { Point,Tank,Simulation } from './simulation';
import type { Zone } from './skills';
import { SUPPORT,supporting } from './squad-support';
import { powerDuration } from './roles';

export const SHOP={pulses:9,interval:.65,reach:12,arm:.35,flight:.8,rescue:.9,plates:.45} as const;
type Trip=Point&{to:number;start:number;until:number};
export type Delivery=Trip&{armor:number;epoch:number};
export type Airlift=Trip&{mode:'rescue'|'plates';landed?:true};

const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
export function canDispatch(t:Tank,now:number){
  const k=t.kit,f=k?.field;
  return t.role==='engineer'&&!!k&&!!f&&!k.delivery&&!!f.parts&&now<k.next&&now<f.until;
}

// Both the preview and the host rank by missing fraction, then distance.
// A drone already on its way reserves its recipient across the whole squad.
export function patient(crew:Tank[],station:Zone){
  let best:Tank|undefined;
  for(const t of crew){
    if(t.hp<=0||t.hp>=t.maxHp||t.netInactive||distance(t,station)>SHOP.reach)continue;
    if(crew.some(q=>q.hp>0&&!q.netInactive&&q.kit?.delivery?.to===t.id))continue;
    if(!best||t.hp/t.maxHp<best.hp/best.maxHp||
      t.hp/t.maxHp===best.hp/best.maxHp&&distance(t,station)<distance(best,station))best=t;
  }
  return best;
}

export function deliveryPreview(s:Simulation){
  const t=s.player;
  if(!s.breakTime&&canDispatch(t,s.elapsed)&&s.elapsed-t.kit!.last>=SHOP.arm)
    return patient(s.allies??s.targetPlayers(),t.kit!.field!);
}

function activeCrew(s:CoopSimulation){
  return [...s.members.values()].filter(supporting).map(q=>q.tank);
}
export function dispatch(s:CoopSimulation,m:Member,pulse:number){
  const t=m.tank,k=t.kit!,f=k.field!,start=s.elapsed;
  if(start-k.last<SHOP.arm)return;
  const target=patient(activeCrew(s),f);
  if(!target)return;
  // Consume precisely the pulses still in the station. No new cast or combo.
  k.delivery={x:f.x,z:f.z,to:target.id,epoch:target.controlEpoch??0,start,
    until:start+Math.min(SHOP.flight,.3+distance(target,f)/24),armor:f.parts!*pulse};
  delete k.field;
  s.emit('scenery',f,undefined,'event',{actorId:t.id,target:target.id,weapon:'dispatch'});
}

export function rescueFlight(crew:readonly Tank[],id:number){
  return crew.find(t=>t.hp>0&&!t.netInactive&&t.kit?.airlift?.mode==='rescue'&&
    !t.kit.airlift.landed&&t.kit.airlift.to===id)?.kit?.airlift;
}
export function rescueProgress(crew:readonly Tank[],id:number,now:number){
  const trip=rescueFlight(crew,id);
  return trip?Math.min(1,Math.max(0,(now-trip.start)/SHOP.rescue)):undefined;
}
export function rescueTarget(t:Tank,crew:Tank[],wrecks:Tank[]){
  return wrecks.filter(w=>!rescueFlight(crew,w.id))
    .sort((a,b)=>distance(t,a)-distance(t,b))[0];
}
export function canRedeploy(t:Tank,left:number){
  return t.role==='engineer'&&!!t.kit&&!t.kit.airlift&&left>0&&left<=powerDuration(t)-SHOP.arm;
}
const eligible=(s:CoopSimulation,m:Member)=>m.present&&m.connected&&!m.away&&m.tank.hp<=0&&
  m.rescueProgress!==undefined&&m.deadWave===s.wave&&m.rescuedWave!==s.wave;

function redeploy(s:CoopSimulation,m:Member){
  const t=m.tank,start=s.elapsed;
  const target=s.soloCrew?t:rescueTarget(t,activeCrew(s),
    [...s.members.values()].filter(q=>eligible(s,q)).map(q=>q.tank));
  if(!target)return;
  t.kit!.airlift={x:t.x,z:t.z,to:target.id,start,mode:s.soloCrew?'plates':'rescue',
    until:start+(s.soloCrew?SHOP.plates:SHOP.rescue)};
  s.emit('scenery',t,undefined,'event',{actorId:t.id,target:target.id,weapon:'dispatch'});
}

// Resolve on the host after instant revives. A later rescue may finish after
// the ultimate ends, but a wave transition cancels all flights.
export function serviceDrones(s:CoopSimulation,m:Member,press:boolean,rescue:(q:Member)=>boolean){
  const t=m.tank,k=t.kit!;
  if(!supporting(m)||s.breakTime||s.opening){
    delete k.delivery;delete k.airlift;return;
  }
  const pack=k.delivery;
  if(pack){
    const target=s.members.get(pack.to);
    if(!target||!supporting(target)||(target.tank.controlEpoch??0)!==pack.epoch)delete k.delivery;
    else if(s.elapsed>=pack.until){
      const q=target.tank,value=Math.min(pack.armor,q.maxHp-q.hp);
      if(value>0){
        q.hp+=value;k.repaired+=value;target.repairingUntil=s.elapsed+.6;
        s.emit('heal',q,undefined,'roma',{actorId:m.id,target:q.id,amount:value,weapon:'delivery'});
      }
      delete k.delivery;
    }
  }
  const lift=k.airlift;
  if(lift&&!lift.landed){
    const target=s.members.get(lift.to);
    if(!target||(lift.mode==='rescue'?!eligible(s,target):!s.soloCrew))delete k.airlift;
    else if(s.elapsed>=lift.until){
      if(lift.mode==='plates'){
        m.reserve={hp:SUPPORT.reserve,until:s.elapsed+SUPPORT.reserveSeconds};
        s.emit('shield',t,undefined,'roma',{actorId:m.id,target:m.id,weapon:'plates'});
        lift.landed=true;
      }else if(rescue(target))lift.landed=true;
      else delete k.airlift;
    }
  }
  if(m.powerTime<=0&&k.airlift?.landed)delete k.airlift;
  if(press&&canRedeploy(t,m.powerTime))redeploy(s,m);
}
