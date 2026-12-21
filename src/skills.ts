import { canIntercept, seekersOf } from './hurricane-shape';
import { interceptSeeker } from './hurricane';
import { systemStrike } from './launch';
import { PAIR } from './omega-shape';
import { SIEGE } from './siege-shape';
import { mineStrike } from './mine';
import { workStrike } from './works';
import { strikeArsenal } from './arsenal';
import { chassis } from './foundry-shape';
import { dockHull } from './arsenal-shape';
import { enemyHitTime, obstacleClearance } from './tank-shape';
import { shopHull } from './factory-shape';
import { hitHinge } from './factory';
import { SHOP,canDispatch,dispatch,type Delivery,type Airlift } from './workshop';
import { ASSAULT,advanceBreaker,cannonAngle,clearRange,fireBreaker,clearAssault,type Heat,type Slug } from './assault';
import { TEMPEST,canShift,shift,drift,plant,discharge,readyRods,type Drift,type Circuit } from './tempest';
import { swapCopy,swapWindow,type Swap,type Wing } from './scout';
import type { Contribution } from './contribution';
import { copyShield,pairUp,type Bond } from './pairings';
import { WALL, sheltered, type Wall } from './wall';
import { endWall, reflect } from './guardian';
import { aimsAtGround,milestone,type Build } from './evolutions';
import type { CoopSimulation, Member } from './coop';
import type { Point,Tank,Simulation,Input } from './simulation';
import { PRECISION, type ArtilleryOrigin } from './artillery';
import { damageGate } from './living-world';
import { hasTalent,type Talent,type Role,type Loadout } from './roles';
import { CONFIG as C,ENEMY_META } from './config';
import { isHidden,echoWaiting } from './eclipse';
import { markedUntil,supporting,SUPPORT } from './squad-support';
import { canChain,comboCharge,comboPercent,COMBO_WINDOW,COMBO_NOTICE } from './combo';

export const cooldowns={guardian:13,engineer:12,assault:10,scout:8,artillery:12} as const;
export const jobs={
  assault:['Разрушитель брони','Заряд до 2 с. Нажми ещё раз для выстрела','Берсерк','В бою растёт темп огня','Пробойник','Снаряд сохраняет урон при сквозном пробитии'],
  guardian:['Стена',`Ловит снаряды спереди и сверху · ${WALL.hp} прочности · ${WALL.duration} с`,'Рубеж','Стена становится шире','Джаггернаут','Стена отталкивает врагов'],
  engineer:['Ремонт','Ремонт на 6 с. Ещё раз — вылет','Механик','Двойной ремонт станции','Роботовод','Дроны наносят 11 урона вместо 7 и атакуют со станции'],
  scout:['Копия','Отвлекает на 4 с и отмечает врагов. Нажми ещё раз для обмена местами','Диверсант','Копия замедляет врагов','Иллюзионист','Копия действует дольше'],
  artillery:['Гроза','Урон растёт 4 с. Ещё раз — перенос','Гром','Молнии по отмеченным целям','Хозяин зимы','Лёд сковывает врагов'],
} as const;
export const rarity=['Обычный','Редкий','Эпический','Легендарный'];
export type Zone=Point&{until:number;r:number;wall?:Wall;swap?:Swap;parts?:number;drift?:Drift;targeting?:'auto'|'fixed'};
export type GroundCast=Zone&{damage:number}&({from:ArtilleryOrigin;duration?:number;echo?:never}|{echo:true;from?:never});
export type Kit={
 slug?:Slug;overheatUntil?:number;cooledAt?:number;heat?:Heat;sprintUntil?:number;rallyUntil?:number;
 circuit?:Circuit;
 delivery?:Delivery;airlift?:Airlift;wing?:Wing;hundredths?:number;lastAim?:Point; bonds?:Bond[];pairCounts?:number[];recentPair?:{index:number;at:number};
 storm?:{wide:boolean;defense:number}; dodge?:import('./scout').Dodge; core?:import('./guardian').Core; flight?:import('./drones').Flight; work?:Contribution; mods:Build; phantom?:Zone; echo?:Zone; learned:Talent[]; mastery:[number,number,number]; spec?:0|1; ranks:number[];
 next:number; field?:Zone; pulse:number; power:number; last:number; combo:number;
 link?:{at:number;caster:number;charge:number};
 count:number; saved:number; repaired:number; assists:number; bonus:number;
};
export function kit():Kit{return {mods:{},learned:[],mastery:[0,0,0],ranks:[],next:0,pulse:0,power:0,last:-10,combo:0,count:0,saved:0,repaired:0,assists:0,bonus:0};}
export const branch=(t:Tank)=>t.role&&t.kit?.spec!==undefined?jobs[t.role][2+2*t.kit.spec]:'';
const unlocked=(k:Kit,wave:number,slot:0|1)=>wave>60||k.spec===slot;
export const strength=(k:Kit)=>1+Math.min(.5,k.bonus*.015);
export function roll(m:Member,wave:number,map:number,rand:()=>number){
  const k=m.tank.kit!;
  k.ranks=Array.from({length:3},(_,i)=>{
    const x=rand();
    const floor=wave===50&&i<2?3:i?0:wave===60?3:[3,7].includes(map)?2:map===2||wave%10===0?1:0;
    return Math.max(floor,x<.5?0:x<.8?1:x<.95?2:3);
  });
}
export const mastery=['Размах · радиус навыка +5%','Ритм · восстановление быстрее на 5%','Импульс · +1 заряда при активации'];
export function grow(m:Member,wave:number){
  const k=m.tank.kit!,slot=m.nextTalent??0;
  if(milestone(wave))k.mods[wave]=slot===1?1:0;
  if(wave===10)k.spec=slot===1?1:0;
  const pick=m.offer![slot];
  if(!k.learned.includes(pick))k.learned.push(pick);
  else k.mastery[slot]++;
  k.bonus+=1+(k.ranks[slot]??0);
  k.ranks=[];
}
const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
export const AIM_RANGE=17;
export function limitTarget(t:Point,p:Point){
  const f=Math.min(1,AIM_RANGE/Math.max(.001,dist(t,p)));
  return {x:t.x+(p.x-t.x)*f,z:t.z+(p.z-t.z)*f};
}
function siegeRadius(s:Simulation){
  const siege=s.expedition?.operation?.siege;
  return siege?.omega?.pair?PAIR.radius:siege?SIEGE.rim:0;
}
const enemies=(s:Simulation,p:Point,r:number)=>s.enemies.filter(e=>e.hp>0&&!isHidden(e)&&!echoWaiting(e)&&
  dist(p,e)<=r+(e.kind==='citadel'?siegeRadius(s):0));
export function skillRadius(t:Tank,wave:number){
  const k=t.kit!;
  const radius=t.role==='guardian'&&unlocked(k,wave,0)?5.5:t.role==='assault'?3:4;
  return Math.min(10,radius*(wave>50?1.2:1)*(1+k.mastery[0]*.05));
}
export function skillDescription(t:Tank,wave:number){
  if(t.role==='guardian'&&aimsAtGround(t))return 'Неподвижная стена в точке прицела · '+WALL.hp+' прочности · '+WALL.duration+' с';
  if(t.role==='scout'&&t.kit&&unlocked(t.kit,wave,1))return 'Отвлекает на 7 с и отмечает врагов. Нажми ещё раз для обмена местами';
  return jobs[t.role!][1];
}

// Auto aim tracks live targets throughout a charge. Other skills choose on tap.
// The cannon follows its chosen lane independently of the primary turret.
function quickTarget(s:Simulation,t:Tank,from?:Point){
  if(t.role==='guardian'&&aimsAtGround(t))return {x:t.x+WALL.offset*Math.sin(t.angle),z:t.z+WALL.offset*Math.cos(t.angle)};
  if(t.role==='assault'){
    let best:Point|undefined,score=-Infinity;
    for(const e of enemies(s,t,ASSAULT.range)){
      const d=dist(t,e);
      if(d-(e.kind==='citadel'?siegeRadius(s):0)>clearRange(s,t,cannonAngle(t,e)))continue;
      const value=(ENEMY_META[e.kind].tier!=='regular'?30:0)+(s.markingScout(e.id)?12:0)-d;
      if(value>score){best=e;score=value;}
    }
    return best??from??{x:t.x+Math.sin(t.angle)*8,z:t.z+Math.cos(t.angle)*8};
  }
  if(t.role!=='artillery')return t;
  const r=skillRadius(t,s.wave),targets=enemies(s,t,17+r);
  let best:Point|undefined,score=-Infinity;
  for(const enemy of targets){
    const p=limitTarget(t,enemy);
    if(from&&dist(p,from)<TEMPEST.minShift)continue;
    let count=0;
    for(const q of targets)if((p.x-q.x)**2+(p.z-q.z)**2<=r*r)count++;
    const value=count-dist(t,p)/20;
    if(value>score){best=p;score=value;}
  }
  return best??from??{x:t.x+Math.sin(t.angle)*6,z:t.z+Math.cos(t.angle)*6};
}
function strike(s:Simulation,t:Tank,p:Point,r:number,value:number,shell?:'primary'|'echo'){
  const primary=!!shell;
  const op=s.expedition?.operation;
  const rig=t.role==='artillery'&&op?.production&&s.enemies.find(e=>e.kind==='factory');
  const rigHit=primary&&rig&&op?.arsenal&&strikeArsenal(s,op!,rig,p,0,t.id,value);
  const joint=rigHit||primary&&t.role==='artillery'&&(systemStrike(s,p)||mineStrike(s,p,t.id)||workStrike(s,p)||hitHinge(s,p,0));
  let hits=0,opening=false;
  const guided=seekersOf(s.expedition?.operation);
  if(guided)for(let i=guided.length-1;i>=0;i--)if(canIntercept(guided[i],s.expedition!.operation!.tick)&&dist(guided[i],p)<=r)interceptSeeker(s,i,t.id);
  const targets=enemies(s,p,r);
  // A precision shot at an outboard drone can land beyond the hull's splash radius.
  if(primary&&op?.siege){
    for(const boss of s.enemies)if(boss.kind==='citadel'&&boss.hp>0&&!targets.includes(boss)&&
      enemyHitTime(p,p,boss,op)!==undefined)targets.push(boss);
  }
  if(rig&&rig.hp>0&&!joint&&!targets.includes(rig)&&obstacleClearance(p.x,p.z,op?.foundry?chassis(rig):op?.boiler?shopHull(rig):dockHull(rig))<=r)targets.push(rig);
  let critical:typeof targets[number]|undefined,shattered=false;
  if(shell==='primary'&&t.role==='artillery'&&s.expedition&&!s.pvp){
    // Only one target gets the bonus, even if several hulls overlap.
    for(const e of targets){
      if(e.excavator?.buried||joint&&e.kind==='factory'||dist(p,e)>PRECISION.radius)continue;
      if(!critical||dist(p,e)<dist(p,critical))critical=e;
    }
    for(const o of s.obstacles)if(o.kind==='crate'&&o.hp>0&&obstacleClearance(p.x,p.z,o)<=PRECISION.radius){
      damageGate(s,o,o.hp,false,'arc');
      shattered=true;
    }
  }
  let directHit=false;
  for(const e of targets){
    if(joint&&e.kind==='factory')continue;
    const ice=(e.chilled??0)>s.elapsed&&t.role==='assault';
    const damage=value*(ice?1.5:1)*(e===critical?PRECISION.multiplier:1);
    if(s.hurtEnemy(e,damage,p,'roma',t.id,'arc',false)){
      if(e===critical)directHit=true;
      if(ice)delete e.chilled;
      if(e.state==='recover'&&ENEMY_META[e.kind].tier!=='regular')opening=true;
      hits++;
    }
  }
  if(s.pvp){
    const teams=s.intercept?.teams?.sides??s.sector?.teams?.sides??(s.race?.teams?s.race.lanes:undefined);
    for(const q of s.targetPlayers())if(q.id!==t.id&&(!teams||teams[q.id]!==teams[t.id])&&dist(q,p)<=r&&s.lineOfSight(p,q))
      s.damageTank(q,value,t.id,'arc');
  }
  if(primary&&hits){
    // Slower area fire gets a single-target floor in the campaign only.
    const charge=s.soloCrew&&!s.expedition?.eclipse?(opening?6:3):Math.min(3,hits);
    s.addCharge(charge+(hasTalent(t,'spark')?1:0));
  }
  s.emit('explode',p,undefined,'splash',{source:t.id,weapon:t.role==='artillery'&&!primary?'storm':'arc',blastRadius:r,
    ...(directHit||shattered?{powered:true}:{}),...(directHit?{amount:PRECISION.multiplier}:{})});
  return hits;
}
export function groundFire(s:Simulation,t:Tank){
  const a=t.cast;
  if(!a||s.elapsed<a.until)return;
  delete t.cast;
  const hits=strike(s,t,a,a.r,a.damage,a.echo?'echo':'primary');
  if(!a.echo&&hits&&t.role==='artillery'){
    s.creditArea(t,hits);
    plant(s,t,a);
  }
  const k=t.kit;
  if(!a.echo&&k?.mods[50]===0&&k.field&&k.field.until>s.elapsed&&dist(a,k.field)<=k.field.r)
    strike(s,t,a,a.r*1.25,a.damage*.42);
  if(k?.mods[50]===1)chill(s,a,a.r+1,1.3);
  const chain=!a.echo&&k&&t.role==='artillery'&&hits>=2;
  if(chain){
    t.cooldown*=.7;
    const storm=k.storm??={wide:false,defense:0};
    storm.wide=hits>=3;
    if(hits>=4){
      const target=enemies(s,a,8).sort((p,q)=>q.hp-p.hp)[0];
      if(target)strike(s,t,target,1.5,32*strength(k));
      lightning(s,t,target??a,2);
    }
    s.emit('achievement',t,'Целей ×'+hits+' · '+(hits>=5?'повтор':hits===4?'молния':hits===3?'радиус +30%':'ускорение'),
      undefined,{actorId:t.id,weapon:'chain',amount:hits});
  }
  const repeat=(chain&&hits>=5?1:0)+(hasTalent(t,'rain') ? 0.32 : 0);
  if(!a.echo&&repeat)t.cast={x:a.x,z:a.z,r:a.r,echo:true,damage:a.damage*repeat,until:s.elapsed+.2};
}

export function primaryRadius(t:Loadout){
  return (hasTalent(t,'eye')?3.25:2.6)*(t.kit?.storm?.wide?1.3:1);
}
function lightning(s:Simulation,t:Tank,p:Point,radius:number){
  s.emit('scenery',p,undefined,'event',{actorId:t.id,weapon:'lightning',blastRadius:radius,
    impacts:enemies(s,p,radius+3).filter(e=>dist(p,e)>1).slice(0,3).map(({x,z})=>({x,z}))});
}
export function thunderFinale(s:CoopSimulation,m:Member){
  const t=m.tank;
  if(!t.kit||s.breakTime||!supporting(m))return;
  const p=enemies(s,t,24).sort((a,b)=>b.hp-a.hp)[0]??t;
  lightning(s,t,p,6);
  strike(s,t,p,6,85*strength(t.kit));
  discharge(s,t,strength(t.kit));
}
function defend(s:CoopSimulation,t:Tank,k:Kit){
  if((k.storm?.defense??0)>s.elapsed)return;
  const close=enemies(s,t,3.8).filter(e=>ENEMY_META[e.kind].tier==='regular'&&s.lineOfSight(t,e,.05));
  if(close.length<2)return;
  (k.storm??={wide:false,defense:0}).defense=s.elapsed+12;
  for(const e of close){
    const d=dist(e,t)||1;
    s.pushTank(t,e,{x:(e.x-t.x)/d,z:(e.z-t.z)/d},'repulse');
  }
  s.emit('scenery',t,undefined,'event',{actorId:t.id,weapon:'repulse',blastRadius:3.8});
}
function heal(owner:Kit,t:Tank,hp:number){
  const amount=Math.min(hp,t.maxHp-t.hp);
  if(t.hp>0&&amount>0){t.hp+=amount;owner.repaired+=amount;}
}
export function barrier(s:CoopSimulation,t:Tank){
  for(const m of s.members.values()){
    const owner=copyShield(s,m,t);
    if(owner)return owner;
  }
}
function allies(s:CoopSimulation,m:Member){
  return [...s.members.values()].filter(q=>q!==m&&supporting(q)&&q.tank.role&&q.tank.kit);
}
// Mirror guardians keep their own short, radial shield.
export function beginSkill(t:Tank,aim:Point,now:number,wave:number,mirror=false){
  const k=t.kit!,role=t.role!;
  k.next=now+cooldowns[role]/(1+Math.min(.24,k.bonus*.007)+k.mastery[1]*.05);
  const pos=limitTarget(t,aim);
  const centered=!aimsAtGround(t);
  k.field={x:centered?t.x:pos.x,z:centered?t.z:pos.z,
    r:skillRadius(t,wave),
    until:now+({guardian:mirror?3:WALL.duration,scout:unlocked(k,wave,1)?7:4,engineer:6,artillery:4,assault:mirror?1.4:ASSAULT.charge}[role])};
  if(role==='engineer'&&!mirror)k.field.parts=SHOP.pulses;
  if(role==='guardian'&&!mirror)k.field.wall={hp:WALL.hp,angle:centered?t.angle:Math.atan2(pos.x-t.x,pos.z-t.z)};
}
function cast(s:CoopSimulation,m:Member,aim:Point){
  const t=m.tank,k=t.kit!,role=t.role!,now=s.elapsed;
  const peers=allies(s,m).filter(q=>canChain(t,q.tank,now));
  const chain=[...new Map([...peers,m].map(q=>[q.tank.role,q])).values()];
  beginSkill(t,aim,now,s.wave);
  if(role==='assault'||role==='artillery'||role==='scout')k.lastAim={x:k.field!.x,z:k.field!.z};
  if(k.mastery[2])s.inPlayer(m,()=>s.addCharge(k.mastery[2]));
  k.last=now;k.pulse=role==='assault'?now+ASSAULT.charge:now;k.combo=1;
  delete k.link;
  if(chain.length>1){
    for(const q of chain){
      const other=q.tank.kit!;
      const extra=comboCharge(chain.length)-comboCharge(other.combo);
      if(extra<=0)continue;
      if(other.combo===1)other.count++;
      other.combo=chain.length;
      const gained=s.inPlayer(q,()=>{
        const before=s.charge;
        s.addCharge(extra,true);
        return s.charge-before;
      });
      // The HUD can recover the confirmation from the next snapshot if an event is lost.
      other.link={at:now,caster:m.id,charge:(other.link?.charge??0)+gained};
    }
    for(const q of chain)if(q!==m)pairUp(s,m,q);
    s.emit('achievement',t,'КОМБО ОТРЯДА ×'+chain.length,undefined,{actorId:m.id,weapon:'combo',amount:chain.length});
  }
  s.emit('scenery',t,undefined,'event',{actorId:m.id,weapon:role});
  if(role==='scout'){
    const center=k.field!;
    const ids=enemies(s,center,8).sort((a,b)=>
      Number(ENEMY_META[a.kind].tier==='regular')-Number(ENEMY_META[b.kind].tier==='regular')||
      dist(a,center)-dist(b,center)).slice(0,SUPPORT.lureLimit).map(e=>e.id);
    if(ids.length)m.lure={ids,until:now+SUPPORT.markSeconds};
  }
}
function chill(s:Simulation,p:Point,r:number,seconds:number){
  // Bosses keep the shatter mark. Only regular AI skips simulation steps.
  for(const e of enemies(s,p,r))
    e.chilled=Math.max(e.chilled??0,s.elapsed+seconds);
}
function displace(s:Simulation,p:Point,r:number,ratio:number){
  for(const e of enemies(s,p,r))if(ENEMY_META[e.kind].tier==='regular'){
    const d=Math.max(1,dist(e,p)),scale=Math.sign(ratio)*Math.min(Math.abs(ratio),1.25/d);
    s.move(e,(e.x-p.x)*scale,(e.z-p.z)*scale,C.enemy[e.kind].radius);
  }
}
function intercept(s:Simulation,t:Tank,p:Point,r:number,limit:number){
  if(!s.bullets.length)return;
  s.bullets=s.bullets.filter(b=>{
    if(limit<=0||b.owner!=='enemy'||dist(b,p)>r)return true;
    limit--;s.emit('shield',b,undefined,'roma',{target:t.id,actorId:t.id});
    return false;
  });
}
function arcs(s:Simulation,t:Tank,p:Point,inner:number,outer:number,n:number,power:number){
  const targets=enemies(s,p,outer).filter(e=>dist(p,e)>inner)
    .sort((a,b)=>dist(p,a)-dist(p,b)).slice(0,n);
  for(const e of targets)if(e.hp>0)strike(s,t,e,1.1,power);
}
function powerPulse(s:CoopSimulation,m:Member){
  const t=m.tank,k=t.kit!,now=s.elapsed;
  const evolved=s.wave>20&&k.spec!==undefined;
  const left=evolved&&unlocked(k,s.wave,0),right=evolved&&unlocked(k,s.wave,1);
  k.power=now+1;
  switch(t.role){
    case 'artillery':{
      const target=enemies(s,t,24).sort((a,b)=>b.hp-a.hp)[0];
      if(!target)break;
      strike(s,t,target,3,44*strength(k));
      if(left)arcs(s,t,target,3,9,2,18);
      if(right)chill(s,target,6,1.5);
      break;
    }
    case 'assault':
      k.power=now+1.4;
      if(left&&enemies(s,t,4).length)heal(k,t,Math.min(6,strike(s,t,t,4,22)*3));
      if(right){
        const foe=enemies(s,t,17).sort((a,b)=>b.hp-a.hp)[0];
        if(foe)strike(s,t,foe,2.1,29);
      }
      break;
    case 'guardian':
      if(left){
        let limit=6;
        s.bullets=s.bullets.filter(b=>{
          if(limit<=0||b.owner!=='enemy'||dist(t,b)>8)return true;
          limit--;reflect(s,m,b);return false;
        });
      }
      if(right){
        displace(s,t,6,.35);
        if(enemies(s,t,6).length)strike(s,t,t,6,16);
      }
      break;
    case 'engineer':
      if(left){
        const q=s.targetPlayers().sort((a,b)=>a.hp/a.maxHp-b.hp/b.maxHp)[0];
        if(q&&q.hp<q.maxHp){
          heal(k,q,4);
          s.emit('heal',q,undefined,'roma',{actorId:t.id,target:q.id});
        }
      }
      if(right)arcs(s,t,t,-1,14,3,13);
      break;
    case 'scout':
      if(left){
        chill(s,t,11,1.15);
        for(const e of enemies(s,t,11))if(ENEMY_META[e.kind].tier==='regular'&&e.state==='move')e.cooldown=Math.max(e.cooldown,.65);
      }
      if(right){
        const p=k.phantom??={x:t.x,z:t.z,r:5,until:now+m.powerTime};
        if(enemies(s,p,p.r).length)strike(s,t,p,p.r,23);
      }
  }
}

function areaSupport(s:CoopSimulation,m:Member,f:Zone,mode:'heal'|'dash'){
  for(const q of s.members.values()){
    if(!supporting(q)||dist(q.tank,f)>f.r)continue;
    if(mode==='dash')q.dashCooldown=Math.max(0,q.dashCooldown-.35);
    else heal(m.tank.kit!,q.tank,2);
  }
}
function expire(s:CoopSimulation,m:Member,f:Zone){
  const t=m.tank,k=t.kit!;
  if(t.role==='artillery')k.lastAim={x:f.x,z:f.z};
  if(t.role==='scout'&&k.mods[15]===0)strike(s,t,f,f.r+1,60*strength(k));
  if(f.wall)return endWall(s,t);
  delete k.field;
}

export function abilities(s:CoopSimulation,m:Member,input?:Pick<Input,'skill'|'skillAim'|'aim'>&{power?:boolean}){
  const t=m.tank,k=t.kit,role=t.role,now=s.elapsed;
  if(k?.link&&now-k.last>COMBO_WINDOW&&now-k.link.at>COMBO_NOTICE)delete k.link;
  if(!k||!role||!supporting(m)||s.breakTime>0||s.opening){
    if(k){delete k.field;delete k.echo;delete k.phantom;delete k.wing;delete k.circuit;clearAssault(k);}
    delete t.cast;return;
  }
  if(k.slug)advanceBreaker(s,t,(e,firstHit)=>{
    const b=k.slug!,r=skillRadius(t,s.wave);
    const p={x:e.x,z:e.z};
    if(k.mods[30]===0&&b.hits.length<=3)heal(k,t,4);
    if(!firstHit)return;
    if(k.mods[15]===0)displace(s,p,r+2,-.33);
    if(k.mods[15]===1)arcs(s,t,p,0,r+4,2,18*b.power);
    if(k.mods[30]===1)chill(s,p,r+2,1.8);
    if(k.mods[50]===0)for(let i=1;i<=3;i++)
      strike(s,t,{x:b.x+(p.x-b.x)*i/4,z:b.z+(p.z-b.z)*i/4},1.6,17*b.power);
    if(k.mods[50]===1)k.echo={...p,r,until:now+.75};
  });
  if(k.overheatUntil!==undefined&&now>=k.overheatUntil)delete k.overheatUntil;
  if(k.cooledAt!==undefined&&now-k.cooledAt>ASSAULT.coolingPlume)delete k.cooledAt;
  if(k.rallyUntil!==undefined&&now>=k.rallyUntil)delete k.rallyUntil;
  if(k.sprintUntil!==undefined&&now>=k.sprintUntil)delete k.sprintUntil;
  if(role==='artillery')defend(s,t,k);
  if(role!=='assault'&&k.field&&k.field.until<=now)expire(s,m,k.field);
  if(k.echo&&k.echo.until<=now){
    strike(s,t,k.echo,k.echo.r,42*strength(k));
    delete k.echo;
  }
  const active=m.powerTime>0;
  if(role==='artillery'&&active&&input?.power&&readyRods(t,now))discharge(s,t,strength(k));
  const left=unlocked(k,s.wave,0),right=unlocked(k,s.wave,1);
  const multiplier=()=>strength(k)*(active?1.35:1)*(1+comboPercent(k.combo)/100);
  if(role==='assault'&&k.field){
    const f=k.field;
    const manual=input?.skill&&input.skillAim!=='auto'?(input.skillAim??input.aim):undefined;
    const target=manual??(f.targeting==='auto'?quickTarget(s,t,f):f.targeting==='fixed'?f:input?.aim);
    if(target)Object.assign(f,limitTarget(t,target));
    if(input?.skill||now+1e-8>=f.until)fireBreaker(s,t,multiplier());
  }else if(input?.skill){
    if(swapWindow(t,now))swapCopy(s,m);
    else if(canDispatch(t,now))dispatch(s,m,(left?4:2)*multiplier());
    else if(canShift(t,now))shift(s,t,input.skillAim==='auto'?quickTarget(s,t,k.field):limitTarget(t,input.skillAim??input.aim));
    else if(now>=k.next&&(!k.slug||k.slug.stopped!==undefined)){
      cast(s,m,input.skillAim==='auto'?quickTarget(s,t):input.skillAim??input.aim);
      if(role==='assault'&&k.field){
        if(input.skillAim==='auto')k.field.targeting='auto';
        else if(input.skillAim&&dist(input.skillAim,input.aim)>.001)k.field.targeting='fixed';
      }
    }
  }
  if(!active){delete k.phantom;delete k.wing;delete k.circuit;}
  else if(now>=k.power)powerPulse(s,m);
  const f=k.field;
  if(!f||role==='assault')return;
  const moving=role==='artillery'&&drift(f,now);
  const {15:first,30:second,50:legend}=k.mods;
  if(role==='guardian'&&legend!==0||role==='engineer'&&first===0){f.x=t.x;f.z=t.z;}
  if(now<k.pulse)return;
  const power=multiplier();
  k.pulse=now+SHOP.interval;
  const nearby=enemies(s,f,f.r);
  switch(role){
    case 'guardian':
      if(right)displace(s,f,f.r,.22);
      if(first===0)chill(s,f,f.r,.95);
      if(first===1)for(const q of s.targetPlayers())if(sheltered(t,q,now))heal(k,q,2);
      if(second===0)intercept(s,t,f,f.r+1,3);
      if(second===1&&nearby.length)strike(s,t,f,f.r,13*power);
      if(allies(s,m).some(q=>q.tank.role==='engineer'&&dist(q.tank,f)<7))
        for(const q of s.targetPlayers())if(sheltered(t,q,s.elapsed))heal(k,q,3);
      break;
    case 'engineer':{
      if(now!==k.last&&f.parts!==undefined)f.parts=Math.max(0,f.parts-1);
      for(const q of s.targetPlayers())if(dist(q,f)<f.r){
        const owner=[...s.members.values()].find(a=>{
          const zone=a.tank.kit?.field;
          return supporting(a)&&a.tank.role==='engineer'&&zone&&zone.until>now&&dist(q,zone)<zone.r;
        });
        // Front-load 12 of the base 30 armour. Nine subsequent pulses restore 2 each.
        if(owner===m)heal(k,q,(now===k.last?12:2)*(left?2:1)*power);
      }
      if(second===0)intercept(s,t,f,f.r,2);
      if(second===1)chill(s,f,f.r+1,.85);
      if(legend===0)areaSupport(s,m,f,'dash');
      if(legend===1)arcs(s,t,f,-1,8,2,9*power);
      const foe=enemies(s,f,8)[0];
      if(foe&&(right||active||k.combo>1))strike(s,t,foe,1.3,14*power);
      break;
    }
    case 'scout':
      if(left)chill(s,f,f.r,.8);
      if(first===1)intercept(s,t,f,f.r,4);
      if(second===1)areaSupport(s,m,f,'heal');
      if(legend===1)displace(s,f,f.r+2,-.3);
      break;
    case 'artillery':
      if(first===0&&!moving){
        const target=enemies(s,f,8).sort((a,b)=>dist(f,a)-dist(f,b))[0];
        if(target){
          const step=Math.min(1,1.8/Math.max(.01,dist(f,target)));
          f.x+=(target.x-f.x)*step;f.z+=(target.z-f.z)*step;
        }
      }
      if(first===1)displace(s,f,f.r+1.5,-.27);
      if(second===0)areaSupport(s,m,f,'heal');
      if(second===1)arcs(s,t,f,f.r,f.r+5,1,13*power);
      if(right)chill(s,f,f.r,1.4);
      // Reward holding the area through the last two pulses.
      const ramp=now-k.last<1.2 ? .8 : now-k.last<3 ? 1 : 1.3;
      strike(s,t,f,f.r,(right&&!left?10:17)*power*ramp);
      if(left){
        const marked=enemies(s,f,10).find(e=>allies(s,m).some(q=>markedUntil(q,e.id)>now));
        const bolt=marked??enemies(s,f,f.r)[0];
        if(bolt&&bolt.hp>0)strike(s,t,bolt,1.6,(marked?22:9)*power);
      }
  }
}
export function decoy(s:Simulation,e:Point){
  for(const t of s.targetPlayers()){
    if(t.role!=='scout'||!t.kit)continue;
    for(const f of [t.kit.field,t.kit.phantom])
      if(f&&f.until>s.elapsed&&dist(f,e)<9)return {...t,x:f.x,z:f.z};
  }
}
export function honors(players:Member[]){
  // Avoid awarding a full MVP category for a single point of incidental repair.
  // A specialist can earn at most one role bonus in addition to damage and combos.
  const awards:[string,(m:Member)=>number,number][]=[
    ['Разрушитель',m=>m.damage,500],
    ['Несокрушимый',m=>m.tank.kit?.saved??0,100],
    ['Ангел-хранитель',m=>(m.tank.kit?.repaired??0)+35*(m.rescues??0),100],
    ['Орлиный глаз',m=>m.tank.kit?.assists??0,15],
    ['Гроза волн',m=>m.tank.kit?.work?.multi??0,4],
    ['Охотник на боссов',m=>m.tank.kit?.work?.boss??0,25],
    ['Дирижёр',m=>m.tank.kit?.count??0,3],
  ];
  const scores=players.map(()=>({common:0,role:0}));
  const lines:string[]=[];
  for(const [name,value,floor] of awards){
    const best=Math.max(0,...players.map(value));
    if(best<.5)continue;
    players.forEach((m,i)=>{
      const share=value(m)/Math.max(best,floor);
      if(name==='Разрушитель'||name==='Дирижёр')scores[i].common+=share;
      else scores[i].role=Math.max(scores[i].role,share);
    });
    lines.push(name+' · '+players.filter(m=>value(m)===best).map(m=>m.name).join(', ')+' · '+Math.round(best));
  }
  const total=scores.map(s=>s.common+s.role);
  const top=Math.max(0,...total);
  if(top>0)lines.unshift('MVP · '+players.filter((_,i)=>total[i]===top).map(m=>m.name).join(', '));
  return lines;
}
