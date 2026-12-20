// Local QA only. Start a fresh coordinator and four ephemeral Chromium contexts.
// Run against the same scenario on each build, with no external STUN or HTTP.
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { resolve } from 'node:path';

const base='http://127.0.0.1:15678';
if(process.argv[2]==='--coordinator'){
  const {createGameServer}=await import('../dist-server/index.js');
  const server=createGameServer({root:resolve('test-artifacts/net76-client'),production:false,origins:[base],qa:true,trustedProxies:[]});
  await server.listen(15678,'127.0.0.1');
  const sample=()=>({at:performance.now(),cpu:process.cpuUsage(),...server.rooms.metrics});
  process.on('message',command=>{if(command==='sample')process.send(sample());});
  process.once('disconnect',async()=>{await server.close();process.exit();});
  process.send('ready');
}else{
  const {chromium}=await import('@playwright/test');
  const browser=await chromium.launch({channel:'chromium',headless:true,args:['--allow-loopback-in-peer-connection','--disable-features=WebRtcHideLocalIpsWithMdns']});
  const seconds=20;
  const percentile=(rows,key,p)=>{
    const hist={};
    for(const row of rows)for(const [ms,n] of Object.entries(row[key]))hist[ms]=(hist[ms]??0)+n;
    let left=Math.ceil(Object.values(hist).reduce((s,n)=>s+n,0)*p);
    for(const ms of Object.keys(hist).map(Number).sort((a,b)=>a-b))if((left-=hist[ms])<=0)return ms;
    return null;
  };
  async function run(mode){
    assert(['relay','direct','auto'].includes(mode));
    const coordinator=fork(new URL(import.meta.url),['--coordinator'],{stdio:['ignore','ignore','inherit','ipc']});
    const next=()=>new Promise((resolve,reject)=>{
      const cleanup=()=>{coordinator.off('exit',fail);coordinator.off('message',receive);clearTimeout(timer);};
      const fail=()=>{cleanup();reject(Error('Coordinator exited or timed out'));};
      const receive=value=>{
        if(value!=='ready'&&!value?.cpu)return; // ignore framework IPC
        cleanup();resolve(value);
      };
      const timer=setTimeout(fail,30000);
      coordinator.once('exit',fail);coordinator.on('message',receive);
    });
    const sample=()=>{const value=next();coordinator.send('sample');return value;};
    const pages=[],errors=[];
    const all=fn=>Promise.all(pages.map(page=>page.evaluate(fn)));
    try{
      assert.equal(await next(),'ready');
      const version=await fetch(base+'/health').then(r=>r.json()).then(h=>h.version);
      let code;
      for(let i=0;i<4;i++){
        const ctx=await browser.newContext();
        await ctx.addInitScript(()=>{
          const Peer=window.RTCPeerConnection;
          window.RTCPeerConnection=class extends Peer{constructor(opts){super({...opts,iceServers:[]});}};
        });
        const page=await ctx.newPage();pages.push(page);
        page.on('pageerror',()=>errors.push('pageerror'));
        await page.goto(base+'/qa-network.html?capacity&guest='+(i+1));
        await page.evaluate(code=>window.__capacityQA.join(code),code);
        await page.waitForFunction(()=>window.__capacityQA.status().tick>0);
        code??=await page.evaluate(()=>window.__capacityQA.status().code);
      }
      const roster=await all(()=>window.__capacityQA.status().id);
      for(const [i,page] of pages.entries()){
        const routes=Object.fromEntries(roster.filter(id=>id!==roster[i]).map(id=>[id,mode]));
        await page.evaluate(routes=>window.__capacityQA.configure({routes}),routes);
      }
      await pages[0].evaluate(()=>window.__capacityQA.start());
      await Promise.all(pages.map(page=>page.waitForFunction(()=>window.__capacityQA.status().phase==='playing')));
      if(mode!=='auto')await Promise.all(pages.map(page=>page.waitForFunction(route=>{
        const s=window.__capacityQA.status();
        return s.links.length===3&&s.links.every(l=>l.route===route);
      },mode,{timeout:15000})));
      await wait(mode==='auto'?20000:2000);
      const host=await pages[0].evaluate(()=>window.__capacityQA.status().host);
      await pages[roster.indexOf(host)].evaluate(()=>window.__capacityQA.configure({workload:{profile:'normal',seed:6702},reset:true}));
      await wait(500);
      const initial=await all(()=>window.__capacityQA.sample());
      const before=await sample();await wait(seconds*1000);const after=await sample();
      const rows=await all(()=>window.__capacityQA.sample());
      const rate=bytes=>+(bytes/(after.at-before.at)).toFixed(1);
      const hostIndex=roster.indexOf(host);
      const receivers=rows.filter(row=>row.id!==host);
      const received=route=>receivers.reduce((n,row)=>n+(row.traffic[host+':'+route+':received:snapshot']?.packets??0),0);
      const direct=received('direct'),relay=received('relay');
      assert(!errors.length,'page errors during measurement');
      for(const [i,row] of rows.entries()){
        assert(!row.error&&row.connected&&!row.recovering&&row.epoch===initial[i].epoch&&row.ack>initial[i].ack,
          JSON.stringify({i,error:!!row.error,connected:row.connected,recovering:row.recovering,
            epoch:[initial[i].epoch,row.epoch],reason:row.room?.reason,ack:[initial[i].ack,row.ack],snapshots:row.snapshots}));
      }
      assert(receivers.every(row=>row.snapshots>=seconds*18));
      assert(direct+relay>=seconds*18*3);
      if(mode==='direct')assert.equal(relay,0);
      if(mode==='relay')assert.equal(direct,0);
      console.log(JSON.stringify({version,mode,seconds,direct,relay,serverInKBs:rate(after.wireBytesIn-before.wireBytesIn),
        serverOutKBs:rate(after.wireBytesOut-before.wireBytesOut),
        hostOutKBs:rate(rows[hostIndex].sentBytes-initial[hostIndex].sentBytes),
        cpuPercent:+(((after.cpu.user-before.cpu.user)+(after.cpu.system-before.cpu.system))/(after.at-before.at)/10).toFixed(2),
        ackP95Ms:percentile(receivers,'acknowledgements',.95),gapP99Ms:percentile(receivers,'gaps',.99),
        minFps:Math.min(...receivers.map(row=>row.snapshots))/seconds}));
    }finally{
      await Promise.all(pages.map(p=>p.context().close()));
      if(coordinator.connected){const exit=once(coordinator,'exit');coordinator.disconnect();await exit;}
    }
  }
  try{for(const mode of process.argv.length>2?process.argv.slice(2):['relay','direct','auto'])await run(mode);}
  finally{await browser.close();}
}
