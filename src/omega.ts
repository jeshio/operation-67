import type { Enemy, Point, Simulation, Tank } from './simulation';
import type { CoopSimulation } from './coop';
import type { Operation } from './operation';
import { CONFIG } from './config';
import { launchField, onField } from './arenas';
import { plinthId } from './launch-table';
import { stroke } from './launch-sequence';
import { sampleDrivers } from './siege';
import { localAngle } from './siege-shape';
import { at, bearing, mix } from './walker-shape';
import { obstacleClearance, PROJECTILE } from './tank-shape';
import { bounded, brakeAge, connector, jawGap, laneDistance, linkedPod, PAIR, plasmaCharge, plasmaPort, PURSUIT,
  pairDuration, pairWalls, sucking, type Pair, type PairMove } from './omega-shape';

const position=({x,z}:Point)=>({x,z});
const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
const order:PairMove[]=['chase','slam','link','chase','scissors','transfer','chase','vise'];
function sound(s:Simulation,p:Point,cue:string){
  s.emit('scenery',p,undefined,'citadel',{weapon:'omega-'+cue});
}
export function releasePair(s:CoopSimulation,op:Operation){
  const v=op.siege!,omega=v.omega!,origin=position(s.enemies[0]);
  s.obstacles=s.obstacles.filter(o=>o.id<plinthId);
  s.enemies=[1,-1].map((side,i)=>{
    const e=s.createEnemy('citadel',bounded(at(origin,Math.PI/2+.708,side*11.26)),i?undefined:v.source);
    e.angle=e.bodyAngle=.708+side*Math.PI*.1;
    e.hp=e.maxHp=i?Math.floor(omega.maxHp/2):Math.ceil(omega.maxHp/2);
    return e;
  });
  omega.pair={move:'deploy',since:op.tick,cycle:0,target:s.targetPlayers()[0].id,hit:[],
    center:origin,axis:0,from:s.enemies.map(position),panels:[0,0],lost:[0,0],finished:0};
  v.tracks=[];
  sound(s,origin,'deploy');
}
function enter(s:Simulation,op:Operation,q:Pair,move:PairMove){
  q.move=move;q.since=op.tick;q.hit=[];q.from=s.enemies.map(position);
  for(const e of s.enemies)e.state='move';
  q.panels=move==='vise'?[PAIR.wall,PAIR.wall]:[move==='chase'?PAIR.guard:0,0];
  if(move!=='stun')sound(s,q.center,move);
}
// Test the actual exit alleys before committing the vice. The nearest
// orientation wins ties, so the machines don't swap sides without reason.
function alignVise(s:Simulation,q:Pair){
  let best=-1,yaw=q.axis;
  for(let i=0;i<16;i++){
    const a=q.axis+(i%2?1:-1)*Math.ceil(i/2)*Math.PI/16;
    let score=0;
    for(const side of [-1,1]){
      const clear=(angle:number,r:number)=>{
        const p=at(q.center,angle,r*side);
        return s.walkable(p.x,p.z,1.15);
      };
      if(clear(a+Math.PI/2,11.5)&&clear(a+Math.PI/2,13)){
        score+=6;
        if([3,6,9].every(r=>clear(a+Math.PI/2,r)))score+=3;
      }
      if([4,7,10].every(r=>clear(a,r)))score++;
    }
    if(score>best){yaw=a;best=score;}
  }
  q.axis=localAngle(yaw);
}
// Hovering over cover is fine, burying the relay socket in a bunker is not.
// Pick the nearest clear angle once and keep that destination across handover.
function relayPosition(s:Simulation,center:Point,axis:number){
  const cover=s.obstacles.filter(o=>o.kind==='cover');
  for(let i=0;i<=12;i++){
    const angle=axis+(i%2?1:-1)*Math.ceil(i/2)*Math.PI/12;
    const goal=bounded(at(center,angle,12));
    const node=at(goal,bearing(goal,center),PAIR.socket);
    if(s.walkable(node.x,node.z,PAIR.node,cover)&&s.lineOfSight(center,node,PROJECTILE.radius,undefined,cover))return goal;
  }
  return bounded(at(center,axis,12));
}
function start(s:Simulation,op:Operation,q:Pair,players:Tank[]){
  const [a,b]=s.enemies,solo=!a.hp||!b.hp;
  const move=solo?(q.cycle%2===0?'chase':a.hp?'slam':'transfer'):order[q.cycle%order.length];
  const p=players[q.cycle++%players.length];
  q.target=p.id;
  const v=op.siege!.tracks.find(t=>t.id===p.id)!;
  const lead={x:p.x+v.vx*.6,z:p.z+v.vz*.6};
  q.axis=localAngle(bearing(a,b)+(q.cycle%2 ? 0.42 : -.42));
  const formation=move==='link'||move==='scissors'||move==='vise';
  q.center=bounded(lead,formation?6.5:PAIR.radius);
  if(formation&&dist(q.center,bounded(lead,17))>.1){
    q.axis=localAngle(bearing(q.center,bounded(lead,17))+Math.PI/2);
  }
  if(move==='vise')alignVise(s,q);
  if(move==='transfer'){
    q.axis=bearing(a.hp?a:b,p);
    if(a.hp)b.target=relayPosition(s,q.center,bearing(a,b));
  }
  enter(s,op,q,move);
}
function steer(e:Enemy,to:Point,speed:number){
  const goal=bounded(to);
  if(e.state==='windup'){
    // A charging gun can coast along its sightline, never strafe it over the driver.
    const along=(goal.x-e.x)*Math.sin(e.angle)+(goal.z-e.z)*Math.cos(e.angle);
    const next=at(e,e.angle,Math.max(-speed/60,Math.min(speed/60,along)));
    if(onField(launchField,next.x,next.z,PAIR.radius))Object.assign(e,next);
    return;
  }
  Object.assign(e,mix(e,goal,Math.min(1,speed/60/Math.max(.01,dist(e,goal)))));
}
function face(e:Enemy,p:Point){
  const a=localAngle(bearing(e,p)-e.angle);
  e.angle=e.bodyAngle=localAngle(e.angle+Math.max(-.12,Math.min(.12,a)));
}
function plasma(s:Simulation,e:Enemy,alpha:boolean,charge:number|undefined,aim:Point|undefined){
  // The host already replicates the pose and state. Keep that exact angle
  // after lock, including across a handover or a change of target.
  if(charge===undefined||charge===0){
    if(aim)face(e,aim);
    e.state=charge===0?'windup':'move';
    if(charge===0&&(alpha||s.enemies[0].state!=='windup'))sound(s,e,'charge');
    return;
  }
  if(charge!==1||e.state!=='windup')return;
  e.state='move';
  for(const side of [-1,1]){
    const {tip,angle}=plasmaPort(e,alpha,side);
    s.shoot(e,'enemy',alpha?10:8,false,'omega-plasma',angle,undefined,
      {...tip,y:2.18,barrel:side===1?1:0,speed:PURSUIT.plasma});
  }
}
function breakLink(s:Simulation,op:Operation,q:Pair,p:Point){
  enter(s,op,q,'stun');
  s.restoreSquadDash();
  sound(s,p,'stun');
}
export function pairImpact(s:Simulation,op:Operation,e:Enemy,p:Point,amount:number){
  const q=op.siege!.omega!.pair!,age=op.tick-q.since,beta=e.id!==op.siege!.source;
  if(!e.hp||q.move==='deploy')return 0;
  if(beta)for(const wall of pairWalls(q,op.tick,e)){
    if(obstacleClearance(p.x,p.z,wall)>PROJECTILE.radius+.001)continue;
    if(wall.id>=0){
      q.panels[wall.id]=Math.max(0,wall.hp-amount);
      if(!q.panels[wall.id]){
        // One reward per vice, including simultaneous hits on opposite jaws.
        if(q.move==='vise'&&q.panels[1-wall.id]>0)s.restoreSquadDash();
        sound(s,p,'shatter');
      }
    }
    s.emit('shield',p,undefined,'enemy',{target:e.id,weapon:'citadel'});
    return 0;
  }
  const node=connector(q,e,beta,age);
  if(node&&dist(p,node)<=PAIR.node+PROJECTILE.radius+.001)breakLink(s,op,q,p);
  return amount*(q.move==='stun'?2:1);
}
export function afterPairHit(s:Simulation,op:Operation,e:Enemy){
  const omega=op.siege!.omega!,q=omega.pair!;
  omega.hp=s.enemies[0].hp+s.enemies[1].hp;
  if(e.hp)return;
  q.lost[s.enemies.indexOf(e)]=op.tick;
  enter(s,op,q,'stun');
  sound(s,e,'fall');
  s.emit('explode',e,undefined,'enemy',{tier:'boss',weapon:'omega-fall'});
  if(!omega.hp){
    q.finished=op.tick;
    s.bullets=[];s.hazards=[];
  }
}

export function advancePair(s:CoopSimulation,op:Operation){
  const v=op.siege!,q=v.omega!.pair!,players=s.targetPlayers();
  if(q.finished||!players.length)return;
  sampleDrivers(v,players);
  if(op.tick-q.since>=pairDuration[q.move])start(s,op,q,players);
  const age=op.tick-q.since,[a,b]=s.enemies,move=q.move;
  const p=players.find(t=>t.id===q.target)??players[0];
  const other=players.find(t=>t!==p)??p;
  const hit=(test:(player:Tank)=>boolean,amount:number,source=a.hp?a:b)=>{
    for(const t of players)if(!q.hit.includes(t.id)&&test(t)){
      q.hit.push(t.id);
      s.damageTank(t,amount,source.id,'citadel',{x:source.x-t.x,z:source.z-t.z});
    }
  };
  const aim=(e:Enemy,t:Tank)=>{
    const tr=v.tracks.find(h=>h.id===t.id)!;
    const lead=Math.min(.86,dist(e,t)/32);
    return {x:t.x+tr.vx*lead,z:t.z+tr.vz*lead};
  };
  for(const e of s.enemies)e.recoil=Math.max(0,e.recoil-.065);
  if(move==='stun'){
    if(a.hp&&b.hp&&dist(q.from[0],q.from[1])<10){
      for(const [i,e] of s.enemies.entries()){
        const kick=at(q.from[i],bearing(q.from[1-i],q.from[i]),4);
        Object.assign(e,mix(q.from[i],bounded(kick),stroke(age,0,24)));
      }
    }
    return;
  }
  if(move==='deploy'){
    for(const e of s.enemies)face(e,p);
  }else if(move==='chase'){
    if(a.hp){
      if(!brakeAge(age))steer(a,at(p,bearing(p,a),PURSUIT.range),age<PURSUIT.boostTicks?PURSUIT.boost:PURSUIT.cruise);
      plasma(s,a,true,plasmaCharge(move,true,age),aim(a,p));
    }
    if(b.hp){
      const flank=at(other,bearing(other,a.hp?a:b)+(a.hp?(q.cycle%2?1:-1)*1.04:0),a.hp?12:10);
      const goal=a.hp&&dist(a,b)<7?at(a,bearing(a,b),7):flank;
      steer(b,goal,PURSUIT.escort);
      const charge=!a.hp||players.length>1?plasmaCharge(move,false,age):undefined;
      const pull=sucking(q,age);
      plasma(s,b,false,charge,pull?undefined:aim(b,other));
      if(age===PURSUIT.pull)sound(s,b,'pull');
      if(pull)for(const t of players){
        if(dist(b,t)>PAIR.reach||dist(b,t)<3||Math.abs(localAngle(bearing(b,t)-b.angle))>PAIR.cone)continue;
        const k=3.3/60;
        s.move(t,k*(b.x-t.x)/dist(t,b),k*(b.z-t.z)/dist(t,b),CONFIG.player.radius,false);
      }
    }
  }else if(move==='slam'){
    if(age<50)face(a,q.center);
    Object.assign(a,mix(q.from[0],q.center,stroke(age,38,27)));
    if(age===65){
      sound(s,a,'impact');
      hit(t=>dist(t,a)<=PAIR.slam,39);
    }
    if(b.hp){
      steer(b,at(q.center,q.axis,13),PURSUIT.escort);
      plasma(s,b,false,players.length>1?plasmaCharge(move,false,age):undefined,aim(b,other));
    }
  }else if(move==='link'){
    for(const [i,e] of s.enemies.entries()){
      Object.assign(e,mix(q.from[i],linkedPod(q,i?1:-1,age),stroke(age,0,54)));
      face(e,i?other:p);
    }
    if(age===87)sound(s,q.center,'beam');
    if(age>=87&&age<189)hit(t=>laneDistance(t,a,b)<=PAIR.beam+CONFIG.player.radius,32);
  }else if(move==='scissors'){
    for(const [i,e] of s.enemies.entries()){
      const r=16-12.95*stroke(age,84,34);
      Object.assign(e,mix(q.from[i],bounded(at(q.center,q.axis,(i?1:-1)*r)),stroke(age,0,51)));
      face(e,q.center);
      if(age>=84&&age<=118)hit(t=>dist(e,t)<=PAIR.radius+CONFIG.player.radius,43,e);
    }
    if(age===84)sound(s,q.center,'rush');
    if(age===118){
      sound(s,q.center,'impact');
      // The collision rewards a clean dodge by the whole squad.
      if(!q.hit.length)breakLink(s,op,q,q.center);
    }
  }else if(move==='transfer'){
    const gun=a.hp?a:b;
    if(a.hp&&age<52){
      const u=stroke(age,0,52);
      const goal=at(q.center,bearing(q.from[1],q.from[0]),12);
      Object.assign(a,mix(q.from[0],bounded(goal),u));
      Object.assign(b,mix(q.from[1],b.target,u));
    }
    if(age<90)q.axis=bearing(gun,aim(gun,p));
    if(a.hp)face(a,at(a,q.axis,20));
    face(b,other);
    if(age===125)sound(s,gun,'blast');
    if(age>=125&&age<142)hit(t=>laneDistance(t,gun,at(gun,q.axis,84))<=PAIR.blast+CONFIG.player.radius,48,gun);
  }else if(move==='vise'){
    for(const [i,e] of s.enemies.entries()){
      Object.assign(e,mix(q.from[i],bounded(at(q.center,q.axis,(i?1:-1)*(4+jawGap(age)))),stroke(age,0,49)));
      face(e,q.center);
    }
    if(age===49)sound(s,q.center,'lock');
    if(age>=75&&age<=177){
      for(const wall of pairWalls(q,op.tick,b))for(const t of players){
        if(obstacleClearance(t.x,t.z,wall)>CONFIG.player.radius)continue;
        const k=jawGap(age-1)-jawGap(age);
        const side=(wall.x-q.center.x)*Math.sin(q.axis)+(wall.z-q.center.z)*Math.cos(q.axis)>0?1:-1;
        s.move(t,-side*k*Math.sin(q.axis),-side*k*Math.cos(q.axis),CONFIG.player.radius,false);
      }
      if(age===177){
        sound(s,q.center,'impact');
        const walls=pairWalls(q,op.tick,b);
        hit(t=>walls.some(w=>obstacleClearance(t.x,t.z,w)<=CONFIG.player.radius+.15),44,b);
      }
    }
  }
}
