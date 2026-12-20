import { enter, clearFixture } from './helpers/campaign';
import test from 'node:test';
import assert from 'node:assert/strict';
import { RACE, railPoint } from '../src/race';
import { BattleCoordinator } from '../server/coordinator';
import { HostSimulation } from '../src/net/host';
import type { BattleMode } from '../src/battle-mode';
import type { HostAssignment } from '../src/protocol';
function fixture(count=4,isPublic=false,battleMode:BattleMode='coop'){
 let now=10000,closed=false;const messages:{id:number;type:string;data:any}[]=[];
 const c=new BattleCoordinator('match','ABCDEF',isPublic,{send:(id,type,data)=>messages.push({id,type,data}),broadcast:(type,data)=>messages.push({id:0,type,data}),changed:()=>{},closed:()=>{closed=true;}},()=>now,battleMode);
 for(let i=0;i<count;i++)c.join(`p${i}`,`Игрок ${i+1}`,i);
 const advance=(ms:number)=>{now+=ms;c.tick();};
 const activate=()=>{const m=messages.filter(m=>m.type==='prepare').at(-1)!;c.ready(m.id,m.data.nonce);c.renew(m.id,{...c.context,nonce:now});const h=new HostSimulation();h.load(m.data as HostAssignment);return h;};
 c.tick();return{c,messages,advance,activate,now:()=>now,closed:()=>closed};
}
test('host lease never overlaps; old generation and a late ready cannot regain authority',()=>{
 const f=fixture();const h=f.activate(),old=f.c.info.host,epoch=f.c.info.hostEpoch;
 h.step(0);assert(f.c.checkpoint(old,h.checkpoint()));f.c.disconnect(old);f.advance(1499);assert.equal(f.c.info.hostEpoch,epoch);
 f.advance(2);assert(f.c.info.hostEpoch>epoch);const next=f.c.info.host;assert.notEqual(next,old);assert(!f.c.authorized(old));
 f.c.renew(old,{hostEpoch:epoch,round:0,nonce:1});assert(!f.c.authorized(old));f.c.ready(old,'old');assert.equal(f.c.info.stage,'preparing');
 f.activate();assert(f.c.authorized(next));assert(!f.c.checkpoint(old,h.checkpoint(),true));
});
test('failed backup is skipped and emergency preparation continues with the next player',()=>{
 const f=fixture();f.activate();const old=f.c.info.host;f.c.disconnect(old);f.advance(1501);const failed=f.c.info.host;
 f.advance(1001);assert.equal(f.c.info.stage,'recovering');f.advance(50);assert.notEqual(f.c.info.host,failed);f.activate();assert.equal(f.c.info.stage,'running');
});
test('solo lease recovery uses a new assignment, keeps the checkpoint and yields to a new guest',()=>{
 const f=fixture(1),h=f.activate(),c=f.c,prior=c.context;
 h.step(0);assert(c.checkpoint(-1,h.checkpoint()));
 f.advance(1501);assert.equal(c.info.stage,'preparing');assert.equal(c.info.hostEpoch,prior.hostEpoch+1);
 const next=f.messages.filter(m=>m.type==='prepare').at(-1)!.data;
 assert.equal(next.checkpoint.tick,1);
 c.renew(-1,{...prior,nonce:5});assert(!c.authorized(-1));
 f.advance(1200);assert.equal(c.info.stage,'preparing');
 const guest=c.join('guest','Гость',1);
 f.advance(50);f.advance(50);
 assert.equal(c.info.host,guest);
 c.ready(-1,next.nonce);assert.equal(c.info.stage,'preparing');assert(!c.authorized(-1));
});
test('solo retry cannot loop through epochs without a committed checkpoint',()=>{
 const f=fixture(1),h=f.activate(),c=f.c;
 h.step(0);assert(c.checkpoint(-1,h.checkpoint()));
 f.advance(1501);f.activate();const epoch=c.info.hostEpoch;
 f.advance(1501);f.advance(2000);
 assert.equal(c.info.stage,'recovering');assert.equal(c.info.hostEpoch,epoch);
});
test('graceful transfer commits final state before assignment and keeps room owner',()=>{
 const f=fixture();const h=f.activate(),old=f.c.info.host,owner=f.c.info.owner;
 h.sim.score=450;h.step(1);f.c.health(old,{foreground:false,stepP95:1,serverRtt:10,links:[]});assert.equal(f.c.info.stage,'handoff');
 assert(f.c.checkpoint(old,h.checkpoint(),true));const a=f.messages.filter(m=>m.type==='prepare').at(-1)!.data as HostAssignment;
 assert.equal(a.checkpoint?.simulation.core.score,450);assert.notEqual(a.host,old);assert.equal(f.c.info.owner,owner);assert.equal(f.c.leaseUntil,0);
 f.activate();assert.equal(f.c.info.stage,'running');
});
test('two checkpoints only, detached copies, monotonic commits and excluded departed roster',()=>{
 const f=fixture();const h=f.activate();for(let i=0;i<3;i++){h.step(i);h.sim.score=i*100;assert(f.c.checkpoint(f.c.info.host,h.checkpoint()));}
 assert.equal(f.c.checkpoints.length,2);const stale=structuredClone(f.c.checkpoints[0]);assert(!f.c.checkpoint(f.c.info.host,stale));
 h.sim.score=999;assert.equal(f.c.checkpoints.at(-1)!.simulation.core.score,200);
 f.c.disconnect(-4,true);f.c.disconnect(-1);f.advance(1501);const restored=f.activate();assert(!restored.sim.members.get(-4)!.present);assert.equal(restored.sim.score,200);
});
test('disconnect preserves identity for 30 seconds and no active players closes at 30 seconds',()=>{
 const f=fixture(2),h=f.activate();
 const advanceWithHost=(ms:number)=>{
  for(let elapsed=0;elapsed<ms;elapsed+=1000){
   h.step(f.now());assert(f.c.checkpoint(-1,h.checkpoint()));
   f.c.renew(-1,{...f.c.context,nonce:f.now()});f.advance(Math.min(1000,ms-elapsed));
  }
 };
 f.c.disconnect(-2);advanceWithHost(29999);assert(f.c.seats.get(-2)!.present);assert.equal(f.c.recentSeat('p1'),'reserved');
 assert.equal(f.c.join('p1','Вернулся',1),-2);f.c.disconnect(-2);advanceWithHost(30001);assert(!f.c.seats.get(-2)!.present);assert.equal(f.c.recentSeat('p1'),'released');
 f.c.health(-1,{foreground:false,stepP95:1,serverRtt:1,links:[]});f.advance(1);f.advance(30000);assert(f.closed());
});
test('best host uses worst peer latency, waits five seconds and a wave boundary, then applies cooldown',()=>{
 const f=fixture(3),h=f.activate();h.sim.start(false);h.sim.breakTime=0;h.step(0);f.c.checkpoint(-1,h.checkpoint());
 for(const id of [-1,-2,-3])f.c.health(id,{foreground:true,stepP95:1,serverRtt:100,links:[-1,-2,-3].filter(n=>n!==id).map(peerId=>({peerId,directRtt:id===-2?30:120,relayRtt:200,loss:0,route:'direct'}))});
 for(let i=0;i<141;i++){f.c.renew(-1,{...f.c.context,nonce:i});h.step(f.now());assert(f.c.checkpoint(-1,h.checkpoint()));f.advance(250);}
 assert.equal(f.c.info.host,-1);assert.equal(f.c.info.stage,'running','no planned switch mid wave');
 h.sim.finishWave();h.sim.breakTime=3;h.step(1);f.c.checkpoint(-1,h.checkpoint());f.advance(50);assert.equal(f.c.info.stage,'handoff');f.c.checkpoint(-1,h.checkpoint(),true);assert.equal(f.c.info.host,-2);f.activate();
 f.advance(500);assert.equal(f.c.info.host,-2);
});
test('host migration weighs frame stalls, jitter, send pressure, capacity and actual routes',()=>{
 for(const reason of ['frames','jitter','queue','capacity','route','stale','unknown']){
  const f=fixture(3),h=f.activate(),c=f.c;
  const healthy={foreground:true,stepP95:1,serverRtt:50,links:[],frameP95Ms:17,queuePeakBytes:0,capacityBps:null};
  c.health(-1,{...healthy,frameBps:500000,checkpointBps:200000});
  if(reason==='jitter')c.health(-2,{...healthy,serverRtt:400});
  c.health(-2,{...healthy,serverRtt:40,
   ...(reason==='frames'&&{frameP95Ms:82}),...(reason==='queue'&&{queuePeakBytes:60000}),
   ...(reason==='capacity'&&{capacityBps:600000}),
   ...(reason==='route'&&{links:[{peerId:-3,directRtt:5,relayRtt:200,loss:0,route:'relay' as const}]})});
  if(reason==='stale')for(let i=0;i<5;i++){
   c.renew(-1,{...c.context,nonce:i});h.step(f.now());assert(c.checkpoint(-1,h.checkpoint()));f.advance(1000);
  }
  c.health(-3,{...healthy,capacityBps:5000000});
  c.disconnect(-1);f.advance(1501);
  assert.equal(c.info.host,reason==='unknown'?-2:-3,reason);
 }
});
test('benchmark copies are sparse even if backup rotates, migration uses the last accepted tick',()=>{
 const f=fixture(4),h=f.activate(),c=f.c;
 for(let i=0;i<48;i++){
  for(const id of [-2,-3,-4])c.health(id,{foreground:true,stepP95:id===-2-i%3?1:10,serverRtt:20,links:[]});
  c.renew(-1,{...c.context,nonce:i});h.step(f.now());assert(c.checkpoint(-1,h.checkpoint()));f.advance(250);
 }
 const samples=f.messages.filter(m=>m.type==='backup'||m.type==='candidate-check');
 for(const id of [-2,-3,-4])assert.equal(samples.filter(m=>m.id===id).length,3);
 assert.equal(c.checkpoints.at(-1)?.tick,48);
 assert.equal(c.checkpoints.length,2);
 c.disconnect(-1);f.advance(1501);
 assert.equal(f.activate().tick,48);
});
test('unchanged recovery does not flood room state updates',()=>{
 const f=fixture(1);f.activate();f.c.disconnect(-1);f.advance(1501);const revision=f.c.info.revision;for(let i=0;i<20;i++)f.advance(50);assert.equal(f.c.info.revision,revision);
});

test('initial Worker download gets time to finish; emergency candidates retain a short deadline',()=>{
 const f=fixture(2);assert.equal(f.c.info.stage,'preparing');f.advance(1500);assert.equal(f.c.info.stage,'preparing');assert.equal(f.c.info.hostEpoch,1);
 f.activate();f.c.disconnect(f.c.info.host);f.advance(1501);assert.equal(f.c.info.stage,'preparing');assert.equal(f.c.info.hostEpoch,2);
 f.advance(1001);assert.equal(f.c.info.stage,'recovering');
});

test('a private Intercept room starts its first round in the chosen mode when the owner has a guest',()=>{
 const f=fixture(1,false,'intercept'), h=f.activate(), owner=f.c.info.owner;
 assert.equal(h.sim.phase,'menu');assert(h.sim.intercept);
 h.step(0);assert(f.c.checkpoint(owner,h.checkpoint()));
 f.c.start(owner);assert.equal(f.c.info.countdown,null);
 const guest=f.c.join('guest','Гость',1);
 f.c.start(guest);assert.equal(f.c.info.countdown,null);
 f.c.start(owner);assert.equal(f.c.info.countdown,3);
 for(let i=0;i<3;i++){f.c.renew(owner,{...f.c.context,nonce:i});f.advance(1000);}
 assert(f.c.checkpoint(owner,h.checkpoint(),true));
 const round=f.activate();
 assert.equal(f.c.info.round,1);
 assert.equal(round.sim.phase,'playing');assert(round.sim.intercept);assert.equal(round.sim.wave,0);
});

test('a public Intercept room waits for two ready players and restarts the full countdown after a departure',()=>{
 const f=fixture(1,true,'intercept'),h=f.activate(),owner=f.c.info.owner;
 const advance=(ms:number)=>{f.c.renew(owner,{...f.c.context,nonce:f.now()});h.syncMembers(f.c.info.players);h.step(f.now());assert(f.c.checkpoint(owner,h.checkpoint()));f.advance(ms);};
 for(let i=0;i<4;i++)advance(1000);
 assert.equal(f.c.info.round,0);assert.equal(f.c.info.countdown,null);
 const guest=f.c.join('guest','Гость',1,false);
 advance(50);assert.equal(f.c.info.countdown,null);
 f.c.health(guest,{foreground:true,serverRtt:5,stepP95:null,links:[]});
 advance(50);assert.equal(f.c.info.countdown,25);
 advance(1000);assert.equal(f.c.info.countdown,24);
 f.c.disconnect(guest);
 advance(50);assert.equal(f.c.info.countdown,null);
 assert.equal(f.c.join('guest','Гость',1),guest);
 advance(50);assert.equal(f.c.info.countdown,25);
 f.c.chooseYard(owner,{...f.c.context,vote:1});
 assert.equal(f.c.info.countdown,25);
 f.c.chooseYard(guest,{...f.c.context,vote:1});
 assert.equal(f.c.info.countdown,3);
 for(let i=0;i<3;i++)advance(1000);
 assert(f.c.checkpoint(owner,h.checkpoint(),true));
 assert.equal(f.c.info.round,1);
 assert(f.activate().sim.intercept);
});

test('Intercept lobby authorizes choices, starts the voted map with the selected pair, clears ballots and locks roles',()=>{
 const f=fixture(4,false,'intercept'),menu=f.activate(),c=f.c,owner=c.info.owner;
 const ballot=(id:number)=>c.info.players.find(p=>p.id===id)!.yardVote;
 c.chooseYard(-2,{...c.context,format:'solo'});
 c.chooseYard(-2,{...c.context,partner:-3});
 c.chooseYard(-2,{...c.context,vote:1,hostEpoch:0});
 c.chooseYard(-2,{...c.context,vote:6});
 assert.equal(ballot(-2),-1);
 assert.equal(c.info.yardPartner,0);
 assert.equal(c.info.yardFormat,'pairs');
 c.chooseYard(owner,{...c.context,format:'solo'});
 assert.equal(c.info.yardFormat,'solo');
 c.chooseYard(owner,{...c.context,format:'pairs'});
 c.chooseYard(owner,{...c.context,partner:-4});
 c.selectRole(-3,{...c.context,role:'engineer'});
 c.chooseYard(-2,{...c.context,vote:3});
 c.chooseYard(-2,{...c.context,vote:4});
 c.chooseYard(-3,{...c.context,vote:4});
 c.chooseYard(-4,{...c.context,vote:1});
 assert.equal(ballot(-2),4);
 c.start(owner);
 for(let i=0;i<3;i++){c.renew(owner,{...c.context,nonce:i});f.advance(1000);}
 assert(c.checkpoint(owner,menu.checkpoint(),true));
 const game=f.activate(),m=game.sim.intercept!;
 assert.equal(m.map,4);
 assert.equal(m.roles[-3],'engineer');
 assert.equal(m.teams?.sides[-4],m.teams?.sides[owner]);
 assert.notEqual(m.teams?.sides[-3],m.teams?.sides[owner]);
 assert(c.info.players.every(p=>p.yardVote===-1));
 game.step(f.now());
 assert(c.checkpoint(owner,game.checkpoint()));
 c.chooseYard(owner,{...c.context,vote:0});
 c.selectRole(-3,{...c.context,role:'scout'});
 assert.equal(ballot(owner),-1);assert.equal(c.info.players.find(p=>p.id===-3)?.role,'engineer');
 m.deliveries[-4]=1;m.steals[-4]=2;m.passes[-4]=3;
 game.sim.phase='over';game.step(f.now()+20);
 assert(c.checkpoint(owner,game.checkpoint()));
 const result=f.messages.filter(m=>m.type==='commit').at(-1)!.data;
 assert.deepEqual(result.yard[-4],{deliveries:1,steals:2,passes:3});
 c.chooseYard(owner,{...c.context,vote:0});
 assert.equal(ballot(owner),0);
});

test('Sector public ballot, fixed pairs, confirmed personal records and a solo rematch in the same room',()=>{
 const f=fixture(4,true,'sector'),c=f.c,owner=c.info.owner,menu=f.activate();
 const start=(previous:HostSimulation)=>{
   for(let i=0;i<3;i++){c.renew(owner,{...c.context,nonce:i});f.advance(1000);}
   assert(c.checkpoint(owner,previous.checkpoint(),true));
   return f.activate();
 };
 f.advance(50);
 assert.equal(c.info.countdown,25);
 c.chooseYard(-2,{...c.context,format:'solo'});
 c.chooseYard(owner,{...c.context,partner:-3});
 c.selectRole(-3,{...c.context,role:'guardian'});
 c.chooseYard(-4,{...c.context,vote:1,round:42});
 for(const id of [-1,-2,-3])c.chooseYard(id,{...c.context,vote:2});
 assert.equal(c.info.countdown,25);
 c.chooseYard(-4,{...c.context,vote:1});
 assert.equal(c.info.countdown,3);
 const game=start(menu),m=game.sim.sector!;
 assert.equal(m.map,2);
 assert.equal(m.roles[-3],'guardian');
 assert.deepEqual(m.teams?.sides,{'-1':'blue','-2':'orange','-3':'blue','-4':'orange'});
 assert(c.info.players.every(p=>p.yardVote===-1));
 game.step(f.now());
 const swapped=game.checkpoint();
 Object.assign(swapped.simulation.sector!.teams!.sides,{'-3':'orange','-2':'blue'});
 assert(!c.checkpoint(owner,swapped));
 assert(c.checkpoint(owner,game.checkpoint()));
 c.chooseYard(owner,{...c.context,vote:0});
 c.selectRole(-3,{...c.context,role:'scout'});
 assert.equal(c.info.players.find(p=>p.id===-3)?.role,'guardian');
 assert.equal(c.info.players[0].yardVote,-1);
 m.control[-3]=15.25;m.boosts[-3]=1;
 m.teams!.scores.blue=15.25;
 game.sim.elapsed=180;game.step(f.now()+20);
 assert(c.checkpoint(owner,game.checkpoint()));
 const result=f.messages.filter(m=>m.type==='commit').at(-1)!.data;
 assert.deepEqual(result.sector[-3],{tenths:153,boosts:1});
 c.chooseYard(owner,{...c.context,format:'solo'});
 c.chooseYard(owner,{...c.context,vote:4});
 c.start(owner);
 const rematch=start(game);
 assert.equal(c.info.round,2);
 assert.equal(rematch.sim.sector?.map,4);
 assert.equal(rematch.sim.sector?.teams,null);
 assert.deepEqual(rematch.sim.sector?.control,{});
 assert(c.checkpoint(owner,rematch.checkpoint()));
});

test('race ballot fixes the route and crew and confirms a winning time only at the finish',()=>{
 const f=fixture(4,true,'race'),c=f.c,owner=c.info.owner,menu=f.activate();
 const start=(previous:HostSimulation)=>{
   for(let i=0;i<3;i++){c.renew(owner,{...c.context,nonce:i});f.advance(1000);}
   assert(c.checkpoint(owner,previous.checkpoint(),true));
   return f.activate();
 };
 f.advance(50);
 assert.equal(c.info.countdown,25);
 c.chooseYard(owner,{...c.context,partner:-4});
 c.selectRole(-3,{...c.context,role:'engineer'});
 for(const id of [-1,-2,-3])c.chooseYard(id,{...c.context,vote:3});
 assert.equal(c.info.countdown,25);
 c.chooseYard(-4,{...c.context,vote:2});
 assert.equal(c.info.countdown,3);
 const game=start(menu),race=game.sim.race!;
 assert.equal(race.map,3);
 assert.equal(race.roles[-3],'engineer');
 assert.deepEqual(race.lanes,{'-1':1,'-2':2,'-3':2,'-4':1});
 assert(c.info.players.every(p=>p.yardVote===-1));
 game.step(f.now());
 const swapped=game.checkpoint();
 Object.assign(swapped.simulation.race!.lanes,{'-4':2,'-2':1});
 assert(!c.checkpoint(owner,swapped));
 assert(c.checkpoint(owner,game.checkpoint()));
 const latest=()=>f.messages.filter(m=>m.type==='commit').at(-1)!.data;
 assert.equal(latest().race,undefined);
 game.sim.elapsed=255;
 const cart=race.carts[1];
 cart.splits=[45,99,150,240];cart.x=RACE.finish-.01;
 for(const [index,stop] of race.stops.entries())stop.openAt=cart.splits[index]-2;
 Object.assign(game.sim.members.get(owner)!.tank,railPoint(1,cart.x-3,race.map));
 game.step(f.now()+20);
 const forged=game.checkpoint();
 forged.simulation.race!.carts[1].splits=[];
 assert(!c.checkpoint(owner,forged));
 assert(c.checkpoint(owner,game.checkpoint()));
 assert.deepEqual(latest().race,{category:19,winners:[-1,-4],time:{ms:255017,splits:[45000,99000,150000,240000]}});
 c.chooseYard(owner,{...c.context,format:'solo'});
 c.chooseYard(owner,{...c.context,vote:4});
 c.start(owner);
 const rematch=start(game);
 assert.equal(rematch.sim.race?.map,4);
 assert.equal(rematch.sim.race?.teams,false);
 assert.equal(new Set(Object.values(rematch.sim.race!.lanes)).size,4);
 assert(rematch.sim.race?.carts.every(cart=>cart.splits.length===0));
 assert(c.checkpoint(owner,rematch.checkpoint()));
});

test('Eclipse only starts early for a ready crew and freezes the ballot for the round',()=>{
 const f=fixture(2,false,'eclipse'),c=f.c,menu=f.activate(),owner=c.info.owner;
 f.advance(1);
 assert.equal(c.info.countdown,60);
 const plan={role:'guardian',arena:6,modules:['turbo'],talents:['anchor'],mods:[1,0,1],ready:true};
 c.selectPlan(-1,{...c.context,plan});
 c.selectPlan(-2,{...c.context,plan,hostEpoch:0});
 f.advance(1);assert.equal(c.info.countdown,60);
 c.selectPlan(-2,{...c.context,plan});
 f.advance(1);assert.equal(c.info.countdown,3);
 for(let i=0;i<3;i++){c.renew(owner,{...c.context,nonce:i});f.advance(1000);}
 assert(c.checkpoint(owner,menu.checkpoint(),true));
 const h=f.activate();
 assert.equal(h.sim.expedition?.arena,6);
 c.selectPlan(-2,{...c.context,plan:{...plan,role:'engineer',talents:[]}});
 assert.equal(c.seats.get(-2)?.role,'guardian');
 h.step(f.now());
 assert(c.checkpoint(owner,h.checkpoint()));
 assert(!f.messages.filter(m=>m.type==='commit').at(-1)?.data.victors);
});

test('winning the campaign unlocks before the fork and later arrivals do not inherit victory',()=>{
 const f=fixture(2),c=f.c,h=f.activate(),owner=c.info.owner;
 c.selectMode(owner,{...c.context,battleMode:'eclipse'});
 assert.equal(c.info.nextMode,null);
 h.sim.start(false);enter(h.sim,67);clearFixture(h.sim);h.step(0);
 assert(c.checkpoint(owner,h.checkpoint()));
 const winners=()=>f.messages.filter(m=>m.type==='commit').at(-1)?.data.victors;
 assert.deepEqual(winners(),[-1,-2]);
 c.join('other','Гость',2);h.syncMembers(c.info.players);h.step(1);
 assert(c.checkpoint(owner,h.checkpoint()));
 assert.deepEqual(winners(),[-1,-2]);
});
