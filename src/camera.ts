import * as THREE from 'three';
import { clamp, type ArenaLayout, type ScreenPoint } from './view';
import type { Point, Phase } from './simulation';
import type { Obstacle } from './config';
import { obstacleHitTime } from './tank-shape';
import type { Surface } from './crossing-height';

export const cameraModes = ['classic', 'chase'] as const;
export type CameraMode = typeof cameraModes[number];
export type BattleCamera = THREE.OrthographicCamera | THREE.PerspectiveCamera;

export function projectPoint(camera: BattleCamera, layout: ArenaLayout, point: Point,height=.75): ScreenPoint {
  const p=new THREE.Vector3(point.x,height,point.z).applyMatrix4(camera.matrixWorldInverse);
  // A negative clip W would mirror targets behind the camera onto the playfield.
  if(camera instanceof THREE.PerspectiveCamera && p.z>=-camera.near){
    const scale=Math.max(layout.width,layout.height)/Math.max(1,Math.abs(p.x),p.z);
    return {x:layout.width/2+p.x*scale,y:layout.height+Math.max(1,p.z)*scale};
  }
  p.applyMatrix4(camera.projectionMatrix);
  return {x:(p.x+1)*layout.width/2,y:(1-p.y)*layout.height/2};
}
export function groundPoint(camera: BattleCamera, layout: ArenaLayout, point: ScreenPoint,surface?:Surface): Point {
  const ray=new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(point.x/layout.width*2-1,1-point.y/layout.height*2),camera);
  const {origin,direction}=ray.ray;
  // A cursor at or above the horizon should still aim forwards.
  const down=Math.max(.0001,-direction.y);
  const distance=(origin.y-.75)/down;
  let t=camera instanceof THREE.PerspectiveCamera?Math.min(distance,100):distance;
  // The relief is above the reference plane. Bracket the intersection so
  // a shallow ray cannot oscillate between the two sides of a crest.
  if(surface&&t===distance){
    let near=0,far=distance;
    for(let i=0;i<24;i++){
      const gap=(distance-t)*down-surface(origin.x+direction.x*t,origin.z+direction.z*t);
      if(Math.abs(gap)<1e-8)break;
      if(gap>0)near=t;else far=t;
      t=(near+far)/2;
    }
  }
  return {x:origin.x+direction.x*t,z:origin.z+direction.z*t};
}

/** Field width at the given depth, in world units. */
export function viewWidth(camera:BattleCamera,point:Point,height=.75){
  if(camera instanceof THREE.OrthographicCamera)return camera.right-camera.left;
  const m=camera.matrixWorldInverse.elements;
  const depth=-(m[2]*point.x+m[6]*height+m[10]*point.z+m[14]);
  return 2*Math.max(camera.near,depth)/camera.projectionMatrix.elements[0];
}

// The chase lens places the tank on the optical axis, shifting only the framing.
// Undo the foreshortening along that axis before rotating into world coordinates.
export function stickDirection(camera:BattleCamera, _layout:ArenaLayout, stick:ScreenPoint):Point {
  const m=camera.matrixWorld.elements;
  const down=stick.y/Math.max(.001,m[9]);
  const k=20/(Math.hypot(stick.x,down)||1);
  return {x:(m[0]*stick.x-m[2]*down)*k,z:(m[2]*stick.x+m[0]*down)*k};
}

type CameraPose={x:number;y:number;z:number;rotation:number[];zoom:number};
export type CameraFrame = CameraPose & (
  {left:number;right:number;top:number;bottom:number} | {fov:number;offsetY:number;near:number;elevation?:number}
);
export function cameraFrame(camera:BattleCamera):CameraFrame{
  const {position:{x,y,z},zoom}=camera;
  const pose={x,y,z,rotation:camera.quaternion.toArray(),zoom};
  if(camera instanceof THREE.PerspectiveCamera)
    return {...pose,fov:camera.fov,near:camera.near,offsetY:camera.view?.offsetY??0,elevation:camera.userData.elevation};
  const {left,right,top,bottom}=camera;
  return {...pose,left,right,top,bottom};
}

interface FollowView {
  player:Point;
  elevation?:number;
  angle:number;
  zoom:number;
  recoil?:number;
  dashing?:boolean;
  surrounding?:number;
  bossProximity?:number;
  obstacles:readonly Obstacle[];
  tallCrate?:(o:Obstacle)=>boolean;
}

/** Lift the sightline over the nearest wall behind the tank. */
function coverPitch(player:Point,yaw:number,obstacles:readonly Obstacle[],normal:number,tallCrate?:FollowView['tallCrate']){
  const backX=-Math.sin(yaw),backZ=-Math.cos(yaw);
  const rear={x:player.x+4*backX,z:player.z+4*backZ};
  const limit=Math.PI/3,margin=.15,slope=Math.tan(normal);
  let pitch=normal;
  for(const o of obstacles){
    const rise=o.kind!=='crate'?1.22:tallCrate?.(o)?1.46:.55;
    const dx=o.x-player.x,dz=o.z-player.z,w=o.w/2+margin,d=o.d/2+margin;
    const reach=rise/slope;
    if(Math.abs(dx)>w+d+reach||Math.abs(dz)>w+d+reach)continue;
    const hit=obstacleHitTime(player,rear,o,margin);
    if(hit!==undefined)pitch=Math.max(pitch,Math.atan2(rise,hit*4));
    if(pitch>=limit)return limit;
    // A ray starts hitting a corner at a non-zero elevation. Ease into that
    // elevation as the view turns past it, keeping the direct hit as a floor.
    const c=Math.cos(o.yaw??0),s=Math.sin(o.yaw??0);
    for(let i=0;i<4;i++){
      const x=i&1?w:-w,z=i&2?d:-d;
      const cx=dx+x*c+z*s,cz=dz+z*c-x*s;
      const distance=Math.hypot(cx,cz);
      if(distance>=reach||!distance)continue;
      const facing=(cx*backX+cz*backZ)/distance;
      const lift=THREE.MathUtils.smoothstep(facing,Math.SQRT1_2,1);
      pitch=Math.max(pitch,normal+lift*(Math.min(limit,Math.atan2(rise,distance))-normal));
    }
  }
  return pitch;
}

export class ArenaCamera {
  private focus: Point | undefined;
  private dirty=true;
  private layout!: ArenaLayout;
  private lens=new THREE.PerspectiveCamera(50,1,.1,180);
  private lastMode?:CameraMode;
  private pitch=0;
  private elevation=0;
  private distance=0;
  private dash=0;
  private lift=0;
  constructor(readonly camera: THREE.OrthographicCamera) {}
  configure(layout: ArenaLayout) {
    if(this.layout?.phoneLandscape!==layout.phoneLandscape)this.focus=undefined;
    this.layout=layout;this.dirty=true;
  }
  reset() {this.focus=undefined;this.dirty=true;this.lastMode=undefined;this.dash=this.lift=0;}
  private select(mode:CameraMode) {
    if(mode!==this.lastMode)this.reset();
    this.lastMode=mode;
  }
  perspective({player,elevation=0,angle:yaw,zoom,obstacles,tallCrate,recoil=0,dashing=false,surrounding=0,bossProximity=0}:FollowView,dt:number,still=false){
    const fresh=this.lastMode!=='chase';
    this.select('chase');
    const {width,height,free,portrait,phoneLandscape}=this.layout, lens=this.lens;
    if(still)this.dash=this.lift=0;
    else{
      this.dash+=(Number(dashing)-this.dash)*(1-Math.exp(-dt/(dashing ? .06 : .21)));
      this.lift+=(surrounding-this.lift)*(1-Math.exp(-dt/(surrounding>this.lift ? .32 : .58)));
    }
    // The turret already has its heading for this frame. A second turn filter
    // would leave the sight trailing the barrel after the player stops aiming.
    const normal=THREE.MathUtils.degToRad(portrait?35:23);
    const pitch=Math.max(coverPitch(player,yaw,obstacles,normal,tallCrate),normal+THREE.MathUtils.degToRad(8)*this.lift);
    if(fresh||still)this.pitch=pitch;
    else this.pitch+=(pitch-this.pitch)*(1-Math.exp(-dt/(pitch>this.pitch ? 0.08 : 0.3)));
    // Scripted boss sequences already pull back. Use the wider framing once.
    const framing=still?zoom:Math.min(zoom,1-.15*bossProximity);
    const targetDistance=(portrait?11:8.5)/clamp(framing,.8,1);
    if(fresh||still)this.distance=targetDistance;
    else this.distance+=(targetDistance-this.distance)*(1-Math.exp(-dt/.42));
    // Move along the optical axis only. Steering and turret yaw stay independent of recoil.
    const distance=this.distance*(1+(still?0:recoil));
    const back=distance*Math.cos(this.pitch);
    // Lift both ends of the optical axis together. The lens never inherits
    // the slope, the suspension bounce or the chassis roll.
    if(fresh||still)this.elevation=elevation;
    else this.elevation+=(elevation-this.elevation)*(1-Math.exp(-dt/.085));
    const pivot=.75+this.elevation;
    lens.userData.elevation=this.elevation;
    lens.position.set(player.x-Math.sin(yaw)*back,pivot+distance*Math.sin(this.pitch),player.z-Math.cos(yaw)*back);
    lens.lookAt(player.x,pivot,player.z);
    lens.fov=(portrait?93:64)+this.dash*(portrait?5:6);
    // Remove foreground scenery close to the lens without cutting the visible floor.
    lens.near=this.distance*.43;
    lens.zoom=1;
    // Match the framing to the pitch so the sight crosses a hull at engagement range.
    const bottom=phoneLandscape?height-32:free.bottom;
    const anchor=clamp(height*(portrait ? 0.61 : 0.66),free.top+24,bottom-24);
    lens.setViewOffset(width,height,0,height/2-anchor,width,height);
    lens.updateMatrixWorld(true);
    return lens;
  }
  restore(frame:CameraFrame,layout:ArenaLayout):BattleCamera{
    const {x,y,z,rotation,zoom}=frame;
    const camera='fov' in frame?this.lens:this.camera;
    camera.position.set(x,y,z);
    camera.quaternion.fromArray(rotation);
    camera.zoom=zoom;
    if('fov' in frame){
      const {width,height}=layout;
      this.lens.fov=frame.fov;
      this.lens.near=frame.near;
      this.lens.userData.elevation=frame.elevation;
      this.lens.setViewOffset(width,height,0,frame.offsetY,width,height);
    }else{
      const {left,right,top,bottom}=frame;
      Object.assign(this.camera,{left,right,top,bottom});
      this.camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld(true);
    return camera;
  }
  update(player: Point, phase: Phase, dt: number, reducedMotion=false, previousPhase?: Phase, followBounds?: {halfWidth:number; halfDepth:number},district=false) {
    this.select('classic');
    const l=this.layout;
    if (!l) return;
    if (!this.dirty && (phase==='paused'||phase==='over')) return;
    if (!l.portrait && !l.phoneLandscape && !followBounds) {
      const halfH=Math.max(20.5,29/(l.width/l.height));
      this.camera.left=-halfH*l.width/l.height;this.camera.right=-this.camera.left;this.camera.top=halfH;this.camera.bottom=-halfH;
      this.camera.position.set(29,43,34);this.camera.lookAt(0,0,0);this.finish();this.focus=undefined;return;
    }
    const effective=phase==='paused'?previousPhase:phase;
    const wide=district&&!l.portrait&&!l.phoneLandscape;
    const maxX=followBounds?followBounds.halfWidth-(wide?13:5):13;
    const maxZ=followBounds?followBounds.halfDepth-(wide?10:5):9;
    const target=effective==='menu'||effective==='intro'?{x:0,z:12}:{x:clamp(player.x,-maxX,maxX),z:clamp(player.z,-maxZ,maxZ)};
    if (!this.focus || reducedMotion) this.focus={...target};
    else {const a=1-Math.exp(-dt/.15);this.focus.x+=(target.x-this.focus.x)*a;this.focus.z+=(target.z-this.focus.z)*a;}
    this.camera.position.set(29+this.focus.x,43.75,34+this.focus.z);this.camera.lookAt(this.focus.x,.75,this.focus.z);
    // On a short touch screen follow the tank at up to 19 CSS pixels per metre.
    // Keep at least 21 metres in the short axis even with browser controls visible.
    const aspect=l.width/l.height;
    const halfW=l.portrait?12:l.phoneLandscape?Math.max(10.5*aspect,l.width/38):
      wide?Math.max(29,20.5*aspect):19*aspect;
    const halfH=halfW/aspect, shift=l.portrait?(l.anchor.y/l.height-.5)*2*halfH:0;
    this.camera.left=-halfW;this.camera.right=halfW;this.camera.top=halfH+shift;this.camera.bottom=-halfH+shift;this.finish();
    // Pan the projection only as far as necessary to keep the hull clear of HUD and fingers.
    if (effective!=='menu' && effective!=='intro' && phase!=='over') {
      const p=projectPoint(this.camera,l,player), r=l.free, units=2*halfW/(l.width*this.camera.zoom);
      const dx=(p.x-clamp(p.x,r.left+24,r.right-24))*units, dy=(clamp(p.y,r.top+24,r.bottom-24)-p.y)*units;
      this.camera.left+=dx;this.camera.right+=dx;this.camera.top+=dy;this.camera.bottom+=dy;this.finish();
    }
  }
  private finish(){this.camera.updateProjectionMatrix();this.camera.updateMatrixWorld(true);this.dirty=false;}
}
