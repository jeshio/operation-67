import { wreckActive } from './operation';
import type { GameEvent, Simulation } from './simulation';
import { rescueFlight } from './workshop';
import { MODULES } from './modules';
import type { HolidayEffect } from './holiday';

/** Pace routine readouts at 15 Hz. Changes to health, dash availability,
 * wave or an objective always refresh immediately, even between ticks. */
export class PhoneHudClock {
  private remaining=0;
  private hp=0;
  private wave=0;
  private charge=0;
  private dash=false;
  private objective?:string;

  reset(){this.remaining=0;}

  due(s:Simulation,dt:number){
    const dash=s.dashTime>0||s.dashCooldown>0&&!s.player.extraDash;
    this.remaining-=dt;
    if(this.hp!==s.player.hp||this.wave!==s.wave||this.charge!==s.charge||
       this.dash!==dash||this.objective!==s.capture?.status||dt<=0){
      this.hp=s.player.hp;this.wave=s.wave;this.charge=s.charge;
      this.dash=dash;this.objective=s.capture?.status;
      this.remaining=1/15;
      return true;
    }
    if(this.remaining>1e-8)return false;
    this.remaining=Math.max(0,this.remaining+1/15);
    return true;
  }
}

export const bonusLabel:Record<HolidayEffect,string>={
  rapid:'×2',repair:'Щит',blizzard:'−25%',tailwind:'+30%',express:'+65%',
};

export function nextDelivery(s:Simulation){
  if(s.intercept)return;
  const list=wreckActive(s.expedition?.operation)?s.deliveries.filter(d=>d.source!=='boss'):s.deliveries;
  return list.find(d=>!d.landed)??list[0];
}

export function rescueName(s:Simulation){
  let nearest, distance=Infinity;
  for(const t of s.rescueSites){
    if(rescueFlight(s.allies??[],t.id))continue;
    const d=Math.hypot(s.player.x-t.x,s.player.z-t.z);
    if(d<distance){nearest=t;distance=d;}
  }
  return nearest?(nearest.displayName||'Напарник'):'';
}

interface PhoneNotices {
  boss:boolean;
  warning:boolean;
  upgrade:boolean;
  lastStand:boolean;
  hint:string;
}

/** An imminent attack takes the row even while a teammate needs help. */
export function phoneStatus(s:Simulation,{boss,warning,upgrade,lastStand,hint}:PhoneNotices){
  const me=s.player;
  if(warning)return 'boss-bars';
  if(me.hp>0&&s.rescueSites.length)return 'crew-rescue';
  if(s.capture&&s.capture.status!=='complete')return 'objective';
  if(lastStand)return 'last-stand';
  if(upgrade)return 'upgrade-notice';
  if(s.breakTime>0)return 'break-note';
  if(boss)return 'boss-bars';
  if(hint)return 'world-hint';
  if(me.hp>0&&me.adrenaline)return 'adrenaline-status';
  if(nextDelivery(s)?.landed===false)return 'support-status';
  return null;
}

export function nearbyModule(s:Simulation){
  if(s.player.hp<=0)return '';
  let distance=3.5,nearest;
  for(const p of s.pickups){
    if(p.kind!=='module'||!p.module||p.flight||p.life<=0)continue;
    const d=Math.hypot(s.player.x-p.x,s.player.z-p.z);
    if(d<distance){nearest=p;distance=d;}
  }
  if(!nearest?.module)return '';
  const item=MODULES[nearest.module];
  const lock=s.moduleBlock(nearest,s.player);
  return lock?item.name+' · '+lock:item.name;
}

export function pickupCaption(e:GameEvent,localId?:number,pvp=false){
  // The network view remaps the local rescue target to zero.
  if(e.type==='rescue')return e.target===0||e.target===localId?'Снова в бою!':'';
  if(localId!==undefined&&e.actorId!==localId)return '';
  if(e.type!=='pickup'&&e.type!=='zoneRepair'&&e.type!=='evade')return '';
  if(e.type==='evade')return e.amount?'Рывок +'+e.amount:'Рывок!';
  if(pvp&&e.type==='pickup'&&e.text)return e.text;
  if(e.pickupKind==='rapid')return 'Огонь ×2';
  if(!e.amount)return '';
  return '+'+Math.round(e.amount*10)/10+(e.pickupKind==='charge'?' заряда':' брони');
}
