import * as THREE from 'three';

const paints=new WeakMap<THREE.Material,THREE.Material>();

// Districts bake all their buildings into one mesh. Fade only fragments on
// the camera side of the driver, keeping the rest of the batch and its shadow.
export function coverFade<T extends THREE.Mesh>(mesh:T):T{
  const base=mesh.material;
  if(Array.isArray(base))return mesh;
  let paint=paints.get(base);
  if(!paint){
    paint=base.clone();
    paint.transparent=true;
    paint.depthWrite=true;
    const pivot={value:.75};
    paint.onBeforeRender=(_renderer,_scene,camera)=>{pivot.value=.75+(camera.userData.elevation??0);};
    paint.onBeforeCompile=shader=>{
      shader.uniforms.coverPivot=pivot;
      shader.vertexShader='uniform float coverPivot;\nvarying vec4 coverOffset;\n'+shader.vertexShader.replace(
        '#include <project_vertex>',`
        #include <project_vertex>
        coverOffset=vec4(0.);
        if(projectionMatrix[2][3]<0. && viewMatrix[1].z>0.01){
          // The chase lens points at the turret pivot, 0.75 above the floor.
          // Its view offset changes the projection, not this optical axis.
          vec2 up=viewMatrix[1].yz;
          vec3 relative=mvPosition.xyz;
          relative.z+=(cameraPosition.y-coverPivot)/up.y;
          float behind=dot(relative.yz,vec2(-up.y,up.x));
          coverOffset=vec4(relative.xy,behind,.75+dot(relative.yz,up));
        }`);
      shader.fragmentShader='varying vec4 coverOffset;\n'+shader.fragmentShader.replace(
        '#include <opaque_fragment>',`
        #include <opaque_fragment>
        float rear=coverOffset.z;
        if(rear>.12 && rear<5. && coverOffset.w>.08){
          float edge=smoothstep(.12,.78,rear)*(1.-smoothstep(2.6,5.,rear));
          float window=1.-smoothstep(1.2,2.55,length(coverOffset.xy));
          gl_FragColor.a*=1.-.84*edge*window*smoothstep(.08,.32,coverOffset.w);
        }`);
    };
    paints.set(base,paint);
  }
  mesh.material=paint;
  // Draw after solid tanks, before translucent smoke and markers.
  mesh.renderOrder=-1;
  return mesh;
}
