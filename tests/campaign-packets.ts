import assert from 'node:assert/strict';
import type { CoopSimulation } from '../src/coop';
import { HostSimulation } from '../src/net/host';
import { validCheckpoint, validSnapshot } from '../src/net/validation';
import { pack, unpack } from '../src/net/codec';

export function packets(s:CoopSimulation){
  const h=new HostSimulation();
  h.context={matchId:'district',round:1,hostEpoch:1};h.sim=s;h.tick=s.tick;
  const context={...h.context,battleMode:'coop' as const,
    players:[...s.members.values()].filter(m=>m.present).map(m=>({id:m.id,name:m.name,skin:m.skin,role:m.tank.role,
      connected:true,present:true,foreground:true}))};
  const snap=unpack(pack(h.snapshot())),cp=unpack(pack(h.checkpoint()));
  assert.ok(validSnapshot(snap,context),'snapshot '+s.wave+' / '+s.expedition?.operation?.tick);
  assert.ok(validCheckpoint(cp,context),'checkpoint '+s.wave+' / '+s.expedition?.operation?.tick);
  assert.deepEqual(cp.simulation.core.expedition?.operation,snap.state.expedition?.operation);
  return {context,snap,cp};
}
export function transfer(s:CoopSimulation){
  const {context,cp}=packets(s);
  const h=new HostSimulation();
  h.load({...context,hostEpoch:2,nonce:'move',host:context.players[0].id,checkpoint:cp});
  return h.sim;
}
