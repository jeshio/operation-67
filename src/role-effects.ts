import * as THREE from 'three';
import { repairRadius, shieldRadius } from './roles';
import type { Tank } from './simulation';

const tint=(color:number,opacity:number)=>new THREE.MeshBasicMaterial({color,opacity,transparent:true,depthWrite:false,toneMapped:false});
const ring=new THREE.RingGeometry(.98,1,48).rotateX(-Math.PI/2);
const dome=new THREE.SphereGeometry(1,24,8,0,Math.PI*2,0,Math.PI/2);
const trace=new THREE.RingGeometry(.67,.87,12).rotateX(-Math.PI/2);
function field(scene:THREE.Scene){
  const edge=new THREE.Mesh(ring,tint(0x71dfff,.8));
  const shell=new THREE.Mesh(dome,tint(0x67d9ff,.16));
  const group=new THREE.Group();
  group.add(edge,shell);
  scene.add(group);
  return {group,edge,shell};
}

/** Bounded, reusable shapes. Ranges follow the same loadout as the host. */
export class RoleEffects {
  private fields:ReturnType<typeof field>[]=[];
  private trail:THREE.Mesh<THREE.RingGeometry,THREE.MeshBasicMaterial>[]=[];
  private last=-1;
  private cursor=0;
  constructor(private scene:THREE.Scene){}
  reset(){
    for(const f of this.fields)f.group.visible=false;
    for(const p of this.trail)p.visible=false;
  }
  update(friends:Tank[],clock:number,reduced:boolean){
    let n=0;
    const sample=!reduced&&clock-this.last>=.08;
    for(const t of friends){
      if(t.hp<=0)continue;
      const active=(t.netPower??0)>0;
      const protect=t.role==='guardian'&&active;
      if(protect||t.role==='engineer'&&friends.some(p=>p!==t&&p.hp>0&&p.hp<p.maxHp)){
        const f=this.fields[n]??=field(this.scene);
        n++;
        const radius=protect?shieldRadius(t):repairRadius(t);
        f.group.visible=true;
        f.group.position.set(t.x,.064,t.z);
        f.group.scale.set(radius,2.7,radius);
        f.shell.visible=protect;
        f.edge.material.color.setHex(protect?0x71dfff:0x52ffb2);
        f.edge.material.opacity=protect?.88:.48;
      }
      if(sample&&active&&t.role==='scout'){
        const i=this.cursor++%24;
        if(!this.trail[i]){
          const mesh=new THREE.Mesh(trace,tint(0xc493ff,.65));
          this.trail[i]=mesh;this.scene.add(mesh);
        }
        const p=this.trail[i];
        p.visible=true;p.userData.at=clock;p.position.set(t.x,.083,t.z);
      }
    }
    for(;n<this.fields.length;n++)this.fields[n].group.visible=false;
    if(sample)this.last=clock;
    for(const p of this.trail)if(p.visible){
      const life=1-(clock-p.userData.at)/.46;
      if(life<=0||reduced){p.visible=false;continue;}
      p.scale.setScalar(life);p.material.opacity=.65*life;
    }
  }
}
