import type { Point } from './simulation';
import type { Obstacle } from './config';
import { stroke } from './launch-sequence';
import { launchField } from './arenas';
import { muzzle, polar, SIEGE } from './siege-shape';
import { plinthId } from './launch-table';
import { coverHitTime } from './tank-shape';

export const WALK={
  critical:.30, stomp:84, shock:38, radius:3.3, reach:8, travel:4.2,
  ram:1.39, load:92, pulse:77, sweep:94, gap:2.65, range:66, lift:2.25,
};
export const duration={rise:130,stride:178,low:174,high:158,fault:156,shed:114,out:201,back:201,barrage:138};
export type Maneuver=keyof typeof duration;
export interface Walker {
  move:Maneuver; since:number; cycle:number; target:number; angle:number;
  origin:Point; goal:Point; stamp:Point; leg:number; stress:number;
  gaps:number[]; hit:number[]; halt?:number; broken?:number;
  landing?:{height:number;feet:(Point&{y:number})[]};
}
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
    w.move==='stride'?.23*(stroke(age,66,18)-stroke(age,84,26)):0;
  return WALK.lift*(raised-.94*down)*(done?1-stroke(t,done,83):1);
}
export function footPose(w:Walker,t:number,i:number){
  const age=t-w.since,a=(i+.5)*SIEGE.side;
  const p=at(w.origin,a,13.3);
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
  const end=at(centerAt(w,w.since+duration.stride),a,13.3);
  if(w.leg===i){
    const k=stroke(age,0,64),back=stroke(age,119,56);
    const lift=stroke(age,0,38)-stroke(age,68,16);
    return {...mix(mix(p,w.stamp,k),end,back),y:4.15*lift+1.44*Math.sin(back*Math.PI)};
  }
  // Each supporting pad stays planted until its own transfer of weight.
  const shift=stroke(age,80+((i-w.leg+4)%4)*16,39);
  return {...mix(p,end,shift),y:1.4*Math.sin(Math.PI*shift)};
}
export const waveRadius=(age:number)=>WALK.radius+(WALK.reach-WALK.radius)*Math.max(0,age-WALK.stomp)/WALK.shock;
export const pulseRadius=(w:Walker,t:number)=>{
  const k=Math.min(1,Math.max(0,(t-w.since-WALK.pulse)/WALK.sweep));
  return 10+(WALK.range-10)*(w.move==='out'?k:1-k);
};
export function safeGap(w:Walker,p:Point){
  const x=p.x-w.origin.x,z=p.z-w.origin.z;
  return w.gaps.some(a=>Math.sin(a)*x+Math.cos(a)*z>0&&Math.abs(Math.cos(a)*x-Math.sin(a)*z)<=WALK.gap);
}
export function beamClock(w:Walker,t:number){
  const age=t-w.since,low=w.move==='low',second=!low&&age>=79;
  const fire=low?64:second?117:61,end=low?141:fire+13;
  const k=Math.max(0,Math.min(1,(age-fire)/(end-fire)));
  const sign=w.cycle%8<4?1:-1;
  const yaw=w.angle+(low?sign*(k-.5)*.88:second?Math.PI/8:0);
  return {age,fire,end,yaw,second,live:age>=fire&&age<end,low};
}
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
export function shotPose(w:Walker,gun:number,aim:number,index:number){
  const fire=w.since+salvoTick(w)+index*16;
  const pos=centerAt(w,fire);
  const tip=muzzle(gun,aim,index%2);
  tip.x+=pos.x;tip.z+=pos.z;tip.y+=chassisHeight(w,fire);
  return {tip,angle:aim+[0,-.19,.19][index]};
}
export function walkerHint(w:Walker,t:number){
  switch(w.move){
    case 'rise':return 'СБРОС ЗАЖИМОВ · ОТОЙДИ';
    case 'stride':return loaded(w,t)?'БЕЙ ПО ЖЁЛТОМУ ЦИЛИНДРУ':t-w.since<WALK.stomp+WALK.shock?'УДАРНАЯ ВОЛНА · ОТОЙДИ':'ЗАЛП С БОРТОВ · ВБОК';
    case 'fault':return 'ОПОРА СЛОМАНА · УРОН ×2';
    case 'low':return t-w.since>=141?'ПЕРЕЗАРЯДКА · ОГОНЬ':'НИЖНИЙ ЛАЗЕР · ЗА УКРЫТИЕ';
    case 'high':return t-w.since>=130?'ПЕРЕЗАРЯДКА · ОГОНЬ':'ВЕРХНИЙ ЛАЗЕР '+(beamClock(w,t).second?'2':'1')+'/2 · В ПРОСВЕТ';
    case 'shed':return 'ПЕРЕГРЕВ · БРОНЯ СБРОШЕНА';
    case 'out':return 'ОТ ЦЕНТРА · В БИРЮЗОВУЮ БРЕШЬ';
    case 'back':return 'К ЦЕНТРУ · В БИРЮЗОВУЮ БРЕШЬ';
    case 'barrage':return 'АВАРИЙНЫЙ ЗАЛП · СМЕНИ КУРС';
  }
}
