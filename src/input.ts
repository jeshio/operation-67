import { inside, edgePoint, targetingBounds } from './view';
import { aimsAtGround } from './evolutions';
import type { Input, Point, Tank } from './simulation';
import type { GameRenderer } from './render';
import { SkillGesture, TouchState, type TouchAction } from './touch-state';
import { cameraModes } from './camera';
import { ChaseControls, type TouchAim } from './chase-controls';

const gameKeys = ['KeyE','KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','ShiftLeft','ShiftRight'];
export class Controls {
  private gesture?:SkillGesture;
  private released?:SkillGesture;
  private skill=false; private keys = new Set<string>(); private mouseButtons = 0; private power = false; private dash = false;
  private mouseId: number | null = null; private mouseAimUntil=0;
  private pointer = { x: window.innerWidth * 0.5, y: window.innerHeight * 0.35 };
  private touch = new TouchState();
  private captures = new Map<number, HTMLElement>();
  private moveBounds?:DOMRect;
  private tapTimers = new Map<HTMLElement, number>();
  private aimDirection?: Point;
  private chase=new ChaseControls();
  private pointerOnField=false;
  private unlock:()=>void;
  private surfaces: HTMLElement[];
  touchMode = false;
  constructor(canvas: HTMLCanvasElement, private renderer: GameRenderer, private active: () => boolean, pause: () => void, private modeChanged: () => void, private onActionPress?: () => void) {
    this.surfaces = [...document.querySelectorAll<HTMLElement>('[data-touch-action]')];
    let lockPending=false;
    this.unlock=()=>{
      if(document.pointerLockElement===canvas)document.exitPointerLock();
    };
    const captureDrag=()=>{
      lockPending=false;
      if(this.mouseId!==null&&!document.pointerLockElement&&this.active())this.capture(canvas,this.mouseId);
    };
    // Request from the gesture that enters the view, before the first shot.
    // A browser that denies lock can still deliver drags outside the canvas.
    const lockMouse=()=>{
      if(this.touchMode||renderer.cameraMode!=='chase'||!this.active()||document.pointerLockElement||lockPending)return;
      if(!canvas.requestPointerLock){captureDrag();return;}
      lockPending=true;
      try{Promise.resolve(canvas.requestPointerLock()).catch(captureDrag);}
      catch{captureDrag();}
    };
    document.addEventListener('pointerlockerror',()=>{if(lockPending)captureDrag();});
    document.addEventListener('pointerlockchange',()=>{
      lockPending=false;
      if(document.pointerLockElement===canvas){
        if(renderer.cameraMode!=='chase'||!this.active()||this.touchMode)this.unlock();
      }else{
        this.mouseId=null;this.mouseButtons=0;this.pointerOnField=false;
      }
    });
    // Browsers may keep the cursor fixed during pointer lock. Consume only
    // relative mouse events there, never both mousemove and pointermove.
    window.addEventListener('mousemove',e=>{
      if(document.pointerLockElement!==canvas||renderer.cameraMode!=='chase'||!this.active())return;
      if(e.movementX||e.movementY){
        this.chase.mouse(e.movementX,e.movementY);
        this.mouseAimUntil=performance.now()+250;
      }
    });
    const camera=document.getElementById('battle-camera');
    const paintCamera=()=>{
      if(!camera)return;
      const mode=renderer.cameraMode;
      const title={classic:'Сверху',chase:'За танком'}[mode];
      camera.dataset.mode=mode;
      camera.querySelector('span')!.textContent=title;
      camera.title=mode==='chase'&&!this.touchMode?'Сменить камеру · C. Освободить мышь · Esc':'Сменить камеру · C';
      camera.setAttribute('aria-label',title+'. Сменить камеру');
      canvas.setAttribute('aria-label',mode==='chase'
        ?'За танком. Коснитесь поля для выстрела. Ведите пальцем для наведения. На ПК используйте WASD и мышь.'
        :'Вид сверху. Левый стик для движения, правый для стрельбы. На ПК используйте WASD и мышь.');
    };
    const cycleCamera=()=>{
      if(!this.active()||document.body.dataset.controls!=='active'||document.body.classList.contains('launch-overview'))return;
      renderer.cameraMode=cameraModes[(cameraModes.indexOf(renderer.cameraMode)+1)%cameraModes.length];
      const stick=this.touch.clearAim(),field=this.chase.pointer;
      this.chase.reset();
      if(stick!==undefined)this.release(stick,true);
      if(field!==undefined)this.release(field,true);
      this.paintSticks();
      this.aimDirection=undefined;
      if(renderer.cameraMode==='chase')lockMouse();
      else this.unlock();
      paintCamera();
    };
    paintCamera();
    camera?.addEventListener('click',cycleCamera);
    document.addEventListener('click',e=>{
      if(e.target instanceof Element&&e.target.closest('#resume,#net-back'))lockMouse();
    });
    // A second finger on the button won't synthesize a click while driving.
    camera?.addEventListener('pointerdown',e=>{
      if(e.pointerType==='touch'&&!e.isPrimary){
        e.preventDefault();
        cycleCamera();
      }
    });
    const skill=document.getElementById('touch-skill');
    skill?.addEventListener('pointerdown',e=>{
      if(!this.active()||e.button!==0||this.gesture||skill.getAttribute('aria-disabled')==='true')return;
      e.preventDefault();
      const rect=skill.getBoundingClientRect();
      this.gesture=new SkillGesture(e.pointerId,e.clientX,e.clientY,rect.left+rect.width/2,rect.top+rect.height/2);
      skill.classList.add('casting');
      this.capture(skill,e.pointerId);
    });
    skill?.addEventListener('contextmenu',e=>e.preventDefault());
    window.addEventListener('keydown', e => {
      if(e.target instanceof Element&&e.target.closest('dialog[open]'))return;
      if (e.code === 'Escape') { e.preventDefault(); if (!e.repeat) pause(); return; }
      if(e.code==='KeyC'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.repeat){
        if(!(e.target instanceof Element&&e.target.closest('input,textarea,[contenteditable]')))cycleCamera();
        return;
      }
      if (!this.active() || !gameKeys.includes(e.code)) return;
      this.setTouchMode(false); e.preventDefault(); this.keys.add(e.code);
      if(e.code==='KeyE'&&!e.repeat)this.skill=true;
      if (e.code === 'Space' && !e.repeat) this.power = true;
      if (e.code.startsWith('Shift') && !e.repeat) this.dash = true;
    });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    window.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') this.setTouchMode(true); }, { capture: true });
    window.addEventListener('pointermove', e => {
      if(e.pointerId===this.chase.pointer){
        if(this.active())this.chase.moveTouch(e.pointerId,e.clientX,e.clientY);
        return;
      }
      if(this.gesture?.pointer===e.pointerId){
        this.gesture.update(e.clientX,e.clientY);
        skill?.classList.toggle('cancel-cast',this.gesture.cancelled);
        return;
      }
      if (e.pointerType === 'touch' || this.touch.action(e.pointerId)) { this.moveTouch(e); return; }
      // With one button held, further presses and releases arrive as pointermove.
      if (e.pointerId === this.mouseId && e.buttons !== this.mouseButtons && this.active()) this.updateButtons(e.buttons);
      if (!this.touchMode&&document.pointerLockElement!==canvas) {
        const onField=this.active()&&e.target===canvas;
        const dx=e.clientX-this.pointer.x,dy=e.clientY-this.pointer.y;
        if(onField&&Math.abs(dx)+Math.abs(dy)>.3){
          this.mouseAimUntil=performance.now()+250;
          if(renderer.cameraMode==='chase'&&this.pointerOnField)this.chase.mouse(dx,dy);
        }
        this.pointerOnField=onField;
        this.pointer.x=e.clientX;this.pointer.y=e.clientY;
      }
    });
    canvas.addEventListener('pointerleave',()=>{this.pointerOnField=false;});
    canvas.addEventListener('pointerdown', e => {
      if ((e.button !== 0 && e.button !== 2) || !this.active()) return;
      if (e.pointerType === 'touch') {
        e.preventDefault();
        if(renderer.cameraMode==='chase'&&e.button===0&&
          this.chase.beginTouch(e.pointerId,e.clientX,e.clientY,Math.min(canvas.clientWidth,canvas.clientHeight)))
          this.capture(canvas,e.pointerId);
        return;
      }
      this.setTouchMode(false);
      this.pointerOnField=true;
      this.pointer = { x: e.clientX, y: e.clientY };
      this.mouseId = e.pointerId;
      this.updateButtons(e.buttons);
      if(renderer.cameraMode==='chase')lockMouse();
      else if(document.pointerLockElement!==canvas)this.capture(canvas,e.pointerId);
    });
    const end = (e: PointerEvent) => {
      let cancelled=e.type!=='pointerup';
      this.chase.endTouch(e.pointerId,cancelled);
      if(this.gesture?.pointer===e.pointerId){
        const g=this.gesture;
        this.gesture=undefined;
        skill?.classList.remove('casting','cancel-cast');
        cancelled=cancelled||!this.active()||skill?.getAttribute('aria-disabled')==='true';
        if(!cancelled){
          g.update(e.clientX,e.clientY);
          cancelled=g.cancelled;
          if(!cancelled)this.released=g;
        }
      }
      this.touch.end(e.pointerId, e.type !== 'pointerup'); this.release(e.pointerId,cancelled); this.paintSticks();
      if (e.pointerId === this.mouseId) { this.mouseId = null; this.mouseButtons = 0; }
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    canvas.addEventListener('lostpointercapture',e=>{
      // Acquiring pointer lock releases any capture held in top view.
      if(e.pointerType==='mouse'&&(lockPending||document.pointerLockElement===canvas))return;
      end(e);
    });
    skill?.addEventListener('lostpointercapture',end);
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    for (const surface of this.surfaces) {
      surface.addEventListener('pointerdown', e => {
        if (!this.touchMode || !this.active() || e.button !== 0) return;
        if(renderer.cameraMode==='chase'&&surface.dataset.touchAction==='aim')return;
        e.preventDefault(); e.stopPropagation();
        if (this.touch.begin(surface.dataset.touchAction as TouchAction, e.pointerId)) { this.capture(surface, e.pointerId); this.moveTouch(e); }
      });
      surface.addEventListener('lostpointercapture', end);
      surface.addEventListener('contextmenu', e => e.preventDefault());
    }
    this.setTouchMode(window.matchMedia('(pointer: coarse)').matches);
  }
  setTouchMode(enabled: boolean) {
    if (enabled === this.touchMode) return;
    this.clear(); this.touchMode = enabled;
    document.body.classList.toggle('touch-mode', enabled);
    this.renderer.setMobile(enabled); this.modeChanged();
  }
  private updateButtons(buttons:number){
    if ((buttons & 2) && !(this.mouseButtons & 2)) this.skill=true;
    this.mouseButtons=buttons;
  }
  private get firing(){return (this.mouseButtons & 1)!==0;}
  get aiming(){
    if(!this.touchMode)return this.firing||performance.now()<this.mouseAimUntil;
    return this.renderer.cameraMode==='chase'?this.chase.pointer!==undefined:this.touch.aiming;
  }
  get portrait() { return this.touchMode && window.innerHeight > window.innerWidth; }
  private capture(element: HTMLElement, id: number) {
    this.captures.set(id, element);
    // The camera switch moves the pad. Keep the held finger's origin until release.
    if(element.dataset.touchAction==='move')this.moveBounds=element.getBoundingClientRect();
    if (element instanceof HTMLButtonElement && element.classList.contains('ready')) {
      // A quick tap can start and end between frames. Only extend the visual cue.
      clearTimeout(this.tapTimers.get(element));
      element.classList.add('pressed','tap');
      this.tapTimers.set(element, window.setTimeout(() => this.endTap(element), 120));
      this.onActionPress?.();
    }
    // Synthetic QA events have no native pointer to capture.
    try { element.setPointerCapture(id); } catch { /* Pointer may already have ended. */ }
  }
  private endTap(element: HTMLElement) {
    clearTimeout(this.tapTimers.get(element));
    this.tapTimers.delete(element);
    element.classList.remove('tap');
  }
  private release(id: number, cancelled: boolean) {
    const element = this.captures.get(id); this.captures.delete(id);
    if(element?.dataset.touchAction==='move')this.moveBounds=undefined;
    if (element?.classList.contains('pressed')) {
      element.classList.remove('pressed');
      if (cancelled) this.endTap(element);
    }
    if (element?.hasPointerCapture(id)) element.releasePointerCapture(id);
  }
  private moveTouch(e: PointerEvent) {
    const element = this.captures.get(e.pointerId);
    if (!element || !this.active()) return;
    const r = element.dataset.touchAction==='move' ? this.moveBounds! : element.getBoundingClientRect();
    this.touch.update(e.pointerId, e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2, r.width / 2);
    this.paintSticks();
  }
  private paintSticks() {
    for (const element of this.surfaces) {
      const action = element.dataset.touchAction;
      if (action !== 'move' && action !== 'aim') continue;
      const vector = this.touch[action];
      element.style.setProperty('--stick-x', `${vector.x * 35}px`); element.style.setProperty('--stick-y', `${vector.y * 35}px`);
      element.classList.toggle('engaged', Math.hypot(vector.x, vector.y) > 0);
    }
  }
  clear() {
    this.unlock();
    this.chase.reset();
    this.pointerOnField=false;
    this.gesture=this.released=this.renderer.skillPreview=undefined;
    document.getElementById('touch-skill')?.classList.remove('casting','cancel-cast');
    this.skill=false;this.keys.clear(); this.mouseAimUntil=0; this.mouseButtons=0; this.power = this.dash = false; this.mouseId = null; this.touch.clear(); this.aimDirection = undefined;
    for (const id of [...this.captures.keys()]) this.release(id,true);
    for (const element of this.tapTimers.keys()) this.endTap(element);
    this.paintSticks();
  }
  private target(g:SkillGesture,player:Tank){
    if(!g.offset||!aimsAtGround(player)||document.getElementById('touch-skill')?.matches('.swap,.dispatch'))return;
    const dir=this.renderer.stickDirection(g.offset);
    const reach=.85*Math.hypot(g.offset.x,g.offset.y);
    const p={x:player.x+dir.x*reach,z:player.z+dir.z*reach};
    // Keep the crosshair within the visible play area on a zoomed-in phone.
    const layout=this.renderer.layout;
    if(!layout.portrait&&!layout.phoneLandscape)return p;
    const free=targetingBounds(layout);
    const cursor=this.renderer.screen(p);
    if(inside(cursor,free))return p;
    const edge=edgePoint(cursor,this.renderer.screen(player),free);
    return this.renderer.aim(edge.x,edge.y);
  }
  read(player:Tank,touchAim?:TouchAim): Input {
    const chase=this.renderer.cameraMode==='chase';
    if(chase&&!this.active()){
      // The network keeps stepping behind the menu. Never aim at a menu click.
      this.unlock();
      return {x:0,z:0,aim:{x:player.x+Math.sin(player.angle)*17,z:player.z+Math.cos(player.angle)*17},fire:false,power:false};
    }
    if(this.gesture&&(!this.active()||this.captures.get(this.gesture.pointer)?.getAttribute('aria-disabled')==='true')){
      const pointer=this.gesture.pointer;
      this.gesture=undefined;
      this.captures.get(pointer)?.classList.remove('casting','cancel-cast');
      this.release(pointer,true);
    }
    const cast=this.released;
    this.released=undefined;
    this.renderer.skillPreview=this.gesture&&this.target(this.gesture,player);
    const skill=this.skill||!!cast;this.skill=false;
    const edges = this.touch.consume(), power = this.power || edges.power, dash = this.dash || edges.dash; this.power = this.dash = false;
    if (this.touchMode) {
      const { move, lastAim } = this.touch;
      const buttons={power,dash,skill,...(cast?{skillAim:this.target(cast,player)??('auto' as const)}:{})};
      if(chase)return {...this.chase.readTouch(player,move,touchAim),...buttons};
      const aiming = this.touch.aiming;
      const fire = aiming || (!!player.kit && this.touch.continuingFire());
      if (aiming || edges.firePressed) this.aimDirection=this.renderer.stickDirection(lastAim);
      const reach=Math.max(.12,Math.hypot(lastAim.x,lastAim.y))*.85;
      const direction=this.aimDirection?{x:this.aimDirection.x*reach,z:this.aimDirection.z*reach}:{x:Math.sin(player.angle)*6,z:Math.cos(player.angle)*6};
      return { ...this.renderer.movement(move.x,-move.y), aim: { x: player.x + direction.x, z: player.z + direction.z }, fire,firePressed:edges.firePressed,...buttons };
    }
    const x = Number(this.keys.has('KeyD') || this.keys.has('ArrowRight')) - Number(this.keys.has('KeyA') || this.keys.has('ArrowLeft'));
    const y = Number(this.keys.has('KeyW') || this.keys.has('ArrowUp')) - Number(this.keys.has('KeyS') || this.keys.has('ArrowDown'));
    const drive=chase?this.chase.readKeyboard(player,x,y)
      :{...this.renderer.movement(x,y),aim:this.renderer.aim(this.pointer.x,this.pointer.y)};
    return { ...drive, fire: this.firing, power, dash, skill };
  }
}
