import type {IncomingMessage,ServerResponse} from 'node:http';
import {accountSession,type accountConfig} from '../account/http';
import {object,RateLimit,readJsonBody,RequestError} from '../security';
import {analyticsStore,dayAt,type AnalyticsStore,type Hit} from './store';
import {dashboard} from './page';

type Accounts=ReturnType<typeof accountConfig>;
type Config={owner:string;store:AnalyticsStore};
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(v);
const label=(v:unknown):v is string=>typeof v==='string'&&/^[a-z0-9_.-]{0,48}$/.test(v);
const tags=(v:Record<string,unknown>)=>
  label(v.source)&&!!v.source&&label(v.campaign)&&label(v.content);
const date=(v:unknown):v is string=>typeof v==='string'&&/^20\d\d-\d\d-\d\d$/.test(v)
  &&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().startsWith(v)&&v<=dayAt(Date.now());

export function analyticsConfig(env:NodeJS.ProcessEnv,accounts:Accounts):Config|undefined{
  const owner=env.ANALYTICS_OWNER_ID;
  if(!owner)return;
  if(!accounts||!uuid(owner)||!env.ACCOUNT_DATABASE_URL)throw Error('Analytics requires accounts and one owner UUID.');
  return {owner,store:analyticsStore(env.ACCOUNT_DATABASE_URL)};
}

export function analyticsRoutes(config:Config|undefined,accounts:Accounts){
  const hits=new RateLimit(90,60000),total=new RateLimit(1800,60000,1);
  const reads=new RateLimit(40,60000),globalReads=new RateLimit(200,60000,1);
  let pending=0;
  return async(req:IncomingMessage,res:ServerResponse,path:string,ip:string)=>{
    const send=(status:number,body:unknown={})=>{
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify(body));
    };
    res.setHeader('Cache-Control','private, no-store');
    res.removeHeader('Access-Control-Allow-Origin');
    if(!config||!accounts||req.headers.host!==new URL(accounts.origin).host)return send(404);
    const event=path==='/api/analytics/event',page=path==='/analytics';
    const {origin}=accounts;
    if((req.headers.origin&&req.headers.origin!==origin)||
      (!page&&(req.headers['x-67-analytics']!=='1'||(req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')))||
      (req.method==='POST'&&req.headers.origin!==origin))return send(403);
    const allowed=event?hits.take(ip)&&total.take('all'):reads.take(ip)&&globalReads.take('all');
    if(!allowed)return send(429);
    const store=config.store;
    try{
      if(event){
        if(req.method!=='POST')return send(405);
        const v=await readJsonBody(req,512);
        if(!object(v)||!tags(v)||!uuid(v.visitor)||
          !['stop','visit','hangar','play','wave','boss','victory','invite'].includes(v.action)||
          (['stop','play','wave','boss','victory'].includes(v.action)?!uuid(v.battle):v.battle!==undefined)||
          Object.keys(v).some(k=>!['visitor','source','campaign','content','battle','action'].includes(k)))return send(400);
        if(pending>=24)return send(503);
        pending++;
        try{
          // The first visit can arrive before the game has restored its profile.
          const session=accountSession(req);
          if(session&&await accounts.store.hasSession(session,config.owner)){
            res.setHeader('X-67-Analytics-Excluded','1');
            return send(204);
          }
          await store.record(v as Hit);
        }finally{pending--;}
        return send(204);
      }
      const session=accountSession(req);
      const account=session&&await accounts.store.find(session);
      if(!account||account.id!==config.owner){
        if(page){
          res.writeHead(403,{'Content-Type':'text/html; charset=utf-8'});
          return res.end('<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Доступ закрыт</title><link rel="stylesheet" href="/insights.css"><main><h1>Доступ закрыт</h1>Войди в профиль владельца в <a href="/">ангаре</a> и открой панель снова.</main></html>');
        }
        return send(403);
      }
      if(page&&req.method==='GET'){
        res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
        return res.end(dashboard);
      }
      if(path==='/api/analytics/live'&&req.method==='GET')return send(200,await store.live());
      if(path==='/api/analytics/report'&&req.method==='GET'){
        const q=new URL(req.url!,origin).searchParams,from=q.get('from'),to=q.get('to'),source=q.get('source')??'';
        if(!date(from)||!date(to)||from>to||Date.parse(to)-Date.parse(from)>=90*86400000||!label(source))return send(400);
        return send(200,await store.report(from,to,source));
      }
      if(path==='/api/analytics/cost'&&req.method==='POST'){
        const v=await readJsonBody(req,512);
        if(!object(v)||!tags(v)||!date(v.day)||!Number.isSafeInteger(v.kopecks)||v.kopecks<0||v.kopecks>1e10)return send(400);
        await store.cost({source:v.source,campaign:v.campaign,content:v.content,day:v.day,kopecks:v.kopecks});
        return send(204);
      }
      return send(404);
    }catch(error){
      if(error instanceof RequestError){res.setHeader('Connection','close');return send(error.status);}
      return send(503);
    }
  };
}
