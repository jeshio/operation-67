// Each step trades decorations first, then pixels. Thresholds are FPS over
// consecutive one-second windows. The last step is only for sustained sub-30 play.
const tiers = [
  { scale: 1.25, particles: 140, down: 43, up: Infinity, recover: 0 },
  { scale: 1.25, particles: 96,  down: 32, up: 56, recover: 10 },
  { scale: 1,    particles: 64,  down: 27, up: 39, recover: 4 },
  { scale: .85,  particles: 48,  down: 0,  up: 29.5, recover: 4 },
];

export class MobileQuality {
  private seconds=0;
  private frames=0;
  private slow=0;
  private fast=0;
  private windows=0;
  private upgradedAt=-Infinity;
  private retryAt=tiers.map(()=>0);
  level=0;
  get scale(){return tiers[this.level].scale;}
  get particles(){return tiers[this.level].particles;}
  get simplified(){return this.level>0;}

  resetSamples(){
    this.seconds=this.frames=this.slow=this.fast=0;
  }

  sample(dt:number){
    if(!Number.isFinite(dt)||dt<=0||dt>.15)return false;
    this.seconds+=dt;this.frames++;
    if(this.seconds<1-1e-8)return false;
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
    }else return false;
    this.resetSamples();
    return true;
  }
}
