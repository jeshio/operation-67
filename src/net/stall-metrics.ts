// Fixed order on the wire. Send bounded peaks in the existing health packet.
// Missing samples stay null, including on clients without a renderer or Worker.
const fields=['timerGapMs','frameGapMs','workerGapMs','workerDeliveryMs','snapshotGapMs',
  'healthGapMs','replyGapMs','rttPeakMs','upExcessMs','downExcessMs','wsQueueBytes','snapshotAgeMs'] as const;
type Field=typeof fields[number];
type Peaks=Partial<Record<Field,number>>;
type Gap='timerGapMs'|'workerGapMs'|'snapshotGapMs'|'healthGapMs';
const limit=(key:Field)=>key==='wsQueueBytes'?1_000_000_000:60_000;

export function readTiming(value:unknown):Peaks|undefined {
  if(!Array.isArray(value)||value.length!==fields.length)return;
  const peaks:Peaks={};
  for(const [i,key] of fields.entries()){
    const n=value[i];
    if(n===null)continue;
    if(!Number.isSafeInteger(n)||n<0||n>limit(key))return;
    peaks[key]=n;
  }
  return peaks;
}

export class StallMetrics {
  private peaks:Peaks={};
  private previous:Partial<Record<Gap,number>>={};
  private history:{at:number;peaks:Peaks}[]=[];
  private baseline?:{at:number;up:number;down:number};

  peak(key:Field,ms:number){
    if(Number.isFinite(ms)&&ms>=0)this.peaks[key]=Math.max(this.peaks[key]??0,Math.min(limit(key),Math.round(ms)));
  }
  mark(key:Gap,at:number){
    const before=this.previous[key];
    if(before!==undefined)this.peak(key,at-before);
    this.previous[key]=at;
  }
  pong(sent:number,server:number|undefined,now:number){
    this.peak('rttPeakMs',now-sent);
    if(server===undefined||!Number.isFinite(server))return;
    // Clock offsets cancel against the minimum in each direction. Only changes
    // are meaningful. Rebase periodically to bound drift between the clocks.
    const up=server-sent,down=now-server;
    const b=this.baseline;
    if(!b||now-b.at>=60_000){this.baseline={at:now,up,down};return;}
    b.up=Math.min(up,b.up);b.down=Math.min(down,b.down);
    this.peak('upExcessMs',up-b.up);
    this.peak('downExcessMs',down-b.down);
  }
  newHost(newRound:boolean){
    delete this.previous.workerGapMs;
    if(newRound)delete this.previous.snapshotGapMs;
  }
  // Read the ordinary pong baseline without changing it with diagnostic traffic.
  excess(sent:number,server:number,now:number){
    const b=this.baseline;
    if(!b||b.at>sent||now-b.at>=60_000||!Number.isFinite(server))return;
    return {up:server-sent-b.up,down:now-server-b.down};
  }
  report(now:number,drop=false){
    // A stalled stream has no next snapshot to close the gap.
    if(this.previous.snapshotGapMs!==undefined)this.peak('snapshotAgeMs',now-this.previous.snapshotGapMs);
    const peaks={...this.peaks};
    if(drop)for(const sample of this.history){
      if(now-sample.at>5000)continue;
      for(const key of fields)if(sample.peaks[key]!==undefined)peaks[key]=Math.max(peaks[key]??0,sample.peaks[key]);
    }
    return fields.map(key=>peaks[key]??null);
  }
  sent(now:number){
    // A queued report may never reach the coordinator. Replay just the peaks
    // of the last few seconds once on reconnect, even after a changed epoch.
    this.history.push({at:now,peaks:this.peaks});
    if(this.history.length>5)this.history.shift();
    this.peaks={};
  }
}
