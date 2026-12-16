import { sheltered } from './wall';
import type {Role} from './roles';
import type {CoopSimulation,Member} from './coop';
import type {Point,Tank} from './simulation';
import {supporting,markedUntil} from './squad-support';
import {isHidden,echoWaiting} from './eclipse';
import {COMBO_WINDOW} from './combo';

// Stable indices are also used for the ten end-of-match counters.
// The first role owns the effect regardless of cast order.
export const PAIRS=[
  ['guardian','engineer','Ремонтный рубеж','Стена чинит танки за ней',0x68ffbb],
  ['guardian','artillery','Электрополе','Гроза у стены бьёт током',0x62dfff],
  ['scout','guardian','Щит копии','Копия укрывает танки рядом',0x8cafff],
  ['engineer','artillery','Грозовые дроны','Дроны вызывают молнии',0xffbd66],
  ['scout','engineer','Ремонтная копия','Копия чинит союзников',0xa7ffcc],
  ['artillery','scout','Цепная молния','Разряды по отмеченным врагам',0xd79eff],
  ['assault','guardian','Пробитие','Из-за стены можно пробить две цели',0x5fbbff],
  ['assault','engineer','Ускорение','Темп огня Штурмовика +20%',0xffe379],
  ['assault','scout','Взрыв метки','Залп взрывает метку',0xff80b8],
  ['assault','artillery','Раскол льда','Гроза замораживает цели для залпа',0x8bfff8],
] as const satisfies readonly (readonly [Role,Role,string,string,number])[];
export type Bond=Point&{index:number;mate:number;until:number;next:number};
export function pairIndex(a:Role,b:Role){
  return PAIRS.findIndex(([x,y])=>x===a&&y===b||x===b&&y===a);
}
export function pairUp(s:CoopSimulation,a:Member,b:Member){
  const index=pairIndex(a.tank.role!,b.tank.role!);
  if(index<0)return;
  const [role,,name]=PAIRS[index];
  const [owner,mate]=a.tank.role===role?[a,b]:[b,a];
  const k=owner.tank.kit!,other=mate.tank.kit!;
  // The four-second combo window includes the tick when a field expires.
  const anchor=index===1||index===9?other:k;
  const center=anchor.field??anchor.lastAim??owner.tank;
  k.bonds=(k.bonds??[]).filter(x=>x.index!==index&&x.until>s.elapsed);
  k.bonds.push({index,mate:mate.id,x:center.x,z:center.z,until:s.elapsed+COMBO_WINDOW,next:s.elapsed+(index===8?.3:.35)});
  for(const kit of [k,other]){
    (kit.pairCounts??=Array(PAIRS.length).fill(0))[index]++;
    kit.recentPair={index,at:s.elapsed};
  }
  s.emit('achievement',owner.tank,name,undefined,{actorId:owner.id,target:mate.id,weapon:'pair',amount:index});
  if(index===9){
    // If Salvo landed first, give the incoming Storm its own shatter pulse.
    for(const e of s.enemies.slice())if(e.hp>0&&!isHidden(e)&&!echoWaiting(e)&&near(center,e,other.field?.r??4)){
      e.chilled=Math.max(e.chilled??0,s.elapsed+1.5);
      if(!k.field)s.hurtEnemy(e,24,center,'roma',owner.id,'ice',false);
    }
  }
}
const near=(p:Point,q:Point,r:number)=>Math.hypot(p.x-q.x,p.z-q.z)<=r;
export function partner(s:CoopSimulation,t:Tank,index:number){
  const b=t.kit?.bonds?.find(b=>b.index===index&&b.until>s.elapsed);
  if(!b)return;
  const m=s.members.get(b.mate);
  if(m&&m.tank.role===PAIRS[index][1]&&supporting(m))return m;
}
export function shieldFire(s:CoopSimulation,t:Tank){
  const g=partner(s,t,6)?.tank;
  if(!g)return false;
  return sheltered(g,t,s.elapsed);
}
export function copyShield(s:CoopSimulation,m:Member,t:Tank){
  if(m.tank.role!=='scout'||!supporting(m))return;
  const bond=m.tank.kit?.bonds?.find(b=>b.index===2);
  if(bond&&near(t,bond,2.5))return partner(s,m.tank,2);
}

export function advancePairs(s:CoopSimulation,m:Member){
  const t=m.tank,k=t.kit;
  if(!k?.bonds)return;
  if(!supporting(m)||s.breakTime||s.opening){delete k.bonds;return;}
  for(let i=k.bonds.length-1;i>=0;i--){
    const b=k.bonds[i],other=partner(s,t,b.index);
    if(!other){k.bonds.splice(i,1);continue;}
    if(s.elapsed<b.next||b.index===2||b.index===6||b.index===7||b.index===9)continue;
    b.next=s.elapsed+1;
    const field=other.tank.kit?.field;
    const shield=k.mods[50]===0&&k.field?k.field:t;
    if(b.index===0||b.index===4){
      for(const ally of s.targetPlayers())if(b.index===0?sheltered(t,ally,s.elapsed):near(b,ally,3)){
        const value=Math.min(3,ally.maxHp-ally.hp);
        ally.hp+=value;other.tank.kit!.repaired+=value;
      }
      continue;
    }
    const enemies=s.enemies.filter(e=>e.hp>0&&!isHidden(e)&&!echoWaiting(e));
    const hit=(p:Point,r:number,value:number)=>{
      for(const e of enemies)if(e.hp>0&&near(p,e,r))s.hurtEnemy(e,value,p,'roma',t.id,'pair',false);
    };
    if(b.index===1){
      const storm=field??b;
      if(k.field?.wall&&near(shield,storm,k.field.r))hit(storm,4,11);
    }else if(b.index===3){
      const target=enemies.find(e=>near(t,e,11)&&s.lineOfSight(t,e));
      if(target){
        hit(target,1.4,14);
        s.emit('scenery',target,undefined,'event',{weapon:'lightning',actorId:t.id,blastRadius:1.4});
      }
    }else if(b.index===5){
      const targets=enemies.filter(e=>near(t,e,24)&&markedUntil(other,e.id)>s.elapsed).slice(0,4);
      for(const e of targets)hit(e,1,12);
      if(targets.length)s.emit('scenery',targets[0],undefined,'event',{weapon:'lightning',actorId:t.id,
        blastRadius:1.2,impacts:targets.slice(1).map(({x,z})=>({x,z}))});
    }else if(b.index===8){
      const target=enemies.find(e=>near(b,e,3)&&markedUntil(other,e.id)>s.elapsed);
      if(target){
        hit(target,3,35);b.until=s.elapsed;
        s.emit('explode',target,undefined,'splash',{source:t.id,weapon:'pair',blastRadius:3});
      }
    }
  }
  if(!k.bonds.length)delete k.bonds;
}
