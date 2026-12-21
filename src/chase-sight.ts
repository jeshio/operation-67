import { principalKind, principalSize } from './boss-size';
import { CONFIG } from './config';
import { tankStats } from './modules';
import { fury } from './roles';
import type { Enemy, Point, Simulation, Tank } from './simulation';
import { limitTarget, primaryRadius } from './skills';
import { coverHitTime, enemyHitTime, enemyModelScale, PROJECTILE, segmentCircle } from './tank-shape';
import { chaseSightY, clamp, type ArenaLayout, type ScreenPoint } from './view';
import { BULLET_LIFETIME, muzzles } from './weapons';

type Hostile=Tank|Enemy;

// Use the remaining weapon cooldown after all host/prediction modifiers.
// A new shot can begin before a zero-cooldown frame is ever displayed.
export class ReloadRing {
  private peak=0;
  private previous=0;
  reset(){this.previous=this.peak=0;}
  update(remaining:number){
    if(remaining<=0){this.reset();return;}
    if(remaining>this.previous)this.peak=remaining;
    this.previous=remaining;
    // Skip rapid-fire cycles, but keep the final half-second of a long reload.
    if(this.peak<.5)return;
    return 1-remaining/this.peak;
  }
}

// A sight cue only. Cover wins a tie, as in the projectile simulation.
export function sightTarget(sim:Simulation,hostiles:readonly Hostile[],yaw:number,aim?:Point){
  if(!hostiles.length||sim.fortressActive)return;
  const player=sim.player;
  const role=player.role??(sim.intercept??sim.race??sim.sector)?.roles[sim.localId];
  let target:Hostile|undefined;
  if(role==='artillery'){
    if(!aim)return;
    const point=limitTarget(player,aim);
    let nearest=primaryRadius(player);
    for(const enemy of hostiles){
      const d=Math.hypot(enemy.x-point.x,enemy.z-point.z);
      if(d<=nearest){nearest=d;target=enemy;}
    }
    return target;
  }
  const range=tankStats(player).bulletSpeed*BULLET_LIFETIME;
  const dx=Math.sin(yaw)*range,dz=Math.cos(yaw)*range;
  const tips=muzzles({x:player.x,z:player.z,angle:yaw,recoil:1},sim.powerTime>0&&fury(player));
  let nearest=1;
  for(const tip of tips){
    if(!sim.lineOfSight(player,tip))continue;
    const end={x:tip.x+dx,z:tip.z+dz};
    let bound=nearest;
    for(const o of sim.obstacles)bound=Math.min(bound,coverHitTime(tip,end,o)??1);
    for(const enemy of hostiles){
      const hit='kind' in enemy?enemyHitTime(tip,end,enemy,sim.expedition?.operation)
        :segmentCircle(tip,end,enemy,CONFIG.player.radius+PROJECTILE.radius);
      if(hit!==undefined&&hit<bound){
        nearest=bound=hit;
        target=enemy;
      }
    }
  }
  return target;
}

export interface HullLabel extends ScreenPoint {
  id:number;
  hp:number;
  maxHp:number;
  width:number;
  height:number;
  focused:boolean;
  barY:number;
}

export interface SightView {
  layout:ArenaLayout;
  screen(point:Point,height?:number):ScreenPoint;
  pixelsPerUnit(tank:Tank):number;
}

// Focus gets the first slot. Avoid stacking bars across the sight or on
// the mobile radar when several tanks line up down the same street.
export function hullLabels(sim:Simulation,hostiles:readonly Hostile[],target:Hostile|undefined,view:SightView){
  const {layout}=view,{width:w,height:h,free}=layout;
  const top=Math.max(free.top,layout.phoneLandscape?56:72);
  const bottom=layout.phoneLandscape?h-54:free.bottom;
  const labels:HullLabel[]=[];
  for(const tank of hostiles){
    const point=view.screen(tank);
    if(point.x<6||point.x>w-6||point.y<top||point.y>bottom+28)continue;
    const focused=tank===target;
    if(!focused&&!sim.lineOfSight(sim.player,tank))continue;
    const kind='kind' in tank?tank.kind:undefined;
    const boss=kind&&sim.expedition?.operation&&principalKind(kind)?principalSize(kind,sim.wave):undefined;
    const scale=kind?enemyModelScale(kind):1;
    const roof=view.screen(tank,boss?boss.height*1.72:scale*1.82);
    const size=view.pixelsPerUnit(tank)*(boss?.radius??scale);
    const width=clamp(size*2.35+6,34,Math.min(220,w*.69));
    const height=clamp(size*1.94,24,Math.min(164,h*.37));
    const x=point.x,y=point.y;
    const barY=Math.max(top+(focused?17:9),Math.min(roof.y-10,y-height/2-7));
    labels.push({id:tank.id,x,y,width,height,hp:tank.hp,maxHp:tank.maxHp,barY,focused});
  }
  labels.sort((a,b)=>Number(b.focused)-Number(a.focused)||b.width-a.width);
  const placed:HullLabel[]=[];
  for(const label of labels){
    const pad=label.focused?33:21;
    const x=clamp(label.x,pad+5,w-pad-5);
    const overlaps=(y:number)=>Math.abs(x-w/2)<pad+22&&Math.abs(y-h*chaseSightY)<29||
      placed.some(p=>Math.abs(p.x-x)<pad+(p.focused?36:24)&&Math.abs(p.barY-y)<(p.focused?20:10));
    if(label.focused){
      if(overlaps(label.barY))label.barY=h*chaseSightY-30;
    }else{
      if(overlaps(label.barY))label.barY-=22;
      if(label.barY<top+4||overlaps(label.barY))continue;
      const radarBottom=layout.phoneLandscape?layout.insets.top+53+clamp(h*.2,62,84):
        Math.max(layout.insets.top+94,Math.min(free.top,h*.25))+clamp(w*.23,72,94);
      if((layout.phoneLandscape||layout.portrait)&&x<layout.insets.left+94+pad&&label.barY<radarBottom+5)continue;
    }
    placed.push(label);
    if(placed.length===8)break;
  }
  return placed;
}
