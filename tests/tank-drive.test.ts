import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation, emptyInput } from '../src/simulation';
import { ChaseControls } from '../src/chase-controls';
import { HostSimulation } from '../src/net/host';
import { ClientPrediction } from '../src/net/prediction';
import { packInput,unpackGame } from '../src/net/input-codec';
import { validCheckpoint,validSnapshot } from '../src/net/validation';

const close=(a:number,b:number)=>assert(Math.abs(a-b)<1e-7,`${a} != ${b}`);
const drive=(x:number,z:number)=>({...emptyInput(),tankDrive:true as const,x,z});

test('only the 25° sector on either side of straight down reverses on touch',()=>{
  const chase=new ChaseControls(),tank={x:0,z:0,bodyAngle:1.2,angle:-2};
  for(const strength of [.2,.7,1])for(const side of [-1,1])for(const degrees of [0,24.99,25,25.01,45,90,135,180]){
    const a=degrees*Math.PI/180;
    const input=chase.readTouch(tank,{x:side*strength*Math.sin(a),y:strength*Math.cos(a)},undefined,1/60);
    assert(input.tankDrive);
    assert.equal(input.z<0,degrees<=25);
    if(degrees<=25)close(input.x,0);
    assert(Math.abs(input.x)<=1&&Math.abs(input.z)<=1);
  }
  const idle=chase.readTouch(tank,{x:0,y:0},undefined,1/60);
  close(idle.x,0);close(idle.z,0);
});

test('a held side or diagonal stick turns once and drives along the chosen course while aiming',()=>{
  for(const fps of [30,60,120])for(const degrees of [-154,-135,-90,-45,0,45,90,135,154]){
    const chase=new ChaseControls(),s=new Simulation();
    s.start(false);s.obstacles=[];
    const tank=s.player;
    Object.assign(tank,{x:0,z:0,bodyAngle:Math.PI,angle:Math.PI});
    const a=degrees*Math.PI/180,move={x:Math.sin(a),y:-Math.cos(a)};
    let ticks=0;
    for(let i=0;i<fps*2;i++){
      const input=chase.readTouch(tank,move,{x:1,y:0},1/fps);
      assert(input.z>=0);
      ticks+=60/fps;
      while(ticks>=1){
        s.updateControlled(1/60,{...emptyInput(),...input});
        ticks--;
      }
    }
    const final=chase.readTouch(tank,move,undefined,1/fps);
    close(final.x,0);assert(final.z>.99);
    assert(Math.cos(tank.bodyAngle-(Math.PI-a))>.99999);
    const {x,z}=tank;
    s.updateControlled(1/60,{...emptyInput(),...final});
    assert((tank.x-x)*move.x+(tank.z-z)*move.y>0);
  }
});

test('letting go, centering or resetting lets the next gesture follow the new camera direction',()=>{
  const tank={x:0,z:0,bodyAngle:Math.PI,angle:Math.PI},forward={x:0,y:-1};
  for(const end of ['lift','center','reset']){
    const chase=new ChaseControls();
    for(let i=0;i<36;i++){
      const input=chase.readTouch(tank,forward,{x:1,y:0},1/60);
      close(input.x,0);close(input.z,1);
    }
    if(end==='lift')chase.releaseMove();
    if(end==='center')chase.readTouch(tank,{x:0,y:0},undefined,1/60);
    if(end==='reset')chase.reset();
    const next=chase.readTouch({...tank,angle:Math.PI/2},forward,undefined,1/60);
    close(next.x,1);close(next.z,0);
  }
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

test('a network pivot, forward and reverse agree on the host, in prediction, and after handoff',()=>{
  const host=new HostSimulation(),prediction=new ClientPrediction();
  const assignment={matchId:'turn',round:1,hostEpoch:1,host:-1,nonce:'turn',checkpoint:null,
    players:[{id:-1,name:'Test',skin:0,present:true,connected:true,foreground:true}]};
  host.load(assignment);
  prediction.reconcile(host.snapshot().state,-1,0,0);
  const tank=host.sim.members.get(-1)!.tank;
  const {x,z}=tank;
  let seq=0;
  function step(steer:number,speed:number){
    const frame={...host.context,playerId:-1,seq:++seq,controlEpoch:0,input:drive(steer,speed)};
    const packet=unpackGame(packInput({...host.context,kind:'input',frames:[frame]}));
    const now=seq*1000/60;
    assert(packet.kind==='input'&&host.accept(packet,-1,now));
    prediction.step(frame,now);host.step(now);
    const local=prediction.member!.tank;
    close(tank.bodyAngle,local.bodyAngle);close(tank.x,local.x);close(tank.z,local.z);
    assert.equal(frame.input.x,steer);assert.equal(frame.input.z,speed);
  }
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
