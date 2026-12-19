import { ahead, diveTime, observe } from './pole-guidance';
import { onLand } from './arenas';
import { BALANCE, CONFIG } from './config';
import type { CoopSimulation } from './coop';
import { acceptBlast, advanceSeekers } from './hurricane';
import { relative, type Seeker } from './hurricane-shape';
import { damageGate } from './living-world';
import type { Operation } from './operation';
import { rocket, type Salvo } from './ranged-shape';
import { clearView, combined, consoles, dist, hasPack, hatch, hunterMode, impactCenter, jammed, minimumFire, warheads, orderAt, packSize, packStep,
  FLARE, flareDelay, flareShots, ORBIT, POLE, poleMount, poleSalvo, poleTiming, protectedAt, reactor, veiled, wallBurns, type Hunter, type PoleOrder } from './pole-shape';
import type { Enemy, Hazard, Point, Simulation, Tank } from './simulation';
import { hurricaneHull, obstacleClearance } from './tank-shape';

export type Warhead=keyof typeof warheads;
const copy=(p:Point)=>({x:p.x,z:p.z});
const bearing=(p:Point,q:Point)=>Math.atan2(q.x-p.x,q.z-p.z);
const clamp=(n:number,max:number)=>Math.max(-max,Math.min(max,n));
const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
function cue(s:Simulation,at:Point,weapon:string){
  s.emit('scenery',at,undefined,'hail',{weapon});
}
function breakPart(s:Simulation,op:Operation,e:Enemy,i:number){
  const b=op.pole!;
  if(!b.hp[i])return;
  b.hp[i]=0;
  const m=poleMount(i);
  cue(s,i<4?relative(e,e.bodyAngle,m.x,m.z):e,i===4?'radar-off':'rack-off');
  if(i<4)b.ping={...copy(e),until:op.tick+70,kind:'attack'};
}
// The collision box is divided in hull space. The middle of each flank
// exposes a generator, and the centre strip leads to the dish or reactor.
export function hitPole(s:Simulation,op:Operation,e:Enemy,at:Point,amount:number,direct:boolean){
  const p=op.pole!,a=e.bodyAngle,dx=at.x-e.x,dz=at.z-e.z;
  const x=dx*Math.cos(a)-dz*Math.sin(a),z=dx*Math.sin(a)+dz*Math.cos(a);
  const side=x<0?0:1;
  const i=Math.abs(x)<1.45?4:Math.abs(z)<1.65?5+side:side+(z<0?2:0);
  if(direct&&p.fixing>=0&&i===hatch(p.fixing)){
    p.repairAt=0;p.fixing=-1;p.openUntil=op.tick+POLE.opening;
    cue(s,at,'misfire');return 2;
  }
  if(i===4&&reactor(op))return 2.5;
  if(direct&&p.hp[i]){
    if(amount>=p.hp[i])breakPart(s,op,e,i);
    else p.hp[i]-=Math.max(1,Math.floor(amount));
  }
  return op.tick<p.jam?1.5:1;
}
function fixedHit(s:Simulation,e:Enemy,source:number,amount:number,weapon:string){
  if(e.hp<=0)return;
  const damage=Math.min(e.hp,amount);
  e.hp-=damage;s.creditDamage(source,damage);
  s.emit('hit',e,undefined,'roma',{source,target:e.id,damage,weapon});
  if(e.hp<=0)s.killEnemy(e,'roma',source);
}
function backfire(s:Simulation,op:Operation,e:Enemy,q:Seeker){
  const p=op.pole!;
  p.guided=[];p.jam=op.tick+80;p.openUntil=op.tick+POLE.opening;
  const side=Math.sin(bearing(e,q)-e.bodyAngle)<0?0:1;
  breakPart(s,op,e,side+2);cue(s,q,'backfire');
  fixedHit(s,e,q.target,150,'backfire');
}
function panels(s:CoopSimulation,op:Operation,crew:Tank[]){
  const w=op.polar!,p=op.pole!,t=op.tick;
  for(const [i,pad] of consoles.entries()){
    const driver=crew.find(q=>{
      const m=s.members.get(q.id);
      return m?.connected&&!m.away&&dist(q,pad)<=1.55;
    });
    if(!driver){w.hold[i]=0;continue;}
    if(i===0&&(w.ready||op.phase===3||op.pending===3)||p.energy>t||p.disabled[i]>t||w.hold[i]>=POLE.hold)continue;
    if(++w.hold[i]===1)p.ping={...copy(pad),kind:'cover',until:t+POLE.hold};
    if(w.hold[i]!==POLE.hold)continue;
    if(i===0)w.ready=driver.id;
    if(i===1)p.suppress=t+POLE.suppress;
    if(i===2)p.dome=t+POLE.dome;
    p.lastPanel=i;p.energy=t+POLE.recharge;
    w.hold.fill(POLE.hold);cue(s,pad,['radar-ready','silence','dome'][i]);
  }
}
export function updatePole(s:CoopSimulation,op:Operation){
  const p=op.pole!,t=op.tick;
  p.hits=p.hits.filter(hit=>hit.until>t);
  if(op.issued||op.settled)return;
  const crew=s.targetPlayers();
  observe(p,crew);
  for(const q of p.guided)q.armor=Math.min(q.armor,Math.max(1,crew.length));
  if(p.ping&&p.ping.until<=t)delete p.ping;
  if(!p.order)p.crew=Math.max(1,crew.length);
  panels(s,op,crew);
  const e=s.enemies.find(e=>e.kind==='hail');
  if(!e)return;
  if(op.phase===3||op.changingUntil&&op.pending===3)op.polar!.ready=0;
  if(crew.some(q=>clearView(op,q,e)||q.role==='scout'&&(s.members.get(q.id)?.powerTime??0)>0)||
      op.polar!.ready||p.suppress>t||p.dome>t)p.spotted={...copy(e),at:t};
  if(op.phase===3||e.hp<=e.maxHp*.3){p.repairAt=0;p.fixing=-1;}
  else if(p.fixing>=0&&p.repairAt<=t){
    p.hp[p.fixing]=POLE.hp[p.fixing];p.fixing=-1;p.repairAt=0;cue(s,e,'restart');
  }else if(p.fixing<0&&t>=p.openUntil&&p.hp.includes(0)){
    p.fixing=p.hp.indexOf(0);p.repairAt=t+POLE.repair;cue(s,e,'repair');
  }
  if(p.wall){
    if(t>=p.wall.start+POLE.wall)delete p.wall;
    else for(const q of crew)if(wallBurns(p.wall,q,t)&&!protectedAt(op,q)&&acceptBlast(op,q.id))s.damageTank(q,18,e.id,'fire');
  }
  if(p.guided.length)advanceSeekers(s,op,backfire);
  if(e.hp>0&&!op.issued)closeDefence(s,op,e,crew);
}
// A bank of magnesium flares bursts around the hull. Test exposure only
// at the flash, so a driver can duck behind cover during the fan-out.
function closeDefence(s:Simulation,op:Operation,e:Enemy,crew:Tank[]){
  const p=op.pole!,t=op.tick;
  if(p.flare&&t>=p.flare.start+FLARE.cooldown)delete p.flare;
  const ready=p.jam<=t&&p.suppress<=t&&(p.hp[2]||p.hp[3]);
  const f=p.flare;
  if(!f){
    if(!ready||!p.order||op.pending||t<FLARE.ready||p.guided.length)return;
    // Leave the short, committed satellite warning visible even in melee.
    const g=poleSalvo(op);
    if(g?.orbital&&!p.order.muted&&t+FLARE.fade>=g.fire-ORBIT.lift&&t<g.end)return;
    const hull=hurricaneHull(e,true);
    if(!crew.some(q=>obstacleClearance(q.x,q.z,hull)<=FLARE.range&&
        !protectedAt(op,q)&&s.lineOfSight(e,q,.1)))return;
    p.flare={...copy(e),angle:e.bodyAngle,start:t,targets:[]};
    cue(s,e,'flares');
    return;
  }
  const age=t-f.start;
  if(age===FLARE.burst){
    const hull=hurricaneHull({...f,bodyAngle:f.angle},true);
    f.targets=crew.filter(q=>obstacleClearance(q.x,q.z,hull)<=FLARE.range+1&&
      !protectedAt(op,q)&&s.lineOfSight(f,q,.1)).map(q=>q.id);
    cue(s,f,'flare-burst');
  }
  const n=f.targets.length;
  if(!ready||age<FLARE.launch||!n||age>flareDelay(n,flareShots(n)-1))return;
  for(let i=0;i<flareShots(n);i++){
    if(age!==flareDelay(n,i))continue;
    const driver=crew.find(q=>q.id===f.targets[i%n]);
    if(driver&&!protectedAt(op,driver))launchHunter(s,e,op,driver,FLARE.firstSlot+i,'chase',n);
  }
}
function drive(s:Simulation,e:Enemy,op:Operation,g:Salvo,driver:Tank){
  const p=op.pole!,o=p.order!,t=op.tick;
  if(o.action==='orbit'||op.phase===1||t<p.jam){p.turn=p.speed=0;return;}
  const pad=consoles.slice().sort((a,b)=>dist(driver,a)-dist(driver,b))[0];
  const goal=dist(e,driver)>14?driver:pad;
  const error=wrap(bearing(e,goal)-e.bodyAngle);
  const free=Math.min(1,(g.recover-t)/24);
  p.turn+=clamp(clamp(error*.065,.016*free)-p.turn,.001);
  const a=wrap(e.bodyAngle+p.turn);
  const speed=(op.phase===3?3.1:2.45)*Math.max(0,Math.cos(error))*free;
  p.speed+=clamp(speed-p.speed,.06);
  const at=relative(e,a,0,p.speed/60);
  const hull=hurricaneHull({...at,bodyAngle:a},true);
  const safe=s.targetPlayers().every(q=>obstacleClearance(q.x,q.z,hull)>.76);
  if(!safe||!onLand(4,at.x,at.z,8.64,50)){p.speed=0;p.turn=0;return;}
  for(const o of s.obstacles)if(obstacleClearance(o.x,o.z,hull)<=Math.hypot(o.w,o.d)/2){
    if(o.kind==='cover'){p.speed=0;return;}
    damageGate(s,o,o.hp,false,'hail');
  }
  p.travel+=p.speed/60;e.x=at.x;e.z=at.z;e.angle=e.bodyAngle=a;
  g.origin=copy(e);g.angle=a;
}
function start(s:Simulation,e:Enemy,op:Operation,crew:Tank[]){
  const p=op.pole!,station=op.polar!,t=op.tick;
  if(s.hazards.length+16>BALANCE.hazards)return;
  if(station.stage!==op.phase){
    // A fast phase change during the opening lock should lead straight to
    // pursuit instead of restarting the same long satellite countdown.
    const repeat=station.stage===1&&op.phase===2&&orderAt(1,station.series)==='orbit';
    station.series=repeat?1:0;station.stage=op.phase;
  }
  // Choose a weapon that still works. A missed upload should not lock
  // the rig into another full countdown while the dish is being repaired.
  let action=orderAt(op.phase,++station.series);
  for(let j=0;j<5;j++){
    const ready=action==='orbit'?!jammed(op):action==='trace'?p.hp[0]:action==='fall'||
      (action!=='pack'&&p.hp[1])||(hasPack(action,op.phase)&&(p.hp[2]||p.hp[3]));
    if(ready)break;
    action=orderAt(op.phase,++station.series);
  }
  const sorted=crew.slice().sort((a,b)=>b.id-a.id);
  const first=p.cycle++%sorted.length,driver=sorted[first];
  const ids=[...sorted.slice(first),...sorted.slice(0,first)].map(q=>q.id);
  p.crew=ids.length;
  const o:PoleOrder={action,crew:ids,delay:0,muted:false,tracks:[],last:copy(driver),vx:0,vz:0,
    gap:0,station:op.phase===2&&action==='trace'?p.lastPanel:-1,bank:0};
  p.order=o;
  const rows=action==='orbit'&&op.phase===2?2:1;
  e.angle=e.bodyAngle;
  op.ranged={source:e.id,kind:'hail',angle:e.angle,target:driver.id,origin:copy(e),center:copy(driver),start:t,rows,
    ...poleTiming(t,op.phase,o,rows),...(action==='orbit'?{orbital:{returned:0,armed:false}}:{})};
  if(action==='trace')o.tracks=ids.map(id=>({id,points:[]}));
  if(rows===2)op.ranged.orbital!.second=copy(sorted[(first+1)%sorted.length]);
  if(action==='orbit')p.ping={...copy(driver),kind:'save',until:t+120};
  e.targetId=driver.id;e.target=copy(driver);e.attack++;
  cue(s,e,action==='orbit'?'orbital':action);
}
function fire(s:Simulation,g:Salvo,at:Point,bank:number,kind:Warhead,flight:number,i=0,origin?:Point&{y:number}){
  const {damage,radius}=warheads[kind];
  const m=poleMount(bank);
  const from=origin??(kind==='debris'?{...at,y:22}:{...relative(g.origin,g.angle,m.x+(i%3-1)*.82,m.z),y:5.5});
  const h=s.launchArtillery(g.source,from,at,{style:'rocket',radius,duration:flight/60,damage});
  if(h){h.delay+=1/60;h.pole=kind;}
}
function orbit(s:Simulation,e:Enemy,op:Operation,g:Salvo,driver:Tank){
  const o=op.pole!.order!,w=op.polar!,t=op.tick,a=g.orbital!;
  if(o.muted)return;
  if(t<g.fire&&!a.returned&&jammed(op)){
    o.muted=true;o.interrupted=t;Object.assign(g,poleTiming(g.start,op.phase,o,g.rows));
    return;
  }
  if(t<=g.fire-ORBIT.lift){
    if(veiled(op,driver)&&o.delay<60&&t%2===0){
      o.delay++;g.fire++;g.end++;g.recover++;
    }
    // The beam only follows the vehicle during acquisition. Solve the
    // intercept once, on the lock tick, then keep it fixed through impact.
    const locked=t===g.fire-ORBIT.lift;
    const track=(at:Point,q:Tank)=>{
      if(locked)return ahead(s,op,q,(ORBIT.lift+ORBIT.flight)/60);
      if(dist(at,q)>3)return copy(q);
      return {x:at.x+(q.x-at.x)*.18,z:at.z+(q.z-at.z)*.18};
    };
    g.center=track(g.center,driver);
    if(a.second&&o.crew.length>1){
      const other=s.targetPlayers().find(q=>q.id===o.crew[1]);
      if(other)a.second=track(a.second,other);
    }
    if(locked){
      const side=wrap(bearing(e,driver)-e.bodyAngle);
      o.bank=(Math.cos(side)<0?2:0)+(Math.sin(side)>0?1:0);
      if(w.ready&&!o.muted){
        const bit=1<<(op.phase-1);
        a.returned=w.ready;a.armed=!(w.used&bit);w.used|=bit;w.ready=0;
        g.center=copy(g.origin);delete a.second;
        cue(s,e,'redirected');
      }
      if(g.rows===2&&!a.returned&&![1,-1].some(side=>{
        const exit=relative(g.center,g.angle,side*5.2,0);
        return s.walkable(exit.x,exit.z,.64)&&s.canDrive(g.center,exit,.64);
      })){
        g.rows=1;delete a.second;Object.assign(g,poleTiming(g.start,op.phase,o,1));
      }
    }
  }
  if(t!==g.fire)return;
  const merged=combined(g);
  for(let i=0;i<g.rows*3;i++){
    const r=rocket(g,i),main=i===0||i===3&&a.second&&!merged;
    fire(s,g,r.point,Math.floor(i/3),main?merged?'merged':'orbit':'shard',r.delay,i,r.from);
  }
  cue(s,impactCenter(g),'orbit-fire');
}
function hunt(s:Simulation,e:Enemy,op:Operation,g:Salvo,slot:number){
  const p=op.pole!,o=p.order!,n=o.crew.length;
  const driver=s.targetPlayers().find(q=>q.id===o.crew[slot%n]);
  if(!driver||!p.hp[2]&&!p.hp[3])return;
  launchHunter(s,e,op,driver,slot,hunterMode(slot,n,p.cycle),n);
}
function launchHunter(s:Simulation,e:Enemy,op:Operation,driver:Tank,slot:number,mode:Hunter['mode'],n:number){
  const p=op.pole!;
  const bank=mode==='lead'?2:mode==='flank'?3:p.hp[2+slot%2]?2+slot%2:3-slot%2;
  if(!p.hp[bank])return;
  const side=bank===2?-1:1;
  const from=relative(e,e.bodyAngle,side*3.43,-2.55);
  const startAim=ahead(s,op,driver,mode==='lead' ? .96 : .42);
  const course=bearing(from,startAim);
  const spread=side*(mode==='flank' ? .76 : mode==='lead' ? .12 : .29);
  const outside=relative(from,course+spread,0,6);
  const angle=wrap(course+(onLand(4,outside.x,outside.z,.4,50)?spread:0));
  p.guided.push({...from,mode,slot,target:driver.id,source:e.id,armed:false,start:op.tick,angle,
    armor:Math.min(n,3,s.targetPlayers().length),aim:startAim,dive:diveTime(from,driver)});
  cue(s,from,'seek');
}
function trace(s:Simulation,op:Operation,g:Salvo){
  const p=op.pole!,o=p.order!,age=op.tick-g.start;
  if(age<240&&age%40===39){
    for(const track of o.tracks){
      const q=s.targetPlayers().find(q=>q.id===track.id);
      if(q)track.points.push(copy(p.suppress<=op.tick&&!veiled(op,q)?q:track.points.at(-1)??q));
    }
  }
  if(o.station>=0&&age===144&&p.hp[1])fire(s,g,consoles[o.station],1,'panel',90);
  const shot=(op.tick-g.fire)/9;
  if(shot<0||!Number.isInteger(shot)||!p.hp[0])return;
  const q=o.tracks[shot%o.tracks.length]?.points[Math.floor(shot/o.tracks.length)];
  if(q)fire(s,g,q,0,'trace',60,shot);
}
function curtain(s:Simulation,op:Operation,g:Salvo,driver:Tank){
  const p=op.pole!,o=p.order!,age=op.tick-g.fire;
  if(!p.hp[1])return;
  if(age<=-POLE.curtainLock){
    const v=p.motion.find(q=>q.id===driver.id);
    if(p.suppress<=op.tick&&!veiled(op,driver)){
      const angle=v&&Math.hypot(v.vx,v.vz)>.5?Math.atan2(v.vx,v.vz):g.angle;
      o.vx=Math.sin(angle);o.vz=Math.cos(angle);o.last=copy(driver);
    }
    const angle=Math.atan2(o.vx,o.vz);
    const center=p.suppress>op.tick||veiled(op,driver)?o.last:
      ahead(s,op,driver,(POLE.curtainLock+POLE.curtainFlight)/60);
    g.center=copy(center);
    // An open centre always rewards driving straight. Keep a real, reachable
    // side exit and only fall back to the centre inside a narrow corridor.
    const side=p.cycle%2?1:-1;
    const gap=[side,-side,2*side,-2*side,0].map(k=>3.25*k).find(x=>{
      const to=relative(center,angle,x,0);
      return s.walkable(to.x,to.z,.75)&&s.canDrive(o.last,to,.64);
    });
    o.gap=gap??0;o.bank=gap===undefined?0:1;
  }
  const angle=Math.atan2(o.vx,o.vz);
  if(age===0&&o.bank){
    for(let i=-3;i<=3;i++){
      if(i*3.25===o.gap)continue;
      fire(s,g,relative(g.center,angle,i*3.25,0),1,'barrage',POLE.curtainFlight,i+3);
    }
  }
  if(age<0||age>POLE.secondShot)return;
  // During the first flight, reacquire the route the driver actually chose.
  if(!o.follow||p.suppress<=op.tick&&!veiled(op,driver))
    o.follow=ahead(s,op,driver,(POLE.secondShot-age+POLE.secondFlight)/60);
  if(age!==POLE.secondShot)return;
  for(let i=-1;i<=1;i++)fire(s,g,relative(o.follow,angle,i*3.25,0),1,'barrage',POLE.secondFlight,i+1);
  for(const i of [-2,-1,0,1,2])fire(s,g,relative(o.last,angle,i*3.25,-2.4),1,'barrage',POLE.secondFlight,i+2);
}
function divide(s:Simulation,op:Operation,g:Salvo){
  const p=op.pole!,age=op.tick-g.fire;
  if(age!==0||!p.hp[1])return;
  const a=bearing(g.origin,consoles[1]);
  const at={x:(g.center.x+consoles[1].x)/2,z:(g.center.z+consoles[1].z)/2};
  p.wall={...at,angle:a,start:op.tick+60};
  for(let i=-5;i<=5;i++){
    const q=relative(at,a,i*3.4,0);
    if(onLand(4,q.x,q.z,0,50)&&Math.abs(i*3.4+8)>2.7)fire(s,g,q,1,'wall',60,i+5);
  }
}
export function poleTurn(s:Simulation,e:Enemy,op:Operation){
  const p=op.pole!,t=op.tick,crew=s.targetPlayers();
  if(!crew.length)return;
  if(!p.order&&t>=op.next)start(s,e,op,crew);
  const g=poleSalvo(op),o=p.order;
  if(!g||!o)return;
  const driver=crew.find(q=>q.id===g.target)??crew[0];
  drive(s,e,op,g,driver);
  const a=o.action;
  if(t<g.end){
    if(a==='orbit')orbit(s,e,op,g,driver);
    if(a==='trace')trace(s,op,g);
    if(a==='curtain')curtain(s,op,g,driver);
    if(a==='divide')divide(s,op,g);
    if(hasPack(a,op.phase)){
      const n=o.crew.length,slot=(t-g.fire)/packStep(n);
      if(slot>=0&&Number.isInteger(slot)&&slot<packSize(n,op.phase))hunt(s,e,op,g,slot);
      const min=minimumFire(a,n);
      if(slot>packSize(n,op.phase)-1&&t>=g.fire+min&&!p.guided.some(q=>q.slot<FLARE.firstSlot)){g.end=t;g.recover=t+(op.phase===3?94:144);}
    }
    if(op.phase===3&&a!=='divide'&&t>=g.fire-24&&(t-g.fire+24)%78===0&&t+60<g.end){
      const at=ahead(s,op,driver,.94);
      fire(s,g,at,0,'debris',60);
    }
  }
  if(t===g.end)cue(s,e,'feed');
  if(!o.muted&&s.hazards.some(h=>h.source===e.id&&h.pole&&Math.abs(h.delay-.35)<.002))cue(s,driver,'incoming');
  e.state=t<g.fire?'windup':t<g.end?'execute':'recover';
  e.stateTime=((t<g.fire?g.fire:t<g.end?g.end:g.recover)-t)/60;
  if(t<g.recover)return;
  delete p.order;delete op.ranged;op.firstDone=true;op.next=t+18;e.state='move';
}

// Resolve one environmental hit per driver, including the outer shock front.
// Removed (intercepted) artillery never reaches this handler.
export function poleImpact(s:Simulation,op:Operation,h:Hazard){
  const p=op.pole!,g=poleSalvo(op),e=s.enemies.find(e=>e.id===h.source);
  if(!e||op.issued)return;
  const a=g?.orbital,heavy=h.pole==='orbit'||h.pole==='merged';
  for(const o of s.obstacles)if(obstacleClearance(h.x,h.z,o)<h.radius+.25)damageGate(s,o,h.pole==='debris'?96:o.hp,false,'hail');
  if(heavy||h.pole==='debris'){
    p.craters.push({...copy(h),start:op.tick});
    if(p.craters.length>10)p.craters.shift();
    cue(s,h,'orbit-hit');
  }
  if(h.pole==='panel'){
    const i=consoles.findIndex(q=>dist(q,h)<.1);
    if(i>=0&&!protectedAt(op,h))p.disabled[i]=op.tick+POLE.disabled;
  }
  for(const q of s.targetPlayers()){
    const d=dist(q,h),shock=heavy&&d>h.radius;
    if(d>h.radius+(heavy?2.6:0)||protectedAt(op,q)||!acceptBlast(op,q.id))continue;
    s.damageTank(q,shock?25:h.damage,e.id,heavy?'orbital':h.pole);
    if(shock)s.pushTank(e,q,{x:q.x-h.x,z:q.z-h.z},'orbital',{speed:12,duration:.21});
  }
  if(!g)return;
  if(a?.returned&&a.armed&&g.fire<=op.tick&&op.tick<=g.end){
    a.armed=false;op.polar!.paid|=1<<(op.phase-1);
    breakPart(s,op,e,p.order!.bank);p.openUntil=op.tick+POLE.opening;
    fixedHit(s,e,a.returned,e.maxHp*.08,'orbital');
  }else if(!a?.returned&&obstacleClearance(h.x,h.z,hurricaneHull(e,true))<=h.radius){
    if(h.pole==='trace')fixedHit(s,e,g.target,42,'trace');
    if(heavy){
      const both=h.pole==='merged';
      if(both){p.openUntil=op.tick+POLE.opening;breakPart(s,op,e,p.order!.bank);}
      fixedHit(s,e,g.target,e.maxHp*(both ? .14 : .045),'orbital');
    }
  }
}
