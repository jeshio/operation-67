import type { Simulation, Point } from './simulation';
import type { Siege } from './siege-shape';
import { stroke } from './launch-sequence';
import { StreetMeshes } from './street-models';
import { launchField, onField } from './arenas';
import type { CitadelRays } from './citadel-rays';
import { ReactorWave } from './reactor-wave';
import { at, beamClock, centerAt, chassisHeight, cylinder, footPose, lane, loaded, mix, pulseRadius,
  arcClock, beamOff, bearing, generators, GRID, overheat, plateAt, transformers, venting,
  pulseLight, safeGap, salvoTick, shotPose, WALK, waveRadius, type Walker } from './walker-shape';

const cyan=0x34ffce,hot=0xff411b,gold=0xffc522,white=0xfff6c2,ink=0x131c2e;
const tau=2*Math.PI;
type Mark=(color:number,p:Point,angle:number,width:number,length:number)=>void;

// Ground marks are independent of the moving deck. Keep just the timing
// and boundary strokes visible through the far side of the tower.
export class WalkerView extends StreetMeshes {
  private wave=new ReactorWave();
  constructor(private mark:Mark,private rays:CitadelRays){
    super({pad:88});
    this.root.add(this.wave.wall);
  }
  dispose(){
    this.wave.wall.geometry.dispose();
    this.wave.wall.material.dispose();
  }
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
  private leak(w:Walker,i:number,t:number,still:boolean){
    const foot=footPose(w,t,i),age=t-w.grid.legs[i];
    const a=(i+.5)*tau/4;
    this.put('pad',0x13131e,foot.x,.088,foot.z,2.4,.027,1.61);
    for(let j=0;j<5;j++){
      const q=at(foot,a+.69*(j-2),1.5+j*.38);
      this.put('pad',0x181527,q.x,.086,q.z,.66-j*.072,.013,.76-j*.09);
      if(still)continue;
      const f=(age/112+j*.2)%1,r=.37+.49*f;
      this.put('stone',j%2?0x36313c:0x242530,foot.x+.82*f,2.48+f*3.55,foot.z+Math.cos(j)*.54,r,1.36*r,r,j+f);
      if(f<.46)this.put('lit',gold,q.x,1+f,q.z,.09,.12,.61,a+1.64*j,-f);
    }
  }
  private floor(w:Walker,center:Point,t:number,still:boolean){
    const violet=0xb487ff;
    const bait=loaded(w,t)?plateAt(w):-1;
    for(const [i,g] of generators.entries()){
      const cut=w.grid.cuts[i],a=bearing(center,g),p=at(center,a,10.24);
      const d=Math.hypot(g.x-p.x,g.z-p.z);
      const m=mix(p,g,.5);
      const color=cut?0x4e4244:bait===i?white:gold;
      if(d>1){
        this.put('box',ink,m.x,.086,m.z,.47,.11,d,a);
        this.put('lit',color,m.x,.16,m.z,.14,.04,d,a);
        if(!cut&&!still){
          const q=mix(g,p,(t%74)/74);
          this.put('lit',white,q.x,.21,q.z,.29,.06,.78,a);
        }
      }
      // The pressure plates are driveable. The four guard rails and
      // diagonal stripes stay visible above the driver's tracks.
      this.put('pad',ink,g.x,.115,g.z,2.31,.16,2.31);
      this.put('pad',cut?0x2d2b35:0x4c4852,g.x,.2,g.z,1.9,.12,1.9);
      this.put('ring',color,g.x,.255,g.z,2.24,1,2.24);
      for(let j=0;j<4;j++){
        const b=j*tau/4,r=at(g,b,1.63);
        this.put('box',0x172339,r.x,.28,r.z,2.18,.34,.48,b);
        for(const side of [-1,0,1]){
          const q=at(r,b+tau/4,.57*side);
          this.put('lit',color,q.x,.466,q.z,.29,.045,.43,b+.43);
        }
      }
      for(const side of [-1,1])this.put('lit',color,g.x,.31,g.z,.46,.05,2.65,side*.79);
      if(!cut){
        if(i===bait)this.ring(g,GRID.plate,white,.19,22);
        continue;
      }
      const clock=arcClock(cut,t);
      if(clock>=-GRID.warning){
        this.ring(g,GRID.arc,hot,.23,28);
        this.put('ring',white,g.x,.4,g.z,GRID.arc*(1+clock/GRID.warning),1,GRID.arc*(1+clock/GRID.warning));
      }
      const dt=t-cut;
      if(dt<28||clock===0||clock<-GRID.period+19){
        this.put('dome',violet,g.x,.14,g.z,GRID.arc,2.22,GRID.arc);
        for(let j=0;j<10;j++){
          const b=j*tau/10,q=at(g,b,1.47);
          this.put('lit',j%2?white:violet,q.x,.65,q.z,.16,.16,3,b,.39);
        }
      }
    }
    for(const [i,g] of transformers.entries()){
      const r=w.grid.coils[i],live=r.until>t,c=r.trip?0x54505b:live?0xfef4ff:violet;
      this.put('pad',ink,g.x,.15,g.z,1.56,.26,1.56);
      this.put('ring',c,g.x,.18,g.z,GRID.coil,1,GRID.coil);
      for(const s of [-1,1]){
        this.put('pad',0x3c495b,g.x+s*1.35,.56,g.z,.34,1.08,.34);
        for(let j=0;j<3;j++)this.put('pad',c,g.x+s*1.35,.39+j*.32,g.z,.41,.12,.41);
      }
      this.put('lit',c,g.x-.15,.32,g.z-.42,.42,.062,1.22,-.61);
      this.put('lit',c,g.x+.15,.32,g.z+.42,.42,.062,1.22,-.61);
      this.put('lit',c,g.x,.32,g.z,1.29,.062,.31);
      if(live){
        this.put('dome',violet,g.x,.3,g.z,1.65,2.03,1.65);
        for(let j=0;j<18*(r.until-t)/GRID.charge;j++){
          const a=j*tau/18;
          this.mark(white,at(g,a,GRID.coil),a,.53,.25);
        }
      }
      if(r.trip&&t-r.trip<37){
        const a=bearing(g,center),d=Math.hypot(g.x-center.x,g.z-center.z)-9;
        for(let j=0;j<12;j++){
          const q=at(g,a,d*(j+.5)/12);
          this.put('lit',j%2?white:violet,q.x,.62+j*.17,q.z,.31,.29,d/10,a,j%2 ? .48 : -.48);
        }
      }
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
  private beams(s:Simulation,w:Walker,t:number,h:number,still:boolean){
    const b=beamClock(w,t),count=b.count;
    if(b.age>=b.end+6||b.cross&&b.age<65)return;
    const c=b.low?0xff841a:0xff3885;
    const height=b.low?1.32:7.5+h,y=b.low?height:2.42;
    const charge=stroke(b.age,b.fire-34,34)*(1-stroke(b.age,b.end,6));
    const rotation=!still&&w.move==='high'&&!b.second?b.shift*stroke(b.age,b.end,5):0;
    for(let i=0;i<count;i++){
      const a=b.yaw+tau*i/count+rotation;
      const p=at(w.origin,a,b.low?9.76:6.84);
      if(beamOff(w,i)){
        this.put('box',0x362b31,p.x,height,p.z,1.5,.89,1.65,a,.45);
        this.put('box',0x170e15,p.x,height+.54,p.z,1.14,.42,.76,a,.45,.37);
        continue;
      }
      const ray=lane(w.origin,a,b.low?s.obstacles:undefined),q=ray.end;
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
      this.rays.flare(tip,height,.66+charge*1.34,c,.12+.88*charge);
      const lens=ray.start;
      if(!b.low){
        this.put('box',ink,lens.x,y-.28,lens.z,1.17,1.23,.91,a);
        this.put('box',0x8590a6,lens.x,y+.36,lens.z,1.29,.33,1.14,a,.66);
        this.put('lit',b.live?white:c,lens.x,y,lens.z,.8,.57,1.08,a);
        this.rays.shaft(tip,height,lens,y,.86,c,.18+.82*charge);
        this.rays.flare(lens,y,1.47,c,.15+.85*charge);
      }
      if(b.age>=b.end)continue;
      this.rays.trace(lens,q,b.live?2.35:.84,c,b.live ? .33 : .27+.34*charge);
      if(!b.live){
        this.mark(c,base,a,.13,ray.length);
        if(b.low){
          const slide=Math.sign(b.sweep);
          for(let r=2;r<ray.length;r+=4.6){
            const q=at(ray.start,a,r);
            for(const d of [-1,1])this.mark(c,at(q,a,.34*d),a+slide*d*.86,.18,1.07);
          }
          const end=lane(w.origin,a+b.sweep,s.obstacles);
          this.mark(gold,mix(end.start,end.end,.5),a+b.sweep,.082,end.length);
        }
        continue;
      }
      // Keep upper rays above cover, projecting the hit line onto the road.
      const width=still?1:1+.07*Math.sin(t*.55+i)+.49*(1-stroke(b.age,b.fire,6));
      this.rays.spill(lens,q,y,c);
      this.rays.shaft(lens,y,q,y,width,c);
      this.rays.flare(q,y,2.23,c);
      if(!still&&b.low&&ray.length<lane(w.origin,a).length-.01)for(let j=0;j<7;j++){
        const f=(t/14+j*.279)%1,dir=a+Math.PI+Math.sin(j*5)*1.24;
        const chip=at(q,dir,f*(1.27+.19*j));
        this.put('lit',j%2?white:c,chip.x,y+f*(3-4*f),chip.z,.084,.084,.64*(1-f),dir,f-.65);
      }
    }
  }
  private bolt(p:Point,y:number,q:Point,h:number,color:number,phase:number){
    let x=p.x,z=p.z,level=y;
    const a=bearing(p,q),jag=Math.min(.47,Math.hypot(q.x-x,q.z-z,h-y)*.12);
    for(let j=1;j<=5;j++){
      const f=j/5,bend=j===5?0:jag*Math.sin(phase+j*2.59);
      const u=p.x+(q.x-p.x)*f+Math.cos(a)*bend;
      const v=p.z+(q.z-p.z)*f-Math.sin(a)*bend;
      const k=y+(h-y)*f+(j===5?0:Math.cos(phase+j*3)*jag*.6);
      const d=Math.hypot(u-x,v-z),len=Math.hypot(d,k-level);
      this.put('lit',j%2?color:0xfff5ff,(x+u)/2,(k+level)/2,(z+v)/2,.094,.094,len+.045,
        Math.atan2(u-x,v-z),Math.atan2(level-k,d));
      x=u;z=v;level=k;
    }
  }
  private discharge(w:Walker,t:number,still:boolean){
    const f=pulseLight(w,t);
    if(!f)return;
    const out=w.move==='out',color=out?0xffab23:0xdc65ff,p=w.origin;
    const phase=still?0:t*.16;
    for(let i=0;i<6;i++){
      const a=i*tau/6+.12*phase;
      const q=at(p,a,4.1),tip=at(p,a+.12,9.9);
      this.put('lit',color,q.x,11.5,q.z,.28*f,1+f*4,.28*f,a);
      if(!still&&f>.22){
        this.bolt(at(p,a,2),19.4,q,11.4,color,phase+i);
        this.bolt(q,11.4,tip,1.8,color,-phase+i);
      }
    }
    const k=out?f:1-f;
    const radius=5.1+5.5*k;
    this.put('ring',color,p.x,1.6+10*(1-k),p.z,radius,1,radius);
  }
  private rubble(w:Walker,t:number,r:number){
    const out=w.move==='out',sign=out?1:-1,dt=t-w.since-WALK.pulse;
    const color=out?0xffbf37:0xfa78ff;
    // Fixed launch sites, ballistic chips. On the return stroke fragments
    // lift ahead of the front and are sucked back towards the reactor.
    for(let i=0;i<96;i++){
      const a=i*2.399963,seed=(i*37%97)/97;
      const f=(dt/25+(i*i*7+23*i)%101/101)%1;
      const distance=r-sign*(f*12-(out?0:2.3));
      if(distance<10)continue;
      const q=at(w.origin,a,distance);
      if(!onField(launchField,q.x,q.z,.3)||safeGap(w,q))continue;
      const h=4*f*(1-f),size=(.23+seed*.49)*(1-f*f);
      const y=.14+h*(1.21+seed*2.6);
      this.put('stone',i%2?0x363540:0x696980,q.x,y,q.z,size*1.44,size*.73,size,a,f*5,seed+f*4);
      if(i%3===0)this.put('dome',out?0x874631:0x9944cd,q.x,h*.81,q.z,size*2.8,h*1.74,size*2.8);
      this.put('lit',i%2?color:white,q.x,y+.64+h*1.5,q.z,.083,.083,.29+h*.63,a,sign*(1.5-f*2));
    }
  }
  private pulse(w:Walker,t:number,still:boolean){
    const age=t-w.since,r=pulseRadius(w,t),live=age>=WALK.pulse;
    this.discharge(w,t,still);
    const spent=age>WALK.pulse+WALK.sweep;
    const fade=still?Number(!spent):1-stroke(age,WALK.pulse+WALK.sweep,22);
    const reveal=still?1:stroke(age,0,22);
    if(!fade)return;
    const p=w.origin,out=w.move==='out',color=out?hot:0xdf42ff;
    if(live&&!still&&!spent)this.rubble(w,t,r);
    for(const [i,a] of w.gaps.entries()){
      const path=lane(p,a),range=path.length;
      const middle=at(p,a,10.44+range/2);
      this.rays.corridor(path.start,path.end,WALK.gap,out,reveal*fade);
      for(const side of [-1,1])this.mark(cyan,at(middle,a+Math.PI/2,side*WALK.gap),a,(.11+.15*reveal)*fade,range);
      // Mark the reachable part of the lane, not a point behind a bunker.
      const entry=w.entryRadii?.[i];
      if(entry){
        const center=at(p,a,entry),offset=1.46+(still?0:.28*Math.cos(age*.13));
        for(const side of [-1,1])for(const edge of [-1,1]){
          const q=at(at(center,a+Math.PI/2,side*offset),a,edge*.44);
          this.mark(0xbaffdc,q,a+edge*side*.78,.25*fade,1.29*fade);
        }
      }
      if(live&&!spent&&r<range+11){
        const foot=at(p,a,Math.sqrt(r*r-WALK.gap*WALK.gap));
        for(const side of [-1,1]){
          const end=at(foot,a+Math.PI/2,side*(WALK.gap+.12));
          if(safeGap(w,end))continue;
          const lip=at(end,a+side*Math.PI/2,.93);
          this.put('dome',color,end.x,1.45,end.z,.91,2.2,.91);
          this.bolt(end,.25,lip,3.9,out?gold:0xff8edc,still?0:t*.45+side);
        }
      }
      for(let d=1.6+(still?0:(out?1:-1)*(age%25)/17);d<range;d+=w.gaps.length>4?7.2:4.1){
        if(entry&&Math.abs(entry-10.44-d)<1.6)continue;
        const tip=at(p,a,d+10.44);
        const k=stroke(reveal*fade,out?d/range*.8:(1-d/range)*.8,.2);
        if(k>0)for(const side of [-1,1])this.mark(cyan,at(tip,a+Math.PI/2,.4*side),a-side*(out ? .82 : -.82),.23*k,1.31*k);
      }
    }
    if(spent)return;
    const n=144;
    for(let i=0;i<n;i++){
      const a=tau*i/n,q=at(p,a,r);
      if(safeGap(w,q))continue;
      const width=tau*r/n;
      if(live){
        if(!onField(launchField,q.x,q.z,0))continue;
        this.mark(out?white:0xffc8ff,q,a,width*1.04,.29);
        if(!still&&i%6===0){
          const tip=at(p,a+2.4/r,r);
          if(!safeGap(w,tip)&&onField(launchField,tip.x,tip.z,0))
            this.bolt(q,.84+Math.sin(i)*.6,tip,2.44+Math.sin(i+t*.16),out?gold:0xff95fa,t*.31+i);
        }
      }else if(out)this.mark(gold,q,a,width*.89,.19+.4*age/WALK.pulse);
    }
    // The incoming front starts outside the arena. Show its direction
    // at the edge of each player's lane before it enters the camera.
    if(!live)for(let i=0;i<28;i++){
      const a=tau*i/28;
      const reach=lane(p,a).length;
      const q=at(p,a,11+(out ? 0.28 : 0.77)*reach);
      if(safeGap(w,q))continue;
      for(const side of [-1,1])this.mark(color,at(q,a+Math.PI/2,.32*side),a-side*(out ? .75 : -.75),.18,1.04);
    }
  }
  update(s:Simulation,v:Siege,t:number,still:boolean){
    this.begin();
    const w=v.walk!,p=centerAt(w,t),h=chassisHeight(w,t,v.done),age=t-w.since;
    this.wave.update(w,t,still);
    this.root.position.set(-p.x,-h,-p.z);
    const critical=s.expedition!.operation!.phase===3;
    if(!critical)this.floor(w,p,t,still);
    if(age>=0){
      for(let i=0;i<4;i++){
        const f=footPose(w,t,i);
        this.put('pad',0x22202a,f.x,.049,f.z,2.06,.072,1.87);
        if(w.grid.legs[i])this.leak(w,i,t,still);
        if(w.move==='rise')this.dust(f,(age-60-i*12)/34,still);
      }
      const exposed=w.move==='fault';
      if(exposed||overheat(w,t)||venting(v)){
        if(exposed)this.dust(p,age/51,still);
        this.ring(p,10.81,0xffe437,exposed ? 0.61 : 0.38,60);
        for(let i=0;i<28;i++){
          const a=i*tau/28,q=at(p,a,10.32);
          this.put('lit',exposed?(i%3?hot:gold):(i%2?gold:white),q.x,h+1.48,q.z,1.96,exposed?1.71:.84,.51,a);
          this.put('box',ink,q.x,h+2.72,q.z,2.09,.53,1.22,a,exposed?-.86:-.45);
        }
      }
      if(w.move==='stride')this.foot(v,w,t,still);
      if(w.move==='low'||w.move==='high'||w.move==='barrage')this.beams(s,w,t,h,still);
      if(w.move==='out'||w.move==='back')this.pulse(w,t,still);
      if(w.move==='barrage'||w.move==='stride'||w.move==='reserve'){
        const left=salvoTick(w)-age;
        if(left<=28&&left>=-32)for(const [i,u] of v.units.entries())if(u.hp){
          for(let index=0;index<(w.move==='barrage'?3:1);index++){
            if(left+index*w.spacing<0)continue;
            const {tip,angle}=shotPose(w,i,u.aim,index);
            this.rays.trace(tip,at(tip,angle,40),.81,hot,.58);
            this.mark(hot,at(tip,angle,20),angle,.13,40);
          }
        }
      }
      if(critical){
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
