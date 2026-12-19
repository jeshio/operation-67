import { enter } from './helpers/campaign';
import test from 'node:test';
import assert from 'node:assert/strict';
import { multiplayer } from './helpers/multiplayer';
import { emptyInput } from '../src/simulation';

test('moving bosses and friendly shells share fresh time, including batched arrivals and removal',async()=>{
 const f=await multiplayer();try{
  await f.start();const g=f.clients[0],s=f.host().sim;enter(s,5);s.obstacles=[];
  const e=s.createEnemy('drill',{x:0,z:0});e.state='execute';e.bodyAngle=Math.PI/2;s.enemies=[e];
  s.bullets=[{id:999,x:8,z:0,vx:0,vz:24,life:4,owner:'roma',source:-2,damage:25,power:false}];f.snapshot();
  s.elapsed+=.05;e.x=.9;s.bullets[0].z=1.2;f.host().tick++;f.snapshot();g.render(.016);
  assert.equal(g.view.enemies[0].x,.9);assert.equal(g.view.bullets[0].z,1.2);
  s.enemies=[];s.bullets=[];f.host().tick++;f.snapshot();g.render(.016);assert.equal(g.view.enemies.length,0);assert.equal(g.view.bullets.length,0);
 }finally{f.cleanup();}
});
test('own movement and visual shot start immediately, reconciliation never doubles accepted movement',async()=>{
 const f=await multiplayer({lag:120});try{
  await f.start();const g=f.clients[1],s=f.host().sim,m=s.members.get(g.id)!;m.tank.cooldown=0;f.snapshot();const fired=m.fired;
  g.step({...emptyInput(),x:1,firePressed:true});g.render(0,0);const before=g.view.player.x;g.render(0,.5);const middle=g.view.player.x;g.render(0,1);const after=g.view.player.x;
  assert(after>middle&&middle>before);assert(Math.abs(middle-(before+after)/2)<1e-8);assert(g.view.bullets.some(b=>b.source===g.id&&b.id<0),'visual shot appears before network');assert.equal(m.fired,fired);
  f.run(.6);assert.equal(m.fired,fired+1);assert(!g.view.bullets.some(b=>b.id<0),'confirmed/rejected ghosts are removed');
 }finally{f.cleanup();}
});
test('same-session reconnect starts after the last processed sequence',async()=>{
 const f=await multiplayer();try{
  await f.start();f.run(1);const g=f.clients[1];(g as any).sequence=0;(g as any).ack=-1;(g as any).bootstrap=true;f.host().tick++;f.snapshot();
  assert(g.diagnostics().sequence>=f.host().ack[g.id]);f.run(.3,()=>({...emptyInput(),x:1}));assert(g.diagnostics().ack>0);
 }finally{f.cleanup();}
});

test('cancelled entry ignores a late reservation and another attempt starts without duplicate joins',async()=>{
 const {NetworkGame}=await import('../src/network');const original=globalThis.fetch;const pending:((r:Response)=>void)[]=[];
 globalThis.fetch=((url:any)=>String(url).endsWith('/api/join')?new Promise(resolve=>pending.push(resolve)):Promise.resolve(new Response('[]',{status:200}))) as typeof fetch;
 const g=new NetworkGame(null,'cancel',undefined,{endpoint:'http://127.0.0.1:1',webrtc:false});
 try{
  const request={type:'join' as const,mode:'quick' as const,name:'P',skin:0};const first=g.enter(request);void g.enter(request);assert.equal(pending.length,1);g.stop();const next=g.enter(request);assert.equal(pending.length,2);
  pending[0](new Response(JSON.stringify({token:'old',reservation:{}})));await first;assert.equal(g.room,undefined);assert.equal(g.error,'');
  pending[1](new Response(JSON.stringify({code:'BUSY',message:'Все комнаты заняты'}),{status:503}));await next;assert.equal(g.error,'Все комнаты заняты');
 }finally{g.stop();globalThis.fetch=original;}
});

test('host preparation and backup benchmark share one pending Worker; stop disposes a late Worker',async()=>{
 const {NetworkGame}=await import('../src/network');const original=globalThis.fetch;
 globalThis.fetch=(()=>Promise.resolve(new Response('[]',{status:200}))) as typeof fetch;
 let resolvePort:(port:any)=>void=()=>{},calls=0,terminated=0;
 const g=new NetworkGame(null,'worker-race',undefined,{endpoint:'http://127.0.0.1:1',webrtc:false,hostFactory:()=>{calls++;return new Promise(resolve=>resolvePort=resolve);}});
 try{
  const a=(g as any).getHost(),b=(g as any).getHost();assert.equal(calls,1);g.stop();resolvePort({postMessage(){},terminate(){terminated++;},onmessage:null});
  const results=await Promise.allSettled([a,b]);assert(results.every(r=>r.status==='rejected'));assert.equal(terminated,1);
 }finally{g.stop();globalThis.fetch=original;}
});

test('room metadata cannot clear a recovery pause or restart its deadline without a fresh snapshot',async()=>{
 const f=await multiplayer();try{
  await f.start();const g=f.clients.find(g=>g.id!==f.coordinator.info.host)!;g.recovering=true;const at=f.now()-5000;(g as any).recoveryAt=at;
  (g as any).receiveInfo({...g.room,revision:g.room!.revision+1});assert(g.recovering);assert.equal((g as any).recoveryAt,at);
  f.host().tick++;(g as any).authorityUntil=f.now()+1500;(g as any).packet(f.coordinator.info.host,f.host().snapshot());assert(!g.recovering);assert.equal((g as any).recoveryAt,0);
 }finally{f.cleanup();}
});

test('Scout double tap is applied once over the network and a short swap snaps to the landing position',async()=>{
  const f=await multiplayer({lag:45});
  try{
    const guest=f.clients[1];
    f.coordinator.selectRole(guest.id,{...f.coordinator.context,role:'scout'});
    await f.settle(.2);await f.start();
    const s=f.host().sim,m=s.members.get(guest.id)!;
    Object.assign(m.tank,{x:0,z:0});
    const ally=s.members.get(f.clients[0].id)!;
    Object.assign(ally.tank,{x:6,z:0});
    assert.equal(m.tank.role,'scout');
    const tap=()=>{
      let pressed=false;
      f.run(.35,g=>{
        const skill=g===guest&&!pressed;
        if(skill)pressed=true;
        return {...emptyInput(),skill};
      });
    };
    tap();
    const f0=m.tank.kit!.field!;
    assert(f0&&!f0.swap);
    m.tank.x=1.75;f.run(.35);tap();
    assert.equal(m.tank.x,0);assert.equal(f0.x,1.75);assert(f0.swap);
    for(const g of f.clients){
      const seen=g.view.allies!.find(t=>t.id===guest.id)!;
      assert.equal(seen.x,0);assert.equal(seen.kit?.field?.x,1.75);
    }
    tap();assert.equal(m.tank.x,0);
  }finally{f.cleanup();}
});

test('both clients see the Engineer drones in flight before a single rescue on the host',async()=>{
  const f=await multiplayer({lag:45});
  try{
    const [pilot,guest]=f.clients;
    f.coordinator.selectRole(guest.id,{...f.coordinator.context,role:'engineer'});
    await f.settle(.2);await f.start();
    const s=f.host().sim,m=s.members.get(guest.id)!,ally=s.members.get(pilot.id)!;
    s.enemies=[];s.obstacles=[];s.spawnTimer=999;s.remainingToSpawn=1;
    Object.assign(m.tank,{x:0,z:0});
    Object.assign(ally.tank,{x:9,z:0});
    m.charge=67;
    const tap=()=>{
      let pressed=false;
      f.run(.55,g=>{
        const power=g===guest&&!pressed;
        if(power)pressed=true;
        return {...emptyInput(),power};
      });
    };
    tap();assert(m.powerTime>0);
    ally.shield=0;s.damageTank(ally.tank,500);
    tap();assert.equal(ally.tank.hp,0);
    for(const g of f.clients){
      const trip=g.view.allies!.find(t=>t.id===guest.id)!.kit?.airlift;
      assert.equal(trip?.to,pilot.id);assert(!trip?.landed);
    }
    f.run(.7);assert.equal(m.rescues,1);
    for(const g of f.clients){
      assert(g.view.allies!.find(t=>t.id===guest.id)!.kit?.airlift?.landed);
      assert.equal(g.view.allies!.find(t=>t.id===pilot.id)!.hp,35);
    }
  }finally{f.cleanup();}
});

test('a guest can move a mature storm and discharge once without ending Heavenly Thunder on either client',async()=>{
  const f=await multiplayer({lag:45});
  try{
    const guest=f.clients[1];
    f.coordinator.selectRole(guest.id,{...f.coordinator.context,role:'artillery'});
    await f.settle(.2);await f.start();
    const s=f.host().sim,m=s.members.get(guest.id)!;enter(s,5);
    s.obstacles=[];s.spawnTimer=999;s.remainingToSpawn=1;
    Object.assign(m.tank,{x:0,z:0,cooldown:0});m.charge=67;
    const aim={x:0,z:-7};
    s.enemies=[Object.assign(s.createEnemy('drill',aim),{state:'recover' as const,stateTime:7})];
    const tap=(first:boolean)=>{
      let pressed=false;
      f.run(first?1.1:.8,g=>{
        if(g!==guest||pressed)return emptyInput();
        pressed=true;
        return {...emptyInput(),power:true,skill:true,firePressed:first,aim,skillAim:first?{x:8,z:1}:aim};
      });
    };
    tap(true);
    const next=m.tank.kit!.next;
    for(const g of f.clients){
      const t=g.view.allies!.find(t=>t.id===guest.id)!;
      assert.equal(t.kit?.field?.x,8);
      assert.equal(t.kit?.circuit?.rods.length,1);assert(!t.kit?.circuit?.fired);
    }
    tap(false);
    assert.equal(m.tank.kit!.next,next);
    for(const g of f.clients){
      const t=g.view.allies!.find(t=>t.id===guest.id)!;
      assert(t.kit?.field?.drift?.arrived);assert.equal(t.kit.field.z,aim.z);
      assert(t.kit.circuit?.fired);assert(t.netPower!>4);
    }
  }finally{f.cleanup();}
});

test('both clients see the guest hit, overheat and share the rally expiry',async()=>{
  const f=await multiplayer({lag:45});
  try{
    const guest=f.clients[1];
    f.coordinator.selectRole(guest.id,{...f.coordinator.context,role:'assault'});
    await f.settle(.2);await f.start();
    const s=f.host().sim,m=s.members.get(guest.id)!;
    enter(s,5);s.spawnTimer=999;
    const mate=s.members.get(f.clients[0].id)!;
    Object.assign(m.tank,{x:0,z:0,angle:Math.PI/2,bodyAngle:Math.PI/2,cooldown:0});
    m.charge=67;mate.dashCooldown=4;
    const aim={x:10,z:0};
    s.enemies=[Object.assign(s.createEnemy('drill',aim),{state:'recover' as const,stateTime:9})];
    const tap=(shoot:boolean)=>{
      let pressed=false;
      f.run(shoot?1.1:.44,g=>{
        if(g!==guest)return emptyInput();
        const once=!pressed;pressed=true;
        return {...emptyInput(),aim,fire:shoot,power:once,skill:once};
      });
    };
    tap(true);
    assert(m.tank.kit!.field);assert(m.tank.kit!.heat!.hits>=4);
    const next=m.tank.kit!.next;
    tap(false);
    assert.equal(m.tank.x,0);assert.equal(m.tank.kit!.next,next);
    assert(mate.dashCooldown<2.5);
    // Both taps take 1.54 s, plus input and snapshot latency.
    assert(Math.abs(m.powerTime-(5-1.54))<.2);
    for(const g of f.clients){
      const t=g.view.allies!.find(t=>t.id===guest.id)!;
      const ally=g.view.allies!.find(t=>t.id===mate.id)!;
      assert.equal(t.x,0);assert(t.kit?.heat?.spent);
      assert(t.kit.slug&&t.kit.slug.charge>.5&&t.kit.slug.charge<.6);
      assert(t.kit.slug.hits.includes(g.view.enemies[0].id));
      assert.equal(t.kit.overheatUntil,t.kit.slug.at+2);assert(!ally.kit?.overheatUntil);
      assert((g.view.enemies[0]?.plate?.until??0)>g.view.elapsed);
      assert(t.kit.sprintUntil&&t.kit.sprintUntil===ally.kit?.rallyUntil);
      assert(Math.abs(t.netPower!-m.powerTime)<.2);
    }
  }finally{f.cleanup();}
});
