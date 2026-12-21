import { textureCanvas } from './texture-canvas';
import * as THREE from 'three';
import { viewWidth, type BattleCamera } from './camera';
import { holidayStrength, HOLIDAY, type HolidayEvent } from './holiday';
import { HolidayEffects } from './holiday-effects';
import { raceBox, racePaint } from './race-scenery';
import type { RaceState } from './race';
import type { Point, Tank } from './simulation';

const scarlet=racePaint(0xd34a36,.18), deepRed=racePaint(0x9b3733,.27);
const gold=racePaint(0xe4b765,.52,.45), white=racePaint(0xf5ebd8), dark=racePaint(0x25363d);
const fleece=racePaint(0xfff0d7), skin=racePaint(0xeab28d), bag=racePaint(0x246e59);
const fur=racePaint(0x945c46), antler=racePaint(0xc08d60);
const light=new THREE.MeshBasicMaterial({color:0xffe6a3,toneMapped:false});
const round=new THREE.SphereGeometry(1,12,8), cone=new THREE.ConeGeometry(1,1,10);
const sparkGeometry=new THREE.IcosahedronGeometry(1,0);
const up=new THREE.Vector3(0,1,0);
const flakeCount=740,sparkCount=48;

function part(geometry:THREE.BufferGeometry,material:THREE.Material,x:number,y:number,z:number,w:number,h:number,d:number){
  const mesh=new THREE.Mesh(geometry,material);
  mesh.position.set(x,y,z);
  mesh.scale.set(w,h,d);
  return mesh;
}
const block=(material:THREE.Material,x:number,y:number,z:number,w:number,h:number,d:number)=>part(raceBox,material,x,y,z,w,h,d);
const ball=(material:THREE.Material,x:number,y:number,z:number,w:number,h:number,d:number)=>part(round,material,x,y,z,w,h,d);

function curve(points:THREE.Vector3[],material:THREE.Material,radius:number){
  return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),14,radius,6),material);
}

function reindeer(x:number,z:number){
  const body=new THREE.Group(), legs:THREE.Group[]=[];
  body.position.set(x,0,z);
  body.add(ball(fur,0,.53,0,.28,.35,.64),ball(fleece,0,.54,.24,.207,.28,.44),
    ball(fur,0,.92,.46,.17,.42,.18),ball(fur,0,1.12,.64,.20,.205,.28),ball(dark,0,1.086,.864,.125,.088,.108),
    block(scarlet,0,.65,.29,.43,.12,.17),ball(gold,0,.54,.49,.072,.088,.06));
  for(const side of [-1,1]){
    body.add(ball(fur,side*.18,1.20,.57,.084,.093,.173),ball(dark,side*.155,1.18,.78,.038,.045,.04));
    const stem=new THREE.Vector3(side*.10,1.24,.53);
    const fork=new THREE.Vector3(side*.29,1.46,.44), tip=new THREE.Vector3(side*.34,1.64,.58);
    body.add(curve([stem,fork,tip],antler,.037),
      curve([fork,new THREE.Vector3(side*.43,1.52,.38),new THREE.Vector3(side*.47,1.62,.36)],antler,.027));
    for(const z of [-.38,.36]){
      const leg=new THREE.Group();
      leg.position.set(side*.16,.42,z);
      leg.add(block(fur,0,-.16,.025,.10,.39,.11),block(dark,0,-.367,.035,.126,.11,.14));
      body.add(leg);
      legs.push(leg);
    }
  }
  return {body,legs};
}

function sleigh(){
  const rig=new THREE.Group(), rear=new THREE.Group();
  rear.add(block(deepRed,0,.49,0,1.57,.35,1.92),
    ball(scarlet,0,.67,.91,.74,.38,.48),block(white,0,.83,-.87,1.48,.14,.21));
  for(const x of [-.69,.69]){
    rear.add(block(scarlet,x,.66,0,.15,.39,1.85),block(gold,x,.854,.01,.17,.082,1.74));
    rear.add(curve([
      new THREE.Vector3(x,.152,-1.29),new THREE.Vector3(x,.092,-.54),
      new THREE.Vector3(x,.10,.60),new THREE.Vector3(x,.27,1.24),new THREE.Vector3(x,.50,1.39),
    ],gold,.056));
    for(const z of [-.69,.63])rear.add(block(gold,x,.31,z,.07,.37,.075));
    rear.add(ball(light,x,.58,1.09,.094,.1,.087));
  }

  rear.add(ball(bag,0,.99,-.67,.50,.53,.44),ball(gold,.24,1.41,-.73,.131,.15,.113),
    block(scarlet,-.38,1.21,-.78,.34,.34,.34),block(gold,-.38,1.39,-.78,.08,.026,.34));
  rear.add(ball(scarlet,0,1.14,.27,.39,.46,.34),block(dark,0,1.03,.54,.60,.115,.10),
    block(gold,0,1.03,.62,.16,.135,.05),
    ball(skin,0,1.63,.37,.255,.27,.24),ball(fleece,0,1.49,.53,.255,.23,.145),
    ball(skin,0,1.646,.60,.074,.069,.081),ball(white,0,1.814,.36,.276,.09,.26));
  for(const side of [-1,1]){
    rear.add(ball(scarlet,side*.328,1.226,.38,.15,.22,.21),
      ball(fleece,side*.34,1.22,.55,.124,.105,.112),
      ball(dark,side*.122,1.69,.575,.026,.029,.03));
  }
  const cap=part(cone,scarlet,0,2.025,.35,.257,.465,.26);
  cap.rotation.x=-.30;
  rear.add(cap,ball(white,0,2.246,.268,.086,.084,.084));
  rig.add(rear);

  const herd=[reindeer(-.46,2.28),reindeer(.46,2.37)];
  for(const {body} of herd)rig.add(body);
  for(const side of [-1,1])rig.add(curve([
    new THREE.Vector3(side*.34,1.24,.55),new THREE.Vector3(side*.46,.75,1.59),new THREE.Vector3(side*.46,.65,2.61),
  ],gold,.02));
  return {rig,legs:herd.flatMap(deer=>deer.legs)};
}

function flakeTexture(){
  const canvas=textureCanvas();
  canvas.width=canvas.height=32;
  const ctx=canvas.getContext('2d')!, glow=ctx.createRadialGradient(16,16,1,16,16,16);
  glow.addColorStop(0,'rgba(255,255,255,1)');
  glow.addColorStop(.42,'rgba(255,255,255,.82)');
  glow.addColorStop(1,'rgba(255,255,255,0)');
  ctx.fillStyle=glow;
  ctx.fillRect(0,0,32,32);
  return new THREE.CanvasTexture(canvas);
}
const wrap=(value:number,length:number)=>value-length*Math.floor(value/length);

export class HolidayView {
  readonly root=new THREE.Group();
  private pixels=new Float32Array(flakeCount*3);
  private seeds=Array.from({length:flakeCount},(_,i)=>({
    x:wrap(i*.618033988,1),y:wrap(i*.41421356,1),z:wrap(i*.73205081,1),speed:1.04+(i%11)*.17,
  }));
  private snowGeometry=new THREE.BufferGeometry();
  private snowMaterial=new THREE.PointsMaterial({color:0xffffff,map:flakeTexture(),size:3.4,sizeAttenuation:false,
    transparent:true,opacity:.83,depthWrite:false,toneMapped:false});
  private santa=sleigh();
  private effects=new HolidayEffects();
  private trail=new THREE.InstancedMesh(sparkGeometry,new THREE.MeshBasicMaterial({color:0xffdea6,toneMapped:false}),sparkCount);
  private matrix=new THREE.Object3D();
  private cameraRight=new THREE.Vector3();
  private heading=new THREE.Vector3();
  private snowTime=0;
  private snowX=0;
  private snowY=0;

  constructor(){
    const attribute=new THREE.BufferAttribute(this.pixels,3).setUsage(THREE.DynamicDrawUsage);
    this.snowGeometry.setAttribute('position',attribute);
    const snow=new THREE.Points(this.snowGeometry,this.snowMaterial);
    snow.frustumCulled=false;
    this.trail.frustumCulled=false;
    this.trail.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.santa.rig.visible=false;
    this.trail.visible=false;
    this.root.add(snow,this.santa.rig,this.trail,this.effects.root);
  }

  update(event:HolidayEvent|undefined,time:number,delta:number,focus:Point,camera:BattleCamera,drivers:readonly Tank[],race:RaceState|undefined,mobile:boolean,reducedMotion:boolean,simplified=false){
    this.effects.update(event,time,race,drivers,mobile,reducedMotion);
    const storm=event?.effect==='blizzard'?holidayStrength(event,time):0;
    const count=Math.round(reducedMotion||simplified?175+90*storm:mobile?380+200*storm:530+(flakeCount-530)*storm);
    const dt=reducedMotion?0:delta;
    this.snowTime+=dt;
    this.snowX+=dt*(.61+5.25*storm);
    this.snowY+=dt*(1+.66*storm);
    const width=viewWidth(camera,focus);
    const span=Math.max(47,width+15);
    for(let i=0;i<count;i++){
      const flake=this.seeds[i];
      const v=i*3;
      this.pixels[v]=focus.x+wrap(flake.x*span+this.snowX+Math.sin(this.snowTime*.57+i)*.45-focus.x+span/2,span)-span/2;
      this.pixels[v+1]=.42+wrap(flake.y*18-this.snowY*flake.speed,18);
      this.pixels[v+2]=focus.z+wrap(flake.z*span+this.snowTime*.23-focus.z+span/2,span)-span/2;
    }
    this.snowMaterial.size=3.4+(mobile?2.5:3.5)*storm;
    this.snowMaterial.opacity=.79+.17*storm;
    this.snowGeometry.setDrawRange(0,count);
    const positions=this.snowGeometry.attributes.position as THREE.BufferAttribute;
    positions.clearUpdateRanges();
    positions.addUpdateRange(0,count*3);
    positions.needsUpdate=true;

    const age=event?time-event.from:Infinity, fly=age<HOLIDAY.flyover;
    this.santa.rig.visible=fly;
    this.trail.visible=fly&&!reducedMotion;
    if(!fly)return;
    const progress=reducedMotion ? 0.43 : age/HOLIDAY.flyover;
    this.cameraRight.setFromMatrixColumn(camera.matrixWorld,0).setY(0).normalize();
    const lateral=(progress-.5)*(width+16);
    this.heading.copy(this.cameraRight).applyAxisAngle(up,-.18);
    this.santa.rig.position.set(focus.x+this.heading.x*lateral,5.1+Math.sin(progress*Math.PI)*1.8,focus.z+this.heading.z*lateral);
    this.santa.rig.rotation.set(0,Math.atan2(this.heading.x,this.heading.z),reducedMotion?0:Math.sin(progress*Math.PI*2)*.10);
    for(const [index,leg] of this.santa.legs.entries())leg.rotation.x=reducedMotion ? 0.2 : Math.sin(age*12+index*Math.PI*.85)*.55;
    for(let i=0;i<sparkCount&&this.trail.visible;i++){
      const progress=i/sparkCount, stagger=Math.sin(i*3.13+age*2.7), trail=this.santa.rig.position;
      this.matrix.position.set(trail.x-this.heading.x*(1+progress*9.5)+this.heading.z*stagger*progress,
        trail.y+.18-progress*2.15+Math.cos(i*2.4)*progress,
        trail.z-this.heading.z*(1+progress*9.5)-this.heading.x*stagger*progress);
      this.matrix.scale.setScalar((.115+Math.sin(i*17+age*9)*.055)*(1-progress*.68));
      this.matrix.updateMatrix();
      this.trail.setMatrixAt(i,this.matrix.matrix);
    }
    if(this.trail.visible)this.trail.instanceMatrix.needsUpdate=true;
  }
}
