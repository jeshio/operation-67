// Development-only test driver. It uses normal movement, aim, firing and power input.
import type { Simulation, Point, Input } from './simulation';
export function autopilot(sim: Simulation): Input {
  const dist = (p: Point) => Math.hypot(p.x - sim.player.x, p.z - sim.player.z);
  // The moving mound advertises the drill's route. It cannot be shot.
  const surface=sim.enemies.filter(e=>!e.excavator?.buried);
  const visible = surface.filter(e => sim.lineOfSight(sim.player, e));
  const targets = visible.sort((a,b) => {
    const priority = (e: typeof a) => (e.kind === 'medic' ? -20 : 0) + (sim.capture && Math.hypot(e.x-sim.capture.x,e.z-sim.capture.z)<4 ? -30 : 0) + dist(e);
    return priority(a)-priority(b);
  });
  const target = targets[0], any = target ?? surface[0];
  let goal: Point | undefined = sim.capture?.status !== 'complete' && sim.capture ? sim.capture : !target ? any : undefined;
  if (goal && dist(goal) < 0.5) goal = undefined;
  if (!sim.capture && target?.kind === 'barrier' && target.state === 'move') goal = { x: target.x + Math.cos(target.angle)*4, z: target.z - Math.sin(target.angle)*4 };
  // A ram may leave the driver closer than its muzzle: back out before firing again.
  if(target&&dist(target)<2.2){
    const candidates=Array.from({length:16},(_,i)=>({x:sim.player.x+Math.sin(i*Math.PI/8)*3,z:sim.player.z+Math.cos(i*Math.PI/8)*3})).filter(p=>sim.walkable(p.x,p.z,.7)&&sim.canDrive(sim.player,p,.7));
    candidates.sort((a,b)=>Math.hypot(b.x-target.x,b.z-target.z)-Math.hypot(a.x-target.x,a.z-target.z));
    if(candidates[0])goal=candidates[0];
    else{
      // The safety margin can overlap cover after a shove. Try a short step
      // with the real hull, then let normal collision resolution slide along it.
      const exits=Array.from({length:16},(_,i)=>({x:sim.player.x+Math.sin(i*Math.PI/8)*.9,z:sim.player.z+Math.cos(i*Math.PI/8)*.9}))
        .filter(p=>sim.walkable(p.x,p.z,.64)&&sim.canDrive(sim.player,p,.63))
        .sort((a,b)=>Math.hypot(b.x-target.x,b.z-target.z)-Math.hypot(a.x-target.x,a.z-target.z));
      if(exits.length)return {x:exits[0].x-sim.player.x,z:exits[0].z-sim.player.z,aim:target,fire:true,power:sim.charge===67};
    }
  }
  let x=0,z=0;
  if (goal) {
    if (sim.canDrive(sim.player,goal,0.72)) {x=goal.x-sim.player.x;z=goal.z-sim.player.z;}
    else {
      let path=sim.findPath(sim.player,goal);
      // A target can fit behind a wall between grid points. If the route
      // ends without a shot, drive to a reachable firing position.
      if(goal===any&&!sim.lineOfSight(path.at(-1)??sim.player,any)){
        path=sim.findPath(sim.player,any,.7,Infinity,sim.obstacles,p=>sim.lineOfSight(p,any));
      }
      if(path[0]){x=path[0].x-sim.player.x;z=path[0].z-sim.player.z;}
    }
  }
  return {x,z,aim:target??any??{x:0,z:0},fire:!!target,power:sim.charge===67};
}
