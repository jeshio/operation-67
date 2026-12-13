import { ENEMY_META,type EnemyKind } from './config';
import type { Simulation,Enemy,Point,Tank } from './simulation';

const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
export type Formation='rush'|'hunt'|'siege'|'watch'|'scatter';
const responses:Record<Formation,string>={
  scatter:'Стрелки расходятся · не стойте одной группой',
  rush:'Лёгкие машины рвутся к артиллерии',
  hunt:'Обходчики ищут инженеров без прикрытия',
  siege:'Миномётчики следят за скоплениями у щита',
  watch:'Опытные разведчики распознают копии',
};

// A visible response to the current team, never a permanent stat penalty.
export function formation(crew:Tank[]):Formation|undefined{
  let assault=0,scout=0,guardian=false,engineer=false,artillery=false;
  for(const t of crew)if(t.hp>0&&!t.netInactive){
    if(t.role==='assault')assault++;
    if(t.role==='scout')scout++;
    guardian ||= t.role==='guardian';
    engineer ||= t.role==='engineer';
    artillery ||= t.role==='artillery';
  }
  if(assault>=2)return 'scatter';
  if(scout>=2)return 'watch';
  if(guardian&&crew.length>=2)return 'siege';
  if(engineer&&crew.length>=2)return 'hunt';
  if(artillery)return 'rush';
}
export function responseHint(s:Simulation){
  if(!s.expedition||s.expedition.eclipse||s.wave<16||s.breakTime||s.phase!=='playing'||s.elapsed-s.expedition.started>5)return;
  const mode=formation(s.allies??[s.player]);
  return mode?responses[mode]:undefined;
}
export function priority(e:Enemy,t:Tank,visible:Tank[],mode?:Formation){
  let cost=distance(e,t);
  if(!mode)return cost;
  if((mode==='hunt'||mode==='siege')&&e.kind==='flanker'&&t.role==='engineer'&&
    !visible.some(q=>q.role==='guardian'&&distance(q,t)<6))cost-=8;
  if(mode==='rush'&&(e.kind==='light'||e.kind==='flanker')&&t.role==='artillery')cost-=7;
  if(mode==='siege'&&e.kind==='mortar'){
    for(const q of visible)if(q!==t&&distance(q,t)<5)cost-=5;
  }
  return cost;
}

const prompts:Partial<Record<EnemyKind,readonly [string,string]>>={
  saw:['КЛЕЩИ · ВЫЙДИ ИЗ КРУГА',''],
  squall:['ВЕЕР · МЕЖДУ ЛУЧАМИ',''],
  barrier:['ЗАСЛОН · ЗАЙДИ ЗА СПИНУ',''],
  drill:['РАЗЛОМ · ВБОК','КРЕСТ · ЗА УКРЫТИЕ'],
  hail:['ГРАД · РАССЫПЬТЕСЬ','ЛИВЕНЬ · СМЕНИ КУРС'],
  factory:['СБОРКА · УЙДИ ОТ ЗАВОДА','КОНВЕЙЕР · В ЦЕНТР'],
  citadel:['ЗАТВОР · ИЩИ ПРОСВЕТ','КОЛЬЦО · СБЛИЖАЙСЯ'],
};
export function trialHint(e:Enemy,now:number){
  if(e.trial&&(e.trialUntil??0)>now)return prompts[e.kind]?.[e.trial-1];
}

// Stagger simultaneous thresholds so a paired encounter always leaves a way out.
export function trial(s:Simulation,e:Enemy){
  if(!s.expedition||s.expedition.eclipse||s.wave<15||!prompts[e.kind]||e.hp<=0)return;
  const mini=ENEMY_META[e.kind].tier==='mini';
  const stage=!mini&&s.wave>=30&&e.hp<=.3*e.maxHp?2:e.hp<=(mini ? .5 : .7)*e.maxHp?1:0;
  if(!stage||(e.trial??0)>=stage||s.enemies.some(q=>q!==e&&(q.trialUntil??0)>s.elapsed))return;
  const players=s.targetPlayers();
  if(!players.length)return;
  const target=players.reduce((a,b)=>distance(a,e)<distance(b,e)?a:b);
  const angle=Math.atan2(target.x-e.x,target.z-e.z);
  const radius=(a:number,r:number)=>({x:e.x+Math.sin(a)*r,z:e.z+Math.cos(a)*r});
  const circle=(p:Point,r:number,delay=1.6)=>s.addHazard(e,p,r,delay,mini?13:18);
  const ray=(a:number,delay:number,len:number,width=.65)=>s.addHazard(e,e,width,delay,mini?14:21,'line',a,len,true);
  e.trial=stage;
  e.trialUntil=s.elapsed+2.35;
  s.emit('phase',e,trialHint(e,s.elapsed),'enemy',{tier:ENEMY_META[e.kind].tier,weapon:e.kind});
  switch(e.kind){
    case 'saw':
      circle(e,3.8,1.35);circle(target,2,2);
      break;
    case 'squall':
      for(let i=-2;i<=2;i++)ray(angle+i*.55,1.6,14,.45);
      break;
    case 'barrier':
      for(let i=-1;i<=1;i++)circle(radius(e.angle+i*.84,3.4),1.85);
      break;
    case 'drill':
      if(stage===1)ray(angle,1.55,19,1.45);
      else for(let i=0;i<4;i++)ray(angle+i*Math.PI/2,1.7,16,.8);
      break;
    case 'hail':{
      const positions:Point[]=[];
      for(const q of players){
        if(positions.some(p=>distance(p,q)<4))continue;
        positions.push(q);circle(q,2.4);
        if(stage===2)circle({x:q.x+4*Math.sin(q.bodyAngle),z:q.z+4*Math.cos(q.bodyAngle)},1.85,2.2);
      }
      break;
    }
    case 'factory':
      if(stage===1){
        circle(e,4.6,1.9);s.queueEnemy('medic');
      }else{
        for(let i=0;i<6;i++)circle(radius(i*Math.PI/3,6),2.1,1.85);
        s.queueEnemy('flanker');
      }
      break;
    case 'citadel':
      if(stage===1){
        for(let i=0;i<6;i++)ray(angle+i*Math.PI/3,1.95,21,.58);
      }else{
        for(let i=0;i<8;i++)circle(radius(angle+i*Math.PI/4,7),2.35,2.15);
        circle(target,1.8,1.35);
      }
  }
}
