import { districtSurface } from './district-height';
import * as THREE from 'three';
import { chassis } from './foundry-shape';
import { CONFIG } from './config';
import { obstacleClearance } from './tank-shape';
import { DOCK, distance, dockHull, fixtures, loadAt, progressAt, sweep } from './arsenal-shape';
import { GroundMarks } from './melee-warning';
import { bay, berths, dockTank, exposed, FACTORY, FIREBOX, firebox, FUSE, hinge, nozzle, progress, rim, valve } from './factory-shape';
import { clamp01, offset } from './melee-shape';
import { localPoint } from './ranged-shape';
import type { Point, Simulation } from './simulation';

const gold=0xffbc30,white=0xfffadd,red=0xec3017,mint=0x3fffc3;
export class FactoryWarning extends GroundMarks {
  private steam=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),
    new THREE.MeshBasicMaterial({color:0xb5efff,transparent:true,opacity:.22,depthWrite:false,toneMapped:false}),65);
  private sights=new THREE.InstancedMesh(new THREE.RingGeometry(.8,1,24),
    new THREE.MeshBasicMaterial({transparent:true,depthTest:false,depthWrite:false,toneMapped:false}),12);
  private welds=new THREE.InstancedMesh(new THREE.BoxGeometry(),
    new THREE.MeshBasicMaterial({toneMapped:false}),12);
  private pose=new THREE.Object3D();
  private ringColor=new THREE.Color();
  constructor(){
    super();
    this.steam.frustumCulled=false;this.steam.renderOrder=3;this.root.add(this.steam);
    this.welds.frustumCulled=false;this.root.add(this.welds);
    this.sights.frustumCulled=false;this.sights.renderOrder=7;this.root.add(this.sights);
  }
  private products(s:Simulation){
    const boss=s.enemies.find(q=>q.kind==='factory');
    for(const e of s.enemies){
      const k=e.kind;
      if(!dockTank(k)||e.state!=='windup'&&e.state!=='execute')continue;
      const repair=e.dockPart!==undefined,active=e.state==='execute';
      if(k==='dockWelder'&&(repair||active)){
        const at=e.target,end=repair?(e.dockPart===4?4.4:e.dockPart!<2?2.7:1.2):.78;
        const begin=offset(e,e.angle,1.13),span=distance(begin,at);
        const y0=1.05+(this.surface?.(e.x,e.z)??0),y1=end+(this.surface?.(at.x,at.z)??0);
        this.pose.position.set((begin.x+at.x)/2,(y0+y1)/2,(begin.z+at.z)/2);
        this.pose.rotation.set(-Math.atan2(y1-y0,span),e.angle,0,'YXZ');
        const width=repair ? .09+.045*Math.sin(e.stateTime*37):.27;
        this.pose.scale.set(width,width,Math.hypot(span,y1-y0));this.pose.updateMatrix();
        this.welds.setMatrixAt(this.welds.count,this.pose.matrix);
        this.welds.setColorAt(this.welds.count++,this.ringColor.setHex(repair?mint:0xff7041));
        continue;
      }
      if(k==='dockRiveter'||k==='dockWelder'){
        if(!active)this.line(e,e.target,k==='dockWelder' ? .23 : .12,k==='dockWelder'?red:0xc28bff);
        continue;
      }
      const bomb=k==='dockBomb',r=CONFIG.enemy[k].radius;
      const hull=boss&&(s.expedition?.operation?.foundry?chassis(boss):dockHull(boss));
      const length=distance(e,e.target);
      let end:Point=e;
      for(let step=.3;step<length+.3;step+=.3){
        const at=offset(e,e.angle,Math.min(step,length));
        if(!s.walkable(at.x,at.z,r)||hull&&obstacleClearance(at.x,at.z,hull)<=r)break;
        end=at;
        if(s.targetPlayers().some(p=>distance(at,p)<r+CONFIG.player.radius+.15&&s.lineOfSight(at,p)))break;
      }
      this.line(e,end,.6);
      this.line(e,end,.14,bomb?red:gold);
      this.arrow(end,e.angle,white);
      if(bomb){
        const centre=end;
        for(let j=0;j<20;j++){
          const angle=j*Math.PI/10;
          this.line(offset(centre,angle,FUSE.range),offset(centre,angle+.27,FUSE.range),.16,red);
        }
      }
    }
    this.welds.instanceMatrix.needsUpdate=true;
    if(this.welds.instanceColor)this.welds.instanceColor.needsUpdate=true;
  }
  private boiler(s:Simulation){
    const op=s.expedition!.operation!,a=op.boiler!,t=op.tick,g=op.production?.cycle;
    const boss=s.enemies.find(q=>q.kind==='factory');
    if(!boss)return;
    const mark=(p:Point,y:number,r:number,c:number)=>{
      this.pose.position.set(p.x,y+(this.surface?.(p.x,p.z)??0),p.z);this.pose.rotation.set(-Math.PI/2,0,0);
      this.pose.scale.setScalar(r);this.pose.updateMatrix();
      this.sights.setMatrixAt(this.sights.count,this.pose.matrix);
      this.sights.setColorAt(this.sights.count++,this.ringColor.setHex(c));
    };
    for(const q of s.enemies){
      if(q.kind!=='medic'||q.shotDelay<=0||!op.production!.built.includes(q.id))continue;
      const at=offset(boss,Math.atan2(q.x-boss.x,q.z-boss.z),2.67);
      const length=distance(q,at);
      const from=.925+(this.surface?.(q.x,q.z)??0),to=1.575+(this.surface?.(boss.x,boss.z)??0);
      this.pose.position.set((at.x+q.x)/2,(from+to)/2,(at.z+q.z)/2);
      this.pose.rotation.set(-Math.atan2(to-from,length),Math.atan2(at.x-q.x,at.z-q.z),0,'YXZ');
      this.pose.scale.set(.17,.17,Math.hypot(length,to-from));this.pose.updateMatrix();
      this.welds.setMatrixAt(this.welds.count,this.pose.matrix);
      this.welds.setColorAt(this.welds.count++,this.ringColor.setHex(mint));
    }
    this.welds.instanceMatrix.needsUpdate=true;
    if(this.welds.instanceColor)this.welds.instanceColor.needsUpdate=true;
    if(a.hot>t)mark(firebox(boss),2.12,1.04,0xff6727);
    if(g?.kind==='batch')for(const l of g.lines)if(exposed(l,t)){
      const canHeal=l.product==='medic'&&progress(l,t)>=FIREBOX.salvage;
      mark(hinge(g,l),2.23,.81,canHeal?mint:l.hits?red:gold);
    }
    if(a.volley){
      const axis=a.volley.angle;
      for(const k of [-1,1]){
        const tip=nozzle(boss,axis,k);
        const dir=axis+(op.phase===2?k*.105:0);
        this.line(tip,offset(tip,dir,4.75),.11,red);
        this.arrow(offset(tip,dir,3.6),dir,gold);
      }
    }
    this.sights.instanceMatrix.needsUpdate=true;
    if(this.sights.instanceColor)this.sights.instanceColor.needsUpdate=true;
  }
  private arsenal(s:Simulation){
    const op=s.expedition!.operation!,a=op.arsenal!,t=op.tick,m=a.load;
    const e=s.enemies.find(q=>q.kind==='factory');
    if(!e)return;
    const targets=fixtures(op,e);
    for(const q of targets){
      if(q.kind==='part')continue;
      // The suspended load over the deck hides the far workshop. Keep the
      // reachable front release marked, and highlight only the best shot per bay.
      if(q.kind==='joint'&&targets.some(o=>o.kind==='tank'&&q.index===o.index))continue;
      const high=q.p.y!==undefined;
      if(high&&distance(e,q.p)<4.5)continue;
      const y=q.p.y!==undefined?q.p.y+2.2:q.kind==='joint'?2.76:q.kind==='tank'?2.36:2.13;
      this.pose.position.set(q.p.x,y+(this.surface?.(q.p.x,q.p.z)??0),q.p.z);this.pose.rotation.x=-Math.PI/2;
      this.pose.scale.setScalar(q.r*(high?1.06:.91));this.pose.updateMatrix();
      this.sights.setMatrixAt(this.sights.count,this.pose.matrix);
      this.sights.setColorAt(this.sights.count++,this.ringColor.setHex(q.kind==='tank'?red:q.kind==='joint'?gold:mint));
    }
    this.sights.instanceMatrix.needsUpdate=true;
    if(this.sights.instanceColor)this.sights.instanceColor.needsUpdate=true;
    if(!m)return;
    const {angle,start,fire,end,origin,mode}=m;
    // The camera can lose the cargo above the screen. Track its actual
    // footprint separately from the circular blast at the destination.
    if(m.cargo){
      const {x,z,y}=loadAt(m,t),color=m.cut||mode==='throw'&&t>=fire?red:gold;
      if(y>.3)for(const u of [-1,1])for(const v of [-1,1]){
        const corner={x:x+u*m.cargo.w/2,z:z+v*m.cargo.d/2};
        this.line(corner,{x:corner.x-u*.57,z:corner.z},.14,color);
        this.line(corner,{x:corner.x,z:corner.z-v*.46},.14,color);
      }
    }
    if(m.cut||mode==='throw'||mode==='press'){
      const at=m.cut??m.target,r=mode==='press'?3.6:DOCK.blast;
      const u=progressAt(t,m.cut?.at??start,(m.cut?end:mode==='press'?fire:end)-(m.cut?.at??start));
      for(let i=0;i<32;i++){
        const dir=i*Math.PI/16;
        this.line(offset(at,dir,r),offset(at,dir+Math.PI/16,r),.24,i<32*u?red:gold);
        if(i%2===0)this.line(at,offset(at,dir,r),.52);
        if(i%8===0)this.arrow(offset(at,dir,r-.4),dir+Math.PI,white);
      }
    }else if(mode==='ram'){
      for(const k of [-1,1]){
        const edge=localPoint(origin,angle,k*4.75,0);
        this.line(edge,offset(edge,angle,15.6),.26,red);
        for(let i=0;i<4;i++)this.arrow(offset(edge,angle,5+i*3),angle,white);
      }
    }else if(mode==='swing'){
      const load=loadAt(m,t);
      for(const r of [DOCK.swing-2.25,DOCK.swing+2.25])for(let i=0;i<32;i++){
        const dir=i*Math.PI/16;
        this.line(offset(origin,dir,r),offset(origin,dir+Math.PI/16,r),.2,red);
      }
      this.ring(load,2.25,1);
      const a=sweep(m,t)+.41;
      this.arrow(offset(origin,a,DOCK.swing),a+Math.PI/2,white);
    }else if(mode==='weld'){
      const v=sweep(m,t);
      for(let j=0;j<24;j++){
        const dir=angle-.91+j*1.82/24;
        if(dir>=v-.08)this.line(offset(origin,dir,DOCK.reach),offset(origin,dir+1.82/24,DOCK.reach),.2,red);
      }
      this.line(origin,offset(origin,v,DOCK.reach),.21,t<fire?gold:white);
      this.line(origin,offset(origin,angle+.91,DOCK.reach),.13,red);
    }else if(mode==='magnet'&&t<fire){
      for(let i=-4;i<=4;i++){
        const dir=angle+i*.115;
        this.line(offset(origin,dir,4.7),offset(origin,dir,16),.09,i%2?gold:red);
      }
    }
  }
  private ring(p:Point,r:number,u:number){
    const edge=(j:number)=>offset(p,j*Math.PI/10,r);
    for(let i=0;i<20;i++)this.line(edge(i),edge(i+1),.145,i<20*u?white:gold);
  }
  private dock(origin:Point,a:number,medical:boolean){
    const at=(x:number,z:number)=>localPoint(origin,a,x,z);
    for(const side of [-1,1]){
      this.line(at(side*1.15,-1.2),at(side*1.15,1.4),.15,gold);
      this.line(at(side*1.15,-1.2),at(side*.56,-1.2),.15,gold);
    }
    if(medical){
      this.line(at(-.77,0),at(.77,0),.3,mint);
      this.line(at(0,-.77),at(0,.77),.3,mint);
    }else for(const z of [0,.6])this.arrow(at(0,z),a,gold);
  }
  update(s:Simulation,reduced=false){
    this.surface=districtSurface(s.expedition?.arena,s.districtField);
    this.steam.count=0;
    this.welds.count=this.sights.count=this.marks.count=this.wash.count=0;
    const op=s.expedition!.operation!,g=op.production?.cycle,t=op.tick;
    this.root.visible=true;
    if(s.wave===29){
      for(const b of berths)for(const side of [-1,1])
        this.dock(localPoint(b,b.angle,side*FACTORY.bayX,FACTORY.bayZ),b.angle,side<0);
    }else if(s.wave===14){
      for(const e of s.enemies)if(e.kind==='medic')this.dock(e,e.bodyAngle,true);
    }else if(g?.kind==='batch'&&t<g.end){
      for(const l of g.lines){
        if(l.result!=='pending')continue;
        this.dock(bay(g,l),g.angle,l.product==='medic');
        if(exposed(l,t))this.ring(hinge(g,l),FACTORY.hingeRadius+.24,progress(l,t));
      }
    }else if(g?.kind==='steam'&&t<g.end){
      const v=valve(g),u=clamp01((t-g.start)/FACTORY.warning);
      for(let i=0;i<=FACTORY.slices;i++){
        const edge=rim(g,i);
        if(!reduced&&u===1&&i%2===0&&g.ranges[i]>.7){
          // Travel along the same cover-clipped rays as the damaging jet.
          for(let j=0;j<5;j++){
            const f=((t-g.start-FACTORY.warning)/16+j/5+i*.073)%1;
            const w=(g.lance ? .27 : .34)+f*.74;
            const x=v.x+(edge.x-v.x)*f,z=v.z+(edge.z-v.z)*f;
            this.pose.position.set(x,(this.surface?.(x,z)??0)+.72+f*.65+.28*Math.sin(i+j*3+t*.31),z);
            this.pose.rotation.set(0,g.direction,0);
            this.pose.scale.set(w,w*1.14,w*1.39);this.pose.updateMatrix();
            this.steam.setMatrixAt(this.steam.count++,this.pose.matrix);
          }
          this.steam.instanceMatrix.needsUpdate=true;
        }
        if(i<FACTORY.slices)this.line(edge,rim(g,i+1),.18,u===1?white:red);
        if(i===0||i===FACTORY.slices)this.line(v,edge,.18,red);
        this.line(v,edge,.55);
        if(i%4===0)this.line(v,{x:v.x+(edge.x-v.x)*u,z:v.z+(edge.z-v.z)*u},.105,white);
      }
    }
    if(op.boiler)this.boiler(s);
    if(op.arsenal)this.arsenal(s);
    if(op.arsenal||op.foundry)this.products(s);
    this.root.visible=this.marks.count>0||this.sights.count>0||this.welds.count>0;
    this.flush();
  }
}
