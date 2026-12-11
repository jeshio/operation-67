import * as THREE from 'three';
import { RACE, RACE_COLORS, RACE_COVER, gateOpen, raceSwitch, railPoint, type RaceState } from './race';
import type { Simulation } from './simulation';

const block = new THREE.BoxGeometry(1,1,1);
const cylinder = new THREE.CylinderGeometry(1,1,1,9);
const paint = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: .84 });
const snow = paint(0xdce9ec), ballast = paint(0x697f89), steel = paint(0x354752), steelTop = paint(0xa6bac4);
const sleeper = paint(0x58534b), timber = paint(0x93724f), concrete = paint(0x899aa4), freight = paint(0x3e6475);
const border = paint(0x75939d), paving = paint(0xa4b6bb), warm = paint(0xc49356);
const lights = RACE_COLORS.map(color => new THREE.MeshBasicMaterial({ color, toneMapped: false }));
const closed = new THREE.MeshBasicMaterial({ color: 0xff7a64, toneMapped: false });
const open = new THREE.MeshBasicMaterial({ color: 0x94ffc8, toneMapped: false });
const neutral = new THREE.MeshBasicMaterial({ color: 0xdfffdf, toneMapped: false });
const ring = new THREE.RingGeometry(.93,1,48);

function box(w: number, h: number, d: number, material: THREE.Material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(block, material);
  mesh.position.set(x,y,z);mesh.scale.set(w,h,d);mesh.receiveShadow=true;
  return mesh;
}

function beam(group: THREE.Group, x: number, z: number, toX: number, toZ: number, y: number, width: number, h: number, material: THREE.Material) {
  const mesh=box(Math.hypot(toX-x,toZ-z)+.03,h,width,material,(toX+x)/2,y,(toZ+z)/2);
  mesh.rotation.y=-Math.atan2(toZ-z,toX-x);group.add(mesh);
}

function circle(radius: number, material: THREE.Material) {
  const mesh=new THREE.Mesh(ring,material);mesh.rotation.x=-Math.PI/2;mesh.scale.setScalar(radius);return mesh;
}

type Decal = (text: string, w: number, d: number, color?: string) => THREE.Mesh;

export class RaceView {
  readonly root=new THREE.Group();
  private carts=RACE.lanes.map((_,slot)=>this.makeCart(slot));
  private gates=RACE.stops.map(stop=>RACE.lanes.map((_,slot)=>this.makeGate(slot,stop.x)));
  private switches=RACE.stops.map((_,index)=>{
    const point=raceSwitch(index), mesh=circle(RACE.switchRadius,neutral);
    mesh.position.set(point.x,.061,point.z);this.root.add(mesh);return mesh;
  });
  private clamp=box(1,.083,.083,closed);
  private platform=this.makePlatform();

  constructor(decal: Decal) {
    const {halfWidth,halfDepth}=RACE.arena;
    this.root.add(box(2*halfWidth,.75,2*halfDepth,snow,0,-.377),box(2*halfWidth+1,.32,2*halfDepth+1,border,0,-.64));
    const turn=this.makeRails();
    for (const [index, stop] of RACE.stops.entries()) {
      this.root.add(box(12,.018,49,paving,stop.x,.008));
      const sign=decal(stop.name.toUpperCase(),11,1.8,'#36535c');sign.position.set(stop.x,.038,24.5);this.root.add(sign);
      const point=raceSwitch(index);
      this.root.add(box(1.05,.15,1.05,steel,point.x,.085,point.z),box(.62,.06,.12,warm,point.x,.18,point.z));
    }
    this.root.add(turn);
    const title=decal(RACE.name.toUpperCase(),14,2,'#345565');title.position.set(-67,.025,-25);this.root.add(title);
    const finish=decal('ФИНИШ',8,1.6,'#293e47');finish.rotation.z=Math.PI/2;finish.position.set(76.5,.04,0);this.root.add(finish);
    for(let i=0;i<42;i++) this.root.add(box(.8,.033,.88,i%2?snow:steel,RACE.finish,.027,-20.5+i));
    RACE_COVER.forEach(structure=>this.makeCover(structure));
    for (const z of [-29.5,29.5]) for(let x=-70;x<=72;x+=9){
      this.root.add(box(.15,1.3,.15,steel,x,.65,z),box(9,.08,.08,steel,x+4.5,.84,z));
    }
    for(const z of [-26,26]){
      this.root.add(box(12,.32,1.12,steel,24,3.8,z),box(12,.11,1.2,snow,24,4,z));
    }
    this.root.add(this.clamp,this.platform);
    this.root.visible=false;
  }

  private makeRails() {
    const group=new THREE.Group();
    const ticks=Array.from({length:Math.floor(RACE.finish-RACE.start)},(_,i)=>RACE.start+i+.35);
    const ties=new THREE.InstancedMesh(block,sleeper,ticks.length*RACE.lanes.length);
    const dummy=new THREE.Object3D();
    let instance=0;
    dummy.scale.set(.24,.065,2.38);
    for(let slot=0;slot<RACE.lanes.length;slot++){
      for(let i=1;i<RACE.track.length;i++){
        const from=railPoint(slot,RACE.track[i-1][0]),to=railPoint(slot,RACE.track[i][0]);
        beam(group,from.x,from.z,to.x,to.z,.031,2.85,.044,ballast);
        for(const z of [-.7,.7])beam(group,from.x,from.z+z,to.x,to.z+z,.105,.1,.07,steelTop);
      }
      for(const x of ticks){
        const p=railPoint(slot,x), next=railPoint(slot,x+.05);
        dummy.position.set(x,.065,p.z);dummy.rotation.y=-Math.atan2(next.z-p.z,.05);dummy.updateMatrix();
        ties.setMatrixAt(instance++,dummy.matrix);
      }
    }
    ties.receiveShadow=true;group.add(ties);return group;
  }

  private makeGate(slot: number, x: number) {
    const point=railPoint(slot,x), group=new THREE.Group();group.position.set(x,0,point.z);
    const bar=box(.23,.18,2.82,closed,0,.76);
    group.add(box(.25,1.22,.25,steel,0,.61,-1.47),box(.25,1.22,.25,steel,0,.61,1.47),bar);
    this.root.add(group);return {group,bar};
  }

  private makeCart(slot: number) {
    const group=new THREE.Group(), indicator=circle(RACE.pushRadius,lights[slot]);
    group.add(box(2.42,.22,1.52,steel,0,.48),box(2.21,.53,1.37,freight,0,.81));
    group.add(box(1.9,.12,.9,steelTop,-.13,1.12),box(.27,.57,1.45,lights[slot],.75,.83),box(.04,.18,.58,neutral,1.13,.77));
    for(const x of [-.78,.78]) for(const z of [-.73,.73]){
      const wheel=new THREE.Mesh(cylinder,steel);wheel.rotation.x=Math.PI/2;wheel.scale.set(.28,.11,.28);wheel.position.set(x,.32,z);group.add(wheel);
    }
    indicator.position.y=.068;group.add(indicator);this.root.add(group);return group;
  }

  private makePlatform() {
    const group=new THREE.Group();
    group.add(box(4.5,.36,2.4,steel,0,.45),box(3.88,.75,2.13,freight,0,1.01),box(.21,.6,1.72,warm,1.9,.98));
    return group;
  }

  private makeCover({x,z,w,d,model}: typeof RACE_COVER[number]) {
    if(model==='logs'){
      for(const row of [-1,0,1]){
        const log=new THREE.Mesh(cylinder,timber);log.scale.set(.38,w,.38);log.rotation.z=Math.PI/2;
        log.position.set(x,.4,z+row*.68);this.root.add(log);
      }
      this.root.add(box(w,.37,d-.08,snow,x,.91,z));return;
    }
    const h=model==='shed'?2.9:model==='pier'?1.55:1.75;
    const body=box(w,h,d,model==='pier'?concrete:freight,x,h/2,z);body.castShadow=true;
    this.root.add(body,box(w+.18,.15,d+.2,snow,x,h+.065,z));
    for(let offset=-w/2+.63;offset<w/2;offset+=1.25){
      this.root.add(box(.12,h*.8,.065,steel,x+offset,h*.49,z+d/2+.025));
    }
  }

  render(race: RaceState, elapsed: number, slots: ReadonlySet<number>, hazards: Simulation['hazards']) {
    this.root.visible=true;
    this.carts.forEach((group,slot)=>{
      group.visible=slots.has(slot);
      if(!group.visible)return;
      const x=race.carts[slot].x,p=railPoint(slot,x),t=railPoint(slot,x+.05);
      group.position.set(x,0,p.z);group.rotation.y=-Math.atan2(t.z-p.z,.05);
    });
    this.gates.forEach((gates,index)=>{
      const stop=race.stops[index], selector=this.switches[index];
      selector.material=stop.contested&&stop.bossId!==null?closed:stop.priority!==null?lights[stop.priority]:neutral;
      gates.forEach(({group,bar},slot)=>{
        group.visible=slots.has(slot);
        const raised=gateOpen(stop,slot,elapsed);
        bar.material=raised?open:closed;bar.position.y=raised?1.87:.76;
      });
    });
    const clamp=race.stops[1].clamp;
    this.clamp.visible=!!clamp&&clamp.until>elapsed;
    if(clamp){
      const point=railPoint(clamp.slot,race.carts[clamp.slot].x),x=RACE.stops[1].x+5;
      this.clamp.position.set((x+point.x)/2,1.03,point.z/2);this.clamp.scale.x=Math.hypot(x-point.x,point.z);
      this.clamp.rotation.y=-Math.atan2(-point.z,x-point.x);
    }
    const platform=hazards.find(h=>h.source===race.stops[2].bossId&&h.kind==='line'&&h.delay<=0);
    this.platform.visible=!!platform;
    if(platform)this.platform.position.set(platform.x+platform.length*(1-Math.max(0,platform.life)/.24),0,platform.z);
  }
}
