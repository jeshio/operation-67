// Local-only fixture. Drive the renderer with the same poses and timesteps on every run.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, webkit } from '@playwright/test';
import { createServer } from 'vite';

const transitions=process.argv.includes('--transitions');
const capture=transitions&&process.argv.includes('--capture');
const inspect=process.argv.includes('--inspect');
const endurance=process.argv.includes('--endurance');
const sweep=process.argv.includes('--sweep');
const adaptive=process.argv.includes('--adaptive');
const engine=process.argv.includes('--webkit')?webkit:chromium;
const server=await createServer({envFile:false,cacheDir:'node_modules/.vite-tank-lod',optimizeDeps:{entries:['src/render.ts','src/simulation.ts']},server:{host:'127.0.0.1',port:0,hmr:false},
  plugins:[{name:'tank-test',configureServer(v){
    v.middlewares.use('/tank-test',(_,res)=>{
      res.setHeader('Content-Type','text/html');
      res.end('<!doctype html><link rel="icon" href="data:,"><style>body{margin:0;height:100vh}</style>');
    });
  }}]});
let browser;
try{
  await mkdir('test-artifacts',{recursive:true});
  await server.listen();
  browser=await engine.launch(engine===webkit?{}:{channel:'chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const errors=[];
  for(const [width,height] of inspect?[[1024,640]]:endurance||sweep||adaptive||transitions?[[844,390]]:[[844,390],[390,844],[1280,720]]){
    const page=await browser.newPage({viewport:{width,height},hasTouch:width<1000});
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.location().url+" "+m.text());});
    await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/tank-test');
    await page.evaluate(async()=>{
      const {tankScene,moveFleet}=await import('/scripts/tank-scene.mjs');
      const {s,r}=tankScene(document.body);
      let captureFrame;
      window.approach=(frame,save)=>{
        const ally=s.allies[1];
        if(!frame){
          s.allies.length=2;
          s.enemies=[s.enemies[1]];
          Object.assign(s.enemies[0],{x:-2.6,z:-14,angle:0,bodyAngle:Math.PI/2});
          Object.assign(ally,{x:2.6,z:-14,angle:Math.PI/2,bodyAngle:Math.PI/2});
          s.player.displayName='driver';
          r.cameraMode='chase';
        }
        // Approach, stop, turn in place and reverse along the same path.
        // Two simulation steps per captured frame keep the quality clock at 60 Hz.
        for(let i=0;i<2;i++){
          const t=(frame*2+i)/60;
          const u=Math.min(1,t/5,(12-t)/5);
          s.player.z=18-30.5*(.5-.5*Math.cos(Math.PI*u));
          s.player.bodyAngle=Math.PI+1.4*Math.sin(Math.PI*Math.max(0,Math.min(1,(t-5)/2)))**2;
          ally.x=2.6+1.35*Math.sin((t-6)*1.7);
          s.elapsed+=1/60;
          r.render(s,1/60);
        }
        const view=t=>r.tankLod.get(t.id);
        const point=t=>{
          const v=r.tanks.get(t.id);
          if(!view(t)?.visible||!v.root.visible||!v.tracks)throw Error('lost vehicle during approach');
          return {detail:view(t).detail,geometry:v.tracks.geometry.id,
            yaw:v.body.rotation.y,phase:v.motion.phase.x};
        };
        if(save){
          const canvas=r.renderer.domElement;
          if(!captureFrame){
            const copy=document.createElement('canvas');
            copy.width=canvas.width;copy.height=canvas.height;
            captureFrame=copy.getContext('2d');
          }
          captureFrame.fillStyle='#e0f3ff';
          captureFrame.fillRect(0,0,canvas.width,canvas.height);
          captureFrame.drawImage(canvas,0,0);
        }
        return {ally:point(ally),enemy:point(s.enemies[0]),player:point(s.player),
          image:save?captureFrame.canvas.toDataURL('image/jpeg',.96).split(',')[1]:undefined};
      };
      window.exercise=async()=>{
        const snapshots=[];
        s.allies=[s.player];s.enemies=[];
        s.player.displayName='driver';
        const advance=async n=>{
          for(let i=0;i<n;i++){
            r.render(s,1/60);
            await new Promise(requestAnimationFrame);
          }
        };
        for(let j=0;j<10;j++){
          r.reset();
          r.aimAllowed=true;
          const reset=r.stats();
          if(reset.tanks||reset.vehicles.exhaust||reset.vehicles.marks)throw Error('stale vehicle effect');
          r.cameraMode='classic';
          await advance(2);
          r.cameraMode='chase';
          await advance(2);
          if(r.stats().vehicles.marks)throw Error('stationary spawn left track marks');
          const {textures,geometries}=r.stats();
          snapshots.push({textures,geometries,programs:r.renderer.info.programs.length});
        }
        const wing={...s.player,id:-2,x:1.9,z:2,skin:2,bodyAngle:Math.PI/2,angle:Math.PI/2,netInactive:true};
        s.allies.push(wing);
        await advance(2);
        const chassis=()=>r.scene.children.filter(m=>m.name==='running-gear'&&m.visible)
          .reduce((n,m)=>n+m.count,0);
        if(chassis()!==2)throw Error('missing inactive chassis');
        wing.netInactive=false;
        for(let i=0;i<35;i++){
          s.player.z-=.084;
          wing.x+=.025;
          await advance(1);
        }
        const stats=r.stats().vehicles;
        if(chassis()!==2||!stats.exhaust||!stats.marks)throw Error('missing motion effects');
        window.inspectRigs=()=>{
          // Check the actual materials after damage-paint cloning, including
          // independent left and right trucks on the two industrial bosses.
          for(const [kind,variant,flag] of [['saw',1],['drill',1],['squall',1],['barrier',1],
            ['hail',1],['hail',2],['hail',3],['factory',1],['factory',2,'arsenal'],['factory',3,'foundry']]){
            const op=flag?{variant,[flag]:{}}:{variant};
            const v=r.makeTank(42,kind,undefined,true,0,0,op);
            v.root.position.set(0,0,-4);
            const wheels=v.condition.wheels;
            wheels.move({x:0,z:0},0,1/60);
            wheels.move({x:0,z:.1},.04,1/60);
            r.renderer.render(r.scene,r.camera);
            if(wheels.phase.x===wheels.phase.y)throw Error('coupled wheels '+kind);
            r.disposeGroup(v.root);
            r.tanks.delete(42);
          }
        };
        return snapshots;
      };
      const crew=s.allies,opponents=s.enemies;
      window.bench=async ({camera,players=4,enemies=12,level=0,realtime=false})=>{
        s.allies=crew.slice(0,players);
        s.enemies=opponents.slice(0,enemies);
        if(!realtime){
          if(r.quality.level!==level){r.quality.level=level;r.applyQuality();}
          r.quality.resetSamples();
        }
        r.cameraMode=camera;
        const samples=[],times=[];
        let dt=1/60,previous;
        for(let i=-20;i<120;i++){
          const t=realtime?s.elapsed*Math.PI:i*Math.PI/60;
          moveFleet(s,r,t,dt);
          const time=await new Promise(requestAnimationFrame);
          if(realtime&&previous!==undefined)dt=Math.min(.1,(time-previous)/1000);
          previous=time;
          if(i>=-1)times.push(time);
          if(i>=0)samples.push(r.stats());
        }
        const intervals=times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b);
        const peak=k=>Math.max(...samples.map(v=>v[k]));
        const detail=samples.map(s=>s.vehicles);
        return {quality:r.quality.level,exhaust:Math.max(...detail.map(v=>v.exhaust)),marks:Math.max(...detail.map(v=>v.marks)),
          maxDetail:Math.max(...detail.map(v=>v.levels[0])),
          slowestPercentFps:2000/(intervals[119]+intervals[118]),fps:+(120000/(times.at(-1)-times[0])).toFixed(1),p95:intervals[113],p99:intervals[118],
          calls:peak('drawCalls'),triangles:peak('triangles'),tanks:peak('tanks'),particles:peak('particles'),
          geometries:peak('geometries'),textures:peak('textures'),ratio:peak('pixelRatio')};
      };
    });
    if(transitions){
      const dir='test-artifacts/tank-approach-'+engine.name();
      if(capture)await mkdir(dir,{recursive:true});
      const history={ally:[],enemy:[]};
      let previous;
      for(let frame=0;frame<360;frame++){
        const sample=await page.evaluate(([i,save])=>window.approach(i,save),[frame,capture]);
        assert.equal(sample.player.detail,0);
        for(const who of ['ally','enemy']){
          const now=sample[who],last=previous?.[who];
          if(last?.detail!==now.detail){
            history[who].push([frame,now.detail]);
            if(last){
              assert.notEqual(now.geometry,last.geometry);
              assert.equal(now.yaw,last.yaw);
              const delta=now.phase-last.phase;
              assert.ok(Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta)))<.4);
            }
          }else assert.equal(now.geometry,last.geometry);
        }
        if(capture)await writeFile(dir+'/'+String(frame).padStart(3,'0')+'.jpg',Buffer.from(sample.image,'base64'));
        previous=sample;
      }
      console.log(engine.name(),history);
      for(const events of Object.values(history))assert.deepEqual(events.map(([,level])=>level),[2,1,0,1,2]);
      await page.close();
      continue;
    }
    if(inspect){
      const snapshots=await page.evaluate(()=>window.exercise());
      console.log(engine.name(),snapshots);
      for(const sample of snapshots.slice(2))assert.deepEqual(sample,snapshots[1]);
      await page.screenshot({path:'test-artifacts/tanks-close-'+engine.name()+'.png'});
      await page.evaluate(()=>window.inspectRigs());
      await page.close();
      continue;
    }
    if(adaptive){
      for(const camera of ['chase','classic']){
        for(let round=0;round<3;round++){
          const data=await page.evaluate(camera=>window.bench({camera,realtime:true}),camera);
          console.log(camera,round,JSON.stringify(data));
          assert.ok(data.tanks===16&&data.exhaust<=96&&data.marks<=180);
        }
      }
      await page.close();
      continue;
    }
    if(endurance){
      const start=Date.now(),duration=20*60*1000;
      let rounds=0,last=0,baseline;
      while(Date.now()-start<duration){
        const data=await page.evaluate(opts=>window.bench(opts),{camera:rounds%2?'classic':'chase'});
        assert.ok(data.tanks===16&&data.exhaust<=96&&data.marks<=180);
        if(++rounds===8)baseline=data;
        if(baseline){
          assert.ok(data.geometries<=baseline.geometries+2&&data.textures<=baseline.textures);
        }
        if(Date.now()-last>=60000){
          console.log(engine.name(),Math.round((Date.now()-start)/1000),rounds,JSON.stringify(data));
          last=Date.now();
        }
      }
      console.log('Completed twenty minutes',rounds);
      await page.close();
      continue;
    }
    if(sweep){
      for(const [players,enemies] of [[1,3],[1,12],[4,12]])for(const level of [0,1,2,3]){
        const data=await page.evaluate(opts=>window.bench(opts),{camera:'chase',players,enemies,level});
        console.log(players,enemies,level,JSON.stringify(data));
        assert.equal(data.tanks,players+enemies);
        assert.ok(data.maxDetail<=[12,9,5,0][level]);
        if(level===3)assert.equal(data.exhaust,0);
      }
      await page.close();
      continue;
    }
    for(const mode of ['chase','classic']){
      const report=await page.evaluate(m=>window.bench(m),{camera:mode});
      console.log(width,mode,JSON.stringify(report));
      assert.equal(report.tanks,16);
      assert.ok(report.maxDetail>=1&&report.exhaust>0&&report.exhaust<=96);
      assert.ok(report.marks>0&&report.marks<=180);
      assert.ok(report.calls>0&&report.triangles>0);
      await page.screenshot({path:'test-artifacts/tanks-'+mode+'-'+width+'.png'});
    }
    await page.close();
  }
  assert.deepEqual(errors,[]);
}finally{await browser?.close();await server.close();}
