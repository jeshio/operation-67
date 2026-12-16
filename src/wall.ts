import type { Point, Tank } from './simulation';
import type { Zone } from './skills';

export const WALL={hp:200,duration:5,offset:2.15,bow:1.05,upright:2.55,lip:2.2} as const;
export type Wall={hp:number;angle:number};
export type Panel=Point&{angle:number;r:number};

export function wallPose(t:Tank,f:Zone,center:Point=t):Panel{
  if(t.kit?.mods[50]===0)return {x:f.x,z:f.z,angle:f.wall!.angle,r:f.r};
  const angle=t.angle;
  return {x:center.x+Math.sin(angle)*WALL.offset,z:center.z+Math.cos(angle)*WALL.offset,angle,r:f.r};
}

// Combine two profiles into a continuous surface. The renderer and host
// share the same facets, including the nearly horizontal last row.
export const span=Array.from({length:25},(_,i)=>{
  const u=i/12-1;
  return {u,back:WALL.bow*u*u};
});
export const profile=[{y:0,back:0,arc:0},...Array.from({length:13},(_,i)=>{
  const a=i*Math.PI/24;
  return {y:WALL.upright+WALL.lip*Math.sin(a),back:WALL.lip*(1-Math.cos(a)),arc:WALL.upright+WALL.lip*a};
})];

export function wallPoint(p:Panel,u:number){
  const c=Math.cos(p.angle),s=Math.sin(p.angle),back=WALL.bow*u*u;
  return {x:p.x+p.r*u*c-back*s,z:p.z-p.r*u*s-back*c};
}

type Position=Point&{y?:number};
export function wallContact(p:Panel,from:Position,to:Position){
  const c=Math.cos(p.angle),s=Math.sin(p.angle);
  const y=from.y??.75,dy=(to.y??y)-y;
  const x=from.x-p.x,z=from.z-p.z,dx=to.x-from.x,dz=to.z-from.z;
  const u=(x*c-z*s)/p.r,du=(dx*c-dz*s)/p.r;
  const v=x*s+z*c,dv=dx*s+dz*c;
  if(Math.min(v,v+dv)>0||Math.max(v,v+dv)<-WALL.bow-WALL.lip||
    Math.min(u,u+du)>1||Math.max(u,u+du)<-1||Math.min(y,y+dy)>WALL.upright+WALL.lip)return;
  let first=Infinity;
  for(let j=1;j<profile.length;j++){
    const low=profile[j-1],high=profile[j];
    if(Math.min(y,y+dy)>high.y||Math.max(y,y+dy)<low.y)continue;
    const slope=(high.back-low.back)/(high.y-low.y);
    for(let i=1;i<span.length;i++){
      const left=span[i-1],right=span[i];
      if(Math.min(u,u+du)>right.u||Math.max(u,u+du)<left.u)continue;
      const tilt=(right.back-left.back)/(right.u-left.u);
      // Positive outside the panel, zero on this facet. Ignore exits.
      const approach=-(dv+du*tilt+dy*slope);
      if(approach<=0)continue;
      const at=(v+left.back+(u-left.u)*tilt+low.back+(y-low.y)*slope)/approach;
      if(at<0||at>1||at>=first)continue;
      const a=u+du*at,h=y+dy*at;
      if(a>=left.u-1e-8&&a<=right.u+1e-8&&h>=low.y-1e-8&&h<=high.y+1e-8)first=at;
    }
  }
  return first===Infinity?undefined:first;
}

// Support bonuses occupy the strip directly behind the panel.
export function sheltered(t:Tank,q:Point,now=-Infinity){
  const f=t.kit?.field;
  if(!f?.wall||f.until<=now)return false;
  const p=wallPose(t,f),x=Math.sin(p.angle),z=Math.cos(p.angle);
  const depth=(p.x-q.x)*x+(p.z-q.z)*z;
  const u=((q.x-p.x)*z-(q.z-p.z)*x)/p.r;
  return Math.abs(u)<=1&&depth>=WALL.bow*u*u&&depth<=p.r+WALL.offset;
}
