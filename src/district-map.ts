import { breachMask } from './quarter-alert';
import { consoles, cloudsAt } from './pole-shape';
import { ringLights, lightOn, lightCooldown } from './polar-shape';
import { DISTRICTS, type Field, PAD_RADIUS } from './arenas';
import { ENEMY_META } from './config';
import { darkness,isHidden } from './eclipse';
import type { Simulation,Point } from './simulation';

const turn=2*Math.PI;
const horizontal=(x:number,z:number)=>.761*x-.649*z;
const vertical=(x:number,z:number)=>.451*x+.529*z;

/** Match the direction and foreshortening of the isometric game camera.
 * The floor is cached, while markers refresh at ten frames per second. */
export class DistrictMap {
  readonly canvas=document.createElement('canvas');
  private base=document.createElement('canvas');
  private last=-1;
  private field?:Field;
  private streets=-1;
  private scale=1;
  constructor(){
    this.canvas.id='district-map';this.canvas.hidden=true;
    this.canvas.setAttribute('role','img');
    this.canvas.setAttribute('aria-label','Мини-карта отряда и угроз');
    this.base.width=this.canvas.width=336;
    this.base.height=this.canvas.height=236;
  }
  update(sim:Simulation){
    const run=sim.expedition;
    const field=sim.districtField;
    if(!run||!field||field.percent<130||sim.phase!=='playing'||sim.breakTime>0||sim.opening){
      this.canvas.hidden=true;return;
    }
    const op=run.operation;
    if(!this.canvas.hidden&&this.field===field&&sim.elapsed>=this.last&&sim.elapsed-this.last<.1)return;
    this.last=sim.elapsed;this.canvas.hidden=false;
    const streets=run.arena===1?(sim.wave===9?16:breachMask(sim.obstacles)):0;
    if(this.field!==field||this.streets!==streets){
      this.streets=streets;
      this.field=field;
      const c=this.base.getContext('2d')!;
      c.resetTransform();c.clearRect(0,0,this.base.width,this.base.height);
      const k=this.scale=Math.min(151/Math.max(...field.outline.map(([x,z])=>horizontal(x,z))),
        102/Math.max(...field.outline.map(([x,z])=>vertical(x,z))));
      c.setTransform(.761*k,.451*k,-.649*k,.529*k,168,118);
      c.beginPath();for(const [x,z] of field.outline)c.lineTo(x,z);c.closePath();
      for(const b of field.water)c.rect(b.x-b.w/2,b.z-b.d/2,b.w,b.d);
      c.fillStyle='#244359';c.fill('evenodd');c.lineWidth=.36;c.strokeStyle='#87b1c9';c.stroke();
      const pad=DISTRICTS[run.arena];
      c.strokeStyle='#ffdc87';c.lineWidth=.48;
      for(const sign of [-1,1]){
        c.beginPath();c.arc(sign*pad.x,sign*pad.z,PAD_RADIUS,0,turn);c.stroke();
      }
      c.fillStyle='#68869a';
      for(const o of sim.obstacles)if(o.kind==='cover')c.fillRect(o.x-o.w/2,o.z-o.d/2,o.w,o.d);
    }
    const c=this.canvas.getContext('2d')!;
    c.clearRect(0,0,this.canvas.width,this.canvas.height);c.drawImage(this.base,0,0);
    const dot=(p:Point,r:number,color:string,shape:'ally'|'boss'|'open'|'enemy'='enemy')=>{
      const x=168+this.scale*horizontal(p.x,p.z),y=118+this.scale*vertical(p.x,p.z);
      c.beginPath();
      if(shape==='boss'){
        c.moveTo(x,y-r);c.lineTo(x+r,y);c.lineTo(x,y+r);c.lineTo(x-r,y);c.closePath();
      }else c.arc(x,y,r,0,turn);
      if(shape!=='open'){c.fillStyle=color;c.fill();}
      c.lineWidth=shape==='open'?3:2;c.strokeStyle=shape==='open'?color:'#0d1b25';c.stroke();
    };
    if(sim.capture&&sim.capture.status!=='complete')dot(sim.capture,14,'#acfa86','open');
    if(op?.pole&&!op.issued){
      const b=op.pole;
      for(const cell of cloudsAt(op.tick,b.crew)){
        if(cell.thin)continue;
        c.save();c.setTransform(.761*this.scale,.451*this.scale,-.649*this.scale,.529*this.scale,168,118);
        c.beginPath();c.ellipse(cell.x,cell.z,cell.rx,cell.rz,0,0,turn);
        c.fillStyle='rgba(198,229,252,.22)';c.fill();c.restore();
      }
      consoles.forEach((p,i)=>dot(p,8,b.disabled[i]>op.tick||!i&&op.phase===3?'#eb6343':
        b.energy>op.tick?'#7196a4':['#ffb830','#ef88ff','#39c9ff'][i],'open'));
      if(b.spotted&&b.spotted.at!==op.tick)dot(b.spotted,12,'#8cc2ff','open');
      if(b.ping)dot(b.ping,14,b.ping.kind==='cover'?'#5fffba':'#ff7122','open');
      for(const q of b.guided)dot(q,5,q.mode==='chase'?'#ff4328':q.mode==='lead'?'#48aeff':'#ffdd34');
    }
    if(op?.polar?.guns&&!op.issued){
      ringLights.forEach((p,i)=>dot(p,6,lightOn(op,i)?'#48ffda':lightCooldown(op)?'#7196a4':'#ffcb57','open'));
    }
    if((!run.eclipse||!darkness(run.eclipse))&&(!op?.polar?.track||op.polar.until.some(n=>n>op.tick))){
      for(const p of sim.portals)dot(p,7,'#ffb672','open');
      for(const e of sim.enemies){
        if(e.hp<=0||isHidden(e)||e.kind==='hail'&&op?.pole&&op.pole.spotted?.at!==op.tick)continue;
        if(ENEMY_META[e.kind].tier!=='regular')dot(e,11,'#ffb342','boss');
        else dot(e,6,'#ff6e6b');
      }
    }
    const focus=sim.focus??sim.player;
    for(const a of sim.allies??[])if(a.hp>0&&!a.netInactive&&a!==focus)dot(a,8,'#5ce8e7','ally');
    dot(focus,10,'#fff','ally');dot(focus,14,'#61fff4','open');
  }
}
