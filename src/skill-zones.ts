import type { Point, Tank } from './simulation';

type Field={center:Point;r:number;id:string;strict?:boolean}&(
  {kind:'shield';owner:Tank;until:number}|{kind:'repair'}
);
export type Boundary={field:Field;distance:number;opacity:number;arrow:number;afterglow:number};

const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
const inside=(f:Field,d:number)=>f.strict?d<f.r:d<=f.r;

// Use the same snapshot for hull effects and boundary hints. The repair station
// has an open boundary, while support from a copy includes the edge.
export function supportFields(friends:Tank[],now:number){
  const fields:Field[]=[];
  for(const t of friends){
    const k=t.kit;
    if(!k||t.hp<=0||t.netInactive)continue;
    const f=k.field&&k.field.until>now?k.field:undefined;
    if(f&&t.role==='engineer')fields.push({kind:'repair',center:f,r:f.r,strict:true,id:t.id+'/repair/'+f.until});
    for(const link of k.bonds??[]){
      if(link.until<=now)continue;
      const id=t.id+'/'+link.index+'/'+link.until;
      if(link.index===2)fields.push({kind:'shield',owner:t,center:link,r:2.5,until:link.until,id});
      if(link.index===4)fields.push({kind:'repair',center:link,r:3,id});
    }
  }
  return fields;
}

export function skillSupport(fields:Field[],target:Point){
  const effects={shield:false,repair:false};
  for(const f of fields)if(inside(f,distance(target,f.center)))effects[f.kind]=true;
  return effects;
}

// Only the local driver sees guidance. Remember actual crossings, so an expired
// ability, a reconnect outside a field, or a nearby new cast never sends them back.
export class BoundaryTracker {
  private covered=new Set<string>();
  private exit?:{id:string;at:number};
  private player?:number;
  reset(){this.covered.clear();this.exit=undefined;this.player=undefined;}
  update(fields:Field[],player:Tank|undefined,now:number):Boundary|undefined{
    if(!player||player.netInactive||player.hp<=0||!fields.length){this.reset();return;}
    if(this.player!==player.id)this.reset();
    this.player=player.id;
    const active=skillSupport(fields,player);
    let best:Boundary|undefined,exitAt=0;
    for(const field of fields){
      const d=distance(player,field.center),delta=d-field.r;
      const covered=inside(field,d);
      if(!covered&&active[field.kind])continue;
      const crossing=!covered&&this.covered.has(field.id);
      const leftAt=crossing?now:!covered&&this.exit?.id===field.id?this.exit.at:-Infinity;
      const age=now-leftAt;
      const arrow=age>=0?Math.min(1,Math.max(0,(1.15-age)/.32),Math.max(0,(3.8-delta)/1.25)):0;
      const range=delta>0?1.65:Math.min(2.6,field.r*.64);
      const opacity=Math.min(1,Math.max(0,(range-Math.abs(delta))/.75));
      if(!opacity&&!arrow)continue;
      // Don't mark a seam inside the union of two shields or two stations.
      if(covered&&fields.some(f=>f!==field&&f.kind===field.kind&&
        Math.hypot(field.center.x+(player.x-field.center.x)*field.r/d-f.center.x,
          field.center.z+(player.z-field.center.z)*field.r/d-f.center.z)<f.r-.01))continue;
      if(best&&(best.arrow>arrow||best.arrow===arrow&&best.opacity>=opacity))continue;
      best={field,distance:d,opacity,arrow,afterglow:arrow*Math.max(0,1-age/.22)};
      if(arrow)exitAt=leftAt;
    }
    this.covered.clear();
    for(const f of fields)if(inside(f,distance(player,f.center)))this.covered.add(f.id);
    this.exit=best?.arrow?{id:best.field.id,at:exitAt}:undefined;
    return best;
  }
}
