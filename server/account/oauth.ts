import {createHash,randomBytes} from 'node:crypto';
import type {Provider} from '../../src/account';
import {object,RequestError} from '../security';

export type Clients=Partial<Record<Provider,{id:string;secret?:string}>>;
export const randomKey=()=>randomBytes(32).toString('base64url');
export const digest=(key:string)=>createHash('sha256').update(key).digest('base64url');
export const callback=(provider:Provider)=>'/api/account/callback/'+provider;
interface Flow {
  provider:Provider;
  verifier:string;
  browser:string;
  expires:number;
}
const denied=()=>new RequestError(400,'LOGIN');
export class OAuth {
  private pending=new Map<string,Flow>();
  constructor(private origin:string,private clients:Clients,private request=fetch){}
  start(provider:Provider,browser:string){
    const client=this.clients[provider];
    if(!client)throw denied();
    const now=Date.now();
    for(const [key,f] of this.pending)if(f.expires<=now||f.browser===browser)this.pending.delete(key);
    if(this.pending.size>=2048)throw new RequestError(429,'RATE_LIMIT');
    const state=randomKey(),verifier=randomKey();
    this.pending.set(state,{provider,verifier,browser,expires:now+600000});
    const url=new URL(provider==='yandex'?'https://oauth.yandex.ru/authorize':'https://id.vk.ru/authorize');
    url.search=new URLSearchParams({client_id:client.id,redirect_uri:this.origin+callback(provider),
      response_type:'code',state,code_challenge:digest(verifier),code_challenge_method:'S256',
      ...(provider==='yandex'?{scope:'login:info'}:{})}).toString();
    return url.href;
  }
  async finish(provider:Provider,browser:string,params:URLSearchParams){
    const state=params.get('state')??'',flow=this.pending.get(state),client=this.clients[provider];
    if(!flow||!client||flow.browser!==browser||flow.provider!==provider)throw denied();
    this.pending.delete(state);
    const code=params.get('code');
    if(flow.expires<=Date.now()||params.has('error')||!code||code.length>2048||
      params.getAll('code').length!==1||params.getAll('state').length!==1)throw denied();
    const signal=AbortSignal.timeout(6000);
    const body=new URLSearchParams({grant_type:'authorization_code',code,code_verifier:flow.verifier,client_id:client.id});
    const yandex=provider==='yandex';
    if(yandex){
      if(!client.secret)throw denied();
      body.set('client_secret',client.secret);
    }else{
      const device=params.get('device_id');
      if(!device||device.length>1024||params.getAll('device_id').length!==1)throw denied();
      body.set('redirect_uri',this.origin+callback(provider));
      body.set('device_id',device);
      body.set('state',state);
    }
    const token=await this.request(yandex?'https://oauth.yandex.ru/token':'https://id.vk.ru/oauth2/auth',
      {method:'POST',body,signal,redirect:'error'});
    if(!token.ok)throw denied();
    const data:unknown=await token.json();
    if(!object(data)||data.error||typeof data.access_token!=='string'||!data.access_token)throw denied();
    if(!yandex){
      if(data.state!==state||!/^\d{1,24}$/.test(String(data.user_id)))throw denied();
      return String(data.user_id);
    }
    const info=await this.request('https://login.yandex.ru/info?format=json',
      {headers:{Authorization:'OAuth '+data.access_token},signal,redirect:'error'});
    if(!info.ok)throw denied();
    const account:unknown=await info.json();
    if(!object(account)||account.client_id!==client.id||typeof account.id!=='string'||!/^\d{1,24}$/.test(account.id))throw denied();
    return account.id;
  }
}
