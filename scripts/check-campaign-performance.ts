// Run against the same local source tree as the host. No sockets or rendering.
// The stationary crew cannot lose the test to a death before a late attack.
import assert from 'node:assert/strict';
import { HostSimulation } from '../src/net/host';
import { ENEMY_META } from '../src/config';
import { NET } from '../src/net/config';
import { pack, unpack } from '../src/net/codec';
import { validSnapshot, validCheckpoint } from '../src/net/validation';
import { CAMPAIGN } from '../src/arenas';

const roles=['assault','engineer','guardian','scout'] as const;
const players=roles.map((role,i)=>({id:-1-i,role,name:role,skin:i,present:true,connected:true,foreground:true}));
const times:number[]=[],frames:number[]=[],sizes:number[]=[],saves:number[]=[];
const peak={enemies:0,hazards:0,bullets:0,pickups:0,events:0};
let attacks=0,missing=0;
const waves=[3,5,6,9,10,15,18,20,24,25,27,30,35,40,45,50,55,60,65,67];
for(const wave of waves){
  const h=new HostSimulation();
  const context={matchId:'timing',round:1,hostEpoch:1,battleMode:'coop' as const,players};
  h.load({...context,host:-1,nonce:'run',checkpoint:null});
  const s=h.sim;s.wave=wave-1;
  s.beginWave(CAMPAIGN.findLast(stop=>stop.first<=wave)!.arena);
  for(const m of s.members.values())m.shield=100;
  const seen=new Set<string>(),started=new Set<string>();
  for(let i=1;i<=1500;i++){
    const then=performance.now();
    h.step(i*1000/NET.tickRate);
    peak.enemies=Math.max(peak.enemies,s.enemies.length+s.portals.length);
    peak.hazards=Math.max(peak.hazards,s.hazards.length);
    peak.bullets=Math.max(peak.bullets,s.bullets.length);
    peak.pickups=Math.max(peak.pickups,s.pickups.length);
    const op=s.expedition?.operation,a=op?.attack??op?.melee??op?.ranged??op?.production?.cycle;
    if(op&&a&&op.tick===a.start){attacks++;seen.add(String(a.source)+'/'+a.start);}
    if(!op)for(const e of s.enemies){
      if(ENEMY_META[e.kind].tier==='regular'||e.state!=='windup')continue;
      const key=e.id+'/'+e.attack;
      if(!started.has(key)){started.add(key);seen.add(key);attacks++;}
    }
    if(i%3===0){
      const bytes=pack(h.snapshot());
      sizes.push(bytes.length);
      const t=performance.now(),packet=unpack(bytes);
      assert.ok(validSnapshot(packet,context),'snapshot '+wave+' / '+i);
      frames.push(performance.now()-t);
      peak.events=Math.max(peak.events,packet.events.length);
      const state=packet.state.expedition?.operation;
      if(!state)for(const e of packet.state.enemies)if(e.state==='windup')seen.delete(e.id+'/'+e.attack);
      const cue=state?.attack??state?.melee??state?.ranged??state?.production?.cycle;
      if(state&&cue&&state.tick<('fire' in cue?cue.fire:cue.start+60))seen.delete(String(cue.source)+'/'+cue.start);
    }
    if(i%15===0){
      const bytes=pack(h.checkpoint());saves.push(bytes.length);
      assert.ok(validCheckpoint(unpack(bytes),context),'checkpoint '+wave+' / '+i);
    }
    times.push(performance.now()-then);
  }
  missing+=seen.size;
}
function stats(data:number[]){
  data.sort((a,b)=>a-b);
  const p=(f:number)=>Number(data[Math.floor(data.length*f)].toFixed(3));
  return {n:data.length,median:p(.5),p95:p(.95),p99:p(.99),max:Number(data.at(-1)!.toFixed(3))};
}
console.log(JSON.stringify({version:NET.version,peak,attacks,missing,stepMs:stats(times),readMs:stats(frames),snapshot:stats(sizes),checkpoint:stats(saves)}));
assert.ok(peak.enemies<=12&&peak.hazards<=36&&peak.bullets<=160&&peak.pickups<=16&&peak.events<=NET.maxEvents);
assert.equal(missing,0);
