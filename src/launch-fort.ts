import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { miniature, circle, corners, type Miniature } from './miniature';
import { at, centerAt, chassisHeight, footPose, pulseLight } from './walker-shape';
import { stroke } from './launch-sequence';
import { TABLE } from './launch-table';
import { ORBIT } from './orbit';
import type { LaunchPose } from './launch-sequence';
import type { Siege } from './siege-shape';
import type { Point } from './simulation';

const tar=0x101728,gunmetal=0x283548,steel=0x536884,edge=0x8eacc3,ceramic=0xeaf1ed;
const brass=0xf99b29,red=0xb93725,ice=0x73faff,fire=0xff5317,white=0xfff7bc;
const quarter=Math.PI/2;
// The entire reactor assembly shares one deck, including the moving shutters
// and the view-space glow. The turntable and gun pivots stay at ground level.
const crownLift=11.8;

// All layers share the same cutaway in view space. Keep the ground and
// hull behind the driver opaque, even at the foot of the plinth.
export function cutaway(material:THREE.Material,driver:THREE.Vector3){
  material.transparent=true;
  material.depthWrite=true;
  material.onBeforeCompile=shader=>{
    shader.uniforms.pilot={value:driver};
    shader.vertexShader='uniform vec3 pilot; varying vec3 sight;\n'+shader.vertexShader.replace(
      '#include <project_vertex>','#include <project_vertex>\nsight=mvPosition.xyz-(viewMatrix*vec4(pilot,1.0)).xyz;');
    shader.fragmentShader='varying vec3 sight;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      #include <opaque_fragment>
      float r=length(sight.xy);
      if(sight.z>0.0 && r<4.4){
        gl_FragColor.a*=1.-(1.-smoothstep(1.35,4.4,r))*smoothstep(0.,.8,sight.z);
        if(gl_FragColor.a<.01)discard;
      }`);
  };
}

const haloPlane=new THREE.PlaneGeometry(2,2);
function reactorLight(driver:THREE.Vector3){
  const halo=new THREE.Mesh(haloPlane,new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,
    uniforms:{pilot:{value:driver},surge:{value:0}},
    vertexShader:`varying vec2 p;
      varying vec2 offset;
      uniform vec3 pilot;
      void main(){
        p=position.xy;
        vec4 q=modelViewMatrix*vec4(0.,0.,0.,1.);
        q.xy+=p*4.8*length(modelViewMatrix[0].xyz);
        offset=q.xy-(viewMatrix*vec4(pilot,1.)).xy;
        gl_Position=projectionMatrix*q;
      }`,
    fragmentShader:`varying vec2 p;
      varying vec2 offset;
      uniform float surge;
      void main(){
        float d=length(p);
        float glow=1.-smoothstep(.02,1.,d);
        float flare=exp(-42.*abs(p.y))*glow;
        vec3 tint=surge<0.?vec3(.84,.32,1.):vec3(1.,.32,.065);
        tint=mix(tint,vec3(1.),abs(surge)*glow);
        float alpha=(.57*glow*glow+.43*flare)*(1.+1.6*abs(surge));
        gl_FragColor=vec4(tint,alpha*smoothstep(1.35,4.,length(offset)));
      }`,
  }));
  halo.renderOrder=2;
  return halo;
}

// A single rigid bone per part lets the distant model keep one draw call
// per material. All vertices stay in their original joint's local space.
class DistantRig {
  private bones:THREE.Bone[]=[];
  private batches=new Map<THREE.Material,THREE.BufferGeometry[]>();
  private meshes:THREE.SkinnedMesh[]=[];
  private skeleton?:THREE.Skeleton;
  joint(mesh:THREE.Mesh<THREE.BufferGeometry,THREE.Material>){
    const bone=new THREE.Bone(),index=this.bones.length;
    this.bones.push(bone);
    const g=mesh.geometry.clone(),size=g.getAttribute('position').count*4;
    const ids=new Uint16Array(size),weights=new Float32Array(size);
    for(let i=0;i<size;i+=4){ids[i]=index;weights[i]=1;}
    g.setAttribute('skinIndex',new THREE.BufferAttribute(ids,4));
    g.setAttribute('skinWeight',new THREE.BufferAttribute(weights,4));
    if(!this.batches.has(mesh.material))this.batches.set(mesh.material,[]);
    this.batches.get(mesh.material)!.push(g);
    return bone;
  }
  bind(root:THREE.Group){
    this.skeleton=new THREE.Skeleton(this.bones,this.bones.map(()=>new THREE.Matrix4()));
    for(const [material,parts] of this.batches){
      const mesh=new THREE.SkinnedMesh(mergeGeometries(parts),material);
      mesh.bind(this.skeleton,new THREE.Matrix4());
      mesh.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,11,0),19);
      this.meshes.push(mesh);root.add(mesh);
    }
    this.batches.clear();
  }
  dispose(){
    this.skeleton?.dispose();
    for(const mesh of this.meshes)mesh.geometry.dispose();
  }
}

export function launchFort(distant=false){
  const root=new THREE.Group(),driver=new THREE.Vector3(0,-100,0);
  const armor=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.58,metalness:.16});
  const lit=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
  const beacon=lit.clone();
  const glass=lit.clone();
  glass.transparent=true;glass.opacity=.36;
  if(!distant)for(const m of [armor,lit,beacon,glass])cutaway(m,driver);
  glass.depthWrite=false;
  const rig=distant?new DistantRig():undefined;
  function part(parent:THREE.Object3D,name:string,build:(m:Miniature)=>void,glow:boolean|THREE.Material=false,independent=false){
    const paint=typeof glow==='boolean'?(glow?lit:armor):glow;
    const mesh=miniature('launch-fort-'+name+(distant?'-far':''),build,paint);
    mesh.castShadow=mesh.receiveShadow=!glow&&!distant;
    const joint=rig&&!independent?rig.joint(mesh):mesh;
    parent.add(joint);
    return joint;
  }
  function pivot(parent:THREE.Object3D,angle:number){
    const group=new THREE.Group();group.rotation.y=angle;parent.add(group);return group;
  }
  root.name='citadel-67-ground';
  const tier=pivot(root,0);
  tier.name='turntable';
  part(root,'table',m=>{
    m.loft('y',0,0,0,gunmetal,[[.02,circle(TABLE.radius,32)],[.52,circle(TABLE.radius,32)],
      [.76,circle(10.17,32),steel],[.88,circle(10.17,32),tar],[.95,circle(9.95,32),brass]]);
    m.drum(tar,0,1.7,0,9.45,1.5,'y',24);
    m.drum(steel,0,2.5,0,9.24,.4,'y',24);
    m.drum(gunmetal,0,2.82,0,8.58,.42,'y',24);
    m.drum(tar,0,3.16,0,7.85,.34,'y',24);
    m.drum(steel,0,3.4,0,7.6,.25,'y',24);
    if(!distant)for(let j=0;j<48;j++){
      const a=j*Math.PI/24;
      m.drum(j%4?edge:brass,9.92*Math.sin(a),1,9.92*Math.cos(a),.095,.16,'y',6);
    }
  });
  const rotor=pivot(root,0);
  part(rotor,'rotor',m=>{
    m.drum(tar,0,6.94,0,3.54,3.11,'y',24);
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6;
      m.drum(edge,3.47*Math.sin(a),6.86,3.47*Math.cos(a),.28,2.91);
    }
    m.drum(tar,0,4.25,0,4.51,1.68,'y',24);
    m.drum(brass,0,4.92,0,4.66,.23,'y',24);
    m.drum(steel,0,5.22,0,4.25,.47,'y',24);
    for(let j=0;j<16;j++){
      const a=j*Math.PI/8;
      m.drum(j%4?gunmetal:ceramic,3.92*Math.sin(a),5.61,3.92*Math.cos(a),.35,.78);
    }
  });
  part(rotor,'rotor-light',m=>{
    for(let i=0;i<3;i++)m.drum(fire,0,6.21+i*.83,0,3.63,.25,'y',24);
    m.drum(ice,0,4.45,0,4.55,.12,'y',24);
    m.drum(fire,0,5.56,0,3.7,.28,'y',24);
  },true);
  // Tapered armoured keep. The four white load-bearing ribs rise from the
  // turret deck to the overhanging observation platform.
  part(tier,'keep',m=>{
    m.loft('y',0,0,0,gunmetal,[
      [5.56,circle(3.83,8)],[6.46,circle(4.15,8),steel],
      [7.38,circle(3.82,8)],[13.67,circle(3.18,8),tar],
      [14.24,circle(3.75,8),steel],[15.08,circle(4.74,8),gunmetal],
      [15.39,circle(4.74,8),brass],[15.61,circle(4.45,8),tar],
      [16.47,circle(4.45,8),gunmetal],[16.7,circle(4.82,8),edge],
      [17.07,circle(4.82,8),steel],[17.48,circle(4.25,8),ceramic],
      [17.78,circle(3.57,8),tar]]);
    m.drum(steel,0,8.14,0,3.87,.54,'y',8);
    m.drum(steel,0,13.48,0,3.59,.46,'y',8);
  });
  part(tier,'bridge-light',m=>{
    m.drum(ice,0,15.96,0,4.48,.42,'y',8);
    m.drum(fire,0,13.87,0,3.39,.16,'y',8);
  },true);
  for(let i=0;i<4;i++){
    const rib=pivot(tier,i*quarter);
    part(rib,'buttress',m=>{
      m.loft('y',0,0,3.49,gunmetal,[
        [5.72,corners(3.57,2.72,.48)],[7.5,corners(3.3,2.42,.45),steel],
        [13.55,corners(2.18,1.71,.32)],[14.94,corners(2.54,1.9,.38),edge]]);
      m.loft('y',0,0,4.08,ceramic,[
        [6.98,corners(2.67,1.76,.34)],[8,corners(2.64,1.78,.35)],
        [12.82,corners(1.97,.85,.21)],[13.37,corners(1.72,.74,.19),edge]]);
      m.block(brass,0,7.99,4.92,2.16,.52,.18,.08);
      m.block(tar,0,7.52,4.94,1.96,.14,.12);
      m.block(gunmetal,0,16.47,4.12,1.41,2.2,1.1,.26,.14);
      m.block(ceramic,0,16.78,4.61,1.08,1.29,.43,.12,.08);
      for(const side of [-1,1]){
        m.block(gunmetal,1.29*side,15.97,4.15,.19,1.04,.29);
        if(!distant){
          m.drum(brass,1.49*side,10.21,3.39,.22,4.97);
          m.drum(edge,1.49*side,12.83,3.39,.27,.61);
        }
      }
      if(!distant)for(let j=0;j<4;j++)
        m.block(tar,0,11.17+j*.39,4.67-j*.037,1.26,.17,.1,.035);
    });
    const vent=pivot(tier,(i+.5)*quarter);
    part(vent,'exchanger',m=>{
      m.block(steel,0,10.25,3.29,2.1,6.8,1.01,.23,.13);
      m.block(tar,0,10.58,3.83,1.95,5.6,.46,.14);
      for(const s of [-1,1]){
        m.block(edge,s*.96,10.49,3.99,.22,5.74,.27,.06);
        m.block(gunmetal,s*1.16,15.98,4.14,.19,.97,.25);
      }
      m.block(brass,0,13.3,3.92,2.05,.31,.47,.08);
      m.block(gunmetal,0,16.06,4.12,.2,1.22,.32);
    });
    part(vent,'exchanger-heat',m=>{
      for(let j=0;j<7;j++)m.block(j===6?white:fire,0,8.55+j*.64,4.085,1.26,.29,.08);
    },true);
  }
  // A pair of stepped signal masts flank the crown on its far side.
  for(const sign of [-1,1]){
    const spar=pivot(tier,-3*quarter/2+sign*1.37);
    part(spar,'mast',m=>{
      m.block(gunmetal,0,17.37,4.52,1.06,2.48,1.08,.2,.15);
      m.block(brass,0,18.37,4.52,1.07,.24,1.09,.21);
      m.drum(steel,0,19.49,4.52,.29,2.12);
      m.drum(edge,0,20.95,4.52,.12,1.32);
    });
    part(spar,'beacon',m=>m.drum(0xff3f23,0,21.62,4.52,.23,.32),beacon);
  }
  const deck=pivot(tier,0);deck.position.y=crownLift;
  const crown=pivot(deck,0);
  part(deck,'containment',m=>{
    m.drum(tar,0,6,0,3.24,1,'y',16);
    m.drum(steel,0,6.51,0,3.31,.23,'y',16);
    m.drum(gunmetal,0,6.88,0,2.55,.76,'y',16);
    m.drum(brass,0,7.29,0,2.33,.19,'y',16);
    m.drum(tar,0,7.44,0,2.1,.24,'y',16);
  });
  const core=part(deck,'sun',m=>{
    m.drum(fire,0,0,0,1.88,.32,'y',16);
    m.loft('y',0,0,0,0xff9a1f,[[.14,circle(1.58,12)],[.64,circle(1.31,12)],[1.04,circle(.68,12),white]]);
    m.drum(white,0,1.05,0,.69,.08,'y',12);
  },true);
  core.name='reactor';core.position.y=7.64;
  const halo=distant?undefined:reactorLight(driver);
  const petals=Array.from({length:8},(_,i)=>{
    const ring=pivot(crown,i*quarter/2);
    const leaf=part(ring,'iris',m=>{
      m.block(tar,0,.89,0,1.46,2,.84,.19,.12);
      m.block(ceramic,0,1.24,.26,1.32,1.79,.76,.18,.14);
      m.block(brass,0,.32,.41,1.28,.33,.52,.08);
      if(!distant)for(let j=0;j<3;j++)m.block(gunmetal,0,.89+j*.26,.66,.82,.14,.08);
    });
    leaf.position.set(0,6.24,2.69);
    return leaf;
  });
  const turrets=Array.from({length:4},(_,i)=>{
    const base=pivot(root,i*quarter);
    part(base,i===0?'workshop':'bunker',m=>{
      m.block(steel,0,1.72,8.85,5.4,1.65,1.82,.29,.14);
      m.block(tar,0,1.78,9.69,3.4,1.49,.31,.1);
      m.block(edge,0,2.69,8.68,5.35,.3,2,.18);
      for(const s of [-1,1]){
        m.block(ceramic,s*2.16,1.79,9.74,.68,1.48,.29,.07);
        m.block(red,s*2.16,1.44,9.9,.68,.31,.06);
      }
      if(i!==0&&!distant)for(let j=0;j<6;j++)m.block(gunmetal,0,1.14+j*.22,9.86,2.93,.16,.14);
      m.drum(tar,0,3.26,6.65,2.66,.67,'y',12);
      m.drum(brass,0,3.59,6.65,2.48,.15,'y',12);
    });
    const turret=pivot(base,0);turret.position.set(0,3.7,6.65);
    part(turret,'gunhouse',m=>{
      m.loft('y',0,0,0,gunmetal,[[0,corners(4.9,4.5,.84)],[1.04,corners(5.3,4.65,.93)],
        [1.94,corners(4.35,3.94,.85),steel]]);
      m.block(tar,0,1.61,-.13,2.45,1.18,3.92,.43,.16);
      for(const s of [-1,1]){
        m.block(ceramic,1.73*s,1.51,-.14,1.29,1.5,3.88,.36,.19);
        m.block(brass,1.73*s,2.274,.64,1.26,.046,.39,.04);
        m.block(red,1.73*s,2.275,.24,1.26,.047,.16);
        m.block(steel,2.43*s,1,-.15,.4,.75,2.6,.11);
        m.drum(tar,2.61*s,1,.28,.45,.28,'x');
        m.drum(brass,2.76*s,1,.28,.24,.05,'x');
      }
      m.block(steel,0,2.23,.9,1.82,.28,1.08,.21,.09);
      if(!distant)for(let j=0;j<6;j++)m.block(edge,0,2.2,-1.56+j*.27,1.56,.13,.12);
    });
    const gun=new THREE.Group();turret.add(gun);gun.position.set(0,.88,1.44);
    part(gun,'twin',m=>{
      for(const s of [-1,1]){
        const x=s*.69;
        m.drum(tar,x,0,1.36,.48,3.2,'z');
        m.drum(steel,x,0,1.14,.58,1.83,'z');
        m.drum(ceramic,x,0,1.24,.61,.62,'z');
        m.drum(brass,x,0,1.75,.61,.26,'z');
        m.drum(gunmetal,x,0,3.04,.59,.8,'z');
        m.drum(edge,x,0,3.47,.56,.09,'z');
        m.drum(tar,x,0,3.53,.46,.08,'z');
      }
    });
    const lamps=part(gun,'hot',m=>{
      for(const s of [-1,1])m.drum(fire,s*.69,0,3.58,.26,.03,'z');
      m.block(ice,0,1.31,.02,1.33,.15,.05);
    },true);
    const wreck=distant?undefined:part(turret,'ruin',m=>{
      m.block(tar,0,1.82,0,4.5,1.17,3.8,.53,.17);
      m.block(steel,-.92,2.28,.4,1.14,.7,2.41,.23,.09);
      for(let j=-2;j<=2;j++){
        m.block(gunmetal,.65*j,2.41,.5*Math.sin(j),.6,.44,1.76,.14);
        m.block(red,.65*j,2.49,-.92,.38,.12,.73);
      }
    });
    return {turret,gun,lamps,wreck};
  });
  const legs=Array.from({length:4},(_,i)=>{
    const arm=pivot(root,(i+.5)*quarter);
    const pad=pivot(root,(i+.5)*quarter);
    const foot=part(pad,'foot',m=>{
      m.block(tar,0,1.05,8.48,4.38,.76,3.4,.56,.21);
      m.block(steel,0,1.59,8.65,3.8,.59,3.12,.47,.14);
      m.block(brass,0,1.91,9.67,3.32,.14,.48,.09);
      for(const s of [-1,1]){
        m.drum(steel,s*1.42,2.33,8.7,.36,1.67);
        m.drum(edge,s*1.42,3.25,8.7,.26,1.13);
      }
    });
    const hinge=pivot(pad,0);hinge.position.set(0,3.23,8.49);
    part(hinge,'knee',m=>{
      m.block(gunmetal,0,.04,-.89,3.55,1.44,3.12,.48,.18);
      m.drum(tar,0,0,.53,.95,3.92,'x',12);
      for(const s of [-1,1]){
        m.drum(edge,s*1.98,0,.53,.78,.29,'x');
        m.drum(brass,s*2.16,0,.53,.46,.11,'x');
        m.block(ceramic,s*1.19,.78,-.54,.88,.65,3.01,.22,.1);
        if(!distant){
          m.drum(tar,s*.62,.49,-1.11,.26,2.65,'z');
          m.drum(edge,s*.62,.49,-.06,.19,1.55,'z');
        }
      }
      m.block(brass,0,.71,.9,1.88,.62,.83,.14,.13);
    });
    part(arm,'silos',m=>{
      m.block(steel,0,4.32,5.94,3.62,1.92,2.85,.4,.16);
      m.block(tar,0,5.33,5.94,3.32,.16,2.58,.36);
      for(let j=-1;j<=1;j++)for(const z of [5.41,6.47]){
        m.drum(edge,j,5.47,z,.49,.19);
        m.drum(tar,j,5.58,z,.415,.1);
        m.drum(red,j,5.62,z,.31,.14);
      }
    });
    part(arm,'lamps',m=>{
      for(const s of [-1,1])m.block(ice,s*1.4,1.47,10.19,.54,.21,.05);
      m.block(0xff9033,0,4.91,7.39,2.49,.11,.07);
    },true);
    const strut=distant?undefined:part(root,'hydraulics',m=>{
      m.block(tar,0,0,.46,1.64,1.43,.92,.09,.12);
      m.block(steel,0,.43,.3,2.2,1.22,.6,.11,.12);
      m.block(ceramic,0,1.09,.3,1.53,.26,.52,.08,.06);
      for(const side of [-1,1]){
        m.drum(tar,side*1.22,.16,.25,.44,.5,'z',10);
        m.drum(brass,side*1.22,.16,.49,.47,.12,'z',10);
        m.drum(edge,side*1.22,.16,.74,.31,.5,'z',10);
        m.drum(gunmetal,side*1.22,.16,.94,.39,.13,'z',10);
        for(let j=0;j<4;j++)m.block(brass,side*.37,1.23,.13+j*.08,.52,.08,.038);
      }
    });
    return {pad,foot,hinge,strut};
  });
  // Keep the dish visible from the approach with the shutters fully open.
  const bracket=pivot(tier,-quarter/2);
  part(bracket,'radar-platform',m=>{
    m.block(gunmetal,0,13.9,4.82,1.56,.8,3.4,.24,.12);
    m.block(brass,0,14.34,5.85,1.58,.15,1.3,.2);
    m.drum(steel,0,14.49,5.88,.73,.19);
  });
  const dish=pivot(tier,0);dish.position.set(-4.16,14.56,4.16);
  dish.name='radar-dish';
  part(dish,'radar',m=>{
    m.drum(gunmetal,0,.86,0,.19,1.7);
    m.drum(steel,0,1.91,0,1.12,.38,'z',12);
    m.drum(ceramic,0,1.91,.2,.94,.14,'z',12);
    m.drum(brass,0,1.91,.56,.14,.76,'z');
  });
  const power=part(root,'generator',m=>{
    m.drum(ice,0,2.29,0,9.49,.11,'y',24);
    m.drum(ice,0,3.13,0,7.91,.09,'y',24);
  },true,true);
  power.name='power-circuit';
  // The front heat exchanger sits behind a split pair of maintenance doors.
  const hatch=pivot(tier,quarter/2);
  const leaves=[-1,1].map(side=>{
    const leaf=part(hatch,'plating',m=>{
      m.block(steel,0,10.42,4.36,.94,5.5,.37,.1,.16);
      m.block(ceramic,0,11.26,4.55,.71,3.49,.12,.05);
      m.block(brass,0,9.16,4.55,.71,.43,.14);
      for(let j=0;j<3;j++)m.block(tar,0,8.27+j*.22,4.55,.68,.13,.14);
    });
    return {side,leaf};
  });
  const door=part(root,'bay',m=>{
    for(let j=0;j<6;j++)m.block(j===5?brass:steel,0,(j-2.5)*.23,0,3.1,.2,.19,.06);
    for(const side of [-1,1])m.block(tar,side*1.27,0,.09,.18,1.42,.06);
  });
  door.name='workshop-door';
  const weld=part(root,'weld',m=>{
    for(const y of [-.45,0,.45])m.block(fire,0,y,0,3.14,.1,.09);
  },true);
  weld.position.set(0,1.77,10.19);weld.rotation.z=.32;
  const sled=part(root,'rolling-stock',m=>{
    for(const side of [-1,1]){
      m.block(tar,side*.94,0,0,.67,.75,2.86,.18,.11);
      m.block(brass,side*.94,.36,0,.64,.14,2.55,.08);
      m.block(white,side*.94,.21,1.42,.41,.2,.13);
    }
    m.block(steel,0,.12,0,1.64,.85,2.5,.28,.17);
    m.drum(tar,0,.53,0,.62,.12);
  });
  sled.name='workshop-chassis';
  const screen=pivot(root,quarter);
  screen.name='side-shield';
  part(screen,'field',m=>{
    m.block(0x38cfff,0,2.15,0,6.54,4.31,.13,.04);
  },glass);
  part(screen,'field-edges',m=>{
    for(const side of [-1,1]){
      for(const x of [1.09,3.26])m.block(ice,x*side,2.15,0,.075,4.3,.15);
      m.block(white,0,2.15+side*2.15,0,6.61,.12,.2);
      m.block(ice,3.26*side,4.13,0,.27,.45,.26);
    }
    for(let i=1;i<5;i++)m.block(ice,0,i*.86,0,6.5,.04,.15);
  },true);
  // Split bridges fold into their sockets before the player reaches the rim.
  const bridges=[-1,1].map(side=>{
    const socket=pivot(root,side*.39);
    const bridge=part(socket,'ramp',m=>{
      m.block(gunmetal,0,0,0,1.28,.24,3.82,.12);
      for(let i=-4;i<=4;i++)m.block(edge,0,.13,i*.4,1.13,.09,.24);
      for(const s of [-1,1]){
        m.block(brass,s*.57,.56,0,.1,.1,3.8);
        for(const z of [-1.72,0,1.72])m.block(steel,s*.57,.33,z,.1,.56,.14);
      }
    });
    const lock=part(socket,'shackle',m=>{
      m.block(brass,0,.22,0,1.84,.52,.67,.09,.08);
      for(let i=-1;i<=1;i++)m.block(tar,i*.5,.49,0,.19,.05,.58);
      for(const s of [-1,1])m.drum(edge,s*.86,.03,0,.29,.22,'x');
    });
    lock.position.set(0,.93,9.9);
    return {bridge,lock,side};
  });
  function update(pose:LaunchPose,tank?:Point,siege?:Siege,tick=0){
    const {t,down,energized,turn,lift,alert,deploy,still}=pose;
    const walk=siege?.walk,age=walk?tick-walk.since:0;
    const ruin=siege?.full&&siege.done?tick-siege.done:-1;
    const collapse=stroke(ruin,16,89),salvage=stroke(ruin,ORBIT.dock+14,104);
    const height=walk?chassisHeight(walk,tick,siege?.done):0;
    const center=walk?centerAt(walk,tick):{x:0,z:0};
    if(!distant)assembly.position.set(center.x,height,center.z);
    const shed=walk?.move==='shed'?stroke(age,7,58):walk&&['out','back','barrage'].includes(walk.move)?1:0;
    if(tank)driver.set(tank.x,.78,tank.z);
    const powerDown=1-.97*stroke(ruin,0,35);
    lit.color.setScalar((.018+.982*energized)*powerDown);
    beacon.color.setScalar((.7+.3*Math.cos(t*4))*powerDown);
    armor.color.setScalar(1-.58*collapse);
    tier.position.y=lift*2.85-17.5*collapse;tier.rotation.y=turn*Math.PI*2;
    rotor.position.y=-4*collapse;
    for(const {side,leaf} of leaves)leaf.position.x=side*(.49+Math.max(deploy,pose.plates)*1.32);
    if(pose.test>=0&&tank&&!still){
      const a=tier.rotation.y-quarter/2;
      const dx=tank.x-5.88*Math.sin(a),dz=tank.z-TABLE.approach-5.88*Math.cos(a);
      dish.rotation.y=Math.atan2(dx,dz)-tier.rotation.y;
    }else dish.rotation.y=pose.radar?pose.scan:0;
    dish.rotation.z=pose.fall*1.67;
    power.visible=pose.online&&!(down&2)&&ruin<0;
    weld.visible=!!(down&4);
    weld.scale.setScalar(weld.visible?1:0);
    door.rotation.z=pose.jam*.32;
    weld.rotation.z=door.rotation.z;
    if(siege){
      door.position.set(0,1.28+1.24*pose.gate,10.22);
      door.scale.y=1.76-1.73*pose.gate;
      weld.position.z=10.54;
    }else{
      door.position.set(0,1.75+.67*pose.gate,10);
      door.scale.y=1-.97*pose.gate;
      weld.position.z=10.19;
    }
    sled.visible=pose.chassis>0;
    sled.scale.setScalar(sled.visible?1:0);
    sled.position.set(0,.63,9+pose.chassis*4.65);
    screen.visible=pose.barrier>0;
    screen.position.set(10.39,.91,0);
    screen.scale.set(1,.69*pose.barrier,1);
    if(!screen.visible)screen.scale.setScalar(0);
    for(const {bridge,lock,side} of bridges){
      const release=Math.max(0,Math.min(1,alert*2+(side<0?0:-1)));
      lock.rotation.x=-1.48*release;
      lock.visible=!walk||walk.move==='rise'&&age<(side<0?12:36);
      bridge.position.set(0,.79,11.53-2.05*deploy);
      bridge.visible=deploy<1;
      bridge.scale.z=bridge.visible?1-deploy*.96:0;
    }
    if(!distant){
      let pitch=0,roll=0;
      if(walk)walk.grid.legs.forEach((broken,i)=>{
        if(!broken)return;
        const a=(i+.5)*quarter;
        const limp=walk.move==='stride'&&!still?Math.sin(age*.063)*.022:0;
        const k=stroke(tick,broken,40)*(.063+limp);
        pitch+=Math.cos(a)*k;roll-=Math.sin(a)*k;
      });
      tier.rotation.order='XYZ';tier.rotation.x=pitch;tier.rotation.z=roll+(still?0:.24*collapse);
      rotor.rotation.y=t*.075;crown.rotation.y=-t*.11;
      const charge=walk&&!siege?.done&&!still?pulseLight(walk,tick):0;
      core.scale.set(1+.52*shed,1+2.15*shed,1+.52*shed).multiplyScalar(.97+.055*Math.sin(t*(2.65+5*shed))+.21*charge);
      if(halo){
        halo.visible=ruin<20;
        halo.material.uniforms.surge.value=walk?.move==='back'?-charge:charge;
        halo.position.y=tier.position.y+crownLift+8.74+1.75*shed+.14*Math.sin(t*2.65);
        halo.scale.setScalar(1+charge*1.35);
      }
      petals.forEach((leaf,i)=>{
        leaf.rotation.x=.37+.23*Math.sin(t*2*Math.PI/TABLE.ventPeriod+(i%2)*.48)+shed*5.7;
        leaf.position.set(0,6.24+6*Math.sin(Math.PI*shed)-shed*17,2.69+12*shed);
        leaf.visible=shed<1;
      });
      legs.forEach(({pad,foot,hinge,strut},i)=>{
        const a=(i+.5)*quarter;
        const broken=walk?.grid.legs[i],bend=broken?stroke(tick,broken,42):0;
        hinge.rotation.z=(i%2?1:-1)*.41*bend;
        foot.rotation.z=(i%2?1:-1)*.22*bend;
        hinge.rotation.x=.13+.032*Math.sin(t*1.3+i);
        if(!strut)return;
        if(!walk){
          strut.visible=false;strut.position.set(0,3,0);strut.scale.z=1;strut.rotation.set(0,0,0);
          pad.position.set(0,0,0);pad.rotation.y=a;foot.position.y=0;return;
        }
        const p=footPose(walk,tick,i),q=at(center,a,8.15);
        const yaw=Math.atan2(p.x-center.x,p.z-center.z);
        pad.rotation.y=yaw;
        const deploy=walk.move==='rise'?stroke(age,12+i*12,56):1;
        pad.position.set(p.x-center.x-Math.sin(yaw)*8.5,p.y-height,p.z-center.z-Math.cos(yaw)*8.5);
        foot.position.y=-.67*deploy;
        hinge.rotation.x+=.13*p.y+.68*bend;
        const dx=p.x-q.x,dz=p.z-q.z,dy=p.y+3.23-height-3.12;
        strut.position.set(q.x-center.x,3.12,q.z-center.z);
        strut.rotation.set(-Math.atan2(dy,Math.hypot(dx,dz)),Math.atan2(dx,dz),0,'YXZ');
        strut.scale.z=Math.hypot(dx,dy,dz);
        strut.visible=deploy>0;
      });
    }
    turrets.forEach(({turret,gun,lamps,wreck},i)=>{
      const aim=[.33,-1.09,-.77,1.09][i];
      const unit=siege?.units[i],lost=unit?.hp===0;
      const age=unit?.fired?tick-unit.fired:99;
      const recoil=still||age>12?0:(1-age/12)**2;
      const fall=lost?(still?1:Math.min(1,(tick-unit.hit)/24)):0;
      turret.rotation.y=aim*alert*(1-deploy)+deploy*(unit?unit.aim-i*quarter:.23*Math.sin(t*.35+i*1.8));
      turret.rotation.z=.23*fall+(i%2?1:-1)*(.23*collapse+salvage);
      turret.position.y=3.7-fall*.56-.72*collapse+3.2*salvage+(still?0:2.4*Math.sin(Math.PI*salvage));
      turret.position.z=6.65*(1-salvage);
      turret.visible=salvage<1;
      gun.rotation.x=unit?-.1*(1-deploy)+.28*fall+.32*collapse:-.29*(1-alert)-.1*alert-deploy*.057*Math.cos(t*.84+i);
      gun.position.z=1.44+.71*deploy-.68*recoil;
      gun.scale.z=1-.52*fall;
      if(wreck)wreck.visible=lost;
      lamps.visible=!lost;
    });
  }
  rig?.bind(root);
  const assembly=new THREE.Group();
  assembly.add(root);
  if(halo)assembly.add(halo);
  return {root:assembly,hull:root,armor,update,dispose(){
    for(const m of [armor,lit,beacon,glass])m.dispose();
    halo?.material.dispose();
    rig?.dispose();
  }};
}
