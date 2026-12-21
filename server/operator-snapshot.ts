import { monitorEventLoopDelay } from 'node:perf_hooks';
import { readTiming } from '../src/net/stall-metrics';
import type { LinkSample } from '../src/net/link-probe';
import type { BattleRoom, RoomRegistry } from './rooms';
import type { release as Release } from './release';

const metric=(n:unknown,max=60_000)=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=max?Math.round(n*10)/10:null;
const reasons=new Set(['created','host-disconnected','host-background','no-active-players','new-round',
  'lease-expired','host-stalled','no-host','candidate-timeout','candidate-unavailable','better-host']);
const causes=new Set(['ready','channel','send-pressure','probe-timeout','bandwidth','degraded','pong-timeout','socket-closed']);
function readProbe(raw:unknown,drop:boolean):LinkSample|undefined {
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return;
  const {httpResult,wsResult,httpMs,wsMs,replyGapMs,timerGapMs,wsQueueBytes,elapsedMs,upExcessMs,downExcessMs}=raw as LinkSample;
  const ms=(n:number|null):n is number=>n!==null&&Number.isSafeInteger(n)&&n>=0&&n<=60_000;
  const valid=(state:string,n:number|null)=>state==='ok'?ms(n)&&n<=elapsedMs:
    n===null&&(state==='timeout'||state==='failed'||state==='pending'&&drop);
  if(!ms(elapsedMs)||!ms(replyGapMs)||!ms(timerGapMs)||!Number.isSafeInteger(wsQueueBytes)||wsQueueBytes<0||wsQueueBytes>1e9)return;
  if(!valid(httpResult,httpMs)||!(wsResult==='blocked'&&wsMs===null||valid(wsResult,wsMs)))return;
  if(!(upExcessMs===null&&downExcessMs===null||wsResult==='ok'&&ms(upExcessMs)&&ms(downExcessMs)))return;
  return {httpResult,wsResult,httpMs,wsMs,replyGapMs,timerGapMs,wsQueueBytes,elapsedMs,upExcessMs,downExcessMs};
}
function stallSignals(p:ReturnType<typeof readTiming>={},receiptGapMs=0){
  // Record newly observed symptoms even when the first delayed report arrived
  // before the pong that reveals the direction of the delay.
  const signals=[];
  // The timer may send the first report before queued Worker messages and
  // animation frames run. Keep their measurements in the following report.
  if((p.timerGapMs??0)>=250)signals.push('timer');
  if((p.frameGapMs??0)>=250)signals.push('frame');
  if((p.workerDeliveryMs??0)>=250)signals.push('delivery');
  if((p.workerGapMs??0)>=250)signals.push('worker');
  if((p.snapshotAgeMs??0)>=500)signals.push('waiting');
  if((p.snapshotGapMs??0)>=500)signals.push('snapshot');
  if((p.upExcessMs??0)>=350)signals.push('up');
  if((p.downExcessMs??0)>=350)signals.push('down');
  if((p.rttPeakMs??0)>=500||(p.replyGapMs??0)>=1600)signals.push('reply');
  if(receiptGapMs>=1600||(p.healthGapMs??0)>=1600)signals.push('report');
  if((p.wsQueueBytes??0)>=64_000)signals.push('queue');
  return signals;
}
export function operatorRooms(registry:RoomRegistry,reference:(room:object)=>string){
  return [...registry.rooms.values()].slice(0,64).map(room=>operatorRoom(room,reference));
}
function operatorRoom(room:BattleRoom,reference:(room:object)=>string){
    const c=room.coordinator,seats=c.operatorSeats(),info=c.info,slot=(id:number)=>seats.some(p=>p.id===id)?-id:null;
    return{ref:reference(room),stage:info.stage,round:info.round,hostEpoch:info.hostEpoch,
      reason:reasons.has(c.lastReason)?c.lastReason:'other',hostSlot:slot(info.host),
      wave:c.checkpoints.at(-1)?.simulation.core.wave??null,
      checkpointAgeMs:c.checkpointAt?metric(c.operatorNow()-c.checkpointAt):null,
      players:seats.map(p=>({slot:slot(p.id)!,connected:p.connected,foreground:p.foreground,
        stale:!p.connected||!p.foreground||p.age===null||p.age>5000,
        reportAgeMs:metric(p.age),rttMs:metric(p.health.serverRtt),stepP95Ms:metric(p.health.stepP95),timing:readTiming(p.health.timing),
        frameP95Ms:metric(p.health.frameP95Ms),fps:metric(p.health.fps,1000),
        capacityBps:metric(p.health.capacityBps,1e12),queuePeakBytes:metric(p.health.queuePeakBytes,1e12),
        frameBps:metric(p.health.frameBps,1e12),checkpointBps:metric(p.health.checkpointBps,1e12),
        links:p.health.links.slice(0,3).filter(l=>slot(l.peerId)!==null).map(l=>({slot:slot(l.peerId),
          route:l.route==='direct'?'direct':l.route==='relay'?'relay':'unknown',directRttMs:metric(l.directRtt),relayRttMs:metric(l.relayRtt),
          unansweredDirectProbes:metric(l.loss,1)}))})),
    };
}
type Rooms=ReturnType<typeof operatorRooms>;
type Runtime={loopP95Ms:number|null;loopP99Ms:number|null;loopMaxMs:number|null;cpuPercent:number;rssBytes:number;heapUsedBytes:number;uptimeSeconds:number};
export class OperatorHistory {
  private rows:{at:string;runtime:Runtime;rooms:ReturnType<OperatorHistory['summary']>}[]=[];
  summary(rooms:Rooms){return rooms.map(r=>{
    const host=r.players.find(p=>p.slot===r.hostSlot&&!p.stale),active=r.players.filter(p=>!p.stale),max=(v:(number|null)[])=>v.some(n=>n!==null)?Math.max(...v.filter((n):n is number=>n!==null)):null;
    return{ref:r.ref,stage:r.stage,players:r.players.length,hostSlot:r.hostSlot,hostEpoch:r.hostEpoch,reason:r.reason,
      checkpointAgeMs:r.checkpointAgeMs,hostQueuePeakBytes:host?.queuePeakBytes??null,
      hostRttMs:host?.rttMs??null,hostStepP95Ms:host?.stepP95Ms??null,hostFrameP95Ms:host?.frameP95Ms??null,
      maxRttMs:max(active.map(p=>p.rttMs)),direct:active.flatMap(p=>p.links).filter(l=>l.route==='direct').length,
      relay:active.flatMap(p=>p.links).filter(l=>l.route==='relay').length};});}
  record(at:number,runtime:Runtime,rooms:Rooms){
    this.rows.push({at:new Date(at).toISOString(),runtime:{...runtime},rooms:this.summary(rooms)});
    this.rows=this.rows.filter(row=>Date.parse(row.at)>=at-300_000).slice(-60);
  }
  read(){return structuredClone(this.rows);}
}
export function operatorRecorder(registry:RoomRegistry,queue:()=>{connections:number;bufferedBytes:number;maxBufferedBytes:number},release:typeof Release,log:(row:unknown)=>void){
  const lag=monitorEventLoopDelay({resolution:10});lag.enable();
  const refs=new WeakMap<object,string>();let serial=0;
  const reference=(r:object)=>{let ref=refs.get(r);if(!ref){ref=`room-${++serial}`;refs.set(r,ref);}return ref;};
  const rooms=()=>operatorRooms(registry,reference),history=new OperatorHistory();
  let previousCpu=process.cpuUsage(),previousAt=performance.now(),seconds=0;
  let runtime:Runtime={loopP95Ms:null,loopP99Ms:null,loopMaxMs:null,cpuPercent:0,rssBytes:0,heapUsedBytes:0,uptimeSeconds:0};
  const events:{at:string;event:string}[]=[];
  const budgets=new WeakMap<BattleRoom,{at:number;client:number;server:number;seen:Set<string>}>();
  const loopWindows:{at:number;ms:number}[]=[];
  registry.onNetworkEvent=(room,e)=>{
    const timing=readTiming(e.timing);
    const probe=readProbe(e.probe,e.event==='client-drop');
    if(e.event==='link-check'&&!probe)return;
    const signals=e.event==='stall'?stallSignals(timing,e.receiptGapMs):e.event==='link-check'?['probe']:undefined;
    if(signals&&!signals.length)return;
    const now=Date.now();
    let budget=budgets.get(room);
    if(!budget||now-budget.at>=5000){budget={at:now,client:0,server:0,seen:new Set()};budgets.set(room,budget);}
    if(signals){
      const before=budget.seen.size;
      for(const signal of signals)budget.seen.add(e.id+'-'+signal);
      if(budget.seen.size===before)return;
    }
    // Reserve space for disconnects and authority changes even during route churn.
    const source=e.event==='route'||e.event==='client-drop'||e.event==='stall'||e.event==='link-check'?'client':'server';
    if(++budget[source]>16)return;
    const row=operatorRoom(room,reference);
    const player=row.players.find(p=>p.slot===-e.id);
    const cause=typeof e.cause==='string'&&causes.has(e.cause)?e.cause:undefined;
    const detail={at:new Date(now).toISOString(),event:e.event,ref:row.ref,slot:player?.slot??null,
      peerSlot:row.players.find(p=>p.slot===-(e.peerId??0))?.slot,
      route:e.route==='relay'||e.route==='direct'?e.route:undefined,cause,
      closeCode:metric(e.closeCode),round:row.round,hostEpoch:row.hostEpoch,hostSlot:row.hostSlot,reason:row.reason,
      checkpointAgeMs:row.checkpointAgeMs,leaseRemainingMs:metric(Math.max(0,room.coordinator.leaseUntil-room.coordinator.operatorNow())),
      receiptGapMs:e.event==='stall'||e.event==='link-check'?metric(e.receiptGapMs):undefined,probe,
      beforeDrop:e.event==='client-drop'?timing:undefined,
      loopWindowMaxMs:lag.count||loopWindows.length?metric(Math.max(lag.max/1e6,...loopWindows.map(w=>w.ms))):null,
      transport:queue(),player};
    events.push(detail);if(events.length>64)events.shift();
    log({type:'operation67-diagnostics',format:1,...detail,release,runtime,rooms:history.summary([row])});
  };
  const timer=setInterval(()=>{
    const now=performance.now(),cpu=process.cpuUsage(),memory=process.memoryUsage(),elapsed=now-previousAt;
    runtime={loopP95Ms:lag.count?metric(lag.percentile(95)/1e6):null,loopP99Ms:lag.count?metric(lag.percentile(99)/1e6):null,
      loopMaxMs:lag.count?metric(lag.max/1e6):null,cpuPercent:Math.round(((cpu.user-previousCpu.user)+(cpu.system-previousCpu.system))/Math.max(1,elapsed))/10,
      rssBytes:memory.rss,heapUsedBytes:memory.heapUsed,uptimeSeconds:Math.round(process.uptime())};
    while(loopWindows.length&&now-loopWindows[0].at>=5000)loopWindows.shift();
    if(lag.count)loopWindows.push({at:now,ms:lag.max/1e6});
    previousCpu=cpu;previousAt=now;lag.reset();seconds++;
    if(seconds%5===0){const current=rooms();history.record(Date.now(),runtime,current);
      if(seconds%30===0&&current.length)log({type:'operation67-diagnostics',format:1,at:new Date().toISOString(),release,
        runtime,rooms:history.summary(current),transport:queue()});}
  },1000);timer.unref();
  return{snapshot:()=>({format:1,at:new Date().toISOString(),release,runtime:{...runtime},
    note:'Client timings are self-reported. WebRTC probe loss is not overall packet loss. Loop timing resolution is 10 ms.',
    rooms:rooms(),transport:queue(),history:history.read(),events:structuredClone(events.filter(e=>Date.parse(e.at)>=Date.now()-300000))}),
    close:()=>{registry.onNetworkEvent=undefined;clearInterval(timer);lag.disable();}};
}
