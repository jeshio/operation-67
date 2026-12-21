import type { Euler } from 'three';
import { FIELDS } from './arenas';

// Visual metres above the host's XZ plane. The low water has its own mesh.
const {water,halfWidth,halfDepth}=FIELDS[0];
export const river=water[0];
export const deckHalfWidth=river.w/2+1.6;
// Each span fills one gap between neighbouring cutouts in the water mask.
export const decks=water.slice(1).map((b,i)=>{
  const start=water[i].z+water[i].d/2,end=b.z-b.d/2;
  return {x:river.x,z:(start+end)/2,halfDepth:(end-start)/2};
});
export const deckAt=(x:number,z:number)=>Math.abs(x-river.x)>deckHalfWidth?-1:
  decks.findIndex(d=>Math.abs(z-d.z)<=d.halfDepth);

// Keep the original field immutable. Identity is also the cache key for the
// ground texture, scenery and minimap, including after a host transfer.
export const gaps=decks.map((d,i)=>({...river,id:-110-i,z:d.z,d:d.halfDepth*2}));
export const brokenFields=gaps.map((gap,i)=>{
  const north=water[i],south=water[i+1];
  const start=north.z-north.d/2,end=south.z+south.d/2;
  const channel={...gap,z:(start+end)/2,d:end-start};
  return {...FIELDS[0],water:[...water.slice(0,i),channel,...water.slice(i+2)]};
});

export const deckRise=.375;
// The centre of each half-span has the steepest slope on the map.
export const maxGrade=deckRise*Math.PI/(2*deckHalfWidth);
export type Surface=(x:number,z:number)=>number;

export function crossingHeight(x:number,z:number){
  const dx=x-river.x,bank=Math.abs(dx)-deckHalfWidth;
  // Continue the same smooth profile across the cutouts for shots over water.
  if(bank<=0)return deckRise*(.5+.5*Math.cos(Math.PI*dx/deckHalfWidth));
  if(Math.abs(x)>=halfWidth||Math.abs(z)>=halfDepth)return 0;

  // Two broad snow rolls on the short bank, three on the long one. Fade
  // into the edges of the ice and meet both ends of the decks level.
  const west=dx<0,span=halfWidth+(west?river.x:-river.x)-deckHalfWidth;
  const roll=Math.sin(Math.PI*(west?2:3)*bank/span);
  const ridge=.7+.3*Math.cos(z*Math.PI/5);
  const edge=Math.min(1,(halfDepth-Math.abs(z))/3);
  return (west ? 0.24 : 0.26)*roll*roll*ridge*edge*edge*(3-2*edge);
}

// A wide, flat warning must remain visible even with its centre in a hollow.
// Bound the rise under it by the steepest grade and the deck crest.
export function markerHeight(surface:Surface|undefined,x:number,z:number,radius:number,clearance:number){
  if(!surface)return clearance;
  const y=surface(x,z);
  return Math.max(y+clearance,Math.min(deckRise,y+maxGrade*radius));
}

/** Fit the local +Z and +X axes to the ground while keeping the heading. */
export function alignToSurface(rotation:Euler,x:number,z:number,yaw:number,surface?:Surface){
  if(!surface)return rotation.set(0,yaw,0,'YXZ');
  const sx=Math.sin(yaw),sz=Math.cos(yaw);
  const front=surface(x+sx,z+sz)-surface(x-sx,z-sz);
  const right=surface(x+sz,z-sx)-surface(x-sz,z+sx);
  return rotation.set(-Math.atan2(front,2),yaw,Math.atan2(right,2),'YXZ');
}
