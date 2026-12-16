import type { CoopSimulation } from './coop';
import type { Enemy, Hazard, Point, Tank } from './simulation';
import { CONFIG as C } from './config';
import { NET } from './net/config';
import { hasModule, tankStats } from './modules';
import { hasTalent, powerBonus, repairRadius, shieldRadius } from './roles';
import { RESCUE } from './tactics';
import { protector } from './squad-support';
import { barrier, beginSkill, kit, strength, type Zone } from './skills';
import { playerMuzzle } from './artillery';
import { muzzles } from './weapons';

const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
const awake=(q:Enemy)=>q.hp>0&&q.shade?.type==='echo'&&q.state!=='windup';
const crew=(s:CoopSimulation)=>s.enemies.filter(awake);
const nearest=<T extends Point>(p:Point,targets:T[])=>targets.slice().sort((a,b)=>dist(p,a)-dist(p,b));
const heal=(e:Enemy,value:number)=>{if(e.hp>0)e.hp=Math.min(e.maxHp,e.hp+value);};
const charge=(e:Enemy,n:number)=>{
  const m=e.shade!;
  if(!m.power&&!m.primeUntil)m.charge=Math.min(C.power.max,(m.charge??0)+n);
};
const clock=(s:CoopSimulation)=>s.expedition!.eclipse!.ticks/NET.tickRate;
const marked=(s:CoopSimulation,t:Tank)=>{
  const mark=s.expedition!.eclipse!.marked;
  return mark?.id===t.id&&mark.until>clock(s);
};
function mark(s:CoopSimulation,t:Tank){
  s.expedition!.eclipse!.marked={id:t.id,until:clock(s)+3,echo:true};
}

// Copy only permanent choices. No player cooldowns, live zones, scores or references.
export function equipEcho(e:Enemy,t:Tank,now:number,countdown:number,index:number,size:number){
  e.role=t.role??'assault';
  e.modules=t.modules?.slice();e.talents=t.talents?.slice();e.tactic=t.tactic;
  const k=kit(),original=t.kit;
  if(original){
    k.spec=original.spec;k.mods={...original.mods};k.learned=original.learned.slice();
    k.mastery=[...original.mastery];k.bonus=original.bonus;
  }
  k.next=now+countdown+1+index*.85;
  e.kit=k;
  // A short duel can still reach its first 67. Later casts start empty.
  e.shade!.charge=48-index*5;
  e.shade!.special=countdown+1.5+index*.5;
  e.hp=e.maxHp=tankStats(e).maxHp*(3+size*.5);
}

// An engineer can save a partner during its own 67. Resolve before awarding a kill.
export function rescueEcho(s:CoopSimulation,e:Enemy){
  if(e.hp>0||e.shade?.type!=='echo'||e.shade.rescued)return false;
  const medic=s.enemies.find(q=>q!==e&&awake(q)&&q.role==='engineer'&&q.shade!.power);
  if(!medic)return false;
  e.shade.rescued=true;e.hp=RESCUE.hp;e.shade.shieldUntil=s.elapsed+1;
  s.emit('heal',e,undefined,'enemy',{source:medic.id,target:e.id,amount:RESCUE.hp});
  return true;
}

// Only the strongest nearby defence applies. Four guardians cannot stack immunity.
export function echoArmor(s:CoopSimulation,e:Enemy){
  let factor=hasTalent(e,'plating') ? .88 : 1;
  if((e.shade!.shieldUntil??0)>s.elapsed)factor=.5;
  for(const q of s.enemies){
    if(!awake(q))continue;
    const f=q.kit?.field;
    if(q.role==='guardian'){
      if(q!==e&&dist(q,e)<shieldRadius(q))factor=Math.min(factor,q.shade!.power ? .38 : .85);
      if(f&&f.until>s.elapsed&&dist(f,e)<=f.r)factor=Math.min(factor,.56);
    }
    if(q.role==='scout'&&q.kit?.mods[50]===0&&f&&f.until>s.elapsed&&dist(f,e)<=f.r)factor=Math.min(factor,.7);
  }
  return factor;
}

// Called after dash, dome and personal protection. A blocked attack cannot freeze or mark.
export function echoHit(s:CoopSimulation,t:Tank,source:number,weapon:string|undefined,value:number){
  const e=s.enemies.find(q=>q.id===source&&awake(q));
  if(!e)return value;
  const k=e.kit!;
  const bonus=marked(s,t)&&e.role!=='scout'?1.2:1;
  if(weapon==='echo-scout')mark(s,t);
  if(weapon==='drain')heal(e,3);
  if(weapon==='salvo'){
    if((t.chilled??0)>s.elapsed){value*=1.5;delete t.chilled;}
    if(k.mods[30]===0)heal(e,4);
    if(k.mods[30]===1)t.chilled=s.elapsed+1.3;
  }
  if(weapon==='ice'||weapon==='storm'&&k.spec!==undefined)t.chilled=s.elapsed+1.25;
  charge(e,1+(hasTalent(e,'spark')?1:0));
  return value*bonus;
}

function zone(s:CoopSimulation,e:Enemy,p:Point,r:number,delay:number,damage:number,tag?:Hazard['echo']){
  const h=s.addHazard(e,p,r,delay,damage);
  if(h&&tag)h.echo=tag;
}
function intercept(s:CoopSimulation,e:Enemy,f:Point,r:number,n:number){
  s.bullets=s.bullets.filter(b=>{
    if(n<=0||b.owner==='enemy'||dist(b,f)>r)return true;
    n--;s.emit('shield',b,undefined,'enemy',{source:e.id});return false;
  });
}
function exposed(s:CoopSimulation,id:number){
  const m=s.members.get(id)!;
  return !m.shield&&!m.dashTime&&!m.powerTime&&!barrier(s,m.tank)&&!protector(s.members.values(),m)?.powerTime;
}
function push(s:CoopSimulation,p:Point,r:number,amount:number){
  for(const m of s.members.values()){
    const t=m.tank,d=dist(p,t);
    if(!m.present||t.hp<=0||d>r||d<.01||!exposed(s,m.id)||!s.lineOfSight(p,t))continue;
    const step=amount/Math.max(1,d);
    s.move(t,(t.x-p.x)*step,(t.z-p.z)*step,C.player.radius);
  }
}
function chill(s:CoopSimulation,p:Point,r:number){
  for(const m of s.members.values())if(m.present&&m.tank.hp>0&&dist(p,m.tank)<=r&&exposed(s,m.id)&&s.lineOfSight(p,m.tank))
    m.tank.chilled=Math.max(m.tank.chilled??0,s.elapsed+.9);
}

function cast(s:CoopSimulation,e:Enemy,t:Tank,team:Enemy[],targets:Tank[],damage:number){
  const now=s.elapsed,k=e.kit!,role=e.role!;
  const support=role==='engineer'||role==='guardian';
  const ally=team.slice().sort((a,b)=>a.hp/a.maxHp-b.hp/b.maxHp)[0];
  beginSkill(e,support?ally:t,now,s.wave,true);
  k.last=k.pulse=now;k.combo=1;
  const chain=new Map(team.filter(q=>dist(q,e)<14&&now-q.kit!.last<=4).map(q=>[q.role,q]));
  chain.set(role,e);
  charge(e,k.mastery[2]);
  for(const q of chain.values()){
    const other=q.kit!,extra=chain.size-other.combo;
    if(extra<=0)continue;
    if(other.combo===1)other.count++;
    other.combo=chain.size;
    charge(q,extra*2);
  }
  const f=k.field!;
  s.emit('warning',e,undefined,'enemy',{source:e.id,weapon:'echo-'+role});
  if(role==='scout')mark(s,t);
  if(role!=='assault')return;
  // The salvo locks once. Later rounds never follow a dodging driver.
  const power=strength(k)*(k.combo>1?1.15:1)*damage;
  const count=k.spec===undefined?1:3;
  const from=muzzles({...e,recoil:1})[0];
  e.recoil=1;
  for(let i=0;i<count;i++){
    const h=s.launchArtillery(e.id,from,f,{style:'rocket',radius:f.r*.78,duration:1.04+.32*i,damage:power*(count===1?1.05:.45)});
    if(h)h.echo='salvo';
  }
  f.until=now+1.08+.32*(count-1);
  if(k.mods[15]===0)push(s,f,f.r+1,-.65);
  if(k.mods[15]===1)for(const q of targets.filter(q=>dist(f,q)>f.r&&dist(f,q)<f.r+4).slice(0,2))
    zone(s,e,q,1.1,1.32,power*.32);
  if(k.mods[50]===0)for(let i=1;i<=3;i++)
    zone(s,e,{x:e.x+(f.x-e.x)*i/4,z:e.z+(f.z-e.z)*i/4},1.25,.84+.11*i,power*.42);
  if(k.mods[50]===1)zone(s,e,f,f.r*.78,f.until-now+.75,power*.66,'salvo');
}

function fieldPulse(s:CoopSimulation,e:Enemy,f:Zone,targets:Tank[],damage:number){
  const k=e.kit!,now=s.elapsed;
  const {15:first,30:second,50:legend}=k.mods;
  if(e.role==='guardian'&&legend!==0||e.role==='engineer'&&first===0){f.x=e.x;f.z=e.z;}
  if(now>=f.until){
    if(e.role==='guardian'&&legend===1)for(const q of crew(s))if(dist(q,f)<=f.r)q.shade!.shieldUntil=now+1;
    delete k.field;return;
  }
  if(e.role==='assault'||now<k.pulse)return;
  k.pulse=now+.9;
  const team=crew(s),nearby=team.filter(q=>dist(q,f)<=f.r);
  const power=strength(k)*(k.combo>1?1.15:1)*(e.shade!.power?1.2:1);
  const foes=nearest(f,targets);
  switch(e.role){
    case 'guardian':
      if(k.spec!==undefined)push(s,f,f.r,.42);
      if(first===0)chill(s,f,f.r);
      if(first===1||team.some(q=>q.role==='engineer'&&dist(q,f)<7))for(const q of nearby)heal(q,3);
      if(second===0)intercept(s,e,f,f.r+1,2);
      if(second===1&&foes[0]&&dist(foes[0],f)<f.r)zone(s,e,foes[0],1.6,.9,damage*.44*power);
      break;
    case 'engineer':{
      for(const q of nearby){
        if(team.find(a=>a.role==='engineer'&&a.kit!.field&&dist(q,a.kit!.field)<=a.kit!.field.r)===e)
          heal(q,(k.spec===undefined?3:6)*power+(hasTalent(e,'patch')?1:0));
        if(legend===0)q.shade!.special-=.35;
      }
      if(second===0)intercept(s,e,f,f.r,2);
      if(second===1)chill(s,f,f.r+1);
      const n=legend===1?2:k.spec!==undefined||k.combo>1?1:0;
      for(const q of foes.filter(q=>dist(q,f)<8).slice(0,n))zone(s,e,q,1.1,.95,damage*.45*power);
      break;
    }
    case 'scout':
      if(k.spec!==undefined)chill(s,f,f.r);
      if(first===1)intercept(s,e,f,f.r,3);
      if(second===1)for(const q of nearby)heal(q,2);
      if(legend===1)push(s,f,f.r+2,-.44);
      if(first===0&&f.until-now<=1.65){
        zone(s,e,f,f.r*.8,Math.max(.92,f.until-now),damage*power);
        k.pulse=f.until;
      }
      break;
    case 'artillery':{
      const target=foes[0];
      if(first===0&&target&&dist(target,f)<8){
        const scale=Math.min(1,1.6/Math.max(.01,dist(target,f)));
        f.x+=(target.x-f.x)*scale;f.z+=(target.z-f.z)*scale;
      }
      if(first===1)push(s,f,f.r+1,-.44);
      if(second===0)for(const q of nearby)heal(q,3);
      if(second===1){
        const outer=foes.find(q=>dist(q,f)>f.r&&dist(q,f)<f.r+5);
        if(outer)zone(s,e,outer,1.25,1,damage*.4*power);
      }
      zone(s,e,f,Math.min(3.2,f.r*.66),1.1,damage*.42*power,'storm');
      const focus=foes.find(q=>marked(s,q)&&dist(q,f)<10);
      if(focus&&k.spec!==undefined)zone(s,e,focus,1.4,1.15,damage*.45*power,'ice');
      k.pulse=now+1.2;
      break;
    }
  }
}


// A visible wind-up and one shared slot prevent four simultaneous ultimates.
export const ECHO_WARNING=1.6;
function surge(s:CoopSimulation,e:Enemy,dt:number,targets:Tank[],damage:number){
  const m=e.shade!,k=e.kit!,now=s.elapsed;
  if(!m.power){
    delete k.phantom;
    charge(e,dt*(5+(hasModule(e,'capacitor')?1:0)));
    if(m.primeUntil!==undefined){
      if(now<m.primeUntil)return;
      delete m.primeUntil;
      m.charge=0;m.power=3.25+powerBonus(e)*.5;k.power=now;
      k.next=Math.min(k.next,now+.65);
      s.emit('phase',e,undefined,'enemy',{source:e.id,weapon:'echo-67'});
      if(e.role==='engineer')for(const q of crew(s))heal(q,hasTalent(e,'reboot')?32:18);
      if(e.role==='scout'&&targets.length)mark(s,targets[0]);
    }else{
      if(m.charge===C.power.max&&targets.length&&!crew(s).some(q=>q.shade!.primeUntil||q.shade!.power)){
        m.primeUntil=now+ECHO_WARNING;
        s.emit('warning',e,undefined,'enemy',{source:e.id,weapon:'echo-67'});
      }
      return;
    }
  }
  if(now<k.power)return;
  k.power=now+1.25;
  const evolved=k.spec!==undefined;
  const strong=targets.slice().sort((a,b)=>b.hp-a.hp)[0];
  switch(e.role){
    case 'artillery':
      if(strong&&dist(strong,e)<24){
        zone(s,e,strong,2.4,1.15,damage*strength(k),evolved?'ice':undefined);
        if(evolved)for(const t of nearest(strong,targets).filter(t=>t!==strong&&dist(t,strong)<9).slice(0,2))
          zone(s,e,t,1.35,1.28,damage*.46,'ice');
      }
      break;
    case 'assault':
      if(!evolved)return;
      if(targets.some(t=>dist(t,e)<4)){
        zone(s,e,e,3.2,.95,damage*.55,'drain');
      }
      if(strong&&dist(e,strong)<17)zone(s,e,strong,1.9,1,damage*.66,'salvo');
      break;
    case 'guardian':
      if(evolved){
        intercept(s,e,e,8,4);
        push(s,e,6,.72);
        if(targets.some(t=>dist(t,e)<6))zone(s,e,e,3.2,1.15,damage*.55);
      }
      break;
    case 'engineer':
      if(evolved){
        heal(crew(s).sort((a,b)=>a.hp/a.maxHp-b.hp/b.maxHp)[0],8);
        for(const t of nearest(e,targets).filter(t=>dist(e,t)<14).slice(0,3))
          zone(s,e,t,1.2,.96,damage*.42);
      }
      break;
    case 'scout':
      if(evolved){
        chill(s,e,8);
        const f=k.phantom??={x:e.x,z:e.z,r:4,until:now+m.power};
        if(targets.some(t=>dist(t,f)<f.r))zone(s,e,f,3,1,damage*.72);
      }
      break;
  }
}

function fire(s:CoopSimulation,e:Enemy,t:Tank,d:number,damage:number,pace:number){
  const k=e.kit!,role=e.role!,stats=tankStats(e);
  const powered=!!e.shade!.power;
  const haste=s.enemies.some(q=>q!==e&&awake(q)&&q.role==='guardian'&&q.shade!.power&&dist(e,q)<shieldRadius(q));
  const rate=pace*(haste?1.15:1);
  const hit=damage*stats.damage/C.player.damage;
  if(role==='artillery'){
    if(d>17)return;
    e.recoil=1;
    const r=hasTalent(e,'eye')?3.25:2.6;
    const h=s.launchArtillery(e.id,playerMuzzle(e),t,{style:'shell',radius:r,duration:1.15,damage:hit*1.24});
    if(h&&k.mods[50]===1)h.echo='ice';
    if(h&&hasTalent(e,'rain'))zone(s,e,t,r,1.46,hit*.38);
    if(h&&k.mods[50]===0&&k.field&&dist(t,k.field)<k.field.r)zone(s,e,t,r*1.18,1.67,hit*.46);
    e.cooldown=Math.max(1.48,stats.cooldown*8/rate);
    return;
  }
  if(!s.lineOfSight(e,t)||d>(role==='guardian'?11:15))return;
  const twin=powered&&role==='assault';
  const tips=muzzles({...e,recoil:1},twin);
  const speed=({assault:11,guardian:8,engineer:10,scout:14}[role])*stats.bulletSpeed/24;
  const shot=(angle:number,scale:number,tip=tips[0])=>
    s.shoot(e,'enemy',hit*scale,twin,'echo-'+role,angle,undefined,{...tip,speed});
  switch(role){
    case 'assault':
      for(const tip of tips)shot(e.angle,twin ? .45 : .62,tip);
      e.burst=e.burst?0:1;
      e.cooldown=e.burst ? .23 : stats.cooldown*5/(rate*(twin?1.6:k.spec!==undefined&&e.hp<e.maxHp*.4?1.2:1));
      break;
    case 'guardian':
      for(const a of [-.32,0,.32])shot(e.angle+a,.78);
      e.cooldown=stats.cooldown*7/rate;
      break;
    case 'engineer':
      shot(e.angle,.85);
      if(k.field&&dist(k.field,t)<12&&s.lineOfSight(k.field,t)){
        const f=k.field;
        shot(Math.atan2(t.x-f.x,t.z-f.z),.43,{x:f.x,z:f.z,y:1,barrel:0});
      }
      e.cooldown=stats.cooldown*5.7/rate;
      break;
    case 'scout':
      shot(e.angle,.65);
      e.cooldown=stats.cooldown*4.6/rate;
      break;
  }
  if(!e.burst)e.cooldown=Math.max(.65,e.cooldown);
}

export function updateEcho(s:CoopSimulation,e:Enemy,dt:number,targets:Tank[],damage:number,pace:number){
  const k=e.kit!,m=e.shade!,now=s.elapsed;
  if(e.hp<e.maxHp){
    const medic=s.enemies.find(q=>q!==e&&awake(q)&&q.role==='engineer'&&dist(q,e)<=repairRadius(q)&&s.lineOfSight(e,q));
    if(medic)heal(e,dt*(hasTalent(medic,'patch')?2:1));
  }
  const live=targets.filter(t=>t.hp>0);
  const t=live.find(q=>marked(s,q))??live.find(q=>q.id===m.original&&dist(q,e)<17)??nearest(e,live)[0];
  surge(s,e,dt,live,damage);
  if(k.field)fieldPulse(s,e,k.field,live,damage);
  if(!t)return;
  const role=e.role!,stats=tankStats(e),d=dist(e,t);
  const range=role==='artillery'?13:role==='guardian'?5:role==='engineer'?10:7;
  const goal=role==='scout'&&d>8?s.flank(e,t):t;
  const sight=s.lineOfSight(e,t);
  const mobile=role==='scout'&&m.power;
  if(d>range||role!=='artillery'&&!sight)
    s.steer(e,goal,dt,stats.speed*.63*Math.min(1.6,pace)*(mobile?1.45:1));
  if(m.special<=0&&sight&&d<13&&!m.primeUntil&&!e.knockback){
    const side=e.id%2?1:-1;
    const a=Math.atan2(t.x-e.x,t.z-e.z)+side*Math.PI/2;
    e.knockback={x:Math.sin(a)*11,z:Math.cos(a)*11,remaining:.18,source:e.id};
    if(role==='scout'&&!e.extraDash){e.extraDash=true;m.special=.65;charge(e,hasTalent(e,'reflex')?5:1);}
    else{delete e.extraDash;m.special=stats.dashCooldown+2;}
  }
  e.angle=Math.atan2(t.x-e.x,t.z-e.z);
  if(!k.field&&now>=k.next&&d<=17&&!m.primeUntil){
    const team=crew(s);
    if(!team.some(q=>q!==e&&now-q.kit!.last<.65)){
      cast(s,e,t,team,live,damage);
      if(k.field)fieldPulse(s,e,k.field,live,damage);
    }
  }
  if(e.cooldown<=0&&!m.primeUntil)fire(s,e,t,d,damage,Math.min(1.7,pace));
}
