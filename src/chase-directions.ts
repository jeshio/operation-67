import { CONFIG } from './config';
import type { EdgeMarkers } from './hud-dom';
import type { LabelRect } from './loot-labels';
import type { GameRenderer } from './render';
import type { Pickup, Point, Simulation } from './simulation';
import { icon } from './ui-icons';
import { chaseSightY, clamp, edgePoint, inside, rearAlertTop, targetingBounds, type ArenaLayout } from './view';

type Kind=Pickup['kind']|'ally';
const symbols={ally:'coop',heal:'support',charge:'bolt',rapid:'flame',module:'gift'} as const;

export function usefulPickup(sim:Simulation,p:Pickup){
  if(p.life<=0||p.flight)return false;
  switch(p.kind){
    case 'module':return !!p.module&&!sim.moduleBlock(p,sim.player);
    case 'heal':return sim.player.hp<sim.player.maxHp;
    case 'charge':return !sim.player.recruit&&sim.powerTime<=0&&sim.charge<CONFIG.power.max;
    case 'rapid':return true;
  }
}

// Compass bearings stay continuous behind the camera, where the perspective
// projection alone would flip left and right. Reserve the corners for controls.
export function guidePosition(layout:ArenaLayout,occupied:LabelRect[],player:Point,point:Point,yaw:number,wide=false){
  const {width:w,height:h,free,insets,portrait,phoneLandscape}=layout;
  const dx=point.x-player.x,dz=point.z-player.z;
  if(Math.hypot(dx,dz)<.1)return;
  const right=dz*Math.sin(yaw)-dx*Math.cos(yaw),forward=dx*Math.sin(yaw)+dz*Math.cos(yaw);
  const pad=wide?53:20;
  const top=Math.max(free.top+12,insets.top+62);
  const bottom=phoneLandscape?h-insets.bottom-23:Math.min(h-insets.bottom-23,free.bottom-8);
  if(bottom-top<42)return;
  const r={left:insets.left+pad+4,right:w-insets.right-pad-4,top,bottom};
  const center={x:w/2,y:clamp(h*.56,top+20,bottom-20)};
  const edge=edgePoint({x:center.x+right,y:center.y-forward},center,r);
  const horizontal=Math.abs(edge.y-top)<1||Math.abs(edge.y-bottom)<1;
  const position={x:edge.x,y:edge.y,angle:Math.atan2(right,forward)};
  const mobile=portrait||phoneLandscape;
  for(const shift of [0,42,-42,84,-84,126,-126]){
    let x=edge.x,y=edge.y;
    if(horizontal){
      let lo=r.left,hi=r.right;
      if(phoneLandscape&&edge.y>center.y){
        lo+=Math.min(128,w*.2);hi-=Math.min(192,w*.28);
      }
      x=clamp(x,lo,hi)+shift;
      if(x<lo||x>hi)continue;
    }else{
      const lift=phoneLandscape?(x<center.x?146:90):0;
      y=clamp(y,top,bottom-lift)+shift;
      if(y<top||y>bottom-lift)continue;
    }
    if(mobile&&x<insets.left+98+pad&&y<(phoneLandscape?insets.top+157:Math.max(insets.top+94,Math.min(free.top,h/4))+116))continue;
    if(!mobile&&x<202+pad&&y>h-292)continue;
    if(Math.abs(x-w/2)<pad+24&&Math.abs(y-h*chaseSightY)<48)continue;
    if(occupied.some(b=>x+pad>b.left&&x-pad<b.left+b.width&&y+20>b.top&&y-20<b.top+b.height))continue;
    position.x=x;position.y=y;
    occupied.push({left:x-pad,top:y-20,width:pad*2,height:40});
    return position;
  }
}

export class ChaseDirections {
  private pool:HTMLElement[]=[];
  show(sim:Simulation,renderer:GameRenderer,markers:EdgeMarkers,root:HTMLElement,
    goals:readonly (readonly [HTMLElement,Point|undefined|null|false])[],delivery?:Point&{id:number}){
    const {layout,awareness,hudExclusions}=renderer;
    if(awareness?.rear)hudExclusions.push({left:layout.width/2-44,top:rearAlertTop(layout),width:88,height:24});
    const field=targetingBounds(layout);
    const place=(point:Point,marker:HTMLElement|Kind)=>{
      if(inside(renderer.screen(point),field))return false;
      const wide=typeof marker!=='string'&&marker.classList.contains('race-boss-target');
      const pos=guidePosition(layout,hudExclusions,sim.player,point,awareness?.yaw??sim.player.angle,wide);
      if(!pos)return false;
      const el=typeof marker==='string'?this.element(root,index++,marker):marker;
      markers.place(el,pos);
      el.querySelector('i')!.style.transform='rotate('+pos.angle+'rad)';
      return true;
    };
    let index=0;
    for(const [element,point] of goals)if(point)place(point,element);
    // Limit clutter to three teammates and the nearest two different bonus types.
    const distance=(p:Point)=>Math.hypot(p.x-sim.player.x,p.z-sim.player.z);
    const byDistance=(a:Point,b:Point)=>distance(a)-distance(b);
    for(const ally of [...(awareness?.allies??[])].sort(byDistance)){
      if(index===3)break;
      place(ally,'ally');
    }
    const shown=new Set<Kind>();
    for(const p of sim.pickups.filter(p=>(!delivery||p.deliveryId!==delivery.id)&&usefulPickup(sim,p)).sort(byDistance)){
      if(!shown.has(p.kind)&&place(p,p.kind))shown.add(p.kind);
      if(shown.size===2)break;
    }
  }

  private element(root:HTMLElement,index:number,kind:Kind){
    let el=this.pool[index];
    if(!el){
      el=document.createElement('div');
      el.className='edge-marker chase-guide';
      this.pool.push(el);root.append(el);
    }
    if(el.dataset.kind!==kind){
      el.dataset.kind=kind;
      el.innerHTML='<i></i>'+icon(symbols[kind]);
    }
    return el;
  }
}
