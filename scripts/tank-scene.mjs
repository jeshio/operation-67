// Identical 4 + 12 local fixture for Playwright and standalone device runs.
import { GameRenderer } from '../src/render.ts';
import { Simulation } from '../src/simulation.ts';

export function tankScene(host){
  const s=new Simulation(),r=new GameRenderer(host);
  r.resize();r.aimAllowed=true;
  s.start(false);
  s.phase='playing';s.breakTime=0;s.obstacles=[];s.elapsed=20;
  Object.assign(s.player,{x:0,z:6,bodyAngle:Math.PI,angle:Math.PI});
  s.allies=[s.player,...[-3,0,3].map((x,i)=>({...s.player,id:-2-i,x,z:3,skin:i+1}))];
  const kinds=['light','shooter','flanker','sniper','mortar','medic','bastion','burner','recycler','juggernaut','dockRam','dockBomb'];
  s.enemies=kinds.map((kind,i)=>s.createEnemy(kind,{x:i%4*3-4.5,z:-Math.floor(i/4)*4}));
  return {s,r};
}

export function moveFleet(s,r,t,dt){
  for(const [j,e] of s.enemies.entries()){
    e.z=-Math.floor(j/4)*4+3*Math.sin(t);
    e.bodyAngle=t+j*.2;
  }
  for(const a of s.allies)a.z=(a===s.player?6:3)+Math.cos(t);
  s.elapsed+=dt;
  r.render(s,dt);
}
