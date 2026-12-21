import * as THREE from 'three';
import type { Point } from './simulation';
import type { Boundary } from './skill-zones';
import { markerHeight, type Surface } from './crossing-height';

export type AimArea={center:Point;r:number;color:number;wallAngle?:number};

// A single ground patch, facing outwards from the nearest boundary. Positive
// local z points away from the field and the return chevron points back into it.
const vertexShader=`
varying vec2 p;
void main(){
  p=position.xz;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;
const fragmentShader=`
varying vec2 p;
uniform vec3 tint;
uniform float radius, distanceToCenter, marks, arrow;
void main(){
  if(distanceToCenter<0.){
    // Only during aim. Keep the terrain visible under the entire footprint.
    float r=length(p);
    float coverage=1.-smoothstep(.965,1.005,r);
    float hatch=smoothstep(.78,.98,cos((p.x+.5*p.y)*radius*13.));
    vec3 ink=mix(tint*.60,tint,.48+.52*r);
    gl_FragColor=vec4(ink,coverage*(.22+.14*r+.09*hatch));
    return;
  }
  vec2 q=p*4.;
  float forward=q.y+distanceToCenter;
  float border=length(vec2(q.x,forward))-radius;
  // Seven short dashes, with the longest and brightest one at the crossing.
  float along=atan(q.x,max(forward,.001))*radius;
  float stepSize=min(.96,radius*.25);
  float index=clamp(floor(along/stepSize+.5),-3.,3.);
  float power=1.-.122*abs(index);
  vec2 dash=vec2(max(0.,abs(along-index*stepSize)-stepSize*.26*power),border);
  float d=length(dash);
  float aa=clamp(fwidth(d)*.55,.015,.065);
  float core=1.-smoothstep(.073-aa,.098+aa,d);
  float edge=1.-smoothstep(.14,.186+aa,d);
  float halo=1.-smoothstep(.05,.48,d);
  vec3 ink=tint*.3;
  vec3 color=mix(tint,ink,edge);
  color=mix(color,mix(tint,vec3(1.),power*.46),core);
  float alpha=max(edge,halo*.6)*marks*power*step(.0,forward);
  if(arrow>0.){
    float x=abs(q.x);
    float tip=max(abs(q.y+3.31-x*.84)-.156,x-.65);
    float tail=max(abs(q.y+2.84-x*.84)-.094,x-.45);
    float a=min(tip,tail);
    float fill=1.-smoothstep(-.05,.05,a);
    float outline=1.-smoothstep(.06,.13,a);
    float glow=1.-smoothstep(.06,.34,a);
    vec3 face=mix(tint,vec3(1.),.63*(1.-smoothstep(.0,.68,x)));
    vec3 glyph=mix(mix(tint,ink,outline),face,fill);
    float opacity=max(outline,.4*glow)*arrow;
    color=mix(color,glyph,opacity/max(.001,alpha+opacity*(1.-alpha)));
    alpha+=opacity*(1.-alpha);
  }
  gl_FragColor=vec4(color,alpha);
}`;

export class ZoneView {
  private uniforms={
    tint:{value:new THREE.Color()},radius:{value:0},distanceToCenter:{value:0},
    marks:{value:0},arrow:{value:0},
  };
  private mesh=new THREE.Mesh(new THREE.PlaneGeometry(2,2).rotateX(-Math.PI/2),
    new THREE.ShaderMaterial({uniforms:this.uniforms,vertexShader,fragmentShader,
      transparent:true,depthWrite:false,toneMapped:false}));
  constructor(scene:THREE.Scene){
    this.mesh.name='skill-guidance';
    this.mesh.renderOrder=-2;
    scene.add(this.mesh);
    this.hide();
  }
  hide(){this.mesh.visible=false;}
  update(p:Point,hint?:Boundary,aim?:AimArea,surface?:Surface){
    if(aim?.wallAngle!==undefined||!aim&&!hint){this.hide();return;}
    const m=this.mesh,u=this.uniforms;
    m.visible=true;
    if(aim){
      m.position.set(aim.center.x,markerHeight(surface,aim.center.x,aim.center.z,aim.r,.12),aim.center.z);
      m.scale.set(aim.r,1,aim.r);
      m.rotation.y=0;
      u.tint.value.setHex(aim.color).convertLinearToSRGB();
      u.radius.value=aim.r;
      u.distanceToCenter.value=-1;
    }else if(hint){
      const {field,distance,opacity,arrow}=hint;
      m.position.set(p.x,markerHeight(surface,p.x,p.z,4,.14),p.z);
      m.scale.set(4,1,4);
      m.rotation.y=Math.atan2(p.x-field.center.x,p.z-field.center.z);
      u.tint.value.setHex(field.kind==='shield'?0x00baff:0x00ef99).convertLinearToSRGB();
      u.radius.value=field.r;
      u.distanceToCenter.value=distance;
      u.marks.value=opacity;
      u.arrow.value=arrow;
    }
  }
}
