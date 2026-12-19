import { polarFreight, worksFreight } from './arenas';
import { CONFIG, ENEMY_META, type Obstacle } from './config';
import type { Simulation, Point, GameEvent, Tank } from './simulation';
import { segmentCircle } from './tank-shape';
import { frontLifetime, frontRadius, maxFronts, travelTime, type FortressFront } from './fortress-front';
import { nearBlock, PANEL_RADIUS, PANEL_TIME, streetPlan } from './world-layout';

export type WorldLife={
  key:number;seed:number;age:number;
  fallen:number[];damaged:number[];opened:number[];
  holds:{gate:number;time:number}[];
  traces:(Point&{at:number;wreck:boolean})[];
  fronts?:FortressFront[];
  alarm:number;
};
export function aliveWorld(key:number,seed:number):WorldLife {
  return {key,seed:seed>>>0,age:0,fallen:[],damaged:[],opened:[],holds:[],traces:[],alarm:-10};
}

// A round has its own permutation. Do not consume any random numbers used by enemy spawns.
export const incidents=[
  [['crack','Тонкий лёд'],['blizzard','Метель'],['slide','Ледяная дорожка']],
  [['outage','Отключение света'],['search','Прожекторы'],['traffic','Зелёный коридор']],
  [['steam','Выброс пара'],['pump','Остановка насосов'],['flare','Факельная вспышка']],
  [['belt','Конвейер'],['lift','Цех открывается'],['press','Работает пресс']],
  [['aurora','Полярное сияние'],['pulse','Магнитная буря'],['radar','Сбой станции']],
  [['crane','Перестановка груза'],['tide','Прилив'],['dock','Погрузка']],
  [['logs','Катятся брёвна'],['wind','Ветер валит деревья'],['timber','Расчистка просеки']],
  [['quake','Обвал'],['carts','Вагонетки'],['tunnel','Открывается штольня']],
  [['launch','Старт ракеты'],['purge','Продувка двигателей'],['strip','Взлётная полоса']],
] as const;
export type Incident=typeof incidents[number][number][0];
const boost=new Set<Incident>(['slide','traffic','belt','aurora','strip','carts','search','flare','dock']);
const passage=new Set<Incident>(['lift','tunnel','timber','crane','wind']);
export const ZONE_RADIUS=2.55;
export function incident(life:WorldLife){
  const at=life.age-11;
  if(at<0||at%34>=15||life.key>=19)return;
  const n=Math.floor(at/34),phase=at%34-4;
  const {district,sites}=streetPlan(life.key);
  const [kind,name]=incidents[district][((life.seed%3)+n*(1+(life.seed%2)))%3];
  const i=sites.length>2?2*((n+(life.seed>>>3))%2):0;
  const effect=passage.has(kind)?'open':boost.has(kind)?'fast':'slow';
  return {kind,name,phase,effect,sites:sites.slice(i,i+2),n};
}
export function terrainSpeed(life:WorldLife|undefined,p:Point){
  if(!life)return 1;
  const action=incident(life);
  if(!action||action.phase<0)return 1;
  if(!action.sites.some(q=>d2(p,q)<ZONE_RADIUS**2))return 1;
  return action.effect==='slow' ? .74 : 1.27;
}
const d2=(a:Point,b:Point)=>(a.x-b.x)**2+(a.z-b.z)**2;
function dislodge(s:Simulation,i:number){
  if(s.expedition?.operation?.siege)return;
  const l=s.life!;
  if(l.fallen.includes(i))return;
  l.fallen.push(i);
  const p=streetPlan(l.key).props[i];
  s.emit('scenery',p,undefined,'prop',{target:i,weapon:p.kind});
}
// Loose street furniture is swept only up to the nearest solid hit and never absorbs a shot.
export function clipScenery(s:Simulation,from:Point,to:Point){
  const l=s.life;
  if(!l)return;
  const props=streetPlan(l.key).props;
  if(l.fallen.length===props.length)return;
  const left=Math.min(from.x,to.x)-.62,right=Math.max(from.x,to.x)+.62;
  const top=Math.min(from.z,to.z)-.62,bottom=Math.max(from.z,to.z)+.62;
  for(let i=0;i<props.length;i++){
    const p=props[i];
    if(p.x<left||p.x>right||p.z<top||p.z>bottom||l.fallen.includes(i))continue;
    const r=p.kind==='lamp' ? .24 : p.kind==='sign' ? .4 : .62;
    if(segmentCircle(from,to,p,r)!==undefined)dislodge(s,i);
  }
}
export function damageGate(s:Simulation,o:Obstacle,amount:number,opened=false,weapon?:string){
  if(o.kind!=='crate'||o.hp<=0)return;
  o.hp=Math.max(0,o.hp-amount);
  if(s.race&&o.id>=3000)s.race.crossings[o.id-3000]=o.hp;
  if(o.hp>0)return;
  s.obstacles=s.obstacles.filter(b=>b!==o);
  for(const enemy of s.enemies){enemy.path=[];enemy.pathTimer=0;}
  if(s.life){
    s.life.holds=s.life.holds.filter(h=>h.gate!==o.id);
    if(opened)s.life.opened.push(o.id);
  }
  if(opened)s.emit('scenery',o,undefined,'gate',{target:o.id});
  else s.emit('crate',o,undefined,undefined,{target:o.id,weapon});
  const freight=!!s.expedition?.operation?.foundry&&o.id>=360&&o.id<370
    ||(s.expedition?.operation?.arsenal||s.expedition?.operation?.hurricane)&&o.id>=500&&o.id<512
    ||s.wave===35&&s.expedition?.operation?.works&&worksFreight.some(box=>box.id===o.id)
    ||(s.wave===45||s.wave===50)&&s.expedition?.operation?.polar&&polarFreight.some(box=>box.id===o.id);
  if(!s.pvp&&!opened&&o.id<3000&&!freight)s.dropCrateBonus(o);
}

export function breakLightCover(s:Simulation,p:Point,r:number){
  if(!s.life)return;
  for(const b of s.obstacles)if(b.kind==='crate'&&nearBlock(p,b,r))damageGate(s,b,b.hp);
}
function scatter(s:Simulation,p:Point,r:number,facades:boolean,facadeReach=r*.63){
  if(s.expedition?.operation?.siege)return;
  const l=s.life!,plan=streetPlan(l.key);
  for(const [i,t] of plan.props.entries())if(d2(p,t)<r*r)dislodge(s,i);
  if(!facades)return;
  for(const b of plan.blocks)if(nearBlock(p,b,facadeReach)&&!l.damaged.includes(b.id)&&l.damaged.length<48){
    l.damaged.push(b.id);s.emit('scenery',b,undefined,'facade',{target:b.id});
  }
}
// Sweep the district from the original impact point, even if the Guardian moves.
// Keep spent fronts briefly so late snapshots can still draw the fading cracks.
export function advanceFortressFronts(s:Simulation,dt:number){
  const l=s.life;
  if(!l?.fronts)return;
  for(let i=l.fronts.length-1;i>=0;i--){
    const front=l.fronts[i],age=s.elapsed-front.at;
    if(age-dt<=travelTime(front.final)){
      const radius=frontRadius(front,age);
      breakLightCover(s,front,radius);
      scatter(s,front,radius,true,Math.min(radius,front.reach*.63));
    }
    if(age>=frontLifetime(front.final))l.fronts.splice(i,1);
  }
  if(!l.fronts.length)delete l.fronts;
}
export function react(s:Simulation,e:GameEvent){
  const l=s.life;
  if(!l)return;
  if(e.type==='scenery'){
    if(e.weapon==='fortress'&&e.blastRadius){
      const fronts=l.fronts??=[];
      if(fronts.length>=maxFronts)fronts.shift();
      fronts.push({x:e.x,z:e.z,at:s.elapsed,reach:e.blastRadius,final:!!e.powered,peak:e.damage});
    }
    return;
  }
  if(e.type==='power'&&s.player.role!=='guardian')scatter(s,e,5.6,false);
  if(e.type==='phase'&&e.weapon==='citadel'){
    scatter(s,e,13,true);breakLightCover(s,e,9);
  }
  if(e.type==='hit'&&e.target===undefined&&e.owner!=='prop')scatter(s,e,.86,true);
  if(e.type!=='explode')return;
  const wreck=e.target!==undefined&&e.tier!==undefined;
  const radius=e.tier==='boss'?7:e.blastRadius??(wreck?2.45:1.55);
  scatter(s,e,radius,true);
  if(!wreck&&e.owner!=='hazard'&&!e.artillery)return;
  if(l.traces.length>=14)l.traces.shift();
  l.traces.push({x:e.x,z:e.z,at:l.age,wreck});
}

function panels(s:Simulation,players:Tank[],dt:number){
  const l=s.life!,plan=streetPlan(l.key);
  for(const b of s.obstacles){
    if(b.kind!=='crate'||(b.id<3000&&!s.sector))continue;
    const occupied=plan.panels.some(t=>t.gate===b.id&&players.some(p=>d2(t,p)<=PANEL_RADIUS**2));
    const hold=l.holds.find(h=>h.gate===b.id);
    if(!occupied){
      if(hold)l.holds.splice(l.holds.indexOf(hold),1);
    }else if(!hold)l.holds.push({gate:b.id,time:dt});
    else if((hold.time+=dt)>=PANEL_TIME-1e-8)damageGate(s,b,b.hp,true);
  }
}

export function animateDistrict(s:Simulation,players:Tank[],dt:number){
  const l=s.life;
  if(!l||s.opening)return;
  advanceFortressFronts(s,dt);
  if(s.breakTime>0){l.holds.length=0;return;}
  const was=l.age;
  l.age+=dt;
  const plan=streetPlan(l.key);
  panels(s,players,dt);
  const action=s.expedition?.eclipse||s.expedition?.operation?.polar||s.expedition?.operation?.mine||s.expedition?.operation?.base?undefined:incident(l);
  if(action&&action.phase>=0&&was<15+34*action.n){
    s.emit('scenery',action.sites[0],undefined,'event',{weapon:action.kind});
    if(action.effect==='open'){
      for(const b of s.obstacles)if(b.kind==='crate'&&(b.id>=3000||s.sector)&&
        (!s.sector||Math.abs(b.x)===Math.abs(plan.gates[0].x)))damageGate(s,b,b.hp,true);
    }
    if(['wind','logs','quake','press','launch','crack'].includes(action.kind))
      for(const p of action.sites)scatter(s,p,4,true);
  }
  if(l.fallen.length<plan.props.length)for(const [i,t] of plan.props.entries()){
    if(players.some(p=>d2(t,p)<1.02)||s.enemies.some(b=>d2(t,b)<(CONFIG.enemy[b.kind].radius+.38)**2))dislodge(s,i);
  }
  for(const b of s.enemies)if(ENEMY_META[b.kind].tier==='boss'){
    if(b.kind==='railTitan'&&b.state==='execute')breakLightCover(s,b,3.8);
    if(b.kind==='factory'&&b.state==='recover')scatter(s,b,3,false);
    if(l.alarm<0){l.alarm=l.age;s.emit('scenery',b,undefined,'alarm');}
  }
  if(l.alarm>=0&&!s.enemies.some(b=>ENEMY_META[b.kind].tier==='boss'))l.alarm=-10;
}

export function worldHint(s:Simulation){
  const l=s.life;
  if(!l||s.phase!=='playing'||s.opening||s.breakTime>0||s.player.hp<=0)return '';
  let closest:number|undefined,range=7;
  for(const t of streetPlan(l.key).panels){
    const dist=d2(t,s.player);
    if(dist>range||!s.obstacles.some(b=>b.id===t.gate))continue;
    closest=t.gate;range=dist;
  }
  if(closest!==undefined){
    const h=l.holds.find(h=>h.gate===closest);
    return h?'Проход откроется через '+Math.max(.1,PANEL_TIME-h.time).toFixed(1).replace('.',',')+' с':'Открыть проезд · 1,6 с в бирюзовом круге';
  }
  if(s.expedition?.eclipse)return '';
  const a=s.expedition?.operation?.polar||s.expedition?.operation?.mine||s.expedition?.operation?.base?undefined:incident(l);
  if(!a)return '';
  const inside=a.sites.some(p=>d2(s.player,p)<ZONE_RADIUS**2);
  if(a.phase>1.8&&!inside)return '';
  const shortcut=a.effect==='open'&&s.obstacles.some(b=>b.kind==='crate'&&
    (b.id>=3000||s.sector&&Math.abs(b.x)===Math.abs(streetPlan(l.key).gates[0].x)));
  const effect=a.effect==='slow'?'Замедление':shortcut?'Проезд и разгон':'Разгон';
  return a.name+' · '+(a.phase<0?Math.ceil(-a.phase)+' с · ':'')+effect;
}
