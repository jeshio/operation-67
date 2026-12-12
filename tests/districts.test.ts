import test from 'node:test';
import assert from 'node:assert/strict';
import { OrthographicCamera } from 'three';
import { arenaIds, FIELDS, onLand, type ArenaId } from '../src/arenas';
import { windup } from '../src/boss-patterns';
import { ArenaCamera, groundPoint, projectPoint } from '../src/camera';
import { CONFIG } from '../src/config';
import { CoopSimulation } from '../src/coop';
import { practiceBattle, practiceDistrict } from '../src/qa-eclipse-scenario';
import { calculateLayout, inside } from '../src/view';

function squad(id:ArenaId,n=1){
  const sim=new CoopSimulation(6702,6702,id);
  for(let i=0;i<n;i++)sim.addMember(-i-1,'Driver '+i,i);
  sim.start(false);
  return sim;
}

test('area shown on route cards excludes open water and cut corners',()=>{
  assert.deepEqual(FIELDS.map(f=>f.percent),[130,115,145,110,125,160,140,120,180]);
  assert(onLand(4,20,0,.7));assert(!onLand(4,16,16));
  assert(onLand(5,30,0,.7));assert(!onLand(5,18,12));
  assert(!onLand(8,27,18));assert(onLand(8,25,11,.7));
  for(const id of arenaIds){
    const s=squad(id);
    for(const o of s.obstacles)for(const a of [-1,1])for(const b of [-1,1])
      assert(onLand(id,o.x+a*o.w/2,o.z+b*o.d/2),'floating obstacle '+o.id);
  }
});

test('open water permits line of sight but forces drivers to take one of three bridges',()=>{
  const s=squad(0),a={x:-11,z:-5},b={x:0,z:-5};
  assert(s.lineOfSight(a,b));assert(!s.canDrive(a,b,.64));
  for(const z of [-10,0,8])assert(s.canDrive({x:-10,z},{x:-2,z},.64));
  for(const r of [.69,1.3]){
    const path=s.findPath(a,b,r);
    let p=a;
    for(const q of path){
      assert(s.walkable(q.x,q.z,r));assert(s.canDrive(p,q,r));p=q;
    }
    assert(Math.hypot(p.x-b.x,p.z-b.z)<1.5);
  }
  const tank=s.members.get(-1)!.tank;
  Object.assign(tank,a);
  for(let i=0;i<80;i++)s.move(tank,.18,0,CONFIG.player.radius);
  assert(tank.x<=-9.25-CONFIG.player.radius);
});

test('solo and four-player late waves open on several safe approaches on every map',()=>{
  for(const id of arenaIds)for(const n of [1,4]){
    const s=squad(id,n);
    s.wave=44;s.beginWave();
    const crew=s.targetPlayers();
    assert.equal(crew.length,n);
    for(const t of crew)assert(s.walkable(t.x,t.z,CONFIG.player.radius));
    const max=s.pacing().maxActive;
    for(let i=0;i<max+2;i++)s.queueEnemy();
    assert(s.portals.length>=4&&s.portals.length<=max);
    const directions=new Set();
    for(const p of s.portals){
      assert(s.walkable(p.x,p.z,CONFIG.enemy[p.kind].radius));
      const nearest=Math.min(...crew.map(t=>Math.hypot(t.x-p.x,t.z-p.z)));
      assert(nearest>6&&nearest<=22.001);
      directions.add(Math.floor(Math.atan2(p.z-crew[0].z,p.x-crew[0].x)*2/Math.PI));
    }
    assert(directions.size>=2);
  }
  assert(squad(8,4).routeInterval()<squad(3,4).routeInterval());
  assert(squad(8,4).routeInterval()<squad(8,1).routeInterval());
});

test('a veteran boss warns about a clear escape route and avoids targeting open water',()=>{
  const s=squad(0),t=s.targetPlayers()[0];
  const e=s.createEnemy('drill',{x:10,z:0});
  s.wave=31;e.attack=1;e.targetId=t.id;
  const marked=()=>s.hazards.some(h=>h.delay===1.65&&h.radius===2&&Math.abs(h.x-(t.x+5.4))<.01);
  Object.assign(t,{x:-3,z:0,bodyAngle:Math.PI/2});
  windup(s,e,15);assert(marked());
  s.hazards=[];Object.assign(t,{x:-11,z:-5});
  windup(s,e,15);assert(!marked());
});

test('Eclipse practice retains the selected district and scale on desktop and phone',()=>{
  for(const id of arenaIds){
    const day=practiceDistrict('scout',id);
    assert.equal(day.sim.expedition?.arena,id);assert(!day.sim.expedition?.eclipse);
    assert.equal(day.sim.wave,6);assert.equal(day.driver.tank.role,'scout');
    const {sim,driver}=practiceBattle('guardian','dark',id);
    assert.equal(sim.expedition?.arena,id);assert(sim.expedition?.eclipse);
    assert(sim.walkable(driver.tank.x,driver.tank.z,CONFIG.player.radius));
    assert(sim.portals.length>0);
    for(const p of sim.portals)assert(sim.walkable(p.x,p.z,CONFIG.enemy[p.kind].radius));
  }
  for(const layout of [calculateLayout(1280,800,false),calculateLayout(390,844,true)]){
    const camera=new OrthographicCamera(),rig=new ArenaCamera(camera);
    rig.configure(layout);
    let width=0;
    for(const id of arenaIds){
      const field=FIELDS[id],p={x:field.halfWidth-1,z:0};
      rig.update(p,'playing',1/60,false,undefined,field,true);
      if(width)assert(Math.abs(camera.right-camera.left-width)<1e-6);
      width=camera.right-camera.left;
      const screen=projectPoint(camera,layout,p),ground=groundPoint(camera,layout,screen);
      assert(inside(screen,layout.free));assert(Math.hypot(p.x-ground.x,p.z-ground.z)<1e-6);
    }
  }
});
