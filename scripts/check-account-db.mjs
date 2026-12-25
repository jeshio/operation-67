import {execFileSync} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import postgres from 'postgres';
import {pgAccounts} from '../server/account/store.ts';
import {localSave} from '../src/account.ts';

// Never accept a database URL from the environment. The container and its temporary data are disposable.
const secret=randomBytes(24).toString('hex');
const docker=(...args)=>execFileSync('docker',args,{encoding:'utf8',env:{...process.env,POSTGRES_PASSWORD:secret}}).trim();
const id=docker('run','--rm','--detach','--pull=never','--tmpfs','/var/lib/postgresql/data:rw',
  '--env','POSTGRES_PASSWORD','-p','127.0.0.1::5432','postgres:17-alpine');
try{
  const address=docker('port',id,'5432/tcp');
  assert.match(address,/^127\.0\.0\.1:\d+$/);
  for(let i=0;i<50;i++){
    try{docker('exec',id,'pg_isready','-h','127.0.0.1','-U','postgres');break;}
    catch{await new Promise(r=>setTimeout(r,300));}
  }
  const url=`postgres://postgres:${secret}@${address}/postgres`;
  const db=postgres(url),store=pgAccounts(url);
  try{
    await db.unsafe(readFileSync('docs/production/migrations/001-accounts.sql','utf8')).simple();
    const [a,b,c]=[randomUUID(),randomUUID(),randomUUID()];
    await Promise.all([store.login('vk','1',a),store.login('vk','1',b),store.login('yandex','1',c)]);
    const user=await store.find(a),other=await store.find(c);
    assert.equal(user.id,(await store.find(b)).id);
    assert.notEqual(user.id,other.id);
    assert.equal(user.save,null);
    assert.equal(await store.hasSession(a,user.id),true);
    assert.equal(await store.hasSession(b,user.id),true);
    assert.equal(await store.hasSession(c,user.id),false);
    const save=localSave(null);
    save.career.xp=427;save.online.eclipseUnlocked=true;
    const updated=await store.write(a,user.id,0,'Рома',save);
    assert.equal(updated.revision,1);
    assert.match(updated.suffix,/^\d{4}$/);
    assert.deepEqual((await store.find(b)).save,JSON.parse(JSON.stringify(save)));
    const sameName=await store.write(c,other.id,0,'рома',save);
    assert.notEqual(updated.suffix,sameName.suffix);
    await assert.rejects(store.write(c,user.id,1,'Рома',save),/SESSION/);
    const results=await Promise.allSettled([a,b].map(session=>store.write(session,user.id,1,'Рома',save)));
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
    assert.equal(results.find(r=>r.status==='rejected').reason.code,'CONFLICT');
    const changed=await store.write(a,user.id,2,'Игрок',save);
    assert.ok(Date.parse(changed.renameAfter)>Date.now());
    await assert.rejects(store.write(a,user.id,3,'Другой',save),/RENAME_LIMIT/);
    await store.logout(a);
    assert.equal(await store.hasSession(a,user.id),false);
    assert.equal(await store.find(a),null);
    await assert.rejects(store.write(a,user.id,3,'Игрок',save),/SESSION/);
    await db`UPDATE game_sessions SET expires_at=now() WHERE digest=${b}`;
    assert.equal(await store.find(b),null);
    assert.equal(await store.hasSession(b,user.id),false);
    await store.login('vk','1',a,c);
    assert.equal(await store.find(c),null);
    assert.equal((await store.find(a)).name,'Игрок');
    console.log('PostgreSQL OK: schema, sessions, provider isolation, revisions, names and saved progress');
  }finally{await store.close();await db.end();}
}finally{docker('stop','-t','1',id);}
