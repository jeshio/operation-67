import type { Point } from './simulation';
import type { Obstacle } from './config';
import { stroke } from './launch-sequence';
import { launchField } from './arenas';
import { muzzle, polar, sector, SIEGE, type Siege } from './siege-shape';
import { plinthId } from './launch-table';
import { coverHitTime } from './tank-shape';

export const WALK={
  critical:.30, stomp:84, shock:38, radius:3.3, reach:8, travel:4.2,
  ram:1.39, load:92, pulse:77, sweep:94, gap:2.65, range:66, lift:2.25,ventAfter:8,
};
export const duration={rise:130,stride:178,reserve:178,low:174,high:158,fault:156,shed:114,out:201,back:201,barrage:156};
export const GRID={plate:2.35,coil:2,charge:285,arc:3.5,period:396,warning:68,first:210,drone:68,droneRadius:1.13,deploy:18};
// Flush-mounted hardware leaves the inner and outer driving circuits open.
export const generators=[{x:14.9,z:11.2},{x:14.9,z:-11.2},{x:-14.9,z:-11.2},{x:-14.9,z:11.2}];
export const transformers=[{x:0,z:22.8},{x:22,z:0},{x:0,z:-22.8},{x:-22,z:0}];
export interface Grid {
  legs:number[];
  cuts:number[];
  coils:{until:number;trip:number;bank:number}[];
}
export function freshGrid():Grid{
  return {legs:[0,0,0,0],cuts:[0,0,0,0],coils:transformers.map(()=>({until:0,trip:0,bank:-1}))};
}
export type Maneuver=keyof typeof duration;
export interface Walker {
  grid:Grid; spacing:number; repair?:number;
  move:Maneuver; since:number; cycle:number; target:number; angle:number;
  origin:Point; goal:Point; stamp:Point; leg:number; stress:number;
  gaps:number[]; entryRadii?:number[]; lastGaps?:number[]; hit:number[]; halt?:number; broken?:number;
  landing?:{height:number;feet:(Point&{y:number})[]};
}
export const lostLegs=(w:Walker)=>w.grid.legs.filter(Boolean).length;
export const lostBanks=(w:Walker)=>w.grid.coils.filter(r=>r.trip).length;
export const grounded=(w:Walker)=>lostLegs(w)===4;
export const strideLength=(w:Walker)=>WALK.travel*[1,.78,.51,0,0][lostLegs(w)];
export const overheat=(w:Walker,t:number)=>w.move==='barrage'&&t-w.since>=127||
  (w.move==='low'&&(grounded(w)||lostBanks(w)===4)||w.move==='high'&&lostBanks(w)===4);
// A pulse and a barrage occupy two moves. After four round trips the
// ruined battery ports vent the reactor throughout each subsequent pulse.
export const venting=(v:Siege)=>!!v.walk&&(v.walk.move==='out'||v.walk.move==='back')&&
  v.walk.cycle>2*WALK.ventAfter&&v.units.every(u=>!u.hp);
export const moveDuration=(w:Walker)=>duration[w.move]+(w.move==='barrage'?lostLegs(w)*23:
  (w.move==='low'||w.move==='high')&&lostLegs(w)>=2?29:0);
export const repairActive=(w:Walker,t:number)=>w.move==='fault'&&!!w.repair&&t-w.since>=GRID.deploy;
// Leave the line through the ram clear for a deliberate hull burst.
export function repairPoint(w:Walker){
  const side=Math.sin((w.leg+.5)*SIEGE.side-w.angle)>=0?-1:1;
  return at(w.origin,w.angle+side*.31,13.62);
}
export function arcClock(cut:number,t:number){
  const dt=t-cut-GRID.first;
  return dt<0?dt:dt%GRID.period===0?0:dt%GRID.period-GRID.period;
}
export const plateAt=(w:Walker)=>generators.findIndex((g,i)=>!w.grid.cuts[i]&&Math.hypot(w.stamp.x-g.x,w.stamp.z-g.z)<=GRID.plate);
export const stepDamage=(w:Walker,crush:boolean)=>{
  const other=w.grid.legs.filter((t,i)=>t&&i!==w.leg).length;
  return crush?52+other*5:22+other*2;
};
export function at(p:Point,a:number,r:number){
  const q=polar(a,r);
  return {x:p.x+q.x,z:p.z+q.z};
}
export const bearing=(p:Point,q:Point)=>Math.atan2(q.x-p.x,q.z-p.z);
export const mix=(p:Point,q:Point,k:number)=>({x:p.x+(q.x-p.x)*k,z:p.z+(q.z-p.z)*k});
export function centerAt(w:Walker,t:number){
  if(w.move!=='stride')return w.origin;
  return mix(w.origin,w.goal,stroke((w.halt??t)-w.since,WALK.stomp,66));
}
export const loaded=(w:Walker,t:number)=>w.move==='stride'&&t>=w.since&&t-w.since<WALK.stomp;
export const cylinder=(w:Walker)=>at(w.origin,w.angle,11.86);
export function chassisHeight(w:Walker,t:number,done=0){
  const age=t-w.since;
  const raised=w.move==='rise'?stroke(age,22,85):
    w.landing?1-(1-w.landing.height/WALK.lift)*(1-stroke(age,0,50)):1;
  const down=w.move==='fault'?stroke(age,0,19)-stroke(age,106,48):
    w.move==='stride' ? .23*(stroke(age,66,18)-stroke(age,84,26)):0;
  const sag=w.grid.legs.reduce((n,l)=>n+(l?stroke(t,l,36):0),0);
  const sink=.068*sag+.67*Math.max(0,sag-3);
  return WALK.lift*Math.min(raised-.94*down,1-sink)*(done?1-stroke(t,done,83):1);
}
export function footPose(w:Walker,t:number,i:number){
  const age=t-w.since,a=(i+.5)*SIEGE.side;
  const damaged=w.grid.legs[i],fold=damaged?stroke(t,damaged,48):0;
  const p=at(w.origin,a,13.3-1.7*fold);
  if(w.move==='rise'){
    const k=stroke(age,12+i*12,56);
    return {...at(w.origin,a,8.5+k*4.8),y:1.46*Math.sin(k*Math.PI)};
  }
  if(w.landing){
    const f=w.landing.feet[i],k=stroke(age,0,38);
    return {...mix(f,p,k),y:f.y*(1-k)};
  }
  if(w.move==='fault'&&w.leg===i){
    const k=1-stroke(age,0,22),dt=w.broken!;
    return {...mix(p,w.stamp,stroke(dt,0,64)*k),y:4.15*(stroke(dt,0,38)-stroke(dt,68,16))*k};
  }
  if(w.move!=='stride')return {...p,y:0};
  const end=at(centerAt(w,w.since+duration.stride),a,13.3-1.7*fold);
  if(w.leg===i){
    const k=stroke(age,0,64),back=stroke(age,119,56);
    const lift=stroke(age,0,38)-stroke(age,68,16);
    return {...mix(mix(p,w.stamp,k),end,back),y:4.15*lift+(damaged ? .27 : 1.44)*Math.sin(back*Math.PI)};
  }
  // Each supporting pad stays planted until its own transfer of weight.
  const shift=stroke(age,80+((i-w.leg+4)%4)*16,39);
  return {...mix(p,end,shift),y:(damaged ? .13 : 1.4)*Math.sin(Math.PI*shift)};
}
export const waveRadius=(age:number)=>WALK.radius+(WALK.reach-WALK.radius)*Math.max(0,age-WALK.stomp)/WALK.shock;
export const pulseRadius=(w:Walker,t:number)=>{
  const k=Math.min(1,Math.max(0,(t-w.since-WALK.pulse)/WALK.sweep));
  return 10+(WALK.range-10)*(w.move==='out'?k:1-k);
};
export function pulseLight(w:Walker,t:number){
  const age=t-w.since;
  if(w.move==='out')return stroke(age,0,WALK.pulse)*(1-stroke(age,WALK.pulse,24));
  if(w.move==='back')return stroke(age,WALK.pulse+21,WALK.sweep-21)*(1-stroke(age,WALK.pulse+WALK.sweep,26));
  return 0;
}
export function pulsePass(w:Walker,t:number,p:Point){
  const age=t-w.since-WALK.pulse;
  if((w.move!=='out'&&w.move!=='back')||age<0||age>WALK.sweep)return 0;
  const distance=Math.hypot(p.x-w.origin.x,p.z-w.origin.z);
  return 1-stroke(Math.abs(distance-pulseRadius(w,t)),0,5.4);
}
export function safeGap(w:Walker,p:Point){
  const x=p.x-w.origin.x,z=p.z-w.origin.z;
  return w.gaps.some(a=>Math.sin(a)*x+Math.cos(a)*z>0&&Math.abs(Math.cos(a)*x-Math.sin(a)*z)<=WALK.gap);
}
export function beamClock(w:Walker,t:number){
  const age=t-w.since,low=w.move==='low',cross=w.move==='barrage',second=w.move==='high'&&age>=79;
  const fire=cross?113:low?64:second?117:61,end=low?141:fire+13;
  const k=Math.max(0,Math.min(1,(age-fire)/(end-fire)));
  // Freeze the arc at wind-up. A coil can burn out during a pass without
  // moving the other lanes out of their painted warning.
  const reverse=(w.cycle-1)%8>=4;
  const damaged=w.grid.coils.some(r=>r.trip>0&&r.trip<w.since);
  const sweep=(reverse?-1:1)*(damaged ? 0.64 : 0.88);
  const shift=reverse?-Math.PI/12:Math.PI/8;
  const yaw=w.angle+(low?sweep*(k-.5):second?shift:0);
  const count=w.move==='high'?8:4;
  return {age,fire,end,yaw,second,live:age>=fire&&age<end,low,count,cross,sweep,shift};
}
// Each of the four power banks feeds a lower emitter, a pair on top and
// one arm of the emergency cross. Rotating the deck keeps the dead slots.
export const beamBank=(w:Walker,i:number)=>(sector(w.angle)+(w.move==='high'?Math.floor(i/2):i))%4;
export function beamOff(w:Walker,i:number){
  const bank=beamBank(w,i);
  return w.move==='low'&&grounded(w)||w.grid.coils.some(r=>r.bank===bank);
}
export const beamDamage=(w:Walker)=>(w.move==='low'?28:w.move==='high'?20:16)+lostBanks(w)*(w.move==='low'?2:1);
// All low rays terminate at the same face in the warning and damage passes.
export function lane(p:Point,angle:number,cover?:Obstacle[]){
  const start=at(p,angle,10.44),end=at(start,angle,WALK.range);
  let k=1;
  if(cover)for(const o of cover)if(o.id<plinthId){
    const hit=coverHitTime(start,end,o,.16);
    if(hit!==undefined)k=Math.min(k,hit);
  }
  for(const edge of launchField.sides){
    const speed=(start.x-end.x)*edge.nx+(start.z-end.z)*edge.nz;
    if(speed>0)k=Math.min(k,(start.x*edge.nx+start.z*edge.nz-edge.offset)/speed);
  }
  return {start,end:mix(start,end,k),length:k*WALK.range};
}
export const salvoTick=(w:Walker)=>w.move==='barrage'?59:146;
export const pincer=(w:Walker)=>w.move==='barrage'&&w.cycle%4===0;
export function shotPose(w:Walker,gun:number,aim:number,index:number){
  const fire=w.since+salvoTick(w)+index*w.spacing;
  const pos=centerAt(w,fire);
  const tip=muzzle(gun,aim,index%2);
  tip.x+=pos.x;tip.z+=pos.z;tip.y+=chassisHeight(w,fire);
  // After an inward wave the two flank shots precede the centre shot.
  // Both the warning and the muzzle use the spacing locked at the start.
  const width=w.spacing<15 ? 0.22 : 0.29;
  return {tip,angle:aim+(pincer(w)?[-width,width,0]:[0,-.19,.19])[index]};
}
export function walkerHint(w:Walker,t:number,armed:boolean){
  if(overheat(w,t))return 'ПЕРЕГРЕВ · УРОН ×1,5';
  switch(w.move){
    case 'rise':return 'ЗАМАНИ НОГУ НА ЖЁЛТУЮ ПЛИТУ';
    case 'stride':
      if(loaded(w,t))return plateAt(w)>=0?'НОГА НА ПЛИТЕ · ОТОЙДИ!':'БЕЙ ПО ЖЁЛТОМУ ЦИЛИНДРУ';
      if(w.grid.legs[w.leg]&&t-w.since<WALK.stomp+WALK.shock)return 'ЗАМЫКАНИЕ · ОПОРА РАЗБИТА';
      return t-w.since<WALK.stomp+WALK.shock?'УДАРНАЯ ВОЛНА · ОТОЙДИ':armed?'ЗАЛП С БОРТОВ · ВБОК':'ПУШКИ РАЗБИТЫ · ОГОНЬ';
    case 'reserve':return 'ОПОРА РАЗБИТА · РАКЕТЫ';
    case 'fault':
      if(t-w.since<GRID.deploy)return 'КОРПУС ОТКРЫТ · УРОН ×2';
      return w.repair?'СБЕЙ ДРОН ИЛИ БЕЙ В КОРПУС ×2':'РЕМОНТ СОРВАН · УРОН ×2';
    case 'low':return t-w.since>=141?'ПЕРЕЗАРЯДКА · ОГОНЬ':'НИЖНИЙ ЛАЗЕР · ЗА УКРЫТИЕ';
    case 'high':return t-w.since>=130?'ПЕРЕЗАРЯДКА · ОГОНЬ':'ВЕРХНИЙ ЛАЗЕР '+(beamClock(w,t).second?'2':'1')+'/2 · В ПРОСВЕТ';
    case 'shed':return 'ЩИТЫ ПОГАСЛИ · БЕЙ ПРИ ПЕРЕГРЕВЕ';
    case 'out':return 'ОТ ЦЕНТРА · В БИРЮЗОВУЮ БРЕШЬ';
    case 'back':return 'К ЦЕНТРУ · В БИРЮЗОВУЮ БРЕШЬ';
    case 'barrage':return t-w.since>=65&&lostBanks(w)<4?'ЛАЗЕРНЫЙ КРЕСТ · В ПРОСВЕТ':
      !armed?'РАКЕТЫ · ВЫЙДИ ИЗ КРУГОВ':pincer(w)?'ЗАЛП С КРАЁВ · СМЕНИ КУРС':'АВАРИЙНЫЙ ЗАЛП · СМЕНИ КУРС';
  }
}
