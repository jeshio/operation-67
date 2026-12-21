import * as THREE from 'three';
import {echoPosition,echoes,type Ghost,type Wing} from './scout';
import {turn} from './motion';
import {NET} from './net/config';
import type {Tank,Point} from './simulation';

// One draw call per type of projection. The scan runs through all five parts
// in world space, so the turret and both treads light up at the same height.
function projections(count:number,base:number,rim:number){
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
    uniforms:{base:{value:new THREE.Color(base).convertLinearToSRGB()},
      rim:{value:new THREE.Color(rim).convertLinearToSRGB()},clock:{value:0}},
    vertexShader:`
      varying vec2 face;
      varying float height;
      varying float light;
      void main(){
        vec4 world=modelMatrix*instanceMatrix*vec4(position,1.);
        face=uv;
        height=world.y;
        light=0.5+0.5*normal.y;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader:`
      varying vec2 face;
      varying float height;
      varying float light;
      uniform float clock;
      uniform vec3 base,rim;
      void main(){
        vec2 d=min(face,1.-face);
        float edge=1.-smoothstep(0.,.105,min(d.x,d.y));
        float scan=1.-smoothstep(.015,.18,abs(height-1.85*fract(clock*.68)));
        float lattice=.5+.5*sin(height*32.-clock*3.2);
        vec3 tint=mix(base*(.68+.32*light),rim,.66*edge+.16*lattice);
        gl_FragColor=vec4(mix(tint,vec3(.95,1.,1.),.9*scan),.56+.24*edge+.11*lattice+.08*scan);
      }`,
  });
  return new THREE.InstancedMesh(new THREE.BoxGeometry(),material,count*5);
}

export class ScoutView{
  private copies=projections(NET.players*echoes.length,0x4d16b7,0xd79dff);
  private lures=projections(NET.players*2,0x1632af,0x53fff7);
  private fins=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial({
    toneMapped:false,
  }),NET.players*8);
  private tint=new THREE.Color();
  private lamps=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial({
    color:0xddfbff,toneMapped:false,
  }),NET.players*5*10);
  private sparks=new THREE.InstancedMesh(new THREE.OctahedronGeometry(.24),new THREE.MeshBasicMaterial({
    color:0xffdb64,toneMapped:false,
  }),NET.players);
  private pose=new THREE.Object3D();
  private sim?:import('./simulation').Simulation;
  private surface?:import('./crossing-height').Surface;
  private signals=new Map<string,{on:boolean;at:number;seen:number}>();
  private time=0;
  private formations=new Map<number,{start:number;clock:number;units:(Ghost|undefined)[]}>();
  private batches=[this.copies,this.lures,this.lamps,this.sparks,this.fins];
  constructor(scene:THREE.Scene){
    this.copies.name='ghost-crew';this.lures.name='scout-lures';
    this.fins.name='scout-projectors';
    this.lamps.name='scout-lights';this.sparks.name='perfect-evade';
    for(const mesh of this.batches){mesh.frustumCulled=false;scene.add(mesh);}
    this.reset();
  }
  reset(){
    this.formations.clear();this.signals.clear();
    for(const mesh of this.batches)mesh.visible=false;
  }
  // The nested wing arrives in host snapshots, independently of the local
  // predicted tank. Never interpolate across cover, a swap or a fresh wing.
  private flight(id:number,wing:Wing,clock:number,lift:number){
    let frame=this.formations.get(id);
    if(!frame||frame.start!==wing.start||clock-frame.clock>.2||clock<frame.clock){
      frame={start:wing.start,clock,units:[]};
      this.formations.set(id,frame);
    }
    const dt=clock-frame.clock;
    frame.clock=clock;
    const move=1-Math.exp(-dt/.032),yaw=1-Math.exp(-dt/.065),aim=1-Math.exp(-dt/.026);
    for(const [i,g] of wing.units.entries()){
      if(g.hidden){frame.units[i]=undefined;continue;}
      let p=frame.units[i];
      if(!p||Math.hypot(p.x-g.x,p.z-g.z)>2)p=frame.units[i]={...g};
      else{
        p.x+=(g.x-p.x)*move;p.z+=(g.z-p.z)*move;
        p.bodyAngle=turn(p.bodyAngle,g.bodyAngle,yaw);
        p.angle=turn(p.angle,g.angle,aim);
      }
      this.tank(p,p.bodyAngle,p.angle,false,lift);
    }
  }
  // Each hull-side projector pivots outward and exposes an illuminated strip.
  // Anchor it to the chassis, independently of turret rotation and camera zoom.
  private projectors(p:Point,yaw:number,open:number){
    const c=Math.cos(yaw),s=Math.sin(yaw);
    for(const side of [-1,1]){
      const angle=yaw+side*(Math.PI-.52*open),reach=.69+open*.34;
      const strip=(along:number,height:number,w:number,h:number,length:number,color:number)=>{
        const i=this.fins.count++;
        this.pose.position.set(p.x+side*.83*c+.14*s+along*Math.sin(angle),height,
          p.z-side*.83*s+.14*c+along*Math.cos(angle));
        this.pose.rotation.set(0,angle,0);
        this.pose.scale.set(w,h,length);this.pose.updateMatrix();
        this.fins.setMatrixAt(i,this.pose.matrix);this.fins.setColorAt(i,this.tint.setHex(color));
      };
      strip(reach*.5,.78,.37,.45,reach+.17,0x251555);
      strip(reach*.52,1,.28,.11,reach,0xb861ff);
      strip(reach*.57,1.07,.115,.06,reach*.83,0xdbfaff);
      strip(reach+.18,.79,.23,.19,.35*open,0x77ffff);
    }
  }
  private tank(p:Point,hull:number,turret:number,lure:boolean,lift:number){
    const mesh=lure?this.lures:this.copies;
    const scale=lure?1.13:1;
    const sim=this.sim;
    let split=0;
    if(sim){
      const key=lure?'l'+this.lures.count:'c'+this.copies.count;
      const pulse=this.signals.get(key)??{on:false,at:-2,seen:0};
      const targeting=lure&&sim.enemies.some(e=>e.decoyPoint&&Math.hypot(e.decoyPoint.x-p.x,e.decoyPoint.z-p.z)<.35);
      const crossing=sim.bullets.some(b=>b.owner==='enemy'&&Math.abs(b.x-p.x)<.91&&Math.abs(b.z-p.z)<1);
      const on=targeting||crossing;
      if(on&&(!pulse.on||this.time-pulse.seen>.15)||crossing&&this.time-pulse.at>.32)pulse.at=this.time;
      pulse.on=on;pulse.seen=this.time;this.signals.set(key,pulse);
      split=Math.max(0,1-(this.time-pulse.at)/.27);
    }
    const base=this.surface?.(p.x,p.z)??0;
    const box=(side:number,h:number,f:number,x:number,y:number,z:number,a:number,light=false)=>{
      const batch=light?this.lamps:mesh;
      side+=split*.32*Math.sin(h*13+this.time*48);
      this.pose.position.set(p.x+scale*(side*Math.cos(a)+f*Math.sin(a)),base+h*lift,
        p.z+scale*(f*Math.cos(a)-side*Math.sin(a)));
      this.pose.rotation.y=a;this.pose.scale.set(x*scale,y*lift,z*scale);this.pose.updateMatrix();
      batch.setMatrixAt(batch.count++,this.pose.matrix);
    };
    if(split>0)for(let i=0;i<6;i++){
      const u=1-split;
      box((i%2?1:-1)*(.43+u*.75),.25+i*.2,Math.sin(i*3.8)*.44,.28*split,.09,.15,hull,true);
    }
    box(0,.55,0,1.12,.53,1.68,hull);
    for(const side of [-.68,.68]){
      box(side,.37,0,.32,.56,1.95,hull);
      box(side,.54,.99,.21,.15,.11,hull,true);
    }
    box(0,1.07,0,.96,.51,1.02,turret);
    box(0,1.11,.99,.19,.19,1.17,turret);
    box(0,1.11,1.54,.26,.23,.19,turret,true);
    box(0,1.35,-.15,.53,.06,.14,turret,true);
  }
  update(crew:Tank[],point:(t:Tank)=>Point,clock:number,reduced:boolean,now:number,sim?:import('./simulation').Simulation,surface?:import('./crossing-height').Surface){
    this.time=clock;this.sim=reduced?undefined:sim;this.surface=surface;
    for(const id of this.formations.keys()){
      if(!crew.some(t=>t.id===id&&t.role==='scout'&&t.hp>0&&!t.netInactive&&t.netPower&&t.kit?.wing))
        this.formations.delete(id);
    }
    for(const mesh of this.batches)mesh.count=0;
    for(const mesh of [this.copies,this.lures])mesh.material.uniforms.clock.value=reduced ? 0.76 : clock;
    for(const t of crew){
      if(t.role!=='scout'||t.hp<=0||t.netInactive)continue;
      const p=point(t),k=t.kit,f=k?.field;
      if(k?.dodge?.double){
        this.pose.rotation.y=0;
        this.pose.position.set(p.x,2,p.z);this.pose.scale.set(1,1.6,1);this.pose.updateMatrix();
        this.sparks.setMatrixAt(this.sparks.count++,this.pose.matrix);
      }
      if(k&&f&&f.until>now){
        const lift=reduced?1:Math.max(.05,Math.min(1,(now-(f.swap?.at??k.last))*6,(f.until-now)*4));
        this.tank(f,t.bodyAngle,t.angle,true,lift);
      }
      const phantom=k?.phantom;
      if(phantom&&phantom.until>now&&(!f||Math.hypot(f.x-phantom.x,f.z-phantom.z)>1.75))
        this.tank(phantom,t.bodyAngle,t.angle,true,1);
      if((t.netPower??0)<=0)continue;
      const wing=k?.wing;
      const open=reduced||!wing?1:Math.min(1,Math.max(0,(now-wing.start)*3.5),t.netPower!*3);
      this.projectors(p,t.bodyAngle,open*open*(3-2*open));
      if(wing){
        const lift=reduced?1:Math.max(.08,Math.min(1,(now-wing.start)*5,t.netPower!*4));
        this.flight(t.id,wing,clock,lift);
      }else{
        // Client prediction can show the first frame before the host sends the wing.
        for(const offset of echoes)this.tank(echoPosition(p,t.bodyAngle,offset),t.bodyAngle,t.angle,false,1);
      }
    }
    if(this.fins.instanceColor)this.fins.instanceColor.needsUpdate=true;
    for(const mesh of this.batches){
      mesh.visible=mesh.count>0;mesh.instanceMatrix.needsUpdate=true;
    }
  }
}
