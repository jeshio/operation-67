import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fixTernaries} from '../scripts/fix-ternaries.mjs';

test('fixes the reported decimal syntax and nested conditions exactly once',()=>{
  const input="const x=kind==='railTitan'?.439:.334;\r\nconst y=local?.23*scale:other?.4:1;\r\n";
  const expected="const x=kind==='railTitan' ? 0.439 : 0.334;\r\nconst y=local ? 0.23*scale : other ? 0.4 : 1;\r\n";
  assert.deepEqual(fixTernaries('x.ts',input),{text:expected,lines:[1,2,2]});
  assert.deepEqual(fixTernaries('x.ts',expected),{text:expected,lines:[]});
});

test('leaves optional chaining, nullish defaults, comments, strings and regexes alone',()=>{
  const source=[
    'const x=obj?.items?.[0]?.value??.23;',
    'const y=fn?.(.3); // local?.23:.4',
    'const s="a?.1:.2", re=/a?.12:3/;',
    'const t=`a?.1:.2 ${obj?.x}`;',
  ].join('\n');
  assert.equal(fixTernaries('x.mjs',source).text,source);
  assert.throws(()=>fixTernaries('x.ts','const broken=local?.23:;'),/синтаксис/);
});

test('local verify writes only the worktree, CI checks and release updates only fully staged files',t=>{
  mkdirSync('test-artifacts',{recursive:true});
  const cwd=mkdtempSync(resolve('test-artifacts/ternaries-'));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  const git=(...args:string[])=>execFileSync('git',args,{cwd,encoding:'utf8'});
  const run=(mode:string,ci='')=>spawnSync(process.execPath,[resolve('scripts/fix-ternaries.mjs'),mode],
    {cwd,encoding:'utf8',env:{...process.env,CI:ci}});
  git('init','-q','--template=');
  mkdirSync(resolve(cwd,'src'));
  const path='src/a [1].ts',file=resolve(cwd,path),other=resolve(cwd,'src/other.ts');
  const raw='const y=x?.23:.4;\n',fixed='const y=x ? 0.23 : 0.4;\n';
  writeFileSync(file,raw);
  assert.equal(run('--verify','true').status,1);
  assert.equal(readFileSync(file,'utf8'),raw);
  assert.equal(run('--verify').status,0);
  assert.equal(readFileSync(file,'utf8'),fixed);
  assert.equal(git('diff','--cached','--name-only'),'');
  writeFileSync(file,raw);
  git('add','--','src');
  writeFileSync(other,raw);
  writeFileSync(file,raw+'// not staged\n');
  assert.equal(run('--staged').status,1);
  assert.equal(readFileSync(file,'utf8'),raw+'// not staged\n');
  assert.equal(git('show',':'+path),raw);
  writeFileSync(file,raw);
  const staged=run('--staged');
  assert.equal(staged.status,0,staged.stderr);
  assert.equal(git('show',':'+path),fixed);
  assert.equal(git('diff','--name-only'),'');
  assert.equal(readFileSync(other,'utf8'),raw);
  assert.equal(git('diff','--cached','--name-only').trim(),path);
});
