import * as THREE from 'three';
import { artilleryImpacts, artilleryPosition } from './artillery';
import { BALANCE } from './config';
import type { EclipseShots } from './eclipse-shots';
import type { Hazard } from './simulation';

const samples=12, maxFlights=BALANCE.hazards*4;
const puff=new THREE.IcosahedronGeometry(1,1);
const white=new THREE.Color(0xe4e0d5), grey=new THREE.Color(0x47535d);
const ember=new THREE.Color(0xff1837),ink=new THREE.Color(0x1f011b);
const shellColor=new THREE.Color(0xffc662), rocketColor=new THREE.Color(0xff7940);
const up=new THREE.Vector3(0,0,1);

export class ArtilleryView {
  readonly root=new THREE.Group();
  private smoke=new THREE.InstancedMesh(puff,new THREE.MeshBasicMaterial({transparent:true,opacity:.43,depthWrite:false,toneMapped:false}),maxFlights*samples);
  private rounds=new THREE.InstancedMesh(puff,new THREE.MeshBasicMaterial({toneMapped:false}),maxFlights);
  private flames=new THREE.InstancedMesh(puff,new THREE.MeshBasicMaterial({color:0xffe6a3,toneMapped:false}),maxFlights);
  private phase=new Map<number,{delay:number;drawnFor:number}>();
  private scratch=new THREE.Object3D();
  private along=new THREE.Vector3();
  private shade=new THREE.Color();

  constructor(){
    for(const group of [this.smoke,this.rounds,this.flames]){
      group.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      group.frustumCulled=false;
      this.root.add(group);
    }
    this.smoke.renderOrder=2;
    this.reset();
  }

  reset(){
    this.phase.clear();
    this.smoke.count=this.rounds.count=this.flames.count=0;
  }

  update(hazards:Hazard[],dt:number,reducedMotion:boolean,eclipse?:EclipseShots){
    let smokes=0, rounds=0, flames=0;
    const present=new Set<number>();
    for(const hazard of hazards){
      const flight=hazard.artillery;
      if(!flight||hazard.delay<-.25)continue;
      present.add(hazard.id);
      let phase=this.phase.get(hazard.id);
      if(!phase||phase.delay!==hazard.delay){
        phase={delay:hazard.delay,drawnFor:0};
        this.phase.set(hazard.id,phase);
      }else phase.drawnFor=Math.min(.05,phase.drawnFor+dt);
      const rocket=flight.style==='rocket', impacted=hazard.delay<=0;
      const progress=impacted?1:Math.min(.997,1-Math.max(0,hazard.delay-phase.drawnFor)/flight.duration);
      const fade=THREE.MathUtils.clamp(1+hazard.delay/.25,0,1);
      const trailCount=reducedMotion?6:samples;
      for(const target of artilleryImpacts(hazard)){
        const tip=artilleryPosition(flight,target,progress);
        const behind=artilleryPosition(flight,target,progress-.021);
        this.along.set(tip.x-behind.x,tip.y-behind.y,tip.z-behind.z);
        if(this.along.lengthSq()<1e-8)this.along.set(target.x-tip.x,.7,target.z-tip.z);
        this.scratch.quaternion.setFromUnitVectors(up,this.along.normalize());
        const cursed=eclipse&&!rocket&&hazard.kind==='circle';
        if(!impacted&&!(cursed&&eclipse.orb(tip,hazard.id))){
          this.scratch.position.set(tip.x,tip.y,tip.z);
          this.scratch.scale.set(rocket?.19:.14,rocket?.19:.14,rocket?.58:.32);
          this.scratch.updateMatrix();
          this.rounds.setMatrixAt(rounds,this.scratch.matrix);
          this.rounds.setColorAt(rounds++,rocket?rocketColor:shellColor);
          if(rocket){
            this.scratch.position.addScaledVector(this.along,-.64);
            this.scratch.scale.set(.12,.12,.43);
            this.scratch.updateMatrix();
            this.flames.setMatrixAt(flames++,this.scratch.matrix);
          }
        }
        for(let i=1;i<=trailCount;i++){
          const age=i/trailCount, past=progress-age*(rocket?.53:.36);
          if(past<0)break;
          const at=artilleryPosition(flight,target,past), wiggle=hazard.id*2.17+i*1.93;
          const radius=cursed?.35-age*.19:(rocket?.23:.14)+age*(rocket?.53:.33);
          this.scratch.position.set(at.x+Math.sin(wiggle)*radius*.31,at.y+age*.25,at.z+Math.cos(wiggle)*radius*.31);
          this.scratch.rotation.set(wiggle,age,wiggle*.31);
          this.scratch.scale.setScalar(radius*fade*(1-age*.16));
          this.scratch.updateMatrix();
          this.smoke.setMatrixAt(smokes,this.scratch.matrix);
          this.smoke.setColorAt(smokes++,cursed?this.shade.copy(ember).lerp(ink,Math.min(1,age*1.6))
            :this.shade.copy(white).lerp(grey,age*.82));
        }
      }
    }
    for(const id of this.phase.keys())if(!present.has(id))this.phase.delete(id);
    this.smoke.count=smokes;
    this.rounds.count=rounds;
    this.flames.count=flames;
    for(const group of [this.smoke,this.rounds,this.flames]){
      if(group.count)group.instanceMatrix.needsUpdate=true;
      if(group.instanceColor)group.instanceColor.needsUpdate=true;
    }
  }
}
