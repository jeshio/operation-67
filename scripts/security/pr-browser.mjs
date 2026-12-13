// Read metadata only. Never download or execute PR artifacts on the main runner.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { verifyBuild } from './artifact.mjs';
import { github, repository } from './github.mjs';

const sha = /^[a-f0-9]{40}$/;
const git = (...args) => execFileSync('git', args, {encoding:'utf8'}).trim();

export function browserKey(root, commit) {
  const release = verifyBuild(root);
  if (release.dirty || release.commit !== commit) throw Error('Browser build identity mismatch');
  const hash = createHash('sha256');
  const file = (name, data) => hash.update(JSON.stringify([name, createHash('sha256').update(data).digest('hex')]));
  // Only release metadata changes between the PR merge commit and the actual merge.
  file('release', JSON.stringify({...release,commit:null}));
  for (const dir of ['dist','dist-server']) {
    const base = resolve(root,dir);
    for (const entry of readdirSync(base,{recursive:true,withFileTypes:true}).filter(e=>e.isFile())
      .map(e=>resolve(e.parentPath,e.name).slice(base.length+1)).sort()) {
      if (entry === 'release.json') continue;
      let data = readFileSync(resolve(base,entry));
      if (dir==='dist-server' && entry==='index.js') {
        const parts = data.toString().split(JSON.stringify(commit));
        if (parts.length !== 2) return null; // unknown bundle layout, run the browser
        data = parts.join('"RELEASE_SHA"');
      }
      file(dir+'/'+entry,data);
    }
  }
  return hash.digest('hex');
}

export async function previousBrowser({repo,parents,tree,key,now=Date.now()},call=github) {
  if (parents.length!==2 || !parents.every(s=>sha.test(s)) || !sha.test(tree) || !/^[a-f0-9]{64}$/.test(key)) return;
  const [base,head] = parents;
  const api = '/repos/'+repo;
  const {workflow_runs:runs} = await call(api+'/actions/workflows/ci.yml/runs?event=pull_request&head_sha='+head+'&per_page=10');
  // Never look past a newer failed, cancelled or pending run on the same head.
  const run = runs[0];
  if (!run || run.event!=='pull_request' || run.path!=='.github/workflows/ci.yml' ||
    run.head_repository?.full_name!==repo || run.repository?.full_name!==repo ||
    run.head_sha!==head || run.status!=='completed' || run.conclusion!=='success' ||
    !Number.isSafeInteger(run.id) || run.run_attempt!==1) return;
  const age = now-Date.parse(run.created_at);
  if (!(age>=0 && age<6*3600_000)) return;
  const path = api+'/actions/runs/'+run.id;
  const {artifacts} = await call(path+'/artifacts');
  const proof = artifacts.find(a=>a.expired===false && a.name.endsWith('-'+key));
  const synthetic = /^security-reports-([a-f0-9]{40})-[a-f0-9]{64}$/.exec(proof?.name)?.[1];
  if (!synthetic) return;
  const merge = await call(api+'/git/commits/'+synthetic);
  if (merge.sha!==synthetic || merge.tree.sha!==tree || merge.parents.length!==2 ||
      merge.parents[0].sha!==base || merge.parents[1].sha!==head) return;
  const {jobs} = await call(path+'/jobs');
  const checked = jobs.find(j=>j.name==='verify' && j.conclusion==='success');
  if (checked?.steps.some(s=>s.name==='Browser security regression' && s.conclusion==='success')) return run.id;
}

async function main() {
  const {GITHUB_OUTPUT:out,GITHUB_EVENT_NAME:event,GITHUB_REF:ref,GITHUB_SHA:commit} = process.env;
  if (!sha.test(commit) || git('rev-parse','HEAD')!==commit) throw Error('Unexpected checkout');
  const key = browserKey('.',commit);
  let reused;
  if (event==='push' && ref==='refs/heads/main' && key) {
    try {
      reused = await previousBrowser({repo:repository(),key,tree:git('rev-parse','HEAD^{tree}'),
        parents:git('show','-s','--format=%P','HEAD').split(' ')});
    } catch {
      console.warn('::warning::PR evidence unavailable. Running full browser regression.');
    }
  }
  console.log(reused ? 'Matched PR browser run '+reused : 'Full browser regression required');
  appendFileSync(out,'reuse='+(reused??'')+'\nsuffix='+(event==='pull_request'&&key?'-'+key:'')+'\n');
}
if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) await main();
