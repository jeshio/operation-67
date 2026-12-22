import assert from 'node:assert/strict';
import test from 'node:test';
import { Color, InstancedMesh, Matrix4, Mesh, OrthographicCamera, PerspectiveCamera } from 'three';
import { FIELDS, launchField, onField } from '../src/arenas';
import { ArenaCamera, groundPoint, projectPoint } from '../src/camera';
import { buildCitadel } from '../src/citadel-model';
import { CORE, safeGap } from '../src/citadel-shape';
import { CoreWarning } from '../src/core-warning';
import { deckRise, maxGrade } from '../src/crossing-height';
import { apronFloor } from '../src/district-ground';
import { apronHeight, districtSurface } from '../src/district-height';
import { systemStrike } from '../src/launch';
import { BASE, shortcut, systems } from '../src/launch-shape';
import { LaunchView } from '../src/launch-view';
import { practiceCampaign } from '../src/qa-eclipse-scenario';
import { Spaceport } from '../src/spaceport';
import { calculateLayout } from '../src/view';

function scene(wave:number){
  const {sim:s,driver}=practiceCampaign('assault',wave);
  const op=s.expedition!.operation!;
  Object.assign(driver.tank,{x:0,z:12});
  driver.shield=999;
  const step=(n:number)=>{for(let i=0;i<n;i++)s.updateAll(1/60,new Map());};
  return {s,driver,op,step};
}

test('launch ramps match both lenses and leave the fort, switches and enlarged table level',()=>{
  const surface=districtSurface(8,FIELDS[8]);
  assert.equal(surface,apronHeight);
  assert.equal(districtSurface(8,launchField),undefined);
  const floor=apronFloor(),v=floor.attributes.position;
  for(let i=0;i<v.count;i++){
    const x=v.getX(i),z=-v.getY(i),y=apronHeight(x,z);
    assert(y>=0&&y<=deckRise&&Math.abs(v.getZ(i)-y)<1e-6);
    assert(Math.hypot(apronHeight(x+.01,z)-y,apronHeight(x,z+.01)-y)<maxGrade*.01);
    if(!onField(FIELDS[8],x,z,.6)||Math.abs(x)<=14.5)assert.equal(y,0);
  }
  floor.dispose();
  for(const [w,h] of [[390,844],[844,390],[1280,720]]){
    const layout=calculateLayout(w,h,w<1000),rig=new ArenaCamera(new OrthographicCamera());
    rig.configure(layout);
    for(const side of [-1,1]){
      const player={x:20.5*side,z:0};
      assert.equal(apronHeight(player.x,0),.34);
      rig.update(player,'playing',1/60);
      const lens=rig.perspective({player,angle:-side*Math.PI/2,elevation:.34,obstacles:[],zoom:1},0,true);
      for(const camera of [lens,rig.camera])for(const x of [11,16,18,20]){
        const p={x:x*side,z:.5};
        const at=projectPoint(camera,layout,p,.75+apronHeight(p.x,p.z));
        const q=groundPoint(camera,layout,at,apronHeight);
        assert(Math.hypot(q.x-p.x,q.z-p.z)<.0001);
      }
    }
  }
});

function approach(wave:number){
  const run=scene(wave),{s,driver}=run,view=new LaunchView();
  const calls:Parameters<LaunchView['put']>[]=[];
  const put=view.put;
  view.put=function(...args){calls.push(args);put.apply(this,args);};
  const lens=new PerspectiveCamera(),top=new OrthographicCamera();
  const draw=(classic=false,still=false)=>{
    calls.length=0;
    s.inPlayer(driver,()=>view.update(s,still,classic?top:lens));
    const count=view.root.children.reduce((n,o)=>n+(o instanceof InstancedMesh?o.count:0),0);
    assert.equal(count,calls.length);
    return calls;
  };
  return {...run,lens,draw};
}

test('gate progress disappears when the actual roadblock retracts',()=>{
  const {op,step,draw,driver,lens}=approach(63);
  Object.assign(driver.tank,shortcut);
  lens.position.set(3,4,3);
  const gauge=()=>draw().find(([kind,c,,y])=>kind==='lit'&&c===0x65ffbf&&y===1.83);
  step(BASE.hold/2);
  assert.equal(gauge()![5],2.37/2);
  step(BASE.hold/2);
  assert(op.base!.opened);
  assert.equal(gauge(),undefined);
});

test('the driver sees switch charge, remaining shots and relock time from all three sides',()=>{
  for(const [i,system] of systems.entries()){
    const {s,step,draw,driver,lens,op}=approach(65);
    Object.assign(driver.tank,system.panel);
    lens.position.set(system.panel.x*2-system.x,4,system.panel.z*2-system.z);
    step(BASE.hold/2);
    const bar=draw().find(([kind,,, , ,w,h])=>kind==='lit'&&w===2.37/2&&h===.13);
    assert(bar);
    assert.equal(bar[8],Math.atan2(lens.position.x-system.x,lens.position.z-system.z));
    step(BASE.hold/2);
    const cells=()=>draw(false,true).filter(([kind,c,,,,,h])=>kind==='lit'&&c===0xffb42c&&h===.17);
    assert.equal(cells().length,op.base!.hits);
    assert(systemStrike(s,system));
    assert.equal(cells().length,op.base!.hits-1);
    step(BASE.open/2);
    assert(draw().some(([kind,c,,,,w])=>kind==='lit'&&c===0x65ffbf&&w===2.37/2));
    assert(draw(true).some(([kind,,,y])=>kind==='lit'&&y===3.27));
    step(BASE.open/2);
    assert.equal(op.objects[i].activeUntil,0);
    assert.equal(cells().length,0);
    assert.equal(systemStrike(s,system),false);
  }
});

function battle(){
  const run=scene(67),{s,driver,op,step}=run,view=new CoreWarning();
  step(130);
  const a=op.attack!;
  assert.equal(a.kind,'cross');
  function draw(chase=true){
    s.inPlayer(driver,()=>view.update(s,chase));
    assert(view.marks.count<view.marks.instanceMatrix.count&&view.wash.count<view.wash.instanceMatrix.count);
    return Array.from({length:view.marks.count},(_,i)=>{
      const mat=new Matrix4(),c=new Color();
      view.marks.getMatrixAt(i,mat);view.marks.getColorAt(i,c);
      const [x,y,z]=mat.elements.slice(12);
      return {x,y,z,color:c.getHex()};
    });
  }
  return {...run,view,a,draw};
}

test('locked fire guides only point to clear exits and the core opens on recovery',()=>{
  const {s,op,a,draw,step}=battle();
  const tips=()=>draw().filter(p=>p.color===0x55ffce);
  assert.equal(tips().length,8);
  assert(!draw(false).some(p=>p.color===0x55ffce));
  s.obstacles.push({id:999,x:1.9,z:12,w:1,d:1,kind:'cover',hp:Infinity});
  assert.equal(tips().length,4);
  assert(tips().every(p=>p.x<0));
  step(a.fire-op.tick);
  assert.equal(tips().length,0);
  assert(draw().some(p=>Math.abs(p.y-CORE.height)<.001));
  const model=buildCitadel(),boss=s.enemies.find(e=>e.kind==='citadel')!;
  function exposed(){
    model.update(boss,op,true);
    return model.body.getObjectByName('citadel-exposed')!.visible;
  }
  assert.equal(exposed(),false);
  step(a.end-op.tick);
  assert(exposed());
  assert.equal(draw().length,0);
  step(a.recover-op.tick);
  assert.equal(exposed(),false);
});

test('the inset corridor fits the tank and warning pools hold even with no cover',()=>{
  const {s,a,op,draw}=battle();
  s.obstacles=[];
  for(const kind of ['cross','turn','salvo','ring'] as const){
    a.kind=kind;a.sweep=Math.PI/2;
    for(let i=0;i<90;i++){
      a.angle=i*Math.PI/180;
      for(const t of [a.fire-1,a.fire,a.end-1]){
        op.tick=t;
        const marks=draw();
        if(kind==='ring'){
          const green=marks.filter(p=>p.color===0x55ffce);
          assert(green.length>20);
          assert(green.every(p=>safeGap(a,p)));
        }
      }
    }
  }
});

test('tankers move outside play, reset without drift and dispose shared geometry once',()=>{
  const port=new Spaceport(),meshes=port.root.children.filter(o=>o instanceof Mesh);
  const geometries=new Set(meshes.map(m=>m.geometry)),materials=new Set(meshes.map(m=>m.material));
  const positions=()=>meshes.map(o=>o.position.toArray());
  const initial=positions();
  port.update(5);
  assert.equal(positions().filter(([x,,z],i)=>Math.abs(x)>FIELDS[8].halfWidth&&initial[i][2]!==z).length,2);
  port.update(0);
  assert.deepEqual(positions(),initial);
  let count=0;
  for(const resource of [...geometries,...materials])resource.addEventListener('dispose',()=>count++);
  port.dispose();
  assert.equal(count,geometries.size+materials.size);
});
