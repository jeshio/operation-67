import { PAIR, connector, pairWalls } from './omega-shape';
import { azimuth, port } from './citadel-shape';
import { cylinder, GRID, loaded, repairActive, repairPoint, WALK } from './walker-shape';
import { gunDronePoint, SIEGE } from './siege-shape';
import { boiler, hot } from './works-shape';
import { BASTION, chassis, furnace, socket, barrel, mounted } from './foundry-shape';
import { dockHull, fixtures } from './arsenal-shape';
import { FACTORY, firebox, hinge, exposed, shopHull } from './factory-shape';
import { POLE } from './pole-shape';
import { HURRICANE } from './hurricane-shape';
import { principalKind, sizes, rotarySize, barrierSize } from './boss-size';
import { isStroke, wing, indexOfArm, type Stroke, type Vise } from './vise-shape';
import { rangedKind } from './ranged-shape';
import type { Operation } from './operation';
import { boreSpec, submerged, mountedBlade, offset, DISC, toolKind } from './melee-shape';
import { CONFIG as C, type EnemyKind, type Obstacle } from './config';
import type { Enemy, Point } from './simulation';
import { isRaceBossKind, RACE_BOSSES } from './race-boss';

/** Movement clearance is deliberately separate from the visible armour hit area. */
export const HULL = {
  width: 1.25, length: 1.8, trackX: .77, trackWidth: .42, trackLength: 2.15,
  trackHitWidth: .54, // Includes the cleats and outside wheels.
  flankerStretch: 1.3, ramZ: 1.3, ramLength: 1.3, ramWidth: 1.76,
  shieldWidth: 2.5, shieldLength: .18, shieldZ: .8,
  factoryWidth: 1.6, factoryLength: 1.3, factoryZ: -.5,
} as const;
export const PROJECTILE = { radius: .15, coverRadius: .12 } as const;
export const enemyModelScale = (kind: EnemyKind) => C.enemy[kind].radius / .7;

export function raceBossHull(enemy: Pick<Enemy,'kind'|'x'|'z'|'bodyAngle'>) {
  if (!isRaceBossKind(enemy.kind)) return;
  const {width,length}=RACE_BOSSES[enemy.kind];
  return {id:0,x:enemy.x,z:enemy.z,w:width,d:length,yaw:enemy.bodyAngle,kind:'cover' as const,hp:Infinity};
}

export function boxesOverlap(a: Obstacle, b: Obstacle) {
  const dx=b.x-a.x,dz=b.z-a.z;
  if (Math.abs(dx)>(a.w+a.d+b.w+b.d)/2 || Math.abs(dz)>(a.w+a.d+b.w+b.d)/2) return false;
  const aa=a.yaw??0, ba=b.yaw??0;
  for (const angle of [aa,aa+Math.PI/2,ba,ba+Math.PI/2]) {
    const extent=(box:Obstacle,yaw:number)=>box.w/2*Math.abs(Math.cos(angle-yaw))+box.d/2*Math.abs(Math.sin(angle-yaw));
    if (Math.abs(dx*Math.cos(angle)-dz*Math.sin(angle))>=extent(a,aa)+extent(b,ba)) return false;
  }
  return true;
}

/** Earliest contact along a segment; starting inside a shape is an immediate hit. */
export function segmentBox(from: Point, to: Point, x: number, z: number, halfX: number, halfZ: number): number | undefined {
  let enter = 0, exit = 1;
  for (const [p, d, min, max] of [[from.x, to.x-from.x, x-halfX, x+halfX], [from.z, to.z-from.z, z-halfZ, z+halfZ]]) {
    if (Math.abs(d) < 1e-10) { if (p < min || p > max) return; continue; }
    const a=(min-p)/d, b=(max-p)/d;
    enter=Math.max(enter,Math.min(a,b)); exit=Math.min(exit,Math.max(a,b));
    if (enter > exit) return;
  }
  return enter;
}
export function segmentCircle(from: Point, to: Point, center: Point, radius: number): number | undefined {
  const x=from.x-center.x,z=from.z-center.z,dx=to.x-from.x,dz=to.z-from.z;
  const c=x*x+z*z-radius*radius;if(c<=0)return 0;
  const a=dx*dx+dz*dz,b=x*dx+z*dz,d=b*b-a*c;if(a<1e-12||d<0)return;
  const t=(-b-Math.sqrt(d))/a;return t>=0&&t<=1?t:undefined;
}
export function obstacleClearance(x: number, z: number, obstacle: Obstacle) {
  const dx=x-obstacle.x,dz=z-obstacle.z,yaw=obstacle.yaw??0;
  const c=yaw?Math.cos(yaw):1,s=yaw?Math.sin(yaw):0;
  const edgeX=Math.max(0,Math.abs(dx*c-dz*s)-obstacle.w/2);
  const edgeZ=Math.max(0,Math.abs(dx*s+dz*c)-obstacle.d/2);
  return Math.hypot(edgeX,edgeZ);
}
export function obstacleRouteClearance(x: number, z: number, o: Obstacle) {
  const dx=x-o.x,dz=z-o.z,yaw=o.yaw??0;
  const c=yaw?Math.cos(yaw):1,s=yaw?Math.sin(yaw):0;
  return Math.max(0,Math.abs(dx*c-dz*s)-o.w/2,Math.abs(dx*s+dz*c)-o.d/2);
}
export function streetHull(e:Pick<Enemy,'x'|'z'|'bodyAngle'>):Obstacle{
  const w=sizes.hail.radius*2;
  return {x:e.x,z:e.z,w,d:w*1.28,yaw:e.bodyAngle,id:0,hp:Infinity,kind:'cover'};
}
export function hurricaneHull(e:Pick<Enemy,'x'|'z'|'bodyAngle'>,pole=false):Obstacle{
  const size=pole?POLE:HURRICANE;
  return {x:e.x,z:e.z,w:size.width,d:size.length,yaw:e.bodyAngle,id:0,hp:Infinity,kind:'cover'};
}
/** Only raised, intact jaws block driving. Use the same moving boxes as projectiles. */
export function viseJaws(op?:Operation){
  const g=op?.ranged;
  if(!op?.vise||!isStroke(g)||g.press.action!=='clamp'||op.tick>=g.end)return;
  const jaws:Obstacle[]=[];
  for(const side of [-1,1]){
    if(!op.vise.arms[indexOfArm(side)].hp)continue;
    const jaw=wing(g,side,op.tick);
    if(jaw.active)jaws.push(jaw.box);
  }
  return jaws;
}
// A deploying jaw may already overlap the driver. Keep the tangential
// component and any movement away, even along a diagonal panel.
export function slideAlongJaw(p:Point,dx:number,dz:number,r:number,jaw:Obstacle){
  const a=jaw.yaw??0,c=Math.cos(a),s=Math.sin(a);
  const x=(p.x-jaw.x)*c-(p.z-jaw.z)*s,z=(p.z-jaw.z)*c+(p.x-jaw.x)*s;
  const ax=Math.abs(x)-jaw.w/2,az=Math.abs(z)-jaw.d/2;
  const d=Math.hypot(Math.max(0,ax),Math.max(0,az));
  if(d>=r+Math.hypot(dx,dz))return {dx,dz};
  const nx=(Math.sign(x)||1)*(d?Math.max(0,ax)/d:ax>az?1:0);
  const nz=(Math.sign(z)||1)*(d?Math.max(0,az)/d:ax>az?0:1);
  const wx=c*nx+s*nz,wz=c*nz-s*nx;
  const into=Math.min(0,dx*wx+dz*wz+Math.max(0,d-r));
  return {dx:dx-into*wx,dz:dz-into*wz};
}
export function clearOfJaws(p:Point,x:number,z:number,r:number,jaws:Obstacle[]){
  return jaws.every(o=>obstacleClearance(x,z,o)>=r-1e-8||
    obstacleRouteClearance(x,z,o)>=obstacleRouteClearance(p.x,p.z,o)-1e-8);
}
export function obstacleHitTime(from: Point, to: Point, o: Obstacle, radius: number) {
  const w=o.w/2+radius,d=o.d/2+radius;
  if(!o.yaw){
    if(Math.max(from.x,to.x)<o.x-w||Math.min(from.x,to.x)>o.x+w||Math.max(from.z,to.z)<o.z-d||Math.min(from.z,to.z)>o.z+d)return;
    return segmentBox(from,to,o.x,o.z,w,d);
  }
  const c=Math.cos(o.yaw),s=Math.sin(o.yaw);
  const local=(p:Point)=>({x:(p.x-o.x)*c-(p.z-o.z)*s,z:(p.x-o.x)*s+(p.z-o.z)*c});
  return segmentBox(local(from),local(to),0,0,w,d);
}
export function coverHitTime(from: Point, to: Point, o: Obstacle, radius:number=PROJECTILE.coverRadius) {
  return obstacleHitTime(from,to,o,radius);
}
export function viseContact(from:Point,to:Point,g:Stroke,t:number,v:Vise){
  let closest:{time:number;side:number}|undefined;
  for(const side of [-1,1]){
    if(!v.arms[indexOfArm(side)].hp)continue;
    const arm=wing(g,side,t);
    if(!arm.active)continue;
    // Rechecking the interpolated contact can round just outside the plate.
    const time=obstacleHitTime(from,to,arm.box,PROJECTILE.radius+(from===to?1e-6:0));
    if(time!==undefined&&(!closest||time<closest.time))closest={time,side};
  }
  return closest;
}
export function panelHit(from:Point,to:Point,g:Stroke,t:number,v:Vise|undefined){
  return v&&viseContact(from,to,g,t,v)?.time;
}
export function enemyHitTime(from: Point, to: Point, e: Pick<Enemy,'x'|'z'|'bodyAngle'|'angle'|'kind'>&{id?:number}, op?:Operation): number | undefined {
  if(op?.fort&&e.kind==='citadel'){
    if(op.siege){
      const q=op.siege.omega?.pair;
      if(q){
        if(q.move==='deploy')return;
        const beta=e.id!==op.siege.source;
        const node=connector(q,e,beta,op.tick-q.since);
        let first=segmentCircle(from,to,e,PAIR.radius+PROJECTILE.radius);
        if(node)first=Math.min(first??Infinity,segmentCircle(from,to,node,PAIR.node+PROJECTILE.radius)??Infinity);
        if(beta)for(const w of pairWalls(q,op.tick,e))
          first=Math.min(first??Infinity,obstacleHitTime(from,to,w,PROJECTILE.radius)??Infinity);
        return first===Infinity?undefined:first;
      }
      const hull=segmentCircle(from,to,e,SIEGE.rim);
      const w=op.siege.walk;
      if(w&&(loaded(w,op.tick)||repairActive(w,op.tick))){
        const repair=w.move==='fault';
        const ram=segmentCircle(from,to,repair?repairPoint(w):cylinder(w),(repair?GRID.droneRadius:WALK.ram)+PROJECTILE.radius);
        if(ram!==undefined)return Math.min(ram,hull??1);
      }
      const d=op.siege.drone;
      const drone=d&&segmentCircle(from,to,gunDronePoint(d,op.tick),SIEGE.droneRadius+PROJECTILE.radius);
      return drone===undefined?hull:hull===undefined?drone:Math.min(drone,hull);
    }
    let best=segmentCircle(from,to,e,sizes.citadel.radius+PROJECTILE.radius);
    const angle=op.attack?azimuth(op.attack,op.tick):op.fort.angle;
    for(let i=0;i<4;i++){
      const t=segmentCircle(from,to,port(e,angle,i),.53+PROJECTILE.radius);
      if(t!==undefined&&(best===undefined||t<best))best=t;
    }
    return best;
  }
  if(op?.arsenal&&e.kind==='factory'){
    let first=obstacleHitTime(from,to,dockHull(e),PROJECTILE.radius);
    for(const q of fixtures(op,e)){
      const hit=segmentCircle(from,to,q.p,q.r+PROJECTILE.radius);
      if(hit!==undefined&&(first===undefined||hit<first))first=hit;
    }
    return first;
  }
  if(op&&e.kind==='factory'){
    let earliest=obstacleHitTime(from,to,op.foundry?chassis(e):shopHull(e),PROJECTILE.radius);
    if(op.foundry){
      const a=op.foundry;
      const parts=[...a.guns,...a.mounts];
      for(let i=-1;i<parts.length;i++){
        if(i<0?!a.panic&&a.hot<=op.tick&&a.pull<=op.tick:!parts[i].hp)continue;
        if(i>=2&&!mounted(a.mounts[i-2],op.tick))continue;
        const at=i<0?furnace(e):i<2?barrel(e,i):socket(e,i-2);
        const time=segmentCircle(from,to,at,(i<0?1.18:.76)+PROJECTILE.radius);
        if(time!==undefined&&(earliest===undefined||time<earliest))earliest=time;
      }
    }
    if(op.boiler&&op.boiler.hot>op.tick){
      const t=segmentCircle(from,to,firebox(e),1.17+PROJECTILE.radius);
      if(t!==undefined&&(earliest===undefined||t<earliest))earliest=t;
    }
    if(hot(op)){
      const t=segmentCircle(from,to,boiler,1.12+PROJECTILE.radius);
      if(t!==undefined&&(earliest===undefined||t<earliest))earliest=t;
    }
    const g=op.production?.cycle;
    if(g?.kind==='batch')for(const l of g.lines)if(exposed(l,op.tick)){
      const hit=segmentCircle(from,to,hinge(g,l),FACTORY.hingeRadius+PROJECTILE.radius);
      if(hit!==undefined&&(earliest===undefined||hit<earliest))earliest=hit;
    }
    return earliest;
  }
  if(op&&e.kind==='hail'){
    const hull=op.hurricane||op.pole?hurricaneHull(e,!!op.pole):streetHull(e);
    return obstacleHitTime(from,to,hull,PROJECTILE.radius);
  }
  if(op&&rangedKind(e.kind)){
    const r=(e.kind==='squall'?rotarySize(op.variant):e.kind==='barrier'?barrierSize(op.variant):sizes[e.kind]).radius;
    const body=obstacleHitTime(from,to,{x:e.x,z:e.z,w:2*r,d:2*r*1.08,
      yaw:e.bodyAngle,id:0,hp:Infinity,kind:'cover'},PROJECTILE.radius);
    const g=op.ranged;
    const plate=g?.kind==='barrier'&&e.kind==='barrier'?panelHit(from,to,g,op.tick,op.vise):undefined;
    return plate===undefined?body:body===undefined?plate:Math.min(body,plate);
  }
  if(op&&toolKind(e.kind)){
    const move=op.melee;
    const rig=e.kind==='drill'?boreSpec(op.variant):undefined;
    if(rig&&move?.kind==='drill'&&submerged(move,op.tick))return;
    const body=segmentCircle(from,to,e,(rig??sizes[e.kind]).radius+PROJECTILE.radius);
    const disk=mountedBlade(move?.kind==='saw'?move:undefined,op.tick);
    const tool=rig?offset(e,e.bodyAngle,rig.tip):offset(e,e.bodyAngle+disk.angle,disk.distance);
    const hit=tool&&segmentCircle(from,to,tool,(rig?rig.bit:DISC.radius)+PROJECTILE.radius);
    return hit===undefined?body:body===undefined?hit:Math.min(hit,body);
  }
  const hull=raceBossHull(e);
  if(hull)return obstacleHitTime(from,to,hull,PROJECTILE.radius);
  const scale=op&&principalKind(e.kind)?sizes[e.kind].radius:enemyModelScale(e.kind), margin=PROJECTILE.radius/scale;
  const local=(p:Point,angle:number):Point=>{const x=p.x-e.x,z=p.z-e.z,c=Math.cos(angle),s=Math.sin(angle);return{x:(x*c-z*s)/scale,z:(x*s+z*c)/scale};};
  const a=local(from,e.bodyAngle),b=local(to,e.bodyAngle),stretch=e.kind==='flanker'?HULL.flankerStretch:1;
  let earliest:number|undefined;
  const box=(a:Point,b:Point,x:number,z:number,w:number,d:number)=>{
    const t=segmentBox(a,b,x,z,w/2+margin,d/2+margin);
    if(t!==undefined&&(earliest===undefined||t<earliest))earliest=t;
  };
  box(a,b,0,0,HULL.width,HULL.length*stretch);
  for(const x of [-HULL.trackX,HULL.trackX])box(a,b,x,0,HULL.trackHitWidth,HULL.trackLength*stretch);
  if(e.kind==='saw'||e.kind==='drill')box(a,b,0,HULL.ramZ,HULL.ramWidth,HULL.ramLength);
  if(e.kind==='factory')box(a,b,0,HULL.factoryZ,HULL.factoryWidth,HULL.factoryLength);
  const ta=local(from,e.angle),tb=local(to,e.angle);
  box(ta,tb,0,0,1.13,1.05);
  if(e.kind==='bastion'&&op?.foundry)box(ta,tb,0,BASTION.z,BASTION.width,BASTION.depth);
  if(e.kind==='barrier')box(ta,tb,0,HULL.shieldZ,HULL.shieldWidth,HULL.shieldLength);
  return earliest;
}
