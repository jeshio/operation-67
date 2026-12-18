import type { Principal } from './campaign';
import { CONFIG, type EnemyKind } from './config';
import { GUN } from './weapons';

// World metres. Half width is also the turning radius for movement. The long
// missile carrier and the final fortress reserve extra room when deploying.
export const sizes={
  saw:     {radius:1.65,height:1.55,clearance:1.85},
  squall:  {radius:1.8, height:1.6, clearance:2.1},
  barrier: {radius:1.95,height:1.65,clearance:2.35},
  drill:   {radius:2.45,height:2,   clearance:2.65},
  hail:    {radius:2.9, height:2.05,clearance:3.85},
  factory: {radius:3.15,height:2.45,clearance:3.6},
  citadel: {radius:4.15,height:3,   clearance:4.65},
} as const satisfies Record<Principal,{radius:number;height:number;clearance:number}>;
export const principalKind=(kind:EnemyKind):kind is Principal=>Object.hasOwn(sizes,kind);
export const radiusOf=(kind:EnemyKind,campaign:boolean)=>campaign&&principalKind(kind)?sizes[kind].radius:CONFIG.enemy[kind].radius;
export const gunHeight=(kind:Principal)=>GUN.rootY+sizes[kind].height*(GUN.turretY+GUN.y);
export const rigScale=(kind:Principal)=>sizes[kind].radius/CONFIG.enemy[kind].radius;
