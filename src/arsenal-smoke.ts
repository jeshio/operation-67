import type { Surface } from './crossing-height';
import * as THREE from 'three';
import { DOCK } from './arsenal-shape';
import { exposed, FIREBOX } from './factory-shape';
import { localPoint } from './ranged-shape';
import type { Operation } from './operation';
import type { Enemy, Point } from './simulation';

// Every puff retains the stack's position at emission. The two trails separate
// when the carrier turns and continue drifting after the boiler shuts down.
interface Puff extends Point {
  age:number; life:number; seed:number; heat:number; steam:boolean; spread:number; bank:boolean;
}
const limit=64;
function cloudMaterial(){
  return new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
    uniforms:{driver:{value:new THREE.Vector3()},release:{value:new THREE.Vector3()},
      leftMount:{value:new THREE.Vector3()},rightMount:{value:new THREE.Vector3()}},
    vertexShader:`
      attribute vec4 plume;
      uniform vec3 driver,release,leftMount,rightMount;
      varying vec4 deck;
      varying vec4 vPlume;
      varying vec2 at,fromTank,fromHook;
      void main(){
        vec4 centre=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
        vec2 halfSize=vec2(instanceMatrix[0].x,instanceMatrix[1].y);
        centre.xy+=position.xy*halfSize;
        fromTank=centre.xy-(viewMatrix*vec4(driver,1.)).xy;
        fromHook=centre.xy-(viewMatrix*vec4(release,1.)).xy;
        vec2 left=(viewMatrix*vec4(leftMount,1.)).xy;
        vec2 right=(viewMatrix*vec4(rightMount,1.)).xy;
        deck=vec4(centre.xy-left,right-left);
        vPlume=plume;
        at=uv*2.-1.;
        gl_Position=projectionMatrix*centre;
      }`,
    fragmentShader:`
      varying vec4 deck;
      varying vec4 vPlume;
      varying vec2 at,fromTank,fromHook;
      float hash(vec2 p){
        vec3 h=fract(p.xyx*vec3(.1031,.11369,.13787));
        h+=dot(h,h.yzx+19.19);
        return fract((h.x+h.y)*h.z);
      }
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
                   mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
      }
      void main(){
        float radius=length(at);
        if(radius>1.)discard;
        float age=vPlume.x,seed=vPlume.y,heat=vPlume.z;
        float bank=max(0.,-vPlume.w),steam=max(0.,vPlume.w);
        vec2 p=at*2.1+vec2(seed,seed*.31-age*1.4);
        float n=.56*noise(p)+.29*noise(p*2.14+age)+.15*noise(p*4.91-age);
        float body=1.-smoothstep(.29,.86,radius+.84*(.5-n));
        float light=clamp(.25+.58*at.y+.89*(n-.44)+.24*age,0.,1.);
        // Linear RGB. Keep the core near black, with light catching the rolling edges.
        vec3 smoke=mix(vec3(.00045,.00055,.0007),vec3(.044,.047,.052),light*light);
        smoke+=vec3(.07,.012,.001)*heat*max(0.,1.-age*8.);
        vec3 fog=mix(vec3(.36,.48,.55),vec3(.94,.99,1.),light);
        float fill=mix(.42+.5*heat,.21+.22*heat,bank);
        float alpha=body*fill*smoothstep(0.,.06,age)*(1.-smoothstep(.47,1.,age));
        // Leave a soft opening over the driver's hull and the cable release.
        alpha*=mix(.04,1.,smoothstep(1.,2.5,length(fromTank)));
        alpha*=mix(.12,1.,smoothstep(.75,1.95,length(fromHook)));
        // Protect the silhouette of the entire newly built row, even as
        // the hull turns underneath world-space smoke left on the tracks.
        float u=clamp(dot(deck.xy,deck.zw)/max(.01,dot(deck.zw,deck.zw)),0.,1.);
        alpha*=mix(.025,1.,smoothstep(1.6,4.25,length(deck.xy-u*deck.zw)));
        gl_FragColor=vec4(mix(smoke,fog,steam),alpha);
        #include <colorspace_fragment>
      }`,
  });
}
export class ArsenalSmoke {
  private plume=new THREE.InstancedBufferAttribute(new Float32Array(limit*4),4);
  private matrix=new THREE.Matrix4();
  private puffs:Puff[]=[];
  private wait=0;
  private serial=0;
  private tick=0;
  readonly mesh=new THREE.InstancedMesh(new THREE.PlaneGeometry(),cloudMaterial(),limit);
  constructor(){
    this.mesh.geometry.setAttribute('plume',this.plume);
    this.mesh.count=0;this.mesh.frustumCulled=false;this.mesh.renderOrder=2;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.plume.setUsage(THREE.DynamicDrawUsage);
  }
  reset(){
    this.mesh.visible=false;this.mesh.count=this.puffs.length=this.wait=this.serial=this.tick=0;
  }
  update(op:Operation,boss:Enemy|undefined,driver:Point,dt:number,small:boolean,surface?:Surface){
    const t=op.tick,a=op.arsenal??op.foundry,g=op.production?.cycle;
    if(t<this.tick)this.reset();
    this.tick=t;
    const steam=(op.boiler?.hot??a?.hot??0)>t,boost=(a?.boost??0)>t;
    const pipe=op.boiler?FIREBOX:DOCK;
    const working=g?.kind==='batch'&&g.lines.some(l=>exposed(l,t));
    const heat=steam ? 0.78 : boost?1:working||op.arsenal?.load||op.phase===3 ? 0.78 : Math.abs(a?.speed??0)>1 ? 0.37 : 0.16;
    // Low clouds linger longer than the hot column, so they expire out of order.
    let live=0;
    for(const puff of this.puffs){
      puff.age+=boss?dt:dt*1.8;
      if(puff.age<puff.life)this.puffs[live++]=puff;
    }
    this.puffs.length=live;
    this.wait-=dt;
    if(boss&&this.wait<=0&&dt>0){
      this.wait=(small ? 0.155 : 0.113)/(.46+.54*heat);
      for(const x of op.foundry?[-5.65,-3.94,3.94,5.65]:[-pipe.pipeX,pipe.pipeX]){
        const at=localPoint(boss,boss.bodyAngle,x,op.foundry?-3.51:pipe.pipeZ);
        const seed=(++this.serial*17.47)%97;
        if(this.puffs.length>=limit)this.puffs.shift();
        const spread=((at.x-boss.x)*.76-(at.z-boss.z)*.65)/DOCK.pipeX;
        const bank=!op.boiler&&!steam&&heat>.5&&this.serial%3===0;
        const life=bank?3.2+1.8*heat:1.45+1.55*heat;
        this.puffs.push({...at,age:0,spread,life,seed,heat,steam,bank});
      }
    }
    const uniforms=this.mesh.material.uniforms;
    uniforms.driver.value.set(driver.x,1+(surface?.(driver.x,driver.z)??0),driver.z);
    const hook=boss&&localPoint(boss,boss.bodyAngle,op.foundry?0:-1.34,op.foundry?5.4:3.94);
    uniforms.release.value.set(hook?.x??0,hook?2.13+(surface?.(hook.x,hook.z)??0):-100,hook?.z??0);
    for(const side of [-1,1]){
      const mount=boss&&op.foundry&&localPoint(boss,boss.bodyAngle,side*6,3.95);
      const marker=side<0?uniforms.leftMount:uniforms.rightMount;
      marker.value.set(mount?.x??0,mount?6.32:-100,mount?.z??0);
    }
    let i=0;
    for(const q of this.puffs){
      const age=q.age/q.life;
      const wobble=Math.sin(q.seed+q.age*2.3);
      // Every third hot puff rolls out of the updraft into a broad, drifting bank.
      // The harbour wind carries it across the deck instead of straight up.
      const fan=q.bank?THREE.MathUtils.smoothstep(q.age,.18,2.6):0;
      const drift=fan*q.age;
      const x=q.x+q.age*(-.52+.73*q.spread+.75*wobble)+drift*(2.38+.85*Math.cos(q.seed));
      const y=(surface?.(q.x,q.z)??0)+(op.foundry?8.45:pipe.pipeY)+q.age*(2.65+.55*Math.sin(q.seed))-drift*2.06;
      const z=q.z+q.age*(-1.42-.62*q.spread+.75*Math.cos(q.seed+q.age))+drift*(3.55+.85*Math.sin(q.seed));
      const size=(op.boiler ? 0.57 : 1)*(1.64+age*(3.1+7.4*q.heat))*(1+.18*wobble);
      const width=size+fan*(9+9*q.heat);
      this.matrix.makeScale(width,size*1.08+fan*7.5,1).setPosition(x,y,z);
      this.mesh.setMatrixAt(i,this.matrix);
      this.plume.setXYZW(i++,age,q.seed,q.heat,q.steam?1:q.bank?-1:0);
    }
    this.mesh.count=i;this.mesh.visible=i>0;
    this.mesh.instanceMatrix.needsUpdate=this.plume.needsUpdate=true;
  }
}
