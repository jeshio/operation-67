// Run the same file against both source trees. Simulated time, no listening ports.
import assert from 'node:assert/strict';
import { multiplayer } from '../tests/helpers/multiplayer';
import { NET } from '../src/net/config';
import { emptyInput } from '../src/simulation';
import { pack } from '../src/net/codec';

const p95=(values:number[])=>Math.round([...values].sort((a,b)=>a-b)[Math.ceil(.95*values.length)-1]);
for(const [fps,kbps] of [[60,0],[30,320],[30,192]]){
  const lag=60,seconds=20,f=await multiplayer({lag,fps,count:4});
  try{
    await f.start();
    const {host,hostEpoch}=f.coordinator.info;
    const guests=f.clients.filter(g=>g.id!==host);
    const acks:number[]=[],gaps:number[]=[],waits:number[]=[],queues:number[]=[];
    const pending=new Map<number,number>();
    let bytes=0,snapshots=0;
    for(const g of guests){
      let last=f.now();
      g.onSnapshot=()=>{gaps.push(f.now()-last);last=f.now();snapshots++;};
      g.onAcknowledgement=ms=>acks.push(ms);
      g.onGamePacket=(_,route,dir,kind)=>{
        if(dir==='sent'&&route==='relay'&&kind==='input'&&pending.has(g.id)){
          waits.push(f.now()-pending.get(g.id)!);pending.delete(g.id);
        }
      };
    }
    // A FIFO upstream queue per player. Account for the body of each message,
    // including checkpoints and controls. Downstream has only propagation delay.
    for(const link of f.links){
      const send=link.send.bind(link);
      let freeAt=f.now();
      const queued=()=>Math.max(0,freeAt-f.now())*kbps/8;
      Object.defineProperty(link.connection.transport.ws,'bufferedAmount',{get:queued});
      link.send=(type,data)=>{
        const size=(data instanceof Uint8Array?data:pack(data??null)).length;
        bytes+=size;
        if(kbps){
          freeAt=Math.max(freeAt,f.now())+size*8/kbps;
          link.delayUp=lag+freeAt-f.now();
          if(link.id===host)queues.push(queued());
        }
        send(type,data);
      };
    }
    const ticks=[0,0,0,0];
    f.run(seconds,(g,i)=>{
      const t=++ticks[i],tap=t%37===0;
      if(tap&&g.id!==host)pending.set(g.id,f.now());
      return {...emptyInput(),x:.4*Math.cos(t/85+i),z:.4*Math.sin(t/87+i),
        aim:{x:Math.cos(t/60),z:Math.sin(t/60)},firePressed:tap};
    });
    assert.equal(f.coordinator.info.hostEpoch,hostEpoch);
    assert(f.clients.every(g=>g.connected&&!g.recovering&&!g.error));
    console.log(JSON.stringify({version:NET.version,fps,kbps,serverInKBs:+(bytes/seconds/1000).toFixed(1),
      taps:waits.length,sendWaitP95:p95(waits),ackP95:p95(acks),gapP95:p95(gaps),
      hostQueueP95:p95(queues.length?queues:[0]),snapshotsHz:+(snapshots/seconds/3).toFixed(1)}));
    assert(waits.length>=90&&acks.length>1000&&gaps.length>300,'too few commands or delivered snapshots');
  }finally{f.cleanup();}
}
