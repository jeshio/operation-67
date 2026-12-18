import { GroundMarks } from './melee-warning';
import { clamp01, offset } from './melee-shape';
import { FAN, GATE, fanRay, localPoint, pulseLanes, redirect } from './ranged-shape';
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
  update(s:Simulation){
    const op=s.expedition!.operation!,g=op.ranged,t=op.tick;
    this.marks.count=this.wash.count=0;
    this.root.visible=!!g;
    if(!g)return;
    const at=(x:number,z:number)=>localPoint(g.origin,g.angle,x,z);
    if(g.kind==='squall'&&t<g.end){
      const second=!!g.second&&t>=redirect(g);
      const fire=second?g.second:g.fire;
      const progress=clamp01(1-(fire-t)/(second?FAN.warning:FAN.spin));
      if(t<fire+FAN.length||g.second&&!second){
        for(let i=0;i<4;i++){
          const {tip,angle}=fanRay(g,i,second);
          if(!s.lineOfSight(g.origin,tip))continue;
          const end=clipped(s,tip,angle,Math.max(17,g.range+4));
          if(t>=fire+FAN.length)continue;
          this.line(tip,end,.34);
          this.line(tip,end,.11,pink);
          this.line(tip,{x:tip.x+(end.x-tip.x)*progress,z:tip.z+(end.z-tip.z)*progress},.055,ivory);
        }
        const gap=g.gap+(second?g.shift:0);
        for(const sign of [-1,1]){
          const a=at(gap+sign*.72,g.range-1.45),b=at(gap+sign*.72,g.range+1.45);
          if(op.polar)this.line(a,b,.44,0x075464);
          this.line(a,b,.22,teal);
          this.line(a,at(gap+sign*.34,g.range-1.45),.22,ivory);
          this.line(b,at(gap+sign*.34,g.range+1.45),.22,ivory);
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
