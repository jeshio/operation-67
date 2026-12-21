import type { StallMetrics } from './stall-metrics';

type Result='pending'|'ok'|'timeout'|'failed'|'blocked';
export type LinkSample={
  httpResult:Result;wsResult:Result;httpMs:number|null;wsMs:number|null;
  upExcessMs:number|null;downExcessMs:number|null;
  replyGapMs:number;timerGapMs:number;wsQueueBytes:number;elapsedMs:number;
};
type Trial={start:number;seq:number;controller:AbortController;sample:LinkSample;sent:boolean};
const duration=(ms:number)=>Math.max(0,Math.min(60_000,Math.round(ms)));
const deadline=4000;

/** Compare the existing game socket and an independent HTTP request. Neither
 * response is a heartbeat, a lease grant or a sample for host selection. */
export class LinkProbe {
  private trial?:Trial;
  private previous?:number;
  private nextAt=0;
  private serial=0;
  constructor(private endpoint:string,private now:()=>number,private send:(seq:number)=>boolean){}

  tick(gap:number,hostWithLease:boolean,buffered:number){
    const now=this.now(),timerGapMs=duration(now-(this.previous??now));
    this.previous=now;
    const trial=this.trial;
    if(trial&&!this.done(trial)){
      trial.sample.timerGapMs=Math.max(trial.sample.timerGapMs,timerGapMs);
      this.expire(trial,now);
      return;
    }
    // Healthy guests only get one pong per second. Hosts normally hear
    // from the coordinator every 250 ms and the grant expires at 1500 ms.
    if(gap<(hostWithLease?1050:1600)||now<this.nextAt||trial&&!trial.sent)return;
    this.nextAt=now+10_000;
    const sample:LinkSample={httpResult:'pending',wsResult:'pending',httpMs:null,wsMs:null,
      upExcessMs:null,downExcessMs:null,replyGapMs:duration(gap),timerGapMs,
      wsQueueBytes:Math.min(1_000_000_000,Math.round(buffered)),elapsedMs:0};
    const next=this.trial={start:now,seq:++this.serial,controller:new AbortController(),sample,sent:false};
    if(!this.send(next.seq))sample.wsResult='blocked';
    void this.http(next);
  }
  private async http(t:Trial){
    let ok=false;
    try{
      const res=await fetch(this.endpoint+'/api/ping',{cache:'no-store',credentials:'omit',
        referrerPolicy:'no-referrer',redirect:'error',signal:t.controller.signal});
      ok=res.ok&&(await res.json())?.ok===true;
    }catch{/* Never collect URLs, response bodies or exception text. */}
    const now=this.now();
    if(t!==this.trial||this.expire(t,now))return;
    t.sample.httpResult=ok?'ok':'failed';
    if(ok)t.sample.httpMs=duration(now-t.start);
    t.sample.elapsedMs=duration(now-t.start);
  }
  echo(seq:number,receivedAt:number,clock:StallMetrics){
    const t=this.trial,now=this.now();
    if(!t||t.seq!==seq||t.sample.wsResult!=='pending'||this.expire(t,now))return;
    t.sample.wsResult='ok';
    t.sample.elapsedMs=t.sample.wsMs=duration(now-t.start);
    const extra=clock.excess(t.start,receivedAt,now);
    if(extra){t.sample.upExcessMs=duration(extra.up);t.sample.downExcessMs=duration(extra.down);}
  }
  private done(t:Trial){return t.sample.wsResult!=='pending'&&t.sample.httpResult!=='pending';}
  private expire(t:Trial,now:number){
    // A queued reply may run before the next timer when the main thread resumes.
    if(!this.done(t)&&this.previous!==undefined)
      t.sample.timerGapMs=Math.max(t.sample.timerGapMs,duration(now-this.previous));
    if(now-t.start<deadline)return false;
    if(!this.done(t)){
      if(t.sample.wsResult==='pending')t.sample.wsResult='timeout';
      if(t.sample.httpResult==='pending')t.sample.httpResult='timeout';
      t.sample.elapsedMs=duration(now-t.start);t.controller.abort();
    }
    return true;
  }
  report(drop=false){
    const t=this.trial;
    if(!t)return;
    const now=this.now();
    this.expire(t,now);
    if(drop)return now-t.start<=5000?{...t.sample,elapsedMs:this.done(t)?t.sample.elapsedMs:duration(now-t.start)}:undefined;
    if(!t.sent&&this.done(t))return {...t.sample};
  }
  sent(){if(this.trial)this.trial.sent=true;}
  clear(){
    this.trial?.controller.abort();this.trial=undefined;this.previous=undefined;
  }
}
