import test from 'node:test';
import assert from 'node:assert/strict';
import { Sprite } from 'three';
import { Simulation, type Pickup } from '../src/simulation.ts';
import { PhoneHudClock, SquadHudSchedule, nearbyModule, phoneStatus, pickupCaption, rescueName } from '../src/phone-hud.ts';
import { makePickup, updatePickup } from '../src/pickup-view.ts';
import { calculateLayout, placeNames } from '../src/view.ts';
import { EdgeMarkers, setLabel, setText } from '../src/hud-dom.ts';

const idle={boss:false,warning:false,upgrade:false,lastStand:false,hint:''};

test('squad DOM passes stagger at 15 and 20 Hz and carry the full elapsed time',()=>{
  const layout=calculateLayout(360,800,true);
  for(const fps of [24,30,40,60,90,120]){
    const sim=new Simulation(),schedule=new SquadHudSchedule();
    sim.start(false);sim.network=true;
    schedule.advance(sim,0,[],layout);
    let elapsed=0,hud=0,names=0,both=0;
    for(let i=0;i<fps*2;i++){
      const pass=schedule.advance(sim,1/fps,[],layout);
      if(pass.hud){elapsed+=pass.elapsed;hud++;}
      if(pass.online)names++;
      if(pass.hud&&pass.online)both++;
    }
    assert.equal(hud,30);
    assert(Math.abs(elapsed-2)<1e-6);
    assert(names===39||names===40);
    if(fps>=60)assert.equal(both,0);
  }
});

test('squad HUD alternates work below 20 FPS but flushes damage on the same frame',()=>{
  const sim=new Simulation(),schedule=new SquadHudSchedule(),layout=calculateLayout(360,800,true);
  sim.start(false);sim.network=true;
  schedule.advance(sim,0,[],layout);
  for(let i=0;i<6;i++){
    const pass=schedule.advance(sim,.08,[],layout);
    assert.equal(pass.hud,i%2===1);
    assert.equal(pass.online,!pass.hud);
    if(pass.hud)assert.equal(pass.elapsed,.16);
  }
  sim.player.hp--;
  const hit=schedule.advance(sim,.08,[],layout);
  assert(hit.hud&&hit.online);
});

test('squad HUD flushes actions, teammate damage, feed events, layout and menu changes immediately',()=>{
  const sim=new Simulation(),schedule=new SquadHudSchedule();
  sim.start(false);sim.network=true;
  sim.allies=[sim.player,{...sim.player,id:-2}];
  let layout=calculateLayout(360,800,true);
  const tick=()=>schedule.advance(sim,.002,[],layout);
  assert(tick().online);
  assert(!tick().hud);
  sim.allies[1].hp--;assert(tick().online);
  sim.player.hp--;assert(tick().hud);
  assert(schedule.advance(sim,.002,[{type:'upgrade',x:0,z:0}],layout).online);
  assert(schedule.advance(sim,.002,[],layout,true).hud);
  layout=calculateLayout(800,360,true);
  assert(tick().hud);
  assert(!tick().hud);
  const menu=schedule.advance(sim,.002,[]);
  assert(menu.hud&&menu.online&&menu.elapsed===.004);
  assert(tick().online);
  sim.phase='over';assert(tick().hud&&tick().online);
});

test('phone readouts keep a 15 Hz cadence across frame rates and never miss state changes',()=>{
  for(const fps of [24,30,45,60,90,120]){
    const sim=new Simulation(),clock=new PhoneHudClock();
    sim.start(false);
    assert.ok(clock.due(sim,1/fps));
    let updates=0;
    for(let i=0;i<fps*2;i++)if(clock.due(sim,1/fps))updates++;
    assert.equal(updates,30);
    assert.equal(clock.due(sim,.001),false);
    sim.player.hp--;assert.ok(clock.due(sim,.001));
    sim.charge++;assert.ok(clock.due(sim,.001));
    sim.dashCooldown=4;assert.ok(clock.due(sim,.001));
    sim.dashCooldown=3.9;assert.equal(clock.due(sim,.001),false);
    sim.dashCooldown=0;assert.ok(clock.due(sim,.001));
    sim.capture={x:0,z:0,name:'A',progress:0,hold:0,duration:5,status:'away'};
    assert.ok(clock.due(sim,.001));
    sim.capture.status='contested';assert.ok(clock.due(sim,.001));
    sim.wave++;assert.ok(clock.due(sim,.001));
    clock.reset();assert.ok(clock.due(sim,.001));
  }
});

test('moving edge arrows stay visible until their threat disappears, then can be reused',()=>{
  const arrows=new EdgeMarkers();
  const writes:boolean[]=[];
  const element=()=>({
    style:{},
    get hidden(){return this.off;},
    set hidden(value:boolean){this.off=value;writes.push(value);},
    off:true,
  }) as unknown as HTMLElement;
  const enemy=element(),missile=element();
  arrows.place(enemy,{x:7,y:15});arrows.finish();
  arrows.place(enemy,{x:8,y:11});arrows.place(missile,{x:40,y:5});arrows.finish();
  assert.deepEqual(writes,[false,false]);
  assert.deepEqual(enemy.style,{left:'8px',top:'11px'});
  arrows.place(missile,{x:41,y:4});arrows.finish();
  assert(enemy.hidden&&!missile.hidden);
  arrows.finish();arrows.finish();
  assert(missile.hidden);
  arrows.place(enemy,{x:12,y:6});arrows.finish();
  assert.deepEqual(writes,[false,false,true,true,false]);
});

test('unchanged marker text and accessible touch labels leave the DOM untouched',()=>{
  let text='',label='',writes=0;
  const el={
    get textContent(){return text;},
    set textContent(value:string){writes++;text=value;},
    getAttribute:()=>label,
    setAttribute(name:string,value:string){assert.equal(name,'aria-label');writes++;label=value;},
  } as unknown as HTMLElement;
  for(let i=0;i<60;i++){setText(el,'2');setLabel(el,'Рывок');}
  assert.equal(writes,2);
  setText(el,'');setLabel(el,'Рывок недоступен');
  assert.equal(writes,4);
  assert.equal(text,'');assert.equal(label,'Рывок недоступен');
});

test('phone co-op prioritizes danger, nearest rescue, objective and then lower priority notices',()=>{
  const s=new Simulation();
  s.start(false);s.breakTime=0;
  s.capture={x:5,z:5,name:'Точка',progress:0,hold:0,duration:5,status:'away'};
  s.rescueSites=[8,2].map((d,i)=>({...s.player,hp:0,id:i+1,x:s.player.x+d,displayName:['Лев','Рома'][i]}));
  const pending={...idle,boss:true,upgrade:true,hint:'Попутный ветер'};
  assert.equal(phoneStatus(s,{...pending,warning:true}),'boss-bars');
  assert.equal(phoneStatus(s,pending),'crew-rescue');
  assert.equal(rescueName(s),'Рома');
  s.player.hp=0;
  assert.equal(phoneStatus(s,pending),'objective');
  s.rescueSites=[];s.player.hp=70;s.capture.status='complete';
  assert.equal(phoneStatus(s,pending),'upgrade-notice');
  assert.equal(phoneStatus(s,{...pending,upgrade:false}),'boss-bars');
  s.breakTime=8;
  assert.equal(phoneStatus(s,idle),'break-note');
  s.breakTime=0;
  s.deliveries=[{id:1,x:0,z:0,source:'boss',count:3,startAt:0,landed:false}];
  assert.equal(phoneStatus(s,idle),'support-status');
  s.deliveries[0].landed=true;
  assert.equal(phoneStatus(s,idle),null);
});

test('only the nearest landed module is described, with the actual eligibility reason',()=>{
  const s=new Simulation();s.start(false);
  const {x,z,id}=s.player;
  s.lootBatch={id:1,eligible:[id],claimed:[]};
  const item:Pickup={id:1,x:x+2,z,kind:'module',module:'armor',life:10,batchId:1};
  s.pickups=[{...item,id:2,x:x+3,module:'tracks'},item];
  assert.equal(nearbyModule(s),'Бронекомплект');
  s.player.modules=['armor'];
  assert.equal(nearbyModule(s),'Бронекомплект · Уже установлен');
  item.flight={from:{x,z},remaining:.3,delay:0};
  assert.equal(nearbyModule(s),'Усиленная ходовая');
  s.player.x=x-8;
  assert.equal(nearbyModule(s),'');
});

test('phone crates need no text sprites or leaders, while desktop labels remain available',()=>{
  for(const kind of ['heal','rapid','charge'] as const){
    const p={kind,id:1,x:3,z:4,life:5};
    const phone=makePickup(p);
    updatePickup(phone,p,1,.04,true,false);
    assert.ok(phone.getObjectByName('pickup-body')?.visible);
    assert.equal(phone.getObjectByName('pickup-label'),undefined);
    assert.equal(phone.getObjectByName('pickup-leader'),undefined);
    const desktop=makePickup(p,()=>new Sprite());
    assert.ok(desktop.getObjectByName('pickup-label'));
    assert.ok(desktop.getObjectByName('pickup-leader'));
  }
});

test('landscape loot keeps a fixed footprint relative to the tank through rotation and zoom',()=>{
  for(const kind of ['heal','rapid','charge','module'] as const){
    const p:Pickup={kind,id:1,x:3,z:4,life:5,...(kind==='module'&&{module:'armor' as const})};
    const root=makePickup(p);
    const body=root.getObjectByName('pickup-body')!,shadow=root.getObjectByName('pickup-shadow')!;
    const size=kind==='module'?1.15:.8;
    for(const units of [21/390,21/320,41/390]){
      for(let step=0;step<=16;step++){
        updatePickup(root,p,step/2,units,true,false,0,true);
        assert.equal(body.scale.x,size);
        assert.equal(shadow.scale.x,size);
        if(kind!=='module'){
          const angle=body.rotation.y;
          const width=1.5*size*(Math.abs(Math.sin(angle))+Math.abs(Math.cos(angle)));
          assert.ok(width<1.7);
        }
      }
    }
    updatePickup(root,p,0,24/360,true,true);
    assert.ok(body.scale.x*1.4/(24/360)>=(kind==='module'?36:28)-1e-8);
    updatePickup(root,p,0,41/720,false,true);
    assert.equal(body.scale.x,1);
  }
});

test('brief collection feedback uses the actual credited amount',()=>{
  const event={type:'pickup',x:0,z:0} as const;
  assert.equal(pickupCaption({...event,pickupKind:'heal',amount:3}),'+3 брони');
  assert.equal(pickupCaption({...event,pickupKind:'charge',amount:2}),'+2 заряда');
  assert.equal(pickupCaption({...event,pickupKind:'charge',amount:0}),'');
  assert.equal(pickupCaption({...event,pickupKind:'rapid',amount:6}),'Огонь ×2');
  assert.equal(pickupCaption({...event,actorId:-2,pickupKind:'heal',amount:20},-1),'');
  assert.equal(pickupCaption({...event,type:'zoneRepair',actorId:-1,amount:2.5},-1),'+2.5 брони');
  assert.equal(pickupCaption({...event,type:'rescue',actorId:-2,target:0},-1),'Снова в бою!');
  assert.equal(pickupCaption({...event,type:'rescue',actorId:-1,target:-2},-1),'');
});

test('the fortress periscope gets extra space under compact and desktop names',()=>{
  const tag={id:1,x:150,y:180,width:55,height:18,self:true};
  const free={left:0,right:300,top:0,bottom:280};
  for(const compact of [true,false]){
    const normal=placeNames([tag],free,compact)[0];
    const raised=placeNames([{...tag,rise:28}],free,compact)[0];
    assert.equal(raised.y,normal.y-28);
  }
});

test('the mobile self pointer stays centered above the player when allies surround them',()=>{
  const tags=[180,146,210].map((y,id)=>({id,x:270,y,width:18,height:14,status:true,self:id===0}));
  const marks=placeNames(tags,{left:0,right:540,top:80,bottom:299},true);
  const self=marks.find(tag=>tag.id===0)!;
  assert.equal(self.x+self.width/2,270);
  assert.ok(self.y+self.height<180);
});
