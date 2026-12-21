import { RESCUE } from './tactics';
import { markerHeight, type Surface } from './crossing-height';
import * as THREE from 'three';
import type { Simulation } from './simulation';
const cube=new THREE.BoxGeometry(1,1,1), sphere=new THREE.SphereGeometry(1,12,6,0,Math.PI*2,0,Math.PI/2),ring=new THREE.RingGeometry(.94,1,40),disc=new THREE.CircleGeometry(1,40);
const paint=new THREE.MeshStandardMaterial({color:0x526d70,roughness:.86}),wood=new THREE.MeshStandardMaterial({color:0x927349,roughness:.92}),metal=new THREE.MeshStandardMaterial({color:0x283c47,roughness:.8}),cloth=new THREE.MeshStandardMaterial({color:0xd7ddc1,side:THREE.DoubleSide,roughness:1}),green=new THREE.MeshBasicMaterial({color:0x90e5b8,toneMapped:false}),white=new THREE.MeshBasicMaterial({color:0xe7f7e7}),shade=new THREE.MeshBasicMaterial({color:0x59bb93,transparent:true,opacity:.12,depthWrite:false,side:THREE.DoubleSide});
function box(g:THREE.Group,w:number,h:number,d:number,x:number,y:number,z:number,m:THREE.Material){const q=new THREE.Mesh(cube,m);q.scale.set(w,h,d);q.position.set(x,y,z);q.castShadow=true;g.add(q);return q;}
function ground(g:THREE.Group,r:number){const fill=new THREE.Mesh(disc,shade),edge=new THREE.Mesh(ring,green);for(const q of [fill,edge]){q.rotation.x=-Math.PI/2;q.scale.setScalar(r);g.add(q);}return g;}
function mark(g:THREE.Group){box(g,.9,.025,.23,0,.025,0,green);box(g,.23,.025,.9,0,.03,0,green);}
function makeDelivery(){
 const root=new THREE.Group(),plane=new THREE.Group(),crate=new THREE.Group(),parachute=new THREE.Group(),target=ground(new THREE.Group(),1.4);target.position.y=.09;mark(target);root.add(plane,crate,target);
 box(plane,.85,.7,4.2,0,0,0,paint);box(plane,6,.16,1.05,0,0,.3,paint);box(plane,2.8,.12,.65,0,.25,-1.65,paint);box(plane,.12,.95,.7,0,.6,-1.65,paint);box(plane,.65,.26,.65,0,.42,1.15,metal);
 for(const x of [-1.7,1.7]){box(plane,.48,.48,1.4,x,-.15,.6,metal);box(plane,.95,.065,.09,x,-.15,1.34,white);}box(plane,.95,.025,.15,0,.38,-.1,white);plane.rotation.y=Math.PI/2;
 box(crate,1.2,1.05,1.2,0,0,0,wood);for(const x of [-.45,.45])box(crate,.1,1.08,1.23,x,0,0,metal);box(crate,.68,.025,.2,0,.54,0,white);box(crate,.2,.025,.68,0,.55,0,white);
 const canopy=new THREE.Mesh(sphere,cloth);canopy.scale.set(1.9,.8,1.9);canopy.position.y=2.2;parachute.add(canopy);
 for(const x of [-.7,.7])for(const z of [-.7,.7]){const cord=box(parachute,.025,2,.025,x,1.2,z,cloth);cord.rotation.z=-x*.2;cord.rotation.x=z*.2;}crate.add(parachute);
 const shadow=new THREE.Mesh(disc,new THREE.MeshBasicMaterial({color:0x18344a,transparent:true,opacity:.25,depthWrite:false}));
 shadow.rotation.x=-Math.PI/2;shadow.position.y=.1;root.add(shadow);
 return {root,plane,crate,target,shadow};
}
/** Persistent geometry and absolute game time make reconnects show only the current stage. */
export class SupportView {
 private beacons:THREE.Group[]=[];
 readonly root=new THREE.Group();private flights=new Map<number,ReturnType<typeof makeDelivery>>();private time=0;private zone=ground(new THREE.Group(),2.6);
 constructor(){mark(this.zone);this.zone.position.y=.13;this.root.add(this.zone);this.zone.visible=false;}
 reset(){for(const beacon of this.beacons)beacon.visible=false;this.time=0;for(const v of this.flights.values()){this.root.remove(v.root);v.shadow.material.dispose();}this.flights.clear();this.zone.visible=false;}
 update(sim:Simulation,reduced:boolean,dt=0,surface?:Surface){
  this.time=Math.max(sim.elapsed,Math.min(sim.elapsed+.05,this.time+dt));
  const active=sim.phase==='playing'||sim.phase==='paused';this.root.visible=active;
  const ids=new Set(sim.deliveries.map(d=>d.id));for(const [id,v] of this.flights)if(!ids.has(id)){this.root.remove(v.root);v.shadow.material.dispose();this.flights.delete(id);}
  for(const d of sim.deliveries){let v=this.flights.get(d.id);if(!v){v=makeDelivery();this.flights.set(d.id,v);this.root.add(v.root);}v.root.position.set(d.x,surface?.(d.x,d.z)??0,d.z);
   const age=this.time-d.startAt;v.plane.visible=!reduced&&age>=0&&age<2;v.crate.visible=!reduced&&age>=1&&age<3;
   const fall=Math.min(1,Math.max(0,(age-1)*.5));
   v.shadow.visible=v.crate.visible;v.shadow.scale.setScalar(1.72-fall*.94);
   v.shadow.material.opacity=.09+.26*fall;
   v.crate.rotation.z=.16*Math.sin(age*6)*(1-fall);
   v.plane.position.set(-27+age*27,8,0);v.crate.position.set(Math.sin(age*6)*.52*(1-fall),.6+Math.max(0,3-age)*3,0);v.target.visible=true;
  }
  for(let i=0;i<Math.max(this.beacons.length,sim.rescueSites.length);i++){
   const point=sim.rescueSites[i];
   let beacon=this.beacons[i];
   if(!beacon){
    beacon=ground(new THREE.Group(),RESCUE.radius);
    box(beacon,1.35,.2,1.35,0,.15,0,metal);
    const badge=new THREE.Group();badge.position.y=.26;mark(badge);beacon.add(badge);
    this.beacons.push(beacon);this.root.add(beacon);
   }
   beacon.visible=!!point;
   if(point)beacon.position.set(point.x,markerHeight(surface,point.x,point.z,RESCUE.radius,.11),point.z);
  }
  const zone=sim.repairZone;
  this.zone.visible=!!zone;if(zone)this.zone.position.set(zone.x,markerHeight(surface,zone.x,zone.z,2.6,.13),zone.z);
 }
}
