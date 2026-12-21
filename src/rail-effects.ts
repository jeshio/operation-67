import * as THREE from 'three';
import { miniature } from './miniature';
import { PRIZE, racePrize, raceStart, raceLead, catchUp, RACE, RACE_COLORS, SUPPLY, legBonus, rockSource, raceLeg, raceSupply,
  raceSupplyX,  type RaceState, type RailKit } from './race';
import type { Hazard } from './simulation';

const gold=0xffbf32,mint=0x40ffba;
const unlit=(color:number)=>new THREE.MeshBasicMaterial({color,toneMapped:false});
const iconPaint=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,toneMapped:false});
const disc=new THREE.CircleGeometry(SUPPLY.radius,40);
const rim=new THREE.RingGeometry(SUPPLY.radius-.18,SUPPLY.radius,40);
function pad(kit:RailKit|'star'){
  const color=kit==='repair'?mint:gold;
  const root=new THREE.Group(),paint=unlit(color);
  const base=new THREE.Mesh(disc,unlit(0x102c38)),edge=new THREE.Mesh(rim,paint);
  base.rotation.x=edge.rotation.x=-Math.PI/2;
  base.position.y=.018;edge.position.y=.03;
  const icon=miniature('rail-'+kit,m=>{
    if(kit==='star'){
      for(let i=0;i<10;i++){
        const a=i*Math.PI/5,b=a+Math.PI/5,r=i%2 ? 0.6 : 1.24,s=i%2?1.24:.6;
        m.face(gold,[0,0,0],[r*Math.sin(a),0,-r*Math.cos(a)],[s*Math.sin(b),0,-s*Math.cos(b)]);
      }
    }else if(kit==='turbo'){
      m.face(color,[.04,0,-1.23],[-.91,0,.15],[.17,0,.15],[.58,0,-1.23]);
      m.face(color,[-.12,0,1.21],[.91,0,-.17],[-.09,0,-.17]);
    }else{
      m.block(mint,0,0,0,.59,.08,2.1);
      m.block(mint,0,0,0,2.1,.08,.59);
    }
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4;
      m.drum(color,1.63*Math.cos(a),.12,1.63*Math.sin(a),.093,.26);
    }
  },iconPaint);
  icon.position.y=.14;icon.rotation.y=.72;
  root.add(base,edge,icon);
  return {root,icon};
}

function engine(slot:number){
  const root=new THREE.Group();
  const paint=new THREE.Color(RACE_COLORS[slot]).getHex();
  root.add(miniature('rail-engine-'+slot,m=>{
    const steel=0x254153;
    m.block(steel,-.14,1.6,0,1.98,.22,1.24,.11);
    for(const s of [-1,1]){
      m.block(paint,0,1.15,s*.96,1.87,.22,.08);
      m.drum(steel,-.57,1.75,s*.39,.28,1.39,'x');
      m.drum(paint,-.89,1.75,s*.39,.29,.26,'x');
      m.drum(0x111f28,-1.31,1.75,s*.39,.24,.14,'x');
      m.block(0x234251,.49,1.96,s*.43,.21,.56,.2);
    }
    m.block(paint,.49,2.24,0,.39,.19,1.21,.06);
  }));
  const light=unlit(gold);
  const flames=miniature('rail-turbo',m=>{
    for(const s of [-1,1])m.drum(gold,-.53,0,s*.39,.17,1.06,'x');
  },light);
  flames.position.set(-1.39,1.75,0);
  const track=new THREE.Mesh(new THREE.RingGeometry(RACE.pushRadius-.23,RACE.pushRadius,56),light);
  track.rotation.x=-Math.PI/2;track.position.y=.173;
  const shield=new THREE.Mesh(new THREE.SphereGeometry(2.26,20,10,0,Math.PI*2,0,Math.PI/2),
    new THREE.MeshBasicMaterial({color:mint,wireframe:true,transparent:true,opacity:.23,depthWrite:false,toneMapped:false}));
  root.add(flames,track,shield);
  return {root,shield,flames,track,light};
}

export class RailEffects{
  readonly root=new THREE.Group();
  private pads=(['repair','turbo'] as const).map(kit=>({kit,...pad(kit)}));
  private prize=pad('star');
  private engines=RACE.lanes.map((_,slot)=>engine(slot));
  private stones=RACE.lanes.map(()=>miniature('rail-rocks',m=>{
    for(const [x,y,z,r] of [[-.7,.45,.6,.51],[.8,1,.3,.43],[0,0,-.6,.72]])
      m.block(0x625364,x,y,z,2*r,1.9*r,2*r,.24,.13);
  }));
  constructor(){
    this.root.add(this.prize.root,...this.pads.map(p=>p.root),...this.engines.map(e=>e.root),...this.stones);
  }
  update(race:RaceState,now:number,hazards:Hazard[],reduced:boolean,localId:number,carts:THREE.Group[]){
    const own=race.lanes[localId];
    for(const {kit,root,icon} of this.pads){
      root.visible=false;
      if(own===undefined)continue;
      const cart=race.carts[own],leg=raceLeg(cart.x),left=raceSupplyX(leg)-cart.x;
      if(cart.kits[leg]||left< -RACE.pushRadius||left>32)continue;
      const p=raceSupply(race,own,leg,kit);
      root.visible=true;
      root.position.set(p.x,.17,p.z);
      icon.position.y=reduced ? 0.14 : 0.18+.078*Math.sin(now*5);
    }
    const lead=raceLead(race),prize=this.prize;
    prize.root.visible=false;
    if(own!==undefined&&race.field>1){
      const cart=race.carts[own],leg=raceLeg(cart.x),ahead=raceStart(leg)+PRIZE.offset-cart.x;
      if(race.prizes[leg]===null&&race.stops[leg].openAt===null&&Math.abs(ahead)<=PRIZE.reach){
        const p=racePrize(race.map,leg);
        prize.root.visible=true;
        prize.root.position.set(p.x,.17,p.z);
        prize.icon.position.y=reduced ? 0.15 : 0.22+.11*Math.sin(now*5);
        prize.icon.rotation.y=-.72;
        prize.root.scale.setScalar(PRIZE.radius/SUPPLY.radius);
      }
    }
    for(const [slot,e] of this.engines.entries()){
      const cart=race.carts[slot],rocks=this.stones[slot];
      e.root.visible=cart.active;
      const fall=hazards.find(h=>h.kind==='circle'&&h.source===rockSource(slot)&&h.delay>0);
      rocks.visible=!!fall&&fall.delay<.8&&!reduced;
      if(fall&&rocks.visible){
        rocks.position.set(fall.x,.48+12*(1-(1-fall.delay/.8)**2),fall.z);
        rocks.rotation.set(now*2,now*1.6,now*.4);
      }
      if(!cart.active)continue;
      e.root.position.copy(carts[slot].position);
      e.root.rotation.copy(carts[slot].rotation);
      const boosted=cart.boostUntil>now||legBonus(race,cart)>0||catchUp(lead-cart.x)>0;
      e.shield.visible=cart.guardUntil>now;
      e.track.visible=own===slot&&(boosted||e.shield.visible);
      e.flames.visible=boosted&&cart.moving;
      e.flames.scale.x=reduced?1.1:1.28+.32*Math.sin(now*26);
      e.light.color.setHex(boosted?gold:mint);
    }
  }
}
