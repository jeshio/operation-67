import * as THREE from 'three';
import { darkness, INTRO, PULSE, seconds, type Eclipse } from './eclipse';
import type { Simulation } from './simulation';
import { FIELDS, type ArenaId } from './arenas';
import { districtPath } from './district-ground';

const plane=new THREE.PlaneGeometry(1,1);
const black=new THREE.Color(0x120911), red=new THREE.Color(0xff643b);
const frost=new THREE.Color(0xccefff), ember=new THREE.Color(0xaa626f);
const clamp=(x:number)=>Math.max(0,Math.min(1,x));

function draw(size:number,paint:(c:CanvasRenderingContext2D)=>void){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
  paint(canvas.getContext('2d')!);
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
  return texture;
}
let eye:THREE.Texture|undefined;
export function eyeTexture(){
  return eye??=drawEye(false);
}
function drawEye(staring:boolean){
  return draw(128,c=>{
    c.translate(64,64);
    const bloom=c.createRadialGradient(0,0,4,0,0,62);
    bloom.addColorStop(0,'#ff432f');bloom.addColorStop(1,'#ff001100');
    c.fillStyle=bloom;c.fillRect(-64,-64,128,128);
    c.beginPath();
    if(staring){
      c.moveTo(-59,0);c.quadraticCurveTo(0,47,59,0);c.quadraticCurveTo(0,-47,-59,0);
    }else{
      c.moveTo(-57,-24);c.quadraticCurveTo(0,57,57,-24);c.quadraticCurveTo(0,-10,-57,-24);
    }
    c.fillStyle='#ff4026';c.fill();c.clip();
    // Rotate this off-centre pupil towards the driver in the camera plane.
    if(staring)c.translate(19,0);
    c.beginPath();c.arc(0,0,19,0,Math.PI*2);c.fillStyle='#ffdfa1';c.fill();
    c.beginPath();c.ellipse(0,0,6,23,0,0,Math.PI*2);c.fillStyle='#14030a';c.fill();
  });
}
function cracks(id:ArenaId){
  return draw(1024,c=>{
    const {halfWidth:w,halfDepth:h}=FIELDS[id];
    c.setTransform(512/w,0,0,512/h,512,512);
    c.clip(districtPath(id),'evenodd');c.resetTransform();
    let seed=67;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    c.lineJoin='round';
    function branch(x:number,y:number,a:number,n:number){
      const path=new Path2D();path.moveTo(x,y);
      for(let i=0;i<n;i++){
        const turn=a+random()*1.8-.9;
        x+=Math.sin(turn)*(8+random()*16);y+=Math.cos(turn)*(8+random()*16);
        path.lineTo(x,y);
        if(n>8&&i%5===3)branch(x,y,a+(random()<.5?1:-1),6);
      }
      for(const [color,width] of [['#23070aed',9],['#bc001b',4],['#ff6428',1.8]] as const){
        c.lineWidth=width*(n>8?1:.48);c.strokeStyle=color;c.stroke(path);
      }
    }
    for(let i=0;i<19;i++){
      const a=i*Math.PI*2/19;
      branch(512-540*Math.sin(a),512-540*Math.cos(a),a,10+Math.floor(random()*15));
    }
  });
}

/** All scenery is allocated lazily once and reused for subsequent expeditions. */
export class EclipseWorld {
  root=new THREE.Group();
  private stareEye=drawEye(true);
  private eyes=new THREE.InstancedMesh(plane,new THREE.MeshBasicMaterial({map:eyeTexture(),transparent:true,depthWrite:false,toneMapped:false}),192);
  private arena:ArenaId=0;
  private fissures=new THREE.Mesh(plane,new THREE.MeshBasicMaterial({map:cracks(0),transparent:true,depthWrite:false,toneMapped:false}));
  private umbra=new THREE.InstancedMesh(new THREE.CircleGeometry(1,24).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({color:0x10000c,transparent:true,opacity:.72,depthWrite:false}),10);
  private ashes=new THREE.Points(new THREE.BufferGeometry(),new THREE.PointsMaterial({color:0x160b18,size:.14,transparent:true,opacity:.84,depthWrite:false}));
  private obj=new THREE.Object3D();
  constructor(scene:THREE.Scene){
    const fog=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),new THREE.MeshBasicMaterial({color:0x140912}),104);
    const obj=this.obj;
    for(let i=0;i<fog.count;i++){
      const a=i*2.39996,r=28+i%9;
      obj.position.set(Math.sin(a)*r*1.14,-2,Math.cos(a)*r);
      obj.scale.set(4,4+Math.sin(i*12)*3,6);obj.rotation.set(0,a,.26*Math.cos(i));
      obj.updateMatrix();fog.setMatrixAt(i,obj.matrix);
    }
    const coords=new Float32Array(500*3);
    for(let i=0;i<coords.length;i+=3){coords[i]=Math.sin(i*3.94)*24;coords[i+1]=i%16;coords[i+2]=Math.cos(i*4.82)*22;}
    this.ashes.geometry.setAttribute('position',new THREE.BufferAttribute(coords,3));
    this.fissures.rotation.x=-Math.PI/2;this.fissures.position.y=.008;this.fissures.scale.set(39,31,1);
    this.umbra.frustumCulled=this.eyes.frustumCulled=false;this.ashes.frustumCulled=false;
    this.root.add(fog,this.eyes,this.umbra,this.fissures,this.ashes);
    scene.add(this.root);
  }
  update(sim:Simulation,run:Eclipse,camera:THREE.OrthographicCamera,sun:THREE.DirectionalLight,sky:THREE.HemisphereLight,still:boolean){
    const time=seconds(run),t=INTRO+time,blood=clamp((t-3.5)/3),dark=clamp((t-1.6)/2.6);
    const motion=still?0:t,obj=this.obj;
    const beat=still||time<0?0:Math.exp(-(time%PULSE)*1.5);
    const {halfWidth:width,halfDepth:height}=sim.arenaBounds;
    this.root.visible=true;this.root.children[0].visible=t>3.7;
    this.root.children[0].scale.set(width/19,1,height/15);
    const id=sim.expedition?.arena??0;
    if(this.arena!==id){
      this.arena=id;
      this.fissures.material.map?.dispose();
      this.fissures.material.map=cracks(id);
    }
    this.fissures.scale.set(2*width,2*height,1);
    this.ashes.scale.set(width/19,1,height/15);
    sky.color.copy(frost).lerp(black,dark).lerp(ember,blood*.83);
    sky.intensity=2.4-dark*.8;
    sun.color.lerp(red,blood);
    sun.intensity=sun.intensity*(1-dark*.84)+blood*(2.1+beat*.55);
    this.fissures.material.opacity=blood*(.73+.16*Math.sin(motion*2.5)+beat*.1);
    const dim=darkness(run),focus=sim.focus??sim.player;
    const stare=dim&&dim.age<1&&!still?clamp(dim.age*5):0;
    this.eyes.material.map=stare>.5?this.stareEye:eyeTexture();
    this.eyes.material.opacity=clamp((t-6.1)*.8)*(time<0?1:.78+.22*stare);
    for(let i=0;i<192;i++){
      const a=i*2.39996,r=24+i%11;
      obj.position.set(Math.sin(a)*r*1.16*width/19,1.1+i%6,Math.cos(a)*r*height/15);
      obj.quaternion.copy(camera.quaternion);
      let turn=Math.cos(i*1.517)*.38;
      if(stare){
        const dx=focus.x-obj.position.x,dy=.75-obj.position.y,dz=focus.z-obj.position.z,m=camera.matrixWorld.elements;
        const x=dx*m[0]+dy*m[1]+dz*m[2],y=dx*m[4]+dy*m[5]+dz*m[6];
        turn+=(Math.atan2(y,x)-turn)*stare;
      }
      obj.rotateZ(turn);
      const w=1.16+(i%7===0?2.35:.28*(i%4));
      const blink=still?0:.98*Math.pow(Math.max(0,Math.sin(i*1.11+motion*1.5)),45);
      obj.scale.set(w*(1+stare*.35),w*(1-blink*(1-stare)+stare),1);
      obj.updateMatrix();this.eyes.setMatrixAt(i,obj.matrix);
    }
    this.eyes.instanceMatrix.needsUpdate=true;
    const living=(sim.allies??[sim.player]).filter(a=>a.hp>0);
    this.umbra.material.opacity=dark*(time<0?.64:.23);
    for(let i=0;i<10;i++){
      const tank=living[i],angle=i*1.69+motion*.17;
      const length=tank?Math.max(.5,blood*(time<0?8:3)):13;
      obj.position.set(tank?tank.x+Math.sin(angle)*length:width*Math.sin(angle),.024,tank?tank.z+Math.cos(angle)*length:height*Math.cos(angle));
      obj.rotation.set(0,angle+(tank?0:.73),0);obj.scale.set(tank?.75:2,1,length);
      obj.updateMatrix();this.umbra.setMatrixAt(i,obj.matrix);
    }
    this.umbra.instanceMatrix.needsUpdate=true;
    this.ashes.visible=t>4;
    const attr=this.ashes.geometry.getAttribute('position');
    for(let i=0;i<attr.count;i++){
      attr.setY(i,(i*2.735+motion*(.5+i%5*.25))%16);
      attr.setX(i,Math.sin(i*11.82)*24+Math.sin(motion*.73+i)*2);
    }
    attr.needsUpdate=true;
  }
}
