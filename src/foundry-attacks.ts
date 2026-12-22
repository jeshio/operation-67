import { onLand } from './arenas';
import { bearing, distance, wrap } from './arsenal-shape';
import { attacks, barrel, cartStops, chassis, crusherPull, face, flameEnd, gateBox, hazardLimit, MILL, mounted, socket, steelRun, trolley,
  type Danger, type Foundry, type HazardZone } from './foundry-shape';
import { millCue } from './foundry-production';
import { damageGate } from './living-world';
import { offset } from './melee-shape';
import type { Operation } from './operation';
import type { Enemy, Point, Simulation, Tank } from './simulation';
import { obstacleClearance, segmentCircle } from './tank-shape';

const copy=(p:Point)=>({x:p.x,z:p.z});
const damage:Record<Danger,number>={press:36,steel:25,cart:32,gate:18,torch:15,rocket:21,crusher:45,ram:38,slag:24,steam:22};
export const fitted=(a:Foundry,kind:string,t:number)=>a.mounts.some(q=>q.hp>0&&q.kind===kind&&mounted(q,t));
export function zone(s:Simulation,op:Operation,kind:Danger,from:Point,to:Point,facing?:number){
  const a=op.foundry!,t=op.tick;
  if(a.zones.length>=hazardLimit(s.peak)||a.zones.some(z=>z.kind===kind))return;
  const [delay,duration]=attacks[kind];
  let p=copy(to),angle=facing??bearing(from,to);
  if(kind==='cart'){
    p.z=cartStops.reduce((best,v)=>Math.abs(to.z-v)<Math.abs(to.z-best)?v:best);
    angle=to.x<0?1:-1;
  }
  if(kind==='steel')p.z=Math.max(-12,Math.min(7,to.z));
  if(kind==='gate'){
    p=offset(to,angle,2);
    if(!s.walkable(p.x,p.z,4)||p.z>3)return;
  }
  a.zones.push({...p,kind,angle,origin:copy(from),start:t,fire:t+delay,end:t+delay+duration,hit:[]});
  millCue(s,p,kind==='cart'?'rail-bell':kind==='press'?'piston':kind==='rocket'?'fuse':'vent-ready');
}
function touches(z:HazardZone,t:number,e:Enemy,p:Point){
  const r=attacks[z.kind][2];
  switch(z.kind){
    case 'ram':return obstacleClearance(p.x,p.z,chassis(e))<1.28;
    case 'crusher':return distance(p,face(e,0,6.4))<r;
    case 'torch':return segmentCircle(z,flameEnd(z),p,r)!==undefined;
    case 'cart':return Math.abs(trolley(z,t).x-p.x)<2.45&&Math.abs(z.z-p.z)<r;
    case 'steel':return Math.abs(z.x-p.x)<r&&Math.abs(z.z-p.z)<steelRun/2;
    case 'gate':return obstacleClearance(p.x,p.z,gateBox(z))<.8;
    default:return distance(z,p)<r;
  }
}
function pull(s:Simulation,e:Enemy,p:Tank,rate:number){
  const a=bearing(p,e);
  if(distance(p,e)>3&&s.lineOfSight(e,p))s.move(p,Math.sin(a)*rate/60,Math.cos(a)*rate/60,.64,false);
}
export function resolveZones(s:Simulation,e:Enemy,op:Operation){
  const a=op.foundry!,t=op.tick;
  a.grace=a.grace.filter(g=>g.until>t);
  for(const z of a.zones){
    if(z.kind==='gate'&&t===z.end)s.obstacles=s.obstacles.filter(q=>q.id!==390);
    if(t>=z.end){
      if(op.phase===3&&t+MILL.open===a.next){a.hot=a.next;millCue(s,e,'overheat');}
      continue;
    }
    if(z.kind==='crusher'&&a.broken<=t){
      for(const p of s.targetPlayers())if(distance(p,e)<crusherPull.radius&&Math.abs(wrap(bearing(e,p)-e.bodyAngle))<crusherPull.halfAngle)
        pull(s,e,p,fitted(a,'magnet',t)?3.25:2.2);
    }
    if(t<z.fire||z.kind==='press'&&t>=z.fire+14)continue;
    if(t===z.fire)millCue(s,z.kind==='cart'?trolley(z,t):z,z.kind==='steam'?'vent-open':'slam');
    for(const p of s.targetPlayers()){
      if(z.hit.includes(p.id)||a.grace.some(g=>g.id===p.id)||!touches(z,t,e,p))continue;
      if((z.kind==='steam'||z.kind==='torch')&&!s.lineOfSight(z,p))continue;
      z.hit.push(p.id);a.grace.push({id:p.id,until:t+42});
      s.damageTank(p,damage[z.kind],e.id,'factory');
      if(p.hp>0&&!['steel','rocket','slag','torch'].includes(z.kind)){
        const angle=z.kind==='cart'?Math.sign(z.angle)*Math.PI/2:bearing(e,p);
        s.pushTank(e,p,{x:Math.sin(angle),z:Math.cos(angle)},'factory',{speed:17,duration:.26});
      }
    }
    if(z.kind==='gate'&&t===z.fire){
      if(![...s.targetPlayers(),...s.enemies,...s.portals].some(p=>touches(z,t,e,p)))s.obstacles.push(gateBox(z));
      else z.end=t+1;
    }
    if(z.kind==='cart'||z.kind==='press'||z.kind==='ram'){
      for(const unit of [...s.enemies])if(unit!==e&&touches(z,t,e,unit)&&!z.hit.includes(unit.id)){
        z.hit.push(unit.id);s.hurtEnemy(unit,230,z,'roma',undefined,'press',false);
      }
      if(z.kind==='ram')continue;
      const at=z.kind==='cart'?trolley(z,t):z;
      for(const o of s.obstacles)if(o.kind==='crate'&&obstacleClearance(at.x,at.z,o)<(z.kind==='cart'?1.4:3))
        damageGate(s,o,o.hp,false,'factory');
    }
  }
  a.zones=a.zones.filter(z=>z.end>t);
}
const sequence:Danger[][]=[
  ['press','cart','press','gate'],['steel','press','cart','gate','press'],['ram','crusher','slag','steam'],
];
export function attack(s:Simulation,e:Enemy,op:Operation,p:Tank,aim:Point){
  const a=op.foundry!,t=op.tick;
  if(a.hot>t||a.free&&t<a.free+MILL.breakout)return;
  const weapons=[...a.guns,...a.mounts];
  const crew=s.targetPlayers();
  if(a.pull>t)for(const q of crew)if(distance(e,q)<21)pull(s,e,q,1.1);
  for(const [i,v] of weapons.entries()){
    if(!v.hp||i>=2&&!mounted(a.mounts[i-2],t))continue;
    const kind='kind' in v?v.kind:'gun',base=i<2?barrel(e,i):socket(e,i-2);
    const driver=crew[i%crew.length]??p;
    const dest=driver===p?aim:driver;
    v.angle=bearing(base,dest);
    const period=a.panic?91:op.phase===1?157:125;
    const clock=t-a.born+23*i,beat=clock%period;
    if(kind==='repair'&&beat===0&&!a.panic){
      const damaged=weapons.find(q=>q.hp<=0);
      if(damaged){damaged.hp=85;millCue(s,e,'patch');}
    }
    if(kind==='magnet'&&a.broken<=t)for(const q of crew)if(distance(e,q)<17)pull(s,e,q,1.3);
    if(s.peak>1&&(kind==='torch'||kind==='rocket')&&beat===0&&t+100<a.next){
      if(kind==='rocket')zone(s,op,'rocket',base,dest);
      else if(distance(base,driver)<12)zone(s,op,'torch',base,base,v.angle);
    }
    const spinning=kind==='gatling';
    if(spinning?beat>30||beat%5!==0:kind!=='gun'||beat!==0)continue;
    // In solo, alternate the two barrels instead of pinning a driver with
    // a second lead shot during every dodge. A lone surviving gun still fires.
    if(kind==='gun'&&s.peak===1&&a.guns[1-i].hp&&Math.floor(clock/period)%2!==i)continue;
    if(a.zones.some(z=>z.kind==='crusher'||z.kind==='ram'))continue;
    if(t-a.born<68||a.zones.some(z=>Math.abs(t-z.fire)<22)||!s.lineOfSight(base,driver))continue;
    const tip=offset(base,v.angle,1.3);
    if(s.shoot(e,'enemy',spinning?3:6,false,'factory',v.angle,undefined,
      {...tip,y:i<2?3.2:6.1,barrel:i%2,speed:spinning?20:17}))v.shot=t;
  }
  // Leave half a beat between fronts. A second lane is only dangerous
  // when there is another live driver to take it.
  if(op.phase===2&&crew.length>1&&a.order%2===1&&a.next-t===54){
    const flank=crew.filter(v=>v.id!==p.id);
    zone(s,op,a.order%4===1?'rocket':'cart',e,flank[Math.floor(a.order/2)%flank.length]);
  }
  if(t<a.next||a.zones.length>=hazardLimit(s.peak))return;
  const list=sequence[op.phase-1];
  let kind=list[a.order%list.length];
  if(op.phase===3){
    if(a.zones.length)return;
    const gap=distance(e,p);
    if(kind==='ram'&&Math.abs(wrap(bearing(e,p)-e.bodyAngle))>.52)kind='slag';
    if((kind==='steam'||kind==='crusher')&&gap>16)kind='slag';
    if(kind==='ram'&&gap<9)kind='crusher';
    if(kind==='steam')aim=face(e,Math.sin(bearing(e,p)-e.bodyAngle)>0?7.6:-7.6,2.2);
    if(kind==='crusher')aim=face(e,0,6.4);
    if(kind==='ram'){
      let reach=19;
      do{aim=offset(e,e.bodyAngle,reach--);}while(reach>5&&!onLand(3,aim.x,aim.z,0,40));
    }
  }
  // Solo has one warning slot. Replace a scheduled attack so a new
  // launcher gets a turn even when the press occupies the entire interval.
  let origin:Point=e,facing:number|undefined;
  if(s.peak===1&&a.order%list.length===(op.phase===2?1:2)){
    const ready=a.mounts.flatMap<{kind:Danger;at:Point;angle:number}>((v,i)=>{
      const at=socket(e,i);
      if(!v.hp||!mounted(v,t)||v.kind!=='rocket'&&!(v.kind==='torch'&&distance(at,p)<12))return [];
      return [{kind:v.kind,at,angle:v.angle}];
    });
    if(ready.length){
      const tool=ready[Math.floor(a.order/list.length)%ready.length];
      kind=tool.kind;origin=tool.at;
      if(kind==='torch'){aim=origin;facing=tool.angle;}
    }
  }
  zone(s,op,kind,origin,aim,facing);
  if(op.phase===3&&!a.panic&&++a.heat===3){a.heat=0;a.next=t+attacks[kind][0]+attacks[kind][1]+MILL.open;}
  else a.next=t+(op.phase===1?210:op.phase===2?(s.peak===1?145:108):a.panic?127:167);
  e.attack++;a.order++;
}
