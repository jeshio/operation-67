// Continuous stability exercise for the campaign. Restores armour for
// coverage and discards the run. Never use the result as a difficulty metric.
import assert from 'node:assert/strict';
import { autopilot } from '../src/autopilot';
import { mission } from '../src/campaign';
import { FINALE } from '../src/config';
import { pack, unpack } from '../src/net/codec';
import { HostSimulation } from '../src/net/host';
import { validCheckpoint, validSnapshot } from '../src/net/validation';
import { emptyInput, type Input } from '../src/simulation';

const size=Number(process.argv[2]??1);
assert.ok([1,2,3,4].includes(size));
const roles=['assault','engineer','guardian','scout'] as const;
const players=roles.slice(0,size).map((role,i)=>({id:-1-i,role,name:role,skin:i,present:true,connected:true,foreground:true}));
const host=new HostSimulation(),s=host.sim;
host.context={matchId:'local',round:1,hostEpoch:1};
const context={...host.context,battleMode:'coop' as const,players};
for(const p of players)s.assignRole(s.addMember(p.id,p.name,p.skin),p.role);
s.start(false);
let last=0,heals=0,frames=0;
const inputs=new Map<number,Input>();
while(s.phase==='playing'&&!s.expedition!.won){
  assert.ok(s.elapsed-s.expedition!.started<600,'stuck on wave '+s.wave);
  if(s.tick%6===0||last!==s.wave){
    for(const m of s.members.values())inputs.set(m.id,s.breakTime?emptyInput():s.inPlayer(m,()=>autopilot(s)));
  }
  for(const m of s.members.values()){
    if(m.tank.hp>0&&m.tank.hp<m.tank.maxHp*.55){m.tank.hp=m.tank.maxHp;heals++;}
  }
  if(s.tick%180===0||s.wave!==last){
    const row=mission(s.wave);
    assert.equal(s.expedition!.arena,row.arena);
    assert.deepEqual(s.wavePlan.bosses,row.boss?[row.boss]:[]);
    host.tick=s.tick;
    const frame=unpack(pack(host.snapshot()));
    if(!validSnapshot(frame,context)){
      const e=s.enemies.find(e=>e.kind===row.boss);
      console.error(s.expedition!.operation,e?.state,e?.attackHit,s.elapsed,s.expedition!.started);
      throw Error('snapshot on '+s.wave+' at '+s.tick);
    }
    assert.ok(validCheckpoint(unpack(pack(host.checkpoint())),context),'checkpoint on '+s.wave+' at '+s.tick);
    frames++;
  }
  last=s.wave;
  s.updateAll(1/60,inputs);
  s.drainEvents();
}
assert.equal(last,FINALE);
assert.ok(s.expedition!.won);
console.log({size,last,heals,frames,score:s.score});
