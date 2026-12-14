// Local, static fixtures using the real UI/renderer. Excluded from the production entry.
import { MIRRORS, infect, shadeKind, type Shade } from './eclipse';
import {isArena,arenaObstacles} from './arenas';
import { RaceSimulation } from './race-simulation';
import { RACE, railPoint, raceStart } from './race';
import { CHOICE_SECONDS, talentWindow } from './tactics';
import { voting } from './expedition';
import './style.css';import './hangar.css';import './battle-ui.css';
import './phone-hud.css';
import { isRole } from './roles';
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
const livePhone=mode==='phone'&&params.has('live')||mode==='skill'||mode==='combo';
const controls=new Controls(r.renderer.domElement,r,()=>livePhone&&!online.controlsBlocked,()=>online.toggle(),()=>r.resize());controls.setTouchMode(params.get('desktop')!=='1');document.body.classList.add('network-mode');document.body.dataset.controls='active';
if(mode==='boss'||mode==='upgrade'){s.breakTime=0;s.wave=45;s.enemies=['factory','factory','barrier','barrier'].map((kind,i)=>s.createEnemy(kind as 'factory'|'barrier',{x:-8+i*5,z:-8}));}
if(mode==='entry'){s.breakTime=0;s.wave=5;s.portals=[{id:7,x:9,z:5,remaining:.85,kind:'drill'}];}
if(params.has('enraged'))for(const enemy of s.enemies)if(enemy.kind==='factory'){enemy.enraged=true;enemy.hp=enemy.maxHp*.42;}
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
const liveVote=mode==='victory'&&params.has('live');
if(mode==='victory'){
  s.wave=67;s.breakTime=0;s.finishWave();
  s.members.get(-2)!.vote=0;s.members.get(-3)!.vote=1;
  game.chooseTactic=slot=>{if(slot!==2)s.members.get(-1)!.vote=slot;};
}
if(mode==='final'){
  s.wave=67;s.breakTime=0;
  const boss=s.createEnemy('citadel',{x:0,z:-5});
  boss.hp=boss.maxHp*.29;boss.cooldown=0;
  s.enemies=[boss];s.updateEnemy(boss,.05);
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
  for(const [i,m] of [...s.members.values()].entries())s.assignRole(m,roles[i]);
  const sample=Number(params.get('wave'));
  s.wave=mode==='talent'&&[5,15,20,30,50,60].includes(sample)?sample:mode==='talent'?5:10;
  if(s.wave>10)for(const m of s.members.values())m.tank.kit!.spec=0;s.breakTime=0;
  if(mode==='talent'||mode==='choices'){
    s.finishWave();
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
if(mode==='skill'){
  const own=s.members.get(s.localId)!,role=params.get('role');
  for(const m of s.members.values())m.present=m===own;
  s.allies=[own.tank];s.peak=1;s.assignRole(own,isRole(role)?role:'assault');
  s.wave=2;s.breakTime=0;s.obstacles=[];s.spawnTimer=999;s.remainingToSpawn=1;
  s.capture={name:'Радиовышка',x:-8,z:-4,progress:0,hold:0,duration:5,status:'away'};
  s.enemies=[s.createEnemy('light',{x:5,z:-2})];
  s.player.hp=50;
  if(params.has('charged'))own.charge=s.charge=67;
  if(params.has('remote'))s.player.kit!.mods={15:1,30:0,50:0};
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
  s.allies=[s.player];s.assignRole(own,'assault');
  Object.assign(s.player,{x:-9,z:8.5,hp:64});
  s.elapsed=30;s.score=650;s.streak=0;own.charge=s.charge=44;
  s.player.kit!.next=s.elapsed+4;
  s.holiday.event={effect:'rapid',from:21,until:39};
  s.pickups=[{id:9201,kind:'heal',x:1,z:4,life:30}];
  s.portals=[{id:7,x:12,z:-5,remaining:.85,kind:'light'}];
  s.enemies=[s.createEnemy('light',{x:-11.5,z:11})];
  if(livePhone){
    // Santa arrives as wave 2 ends, then the skill cooldown expires during the break.
    s.holiday={event:null,nextAt:s.elapsed};
    s.capture=null;s.enemies=[];s.portals=[];s.remainingToSpawn=0;
  }
}
if(mode==='upgrade') {s.player.modules=[module];ui.handle([{type:'upgrade',module,actorId:-1,x:s.player.x,z:s.player.z}],s);}
if(mode==='gallery'){s.breakTime=0;s.obstacles=[];s.player.z=9;s.pickups=[];Object.keys(MODULES).forEach((id,i)=>s.pickups.push({id:9100+i,kind:'module',module:id as ModuleId,x:(i%4-1.5)*4,z:Math.floor(i/4)*4-7,life:999}));}
if(mode==='detail'){s.breakTime=0;s.obstacles=[];s.player.z=8;s.pickups=[{id:9200,x:0,z:2,kind:'module',module,life:999}];}
if(mode==='break')s.scheduleDelivery('boss',5,0);
if(params.has('stress')){s.player.adrenaline=true;s.scheduleDelivery('boss',5,0);}
// Loop a real attack against a stationary driver. 'at' freezes the host clock for frame comparisons.
let previewShot:((dt:number)=>void)|undefined;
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
window.addEventListener('resize',()=>r.resize());let last=performance.now();
function frame(now:number){const dt=Math.min(.05,(now-last)/1000);last=now;previewShot?.(dt);
 const input=livePhone?controls.read(s.player):undefined;
 if(input){
   r.aimAllowed=true;r.skillAim=input.aim;
   if(mode==='combo'){
     if(input.skill)abilities(s,s.members.get(s.localId)!,input);
     if(!params.has('freeze'))s.elapsed+=dt;
   }else if(mode!=='skill'||input.skill||input.dash||input.power||s.player.kit?.field&&!params.has('freeze'))s.updateAll(dt,new Map([[s.localId,input]]));
   if(mode==='skill'&&input.skill&&params.has('freeze')){
     for(let i=0;i<12;i++)s.updateAll(1/60,new Map());
   }
   guide?.handle(s.drainEvents(),s);
 }
 if((mode==='choices'||liveVote)&&s.breakTime>0){
   if(s.expedition?.fork&&voting(s.wave,s.breakTime)){
     s.members.get(-2)!.vote=0;s.members.get(-3)!.vote=1;s.members.get(-4)!.vote=0;
   }
   s.advanceBreak(dt);
 }
 if(params.has('gift')&&s.expedition?.won)records.awardEclipse(game.room!.matchId+':'+game.room!.round,s.phase);
 game.state=s.state();r.render(s,dt,1,game.state.players);ui.update(s,mode==='upgrade'||guide?0:dt,r);online.update([],r);
 guide?.update(s,dt,r,!ui.noticeBusy&&!online.controlsBlocked);ui.arrange(s,r);
 document.getElementById('layout-report')!.textContent=JSON.stringify({input,free:r.layout.free,player:r.screen(s.player),stats:r.stats(),preview:r.skillPreview,cursor:r.skillPreview&&r.screen(r.skillPreview),field:s.player.kit?.field});requestAnimationFrame(frame);}
requestAnimationFrame(frame);
