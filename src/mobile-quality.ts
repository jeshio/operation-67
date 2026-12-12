/** A slow device can shed fill cost without affecting input, layout, or simulation ticks. */
export class MobileQuality {
  private seconds=0;
  private frames=0;
  private slow=0;
  private fast=0;
  level=0;
  get scale(){return [1.25,1,.85][this.level];}
  get particles(){return [140,96,64][this.level];}
  sample(dt:number){
    if(dt<=0||dt>.15)return false;
    this.seconds+=dt;this.frames++;
    if(this.seconds<1)return false;
    const average=this.seconds/this.frames;
    this.seconds=this.frames=0;
    this.slow=average>.024?this.slow+1:0;
    this.fast=average<.019?this.fast+1:0;
    const next=this.slow>=2?Math.min(2,this.level+1):this.fast>=8?Math.max(0,this.level-1):this.level;
    if(next===this.level)return false;
    this.level=next;this.slow=this.fast=0;
    return true;
  }
}
