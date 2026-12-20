import { wreckActive } from './operation';
import type { GameEvent, Simulation } from './simulation';
import { rescueFlight } from './workshop';
import { MODULES } from './modules';
import type { HolidayEffect } from './holiday';
import type { ArenaLayout } from './view';

/** Pace routine readouts at 15 Hz. Changes to health, dash availability,
 * wave or an objective always refresh immediately, even between ticks. */
export class PhoneHudClock {
  urgent=false;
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
    this.urgent=this.hp!==s.player.hp||this.wave!==s.wave||this.charge!==s.charge||
       this.dash!==dash||this.objective!==s.capture?.status||dt<=0;
    if(this.urgent){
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

/** Split routine DOM work between frames. A missed update carries its time
 * forward, so the lifetime of a notice doesn't depend on the display rate. */
export class SquadHudSchedule {
  private clock=new PhoneHudClock();
  private layout?:ArenaLayout;
  private elapsed=0;
  private namesIn=0;
  private skill=false;
  private allies=new Map<number,number>();

  advance(s:Simulation,dt:number,events:readonly GameEvent[],layout?:ArenaLayout,action=false){
    const paced=layout&&s.network&&!s.pvp&&!s.expedition?.eclipse&&s.phase==='playing'&&
      s.player.hp>0&&!s.breakTime&&!s.opening;
    if(!paced){
      this.layout=undefined;
      this.clock.reset();
      this.allies.clear();
      const elapsed=this.elapsed+dt;
      this.elapsed=0;
      return {hud:true,online:true,elapsed};
    }
    this.elapsed+=dt;
    this.namesIn-=dt;
    const due=this.clock.due(s,dt);
    const ready=!!s.player.kit&&s.player.kit.next<=s.elapsed;
    const tanks=s.allies??[];
    let changed=this.allies.size!==tanks.length;
    if(changed)this.allies.clear();
    for(const tank of tanks){
      if(this.allies.get(tank.id)!==tank.hp){changed=true;this.allies.set(tank.id,tank.hp);}
    }
    // Both the feed and the HUD consume discrete events. Never defer them.
    const urgent=action||this.clock.urgent||changed||this.layout!==layout||this.skill!==ready||
      events.some(e=>e.type!=='shot'&&e.type!=='scenery'&&e.type!=='hit'&&e.type!=='explode');
    this.skill=ready;
    this.layout=layout;
    // Below 20 FPS both timers can expire on every frame. Alternate the
    // routine work there, keeping touch feedback and urgent updates live.
    const slow=dt>=1/20;
    const hud=urgent||(slow?this.elapsed>dt:due);
    const namesDue=this.namesIn<=1e-8&&(!hud||this.namesIn<=-dt+1e-8||dt>=1/30);
    const online=urgent||(slow?!hud:namesDue);
    if(online)this.namesIn=urgent?1/20:Math.max(0,this.namesIn+1/20);
    const elapsed=this.elapsed;
    if(hud)this.elapsed=0;
    return {hud,online,elapsed};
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
