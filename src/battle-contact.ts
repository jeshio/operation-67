import type {GameEvent,Point,Simulation} from './simulation';
import {freight} from './arsenal-shape';
import {streetPlan} from './world-layout';
import {barrierType} from './street-models';

export function overRiver(s:Simulation,p:Point){
  return (s.expedition?.arena===0||s.expedition?.arena===5)&&!!s.districtField?.water.some(w=>
    Math.abs(p.x-w.x)<w.w/2&&Math.abs(p.z-w.z)<w.d/2);
}

export function impactMaterial(s:Simulation,e:GameEvent){
  if(e.type==='scenery'&&e.owner==='prop'){
    const op=s.expedition?.operation;
    if(op?.works&&(op.foundry||e.weapon==='tree'||e.weapon==='shrub'||Math.abs(e.x)<3))return 'steel';
    if(e.weapon==='fence'||e.weapon==='tree')return 'wood';
    if(e.weapon==='lamp'||e.weapon==='sign')return 'steel';
  }
  if(e.type!=='hit'||e.target!==undefined||e.weapon)return;
  const o=s.obstacles.find(b=>Math.abs(b.x-e.x)<=b.w/2+.35&&Math.abs(b.z-e.z)<=b.d/2+.35);
  if(!o||o.yaw||!s.life)return;
  const district=streetPlan(s.life.key).district;
  if(s.expedition?.arena===5&&freight(o.id))return 'steel';
  if(s.expedition?.operation?.works&&(o.id<308||o.id>=350&&o.id<370))return 'steel';
  if(s.expedition?.arena===6&&o.kind==='cover'&&o.w>o.d)return 'wood';
  if(o.kind!=='crate')return district===0?'snow':'steel';
  const type=barrierType(district,o.id);
  if(type==='brick')return 'brick';
  return type==='logs'||type==='wood'?'wood':'steel';
}

// Only a round that has crossed the closest point may whistle. A hit
// disappears from the simulation before it can cross the driver's hull.
export class Flybys{
  private next=0;
  private last=-1;
  private checked=new Set<number>();
  reset(){this.next=0;this.last=-1;this.checked.clear();}
  sample(s:Simulation){
    if(s.elapsed<this.last)this.reset();
    if(s.elapsed===this.last)return;
    const dt=Math.min(.12,Math.max(.035,s.elapsed-this.last));
    this.last=s.elapsed;
    if(s.elapsed<this.next||s.player.hp<=0)return;
    for(const b of s.bullets){
      if(b.owner!=='enemy'||this.checked.has(b.id))continue;
      const x=b.x-s.player.x,z=b.z-s.player.z;
      if(x*x+z*z>10)continue;
      const v2=b.vx*b.vx+b.vz*b.vz;
      if(!v2)continue;
      const t=(x*b.vx+z*b.vz)/v2;
      if(t<0||t>dt)continue;
      const dx=x-b.vx*t,dz=z-b.vz*t,d=dx*dx+dz*dz;
      if(d<1||d>5.76)continue;
      if(this.checked.size>=48)this.checked.delete(this.checked.values().next().value!);
      this.checked.add(b.id);
      this.next=s.elapsed+.42;
      return b;
    }
  }
}
