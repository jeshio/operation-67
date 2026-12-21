import test from 'node:test';
import assert from 'node:assert/strict';
import { ArenaThread, type ArenaFrame, type ArenaMessage } from '../src/arena-thread';
import { DriveMotion } from '../src/drive-motion';
import { Simulation } from '../src/simulation';
import { calculateLayout } from '../src/view';

test('a slow arena worker bounds outstanding frames, keeping events and only the latest pose',t=>{
  const originalDocument=Object.getOwnPropertyDescriptor(globalThis,'document');
  const originalCanvas=Object.getOwnPropertyDescriptor(globalThis,'OffscreenCanvas');
  t.after(()=>{
    for(const [key,descriptor] of [['document',originalDocument],['OffscreenCanvas',originalCanvas]] as const){
      if(descriptor)Object.defineProperty(globalThis,key,descriptor);
      else Reflect.deleteProperty(globalThis,key);
    }
  });
  const canvas={style:{opacity:''},setAttribute(){},after(){},transferControlToOffscreen(){return {};},remove(){}};
  Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({...canvas,style:{}})}});
  Object.defineProperty(globalThis,'OffscreenCanvas',{configurable:true,value:class {}});
  const sent:Extract<ArenaMessage,{type:'frame'}>[]=[];
  const worker={
    postMessage(m:ArenaMessage){if(m.type==='frame')sent.push(structuredClone(m));},
    addEventListener(){},terminate(){},
  } as unknown as Worker;
  const bridge=new ArenaThread(canvas as unknown as HTMLCanvasElement,()=>worker);
  const frame:ArenaFrame={view:new Simulation(),members:[],layout:calculateLayout(360,800,true),
    ratio:2,reducedMotion:false,exclusions:[],
    camera:{x:0,y:0,z:0,rotation:[0,0,0,1],left:0,right:1,top:1,bottom:0,zoom:1},
    controls:{aiming:false,aimAllowed:true,kit:0}};
  const submit=()=>bridge.submit(.01,frame);
  const motion=new DriveMotion();
  frame.controls.drive=motion.update(frame.view.player,.01,0);
  assert(!submit());
  const reply=(type:string)=>worker.onmessage!(new MessageEvent('message',{data:{type}}));
  reply('ready');
  assert(!submit());
  reply('drawn');
  assert(bridge.active);
  assert(submit()&&submit());
  for(const x of [3,4]){
    bridge.capture([{type:'shot',x,z:0}]);
    frame.view.player.x=x;
    submit();
  }
  assert.equal(sent.length,3);
  reply('drawn');
  frame.view.player.x=5;
  motion.update(frame.view.player,.01,0);
  frame.view.player.x+=.2;
  motion.update(frame.view.player,.01,.2);
  submit();
  assert.equal(sent.length,4);
  assert.deepEqual(sent[3].events.map(e=>e.x),[3,4]);
  assert.equal(sent[3].dt,.03);
  assert.equal(sent[3].view.player.x,5.2);
  assert.equal(sent[3].controls.drive?.dashAge,0);
  assert.equal(sent[3].controls.drive?.dashYaw,Math.PI/2);
  assert.equal(sent[0].controls.drive?.speed,0);
  assert.equal(bridge.takeCompleted(),2);
  assert.equal(bridge.takeCompleted(),0);
  bridge.stop();
  reply('drawn');
  assert(!bridge.active);
  assert.equal(canvas.style.opacity,'');
});
