import { monitorEventLoopDelay } from 'node:perf_hooks';
import type { RoomRegistry } from './rooms';
import type { release as Release } from './release';

const metric=(n:unknown,max=60_000)=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=max?Math.round(n*10)/10:null;
const reasons=new Set(['created','host-disconnected','host-background','no-active-players','new-round',
  'lease-expired','no-host','candidate-timeout','candidate-unavailable','better-host']);
export function operatorRooms(registry:RoomRegistry,reference:(room:object)=>string){
  return [...registry.rooms.values()].slice(0,64).map(room=>{
    const c=room.coordinator,seats=c.operatorSeats(),info=c.info,slot=(id:number)=>seats.some(p=>p.id===id)?-id:null;
    return{ref:reference(room),stage:info.stage,round:info.round,hostEpoch:info.hostEpoch,
      reason:reasons.has(c.lastReason)?c.lastReason:'other',hostSlot:slot(info.host),
      wave:c.checkpoints.at(-1)?.simulation.core.wave??null,
      checkpointAgeMs:c.checkpointAt?metric(c.operatorNow()-c.checkpointAt):null,
      players:seats.map(p=>({slot:slot(p.id)!,connected:p.connected,foreground:p.foreground,
        stale:!p.connected||!p.foreground||p.age===null||p.age>5000,
        reportAgeMs:metric(p.age),rttMs:metric(p.health.serverRtt),stepP95Ms:metric(p.health.stepP95),
        frameP95Ms:metric(p.health.frameP95Ms),fps:metric(p.health.fps,1000),
        links:p.health.links.slice(0,3).filter(l=>slot(l.peerId)!==null).map(l=>({slot:slot(l.peerId),
          route:l.route==='direct'?'direct':l.route==='relay'?'relay':'unknown',directRttMs:metric(l.directRtt),relayRttMs:metric(l.relayRtt),
          unansweredDirectProbes:metric(l.loss,1)}))})),
    };
  });
}
type Rooms=ReturnType<typeof operatorRooms>;
type Runtime={loopP95Ms:number|null;loopP99Ms:number|null;loopMaxMs:number|null;cpuPercent:number;rssBytes:number;heapUsedBytes:number;uptimeSeconds:number};
export class OperatorHistory {
  private rows:{at:string;runtime:Runtime;rooms:ReturnType<OperatorHistory['summary']>}[]=[];
  summary(rooms:Rooms){return rooms.map(r=>{
    const host=r.players.find(p=>p.slot===r.hostSlot&&!p.stale),active=r.players.filter(p=>!p.stale),max=(v:(number|null)[])=>v.some(n=>n!==null)?Math.max(...v.filter((n):n is number=>n!==null)):null;
    return{ref:r.ref,stage:r.stage,players:r.players.length,hostSlot:r.hostSlot,hostEpoch:r.hostEpoch,reason:r.reason,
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
  const timer=setInterval(()=>{
    const now=performance.now(),cpu=process.cpuUsage(),memory=process.memoryUsage(),elapsed=now-previousAt;
    runtime={loopP95Ms:lag.count?metric(lag.percentile(95)/1e6):null,loopP99Ms:lag.count?metric(lag.percentile(99)/1e6):null,
      loopMaxMs:lag.count?metric(lag.max/1e6):null,cpuPercent:Math.round(((cpu.user-previousCpu.user)+(cpu.system-previousCpu.system))/Math.max(1,elapsed))/10,
      rssBytes:memory.rss,heapUsedBytes:memory.heapUsed,uptimeSeconds:Math.round(process.uptime())};
    previousCpu=cpu;previousAt=now;lag.reset();seconds++;
    if(seconds%5===0){const current=rooms();history.record(Date.now(),runtime,current);
      if(seconds%30===0&&current.length)log({type:'operation67-diagnostics',format:1,at:new Date().toISOString(),release,
        runtime,rooms:history.summary(current),transport:queue()});}
  },1000);timer.unref();
  return{snapshot:()=>({format:1,at:new Date().toISOString(),release,runtime:{...runtime},
    note:'Client timings are self-reported. WebRTC probe loss is not overall packet loss. Loop timing resolution is 10 ms.',
    rooms:rooms(),transport:queue(),history:history.read()}),close:()=>{clearInterval(timer);lag.disable();}};
}
