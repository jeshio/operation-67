import { launchField } from './arenas';
import type { Obstacle } from './config';
import type { Point } from './simulation';
import { stroke } from './launch-sequence';
import { at } from './walker-shape';

export const PAIR={radius:3.05,node:1.32,socket:4.04,slam:7.3,beam:1,blast:2.35,reach:19,cone:.58,wall:85,guard:165};
export const PURSUIT={
  boost:13,boostTicks:36,cruise:5.5,range:13.5,escort:6.5,plasma:22,
  pull:36,release:104,escape:12,lock:33,interval:78,brake:39,
};
// Both guns use the same beat. Even a second driver gets a clean gap
// between the end of the pull and the first locked sightline.
const first=PURSUIT.release+PURSUIT.escape+PURSUIT.lock;
const volleys=[first,first+PURSUIT.interval],coverShot=[5+PURSUIT.lock];
export const volleyNumber=(age:number)=>age<volleys[1]-PURSUIT.lock?1:2;
export function brakeAge(age:number){
  for(const shot of volleys)if(age>shot&&age<=shot+PURSUIT.brake)return age-shot;
  return 0;
}
// Zero is the lock tick, one is the firing tick. A missing value means free aim.
export function plasmaCharge(move:PairMove,alpha:boolean,age:number){
  const shots=move==='chase'?volleys:move==='slam'&&!alpha?coverShot:undefined;
  if(shots)for(const shot of shots){
    const start=shot-PURSUIT.lock;
    if(age>=start&&age<=shot)return stroke(age,start,PURSUIT.lock);
  }
}
export function plasmaPort(e:Pod,alpha:boolean,side:number){
  const tip=at(at(e,e.angle,alpha?4.85:4),e.angle+Math.PI/2,side*(alpha?1:1.32));
  return {tip,angle:e.angle-side*.045};
}
export const pairDuration={deploy:65,chase:volleys[1]+PURSUIT.brake+1,slam:98,link:202,scissors:145,transfer:167,vise:212,stun:114};
export type PairMove=keyof typeof pairDuration;
export interface Pair {
  move:PairMove;since:number;cycle:number;target:number;hit:number[];
  center:Point;axis:number;from:Point[];
  panels:number[];lost:number[];finished:number;
}
export type Pod=Point&{angle:number};
export function connector(q:Pair,e:Pod,beta:boolean,age:number){
  if(q.move==='link'&&age>=54&&age<189||q.move==='transfer'&&beta&&age>=34&&age<125)
    return at(e,e.angle,PAIR.socket);
}
export function sucking(q:Pair,age:number){
  return q.move==='chase'&&age>=PURSUIT.pull&&age<PURSUIT.release;
}
export function pairWalls(q:Pair,t:number,beta:Pod):Obstacle[]{
  const age=t-q.since;
  if(q.move==='chase'&&age>=33&&age<107&&q.panels[0]>0)
    return [{...at(beta,beta.angle,4.3),yaw:beta.angle,w:11,d:.48,hp:q.panels[0],id:0,kind:'cover'}];
  if(q.move!=='vise'||age<49||age>=196)return [];
  const result:Obstacle[]=[];
  for(const side of [-1,1]){
    const p=at(q.center,q.axis,side*jawGap(age));
    for(const j of [-1,0,1]){
      const id=side<0?0:1;
      if(j||q.panels[id])result.push({...at(p,q.axis+Math.PI/2,j*6),yaw:q.axis,
        w:j?7:5,d:.64,id:j?-1:id,hp:j?Infinity:q.panels[id],kind:'cover'});
    }
  }
  return result;
}
export const jawGap=(age:number)=>10.5-9.65*stroke(age,75,102);
export const across=(q:Pair,d:number)=>at(q.center,q.axis+Math.PI/2,d);
// Project onto the arena half-planes so corner targets can still be flanked.
export function bounded(p:Point,r=PAIR.radius){
  let {x,z}=p;
  for(const {nx,nz,offset} of launchField.sides){
    const push=Math.max(0,offset+r-x*nx-z*nz);
    x+=nx*push;z+=nz*push;
  }
  return {x,z};
}
export function linkedPod(q:Pair,side:number,age:number){
  return bounded(at(across(q,-8+16*stroke(age,87,101)),q.axis,side*12));
}
export function laneDistance(p:Point,a:Point,b:Point){
  const x=b.x-a.x,z=b.z-a.z;
  const u=Math.max(0,Math.min(1,((p.x-a.x)*x+(p.z-a.z)*z)/Math.max(.0001,x*x+z*z)));
  return Math.hypot(p.x-a.x-x*u,p.z-a.z-z*u);
}
