import * as THREE from 'three';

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

  draw(renderer:THREE.WebGLRenderer, tank:THREE.Group, rect:DOMRect, width:number, height:number, dt:number) {
    this.elapsed += dt;
    tank.rotation.y = .68 + .11 * Math.sin(this.elapsed * .55);
    const pixels = Math.max(1, Math.min(rect.width / 4.6, rect.height / 3.9));
    const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
    Object.assign(this.camera, { left: -x / pixels, right: (width-x) / pixels,
      top: y / pixels, bottom: (y-height) / pixels });
    this.camera.updateProjectionMatrix();
    renderer.render(this.scene, this.camera);
  }
}
