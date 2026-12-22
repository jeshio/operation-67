import { beams, CORE, touches, waveRadius, type Strike } from './citadel-shape';
import { CONFIG } from './config';
import { apronHeight } from './district-height';
import { GroundMarks } from './melee-warning';
import { clamp01, offset } from './melee-shape';
import type { Point, Simulation } from './simulation';

const red=0xff341e,amber=0xffb43a,mint=0x55ffce,white=0xfff4ba;
export class CoreWarning extends GroundMarks {
  // Long rays cross the two ramps. Split only the paint, never the host ray.
  private stripe(p:Point,angle:number,length:number,width:number,color?:number){
    for(let d=0;d<length;d+=3.5){
      this.line(offset(p,angle,d),offset(p,angle,Math.min(length,d+3.5)),width,color);
    }
  }
  private passage(a:Strike,r:number,release:boolean,chase:boolean){
    // Parallel insets reserve the tank radius plus the wave lip. This is
    // the same tangent as safeGap(), rather than a narrower fixed angle.
    const clearance=CONFIG.player.radius+CORE.edge+.1;
    for(const side of [-1,1]){
      const edge=a.angle+side*CORE.gap;
      const origin=offset(a.origin,edge-side*Math.PI/2,clearance);
      const end=release?7.8:CORE.extent;
      this.stripe(offset(origin,edge,CORE.tip),edge,end-CORE.tip,.17,mint);
      if(chase)for(const d of [CORE.tip+.4,Math.max(7.5,r)]){
        const p=offset(origin,edge,d),q=offset(p,edge,.17);
        this.line(p,q,.17,mint,apronHeight(p.x,p.z)+.76,1.46);
        this.line(p,q,.26,white,apronHeight(p.x,p.z)+1.54,.17);
      }
    }
    if(!release)for(const d of [6,8,10])this.arrow(offset(a.origin,a.angle,d),a.angle+Math.PI,mint);
  }
  update(s:Simulation,chase=false){
    this.surface=apronHeight;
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
      this.passage(a,r,release,chase);
    }else{
      const rays=beams(s,a,t),driver=s.focus??s.player;
      for(const ray of rays){
        const {tip,angle,length}=ray;
        if(length<=0)continue;
        const shot=a.kind==='salvo',live=shot?t>=a.fire+tip.barrel*CORE.step:active;
        if(shot&&live)continue;
        const end=offset(tip,angle,length),color=t<a.lock?amber:red;
        this.stripe(tip,angle,length,2*CORE.width,live?red:undefined);
        for(const side of [-1,1]){
          const edge=angle+side*Math.PI/2;
          this.stripe(offset(tip,edge,CORE.width),angle,length,.12,color);
          if(chase&&!live&&t>=a.lock&&a.kind!=='turn'&&touches(ray,driver)){
            const exit=offset(driver,edge,2.12);
            if(s.walkable(exit.x,exit.z,.67)&&s.canDrive(driver,exit,CONFIG.player.radius)&&!rays.some(r=>touches(r,exit))){
              this.arrow(exit,edge,mint);
              this.arrow(offset(driver,edge,1.64),edge,mint);
            }
          }
        }
        this.stripe(tip,angle,length*progress,live ? .31 : .09,white);
        if(live&&chase){
          // Keep the reticle visible when looking straight into an emitter.
          const size=touches(ray,driver) ? 0.085 : 0.2;
          this.line(tip,end,size,red,CORE.height,size);
          this.line(tip,end,size+.01,white,CORE.height,size*.36);
        }
        for(let d=.72;d<length-.4;d+=1.55){
          const p=offset(tip,angle,d);
          if(a.kind==='turn'&&a.sweep)this.arrow(p,angle+Math.sign(a.sweep)*Math.PI/2,white);
          else if(shot)this.arrow(p,angle,amber);
          else if(!live)this.line(offset(p,angle+.98,.45),offset(p,angle+.98,-.45),.1,color);
        }
        if(shot)for(let j=0;j<=tip.barrel;j++){
          const p=offset(tip,angle,.24+j*.28);
          this.line(offset(p,angle+Math.PI/2,.38),offset(p,angle-Math.PI/2,.38),.16,white);
        }
      }
    }
    this.flush();
  }
}
