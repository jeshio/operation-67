import * as THREE from 'three';
import { BALANCE, CONFIG } from './config';
import { SOUND_WAVE } from './eclipse';
import type { Hazard } from './simulation';

const common=`
  attribute vec4 zone;
  attribute float wave;
  uniform float floorHeight;
  varying vec2 point;
  varying vec3 state;
  uniform bool still;
`;
const palette=`
  varying vec2 point;
  varying vec3 state;
  uniform bool still;
  const vec3 black=vec3(.048,.002,.048);
  const vec3 red=vec3(1.,.026,.061);
  const vec3 gold=vec3(1.,.47,.038);
  const vec3 white=vec3(1.,.973,.74);
  const float tau=6.2831853;
  float line(float d,float w,float aa){return 1.-smoothstep(w-aa,w+aa,abs(d));}
`;

// X on the seal follows screen-right, so the eye reads horizontally.
const sealVertex=common+`
void main(){
  point=position.xz*1.14;
  state=vec3(zone.zw,wave);
  float scale=wave>.5?1.64:1.;
  vec2 ground=zone.xy+mat2(.76083,-.64891,.64891,.76083)*point*zone.z*scale;
  gl_Position=projectionMatrix*viewMatrix*vec4(ground.x,max(.115,floorHeight),ground.y,1.);
}`;
const sealFragment=palette+`
void main(){
  float r=length(point),angle=atan(point.y,point.x+.00001);
  float aa=clamp(fwidth(r)*.62,.007,.063);
  float delay=state.y;
  bool pulse=state.z>.5;
  float urgency=1.-smoothstep(.0,1.25,delay);
  float t=still?0.:delay;
  float spin=angle+(pulse?-t:t)*.46;
  float digit=abs(fract(spin*12./tau+.5)-.5);
  float trim=line(r-1.,.086,aa);
  float rim=line(r-1.,.036,aa);
  float inset=line(r-.805,.021,aa);
  float tooth=1.-smoothstep(.12,.12+aa,digit*.52+abs(r-.86));
  float arc=step(.16,fract(angle*6./tau-t*.42));
  vec3 heat=pulse?(state.z>1.5?vec3(1.,.11,.36):gold):red;
  vec3 col=mix(black,heat,.12+.17*urgency+.25*inset);
  float opacity=(1.-smoothstep(.9,1.,r))*(.62+urgency*.19);
  if(pulse){
    // Outward-pointing sound marks at the fixed point of emission.
    float echo=still?.62:fract(-delay*1.88);
    float band=line(r-.28-.6*echo,.044,aa);
    float rays=line(digit-.26*(.98-r)*6.,.062,aa)*smoothstep(.61,.8,r);
    col=mix(col,heat,max(band*.92,rays));
  }else{
    float lid=still?.92:.12+.88*smoothstep(.03,.52,delay);
    vec2 p=point/vec2(.73,.51*lid);
    float eye=p.x*p.x+abs(p.y);
    float open=1.-smoothstep(.93,1.05,eye);
    float lens=length(point);
    float iris=line(lens,.27,aa);
    float slit=line(point.x,.076-.05*min(1.,lens*4.),aa);
    vec3 gaze=mix(red,white,iris);
    gaze=mix(gaze,black,slit);
    col=mix(col,black,line(eye-1.,.17,.09));
    col=mix(col,gaze,open);
    opacity=max(opacity,open);
    // Keep the outside boundary fixed while the inner countdown contracts.
    float scan=line(r-(.82-.7*urgency),.034,aa);
    col=mix(col,gold,scan*.71);
    if(delay<=0.){
      float split=abs(fract(angle*9./tau+.12*sin(14.*r+angle*5.))-.5);
      float crack=line(split,.08,aa);
      col=mix(red,white,max(crack,1.-smoothstep(.05,.65,r)));
      opacity=(1.-smoothstep(.9,1.,r))*.9;
    }
  }
  col=mix(col,heat,max(inset*arc,tooth));
  col=mix(col,black,trim);
  col=mix(col,mix(heat,white,.21+.7*urgency),rim);
  col=mix(col,white,tooth*urgency);
  opacity=max(opacity,max(trim,max(tooth,inset*arc)));
  #ifdef OCCLUDED
    opacity=.79*max(rim,tooth);
  #endif
  gl_FragColor=vec4(col,opacity);
}`;

// A narrow strip follows the simulated radius. Its width is in world units,
// never a percentage of the radius. The inside of a passed wave stays clear.
const frontVertex=common+`
varying vec2 ground;
void main(){
  float band=(length(position.xz)-.5)*4.4-1.34;
  point=normalize(position.xz)*(zone.z+band);
  state=vec3(zone.zw,wave);
  ground=zone.xy+point;
  gl_Position=projectionMatrix*viewMatrix*vec4(ground.x,max(.14,floorHeight),ground.y,1.);
}`;
const frontFragment=palette+`
uniform float halfWidth;
uniform vec2 bounds;
varying vec2 ground;
void main(){
  float d=length(point)-state.x;
  float aa=clamp(fwidth(d)*.58,.018,.14);
  float t=still?0.:-state.y;
  float a=atan(point.y,point.x+.00001);
  float teeth=pow(.5+.5*cos(a*48.+sin(13.*a)),5.);
  float noise=sin(point.x*5.-t*9.)*sin(point.y*4.+t*11.);
  float bolt=.085*noise+.055*sin(23.*a+t*6.);
  float crest=line(d-bolt,.095,aa);
  float fire=line(d-bolt,.33,aa+.09);
  float outline=line(d,halfWidth,aa);
  float filament=line(d-.4,.032,aa);
  float wake=line(d+.88+.21*teeth+.07*noise,.036,aa);
  float fangs=line(d+.3,.2+.39*teeth,aa);
  vec3 ember=state.z>1.5?vec3(1.,.11,.36):gold;
  vec3 col=mix(black,red,.82*max(fire,fangs));
  col=mix(col,ember,max(.86*fire,filament));
  col=mix(col,white,max(crest,.54*filament));
  col=mix(col,red,wake);
  float opacity=max(outline,max(.85*fangs,.69*wake));
  #ifdef OCCLUDED
    opacity=.77*max(crest,fire);
  #endif
  vec2 edge=abs(ground)-bounds;
  gl_FragColor=vec4(col,opacity*(1.-smoothstep(.0,1.3,max(edge.x,edge.y))));
}`;

// Faceted fangs emerge only during the host's impact interval.
function fangs(){
  const vertices:number[]=[];
  for(let i=0;i<9;i++){
    const angle=i*Math.PI*2/9,x=Math.cos(angle),z=Math.sin(angle);
    const height=1.04+.48*Math.cos(i*2.7);
    for(let j=0;j<5;j++){
      for(const k of [j+1,j]){
        const a=k*Math.PI*2/5;
        vertices.push(.72*x+.21*Math.cos(a),0,.72*z+.21*Math.sin(a));
      }
      vertices.push(.44*x,height,.44*z);
    }
  }
  return new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
}
const fangVertex=common+`
void main(){
  float age=clamp(-zone.w/.24,0.,1.);
  float rise=smoothstep(.0,.32,age)*(1.-smoothstep(.57,1.,age));
  point=vec2(position.y,age);
  state=vec3(float(gl_VertexID/3%5),0.,0.);
  vec3 world=vec3(zone.x,max(.12,floorHeight),zone.y)+position*zone.z*vec3(1.,rise,1.);
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`;
const fangFragment=palette+`
void main(){
  vec3 obsidian=mix(black,red,.04+.57*step(3.,state.x));
  vec3 col=mix(gold,obsidian,smoothstep(.0,.47,point.x));
  col=mix(col,red,smoothstep(.79,1.31,point.x));
  gl_FragColor=vec4(col,.94*(1.-smoothstep(.72,1.,point.y)));
}`;

function batch(scene:THREE.Scene,name:string,source:THREE.BufferGeometry,vertexShader:string,fragmentShader:string){
  const geometry=new THREE.InstancedBufferGeometry();
  const zone=new THREE.InstancedBufferAttribute(new Float32Array(BALANCE.hazards*4),4).setUsage(THREE.DynamicDrawUsage);
  const wave=new THREE.InstancedBufferAttribute(new Float32Array(BALANCE.hazards),1).setUsage(THREE.DynamicDrawUsage);
  geometry.setIndex(source.getIndex());
  geometry.setAttribute('position',source.getAttribute('position'));
  geometry.setAttribute('zone',zone);geometry.setAttribute('wave',wave);
  const uniforms={still:{value:false},floorHeight:{value:0},halfWidth:{value:SOUND_WAVE.halfWidth},
    bounds:{value:new THREE.Vector2(CONFIG.arena.halfWidth,CONFIG.arena.halfDepth)}};
  const material=new THREE.ShaderMaterial({vertexShader,fragmentShader,uniforms,transparent:true,depthWrite:false,toneMapped:false});
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name=name;mesh.visible=mesh.frustumCulled=false;
  mesh.renderOrder=6;scene.add(mesh);
  // Cover does not stop these attacks. Show only their hot outline behind
  // objects during a blackout, keeping the tank itself readable.
  const hidden=name==='eclipse-fangs'?undefined:new THREE.Mesh(geometry,new THREE.ShaderMaterial({
    vertexShader,fragmentShader,uniforms,defines:{OCCLUDED:1},transparent:true,
    depthFunc:THREE.GreaterDepth,depthWrite:false,toneMapped:false,
  }));
  if(hidden){
    hidden.renderOrder=mesh.renderOrder;hidden.frustumCulled=hidden.visible=false;
    mesh.add(hidden);
  }
  let count=0;
  return {
    bounds:uniforms.bounds.value,
    add(h:Hazard,kind=0){
      if(count>=BALANCE.hazards)return;
      zone.setXYZW(count,h.x,h.z,h.radius,h.delay);
      wave.setX(count++,kind);
    },
    flush(reduced:boolean,dim:boolean,floorHeight:number){
      uniforms.floorHeight.value=floorHeight;
      if(hidden)hidden.visible=dim&&count>0;
      uniforms.still.value=reduced;
      mesh.visible=count>0;
      geometry.instanceCount=count;
      if(count)zone.needsUpdate=wave.needsUpdate=true;
      count=0;
    },
  };
}

export class EclipseHazards {
  private seals;
  private fronts;
  private spikes;
  count=0;
  constructor(scene:THREE.Scene){
    this.seals=batch(scene,'eclipse-seals',new THREE.PlaneGeometry(2,2).rotateX(-Math.PI/2),sealVertex,sealFragment);
    this.fronts=batch(scene,'eclipse-fronts',new THREE.RingGeometry(.5,1,160).rotateX(-Math.PI/2),frontVertex,frontFragment);
    this.spikes=batch(scene,'eclipse-fangs',fangs(),fangVertex,fangFragment);
  }
  update(hazards:readonly Hazard[],reduced:boolean,dim=false,bounds:{halfWidth:number;halfDepth:number}=CONFIG.arena,floorHeight=0){
    this.fronts.bounds.set(bounds.halfWidth,bounds.halfDepth);
    this.count=0;
    for(const h of hazards){
      if(h.kind!=='circle')continue;
      this.count++;
      if(h.ring){
        const short=h.radius+h.life*SOUND_WAVE.speed<SOUND_WAVE.bell;
        if(h.delay>0)this.seals.add(h,short?2:1);
        else this.fronts.add(h,short?2:1);
      }else{
        this.seals.add(h);
        if(h.delay<=0&&!reduced)this.spikes.add(h);
      }
    }
    this.seals.flush(reduced,dim,floorHeight);this.fronts.flush(reduced,dim,floorHeight);this.spikes.flush(reduced,false,floorHeight);
  }
  reset(){this.update([],false);}
}
