import type { Principal } from './campaign';
import { CONFIG, type EnemyKind } from './config';
import { GUN } from './weapons';

// World metres. Half width is also the turning radius for movement. The long
// missile carrier and the final fortress reserve extra room when deploying.
export const sizes={
  saw:     {radius:1.65,height:1.55,clearance:1.85},
  squall:  {radius:2.16,height:1.92,clearance:2.28},
  barrier: {radius:1.95,height:1.65,clearance:2.35},
  drill:   {radius:2.45,height:2,   clearance:2.65},
  hail:    {radius:2.9, height:2.05,clearance:3.85},
  factory: {radius:3.15,height:2.45,clearance:3.6},
  citadel: {radius:4.15,height:3,   clearance:4.65},
} as const satisfies Record<Principal,{radius:number;height:number;clearance:number}>;
export const principalKind=(kind:EnemyKind):kind is Principal=>Object.hasOwn(sizes,kind);
export const squallSize={radius:2.7,height:2.4,clearance:2.82};
export const viseSize={radius:2.9,height:2.65,clearance:3.06};
export const screenScale=.84,blockadeScale=1.16;
const screenSize={radius:viseSize.radius*screenScale,height:viseSize.height*screenScale,clearance:2.59};
const blockadeSize={radius:viseSize.radius*blockadeScale,height:viseSize.height*blockadeScale,clearance:3.55};
export const barrierSize=(variant:number)=>variant===3?blockadeSize:variant===2?viseSize:screenSize;
const polarSquall={radius:3.24,height:2.88,clearance:3.36};
export const rotarySize=(variant:number)=>variant===3?polarSquall:variant===2?squallSize:sizes.squall;
export const excavatorSize={radius:3.05,height:2.7,clearance:3.16};
export const breakerSize={radius:3.55,height:3.24,clearance:3.67};
export const excavatorWave=(wave?:number)=>wave===5||wave===20||wave===60;
export const drillSize=(wave?:number)=>wave===60?breakerSize:wave===20?excavatorSize:sizes.drill;
export const foundrySize={radius:7.5,height:6.5,clearance:9.35};
export const arsenalSize={radius:4.5,height:4,clearance:5.15};
export const poleSize={radius:5,height:4.2,clearance:8.65};
export const hurricaneSize={radius:3.5,height:2.8,clearance:5.1};
export const principalSize=(kind:Principal,wave?:number)=>kind==='factory'&&wave===40?foundrySize:kind==='factory'&&wave===30?arsenalSize:kind==='hail'&&wave===50?poleSize:kind==='hail'&&wave===25?hurricaneSize:
  kind==='drill'?drillSize(wave):
  kind==='barrier'&&(wave===9||wave===27||wave===55)?barrierSize(wave===55?3:wave===27?2:1):
  kind==='squall'?rotarySize(wave===45?3:wave===24?2:1):sizes[kind];
export const radiusOf=(kind:EnemyKind,campaign:boolean,wave?:number)=>campaign&&principalKind(kind)?
  principalSize(kind,wave).radius:CONFIG.enemy[kind].radius;
export const gunHeight=(kind:Principal)=>GUN.rootY+sizes[kind].height*(GUN.turretY+GUN.y);
export const rigScale=(kind:Principal)=>sizes[kind].radius/CONFIG.enemy[kind].radius;
