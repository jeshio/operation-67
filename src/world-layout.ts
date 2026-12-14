import { arenaObstacles, DISTRICTS, FIELDS, onLand, type ArenaId } from './arenas';
import { POINTS, type Obstacle } from './config';
import { INTERCEPT, YARDS, yardObstacles, type Yard } from './intercept';
import { RACE, railPoint } from './race';
import { raceCover, raceShortcuts } from './race-map';
import { SECTOR, SECTORS, stationCover } from './sector';
import type { Point } from './simulation';

// Stable map keys. Only this index, the clock and changes are sent over the wire.
export const worldKey=(mode:{expedition?:{arena:number};intercept?:{map:number};sector?:{map:number};race?:{map:number}})=>
  mode.race?19+mode.race.map:mode.sector?14+mode.sector.map:mode.intercept?9+mode.intercept.map:mode.expedition?.arena;
export const PANEL_TIME=1.6, PANEL_RADIUS=1.35;
export type PropKind='lamp'|'fence'|'tree'|'shrub'|'sign';
export type Prop=Point&{kind:PropKind;yaw:number};
export type Panel=Point&{gate:number};
export type StreetPlan={
  district:ArenaId;blocks:Obstacle[];gates:Obstacle[];panels:Panel[];props:Prop[];sites:Point[];
};
const plans=new Map<number,StreetPlan>();
const railThemes=[6,0,7,5,3] as const;
const dist2=(a:Point,b:Point)=>(a.x-b.x)**2+(a.z-b.z)**2;
export function nearBlock(p:Point,o:Obstacle,r:number){
  return Math.max(0,Math.abs(p.x-o.x)-o.w/2)**2+Math.max(0,Math.abs(p.z-o.z)-o.d/2)**2<=r*r;
}
export function streetPlan(key:number):StreetPlan {
  const prior=plans.get(key);
  if(prior)return prior;
  if(!Number.isInteger(key)||key<0||key>=24)throw Error('Unknown play area');
  const coop=key<9,sector=key>=14&&key<19,rail=key>=19;
  const map=((key-9)%5) as Yard;
  const district=(coop?key:rail?railThemes[map]:sector?SECTORS[map].art:YARDS[map].art) as ArenaId;
  const all=coop?arenaObstacles(district):rail?[...raceCover(map),...raceShortcuts(map)]:sector?stationCover(map):yardObstacles(map);
  const blocks=all.filter(b=>b.kind==='cover'),gates=all.filter(b=>b.kind==='crate');
  const {halfWidth:w,halfDepth:h}=coop?FIELDS[district]:rail?RACE.arena:sector?SECTOR.arena:INTERCEPT.arena;
  const {x,z}=DISTRICTS[district];
  const avoid:Point[]=coop?[...POINTS,{x,z},{x:-x,z:-z}]:sector?[SECTOR.relay,...SECTORS[map].sites]:rail?[]:[...INTERCEPT.spawns,...INTERCEPT.exits,{x:0,z:0}];
  const clear=(p:Point,r:number)=>Math.abs(p.x)<w-r&&Math.abs(p.z)<h-r&&(!coop||onLand(district,p.x,p.z,r))
    && !all.some(o=>nearBlock(p,o,r))&&!avoid.some(b=>dist2(p,b)<(2+r)**2)
    &&(!rail||RACE.lanes.every((_,slot)=>Math.abs(railPoint(slot,p.x,map).z-p.z)>3+r));
  const panels:Panel[]=[],props:Prop[]=[],sites:Point[]=[];
  for(const gate of gates){
    if(gate.id<3000&&!sector)continue;
    // Both sides can open a shortcut. Never place the control inside a solid, a capture site or a rail.
    if(rail){
      // On narrow sidings the release pads fit at the ends of the barrier.
      const gap=(gate.id-3000)%3;
      for(const sign of [-1,1]){
        const px=gate.x+sign*3.5;
        const p={x:px,z:(railPoint(gap,px,map).z+railPoint(gap+1,px,map).z)/2,gate:gate.id};
        if(!all.some(o=>nearBlock(p,o,.85)))panels.push(p);
      }
      continue;
    }
    const flip=gate.w>gate.d;
    for(const sign of [-1,1]){
      const normal=sign*(Math.min(gate.w,gate.d)/2+1.65);
      for(const shift of [0,1.3,-1.3,2.4,-2.4]){
        const p={x:gate.x+(flip?shift:normal),z:gate.z+(flip?normal:shift),gate:gate.id};
        if(!clear(p,.84)||panels.some(o=>dist2(o,p)<7.3))continue;
        panels.push(p);break;
      }
    }
  }
  // Alternate pairs of marked, traversable surfaces. PvP sites are always mirrored.
  if(!rail){
    for(const [fx,fz] of [[.42,.51],[.23,-.52],[.72,-.3],[.21,.26],[.65,.42],[.4,-.17],[.15,.78]]){
      const p={x:Math.round(w*fx),z:Math.round(h*fz)},q={x:-p.x,z:coop?-p.z:p.z};
      if([p,q].every(v=>clear(v,1.26)&&!panels.some(t=>dist2(v,t)<7)))sites.push(p,q);
      if(sites.length>=4)break;
    }
  }
  const styles:PropKind[]=district===6||district===0?['tree','shrub','fence','lamp','tree','sign']:['lamp','fence','sign','tree','shrub','lamp'];
  function add(p:Point,yaw:number){
    if(!clear(p,.5)||props.some(t=>dist2(p,t)<4)||panels.some(t=>dist2(p,t)<4))return;
    props.push({...p,yaw,kind:styles[props.length%styles.length]});
  }
  if(rail){
    for(let i=0;i<20;i++)for(const slot of [0,1,2,3]){
      const q=railPoint(slot,RACE.start+17+i*20,map);
      add({x:q.x,z:q.z+(slot<2?-5:5)},0);
    }
  }else{
    for(let j=0;j<4;j++)for(const [i,b] of blocks.entries()){
      const side=(i+j)%4,s=side<2?-1:1;
      const p=side%2?{x:b.x+s*(b.w/2+.92),z:b.z+s*b.d*.3}:{x:b.x+s*b.w*.3,z:b.z+s*(b.d/2+.92)};
      if(props.length<(coop?22:34))add(p,side%2?Math.PI/2:0);
    }
  }
  const plan={district,blocks,gates,panels,props,sites};
  plans.set(key,plan);return plan;
}
