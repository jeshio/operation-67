import type { Member, CoopSimulation } from './coop';
import type { Role } from './roles';
import { PAIRS } from './pairings';
import { supporting } from './squad-support';

export const duties:Record<Role,[string,string]>={
  guardian:['Защита','+1 за 20 поглощённого урона'],
  engineer:['Ремонт','+1 за 20 восстановленной брони'],
  scout:['Метка','+2 за уничтожение отмеченного врага союзником'],
  artillery:['Накрытие','+2 за попадание по трём целям основным ударом'],
  assault:['Серия','+1 за четыре прямых попадания по боссу подряд с интервалом до 1 с'],
};
export interface Contribution{
  earned:number;ready:number;threshold:number;marked:number;multi:number;record:number;
  boss:number;chain:number;lastHit:number;target:number;
}
export function contribution(m:Member){
  return m.tank.kit!.work??={earned:0,ready:0,threshold:0,marked:0,multi:0,record:0,boss:0,chain:0,lastHit:0,target:0};
}
export function reward(s:CoopSimulation,m:Member,points:number){
  if(!s.expedition||!m.tank.role||!supporting(m))return;
  const w=contribution(m);
  if(s.elapsed<w.ready)return;
  const amount=s.inPlayer(m,()=>{
    const before=s.charge;
    s.addCharge(points);
    return s.charge-before;
  });
  if(amount<=0)return;
  w.ready=s.elapsed+1;w.earned+=amount;
  s.emit('achievement',m.tank,duties[m.tank.role][0]+' +'+amount+' ⚡',undefined,{actorId:m.id,weapon:'duty',amount});
}

// Crossings during a full or active 67 are spent, never banked for a later wave.
export function supportCredit(s:CoopSimulation,m:Member){
  const k=m.tank.kit,role=m.tank.role;
  if(!k||(role!=='guardian'&&role!=='engineer'))return;
  const n=Math.floor(((role==='guardian'?k.saved:k.repaired)+1e-7)/20);
  if(n<=(k.work?.threshold??0))return;
  contribution(m).threshold=n;
  reward(s,m,1);
}
export function bossCredit(s:CoopSimulation,m:Member,id:number){
  const w=contribution(m);
  w.boss++;
  w.chain=w.target===id&&s.elapsed-w.lastHit<=1?w.chain+1:1;
  w.target=id;w.lastHit=s.elapsed;
  if(w.chain===4){w.chain=0;reward(s,m,1);}
}
export function areaCredit(s:CoopSimulation,m:Member,hits:number){
  const w=contribution(m);
  w.record=Math.max(w.record,hits);
  if(hits>=3){w.multi++;reward(s,m,2);}
}

export function personalStats(p:Member):[string,number][]{
  const k=p.tank.kit,w=k?.work;
  const stats:[string,number][]=[['Уничтожено',p.kills],['Урон',Math.round(p.damage)],['Серия',p.bestStreak],['Спасено',p.rescues??0]];
  if(!k)return stats;
  stats.push(['Защищено',Math.round(k.saved)],['Ремонт',Math.round(k.repaired)],['Помощь по меткам',k.assists],
    ['Комбо',k.count],['Заряд за роль',w?.earned??0]);
  k.pairCounts?.forEach((n,i)=>{if(n)stats.push([PAIRS[i][2],n]);});
  if(p.tank.role==='guardian')stats.push(['Отражено',k.core?.reflected??0],['Ударные волны',k.core?.waves??0]);
  if(p.tank.role==='engineer')stats.push(['Уничтожено дронами',k.flight?.kills??0],['Перехвачено',k.flight?.blocks??0]);
  if(p.tank.role==='artillery')stats.push(['Групповые удары',w?.multi??0],['Целей за удар',w?.record??0]);
  if(p.tank.role==='assault')stats.push(['Попадания по боссам',w?.boss??0]);
  if(p.tank.role==='scout')stats.push(['Точные уклонения',k.dodge?.count??0],['Добито по метке',w?.marked??0]);
  return stats;
}
