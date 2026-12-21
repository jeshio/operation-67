import type { GameEvent } from './simulation';
import type { Pilot } from './roles';

// Local visual time only. Start the breakup at quarter speed and return to
// real time over 0.6 seconds. Integrating the ramp keeps 30 and 120 Hz in sync.
export function bossBlastAge(seconds:number){
  const t=Math.min(.6,Math.max(0,seconds));
  return t*(.25+.75*t/1.2)+Math.max(0,seconds-.6);
}
/** Same per-hit envelope drives the HUD, particles, camera and metal impact. */
export function hitFeedback(e: Pick<GameEvent,'damage'|'hpAfter'|'maxHp'>, fallbackHp=100, fallbackMax=100){
  const hp=Math.max(0,e.hpAfter??fallbackHp),max=Math.max(1,e.maxHp??fallbackMax);
  const intensity=1+1.3*(1-Math.min(1,hp/max));
  const force=Math.min(1,Math.max(0,e.damage??0)/25);
  return {
    intensity,opacity:.16+.14*force+.12*(intensity-1),
    duration:Math.min(.5,(.16+force*.09)*intensity),shake:Math.min(.28,(.035+force*.07)*intensity),
    sparks:Math.ceil((3+force*3)*intensity),blast:(.28+force*.15)*intensity,volume:Math.min(1,.38*intensity+force*.1)
  };
}

/** NetworkGame maps the local target to 0 before handing events to the view. */
export function armorHit(e:GameEvent){
  return e.type==='hit'&&e.target===0&&(e.damage??0)>0;
}

export function ownShotHit(e:GameEvent,localId:number){
  return e.type==='hit'&&e.owner==='roma'&&e.source===localId&&(e.damage??0)>0&&
    e.target!==undefined&&e.target!==0&&e.target!==localId&&
    (e.weapon==='roma'||e.weapon==='arc'||e.weapon==='splash'||e.weapon==='breaker');
}

/** Brief paint highlight, slower edge fade. A burst builds on the remaining tint. */
export class DamagePulse {
  armor=0;
  edge=0;
  strike(opacity:number){
    this.armor=1;
    this.edge=Math.min(.54,Math.max(opacity,this.edge)+Math.min(.14,this.edge*.7));
  }
  advance(dt:number){
    this.armor=Math.max(0,this.armor-4.8*dt);
    this.edge=Math.max(0,this.edge-.59*dt);
  }
  reset(){this.armor=this.edge=0;}
}

// Fractions of the camera's resting distance. A double barrel fires as one shot.
const recoil:Record<Pilot,number>={
  scout:.009, engineer:.012, recruit:.016, assault:.019, guardian:.022, artillery:.029,
};
const hitTime=.24,killTime=.4;

export class ShotFeedback {
  private strength=0;
  private age=0;
  markTime=0;

  handle(events:readonly GameEvent[],localId:number,role:Pilot='recruit'){
    let mark:'hit'|'kill'|undefined;
    // The host delivers damage and destruction in the same simulation step.
    // An explosion can omit the shooter, so match the last damage to that target.
    let targets:Set<number>|undefined;
    for(const e of events){
      const own=e.owner==='roma'&&e.source===localId;
      const gun=own&&(e.weapon==='roma'||e.weapon==='arc');
      if(e.type==='shot'&&gun){
        this.age=0;
        this.strength=recoil[e.artillery==='shell'?'artillery':role]*(e.powered?1.15:1);
      }
      if(e.target===undefined||e.target===0||e.target===localId)continue;
      if(e.type==='hit'&&(e.damage??0)>0){
        if(ownShotHit(e,localId)){
          (targets??=new Set()).add(e.target);
          // Don't overwrite the first part of a red cross with another hit.
          if(this.markTime<=hitTime)mark??='hit';
        }else targets?.delete(e.target);
      }
      if(e.type==='explode'&&targets?.has(e.target)&&(e.source===undefined||own)){
        mark='kill';
      }
    }
    if(mark)this.markTime=mark==='kill'?killTime:hitTime;
    return mark;
  }

  advance(dt:number){
    this.markTime=Math.max(0,this.markTime-dt);
    if(!this.strength)return 0;
    this.age+=dt;
    const t=this.age/.18;
    if(t>=1){this.strength=0;return 0;}
    // Quick push, then ease back to rest without oscillation or accumulated drift.
    return this.strength*(t<.2?1-(1-5*t)**2:((1-t)/.8)**2);
  }

  reset(){this.age=this.strength=this.markTime=0;}
}
