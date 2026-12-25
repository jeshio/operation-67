import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import postgres from 'postgres';
import {analyticsStore,dayAt} from '../server/analytics/store.ts';

// Never accept a database URL from the environment. The container and its temporary data are disposable.
const secret=randomUUID();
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
  const sql=postgres(url),store=analyticsStore(url);
  try{
    await sql.unsafe(readFileSync('docs/production/migrations/002-analytics.sql','utf8')).simple();
    const at=Date.parse('2026-05-01T18:00:00Z'),day=86400000;
    const tags={source:'vk',campaign:'post',content:'test'};
    const visitor=randomUUID(),battle=randomUUID();
    const hit=(action,ms=0,extra={})=>store.record({...tags,visitor,action,battle,...extra},at+ms);
    const report=async (n=31)=>(await store.report(dayAt(at),dayAt(at),'',at+n*day)).rows[0];
    assert.equal((await report()).visitors,0);
    await hit('visit',0,{battle:undefined});
    await Promise.all([hit('play'),hit('play')]);
    await hit('wave',15000);
    await hit('boss',30000);
    await hit('victory',45000);
    await hit('invite',46000,{battle:undefined});
    const second=randomUUID();
    await hit('play',60000,{battle:second});
    await hit('stop',62000);
    assert.equal((await store.live(at+63000)).online,1);
    assert.equal((await store.live(at+65000)).online,1);
    assert.equal((await store.live(at+120000)).online,0);
    await hit('stop',69000,{battle:second});
    assert.equal((await store.live(at+70000)).online,0);
    for(const d of [1,30])await hit('play',d*day,{battle:randomUUID(),source:'direct'});
    await hit('visit',0,{visitor:randomUUID(),battle:undefined,source:'direct'});
    await store.cost({...tags,day:dayAt(at),kopecks:1234});
    await store.cost({...tags,day:dayAt(at),kopecks:2345});
    assert.equal((await report(1)).n1,0);
    const row=await report();
    assert.deepEqual([row.visitors,row.fresh,row.converted,row.starts,row.seconds,row.wave,row.boss,row.victory,row.replay,row.inviters,row.kopecks],[2,2,1,2,54,1,1,1,1,1,2345]);
    assert.deepEqual([row.d1,row.d7,row.d30,row.n1,row.n7,row.n30],[1,0,1,1,1,1]);
    const filtered=await store.report(dayAt(at),dayAt(at+day),'vk',at+2*day);
    assert.equal(filtered.daily.length,2);
    assert.equal(filtered.rows[0].visitors,1);
    assert.equal(filtered.rows[2].content,'test');
    assert.equal(filtered.rows[2].kopecks,2345);
    assert.equal(await store.expire(at+179*day),0);
    assert.equal(await store.expire(at+180*day),2);
    assert.equal((await report()).visitors,0);
    assert.equal((await report()).kopecks,2345);
    console.log('Analytics PostgreSQL checks passed.');
    if(process.argv.includes('--browser'))await checkBrowser(store,sql);
  }finally{await store.close();await sql.end();}
}finally{
  docker('rm','-f',id);
}

async function checkBrowser(store,sql){
  const {chromium}=await import('@playwright/test');
  const {createGameServer}=await import('../dist-server/index.js');
  const {digest,randomKey}=await import('../server/account/oauth.ts');
  const {createServer}=await import('node:net');
  const probe=createServer();
  await new Promise(done=>probe.listen(0,'127.0.0.1',done));
  const port=probe.address().port;
  await new Promise(done=>probe.close(done));
  const origin='http://127.0.0.1:'+port;
  const {localSave}=await import('../src/account.ts');
  const session=randomKey(),owner=randomUUID(),other=randomKey();
  const profile={provider:'yandex',name:'Тест',suffix:'1234',save:localSave(null),revision:1,renameAfter:null};
  const otherId=randomUUID();
  const accounts={origin:'https://fixture.invalid',clients:{},store:{
    async hasSession(key,id){return key===digest(session)&&id===owner;},
    async find(key){
      if(key===digest(session))return {...profile,id:owner};
      if(key===digest(other))return {...profile,id:otherId};
      return null;
    },async close(){}
  }};
  const app=createGameServer({origins:[accounts.origin,origin],accounts,analytics:{owner,store},production:false,qa:false});
  accounts.origin=origin; // Only this in-memory fixture uses a loopback HTTP origin.
  await app.listen(port);
  let browser;
  try{
    await sql`TRUNCATE audience,audience_daily,audience_rounds,audience_cost`;
    browser=await chromium.launch({channel:'chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const ctx=await browser.newContext({locale:'ru-RU',permissions:['clipboard-read','clipboard-write']});
    const page=await ctx.newPage(),errors=[],events=[];
    page.setDefaultTimeout(15000);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('response',r=>{
      if(r.url().endsWith('/analytics/event')){
        assert.equal(r.status(),204);
        events.push(r.request().postDataJSON());
      }
    });
    assert.equal((await page.goto(origin+'/analytics')).status(),403);
    const home=await page.goto(origin+'/?utm_source=Telegram&utm_campaign=launch&utm_content=clip');
    assert.ok((await home.body()).equals(readFileSync('dist/index.html')));
    await page.locator('#online-entry').click();
    await page.locator('#net-confirm-create').click();
    await page.fill('#net-name-form input','Тест');
    await page.locator('#net-name-form input').press('Enter');
    await page.locator('#net-copy-link').click();
    const playing=page.waitForResponse(r=>r.url().endsWith('/analytics/event')&&r.request().postDataJSON().action==='play');
    await page.locator('#net-start').click();
    await playing;
    assert.ok(['visit','hangar','invite','play'].every(action=>events.some(e=>e.action===action)));
    assert.ok(events.every(e=>e.source==='telegram'&&e.content==='clip'&&!e.matchId&&!e.room));
    const signIn=value=>ctx.addCookies([{url:origin.replace('http:', 'https:')+'/',name:'__Host-67-session',value,secure:true,httpOnly:true,sameSite:'Lax'}]);
    const analytics=page.getByRole('button',{name:'Аналитика',exact:true});
    await page.goto(origin);
    await page.click('#account-open');
    await page.getByRole('button',{name:'Продолжить гостем'}).waitFor();
    assert.equal(await analytics.count(),0);
    await page.evaluate(()=>localStorage.setItem('67-account-enabled','1'));
    await page.setViewportSize({width:390,height:844});
    for(const value of [other,session]){
      await signIn(value);
      await page.reload();
      await page.click('#account-open');
      await page.getByRole('button',{name:'Скопировать позывной'}).waitFor();
      assert.equal(await analytics.count(),value===session?1:0);
    }
    // A fresh owner browser must not enter the funnel even before account restore.
    await page.evaluate(()=>localStorage.removeItem('67-audience-v1'));
    const first=page.waitForResponse(r=>r.url().endsWith('/analytics/event')&&r.request().postDataJSON().action==='visit');
    await page.reload();
    assert.equal((await first).headers()['x-67-analytics-excluded'],'1');
    await page.waitForSelector('#statistics-choice:disabled',{state:'attached'});
    const visitor=await page.evaluate(()=>localStorage.getItem('67-audience-v1'));
    assert.ok(visitor);
    const count=async()=>Number((await sql`SELECT count(*) FROM audience WHERE visitor=${visitor}`)[0].count);
    assert.equal(await count(),0);
    // Even an open tab that keeps sending battle signals is filtered by the server.
    const ignored=await page.evaluate(async visitor=>{
      const reply=await fetch('/api/analytics/event',{method:'POST',headers:{'Content-Type':'application/json','X-67-Analytics':'1'},
        body:JSON.stringify({visitor,source:'direct',campaign:'',content:'',action:'play',battle:crypto.randomUUID()})});
      return reply.headers.get('X-67-Analytics-Excluded');
    },visitor);
    assert.equal(ignored,'1');
    assert.equal(await count(),0);
    await page.click('#account-open');
    await analytics.waitFor();
    await page.screenshot({path:'test-artifacts/analytics-profile.png'});
    const [panel]=await Promise.all([ctx.waitForEvent('page'),analytics.click()]);
    await panel.waitForURL(origin+'/analytics');
    await panel.locator('#stats b').first().waitFor();
    assert.equal(await panel.evaluate(()=>window.opener===null),true);
    assert.equal(page.url(),origin+'/');
    await panel.close();
    await page.setViewportSize({width:1240,height:844});
    assert.equal((await page.goto(origin+'/analytics')).status(),200);
    await page.locator('#stats b').first().waitFor();
    assert.equal(await page.locator('#stats b').nth(2).innerText(),'1');
    await page.click('#link');
    await page.fill('#channel','Telegram');
    await page.fill('#campaign','launch');
    await page.fill('#content','clip');
    assert.equal(await page.inputValue('#url'),origin+'/?utm_source=telegram&utm_campaign=launch&utm_content=clip');
    await page.click('#submit');
    await page.getByText('Ссылка скопирована').waitFor();
    await page.click('#close');
    await page.click('[data-tab="channels"]');
    await page.click('[data-level="0"]');
    await page.locator('#table button').first().click();
    await page.fill('#amount','314.15');
    await page.click('#submit');
    await page.locator('#costs td').getByText(/314,15/).waitFor();
    await page.click('[data-tab="channels"]');
    await page.locator('#table td').getByText(/314,15/).nth(1).waitFor();
    await page.click('[data-tab="home"]');
    const now=Date.now();
    for(let i=1;i<=6;i++){
      for(let j=0;j<2+i%3;j++){
        const action=j<2?'play':'visit';
        const entry={source:i%2?'vk':'telegram',content:'clip',campaign:'launch',visitor:randomUUID(),action,
          ...(action==='play'?{battle:randomUUID()}:{})};
        const time=now-86400000*i;
        await store.record(entry,time);
        if(action==='play'){
          await store.record({...entry,action:'wave'},time+20000);
          if(j===0){
            await store.record({...entry,action:'boss'},time+45000);
            if(i%2)await store.record({...entry,action:'victory'},time+70000);
            await store.record({...entry,battle:randomUUID()},time+86400000);
          }
        }
      }
    }
    await page.click('#refresh');
    await page.waitForFunction(()=>Number(document.querySelector('#stats b')?.innerText)>10);
    for(const width of [1240,390,320]){
      await page.setViewportSize({width,height:844});
      for(const tab of ['home','channels','spend']){
        await page.click('[data-tab="'+tab+'"]');
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),tab+' '+width);
        if(tab==='home')await page.screenshot({path:'test-artifacts/analytics-'+width+'.png',fullPage:true});
        if(tab==='channels'&&width===1240)await page.screenshot({path:'test-artifacts/analytics-sources.png',fullPage:true});
      }
    }
    await page.selectOption('#source','vk');
    await page.locator('#report').waitFor();
    await page.click('[data-days="30"]');
    await page.locator('#report').waitFor();
    await page.click('[data-tab="spend"]');
    await page.selectOption('#source','');
    await page.locator('#costs button').first().click();
    await page.fill('#amount','0');
    await page.click('#submit');
    await page.locator('#costs p').waitFor();
    assert.deepEqual(errors,[]);
    const friend=await browser.newPage();
    const received=friend.waitForRequest(r=>r.url().endsWith('/analytics/event'));
    await friend.goto(origin+'/?room=0123&match=example&utm_source=telegram');
    const invite=(await received).postDataJSON();
    assert.equal(invite.source,'invite');
    assert.ok(!('match' in invite)&&!('room' in invite));
    await friend.locator('#statistics-choice').waitFor({state:'attached'});
    await friend.locator('#statistics-choice').evaluate(el=>el.click());
    assert.equal(await friend.evaluate(()=>localStorage.getItem('67-audience-v1')),null);
    await friend.reload();
    assert.equal(await friend.evaluate(()=>typeof window.sectorMetrics),'undefined');
    await friend.close();
    console.log('Analytics game, dashboard and responsive layout checks passed.');
  }finally{await browser?.close();await app.close();}
}
