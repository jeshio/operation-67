import { districtSurface } from './district-height';
// Local, static fixtures using the real UI/renderer. Excluded from the production entry.
import type { InstancedMesh } from 'three';
import { MIRRORS, infect, shadeKind, type Shade } from './eclipse';
import {isArena,arenaObstacles} from './arenas';
import { alignToSurface } from './crossing-height';
import { RaceSimulation } from './race-simulation';
import { RACE, railPoint, raceStart } from './race';
import { CHOICE_SECONDS, talentWindow } from './tactics';
import { voting } from './expedition';
import './style.css';import './hangar.css';import './battle-ui.css';
import './phone-hud.css';
import { isRole, rewardRole, fortressDischarge, fortressRadius, powerDuration } from './roles';
import { advanceFortressFronts } from './living-world';
import { repel } from './guardian';
import { GuideView } from './guide-view';
import { abilities } from './skills';
import { CoopSimulation } from './coop';import { GameRenderer } from './render';import { GameUI } from './ui';import { OnlineUI } from './online-ui';import type { NetworkGame } from './network';import { GameStorage } from './storage';import { BattleRecords } from './records';import { GameProfile } from './profile';import { MODULES,type ModuleId } from './modules';import { Controls } from './input';

const storage=new GameStorage(null),records=new BattleRecords(storage),profile=new GameProfile(null),params=new URLSearchParams(location.search);
const racing=params.get('case')==='race';
const app=document.getElementById('app')!,s:CoopSimulation=racing?new RaceSimulation(67):new CoopSimulation(),r=new GameRenderer(document.getElementById('arena')!);
for(const [i,name] of ['Дядя Гоша','Пук пук','Лев','Командир Рома'].entries())s.addMember(-i-1,name,i);
s.start(false);s.player=s.members.get(-1)!.tank;s.localId=-1;s.player.hp=84;s.player.x=0;s.player.z=4;s.allies=[...s.members.values()].map(m=>m.tank);s.wave=3;s.score=2950;s.streak=4;s.charge=37;s.enemies=[];s.portals=[];s.drainEvents();s.breakTime=12;
for(const [i,t] of s.allies.entries()){t.x=i===0?0:i*3-6;t.z=i===0?4:0;}
const game={view:s,id:-1,state:s.state(),room:{code:'0001',public:false,owner:-1,round:1,countdown:null,battleMode:racing?'race':'coop',players:s.state().players.map(p=>({...p,foreground:true}))},connected:true,recovering:false,needsResume:false,status:'',error:'',awayMessage:'',presence:[],connectionNotice:'',continue(){},stop(){},enter(){},leave(){},start(){},nextWatch(){}} as unknown as NetworkGame;
let online:OnlineUI;const noop=()=>{};
const ui=new GameUI(app,storage,{pause:()=>online.toggle(),resume:noop,restart:noop,skip:noop,mute:noop,music:noop,narrator:noop,settings:()=>ui.settings(),repeat:noop,menu:noop},profile,records,records);
online=new OnlineUI(game,app,profile,records,{gesture:noop,settings:()=>ui.settings()});
const mode=params.get('case')??'break',module=(params.get('module')??'turbo') as ModuleId;
// Static UI fixtures set synthetic wave numbers and carry no live campaign state.
if(s.expedition&&!['boss','upgrade','final','capture','phone'].includes(mode))delete s.expedition.operation;
const livePhone=mode==='phone'&&params.has('live')||mode==='skill'||mode==='combo';
const cameraCase=mode==='phone'&&livePhone?params.get('framing'):null;
// Fixed layout and two-stick fixtures use the overhead view. Live battles use the game default.
if(!params.has('live')||params.get('camera')==='classic')r.cameraMode='classic';
const controls=new Controls(r.renderer.domElement,r,()=>livePhone&&!online.controlsBlocked,()=>online.toggle(),()=>r.resize());controls.setTouchMode(params.get('desktop')!=='1');document.body.classList.add('network-mode');document.body.dataset.controls='active';
if(mode==='entry'){s.breakTime=0;s.wave=5;s.portals=[{id:7,x:9,z:5,remaining:.85,kind:'drill'}];}
const district=Number(params.get('arena'));
if(s instanceof RaceSimulation){
  const index=[0,1,2,3].find(i=>i===Number(params.get('stop')))??0;
  const lane=[0,1,2,3].find(i=>i===Number(params.get('lane')))??0;
  const map=([0,1,2,3,4] as const).find(i=>i===Number(params.get('map')))??0;
  s.start(false,undefined,{map});
  s.localId=-1;s.player=s.members.get(-1)!.tank;
  s.allies=[...s.members.values()].map(m=>m.tank);
  const x=params.has('prize')?raceStart(index)+39:RACE.stops[index].x;
  for(const [i,m] of [...s.members.values()].entries()){
    const slot=(lane+i)%4;
    s.race.lanes[m.id]=slot;
    s.race.carts[slot].x=x;
    Object.assign(m.tank,railPoint(slot,x-2.8,map));
    if(i===0&&params.has('far')){
      m.tank.x=x-23;
      m.tank.z=slot===0?-14:16;
      if(!s.walkable(m.tank.x,m.tank.z,.64))throw Error('Blocked race fixture');
    }
  }
  s.updateAll(1/60,new Map());
  if(params.has('clear')&&s.enemies.length)s.killEnemy(s.enemies[0]);
  s.drainEvents();
}else if(isArena(district)){
  s.obstacles=arenaObstacles(district);
  s.expedition!.arena=district;s.expedition!.recent=[district];
  if(mode==='entry'&&params.has('arena')){
    for(const m of s.members.values())if(!s.walkable(m.tank.x,m.tank.z,.7))s.spawn(m,m.tank.hp,{x:0,z:2});
    const p=s.portals[0];
    if(!s.walkable(p.x,p.z,1.3))Object.assign(p,{x:14,z:0});
  }
}
function stageCrew(){
  for(const [i,m] of [...s.members.values()].entries()){
    const [x,z]=[[0,6],[-6,2],[5,5],[1,10]][i];
    if(s.walkable(x,z,.67))Object.assign(m.tank,{x,z});
  }
}
if(mode==='boss'||mode==='upgrade'){
  s.wave=44;s.beginWave();s.spawnTimer=999;s.spawnIndex=1;s.remainingToSpawn--;
  stageCrew();
  const boss=s.createEnemy('squall',{x:0,z:-6});s.enemies=[boss];
  if(params.has('enraged')){s.expedition!.operation!.phase=2;boss.enraged=true;boss.hp=boss.maxHp*.42;}
  for(let i=0;i<48;i++)s.updateAll(1/60,new Map());
  s.drainEvents();
}
const liveVote=mode==='victory'&&params.has('live');
if(mode==='victory'){
  s.wave=67;s.breakTime=0;s.finishWave();
  s.members.get(-2)!.vote=0;s.members.get(-3)!.vote=1;
  game.chooseTactic=slot=>{if(slot!==2)s.members.get(-1)!.vote=slot;};
}
if(mode==='final'){
  s.wave=66;s.beginWave();s.spawnIndex=1;s.remainingToSpawn=0;
  stageCrew();
  const boss=s.createEnemy('citadel',{x:0,z:0});
  boss.hp=boss.maxHp*.29;boss.enraged=true;
  s.expedition!.operation!.phase=3;s.enemies=[boss];
  for(let i=0;i<65;i++)s.updateAll(1/60,new Map());
  s.drainEvents();
  for(const [i,elite] of (['swift','plated','unstable'] as const).entries()){
    const e=s.createEnemy('light',{x:-10+10*i,z:-10});e.elite=elite;s.enemies.push(e);
  }
}
if(mode==='drone'){
  s.breakTime=0;
  for(const m of s.members.values())if(m.id!==-1)m.present=false;
  s.allies=[s.player];s.peak=1;s.assignRole(s.members.get(-1)!,'engineer');
}
if(mode==='tactic'){s.wave=Number(params.get('wave')??1);s.breakTime=CHOICE_SECONDS.tactic;game.chooseTactic=slot=>{if(slot!==2)s.members.get(-1)!.nextTactic=slot;};}
if(mode==='talent'||mode==='roles'||mode==='choices'){
  const roles=['guardian','engineer','scout','assault'] as const;
  const sample=Number(params.get('wave'));
  const recruit=mode==='talent'&&sample===5&&params.has('recruit');
  const lead=params.has('reward')&&rewardRole(sample)==='guardian'?'assault':roles[0];
  for(const [i,m] of [...s.members.values()].entries())s.assignRole(m,recruit?'recruit':i?roles[i]:lead);
  s.wave=mode==='talent'&&[5,15,20,27,30,35,40,50,55,60].includes(sample)?sample:mode==='talent'?5:10;
  if(s.wave>10)for(const m of s.members.values())m.tank.kit!.spec=0;s.breakTime=0;
  if(mode==='talent'||mode==='choices'){
    s.finishWave();
    if(params.has('reward'))game.unlockedRole=rewardRole(s.wave);
    game.chooseTactic=slot=>{
      const me=s.members.get(-1)!;
      if(talentWindow(s.wave,s.breakTime))me.nextTalent=slot;
      else if(slot!==2){
        if(voting(s.wave,s.breakTime))me.vote=slot;else me.nextTactic=slot;
      }
    };
  }else{
    s.player.netPower=5;s.members.get(-1)!.powerTime=s.powerTime=5;s.allies![2].hp=50;
  }
}
const marksman=mode==='sniper'||mode==='watcher';
if(mode==='night'||mode==='shades'||mode==='echoes'||mode==='lost'||mode==='watcher'||marksman&&params.has('night')){
  s.wave=67;s.breakTime=0;
  const roles=['guardian','engineer','scout','assault'] as const;
  for(const [i,m] of [...s.members.values()].entries()){
    s.assignRole(m,roles[i]);m.tank.x=3*i-4.5;m.tank.z=4;m.tank.modules=['loader','repair'];
  }
  s.finishWave();
  for(const m of s.members.values())m.vote=1;
  s.advanceBreak(s.breakTime);
  const run=s.expedition!.eclipse!;
  run.ticks=Math.round(Number(params.get('time')??236)*60);run.supplyAt=900;
  if(mode==='shades'){
    const kinds:Shade[]=['hound','watcher','phantom','hive','maw','mourner','mother','bell','faceless','crimson'];
    for(const [i,type] of kinds.entries()){
      const e=s.createEnemy(shadeKind(type),{x:i<6?i*4-10:(i-6)*6-9,z:i<6?-1:-8});
      infect(s,e,type);s.enemies.push(e);
    }
  }
  if(mode==='echoes'){run.ticks=MIRRORS*60-1;s.updateAll(1/60,new Map());}
  if(mode==='lost'){
    s.phase='over';run.ticks=523*60;run.kills=361;run.bosses=14;run.saves=6;
    records.survival('undefined:1',run,'over');
  }
}
if(mode==='shades'||mode==='roles'){
  const [guard,engineer,scout,attacker]=s.state().players;
  guard.charge=s.charge=guard.powerTime?0:37;engineer.charge=67;scout.charge=46;
  if(params.has('combo')){
    guard.charge=s.charge=0;
    guard.tank.netPower=guard.powerTime=s.powerTime=5;
    attacker.tank.netPower=attacker.powerTime=3;
    guard.tank.hp-=30;guard.repairingUntil=s.elapsed+.5;guard.tank.netRepairing=true;
    if(params.has('ghost'))scout.tank.netPower=scout.powerTime=4;
    engineer.reserve={hp:20,until:s.elapsed+6};
    if(params.has('overlap')){
      delete guard.repairingUntil;guard.tank.netRepairing=false;
      for(const m of [engineer,scout,attacker]){
        s.assignRole(m,'guardian');m.charge=0;m.tank.netPower=m.powerTime=5;
      }
    }
    if(s.enemies.length){
      scout.focusMark={id:s.enemies[3].id,until:s.elapsed+2};
      if(params.has('alert')){
        const boss=s.enemies[7];boss.state='windup';
        s.addHazard(boss,{x:guard.tank.x+1,z:guard.tank.z+2.6},2.1,1,25);
      }
    }
  }
}
// The busy four-player phone scene with loot, a streak, Santa and optional rescue.
const guide=mode==='clutter'||mode==='skill'?new GuideView(app,null,'phone-preview'):null;
if(guide&&mode==='clutter'){
  s.capture=null;s.breakTime=0;s.wave=6;s.elapsed=30;s.score=10250;s.streak=4;
  for(const [i,t] of s.allies.entries()){
    const m=s.members.get(t.id)!;
    s.assignRole(m,(['engineer','assault','guardian','scout'] as const)[i]);
    const [x,z,hp,angle]=[[0,5,88,-2.5],[3.4,9,44,-.38],[-4,-3,130,.4],[8,2,80,-1.7]][i];
    Object.assign(t,{x,z,hp,angle,bodyAngle:angle,skin:[0,1,3,5][i]});m.shield=0;
    m.name=t.displayName=['Гоша','Рома','Лев','Скай'][i];
  }
  s.repairZone={x:0,z:5,until:40,healed:{},pending:{},noticeAt:{}};
  s.enemies=[[-4.5,8],[1,-3],[9,9],[-9,4]].map(([x,z])=>{
    const e=s.createEnemy('light',{x,z});
    e.angle=e.bodyAngle=Math.atan2(-x,5-z);return e;
  });
  s.members.get(-1)!.charge=s.charge=67;
  s.holiday.event={effect:'rapid',from:21,until:33};
  s.pickups=[[-2.35,4.45],[2.25,4.25],[0,7.9],[1.3,12],[-2.6,11.8],[3.5,1.3]]
    .map(([x,z],i)=>({id:9201+i,kind:i===4?'charge':i===5?'rapid':'heal',x,z,life:30}));
  const at={actorId:s.localId,x:0,z:5};
  if(!params.has('new'))guide.handle([{type:'shot',...at},{type:'dash',...at},{type:'power',...at}],s);
  ui.handle([{type:'achievement',callout:'steel',text:'Стальная серия!',...at}],s);
  if(params.has('pickup')){
    const events=[{type:'pickup',pickupKind:'heal',amount:3,...at},{type:'pickup',pickupKind:'charge',amount:15,...at,actorId:-2}] as const;
    ui.handle([...events],s);r.handle([...events],s);
  }
  if(params.has('power')){
    s.charge=0;s.powerTime=5;
    ui.handle([{type:'power',...at}],s);
  }
  if(params.has('help')){
    const fallen=s.members.get(-2)!;
    fallen.tank.hp=0;fallen.rescueProgress=1.2;
    s.rescueSites=[fallen.tank];
  }
}
if(mode==='rescue'){
 const fallen=s.members.get(-2)!;fallen.shield=0;s.breakTime=0;
 Object.assign(fallen.tank,{x:-4,z:4});s.damageTank(fallen.tank,200);fallen.rescueProgress=1.2;
 s.rescueSites=[fallen.tank];
}
if(mode==='opening'){
 s.breakTime=0;s.wave=5;s.enemies=[s.createEnemy('drill',{x:2,z:-4})];
 s.enemies[0].state='recover';s.enemies[0].stateTime=1.6;
}
if(mode==='combo'){
  s.breakTime=0;s.elapsed=30;s.wave=6;s.capture=null;
  const team=[...s.members.values()];
  const size=Number(params.get('size')??3);
  for(const [i,m] of team.entries()){
    s.assignRole(m,(['engineer','assault','guardian','scout'] as const)[i]);
    Object.assign(m.tank,{x:[0,6,-6,1][i],z:[4,3,3,-4][i]});
    if(i>0&&i<size)abilities(s,m,{skill:true,aim:{x:1,z:-5}});
  }
  s.charge=team[0].charge=37;
  s.drainEvents();
}
if(mode==='load'){
  const role=params.get('role');
  s.wave=61;s.breakTime=0;s.obstacles=[];s.elapsed=30;
  s.enemies=Array.from({length:12},(_,i)=>s.createEnemy('drill',{x:i%6*3-7,z:-3-Math.floor(i/6)*3}));
  for(const [i,m] of [...s.members.values()].entries()){
    s.assignRole(m,isRole(role)?role:(['guardian','engineer','scout','artillery'] as const)[i]);
    const t=m.tank,k=t.kit!;
    Object.assign(t,{x:i*3-5,z:2,hp:t.maxHp-5,netPower:5});
    m.powerTime=5;k.spec=1;
    abilities(s,m,{skill:true,aim:{x:0,z:-3}});
    if(t.role==='engineer')k.flight={next:s.elapsed+1.2,kills:0,blocks:0,
      beams:Array.from({length:6},(_,unit)=>({unit,kind:'arc',x:s.enemies[unit].x,z:-3}))};
    if(t.role==='guardian')k.core={energy:145,shot:true,dash:true,waves:1,reflected:1};
    if(t.role==='scout')k.dodge={double:true,spare:true,count:2,streak:2,ready:32,last:29.9};
    if(t.role==='assault'){
      k.heat={hits:24,spent:true};k.rallyUntil=k.sprintUntil=s.elapsed+2.9;
    }
    if(t.role==='artillery'){
      k.circuit={rods:[-6,0,6].map((x,j)=>({x,z:-5+i*2,at:27+j}))};
      k.last-=3.2;k.field!.until-=3.2;
      s.emit('scenery',t,undefined,'event',{weapon:'discharge',actorId:t.id,impacts:k.circuit.rods});
    }
    if(t.role==='artillery'||role==='mixed')s.emit('scenery',t,undefined,'event',{weapon:'lightning',actorId:t.id,blastRadius:4});
  }
  s.bullets=Array.from({length:160},(_,i)=>({id:500+i,x:i%20*.8-8,z:Math.floor(i/20)-4,
    vx:0,vz:10,owner:'enemy',damage:10,power:false,life:2}));
  s.hazards=Array.from({length:36},(_,i)=>({id:700+i,x:i%6*3-7,z:Math.floor(i/6)*2-5,
    source:s.enemies[0].id,kind:'circle',angle:0,radius:1,length:0,delay:.4,life:1,damage:10,hit:false,blockedByCover:false}));
  r.handle(s.drainEvents(),s);
}
if(mode==='evolution'){
  const own=s.members.get(s.localId)!,role=params.get('role');
  for(const m of s.members.values())m.present=m===own;
  s.allies=[own.tank];s.peak=1;s.assignRole(own,isRole(role)?role:'engineer');
  s.wave=61;s.breakTime=0;s.obstacles=[];s.spawnTimer=999;s.remainingToSpawn=1;
  s.enemies=[-3,0,3].map(x=>s.createEnemy('drill',{x,z:-3}));
  own.shield=0;own.charge=s.charge=67;
  s.player.kit!.spec=1;
  if(role==='assault'){
    const precision=params.has('precision'),cool=params.has('cool');
    const hot=params.has('overheat'),impact=params.has('impact'),ally=s.members.get(-2)!;
    s.wave=12;s.capture=null;
    own.name=own.tank.displayName='Рысь';
    ally.present=true;s.assignRole(ally,cool?'engineer':'scout');ally.shield=0;
    ally.name=ally.tank.displayName='Искра';
    Object.assign(ally.tank,{x:7,z:8.7,angle:Math.PI,bodyAngle:2.7});
    s.peak=2;s.allies=[own.tank,ally.tank];
    const aim={x:7.4,z:-2.6};
    const angle=Math.atan2(aim.x+1,aim.z-6.5);
    Object.assign(own.tank,{x:-1,z:6.5,cooldown:0,angle,bodyAngle:angle});
    own.tank.kit!.spec=0;
    s.player={...own.tank};
    s.enemies=[Object.assign(s.createEnemy('drill',aim),{state:'recover' as const,stateTime:6}),
      ...[-2,11].map(x=>s.createEnemy('shooter',{x,z:-7}))];
    const frames=cool?218:precision||hot?219:impact?290:243;
    if(cool){
      Object.assign(ally.tank,{x:3,z:5.5});
      ally.tank.kit!.flight={next:s.elapsed+208/60,beams:[],kills:0,blocks:0};
    }
    for(let i=0;i<frames;i++){
      if(precision&&i===189)ally.focusMark={id:s.enemies[0].id,until:s.elapsed+3};
      if(i===frames-7)s.drainEvents();
      s.updateAll(1/60,new Map([[own.id,{x:0,z:0,aim,skill:i===150||(precision||hot||cool)&&i===190,
        skillAim:aim,power:i===0,fire:i<144}]]));
    }
    s.player=own.tank;s.powerTime=own.powerTime;s.charge=own.charge;
    s.dashCooldown=own.dashCooldown;s.dashTime=own.dashTime;
  }else if(role==='artillery'){
    const focus=params.has('focus')||params.has('strike');
    const move=params.has('shift'),release=params.has('discharge')||params.has('strike');
    s.wave=12;s.capture=null;
    own.name=own.tank.displayName='Гром';
    Object.assign(own.tank,{x:1,z:8,cooldown:0});
    own.tank.kit!.spec=move?1:0;
    s.player={...own.tank};
    const points=[{x:-6,z:3.3},{x:1,z:-1},{x:6,z:4}];
    s.enemies=points.map((p,i)=>Object.assign(s.createEnemy(i===1?'drill':'shooter',
      {x:p.x-1.45,z:p.z-1.65}),{state:'recover' as const,stateTime:6}));
    for(const x of [-9,7])s.enemies.push(s.createEnemy('shooter',{x,z:-4}));
    if(focus)s.enemies=[Object.assign(s.createEnemy('drill',points[1]),{hp:2000,maxHp:2000,state:'recover' as const,stateTime:12})];
    for(let i=0;i<226;i++){
      if(i===215)s.drainEvents();
      const aim=focus?points[1]:points[Math.min(2,Math.floor(i/85))];
      s.updateAll(1/60,new Map([[own.id,{x:0,z:0,aim,skill:!focus&&i===102||move&&i===211,
        skillAim:i===102?points[0]:points[2],power:i===0||release&&i===222,fire:i%85===0}]]));
    }
    s.player=own.tank;s.powerTime=own.powerTime;s.charge=own.charge;
  }else if(role==='engineer'){
    const ally=s.members.get(-2)!,rescue=params.has('rescue'),delivery=params.has('delivery');
    ally.present=true;ally.shield=0;s.assignRole(ally,'guardian');
    s.wave=18;s.capture=null;s.peak=2;s.allies=[own.tank,ally.tank];
    own.name=own.tank.displayName='Искра';ally.name=ally.tank.displayName='Барс';
    own.tank.kit!.mods[15]=1;
    Object.assign(own.tank,{x:-1.7,z:7,hp:34});
    Object.assign(ally.tank,{x:delivery||rescue?5.7:2.5,z:delivery||rescue?-.6:2.3,hp:34});
    s.enemies=[-3,4].map(x=>s.createEnemy('shooter',{x,z:-7}));
    s.player={...own.tank};
    for(let i=0;i<(rescue?84:delivery?78:65);i++){
      if(i===38&&rescue){ally.shield=0;s.damageTank(ally.tank,500);}
      s.updateAll(1/60,new Map([[own.id,{x:0,z:0,aim:{x:2,z:-5},
        skill:(!rescue&&i===0)||delivery&&i===60,skillAim:{x:-.4,z:4},power:!delivery&&i===0||rescue&&i===57,fire:false}]]));
    }
    s.player=own.tank;s.powerTime=own.powerTime;s.charge=own.charge;
    if(rescue)s.rescueSites=[ally.tank];
  }else if(role==='scout'){
    const swap=params.has('swap');
    s.wave=12;s.capture=null;
    // Simulate with the same separate host and member timers as a live room.
    Object.assign(own.tank,{x:-6,z:1});
    s.player={...own.tank};
    s.enemies=[-8,-1,6].map(x=>s.createEnemy('shooter',{x,z:-6}));
    for(let i=0;i<113;i++)s.updateAll(1/60,new Map([[s.localId,{
      x:i>0&&i<48?1:0,z:0,aim:{x:-1,z:-6},skill:i===0||swap&&i===98,power:!swap&&i===50,fire:!swap&&i===107,
    }]]));
    s.player=own.tank;s.powerTime=own.powerTime;s.charge=own.charge;
    if(!swap&&!s.player.kit?.wing)throw Error('Missing active Scout wing');
  }else for(let i=0;i<67;i++)s.updateAll(1/60,new Map([[s.localId,{x:0,z:0,aim:{x:0,z:-3},skill:i===0,power:i===0,fire:false}]]));
  s.player.netPower=own.powerTime=s.powerTime;
  if(role==='guardian'){
    s.player.kit!.core={energy:120,shot:true,dash:true,waves:1,reflected:1};
    s.emit('shield',s.player,undefined,'roma',{weapon:'reflect',impacts:[{x:0,z:-3}]});
  }
  r.handle(s.drainEvents(),s);
}
if(mode==='skill'){
  const own=s.members.get(s.localId)!,role=params.get('role');
  for(const m of s.members.values())m.present=m===own;
  s.allies=[own.tank];s.peak=1;s.assignRole(own,isRole(role)?role:'assault');
  s.wave=2;s.breakTime=0;s.obstacles=[];s.spawnTimer=999;s.remainingToSpawn=1;
  s.capture={name:'Радиовышка',x:-8,z:-4,progress:0,hold:0,duration:5,status:'away'};
  s.enemies=[s.createEnemy('light',{x:5,z:-2})];
  s.player.hp=50;
  if(params.has('charged'))own.charge=s.charge=67;
  if(role==='assault'&&params.has('heat')){
    s.powerTime=own.powerTime=s.player.netPower=4;
    s.player.kit!.heat={hits:24};
  }
  if(role==='artillery'&&params.has('shift')){
    abilities(s,own,{skill:true,aim:{x:-5,z:4}});
    s.elapsed+=.6;
  }
  if(role==='artillery'&&params.has('rod')){
    s.powerTime=own.powerTime=s.player.netPower=4;
    s.player.kit!.circuit={rods:[{x:4,z:-2,at:s.elapsed}]};
    s.elapsed+=.6;
  }
  if(params.has('remote'))s.player.kit!.mods={15:1,30:0,50:0};
  if(params.has('swap')&&role==='scout'){
    abilities(s,own,{skill:true,aim:s.player});
    s.player.x=6;s.elapsed+=1;
  }
  if(params.has('bonus'))s.holiday.event={effect:'tailwind',from:s.elapsed-1,until:s.elapsed+9};
  guide!.handle([{type:'shot',actorId:s.localId,x:0,z:0}],s);
}
if(params.has('build')&&s.player.kit){
  s.wave=6;s.player.kit.bonus=3;s.player.kit.mastery=[1,2,1];
  s.player.tactic='guard';s.player.modules=['repair'];s.expedition!.pressure=2;
}
if(mode==='capture'||mode==='phone'){s.wave=1;s.beginWave();s.breakTime=0;s.enemies=[];s.portals=[];}
if(mode==='phone'){
  const own=s.members.get(s.localId)!;
  for(const m of s.members.values())m.present=m===own;
  s.allies=[s.player];s.assignRole(own,cameraCase==='artillery'?'artillery':'assault');
  Object.assign(s.player,{x:-9,z:8.5,hp:64});
  s.elapsed=30;s.score=650;s.streak=0;own.charge=s.charge=44;
  s.player.kit!.next=s.elapsed+4;
  s.holiday.event={effect:'rapid',from:21,until:39};
  s.pickups=[{id:9201,kind:'heal',x:1,z:4,life:30}];
  s.portals=[{id:7,x:12,z:-5,remaining:.85,kind:'light'}];
  s.enemies=[s.createEnemy('light',{x:-11.5,z:11})];
  if(livePhone){
    if(cameraCase==='boss'){s.wave=4;s.beginWave();}
    // Santa arrives as wave 2 ends, then the skill cooldown expires during the break.
    s.holiday={event:null,nextAt:s.elapsed};
    s.capture=null;s.enemies=[];s.portals=[];s.remainingToSpawn=0;
    if(params.has('target')||params.has('flanks')||cameraCase){
      s.holiday.nextAt+=90;s.pickups=[];
      Object.assign(s.player,{x:0,z:0,angle:Math.PI,bodyAngle:Math.PI});
      if(cameraCase==='wall')Object.assign(s.player,{x:8,z:2.62});
      else s.obstacles=[];
      const positions=cameraCase==='wall'?[[8,-6]]:cameraCase==='surrounded'?[[5,2],[-5,2],[0,-5]]:
        cameraCase==='hud'?[[0,-8],[-3.3,-9],[3.6,-10]]:
        params.has('flanks')?[[7,0],[-1.8,2.8],[-5,-9]]:[[0,-8]];
      own.shield=0;
      s.enemies=positions.map(([x,z])=>{
        const target=s.createEnemy(cameraCase==='boss'?'drill':'shooter',{x,z});
        return Object.assign(target,{hp:cameraCase==='boss'?10:45,state:'recover' as const,stateTime:90,cooldown:90});
      });
      if(cameraCase==='hud'){
        Object.assign(s.enemies[0],{hp:75,maxHp:100});
        for(const enemy of s.enemies.slice(1))enemy.hp=enemy.maxHp;
        const ally=s.members.get(-2)!;
        ally.present=true;
        Object.assign(ally.tank,{x:13,z:8});
        s.allies=[s.player,ally.tank];
        s.pickups=[{id:9201,kind:'heal',x:-13,z:4,life:30},{id:9202,kind:'charge',x:3,z:10,life:30}];
        s.capture={name:'Радиовышка',x:-9,z:8,progress:0,hold:0,duration:5,status:'away'};
      }
    }
  }
}
if(mode==='upgrade') {s.player.modules=[module];ui.handle([{type:'upgrade',module,actorId:-1,x:s.player.x,z:s.player.z}],s);}
if(mode==='gallery'){s.breakTime=0;s.obstacles=[];s.player.z=9;s.pickups=[];Object.keys(MODULES).forEach((id,i)=>s.pickups.push({id:9100+i,kind:'module',module:id as ModuleId,x:(i%4-1.5)*4,z:Math.floor(i/4)*4-7,life:999}));}
if(mode==='detail'){s.breakTime=0;s.obstacles=[];s.player.z=8;s.pickups=[{id:9200,x:0,z:2,kind:'module',module,life:999}];}
if(mode==='break')s.scheduleDelivery('boss',5,0);
if(params.has('stress')){s.player.adrenaline=true;s.scheduleDelivery('boss',5,0);}
// Loop a real attack against a stationary driver. 'at' freezes the host clock for frame comparisons.
let previewShot:((dt:number)=>void)|undefined;
if(mode==='fortress'){
  const driver=s.members.get(s.localId)!;
  for(const m of s.members.values())m.present=m===driver;
  s.assignRole(driver,'guardian');
  const t=driver.tank,duration=powerDuration(t);
  const hitTimes=[duration/4,duration/2,3*duration/4];
  const hitDamage=params.get('core')==='empty'?0:params.get('core')==='half'?25/.9:60;
  s.wave=16;s.breakTime=0;s.capture=null;s.player=t;s.allies=[t];
  Object.assign(t,{x:3,z:3.4,angle:.36,bodyAngle:.36,hp:t.maxHp});
  driver.shield=0;
  const scenery=structuredClone(s.life);
  let age=-.65;
  r.aimAllowed=r.aiming=true;
  previewShot=dt=>{
    const previous=age;
    age=location.hash?Number(location.hash.slice(1))||0:age+dt;
    if(age>duration+2.6)age=-.65;
    s.elapsed=30+age;
    if(age<previous){
      t.hp=t.maxHp;delete t.kit!.core;
      s.obstacles=arenaObstacles(s.expedition!.arena);s.life=structuredClone(scenery);s.pickups=[];
    }
    t.netPower=driver.powerTime=s.powerTime=age<0?0:Math.max(0,duration-age);
    advanceFortressFronts(s,Math.max(0,age-previous));
    if(previous<0&&age>=0)repel(s,t,'deploy');
    // Three sample hits exercise the same armour, charge and discharge as a live match.
    if(driver.powerTime>0){
      for(const at of hitTimes)if(hitDamage&&(previous<at||age<previous)&&age>=at)s.damageTank(t,hitDamage);
    }
    if(previous>=0&&fortressDischarge(duration-previous,driver.powerTime))repel(s,t,'fortress');
    if(s.events.length)r.handle(s.drainEvents(),s);
    driver.charge=s.charge=age<0?67:0;
    t.angle=.36+.85*Math.sin(Math.max(0,Math.min(1,(age-1.5)/(duration-3)))*4*Math.PI);
  };
}
// 1–5 step through a real support cast: inside, approaching, outside, far, aim.
if(mode==='zones'){
  const driver=s.members.get(s.localId)!,source=s.members.get(-3)!;
  const repair=params.get('role')==='engineer';
  s.wave=16;s.elapsed=30;s.breakTime=0;s.capture=null;
  for(const m of s.members.values())m.present=m===driver||m===source;
  s.allies=[driver.tank,source.tank];
  s.assignRole(source,repair?'engineer':'guardian');
  s.assignRole(driver,repair?'guardian':'engineer');
  if(repair){source.tank.kit!.spec=0;source.tank.kit!.mastery[0]=4;}
  driver.tank.kit!.mods[repair?50:15]=repair?0:1;
  const angle=params.has('side') ? -0.94 : params.has('front') ? 0.32 : params.has('impact') ? -2.05 : -1.62;
  Object.assign(source.tank,{x:-4.8,z:4.8,angle,bodyAngle:angle});
  const fortress=!repair&&params.has('fortress');
  if(fortress){
    source.tank.kit!.core={energy:120,shot:true,dash:true,waves:0,reflected:3};
    source.tank.netPower=source.powerTime=5;
  }else abilities(s,source,{skill:true,aim:source.tank});
  const {x,z}=source.tank;
  const radius=fortress?fortressRadius(source.tank):source.tank.kit!.field!.r;
  if(repair)source.tank.x-=2.8;
  s.elapsed+=.85;s.drainEvents();
  if(params.has('impact')&&source.tank.kit?.field?.wall){
    s.launchArtillery(42,{x:x+5*Math.sin(angle),z:z+5*Math.cos(angle),y:1},source.tank,
      {style:'shell',radius:1.8,duration:1.2,damage:28});
    s.drainEvents();
    for(let i=0;i<72&&s.hazards.length;i++)s.updateHazards(1/60);
    r.handle(s.drainEvents(),s);
  }
  let step=1,advance=0;
  window.addEventListener('keydown',e=>{
    if(!/^[1-5]$/.test(e.key))return;
    step=Number(e.key);advance=step===3 ? 0.34 : 0;
  });
  previewShot=dt=>{
    const d=!repair&&step===1?2.7:radius+[0,-2.67,-1.88,1.15,4.6,-2.67][step];
    Object.assign(s.player,{x:x+d,z:z+(!repair&&step===1?-2.04:0),angle:-1.62,bodyAngle:-1.62});
    const tick=Math.min(advance,dt);
    s.elapsed+=tick;advance-=tick;
    r.aimAllowed=true;
    r.skillPreview=step===5?{x:s.player.x+5.2,z:s.player.z-1.75}:undefined;
  };
}
if(marksman){
  const watcher=mode==='watcher';
  s.breakTime=0;
  if(!s.expedition?.eclipse)s.wave=6;
  for(const m of s.members.values())if(m.id!==s.localId)m.present=false;
  s.allies=[s.player];s.members.get(s.localId)!.shield=0;
  Object.assign(s.player,{x:4,z:3.6,angle:-1.93,bodyAngle:-1.93});
  const e=s.createEnemy('sniper',watcher?{x:-7,z:-.5}:{x:-12,z:-2.4});
  e.angle=e.bodyAngle=Math.atan2(s.player.x-e.x,s.player.z-e.z);
  if(watcher)infect(s,e,'watcher');
  s.enemies=[e];
  const restart=()=>{
    s.player.hp=s.player.maxHp;s.bullets=[];s.hazards=[];e.state='move';e.cooldown=0;
    s.drainEvents();
    if(watcher)s.shoot(e,'enemy',20,false,e.kind);
    else s.updateEnemy(e,0);
  };
  let age=0;
  const advance=(dt:number)=>{
    if(age>=2.1){age=0;restart();}
    age+=dt;s.elapsed+=dt;
    if(!watcher)s.updateEnemy(e,dt);
    s.updateHazards(dt);s.updateBullets(dt);
    r.handle(s.drainEvents(),s);
  };
  restart();
  if(params.has('at')){
    const frames=Math.min(120,Math.max(0,Math.round(Number(params.get('at'))*60)));
    for(let i=0;i<frames;i++)advance(1/60);
  }else previewShot=advance;
}
const nav=document.createElement('details');nav.style.cssText='position:fixed;z-index:60;bottom:0;left:0;background:#123849;color:white;font:10px Arial';nav.innerHTML='<summary>QA</summary>'+['choices','talent','sniper','watcher','break','tactic','victory','final','drone','night','shades','echoes','lost','rescue','opening','boss','upgrade','capture','gallery','detail'].map(c=>`<a style="color:white;padding:5px" href="?case=${c}">${c}</a>`).join('')+Object.keys(MODULES).map(id=>`<a style="color:white;padding:5px" href="?case=detail&module=${id}">${id}</a>`).join('')+'<button id="qa-menu">Меню отряда</button><pre id="layout-report"></pre>';app.append(nav);document.getElementById('qa-menu')!.onclick=()=>online.toggle();
window.addEventListener('resize',()=>r.resize());let last=performance.now(),previewAge=0;
const rotation=mode==='evolution'&&params.has('turn')?{frames:0,lag:0,error:0}:undefined;
const guidance=mode==='skill'?r.scene.getObjectByName('skill-guidance'):undefined;
function sampleTurn(){
  const chassis=r.scene.getObjectByName('tank-chassis-'+s.localId)!;
  const parts=r.scene.getObjectByName(s.player.role==='assault'?'assault-vanes':'scout-projectors') as InstancedMesh;
  if(!rotation||!parts.visible||!parts.count)throw Error('Missing powered chassis');
  // Compare the actual line between the two mounts with the rendered axle.
  const m=parts.instanceMatrix.array;
  let a=0,b=parts.count/2*16;
  if(s.player.role==='assault'){
    // Both fixed bases are 0.37 m high. The gun and vents share this batch.
    const bases=[];
    for(let i=0;i<parts.count*16;i+=16)if(Math.abs(m[i+5]-.37)<1e-6&&Math.abs(Math.hypot(m[i+8],m[i+10])-1.22)<1e-6)bases.push(i);
    if(bases.length!==2)throw Error('Missing reactor bases');
    [a,b]=bases;
  }
  const yaw=Math.atan2(m[a+14]-m[b+14],m[b+12]-m[a+12]);
  const gap=(a:number)=>Math.abs(Math.atan2(Math.sin(a-chassis.rotation.y),Math.cos(a-chassis.rotation.y)));
  rotation.error=Math.max(rotation.error,gap(yaw));
  rotation.lag=Math.max(rotation.lag,gap(s.player.bodyAngle));
  rotation.frames++;
}
function frame(now:number){const dt=Math.max(0,Math.min(.05,(now-last)/1000));last=now;previewShot?.(dt);
 const turning=rotation&&rotation.frames<60;
 if(turning){
   const own=s.members.get(s.localId)!,i=rotation.frames;
   const heading=[0,Math.PI/2,-Math.PI/2,Math.PI,-.7,2.9][Math.floor(i/10)];
   const aim={x:own.tank.x+8*Math.sin(i*.26),z:own.tank.z+8*Math.cos(i*.26)};
   s.player={...own.tank};
   s.updateAll(1/60,new Map([[own.id,{x:Math.sin(heading),z:Math.cos(heading),aim,fire:false,power:false}]]));
   s.player=own.tank;s.powerTime=s.player.netPower=own.powerTime;
   r.handle(s.drainEvents(),s);
 }
 const input=livePhone?controls.read(s.player,{sim:s,dt,settings:storage.touchAim}):undefined;
 const bearing=input&&Math.atan2(input.aim.x-s.player.x,input.aim.z-s.player.z);
 if(input){
   r.aimAllowed=true;r.setAim(s.player,input);r.aiming=controls.aiming||!!input.firePressed;
   if(mode==='phone'&&params.has('flanks')&&r.cameraMode==='chase'){
     params.delete('flanks');
     s.shoot(s.enemies[0],'enemy',10,false,'shooter',-Math.PI/2);
   }
   if(mode==='combo'){
     if(input.skill)abilities(s,s.members.get(s.localId)!,input);
     if(!params.has('freeze'))s.elapsed+=dt;
   }else if(mode!=='skill'||input.skill||input.dash||input.power||s.player.kit?.field&&!params.has('freeze'))s.updateAll(dt,new Map([[s.localId,input]]));
   if(mode==='skill'&&(s.player.role==='engineer'||s.player.role==='artillery')&&input.power)s.members.get(s.localId)!.powerTime=s.powerTime;
   if(mode==='skill'&&(input.skill||input.power)&&params.has('freeze')){
     for(let i=0;i<(input.power?30:s.player.role==='artillery'&&params.has('shift')?31:s.player.role==='engineer'&&params.has('dispatch')?25:12);i++){
       s.updateAll(1/60,new Map());
       if(s.player.role==='engineer')s.members.get(s.localId)!.powerTime=s.powerTime;
     }
   }
   if(mode==='skill'&&(s.player.role==='guardian'||s.player.role==='engineer'||s.player.role==='artillery')){
     s.player.netPower=s.members.get(s.localId)!.powerTime=s.powerTime;
   }
   const events=s.drainEvents();
   if(mode==='phone')r.handle(events.map(e=>e.target===s.localId?{...e,target:0}:e),s);
   guide?.handle(events,s);
 }
 if((mode==='choices'||liveVote)&&s.breakTime>0){
   if(s.expedition?.fork&&voting(s.wave,s.breakTime)){
     s.members.get(-2)!.vote=0;s.members.get(-3)!.vote=1;s.members.get(-4)!.vote=0;
   }
   s.advanceBreak(dt);
 }
 if(params.has('gift')&&s.expedition?.won)records.awardEclipse(game.room!.matchId+':'+game.room!.round,s.phase);
 game.state=s.state();
 const renderStep=rotation?(turning?1/60:0):mode==='evolution'||mode==='load'||mode==='zones'&&params.has('impact')?Math.min(.095-previewAge,dt):dt;
 previewAge+=renderStep;r.render(s,renderStep,1,game.state.players);ui.update(s,mode==='upgrade'||guide?0:dt,r);online.update([],r);
 if(turning)sampleTurn();
 guide?.update(s,dt,r,!ui.noticeBusy&&!online.controlsBlocked);ui.arrange(s,r);
 const kit=s.player.kit;
 const cameraYaw=livePhone?Math.atan2(-r.camera.matrixWorld.elements[8],-r.camera.matrixWorld.elements[10]):undefined;
 const hull=livePhone?{x:s.player.x,z:s.player.z,angle:s.player.bodyAngle}:undefined;
 const turret=livePhone?r.scene.getObjectByName('tank-turret-'+s.localId)?.rotation.y:undefined;
 const chassis=livePhone?r.scene.getObjectByName('tank-chassis-'+s.localId):undefined;
 const at=chassis?.parent?.position;
 const grade=chassis&&at?alignToSurface(chassis.rotation.clone(),at.x,at.z,chassis.rotation.y,districtSurface(s.expedition?.arena,s.districtField)):undefined;
 const drive=chassis&&r.drive?{speed:r.drive.speed,pitch:chassis.rotation.x,roll:chassis.rotation.z,
   gradePitch:grade?.x,gradeRoll:grade?.z,height:at?.y,
   heave:r.drive.heave,snow:(r.scene.getObjectByName('tread-snow') as {count?:number}|undefined)?.count??0,
   wave:!!r.scene.getObjectByName('dash-wave')?.visible}:undefined;
 const lens=livePhone&&'fov' in r.camera?{fov:r.camera.fov,pitch:Math.asin(r.camera.matrixWorld.elements[9])*180/Math.PI,
   elevation:r.camera.userData.elevation,
   distance:Math.hypot(r.camera.position.x-s.player.x,r.camera.position.y-.75-r.camera.userData.elevation,r.camera.position.z-s.player.z)}:undefined;
 document.getElementById('layout-report')!.textContent=JSON.stringify({input,bearing,cameraYaw,hull,turret,lens,drive,rotation,free:r.layout.free,player:r.screen(s.player),stats:r.stats(),preview:r.skillPreview,cursor:r.skillPreview&&r.screen(r.skillPreview),
   cooldown:cameraCase?s.player.cooldown:undefined,targetHp:cameraCase==='hud'?s.enemies[0]?.hp:undefined,
   targetPoint:cameraCase==='hud'&&s.enemies[0]?r.screen(s.enemies[0]):undefined,
   guidance:guidance?.visible,field:kit?.field,circuit:kit?.circuit,delivery:kit?.delivery,airlift:kit?.airlift,reserve:s.members.get(s.localId)?.reserve,
   slug:kit?.slug,plate:s.enemies.find(e=>e.plate)?.plate,overheat:kit?.overheatUntil,cooled:kit?.cooledAt,heat:kit?.heat,sprint:kit?.sprintUntil,rally:s.members.get(-2)?.tank.kit?.rallyUntil,dash:s.dashCooldown});requestAnimationFrame(frame);}
requestAnimationFrame(frame);
