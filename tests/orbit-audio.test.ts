import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { GameAudio } from '../src/audio';
import { BattleMusic } from '../src/music';
import { ORBIT } from '../src/orbit';
import { OrbitAudio, scoreStart } from '../src/orbit-audio';
import { practiceCampaign } from '../src/qa-eclipse-scenario';

function recorder(){
  const starts:{loop:boolean;offset:number}[]=[];
  let stops=0;
  const node=()=>({
    loop:false,connect(){},disconnect(){},
    gain:{value:0,setTargetAtTime(){}},
    start(_now:number,offset:number){starts.push({loop:this.loop,offset});},
    stop(){stops++;},
  });
  const ctx={currentTime:0,createGain:node,createBufferSource:node,
    async decodeAudioData(bytes:ArrayBuffer){return {duration:bytes.byteLength>1?40:16};}};
  return {ctx:ctx as unknown as AudioContext,bus:node() as unknown as GainNode,starts,stops:()=>stops};
}

test('two local stems lock to docking and ignition and can pause independently',async t=>{
  const reads=t.mock.method(globalThis,'fetch',async url=>{
    const path='public/'+String(url).slice(2);
    assert.ok(readFileSync(path).length>50000);
    return new Response(new ArrayBuffer(path.includes('/music/')?2:1));
  });
  const {ctx,bus,starts,stops}=recorder();
  const {sim}=practiceCampaign('assault',67,undefined,0,'orbit');
  const music=new BattleMusic(ctx,bus);
  const fx=new OrbitAudio(ctx,bus,'engines');
  const op=sim.expedition!.operation!;
  const step=(age:number)=>{
    op.tick=op.siege!.done+age;
    Object.assign(ctx,{currentTime:age/60});
    fx.update(age);music.update(sim);
  };
  step(0);await setImmediate();step(0);
  step(scoreStart-1);
  assert.equal(music.playing,undefined);
  assert.deepEqual(starts,[{loop:false,offset:0}]);
  step(scoreStart);
  assert.equal(music.playing,'omega');
  assert.deepEqual(starts.at(-1),{loop:true,offset:0});
  step(ORBIT.dock);
  assert.equal(starts.length,2);
  music.pause();
  assert.ok(fx.playing);
  assert.equal(stops(),1);
  step(ORBIT.ignite);
  assert.deepEqual(starts.at(-1),{loop:true,offset:10});
  fx.pause();
  assert.equal(music.playing,'omega');
  step(ORBIT.ignite);
  assert.deepEqual(starts.at(-1),{loop:false,offset:12.3});
  step(60*17);
  assert.ok(!fx.playing);
  assert.equal(starts.length,4);
  assert.equal(reads.mock.callCount(),2);
  music.reset();
  assert.equal(stops(),4);
});

test('slow decoding, stalled frames and resuming never replay a missed crash',async t=>{
  const pending=Promise.withResolvers<Response>();
  t.mock.method(globalThis,'fetch',()=>pending.promise);
  const {ctx,bus,starts,stops}=recorder();
  const fx=new OrbitAudio(ctx,bus,'engines');
  fx.update(-1);
  fx.pause();
  pending.resolve(new Response(new ArrayBuffer(1)));
  await setImmediate();
  assert.equal(starts.length,0);
  fx.update(ORBIT.dock);
  assert.equal(starts[0].offset,7.3);
  Object.assign(ctx,{currentTime:.072});
  fx.update(ORBIT.dock+3);
  assert.equal(starts.length,1);
  Object.assign(ctx,{currentTime:1.26});
  fx.update(ORBIT.split);
  assert.equal(stops(),1);
  assert.equal(starts[1].offset,9.8);
  fx.pause();
  fx.update(60*17);
  assert.equal(starts.length,2);
});

test('simultaneous revives stay quiet, only the local repair gets a mechanical cue',()=>{
  const {sim}=practiceCampaign('assault',67,undefined,0,'orbit',4);
  sim.drainEvents();
  for(let i=0;i<ORBIT.recover;i++)sim.updateAll(1/60,new Map());
  const events=sim.drainEvents();
  assert.equal(events.filter(e=>e.type==='rescue').length,3);
  const played:string[]=[];
  const audio=new GameAudio({muted:false,musicMuted:false,narratorMuted:true});
  Object.assign(audio,{ctx:{state:'running'},tone:()=>played.push('tone'),weaponReport:(key:string)=>played.push(key)});
  audio.handle(events,sim);
  assert.deepEqual(played,[]);
  audio.handle([-2,-1,-3].map(target=>({type:'pickup',target,x:0,z:0})),sim);
  assert.deepEqual(played,['steel']);
});
