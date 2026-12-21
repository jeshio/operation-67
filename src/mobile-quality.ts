import type { DetailBudget } from './tank-lod';

// Independent of screen resolution. Keep headroom for combat effects.
const vehicles:DetailBudget[]=[
  {allies:3,opponents:8,animation:16,suspension:16,exhaust:10,spray:8,marks:10},
  {allies:3,opponents:5,animation:8,suspension:6,exhaust:6,spray:5,marks:6},
  {allies:2,opponents:2,animation:4,suspension:3,exhaust:3,spray:2,marks:3},
  {allies:0,opponents:0,animation:1,suspension:1,exhaust:0,spray:0,marks:1,emergency:true},
];

// Each step trades decorations first, then pixels. Thresholds are FPS over
// consecutive one-second windows. The last step is only for sustained sub-30 play.
const tiers = [
  { scale: 1.25, particles: 140, down: 43, up: Infinity, recover: 0 },
  { scale: 1.25, particles: 96,  down: 32, up: 56, recover: 10 },
  { scale: 1,    particles: 64,  down: 27, up: 39, recover: 4 },
  { scale: .85,  particles: 48,  down: 0,  up: 29.5, recover: 4 },
];

// In a squad the host, networking or HUD can limit FPS independently of
// fill rate. Keep the cheaper effects even when fewer pixels don't help.
class SquadResolution {
  private step=1;
  private previous=0;
  private retryDown=0;
  private retryUp=0;
  private dropBelow=0;
  private trial?:{from:number;baseline:number;until:number};

  get scale(){return tiers[this.step].scale;}

  update(fps:number,now:number,level:number,dpr:number){
    const prior=this.previous;
    this.previous=fps;
    const mean=(fps+prior)/2;
    if(this.trial){
      const {from,baseline,until}=this.trial;
      if(now<until)return;
      this.trial=undefined;
      const sharper=Math.min(this.step,from),cheaper=Math.max(this.step,from);
      const sharpFps=this.step===sharper?mean:baseline;
      const cheapFps=this.step===cheaper?mean:baseline;
      const benefit=cheapFps>=sharpFps*1.08||(sharpFps<28.5&&cheapFps>=29.5);
      this.step=benefit?cheaper:sharper;
      // Don't keep resizing the canvas on a capped or CPU-bound phone.
      if(!benefit){
        this.retryDown=now+30;
        this.dropBelow=Math.min(tiers[this.step].down,sharpFps*.8);
      }else this.retryDown=0;
      this.retryUp=now+30;
      this.previous=0;
      return;
    }
    // The normal sustained recovery thresholds can restore pixels sooner.
    if(level<this.step&&this.step>1){
      this.step=Math.max(1,level);
      this.previous=0;
      return;
    }
    if(!prior)return;
    const down=now>=this.retryDown?tiers[this.step].down:this.dropBelow;
    let next:number;
    if(fps<down&&prior<down&&level>this.step){
      // A DPR of 1 already clamps the first two scales to the same size.
      next=this.step+1;
      while(next<=level&&tiers[next].scale>=dpr)next++;
      if(next>level)return;
    }else if(this.step>1&&now>=this.retryUp&&Math.abs(fps-prior)<mean*.1){
      // Recheck when the bottleneck changes, even under a 30 FPS cap.
      next=this.step-1;
      if(dpr<=this.scale)return;
    }else return;
    this.trial={from:this.step,baseline:mean,until:now+2};
    this.step=next;
  }
}

export class MobileQuality {
  private seconds=0;
  private frames=0;
  private slow=0;
  private fast=0;
  private windows=0;
  private upgradedAt=-Infinity;
  private retryAt=tiers.map(()=>0);
  private squad?:SquadResolution;
  level=0;
  get scale(){return this.squad?.scale??tiers[this.level].scale;}
  get vehicles(){return vehicles[this.level];}
  get particles(){return tiers[this.level].particles;}
  get simplified(){return this.level>0;}

  resetSamples(){
    this.seconds=this.frames=this.slow=this.fast=0;
    // Start the next battle sharp without raising the particle budget.
    if(this.squad)this.squad=new SquadResolution();
  }

  sample(dt:number,squadDpr?:number){
    if(!Number.isFinite(dt)||dt<=0||dt>.15)return false;
    const scale=this.scale,level=this.level;
    if(squadDpr!==undefined)this.squad??=new SquadResolution();
    else this.squad=undefined;
    this.seconds+=dt;this.frames++;
    if(this.seconds<1-1e-8)return this.scale!==scale;
    const fps=this.frames/this.seconds;
    this.seconds=this.frames=0;
    this.windows++;
    const tier=tiers[this.level];
    this.slow=fps<tier.down?this.slow+1:0;
    this.fast=fps>=tier.up?this.fast+1:0;
    if(this.slow>=2){
      this.level++;
      // A newly restored effect can be just expensive enough to trigger
      // immediate demotion. Delay only the failed step, never a downgrade.
      if(this.windows-this.upgradedAt<=4)this.retryAt[this.level]=this.windows+30;
      this.upgradedAt=-Infinity;
    }else if(this.level>0&&this.fast>=tier.recover&&this.windows>=this.retryAt[this.level]){
      this.level--;
      this.upgradedAt=this.windows;
    }
    if(this.level!==level)this.slow=this.fast=0;
    if(squadDpr!==undefined)this.squad?.update(fps,this.windows,this.level,squadDpr);
    return this.level!==level||this.scale!==scale;
  }
}
