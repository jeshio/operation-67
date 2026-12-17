import { NET } from './net/config';
import { fortressBlast } from './roles';
import type { Point } from './simulation';

// A new deployment can overlap the previous discharge from the same player.
export const maxFronts=NET.players*2;
export type FortressFront=Point & {at:number;reach:number;final:boolean;peak?:number};
// Use the peak at discharge, since the live core is already empty by the next snapshot.
export function chargeFromPeak(peak?:number){
  const {empty,full}=fortressBlast;
  const center=typeof peak==='number'&&Number.isFinite(peak)?peak:full.center;
  const charge=(center-empty.center)/(full.center-empty.center);
  return Math.min(1,Math.max(0,charge));
}
export const frontIntensity=(final:boolean,peak?:number)=>final ? .38+1.32*chargeFromPeak(peak) : 1;
export const travelTime=(final:boolean)=>final?1.05:.82;
export const frontLifetime=(final:boolean)=>travelTime(final)+1.42;
export function frontRadius(front:FortressFront,age:number){
  const progress=Math.min(1,Math.max(0,age/travelTime(front.final)));
  return front.reach*(1-(1-progress)**1.55);
}
