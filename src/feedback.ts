import type { GameEvent } from './simulation';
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
