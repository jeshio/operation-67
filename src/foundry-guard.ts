import { bearing, distance, wrap } from './arsenal-shape';
import { CONFIG } from './config';
import { chassis, face } from './foundry-shape';
import type { Enemy, Point, Simulation, Tank } from './simulation';
import { obstacleClearance, obstacleHitTime, PROJECTILE } from './tank-shape';

interface Post extends Point {angle:number; incoming:boolean}
const radius=CONFIG.enemy.bastion.radius;
const dashSpeed=10.8;

// Intersect the actual shot with the whole deck, including oblique shots
// aimed at a corner. Put the shield a little outside the expected impact.
function intercept(boss:Enemy,from:Point,to:Point,incoming:boolean):Post|undefined{
  const hull=chassis(boss);
  if(obstacleHitTime(from,to,hull,PROJECTILE.radius)===undefined)return;
  const u=obstacleHitTime(from,to,hull,2.35)!;
  return {x:from.x+(to.x-from.x)*u,z:from.z+(to.z-from.z)*u,angle:bearing(to,from),incoming};
}

export function assignGuards(s:Simulation,boss:Enemy,players:Tank[]){
  const available=s.enemies.filter(q=>q.kind==='bastion'&&!q.knockback);
  if(!available.length)return;
  const used:Point[]=[],hull=chassis(boss);
  const post=(q:Post|undefined,seconds=Infinity)=>{
    if(!q||!available.length||!s.walkable(q.x,q.z,radius)||obstacleClearance(q.x,q.z,hull)<1||
      players.some(p=>distance(p,q)<1.5)||used.some(v=>distance(v,q)<3.35))return;
    let best=Infinity,winner=-1;
    for(const [i,g] of available.entries()){
      const d=distance(g,q);
      const direct=s.canDrive(g,q,radius)&&obstacleHitTime(g,q,hull,.74)===undefined;
      if(q.incoming&&(!direct||d>1.65+seconds*dashSpeed))continue;
      const cost=d+(direct?0:9)+Math.min(2,distance(g.target,q))*.65;
      if(cost<best){best=cost;winner=i;}
    }
    if(winner<0)return;
    const g=available.splice(winner,1)[0];
    if(distance(g.target,q)>2.5)g.pathTimer=0;
    g.target={x:q.x,z:q.z};g.angle=q.angle;g.attackHit=q.incoming;
    used.push(q);
  };
  const shots: {q:Post;seconds:number}[]=[];
  for(const b of s.bullets){
    if(b.owner==='enemy'||b.life<=0)continue;
    const duration=Math.min(.92,b.life);
    const q=intercept(boss,b,{x:b.x+b.vx*duration,z:b.z+b.vz*duration},true);
    if(q&&s.lineOfSight(b,q))shots.push({q,seconds:distance(q,b)/Math.max(1,Math.hypot(b.vx,b.vz))});
  }
  for(const shot of shots.sort((l,r)=>l.seconds-r.seconds))post(shot.q,shot.seconds);
  // Cover distinct shooters first. Spare tanks guard the flanks and stern,
  // leaving the central launch pads clear.
  for(const p of players)post(intercept(boss,p,boss,false));
  for(const [x,z] of [[-10.25,0],[10.25,0],[0,-8.2],[-5.4,8.3],[5.4,8.3],[-7,-8.1],[7,-8.1]]){
    if(!available.length)break;
    const point=face(boss,x,z);
    post({...point,angle:bearing(boss,point),incoming:false});
  }
  for(const g of available){
    g.target={x:g.x,z:g.z};g.angle=bearing(boss,g);g.attackHit=false;
  }
}

export function screenFactory(s:Simulation,g:Enemy,boss:Enemy,p:Tank|undefined,dt:number){
  const hull=chassis(boss),goal=g.target,at=obstacleClearance(g.x,g.z,hull);
  const speed=g.attackHit?dashSpeed:5.3;
  if(at<radius){
    // A turn or a ram can overtake the escort. Exit by the closest edge.
    const c=Math.cos(boss.bodyAngle),sn=Math.sin(boss.bodyAngle);
    const x=(g.x-boss.x)*c-(g.z-boss.z)*sn,z=(g.x-boss.x)*sn+(g.z-boss.z)*c;
    const edge=hull.w/2-Math.abs(x)<hull.d/2-Math.abs(z)?
      face(boss,Math.sign(x||1)*(hull.w/2+1),z):face(boss,x,Math.sign(z||1)*(hull.d/2+1));
    s.follow(g,[edge],dashSpeed,radius,dt);
    g.pathTimer=0;
  }else{
    const walls=[...s.obstacles,hull];
    if(s.canDrive(g,goal,radius,walls)){
      g.path=[];g.pathTimer=0;
      s.follow(g,[goal],speed,radius,dt);
    }else{
      if(g.pathTimer<=0){
        g.path=s.findPath(g,goal,radius,600,walls);
        g.pathTimer=.32;
      }
      if(g.path.length&&obstacleHitTime(g,g.path[0],hull,.8)===undefined)s.follow(g,g.path,speed,radius,dt);
    }
  }
  g.bodyAngle=g.angle;
  // Do not swivel a protecting shield away to fire a shot at another driver.
  return p&&!g.attackHit&&Math.abs(wrap(g.angle-bearing(g,p)))<.22;
}
