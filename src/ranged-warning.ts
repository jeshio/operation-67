import { districtSurface } from './district-height';
import * as THREE from 'three';
import { CONFIG } from './config';
import { gunOffline, markedGap, rotarySpec, rotorRay, spinTravel, type Rotary } from './squall-shape';
import { barrage, HURRICANE as H, hunt, ignition, incomingMissiles, lowFlight, canIntercept, passage, targetAt, bank, relative, payload, type Fuel } from './hurricane-shape';
import { GroundMarks } from './melee-warning';
import { clamp01, offset } from './melee-shape';
import { POLE, ORBIT, combined, consoles, impactCenter, poleSalvo, wallGap, wallBurns, dist, warheads } from './pole-shape';
import type { Operation } from './operation';
import { localPoint, RACK, pursuitStep, pursuitCount } from './ranged-shape';
import { coverHitTime, PROJECTILE } from './tank-shape';
import type { Point, Simulation } from './simulation';
import { SURGE, surge, cannon, chaseCannon, gunWindow, indexOfArm, inPullField, isStroke, pullStage, VISE, viseSpec, dischargeSectors, wing, type Stroke } from './vise-shape';

const ivory=0xfff6cc,red=0xf03417,pink=0xff3883,teal=0x36ffdc,violet=0xc982ff;
export function clipped(s:Simulation,p:Point,a:number,length:number,radius:number=PROJECTILE.coverRadius){
  const end=offset(p,a,length);
  let d=length;
  for(const o of s.obstacles){
    const hit=coverHitTime(p,end,o,radius);
    if(hit!==undefined)d=Math.min(d,hit*length);
  }
  return offset(p,a,d);
}
function fieldSector(){
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(34*3),3));
  const triangles=[];
  for(let i=0;i<32;i+=2)triangles.push(i,i+1,i+2,i+2,i+1,i+3);
  geometry.setIndex(triangles);
  const field=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({
    color:0x7122c2,transparent:true,toneMapped:false,depthWrite:false,side:THREE.DoubleSide,
  }));
  field.name='vise-pull';
  field.frustumCulled=false;
  field.renderOrder=3;
  return field;
}
export class RangedWarning extends GroundMarks {
  private field=fieldSector();
  private flames=new THREE.InstancedMesh(new THREE.ConeGeometry(1,1,5),
    new THREE.MeshBasicMaterial({toneMapped:false}),H.fireLimit*36);
  private flamePose=new THREE.Object3D();
  private flameTint=new THREE.Color();
  private burn(f:Fuel,t:number,reduced:boolean){
    const n=Math.ceil(f.half*4),fade=Math.min(1,(f.until-t)/22);
    for(let i=0;i<n;i++){
      const phase=(reduced?0:t*.24)+i*2.38;
      const p=relative(f,f.angle,.33*Math.cos(phase),f.half*((2*i+1)/n-1));
      const height=(1.08+.45*Math.sin(phase))*fade;
      const pose=this.flamePose;
      for(const core of [false,true]){
        const y=height*(core ? 0.65 : 1),r=(core ? 0.33 : 0.4)*fade;
        pose.position.set(p.x,.15+y/2+(this.surface?.(p.x,p.z)??0),p.z);
        pose.rotation.set(.16*Math.cos(phase),phase,core ? 0.21 : -.23);
        pose.scale.set(r,y,r);pose.updateMatrix();
        this.flames.setMatrixAt(this.flames.count,pose.matrix);
        this.flames.setColorAt(this.flames.count++,this.flameTint.setHex(core?0xffe34c:i%2?0xff520b:0xff8b12));
      }
    }
  }
  private driver=new THREE.Mesh(new THREE.RingGeometry(1.04,1.16,32),
    new THREE.MeshBasicMaterial({color:teal,depthTest:false,depthWrite:false,transparent:true,toneMapped:false}));
  constructor(){
    super();
    this.flames.frustumCulled=false;this.flames.count=0;
    this.flames.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.root.add(this.flames);
    this.driver.rotation.x=-Math.PI/2;this.driver.renderOrder=8;this.root.add(this.driver,this.field);
  }
  private pull(s:Simulation,g:Stroke,t:number,reduced:boolean){
    const stage=pullStage(g,t,s.expedition!.operation!.vise!);
    if(stage==='off')return;
    const {near,far,arc,windup}=VISE.pull;
    const active=stage==='active';
    const flow=active&&!reduced?(t-g.start-windup)/29:0;
    const color=active?violet:0x9870db;
    this.field.visible=true;
    this.field.material.opacity=active ? 0.43 : 0.19;
    const vertices=this.field.geometry.attributes.position;
    if(active&&s.player.hp>0&&inPullField(s,g,s.player)){
      this.driver.visible=true;
      this.driver.position.set(s.player.x,.76+(this.surface?.(s.player.x,s.player.z)??0),s.player.z);
      this.driver.material.color.setHex(violet);
    }
    // Trace the same unobstructed sector used by the controlled tank.
    for(let i=-8;i<=8;i++){
      const a=g.angle+i*arc/8,ray=(d:number)=>offset(g.origin,a,d);
      const tip=clipped(s,g.origin,a,far,.06);
      const end=Math.hypot(tip.x-g.origin.x,tip.z-g.origin.z),base=ray(Math.min(near,end));
      const index=2*(i+8);
      vertices.setXYZ(index,base.x,.072+(this.surface?.(base.x,base.z)??0),base.z);
      vertices.setXYZ(index+1,tip.x,.072+(this.surface?.(tip.x,tip.z)??0),tip.z);
      if(end<=near)continue;
      if(Math.abs(i)===8)this.line(base,tip,.18,color);
      const edge=(d:number)=>offset(ray(d),a+Math.PI/2,d*arc/16);
      this.line(ray(end),edge(end),.15,color);
      if(i%5!==0)continue;
      for(let j=0;j<3;j++){
        const d=far-((flow+j+.3)%3)*(far-near)/3;
        if(d+.6>end)continue;
        this.line(ray(d),ray(Math.min(end,d+1.08)),.17,color);
        for(const side of [-1,1])this.line(ray(d),offset(ray(d),a+side*.66,.69),.19,active?0xffefff:color);
      }
    }
    vertices.needsUpdate=true;
  }
  private wave(s:Simulation,g:Stroke,side:number,t:number){
    const a=g.angle,{age,inner,outer,z,active}=surge(g,side,t);
    const spec=viseSpec(1);
    const at=(x:number,d:number)=>localPoint(g.origin,a,side*x,d);
    const live=s.expedition!.operation!.vise!.arms[indexOfArm(side)].hp>0;
    if(!live||age>SURGE.travel){
      const gap=at((inner+outer)/2,6.3);
      if(s.walkable(gap.x,gap.z,CONFIG.player.radius))this.arrow(gap,a+Math.PI,teal);
      return;
    }
    if(t<g.fire-VISE.pressLock)return;
    const width=spec.wing/12;
    for(let j=0;j<12;j++){
      const x=inner+(j+.5)*width,p=at(x,0);
      const end=clipped(s,p,a,SURGE.range,.06),length=Math.hypot(end.x-p.x,end.z-p.z);
      if(length<z||!s.lineOfSight(g.origin,p,.06))continue;
      const start=at(x,z),c=age< -28?0xff991f:red;
      this.line(start,end,width+.012);
      if(j===0||j===11)this.line(start,end,.15,c);
      this.line(end,offset(end,a+side*Math.PI/2,width),.13,c);
      if(active){
        this.line(at(x,z-.65),start,width+.02,red);
        this.line(at(x,z-.27),start,width+.02,ivory);
        if(j%3===0)this.line(at(x,z-1.12),at(x,z-.7),.12,0xffaa28);
      }else if(j===3||j===8){
        const r=spec.front+1+clamp01(1+age/VISE.pressLock)*4;
        if(r<length)this.arrow(at(x,r),a,ivory);
      }
    }
    if(!g.split){
      const exit=at(outer+1.15,6);
      if(s.walkable(exit.x,exit.z,CONFIG.player.radius))this.arrow(exit,a+side*Math.PI/2,teal);
    }
  }
  private sight(s:Simulation,tip:Point,angle:number,left:number,range:number|undefined,reduced:boolean){
    const end=clipped(s,tip,angle,VISE.sight),locked=range!==undefined;
    this.line(tip,end,.52);
    this.line(tip,end,locked ? 0.16 : 0.08,locked?red:0xffa51b);
    this.line(tip,clipped(s,tip,angle,VISE.sight*(1-left/28)),.042,ivory);
    if(!range||range<=0||range>Math.hypot(end.x-tip.x,end.z-tip.z)+1e-6)return;
    const center=offset(tip,angle,range);
    const r=.71+(reduced?0:.31*left/VISE.gunLock);
    for(let j=0;j<4;j++){
      const bearing=angle+j*Math.PI/2;
      const a=offset(center,bearing,r),b=offset(center,bearing+Math.PI/2,r);
      this.line(a,b,.26,0x9a210d);
      this.line(a,b,.12,ivory);
    }
  }
  private press(s:Simulation,g:Stroke,t:number,reduced:boolean){
    const v=s.expedition!.operation!.vise!,a=g.angle,spec=viseSpec(g.press.variant);
    const at=(x:number,z:number)=>localPoint(g.origin,a,x,z);
    if(g.press.jam||t>=g.end+9)return;
    if(g.press.action==='discharge'){
      const r=VISE.reach*clamp01((t-g.fire+1)/9);
      const steps=g.press.variant===3?16:32;
      const ray=(dir:number,d=VISE.reach)=>clipped(s,g.origin,dir,d,.06);
      for(const {from,to} of dischargeSectors(g,v)){
        const step=(to-from)/steps;
        for(let i=0;i<steps;i++){
          const dir=a+from+step*i;
          const edge=ray(dir),prev=ray(dir+step);
          if(t<g.fire){
            this.line(g.origin,edge,.51);
            if(i===0||i===steps-1)this.line(g.origin,i?prev:edge,.14,red);
            if(i%4===2)this.arrow(ray(dir,5+(t-g.start)/(g.fire-g.start)*8),dir,ivory);
          }else this.line(ray(dir,r),ray(dir+step,r),.46,teal);
          this.line(edge,prev,.14,red);
        }
      }
      if(g.press.variant===3&&t<g.fire)for(const z of [6,9,12]){
        const gap=at(0,z);
        if(s.lineOfSight(g.origin,gap,.06)&&s.walkable(gap.x,gap.z,CONFIG.player.radius))
          this.arrow(gap,a+Math.PI,teal);
      }
      return;
    }
    if(t>=g.end)return;
    if(g.press.action==='repel'&&g.split){
      for(const z of [5.5,8,10.5]){
        const p=at(0,z);
        if(s.walkable(p.x,p.z,CONFIG.player.radius)&&s.lineOfSight(g.origin,p,.06))this.arrow(p,a+Math.PI,teal);
      }
    }
    if(g.press.action==='clamp'){
      this.pull(s,g,t,reduced);
      for(const sign of [-1,1]){
        const exit=at(0,g.press.reach+sign*(spec.wing/2+.93));
        if(s.walkable(exit.x,exit.z,CONFIG.player.radius))this.arrow(exit,a+(sign>0?0:Math.PI),teal);
      }
    }
    for(const side of [-1,1]){
      const i=indexOfArm(side),arm=v.arms[i],left=gunWindow(g,side,t).next-t;
      if(arm.gun&&left>0&&left<=28){
        const ray=cannon(g,side),lock=g.press.sights[i],tip=lock??ray.tip;
        if(s.lineOfSight(g.origin,tip))this.sight(s,tip,ray.angle,left,lock?.range,reduced);
      }
      if(g.press.action==='repel'){
        this.wave(s,g,side,t);
        continue;
      }
      if(!arm.hp){
        if(g.press.action==='clamp'){
          const gap=at(wing(g,side,g.fire).x,g.press.reach);
          if(s.walkable(gap.x,gap.z,CONFIG.player.radius))this.arrow(gap,a+side*Math.PI/2,teal);
        }
        continue;
      }
      if(g.press.action==='clamp'){
        const edge=Math.max(.45,Math.abs(wing(g,side,Math.max(t,g.fire)).x));
        for(let j=0;j<10;j++){
          const z=g.press.reach+(j-4.5)*spec.wing/10;
          const p=at(side*edge,z),q=at(0,z);
          if(!s.lineOfSight(g.origin,q))continue;
          this.line(q,p,.46);
          if(j===0||j===9)this.line(q,p,.15,red);
          if(j===2||j===7)this.arrow(at(side*edge*.67,z),a-side*Math.PI/2,ivory);
        }
      }else if(t>=g.fire-VISE.pressLock){
        for(let j=0;j<10;j++){
          const x=side*(j+.5)*spec.wing/10,p=at(x,0);
          if(!s.lineOfSight(g.origin,p))continue;
          const start=clipped(s,p,a,spec.front-spec.depth/2);
          const end=clipped(s,p,a,10.5);
          this.line(start,end,.46);
          if(j===9)this.line(start,end,.17,red);
          this.line(clipped(s,p,a,6.7*spec.scale),clipped(s,p,a,7.35*spec.scale),.45,red);
          if(j===2||j===7)this.arrow(clipped(s,p,a,spec.front+.35+spec.travel*clamp01(1+(t-g.fire)/VISE.pressLock)),a,ivory);
        }
        const exit=at(side*(spec.wing+1),spec.standOff);
        if(t<g.fire&&s.walkable(exit.x,exit.z,CONFIG.player.radius))this.arrow(exit,a+side*Math.PI/2,teal);
      }
    }
  }
  private spin(s:Simulation,g:Rotary,t:number){
    const r=rotarySpec(g.variant).scale*4.7;
    // Show the whole turn before firing, then just the approaching arc.
    const winding=t<g.fire;
    const arc=winding?g.side*2*Math.PI:spinTravel(g,t+21)-spinTravel(g,t);
    const n=winding?48:12;
    for(let i=0;i<n;i++){
      const a=g.angle+arc*i/n,b=a+arc/n;
      const p=offset(g.origin,a,r),q=offset(g.origin,b,r);
      if(!s.lineOfSight(g.origin,p)||!s.lineOfSight(g.origin,q))continue;
      const arrow=(i+1)%(winding?8:6)===0;
      this.line(p,q,.22,arrow?ivory:0xff591a);
      if(arrow)this.arrow(q,b+g.side*Math.PI/2,ivory);
    }
  }
  private locked(driver:Point,u:number){
    const r=1.85+1.8*u*u;
    for(const x of [-1,1])for(const z of [-1,1]){
      const corner=relative(driver,.7,x*r,z*r);
      for(const [dx,dz] of [[.69,0],[0,.69]]){
        const tip=relative(driver,.7,x*(r-dx),z*(r-dz));
        this.line(corner,tip,.27,0xff192e);
        this.line(tip,relative(driver,.7,x*(r-dx*1.36),z*(r-dz*1.36)),.18,ivory);
      }
    }
  }
  private thunder(s:Simulation,op:Operation,reduced:boolean){
    const h=op.thunder!,g=op.ranged,t=op.tick;
    if(!g||g.kind!=='hail'||t>=g.end)return;
    if(h.locks){
      const n=h.locks.length;
      for(const driver of s.allies??s.targetPlayers()){
        if(driver.hp<=0)continue;
        const slot=h.locks.indexOf(driver.id);
        if(slot<0)continue;
        const last=slot===0&&pursuitCount(op.phase,n)>n?n:slot;
        if(t>=g.fire+last*pursuitStep(n)&&!h.guided.some(q=>q.target===driver.id))continue;
        this.locked(driver,reduced?0:clamp01((g.fire-t)/RACK.lock));
      }
      for(const q of h.guided){
        if(!lowFlight(q,t))continue;
        const tip=clipped(s,q,q.angle,2.14,.22);
        this.line(q,tip,.13,ivory);
        this.arrow(tip,q.angle,red);
      }
      return;
    }
    const at=(x:number,z:number)=>localPoint(g.center,g.angle,x,z);
    if(t<g.fire){
      const width=RACK.spacing+(reduced?0:(g.fire-t)/RACK.lift);
      for(const side of [-1,1]){
        const x=side*width;
        this.line(at(x,-.73),at(x,.73),.19,0xffaf17);
        this.line(at(x-.55,0),at(x+.55,0),.14,ivory);
        if(g.rows===3)for(const z of [-2.55,2.55])this.arrow(at(x,z),g.angle,0xffaf17);
      }
    }else if(g.rows===3&&t>=g.fire+RACK.flight){
      const z=t<g.end-RACK.step?-RACK.spacing:0;
      for(const x of [-RACK.spacing,0,RACK.spacing])this.arrow(at(x,z),g.angle+Math.PI,teal);
    }
  }
  private pole(s:Simulation,op:Operation){
    const b=op.pole!,g=poleSalvo(op),o=b.order,t=op.tick;
    for(const q of b.guided){
      const tint=q.mode==='lead'?0x1473ff:q.mode==='flank'?0xffc520:red;
      this.arrow(offset(q,q.angle,1.5),q.angle,tint);
      if(!canIntercept(q,t))continue;
      for(let j=0;j<q.armor;j++){
        const x=(j-(q.armor-1)/2)*.35;
        this.line(relative(q,q.angle,x,.58),relative(q,q.angle,x,1),.18,ivory);
      }
    }
    if(!o||!g||t>=g.end)return;
    const circle=(q:Point,r:number,color:number,n=16,dots=false)=>{
      for(let j=0;j<n;j+=dots?2:1)
        this.line(offset(q,j*Math.PI*2/n,r),offset(q,(j+1)*Math.PI*2/n,r),.125,color);
    };
    const age=t-g.fire;
    if(g.orbital&&!o.muted&&age>=-ORBIT.lift&&age<ORBIT.flight){
      const merged=combined(g),center=impactCenter(g);
      const r=merged?warheads.merged.radius:warheads.orbit.radius;
      for(const q of !merged&&g.orbital.second?[center,g.orbital.second]:[center]){
        const color=g.orbital.returned?teal:red;
        circle(q,r,color,32);
        circle(q,r+2.6,0xff8230,32,true);
        const inward=1.7*(ORBIT.flight-age)/(ORBIT.lift+ORBIT.flight);
        for(let j=0;j<4;j++){
          const a=j*Math.PI/2;
          this.line(offset(q,a,r+inward-.57),offset(q,a,r+inward+.44),.26,color);
        }
      }
    }
    if(o.action==='trace'){
      if(o.station>=0&&t<g.start+144&&b.hp[1])circle(consoles[o.station],2.4,red,14,true);
      if(b.hp[0])o.tracks.forEach((track,i)=>{
        const color=s.localId===track.id?0xff8220:0xee456c;
        const pts=track.points;
        pts.forEach((q,j)=>{
          if(age>=(j*o.tracks.length+i)*9+60)return;
          if(j>0&&dist(q,pts[j-1])<10)this.line(q,pts[j-1],.145,color);
          circle(q,.51,age>=0?red:color,6);
        });
        const last=pts.at(-1),target=(s.allies??s.targetPlayers()).find(p=>p.id===track.id);
        if(last&&target&&age<0&&dist(last,target)<6)this.line(last,target,.12,color);
      });
    }
    if(o.action==='curtain'&&b.hp[1]&&age<POLE.curtainFlight){
      const a=Math.atan2(o.vx,o.vz);
      if(o.bank){
        const to=relative(g.center,a,o.gap,0);
        this.line(o.last,to,.39,0x124558);this.line(o.last,to,.21,teal);
        this.arrow(to,Math.atan2(to.x-o.last.x,to.z-o.last.z),teal);
        for(const k of [-1,1])this.line(relative(to,a,k*1.34,-1),relative(to,a,k*1.34,1),.22,teal);
      }
      if(age<0&&o.bank)for(let i=-3;i<=3;i++){
        if(i*3.25!==o.gap)circle(relative(g.center,a,i*3.25,0),warheads.barrage.radius,age<-POLE.curtainLock?0xffa829:red,12,true);
      }
      if(age<POLE.secondShot){
        for(let i=-2;i<=2;i++)circle(relative(o.last,a,i*3.25,-2.4),warheads.barrage.radius,0xffa829,12,true);
        if(o.follow)for(let i=-1;i<=1;i++)circle(relative(o.follow,a,i*3.25,0),warheads.barrage.radius,pink,16,true);
      }
    }
    if(b.wall){
      const w=b.wall,f=t-w.start,gap=wallGap(f);
      const pos=(x:number,z=0)=>relative(w,w.angle,x,z);
      for(let i=-19;i<19;i++){
        const burn=wallBurns(w,pos(i+.5),Math.max(w.start,t));
        if(burn){this.line(pos(i),pos(i+1),2.35);this.line(pos(i),pos(i+1),.22,f<0?0xffa72d:red);}
      }
      for(const k of [-1,1])this.line(pos(gap+k*2.6,-1.6),pos(gap+k*2.6,1.6),.29,teal);
      if(f>=0&&f<180){
        const next=wallGap(f+60),a=w.angle+Math.sign(next-gap)*Math.PI/2;
        this.arrow(pos((gap+next)/2,1.58),a,ivory);
        this.arrow(pos((gap+next)/2,-1.58),a,ivory);
      }
    }
  }
  update(s:Simulation,reduced=false){
    this.surface=districtSurface(s.expedition?.arena,s.districtField);
    const op=s.expedition!.operation!,g=op.ranged,t=op.tick;
    this.marks.count=this.wash.count=0;
    this.flames.count=0;
    const shot=op.vise?.chase;
    this.root.visible=!!op.hurricane||!!op.pole?.guided.length||!!g||!!shot&&t<shot.fire;
    this.field.visible=false;
    this.driver.visible=!!g&&isStroke(g)&&s.player.hp>0&&Math.hypot(g.origin.x-s.player.x,g.origin.z-s.player.z)<7;
    this.driver.material.color.setHex(teal);
    if(this.driver.visible)this.driver.position.set(s.player.x,.76+(this.surface?.(s.player.x,s.player.z)??0),s.player.z);
    if(op.thunder){this.thunder(s,op,reduced);this.flush();return;}
    if(op.pole){this.pole(s,op);this.flush();return;}
    if(op.hurricane){
      const h=op.hurricane,b=barrage(op),drivers=(s.allies??s.targetPlayers()).filter(p=>p.hp>0);
      const fuel=(p:Point,angle:number,half:number,lit:boolean)=>{
        const edge=(side:number,k:number)=>relative(p,angle,side*H.fireRadius,k*half);
        const color=lit?0xff5b0d:0xffd748;
        for(const side of [-1,1]){
          this.line(edge(side,-1),edge(side,1),.11,color);
          this.line(edge(-1,side),edge(1,side),.11,color);
        }
        if(lit)this.line(edge(0,-1),edge(0,1),2*H.fireRadius);
        for(let i=-.8;i<=.81;i+=.4)this.line(edge(-.5,i-.08),edge(.5,i+.08),lit ? 0.14 : 0.08,color);
      };
      for(const fire of h.burns){
        fuel(fire,fire.angle,fire.half,true);
        this.burn(fire,t,reduced);
      }
      if(this.flames.count){
        this.flames.instanceMatrix.needsUpdate=true;
        this.flames.instanceColor!.needsUpdate=true;
      }
      for(const z of s.hazards){
        if(z.delay<=0)continue;
        if(z.artillery?.payload==='fuel')fuel(z,z.angle,z.length/2,false);
        if(z.artillery?.payload==='cluster')for(let i=0;i<6;i++){
          const a=z.angle+i*Math.PI/3;
          this.arrow(offset(z,a,H.clusterRadius-.14),a,0xffce42);
        }
      }
      if(b&&hunt(b.battery)&&t<b.end&&h.parts[1].hp){
        for(const driver of drivers){
          if(!incomingMissiles(op,b,driver.id))continue;
          this.locked(driver,reduced?0:Math.max(0,(b.fire-t)/H.lock));
        }
      }
      for(const q of h.guided){
        if(!lowFlight(q,t))continue;
        const target=drivers.find(p=>p.id===q.target);
        const color=h.parts[1].hp&&!op.issued&&target&&Math.hypot(q.x-target.x,q.z-target.z)>H.coast?pink:ivory;
        const tip=clipped(s,q,q.angle,3.25,.22);
        this.line(q,tip,.11,color);
        this.arrow(tip,q.angle,color);
        for(const side of [-1,1])this.line(relative(q,q.angle,side*.68,-.45),relative(q,q.angle,side*.68,.45),.17,color);
      }
      if(b&&t<b.end){
        const plan=b.battery;
        if(plan.pattern==='front'||plan.pattern==='cross'){
          for(let i=0;i<plan.count;i++){
            const remaining=b.fire+ignition(plan,i)-t;
            if(!h.parts[1+bank(plan,i)].hp||remaining<=0||remaining>42||payload(plan,i))continue;
            const p=targetAt(b,i,h);
            const a=b.angle+(plan.pattern==='cross'?-bank(plan,i)*Math.PI/2:0);
            this.arrow(p,a,0xffad21);
          }
          if(plan.pattern==='cross'){
            const side=plan.sweep;
            if(side){
              const a=b.angle+side*Math.PI/2;
              for(const i of [6,8,9]){
                const gap=passage(b,i);
                this.line(offset(gap,a,-.61),gap,.25,0x14424b);
                this.arrow(gap,a,teal);
              }
            }else for(const k of [-1,1])
              this.arrow(offset(b.center,b.angle+k*Math.PI/2,1.58),b.angle-k*Math.PI/2,teal);
          }
        }else if(plan.pattern==='track'&&t<b.fire+ignition(plan,6)&&h.motion){
          const target=targetAt(b,t<b.fire?0:6,h);
          for(let i=0;i<4;i++)this.line(offset(target,i*Math.PI/2,.51),offset(target,i*Math.PI/2,1.12),.14,0xffb21f);
        }
      }
      this.flush();return;
    }
    if(!g){
      if(shot&&t<shot.fire){
        const e=s.enemies.find(e=>e.id===shot.source);
        if(e){
          const ray=chaseCannon(e,shot);
          if(ray.aligned&&s.lineOfSight(e,ray.tip)&&s.lineOfSight(ray.root,ray.tip))
            this.sight(s,ray.tip,ray.angle,shot.fire-t,ray.range,reduced);
        }
        this.flush();
      }
      return;
    }
    const at=(x:number,z:number)=>localPoint(g.origin,g.angle,x,z);
    if(isStroke(g))this.press(s,g,t,reduced);
    else if('mode' in g&&t<g.end){
      const active=t>=g.fire;
      const progress=clamp01((t-g.start)/(g.fire-g.start));
      if(g.mode==='spin'&&!op.polar?.guns?.every(gun=>!gun.hp))this.spin(s,g,t);
      for(const side of [-1,1]){
        if(gunOffline(op,side))continue;
        const {tip,angle}=rotorRay(g,side,t,op);
        if(!s.lineOfSight(g.origin,tip))continue;
        const end=clipped(s,tip,angle,Math.max(18,g.range+5));
        const d=Math.hypot(end.x-tip.x,end.z-tip.z);
        if(!active){
          this.line(tip,end,.42);
          this.line(tip,end,.12,pink);
          this.line(tip,offset(tip,angle,d*progress),.045,ivory);
        }
        // A row of chevrons indicates the direction of the sweep only.
        // It is clipped against the same cover as the actual firing line.
        if(g.mode==='cross'||g.mode==='sweep'||g.mode==='return'||g.mode==='corridor'){
          const back=g.mode==='return'&&t>=(g.fire+g.end)/2-11;
          const turn=g.mode==='cross'?-side:back?-g.side:g.side;
          const across=angle+turn*Math.PI/2;
          for(let j=1;j<4;j++){
            const ahead=rotorRay(g,side,Math.max(t,g.fire)+j*8,op);
            const point=offset(ahead.tip,ahead.angle,Math.max(.5,g.range-2.6));
            if(d>g.range-2.6&&s.lineOfSight(ahead.tip,point))this.arrow(point,across,0xffb83d);
          }
        }
      }
      if((g.mode==='split'||g.mode==='corridor')&&!op.polar?.guns?.some(gun=>!gun.hp)){
        const gap=markedGap(g,t);
        for(const side of [-1,1]){
          const a=at(gap+side*.68,g.range-.93),b=at(gap+side*.68,g.range+.93);
          if(!s.lineOfSight(g.origin,b))continue;
          this.line(a,b,.38,0x075464);
          this.line(a,b,.19,teal);
          this.line(a,at(gap+side*.34,g.range-.93),.18,ivory);
          this.line(b,at(gap+side*.34,g.range+.93),.18,ivory);
        }
      }
    }
    this.flush();
  }
}

// Shared by the light preview and the Polar Station's powered emitters.
// Use translucent ground geometry instead of additional shadow maps on mobile.
export class Searchlights extends GroundMarks {
  update(s:Simulation,beams:{origin:Point;aim:Point}[],low:boolean){
    this.marks.count=this.wash.count=0;
    this.root.visible=beams.length>0;
    for(const {origin,aim} of beams){
      const a=Math.atan2(aim.x-origin.x,aim.z-origin.z);
      const d=Math.hypot(aim.x-origin.x,aim.z-origin.z);
      const span=Math.atan2(1.25,d);
      for(const side of [-1,1]){
        const angle=a+side*span;
        this.line(origin,clipped(s,origin,angle,d),.075,0xffe7a3);
      }
      if(!low){
        for(let i=-3;i<=3;i++){
          const angle=a+span*i/4;
          this.line(origin,clipped(s,origin,angle,d),.14,0xffefc1);
        }
      }
      const center=clipped(s,origin,a,d);
      for(let i=0;i<12;i++){
        const edge=(j:number)=>offset(center,j*Math.PI/6,1.14);
        this.line(edge(i),edge(i+1),.11,ivory);
      }
    }
    this.flush();
  }
  constructor(){
    super();
    this.marks.material=this.marks.material.clone();
    this.marks.material.opacity=.32;
    this.marks.renderOrder=2;
  }
}
