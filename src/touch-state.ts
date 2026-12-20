export type TouchAction = 'move' | 'aim' | 'dash' | 'power';
export interface StickVector { x: number; y: number; }
// Skill drag has its own pointer. Jitter inside the dead zone still counts as a tap,
// but returning there after a drag cancels the cast.
export class SkillGesture {
  private dragged=false;
  offset?:StickVector;
  constructor(readonly pointer:number, private x:number, private y:number,
    private centerX=x,private centerY=y){}
  update(x:number,y:number){
    const dx=x-this.x,dy=y-this.y,d=Math.hypot(dx,dy);
    if(d<=12||this.dragged&&Math.hypot(x-this.centerX,y-this.centerY)<=12){this.offset=undefined;return;}
    this.dragged=true;
    const gain=Math.min(1,(d-12)/72)/d;
    this.offset={x:dx*gain,y:dy*gain};
  }
  get cancelled(){return this.dragged&&!this.offset;}
}
export const STICK_DEAD_ZONE = 0.18;
const FIRE_GRACE_MS = 300;

/** Screen coordinates: right and down are positive. */
export function stickVector(x: number, y: number, radius: number): StickVector {
  const length = Math.hypot(x, y);
  if (!length || radius <= 0 || length / radius <= STICK_DEAD_ZONE) return { x: 0, y: 0 };
  const strength = (Math.min(1, length / radius) - STICK_DEAD_ZONE) / (1 - STICK_DEAD_ZONE);
  return { x: x / length * strength, y: y / length * strength };
}

/** One owner per control; releasing a finger never releases another control. */
export class TouchState {
  private owners = new Map<TouchAction, number>();
  move: StickVector = { x: 0, y: 0 };
  aim: StickVector = { x: 0, y: 0 };
  lastAim: StickVector = { x: 0, y: 0 };
  private firePressed = false;
  private fireUntil = 0;
  continuingFire(now = performance.now()) { return now < this.fireUntil; }
  get aiming() { return Math.hypot(this.aim.x, this.aim.y) > 0; }
  private power = false;
  private dash = false;
  begin(action: TouchAction, pointer: number): boolean {
    if (this.owners.has(action) || [...this.owners.values()].includes(pointer)) return false;
    this.owners.set(action, pointer);
    if (action === 'aim') this.fireUntil = 0;
    if (action === 'power') this.power = true;
    if (action === 'dash') this.dash = true;
    return true;
  }
  action(pointer: number) { return [...this.owners].find(([, owner]) => owner === pointer)?.[0]; }
  // Switching cameras replaces only the aiming surface. Keep movement and skills held.
  clearAim(){
    const pointer=this.owners.get('aim');
    this.owners.delete('aim');
    this.aim={x:0,y:0};this.lastAim={x:0,y:0};
    this.fireUntil=0;this.firePressed=false;
    return pointer;
  }
  update(pointer: number, x: number, y: number, radius: number) {
    const action = this.action(pointer);
    if (action === 'move' || action === 'aim') {
      const vector = stickVector(x, y, radius);
      if (action === 'aim' && Math.hypot(vector.x, vector.y) > 0) {
        if (!this.aiming) this.firePressed = true;
        this.lastAim = vector;
      }
      this[action] = vector;
    }
  }
  end(pointer: number, cancelled = false, now = performance.now()) {
    const action = this.action(pointer);
    if (!action) return;
    this.owners.delete(action);
    if (action === 'aim') {
      // Only carry an already sampled hold. A flick between frames stays a single press.
      this.fireUntil = !cancelled && this.aiming && !this.firePressed ? now + FIRE_GRACE_MS : 0;
      if (cancelled) this.firePressed = false;
    }
    if (cancelled && action === 'power') this.power = false;
    if (cancelled && action === 'dash') this.dash = false;
    if (action === 'move' || action === 'aim') this[action] = { x: 0, y: 0 };
  }
  consume() { const result = { power: this.power, dash: this.dash, firePressed: this.firePressed }; this.power = this.dash = this.firePressed = false; return result; }
  clear() { this.fireUntil = 0; this.lastAim = { x: 0, y: 0 }; this.firePressed = false; this.owners.clear(); this.move = { x: 0, y: 0 }; this.aim = { x: 0, y: 0 }; this.power = this.dash = false; }
}
