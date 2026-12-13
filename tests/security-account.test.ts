import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {randomUUID} from 'node:crypto';
import {accountRoutes,accountConfig} from '../server/account/http';
import {OAuth,digest} from '../server/account/oauth';
import {localSave,readSave,validCallsign} from '../src/account';
import {GameProfile} from '../src/profile';
import {GameStorage} from '../src/storage';

const origin='https://game.example.test';
const clients={yandex:{id:'app',secret:'test-only'},vk:{id:'1234'}};

test('save format keeps career, records, presets and Eclipse but excludes credentials, settings and monetization',()=>{
  const values=new Map<string,string>();
  const backend={getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v)};
  const guest=new GameProfile(backend);guest.rename('Рома');guest.select(3);
  const online=new GameStorage(backend,'roma-online-v1');
  online.submit({score:1500,wave:13,time:42,battleId:'test:1',team:['Друг']});
  online.unlockEclipse(true);online.saveRace(2,{ms:340,splits:[15,96,215,340]});
  online.savePreset({role:'assault',mods:[0,1,1],modules:[],talents:[]});
  const save=localSave(backend);
  const normalized=readSave({...save,session:'private',purchases:['item'],online:{...save.online,muted:true}});
  assert.deepEqual(normalized,save);
  assert.equal(normalized!.online.eclipseUnlocked,true);
  assert.equal(normalized!.online.record.score,1500);
  assert.equal(normalized!.skin,3);
  assert.ok(!JSON.stringify(normalized).includes('Друг'));
  assert.equal(readSave({...save,role:'other'}),undefined);
  assert.equal(readSave({...save,career:{...save.career,xp:-1}}),undefined);
  assert.equal(readSave({...save,online:{...save.online,raceBest:{999:true}}}),undefined);
  assert.equal(readSave({...save,version:0}),undefined);
  for(const name of ['Рома','Заря_67','Jeshio-1'])assert.ok(validCallsign(name));
  for(const name of ['X',' Рома','Игрок#1234','<img>','a'.repeat(17)])assert.ok(!validCallsign(name));
});

test('Yandex binds a single-use PKCE code to browser, provider, client and callback',async()=>{
  let calls=0,expected='';
  const oauth=new OAuth(origin,clients,async(url,init)=>{
    calls++;
    assert.equal(init.redirect,'error');
    if(calls===1){
      assert.equal(url,'https://oauth.yandex.ru/token');
      assert.equal(digest(init.body.get('code_verifier')),expected);
      return Response.json({access_token:'temporary'});
    }
    assert.equal(url,'https://login.yandex.ru/info?format=json');
    return Response.json({id:'713',client_id:'app'});
  });
  const auth=new URL(oauth.start('yandex','browser'));
  assert.equal(auth.searchParams.get('redirect_uri'),origin+'/api/account/callback/yandex');
  assert.equal(auth.searchParams.get('code_challenge_method'),'S256');
  expected=auth.searchParams.get('code_challenge');
  const params=new URLSearchParams({state:auth.searchParams.get('state'),code:'test'});
  await assert.rejects(oauth.finish('vk','browser',params),/LOGIN/);
  await assert.rejects(oauth.finish('yandex','other',params),/LOGIN/);
  assert.equal(calls,0);
  assert.equal(await oauth.finish('yandex','browser',params),'713');
  await assert.rejects(oauth.finish('yandex','browser',params),/LOGIN/);
  assert.equal(calls,2);
});
test('failed or mismatched exchanges never create an identity',async()=>{
  const oauth=new OAuth(origin,clients,async()=>Response.json({id:'1',client_id:'different',access_token:'temporary',user_id:2,state:'wrong'}));
  for(const provider of ['vk','yandex']){
    const state=new URL(oauth.start(provider,'test')).searchParams.get('state');
    const params=new URLSearchParams({state,code:'test',device_id:'device'});
    await assert.rejects(oauth.finish(provider,'test',params),/LOGIN/);
  }
});
test('account API is optional, requires same-origin writes, rotates secure cookies and rejects replay',async t=>{
  assert.equal(accountConfig({}),undefined);
  const sessions=new Set<string>();
  const store={
    async login(provider,subject,session){assert.equal(provider,'vk');assert.equal(subject,'101');sessions.add(session);},
    async find(session){return sessions.has(session)?{name:'Test'}:null;},
    async logout(session){sessions.delete(session);},
    async write(){throw Error('private database details');},
  };
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    assert.equal(url,'https://id.vk.ru/oauth2/auth');
    assert.equal(init.body.get('device_id'),'test-device');
    assert.ok(init.body.get('code_verifier'));
    return Response.json({access_token:'temporary',state:init.body.get('state'),user_id:101});
  });
  let handle=accountRoutes(undefined,[]);
  const call=async(path='',body?,cookie='',headers={})=>{
    const url='/api/account'+path;
    const req=Object.assign(Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]),{url,
      method:body?'POST':'GET',headers:{host:'game.example.test','x-67-account':'1',origin,cookie,'content-type':'application/json',...headers}});
    const res={status:0,body:null,headers:{},setHeader(k,v){this.headers[k]=v;},removeHeader(){},
      writeHead(status,h){this.status=status;Object.assign(this.headers,h);},end(data){if(data)this.body=JSON.parse(data);}};
    await handle(req,res,new URL(url,origin).pathname,'127.0.0.1');
    return res;
  };
  assert.deepEqual((await call()).body,{providers:[],account:null});
  assert.equal((await call('/start',{provider:'vk'})).status,404);
  assert.throws(()=>accountRoutes({origin,clients,store},[]),/HTTPS/);
  handle=accountRoutes({origin,clients,store},[origin]);
  for(const headers of [{origin:undefined},{origin:'https://other.example.test'},{'x-67-account':undefined},{'sec-fetch-site':'cross-site'}]){
    assert.equal((await call('/start',{provider:'vk'},'',headers)).status,403);
  }
  assert.equal((await call('/start',{provider:'other'})).status,400);
  const start=await call('/start',{provider:'vk'});
  const browser=start.headers['Set-Cookie'].split(';')[0];
  const state=new URL(start.body.url).searchParams.get('state');
  const path='/callback/vk?state='+state+'&device_id=test-device&code=test';
  assert.equal((await call(path)).headers.Location,'/#login-error');
  const callback=await call(path,undefined,browser);
  assert.equal(callback.headers.Location,'/#account');
  const cookie=callback.headers['Set-Cookie'][1];
  assert.match(cookie,/^__Host-67-session=.*; Path=\/; Secure; HttpOnly; SameSite=Lax;/);
  assert.equal((await call(path,undefined,browser)).headers.Location,'/#login-error');
  const session=cookie.split(';')[0];
  assert.equal((await call('',undefined,session)).body.account.name,'Test');
  const payload={id:randomUUID(),name:'Tester',revision:0,save:localSave(null)};
  assert.equal((await call('/save',payload)).status,401);
  assert.equal((await call('/save',{...payload,name:'A'},session)).status,400);
  assert.equal((await call('/save',{...payload,extra:'a'.repeat(32768)},session)).status,413);
  assert.deepEqual((await call('/save',payload,session)).body,{code:'UNAVAILABLE'});
  assert.equal((await call('/logout',{},session)).status,200);
  assert.equal((await call('',undefined,session)).body.account,null);
});
