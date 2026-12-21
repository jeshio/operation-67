import * as THREE from 'three';
import { GUN } from './weapons';

/** A separate preview scene keeps the battlefield, labels and camera out of the hangar. */
export class HangarView {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 60);
  private elapsed = 0;

  constructor() {
    this.camera.position.set(0, 6, 11);
    this.camera.lookAt(0, .74, 0);
    const key = new THREE.DirectionalLight(0xffefd4, 3.3);
    key.position.set(4, 7, 5);
    key.castShadow = true;
    Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, far: 18 });
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.normalBias = .018;
    key.shadow.mapSize.set(512, 512);
    const rim = new THREE.DirectionalLight(0x82e8ff, 3);
    rim.position.set(-4, 3, -5);
    this.scene.add(key, rim, new THREE.HemisphereLight(0xd8f6ff, 0x7d92ac, 1.8));

    const disc = (radius:number, top:number, height:number, color:number) => {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 64),
        new THREE.MeshStandardMaterial({ color, roughness: .8, metalness: .18 }));
      mesh.position.y = top - height / 2;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    };
    disc(2.06, -.15, .16, 0x172d40);
    disc(2.01, -.09, .065, 0x5bc5e4);
    disc(2.09, -.015, .09, 0x344c61);
    disc(1.98, 0, .025, 0x658298);
    const ring = (radius:number, width:number, color:number) => {
      const mesh = new THREE.Mesh(new THREE.RingGeometry(radius - width, radius, 96),
        new THREE.MeshBasicMaterial({ color }));
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = .003;
      this.scene.add(mesh);
    };
    ring(1.96, .026, 0xacf3ff);
    ring(1.60, .013, 0xabc8d2);
    const ticks = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 64);
    const mark = new THREE.Object3D();
    for(let i=0; i<ticks.count; i++){
      const a = i * Math.PI / 32, major = i % 8 === 0;
      mark.position.set(Math.sin(a) * 1.82, .006, Math.cos(a) * 1.82);
      mark.rotation.y = a;
      mark.scale.set(major ? .15 : .025, .006, major ? .14 : .066);
      mark.updateMatrix();
      ticks.setMatrixAt(i, mark.matrix);
      ticks.setColorAt(i, new THREE.Color(major ? 0xffb33e : 0xb9e8ef));
    }
    this.scene.add(ticks);
  }

  private current?:THREE.Group;
  private age=0;
  private readonly idle=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1),
    new THREE.MeshBasicMaterial({color:0x9cb2c6,transparent:true,depthWrite:false,opacity:.21}),4);
  private readonly puff=new THREE.Object3D();
  private animate(tank:THREE.Group,dt:number){
    if(this.current!==tank){
      this.current=tank;
      this.age=0;
      this.idle.frustumCulled=false;
      if(!this.idle.parent)this.scene.add(this.idle);
    }
    this.age+=dt;
    const t=this.elapsed,move=dt>0;
    const settle=move ? 0.042*Math.exp(-this.age*5)*Math.sin(this.age*15) : 0;
    const body=tank.getObjectByName('tank-chassis-0')!;
    const turret=tank.getObjectByName('tank-turret-0')!;
    const mast=turret.getObjectByName('hangar-antenna')!;
    body.rotation.x=move ? 0.0026*Math.sin(t*28)+settle*.4 : 0;
    body.position.y=settle;
    turret.position.y=GUN.turretY+settle;
    turret.rotation.y=.17+(move ? 0.085*Math.sin(t*.72) : 0);
    mast.rotation.z=move ? 0.012*Math.sin(t*4)+settle*.5 : 0;
    this.idle.visible=move;
    if(!move)return;
    for(let i=0;i<4;i++){
      const f=(this.age*.56+i/4)%1;
      this.puff.position.set((i%2?1:-1)*(.52+.16*f),.68+f*.73,-1.06-.39*f);
      this.puff.scale.setScalar(.14*Math.sin(Math.PI*f));
      this.puff.updateMatrix();
      this.idle.setMatrixAt(i,this.puff.matrix);
    }
    this.idle.instanceMatrix.needsUpdate=true;
  }

  draw(renderer:THREE.WebGLRenderer, tank:THREE.Group, rect:DOMRect, width:number, height:number, dt:number) {
    this.elapsed += dt;
    tank.rotation.y = .68 + .11 * Math.sin(this.elapsed * .55);
    this.animate(tank,dt);
    this.idle.position.copy(tank.position);
    this.idle.quaternion.copy(tank.quaternion);
    const pixels = Math.max(1, Math.min(rect.width / 4.6, rect.height / 3.9));
    const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
    Object.assign(this.camera, { left: -x / pixels, right: (width-x) / pixels,
      top: y / pixels, bottom: (y-height) / pixels });
    this.camera.updateProjectionMatrix();
    renderer.render(this.scene, this.camera);
  }
}
