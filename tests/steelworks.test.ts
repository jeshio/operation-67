import assert from 'node:assert/strict';
import test from 'node:test';
import { InstancedMesh, OrthographicCamera } from 'three';
import { FIELDS, foundryField } from '../src/arenas';
import { ArenaCamera, groundPoint, projectPoint } from '../src/camera';
import { deckRise, maxGrade } from '../src/crossing-height';
import { worksFloor } from '../src/district-ground';
import { districtSurface, worksHeight } from '../src/district-height';
import { zone } from '../src/foundry-attacks';
import { attacks, crusherPull, face, millHint, trolley } from '../src/foundry-shape';
import { FoundryView } from '../src/foundry-view';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { Steelworks, worksSignal } from '../src/steelworks';
import type { StreetMeshes } from '../src/street-models';
import { calculateLayout } from '../src/view';
import { cutSupport } from '../src/works';
import { panel, spans, WORKS } from '../src/works-shape';
import { WorksView } from '../src/works-view';

function start(wave:number){
  const {sim:s,driver}=practiceCampaign('assault',wave),op=s.expedition!.operation!;
  driver.shield=999;
  function advance(n:number){
    for(let j=0;j<n;j++)s.updateAll(1/60,new Map());
  }
  return {s,driver,op,w:op.works!,advance};
}

// Observe the actual batches used for rendering, including reduced motion.
function record(view:WorksView|FoundryView,s:ReturnType<typeof start>['s'],still=true){
  const calls:Parameters<StreetMeshes['put']>[]=[];
  const put=view.put;
  view.put=function(...args){calls.push(args);put.apply(this,args);};
  view.update(s,still);
  view.put=put;
  const drawn=view.root.children.filter(o=>o instanceof InstancedMesh).reduce((n,o)=>n+o.count,0);
  assert.equal(drawn,calls.length,'no dropped warnings in the instancing pools');
  return calls;
}

test('both furnace ramps meet the belt floor and leave the full beam footprint flat',()=>{
  const floor=worksFloor(),p=floor.attributes.position;
  const {s}=start(39);
  assert.equal(districtSurface(3,s.districtField),worksHeight);
  assert.equal(worksHeight(14.5,-6.5),.33);
  assert.equal(worksHeight(-14.5,6.5),.33);
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=-p.getY(i),y=worksHeight(x,z);
    assert(Math.abs(p.getZ(i)-y)<1e-6&&y>=0&&y<=deckRise);
    assert(Math.hypot(worksHeight(x+.01,z)-y,worksHeight(x,z+.01)-y)<=maxGrade*.01);
    if(Math.abs(x)<3||Math.abs(x)+Math.abs(z)>=34)assert.equal(y,0);
    for(const b of spans)if(Math.abs(x-b.x)<=WORKS.halfLength&&Math.abs(z-b.z)<=WORKS.halfWidth)assert.equal(y,0);
  }
  floor.dispose();
  s.beginWave();
  assert.equal(s.districtField,foundryField);
  assert.equal(districtSurface(3,s.districtField),undefined);
});

test('both cameras on a furnace road can aim down into the open aisle',()=>{
  for(const [w,h] of [[390,844],[844,390],[1280,720]]){
    const layout=calculateLayout(w,h,w<1000),rig=new ArenaCamera(new OrthographicCamera());
    rig.configure(layout);
    for(const sign of [-1,1]){
      const player={x:14.5*sign,z:-6.5*sign};
      rig.update(player,'playing',1/60);
      const lens=rig.perspective({player,angle:-Math.PI/2*sign,elevation:.33,obstacles:[],zoom:1},0,true);
      for(const camera of [rig.camera,lens])for(const x of [3,8,11,14]){
        const p={x:x*sign,z:-5*sign};
        const at=projectPoint(camera,layout,p,.75+worksHeight(p.x,p.z));
        const q=groundPoint(camera,layout,at,worksHeight);
        assert(Math.hypot(p.x-q.x,p.z-q.z)<.0001);
      }
    }
  }
});

test('the tutorial and both saw cuts show the actual drop zone until the host opens the lane',()=>{
  for(const [i,p] of spans.entries()){
    const {s,w,advance,op}=start(i===2?34:35),view=new WorksView();
    s.spawnTimer=999;
    assert(record(view,s).some(([kind,,x,y])=>kind==='box'&&x===p.x&&y===4.75));
    if(i===2)advance(120);
    else cutSupport(s,{x:p.x-.1,z:p.z},p);
    assert.equal(w.spans[i],op.tick+WORKS.fall);
    assert.equal(worksSignal(op),i===2?'training':'danger');
    advance(WORKS.fall-1);
    for(const still of [false,true]){
      const calls=record(view,s,still);
      assert(calls.some(([kind,c,x,,z,width,,depth])=>kind==='holo'&&c===(i===2?0x53ffcd:0xff4123)
        &&x===p.x&&z===p.z&&width===2*WORKS.halfLength&&depth===2*WORKS.halfWidth));
    }
    advance(1);
    assert.equal(w.spans[i],-1);
    assert(!s.obstacles.some(o=>o.id===350+i));
    assert(!record(view,s).some(([kind])=>kind==='holo'));
    assert.equal(worksSignal(op),'idle');
  }
});

test('the panel, boiler and alarm follow the same clock after reversing a live shipment',()=>{
  const {s,driver,op,advance}=start(40);
  const world=new Steelworks(foundryField.halfDepth);
  Object.assign(driver.tank,panel);
  advance(138);
  assert.equal(worksSignal(op),'switched');
  advance(WORKS.divert);
  assert.equal(worksSignal(op),'exposed');
  assert.match(millHint(op,driver.tank),/КОТЁЛ/);
  world.update(0,op);
  world.update(1,structuredClone(op));
  world.dispose();
  assert(record(new WorksView(),s).some(([kind,,x,y])=>kind==='lit'&&x===0&&y===1.34));
  assert.equal(worksSignal(undefined),'idle');
  assert.equal(districtSurface(3,FIELDS[3]),worksHeight);
});

test('crusher suction follows the chassis and disappears with a broken magnet, leaving the impact ring',()=>{
  const {s,op,advance}=start(40),view=new FoundryView();
  advance(95);
  const e=s.enemies.find(e=>e.kind==='factory')!,a=op.foundry!;
  zone(s,op,'crusher',e,face(e,0,6.4));
  const calls=record(view,s);
  const edge=calls.filter(([kind,c])=>kind==='lit'&&c===0x6bdeff);
  assert(edge.length>=14);
  for(const [,,x,,z] of edge)assert(Math.hypot(x-e.x,z-e.z)<=crusherPull.radius+.001);
  a.broken=op.tick+1;
  const jammed=record(view,s);
  assert(!jammed.some(([,c])=>c===0x6bdeff));
  assert(jammed.some(([kind,,,,,r])=>kind==='ring'&&r===attacks.crusher[2]));
});

test('the press reveals the driver during impact and rail car headlights lead the damaging body',()=>{
  for(const x of [0,-16,16]){
    const {s,driver,op,advance}=start(40),view=new FoundryView();
    advance(95);
    const e=s.enemies.find(e=>e.kind==='factory')!;
    Object.assign(driver.tank,{x,z:-7});
    zone(s,op,x?'cart':'press',e,driver.tank);
    const h=op.foundry!.zones[0];
    advance(h.fire-op.tick+(x?12:1));
    // The host adapter supplies the local driver to the client renderer.
    s.player=driver.tank;
    const calls=record(view,s,false);
    if(!x){
      assert(calls.some(([kind,,u,,v])=>kind==='ghostPad'&&u===h.x&&v===h.z));
      assert(!record(view,s).some(([kind,,u,,v,width])=>kind==='pad'&&u===h.x&&v===h.z&&(width??0)>2));
    }else{
      const p=trolley(h,op.tick);
      assert.equal(calls.filter(([kind,,u,y])=>kind==='lit'&&u===p.x+2*Math.sign(h.angle)&&y===1.58).length,2);
    }
  }
});
