import { gunOffline, markedGap, rotarySpec, rotorRay, spinTravel, type Rotary } from './squall-shape';
import { GroundMarks } from './melee-warning';
import { clamp01, offset } from './melee-shape';
import { GATE, localPoint, pulseLanes } from './ranged-shape';
import { coverHitTime } from './tank-shape';
import type { Point, Simulation } from './simulation';

const ivory=0xfff6cc,red=0xf03417,pink=0xff3883,teal=0x36ffdc;
export function clipped(s:Simulation,p:Point,a:number,length:number){
  const end=offset(p,a,length);
  let d=length;
  for(const o of s.obstacles){
    const hit=coverHitTime(p,end,o);
    if(hit!==undefined)d=Math.min(d,hit*length);
  }
  return offset(p,a,d);
}
export class RangedWarning extends GroundMarks {
  private spin(s:Simulation,g:Rotary,t:number){
    const r=rotarySpec(g.variant).scale*4.7;
    // Show the whole turn before firing, then just the approaching arc.
    const winding=t<g.fire;
    const arc=winding?g.side*2*Math.PI:spinTravel(g,t+21)-spinTravel(g,t);
    const n=winding?48:12;
    for(let i=0;i<n;i++){
      const a=g.angle+arc*i/n,b=a+arc/n;
      const p=offset(g.origin,a,r),q=offset(g.origin,b,r);
      if(!s.lineOfSight(g.origin,p)||!s.lineOfSight(g.origin,q))continue;
      const arrow=(i+1)%(winding?8:6)===0;
      this.line(p,q,.22,arrow?ivory:0xff591a);
      if(arrow)this.arrow(q,b+g.side*Math.PI/2,ivory);
    }
  }
  update(s:Simulation){
    const op=s.expedition!.operation!,g=op.ranged,t=op.tick;
    this.marks.count=this.wash.count=0;
    this.root.visible=!!g;
    if(!g)return;
    const at=(x:number,z:number)=>localPoint(g.origin,g.angle,x,z);
    if('mode' in g&&t<g.end){
      const active=t>=g.fire;
      const progress=clamp01((t-g.start)/(g.fire-g.start));
      if(g.mode==='spin'&&!op.polar?.guns?.every(gun=>!gun.hp))this.spin(s,g,t);
      for(const side of [-1,1]){
        if(gunOffline(op,side))continue;
        const {tip,angle}=rotorRay(g,side,t,op);
        if(!s.lineOfSight(g.origin,tip))continue;
        const end=clipped(s,tip,angle,Math.max(18,g.range+5));
        const d=Math.hypot(end.x-tip.x,end.z-tip.z);
        if(!active){
          this.line(tip,end,.42);
          this.line(tip,end,.12,pink);
          this.line(tip,offset(tip,angle,d*progress),.045,ivory);
        }
        // A row of chevrons indicates the direction of the sweep only.
        // It is clipped against the same cover as the actual firing line.
        if(g.mode==='cross'||g.mode==='sweep'||g.mode==='return'||g.mode==='corridor'){
          const back=g.mode==='return'&&t>=(g.fire+g.end)/2-11;
          const turn=g.mode==='cross'?-side:back?-g.side:g.side;
          const across=angle+turn*Math.PI/2;
          for(let j=1;j<4;j++){
            const ahead=rotorRay(g,side,Math.max(t,g.fire)+j*8,op);
            const point=offset(ahead.tip,ahead.angle,Math.max(.5,g.range-2.6));
            if(d>g.range-2.6&&s.lineOfSight(ahead.tip,point))this.arrow(point,across,0xffb83d);
          }
        }
      }
      if((g.mode==='split'||g.mode==='corridor')&&!op.polar?.guns?.some(gun=>!gun.hp)){
        const gap=markedGap(g,t);
        for(const side of [-1,1]){
          const a=at(gap+side*.68,g.range-.93),b=at(gap+side*.68,g.range+.93);
          if(!s.lineOfSight(g.origin,b))continue;
          this.line(a,b,.38,0x075464);
          this.line(a,b,.19,teal);
          this.line(a,at(gap+side*.34,g.range-.93),.18,ivory);
          this.line(b,at(gap+side*.34,g.range+.93),.18,ivory);
        }
      }
    }else if(g.kind==='barrier'){
      const age=t-g.fire;
      if(age<10){
        for(const lane of pulseLanes(g)){
          const edge=lane.width/2;
          for(let j=0;j<10;j++){
            const x=lane.x+edge*((j+.5)/5-1);
            const p=at(x,0),q=clipped(s,p,g.angle,GATE.range);
            if(!s.lineOfSight(g.origin,p))continue;
            this.line(p,q,lane.width/10);
            if(j===0||j===9)this.line(p,q,.13,red);
            if(j===2||j===7){
              const r=clipped(s,p,g.angle,GATE.range*clamp01(1+age/GATE.lock));
              this.arrow(r,g.angle,ivory);
            }
          }
        }
      }else if(age<54){
        const side=age<24?-1:1,p=at(side*GATE.cannon,GATE.tip);
        if(s.lineOfSight(g.origin,p))this.line(p,clipped(s,p,g.angle,16),.12,0xffaa19);
      }
    }else if(g.kind==='hail'&&t<g.fire){
      for(const side of [-1,1]){
        const p=at(side*1.6,-1);
        this.line(offset(p,g.angle,-.62),offset(p,g.angle,.62),.16,0xffaf17);
        this.line(offset(p,g.angle+Math.PI/2,-.46),offset(p,g.angle+Math.PI/2,.46),.12,ivory);
      }
    }
    this.flush();
  }
}

// Shared by the light preview and the Polar Station's powered emitters.
// Use translucent ground geometry instead of additional shadow maps on mobile.
export class Searchlights extends GroundMarks {
  update(s:Simulation,beams:{origin:Point;aim:Point}[],low:boolean){
    this.marks.count=this.wash.count=0;
    this.root.visible=beams.length>0;
    for(const {origin,aim} of beams){
      const a=Math.atan2(aim.x-origin.x,aim.z-origin.z);
      const d=Math.hypot(aim.x-origin.x,aim.z-origin.z);
      const span=Math.atan2(1.25,d);
      for(const side of [-1,1]){
        const angle=a+side*span;
        this.line(origin,clipped(s,origin,angle,d),.075,0xffe7a3);
      }
      if(!low){
        for(let i=-3;i<=3;i++){
          const angle=a+span*i/4;
          this.line(origin,clipped(s,origin,angle,d),.14,0xffefc1);
        }
      }
      const center=clipped(s,origin,a,d);
      for(let i=0;i<12;i++){
        const edge=(j:number)=>offset(center,j*Math.PI/6,1.14);
        this.line(edge(i),edge(i+1),.11,ivory);
      }
    }
    this.flush();
  }
  constructor(){
    super();
    this.marks.material=this.marks.material.clone();
    this.marks.material.opacity=.32;
    this.marks.renderOrder=2;
  }
}
