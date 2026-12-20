import * as THREE from 'three';
import { clamp, type ArenaLayout, type ScreenPoint } from './view';
import type { Point, Phase } from './simulation';
import { turn } from './motion';
import type { Obstacle } from './config';
import { obstacleHitTime } from './tank-shape';

export const cameraModes = ['classic', 'dynamic', 'chase'] as const;
export type CameraMode = typeof cameraModes[number];
export type BattleCamera = THREE.OrthographicCamera | THREE.PerspectiveCamera;

export function projectPoint(camera: BattleCamera, layout: ArenaLayout, point: Point,height=.75): ScreenPoint {
  const p=new THREE.Vector3(point.x,height,point.z).applyMatrix4(camera.matrixWorldInverse);
  // A negative clip W would mirror targets behind the turret onto the playfield.
  if(camera instanceof THREE.PerspectiveCamera && p.z>=-camera.near){
    const scale=Math.max(layout.width,layout.height)/Math.max(1,Math.abs(p.x),p.z);
    return {x:layout.width/2+p.x*scale,y:layout.height+Math.max(1,p.z)*scale};
  }
  p.applyMatrix4(camera.projectionMatrix);
  return {x:(p.x+1)*layout.width/2,y:(1-p.y)*layout.height/2};
}
export function groundPoint(camera: BattleCamera, layout: ArenaLayout, point: ScreenPoint): Point {
  const ray=new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(point.x/layout.width*2-1,1-point.y/layout.height*2),camera);
  const {origin,direction}=ray.ray;
  // A cursor at or above the horizon should still aim forwards.
  const distance=(origin.y-.75)/Math.max(.0001,-direction.y);
  const t=camera instanceof THREE.PerspectiveCamera?Math.min(distance,100):distance;
  return {x:origin.x+direction.x*t,z:origin.z+direction.z*t};
}

/** Field width at the given depth, in world units. */
export function viewWidth(camera:BattleCamera,point:Point,height=.75){
  if(camera instanceof THREE.OrthographicCamera)return camera.right-camera.left;
  const m=camera.matrixWorldInverse.elements;
  const depth=-(m[2]*point.x+m[6]*height+m[10]*point.z+m[14]);
  return 2*Math.max(camera.near,depth)/camera.projectionMatrix.elements[0];
}

// Both perspectives place the tank on the optical axis, shifting only the framing.
// Undo the foreshortening along that axis before rotating into world coordinates.
export interface StickAxes {x:number;z:number;pitch:number}
export function stickAxes(camera:BattleCamera):StickAxes{
  const m=camera.matrixWorld.elements;
  return {x:m[0],z:m[2],pitch:m[9]};
}
export function stickDirection(camera:BattleCamera, _layout:ArenaLayout, stick:ScreenPoint, axes=stickAxes(camera)):Point {
  const down=stick.y/Math.max(.001,axes.pitch);
  const k=20/(Math.hypot(stick.x,down)||1);
  return {x:(axes.x*stick.x-axes.z*down)*k,z:(axes.z*stick.x+axes.x*down)*k};
}

type CameraPose={x:number;y:number;z:number;rotation:number[];zoom:number};
export type CameraFrame = CameraPose & (
  {left:number;right:number;top:number;bottom:number} | {fov:number;offsetY:number;near:number}
);
export function cameraFrame(camera:BattleCamera):CameraFrame{
  const {position:{x,y,z},zoom}=camera;
  const pose={x,y,z,rotation:camera.quaternion.toArray(),zoom};
  if(camera instanceof THREE.PerspectiveCamera)
    return {...pose,fov:camera.fov,near:camera.near,offsetY:camera.view?.offsetY??0};
  const {left,right,top,bottom}=camera;
  return {...pose,left,right,top,bottom};
}

interface FollowView {
  mode:'dynamic'|'chase';
  player:Point;
  angle:number;
  zoom:number;
  pressure:number;
  obstacles:readonly Obstacle[];
  holdBearing:boolean;
}

/** Lift the sightline over the nearest wall behind the tank. */
function coverPitch(player:Point,yaw:number,obstacles:readonly Obstacle[]){
  const rear={x:player.x-4*Math.sin(yaw),z:player.z-4*Math.cos(yaw)};
  let pitch=0;
  for(const o of obstacles){
    const hit=obstacleHitTime(player,rear,o,.15);
    if(hit===undefined)continue;
    const rise=o.kind==='crate'?.55:1.22;
    pitch=Math.max(pitch,Math.atan2(rise,hit*4));
  }
  return Math.min(pitch,Math.PI/3);
}

export class ArenaCamera {
  private focus: Point | undefined;
  private dirty=true;
  private layout!: ArenaLayout;
  private lens=new THREE.PerspectiveCamera(50,1,.1,180);
  private lastMode?:CameraMode;
  private yaw=0;
  private pitch=0;
  private distance=0;
  constructor(readonly camera: THREE.OrthographicCamera) {}
  configure(layout: ArenaLayout) {
    if(this.layout?.phoneLandscape!==layout.phoneLandscape)this.focus=undefined;
    this.layout=layout;this.dirty=true;
  }
  reset() {this.focus=undefined;this.dirty=true;this.lastMode=undefined;}
  private select(mode:CameraMode) {
    if(mode!==this.lastMode)this.reset();
    this.lastMode=mode;
  }
  perspective({mode,player,angle,zoom,pressure,holdBearing,obstacles}:FollowView,dt:number,still=false){
    const fresh=this.lastMode!==mode;
    this.select(mode);
    const {width,height,free,portrait,phoneLandscape}=this.layout, lens=this.lens;
    const chase=mode==='chase';
    const targetYaw=chase?angle:Math.atan2(-29,-34);
    if(fresh||still&&!holdBearing)this.yaw=targetYaw;
    else if(!holdBearing)this.yaw=turn(this.yaw,targetYaw,1-Math.exp(-dt/.16));

    const normal=THREE.MathUtils.degToRad(chase?(portrait?30:26):33);
    const pitch=Math.max(normal,coverPitch(player,this.yaw,obstacles));
    if(fresh||still)this.pitch=pitch;
    else this.pitch+=(pitch-this.pitch)*(1-Math.exp(-dt/(pitch>this.pitch?.08:.3)));
    const base=chase?(portrait?11:8.5):(portrait?26:22);
    const pull=chase?0:still?2:pressure*6;
    const targetDistance=(base+pull)/clamp(zoom,chase?.8:.62,1);
    if(fresh||still)this.distance=targetDistance;
    else this.distance+=(targetDistance-this.distance)*(1-Math.exp(-dt/.42));
    const back=this.distance*Math.cos(this.pitch);
    lens.position.set(player.x-Math.sin(this.yaw)*back,.75+this.distance*Math.sin(this.pitch),player.z-Math.cos(this.yaw)*back);
    lens.lookAt(player.x,.75,player.z);
    lens.fov=portrait?65:chase?56:50;
    // Remove foreground scenery close to the lens without cutting the visible floor.
    lens.near=this.distance*.43;
    lens.zoom=1;
    // In landscape the centre lane extends between the two sticks.
    const bottom=phoneLandscape?height-32:free.bottom;
    const anchor=clamp(height*(chase?(portrait?.61:.66):.54),free.top+24,bottom-24);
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
