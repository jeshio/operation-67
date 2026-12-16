import { NET } from './net/config';
import type { Point } from './simulation';

// A new deployment can overlap the previous discharge from the same player.
export const maxFronts=NET.players*2;
export type FortressFront=Point & {at:number;reach:number;final:boolean};
export const travelTime=(final:boolean)=>final?1.05:.82;
export const frontLifetime=(final:boolean)=>travelTime(final)+1.42;
export function frontRadius(front:FortressFront,age:number){
  const progress=Math.min(1,Math.max(0,age/travelTime(front.final)));
  return front.reach*(1-(1-progress)**1.55);
}
