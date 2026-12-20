import * as THREE from 'three';

const enamel = new THREE.MeshStandardMaterial({roughness:.84});

// WebGLRenderer skips invisible branches when drawing. Skip their transforms
// too, recomputing the complete visible branch on its first frame back.
function updateVisible(node:THREE.Object3D){
  if(!node.visible)return;
  if(node.updateMatrixWorld!==THREE.Object3D.prototype.updateMatrixWorld){
    // Skinned meshes, cameras and custom objects have additional work here.
    node.updateMatrixWorld(true);
    return;
  }
  node.updateWorldMatrix(false,false);
  node.matrixWorldNeedsUpdate=false;
  for(const child of node.children)updateVisible(child);
}

export class ArenaScene extends THREE.Scene {
  visibleOnly=false;
  override updateMatrixWorld(force?:boolean){
    if(!this.visibleOnly||force)return super.updateMatrixWorld(force);
    this.updateWorldMatrix(false,false);
    this.matrixWorldNeedsUpdate=false;
    for(const child of this.children)updateVisible(child);
  }
}

/** Bake local transforms only inside a single rigid assembly. Keep animated parts independent. */
export function batchRigid(root:THREE.Group, exclude:ReadonlySet<THREE.Object3D|undefined>=new Set(), deep=false){
  const groups=new Map<string,THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>[]>();
  function visit(o:THREE.Object3D){
    if(exclude.has(o)||!o.visible)return;
    if(deep&&o instanceof THREE.Group)o.children.forEach(visit);
    if(!(o instanceof THREE.Mesh)||o instanceof THREE.InstancedMesh||o.children.length)return;
    const m=o.material;
    if(!(m instanceof THREE.MeshStandardMaterial)||m.transparent||m.map||m.vertexColors||
       m.emissive.getHex()||o.userData.identity||o.userData.moduleId)return;
    const key=[o.geometry.id,+o.castShadow,+o.receiveShadow].join('/');
    const group=groups.get(key)??[];
    group.push(o);groups.set(key,group);
  }
  root.children.forEach(visit);
  root.updateWorldMatrix(true,true);
  const inverse=root.matrixWorld.clone().invert(),local=new THREE.Matrix4();
  for(const parts of groups.values()){
    if(parts.length<2)continue;
    const first=parts[0],mesh=new THREE.InstancedMesh(first.geometry,enamel,parts.length);
    mesh.castShadow=first.castShadow;mesh.receiveShadow=first.receiveShadow;
    parts.forEach((part,i)=>{
      mesh.setMatrixAt(i,local.multiplyMatrices(inverse,part.matrixWorld));
      mesh.setColorAt(i,part.material.color);
      part.removeFromParent();
    });
    root.add(mesh);
  }
}

/** Particle meshes serve as pooled transforms. Upload only the live prefix of each batch. */
export class ParticleBatches {
  private batches=new Map<string,THREE.InstancedMesh>();
  constructor(private scene:THREE.Scene,private capacity:number){}
  update(particles:readonly {mesh:THREE.Mesh}[]){
    for(const batch of this.batches.values())batch.count=0;
    for(const {mesh} of particles){
      const key=mesh.geometry.id+'/'+(mesh.material as THREE.Material).uuid;
      let batch=this.batches.get(key);
      if(!batch){
        batch=new THREE.InstancedMesh(mesh.geometry,mesh.material,this.capacity);
        batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        batch.frustumCulled=false;batch.count=0;
        this.batches.set(key,batch);this.scene.add(batch);
      }
      mesh.updateMatrix();batch.setMatrixAt(batch.count++,mesh.matrix);
    }
    for(const batch of this.batches.values()){
      batch.visible=batch.count>0;
      if(!batch.visible)continue;
      batch.instanceMatrix.clearUpdateRanges();
      batch.instanceMatrix.addUpdateRange(0,batch.count*16);
      batch.instanceMatrix.needsUpdate=true;
    }
  }
}
