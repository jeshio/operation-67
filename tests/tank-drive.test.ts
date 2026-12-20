import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation, emptyInput, type Input } from '../src/simulation';
import { ChaseControls } from '../src/chase-controls';
import { HostSimulation } from '../src/net/host';
import { ClientPrediction } from '../src/net/prediction';
import { packInput,unpackGame } from '../src/net/input-codec';
import { validCheckpoint,validSnapshot } from '../src/net/validation';

const close=(a:number,b:number)=>assert(Math.abs(a-b)<1e-7,`${a} != ${b}`);
const drive=(x:number,z:number)=>({...emptyInput(),tankDrive:true as const,x,z});

test('touch moves on the first tick in every direction at the requested speed, including straight down',()=>{
  const chase=new ChaseControls(),s=new Simulation();
  s.start(false);s.obstacles=[];
  const tank=s.player;
  Object.assign(tank,{x:0,z:0,bodyAngle:1.2,angle:Math.PI});
  let fullStep=0;
  for(const strength of [1,.7,.2])for(const side of [1,-1])for(const degrees of [0,180,90,45,135,155,154.99,155.01]){
    const a=degrees*Math.PI/180,move={x:side*strength*Math.sin(a),y:-strength*Math.cos(a)};
    const input=chase.readTouch(tank,move);
    assert(!('tankDrive' in input));
    const {x,z}=tank;
    s.updateControlled(1/60,{...emptyInput(),...input});
    const dx=tank.x-x,dz=tank.z-z;
    if(!fullStep)fullStep=Math.hypot(dx,dz);
    assert(fullStep>0);
    close(dx,move.x*fullStep);close(dz,move.y*fullStep);
    close(Math.sin(tank.bodyAngle),move.x/strength);
    close(Math.cos(tank.bodyAngle),move.y/strength);
  }
});

test('a held stick tracks a 90° turret turn and changes direction without lifting the finger',()=>{
  const chase=new ChaseControls(),tank={x:0,z:0,angle:Math.PI};
  chase.beginTouch(2,90,150,360);
  for(let i=1;i<=36;i++){
    chase.moveTouch(2,90+i*5,150);
    const drive=chase.readTouch(tank,{x:0,y:-1});
    const yaw=Math.PI-i*Math.PI/72;
    close(drive.x,Math.sin(yaw));close(drive.z,Math.cos(yaw));
  }
  const right=chase.readTouch(tank,{x:1,y:0});
  close(right.x,0);close(right.z,1);
  const down=chase.readTouch(tank,{x:0,y:1});
  close(down.x,-1);close(down.z,0);
  chase.moveTouch(2,265,150);
  const still=chase.readTouch(tank,{x:0,y:0});
  close(still.x,0);close(still.z,0);
  chase.reset();
  const fresh=chase.readTouch(tank,{x:0,y:-1});
  close(fresh.x,0);close(fresh.z,-1);
});

test('pivot, drive forward and back along the new heading without turning the gun',()=>{
  for(const side of [-1,1])for(const fps of [30,60,120]){
    const s=new Simulation();
    s.start(false);s.obstacles=[];
    const t=s.player;
    Object.assign(t,{x:0,z:0,bodyAngle:Math.PI,angle:Math.PI});
    for(let i=0;i<fps/2;i++)s.updateControlled(1/fps,drive(side,0));
    close(t.x,0);close(t.z,0);close(t.angle,Math.PI);close(s.moved,0);
    const heading=t.bodyAngle;
    close(Math.sin(heading),side*Math.sin(Math.PI/3));close(Math.cos(heading),-.5);
    s.updateControlled(1/fps,drive(0,1));
    const forward=Math.hypot(t.x,t.z);
    assert(forward>0);close(t.x/forward,Math.sin(heading));close(t.z/forward,Math.cos(heading));
    s.updateControlled(1/fps,drive(0,-1));
    close(t.x,0);close(t.z,0);close(t.bodyAngle,heading);
    s.updateControlled(1/fps,{...drive(0,-1),dash:true});
    close(t.bodyAngle,heading);assert(t.x*side<0&&t.z>0);
  }
});

test('world-space controls still steer the hull along the movement vector',()=>{
  const s=new Simulation();
  s.start(false);s.obstacles=[];
  s.updateControlled(1/60,{...emptyInput(),x:1});
  close(s.player.bodyAngle,Math.PI/2);
  s.updateControlled(1/60,{...emptyInput(),z:1});
  close(s.player.bodyAngle,0);
});

function networkDrive(){
  const host=new HostSimulation(),prediction=new ClientPrediction();
  const assignment={matchId:'turn',round:1,hostEpoch:1,host:-1,nonce:'turn',checkpoint:null,
    players:[{id:-1,name:'Test',skin:0,present:true,connected:true,foreground:true}]};
  host.load(assignment);
  prediction.reconcile(host.snapshot().state,-1,0,0);
  const tank=host.sim.members.get(-1)!.tank;
  let seq=0;
  function send(input:Input){
    const {x,z}=input;
    const frame={...host.context,playerId:-1,seq:++seq,controlEpoch:0,input};
    const packet=unpackGame(packInput({...host.context,kind:'input',frames:[frame]}));
    const now=seq*1000/60;
    assert(packet.kind==='input'&&host.accept(packet,-1,now));
    prediction.step(frame,now);host.step(now);
    const local=prediction.member!.tank;
    close(tank.bodyAngle,local.bodyAngle);close(tank.x,local.x);close(tank.z,local.z);
    assert.equal(frame.input.x,x);assert.equal(frame.input.z,z);
  }
  return {tank,host,assignment,send};
}

test('touch changes course on the same tick for the host and local prediction',()=>{
  const {tank,send}=networkDrive(),chase=new ChaseControls();
  chase.beginTouch(2,100,150,360);
  let xOnScreen=100;
  for(const move of [{x:1,y:0},{x:0,y:1},{x:-.6,y:.8},{x:0,y:-1}]){
    const {x,z}=tank;
    chase.moveTouch(2,xOnScreen+=5,150);
    const input=chase.readTouch(tank,move);
    send({...emptyInput(),...input});
    assert((tank.x-x)*input.x+(tank.z-z)*input.z>0);
    close(Math.sin(tank.bodyAngle),input.x);close(Math.cos(tank.bodyAngle),input.z);
  }
});

test('a network pivot, forward and reverse agree on the host, in prediction, and after handoff',()=>{
  const {host,tank,assignment,send}=networkDrive();
  const {x,z}=tank;
  const step=(steer:number,speed:number)=>send(drive(steer,speed));
  for(let i=0;i<30;i++)step(1,0);
  close(tank.x,x);close(tank.z,z);close(tank.bodyAngle,Math.PI*2/3);
  const turned=host.snapshot();
  assert(validSnapshot(turned,host.context));
  close(turned.state.players[0].tank.bodyAngle,tank.bodyAngle);
  for(let i=0;i<4;i++)step(0,1);
  assert(tank.x>x&&tank.z<z);
  for(let i=0;i<4;i++)step(0,-1);
  close(tank.x,x);close(tank.z,z);close(tank.bodyAngle,Math.PI*2/3);
  const cp=host.checkpoint();
  assert(validCheckpoint(cp,host.context));
  const restored=new HostSimulation();
  restored.load({...assignment,hostEpoch:2,checkpoint:cp});
  close(restored.sim.members.get(-1)!.tank.bodyAngle,tank.bodyAngle);
});
