import type {IncomingMessage,ServerResponse} from 'node:http';
import {providers,readSave,validCallsign,type Provider} from '../../src/account';
import {object,RateLimit,readJsonBody,RequestError} from '../security';
import {pgAccounts,sessionSeconds,type AccountStore} from './store';
import {callback,digest,OAuth,randomKey,type Clients} from './oauth';

type Config={origin:string;clients:Clients;store:AccountStore};
export function accountConfig(env:NodeJS.ProcessEnv):Config|undefined{
  const origin=env.ACCOUNT_ORIGIN,url=env.ACCOUNT_DATABASE_URL;
  if(!origin||!url)return;
  const clients:Clients={};
  if(env.YANDEX_CLIENT_ID&&env.YANDEX_CLIENT_SECRET)clients.yandex={id:env.YANDEX_CLIENT_ID,secret:env.YANDEX_CLIENT_SECRET};
  if(env.VK_CLIENT_ID)clients.vk={id:env.VK_CLIENT_ID};
  if(!Object.keys(clients).length)return;
  if(!/^postgres(ql)?:\/\//.test(url))throw Error('Invalid account database configuration.');
  return {origin,clients,store:pgAccounts(url)};
}

const flowCookie='__Host-67-flow',sessionCookie='__Host-67-session';
const cookie=(key:string,value:string,age:number)=>
  `${key}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${age}`;
function keyOf(req:IncomingMessage,name:string){
  const values=(req.headers.cookie??'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(name+'='));
  const value=values[0]?.slice(name.length+1);
  if(values.length===1&&/^[\w-]{43}$/.test(value))return digest(value);
}
export const accountSession=(req:IncomingMessage)=>keyOf(req,sessionCookie);
const isProvider=(value:unknown):value is Provider=>typeof value==='string'&&Object.hasOwn(providers,value);

export function accountRoutes(config:Config|undefined,origins:string[],analyticsOwner?:string){
  if(config&&(!config.origin.startsWith('https://')||!origins.includes(config.origin)))throw Error('ACCOUNT_ORIGIN requires an allowed HTTPS origin.');
  const flows=config&&new OAuth(config.origin,config.clients);
  const hits=new RateLimit(120,60000),starts=new RateLimit(10,60000),total=new RateLimit(1200,60000,1);
  return async(req:IncomingMessage,res:ServerResponse,path:string,ip:string)=>{
    const send=(status:number,body:unknown)=>{
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify(body));
    };
    res.setHeader('Cache-Control','no-store');
    res.removeHeader('Access-Control-Allow-Origin');
    if(!config||!flows||req.headers.host!==new URL(config.origin).host){
      if(req.method==='GET'&&path==='/api/account')return send(200,{providers:[],account:null});
      return send(404,{code:'NOT_FOUND'});
    }
    const {store,clients,origin}=config;
    if(!hits.take(ip)||!total.take('all'))return send(429,{code:'RATE_LIMIT'});
    const sid=accountSession(req);
    const provider=(Object.keys(clients) as Provider[]).find(p=>path===callback(p));
    if(provider&&req.method==='GET'){
      const headers=[cookie(flowCookie,'',0)];
      let location='/#login-error';
      try{
        const subject=await flows.finish(provider,keyOf(req,flowCookie)??'',new URL(req.url!,origin).searchParams);
        const session=randomKey();
        await store.login(provider,subject,digest(session),sid);
        headers.push(cookie(sessionCookie,session,sessionSeconds));
        location='/#account';
      }catch{/* Never echo provider errors, codes or database details. */}
      res.writeHead(303,{'Set-Cookie':headers,Location:location});
      return res.end();
    }
    if(req.headers['x-67-account']!=='1'||(req.headers.origin&&req.headers.origin!==origin)||
       (req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin'))return send(403,{code:'FORBIDDEN'});
    try{
      if(req.method==='GET'&&path==='/api/account'){
        const account=sid?await store.find(sid):null;
        if(sid&&!account)res.setHeader('Set-Cookie',cookie(sessionCookie,'',0));
        const canViewAnalytics=!!analyticsOwner&&account?.id===analyticsOwner;
        return send(200,{providers:Object.keys(clients),account,...(canViewAnalytics&&{canViewAnalytics:true})});
      }
      if(req.method!=='POST'||req.headers.origin!==origin)return send(403,{code:'FORBIDDEN'});
      const body=await readJsonBody(req,path==='/api/account/save'?32768:512);
      if(!object(body))throw new RequestError(400,'INVALID');
      if(path==='/api/account/start'){
        if(!starts.take(ip))throw new RequestError(429,'RATE_LIMIT');
        if(!isProvider(body.provider))throw new RequestError(400,'INVALID');
        const browser=randomKey(),url=flows.start(body.provider,digest(browser));
        res.setHeader('Set-Cookie',cookie(flowCookie,browser,600));
        return send(200,{url});
      }
      if(path==='/api/account/logout'){
        if(sid)await store.logout(sid);
        res.setHeader('Set-Cookie',[cookie(sessionCookie,'',0),cookie(flowCookie,'',0)]);
        return send(200,{ok:true});
      }
      if(path==='/api/account/save'){
        if(!sid)throw new RequestError(401,'SESSION');
        if(typeof body.name!=='string'||!validCallsign(body.name)||typeof body.id!=='string'||
            !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(body.id)||
            !Number.isSafeInteger(body.revision)||body.revision<0||body.revision>=2147483647)throw new RequestError(400,'INVALID');
        const save=readSave(body.save);
        if(!save)throw new RequestError(400,'INVALID');
        const account=await store.write(sid,body.id,body.revision,body.name,save);
        return send(200,{account});
      }
      return send(404,{code:'NOT_FOUND'});
    }catch(error){
      if(error instanceof RequestError){
        if([408,413,415].includes(error.status))res.setHeader('Connection','close');
        return send(error.status,{code:error.code});
      }
      return send(503,{code:'UNAVAILABLE'});
    }
  };
}
