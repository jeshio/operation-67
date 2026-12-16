import type {CoopSimulation,Member} from './coop';
import type {Bullet,Hazard,Point,Tank} from './simulation';
import {artilleryPosition,flightTargets} from './artillery';
import {fortressBlast,fortressDamage,fortressRadius,fortressReach} from './roles';
import {supporting} from './squad-support';
import {obstacleHitTime,segmentCircle} from './tank-shape';
import { sheltered, wallContact, wallPoint, wallPose, type Panel } from './wall';
import {ENEMY_META} from './config';
import {isHidden,echoWaiting} from './eclipse';

export interface Core{
  energy:number;shot:boolean;dash:boolean;waves:number;reflected:number;
}
const emptyCore=():Core=>({energy:0,shot:false,dash:false,waves:0,reflected:0});

export function absorb(m:Member,amount:number){
  const t=m.tank,k=t.kit;
  if(!k||t.role!=='guardian')return;
  k.saved+=amount;
  const c=k.core??=emptyCore();
  // The dome still reflects hits while retracting, but cannot charge a third wave.
  if(m.powerTime>0&&m.powerTime<=fortressBlast.lead)return;
  const before=c.energy;
  c.energy=Math.min(fortressBlast.capacity,c.energy+amount);
  if(before<50&&c.energy>=50)c.shot=true;
  if(before<100&&c.energy>=100)c.dash=true;
}

export function reflect(s:CoopSimulation,m:Member,b:Bullet){
  absorb(m,b.damage);
  const t=m.tank;
  t.kit!.core!.reflected++;
  const foe=s.enemies.find(e=>e.id===b.source&&e.hp>0);
  s.emit('shield',b,undefined,'roma',{weapon:'reflect',actorId:m.id,source:b.source,
    impacts:foe?[{x:foe.x,z:foe.z}]:[]});
  if(foe)s.hurtEnemy(foe,Math.min(40,b.damage),b,'roma',m.id,'reflect',false);
}

// Resolve the closest defence on the same trajectory as cover and hulls.
// Shots originating inside the dome still reach the 90% armour calculation.
export function interceptGuard(s:CoopSimulation,b:Bullet,end:Point,before:number){
  let owner:Member|undefined,panel:Panel|undefined;
  for(const m of s.members.values()){
    const t=m.tank;
    if(t.role!=='guardian'||!supporting(m))continue;
    if(m.powerTime>0){
      const radius=fortressRadius(t);
      if(Math.hypot(b.x-t.x,b.z-t.z)>=radius&&(b.x-t.x)*b.vx+(b.z-t.z)*b.vz<0){
        const at=segmentCircle(b,end,t,radius);
        if(at!==undefined&&at<before){before=at;owner=m;panel=undefined;}
      }
    }
    const f=t.kit?.field;
    if(!f?.wall||f.until<=s.elapsed)continue;
    const p=wallPose(t,f),at=wallContact(p,b,end);
    if(at!==undefined&&at<before){before=at;owner=m;panel=p;}
  }
  if(!owner)return false;
  b.x+=(end.x-b.x)*before;b.z+=(end.z-b.z)*before;
  if(!panel){reflect(s,owner,b);return true;}
  hitWall(s,owner,panel,b,b.damage,b.source);
  return true;
}

function hitWall(s:CoopSimulation,owner:Member,panel:Panel,at:Point&{y?:number},damage:number,source?:number){
  const k=owner.tank.kit!,wall=k.field!.wall!;
  absorb(owner,Math.min(damage,wall.hp));
  wall.hp-=damage;
  const broken=wall.hp<=0;
  const impacts=broken?[wallPoint(panel,-1),wallPoint(panel,1)]:undefined;
  s.emit('shield',at,undefined,'roma',{actorId:owner.id,source,y:at.y,weapon:broken?'wall-break':'wall',impacts});
  if(broken)endWall(s,owner.tank);
}

// Sweep the actual rendered arc, including the portion before impact on
// the final tick. Large simulation steps still follow the curved flight.
export function interceptFlight(s:CoopSimulation,h:Hazard,dt:number){
  const flight=h.artillery!;
  const guards=[];
  for(const m of s.members.values()){
    const t=m.tank,f=t.kit?.field;
    if(t.role==='guardian'&&supporting(m)&&f?.wall&&f.until>s.elapsed)guards.push({m,p:wallPose(t,f)});
  }
  if(!guards.length)return false;
  const start=1-h.delay/flight.duration,stop=Math.min(1,start+dt/flight.duration);
  const steps=Math.ceil((stop-start)*60),targets=flightTargets(h);
  let mask=flight.intercepted??0;
  for(let step=0;step<steps;step++){
    for(const [i,target] of targets.entries()){
      if(mask&(1<<i))continue;
      const from=artilleryPosition(flight,target,start+(stop-start)*step/steps);
      const to=artilleryPosition(flight,target,start+(stop-start)*(step+1)/steps);
      let nearest=Infinity,guard;
      for(const g of guards){
        if(!g.m.tank.kit?.field?.wall)continue;
        const contact=wallContact(g.p,from,to);
        if(contact!==undefined&&contact<nearest){nearest=contact;guard=g;}
      }
      if(!guard)continue;
      const at={x:from.x+(to.x-from.x)*nearest,y:from.y+(to.y-from.y)*nearest,z:from.z+(to.z-from.z)*nearest};
      hitWall(s,guard.m,guard.p,at,h.damage,h.source);
      mask|=1<<i;
    }
  }
  if(mask===(1<<targets.length)-1)return true;
  if(mask)flight.intercepted=mask;
  return false;
}

export function endWall(s:CoopSimulation,t:Tank){
  const k=t.kit!;
  if(k.mods[50]===1){
    for(const q of s.members.values())if(supporting(q)&&sheltered(t,q.tank))q.shield=Math.max(q.shield,1);
  }
  delete k.field;
}

export function repel(s:CoopSimulation,t:Tank,mode:'dash'|'wave'|'deploy'|'fortress'){
  if(!t.kit)return;
  const finale=mode==='fortress',opening=mode==='deploy',burst=mode!=='dash';
  const c=finale||opening?(t.kit.core??=emptyCore()):t.kit.core;
  if(!c||mode==='wave'&&c.energy<fortressBlast.capacity||mode==='dash'&&!c.dash)return;
  const wave=opening?fortressBlast.opening:finale?fortressDamage(c.energy):undefined;
  if(finale||mode==='wave'){c.waves++;c.energy=0;}
  if(mode==='dash')c.dash=false;
  const radius=finale?fortressReach(t):opening?fortressRadius(t):burst?6:4;
  // Keep the combat rules while the destructible obstacles wait for the front.
  if(wave)s.emit('scenery',t,undefined,'event',{
    actorId:t.id,weapon:'fortress',powered:finale,blastRadius:radius,damage:wave.center,
  });
  for(const e of [...s.enemies]){
    const x=e.x-t.x,z=e.z-t.z,d=Math.hypot(x,z);
    if(d>radius||isHidden(e)||echoWaiting(e))continue;
    const blocked=opening||finale
      ?s.obstacles.some(o=>o.kind!=='crate'&&obstacleHitTime(t,e,o,.05)!==undefined)
      :!s.lineOfSight(t,e,.05);
    if(blocked)continue;
    if(burst){
      const damage=wave?Math.round(wave.center+(wave.edge-wave.center)*(d/radius)):48;
      s.hurtEnemy(e,damage,t,'roma',t.id,'core',false);
    }
    if(ENEMY_META[e.kind].tier==='regular')s.pushTank(t,e,{x:x/(d||1),z:z/(d||1)},'core');
  }
  if(!opening&&!finale)s.emit('scenery',t,undefined,'event',{actorId:t.id,weapon:'core',blastRadius:radius});
}
