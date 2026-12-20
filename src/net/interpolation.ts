import { NET } from './config';

const interval=1000/NET.snapshotRate;
const initial=2*interval;

/** Local arrival times only. A delayed snapshot can extend the buffer,
 * but cannot rewind the presentation clock or affect prediction/acks. */
export class InterpolationClock {
  private previous?:number;
  private gaps:number[]=[];
  private displayed=-Infinity;
  private delay=initial;
  get delayMs(){return this.delay;}
  reset(){
    this.gaps.length=0;this.previous=undefined;this.displayed=-Infinity;this.delay=initial;
  }
  arrive(at:number){
    const gap=this.previous===undefined?0:at-this.previous;
    this.previous=at;
    if(gap<=0)return;
    if(gap>NET.directTimeoutMs){this.gaps.length=0;this.delay=initial;return;}
    this.gaps.push(gap);
    if(this.gaps.length>40)this.gaps.shift();
    if(this.gaps.length<10)return;
    const sorted=[...this.gaps].sort((a,b)=>a-b);
    const p95=sorted[Math.ceil(sorted.length*.95)-1];
    const goal=Math.min(3*interval,Math.max(interval,p95)+10);
    // Build a cushion faster than we drain it, without large jumps in motion.
    this.delay+=Math.max(-2,Math.min(10,goal-this.delay));
  }
  target(now:number){
    this.displayed=Math.max(this.displayed,now-this.delay);
    return this.displayed;
  }
}
