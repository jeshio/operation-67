import type { Obstacle } from './config';

export const TABLE={radius:10.5,inner:13.5,outerX:33,outerZ:25,entry:19,approach:-30,gantryX:16,ventPeriod:4};

// The plinth, bunkers and cargo have disjoint ID ranges. The plinth is
// modelled separately, but blocks shots and driving like permanent cover.
export const plinthId=880;
export function tableObstacles():Obstacle[]{
  const result:Obstacle[]=[];
  for(const side of [-1,1]){
    for(const [x,z,w,d] of [[-9,-18,5,2],[9,-18,5,2],[-18,-4,2,5],
        [28,-4,2.4,5],[14,-19,5,2],[35,-5,2,4]]){
      result.push({id:860+result.length,x:x*side,z:z*side,w,d,kind:'cover',hp:Infinity});
    }
  }
  for(const side of [-1,1]){
    for(const [x,z] of [[5,20],[6.5,20],[12,-13],[13.5,-13],[24,3],[24,4.5],[30,-15],[-17,10]]){
      result.push({id:820+result.length,x:x*side,z:z*side,w:1.4,d:1.4,kind:'crate',hp:60});
    }
  }
  // Overlapping chords keep the driveable edge within half a metre of
  // the bevel, including diagonally approaching projectiles.
  for(let i=0;i<17;i++){
    const a=(i+.5)*Math.PI/34;
    result.push({id:plinthId+i,x:0,z:0,w:2*TABLE.radius*Math.cos(a),d:2*TABLE.radius*Math.sin(a),kind:'cover',hp:Infinity});
  }
  return result;
}
