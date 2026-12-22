import type { BattleCamera } from './camera';
import { CONFIG } from './config';
import { radiusOf } from './boss-size';
import { mineHeight } from './district-height';
import { clamp01, offset, BREAKER, FAULT } from './melee-shape';
import { coreOpen, isStroke, viseSpec } from './vise-shape';
import { GRID, pulseLength, pulseLeft, anchors, drops, inLane, lift, MINE, partition, pinnedLoad, powered, relays, seam, seamMask, tunnelSites, under, unlocked } from './mine-shape';
import type { Operation } from './operation';
import type { Point, Simulation } from './simulation';
import { StreetMeshes } from './street-models';

const iron=0x334657,ink=0x16222e,silver=0xb6c5c6,ore=0xb77443,amber=0xffbd2d;
const hot=0xff4122,mint=0x52ffca,white=0xfff3c8;
const tau=Math.PI*2;
export class MineView extends StreetMeshes {
  // Suspended hoppers and their steelwork can pass directly across the
  // chase lens. Fade the foreground like the permanent rock pillars.
  constructor(){super({},true);}
  private eye?:Point;
  private driver!:Point;
  private overhead?:BattleCamera;
  private overTank(x:number,y:number,z:number){
    if(!this.overhead)return false;
    // Compare the tray and the turret in the actual orthographic basis.
    const m=this.overhead.matrixWorldInverse.elements;
    const dx=x-this.driver.x,dz=z-this.driver.z;
    const dy=y-.75-mineHeight(this.driver.x,this.driver.z);
    return Math.hypot(m[0]*dx+m[4]*dy+m[8]*dz,m[1]*dx+m[5]*dy+m[9]*dz)<2.27;
  }
  private inFront(p:Point){
    if(!this.eye)return false;
    const dx=this.eye.x-this.driver.x,dz=this.eye.z-this.driver.z;
    const t=((p.x-this.driver.x)*dx+(p.z-this.driver.z)*dz)/Math.max(.01,dx*dx+dz*dz);
    return t>=0&&t<=1&&Math.hypot(p.x-this.driver.x-dx*t,p.z-this.driver.z-dz*t)<1.16;
  }
  // Follow the actual cable from the marked switch to its consumer.
  // The fixed ferrules remain when motion is disabled.
  private cable(p:Point,q:Point,c:number,live:boolean,clock:number){
    this.rail(p,q,.086,.33,ink);
    this.rail(p,q,.183,.14,c,true);
    if(!live)return;
    const a=Math.atan2(q.x-p.x,q.z-p.z);
    for(let j=0;j<2;j++){
      const u=(clock/54+j*.5)%1;
      this.put('lit',white,p.x+(q.x-p.x)*u,.21,p.z+(q.z-p.z)*u,.21,.11,.32,a);
    }
  }
  private rail(a:Point,b:Point,y:number,size:number,color:number,bright=false){
    const dx=b.x-a.x,dz=b.z-a.z;
    this.put(bright?'lit':'box',color,(a.x+b.x)/2,y,(a.z+b.z)/2,size,size,Math.hypot(dx,dz),Math.atan2(dx,dz));
  }
  private marker(p:Point,c:number,r:number){
    this.put('ring',ink,p.x,.102,p.z,r+.12,1,r+.12);
    this.put('ring',c,p.x,.11,p.z,r,1,r);
  }
  private switch(p:Point,c:number,live:boolean,latch=false){
    const {x,z}=p;
    this.put('pad',ink,x,.16,z,.74,.28,.74);
    if(this.inFront(p))return;
    this.put('box',iron,x,.58,z,.96,.98,.98,.78);
    this.put('box',ink,x,1.12,z,1.19,.16,1.19,.78);
    this.put('pad',live?c:iron,x,.72,z,.69,.17,.69);
    if(!live)return;
    this.marker(p,c,.98);
    this.put('lit',c,x,1.25,z,.81,.126,.81,.78);
    this.put('lit',ink,x,1.33,z,.44,.05,.44,.78);
    this.put('lit',white,x,1.39,z,.23,.08,.23,.78);
    if(!this.eye){
      for(const d of [-1,1])for(const y of [2.18,2.55])this.put('lit',c,x+d*.17,y,z,.47,.125,.125,0,0,.65*d);
      return;
    }
    const yaw=Math.atan2(this.eye.x-x,this.eye.z-z);
    const glyph=(dx:number,dy:number,w:number,h:number,roll:number)=>{
      const q=offset(offset(p,yaw,.105),yaw+Math.PI/2,dx);
      this.put('lit',c,q.x,2.27+dy,q.z,w,h,.085,yaw,0,roll);
    };
    this.put('box',ink,x,2.27,z,1.08,1.08,.17,yaw,0,.785);
    if(latch){
      for(const d of [-1,1])for(const k of [-1,1])glyph(d*.24,k*.24,.77,.13,-k*d*.785);
      glyph(0,0,.23,.23,.785);
    }else{
      for(const d of [-1,1])glyph(-d*.035,d*.225,.18,.62,-.61);
      glyph(0,0,.49,.14,0);
    }
  }
  private lane(s:Simulation,i:number,left:number,still:boolean){
    const q=partition(i),flash=left<=0,progress=clamp01(1-left/GRID.charge);
    const c=flash?white:left<36?hot:amber;
    const width=q.w/12;
    const local=!flash&&inLane(s,this.driver,q);
    for(const side of [-1,1])for(let j=0;j<12;j++){
      const x=q.x+width*(j-5.5),d=pulseLength(s,q,x,side);
      if(d<=.3)continue;
      const z=q.z+side*d/2;
      this.put('holo',flash?white:0xdf2717,x,.073,z,width,.045,d);
      if(!j||j===11)this.put('lit',c,x,.12,z,.105,.05,d);
      this.put('lit',c,x,.12,q.z+side*d,width,.04,.12);
      if(flash){
        const h=still ? 0.12 : 0.12+.85*(1+left/GRID.flash);
        this.put('lit',j%3===0?hot:white,x,h/2+.09,z,.09,h,d);
        continue;
      }
      if(local||j!==5&&j!==6)continue;
      for(let k=0;k<4;k++){
        const head=q.z+side*d*((k+(still ? 0.55 : progress*2)%1)/4);
        this.rail({x:q.x,z:head},{x:q.x+(j-5.5)*1.33,z:head-side*.56},.136,.105,c,true);
      }
    }
    if(!local)return;
    // Inside the strip show the driver which lateral crossings are open.
    const r=CONFIG.player.radius;
    for(const side of [-1,1]){
      const exit={x:q.x+side*(q.w/2+r+.24),z:this.driver.z};
      if(!s.walkable(exit.x,exit.z,r)||!s.canDrive(this.driver,exit,r))continue;
      if(s.enemies.some(e=>Math.hypot(e.x-exit.x,e.z-exit.z)<radiusOf(e.kind,true,s.wave)+r))continue;
      const other=pulseLeft(s.expedition!.operation!,1-i);
      if(other!==undefined&&other>0&&inLane(s,exit,partition(1-i)))continue;
      for(let j=0;j<2;j++){
        const x=exit.x-side*(.51+j*.48);
        for(const k of [-1,1])this.rail({x,z:exit.z},{x:x-side*.36,z:exit.z+k*.47},.165,.13,white,true);
      }
    }
  }
  private line(op:Operation,i:number,clock:number){
    const p=relays[i],q=partition(i),start=op.mine!.lines[i],on=powered(op,i);
    const c=on?0xff8525:start>0?amber:start<0?mint:iron;
    const left={x:q.x-q.w/2,z:q.z},right={x:q.x+q.w/2,z:q.z};
    const foot=i?right:left;
    this.cable(p,foot,start<0?iron:c,start>0,clock);
    const remaining=pulseLeft(op,i);
    if(start<0&&!this.inFront(p)){
      this.put('box',ink,p.x,1.23,p.z,.76,.15,.57,.27,.31);
      this.put('lit',mint,p.x,1.31,p.z,.55,.08,.11,.27);
    }
    this.switch(p,c,start>0);
    for(const a of [left,right]){
      this.put('pad',ink,a.x,.19,a.z,.45,.34,.45);
      this.put('box',iron,a.x,1.04,a.z,.48,2,.48);
      for(let j=0;j<4;j++){
        const pulse=remaining!==undefined&&remaining>=0;
        const fill=pulse&&j<4*(1-remaining/GRID.charge);
        this.put('lit',fill?white:pulse?hot:c,a.x,.52+j*.49,a.z,.58,.11,.58);
      }
      this.put('box',silver,a.x,2.18,a.z,.64,.23,.64);
    }
    if(start<=0)return;
    const progress=clamp01((op.tick-start)/MINE.warning);
    this.put('box',ink,q.x,.065,q.z,q.w,.09,.5);
    for(let j=0;j<16;j++){
      const x=left.x+q.w*(j+.5)/16;
      this.put('lit',on?white:j/16<progress?hot:amber,x,.13,q.z,q.w/23,.04,.38);
      if(on)this.put('holo',c,x,1,q.z,q.w/29,1.92,.14,0,0,.18);
    }
    if(!on){
      this.put('holo',amber,q.x,.55,q.z,q.w,.99,.05);
      return;
    }
    this.put('holo',0xad351a,q.x,1,q.z,q.w,1.94,.25);
    for(let j=0;j<10;j++){
      const dx=q.w/10,dy=(j%2?1:-1)*(.58+Math.sin(clock*.18+j*.17)*.22);
      this.put('lit',white,left.x+dx*(j+.5),1.12,q.z+.187,Math.hypot(dx,dy),.099,.08,0,0,Math.atan2(dy,dx));
    }
    for(let j=0;j<5;j++){
      const y=.25+((j*.38+clock*.018)%1.91);
      this.put('lit',j===4?white:c,q.x,y,q.z,q.w,.049,.12);
    }
  }
  private rock(op:Operation,i:number){
    const q=seam(i),upright=q.d>q.w,intact=!!(op.mine!.rock&(1<<i));
    const len=Math.max(q.d,q.w),yaw=upright?Math.PI/2:0;
    for(let k=0;k<9;k++){
      const d=len*(k-4)/9,x=q.x+(upright?0:d),z=q.z+(upright?d:0);
      const h=intact?1.15+.25*Math.sin(k*3.7):.1;
      this.put('stone',k%2?ore:0x825036,x,h*.57,z,len*.089,h*.8,.63,yaw,0,.21*k);
      if(intact)this.put('lit',k%2?ink:amber,x,1.66,z,len/10,.135,.82,yaw+.31);
    }
    if(!intact)return;
    // Wrap the stripes around both faces, visible at turret height.
    this.put('box',ink,q.x,1.44,q.z,len,.35,.9,yaw);
    for(const d of [-1,1]){
      for(let j=0;j<8;j++){
        const pos=(j-3.5)*len/8;
        this.put('lit',amber,q.x+(upright?d*.46:pos),1.44,q.z+(upright?pos:d*.46),
          len/15,.32,.06,yaw,0,.45);
      }
      for(const k of [-1,1])this.put('box',ink,q.x+(upright?d*.54:k*len*.38),.82,
        q.z+(upright?k*len*.38:d*.54),.13,1.34,.12,yaw);
    }
  }
  private load(op:Operation,i:number,armed:boolean,clock:number,lesson:boolean){
    const pin=anchors[i],p=drops[i],due=op.mine!.loads[i],fall=due>0,spent=due<0;
    const live=armed&&!spent&&!fall&&!op.issued&&!op.settled;
    const target=live&&pinnedLoad(op)===i;
    const color=spent?iron:fall?(lesson?amber:hot):target?mint:live?amber:silver;
    const u=fall?clamp01(1-(due-op.tick)/MINE.fall):0;
    this.switch(pin,color,live,true);
    const base={x:i?8:0,z:i?5:-6.52};
    const behind=this.overTank(base.x,4.2,base.z)||this.overTank((base.x+p.x)/2,4.2,(base.z+p.z)/2);
    this.cable(pin,base,color,live,clock);
    // The far cable can be hidden behind the centre pillar. Repeat the
    // signal along the overhead guide all the way to the matching load.
    if(live){
      const u=(clock%54)/54;
      if(!behind)this.put('lit',white,base.x+(p.x-base.x)*u,4.39,base.z+(p.z-base.z)*u,.36,.21,.36);
      this.put('lit',color,pin.x,1.54,pin.z,.16,.28,.16);
    }
    if(target){
      const pulse=(clock%36)/36;
      this.marker(pin,mint,1.1+.7*(1-pulse));
      if(!behind)this.rail(base,p,4.47,.11,mint,true);
      for(let j=0;j<4;j++){
        const a=j*Math.PI/2,r=1.6-pulse*.35;
        this.put('lit',white,pin.x+r*Math.sin(a),.16,pin.z+r*Math.cos(a),.18,.06,.48,a);
      }
    }
    for(const side of [-1,1]){
      const a={x:base.x+(i?0:side*.91),z:base.z+(i?side*.91:0)};
      if(this.overTank(a.x,2.7,a.z)){
        this.put('holo',iron,a.x,2.1,a.z,.19,4.2,.19);
        continue;
      }
      this.put('box',iron,a.x,2.1,a.z,.29,4.2,.29);
      this.put('box',ink,a.x,.71,a.z,.43,1.4,.43);
      this.put('box',ore,a.x,2.19,a.z,.32,1.38,.32);
      for(let j=0;j<3;j++)this.put('lit',color,a.x,3.2+j*.27,a.z,.37,.1,.37);
    }
    if(!behind){
      this.put('box',iron,base.x,4.1,base.z,i ? 0.33 : 2.2,.29,i?2.2:.33);
      this.rail(base,p,4.24,.23,iron);
      this.rail(base,p,4.07,.094,ore);
      this.rail(base,p,4.39,.064,color,true);
    }else{
      const dx=p.x-base.x,dz=p.z-base.z;
      this.put('holo',color,base.x+dx/2,4.24,base.z+dz/2,.08,.08,Math.hypot(dx,dz),Math.atan2(dx,dz));
    }
    if(spent){
      const v=clamp01((op.tick+due)/27);
      for(let j=0;j<22;j++){
        const r=(j%3===0?1.48:2.78)*(.5+v*.5);
        this.put('stone',j%2?ore:iron,p.x+Math.sin(j*4)*r,.12+v*(1-v)*3,p.z+Math.cos(j*4)*r,.43,.22,.36,j+v);
      }
      if(v<1)this.marker(p,white,1.2+v*2.4);
      return;
    }
    this.marker(p,color,MINE.shadow);
    if(target)this.marker(p,mint,MINE.shadow+.24);
    if(fall){
      this.marker(p,white,MINE.shadow*(1-u));
      this.put('dome',color,p.x,.12,p.z,MINE.shadow,.25,MINE.shadow);
      // The shrinking ring counts down inside the fixed impact edge.
      for(let j=0;j<12;j++){
        const a=tau*j/12,q=offset(p,a,MINE.shadow);
        this.put('lit',j<u*12?white:color,q.x,.29,q.z,.54,.25,.115,a);
      }
    }
    // The trolley travels out along its beam, then the latch releases the load.
    const slide=clamp01(u*2),v=clamp01((u-.5)*2);
    const x=base.x+(p.x-base.x)*(.33+.67*slide),z=base.z+(p.z-base.z)*(.33+.67*slide);
    const y=3.56-3.28*v*v;
    const cutaway=this.overTank(x,3.61,z);
    if(cutaway){
      for(const d of [-1,1])this.put('holo',color,x+d*1.14,3.61,z,.13,.38,1.78);
    }else{
      // A shallow tray keeps both side plates physically attached to the
      // trolley as its jaws open, even from the end of the beam.
      this.put('box',iron,x,4.25,z,2.42,.27,1.32);
      for(const d of [-1,1]){
        this.put('box',ink,x+d*1.14,3.27+v*.4,z,.13,.32,1.77+v*.9);
        this.put('lit',color,x+d*1.22,3.27+v*.4,z,.05,.14,1.66+v*.9);
        this.put('box',iron,x+d*1.13,3.72,z,.19,1.11,.18);
      }
      this.put('lit',color,x,4.51,z,.75,.09,.58);
      for(const sign of [-1,1]){
        this.put('box',iron,x,3.04+v*.45,z+sign*(.82+v*.45),2.57,.32,.16,0,v*sign);
        for(let j=0;j<5;j++)this.put('lit',j%2?ink:amber,x+(j-2)*.48,3.03+v*.45,z+sign*(.94+v*.45),.42,.23,.09,0,v*sign,.17);
      }
    }
    for(let j=0;j<12;j++){
      const a=tau*j/12,dx=Math.sin(a),dz=Math.cos(a);
      this.put('lit',color,p.x+dx*2.72,.14,p.z+dz*2.72,fall ? 0.36 : 0.19,.05,.53,a);
      const r=.64+v*1.86;
      if(!cutaway||v>.51)this.put('stone',j%3?0x865544:ore,x+dx*r,y+.19*Math.sin(7*j),z+dz*r*.8,.56,.59,.47,a,.4*j,j+.82*v);
      if(fall)this.put('lit',amber,p.x+dx*1.82,(j*.31+clock*.077)%3.6,p.z+dz*1.82,.082,.3,.077);
    }
  }
  private fault(s:Simulation,op:Operation){
    const m=op.melee;
    if(m?.kind!=='drill'||m.bore.mode!=='fault'||op.tick<m.lock||op.tick>=m.end)return;
    // A whole tank fits midway between the two damage boundaries.
    // Never mark a spot covered by a falling load, rock or the edge.
    const gap=(BREAKER.blast+FAULT.inner)/2,r=CONFIG.player.radius;
    for(let j=0;j<32;j++){
      const a=j*tau/32,p=offset(m.origin,a,gap);
      if(!s.walkable(p.x,p.z,r)||op.mine!.loads.some((due,i)=>due>0&&under(p,i,r)))continue;
      this.put('box',ink,p.x,.115,p.z,.74,.035,.34,a);
      this.put('lit',mint,p.x,.151,p.z,.56,.038,.15,a);
    }
  }
  private tunnels(s:Simulation,clock:number){
    for(const d of [-1,1]){
      if(!s.portals.some(p=>tunnelSites.some(q=>Math.hypot(p.x-d*q.x,p.z-q.z)<.03)))continue;
      for(const k of [-1,1])this.put('lit',hot,d*22.4,2.54,tunnelSites[0].z+k*2.42,.24,1.74,.27);
      for(let i=0;i<8;i++){
        const x=d*(21-i*1.02);
        for(const k of [-1,1])this.put('lit',i===Math.floor(clock/5)%8?white:amber,x,.11,tunnelSites[0].z+k*1.14,.61,.05,.13);
      }
    }
  }
  update(s:Simulation,still:boolean,camera?:BattleCamera){
    this.eye=camera&&'fov' in camera?camera.position:undefined;
    this.overhead=this.eye?undefined:camera;
    this.driver=s.focus??s.player;
    const op=s.expedition!.operation!,clock=still?0:op.tick;
    this.begin(mineHeight);this.root.visible=true;
    if(s.wave===52||s.wave===53||s.wave===58)this.tunnels(s,clock);
    if(s.wave===60)this.fault(s,op);
    if(s.wave>=53&&s.wave<=55){
      this.line(op,0,clock);
      if(s.wave===55){
        this.line(op,1,clock);
        const g=op.ranged;
        if(isStroke(g)&&coreOpen(g,op.tick)&&op.tick<g.recover){
          const left=(g.recover-op.tick)/(g.recover-g.end);
          const boss=s.enemies.find(e=>e.id===g.source);
          if(boss)for(let j=0;j<20*left;j++){
            const a=j*tau/20,p=offset(boss,a,viseSpec(3).front+.45);
            this.put('lit',mint,p.x,.21,p.z,.86,.1,.26,a);
          }
        }
        for(const i of [0,1]){
          const left=pulseLeft(op,i);
          if(left!==undefined&&left> -GRID.flash)this.lane(s,i,left,still);
        }
      }
    }
    for(const i of [0,1]){
      if(seamMask(s.wave)&(1<<i))this.rock(op,i);
      if(s.wave>=57&&s.wave!==58)this.load(op,i,unlocked(s.wave,op)&&(i===0||s.wave===60),clock,s.wave===59);
    }
    if(s.wave===52||s.wave===58){
      if(s.capture)this.marker(s.capture,mint,2.89);
      if(s.wave===58){
        for(const sign of [-1,1]){
          const x=lift.x+sign*1.23;
          this.put('box',iron,x,.06,lift.z,.16,.09,5.2);
          for(let j=-2;j<=2;j++)this.put('lit',amber,x,.124,lift.z+j,.21,.05,.43);
        }
      }
    }
    this.end();
  }
}
