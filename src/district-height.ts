import { FIELDS } from './arenas';
import { crossingHeight, type Surface } from './crossing-height';

// Three crowned avenues, with a gentle rise towards the intersections.
// Stop before the chamfered corners so all perimeter lights stay level.
const {halfWidth,halfDepth}=FIELDS[1];
const span=halfWidth-4;
export function quarterHeight(x:number,z:number){
  if(Math.abs(x)>=span||Math.abs(z)>=halfDepth)return 0;
  const crown=Math.cos(1.5*Math.PI*x/span);
  const block=Math.cos(1.5*Math.PI*z/halfDepth);
  const end=Math.min(1,(halfDepth-Math.abs(z))/5);
  return .32*crown*crown*(.35+.65*block*block)*end*end*(3-2*end);
}

// Raised concrete apron with two low service embankments. Leave the
// chamfered corners and pump foundations outside the playable slope.
export function oilHeight(x:number,z:number){
  const u=Math.abs(x),v=Math.abs(z);
  if(u>=22||v>=14)return 0;
  const ramp=(d:number)=>{
    const k=Math.max(0,Math.min(1,d/6));
    return k*k*(3-2*k);
  };
  return ramp(14-v)*(.34*ramp(11-u)+.23*ramp(6-Math.abs(u-16)));
}

export function districtSurface(id?:number):Surface|undefined{
  return id===0?crossingHeight:id===1?quarterHeight:id===2?oilHeight:undefined;
}

// Paint and track spray share the same patches of meltwater.
export const puddles=[
  {x:-1.55,z:6.7,rx:.66,rz:1.68},{x:1.48,z:-8,rx:.75,rz:2.17},
  {x:-8.23,z:-6,rx:.64,rz:1.87},{x:10.94,z:6.43,rx:.61,rz:1.55},
  {x:15,z:1.74,rx:2.6,rz:.87},{x:-15,z:-1.78,rx:2.5,rz:.6},
];
export const drains=[{x:1.83,z:5},{x:-1.8,z:-7.5},{x:8.16,z:-5.7},{x:-11.32,z:6.2}];
export function wetRoad(x:number,z:number){
  return puddles.some(p=>((x-p.x)/p.rx)**2+((z-p.z)/p.rz)**2<1);
}
