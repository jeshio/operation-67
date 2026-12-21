import { ENEMY_META } from './config';
import { darkness, echoWaiting, isHidden } from './eclipse';
import { armorHit, ownShotHit } from './feedback';
import { stationBoss } from './race-guide';
import { clamp } from './view';
import type { Enemy, GameEvent, Simulation, Tank } from './simulation';

export const radarRange=15;
export const audibleRange=10;
const arcLife=.85;
type ContactKind='ally'|'enemy'|'boss';
export interface Contact {
  id:number;
  kind:ContactKind;
  right:number;
  forward:number;
  distance:number;
}
interface Impact { bearing:number; life:number; }
interface Strike {event:GameEvent;damage:number;age:number}

export function friendlyDriver(sim:Simulation,id:number){
  const sides=sim.intercept?.teams?.sides??sim.sector?.teams?.sides??(sim.race?.teams?sim.race.lanes:undefined);
  const side=sides?.[sim.localId];
  return !sim.pvp||side!==undefined&&sides?.[id]===side;
}

// Radar and touch aiming share the same team, visibility and mission rules.
export function forEachContact(sim:Simulation,visit:(tank:Tank|Enemy,kind:ContactKind,largeBoss:boolean)=>void){
  const active=(tank:Tank)=>tank.hp>0&&!tank.netInactive&&tank.id!==sim.localId;
  for(const player of sim.allies??[]){
    if(!active(player))continue;
    visit(player,friendlyDriver(sim,player.id)?'ally':'enemy',false);
  }
  if(!sim.network&&!sim.allies&&active(sim.lev))visit(sim.lev,'ally',false);
  const run=sim.expedition,op=run?.operation;
  if(run?.eclipse&&darkness(run.eclipse)||op?.polar?.track&&!op.polar.until.some(n=>n>op.tick))return;
  const boss=sim.race?stationBoss(sim.race,sim.localId,sim.player):null;
  for(const e of sim.enemies){
    if(!active(e)||isHidden(e)||echoWaiting(e)||e.raceBoss&&e.id!==boss)continue;
    if(e.kind==='hail'&&op?.pole&&op.pole.spotted?.at!==op.tick)continue;
    const tier=ENEMY_META[e.kind].tier;
    visit(e,tier==='regular'?'enemy':'boss',tier==='boss');
  }
}

// The chase lens looks along (sin(yaw), cos(yaw)). Its right axis is the
// opposite of the hull's positive rotation, including across the ±π seam.
export function soundPan(x:number,z:number,yaw:number|undefined,range:number){
  if(yaw===undefined)return (.76*x-.65*z)/range;
  return (z*Math.sin(yaw)-x*Math.cos(yaw))/Math.max(2,Math.hypot(x,z));
}

export class ChaseAwareness {
  yaw?:number;
  readonly impacts:Impact[]=[];
  readonly strikes:Strike[]=[];
  readonly contacts:Contact[]=[];
  readonly hostiles:(Tank|Enemy)[]=[];
  readonly allies:Tank[]=[];
  rear?:Contact;
  nearest?:Contact;
  surrounding=0;
  bossProximity=0;

  reset(){
    this.yaw=undefined;
    this.impacts.length=this.strikes.length=this.contacts.length=this.hostiles.length=this.allies.length=0;
    this.rear=this.nearest=undefined;
    this.surrounding=this.bossProximity=0;
  }

  handle(events:readonly GameEvent[],sim:Simulation){
    for(const event of events){
      const incoming=armorHit(event)&&event.source!==sim.localId;
      if(!incoming&&!ownShotHit(event,sim.localId))continue;
      // One number per hull. Twin barrels and splash in the same volley add up.
      const last=this.strikes.findIndex(s=>s.event.target===event.target);
      const previous=last<0?undefined:this.strikes.splice(last,1)[0];
      const damage=event.damage!+(previous&&previous.age<.1?previous.damage:0);
      if(this.strikes.length===6)this.strikes.shift();
      this.strikes.push({event,damage,age:0});
      if(!incoming)continue;
      let bearing=event.incomingYaw;
      if(bearing===undefined){
        const source=sim.enemies.find(e=>e.id===event.source)??sim.allies?.find(t=>t.id===event.source);
        if(!source||source.x===event.x&&source.z===event.z)continue;
        bearing=Math.atan2(source.x-event.x,source.z-event.z);
      }
      // A burst refreshes one arc. Separate flanks can light up together.
      const same=this.impacts.findIndex(arc=>Math.cos(arc.bearing-bearing)>.82);
      if(same>=0)this.impacts.splice(same,1);
      if(this.impacts.length===4)this.impacts.shift();
      this.impacts.push({bearing,life:arcLife});
    }
  }

  update(sim:Simulation,yaw:number,dt:number){
    this.yaw=yaw;
    for(const strike of this.strikes)strike.age+=dt;
    while(this.strikes.length&&this.strikes[0].age>=.62)this.strikes.shift();
    for(const arc of this.impacts)arc.life-=dt;
    while(this.impacts.length&&this.impacts[0].life<=0)this.impacts.shift();
    const previousRear=this.rear?.id,previousSound=this.nearest?.id;
    this.contacts.length=this.hostiles.length=this.allies.length=0;
    this.rear=this.nearest=undefined;
    const sin=Math.sin(yaw),cos=Math.cos(yaw);
    let best=Infinity;
    this.bossProximity=0;
    let weight=0,sumX=0,sumZ=0;
    forEachContact(sim,(tank,kind,largeBoss)=>{
      if(kind==='ally')this.allies.push(tank);
      else this.hostiles.push(tank);
      const x=tank.x-sim.player.x,z=tank.z-sim.player.z;
      const distance=Math.hypot(x,z);
      if(largeBoss)this.bossProximity=Math.max(this.bossProximity,clamp((22-distance)/10,0,1));
      if(distance>radarRange||distance<.001)return;
      const contact={id:tank.id,kind,distance,right:z*sin-x*cos,forward:x*sin+z*cos};
      this.contacts.push(contact);
      if(kind==='ally'||distance>=audibleRange)return;
      const close=clamp((audibleRange-distance)/3.5,0,1);
      weight+=close;
      sumX+=close*x/distance;
      sumZ+=close*z/distance;
      // Keep nearby tracks steady when two enemies pass one another.
      const score=distance-(previousSound===tank.id ? .7 : 0);
      if(score<best){best=score;this.nearest=contact;}
      const held=previousRear===tank.id;
      if(distance<(held?5:4.2)&&contact.forward< -distance*(held ? .38 : .5)&&
        (!this.rear||distance<this.rear.distance)&&sim.lineOfSight(sim.player,tank,.05))this.rear=contact;
    });
    this.surrounding=0;
    // Three nearby opponents must occupy different sides. A tight formation
    // has almost parallel direction vectors, regardless of the turret angle.
    if(weight>2){
      const spread=1-Math.hypot(sumX,sumZ)/weight;
      this.surrounding=Math.min(1,weight-2)*clamp((spread-.22)/.44,0,1);
    }
  }
}
