import test from 'node:test';
import assert from 'node:assert/strict';
import { HostSimulation } from '../src/net/host';
import { validCheckpoint,validSnapshot } from '../src/net/validation';
import { validBatch } from '../src/protocol';
import { pack,unpack } from '../src/net/codec';
import { packInput,unpackGame } from '../src/net/input-codec';
import { emptyInput } from '../src/simulation';
import { NET } from '../src/net/config';
const h=new HostSimulation();h.load({matchId:'m',round:1,hostEpoch:1,host:-1,nonce:'n',checkpoint:null,players:[{id:-1,name:'P',skin:0,present:true,connected:true,foreground:true}]});
test('checkpoint schema requires all simulation fields and valid typed maps',()=>{
 const cp=h.checkpoint();assert(validCheckpoint(unpack(pack(cp)),h.context));
 for(const key of Object.keys(cp.simulation.core)){const invalid=structuredClone(cp);delete (invalid.simulation.core as any)[key];if(['lootBatch','deliveries','repairZone'].includes(key))continue;assert(!validCheckpoint(invalid,h.context),`missing ${key}`);}
 for(const edit of [(c:any)=>c.simulation.core.breakTime=NaN,(c:any)=>c.simulation.coop.members.push(c.simulation.coop.members[0]),(c:any)=>c.simulation.coop.members[0].tank.modules=['fake'],(c:any)=>c.ack=null,(c:any)=>c.actions={'-1':Array(129).fill(1)},(c:any)=>c.simulation.core.wavePlan.roster=['fake']]){const c=structuredClone(cp);edit(c);assert(!validCheckpoint(c,h.context));}
});
test('malformed inputs and stale snapshots are rejected without throwing',()=>{
 for(const value of [null,{},[],{kind:'input',...h.context,frames:[null]}])assert.equal(validBatch(value,-1,h.context),false);
 assert(validSnapshot(h.snapshot(),h.context));assert(!validSnapshot({...h.snapshot(),hostEpoch:0},h.context));assert(!validSnapshot({...h.snapshot(),state:{phase:'playing',players:[]}},h.context));
});
test('input tuples preserve precision, actions, optional buttons, epochs and shot identifiers',()=>{
 const frames=[
  {...emptyInput(),shotId:'1:1:-1:0',x:Math.PI,fire:true,firePressed:false},
  {...emptyInput(),skill:true,skillAim:'auto' as const,dash:true,firePressed:true,shotId:'manual'},
  {...emptyInput(),power:true,skill:true,skillAim:{x:4,z:-Math.E},tactic:{wave:5,slot:0 as const,talent:true as const}},
  {x:0,z:1,aim:{x:.01,z:-3},fire:false,power:false},
  {...emptyInput(),tankDrive:true as const,x:-.6,z:0},
  {...emptyInput(),tankDrive:true as const,x:.5,z:-1,skill:true,skillAim:'auto' as const},
 ].map((input,seq)=>({...h.context,seq,controlEpoch:seq,playerId:-1,input}));
 const batch={...h.context,kind:'input' as const,frames},bytes=packInput(batch);
 assert(bytes.length<pack(batch).length*.4);
 const restored=unpackGame(bytes);
 assert.deepEqual(restored,batch);assert(validBatch(restored,-1,h.context));
 assert(!validBatch(restored,-2,h.context));assert(!validBatch(restored,-1,{...h.context,hostEpoch:2}));
 assert.throws(()=>packInput({...batch,frames:[{...frames[0],round:2}]}));
 const wire=unpack<any[]>(bytes);
 for(const flag of [false,null,1,'true']){
   const steering=structuredClone(wire);
   steering[5][4][12]=flag;
   assert.throws(()=>unpackGame(pack(steering)));
 }
 for(const bad of [{tankDrive:1},{tankDrive:true,x:1.01},{tankDrive:true,z:-1.01}]){
   const invalid=structuredClone(batch);
   Object.assign(invalid.frames[4].input,bad);
   assert(!validBatch(invalid,-1,h.context));
 }
 for(const rows of [[],[null],[[1,2]],Array(NET.queueFrames+1).fill(wire[5][0])]){
   assert.throws(()=>unpackGame(pack([...wire.slice(0,5),rows])));
 }
 wire[5][0][4]=NET.aimLimit+1;
 assert(!validBatch(unpackGame(pack(wire)),-1,h.context));
});
