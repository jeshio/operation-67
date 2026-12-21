import * as THREE from 'three';
import { coverFade } from './cover-fade';
import { CARGO, INTERCEPT, YARDS, cargoYardCover, yardGate, type Yard, type InterceptState } from './intercept';
import { miniature } from './miniature';
import { buildHolidayScenery } from './holiday-scenery';
import type { Point } from './simulation';

const ink=0x20384a, steel=0x456376, ice=0xeaf5fa, hazard=0xffac38;

// Batch the fixed scenery of each layout. The shutters and objective stay movable.
function buildSite(id:Yard,decal:(text:string,w:number,d:number,color:string)=>THREE.Mesh){
  const root=new THREE.Group(),{name,paint,snow,road}=YARDS[id];
  const width=INTERCEPT.arena.halfWidth;
  const floor=miniature('yard-floor-'+id,m=>{
    m.block(snow,0,-.21,0,width*2+1,.37,49);
    m.block(road,0,-.014,0,width*2-12,.02,8.5);
    for(const sign of [-1,1]){
      m.block(paint,0,.002,sign*4,width*2-12,.01,.13);
      for(let x=-42;x<=42;x+=6)m.block(ice,x,.002,sign*1.6,2.4,.01,.1);
      for(const row of [-1,1]){
        for(let i=0;i<5;i++)m.block(road,sign*(6+i*.7),.002,row*13,.29,.012,3.8);
        for(let i=0;i<6;i++)m.block(paint,sign*(width-10+i),.002,row*2.7,.5,.015,1.4);
      }
    }
  });
  floor.castShadow=false;root.add(floor);
  const title=decal(name.toUpperCase(),11,1.25,'#253f51');title.position.set(0,.028,2.84);root.add(title);
  const buildings=miniature('yard-blocks-'+id,m=>{
    for(const {x,z,w,d} of cargoYardCover(id)){
      const sign=Math.sign(z)||1;
      m.block(ink,x,.18,z,w,.36,d,.15);
      if(id===2){
        const radius=Math.min(w,d)*.48;
        m.block(steel,x,.64,z,w,.92,d,.27);
        m.drum(0x5c666d,x,1.35,z,radius,2.25,'y',14);
        for(const y of [1.32,2.26])m.drum(paint,x,y,z,radius+.035,.2,'y',14);
        m.drum(ice,x,2.52,z,radius,.14,'y',14);
        m.drum(ink,x+.5,2.68,z,.48,.26);
      }else if(id===3){
        m.block(0x615863,x,.82,z,w,1.5,d,.43,.24);
        m.block(0x827380,x,1.86,z,w*.87,1.2,d*.92,.66,.28);
        m.block(snow,x,2.46,z,w*.74,.15,d*.79,.35);
        for(const s of [-1,1])m.block(paint,x+s*(w/2-.34),.75,z-sign*d/2,.27,.87,.09);
      }else if(id===4){
        m.block(0x795442,x,.79,z,w,1.42,d,.12);
        const horizontal=w>d;
        for(let i=-1;i<=1;i++)m.drum(0xb47c4c,x+(horizontal?0:i*.83),1.58,z+(horizontal?i*.83:0),.43,Math.max(w,d),horizontal?'x':'z');
        for(const s of [-1,1])m.block(ink,x+(horizontal?s*w*.32:0),1.06,z+(horizontal?0:s*d*.32),horizontal ? 0.18:w,2.07,horizontal?d:.18);
      }else{
        const h=id===0&&w>=10?2.54:1.9;
        m.block(id===1?0x22677b:steel,x,h/2,z,w,h,d,.12,.07);
        for(const s of [-1,1]){
          m.block(paint,x+s*(w*.5-.24),h*.5,z,.27,h,d+.04);
          m.block(ink,x,h*.8,z+s*d/2,w,.21,.08);
          for(let l=1;l<w-1;l+=1.2)m.block(ink,x-w/2+l,h*.49,z+s*d*.5,.07,h*.74,.07);
        }
        m.block(ice,x,h+.065,z,w+.06,.16,d+.05,.14);
        m.block(paint,x,h+.156,z,.61,.028,d);
      }
    }
    for(const s of [-1,1])for(const x of [-40,-16,16,40]){
      const z=26*s;
      if(id===4){
        for(const offset of [-3,0,3]){
          m.drum(0x315849,x+offset,1.15,z,1.48,2.4);
          m.drum(0x42795f,x+offset,3,z,1.05,1.7);
          m.drum(ice,x+offset,4,z,.71,.67);
        }
      }else{
        m.block(ink,x,1.7,z,2,3.4,2,.22);
        m.block(paint,x,3.7,z,2.1,.5,2.1,.22);
        if(id===1){
          m.block(steel,x,5,z,.75,4,.8);
          m.block(paint,x+3,7,z,9,.63,.78);
          m.block(ink,x+6,5.7,z,.14,2.2,.14);
        }
      }
    }
  });
  root.add(coverFade(buildings));
  if(id===0)buildHolidayScenery(root,'intercept');
  return root;
}

function halo(r:number,width:number,color:number){
  const ring=new THREE.Mesh(new THREE.RingGeometry(r-width,r,48),
    new THREE.MeshBasicMaterial({color,transparent:true,opacity:.9,depthWrite:false,side:THREE.DoubleSide}));
  ring.rotation.x=-Math.PI/2;
  return ring;
}
export class YardView {
  private sites=new Map<Yard,THREE.Group>();
  private box=miniature('intercept-case',m=>{
    m.block(ink,0,.41,0,1.12,.84,1.12,.09,.04);
    for(const i of [-1,1]){
      m.block(ice,.35*i,.42,0,.11,.93,1.16);
      m.block(steel,0,.42,.35*i,1.16,.94,.13);
    }
    m.block(0xffffff,0,.89,0,.4,.06,.4,.08);
  },new THREE.MeshStandardMaterial({vertexColors:true,emissiveIntensity:.42}));
  private ring=halo(1.37,.13,ice);
  private pulse=halo(1.46,.06,ice);
  private warning=new THREE.Mesh(new THREE.PlaneGeometry(2,9),new THREE.MeshBasicMaterial({
    transparent:true,depthWrite:false,color:0xff3d21,side:THREE.DoubleSide}));
  private shutter=miniature('yard-shutter',m=>{
    m.block(ink,0,.66,0,1.8,1.32,9,.12,.1);
    for(let i=-4;i<=4;i++)m.block(hazard,0,.95,i,1.84,.85,.48);
    for(const s of [-1,1])m.block(0xff4626,0,1.58,4.1*s,1.34,.42,.7);
  });
  constructor(private root:THREE.Group,private decal:Parameters<typeof buildSite>[1]){
    this.warning.rotation.x=-Math.PI/2;
    this.box.castShadow=true;
    this.root.add(this.box,this.ring,this.pulse,this.warning,coverFade(this.shutter));
  }
  update(m:InterceptState,now:number,playing:boolean,carrier:Point|undefined,reduced:boolean){
    let site=this.sites.get(m.map);
    if(!site){
      site=buildSite(m.map,this.decal);this.sites.set(m.map,site);this.root.add(site);
    }
    for(const other of this.sites.values())other.visible=site===other;
    const g=m.gate;
    this.shutter.visible=playing&&g.closed;
    this.warning.visible=playing&&!g.closed&&now>=g.closesAt-INTERCEPT.gateWarning;
    if(this.warning.visible||this.shutter.visible){
      const x=yardGate(g.side).x;
      this.warning.position.set(x,.04,0);
      this.warning.material.opacity=reduced ? 0.7:.58+.26*Math.sin(now*12);
      this.shutter.position.x=x;
    }
    this.box.visible=playing&&now>=m.cargo.landsAt;
    this.ring.visible=this.pulse.visible=playing;
    if(!playing)return;
    const color=CARGO[m.kind].color;
    const target=carrier??m.cargo;
    const flight=carrier&&m.transfer&&!reduced?m.transfer:undefined;
    const t=flight?THREE.MathUtils.clamp((now-flight.at)/.38,0,1):1;
    const x=flight?THREE.MathUtils.lerp(flight.x,target.x,t):target.x;
    const z=flight?THREE.MathUtils.lerp(flight.z,target.z,t):target.z;
    this.box.position.set(x,carrier?1.52+2.2*Math.sin(Math.PI*t):.04,z);
    this.box.rotation.y=Math.PI*t;
    this.box.scale.setScalar(m.kind==='heavy'||m.overtime?1.26:1);
    (this.box.material as THREE.MeshStandardMaterial).emissive.setHex(color);
    this.ring.position.set(x,.062,z);this.ring.material.color.setHex(color);
    this.pulse.position.set(x,.061,z);this.pulse.material.color.setHex(color);
    const cycle=reduced ? 0.4:now*(m.overtime||m.kind==='unstable'?1.6:.85)%1;
    this.pulse.scale.setScalar(1+cycle*.7);
    this.pulse.material.opacity=.8*(1-cycle);
  }
}
