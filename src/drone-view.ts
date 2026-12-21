import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import type {Tank,Point} from './simulation';
import type {Carrier} from './workshop-view';
import {NET} from './net/config';
import {droneCount,MAX_DRONES} from './drones';

// A cooldown reset can leave both a flying station and a newly placed one.
const capacity=NET.players*(MAX_DRONES+2);
const motors=[[-.6,.5],[.6,.5],[-.53,-.48],[.53,-.48]];
const graphite=0x182b40,alloy=0x526578;
const clamp=(n:number)=>Math.min(1,Math.max(0,n));

// All static parts, including the underslung camera, share a single hull.
// The light upper shell takes the squadron colour from the instance.
function airframe(){
  const pieces:THREE.BufferGeometry[]=[];
  function add(g:THREE.BufferGeometry,c:number,x:number,y:number,z:number){
    const part=g.index?g.toNonIndexed():g;
    part.deleteAttribute('uv');
    const tint=new THREE.Color(c),n=part.getAttribute('position').count;
    const colors=new THREE.BufferAttribute(new Float32Array(n*3),3);
    for(let i=0;i<n;i++)colors.setXYZ(i,tint.r,tint.g,tint.b);
    part.setAttribute('color',colors);part.translate(x,y,z);
    pieces.push(part);
  }
  add(new THREE.IcosahedronGeometry(1,0).scale(.38,.24,.76),graphite,0,0,0);
  add(new THREE.DodecahedronGeometry(1,0).scale(.31,.17,.62),0xffffff,0,.105,-.03);
  add(new THREE.BoxGeometry(.19,.08,.32),alloy,0,.24,-.19);
  add(new THREE.CylinderGeometry(.14,.17,.28,8).rotateX(Math.PI/2),graphite,0,-.07,.55);
  for(const [x,z] of motors){
    add(new THREE.BoxGeometry(.105,.1,Math.hypot(x,z)).rotateY(Math.atan2(x,z)),graphite,x/2,0,z/2);
    add(new THREE.CylinderGeometry(.14,.09,.24,8),alloy,x,.04,z);
    add(new THREE.CylinderGeometry(.115,.115,.08,8),graphite,x,.15,z);
  }
  return mergeGeometries(pieces);
}

// Translucent sweep with two opposing blades, a hub and short white tips.
// Its phase is shared by all craft, with adjacent motors counter-rotating.
function propellers(){
  return new THREE.InstancedMesh(new THREE.PlaneGeometry(2,2).rotateX(-Math.PI/2),
    new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,toneMapped:false,
      vertexShader:`varying vec2 p;
        void main(){
          p=position.xz;
          gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
        }`,
      fragmentShader:`varying vec2 p;
        void main(){
          float r=length(p);
          float blade=1.-smoothstep(.09,.25,abs(p.x+.13*p.y*r));
          float hub=1.-smoothstep(.14,.31,r);
          float edge=smoothstep(.76,.94,r);
          vec3 col=mix(vec3(.085,.15,.23),vec3(.88,.98,1.),max(hub,edge*blade));
          gl_FragColor=vec4(col,(.24+.13*edge+.58*max(hub,blade))*(1.-smoothstep(.87,1.,r)));
        }`
    }),capacity*4);
}

const hull=airframe();
export class DroneView{
  private parts=new THREE.InstancedMesh(hull,new THREE.MeshStandardMaterial({vertexColors:true,flatShading:true}),capacity);
  private rotors=propellers();
  private lights=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial({toneMapped:false}),capacity*4);
  private batches=[this.parts,this.rotors,this.lights];
  private pose=new THREE.Object3D();
  private color=new THREE.Color();
  private delta=new THREE.Vector3();
  private forward=new THREE.Vector3(0,0,1);
  private base=new THREE.Matrix4();
  private matrix=new THREE.Matrix4();
  constructor(scene:THREE.Scene){
    this.parts.name='drone-hulls';this.lights.name='drone-lights';this.rotors.name='drone-rotors';
    for(const mesh of this.batches){
      mesh.frustumCulled=false;mesh.visible=false;mesh.count=0;scene.add(mesh);
    }
  }
  reset(){for(const mesh of this.batches)mesh.visible=false;}
  private lamp(c:number,x:number,y:number,z:number,w:number,h:number,d:number){
    this.pose.position.set(x,y,z);this.pose.scale.set(w,h,d);this.pose.rotation.set(0,0,0);
    this.pose.updateMatrix();
    this.lights.setMatrixAt(this.lights.count,this.matrix.multiplyMatrices(this.base,this.pose.matrix));
    this.lights.setColorAt(this.lights.count++,this.color.setHex(c));
  }
  private craft(x:number,y:number,z:number,yaw:number,size:number,paint:number,phase:number,tilt:number,lamp:number){
    this.pose.position.set(x,y,z);this.pose.rotation.set(tilt,yaw,0,'YXZ');this.pose.scale.setScalar(size);
    this.pose.updateMatrix();this.base.copy(this.pose.matrix);
    this.parts.setMatrixAt(this.parts.count,this.base);
    this.parts.setColorAt(this.parts.count++,this.color.setHex(paint));
    for(const [i,[mx,mz]] of motors.entries()){
      this.pose.position.set(mx,.22,mz);
      this.pose.rotation.set(0,phase*22*(mx*mz<0?1:-1)+1.35*i,0);
      this.pose.scale.set(.44,1,.44);this.pose.updateMatrix();
      this.rotors.setMatrixAt(this.rotors.count++,this.matrix.multiplyMatrices(this.base,this.pose.matrix));
    }
    this.lamp(lamp,0,-.06,.7,.18,.13,.08);
    for(const side of [-1,1])this.lamp(lamp,.235*side,.16,.05,.075,.07,.46);
  }
  private beam(x:number,y:number,z:number,to:Point,color:number){
    this.delta.set(to.x-x,.65-y,to.z-z);
    this.pose.position.set(x,y,z).addScaledVector(this.delta,.5);
    this.pose.scale.set(.061,.061,this.delta.length());
    this.pose.quaternion.setFromUnitVectors(this.forward,this.delta.normalize());
    this.pose.updateMatrix();
    this.lights.setMatrixAt(this.lights.count,this.pose.matrix);
    this.lights.setColorAt(this.lights.count++,this.color.setHex(color));
  }
  update(crew:Tank[],clock:number,reduced:boolean,point:(t:Tank)=>Point,wave:number,elapsed:number,carriers:readonly Carrier[]=[]){
    for(const mesh of this.batches)mesh.count=0;
    const phase=reduced?0:clock,standard=droneCount(wave,false);
    for(const t of crew){
      if(t.role!=='engineer'||t.hp<=0||t.netInactive)continue;
      const f=t.kit?.flight,lift=t.kit?.airlift,p=point(t);
      const target=lift&&!lift.landed?crew.find(q=>q.id===lift.to):undefined;
      const n=droneCount(wave,lift?!!target:(t.netPower??0)>0);
      for(let i=0;i<n;i++){
        const medic=i>=standard,side=i===standard?1:-1;
        const a=medic ? 0.55*phase+(i-standard)*Math.PI-.71 : phase*.82+i*2*Math.PI/standard-1.21;
        const r=medic?3.38:standard>2?2.42:2.06;
        let x=p.x+r*Math.cos(a),z=p.z+r*Math.sin(a),y=(medic?2.55:1.95)+.11*Math.sin(phase*4+i);
        let yaw=-a,tilt=reduced?0:.12;
        const lamp=medic?0xffd554:wave>30?0x7aeaff:0x55ffb7;
        if(medic&&lift&&target){
          const goal=point(target),u=reduced?1:clamp((elapsed-lift.start)/(lift.until-lift.start)/.82);
          const v=u*u*(3-2*u),arc=Math.sin(v*Math.PI);
          const sx=lift.x+r*Math.cos(a),sz=lift.z+r*Math.sin(a);
          x=sx+(goal.x+side*1.21-sx)*v;z=sz+(goal.z-side*1.03-sz)*v;
          y=2.55-.46*v+arc*1.47;
          yaw=Math.atan2(goal.x-lift.x,goal.z-lift.z);tilt=.34*arc;
          this.beam(x,y,z,goal,lamp);
        }else{
          const beam=f&&f.next-elapsed>=.89&&f.beams.find(b=>b.unit===i);
          if(beam)this.beam(x,y,z,beam,beam.kind==='cool'?0x49cdff:beam.kind==='repair'?0x4eff99:beam.kind==='arc'?0xffb063:0x82eaff);
        }
        this.craft(x,y,z,yaw,medic?1.25:1,medic?0xffaf37:0xa2e4ef,phase,tilt,lamp);
      }
    }
    for(const c of carriers)this.craft(c.x,c.y,c.z,.71,c.size,0x35f5a1,c.spin,0,0x78fff0);
    for(const mesh of this.batches){
      mesh.visible=mesh.count>0;
      if(mesh.visible){mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;}
    }
  }
}
