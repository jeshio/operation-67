import {execFileSync} from 'node:child_process';
import {lstatSync,readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import ts from 'typescript';

// A decimal directly after a conditional '?' can confuse Semgrep. Use the
// parser's operator positions, never a replacement over the raw file.
export function fixTernaries(file,source){
  const lines=[],edits=[];
  if(!/\?\.\d/.test(source))return {text:source,lines};
  const tree=ts.createSourceFile(file,source,ts.ScriptTarget.Latest);
  if(tree.parseDiagnostics.length)throw Error(file+' — сначала исправьте синтаксис.');
  function visit(node){
    if(ts.isConditionalExpression(node)){
      const q=node.questionToken.getStart(tree);
      if(source.startsWith('?.',q)&&/\d/.test(source[q+2])){
        lines.push(tree.getLineAndCharacterOfPosition(q).line+1);
        for(const at of [q,node.colonToken.getStart(tree)]){
          const before=/\s/.test(source[at-1])?'':' ';
          const after=/\s/.test(source[at+1])?'':' ';
          const zero=/^\.\d/.test(source.slice(at+1,at+3))?'0':'';
          edits.push({at,value:before+source[at]+after+zero});
        }
      }
    }
    ts.forEachChild(node,visit);
  }
  visit(tree);
  let text=source;
  for(const {at,value} of edits.sort((a,b)=>b.at-a.at))text=text.slice(0,at)+value+text.slice(at+1);
  return {text,lines};
}

function git(...args){
  return execFileSync('git',['--literal-pathspecs',...args],{encoding:'utf8'});
}

function run(mode){
  if(mode==='--verify')mode=process.env.CI?'--check':'--write';
  if(!['--check','--write','--staged'].includes(mode))throw Error('Expected --check, --write or --staged.');
  const roots=['src','server','scripts/security'];
  const staged=mode==='--staged';
  const paths=staged
    ?git('diff','--cached','--name-only','--diff-filter=ACMR','-z','--',...roots)
    :git('ls-files','--cached','--others','--exclude-standard','-z','--',...roots);
  const changes=[];
  for(const file of new Set(paths.split('\0'))){
    if(!/\.[cm]?[jt]sx?$/.test(file)||/(^|\/)\.env(\.|$)/.test(file))continue;
    const stat=lstatSync(file,{throwIfNoEntry:false});
    if(!stat)continue;
    if(!stat.isFile()||realpathSync(file)!==resolve(file))throw Error('Expected regular file: '+file);
    const source=readFileSync(file,'utf8');
    const {text,lines}=fixTernaries(file,source);
    if(lines.length){
      if(stat.nlink!==1||source.includes('\uFFFD'))throw Error('Небезопасно менять файл: '+file);
      changes.push({file,source,text,lines});
    }
  }
  if(!changes.length)return;
  const files=changes.map(c=>c.file);
  for(const {file,lines} of changes)console.log(file+':'+lines.join(', '));
  if(mode==='--check')throw Error('Дробь сразу после знака вопроса. Запустите pnpm fix:ternaries.');
  // Never stage work from a partially prepared file.
  if(staged&&git('diff','--name-only','-z','--',...files))throw Error('Есть изменения вне индекса.');
  for(const {file,source,text} of changes){
    if(readFileSync(file,'utf8')!==source)throw Error('Файл изменился во время проверки: '+file);
    writeFileSync(file,text);
  }
  if(staged)git('add','-u','--',...files);
  console.log('Исправлено условий: '+changes.reduce((n,c)=>n+c.lines.length,0));
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  try{run(process.argv[2]);}catch(error){console.error(error.message);process.exitCode=1;}
}
