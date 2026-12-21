import * as THREE from 'three';
import { crossingHeight, decks, river } from './crossing-height';
import { riverDrop } from './crossing-terrain';
import { BRIDGE, clamp01 } from './melee-shape';
import type { Operation } from './operation';

// The attack is reconstructed entirely from host ticks, including a late join.
// All three spans share one draw call. Only splinters and spray move in flight.
export class BridgeEffects {
  readonly mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({roughness:.92}),256);
  private pose=new THREE.Object3D();
  private tint=new THREE.Color();
  constructor(){
    this.mesh.frustumCulled=false;
    this.mesh.receiveShadow=true;
    this.mesh.count=0;
  }
  private box(color:number,x:number,y:number,z:number,w:number,h:number,d:number,rx=0,ry=0,rz=0){
    const p=this.pose,m=this.mesh;
    p.position.set(x,y,z);p.scale.set(w,h,d);p.rotation.set(rx,ry,rz);
    p.updateMatrix();
    m.setMatrixAt(m.count,p.matrix);
    m.setColorAt(m.count++,this.tint.setHex(color));
  }
  update(op:Operation|undefined,still:boolean){
    const m=op?.melee,attack=m?.kind==='drill'&&m.bore.mode==='bridge'?m:undefined;
    const state=op?.bridges;
    this.mesh.count=0;
    for(const [i,deck] of decks.entries()){
      const {x,z,halfDepth:h}=deck;
      const broken=state?.broken===i;
      const damaged=(state?.damaged??0)&(1<<i);
      const active=attack&&attack.bore.deck===i;
      if(!active&&!damaged)continue;
      const age=active?op!.tick-attack.fire:Infinity;
      if(broken){
        // Drop the planks into the river in a wave from the centre outwards.
        if(active&&!still)for(let j=-6;j<=6;j++){
          const u=clamp01((age-BRIDGE.collapse+3-Math.abs(j)*.48)/25);
          if(u<1)this.box(j%2?0x9b633d:0xba864e,x+j*.49,.3-2.9*u*u,z,.45,.14,2*h-.5,
            Math.sin(j*4)*u*.68,Math.cos(j)*u*.34,Math.sign(j)*u);
        }
        // Splintered board ends hang from both remaining abutments.
        for(const side of [-1,1])for(let j=-5;j<=5;j++){
          const length=.95+.22*Math.cos(j*4+side);
          this.box(j%2?0x824527:0xd29352,x+side*(river.w/2-.29),-.1,z+j*.48,length,.19,.36,0,.15*j,side*.66);
        }
      }else{
        for(let j=-9;j<=9;j++){
          const bx=x+j*.5,y=crossingHeight(bx,z);
          const u=clamp01((age+3-Math.abs(j)*.72)/17);
          const lift=still||!active?0:age<0?
            (.012+.032*clamp01(1+age/60))*(1+Math.sin(age*.72+j*1.7)):.54*Math.sin(u*Math.PI);
          if(lift>0)this.box(j%2?0xb37743:0xd29b5e,bx,y+lift-.056,z,.46,.12,2*h-.42,.13*lift*Math.cos(j),0,.28*lift*Math.sin(j));
          if(damaged&&Math.abs(j)<=6){
            const dz=Math.sin(j*1.7)*.46;
            this.box(0x48291c,bx,y+.03+lift,z+dz,.18,.055,1.4+.52*Math.sin(j),0,j%2 ? 0.21 : -.25);
            this.box(0x492b1b,bx+.21,y+.043+lift,z+dz,.61,.06,.13,0,.55*Math.cos(j*1.7));
            this.box(0xe2ae6d,bx+.09,y+.06+lift,z+dz-.33,.08,.07,.64,.11,.22);
          }
        }
      }
      if(!active||still||age>54)continue;
      // Water is below the deck. The geysers rise beside the two rails.
      for(const side of [-1,1])for(let n=0;n<24;n++){
        const u=((age+BRIDGE.warning+n*11)%26)/26;
        const force=age<0 ? 0.22+.46*clamp01(1+age/72):1-clamp01(age/54);
        const bx=x+Math.sin(17*n+side)*2.45,bz=z+side*(h+.28+.78*u);
        const r=.08+(1-u)*.23;
        this.box(n%3?0x66cdef:0xe5ffff,bx,-.89-riverDrop+4*u*(1-u)*force*(2.8+.8*Math.sin(n)),bz,r,r*1.8,r,u*4,n);
      }
      if(age<0)continue;
      for(let n=0;n<42;n++){
        const u=(age-n%7)/34;
        if(u<0||u>=1)continue;
        const a=n*2.4,d=.55+(1.4+n%5*.7)*u;
        this.box(n%3?0x8f522c:0xe2ab6a,x+Math.cos(a)*d,.21+4*u*(1-u)*(1.08+n%6*.36)-u*u,z+Math.sin(a)*d,
          .13,.08,.37+n%4*.14,a+u*9,u*6,a);
      }
    }
    this.mesh.visible=this.mesh.count>0;
    this.mesh.instanceMatrix.needsUpdate=true;
    if(this.mesh.instanceColor)this.mesh.instanceColor.needsUpdate=true;
  }
  dispose(){
    this.mesh.dispose();this.mesh.material.dispose();this.mesh.geometry.dispose();
  }
}
