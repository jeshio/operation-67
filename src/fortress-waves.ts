import * as THREE from 'three';
import { frontIntensity, frontLifetime, frontRadius, maxFronts, travelTime, type FortressFront } from './fortress-front';
const clamp=(x:number)=>Math.min(1,Math.max(0,x));
const tau=Math.PI*2;
const hash=(i:number)=>{const n=Math.sin(173.71*i+14.2)*7654.54;return n-Math.floor(n);};
const frontGeometry=new THREE.PlaneGeometry(2,2,80,80).rotateX(-Math.PI/2);

// The same travelling crest bends the textured playing surface and lifts the
// light above it. Short wavelengths break up the edge without changing range.
function front(){
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
    uniforms:{reach:{value:0},edge:{value:0},lift:{value:0},heat:{value:0},fade:{value:0},power:{value:0},intensity:{value:1}},
    vertexShader:`
      uniform float reach,edge,lift;
      varying vec2 local;
      void main(){
        local=position.xz*(reach+1.6);
        float u=(length(local)-edge)*.69;
        float y=lift*pow(max(0.,1.-u*u),2.);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(local.x,.075+y,local.y,1.);
      }`,
    fragmentShader:`
      varying vec2 local;
      uniform float reach,edge,heat,fade,power,intensity;
      float random(float p){return fract(sin(p*34.72)*571.29);}
      float jagged(float p,float seed){
        float k=floor(p)+seed*73.;
        return mix(random(k),random(k+1.),fract(p))-.5;
      }
      void main(){
        float r=length(local);
        float angle=atan(local.y,local.x);
        float sector=(angle+3.141593)*2.546479;
        float seed=floor(sector);
        float jag=jagged(sector*6.,1.)*.48+jagged(sector*14.,2.)*.21;
        float d=r-edge+jag;
        float rim=1.-smoothstep(.025,.16+.18*intensity,abs(d));
        float mist=1.-smoothstep(.0,.65+.73*intensity,abs(d+.22));
        float streak=.55+.45*sin(angle*83.+sin(angle*19.)*3.);
        float fire=heat*(rim+mist*(.55+.28*streak));
        // Branching fissures trail the front and cool to charcoal.
        float v=random(seed+4.);
        float bend=jagged(r*1.12,seed)*.54+jagged(r*3.2,seed)*.23;
        float path=(fract(sector)-.29-.42*v)*r*.3927+bend;
        float fork=r-reach*(.25+.32*random(seed+5.));
        float split=path+fork*sign(v-.5)*.69+jagged(r*2.5,seed+14.)*.35;
        float width=.06*intensity*max(.1,1.-.6*r/reach);
        float line=1.-smoothstep(.006,width+.021,abs(path));
        float branch=(1.-smoothstep(.0,width,abs(split)))*step(.0,fork)*(1.-smoothstep(.38,1.65,fork));
        float crack=max(branch,line)*smoothstep(1.3+v,2.5+v,r)
          *(1.-smoothstep(.45+.42*random(seed+3.),.98,r/max(.1,edge)));
        float burst=heat*(1.-smoothstep(.0,2.8,edge))*(1.-smoothstep(.0,4.,r));
        float scorch=(1.-smoothstep(.25,1.,r/reach))*smoothstep(.1,1.,edge-r);
        vec3 tint=mix(vec3(.025,.76,1.),vec3(1.,.36,.035),power);
        vec3 c=mix(vec3(.049,.084,.135),tint,clamp(fire+crack*heat*.7+burst,0.,1.));
        c=mix(c,vec3(1.,.99,.86),clamp((rim+.27*mist)*heat+burst,0.,1.));
        float a=fade*clamp(fire+burst+(crack*.91+scorch*.37)*intensity,0.,1.);
        gl_FragColor=vec4(c,a);
      }`,
  });
  const mesh=new THREE.Mesh(frontGeometry,material);
  mesh.frustumCulled=false;mesh.visible=false;mesh.renderOrder=2;
  mesh.name='fortress-shock';
  return {mesh,edge:0,lift:0};
}
type Surface=THREE.Mesh<THREE.PlaneGeometry>;
const chunks=64;
const rock=new THREE.DodecahedronGeometry(1);
const stone=new THREE.MeshStandardMaterial({flatShading:true,roughness:1});
const spark=new THREE.MeshBasicMaterial({toneMapped:false});
const cloud=new THREE.IcosahedronGeometry(1,0);
const colors=new THREE.BufferAttribute(new Float32Array(cloud.attributes.normal.count*3),3);
for(let i=0;i<colors.count;i++){
  const light=.72+.26*cloud.attributes.normal.getY(i);
  colors.setXYZ(i,light,light,light);
}
cloud.setAttribute('color',colors);
const fire=new THREE.Color(1.8,.17,.006),ice=new THREE.Color(.014,.82,1.85),ash=new THREE.Color(0x69737f);
const incandescent=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});

export class FortressWaves {
  private waves=Array.from({length:maxFronts},front);
  private debris=new THREE.InstancedMesh(rock,stone,maxFronts*chunks);
  private sparks=new THREE.InstancedMesh(new THREE.BoxGeometry(),spark,maxFronts*chunks);
  private plume=new THREE.InstancedMesh(cloud,incandescent,maxFronts*36);
  private batches=[this.debris,this.sparks,this.plume];
  private obj=new THREE.Object3D();
  private color=new THREE.Color();
  private surface?:Surface;
  private flat?:THREE.PlaneGeometry;
  private grids=new WeakMap<THREE.PlaneGeometry,THREE.PlaneGeometry>();


  constructor(scene:THREE.Scene){
    for(const w of this.waves)scene.add(w.mesh);
    this.plume.name='fortress-blast';this.debris.name='fortress-rubble';this.sparks.name='fortress-embers';
    for(const mesh of this.batches){
      mesh.frustumCulled=false;mesh.visible=false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);scene.add(mesh);
    }
  }
  reset(){
    for(const w of this.waves)w.mesh.visible=false;
    for(const m of this.batches){m.visible=false;m.count=0;}
    this.restore();
  }
  private restore(){
    if(this.surface&&this.flat)this.surface.geometry=this.flat;
    this.surface=undefined;this.flat=undefined;
  }
  private deform(surface:Surface){
    if(surface!==this.surface){
      this.restore();this.surface=surface;this.flat=surface.geometry;
      // Preserve the footprint and undeformed heights of sculpted districts.
      let grid=this.grids.get(this.flat);
      if(!grid){
        grid=this.flat.attributes.position.count>4?this.flat.clone():new THREE.PlaneGeometry(1,1,128,96);
        this.grids.set(this.flat,grid);
      }
      surface.geometry=grid;
    }
    const grid=surface.geometry,pos=grid.attributes.position;
    const base=this.flat!.attributes.position;
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i)*surface.scale.x,z=-pos.getY(i)*surface.scale.y;
      let height=0;
      for(const w of this.waves){
        if(!w.mesh.visible||!w.lift)continue;
        const dx=x-w.mesh.position.x,dz=z-w.mesh.position.z;
        const u=(Math.sqrt(dx*dx+dz*dz)-w.edge)*.69;
        if(Math.abs(u)<1)height=Math.max(height,w.lift*(1-u*u)**2);
      }
      pos.setZ(i,height+(base.count===pos.count?base.getZ(i):0));
    }
    pos.needsUpdate=true;grid.computeVertexNormals();
  }
  update(fronts:readonly FortressFront[]|undefined,elapsed:number,still:boolean,mobile:boolean,surface?:Surface){
    for(const m of this.batches)m.count=0;
    let moving=false;
    for(let index=0;index<this.waves.length;index++){
      const w=this.waves[index],front=fronts?.[index];
      if(!front){w.mesh.visible=false;continue;}
      const age=elapsed-front.at,duration=travelTime(front.final);
      const fade=1-THREE.MathUtils.smoothstep(age,duration+.28,frontLifetime(front.final));
      if(fade<=0||age<0){w.mesh.visible=false;continue;}
      w.mesh.position.set(front.x,0,front.z);
      w.mesh.visible=true;
      w.edge=still?front.reach:frontRadius(front,age);
      const heat=1-THREE.MathUtils.smoothstep(age/duration,.78,1.18);
      const intensity=frontIntensity(front.final,front.peak);
      w.lift=still?0:1.06*intensity*heat*clamp(w.edge/2);
      const u=w.mesh.material.uniforms;
      u.reach.value=front.reach;u.edge.value=w.edge;u.fade.value=fade;
      u.intensity.value=intensity;
      u.lift.value=w.lift;u.heat.value=(still ? 0.52 : 1)*heat*Math.sqrt(intensity);u.power.value=Number(front.final);
      if(still)continue;
      moving||=w.lift>0;
      // Hot fragments expand in a short crown, cool and disperse as the wave overtakes them.
      const density=Math.min(1,.12+.52*intensity);
      const jets=Math.round((mobile?18:36)*density);
      const strength=.81*Math.sqrt(intensity);
      for(let i=0;i<jets;i++){
        const a=tau*(i+hash(i)*.66)/jets;
        const f=(age-.085*hash(i+20))/(.52+.32*hash(i+42));
        if(f<0||f>=1)continue;
        const radius=.88+strength*f*(3.35+hash(i+16)*4.1);
        const y=(.32+strength*(1.3+hash(i+4)*2.1)*Math.sin(f*2.72));
        const size=strength*(.33+.65*hash(i+96))*Math.sin(Math.PI*Math.sqrt(f));
        const p=w.mesh.position,o=this.obj;
        o.position.set(p.x+radius*Math.sin(a),y,p.z+radius*Math.cos(a));
        o.rotation.set(.45+f,a,i,'YXZ');
        o.scale.set(size*.87,size*1.13,size*1.36);o.updateMatrix();
        this.plume.setMatrixAt(this.plume.count,o.matrix);
        const cool=clamp((f-.16)*1.4+hash(i+8)*.24);
        if(front.final)this.color.setRGB(3.2,2.15,.81).lerp(fire,clamp(cool*1.7));
        else this.color.setRGB(1.74,2.13,2.9).lerp(ice,clamp(cool*1.7));
        this.plume.setColorAt(this.plume.count++,this.color.lerp(ash,clamp((cool-.59)*3)));
      }
      // Stone plates roll out from under the crest. Smaller fragments fly
      // higher and tip forward as they come down.
      const count=Math.round((mobile?32:chunks)*density);
      for(let i=0;i<count;i++){
        const a=tau*(i+hash(i)*.74)/count,x=Math.sin(a),z=Math.cos(a);
        const t=age-duration*(.04+.71*hash(i+100));
        const flight=.46+.53*hash(i+200),f=t/flight;
        if(f<0||f>=1)continue;
        const r=frontRadius(front,age-t);
        const size=Math.sqrt(intensity)*(.24+.39*hash(i+400))*Math.sin(f*Math.PI)**.5;
        const y=4*f*(1-f)*2.75*intensity*(.32+.68*hash(i+300));
        const offset=r+f*(1.2+hash(i+500)*1.65);
        const p=w.mesh.position,o=this.obj;
        o.position.set(p.x+x*offset,y+.14,p.z+z*offset);
        o.rotation.set(-f*4,a,f*2);o.scale.set(size,size*.48,size*.78);o.updateMatrix();
        this.debris.setMatrixAt(this.debris.count,o.matrix);
        this.debris.setColorAt(this.debris.count++,this.color.setHex(i%3===0?0x8eacba:0x354654));
        o.position.set(p.x+x*(offset+.65),y*1.42+.3,p.z+z*(offset+.65));
        o.rotation.set((f-.5)*2.6,a,0,'YXZ');o.scale.set(.08,.08,size*1.9);o.updateMatrix();
        this.sparks.setMatrixAt(this.sparks.count,o.matrix);
        this.sparks.setColorAt(this.sparks.count++,this.color.setHex(front.final?0xffbc41:0xacffff));
      }
    }
    for(const mesh of this.batches){
      mesh.visible=mesh.count>0;
      if(mesh.visible){mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor!.needsUpdate=true;}
    }
    if(moving&&surface)this.deform(surface);else this.restore();
  }
}
