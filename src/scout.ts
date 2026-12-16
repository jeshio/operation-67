import type { Point } from './simulation';

export interface Dodge{ready:number;double:boolean;spare:boolean;count:number;streak:number;last:number}
export const echoes=[[-2,-.45],[2,-.45],[0,-2.2]] as const;
export function echoPosition(origin:Point,angle:number,[side,forward]:typeof echoes[number]){
  return {x:origin.x+Math.cos(angle)*side+Math.sin(angle)*forward,
    z:origin.z-Math.sin(angle)*side+Math.cos(angle)*forward};
}
