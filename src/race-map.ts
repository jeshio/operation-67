import type { Yard } from './intercept';
import type { Obstacle } from './config';
import { RACE, RACE_ROUTES, raceStart, railPoint, raceGatePoint, raceMovingCover, type RaceState, type RaceTheme } from './race';

type Structure = { x: number; z: number; w: number; d: number; model: 'woods'|'logs'|'mill'|'hall'|'freight'|'retaining'|'tower'|'pier'|'engine'; theme: RaceTheme; };

const districts: Structure[] = [
  { x:-133,z:-26,w:19,d:9,model:'mill',theme:'timber' },
  { x:-117,z:25,w:16,d:9,model:'mill',theme:'timber' },
  { x:-114,z:-17,w:9,d:3,model:'logs',theme:'timber' },
  { x:-29,z:-25,w:22,d:10,model:'hall',theme:'workshop' },
  { x:-18,z:25,w:21,d:10,model:'hall',theme:'workshop' },
  { x:-11,z:-17,w:7,d:4,model:'freight',theme:'workshop' },
  { x:72,z:-26,w:18,d:7,model:'retaining',theme:'viaduct' },
  { x:81,z:25,w:21,d:7,model:'retaining',theme:'viaduct' },
  { x:91,z:-17,w:5,d:5,model:'pier',theme:'viaduct' },
  { x:180,z:-25,w:20,d:10,model:'hall',theme:'terminal' },
  { x:193,z:25,w:21,d:10,model:'hall',theme:'terminal' },
  { x:208,z:-21,w:15,d:4.7,model:'engine',theme:'terminal' },
  { x:214,z:20,w:6.7,d:4.5,model:'tower',theme:'terminal' },
];

function layout(map:Yard){
  const blocks:Structure[]=[];
  // Short staggered islands leave a full crossing at the shared prize.
  const model=(['logs','pier','retaining','freight','woods'] as const)[map];
  for(const [leg,stop] of RACE.stops.entries()){
    for(const offset of [29,leg===0?53:58]){
      for(let gap=0;gap<3;gap++){
        const x=raceStart(leg)+offset+(gap===1?3:0);
        const z=(railPoint(gap,x,map).z+railPoint(gap+1,x,map).z)/2;
        blocks.push({x,z,w:4.6,d:1.8,model,theme:stop.theme});
      }
    }
  }
  return [...blocks,...districts];
}
export const routeStructures=RACE_ROUTES.map((_,map)=>layout(map as Yard));
export const RACE_COVER=routeStructures[0];
export const RACE_DISTRICT_BOUNDS = [-236,-103,1,104,236];

export const RACE_HOLIDAY_TREES = [RACE.start+7,...RACE.stops.map(stop=>stop.x-9),RACE.finish-4].flatMap((x,index)=>{
  return [-1,1].map(side=>({x,z:side*(index===0?18:15),size:index===0?1:.9}));
});

const columns = RACE.stops.flatMap((_,index)=>RACE.lanes.flatMap((_,slot)=>{
  const p = raceGatePoint(index,slot);
  const sides=slot===0?[-1]:slot===3?[1]:[-1,1];
  return sides.map(side=>({x:p.x,z:p.z+side*(RACE.gate.opening+RACE.gate.post)/2,w:1.75,d:RACE.gate.post}));
}));
const gantryPosts = [0,1,3].flatMap(index=>{
  const stop=RACE.stops[index],gate=stop.x+RACE.gate.offset;
  const x=index===0?gate-6:index===1?gate+1.7:gate+.4;
  const span=[14,26];
  return [-1,1].flatMap(side=>span.map(z=>({x,z:z*side,w:.55,d:.55})));
});
for(const z of [-18.2,18.2])gantryPosts.push({x:RACE.stops[1].x-11.3,z,w:.6,d:.6});

const treeTrunks=RACE_HOLIDAY_TREES.map(({x,z,size})=>({x,z,w:.92*size,d:.92*size}));
export const raceCover = (map:Yard=0): Obstacle[] => [...routeStructures[map],...columns,...gantryPosts,...treeTrunks].map(({x,z,w,d}, index) =>
  ({ id: 300+index, x,z,w,d, hp:Infinity, kind:'cover' }));

// The removable walls run parallel to the tracks, only in lateral crossovers.
function crossovers(map:Yard){
  return RACE.stops.flatMap(({x},i)=>[0,1,2].map(gap=>{
    const at=x-27;
    const z=(railPoint(gap,at,map).z+railPoint(gap+1,at,map).z)/2;
    return {x:at,z,w:3,d:.85,id:3000+3*i+gap,kind:'crate' as const,hp:75};
  }));
}
const shortcuts=RACE_ROUTES.map((_,i)=>crossovers(i as Yard));
export const raceShortcuts=(map:Yard)=>shortcuts[map];
const fixedCover=RACE_ROUTES.map((_,i)=>raceCover(i as Yard));
export const raceSnapshotCover = (race:RaceState, elapsed:number):Obstacle[] => [
  ...fixedCover[race.map],...shortcuts[race.map].flatMap((o,i)=>race.crossings[i]>0?[{...o,hp:race.crossings[i]}]:[]),
  ...raceMovingCover(race,elapsed),
];
