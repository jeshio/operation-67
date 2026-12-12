import type { Yard } from './intercept';
import type { Obstacle } from './config';
import { RACE, RACE_ROUTES, railPoint, raceGatePoint, raceMovingCover, type RaceState, type RaceTheme } from './race';

type Structure = { x: number; z: number; w: number; d: number; model: 'woods'|'logs'|'mill'|'hall'|'freight'|'retaining'|'tower'|'pier'|'engine'; theme: RaceTheme; };

const districts: Structure[] = [
  { x:-133,z:-55,w:23,d:12,model:'mill',theme:'timber' },
  { x:-117,z:49,w:16,d:11,model:'mill',theme:'timber' },
  { x:-131,z:-21,w:8,d:3,model:'logs',theme:'timber' },
  { x:-132,z:21,w:8,d:3,model:'logs',theme:'timber' },
  { x:-112,z:-20,w:10,d:4,model:'logs',theme:'timber' },
  { x:-109,z:21,w:11,d:4,model:'logs',theme:'timber' },
  { x:-30,z:-49,w:27,d:12,model:'hall',theme:'workshop' },
  { x:-18,z:48,w:27,d:13,model:'hall',theme:'workshop' },
  { x:-27,z:-21,w:7,d:5,model:'freight',theme:'workshop' },
  { x:-25,z:21,w:8,d:4,model:'freight',theme:'workshop' },
  { x:-10,z:-19,w:10,d:5,model:'hall',theme:'workshop' },
  { x:-8,z:20,w:10,d:4,model:'freight',theme:'workshop' },
  { x:72,z:-56,w:23,d:8,model:'retaining',theme:'viaduct' },
  { x:81,z:49,w:27,d:8,model:'retaining',theme:'viaduct' },
  { x:75,z:-21,w:5,d:5,model:'pier',theme:'viaduct' },
  { x:75,z:21,w:5,d:5,model:'pier',theme:'viaduct' },
  { x:91,z:-21,w:6,d:5,model:'pier',theme:'viaduct' },
  { x:91,z:21,w:6,d:5,model:'pier',theme:'viaduct' },
  { x:180,z:-50,w:27,d:12,model:'hall',theme:'terminal' },
  { x:193,z:51,w:27,d:12,model:'hall',theme:'terminal' },
  { x:180,z:-21,w:8,d:5,model:'freight',theme:'terminal' },
  { x:180,z:21,w:8,d:5,model:'freight',theme:'terminal' },
  { x:203,z:-21,w:11,d:5,model:'freight',theme:'terminal' },
  { x:202,z:21,w:10,d:5,model:'freight',theme:'terminal' },
  { x:213.5,z:0,w:15,d:4.7,model:'engine',theme:'terminal' },
  { x:214.8,z:19,w:6.7,d:4.5,model:'tower',theme:'terminal' },
];

function layout(map:Yard){
  const blocks:Structure[]=[];
  const cut=[36,31,34,27,40][map];
  for (const [index, stop] of RACE.stops.entries()) {
    const from = index === 0 ? RACE.start : RACE.stops[index-1].x;
    for (const [start,end] of [[from+21,from+cut],[from+48,from+(map===3?60:67)],[from+76,stop.x-22]]) {
      if (end-start < 4) continue;
      const x = (start+end)/2;
      const samples=[start-1,...RACE.track.map(p=>p[0]).filter(cut=>cut>start-1&&cut<end+1),end+1];
      for (let gap=0;gap<3;gap++) {
        const lower=Math.max(...samples.map(at=>railPoint(gap,at,map).z))+3.9;
        const upper=Math.min(...samples.map(at=>railPoint(gap+1,at,map).z))-3.9;
        const d=Math.min(upper-lower,stop.theme==='viaduct'?10:7);
        if(d<2.8)continue;
        const z=(lower+upper)/2;
        const model = stop.theme==='timber'?'woods':stop.theme==='workshop'?'hall':stop.theme==='viaduct'?'retaining':'freight';
        const style=([model,'pier','retaining','freight','hall'] as const)[map];
        blocks.push({x,z,w:end-start,d,model:style,theme:stop.theme});
      }
    }
  }

  return [...blocks,...districts];
}
export const routeStructures=RACE_ROUTES.map((_,map)=>layout(map as Yard));
export const RACE_COVER=routeStructures[0];
export const RACE_DISTRICT_BOUNDS = [-236,-103,1,104,236];

export const RACE_HOLIDAY_TREES = [RACE.start+7,...RACE.stops.map(stop=>stop.x-9),RACE.finish-4].flatMap((x,index)=>{
  const slots=index===0?[0,1,2,3]:[1,2];
  return slots.map(slot=>{
    const side=slot<2?-1:1;
    return {x,z:railPoint(slot,x).z+side*(index===0?5.7:5.2),size:index===0?1:index===5?1.18:.86};
  });
});

const columns = RACE.stops.flatMap((_,index)=>RACE.lanes.flatMap((_,slot)=>{
  const p = raceGatePoint(index,slot);
  return [-1,1].map(side=>({x:p.x,z:p.z+side*(RACE.gate.opening/2+.63),w:1.75,d:1.25}));
}));
const gantryPosts = [0,1,3].flatMap(index=>{
  const stop=RACE.stops[index],gate=stop.x+RACE.gate.offset;
  const x=index===0?gate-6:index===1?gate+1.7:gate+.4;
  const span=index===0?[8.9,24.7]:index===1?[7.25,24.95]:[6.55,25.65];
  return [-1,1].flatMap(side=>span.map(z=>({x,z:z*side,w:.55,d:.55})));
});
for(const z of [-18.2,18.2])gantryPosts.push({x:RACE.stops[1].x-11.3,z,w:.6,d:.6});

const treeTrunks=RACE_HOLIDAY_TREES.map(({x,z,size})=>({x,z,w:.92*size,d:.92*size}));
export const raceCover = (map:Yard=0): Obstacle[] => [...routeStructures[map],...columns,...gantryPosts,...treeTrunks].map(({x,z,w,d}, index) =>
  ({ id: 300+index, x,z,w,d, hp:Infinity, kind:'cover' }));

// The removable walls run parallel to the tracks, only in lateral crossovers.
function crossovers(map:Yard){
  return RACE.stops.flatMap(({x},i)=>[0,1,2].map(gap=>{
    const at=x-19;
    const z=(railPoint(gap,at,map).z+railPoint(gap+1,at,map).z)/2;
    return {x:at,z,w:4,d:1,id:3000+3*i+gap,kind:'crate' as const,hp:75};
  }));
}
const shortcuts=RACE_ROUTES.map((_,i)=>crossovers(i as Yard));
export const raceShortcuts=(map:Yard)=>shortcuts[map];
const fixedCover=RACE_ROUTES.map((_,i)=>raceCover(i as Yard));
export const raceSnapshotCover = (race:RaceState, elapsed:number):Obstacle[] => [
  ...fixedCover[race.map],...shortcuts[race.map].flatMap((o,i)=>race.crossings[i]>0?[{...o,hp:race.crossings[i]}]:[]),
  ...raceMovingCover(race,elapsed),
];
