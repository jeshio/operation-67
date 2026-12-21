import {readSave,type Account,type AccountInfo,type Provider,type Save} from './account';
import {GameStorage,SOLO_STORAGE_NAMESPACE as soloKey} from './storage';

const remembered='67-account-enabled',dismissed='67-cloud-dismissed',pending='67-account-login';
const draftKey=(id:string)=>'67-draft-'+id;
const profileKey='roma-online-profile';
function get(key:string,tab=false){
  try{return (tab?sessionStorage:localStorage).getItem(key);}catch{return null;}
}
function put(key:string,value:string|null,tab=false){
  try{
    const storage=tab?sessionStorage:localStorage;
    if(value===null)storage.removeItem(key);else storage.setItem(key,value);
  }catch{/* Cookies can still work when web storage is unavailable. */}
}
async function request<T>(path:string,body?:object,timeout=7000):Promise<T>{
  const response=await fetch('/api/account'+path,{
    credentials:'same-origin',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(timeout),
    method:body?'POST':'GET',headers:{'X-67-Account':'1',...(body?{'Content-Type':'application/json'}:{})},
    body:body?JSON.stringify(body):undefined,keepalive:path==='/save',
  });
  const result=await response.json();
  if(!response.ok)throw Error(result.code);
  return result;
}
const prefs=(s:GameStorage)=>({muted:s.muted,musicMuted:s.musicMuted,narratorMuted:s.narratorMuted,seenIntro:s.seenIntro,touchAim:s.touchAim});

// An authenticated game has its own storage. The existing guest save is never the account cache.
export class AccountClient {
  info?:AccountInfo;
  active=false;
  returned=false;
  error='';
  dirty=false;
  private timer?:number;
  private sending?:Promise<void>;
  private generation=0;
  private saved='';
  private capture?:()=>Save;
  private draft?:Save;
  onChange=()=>{};
  get user(){return this.info?.account;}
  get tag(){return this.user?.name?this.user.name+'#'+this.user.suffix:'';}
  get offer(){return !this.user&&!!this.info?.providers.length&&!get(dismissed);}
  dismiss(){put(dismissed,'1');}
  async latest(){
    const info=await request<AccountInfo>('',undefined,2500);
    if(info.account?.save){
      const save=readSave(info.account.save);
      if(!save)throw Error('INVALID');
      info.account.save=save;
    }
    return info;
  }
  async discover(){
    this.info=await this.latest();
    if(!this.user)put(remembered,null);
  }
  async restore(){
    const callback=['#account','#login-error'].includes(location.hash);
    this.returned=callback&&get(pending,true)==='1';
    const failed=location.hash==='#login-error';
    if(callback){history.replaceState(null,'',location.pathname+location.search);put(pending,null,true);}
    if(!this.returned&&!get(remembered)){
      // Guests never wait for the account service or a provider, including invitation links.
      void this.discover().catch(()=>{this.error='UNAVAILABLE';});
      return;
    }
    try{
      await this.discover();
      if(this.returned&&(failed||!this.user))this.error='LOGIN';
      const user=this.user;
      if(!user?.save||!user.name)return;
      if(!this.returned&&!get(remembered))return;
      this.active=true;
      put(remembered,'1');
      this.saved=JSON.stringify(user.save);
      try{
        const draft=JSON.parse(get(draftKey(user.id),true)??'null');
        const save=readSave(draft?.save);
        if(save&&JSON.stringify(save)!==this.saved){
          this.draft=save;
          this.dirty=true;
          if(draft.revision!==user.revision)this.error='CONFLICT';
        }else put(draftKey(user.id),null,true);
      }catch{/* Discard unreadable copies, never the server save. */}
    }catch{this.error='UNAVAILABLE';}
  }
  async start(provider:Provider){
    const {url}=await request<{url:string}>('/start',{provider});
    put(pending,'1',true);
    location.assign(url);
  }
  private reset(useAccount:boolean){
    // pagehide must not recreate a discarded conflict after the player selects the server version.
    this.active=false;
    clearTimeout(this.timer);
    put(remembered,useAccount?'1':null);
    if(this.user)put(draftKey(this.user.id),null,true);
    location.reload();
  }
  useCloud(){this.reset(true);}
  storage(guest:Storage|null){
    const user=this.user,save=this.draft??user?.save;
    if(!this.active||!save||!user)return guest;
    const device=new GameStorage(guest);
    const data:Record<string,unknown>={
      [profileKey]:{name:user.name,skin:save.skin,role:save.rolePending?undefined:save.role,nameConfirmed:true},
      [profileKey+'-career-v1']:save.career,
      [soloKey]:{...save.solo,...prefs(device)},'roma-online-v1':save.online,
    };
    return {
      getItem:(key:string)=>JSON.stringify(data[key])??null,
      setItem:(key:string,value:string)=>{
        data[key]=JSON.parse(value);
        if(key===soloKey){
          const current=new GameStorage(guest);
          Object.assign(current,prefs(data[key] as GameStorage));
          current.save();
        }
        this.changed();
      },
    };
  }
  listen(capture:()=>Save){
    if(!this.active)return;
    this.capture=capture;
    if(this.dirty)this.schedule();
    window.addEventListener('pagehide',()=>void this.flush());
    document.addEventListener('visibilitychange',()=>{if(document.hidden)void this.flush();});
    window.addEventListener('online',()=>void this.flush());
  }
  private changed(){
    this.generation++;
    if(!this.dirty){this.dirty=true;this.onChange();}
    this.schedule();
  }
  private schedule(delay=4000){
    if(!this.timer&&this.error!=='CONFLICT'&&this.error!=='SESSION'){
      this.timer=window.setTimeout(()=>void this.flush(),delay);
    }
  }
  private cache(save:Save){
    const user=this.user!;
    put(draftKey(user.id),JSON.stringify({revision:user.revision,save}),true);
  }
  async upload(name:string,save:Save,revision=this.user!.revision){
    const {account}=await request<{account:Account}>('/save',{id:this.user!.id,revision,name,save});
    const normalized=readSave(account.save);
    if(!normalized||account.id!==this.user!.id)throw Error('INVALID');
    this.info!.account={...account,save:normalized};
    this.saved=JSON.stringify(normalized);
  }
  async flush(){
    if(!this.active||!this.dirty||!this.capture)return;
    clearTimeout(this.timer);this.timer=undefined;
    const save=this.capture();
    this.cache(save);
    if(this.sending)return this.sending;
    if(this.error==='CONFLICT'||this.error==='SESSION')return;
    const generation=this.generation;
    this.sending=(async()=>{
      try{
        if(JSON.stringify(save)!==this.saved)await this.upload(this.user!.name!,save);
        this.error='';
        this.dirty=this.generation!==generation;
        if(!this.dirty)put(draftKey(this.user!.id),null,true);
        else this.cache(this.capture!());
      }catch(e){this.error=e instanceof Error?e.message:'UNAVAILABLE';}
    })();
    await this.sending;
    this.sending=undefined;
    if(this.dirty)this.schedule(this.error?20000:4000);
    this.onChange();
  }
  async logout(){
    await request('/logout',{});
    this.reset(false);
  }
}
