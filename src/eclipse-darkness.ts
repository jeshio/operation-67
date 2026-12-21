import * as THREE from 'three';
import { CONFIG } from './config';
import type { Member } from './coop';
import { isHidden, type darkness } from './eclipse';
import { eyeTexture } from './eclipse-world';
import { NET } from './net/config';
import { repairRadius, fortressRadius } from './roles';
import type { Enemy, Point, Tank } from './simulation';
import { markedUntil } from './squad-support';
import { enemyModelScale } from './tank-shape';

const vertexShader=`
  uniform mat4 world, inverseProjection;
  varying vec2 screen;
  varying vec3 plane;
  void main(){
    screen=position.xy;
    gl_Position=vec4(screen,0.,1.);
    // Intersect the ray with turret height in homogeneous coordinates.
    // Defer the divide until after interpolation for a perspective lens.
    mat4 unproject=world*inverseProjection;
    vec4 p=unproject*gl_Position, d=unproject[2];
    plane=p.xzw*(.75*d.w-d.y)+d.xzw*(p.y-.75*p.w);
  }`;

const fragmentShader=`
  varying vec2 screen;
  varying vec3 plane;
  uniform vec4 beam, pools[${NET.players}], flashes[${NET.players}];
  uniform vec3 marks[${CONFIG.waves.maxActive}];
  uniform int crew, tagged;
  uniform float depth, comfort;
  float pool(vec2 delta,float r,float blur){
    return 1.-smoothstep(r-blur,r+blur,length(delta));
  }
  void main(){
    vec2 ground=plane.xy/max(.0001,plane.z);
    vec2 delta=ground-beam.xy;
    float along=dot(delta,beam.zw);
    float side=abs(dot(delta,vec2(-beam.w,beam.z)));
    float width=1.+max(0.,along)*(.29+.085*comfort);
    float cone=smoothstep(.15,2.,along)*(1.-smoothstep(8.,16.+comfort*2.,along));
    cone*=1.-smoothstep(width*.64,width*1.17,side);
    float light=cone*.94;
    vec3 glow=cone*vec3(.11,.069,.023);
    for(int i=0;i<${NET.players};i++){
      if(i>=crew)break;
      vec4 p=pools[i];
      float lit=pool(ground-p.xy,p.z,p.w>0.?1.05:1.55);
      light=max(light,lit);
      if(p.w>0.){
        float halo=pool(ground-p.xy,p.z+.22,1.63);
        glow+=halo*(p.w>1.?vec3(.012,.43,.21):vec3(.021,.13,.26));
      }
      vec4 f=flashes[i];
      if(f.w>0.){
        float blast=pool(ground-f.xy,f.z,f.z*.65)*f.w;
        light=max(light,blast);
        glow+=blast*vec3(.23,.105,.023);
      }
    }
    for(int i=0;i<${CONFIG.waves.maxActive};i++){
      if(i>=tagged)break;
      vec3 m=marks[i];
      float reveal=pool(ground-m.xy,m.z,1.14);
      light=max(light,reveal);
      glow+=reveal*vec3(.17,.05,.22);
    }
    // Close from the edges, with a thin oxblood penumbra. No flashing
    // and no moving edge in reduced motion mode.
    float edge=length(screen*vec2(.78,1.));
    float sweep=smoothstep(0.,.44,depth*1.8+edge-1.36);
    float cover=mix(sweep,depth,comfort);
    float rim=cover*(1.-cover)*.34+smoothstep(.72,1.24,edge)*.034;
    vec3 ink=vec3(.009+rim,.003,.018+rim*.25);
    float opacity=cover*mix(.989-.095*comfort,.10,light);
    gl_FragColor=vec4(ink+min(glow,vec3(.64)),opacity);
  }`;

type View={root:THREE.Group;turret:THREE.Group};
type Moment=NonNullable<ReturnType<typeof darkness>>;

/** One world-space light mask and one batch of eyes, both reused between nights. */
export class EclipseDarkness {
  private u={
    world:{value:new THREE.Matrix4()},inverseProjection:{value:new THREE.Matrix4()},
    depth:{value:0},comfort:{value:0},beam:{value:new THREE.Vector4()},
    crew:{value:0},pools:{value:Array.from({length:NET.players},()=>new THREE.Vector4())},
    flashes:{value:Array.from({length:NET.players},()=>new THREE.Vector4())},
    tagged:{value:0},marks:{value:Array.from({length:CONFIG.waves.maxActive},()=>new THREE.Vector3())},
  };
  private mask=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
    vertexShader,fragmentShader,uniforms:this.u,transparent:true,depthWrite:false,depthTest:false,toneMapped:false,
  }));
  private eyes:THREE.InstancedMesh<THREE.PlaneGeometry,THREE.MeshBasicMaterial>;
  private obj=new THREE.Object3D();
  private litAt=new Map<number,number>();
  constructor(scene:THREE.Scene,eye=eyeTexture()){
    this.eyes=new THREE.InstancedMesh(new THREE.PlaneGeometry(),new THREE.MeshBasicMaterial({
      map:eye,depthTest:false,depthWrite:false,transparent:true,toneMapped:false,
    }),CONFIG.waves.maxActive);
    this.mask.name='eclipse-blindness';this.eyes.name='eclipse-gaze';
    this.mask.frustumCulled=this.eyes.frustumCulled=false;
    this.mask.renderOrder=3;this.eyes.renderOrder=4;
    this.reset();scene.add(this.mask,this.eyes);
  }
  reset(){
    this.mask.visible=this.eyes.visible=false;
    this.litAt.clear();
  }

  update(moment:Moment,camera:THREE.Camera,focus:Point,friends:Tank[],enemies:Enemy[],
         views:ReadonlyMap<number,View>,members:readonly Member[],elapsed:number,still:boolean){
    const u=this.u;
    u.world.value=camera.matrixWorld;u.inverseProjection.value=camera.projectionMatrixInverse;
    u.depth.value=moment.depth;u.comfort.value=still?1:0;
    u.crew.value=u.tagged.value=0;
    const pilot=friends.find(t=>t===focus&&t.hp>0&&!t.netInactive)??friends.find(t=>t.hp>0&&!t.netInactive);
    if(!pilot){this.reset();return;}
    for(const t of friends){
      const v=views.get(t.id);
      if(t.netInactive||!v?.root.visible||t.hp<=0||u.crew.value>=NET.players)continue;
      const {x,z}=v.root.position,a=v.turret.rotation.y,dx=Math.sin(a),dz=Math.cos(a);
      if(t===pilot)u.beam.value.set(x,z,dx,dz);
      const dome=t.role==='guardian'&&(t.netPower??0)>0,repair=t.role==='engineer';
      const radius=dome?fortressRadius(t)+.55:repair?repairRadius(t):t===pilot?(still?4.6:3.55):2.55;
      const i=u.crew.value++;
      u.pools.value[i].set(x,z,radius,repair?2:dome?1:0);
      if(t.recoil>0)this.litAt.set(t.id,elapsed);
      const assault=t.role==='assault';
      const age=elapsed-(this.litAt.get(t.id)??-Infinity);
      const strength=THREE.MathUtils.clamp(1-age/(assault ? 0.46 : 0.18),0,1);
      u.flashes.value[i].set(x+dx*2,z+dz*2,assault?6:3.5,strength*(still ? 0.32 : assault ? 0.9 : 0.53));
    }
    if(!u.crew.value){this.reset();return;}
    this.mask.visible=true;
    const eyes=this.eyes,obj=this.obj;
    eyes.count=0;eyes.material.opacity=moment.depth*.96;
    for(const e of enemies){
      const v=views.get(e.id);
      if(!v?.root.visible||e.hp<=0||isHidden(e))continue;
      const {x,z}=v.root.position,scale=enemyModelScale(e.kind);
      if(members.some(m=>markedUntil(m,e.id)>elapsed)&&u.tagged.value<u.marks.value.length){
        u.marks.value[u.tagged.value++].set(x,z,2.4*scale);
        continue;
      }
      if(eyes.count>=CONFIG.waves.maxActive)break;
      const beam=u.beam.value,dx=x-beam.x,dz=z-beam.y,along=dx*beam.z+dz*beam.w;
      if(along>0&&along<12&&Math.abs(dx*beam.w-dz*beam.z)<.8+along*.25)continue;
      let lit=false;
      for(let i=0;i<u.crew.value;i++){
        const p=u.pools.value[i],f=u.flashes.value[i];
        if(Math.hypot(x-p.x,z-p.y)<p.z-.35||f.w>.55&&Math.hypot(x-f.x,z-f.y)<f.z){
          lit=true;break;
        }
      }
      if(lit)continue;
      obj.position.set(x,1.37*scale,z);
      obj.quaternion.copy(camera.quaternion);
      obj.scale.setScalar(1.7*Math.sqrt(scale));
      obj.updateMatrix();eyes.setMatrixAt(eyes.count++,obj.matrix);
    }
    eyes.visible=eyes.count>0;eyes.instanceMatrix.needsUpdate=true;
  }
}
