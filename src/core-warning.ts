import { beams, CORE, waveRadius } from './citadel-shape';
import { GroundMarks } from './melee-warning';
import { clamp01, offset } from './melee-shape';
import type { Simulation } from './simulation';

const red=0xff341e,amber=0xffb43a,mint=0x55ffce,white=0xfff4ba;
export class CoreWarning extends GroundMarks {
  update(s:Simulation){
    const op=s.expedition!.operation!,a=op.attack!,t=op.tick;
    const active=t>=a.fire,release=t>=a.recover-42;
    this.root.visible=t<a.end||a.kind==='ring'&&release;
    this.wash.count=this.marks.count=0;
    if(!this.root.visible)return;
    const progress=clamp01((t-a.lock)/(a.fire-a.lock));
    if(a.kind==='ring'){
      const r=release?7.8:waveRadius(a,t);
      const point=(i:number)=>offset(a.origin,a.angle+CORE.gap+(Math.PI-CORE.gap)*i/48,r);
      for(let j=0;j<96;j++){
        const p=point(j),q=point(j+1);
        this.line(p,q,CORE.edge*2,active?red:amber);
        if(active||j<96*progress)this.line(p,q,.15,white);
      }
      for(const side of [-1,1]){
        const edge=a.angle+side*CORE.gap;
        this.line(offset(a.origin,edge,CORE.tip),offset(a.origin,edge,Math.max(16,r)),.16,mint);
      }
      for(const d of [6,8,10])this.arrow(offset(a.origin,a.angle,d),a.angle+Math.PI,mint);
    }else for(const {tip,angle,length} of beams(s,a,t)){
      if(length<=0)continue;
      const shot=a.kind==='salvo',live=shot?t>=a.fire+tip.barrel*CORE.step:active;
      if(shot&&live)continue;
      const end=offset(tip,angle,length),color=t<a.lock?amber:red;
      this.line(tip,end,2*CORE.width,live?red:undefined);
      for(const side of [-1,1]){
        const edge=angle+side*Math.PI/2;
        this.line(offset(tip,edge,CORE.width),offset(end,edge,CORE.width),.12,color);
      }
      this.line(tip,offset(tip,angle,length*progress),live ? 0.31 : 0.09,white);
      for(let d=.72;d<length-.4;d+=1.55){
        const p=offset(tip,angle,d);
        if(a.kind==='turn')this.arrow(p,angle+Math.sign(a.sweep)*Math.PI/2,white);
        else if(shot)this.arrow(p,angle,amber);
        else if(!live)this.line(offset(p,angle+.98,.45),offset(p,angle+.98,-.45),.1,color);
      }
      if(shot)for(let j=0;j<=tip.barrel;j++){
        const p=offset(tip,angle,.24+j*.28);
        this.line(offset(p,angle+Math.PI/2,.38),offset(p,angle-Math.PI/2,.38),.16,white);
      }
    }
    this.flush();
  }
}
