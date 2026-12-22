import assert from 'node:assert/strict';
import test from 'node:test';
import { Matrix4, OrthographicCamera } from 'three';
import { FIELDS } from '../src/arenas';
import { dockFreight, loadAt } from '../src/arsenal-shape';
import { impactMaterial, overRiver } from '../src/battle-contact';
import { ArenaCamera, groundPoint, projectPoint } from '../src/camera';
import { deckRise, maxGrade } from '../src/crossing-height';
import { harbourFloor } from '../src/district-ground';
import { districtSurface, harbourHeight } from '../src/district-height';
import { FactoryWarning } from '../src/factory-warning';
import { Harbour, harbourSignal } from '../src/harbour';
import { damageGate } from '../src/living-world';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { calculateLayout } from '../src/view';

test('the loading ramps meet all four slips at deck level and preserve the host water mask',()=>{
  const {sim:s}=practiceCampaign('assault',21),floor=harbourFloor(),p=floor.attributes.position;
  assert.equal(districtSurface(5),harbourHeight);
  assert.equal(FIELDS[5].water.length,4);
  for(const v of FIELDS[5].water){
    assert(overRiver(s,v));
    assert(!overRiver(s,{x:v.x+v.w/2,z:v.z}));
    assert(!overRiver(s,{x:v.x,z:v.z-Math.sign(v.z)*v.d/2}));
    assert(harbourHeight(v.x,0)>.3);
  }
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=-p.getY(i),h=harbourHeight(x,z);
    assert(Math.abs(h-p.getZ(i))<1e-6);
    assert(h>=0&&h<=deckRise);
    if(Math.abs(z)>=9||Math.abs(x)>=27)assert.equal(h,0);
    assert(Math.hypot(harbourHeight(x+.01,z)-h,harbourHeight(x,z+.01)-h)<=.01*maxGrade);
  }
  floor.dispose();
});

test('aiming over either ramp stays on the same horizontal shot plane in both cameras',()=>{
  for(const [w,h] of [[390,844],[844,390],[1280,720]])for(const x of [-18,18]){
    const layout=calculateLayout(w,h,w<1000),rig=new ArenaCamera(new OrthographicCamera());
    rig.configure(layout);
    const player={x,z:6};
    rig.update(player,'playing',1/60);
    const lens=rig.perspective({player,elevation:harbourHeight(x,6),angle:Math.PI,zoom:1,obstacles:[]},0,true);
    for(const camera of [rig.camera,lens])for(const target of [{x,z:0},{x:x-4,z:-4},{x:x+3,z:-8}]){
      const at=projectPoint(camera,layout,target,.75+harbourHeight(target.x,target.z));
      const hit=groundPoint(camera,layout,at,harbourHeight);
      assert(Math.hypot(target.x-hit.x,target.z-hit.z)<.0001);
    }
  }
});

test('visible freight follows the surviving cover across all six late harbour waves',()=>{
  const {sim:s}=practiceCampaign('assault',25);
  const ids=()=>s.obstacles.filter(dockFreight).map(o=>o.id).sort();
  assert.deepEqual(ids(),[500,501,504,505,506,507,508,509,510,511]);
  s.beginWave();
  assert.deepEqual(ids(),[]);
  s.beginWave();
  assert.equal(s.wave,27);
  assert.deepEqual(ids(),[500,501,502,503,506,507]);
  const o=s.obstacles.find(o=>o.id===500)!;
  assert.equal(impactMaterial(s,{type:'hit',x:o.x,z:o.z}),'steel');
  damageGate(s,o,140,false,'barrier');
  assert(!ids().includes(500));
  for(const wave of [28,29]){
    s.beginWave();
    assert.equal(s.wave,wave);
    assert.deepEqual(ids(),[]);
    assert(!s.obstacles.some(o=>o.id===500));
    assert.equal(s.obstacles.find(o=>o.id===501)?.kind,'cover');
  }
  s.beginWave();
  assert.equal(ids().length,11);
  assert(!ids().includes(500));
});

test('crane lights follow host attack windows, including replay of the same tick',()=>{
  const harbour=new Harbour();
  for(const [wave,signal] of [[24,'cool'],[25,'hunt'],[27,'pull'],[30,'lift']] as const){
    const {sim:s,driver}=practiceCampaign('assault',wave),op=s.expedition!.operation!;
    driver.shield=999;
    assert.equal(harbourSignal(op),'idle');
    for(let i=0;i<600&&harbourSignal(op)!==signal;i++)s.updateAll(1/60,new Map());
    assert.equal(harbourSignal(structuredClone(op)),signal);
    harbour.update(0,op);
    harbour.update(1,op);
    for(let i=0;i<350&&harbourSignal(op)===signal;i++)s.updateAll(1/60,new Map());
    assert.notEqual(harbourSignal(op),signal);
  }
  harbour.dispose();
});

test('all four corners follow the moving load, including after release above a slope',()=>{
  const {sim:s,driver}=practiceCampaign('assault',30),op=s.expedition!.operation!;
  driver.shield=999;
  const warning=new FactoryWarning(),matrix=new Matrix4();
  for(let i=1;i<=265;i++){
    s.updateAll(1/60,new Map());
    if(i!==165&&i!==265)continue;
    const m=op.arsenal!.load!,p=loadAt(m,op.tick);
    assert(m.cargo&&p.y>.3);
    warning.update(s,true);
    const {marks}=warning;
    for(const u of [-1,1])for(const v of [-1,1]){
      const x=p.x+u*(m.cargo.w/2-.285),z=p.z+v*m.cargo.d/2;
      let found=false;
      for(let j=0;j<marks.count;j++){
        marks.getMatrixAt(j,matrix);
        const a=matrix.elements;
        if(Math.hypot(a[12]-x,a[14]-z)>.001)continue;
        assert(a[13]>harbourHeight(x,z));
        found=true;
      }
      assert(found);
    }
  }
});

test('the chase lens clears a tall container behind the turret without lifting for ordinary crates',()=>{
  const layout=calculateLayout(844,390,true),rig=new ArenaCamera(new OrthographicCamera());
  rig.configure(layout);
  const {sim:s}=practiceCampaign('assault',27),box=s.obstacles.find(dockFreight)!;
  const player={x:box.x,z:box.z-box.d/2-2};
  const view={player,angle:Math.PI,zoom:1,obstacles:[box]};
  const base=rig.perspective(view,0,true).position.y;
  const high=rig.perspective({...view,tallCrate:dockFreight},0,true).position.y;
  assert(high>base+1);
  const ordinary={...box,id:512};
  assert.equal(rig.perspective({...view,tallCrate:dockFreight,obstacles:[ordinary]},0,true).position.y,base);
});
