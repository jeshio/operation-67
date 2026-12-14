import { PRIZE, raceLead, catchUp, RACE, RACE_ROUTES, SUPPLY, raceCategory, raceClock, railPoint, raceLeg, raceStart, raceSupplyX,
  type RaceRecord, type RaceState } from './race';

// Guide a separated driver back to the cart until it reaches the station.
export function stationBoss(race:RaceState,player:number,position:{x:number;z:number}){
  const lane=race.lanes[player];
  if(lane===undefined)return null;
  const x=race.carts[lane].x,leg=raceLeg(x);
  const boss=race.stops[leg]?.bossId;
  if(boss==null)return null;
  if(RACE.stops[leg].x-x<=RACE.switchApproach)return boss;
  const cart=railPoint(lane,x,race.map);
  return Math.hypot(position.x-x,position.z-cart.z)<=RACE.pushRadius?boss:null;
}

export function courseHint(race:RaceState,slot:number,now:number,near:boolean,records:Record<number,RaceRecord>){
  const cart=race.carts[slot],leg=raceLeg(cart.x),at=cart.x-raceStart(leg);
  const event=RACE_ROUTES[race.map].legs[leg],left=raceSupplyX(leg)-cart.x;
  const final=leg===RACE.stops.length;
  const boost=Math.ceil(cart.boostUntil-now),guard=Math.ceil(cart.guardUntil-now);
  const distance=Math.ceil((RACE.stops[leg]?.x??RACE.finish)-cart.x);
  const meters=(final?'До финиша ':'До станции ')+distance+' м';
  const power=boost>0?'ФОРСАЖ · '+boost+' с':guard>0?'ЩИТ · '+guard+' с':'';
  const bonus=Math.round(catchUp(raceLead(race)-cart.x)*100);
  const moving=power||(bonus?'ДОГОНЯЙ +'+bonus+'%':'')||(final?'СПРИНТ':cart.moving?'В ПУТИ':'СТОП');
  if(cart.blocked)return ['ПУТЬ ЗАНЯТ','Освободи рельсы перед тележкой'];
  if(!near)return ['К ТЕЛЕЖКЕ','Веди свою тележку сбоку'];
  const best=cart.startX===RACE.start?records[raceCategory(race)]:undefined;
  if(best&&leg===0&&at<3)return [moving,'Личный рекорд · '+raceClock(best.ms)];
  const split=cart.splits.length-1;
  if(split>=0&&best&&at<4){
    const delta=cart.splits[split]-best.splits[split]/1000;
    if(Math.abs(delta)<.05)return [moving,'В темпе личного рекорда'];
    return [moving,(delta<0?'Быстрее рекорда на ':'Отставание от рекорда ')+Math.abs(delta).toFixed(1)+' с'];
  }
  if(!cart.kits[leg]&&left<=13&&left>=-RACE.pushRadius){
    const status=left>RACE.pushRadius?'ВЫБОР · '+Math.ceil(left)+' м':'ВЫБЕРИ БОНУС';
    return [status,'Наедь на ϟ для форсажа или + для ремонта'];
  }
  if(race.field>1&&race.prizes[leg]===null&&race.stops[leg].openAt===null&&at>=PRIZE.offset-PRIZE.reach&&at<=PRIZE.offset+3){
    return [moving,'★ Форсаж в центре · один на всех'];
  }
  if(at>=25&&at<=69){
    if(event==='raid'&&at<=46)return ['ЗАСАДА',at<38?'Скоро атака с тыла':'Враги за тележкой'];
    if(event==='fall')return ['ОБВАЛ',at<34?'Впереди камнепад':'Уйди из красных кругов'];
    if(event==='express')return [at<32?'РАЗГОН ВПЕРЕДИ':'ЭКСПРЕСС','Держись рядом · скорость +55%'];
    if(event==='chain'){
      const ready=cart.streak>=4;
      return [ready?'РАЗГОН +40%':'БЕЗ ОСТАНОВОК',ready?'Не отходи от тележки':
        'Едь без пауз · '+cart.streak.toFixed(1)+' / 4 с'];
    }
  }
  if(final)return [moving,meters];
  if(boost>0)return [moving,'Тележка быстрее на 50%'];
  if(guard>0)return [moving,'Ремонт до +'+SUPPLY.repair+' брони'];
  return [moving,cart.moving?meters:'Встань сбоку от тележки'];
}
