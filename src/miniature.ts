import * as THREE from 'three';

export type XY=[number,number];
type Vertex=[number,number,number];
type Axis='x'|'y'|'z';
type Layer=[number,XY[],number?];

/** Rings wind the same way for every axis. The wide facets are the bevels, with no subdivision. */
export function corners(w:number,d:number,cut:number):XY[]{
  const a=w/2,b=d/2,c=Math.min(a*.95,b*.95,cut);
  if(!c)return [[-a,-b],[a,-b],[a,b],[-a,b]];
  return [[-a+c,-b],[a-c,-b],[a,-b+c],[a,b-c],[a-c,b],[-a+c,b],[-a,b-c],[-a,-b+c]];
}
export function circle(radius:number,count:number):XY[]{
  return Array.from({length:count},(_,i)=>{
    const angle=(i+.5)*2*Math.PI/count;
    return [Math.cos(angle)*radius,Math.sin(angle)*radius];
  });
}

/** One vertex-coloured buffer per moving part. Built only on first use of a model. */
export class Miniature {
  private positions:number[]=[];
  get vertices(){return this.positions.length/3;}
  private tread?:number[];
  tagTread(start:number,kind:number,value:number,end=value){
    const data=this.tread??=[];
    while(data.length<start*2)data.push(0,0);
    for(let i=start;i<this.vertices;i++)data.push(kind,i===start+1||i===start+2?end:value);
  }
  private axle?:{height:number;radius:number;spacing:number};
  wheel(start:number,z:number,height:number,radius:number,spacing:number){
    this.axle??={height,radius,spacing};
    this.tagTread(start,1,z);
  }
  private colors:number[]=[];
  private indices:number[]=[];
  private ink=new THREE.Color();
  face(color:number,...points:Vertex[]){
    const first=this.positions.length/3,ink=this.ink.setHex(color);
    for(const point of points){
      this.positions.push(...point);this.colors.push(ink.r,ink.g,ink.b);
    }
    for(let i=2;i<points.length;i++)this.indices.push(first,first+i-1,first+i);
  }
  loft(axis:Axis,x:number,y:number,z:number,color:number,layers:Layer[],bottom=true){
    let previous:Vertex[]|undefined;
    for(const [h,ring,tint] of layers){
      const next=ring.map(([a,b]):Vertex=>axis==='y'?[x+a,y+h,z+b]:
        axis==='x'?[x+h,y+b,z+a]:[x+a,y-b,z+h]);
      if(previous){
        if(previous.length!==next.length)throw Error('Mismatched miniature rings');
        for(let i=0;i<next.length;i++){
          const j=(i+1)%next.length;
          this.face(tint??color,previous[i],next[i],next[j],previous[j]);
        }
      }else if(bottom)this.face(color,...next);
      previous=next;
    }
    if(previous)this.face(color,...previous.reverse());
  }
  badge(c:number,x:number,y:number,z:number,w:number,d:number){
    this.face(c,[x-w/2,y,z-d/2],[x-w/2,y,z+d/2],[x+w/2,y,z+d/2],[x+w/2,y,z-d/2]);
  }
  block(c:number,x:number,y:number,z:number,w:number,h:number,d:number,cut=0,bevel=0){
    const base=corners(w,d,cut),layers:Layer[]=[[-h/2,base],[h/2-bevel,base]];
    if(bevel)layers.push([h/2,corners(w-bevel*2,d-bevel*2,cut*.72)]);
    this.loft('y',x,y,z,c,layers);
  }
  drum(c:number,x:number,y:number,z:number,r:number,h:number,axis:Axis='y',sides=8){
    const ring=circle(r,sides);
    this.loft(axis,x,y,z,c,[[-h/2,ring],[h/2,ring]]);
  }
  geometry(surface?:(x:number,z:number)=>number){
    const geometry=new THREE.BufferGeometry();
    const p=new THREE.Float32BufferAttribute(this.positions,3);
    // Keep submerged foundations on the bed. Do this once, before normals.
    if(surface)for(let i=0;i<p.count;i++){
      if(p.getY(i)>-.6)p.setY(i,p.getY(i)+surface(p.getX(i),p.getZ(i)));
    }
    geometry.setAttribute('position',p);
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(this.colors,3));
    if(this.axle)geometry.userData.axle=this.axle;
    if(this.tread){
      const data=new Float32Array(this.vertices*2);
      data.set(this.tread);
      geometry.setAttribute('tread',new THREE.BufferAttribute(data,2));
    }
    geometry.setIndex(this.indices);geometry.computeVertexNormals();
    return geometry;
  }
}

const plastic=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.64});
const cache=new Map<string,THREE.BufferGeometry>();
/** Keys come from the finite lists of vehicle types, colour swatches and kits, never player IDs. */
export function miniatureGeometry(key:string,build:(part:Miniature)=>void){
  let geometry=cache.get(key);
  if(!geometry){
    const part=new Miniature();
    build(part);
    geometry=part.geometry();cache.set(key,geometry);
  }
  return geometry;
}
export function miniature(key:string,build:(part:Miniature)=>void,material:THREE.Material=plastic){
  return miniatureMesh(miniatureGeometry(key,build),material);
}
export function miniatureMesh(geometry:THREE.BufferGeometry,material:THREE.Material=plastic){
  const mesh=new THREE.Mesh(geometry,material);
  mesh.castShadow=mesh.receiveShadow=true;
  return mesh;
}
