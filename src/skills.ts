import { aimsAtGround,milestone,type Build } from './evolutions';
import type { CoopSimulation, Member } from './coop';
import type { Point,Tank,Simulation,Input } from './simulation';
import type { ArtilleryOrigin } from './artillery';
import { hasTalent,type Talent,type Role } from './roles';
import { CONFIG as C,ENEMY_META } from './config';
import { isHidden,echoWaiting } from './eclipse';
import { markedUntil,supporting,SUPPORT } from './squad-support';
import { canChain,comboCharge,comboPercent,COMBO_WINDOW,COMBO_NOTICE } from './combo';

export const cooldowns={guardian:13,engineer:12,assault:9,scout:8,artillery:12} as const;
export const jobs={
  assault:['Залп','Удар по группе врагов','Берсерк','В бою растёт темп огня','Ракетчик','Тройной залп'],
  guardian:['Щит','Блокирует урон в круге на 3 с','Крепость','Радиус щита увеличен','Джаггернаут','Щит отталкивает врагов'],
  engineer:['Ремонт','Чинит сразу и ещё 6 с в круге','Механик','Двойной ремонт станции','Роботовод','Дрон атакует врагов'],
  scout:['Копия','Голограмма отвлекает на 4 с и отмечает врагов','Диверсант','Копия замедляет врагов','Иллюзионист','Копия действует дольше'],
  artillery:['Гроза','Бьёт по области 4 с, урон растёт','Гром','Молнии по отмеченным целям','Хозяин зимы','Лёд сковывает врагов'],
} as const;
export const rarity=['Обычный','Редкий','Эпический','Легендарный'];
export type Zone=Point&{until:number;r:number};
export type GroundCast=Zone&{damage:number}&({from:ArtilleryOrigin;echo?:never}|{echo:true;from?:never});
export type Kit={
 mods:Build; phantom?:Zone; echo?:Zone; learned:Talent[]; mastery:[number,number,number]; spec?:0|1; ranks:number[]; rerolls:number; rolled:number;
 next:number; field?:Zone; pulse:number; power:number; last:number; combo:number;
 link?:{at:number;caster:number;charge:number};
 count:number; saved:number; repaired:number; assists:number; bonus:number;
};
export function kit():Kit{return {mods:{},learned:[],mastery:[0,0,0],ranks:[],rerolls:2,rolled:0,next:0,pulse:0,power:0,last:-10,combo:0,count:0,saved:0,repaired:0,assists:0,bonus:0};}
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
export function limitTarget(t:Point,p:Point){
  const f=Math.min(1,17/Math.max(.001,dist(t,p)));
  return {x:t.x+(p.x-t.x)*f,z:t.z+(p.z-t.z)*f};
}
const enemies=(s:Simulation,p:Point,r:number)=>s.enemies.filter(e=>e.hp>0&&!isHidden(e)&&!echoWaiting(e)&&dist(p,e)<=r);
export function skillRadius(t:Tank,wave:number){
  const k=t.kit!;
  const radius=t.role==='guardian'&&unlocked(k,wave,0)?5.5:t.role==='assault'?3:4;
  return Math.min(10,radius*(wave>50?1.2:1)*(1+k.mastery[0]*.05));
}
export function skillDescription(t:Tank,wave:number){
  if(t.role==='scout'&&t.kit&&unlocked(t.kit,wave,1))return 'Голограмма отвлекает на 7 с и отмечает врагов';
  return jobs[t.role!][1];
}

// Evaluate only on an actual tap, against the host's current, targetable enemies.
// Salvo favours close packs, while Storm can reach across the arena for a larger one.
function quickTarget(s:Simulation,t:Tank){
  if(t.role!=='assault'&&t.role!=='artillery')return t;
  const r=skillRadius(t,s.wave),targets=enemies(s,t,17+r);
  let best:Point|undefined,score=-Infinity;
  for(const enemy of targets){
    const p=limitTarget(t,enemy);
    let count=0;
    for(const q of targets)if((p.x-q.x)**2+(p.z-q.z)**2<=r*r)count++;
    const value=count-dist(t,p)/(t.role==='assault'?9:20);
    if(value>score){best=p;score=value;}
  }
  return best??{x:t.x+Math.sin(t.angle)*6,z:t.z+Math.cos(t.angle)*6};
}
function strike(s:Simulation,t:Tank,p:Point,r:number,value:number,primary=false){
  let hits=0,opening=false;
  for(const e of enemies(s,p,r)){
    const ice=(e.chilled??0)>s.elapsed&&t.role==='assault';
    if(s.hurtEnemy(e,value*(ice?1.5:1),p,'roma',t.id,'arc',false)){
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
  s.emit('explode',p,undefined,'splash',{source:t.id,weapon:t.role==='artillery'&&!primary?'storm':'arc',blastRadius:r});
  return hits;
}
export function groundFire(s:Simulation,t:Tank){
  const a=t.cast;
  if(!a||s.elapsed<a.until)return;
  delete t.cast;
  strike(s,t,a,a.r,a.damage,true);
  const k=t.kit;
  if(!a.echo&&k?.mods[50]===0&&k.field&&k.field.until>s.elapsed&&dist(a,k.field)<=k.field.r)
    strike(s,t,a,a.r*1.25,a.damage*.42);
  if(k?.mods[50]===1)chill(s,a,a.r+1,1.3);
  if(!a.echo&&hasTalent(t,'rain'))t.cast={x:a.x,z:a.z,r:a.r,echo:true,damage:a.damage*.32,until:s.elapsed+.2};
}
function heal(owner:Kit,t:Tank,hp:number){
  const amount=Math.min(hp,t.maxHp-t.hp);
  if(t.hp>0&&amount>0){t.hp+=amount;owner.repaired+=amount;}
}
export function barrier(s:CoopSimulation,t:Tank){
  for(const m of s.members.values()){
    const b=m.tank.kit?.field;
    if(m.tank.role==='guardian'&&supporting(m)&&b&&b.until>s.elapsed&&dist(m.tank.kit?.mods[50]===0?b:m.tank,t)<=b.r)return m;
  }
}
function allies(s:CoopSimulation,m:Member){
  return [...s.members.values()].filter(q=>q!==m&&supporting(q)&&q.tank.role&&q.tank.kit);
}
// Both crews build the same fields. The mirror AI decides when and where to cast.
export function beginSkill(t:Tank,aim:Point,now:number,wave:number){
  const k=t.kit!,role=t.role!;
  k.next=now+cooldowns[role]/(1+Math.min(.24,k.bonus*.007)+k.mastery[1]*.05);
  const pos=limitTarget(t,aim);
  const centered=!aimsAtGround(t);
  k.field={x:centered?t.x:pos.x,z:centered?t.z:pos.z,
    r:skillRadius(t,wave),
    until:now+({guardian:3,scout:unlocked(k,wave,1)?7:4,engineer:6,artillery:4,assault:1.4}[role])};
}
function cast(s:CoopSimulation,m:Member,aim:Point){
  const t=m.tank,k=t.kit!,role=t.role!,now=s.elapsed;
  const peers=allies(s,m).filter(q=>canChain(t,q.tank,now));
  const chain=[...new Map([...peers,m].map(q=>[q.tank.role,q])).values()];
  beginSkill(t,aim,now,s.wave);
  if(k.mastery[2])s.inPlayer(m,()=>s.addCharge(k.mastery[2]));
  k.last=now;k.pulse=role==='assault'?now+.34:now;k.combo=1;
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
        s.addCharge(extra);
        return s.charge-before;
      });
      // The HUD can recover the confirmation from the next snapshot if an event is lost.
      other.link={at:now,caster:m.id,charge:(other.link?.charge??0)+gained};
    }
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
      if(left)intercept(s,t,t,8,6);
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
  if(t.role==='scout'&&k.mods[15]===0)strike(s,t,f,f.r+1,60*strength(k));
  if(t.role==='guardian'&&k.mods[50]===1)
    for(const q of s.members.values())if(supporting(q)&&dist(q.tank,f)<=f.r)q.shield=Math.max(q.shield,1);
  delete k.field;
}

export function abilities(s:CoopSimulation,m:Member,input?:Pick<Input,'skill'|'skillAim'|'aim'>){
  const t=m.tank,k=t.kit,role=t.role,now=s.elapsed;
  if(k?.link&&now-k.last>COMBO_WINDOW&&now-k.link.at>COMBO_NOTICE)delete k.link;
  if(!k||!role||!supporting(m)||s.breakTime>0||s.opening){
    if(k){delete k.field;delete k.echo;delete k.phantom;}
    delete t.cast;return;
  }
  if(k.field&&k.field.until<=now)expire(s,m,k.field);
  if(k.echo&&k.echo.until<=now){
    strike(s,t,k.echo,k.echo.r,42*strength(k));
    delete k.echo;
  }
  if(input?.skill&&now>=k.next)cast(s,m,input.skillAim==='auto'?quickTarget(s,t):input.skillAim??input.aim);
  const active=m.powerTime>0;
  if(!active)delete k.phantom;
  else if(now>=k.power)powerPulse(s,m);
  const f=k.field;
  if(!f)return;
  const {15:first,30:second,50:legend}=k.mods;
  if(role==='guardian'&&legend!==0||role==='engineer'&&first===0){f.x=t.x;f.z=t.z;}
  if(now<k.pulse)return;
  const left=unlocked(k,s.wave,0),right=unlocked(k,s.wave,1);
  const power=strength(k)*(active?1.35:1)*(1+comboPercent(k.combo)/100);
  k.pulse=now+.65;
  const nearby=enemies(s,f,f.r);
  switch(role){
    case 'assault':{
      const hits=strike(s,t,f,f.r,(right?39:83)*power);
      if(first===0)displace(s,f,f.r+2,-.33);
      if(first===1)arcs(s,t,f,f.r,f.r+4,2,right?8:18);
      if(second===0)heal(k,t,Math.min(3,hits)*(right?2:4));
      if(second===1)chill(s,f,f.r+2,1.8);
      if(!right||now>=k.last+.92){
        if(legend===0)for(let i=1;i<=3;i++)
          strike(s,t,{x:t.x+(f.x-t.x)*i/4,z:t.z+(f.z-t.z)*i/4},1.6,17*power);
        if(legend===1)k.echo={...f,until:now+.75};
        delete k.field;
      }else k.pulse=now+.31;
      break;
    }
    case 'guardian':
      if(right)displace(s,f,f.r,.22);
      if(first===0)chill(s,f,f.r,.95);
      if(first===1)areaSupport(s,m,f,'heal');
      if(second===0)intercept(s,t,f,f.r+1,3);
      if(second===1&&nearby.length)strike(s,t,f,f.r,13*power);
      if(allies(s,m).some(q=>q.tank.role==='engineer'&&dist(q.tank,f)<7))
        for(const q of s.targetPlayers())if(barrier(s,q)===m)heal(k,q,3);
      break;
    case 'engineer':{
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
      if(first===0){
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
  const awards:[string,(m:Member)=>number][]=[
    ['Разрушитель',m=>m.damage],['Несокрушимый',m=>m.tank.kit?.saved??0],
    ['Ангел-хранитель',m=>(m.tank.kit?.repaired??0)+35*(m.rescues??0)],
    ['Орлиный глаз',m=>m.tank.kit?.assists??0],['Дирижёр',m=>m.tank.kit?.count??0]];
  const scores=new Map(players.map(m=>[m,0]));
  const lines:string[]=[];
  for(const [name,value] of awards){
    const best=Math.max(...players.map(value));
    if(best<=0)continue;
    for(const m of players)scores.set(m,scores.get(m)!+value(m)/best);
    lines.push(name+' · '+players.filter(m=>value(m)===best).map(m=>m.name).join(', ')+' · '+Math.round(best));
  }
  const top=Math.max(...scores.values());
  if(top>0)lines.unshift('MVP · '+players.filter(m=>scores.get(m)===top).map(m=>m.name).join(', '));
  return lines;
}
