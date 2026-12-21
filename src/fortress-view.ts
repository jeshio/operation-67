import * as THREE from 'three';
import { Miniature, circle, corners, type XY } from './miniature';
import { NET } from './net/config';
import { powerDuration } from './roles';
import type { Tank, Point } from './simulation';

const ink=0x102337,blue=0x23759a,steel=0x548da8,edge=0xa9d5e5,ice=0x67ffff,gold=0xffaf32;
const count=8;
const ease=(x:number)=>THREE.MathUtils.smoothstep(x,0,1);

// Sample the host's power timer directly so late joins, pauses and replays
// see the same assembly. The reverse pass runs over the last second.
export function fortressPhase(t:Tank,still:boolean){
  const left=t.netPower??0;
  if(t.role!=='guardian'||left<=0||t.hp<=0||t.netInactive)return 0;
  return still?1:Math.max(0,Math.min(1,(powerDuration(t)-left)/1.35,left/1.05));
}
export const stowTurret=(phase:number)=>ease((phase-.16)/.38);

function shield(m:Miniature){
  // One eighth of an octagon. The pivot is the hinge along the lower edge.
  const face:XY[]=[[-.552,-.29],[.552,-.29],[.788,.28],[-.788,.28]];
  m.loft('y',0,0,0,ink,[[0,face],[1.58,face]]);
  m.block(blue,0,.86,.29,1.45,1.19,.21,.09,.055);
  m.block(ink,0,.77,.405,1.31,.33,.05);
  m.block(ice,0,.8,.445,1.13,.106,.05);
  m.block(steel,0,1.43,.21,1.48,.43,.45,.1,.085);
  m.block(ink,0,.18,.22,1.47,.27,.38,.08);
  for(const s of [-1,1]){
    m.block(gold,.52*s,1.43,.45,.16,.24,.05);
    m.drum(ink,.44*s,1.61,.04,.115,.25,'x');
  }
}
function shutter(m:Miniature){
  // Taper towards the collar so the eight roof leaves meet without overlap.
  const outer:XY[]=[[-.22,-1.08],[.22,-1.08],[.64,0],[-.64,0]];
  const inset:XY[]=[[-.17,-1.03],[.17,-1.03],[.54,-.07],[-.54,-.07]];
  m.loft('y',0,0,0,ink,[[-.09,outer],[.04,outer],[.15,inset,edge]]);
  m.loft('y',0,0,0,steel,[[.15,inset],[.162,inset]],false);
  m.badge(ink,0,.168,-.39,.65,.35);
  m.badge(ice,0,.17,-.39,.52,.14);
  for(const x of [-.33,.33])m.badge(gold,x,.17,-.20,.125,.23);
}
function collar(m:Miniature){
  m.drum(ink,0,0,0,.77,.4);
  m.drum(steel,0,.21,0,.68,.16);
  m.drum(ink,0,.31,0,.55,.13);
  m.drum(gold,0,.405,0,.46,.095);
  m.drum(ink,0,.49,0,.39,.12);
}
function mast(m:Miniature){
  m.drum(edge,0,-.57,0,.265,1.28,'y',10);
  m.drum(ink,0,-.44,0,.31,.17);
  m.drum(blue,0,-.26,0,.32,.2);
  m.drum(ink,0,-.15,0,.35,.14);
}
function scope(m:Miniature){
  m.loft('z',0,0,0,blue,[[-.43,corners(.69,.61,.15)],[-.27,corners(.96,.88,.2),steel],
    [.31,corners(.96,.88,.2)],[.43,corners(.8,.75,.2),edge]]);
  m.drum(ink,0,0,.49,.5,.24,'z',12);
  m.drum(gold,0,0,.61,.456,.12,'z',12);
  m.drum(ink,0,0,.69,.377,.1,'z',12);
  for(const side of [-1,1])m.drum(gold,.49*side,0,.02,.17,.08,'x');
  m.drum(ink,0,.41,-.19,.26,.12);
}
function lens(m:Miniature){
  m.loft('z',0,0,0,0x00a5e8,[[.735,circle(.32,12)],[.79,circle(.27,12)],[.835,circle(.19,12),0x80ffff]]);
  m.drum(0xffffff,-.09,.095,.85,.075,.03,'z');
}

const metal=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.55,metalness:.12});
const light=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
function batch(name:string,build:(m:Miniature)=>void,copies=1,material:THREE.Material=metal){
  const part=new Miniature();build(part);
  const mesh=new THREE.InstancedMesh(part.geometry(),material,NET.players*copies);
  mesh.name='fortress-'+name;mesh.frustumCulled=false;mesh.castShadow=material===metal;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return mesh;
}
const flare=new THREE.ShaderMaterial({
  transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,
  vertexShader:`varying vec2 v;
    void main(){
      v=uv-.5;
      vec4 eye=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
      eye.xy+=position.xy*length(instanceMatrix[0].xyz);
      gl_Position=projectionMatrix*eye;
    }`,
  fragmentShader:`varying vec2 v;
    void main(){
      float d=length(v)*2.;
      gl_FragColor=vec4(1.,.19,.025,pow(max(0.,1.-d),2.)*.94);
    }`,
});

export class FortressView {
  private plates=batch('plates',shield,count);
  private roof=batch('roof',shutter,count);
  private socket=batch('collar',collar);
  private stem=batch('mast',mast);
  private eye=batch('eye',scope);
  private glass=batch('lens',lens,1,light);
  private lamp=batch('beacon',m=>m.loft('y',0,0,0,0xffffff,[[0,circle(.188,10)],[.225,circle(.188,10)],[.31,circle(.105,10)]]),1,light);
  private halo=new THREE.InstancedMesh(new THREE.PlaneGeometry(),flare,NET.players);
  private meshes=[this.plates,this.roof,this.socket,this.stem,this.eye,this.glass,this.lamp,this.halo];
  private pose=new THREE.Object3D();
  private tint=new THREE.Color();
  constructor(scene:THREE.Scene){
    this.halo.name='fortress-glow';this.halo.frustumCulled=false;
    this.halo.renderOrder=1;
    scene.add(...this.meshes);this.reset();
  }
  reset(){for(const m of this.meshes){m.visible=false;m.count=0;}}
  private put(mesh:THREE.InstancedMesh,p:Point,yaw:number,y:number,forward:number,tilt:number,size=1){
    const o=this.pose;
    o.position.set(p.x+Math.sin(yaw)*forward,y,p.z+Math.cos(yaw)*forward);
    o.rotation.set(tilt,yaw,0,'YXZ');o.scale.setScalar(size);o.updateMatrix();
    mesh.setMatrixAt(mesh.count++,o.matrix);
  }
  update(friends:Tank[],reduced:boolean,point:(t:Tank)=>Point){
    this.reset();
    for(const t of friends){
      const phase=fortressPhase(t,reduced);
      if(!phase||this.plates.count>=NET.players*count)continue;
      const p:Point & {angle?:number;bodyAngle?:number}=point(t);
      const yaw=p.angle??t.angle,hull=p.bodyAngle??t.bodyAngle;
      for(let i=0;i<count;i++){
        // Side pods come out first, then the bow and stern, then the corners.
        const stage=phase-(i%2 ? 0.15 : i%4===0 ? 0.075 : 0);
        const angle=hull+i*Math.PI/4;
        const slide=ease(stage/.27),lift=ease((stage-.10)/.32);
        const r=.65+slide*1.13-.16*lift;
        const pitch=1.04*(1-lift);
        const y=.12-.57*(1-slide);
        const size=.1+.9*slide;
        if(stage<=0)continue;
        this.put(this.plates,p,angle,y,r,pitch,size);
        const fold=ease((stage-.39)/.26);
        // The cover rotates inward about the top of the moving plate.
        this.put(this.roof,p,angle,y+Math.cos(pitch)*1.61*size,r+Math.sin(pitch)*1.61*size,
          pitch-1.54*(1-fold),size);
      }
      const cap=ease((phase-.40)/.29);
      if(cap<=0)continue;
      const base=.55+1.25*cap;
      this.put(this.socket,p,hull,base,0,0);
      const extend=ease((phase-.66)/.34);
      if(extend<=0)continue;
      const y=base-.19+1.85*extend;
      this.put(this.stem,p,yaw,y,0,0);
      this.put(this.eye,p,yaw,y,0,-.24);
      this.put(this.glass,p,yaw,y,0,-.24);
      // The lamp moves with the head, driven by the same timer as the plates.
      const age=powerDuration(t)-t.netPower!;
      const pulse=reduced?1:ease((Math.cos((age-.1)*Math.PI*2/.92)+.25)/1.25);
      const intensity=pulse*extend;
      this.put(this.lamp,p,yaw,y+.40,-.29,0);
      this.lamp.setColorAt(this.lamp.count-1,this.tint.setRGB(.46+intensity*.54,.008+intensity*.35,.005+intensity*.052));
      if(intensity>.01)this.put(this.halo,p,yaw,y+.66,-.29,0,1.8*intensity);
    }
    for(const m of this.meshes)if(m.count){
      m.visible=true;m.instanceMatrix.needsUpdate=true;
      if(m.instanceColor)m.instanceColor.needsUpdate=true;
    }
  }
}
