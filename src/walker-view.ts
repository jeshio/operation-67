import type { Simulation, Point } from './simulation';
import type { Siege } from './siege-shape';
import { stroke } from './launch-sequence';
import { StreetMeshes } from './street-models';
import { at, beamClock, centerAt, chassisHeight, cylinder, footPose, lane, loaded, mix, pulseRadius,
  safeGap, salvoTick, shotPose, WALK, waveRadius, type Walker } from './walker-shape';

const cyan=0x34ffce,hot=0xff411b,gold=0xffc522,white=0xfff6c2,ink=0x131c2e;
const tau=2*Math.PI;
type Mark=(color:number,p:Point,angle:number,width:number,length:number)=>void;

// Ground marks are independent of the moving deck. Keep just the timing
// and boundary strokes visible through the far side of the tower.
export class WalkerView extends StreetMeshes {
  constructor(private mark:Mark){super();}
  private ring(p:Point,r:number,c:number,width:number,n=36){
    for(let i=0;i<n;i++){
      const a=tau*i/n;
      this.mark(c,at(p,a,r),a,r*tau/n*.85,width);
    }
  }
  private dust(p:Point,f:number,still:boolean){
    if(still||f<=0||f>=1)return;
    for(let i=0;i<23;i++){
      const a=i*2.4,r=(.45+(i%4)*.28)*Math.sin(f*Math.PI),q=at(p,a,1.36+(2+i%5)*Math.sqrt(f));
      this.put('stone',i%2?0xb99877:0x907a69,q.x,r*.5+f*.66,q.z,r,.74*r,r,a);
      if(i%2)this.put('box',ink,q.x,Math.sin(f*Math.PI)*3,q.z,.38*(1-f),.4,.7*(1-f),a,f*8);
    }
  }
  private foot(v:Siege,w:Walker,t:number,still:boolean){
    const p=w.stamp,age=t-w.since,k=age/WALK.stomp;
    if(loaded(w,t)){
      const r=WALK.radius,c=k>.7?hot:gold,q=cylinder(w);
      this.put('pad',0x3b2928,p.x,.07,p.z,r,.078,r);
      this.ring(p,r,hot,.26,32);
      this.ring(p,WALK.reach,0xff7436,.11,40);
      this.ring(p,r+(1-k)*2.1,c,.16,24);
      for(const d of [-1,1])this.mark(hot,p,d*.785,.24,3.84);
      const tint=t-v.driveHit<6?white:0xffe12a;
      this.put('pad',ink,q.x,2.36,q.z,1.06,4.7,1.06);
      this.put('pad',0xb1d3de,q.x,3.66,q.z,.71,3.51,.71);
      for(let j=0;j<5;j++){
        this.put('ring',tint,q.x,.61+.6*j,q.z,1.25,1,1.25);
        this.put('pad',tint,q.x,.64+.6*j,q.z,1.18,.31,1.18);
      }
      this.ring(q,WALK.ram,ink,.63,18);
      const n=Math.ceil(18*(1-w.stress));
      for(let i=0;i<n;i++){
        const a=tau*i/18;
        this.mark(tint,at(q,a,WALK.ram),a,.4,.34);
      }
      for(const sign of [-1,1]){
        const a=w.angle+.66*sign;
        this.mark(tint,at(q,a,.64),a+sign*.44,.39,1.53);
      }
    }else{
      const dt=age-WALK.stomp;
      this.dust(p,dt/52,still);
      if(dt<=WALK.shock){
        const r=waveRadius(age);
        this.ring(p,r,hot,.42,52);
        this.put('ring',white,p.x,.26,p.z,r,1,r);
        this.put('dome',gold,p.x,.08,p.z,r,1.36,r);
      }
    }
  }
  private beams(s:Simulation,w:Walker,t:number,h:number){
    const b=beamClock(w,t),count=b.low?4:8;
    if(b.age>=b.end)return;
    const c=b.low?0xff841a:0xff3885;
    const height=b.low?1.32:7.5+h;
    for(let i=0;i<count;i++){
      const a=b.yaw+tau*i/count;
      const ray=lane(w.origin,a,b.low?s.obstacles:undefined);
      const p=at(w.origin,a,b.low?9.76:6.84),q=ray.end;
      const base=mix(ray.start,q,.5);
      const tip=at(p,a,1.33);
      this.put('box',ink,p.x,height,p.z,1.77,1.41,2.43,a);
      this.put('box',0x7489aa,p.x,height+.62,p.z,1.89,.39,1.92,a);
      this.put('box',0xc6d4da,p.x,height+.82,p.z,1.46,.16,1.49,a);
      this.put('box',ink,p.x,height+.91,p.z,.61,.07,1.24,a);
      for(const side of [-1,1]){
        const fin=at(p,a+Math.PI/2,side*.84);
        this.put('lit',c,fin.x,height,fin.z,.21,.39,2.52,a);
      }
      this.put('lit',b.live?white:c,tip.x,height,tip.z,.74,.74,.25,a,0,Math.PI/4);
      this.mark(c,base,a,b.live?.68:.15,ray.length);
      if(!b.live){
        if(b.low){
          const slide=w.cycle%8<4?1:-1;
          for(let r=2;r<ray.length;r+=4.6){
            const q=at(ray.start,a,r);
            for(const d of [-1,1])this.mark(c,at(q,a,.34*d),a+slide*d*.86,.18,1.07);
          }
          const end=lane(w.origin,a+slide*.88,s.obstacles);
          this.mark(gold,mix(end.start,end.end,.5),a+slide*.88,.082,end.length);
        }
        continue;
      }
      // Route high beams through the rim lens. From there the bright
      // part of the beam lies exactly on the damaging ground segment.
      const lens=ray.start;
      const d=Math.hypot(p.x-lens.x,p.z-lens.z),len=Math.hypot(d,height-.8);
      const tilt=Math.atan2(height-.8,d);
      this.mark(white,base,a,.21,ray.length);
      for(const [kind,tint,r] of [['holo',c,1.21],['lit',c,.53],['lit',white,.26]] as const){
        this.put(kind,tint,(p.x+lens.x)/2,(height+.8)/2,(p.z+lens.z)/2,r,r,len,a,tilt);
        this.put(kind,tint,base.x,.8,base.z,r,r,ray.length,a);
      }
      this.put('dome',c,q.x,.11,q.z,1.72,2.64,1.72);
      this.put('lit',white,q.x,.89,q.z,.62,1.63,.62,a);
    }
  }
  private pulse(w:Walker,t:number,still:boolean){
    const age=t-w.since,r=pulseRadius(w,t),live=age>=WALK.pulse;
    if(age>WALK.pulse+WALK.sweep)return;
    const p=w.origin,out=w.move==='out';
    for(const a of w.gaps){
      const range=lane(p,a).length;
      const middle=at(p,a,10.44+range/2);
      this.put('holo',0x079781,middle.x,.08,middle.z,WALK.gap*2,.08,range,a);
      for(const side of [-1,1])this.mark(cyan,at(middle,a+Math.PI/2,side*WALK.gap),a,.25,range);
      for(let d=1.6+(still?0:(out?1:-1)*(age%25)/17);d<range;d+=4.1){
        const tip=at(p,a,d+10.44);
        for(const side of [-1,1])this.mark(cyan,at(tip,a+Math.PI/2,.4*side),a-side*(out?.82:-.82),.23,1.31);
      }
    }
    const n=144;
    for(let i=0;i<n;i++){
      const a=tau*i/n,q=at(p,a,r);
      if(safeGap(w,q))continue;
      const width=tau*r/n;
      if(live){
        this.mark(hot,q,a,width*1.04,.65);
        this.put('lit',white,q.x,.31,q.z,width*1.04,.21,.29,a);
        this.put('holo',hot,q.x,.61,q.z,width,1.21,.6,a);
      }else if(out)this.mark(gold,q,a,width*.89,.19+.4*age/WALK.pulse);
    }
    // The incoming front starts outside the arena. Show its direction
    // at the edge of each player's lane before it enters the camera.
    if(!live)for(let i=0;i<28;i++){
      const a=tau*i/28;
      const reach=lane(p,a).length;
      const q=at(p,a,11+(out?.28:.77)*reach);
      if(safeGap(w,q))continue;
      for(const side of [-1,1])this.mark(hot,at(q,a+Math.PI/2,.32*side),a-side*(out?.75:-.75),.18,1.04);
    }
  }
  update(s:Simulation,v:Siege,t:number,still:boolean){
    this.begin();
    const w=v.walk!,p=centerAt(w,t),h=chassisHeight(w,t,v.done),age=t-w.since;
    this.root.position.set(-p.x,-h,-p.z);
    if(age>=0){
      for(let i=0;i<4;i++){
        const f=footPose(w,t,i);
        this.put('pad',0x22202a,f.x,.049,f.z,2.06,.072,1.87);
        if(w.move==='rise')this.dust(f,(age-60-i*12)/34,still);
      }
      if(w.move==='fault'){
        this.dust(p,age/51,still);
        this.ring(p,10.81,0xffe437,.61,60);
        for(let i=0;i<28;i++){
          const a=i*tau/28,q=at(p,a,10.32);
          this.put('lit',i%3?hot:gold,q.x,h+1.48,q.z,1.96,1.71,.51,a);
          this.put('box',ink,q.x,h+2.72,q.z,2.09,.53,1.22,a,-.86);
        }
      }
      if(w.move==='stride')this.foot(v,w,t,still);
      if(w.move==='low'||w.move==='high')this.beams(s,w,t,h);
      if(w.move==='out'||w.move==='back')this.pulse(w,t,still);
      if(w.move==='barrage'||w.move==='stride'){
        const left=salvoTick(w)-age;
        if(left<=28&&left>=-32)for(const [i,u] of v.units.entries())if(u.hp){
          for(let index=0;index<(w.move==='stride'?1:3);index++){
            if(left+index*16<0)continue;
            const {tip,angle}=shotPose(w,i,u.aim,index);
            this.mark(hot,at(tip,angle,20),angle,.13,40);
          }
        }
      }
      if(s.expedition!.operation!.phase===3){
        const k=w.move==='shed'?stroke(age,5,53):1;
        for(let i=0;i<24;i++){
          const a=tau*i/24,q=at(p,a,4.46);
          this.put('lit',i%2?hot:gold,q.x,11.4+h,q.z,.22,k*5.2,.25,a);
          if(still||!k)continue;
          const f=(t/74+i*.27)%1,m=at(p,a,3.5+f*2.85),r=.17+.76*f;
          this.put('stone',i%3?0x392e36:0x5c4541,m.x,15+h+8*f,m.z,r,1.31*r,r,i+f);
        }
      }
    }
    this.end();
  }
}
