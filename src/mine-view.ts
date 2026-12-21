import { clamp01 } from './melee-shape';
import { GRID, pulseLength, pulseLeft, anchors, drops, lift, MINE, partition, pinnedLoad, powered, relays, seam, seamMask, unlocked } from './mine-shape';
import type { Operation } from './operation';
import type { Point, Simulation } from './simulation';
import { StreetMeshes } from './street-models';

const iron=0x334657,ink=0x16222e,silver=0xb6c5c6,ore=0xb77443,amber=0xffbd2d;
const hot=0xff4122,mint=0x52ffca,white=0xfff3c8;
const tau=Math.PI*2;
export class MineView extends StreetMeshes {
  private rail(a:Point,b:Point,y:number,size:number,color:number,bright=false){
    const dx=b.x-a.x,dz=b.z-a.z;
    this.put(bright?'lit':'box',color,(a.x+b.x)/2,y,(a.z+b.z)/2,size,size,Math.hypot(dx,dz),Math.atan2(dx,dz));
  }
  private marker(p:Point,c:number,r:number){
    this.put('ring',ink,p.x,.102,p.z,r+.12,1,r+.12);
    this.put('ring',c,p.x,.11,p.z,r,1,r);
  }
  private switch(p:Point,c:number,live:boolean){
    const {x,z}=p;
    this.put('pad',ink,x,.16,z,.74,.28,.74);
    this.put('box',iron,x,.58,z,.96,.98,.98,.78);
    this.put('box',ink,x,1.12,z,1.19,.16,1.19,.78);
    if(!live)return;
    this.marker(p,c,.98);
    this.put('lit',c,x,1.25,z,.81,.126,.81,.78);
    this.put('lit',ink,x,1.33,z,.44,.05,.44,.78);
    this.put('lit',white,x,1.39,z,.23,.08,.23,.78);
    for(const side of [-1,1]){
      this.put('lit',c,x+side*.17,2.18,z,.47,.125,.125,0,0,.65*side);
      this.put('lit',c,x+side*.17,2.55,z,.47,.125,.125,0,0,.65*side);
    }
  }
  private lane(s:Simulation,i:number,left:number,still:boolean){
    const q=partition(i),flash=left<=0,progress=clamp01(1-left/GRID.charge);
    const c=flash?white:left<36?hot:amber;
    const width=q.w/12;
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
      if(j!==5&&j!==6)continue;
      for(let k=0;k<4;k++){
        const head=q.z+side*d*((k+(still ? 0.55 : progress*2)%1)/4);
        this.rail({x:q.x,z:head},{x:q.x+(j-5.5)*1.33,z:head-side*.56},.136,.105,c,true);
      }
    }
  }
  private line(op:Operation,i:number,clock:number){
    const p=relays[i],q=partition(i),start=op.mine!.lines[i],on=powered(op,i);
    const c=on?0xff8525:start>0?amber:start<0?mint:iron;
    const left={x:q.x-q.w/2,z:q.z},right={x:q.x+q.w/2,z:q.z};
    const foot=i?right:left;
    this.rail(p,foot,.08,.33,ink);this.rail(p,foot,.184,.148,c,true);
    this.switch(p,c,start>0);
    for(const a of [left,right]){
      this.put('pad',ink,a.x,.19,a.z,.45,.34,.45);
      this.put('box',iron,a.x,1.04,a.z,.48,2,.48);
      for(let j=0;j<4;j++)this.put('lit',c,a.x,.52+j*.49,a.z,.58,.11,.58);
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
    if(intact)this.put('box',ink,q.x,1.52,q.z,len,.15,.85,yaw);
  }
  private load(op:Operation,i:number,armed:boolean,clock:number){
    const pin=anchors[i],p=drops[i],due=op.mine!.loads[i],fall=due>0,spent=due<0;
    const target=armed&&pinnedLoad(op)===i;
    const color=spent?mint:fall?hot:target?mint:armed?amber:silver;
    const u=fall?clamp01(1-(due-op.tick)/MINE.fall):0;
    this.switch(pin,color,armed&&!spent&&!fall);
    const base={x:i?8:0,z:i?5:-6.52};
    this.rail(pin,base,.084,.32,ink);
    this.rail(pin,base,.183,target ? 0.23 : 0.148,color,true);
    if(target){
      const pulse=(clock%36)/36;
      this.marker(pin,mint,1.1+.7*(1-pulse));
      this.rail(base,p,4.47,.11,mint,true);
      for(let j=0;j<4;j++){
        const a=j*Math.PI/2,r=1.6-pulse*.35;
        this.put('lit',white,pin.x+r*Math.sin(a),.16,pin.z+r*Math.cos(a),.18,.06,.48,a);
      }
    }
    for(const side of [-1,1]){
      const a={x:base.x+(i?0:side*.91),z:base.z+(i?side*.91:0)};
      this.put('box',iron,a.x,2,a.z,.29,4,.29);
      for(let j=0;j<3;j++)this.put('lit',color,a.x,3.2+j*.27,a.z,.37,.1,.37);
    }
    this.rail(base,p,4.24,.23,iron);
    this.rail(base,p,4.39,.064,color,true);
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
      this.put('dome',hot,p.x,.12,p.z,MINE.shadow,.25,MINE.shadow);
    }
    // The trolley travels out along its beam, then the latch releases the load.
    const slide=clamp01(u*2),v=clamp01((u-.5)*2);
    const x=base.x+(p.x-base.x)*(.33+.67*slide),z=base.z+(p.z-base.z)*(.33+.67*slide);
    const y=3.56-3.28*v*v;
    this.put('box',iron,x,4.32,z,1.25,.31,1.19);
    this.put('lit',color,x,4.51,z,.75,.09,.58);
    for(const sign of [-1,1]){
      this.put('box',iron,x+sign*1.13,3.7,z,.135,1.44,.14);
      this.put('box',iron,x,3.04+v*.45,z+sign*(.82+v*.45),2.57,.32,.16,0,v*sign);
      for(let j=0;j<5;j++)this.put('lit',j%2?ink:amber,x+(j-2)*.48,3.03+v*.45,z+sign*(.94+v*.45),.42,.23,.09,0,v*sign,.17);
    }
    for(let j=0;j<12;j++){
      const a=tau*j/12,dx=Math.sin(a),dz=Math.cos(a);
      this.put('lit',color,p.x+dx*2.72,.14,p.z+dz*2.72,fall ? 0.36 : 0.19,.05,.53,a);
      const r=.64+v*1.86;
      this.put('stone',j%3?0x865544:ore,x+dx*r,y+.19*Math.sin(7*j),z+dz*r*.8,.56,.59,.47,a,.4*j,j+.82*v);
      if(fall)this.put('lit',amber,p.x+dx*1.82,(j*.31+clock*.077)%3.6,p.z+dz*1.82,.082,.3,.077);
    }
  }
  update(s:Simulation,still:boolean){
    const op=s.expedition!.operation!,clock=still?0:op.tick;
    this.begin();this.root.visible=true;
    if(s.wave>=53&&s.wave<=55){
      this.line(op,0,clock);
      if(s.wave===55){
        this.line(op,1,clock);
        for(const i of [0,1]){
          const left=pulseLeft(op,i);
          if(left!==undefined&&left> -GRID.flash)this.lane(s,i,left,still);
        }
      }
    }
    for(const i of [0,1]){
      if(seamMask(s.wave)&(1<<i))this.rock(op,i);
      if(s.wave>=57&&s.wave!==58)this.load(op,i,unlocked(s.wave,op)&&(i===0||s.wave===60),clock);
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
