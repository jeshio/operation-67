import * as THREE from 'three';
import { borerCues as cue, clamp01 } from './melee-shape';

const burnt=new THREE.MeshStandardMaterial({color:0x625463,vertexColors:true,roughness:1});
interface Side { door:THREE.Mesh; cutter:THREE.Group; rod:THREE.Mesh; i:number }

// The live model can die in mid-air or with its outriggers extended. Start
// from its last rendered pose and keep detached pieces in the chassis frame.
export function borerWreck(body:THREE.Group,hull:THREE.Group,bit:THREE.Group,sides:Side[]){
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
    hull.position.copy(origin);
    hull.position.x+=shudder;
    hull.position.y=origin.y*(1-buck)+kick*.72-.52*buck-5.2*down;
    hull.position.z-=.42*buck;
    hull.rotation.x=tilt.x*(1-buck)+shudder+.27*kick+.12*buck;
    hull.rotation.z=reduced?0:shudder+.28*buck+.21*down;
    if(!reduced){
      for(const [j,section] of sections.entries()){
        const u=age-cue.shear-.043*(2-j);
        if(u<0)section.rotation.z=angles[j]+(j===1?-1:1)*(1-Math.exp(-age*15))*1.24+shudder;
        else throwPart(section,u,[1.62,-2.24,.7][j],1.3+j*.47,1.6+j*.47,j===1?-4:5);
      }
      for(const {i,door,cutter,rod} of sides){
        const u=age-cue.rupture;
        throwPart(door,u,i*3.55,-1.53,2.34,i*5.2);
        throwPart(cutter,u-.09,i*1.94,1.2,1.42,-i*3.6);
        if(u>0)rod.visible=false;
      }
    }
    if(!cold&&age>=cue.rupture+.09){
      cold=true;
      hull.traverse(o=>{if(o instanceof THREE.Mesh)o.material=burnt;});
    }
  };
}
