import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

test('operator CLI rejects shell-like arguments and strips secrets/identifiers from hostile input',()=>{
 const code=`import importlib.util, pathlib
spec=importlib.util.spec_from_file_location('ops',pathlib.Path('scripts/diagnose-server.py'))
ops=importlib.util.module_from_spec(spec);spec.loader.exec_module(ops)
value=ops.sanitize({'rooms':[{'ref':'secret-room','code':'secret-code','name':'private-name','token':'guest-secret','links':[{'route':'secret-token','directRttMs':float('inf')}]}],'env':{'KEY':'secret-key'},'release':{'commit':'not-a-commit','dirty':False}})
import json
text=json.dumps(value)
assert all(s not in text for s in ['secret-room','secret-code','private-name','guest-secret','secret-token','secret-key','env'])
assert value['rooms'][0]['ref']=='unknown'
assert value['rooms'][0]['links'][0]['directRttMs'] is None
assert len(ops.sanitize({'history':[{}]*1000})['history'])==64
event=ops.sanitize({'event':'recovery','cause':'secret-data','reason':'host-stalled','player':{'queuePeakBytes':15000,'identity':'secret'}})
assert event=={'event':'recovery','cause':'unknown','reason':'host-stalled','player':{'queuePeakBytes':15000}}
stall=ops.sanitize({'event':'stall','receiptGapMs':1900,'loopWindowMaxMs':12,'player':{'timing':{'timerGapMs':51,'upExcessMs':1234,'downExcessMs':1,'receivedAt':555,'identity':'secret'}}})
assert stall=={'event':'stall','receiptGapMs':1900,'loopWindowMaxMs':12,'player':{'timing':{'timerGapMs':51,'upExcessMs':1234,'downExcessMs':1}}}
assert ops.sanitize({'event':'client-drop','cause':'socket-closed','beforeDrop':{'replyGapMs':3481,'token':'secret'}})['beforeDrop']=={'replyGapMs':3481}
assert ops.sanitize({'event':'link-check','probe':{'wsResult':'ok','httpResult':'secret','wsMs':900,'httpMs':None,'url':'secret','seq':8}})=={'event':'link-check','probe':{'wsResult':'ok','httpResult':'unknown','wsMs':900,'httpMs':None}}
ops.run=lambda *args,**kwargs: json.dumps([{'State':{'Running':False,'StartedAt':'synthetic','OOMKilled':False},'HostConfig':{},'RestartCount':0}]).encode()
ops.host_snapshot=lambda: {}
ops.diagnostic_logs=lambda _: [{'format':1}]
stopped=ops.collect('synthetic',1)
assert stopped['state']=='stopped' and stopped['recentLogs']==[{'format':1}]
`;
 const run=spawnSync('python3',['-c',code],{encoding:'utf8'});assert.equal(run.status,0,run.stderr);
 for(const args of [['--ssh','root@host;id'],['--local','--container','game;id'],['--local','--samples','999']]){
  const rejected=spawnSync('python3',['scripts/diagnose-server.py',...args],{encoding:'utf8'});assert.equal(rejected.status,2);
 }
});
