import { azimuth, port } from './citadel-shape';
import { boiler, hot } from './works-shape';
import { FACTORY, hinge, exposed } from './factory-shape';
import { principalKind, sizes, rotarySize } from './boss-size';
import { GATE, gatePanel, localPoint, rangedKind, type Gate } from './ranged-shape';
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
export function panelHit(from:Point,to:Point,g:Gate,t:number){
  let at:number|undefined;
  for(const side of [-1,1]){
    const panel=gatePanel(g,side,t);
    if(!panel.active)continue;
    const center=localPoint(g.origin,g.angle,panel.x,GATE.z);
    const hit=obstacleHitTime(from,to,{...center,yaw:g.angle,w:GATE.width,d:GATE.depth,
      kind:'cover',id:0,hp:Infinity},PROJECTILE.radius+1e-7);
    if(hit!==undefined&&(at===undefined||hit<at))at=hit;
  }
  return at;
}
export function enemyHitTime(from: Point, to: Point, e: Pick<Enemy,'x'|'z'|'bodyAngle'|'angle'|'kind'>, op?:Operation): number | undefined {
  if(op?.fort&&e.kind==='citadel'){
    let best=segmentCircle(from,to,e,sizes.citadel.radius+PROJECTILE.radius);
    const angle=op.attack?azimuth(op.attack,op.tick):op.fort.angle;
    for(let i=0;i<4;i++){
      const t=segmentCircle(from,to,port(e,angle,i),.53+PROJECTILE.radius);
      if(t!==undefined&&(best===undefined||t<best))best=t;
    }
    return best;
  }
  if(op&&e.kind==='factory'){
    let earliest=obstacleHitTime(from,to,{x:e.x,z:e.z,w:FACTORY.width,d:FACTORY.length,
      yaw:e.bodyAngle,id:0,kind:'cover',hp:Infinity},PROJECTILE.radius);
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
  if(op&&rangedKind(e.kind)){
    const r=(e.kind==='squall'?rotarySize(op.variant):sizes[e.kind]).radius;
    const body=obstacleHitTime(from,to,{x:e.x,z:e.z,w:2*r,d:2*r*(e.kind==='hail'?1.28:1.08),
      yaw:e.bodyAngle,id:0,hp:Infinity,kind:'cover'},PROJECTILE.radius);
    const g=op.ranged;
    const plate=g?.kind==='barrier'&&e.kind==='barrier'?panelHit(from,to,g,op.tick):undefined;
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
  if(e.kind==='barrier')box(ta,tb,0,HULL.shieldZ,HULL.shieldWidth,HULL.shieldLength);
  return earliest;
}
