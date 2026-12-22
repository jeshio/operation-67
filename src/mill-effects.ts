import { millStacks } from './arenas';
import { sizes } from './boss-size';
import { blade, BORER, borePosition, DISC, drive, firstPassEnd, offset, sawBase, submerged, swingAt, tunnel, wingStart, type Melee, type Sweep } from './melee-shape';
import type { Operation } from './operation';
import type { Point } from './simulation';
import type { StreetMeshes } from './street-models';
import { obstacleHitTime } from './tank-shape';

// The mill saw retraces its first pass. Test the actual tick segments:
// the interpolation of an arc can reach past a straight chord.
export function threatenedStacks(m:Melee){
  const ids=new Set<number>();
  const sweep=(a:Point,b:Point,r:number)=>{
    for(const o of millStacks)if(!ids.has(o.id)&&obstacleHitTime(a,b,o,r)!==undefined)ids.add(o.id);
  };
  if(m.kind==='saw'){
    let prev=blade(m,0);
    for(let tick=m.fire+1;tick<=firstPassEnd(m);tick++){
      const next=blade(m,swingAt(m,tick));
      sweep(prev,next,DISC.radius);
      prev=next;
    }
    if(m.mill.travel)sweep(m.origin,sawBase(m,1),sizes.saw.radius);
  }else{
    const end=drive(m,wingStart(m));
    if(tunnel(m.bore.mode)){
      sweep(borePosition(m,m.lock),borePosition(m,m.fire-1),BORER.radius*.72);
      sweep(m.origin,m.origin,BORER.blast);
    }
    if(m.length){
      sweep(m.origin,end,BORER.radius);
      sweep(offset(m.origin,m.angle,BORER.tip),offset(end,m.angle,BORER.tip),BORER.bit);
    }
    m.wings.forEach((d,i)=>{
      if(d>BORER.radius)sweep(end,offset(end,m.angle+(i?1:-1)*Math.PI/2,d),BORER.width);
    });
  }
  return ids;
}

// Raised amber chevrons remain visible when the player's hull masks the
// ground strip. Remove each one as the returning blade passes it.
function returning(b:StreetMeshes,m:Sweep,t:number,still:boolean){
  if(!m.repeat||m.mill.mode!=='chain'||t<firstPassEnd(m)||t>=m.end)return;
  const length=blade(m,swingAt(m,t)).distance;
  for(let i=0;i<4;i++){
    const d=2.6+i*2.4;
    if(d+.5>=length)break;
    const a=m.angle,base=offset(m.origin,a,d);
    const color=!still&&Math.floor(t/5+i)%4===0?0xfff5ce:0xffab29;
    for(const sign of [-1,1]){
      const p=offset(base,a+sign*Math.PI/2,.38);
      b.put('lit',color,p.x,1.34,p.z,.16,.155,1.04,a+sign*.84);
    }
  }
}

export function splinters(b:StreetMeshes,p:Point,t:number,small:boolean,drill:boolean){
  if(t>.84)return;
  const count=small?10:17;
  for(let j=0;j<count;j++){
    const a=j*2.4+p.z,u=t/(.44+(j%5)*.096);
    if(u>=1)continue;
    const d=(drill?3.3:2.3)*u,dx=Math.sin(a),dz=Math.cos(a);
    const y=.89*(1-u)+(drill?8:5.7)*u*(1-u);
    b.put('box',j%3?0xffc177:0x804630,p.x+dx*(.82+d),y,p.z+dz*d,
      .1,.13,j%3 ? 0.37 : 0.79,a,t*9,a+t*5);
  }
}

// A cleared opening stays legible into waves 19 and 20. Only the live
// obstacle list determines which scars survive a reconnect.
export class MillEffects {
  private locked?:Melee;
  private threatened=new Set<number>();
  update(b:StreetMeshes,op:Operation,still:boolean){
    const m=op.melee,t=op.tick;
    if(!m||t<m.lock||t>=m.end){
      this.locked=undefined;this.threatened.clear();
      return;
    }
    if(m.lock!==this.locked?.lock||m.source!==this.locked.source||m.kind!==this.locked.kind){
      this.locked=m;
      this.threatened=threatenedStacks(m);
    }
    if(m.kind==='saw')returning(b,m,t,still);
    else if(!still&&submerged(m,t)){
      const p=borePosition(m,t);
      for(const stack of millStacks){
        const d=Math.hypot(stack.x-p.x,stack.z-p.z);
        if(d>6)continue;
        for(let j=0;j<5;j++){
          const u=(t/29+j*.2)%1;
          b.put('stone',0xe7f8ff,stack.x+Math.sin(stack.id+j*4)*1.7,.15+u*(1-u)*(6-d)*.35,
            stack.z+Math.cos(j)*1.26,.1,.08,.11,t*.13);
        }
      }
    }
  }
  warning(b:StreetMeshes,id:number,p:Point,w:number,d:number,h:number){
    if(!this.threatened.has(id))return;
    for(const sign of [-1,1]){
      const x=p.x+sign*w*.31;
      b.put('lit',0xff4723,x,h+.12,p.z,.18,.12,d+.1);
      for(const k of [-1,1])b.put('lit',0xff4723,x,h*.58,p.z+k*(d/2+.048),.18,h,.09);
    }
    for(const k of [-1,1])b.put('lit',0xffe09a,p.x,h+.23,p.z,.14,.11,1.26,k*.79);
  }
}
