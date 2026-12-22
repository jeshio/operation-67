import { districtSurface } from './district-height';
import * as THREE from 'three';
import { fieldFor } from './arenas';
import { markerHeight } from './crossing-height';
import { BALANCE } from './config';
import type { Hazard, Simulation } from './simulation';
import { enemyModelScale, obstacleHitTime } from './tank-shape';
import { GUN, isSniperLine, SNIPER } from './weapons';

const scale=enemyModelScale('sniper');
const muzzleY=GUN.rootY+(GUN.turretY+GUN.y)*scale;
const capacity=BALANCE.hazards*4;
const clamp=(t:number)=>Math.min(1,Math.max(0,t));

// Use the locked ray rather than the driver's current position. Only solid cover
// ends the beam. A river, the driver and other enemies can all be pierced.
export function sniperRay(s:Simulation,h:Hazard){
  const dx=Math.sin(h.angle),dz=Math.cos(h.angle);
  let length=h.length;
  if(s.expedition){
    for(const edge of fieldFor(s.expedition.arena,s.expedition.operation&&s.wave).sides){
      const out=-dx*edge.nx-dz*edge.nz;
      if(out>0)length=Math.min(length,(h.x*edge.nx+h.z*edge.nz-edge.offset)/out);
    }
  }else{
    const {halfWidth:w,halfDepth:d}=s.arenaBounds;
    if(dx)length=Math.min(length,(Math.sign(dx)*w-h.x)/dx);
    if(dz)length=Math.min(length,(Math.sign(dz)*d-h.z)/dz);
  }
  length=Math.max(0,length);
  const end={x:h.x+dx*length,z:h.z+dz*length};
  let fraction=1;
  for(const o of s.obstacles){
    const t=obstacleHitTime(h,end,o,.12); // Same margin as Simulation.lineOfSight.
    if(t!==undefined)fraction=Math.min(fraction,t);
  }
  return {dx,dz,length:length*fraction,blocked:fraction<1};
}

// All four pieces share a single instanced draw. The footprint and lock lie
// on the ground, the elevated beam and flares face the camera.
const vertexShader=`
attribute vec3 origin;
attribute vec4 axis;
attribute vec4 effect;
varying vec2 p;
varying vec4 fx;
varying float span;
void main(){
  fx=effect;
  vec3 forward=vec3(axis.x,0.,axis.y);
  vec2 q=position.xy*2.*axis.zw;
  p=q;
  span=axis.z;
  vec4 centre=viewMatrix*vec4(origin,1.);
  vec3 projected=mat3(viewMatrix)*forward;
  vec2 dir=normalize(projected.xy);
  if(fx.x<1.5){
    centre.xyz+=projected*q.x+mat3(viewMatrix)*vec3(forward.z,0.,-forward.x)*q.y;
  }else{
    if(fx.x<2.5)centre.xyz+=projected*q.x;
    else centre.xy+=dir*q.x;
    centre.xy+=vec2(-dir.y,dir.x)*q.y;
  }
  gl_Position=projectionMatrix*centre;
}`;

const fragmentShader=`
uniform bool night;
uniform bool still;
varying vec2 p;
varying vec4 fx;
varying float span;
float soft(float d,float w,float aa){return 1.-smoothstep(w-aa,w+aa,d);}
float band(float x,float centre,float w,float aa){return soft(abs(x-centre),w,aa);}
void main(){
  float part=fx.x, t=fx.y, seed=fx.z, width=fx.w;
  bool fire=t>=1.;
  float age=clamp(t-1.,0.,1.);
  float charge=min(1.,t);
  float motion=still?0.:t;
  float fade=still?1.:1.-smoothstep(.48,1.,age);
  float x=p.x+span,y=abs(p.y),r=length(p);
  float aa=clamp(.47*max(length(dFdx(p)),length(dFdy(p))),.012,.12);
  vec3 ink=night?vec3(.055,.0,.04):vec3(.18,.014,.22);
  vec3 signal=night?vec3(1.,.28,.045):vec3(1.,.06,.21);
  vec3 plasma=night?vec3(1.,.047,.015):vec3(.73,.21,1.);
  vec3 rim=night?vec3(1.,.58,.12):vec3(1.,.38,.83);
  vec3 white=night?vec3(1.,.99,.74):vec3(1.,.98,1.);

  if(part<.5){
    // Ground contact stays readable on both ice and asphalt.
    float field=soft(y,width,aa);
    float edge=band(y,width,.037,aa);
    float u=abs(fract((x-3.8*motion)/1.44)-.5);
    float broken=soft(u,.22+.24*charge,aa);
    float tick=abs(fract((x+y*1.25-motion*8.)/3.2)-.5)*3.2;
    float arrow=soft(tick,.073,aa)*soft(y,.54,aa);
    float line=soft(y,.046+.035*charge,aa);
    float glow=soft(y,.54,.49);
    float alpha=max(field*.22+glow*.23,max(edge*broken,max(arrow,line)));
    vec3 col=mix(ink,signal,clamp(.44+field*.25+line*.35+edge*.43,0.,1.));
    col=mix(col,white,arrow*.91);
    if(fire){
      col=mix(ink,plasma,.32+.44*field);
      alpha=(.28*glow+.41*field+.15*edge)*fade;
    }
    gl_FragColor=vec4(col,alpha);
    return;
  }
  if(part<1.5){
    // Hold on the original lock, even after the player dodges.
    float radius=still?1.65:1.55+.79*(1.-charge)*(1.-charge);
    vec2 a=abs(p);
    float minor=min(a.x,a.y),major=max(a.x,a.y);
    float arc=band(r,radius,.066,aa)*smoothstep(.11,.25,minor);
    float tab=band(major,radius+.09,.38,aa)*soft(minor,.089,aa);
    float ticks=band(r,radius+.24,.055,aa)*soft(abs(a.x-a.y),.16,aa);
    float backing=band(r,radius,.158,aa)*smoothstep(.09,.2,minor);
    float hot=max(arc,max(tab,ticks));
    vec3 col=mix(ink,signal,hot);
    float locked=smoothstep(.72,.99,charge);
    col=mix(col,white,max(max(ticks,tab)*.95,arc*locked*.79));
    gl_FragColor=vec4(col,max(max(hot,backing*.91),band(r,radius,.26,.23)*.22));
    return;
  }
  if(part<2.5){
    // An instantaneous discharge, with two ionised filaments peeling off the core.
    float envelope=sin(3.141593*clamp(x/(2.*span),0.,1.));
    float wave=sin(x*3.1-motion*14.+seed);
    float coil=.22*sin(x*2.7-motion*12.)+.066*wave+.046*sin(x*15.+seed);
    float bend=still?0.:coil*envelope*(.7+age*2.);
    float fork=abs(y-abs(bend));
    float halo=soft(y,.47,.44);
    float core=soft(y,.044+charge*.018,aa);
    if(!fire){
      float shine=soft(y,.16,.15);
      vec3 col=mix(signal,white,core*(.56+.39*charge));
      gl_FragColor=vec4(col,max(.26*halo*charge,max(.78*shine,core)));
      return;
    }
    float energy=still?.66:1.-age;
    float shaft=soft(y,.13+.18*energy,aa);
    float spine=soft(y,.062+.087*energy,aa);
    float wire=soft(fork,.046,aa);
    float fringe=band(y,.33+.15*energy+.26*bend,.025,aa);
    float stripe=soft(abs(x-2.*span*age),.56,.54);
    vec3 col=mix(ink,plasma,.28+.69*shaft);
    col=mix(col,rim,max(wire,fringe*.78));
    col=mix(col,white,max(spine,shaft*energy*.73));
    if(night)col=mix(col,ink,soft(y,.045,aa)*.85);
    float alpha=max(max(shaft,wire),max(fringe*.85,.86*halo));
    gl_FragColor=vec4(mix(col,white,still?0.:stripe*halo*.55),alpha*fade);
    return;
  }
  // Diffraction at the lens, followed by a shock ring and fragments at contact.
  bool impact=part>3.5;
  float power=fire?(1.-age):(.2+.74*charge*charge);
  float a=atan(p.y,p.x+.00001);
  float star=soft(y+abs(p.x)*.063,.138*power,aa)*soft(abs(p.x),2.1*power,aa);
  star=max(star,soft(abs(p.x)+y*.119,.16*power,aa)*soft(y,1.45*power,aa));
  float radius=fire?.33+sqrt(age)*(impact?1.24:1.64):.98-.48*charge;
  float d=length(vec2(p.x*(impact?1.:1.65),p.y));
  float ring=band(d,radius,.056,aa)*smoothstep(-.7,.0,cos(a*4.+seed+motion*6.));
  float ray=pow(max(0.,cos(11.*a+sin(a*5.)+seed)),12.);
  float sparks=fire?ray*soft(abs(r-radius),.33,aa):0.;
  if(impact){
    // Fragments fan back from the struck face, away from the hidden side.
    float turn=atan(p.y,-p.x+.00001);
    float index=floor(turn*5.+.5);
    float jitter=fract(sin(index*73.24+seed+1.)*167.1);
    float angle=index*.2+.085*(jitter-.5);
    float speed=.67+1.49*jitter;
    float along=-p.x*cos(angle)+p.y*sin(angle);
    float side=p.x*sin(angle)+p.y*cos(angle);
    float grit=soft(abs(side),.033+.022*jitter,aa)*band(along,.25+speed*sqrt(age),.32*(1.-age),aa);
    sparks=max(grit*(1.-smoothstep(1.38,1.56,abs(turn))),sparks*.51);
    ring*=.36;
  }
  float glow=soft(r,.69*power,.56);
  float centre=soft(r,.37*power,aa);
  vec3 col=mix(ink,fire?plasma:signal,clamp(glow+.48*ring+.15,0.,1.));
  col=mix(col,rim,max(ring,sparks));
  col=mix(col,white,max(centre,max(star,sparks)));
  gl_FragColor=vec4(col,fade*max(max(ring*.92,max(star,sparks)),max(centre,.86*glow)));
}`;

function attribute(size:number){
  return new THREE.InstancedBufferAttribute(new Float32Array(size*capacity),size).setUsage(THREE.DynamicDrawUsage);
}

export class SniperEffects {
  private origin=attribute(3);
  private axis=attribute(4);
  private effect=attribute(4);
  private mesh:THREE.Mesh<THREE.InstancedBufferGeometry,THREE.ShaderMaterial>;
  count=0;

  constructor(scene:THREE.Scene){
    const quad=new THREE.PlaneGeometry(),geometry=new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position',quad.getAttribute('position'));
    geometry.setIndex(quad.getIndex());
    geometry.setAttribute('origin',this.origin);
    geometry.setAttribute('axis',this.axis);
    geometry.setAttribute('effect',this.effect);
    const material=new THREE.ShaderMaterial({vertexShader,fragmentShader,
      uniforms:{night:{value:false},still:{value:false}},transparent:true,depthWrite:false,toneMapped:false,
    });
    this.mesh=new THREE.Mesh(geometry,material);
    this.mesh.name='sniper-effects';
    this.mesh.renderOrder=7;
    this.mesh.frustumCulled=false;
    scene.add(this.mesh);
    this.reset();
  }

  reset(){
    this.mesh.visible=false;
    this.count=this.mesh.geometry.instanceCount=0;
  }

  update(s:Simulation,still:boolean,dim:boolean){
    this.reset();
    const surface=districtSurface(s.expedition?.arena,s.districtField);
    let i=0;
    for(const h of s.hazards){
      if(!isSniperLine(h)||this.count>=BALANCE.hazards)continue;
      const {dx,dz,length,blocked}=sniperRay(s,h);
      if(length<.01)continue;
      const shooter=s.enemies.find(e=>e.id===h.source);
      const firing=h.delay<=0;
      const progress=firing?1+clamp(1-h.life/SNIPER.duration):Math.min(.999,clamp(1-h.delay/SNIPER.charge));
      const tip=Math.min(length,SNIPER.tip*scale);
      const add=(part:number,at:number,y:number,w:number,d:number)=>{
        const x=h.x+at*dx,z=h.z+at*dz;
        this.origin.setXYZ(i,x,markerHeight(surface,x,z,w,y),z);
        this.axis.setXYZW(i,dx,dz,w,d);
        this.effect.setXYZW(i++,part,progress,h.id%31,h.radius);
      };
      add(0,length*.5,.09,length*.5,1.05);
      if(!firing&&shooter){
        const lock=(shooter.target.x-h.x)*dx+(shooter.target.z-h.z)*dz;
        if(lock>0&&lock<=length)add(1,lock,.14,3,3);
      }
      if(length>tip)add(2,(tip+length)*.5,muzzleY,(length-tip)*.5,1.08);
      if(!still){
        add(3,tip,muzzleY,2.38,2.38);
        if(firing&&blocked)add(4,length,muzzleY,2.32,2.32);
      }
      this.count++;
    }
    if(!i)return;
    const {material,geometry}=this.mesh;
    material.uniforms.night.value=!!s.expedition?.eclipse;
    material.uniforms.still.value=still;
    material.depthTest=!dim;
    for(const a of [this.origin,this.axis,this.effect]){
      a.clearUpdateRanges();a.addUpdateRange(0,i*a.itemSize);a.needsUpdate=true;
    }
    geometry.instanceCount=i;
    this.mesh.visible=true;
  }
}
