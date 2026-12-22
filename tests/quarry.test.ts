import test from 'node:test';
import assert from 'node:assert/strict';
import { InstancedMesh, Mesh, OrthographicCamera, PerspectiveCamera } from 'three';
import { FIELDS, onField } from '../src/arenas';
import { ArenaCamera, groundPoint, projectPoint } from '../src/camera';
import { CONFIG } from '../src/config';
import { deckRise, maxGrade } from '../src/crossing-height';
import { mineFloor } from '../src/district-ground';
import { districtSurface, mineHeight } from '../src/district-height';
import { BREAKER, FAULT, inFault } from '../src/melee-shape';
import { mineStrike, shatter } from '../src/mine';
import { anchors, drops, GRID, MINE, partition, pinnedLoad, relays, under } from '../src/mine-shape';
import { MineView } from '../src/mine-view';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { Quarry } from '../src/quarry';
import type { StreetMeshes } from '../src/street-models';
import { calculateLayout } from '../src/view';
import { buildVise } from '../src/vise-model';
import { coreOpen, isStroke } from '../src/vise-shape';

function scene(wave:number){
  const {sim:s,driver}=practiceCampaign('assault',wave);
  const op=s.expedition!.operation!,view=new MineView();
  Object.assign(driver.tank,{x:0,z:8});driver.shield=999;
  const lens=new PerspectiveCamera(),top=new OrthographicCamera();
  lens.position.set(0,4,15);
  top.position.set(29,43,34);top.lookAt(0,0,0);top.updateMatrixWorld();
  const calls:Parameters<StreetMeshes['put']>[]=[];
  const put=view.put;
  view.put=function(...args){calls.push(args);put.apply(this,args);};
  function draw(still=false,classic=false){
    calls.length=0;
    s.inPlayer(driver,()=>view.update(s,still,classic?top:lens));
    const rendered=view.root.children.reduce((n,o)=>n+(o instanceof InstancedMesh?o.count:0),0);
    assert.equal(rendered,calls.length,'no warnings dropped by the instance pools');
    return calls;
  }
  const until=(tick:number)=>{
    for(let i=op.tick;i<tick;i++)s.updateAll(1/60,new Map());
    assert.equal(op.tick,tick);
  };
  return {s,driver,op,view,draw,until};
}

test('the two mine approaches rise smoothly and leave every wall lane and drop flat',()=>{
  const floor=mineFloor(),v=floor.attributes.position;
  assert.equal(districtSurface(7,FIELDS[7]),mineHeight);
  for(let i=0;i<v.count;i++){
    const x=v.getX(i),z=-v.getY(i),y=mineHeight(x,z);
    assert(y>=0&&y<=deckRise&&Math.abs(v.getZ(i)-y)<1e-6);
    assert(Math.hypot(mineHeight(x+.01,z)-y,mineHeight(x,z+.01)-y)<maxGrade*.01);
    if(!onField(FIELDS[7],x,z,.6)||Math.abs(x)<=10)assert.equal(y,0);
    for(const j of [0,1]){
      const wall=partition(j);
      if(under({x,z},j)||Math.abs(x-wall.x)<=wall.w/2&&Math.abs(z-wall.z)<=GRID.range)assert.equal(y,0);
    }
  }
  floor.dispose();
  for(const [w,h] of [[390,844],[844,390],[1280,720]]){
    const layout=calculateLayout(w,h,w<1000),rig=new ArenaCamera(new OrthographicCamera());
    rig.configure(layout);
    for(const side of [-1,1]){
      const player={x:15.5*side,z:0};
      assert.equal(mineHeight(player.x,0),.32);
      rig.update(player,'playing',1/60);
      const lens=rig.perspective({player,angle:-side*Math.PI/2,elevation:.32,obstacles:[],zoom:1},0,true);
      for(const camera of [lens,rig.camera])for(const x of [4,9,12,14]){
        const p={x:x*side,z:.5};
        const at=projectPoint(camera,layout,p,.75+mineHeight(p.x,p.z));
        const q=groundPoint(camera,layout,at,mineHeight);
        assert(Math.hypot(q.x-p.x,q.z-p.z)<.0001);
      }
    }
  }
});

test('shaft lamps follow queued portals and never light for an unrelated spawn',()=>{
  const {s,draw}=scene(52);
  const lamps=()=>draw(true).filter(([kind,,x])=>kind==='lit'&&Math.abs(x)===22.4);
  assert.equal(lamps().length,0);
  s.queueEnemy();
  assert.equal(lamps().length,2);
  assert(lamps().every(([, ,x])=>x*s.portals[0].x>0));
  s.queueEnemy();
  assert.equal(lamps().length,4);
  s.portals=[{...s.portals[0],x:0,z:6}];
  assert.equal(lamps().length,0);
});

test('breaking a seam removes both hazard faces and keeps the approach open',()=>{
  for(const wave of [51,57]){
    const {s,draw}=scene(wave);
    const stripes=()=>draw().filter(([kind,, ,y,, ,h])=>kind==='lit'&&y===1.44&&h===.32);
    const seam=s.obstacles.find(o=>o.id===(wave===51?752:753))!;
    assert.equal(stripes().length,16);
    shatter(s,seam);
    assert.equal(stripes().length,0);
    assert(!s.obstacles.includes(seam));
  }
});

test('the discharge shows only free side exits and a real relay cut exposes the core until recovery',()=>{
  const {s,op,until,draw}=scene(55);
  const arrows=()=>draw(true).filter(([kind,, ,y])=>kind==='lit'&&y===.165);
  until(145);
  const g=op.ranged;
  assert(isStroke(g));
  const e=s.enemies.find(e=>e.id===g.source)!;
  const model=buildVise(3),visible=()=>{
    model.update(e,op,true);
    return model.body.getObjectByName('blockade-open')!.visible;
  };
  assert.equal(visible(),false);
  assert.equal(arrows().length,8);
  s.obstacles.push({id:999,x:-3.75,z:8,w:1,d:2,hp:Infinity,kind:'cover'});
  assert.equal(arrows().length,4);
  assert(arrows().every(([, ,x])=>x>0));
  s.obstacles.pop();
  assert(mineStrike(s,relays[0],-1));
  assert.equal(arrows().length,0);
  assert(coreOpen(g,op.tick)&&visible());
  until(g.recover);
  assert.equal(visible(),false);
});

test('the drill shoulder appears only after lock and omits the footprints of falling loads',()=>{
  const {s,op,driver,draw,until}=scene(60);
  s.spawnTimer=999;Object.assign(driver.tank,{x:0,z:0});
  const e=s.createEnemy('drill',{x:0,z:10.08});
  e.attack=1;s.enemies=[e];s.spawnIndex=1;s.remainingToSpawn--;
  until(1);
  const m=op.melee;
  assert(m?.kind==='drill'&&m.bore.mode==='fault');
  const gap=()=>draw(true).filter(([kind,c,,y])=>kind==='lit'&&c===0x52ffca&&y===.151);
  until(m.lock-1);assert.equal(gap().length,0);
  until(m.fire-MINE.fall+2);assert.equal(pinnedLoad(op),0);
  const r=CONFIG.player.radius,count=gap().length;
  assert(count>0);
  assert(gap().some(([,,x,,z])=>under({x,z},1,r)));
  for(const [,,x,,z] of gap()){
    const d=Math.hypot(x-m.origin.x,z-m.origin.z);
    assert(d>BREAKER.blast+r&&d<FAULT.inner-r&&!inFault(d,r)&&s.walkable(x,z,r));
  }
  assert(mineStrike(s,anchors[1],-1));
  assert(gap().length<count&&gap().every(([,,x,,z])=>!under({x,z},1,r)));
  assert(mineStrike(s,anchors[0],-1));
  for(const classic of [true,false])for(const p of drops){
    assert(draw(false,classic).some(([kind,c,x,,z,w])=>kind==='dome'&&c===0xff4122&&x===p.x&&z===p.z&&w===MINE.shadow));
  }
  until(m.end);assert.equal(gap().length,0);
});

test('the overhead tray clears the driver in classic view and keeps its ground ring',()=>{
  const {driver,draw}=scene(60);
  Object.assign(driver.tank,{x:6.28,z:3.62});
  const cut=()=>draw(true,true).some(([kind,,,y])=>kind==='holo'&&y===3.61);
  assert(cut());
  assert(draw(true,true).some(([kind,,x,,,r])=>kind==='ring'&&x===drops[1].x&&r===MINE.shadow));
  Object.assign(driver.tank,{x:0,z:12});
  assert(!cut());
});

test('the harmless trial keeps its warning amber and the trolley clears after impact',()=>{
  const {s,draw,until,op}=scene(59);
  assert(!mineStrike(s,anchors[1],-1));
  assert(mineStrike(s,anchors[0],-1));
  const due=op.mine!.loads[0];
  until(due-1);
  assert(draw().some(([kind,c])=>kind==='dome'&&c===0xffbd2d));
  until(due);
  assert(!draw().some(([kind])=>kind==='dome'));
});

test('quarry machinery stays outside the playable field and resets with reduced motion',()=>{
  const quarry=new Quarry();
  const start=quarry.train.position.clone(),lift=quarry.cage.position.clone();
  quarry.update(4);
  assert(!quarry.train.position.equals(start)&&!quarry.cage.position.equals(lift));
  assert(!onField(FIELDS[7],quarry.train.position.x,quarry.train.position.z));
  assert(!onField(FIELDS[7],quarry.cage.position.x,quarry.cage.position.z));
  quarry.update(0);
  assert(quarry.train.position.equals(start)&&quarry.cage.position.equals(lift));
  let freed=0;
  for(const m of quarry.root.children)if(m instanceof Mesh)m.geometry.addEventListener('dispose',()=>freed++);
  quarry.dispose();
  assert.equal(freed,quarry.root.children.length);
});
