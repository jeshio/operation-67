import assert from 'node:assert/strict';
import test from 'node:test';
import { GameAudio } from '../src/audio';
import { CoopSimulation } from '../src/coop';
import { fortressSound } from '../src/fortress-audio';
import { absorb, repel } from '../src/guardian';
import { NET } from '../src/net/config';
import { fortressBlast } from '../src/roles';

function crew(){
  const s=new CoopSimulation(),m=s.addMember(-1,'Guard',0);
  s.assignRole(m,'guardian');s.start(false);s.localId=m.id;s.drainEvents();
  const audio=new GameAudio({muted:false,musicMuted:true,narratorMuted:true});
  const played:{name:string;level:number;pan:number;pitch:number}[]=[];
  Object.assign(audio,{ctx:{state:'running'},
    weaponReport:(name:string,level:number,pan:number,pitch=1)=>played.push({name,level,pan,pitch}),
    tone:()=>played.push({name:'tone',level:0,pan:0,pitch:1})});
  return {s,m,audio,played};
}

test('one deployment cue replaces only its own power chime, then the discharged peak controls the sound',()=>{
  const {s,m,audio,played}=crew();
  m.charge=67;
  s.inPlayer(m,()=>assert(s.activatePower()));
  const events=s.drainEvents();
  audio.handle(events,s);
  assert.deepEqual(played.map(p=>p.name),['deploy']);
  const opening=played[0];
  for(const amount of [0,75,150]){
    absorb(m,amount);
    repel(s,m.tank,'fortress');
    assert.equal(m.tank.kit!.core!.energy,0);
    audio.handle(s.drainEvents(),s);
  }
  assert.deepEqual(played.slice(1).map(p=>p.name),['rupture','rupture','rupture']);
  const [,weak,half,full]=played;
  assert(weak.level<opening.level&&opening.level<full.level);
  assert(weak.level<half.level&&half.level<full.level);
  assert(weak.pitch>half.pitch&&half.pitch>full.pitch);
  const power=events.find(e=>e.type==='power')!;
  audio.handle([...events,{...power,actorId:-2}],s);
  assert(played.some(p=>p.name==='tone'));
});

test('simultaneous waves preserve local punch and leave headroom for the rest of the mix',()=>{
  const {s,m,audio,played}=crew();
  absorb(m,150);repel(s,m.tank,'fortress');
  const event=s.drainEvents().find(e=>e.weapon==='fortress')!;
  const waves=Array.from({length:NET.players},(_,i)=>({...event,actorId:-1-i,x:s.player.x+i,z:s.player.z}));
  audio.handle([waves[0],waves[1]],s);
  const [local,ally]=played.splice(0);
  audio.handle(waves,s);
  assert.equal(played.length,NET.players);
  assert.deepEqual(played[0],local);
  assert(played[1].level<ally.level&&ally.level<local.level);
  assert(played[1].pan>0&&played[2].pan>played[1].pan);
  assert(played.reduce((sum,p)=>sum+p.level*.24,0)<.8);
});

test('both wave buffers decay to silence and only release has glass breaking over the impact',()=>{
  const rate=24000;
  const ctx={createBuffer(_channels:number,n:number){
    const samples=new Float32Array(n);
    return {getChannelData:()=>samples};
  }} as unknown as BaseAudioContext;
  const sample=(final:boolean)=>{
    const data=fortressSound(ctx,rate,final).getChannelData(0);
    assert(data.every(n=>Number.isFinite(n)&&Math.abs(n)<=1));
    assert(Math.abs(data.at(-1)!)<.001);
    assert(data.slice(0,rate*.1).some(n=>Math.abs(n)>.6));
    // High-frequency energy during the visible fracture, after the initial hit.
    let treble=0;
    for(let i=rate*.25;i<rate*fortressBlast.lead;i++)treble+=(data[i]-data[i-1])**2;
    return treble;
  };
  assert(sample(true)>sample(false)*2);
});
