import { isPilot, validUnlocks, type Pilot,type Role } from '../src/roles';
import { Room, matchMaker, definePlugins, type Client } from '@colyseus/core';
import { WebRTCPlugin } from 'colyseus/plugins/webrtc';
import { RoomState } from './state';
import { rankRooms } from './matchmaking';
import { BattleCoordinator } from './coordinator';
import { NET } from '../src/net/config';
import { readTiming } from '../src/net/stall-metrics';
import { isBattleMode, type BattleMode } from '../src/battle-mode';
import { pack } from '../src/net/codec';
import { unpackGame } from '../src/net/input-codec';
import { readCheckpoint, validBlock, validDelta } from '../src/net/snapshot-stream';
import { matches, validBatch, type GamePacket, type HealthReport, type RoomInfo, type JoinRequest } from '../src/protocol';
import { randomBytes, randomInt } from 'node:crypto';
import { normalizeRoomCode, ROOM_CODE_LENGTH, validMatchId } from '../src/room-code';
import { object, validSignal } from './security';
type ReturnMode='resume'|'rejoin';
export type NetworkEvent={
  event:'route'|'disconnect'|'leave'|'return'|'recovery'|'handoff'|'host-ready'|'client-drop'|'stall'|'link-check';
  probe?:unknown;
  timing?:unknown;receiptGapMs?:number;
  id:number;peerId?:number;route?:'relay'|'direct';cause?:unknown;closeCode?:number;
};
interface JoinOptions {role?:Pilot;unlockedRoles?:Role[];identity:string;name:string;skin:number;foreground:boolean;public:boolean;battleMode?:BattleMode;returnMode?:ReturnMode;version:number;registry:RoomRegistry;}
class CheckedWebRTCPlugin extends WebRTCPlugin {
  constructor(gate:(client:Client,size:number,target?:string)=>boolean){super();
    for(const [type,fn] of Object.entries(this.messages)){
      (this.messages as Record<string,Function>)[type]=(client:Client,message:unknown)=>{
        let size:number;
        try{size=Buffer.byteLength(JSON.stringify(message??null));}catch{void client.leave(4008);return;}
        if(!gate(client,size,object(message)?message.targetId:undefined))return;
        if(size>NET.maxSignalBytes||!validSignal(type,message)){void client.leave(4008);return;}
        (fn as Function)(client,message);
      };
    }
  }
}
export class BattleRoom extends Room<{state:RoomState}> {
  plugins=definePlugins({webrtc:new CheckedWebRTCPlugin((client,size,target)=>this.limit(client,size)&&this.id(client)!==undefined&&(!target||target!==client.sessionId&&this.clients.some(peer=>peer.sessionId===target&&this.id(peer)!==undefined)))});
  state=new RoomState();coordinator!:BattleCoordinator;registry!:RoomRegistry;
  private peers=new Map<number,Client>();private identities=new Map<string,number>();private rates=new Map<string,{at:number;count:number;bytes:number}>();
  onCreate(options:JoinOptions){
    this.registry=options.registry;this.maxClients=NET.players;this.autoDispose=false;this.setPatchRate(100);
    const code=this.registry.code();
    const samples=new WeakMap<object,Uint8Array>();
    let previousStage='',previousReason='';
    this.coordinator=new BattleCoordinator(this.roomId,code,options.public,{
      send:(id,type,value)=>{
        const peer=this.peers.get(id);if(!peer)return;
        if((type==='backup'||type==='candidate-check')&&object(value)){
          const bytes=samples.get(value)??pack(value);
          samples.set(value,bytes);peer.send(type,bytes);
        }else peer.send(type,value);
      },
      broadcast:(type,value)=>this.broadcast(type,value),
      changed:info=>{
        this.state.update(info);this.broadcast('info',info);
        if(info.stage!==previousStage||info.reason!==previousReason){
          previousStage=info.stage;previousReason=info.reason;
          const event=info.stage==='running'?'host-ready':info.stage==='recovering'?'recovery':info.stage==='handoff'?'handoff':null;
          if(event)this.registry.onNetworkEvent?.(this,{event,id:info.host});
        }
      },
      closed:()=>{void this.disconnect();},
    },undefined,options.battleMode);
    this.registry.rooms.set(this.roomId,this);
    this.setPrivate(!options.public);
    this.setMetadata({code,public:options.public,version:NET.version});
    this.clock.setInterval(()=>this.coordinator.tick(),50);
    this.onMessage('hello',(client,data)=>{
      if(!this.limit(client,data?.probe!==undefined?512:data?.timing===undefined?32:128))return;const id=this.id(client);if(id===undefined)return;
      client.send('joined',{id,info:this.coordinator.info});
      if(data?.cause==='send-pressure'||data?.cause==='pong-timeout'||data?.cause==='socket-closed'){
        this.registry.onNetworkEvent?.(this,{event:'client-drop',id,cause:data.cause,timing:data.timing,probe:data.probe});
      }
    });
    this.onMessage('ping',(client,data)=>{if(this.limit(client,32)&&Number.isFinite(data?.at))client.send('pong',{at:data.at,receivedAt:Math.round(performance.now())});});
    this.onMessage('link-check',(client,data)=>{
      if(!this.limit(client,32)||this.id(client)===undefined||!Number.isSafeInteger(data?.seq)||data.seq<=0)return;
      client.send('link-check',{seq:data.seq,receivedAt:Math.round(performance.now())});
    });
    this.onMessage('start',client=>{if(this.limit(client,32)){const id=this.id(client);if(id!==undefined)this.coordinator.start(id);}});
    this.onMessage('yard-choice',(client,data)=>{if(this.limit(client,96)){const id=this.id(client);if(id!==undefined)this.coordinator.chooseYard(id,data);}});
    this.onMessage('eclipse-plan',(client,data)=>{if(this.limit(client,96)){const id=this.id(client);if(id!==undefined)this.coordinator.selectPlan(id,data);}});
    this.onMessage('squad-role',(client,data)=>{if(this.limit(client,96)){const id=this.id(client);if(id!==undefined)this.coordinator.selectRole(id,data);}});
    this.onMessage('battle-mode',(client,data)=>{if(this.limit(client,96)){const id=this.id(client);if(id!==undefined)this.coordinator.selectMode(id,data);}});
    this.onMessage('leave',client=>{const id=this.id(client);if(id!==undefined){this.registry.onNetworkEvent?.(this,{event:'leave',id});this.coordinator.disconnect(id,true);this.peers.delete(id);}void client.leave();});
    this.onMessage('ready',(client,data)=>{if(!this.limit(client,64))return;const id=this.id(client);if(id!==undefined&&typeof data?.nonce==='string')this.coordinator.ready(id,data.nonce);});
    this.onMessage('lease-request',(client,data)=>{const id=this.id(client);if(id!==undefined&&this.limit(client,64)&&Number.isSafeInteger(data?.nonce))this.coordinator.renew(id,data);});
    for(const type of ['checkpoint','host-stopped'])this.onMessage(type,(client,data)=>{
      const id=this.id(client);if(id===undefined||!(data instanceof Uint8Array)||!this.limit(client,data.byteLength))return;
      if(id!==this.coordinator.info.host)return;
      try{
        const cp=readCheckpoint(data,block=>this.limit(client,Math.max(0,block.size-data.byteLength),0));
        // The coordinator sends samples only after validating the full checkpoint.
        samples.set(cp,data);
        this.coordinator.checkpoint(id,cp,type==='host-stopped');
      }catch{this.invalid(client);}
    });
    this.onMessage('health',(client,data:HealthReport&{probe?:unknown})=>{
      const id=this.id(client);if(id===undefined||!this.limit(client,data?.probe===undefined?512:896)||!data||typeof data.foreground!=='boolean'||!Array.isArray(data.links)||data.links.length>3)return;
      const metric=(n:unknown)=>n===null||typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=10000;
      if(!metric(data.stepP95)||!metric(data.serverRtt)||!data.links.every(l=>l&&Number.isSafeInteger(l.peerId)&&metric(l.directRtt)&&metric(l.relayRtt)&&Number.isFinite(l.loss)&&l.loss>=0&&l.loss<=1))return;
      if(data.frameP95Ms!==undefined&&!metric(data.frameP95Ms)||data.fps!==undefined&&(data.fps!==null&&(!Number.isFinite(data.fps)||data.fps<0||data.fps>1000)))return;
      if(![data.queuePeakBytes,data.frameBps,data.checkpointBps,data.capacityBps??undefined]
        .every(n=>n===undefined||typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1e12))return;
      if(!data.links.every(l=>l.route==='direct'||l.route==='relay'))return;
      const seat=this.coordinator.seats.get(id);
      const receiptGapMs=data.foreground&&seat?.foreground&&seat.healthAt!==undefined
        ?this.coordinator.operatorNow()-seat.healthAt:undefined;
      if(!data.foreground||!readTiming(data.timing))delete data.timing;
      const probe=data.probe;
      if(probe!==undefined)delete data.probe;
      this.coordinator.health(id,data);
      if(data.foreground)this.registry.onNetworkEvent?.(this,{event:'stall',id,receiptGapMs,timing:data.timing});
      if(data.foreground&&probe!==undefined)this.registry.onNetworkEvent?.(this,{event:'link-check',id,receiptGapMs,probe});
    });
    this.onMessage('relay',(client,data)=>{
      const id=this.id(client);if(id===undefined||!Array.isArray(data?.targets)||data.targets.length>3||!(data.bytes instanceof Uint8Array)||!this.limit(client,data.bytes.length))return;
      let packet:GamePacket;try{packet=unpackGame(data.bytes);}catch{return this.invalid(client);}
      if(!packet||typeof packet!=='object')return;
      if(packet.kind==='snapshot'||packet.kind==='delta'||packet.kind==='keyframe'){
        if(!this.coordinator.authorized(id)||!matches(packet,this.coordinator.context)||!Number.isSafeInteger(packet.tick))return;
        if(packet.kind==='delta'&&!validDelta(packet))return;
        if(packet.kind==='keyframe'&&(!validBlock(packet)||!this.limit(client,Math.max(0,packet.size-data.bytes.length),0)))return;
      }
      else if(packet.kind==='input'){if(!validBatch(packet,id,this.coordinator.context)||data.targets.some((n:number)=>n!==this.coordinator.info.host))return;}
      else if(!['ping','pong'].includes(packet.kind)||!Number.isSafeInteger((packet as any).id)||!Number.isFinite((packet as any).at)||data.bytes.length>256)return;
      for(const target of new Set<number>(data.targets)){if(target===id)continue;const peer=this.peers.get(target);if(peer){const buffered=(peer.ref as {bufferedAmount?:number}).bufferedAmount??0;if(buffered>NET.maxBufferedBytes)continue;peer.send('relay',{sender:id,bytes:data.bytes});this.registry.metrics.bytesOut+=data.bytes.length;}}
      this.registry.metrics.bytesIn+=data.bytes.length;
    });
    this.onMessage('route',(client,data)=>{
      const id=this.id(client);
      if(id===undefined||!this.limit(client,64)||!['relay','direct'].includes(data?.route)||!Number.isSafeInteger(data?.peerId)||data.peerId===id||!this.peers.has(data.peerId))return;
      this.registry.log({matchId:this.roomId,hostEpoch:this.coordinator.info.hostEpoch,playerId:id,route:data.route,peerId:data.peerId});
      this.registry.onNetworkEvent?.(this,{event:'route',id,peerId:data.peerId,route:data.route,cause:data.cause});
    });
  }
  onAuth(_client:Client,options:JoinOptions){
    if(this.registry.draining)throw Error('BUSY');
    if(options.version!==NET.version||!this.registry.validIdentity(options.identity))throw Error('VERSION');
    if(typeof options.name!=='string'||!/^([\p{L}\p{N} _.-]){1,16}$/u.test(options.name)||!Number.isInteger(options.skin)||options.skin<0||options.skin>5||(options.role!==undefined&&!isPilot(options.role))||typeof options.foreground!=='boolean')throw Error('INVALID');
    this.checkSeat(options.identity,options.returnMode);return true;
  }
  onJoin(client:Client,options:JoinOptions){
    this.checkSeat(options.identity,options.returnMode);
    const old=[...this.coordinator.seats.values()].find(p=>p.identity===options.identity);
    if(old){const previous=this.peers.get(old.id);if(previous){this.identities.delete(previous.sessionId);previous.send('game-error',{code:'SESSION_REPLACED',message:'Игра открыта в другой вкладке.'});void previous.leave();}}
    const id=this.coordinator.join(options.identity,options.name,options.skin,options.foreground,client.sessionId,options.role,options.unlockedRoles);
    this.peers.set(id,client);this.identities.set(client.sessionId,id);
    if(old)this.registry.onNetworkEvent?.(this,{event:'return',id});
  }
  checkSeat(identity:string,mode?:ReturnMode){
    if(this.coordinator.info.stage==='closed')throw Error('NOT_FOUND');
    const seat=this.coordinator.recentSeat(identity);
    if(mode&&!seat)throw Error('NOT_FOUND');
    if(mode==='resume'&&seat==='released')throw Error('SEAT_EXPIRED');
    if(seat!=='reserved'&&this.coordinator.presentCount>=NET.players)throw Error('FULL');
  }
  async replaceSession(identity:string){
    const seat=[...this.coordinator.seats.values()].find(p=>p.identity===identity),previous=seat&&this.peers.get(seat.id);
    if(!previous)return;
    previous.send('game-error',{code:'SESSION_REPLACED',message:'Игра открыта в другой вкладке.'});
    previous.leave();
    // Colyseus must release its socket seat before a full room can reserve the replacement.
    const until=performance.now()+1000;
    while(this.clients.includes(previous)&&performance.now()<until)await new Promise(resolve=>setTimeout(resolve,5));
  }
  onLeave(client:Client,code?:number){
    const id=this.id(client);this.identities.delete(client.sessionId);this.rates.delete(client.sessionId);
    if(id!==undefined&&this.peers.get(id)===client){
      this.peers.delete(id);this.coordinator.disconnect(id);
      this.registry.onNetworkEvent?.(this,{event:'disconnect',id,closeCode:code});
    }
  }
  onDispose(){this.registry.rooms.delete(this.roomId);}
  private id(client:Client){return this.identities.get(client.sessionId);}
  private invalid(client:Client){client.send('game-error',{code:'INVALID',message:'Неверные сетевые данные.'});}
  private limit(client:Client,bytes:number,messages=1){
    const now=performance.now(),r=this.rates.get(client.sessionId)??{at:now,count:0,bytes:0};const elapsed=Math.max(0,now-r.at);r.count=Math.max(0,r.count-elapsed*.15);r.bytes=Math.max(0,r.bytes-elapsed*2048);r.at=now;r.count+=messages;r.bytes+=bytes;this.rates.set(client.sessionId,r);
    if(bytes>NET.maxFrameBytes||r.count>300||r.bytes>4*NET.maxFrameBytes){void client.leave(4008);return false;}return true;
  }
}
export class RoomRegistry {
  onNetworkEvent?:(room:BattleRoom,event:NetworkEvent)=>void;
  rooms=new Map<string,BattleRoom>();private guests=new Map<string,number>();private serial:Promise<unknown>=Promise.resolve();
  draining=false;private pending=0;
  metrics={bytesIn:0,bytesOut:0,wireBytesIn:0,wireBytesOut:0};private events:unknown[]=[];
  constructor(readonly maxRooms=4){}
  code(){
    const used=new Set([...this.rooms.values()].map(room=>room.coordinator.info.code));
    for(let attempt=0;attempt<32;attempt++){
      const code=String(randomInt(10**ROOM_CODE_LENGTH)).padStart(ROOM_CODE_LENGTH,'0');
      if(!used.has(code))return code;
    }
    throw Error('BUSY');
  }
  validIdentity(identity:string){return this.guests.has(identity);}
  log(event:unknown){this.events.push({at:Date.now(),event});if(this.events.length>200)this.events.shift();}
  join(body:{version:number;token?:string;request:JoinRequest;foreground?:boolean;rtt?:number}){
    if(this.draining||this.pending>=64)return Promise.reject(Error('BUSY'));
    this.pending++;const deadline=Date.now()+5000;let expired=false;
    let timer:ReturnType<typeof setTimeout>;
    const timeout=new Promise<never>((_resolve,reject)=>{timer=setTimeout(()=>{expired=true;reject(Error('BUSY'));},5000);});
    const work=this.serial.then(()=>{if(expired||this.draining||Date.now()>=deadline)throw Error('BUSY');return this.reserve(body,deadline);}).finally(()=>this.pending--);
    // Keep the actual work serialized even when the HTTP caller times out.
    this.serial=work.catch(()=>{});return Promise.race([work,timeout]).finally(()=>clearTimeout(timer));
  }
  private async reserve(body:{version:number;token?:string;request:JoinRequest;foreground?:boolean;rtt?:number},deadline:number){
    if(!object(body))throw Error('INVALID');
    if(body.version!==NET.version)throw Error('VERSION');const r=body.request;
    if(!object(r)||!['quick','private','public','code','resume','rejoin'].includes(r.mode))throw Error('INVALID');
    if(r.battleMode!==undefined&&(!isBattleMode(r.battleMode)||r.mode!=='private'&&r.mode!=='public'))throw Error('INVALID');
    // Device progress is self-reported until guest profiles move to accounts.
    if(r.battleMode==='eclipse'&&r.eclipsePass!==true)throw Error('INVALID');
    if(body.token!==undefined&&body.token!==''&&(typeof body.token!=='string'||!/^[a-f0-9]{48}$/.test(body.token)))throw Error('INVALID');
    if(body.foreground!==undefined&&typeof body.foreground!=='boolean')throw Error('INVALID');
    const code=r.mode==='code'?normalizeRoomCode(r.code):undefined;
    if(r.mode==='code'&&!code)throw Error('INVALID');
    const returnMode=r.mode==='resume'||r.mode==='rejoin'?r.mode:undefined;
    if((returnMode||r.matchId!==undefined)&&(!validMatchId(r.matchId)||!returnMode&&r.mode!=='code'))throw Error('INVALID');
    const name=typeof r.name==='string'?r.name.trim().normalize('NFC'):'';
    if(!/^[\p{L}\p{N} _.-]{1,16}$/u.test(name)||!Number.isInteger(r.skin)||r.skin<0||r.skin>5||(r.role!==undefined&&!isPilot(r.role)))throw Error('INVALID');
    if(r.unlockedRoles!==undefined&&!validUnlocks(r.unlockedRoles))throw Error('INVALID');
    const now=Date.now();for(const [token,at] of this.guests)if(now-at>86400000)this.guests.delete(token);
    const existing=body.token&&this.guests.has(body.token)?body.token:undefined;
    let candidates:BattleRoom[]=[];
    if(returnMode){
      const room=this.rooms.get(r.matchId!);
      if(!room||!existing)throw Error('NOT_FOUND');
      room.checkSeat(existing,returnMode);
      candidates=[room];
    }else if(r.mode==='code'){
      const room=r.matchId?this.rooms.get(r.matchId):[...this.rooms.values()].find(room=>room.coordinator.info.code===code);
      if(!room||room.coordinator.info.code!==code||room.coordinator.info.stage==='closed')throw Error('NOT_FOUND');
      candidates=[room];
    }else if(r.mode==='quick'){
      // The joining player's coordinator RTT is a common additive cost for every room.
      candidates=rankRooms([...this.rooms.values()].filter(room=>{
        const c=room.coordinator,phase=c.checkpoints.at(-1)?.simulation.core.phase;return c.info.battleMode!=='eclipse'&&c.info.public&&c.info.stage!=='closed'&&c.presentCount<NET.players&&!['over','dying'].includes(phase??'');
      }).map(room=>({room,hostRtt:room.coordinator.hostLatency(),wave:room.coordinator.checkpoints.at(-1)?.simulation.core.wave??0,players:room.coordinator.presentCount}))).map(r=>r.room);
    }
    const token=existing??randomBytes(24).toString('hex');
    if(this.guests.size>=2000&&!existing)throw Error('BUSY');this.guests.set(token,now);
    const options={identity:token,name,skin:r.skin,role:r.role,unlockedRoles:r.unlockedRoles,foreground:body.foreground!==false,public:r.mode!=='private',returnMode,version:NET.version};
    for(const room of candidates){
      try{
        await room.replaceSession(token);
        if(this.draining||Date.now()>=deadline)throw Error('BUSY');
        if(returnMode)room.checkSeat(token,returnMode);
        return{token,reservation:await matchMaker.joinById(room.roomId,options)};
      }catch(error){
        if(error instanceof Error&&error.message==='BUSY')throw error;
        if(returnMode){
          if(!this.rooms.has(room.roomId))throw Error('NOT_FOUND');
          room.checkSeat(token,returnMode);
          throw Error(room.locked?'FULL':'BUSY');
        }
        if(r.mode==='code')throw Error(room.coordinator.presentCount>=NET.players?'FULL':'NOT_FOUND');
      }
    }
    if(this.draining||Date.now()>=deadline||this.rooms.size>=this.maxRooms)throw Error('BUSY');
    return{token,reservation:await matchMaker.create('battle',{...options,battleMode:r.battleMode})};
  }
  directory(){return [...this.rooms.values()].filter(r=>r.coordinator.info.public).map(r=>({roomId:r.roomId,...(r.coordinator.info.battleMode==='eclipse'?{eclipseCode:r.coordinator.info.code}:{}),players:r.coordinator.presentCount,wave:r.coordinator.checkpoints.at(-1)?.simulation.core.wave??0,hostRtt:r.coordinator.hostLatency()}));}
  debug(){return{process:{uptime:process.uptime(),cpu:process.cpuUsage(),memory:process.memoryUsage()},rooms:[...this.rooms.values()].map(r=>r.coordinator.debug()),metrics:this.metrics,events:this.events};}
}
