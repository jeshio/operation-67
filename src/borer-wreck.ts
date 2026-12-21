import * as THREE from 'three';
import { borerCues, breakerDeath, clamp01 } from './melee-shape';

const burnt=new THREE.MeshStandardMaterial({color:0x625463,vertexColors:true,roughness:1});
interface Side { skid:THREE.Mesh; door:THREE.Mesh; cutter:THREE.Group; rod:THREE.Mesh; i:number }

// The live model can die in mid-air or with its outriggers extended. Start
// from its last rendered pose and keep detached pieces in the chassis frame.
export function borerWreck(body:THREE.Group,hull:THREE.Group,bit:THREE.Group,sides:Side[],mine=false){
  const cue=mine?breakerDeath:borerCues;
  const bitAngle=bit.rotation.x;
  const doors=sides.map(s=>s.door.rotation.z);
  const origin=hull.position.clone(),tilt=hull.rotation.clone();
  const sections=bit.children.slice();
  const angles=sections.map(section=>section.rotation.z);
  const pieces=new Map<THREE.Object3D,{p:THREE.Vector3;r:THREE.Euler}>();
  let cold=false;
  function throwPart(part:THREE.Object3D,u:number,x:number,z:number,height:number,spin:number){
    if(u<0)return;
    let initial=pieces.get(part);
    if(!initial){
      body.attach(part);
      initial={p:part.position.clone(),r:part.rotation.clone()};pieces.set(part,initial);
    }
    const {p,r}=initial;
    if(mine)u/=(height>2?1.47:1.26);
    const flight=clamp01(u/.54),bounce=clamp01((u-.54)/.19);
    const d=flight+.12*bounce;
    const y=p.y*(1-flight)+.24*flight+height*4*flight*(1-flight)+.34*4*bounce*(1-bounce);
    part.position.set(p.x+x*d,y-3*clamp01((u-.71)/.33),p.z+z*d);
    part.rotation.set(r.x+spin*d,r.y+1.24*d,r.z+spin*1.48*d);
    part.visible=u<1.04;
  }
  return (age:number,reduced:boolean)=>{
    const shudder=reduced?0:.054*Math.sin(68*age)*clamp01(1-age/cue.rupture);
    const buck=clamp01((age-cue.rupture)/.48),sink=clamp01((age-cue.collapse)/.66);
    const down=sink*sink;
    const kick=reduced?0:4*buck*(1-buck);
    if(mine){
      const settle=clamp01(age/.65),rest=settle*settle*(3-2*settle);
      const lift=clamp01((age-cue.rupture)/.66),drop=clamp01((age-cue.collapse)/.96);
      const arc=reduced?0:4*lift*(1-lift);
      const knock=(start:number)=>Math.sin(Math.PI*clamp01((age-start)/.42));
      const lean=reduced?0:.16*(knock(breakerDeath.left)-knock(breakerDeath.right));
      // The seized bit pulls the nose down. Losing each outrigger in
      // turn rocks the chassis before the boiler throws it off the ground.
      hull.position.copy(origin).multiplyScalar(1-rest);
      hull.position.x+=shudder+lean*2;
      hull.position.y+=arc*1.24-.22*rest-.65*lift-7*drop*drop;
      hull.position.z-=.53*lift;
      hull.rotation.x=tilt.x*(1-rest)+rest*.14+shudder-.4*arc+.31*drop;
      hull.rotation.z=tilt.z*(1-rest)+lean+shudder+.23*lift+.35*drop;
      bit.rotation.x=bitAngle*(1-rest)+rest*.15;
      for(const [j,{door,i}] of sides.entries()){
        if(!pieces.has(door))door.rotation.z=doors[j]*(1-rest)-i*rest*1.1;
      }
    }else{
      hull.position.copy(origin);
      hull.position.x+=shudder;
      hull.position.y=origin.y*(1-buck)+kick*.72-.52*buck-5.2*down;
      hull.position.z-=.42*buck;
      hull.rotation.x=tilt.x*(1-buck)+shudder+.27*kick+.12*buck;
      hull.rotation.z=reduced?0:shudder+.28*buck+.21*down;
    }
    if(!reduced){
      for(const [j,section] of sections.entries()){
        const u=age-cue.shear-(mine ? 0.1 : 0.043)*(2-j);
        if(u<0)section.rotation.z=angles[j]+(j===1?-1:1)*(mine?(1-Math.exp(-age*4))*5.8:(1-Math.exp(-age*15))*1.24)+shudder;
        else throwPart(section,u,[1.62,-2.24,.7][j],1.3+j*.47,1.6+j*.47,j===1?-4:5);
      }
      for(const {i,door,cutter,rod,skid} of sides){
        const u=age-(mine?(i<0?breakerDeath.left:breakerDeath.right):cue.rupture);
        throwPart(door,age-cue.rupture,i*(mine?5:3.55),-1.53,mine?3.9:2.34,i*5.2);
        if(mine)throwPart(skid,u,i*3.3,-1.76,2.6,i*3.2);
        throwPart(cutter,u-.09,i*(mine?2.9:1.94),1.2,1.42,-i*3.6);
        if(u>0)rod.visible=false;
      }
    }
    if(!cold&&age>=cue.rupture+.09){
      cold=true;
      hull.traverse(o=>{if(o instanceof THREE.Mesh)o.material=burnt;});
    }
  };
}
