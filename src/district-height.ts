import { FIELDS, launchField, foundryField, polarField, type Field } from './arenas';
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

// The mill sits in a shallow valley between two rounded forest banks.
// Finish the slopes before the cut corners of the clearing.
export function millHeight(x:number,z:number){
  if(Math.abs(x)>=19||Math.abs(z)>=13)return 0;
  const bank=Math.sin(Math.PI*x/19),ridge=Math.sin(Math.PI*z/13);
  const end=Math.min(1,(13-Math.abs(z))/6);
  return bank*bank*(.2+.15*ridge*ridge)*end*end*(3-2*end);
}

// Shallow ramps onto the two loading aprons. The inlets start at |z|=9.
// Leave the quays, mooring cleats and all four water edges level.
export function harbourHeight(x:number,z:number){
  const u=Math.abs(Math.abs(x)-18),v=Math.abs(z);
  if(u>=9||v>=9)return 0;
  return .31*Math.cos(Math.PI*u/18)**2*Math.cos(Math.PI*v/18)**2;
}

// The east and west furnace roads climb on opposite sides of the yard.
// Keep both conveyor lanes, girder footprints and the separate rail bed flat.
export function worksHeight(x:number,z:number){
  const u=Math.abs(x)-14.5,v=z+Math.sign(x)*6.5;
  if(Math.abs(u)>=6||Math.abs(v)>=7.5)return 0;
  return .33*Math.cos(Math.PI*u/12)**2*Math.cos(Math.PI*v/15)**2;
}

// Two wind-packed snow banks. The radar corridor, light pads, rim and
// enlarged ice sheets for both boss encounters stay at the datum.
export function stationHeight(x:number,z:number){
  const u=Math.abs(x)-13.6;
  if(Math.abs(u)>=6||Math.abs(z)>=6.8)return 0;
  return .31*Math.cos(Math.PI*u/12)**2*Math.cos(Math.PI*z/13.6)**2;
}

// The rails climb onto the two mine aprons. All electric lanes, cargo
// footprints and the flat run between the central pillars stay level.
export function mineHeight(x:number,z:number){
  const u=Math.abs(x)-15.5;
  if(Math.abs(u)>=5.5||Math.abs(z)>=8.5)return 0;
  return .32*Math.cos(Math.PI*u/11)**2*Math.cos(Math.PI*z/17)**2;
}

// Service roads climb on either side of the launch complex. All three
// switches, their cables and the separate siege table stay level.
export function apronHeight(x:number,z:number){
  const u=Math.abs(x)-20.5;
  if(Math.abs(u)>=6||Math.abs(z)>=10)return 0;
  return .34*Math.cos(Math.PI*u/12)**2*Math.cos(Math.PI*z/20)**2;
}

export function districtSurface(id?:number,field?:Field):Surface|undefined{
  if(id===8)return field===launchField?undefined:apronHeight;
  if(id===7)return mineHeight;
  if(id===4)return field===polarField?undefined:stationHeight;
  if(id===3)return field===foundryField?undefined:worksHeight;
  return id===0?crossingHeight:id===1?quarterHeight:id===2?oilHeight:id===5?harbourHeight:id===6?millHeight:undefined;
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
