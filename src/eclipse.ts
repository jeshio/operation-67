import { CONFIG as C, ENEMY_META, type EnemyKind } from './config';
import type { CoopSimulation } from './coop';
import type { Enemy, Hazard, Point, Tank } from './simulation';
import { advanceKnockback } from './knockback';
import { equipEcho, updateEcho } from './echoes';
import { NET } from './net/config';

export const INTRO=12, PULSE=67, MIRRORS=367, COUNTDOWN=7;
export const SOUND_WAVE={radius:1.4,delay:1.4,speed:9,halfWidth:.52,bell:48,mourner:12} as const;
const hz=NET.tickRate;
export const seconds=(e:Eclipse)=>e.ticks/hz;
export const stage=(e:Eclipse)=>Math.max(0,Math.floor(seconds(e)/PULSE));
export function clockText(time:number){
  const n=Math.max(0,Math.floor(time));
  return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
}
export interface Blackout {
  at:number; // Start of the one-second warning, on the host's survival clock.
  duration:number;
  whisper:boolean;
}
export interface Eclipse {
  blackout?:Blackout;
  ticks:number;
  size:number;
  kills:number;
  bosses:number;
  saves:number;
  supplyAt:number;
  marked?:{id:number;until:number;echo?:true};
}
export function eclipse(size:number):Eclipse{
  return {ticks:-INTRO*hz,size,kills:0,bosses:0,saves:0,supplyAt:42};
}

export const FIRST_DARK=3*PULSE;
export const CLEARING=.65;
export function nightWindow(at:number,duration:number){
  return at>=FIRST_DARK&&(at+1+duration+CLEARING<MIRRORS-5||at>MIRRORS+COUNTDOWN+1);
}

// Choose among valid seconds instead of pushing a blocked draw onto a
// predictable deadline. Leave the mirrors' radio and countdown uninterrupted.
export function nextBlackout(now:number,previous:Blackout|undefined,draw:()=>number):Blackout{
  const fresh=!previous||now>previous.at+previous.duration+3;
  const from=fresh?Math.ceil(now):previous.at;
  const [min,max]=fresh?[5,28]:now<MIRRORS?[70,100]:[45,70];
  const choices:number[]=[];
  for(let at=from+min;at<=from+max;at++){
    const longest=at>=600?9:7;
    if(nightWindow(at,longest)&&at%PULSE>2&&at%PULSE+longest+2<PULSE)choices.push(at);
  }
  // With the final long interval before the mirrors, the radio and the
  // next escalation may together exclude the entire preferred window.
  if(!choices.length)for(let at=from+min;at<=from+max;at++)if(nightWindow(at,7))choices.push(at);
  const at=choices[Math.floor(draw()*choices.length)];
  return {at,duration:(at>=600?7:5)+Math.floor(draw()*3),whisper:draw()<.34};
}

export function darkness(run:Eclipse){
  const window=run.blackout;
  if(!window)return;
  const age=seconds(run)-window.at;
  const remaining=1+window.duration-age;
  if(age<0||remaining<=-CLEARING)return;
  const depth=Math.max(0,Math.min(1,age,1+remaining/CLEARING));
  return {age,remaining,depth:depth*depth*(3-2*depth)};
}

// The base chassis provides the collision shape, path clearance and health class.
export const SHADES={
  hound:{kind:'flanker',name:'Гончая'},
  watcher:{kind:'sniper',name:'Наблюдатель'},
  phantom:{kind:'light',name:'Призрак'},
  hive:{kind:'mortar',name:'Улей'},
  maw:{kind:'medic',name:'Пожиратель'},
  mourner:{kind:'shooter',name:'Плакальщик'},
  spawn:{kind:'light',name:'Отродье'},
  mother:{kind:'factory',name:'Матерь'},
  bell:{kind:'drill',name:'Звонарь'},
  faceless:{kind:'hail',name:'Безликий'},
  crimson:{kind:'citadel',name:'Багровая Цитадель'},
  echo:{kind:'shooter',name:'Двойник'},
} as const;
export type Shade=keyof typeof SHADES;
export interface Mutation {
  type:Shade;
  special:number;
  power?:number;
  growth?:number;
  vanish?:number;
  destination?:Point;
  original?:number;
  charge?:number; primeUntil?:number; shieldUntil?:number; rescued?:true;
}
const infected:Shade[]=['hound','watcher','phantom','hive','maw','mourner'];
const ordinary:EnemyKind[]=['light','shooter','flanker','sniper','mortar','medic'];
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
const boss=(e:{kind:EnemyKind})=>ENEMY_META[e.kind].tier!=='regular';
const mutation=(type:Shade):Mutation=>({type,special:type==='echo'?COUNTDOWN+2:2});
export const isHidden=(e:Enemy)=>!!e.excavator?.buried||!!e.shade?.vanish&&e.shade.vanish>0;
export const echoWaiting=(e:Enemy)=>e.shade?.type==='echo'&&e.state==='windup';
// Time until the leading edge touches a stationary hull. A passed wave
// cannot hit that driver again, even if they catch up to it later.
export function waveArrival(h:Hazard,t:Tank){
  if(!h.ring||t.hp<=0||h.hitPlayers?.includes(t.id))return Infinity;
  const offset=distance(t,h)-h.radius,margin=SOUND_WAVE.halfWidth+C.player.radius;
  if(offset < -margin || offset > h.life*SOUND_WAVE.speed+margin)return Infinity;
  return Math.max(0,h.delay)+Math.max(0,offset-margin)/SOUND_WAVE.speed;
}
export const eclipseTitle=(e:Enemy)=>e.shade?SHADES[e.shade.type].name.toUpperCase():ENEMY_META[e.kind].name;

export function arrivals(level:number):Shade[]{
  switch(level){
    case 0:case 1:return [];
    case 2:return ['bell'];
    case 3:return ['faceless','bell'];
    case 4:return ['mother'];
    case 5:return ['mother','faceless'];
    case 6:return ['bell','mother','faceless','bell','faceless'];
    case 7:return ['crimson','bell'];
    default:return ['crimson','crimson',...(level>8?['mother','bell','faceless'] as const:[])];
  }
}

function freeSlots(s:CoopSimulation,count:number){
  // When the field is saturated, a new formation takes priority over old reinforcements.
  const excess=()=>s.enemies.length+s.portals.length+count>C.waves.maxActive;
  while(excess()){
    const portal=s.portals.findIndex(p=>!boss(p));
    if(portal>=0){s.portals.splice(portal,1);continue;}
    const idx=s.enemies.findIndex(e=>!boss(e)&&e.shade?.type!=='echo');
    if(idx>=0){s.enemies.splice(idx,1);continue;}
    const old=s.enemies.findIndex(e=>e.shade?.type!=='echo');
    if(old>=0)s.enemies.splice(old,1);
    else if(s.portals.length)s.portals.shift();else break;
  }
}
export function shadeKind(type:Shade,mini=false):EnemyKind{
  if(mini&&type==='bell')return 'saw';
  if(mini&&type==='faceless')return 'squall';
  return SHADES[type].kind;
}
function queue(s:CoopSimulation,type:Shade,mini=false){
  if(!s.queueEnemy(shadeKind(type,mini)))return false;
  s.portals.at(-1)!.shade=type;
  return true;
}
export function infect(s:CoopSimulation,e:Enemy,type:Shade){
  delete e.elite;
  e.shade=mutation(type);
  if(type==='spawn')e.hp=e.maxHp*=.46;
  if(type==='maw')e.hp=e.maxHp*=1.6;
  if(type==='crimson')e.hp=e.maxHp*=1.25;
  if(type==='faceless')e.role=[...s.members.values()].find(m=>m.present)?.tank.role??'assault';
}

function mirrors(s:CoopSimulation){
  const crew=[...s.members.values()].filter(m=>m.present).slice(0,4);
  freeSlots(s,crew.length);
  // Stage a single line across the far side of the isometric view. Use nearby
  // open space when an arena wall or a player would obstruct an arrival.
  const living=s.targetPlayers(),anchors:Point[]=[];
  const side=living.reduce((sum,t)=>sum+t.x*.65+t.z*.76,0)>=0?-1:1;
  const choices:Point[]=[];
  const {halfWidth:w,halfDepth:h}=s.arenaBounds;
  for(let x=3-w;x<=w-3;x++)for(let z=3-h;z<=h-3;z++){
    if(s.walkable(x,z,.85))choices.push({x,z});
  }
  for(const [i,{tank:t,id,name,skin}] of crew.entries()){
    const offset=(i-(crew.length-1)/2)*6.5;
    const goal={x:side*6+offset*.76,z:side*7-offset*.65};
    let spot:Point|undefined,best=Infinity;
    for(const p of choices){
      const crowded=Math.max(0,...living.map(a=>6-distance(p,a)),...anchors.map(a=>5-distance(p,a)));
      const overlap=Math.max(0,...anchors.map(a=>5.3-Math.abs((a.x-p.x)*.76-(a.z-p.z)*.65)));
      const occupied=s.enemies.some(e=>distance(p,e)<2.5)||s.portals.some(q=>distance(p,q)<2.5);
      const cost=distance(p,goal)+crowded*10+overlap*4+(occupied?4:0);
      if(cost<best){best=cost;spot=p;}
    }
    if(!spot)continue;
    anchors.push(spot);
    const e=s.createEnemy('shooter',spot);
    infect(s,e,'echo');e.shade!.original=id;
    e.skin=skin;equipEcho(e,t,s.elapsed,COUNTDOWN,i,crew.length);
    e.displayName=Array.from(name.slice(0,18)).reverse().join('')+' / 67';
    e.state='windup';e.stateTime=COUNTDOWN;
    e.angle=e.bodyAngle=Math.atan2(-spot.x,-spot.z);
    s.enemies.push(e);
  }
}

// Called once per authoritative 60 Hz tick. The opening is outside the survival timer.
export function advanceEclipse(s:CoopSimulation,run:Eclipse,dt:number){
  run.size=Math.max(run.size,s.peak);
  run.ticks++;
  if(run.ticks<=0){
    if(run.ticks===0)for(const m of s.members.values())if(m.present)
      m.tank.controlEpoch=(m.tank.controlEpoch??0)+1;
    return false;
  }
  const time=seconds(run),level=stage(run);
  if(run.marked&&run.marked.until<=time)delete run.marked;
  if(run.ticks===MIRRORS*hz)mirrors(s);
  if(run.ticks%(PULSE*hz)===0){
    if(level===3){
      // Convert any survivors of the opening too, even on a saturated map.
      for(const e of s.enemies){
        if(e.shade)continue;
        const type=infected.find(k=>SHADES[k].kind===e.kind);
        if(!type)continue;
        const fraction=e.hp/e.maxHp;
        infect(s,e,type);e.hp=e.maxHp*fraction;
        e.state='move';e.stateTime=0;e.burst=0;e.path=[];
      }
    }
    const batch=arrivals(level);
    freeSlots(s,batch.length);
    batch.forEach((type,i)=>queue(s,type,level<=3||level===6&&i>=3));
    for(const m of s.members.values()){
      delete m.rescuedWave;
      if(m.present&&m.tank.hp<=0)m.rescueProgress??=0;
    }
  }
  if(time>=run.supplyAt){
    s.scheduleDelivery('emergency',Math.max(1,s.peak-Math.floor(level/3)));
    run.supplyAt=time+55+level*14;
  }
  s.spawnTimer-=dt;
  if(s.spawnTimer<=0){
    const infectedNow=time>=PULSE&&s.random()<Math.min(1,(time-PULSE)/125+.25);
    const type=infected[Math.floor(s.random()*infected.length)];
    const added=infectedNow?queue(s,type):s.queueEnemy(ordinary[Math.floor(s.random()*ordinary.length)]);
    s.spawnTimer=added?Math.max(.35,(1.5-.14*s.peak)*Math.pow(.86,level)*s.routeInterval()):.3;
  }
  // Beyond ten minutes the arena itself closes in. More pressure without more objects.
  if(level>=9&&run.ticks%Math.max(60,300-(level-9)*24)===0){
    const source=s.enemies[0];
    if(source)for(const t of s.targetPlayers())s.addHazard(source,t,2.1,1.3,18+level*3);
  }
  return true;
}

export function shadeDeath(s:CoopSimulation,e:Enemy,run:Eclipse){
  run.kills++;
  if(boss(e))run.bosses++;
  if(e.shade?.type==='hive'){
    for(let i=0;i<3;i++){
      if(s.enemies.length+s.portals.length>=C.waves.maxActive)break;
      const p=s.landingSpot(e,2,i*2.1);
      const child=s.createEnemy('light',p);
      infect(s,child,'spawn');s.enemies.push(child);
    }
  }
  for(const other of s.enemies){
    const m=other.shade;
    if(m?.type!=='maw'||distance(e,other)>8||(m.growth??0)>=5)continue;
    m.growth=(m.growth??0)+1;
    other.maxHp*=1.22;other.hp=Math.min(other.maxHp,other.hp+other.maxHp*.3);
  }
}

function borrow(s:CoopSimulation,e:Enemy,t:Tank,damage:number){
  const m=e.shade!;
  if(m.type==='faceless')e.role=t.role??'assault';
  m.power=3;
  switch(e.role){
    case 'artillery':
      s.addHazard(e,t,3.1,1.55,damage);
      break;
    case 'guardian':break;
    case 'scout':m.power=2.4;break;
    case 'engineer':
      for(const ally of s.enemies)if(distance(ally,e)<7)ally.hp=Math.min(ally.maxHp,ally.hp+Math.min(110,ally.maxHp*.12));
      s.emit('heal',e,undefined,'enemy');break;
    default:
      for(const angle of [-.35,-.18,.18,.35])s.shoot(e,'enemy',damage,false,e.kind,e.angle+angle);
  }
}

export function updateShade(s:CoopSimulation,e:Enemy,dt:number,targets:Tank[]){
  const m=e.shade!,run=s.expedition!.eclipse!;
  const level=stage(run),cfg=C.enemy[e.kind];
  if(e.knockback)advanceKnockback(e,dt,cfg.radius,(x,z,r)=>s.walkable(x,z,r));
  const ramp=1+level*.09+Math.max(0,level-8)*.16;
  const damage=(m.type==='bell'?22:m.type==='hound'?11:cfg.damage)*ramp;
  const pace=1+level*.045;
  e.cooldown-=dt;e.pathTimer-=dt;e.recoil=Math.max(0,e.recoil-7*dt);
  m.special-=dt;
  if(m.power)m.power=Math.max(0,m.power-dt);
  if(echoWaiting(e)){
    e.stateTime=Math.max(0,e.stateTime-dt);
    const player=s.members.get(m.original!)?.tank;
    if(player){
      e.angle=Math.atan2(player.x-e.x,player.z-e.z);
      if(e.stateTime>COUNTDOWN-3&&distance(player,e)>5)s.steer(e,player,dt,.66);
    }
    if(e.stateTime>0)return;
    e.state='move';e.cooldown=.35+Math.max(0,e.kit!.next-s.elapsed-1)*.4;
  }
  if(m.type==='echo'){updateEcho(s,e,dt,targets,damage,pace);return;}
  if(m.vanish&&m.destination){
    m.vanish=Math.max(0,m.vanish-dt);
    if(m.vanish>0)return;
    e.x=m.destination.x;e.z=m.destination.z;
    delete m.destination;e.cooldown=.7;e.path=[];
  }
  if(targets.some(t=>t.hp<=0))targets=targets.filter(t=>t.hp>0);
  if(!targets.length)return;
  const priority=(t:Tank)=>m.type==='hound'?t.hp/t.maxHp:distance(e,t);
  const t=targets.find(a=>!run.marked?.echo&&a.id===run.marked?.id)??targets.sort((a,b)=>priority(a)-priority(b))[0];
  const d=distance(t,e),sight=s.lineOfSight(e,t);
  e.angle=Math.atan2(t.x-e.x,t.z-e.z);
  const close=m.type==='hound'||m.type==='maw'||m.type==='spawn';
  const speed=cfg.speed;
  const goal=m.type==='hound'&&d>8?s.flank(e,t):t;
  if(d>(close?1.6:7)||!sight)s.steer(e,goal,dt,speed*Math.min(2,pace)*(m.power&&e.role==='scout'?2:1));
  if(m.special<=0){
    m.special=Math.max(3,8/pace);
    switch(m.type){
      case 'watcher':run.marked={id:t.id,until:seconds(run)+4};s.emit('warning',t,undefined,'enemy');break;
      case 'phantom':{
        const p=s.landingSpot(t,3.8,s.random()*Math.PI*2);
        if(s.walkable(p.x,p.z,cfg.radius)){
          m.destination={x:p.x,z:p.z};m.vanish=1.35;s.addHazard(e,p,1.65,1.35,damage);return;
        }
        break;
      }
      case 'mourner':case 'bell':
        s.addHazard(e,e,SOUND_WAVE.radius,SOUND_WAVE.delay,damage,'ring');break;
      case 'mother':
        for(let i=0;i<3;i++)queue(s,'hound');
        for(const target of targets)s.addHazard(e,target,1.9,1.65,damage);
        break;
      case 'faceless':borrow(s,e,t,damage);break;
      case 'crimson':
        for(const target of targets)s.addHazard(e,target,2.5,1.5,damage);
        for(let i=0;i<14;i++)s.shoot(e,'enemy',damage,false,e.kind,i*Math.PI/7+e.angle);
        m.special=4;break;
      case 'hive':s.addHazard(e,t,2,1.4,damage);break;
    }
  }
  if(e.cooldown>0||!sight||d>(close?2.3:14))return;
  e.cooldown=Math.max(.55,(close?1.15:cfg.cooldown)/pace);
  if(close){s.damageTank(t,damage*(1+(m.growth??0)*.24),e.id,e.kind,{x:e.x-t.x,z:e.z-t.z});return;}
  if(m.type==='mourner'||m.type==='bell'||m.type==='hive')return;
  s.shoot(e,'enemy',damage,false,e.kind);
}
