import * as THREE from 'three';

// Inverse of the stereographic grid in the glass shader. Adjacent shards
// share positions but have independent pivots, including at the crown.
export const gridRadius=6.3;
function project(p:THREE.Vector2){
  const r2=gridRadius**2,d=p.lengthSq();
  return new THREE.Vector3(2*gridRadius*p.x,r2-d,2*gridRadius*p.y).divideScalar(r2+d);
}

// Cut the bottom row at ground level so it stays on the gameplay radius.
function clip(cell:THREE.Vector2[]){
  const poly:THREE.Vector2[]=[];
  for(let i=0;i<cell.length;i++){
    const a=cell[i],b=cell[(i+1)%cell.length];
    const inside=a.lengthSq()<=gridRadius**2;
    if(inside)poly.push(a);
    if(inside===(b.lengthSq()<=gridRadius**2))continue;
    const dir=b.clone().sub(a).normalize(),along=a.dot(dir);
    const root=Math.sqrt(along*along+gridRadius**2-a.lengthSq());
    poly.push(a.clone().addScaledVector(dir,(inside?root:-root)-along));
  }
  return poly;
}

export function domeGlass(){
  const points:number[]=[],pivots:number[]=[],edges:number[]=[],indices:number[]=[];
  const random=(i:number)=>THREE.MathUtils.euclideanModulo(Math.sin(i*37.91+5)*32768,1);
  function shard(poly:THREE.Vector2[]){
    const center=new THREE.Vector2();
    for(const p of poly)center.add(p);
    const pivot=project(center.divideScalar(poly.length));
    const start=edges.length,seed=random(start);
    const vertex=(v:THREE.Vector3,edge:number)=>{
      points.push(v.x,v.y,v.z);
      pivots.push(pivot.x,pivot.y,pivot.z,seed);
      edges.push(edge);
    };
    vertex(pivot,0);
    poly.forEach((p,i)=>{
      vertex(project(p),1);
      indices.push(start,start+1+i,start+1+(i+1)%poly.length);
    });
  }
  const rowHeight=Math.sqrt(3)/2;
  for(let j=-8;j<=8;j++)for(let i=-7;i<=7;i++){
    const x=i+(j%2)*.5,y=j*rowHeight;
    const corners=Array.from({length:6},(_,k)=>{
      const angle=Math.PI/2-k*Math.PI/3;
      return new THREE.Vector2(x+Math.cos(angle)/Math.sqrt(3),y+Math.sin(angle)/Math.sqrt(3));
    });
    const poly=clip(corners);
    if(poly.length<3)continue;
    // Some panes split across a diagonal, others come away in one piece.
    const seed=random(i+17*j);
    if(poly.length===6&&seed<.6){
      const at=Math.floor(seed*5);
      const rotated=poly.slice(at).concat(poly.slice(0,at));
      shard(rotated.slice(0,4));
      shard([...rotated.slice(3),rotated[0]]);
    }else shard(poly);
  }
  const mesh=new THREE.BufferGeometry();
  mesh.setIndex(indices);
  const positions=new THREE.Float32BufferAttribute(points,3);
  mesh.setAttribute('position',positions);
  mesh.setAttribute('normal',positions);
  mesh.setAttribute('shard',new THREE.Float32BufferAttribute(pivots,4));
  mesh.setAttribute('border',new THREE.Float32BufferAttribute(edges,1));
  // Include the vertex shader's outward travel when culling at the screen edge.
  mesh.boundingSphere=new THREE.Sphere(new THREE.Vector3(),2);
  return mesh;
}

export const glassVertex=`
attribute vec4 shard;
attribute float border;
uniform float fracture, charge;
varying vec3 localPos,viewNormal;
varying float edge,flight;
void main(){
  localPos=position;
  edge=border;
  vec3 p=position;
  flight=0.;
  if(fracture>0.){
    // Crack from the crown down. The foot holds until the shock reaches it.
    float seed=shard.w;
    float start=.29+.34*(1.-shard.y)+.09*seed;
    flight=max(0.,(fracture-start)/(1.-start));
    float t=flight*(1.4-.4*flight);
    vec3 axis=normalize(vec3(cos(seed*36.),.4,sin(seed*36.)));
    float angle=t*(1.1+3.8*seed);
    vec3 v=position-shard.xyz;
    vec3 spun=v*cos(angle)+cross(axis,v)*sin(angle)+axis*dot(axis,v)*(1.-cos(angle));
    float burst=(.55+.45*charge)*(.29+.48*seed);
    p=shard.xyz*(1.+burst*t)+spun*(1.-smoothstep(.1,1.,flight));
    p.y+=t*(.18+.14*seed)-.43*t*t;
  }
  viewNormal=normalMatrix*normal;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`;
