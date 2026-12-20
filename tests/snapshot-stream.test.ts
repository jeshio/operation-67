import test from 'node:test';
import assert from 'node:assert/strict';
import { BlockEncoder,readCheckpoint,readKeyframe,SnapshotEncoder,SnapshotDecoder } from '../src/net/snapshot-stream';
import { HostSimulation } from '../src/net/host';
import { HostRunner } from '../src/net/host-worker';
import { validCheckpoint, validSnapshot } from '../src/net/validation';
import { pack,unpack } from '../src/net/codec';
import type { SnapshotDelta,WorldSnapshot } from '../src/protocol';

const players=Array.from({length:4},(_,i)=>({id:-1-i,name:'Игрок '+i,skin:i,present:true,connected:true,foreground:true,role:'recruit' as const}));
const context={matchId:'stream',hostEpoch:1,round:1,players,battleMode:'coop' as const};
test('host worker packs deltas, rejoins and the final checkpoint without detaching the base',()=>{
  let now=1000;
  const messages:any[]=[];
  const runner=new HostRunner(m=>{
    const transfer=m.bytes&&!m.keyframe?[m.bytes.buffer]:[];
    messages.push(structuredClone(m,{transfer}));
  },()=>now);
  runner.receive({type:'load',assignment:{...context,checkpoint:null,host:-1,nonce:'a'}});
  runner.receive({type:'lease',until:now+5000});
  clearInterval((runner as any).timer);
  const next=()=>{
    now+=51;
    (runner as any).advance();
    const m=messages.findLast(m=>m.type==='snapshot');
    assert.equal(m.snapshot.tick,runner.engine.tick);
    return m;
  };
  const base=next(),decoder=new SnapshotDecoder();
  assert(base.keyframe);
  const key=readKeyframe(unpack(base.bytes));
  assert.deepEqual(key.frame,unpack(pack(base.snapshot)));
  decoder.remember(key.frame,key.bytes);
  const delta=next();
  assert.equal(delta.keyframe,false);
  assert.deepEqual(decoder.restore(unpack(delta.bytes)),unpack(pack(delta.snapshot)));
  runner.receive({type:'keyframe'});
  assert(next().keyframe);
  runner.receive({type:'members',players:players.map(p=>({...p,foreground:p.id===-1}))});
  assert.equal(next().bytes,undefined);
  runner.receive({type:'members',players});
  assert(next().keyframe);
  runner.receive({type:'stop',checkpoint:true});
  for(const type of ['checkpoint','stopped']){
    const m=messages.findLast(m=>m.type===type);
    assert.deepEqual(m.context,runner.engine.context);
    assert(validCheckpoint(readCheckpoint(m.bytes),context));
  }
});
function fixture(){
 const h=new HostSimulation();h.load({...context,checkpoint:null,host:-1,nonce:'a'});
 const encoder=new SnapshotEncoder(),decoder=new SnapshotDecoder();
 function next(){
  for(let i=0;i<3;i++)h.step(h.tick*1000/60);
  const frame=h.snapshot(),bytes=encoder.encode(frame);
  return {frame,bytes,wire:unpack<WorldSnapshot|SnapshotDelta>(bytes)};
 }
 return{h,encoder,decoder,next};
}
test('deltas restore exact validated frames over shifting arrays with a bounded keyframe interval',()=>{
 const {decoder,encoder,next}=fixture();
 let full=0,raw=0,sent=0;
 for(let i=0;i<200;i++){
  const {frame,wire,bytes}=next();
  assert.equal(encoder.isBase(bytes),wire.kind==='snapshot');
  if(wire.kind==='snapshot'){decoder.remember(wire,bytes);full++;}
  const restored=wire.kind==='snapshot'?wire:decoder.restore(wire);
  assert(validSnapshot(restored,context));
  assert.deepEqual(restored,unpack(pack(frame)));
  raw+=pack(frame).length;sent+=bytes.length;
 }
 assert(full>=20&&full<30);assert(sent<raw*.6);
});
test('missing base, reordered packets and malformed copies cannot advance or corrupt the decoder',()=>{
 const {decoder,encoder,next}=fixture();
 const base=next();next();const d=next().wire;assert(d.kind==='delta');
 assert.equal(decoder.restore(d),undefined);
 decoder.remember(base.frame,base.bytes);
 for(const bad of [{baseTick:0},{round:2},{hostEpoch:2},{matchId:'other'},{tick:d.tick+1},{size:65536},
   {patch:d.patch.slice(0,-1)},{patch:new Uint8Array([255,255,255]),size:131},{size:4,patch:new Uint8Array([128])}]){
  assert.equal(decoder.restore({...d,...bad}),undefined);
 }
 assert.equal(decoder.restore(d)?.tick,d.tick);
 encoder.reset();const key=next();assert.equal(key.wire.kind,'snapshot');
 decoder.remember(key.frame,key.bytes);assert.equal(decoder.restore(d),undefined);
 decoder.reset();const later=next().wire;assert(later.kind==='delta');assert.equal(decoder.restore(later),undefined);
});
test('large frames and new host epochs use the full path',()=>{
 const {encoder,next}=fixture(),a=next().frame;
 const big={...a,tick:6,extra:new Uint8Array(70000)};
 assert.equal(unpack<WorldSnapshot>(encoder.encode(big)).kind,'snapshot');
 assert.equal(next().wire.kind,'snapshot');
 const newer={...a,tick:9,hostEpoch:2};
 assert.equal(unpack<WorldSnapshot>(encoder.encode(newer)).kind,'snapshot');
});
test('independent keyframes and checkpoints reject truncation, forward copies, mixed contexts and nested payloads',()=>{
 const {next,h}=fixture(),encoder=new BlockEncoder();
 const {frame,bytes}=next(),wire=encoder.encode('keyframe',frame,bytes);
 assert(wire.length<bytes.length);
 const block=unpack<any>(wire);
 assert.deepEqual(readKeyframe(block).bytes,bytes);
 for(const change of [{size:65536},{tick:frame.tick+1},{hostEpoch:0},{matchId:'other'},{round:0},
   {patch:block.patch.slice(0,-1)},{patch:new Uint8Array([128,0,0]),size:4},
   {patch:new Uint8Array([0,1,128,0,0]),size:6},{patch:new Uint8Array([128,0]),size:4}]){
   assert.throws(()=>readKeyframe({...block,...change}));
 }
 const cp=h.checkpoint(),raw=pack(cp),packed=encoder.encode('checkpoint',cp,raw);
 assert(packed.length<raw.length);
 assert.deepEqual(readCheckpoint(packed),unpack(raw));
 assert.throws(()=>readCheckpoint(packed,()=>false));
 assert.throws(()=>readCheckpoint(pack({...block,kind:'checkpoint'})));
 assert.throws(()=>readKeyframe({...unpack<any>(packed),kind:'keyframe'}));
 const nested=pack({...unpack<any>(packed),padding:new Uint8Array(4096)});
 const double=encoder.encode('checkpoint',cp,nested);
 assert(double.length<nested.length);assert.throws(()=>readCheckpoint(double));
 for(const length of [20,65536]){
   const big=new Uint8Array(length);
   assert.equal(encoder.encode('keyframe',frame,big),big);
 }
});
