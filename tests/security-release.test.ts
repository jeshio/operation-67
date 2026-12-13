import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {browserKey,previousBrowser} from '../scripts/security/pr-browser.mjs';

const base='1'.repeat(40),head='2'.repeat(40),tree='3'.repeat(40),merge='4'.repeat(40);
const key='a'.repeat(64),repo='test/app',now=Date.now();
function fixture(){
  const run={id:123,run_attempt:1,event:'pull_request',status:'completed',conclusion:'success',head_sha:head,
    created_at:new Date(now-3000).toISOString(),path:'.github/workflows/ci.yml',head_repository:{full_name:repo},repository:{full_name:repo}};
  const artifact={expired:false,name:'security-reports-'+merge+'-'+key};
  const commit={sha:merge,tree:{sha:tree},parents:[{sha:base},{sha:head}]};
  const step={name:'Browser security regression',conclusion:'success'};
  const call=async(path:string)=>{
    if(path.endsWith('/artifacts'))return {artifacts:[artifact]};
    if(path.endsWith('/git/commits/'+merge))return commit;
    if(path.endsWith('/jobs'))return {jobs:[{name:'verify',conclusion:'success',steps:[step]}]};
    if(path.includes('/ci.yml/runs?event=pull_request&head_sha='+head))return {workflow_runs:[run]};
    throw Error('Unexpected request');
  };
  return {run,artifact,commit,step,check:()=>previousBrowser({repo,parents:[base,head],tree,key,now},call)};
}

test('reuse only successful browser results from an identical recent PR merge',async()=>{
  assert.equal(await fixture().check(),123);
  for(const change of [
    f=>f.run.event='push',f=>f.run.conclusion='failure',f=>f.run.run_attempt++,
    f=>f.run.path='other.yml',f=>f.run.head_repository.full_name='fork/app',f=>f.run.head_sha=base,
    f=>f.run.created_at='2020-01-01',f=>f.artifact.expired=true,f=>f.artifact.name+='0',
    f=>f.commit.tree.sha=head,f=>f.commit.parents.reverse(),f=>f.step.conclusion='skipped',
  ] as ((f:ReturnType<typeof fixture>)=>unknown)[]){
    const f=fixture();change(f);assert.equal(await f.check(),undefined,String(change));
  }
  assert.equal(await previousBrowser({repo,parents:[base],tree,key,now}),undefined);
});

test('browser fingerprint ignores only embedded release identity',t=>{
  mkdirSync('test-artifacts',{recursive:true});
  const dir=mkdtempSync(resolve('test-artifacts/browser-key-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  for(const name of ['dist','dist-server'])mkdirSync(resolve(dir,name));
  const build=(commit:string,client='game',server='server',protocol=39)=>{
    const release=JSON.stringify({format:1,commit,dirty:false,protocol});
    for(const name of ['dist','dist-server'])writeFileSync(resolve(dir,name,'release.json'),release);
    writeFileSync(resolve(dir,'dist/index.html'),client);
    writeFileSync(resolve(dir,'dist-server/index.js'),server+'="'+commit+'"');
    return browserKey(dir,commit);
  };
  const expected=build(base);
  assert.match(expected,/^[0-9a-f]{64}$/);
  assert.equal(build(merge),expected);
  assert.notEqual(build(merge,'other'),expected);
  assert.notEqual(build(merge,'game','other'),expected);
  assert.notEqual(build(merge,'game','server',40),expected);
  assert.throws(()=>browserKey(dir,base));
});

test('a failed parallel CI command cannot be masked by a successful sibling',t=>{
  mkdirSync('test-artifacts',{recursive:true});
  const dir=mkdtempSync(resolve('test-artifacts/ci-checks-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  for(const fail of ['pnpm verify','docker run','docker pull','node scripts/security/install-tools.mjs',
    'pnpm security:tools','pnpm package:vps','node scripts/security/test-archive.mjs']){
    for(const cmd of ['pnpm','docker','node']){
      const body=cmd==='node'?'if [ "$1" = -p ]; then echo test; exit 0; fi\n':'';
      writeFileSync(resolve(dir,cmd),'#!/bin/sh\n'+body+'if [ "'+cmd+' $1" = "'+fail+'" ]; then exit 1; fi\nexit 0\n',{mode:0o755});
    }
    const phase=fail.includes('security:tools')||fail.includes('package:vps')||fail.includes('test-archive')?'security':'verify';
    const result=spawnSync('bash',['scripts/security/ci-checks.sh',phase],{encoding:'utf8',env:{PATH:dir+':/usr/bin:/bin',GITHUB_EVENT_NAME:'pull_request'}});
    assert.equal(result.status,1,fail);
    assert.match(result.stderr,/Failed task/);
  }
});

test('operator checks for release source, archive and approval boundaries',()=>{
  const result=spawnSync('python3',['-I','scripts/release/test-run.py'],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
});
