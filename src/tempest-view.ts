import * as THREE from 'three';
import type { GameEvent,Point,Tank } from './simulation';
import type { Zone } from './skills';
import { NET } from './net/config';
import { powerDuration } from './roles';
import { TEMPEST } from './tempest';

const steel=0x202b55,brass=0xc47833,amber=0xffb325,warm=0xfff7bd,white=0xf1ffff;
const clamp=(x:number)=>Math.max(0,Math.min(1,x));
const ease=(x:number)=>{const u=clamp(x);return u*u*(3-2*u);};

// The centre stays translucent so that a tank can still be read under the cloud.
// Broken streaks taper off at the actual damage radius, including mastery bonuses.
const shade=new THREE.PlaneGeometry(2,2).rotateX(-Math.PI/2);
// Only the local driver needs the exact footprint. One batch draws up to three
// soft contact patches and two lanes, using the host's centre-to-centre widths.
function pathPreview(){
  return new THREE.InstancedMesh(shade,new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
    uniforms:{time:{value:0},strength:{value:0}},
    vertexShader:`varying vec2 p; varying float pad;
    void main(){
      p=position.xz;pad=instanceColor.r;
      gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
    }`,
    fragmentShader:`varying vec2 p; varying float pad; uniform float time,strength;
    void main(){
      float d=mix(abs(p.x),length(p),pad);
      float wave=sin(7.*p.y-time*3.)+.4*cos(11.*p.x+time*2.);
      float edge=(1.-smoothstep(.57+.09*wave,1.,d));
      float crack=mix(1.-smoothstep(.01,.09,abs(p.x-.09*wave)),
        pow(max(0.,cos(6.*atan(p.y,p.x+.00001)+wave)),12.),pad);
      vec3 tint=mix(vec3(.97,.48,.035),vec3(1.,.9,.53),crack);
      gl_FragColor=vec4(tint,edge*(.27+.35*crack)*strength);
    }`
  }),TEMPEST.capacity*2-1);
}
function shadow(){
  return new THREE.Mesh(shade,new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
    uniforms:{time:{value:0},cold:{value:0},power:{value:0},fade:{value:1}},
    vertexShader:`varying vec2 p;
    void main(){p=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 p; uniform float time,cold,power,fade;
    void main(){
      float d=length(p);
      float a=atan(p.y,p.x+.00001);
      float curls=sin(4.*a+7.*d-time*2.2)+.5*cos(7.*a-time*1.7-3.*d);
      float mist=smoothstep(.15,1.4,curls)*smoothstep(.08,.61,d);
      float glints=pow(max(0.,sin(11.*a+2.*d-time*1.4)),4.)*smoothstep(.7,.95,d);
      float mask=1.-smoothstep(.78+.047*curls,1.,d);
      vec3 dark=mix(vec3(.16,.07,.47),vec3(.02,.19,.46),cold);
      vec3 light=mix(vec3(.64,.48,1.),vec3(.32,.93,1.),cold);
      gl_FragColor=vec4(mix(dark,light,.56*mist+glints),fade*mask*(.26+.12*power+.14*mist+glints));
    }`
  }));
}

export class TempestView{
  private metal=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial(),NET.players*44);
  private light=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial({toneMapped:false}),NET.players*300);
  private mist=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),
    new THREE.MeshStandardMaterial({transparent:true,depthWrite:false,opacity:.67,flatShading:true}),NET.players*14);
  private ground=Array.from({length:NET.players},shadow);
  private preview=pathPreview();
  private flashes=new Map<number,{at:number;rods:Point[]}>();
  private pose=new THREE.Object3D();
  private color=new THREE.Color();
  private forward=new THREE.Vector3(0,0,1);
  private delta=new THREE.Vector3();
  private time=0;
  constructor(scene:THREE.Scene){
    this.metal.name='tempest-metal';this.light.name='tempest-light';this.mist.name='tempest-cloud';
    this.preview.name='tempest-path';
    for(const batch of [this.metal,this.light,this.mist,this.preview]){
      batch.frustumCulled=false;scene.add(batch);
    }
    for(const mesh of this.ground){mesh.name='tempest-shade';scene.add(mesh);}
    this.reset();
  }
  reset(){
    this.flashes.clear();
    this.metal.visible=this.light.visible=this.mist.visible=this.preview.visible=false;
    for(const m of this.ground)m.visible=false;
  }
  flash(e:GameEvent,clock:number){
    if(e.actorId===undefined||!e.impacts?.length||e.impacts.length>TEMPEST.capacity)return;
    this.flashes.set(e.actorId,{at:clock,rods:e.impacts});
  }
  private draw(batch:THREE.InstancedMesh,c:number){
    this.pose.updateMatrix();
    batch.setMatrixAt(batch.count,this.pose.matrix);
    batch.setColorAt(batch.count++,this.color.setHex(c));
  }
  private box(c:number,x:number,y:number,z:number,w:number,h:number,d:number,yaw=0,lit=false){
    this.pose.position.set(x,y,z);this.pose.rotation.set(0,yaw,0);this.pose.scale.set(w,h,d);
    this.draw(lit?this.light:this.metal,c);
  }
  private wire(c:number,x:number,y:number,z:number,bx:number,by:number,bz:number,size:number,lit=true){
    this.delta.set(bx-x,by-y,bz-z);
    const length=this.delta.length();
    if(length<.001)return;
    this.pose.position.set((x+bx)/2,(y+by)/2,(z+bz)/2);
    this.pose.scale.set(size,size,length+size*.32);
    this.pose.quaternion.setFromUnitVectors(this.forward,this.delta.normalize());
    this.draw(lit?this.light:this.metal,c);
  }
  private bolt(a:Point,y:number,b:Point,h:number,color:number,size:number,seed:number){
    let x=a.x,z=a.z,py=y;
    const phase=seed+Math.floor(this.time*12)*.95;
    for(let i=1;i<=7;i++){
      const u=i/7,amp=i===7?0:.21+.14*(i%2);
      const nx=a.x+(b.x-a.x)*u+amp*Math.sin(phase+i*4.5);
      const nz=a.z+(b.z-a.z)*u+amp*Math.cos(phase+i*2.9);
      const ny=y+(h-y)*u+amp*Math.sin(phase+i*2.2);
      this.wire(color,x,py,z,nx,ny,nz,size);
      this.wire(white,x+.07,py+.06,z+.07,nx+.07,ny+.06,nz+.07,size*.52);
      if(i===3||i===5)this.wire(color,nx,ny,nz,nx+.64*Math.cos(phase+i),ny-.6,nz+.64*Math.sin(phase+i),size*.4);
      x=nx;py=ny;z=nz;
    }
  }
  private storm(f:Zone,age:number,pulse:number,now:number,cold:boolean,still:boolean,n:number){
    const power=age<1.2?0:age<3?.5:1;
    const bloom=still?1:ease(age*5)*ease((f.until-now)*4);
    const c=cold?0x65ecff:0xad8aff;
    const mesh=this.ground[n],u=mesh.material.uniforms;
    mesh.visible=true;mesh.position.set(f.x,.13,f.z);mesh.scale.set(f.r,1,f.r);
    u.time.value=this.time;u.power.value=power;u.cold.value=Number(cold);u.fade.value=bloom;
    const high=5.3+power*.92;
    // Two banks of faceted vapour roll past each other. The front is open.
    for(let i=0;i<14;i++){
      const a=i*2.4+this.time*(i%2?.39:-.27);
      const r=Math.min(f.r*.52,2.65)*(.49+.5*(i%3)/2);
      this.pose.position.set(f.x+r*Math.cos(a)-.55,high+.33*Math.sin(3*a)+i%2*.4,f.z+r*Math.sin(a)-.6);
      this.pose.rotation.set(.15,a,.18);
      const width=(1.03+.2*(i%4))*bloom;
      this.pose.scale.set(width,width*(.45+.12*(i%2)),width*.83);
      this.draw(this.mist,cold?(i%2?0x496d99:0xa9eeff):(i%2?0x32267c:0xa58bff));
    }
    for(let i=0;i<30;i++){
      const a=this.time*.64+i*2.4;
      const progress=(i*.37+this.time*1.6)%1;
      const r=f.r*(.5+.5*progress)*(.6+(i%4)*.13);
      const x=f.x+r*Math.sin(a),z=f.z+r*Math.cos(a);
      const len=(cold?.22:.43)*bloom;
      this.wire(i%4?c:white,x,.26+3.8*(1-progress),z,x+len*.38,.26+3.8*(1-progress)+len,z-len*.45,cold?.096:.063);
    }
    // Flash on a real host pulse. Between strikes only the charged forks linger.
    const zap=still?.66:clamp((pulse-now-.32)*3);
    for(let i=0;i<(power===1?4:3);i++){
      const a=(still?0:Math.floor((age+.01)/.65))*2.4+i*2.1;
      const p={x:f.x+Math.cos(a)*f.r*.78,z:f.z+Math.sin(a)*f.r*.78};
      this.bolt({x:f.x+(p.x-f.x)*.45-.3,z:f.z+(p.z-f.z)*.45-.4},high,p,.23,
        cold?0x2373da:0x6130dc,(.14+zap*.12+power*.055)*bloom,i*4.4);
    }
    const d=f.drift;
    if(d&&!d.arrived&&!still){
      for(let i=1;i<7;i++){
        const t=i*.12;
        this.wire(c,f.x+(d.x-f.x)*t,high-t,f.z+(d.z-f.z)*t,
          f.x+(d.x-f.x)*(t+.07),high-t-.15,f.z+(d.z-f.z)*(t+.07),.19-.02*i);
      }
    }
  }
  // The two insulated arms rise with the power, then fold back onto the hull.
  private coil(t:Tank,p:Point,open:number,level:number){
    const c=Math.cos(t.bodyAngle),s=Math.sin(t.bodyAngle);
    for(const sign of [-1,1]){
      const x=p.x+sign*.94*c-.48*s,z=p.z-sign*.94*s-.48*c;
      const xx=x+sign*.62*c*open,zz=z-sign*.62*s*open;
      const h=1+1.12*open;
      this.wire(steel,x,.58,z,xx,h,zz,.38,false);
      this.box(brass,xx,h,zz,.52,.84,.46,t.bodyAngle);
      for(let i=0;i<3;i++)this.box(i<level?warm:0x7364e2,xx,h-.23+i*.22,zz,.6,.12,.54,t.bodyAngle,true);
      this.wire(amber,xx,h+.4,zz,xx,h+.77,zz,.15);
      if(level)this.wire(warm,xx,h+.73,zz,xx+.27*sign,h+.98,zz-.21,.081);
    }
  }
  private post(p:Point,height:number,local:boolean){
    const color=local?amber:0x69e8ff;
    const h=.73+2.11*height;
    this.box(steel,p.x,.21,p.z,.82,.31,.82,.71);
    this.box(brass,p.x,h*.5,p.z,.26,h,.26,.71);
    for(let i=0;i<3;i++)this.box(i===1?steel:color,p.x,h-.65+i*.23,p.z,.55,.14,.55,.71,i!==1);
    this.box(warm,p.x,h,p.z,.29,.39,.29,.71,true);
    for(const sign of [-1,1]){
      this.wire(steel,p.x,h-.45,p.z,p.x+sign*.42,h-.05,p.z-sign*.35,.14,false);
      this.wire(color,p.x+sign*.42,h-.05,p.z-sign*.35,p.x+sign*.42,h+.25,p.z-sign*.35,.13);
    }
  }
  private footprint(p:Point,from:Point|undefined,strength:number){
    const u=this.preview.material.uniforms;
    u.time.value=this.time;u.strength.value=strength;
    this.pose.position.set(p.x,.158,p.z);
    this.pose.rotation.set(0,0,0);
    this.pose.scale.set(TEMPEST.radius,1,TEMPEST.radius);
    this.draw(this.preview,0xffffff);
    if(!from)return;
    const dx=p.x-from.x,dz=p.z-from.z;
    this.pose.position.set(from.x+.5*dx,.16,from.z+.5*dz);
    this.pose.rotation.set(0,Math.atan2(dx,dz),0);
    this.pose.scale.set(TEMPEST.width,1,.5*Math.hypot(dx,dz));
    this.draw(this.preview,0x000000);
  }
  update(crew:Tank[],clock:number,still:boolean,point:(t:Tank)=>Point,now:number,local?:number){
    this.time=still?0:clock;
    this.preview.count=this.mist.count=this.light.count=this.metal.count=0;
    let n=0;
    for(const [id,e] of this.flashes)if(clock-e.at>.53)this.flashes.delete(id);
    for(const t of crew){
      if(t.role!=='artillery'||!t.kit||t.netInactive||t.hp<=0)continue;
      const f=t.kit.field,left=t.netPower??0,c=t.kit.circuit,flash=this.flashes.get(t.id);
      if(f&&f.until>now&&n<this.ground.length)this.storm(f,now-t.kit.last,t.kit.pulse,now,t.kit.spec===1,still,n++);
      const rods=flash?.rods??(left>0&&!c?.fired?c?.rods:undefined);
      if(left>0)this.coil(t,point(t),still?1:ease(Math.min(left,powerDuration(t)-left)*3),rods?.length??0);
      if(!rods)continue;
      const duration=flash?(clock-flash.at)/.53:0,localOwner=t.id===local;
      for(let i=0;i<rods.length;i++){
        const p=rods[i],a=rods[i-1],color=localOwner?amber:0x66d8ff;
        if(localOwner)this.footprint(p,a,flash?1.42*(1-duration):1);
        this.post(p,still?1:flash?1-ease(duration):ease((now-c!.rods[i].at)*5),localOwner);
        if(flash){
          const size=(still?.2:.36*(1-duration)+.06);
          this.bolt(p,still?5:7-duration*3,p,.24,color,size,i*2.5);
          if(a)this.bolt(a,1.12,p,1.12,color,size,i);
          for(let j=0;j<9;j++){
            const yaw=j*2.4,r=TEMPEST.radius*(still?.64:duration);
            const x=p.x+Math.sin(yaw)*r,z=p.z+Math.cos(yaw)*r;
            this.wire(warm,x,.22,z,x+.42*Math.sin(yaw),.44,z+.42*Math.cos(yaw),size*.48);
          }
        }else if(a){
          for(let j=0;j<10;j++){
            const u=j*.1,v=u+.06;
            this.wire(j===Math.floor(this.time*9)%10?warm:color,
              a.x+(p.x-a.x)*u,1.72,a.z+(p.z-a.z)*u,
              a.x+(p.x-a.x)*v,1.72,a.z+(p.z-a.z)*v,.12);
          }
        }
      }
    }
    for(;n<this.ground.length;n++)this.ground[n].visible=false;
    for(const batch of [this.metal,this.light,this.mist,this.preview]){
      batch.visible=batch.count>0;
      if(batch.visible){batch.instanceMatrix.needsUpdate=true;batch.instanceColor!.needsUpdate=true;}
    }
  }
}
