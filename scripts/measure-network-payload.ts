// Compare the two encodings on exactly the same commands and simulation ticks.
// No transport framing, duplicates, health probes or routing decisions here.
import assert from 'node:assert/strict';
import { HostSimulation } from '../src/net/host';
import { BlockEncoder, SnapshotDecoder, SnapshotEncoder, readCheckpoint, readKeyframe } from '../src/net/snapshot-stream';
import { packInput, unpackGame } from '../src/net/input-codec';
import { pack, unpack } from '../src/net/codec';
import { validCheckpoint, validSnapshot } from '../src/net/validation';
import { validBatch, type InputFrame, type InputBatch } from '../src/protocol';
import { emptyInput } from '../src/simulation';

for(const n of [2,3,4]){
  const seconds=30,players=Array.from({length:n},(_,i)=>({
    id:-1-i,name:'Игрок '+(i+1),role:'recruit' as const,skin:i,present:true,foreground:true,connected:true,
  }));
  const env={matchId:'local0067',round:1,hostEpoch:2};
  const context={...env,battleMode:'coop' as const,players};
  const host=new HostSimulation();
  host.load({...context,host:-1,nonce:'local',checkpoint:null});
  const encoder=new SnapshotEncoder(),decoder=new SnapshotDecoder(),blocks=new BlockEncoder();
  const buffered=players.map(():InputFrame[]=>[]);
  const input=[0,0],stream=[0,0],checkpoint=[0,0];
  const blockTimes:number[]=[];
  for(let t=1;t<=seconds*60;t++){
    for(const [i,{id}] of players.entries()){
      const tank=host.sim.members.get(id)!.tank;
      const distance=(p:{x:number;z:number})=>Math.hypot(p.x-tank.x,p.z-tank.z);
      const target=host.sim.enemies.filter(e=>e.hp>0).sort((a,b)=>distance(a)-distance(b))[0];
      const aim=target?{x:target.x,z:target.z}:{x:0,z:-10};
      buffered[i].push({...env,playerId:id,seq:t,controlEpoch:tank.controlEpoch??0,
        input:{...emptyInput(),x:.55*Math.cos(t/100+i),z:.55*Math.sin(t/90+i),fire:true,aim,shotId:'1:2:'+id+':'+t}});
      if(t%2)continue;
      const batch:InputBatch={...env,kind:'input',frames:buffered[i].splice(0)};
      if(i){
        const original=pack(batch),wire=packInput(batch),restored=unpackGame(wire);
        assert(validBatch(restored,id,env));assert.deepEqual(restored,unpack(original));
        input[0]+=original.length;input[1]+=wire.length;
      }
      assert(host.accept(batch,id,t*1000/60));
    }
    host.step(t*1000/60);
    if(t%3===0){
      const frame=host.snapshot(),original=encoder.encode(frame);
      const at=performance.now(),key=encoder.isBase(original);
      const wire=key?blocks.encode('keyframe',frame,original):original;
      if(key)blockTimes.push(performance.now()-at);
      stream[0]+=original.length;stream[1]+=wire.length;
      const msg=unpackGame(wire);
      assert(msg.kind==='keyframe'||msg.kind==='snapshot'||msg.kind==='delta');
      const base=msg.kind==='keyframe'?readKeyframe(msg):undefined;
      const restored=msg.kind==='delta'?decoder.restore(msg):base?.frame??msg;
      assert(validSnapshot(restored,context));assert.deepEqual(restored,unpack(pack(frame)));
      if(key)decoder.remember(restored,base?.bytes??wire);
    }
    if(t%15===0){
      const cp=host.checkpoint(),original=pack(cp),at=performance.now();
      const wire=blocks.encode('checkpoint',cp,original);
      blockTimes.push(performance.now()-at);
      const restored=readCheckpoint(wire);
      assert(validCheckpoint(restored,context));assert.deepEqual(restored,unpack(original));
      checkpoint[0]+=original.length;checkpoint[1]+=wire.length;
    }
  }
  const rate=(bytes:number[])=>bytes.map(b=>+(b/seconds/1000).toFixed(1));
  console.log(JSON.stringify({players:n,seconds,inputs:rate(input),snapshots:rate(stream),checkpoints:rate(checkpoint),
    relayIn:rate(input.map((b,i)=>b+stream[i]+checkpoint[i])),
    blockEncodeP95Ms:+blockTimes.sort((a,b)=>a-b)[Math.floor(.95*blockTimes.length)].toFixed(3)}));
}
