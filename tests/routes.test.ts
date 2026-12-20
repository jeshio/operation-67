import test from 'node:test';
import assert from 'node:assert/strict';
import { RouteMesh } from '../src/net/mesh';
import { Assembler,unpack } from '../src/net/codec';
import type { GamePacket } from '../src/protocol';
import { NET } from '../src/net/config';
import { emptyInput } from '../src/simulation';
test('ongoing inputs preserve a pending handshake and repeated WebRTC failures slow down retries',()=>{
 const original=globalThis.RTCPeerConnection;let now=10000;
 globalThis.RTCPeerConnection=class {connectionState='connected';close(){}} as any;
 const mesh=new RouteMesh(-2,()=>{},()=>true,()=>{},()=>now);
 try{
  mesh.setPeers([{id:-1,name:'host',skin:0,present:true,foreground:true,connected:true}],-1);
  const link=(mesh as any).links.get(-1);
  const channels:string[]=[];
  link.fast={readyState:'open',bufferedAmount:0,send(){}};
  link.reliable={readyState:'open',bufferedAmount:0,send(){}};
  mesh.onGamePacket=(_id,route)=>channels.push(route);
  const env={matchId:'match',round:1,hostEpoch:1};
  function advance(ms:number){
   for(let i=0;i<ms;i+=50){
    now+=50;link.lastAck=now;link.pending.clear();
    link.direct=Array(6).fill({at:now,rtt:100});link.relay=Array(4).fill({at:now,rtt:140});
    mesh.tick();
    mesh.send(-1,{kind:'input',...env,frames:[{...env,playerId:-2,seq:now,controlEpoch:0,input:emptyInput()}]});
    const request=link.routeRequest;
    if(request&&now-request.at>=100)(mesh as any).packet(-1,{kind:'route-ready',id:request.id},'direct');
   }
  }
  advance(5500);assert(mesh.isDirect(-1));assert(channels.includes('relay'));assert(channels.includes('direct'));
  now+=501;mesh.tick();assert(!mesh.isDirect(-1));
  advance(5500);assert(mesh.isDirect(-1));
  now+=501;mesh.tick();assert(!mesh.isDirect(-1));
  advance(14000);assert(!mesh.isDirect(-1));
  advance(1500);assert(mesh.isDirect(-1));
 }finally{mesh.close();globalThis.RTCPeerConnection=original;}
});
test('standby probes slow down between guests and speed up again on host change',()=>{
 const original=globalThis.RTCPeerConnection;let now=10000;
 globalThis.RTCPeerConnection=class {connectionState='connected';close(){}} as any;
 const relay=[0,0,0],direct=[0,0,0];
 const mesh=new RouteMesh(-3,()=>{},id=>{relay[-id]++;return true;},()=>{},()=>now);
 try{
  const players=[-1,-2].map(id=>({id,name:'test',skin:0,present:true,foreground:true,connected:true}));
  mesh.setPeers(players,-1);
  for(const [id,l] of (mesh as any).links){
   l.fast={readyState:'open',bufferedAmount:0,send(){direct[-id]++;}};
  }
  const sample=()=>{for(let i=0;i<120;i++){mesh.tick();now+=50;}};
  sample();assert(direct[1]>direct[2]);assert(relay[1]>relay[2]);
  direct.fill(0);relay.fill(0);mesh.setPeers(players,-2);sample();
  assert(direct[2]>direct[1]);assert(relay[2]>relay[1]);
 }finally{mesh.close();globalThis.RTCPeerConnection=original;}
});
test('equal RTT prefers direct, uplink budget and congestion limit fan-out, degraded links revert',async()=>{
 const original=globalThis.RTCPeerConnection;let now=10000,capacity=1_000_000;
 class Peer {
  connectionState='connected';
  close(){this.connectionState='closed';}
  async getStats(){return [{type:'candidate-pair',state:'succeeded',nominated:true,availableOutgoingBitrate:capacity}];}
 }
 globalThis.RTCPeerConnection=Peer as any;
 const mesh=new RouteMesh(-4,()=>{},()=>true,()=>{},()=>now);
 try{
  const ids=[-1,-2,-3];
  mesh.setPeers(ids.map(id=>({id,connected:true,present:true,foreground:true,name:'test',skin:0})));
  const links=(mesh as any).links;
  const ready=(id:number)=>{
   const request=links.get(id).routeRequest;
   if(request)(mesh as any).packet(id,{kind:'route-ready',id:request.id},'direct');
  };
  for(const l of links.values()){
   l.fast={readyState:'open',bufferedAmount:0,send(){}};
   l.reliable={readyState:'open',bufferedAmount:0,send(){}};
  }
  const advance=async(ms:number,direct=100)=>{
   for(let i=0;i<ms;i+=100){
    now+=100;
    for(const l of links.values()){
     l.lastAck=now;l.pending.clear();
     l.direct=Array(6).fill({at:now,rtt:direct});l.relay=Array(4).fill({at:now,rtt:100});
    }
    mesh.tick();await Promise.resolve();ids.forEach(ready);
   }
  };
  mesh.updateLoad(ids,400000,100000,0);
  await advance(7000);
  assert.equal(mesh.capacityBps(),capacity);
  assert(!ids.some(id=>mesh.isDirect(id)),'one relay upload fits but two copies would overload');
  capacity=4_000_000;await advance(8500);
  assert.equal(ids.filter(id=>mesh.isDirect(id)).length,1,'do not activate three streams simultaneously');
  await advance(1500);assert.equal(ids.filter(id=>mesh.isDirect(id)).length,2);
  await advance(1500);assert(ids.every(id=>mesh.isDirect(id)),'other links retain their stable observations');
  const channels:string[]=[];
  links.get(-1).reliable.send=()=>channels.push('control');
  links.get(-1).fast.send=()=>channels.push('frames');
  assert(mesh.sendSnapshot(-1,new Uint8Array(350),true));
  assert(mesh.sendSnapshot(-1,new Uint8Array(50),false));
  assert.deepEqual(channels,['control','frames']);
  links.get(-2).fast.bufferedAmount=NET.snapshotQueueBytes+1;
  assert.equal(mesh.sendSnapshot(-2,new Uint8Array(500)),false);assert(!mesh.isDirect(-2));
  await advance(2000,185);assert(!ids.some(id=>mesh.isDirect(id)));
 }finally{mesh.close();globalThis.RTCPeerConnection=original;}
});
test('direct route requires stable improvement and handshake; one-way pings cannot extend it',()=>{
 const original=globalThis.RTCPeerConnection;let now=10000;
 class Peer {connectionState='connected';close(){this.connectionState='closed';}}
 globalThis.RTCPeerConnection=Peer as any;
 const direct:GamePacket[]=[],relay:GamePacket[]=[],assembler=new Assembler();
 const mesh=new RouteMesh(-2,()=>{},(_id,bytes)=>{relay.push(unpack(bytes));return true;},()=>{},()=>now);
 try{
  mesh.setPeers([{id:-1,connected:true,present:true,foreground:true,name:'P',skin:0}]);const link=(mesh as any).links.get(-1);
  const channel=(label:string)=>({label,readyState:'open',bufferedAmount:0,send(bytes:Uint8Array){const assembled=assembler.receive(bytes,now);if(assembled)direct.push(unpack(assembled));},close(){}});
  (mesh as any).bind(-1,link,channel('frames'));(mesh as any).bind(-1,link,channel('control'));
  let request:any;
  for(let i=0;i<100;i++){
   mesh.tick();assert(!mesh.isDirect(-1),'only measurement cannot switch the route');
   for(const p of direct.splice(0)){if(p.kind==='route-request')request=p;else if(p.kind==='ping'){now+=30;(mesh as any).packet(-1,{...p,kind:'pong'},'direct');}}
   for(const p of relay.splice(0))if(p.kind==='ping'){now+=100;(mesh as any).packet(-1,{...p,kind:'pong'},'relay');}
   now+=100;if(request)break;
  }
  assert(request);assert(now>=17000,'three relay samples plus five seconds of stable gain');
  (mesh as any).packet(-1,{kind:'route-ready',id:request.id+1},'direct');assert(!mesh.isDirect(-1));
  (mesh as any).packet(-1,{kind:'route-ready',id:request.id},'direct');assert(mesh.isDirect(-1));
  const ack=link.lastAck;now=ack+501;(mesh as any).packet(-1,{kind:'ping',id:888,at:now},'direct');mesh.tick();assert(!mesh.isDirect(-1));assert.equal(link.lastAck,ack);
  const before=mesh.stats()[0].relayRtt;(mesh as any).packet(-1,{kind:'pong',id:999999,at:now-9999},'relay');assert.equal(mesh.stats()[0].relayRtt,before,'unsolicited pong does not forge latency');
  link.fast.onmessage({data:new ArrayBuffer(13000)});assert.equal(link.pc.connectionState,'closed','oversized direct frames are bounded');
 }finally{mesh.close();globalThis.RTCPeerConnection=original;}
});
