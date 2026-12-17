import * as THREE from 'three';
import { domeGlass, glassVertex, gridRadius } from './dome-glass';

// Effects are composited before the red attack warnings. Keep depth testing so
// the far edge can disappear behind cover and avoid writing to the depth buffer.
const dome=domeGlass();
const vertexShader=`
varying vec3 viewNormal;
void main(){
  viewNormal=normalMatrix*normal;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;

// A stereographic projection keeps the cells continuous over the crown.
// viewNormal.z is the facing term for the game's orthographic camera.
export const hexGrid=`float hexDistance(vec2 p){
  vec2 period=vec2(1.,1.73205);
  vec2 a=mod(p,period)-period*.5, b=mod(p+period*.5,period)-period*.5;
  vec2 q=abs(dot(a,a)<dot(b,b)?a:b);
  return max(q.x,dot(q,vec2(.5,.866025)));
}
`;

const shellShader=`
varying vec3 localPos;
varying vec3 viewNormal;
varying float edge,flight;
uniform float time, surge, age, strength, charge, fracture;
uniform bool fortress;
uniform vec3 impact;
${hexGrid}
void main(){
  vec3 n=normalize(localPos);
  float facing=clamp(normalize(viewNormal).z,0.,1.);
  float rim=1.-smoothstep(.08,.72,facing);
  float lip=1.-smoothstep(.08,.25,facing);
  float foot=1.-smoothstep(.0,.28,n.y);
  vec2 cell=n.xz*((fortress?${gridRadius}:4.25)/(1.+n.y));
  float aa=clamp(length(fwidth(cell))*.35,.012,.09);
  float hex=hexDistance(cell);
  float grid=smoothstep(.437-aa,.47+aa,hex);
  float seam=smoothstep(.32,.45,hex)-grid;
  float travel=fract(time*.32)*1.7-.35;
  float sweep=1.-smoothstep(.01,.16,abs(n.y-travel));
  float d=distance(n,impact);
  float hit=(1.-smoothstep(.0,.54,age))*(1.-smoothstep(.0,.18,abs(d-age*1.95)));
  float ignition=1.-smoothstep(.0,.21,abs(n.y-(surge*1.46-.23)));
  float wave=max(ignition,sweep*.86);
  float glow=clamp(.65*rim+.44*foot+.58*wave+hit,0.,1.);
  vec3 color;
  vec3 flash=vec3(.78,1.,1.);
  float opacity=.13+.57*rim+.26*lip+.18*foot+grid*(.3+.36*glow)+.15*seam+.1*wave+.73*hit;
  float flare=max(ignition,hit);
  if(fortress){
    // Charge climbs from the base through the cells to the crown. A pale
    // transition keeps the cold and hot glass distinct even on snowy maps.
    float hot=max(smoothstep(-.23,.23,charge*1.46-.23-n.y),smoothstep(.0,.18,fracture));
    float transition=4.*hot*(1.-hot);
    vec3 blue=mix(vec3(.01,.16,.78),vec3(.0,.58,1.),glow);
    vec3 red=mix(vec3(.78,.018,.055),vec3(1.,.085,.035),glow);
    vec3 glass=mix(blue,red,hot);
    vec3 wire=mix(vec3(.12,.95,1.),vec3(1.,.28,.12),hot);
    vec3 shadow=mix(vec3(.01,.16,.51),vec3(.54,.012,.04),hot);
    flash=mix(vec3(.78,1.,1.),vec3(1.,.9,.68),hot);
    color=mix(glass,shadow,seam*.52);
    color=mix(color,wire,grid);
    color=mix(color,vec3(1.,.88,.72),transition*(.34+.65*grid));
    color=mix(color,flash,clamp(lip+grid*glow*.91+hit,0.,1.));
    opacity+=hot*(.035+.095*grid);
  }else{
    // Clear glass across the crew, bright facets at grazing angles.
    float outer=max(rim,foot*.68);
    float glint=pow(max(0.,dot(n,normalize(vec3(-.34,.92,.18)))),24.);
    vec3 sky=mix(vec3(.015,.43,.87),vec3(.04,.84,1.),glow);
    color=mix(sky,vec3(.02,.25,.52),seam*.64);
    color=mix(color,vec3(.72,1.,1.),clamp(grid*(.48+.52*outer)+lip+glint*.64,0.,1.));
    opacity=.065+.47*rim+.32*lip+.12*foot+.13*glint+.08*wave
      +grid*(.14+.53*outer+.25*wave)+.11*seam+.75*hit;
  }
  color=mix(color,flash,flare*.79);
  opacity+=.28*ignition;
  // Leave the periscope legible through the near face of the dome.
  if(fortress)opacity*=1.-.88*smoothstep(.78,.966,facing)*(1.-hit);
  if(fracture>0.){
    float heat=smoothstep(.0,.2,fracture)*(.56+.44*charge);
    float crack=smoothstep(.0,.16,fracture-.25*(1.-n.y));
    float line=1.-smoothstep(.0,.12+min(.25,fwidth(edge)),1.-edge);
    float glow=crack*edge*edge;
    float melt=smoothstep(.0,.16,flight);
    vec3 ember=mix(vec3(.96,.032,.008),vec3(1.,.39,.025),glow);
    color=mix(color,ember,heat*.78);
    color=mix(color,vec3(1.,.94,.6),line*crack*(.72+.28*charge));
    opacity+=heat*(.16+.22*rim+.3*glow+.32*melt)+line*crack*.6;
    opacity*=1.-smoothstep(.38,1.,flight);
  }
  gl_FragColor=vec4(color,min(opacity,.98)*strength);
}`;

// Both dome variants share one hemisphere and program. No floor overlay.
export function roleField(scene:THREE.Scene){
  const uniforms={
    time:{value:0},surge:{value:0},strength:{value:1},fortress:{value:false},charge:{value:0},fracture:{value:0},
    impact:{value:new THREE.Vector3()},age:{value:1},
  };
  const shell=new THREE.Mesh(dome,new THREE.ShaderMaterial({
    uniforms,vertexShader:glassVertex,fragmentShader:shellShader,transparent:true,depthWrite:false,toneMapped:false,
  }));
  shell.name='squad-field';
  shell.renderOrder=-1;
  scene.add(shell);
  return {shell,uniforms,owner:undefined as number|string|undefined};
}

// A small, role-coloured glint around the vehicle leaves the hull legible.
export function personalField(color:number){
  return new THREE.ShaderMaterial({
    uniforms:{tint:{value:new THREE.Color(color).convertLinearToSRGB()}},
    vertexShader,transparent:true,depthWrite:false,toneMapped:false,
    fragmentShader:`
      varying vec3 viewNormal;
      uniform vec3 tint;
      void main(){
        float z=clamp(normalize(viewNormal).z,0.,1.);
        float fringe=1.-smoothstep(.06,.77,z);
        float core=1.-smoothstep(.15,.35,z);
        gl_FragColor=vec4(mix(tint,vec3(1.),.76*core),.045+.68*fringe+.22*core);
      }`,
  });
}
