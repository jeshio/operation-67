import { CAMPAIGN, type ArenaId } from './arenas';
import { CONFIG, ENEMY_META, FINALE, type EnemyKind } from './config';
import type { BigBoss } from './modules';
import { offerAfter, talentWave } from './tactics';
import type { WavePlan } from './waves';

export type Principal = BigBoss|'saw'|'squall'|'barrier'|'citadel';
type Objective='clear'|'capture'|'encounter'|'sabotage'|'final';
type Slot=[objective:Objective, boss:Principal|null, variant:0|1|2|3, groupSize:number, terrain:string, hint:string];
const clear=(group:number,terrain:string,hint:string):Slot=>['clear',null,0,group,terrain,hint];
const point=(group:number,terrain:string,hint:string):Slot=>['capture',null,0,group,terrain,hint];
const fight=(boss:Principal,variant:1|2|3,group:number,terrain:string,hint:string):Slot=>
  [boss==='citadel'?'final':'encounter',boss,variant,group,terrain,hint];

// One slot per wave. Terrain keys identify the staged event, not an extra spawn.
// Groups draw from the existing regular budget. Minions never replace a principal.
const slots:Slot[]=[
  clear(2,'crossing','Освой движение и огонь'),
  point(2,'ice-pad','Вытесни стрелков из круга'),
  fight('saw',1,2,'bridge','Уйди с линии распила, бей по приводу'),
  clear(2,'striped-cover','Следи за обходчиком'),
  fight('drill',1,2,'abutment','Уйди от тарана вбок, бей по открытому двигателю'),

  fight('squall',1,2,'alley','Уйди вбок, затем в просвет'),
  point(2,'sightline','Смени сторону после метки'),
  clear(2,'mortar-arc','Выйди из круга обстрела'),
  fight('barrier',1,2,'corner','Уйди вбок или сбей красный привод'),
  fight('hail',1,2,'salvo','Сбей ракету, бей при перезарядке'),

  clear(2,'medic','Сорви ремонт'),
  clear(2,'service-gate','Проверь короткий путь'),
  point(2,'two-lanes','Следи за обоими подходами'),
  clear(3,'repair-bay','Разбей охрану медика'),
  fight('factory',1,2,'workshop','Сбей шарнир двумя выстрелами, затем бей в котёл'),

  clear(3,'clearing','Проверь просеку'),
  point(2,'logging-road','Прикрой просеку'),
  fight('saw',2,2,'stacks','Уйди с пути диска на цепи'),
  clear(3,'logs','Расчисти путь к стене'),
  fight('drill',2,2,'timber','Уйди от подкопа, направь таран в опору'),

  clear(3,'pier','Берегись огня через воду'),
  point(2,'quay','Прикрой оба прохода'),
  clear(3,'containers','Укройся за контейнером'),
  fight('squall',2,2,'crossfire','Уходи поперёк очереди, бей при перегреве'),
  fight('hail',2,2,'broadside','Меняй курс, бей по радару и кассетам'),
  clear(2,'resupply','Подбери ремонт'),
  fight('barrier',2,2,'shutters','Обойди щит или разбей приводы по краям'),
  point(3,'harbor-medic','Прерви ремонт у причала'),
  clear(3,'warehouse','Разведай выходы линий'),
  fight('factory',2,2,'two-docks','Перебей трос, пока груз над Заводом'),

  clear(2,'belt-arrows','Следи за лентой'),
  point(2,'belt-junction','Вернись в круг по ленте'),
  clear(3,'reverse-belt','Разверни ленту'),
  clear(2,'beam-demo','Следи за тенью балки'),
  fight('saw',3,2,'demolition','Подведи Пилу к опоре и смени курс'),
  clear(3,'span','Проверь боковой путь'),
  point(2,'supply-junction','Защити узел подачи'),
  clear(2,'cart-demo','Останови тележку'),
  clear(3,'shipment','Перехвати детали'),
  fight('factory',3,2,'production','Перехвати продукцию в зелёном круге или перегрей котёл реверсом'),

  clear(3,'lights','Изучи сектора света'),
  clear(2,'snow-demo','Держись света в метели'),
  point(2,'generator','Удержи генератор'),
  clear(3,'tracers','Следи за трассерами'),
  fight('squall',3,2,'whiteout','Свет глушит огонь · бей по стволам'),
  clear(2,'radar-pad','Собери ремонт у радара'),
  point(2,'antenna','Удержи радар'),
  clear(2,'decoy-demo','Проверь подмену цели'),
  clear(3,'radar-approach','Прикрой подъезд к пульту'),
  fight('hail',3,2,'orbital','Удержи пульт подмены, бей по кассетам'),

  clear(3,'weak-wall','Отличи рыхлую породу'),
  point(2,'tunnels','Прикрой развилку'),
  clear(3,'relay','Проследи кабель ворот'),
  clear(2,'wall-demo','Следи за линией стены'),
  fight('barrier',3,2,'blockade','Бей по опорам ϟ, чтобы заклинить щит'),
  clear(2,'shortcut','Перехвати медиков'),
  clear(3,'loose-rock','Открой путь через породу'),
  point(2,'lift','Оставь свободный выезд'),
  clear(2,'collapse-demo','Сбей крепление с ромбом'),
  fight('drill',3,2,'collapse','Замани Бура под груз и сбей крепление'),

  clear(3,'defenses','Изучи системы обороны'),
  point(2,'recon','Удержи узел разведки'),
  clear(2,'console-demo','Открой обход'),
  clear(2,'launch','Выбери направление штурма'),
  ['sabotage',null,0,2,'systems','Диверсия · 45 секунд'],
  clear(3,'last-guard','Уничтожь охрану и собери груз'),
  fight('citadel',1,2,'core','Разруши ядро и уничтожь охрану'),
];
const cargo:Partial<Record<number,BigBoss>>={35:'drill',45:'drill',55:'factory',65:'hail'};
const bonuses:Record<number,number>={
  12:500,15:500,21:500,30:500,33:1000,36:1000,39:1000,42:1000,48:1000,51:1000,54:1000,57:1000,
  63:1000,66:1000,40:1500,50:1500,35:2500,55:2500,60:2500,65:3000,45:3500,
};
export const campaign=slots.map(([objective,boss,variant,groupSize,terrain,hint],i)=>{
  const wave=i+1,arena=CAMPAIGN.filter(stop=>stop.first<=wave).at(-1)!.arena;
  const mini=!!boss&&ENEMY_META[boss].tier==='mini';
  const family=boss==='drill'||boss==='factory'||boss==='hail'?boss:cargo[wave];
  const source=family?(cargo[wave]?'wave':'boss'):undefined;
  const finish=objective==='capture'?'hold':objective==='sabotage'?'timer-or-systems':'eliminate';
  return {wave,arena,objective,boss,variant,terrain,hint,finish,
    escort:{groupSize,pause:wave===65?4:wave<=10||objective==='capture'?1.5:boss?0.65:.25,
      opening:wave>=5&&(!!boss||wave<=10||objective!=='clear')?3.5:0},
    reward:{family,source,mini,bonus:bonuses[wave]??0,
      district:CAMPAIGN.some(stop=>stop.first===wave+1)?1500:0,
      repair:[19,34,44,54,64].includes(wave),talent:talentWave(wave),tactic:offerAfter(wave)}};
});
export function mission(wave:number){
  const row=campaign[wave-1];
  if(!row)throw new RangeError('Invalid campaign wave '+wave);
  return row;
}
// Subtract these slots *after* the crew cap. Removing a second boss must
// not silently replace it with regular enemies when the cap is already full.
const reductions:Record<number,number>={
  12:1,15:1,21:1,30:1,33:2,35:1,36:2,39:2,40:1,42:2,45:3,48:2,50:1,
  51:2,54:2,55:1,57:2,60:3,63:2,65:2,66:2,
};
const earlyCounts=[2,4,4,6,8,10,12,15,18,22];
export const waveBudget=(wave:number)=>earlyCounts[wave-1]??CONFIG.waves.max;
export const reduction=(wave:number)=>reductions[wave]??0;
export function planWave(wave:number,arena?:ArenaId):WavePlan{
  const cycle=Math.floor((wave-1)/15);
  const row=wave>0&&wave<=FINALE?mission(wave):undefined;
  const bosses:EnemyKind[]=row?.boss?[row.boss]:[];
  if(wave===FINALE)return {wave,cycle,captureIndex:null,bosses,roster:['light','flanker','shooter'],count:1};
  const roster:EnemyKind[]=['light'];
  for(const [first,kind] of [[2,'shooter'],[4,'flanker'],[6,'sniper'],[8,'mortar'],[11,'medic']] as const)
    if(wave>=first)roster.push(kind);
  if(arena!==undefined&&wave>5)roster.push(...roster.splice(0,(arena+wave)%roster.length));
  const point=[2,7,13].indexOf((wave-1)%15+1);
  const captureIndex=row?.objective==='capture'?(point+(wave>5?(arena??0)+cycle:0))%3:null;
  const opening=wave===41||wave===46?['light','shooter']:wave===49?['mortar','flanker']:
    wave===53?['shooter','sniper']:wave===56?['medic','light']:undefined;
  if(opening)roster.sort((a,b)=>(opening.indexOf(a)+1||3)-(opening.indexOf(b)+1||3));
  return {wave,cycle,captureIndex,bosses,roster,count:waveBudget(wave)-reduction(wave)};
}
export function campaignPlan(wave:number){return planWave(wave,mission(wave).arena);}
export function nextBoss(wave:number){
  return wave<FINALE?mission(wave+1).boss:null;
}
