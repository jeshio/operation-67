import * as THREE from 'three';
import { cutaway } from './launch-fort';
import { CitadelRays } from './citadel-rays';
import { stroke } from './launch-sequence';
import { machine, orbitalKey } from './orbit-model';
import { ORBIT, orbitalWind, omegaCount } from './orbit';
import { OmegaView } from './omega-view';
import { localAngle } from './siege-shape';
import { brakeAge, PURSUIT, type Pair } from './omega-shape';
import type { Enemy, Point } from './simulation';

const tau=2*Math.PI,front=.708;
const one=(x:number)=>Math.min(1,Math.max(0,x));
const plane=new THREE.PlaneGeometry(2,2);
const plume=new THREE.CylinderGeometry(.8,.05,1,12,1,true).translate(0,-.5,0);
const shock=new THREE.RingGeometry(.965,1,80).rotateX(-Math.PI/2);
const shape=(fire:boolean)=>new THREE.ShaderMaterial({
  transparent:true,depthWrite:false,blending:fire?THREE.AdditiveBlending:THREE.NormalBlending,
  uniforms:{driver:{value:new THREE.Vector3()}},
  vertexShader:`
    uniform vec3 driver;
    varying vec2 p,offset;
    varying vec3 tint;
    varying float alpha;
    void main(){
      p=position.xy;
      tint=instanceColor;
      alpha=instanceMatrix[2][2];
      vec4 q=modelViewMatrix*instanceMatrix[3];
      q.xy+=vec2(p.x*instanceMatrix[0][0],p.y*instanceMatrix[1][1]);
      offset=q.xy-(viewMatrix*vec4(driver,1.)).xy;
      gl_Position=projectionMatrix*q;
    }`,
  fragmentShader:`
    varying vec2 p,offset;
    varying vec3 tint;
    varying float alpha;
    void main(){
      float d=length(p);
      float f=1.-smoothstep(0.,1.,d);
      float k=${fire?'f*f+f*.65*exp(-24.*abs(p.y))':'f*(.92+.08*sin(p.x*9.+sin(p.y*6.)))'};
      gl_FragColor=vec4(tint,k*alpha*smoothstep(1.4,3.5,length(offset)));
    }`,
});
const batch=(fire:boolean)=>{
  const mesh=new THREE.InstancedMesh(plane,shape(fire),160);
  mesh.setColorAt(0,new THREE.Color());
  mesh.frustumCulled=false;mesh.renderOrder=fire?5:4;
  return mesh;
};
const beam=new THREE.ShaderMaterial({
  transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,blending:THREE.AdditiveBlending,
  vertexShader:`varying vec2 p;
    void main(){p=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec2 p;
    void main(){
      float u=p.y;
      vec3 c=mix(vec3(.29,.12,.98),vec3(.34,.94,1.),u);
      c+=vec3(.56,.31,.0)*smoothstep(.61,1.,u);
      gl_FragColor=vec4(c,u*(.49+.42*u));
    }`,
});

// The atmosphere, exhaust, fragments and locks are functions of elapsed
// host ticks. No accumulated velocities or local timers on a rejoining peer.
export class OrbitView {
  root=new THREE.Group();
  private armor=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.44,metalness:.33});
  private running=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
  private active=this.running.clone();
  private driver=new THREE.Vector3();
  private battle?:OmegaView;
  private dock=new THREE.Group();
  private key=orbitalKey(this.armor,this.running);
  private pods=Array.from({length:4},(_,i)=>{
    const pod=machine(i,this.armor,this.running,this.active);
    const jets=pod.wings.map(wing=>{
      const jet=new THREE.Mesh(plume,beam);
      jet.renderOrder=2;wing.add(jet);
      jet.position.set(2.03,-1.74,0);
      return jet;
    });
    return {...pod,jets};
  });
  private haze=batch(false);
  private rays=new CitadelRays();
  private origin=new THREE.Vector3();
  private flare=batch(true);
  private shadow=new THREE.Mesh(plane,new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{strength:{value:0}},
    vertexShader:`varying vec2 p;
      void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 p;uniform float strength;
      void main(){
        float d=min(length(p)*1.35,length(vec2(max(0.,abs(p.x)-.6),p.y)*vec2(3.,2.4)));
        gl_FragColor=vec4(.04,.015,.12,strength*(1.-smoothstep(.62,1.,d)));
      }`,
  }));
  private ring=new THREE.Mesh(shock,new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,
    blending:THREE.AdditiveBlending,color:0xb5edff}));
  private matrix=new THREE.Matrix4();
  private tint=new THREE.Color();
  constructor(){
    for(const m of [this.armor,this.running,this.active])cutaway(m,this.driver);
    this.root.add(this.dock,this.shadow,this.haze,this.flare,this.ring,this.rays.mesh);
    this.dock.add(this.key.root,...this.pods.map(p=>p.root));
    this.shadow.rotation.set(-Math.PI/2,0,front,'YXZ');
  }
  private puff(group:typeof this.haze,x:number,y:number,z:number,r:number,color:number,a:number,h=r){
    if(a<=0||r<=0)return;
    this.matrix.makeScale(r,h,a).setPosition(x,y,z);
    group.setMatrixAt(group.count,this.matrix);
    group.setColorAt(group.count++,this.tint.setHex(color));
  }
  update(t:number,crew:number,center:Point,driver:Point,still:boolean,combat?:{pair:Pair;enemies:Enemy[];tick:number}){
    const {sin,cos,PI}=Math;
    const n=omegaCount(crew),clock=still?0:t;
    const enter=stroke(t,ORBIT.entry,ORBIT.dock-ORBIT.entry);
    const brake=orbitalWind(t),grab=stroke(t,ORBIT.dock,78);
    const open=stroke(t,ORBIT.split,146),lit=stroke(t,ORBIT.ignite-8,29);
    const atmospheric=stroke(t,ORBIT.entry,51)*(1-stroke(t,ORBIT.brake-17,61));
    const reach=1-enter,drift=still?0:reach*15;
    const loft=still?0:32*(1-stroke(t,ORBIT.entry-18,89));
    const y=7.27+loft+reach*(still?11:25)-(still?0:1.3*Math.sin(PI*stroke(t,ORBIT.dock-10,33)));
    this.driver.set(driver.x,.72,driver.z);
    this.root.position.set(center.x,0,center.z);
    this.haze.count=this.flare.count=0;
    if(this.battle)this.battle.root.visible=!!combat;
    if(combat){
      if(!this.battle){this.battle=new OmegaView();this.root.add(this.battle.root);}
      this.battle.root.position.set(-center.x,0,-center.z);
      this.battle.update(combat.pair,combat.tick,combat.enemies,still);
    }
    const drop=combat?stroke(t,ORBIT.ready+1,56):0;
    this.key.root.visible=drop<1;
    this.shadow.visible=drop<1;
    const sweep=still?0:37*(1-stroke(t,ORBIT.shadow,146));
    this.shadow.position.set(-.76*sweep,.127,.65*sweep);
    this.shadow.scale.set(16-5*enter,13-3*enter,1);
    this.shadow.material.uniforms.strength.value=.63*stroke(t,ORBIT.shadow,52)*(1-.73*grab);
    this.dock.visible=t>=ORBIT.entry;
    this.dock.position.set(-drift*.76,y,drift*.65);
    this.dock.rotation.set(still?0:.32*reach,front+(still?0:reach*1.34),still?0:-.47*reach,'YXZ');
    this.key.root.rotation.y=still?0:(grab-open)*PI/2;
    this.key.root.position.y=-1.54*open-12*drop;
    this.key.clamps.forEach((arm,i)=>{
      arm.rotation.x=-.98+1.21*stroke(t,ORBIT.brake+i*4,71)+.81*grab-.94*open;
    });
    this.armor.color.setRGB(1+.63*atmospheric,1-.53*atmospheric,1-.78*atmospheric);
    this.running.color.setScalar(.41+.59*brake+.4*grab);
    this.active.color.setScalar(.025+.97*lit);
    this.rays.begin(clock,still);
    const transfer=stroke(t,ORBIT.split+43,52)*(1-stroke(t,ORBIT.ignite+3,36));
    const hub=this.origin,top=y+this.key.root.position.y+2.3;
    this.rays.flare(hub,top,4.6,0xbe60ff,transfer);
    const suction=grab*(1-stroke(t,ORBIT.lock+10,40));
    if(suction)for(let i=0;i<4;i++){
      const r=6.65*(1-stroke(t,ORBIT.dock+14,104)),a=i*PI/2;
      const p={x:sin(a)*r,z:cos(a)*r};
      this.rays.shaft(p,4,hub,top,.72,0x9753ff,.88*suction);
      this.rays.flare(p,4.8,2.7,0xd976ff,suction);
    }
    this.pods.forEach(({root,wings,jets},i)=>{
      root.visible=i<n;
      if(i>=n)return;
      const angle=PI/2+tau*i/n+(n===4?PI/4:0);
      const spread=stroke(t,ORBIT.split+i*9,111);
      const r=5.84+spread*5.42;
      root.position.set(sin(angle)*r,.52+1.05*grab+spread*(.91-1.76*cos(angle))+.28*spread*sin(clock*.051+i*2),cos(angle)*r);
      root.rotation.set((still?0:.41*(1-enter))-.15*spread,angle-Math.atan2(sin(angle),cos(angle))*spread*.8,
        still?0:sin(spread*PI)*.23*(i%2?1:-1),'YXZ');
      root.scale.setScalar(1-.19*drop);
      if(combat){
        const {pair:q,enemies,tick}=combat,e=enemies[i],age=tick-q.since;
        const lost=q.lost[i]?stroke(tick,q.lost[i],51):0;
        const slam=i===0&&q.move==='slam'?stroke(age,11,30)-stroke(age,51,14):0;
        const rush=q.move==='scissors'?stroke(age,70,14)-stroke(age,110,8):
          !i&&q.move==='chase'?1-stroke(age,PURSUIT.boostTicks-6,12):slam;
        const hit=i===0&&q.move==='slam'?stroke(age,59,6)-stroke(age,65,22):0;
        const braking=i===0&&q.move==='chase'?brakeAge(age):0;
        const kick=still?0:stroke(braking,0,5)*(1-stroke(braking,5,PURSUIT.brake-5));
        const dx=e.x-center.x,dz=e.z-center.z;
        root.visible=lost<1;
        // World to dock space. Preserve the separation pose on the first tick.
        root.position.x+=(dx*cos(front)-dz*sin(front)-root.position.x)*drop;
        root.position.z+=(dx*sin(front)+dz*cos(front)-root.position.z)*drop;
        const altitude=2.08+slam*3.3-1.12*hit-5*lost+.36*kick+(still?0:.16*sin(clock*.07+i));
        root.position.y+=(altitude-y-root.position.y)*drop;
        root.rotation.y+=localAngle(e.angle-front-root.rotation.y)*drop;
        root.rotation.x+=drop*(.15+.12*rush-.09*e.recoil-.18*kick+.57*lost);
        root.rotation.z=drop*(i?1:-1)*(lost*1.48+(q.move==='stun' ? 0.19 : 0.045*rush));
        for(const [j,wing] of wings.entries()){
          wing.rotation.z=(j?1:-1)*drop*(.14+.16*rush+.32*lost+.29*kick);
          jets[j].scale.set(1.08,(1-drop)*6.2+drop*(1.68+1.38*rush+.22*sin(clock*.43+j)),1.08);
        }
        return;
      }
      const a=angle+front,b=root.rotation.y+front;
      const p={x:sin(a)*r-.73*sin(b),z:cos(a)*r-.73*cos(b)},h=y+root.position.y+2.38;
      this.rays.shaft(hub,top,p,h,.52,0x9545ff,transfer);
      this.rays.flare(p,h,2.6,i===0?0xff612b:i===1?0x41dfff:i===2?0xffb42d:0x9963ff,lit*.74);
      for(const [j,wing] of wings.entries()){
        const f=stroke(t,ORBIT.lock+i*7,79);
        wing.rotation.z=(j?1:-1)*(.54*(1-f)+.12*brake);
        wing.position.x=(j?1:-1)*(1.72+.67*f);
        const thrust=brake*1.2+f*(.49+.2*lit);
        jets[j].visible=thrust>.01;
        jets[j].scale.set(1.12,thrust*(9+.6*sin(clock*.38+2*i+j)),1.12);
      }
    });
    this.rays.end(this.origin);
    // Buried deck vents, then a radial dust front pushed by the engines.
    const sweepOut=stroke(t,ORBIT.brake,138);
    for(let i=0;i<(still?14:64);i++){
      const a=i*2.4,k=i%9/9;
      const u=still ? 0.46 : ((t+23*i)%157)/157;
      const r=3.1+4.8*k+u*1.6+(10+6*u)*sweepOut;
      const fade=stroke(t,4+i%32,46)*(1-stroke(t,ORBIT.brake+47,114));
      this.puff(this.haze,sin(a)*r,3+u*8*(1-sweepOut),cos(a)*r,2.25+u*3.9,
        i%3?0x354159:0x636378,fade*(still ? 0.51 : 0.5)*sin(u*PI));
      if(!still&&t<119){
        const q=one((t-i)/54),d=r+5.2*q;
        this.puff(this.flare,sin(a)*d,4+11*q*(1-q)+k*4,cos(a)*d,.24+k*.21,0xff7426,sin(q*PI),.55);
      }
      if(!still&&atmospheric){
        const p=sin(a)*6.3,trail=u*13;
        this.puff(this.flare,(p-drift-trail*.27)*.76+cos(a)*3.89,y+trail-1,
          -(p-drift-trail*.27)*.65+cos(a)*4.55,1.7*(1-u)+.54,i%2?0xff5325:0xffb039,
          atmospheric*(1-u),4.9);
      }
    }
    if(t>=ORBIT.entry&&drop<1){
      for(let i=0;i<32;i++){
        const a=i*2.4,q=still ? 0.5 : ((clock+i*19)%93)/93;
        const r=8+q*9;
        this.puff(this.haze,sin(a)*r,.46+q*1.44,cos(a)*r,2.6+3.1*q,0xd8dcff,
          brake*.62*sin(PI*q),1.45);
        if(!still){
          const u=one((t-ORBIT.dock-i*2)/87);
          const d=9-7*u;
          this.puff(this.flare,sin(a+u)*d,3+6*u,cos(a+u)*d,.35,0xb55aff,sin(PI*u),1.1);
        }
      }
      const flash=1-stroke(t,ORBIT.ignite,44);
      this.puff(this.flare,0,top,0,8,0xaa58ff,(.16+lit*(still ? 0.21 : flash*1.6))*grab*(1-drop),4);
      this.puff(this.flare,0,top,0,15,0x83eeff,lit*(still ? 0.14 : flash),.8);
    }
    const pulse=stroke(t,t<ORBIT.ignite?ORBIT.dock:ORBIT.ignite,58);
    this.ring.visible=!still&&pulse>0&&pulse<1;
    this.ring.position.y=3.6;
    this.ring.scale.setScalar(3+18*pulse);
    this.ring.material.opacity=.74*(1-pulse);
    for(const mesh of [this.flare,this.haze]){
      mesh.material.uniforms.driver.value.copy(this.driver);
      if(mesh.count)mesh.instanceMatrix.needsUpdate=mesh.instanceColor!.needsUpdate=true;
    }
  }
  dispose(){
    this.battle?.dispose();
    this.rays.dispose();
    for(const mesh of [this.flare,this.haze]){mesh.material.dispose();mesh.dispose();}
    for(const m of [this.armor,this.running,this.active,this.shadow.material,this.ring.material])m.dispose();
  }
}
