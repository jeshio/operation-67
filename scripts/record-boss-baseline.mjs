// Local visual fixtures only. The page and its driver exist exclusively inside Playwright.
import {execFileSync} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
import {chromium} from '@playwright/test';
import {createServer} from 'vite';

const melee=process.argv.includes('--melee');
const stills=process.argv.includes('--sizes');
const factory=process.argv.includes('--factory');
const works=process.argv.includes('--works');
const polar=process.argv.includes('--polar');
const mine=process.argv.includes('--mine');
const launch=process.argv.includes('--launch');
const ranged=launch||mine||polar||works||factory||stills||process.argv.includes('--ranged');
const dir='test-artifacts/'+(launch?'citadel':mine?'mine-stage-5c':polar?'polar-stage-5b':works?'works-stage-5a':factory?'factory-stage-4':stills?'sizes':ranged?'ranged-stage-3':melee?'melee-stage-2':'boss-baseline'),waves=launch?[65,67,67,67]:mine?[55,60]:polar?[45,50]:works?[35,40]:factory?[15,30]:stills?[3,5,6,9,10,15,67]:ranged?[6,9,10,24,25,27]:melee?[3,5,18,20]:[3,5,15,30,45,60,67];
const fps=melee?12:10,frames=fps*(launch?7:mine||polar?7:works?6:factory?9:melee||ranged?5:3);
const server=await createServer({envFile:false,optimizeDeps:{entries:['qa-eclipse.html']},
  server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;
try{
  await server.listen();
  const url='http://127.0.0.1:'+server.httpServer.address().port+'/boss-scene.html';
  browser=await chromium.launch({channel:'chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const errors=[];
  for(const phone of [false,true]){
    const mode=phone?'phone':'desktop';
    const page=await browser.newPage({viewport:phone?{width:390,height:700}:{width:960,height:540},
      isMobile:phone,hasTouch:phone,deviceScaleFactor:1});
    page.on('pageerror',err=>errors.push(err.message));
    await page.route(url,route=>route.fulfill({contentType:'text/html',body:`<!doctype html>
      <html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <body class="network-mode" data-controls="active"><main id="app"><div id="arena"></div></main></body></html>`}));
    await page.goto(url);
    await page.evaluate(async ({launch,melee,ranged,factory,works,polar,mine})=>{
      for(const css of ['style','hangar','battle-ui','phone-hud'])await import('/src/'+css+'.css');
      const [{GameRenderer},{GameUI},{GameStorage},{GameProfile},{BattleRecords},{Controls},
        {practiceDistrict,practiceCampaign},{CAMPAIGN},{emptyInput},{CONFIG}]=await Promise.all(
        ['render','ui','storage','profile','records','input','qa-eclipse-scenario','arenas','simulation','config']
          .map(file=>import('/src/'+file+'.ts')));
      const renderer=new GameRenderer(document.querySelector('#arena')),app=document.querySelector('#app');
      const storage=new GameStorage(null),records=new BattleRecords(storage),noop=()=>{};
      const ui=new GameUI(app,storage,{pause:noop,resume:noop,menu:noop,restart:noop,settings:noop,
        skip:noop,repeat:noop,mute:noop,music:noop,narrator:noop},new GameProfile(null),records,records);
      new Controls(renderer.renderer.domElement,renderer,()=>true,noop,noop,noop);
      if(ranged&&innerWidth<500){renderer.quality.level=2;renderer.setMobile(true);}
      const {sizes}=await import('/src/boss-size.ts');
      const {hinge,berths}=await import('/src/factory-shape.ts');
      const {mill,generator,boiler}=await import('/src/works-shape.ts');
      const {anchors,relays}=await import('/src/mine-shape.ts');
      const {switches}=await import('/src/polar-shape.ts');
      renderer.resize();
      window.scene=([wave,phase])=>{
        const arena=CAMPAIGN.findLast(stop=>stop.first<=wave).arena;
        const {sim,driver}=melee||ranged?practiceCampaign('assault',wave):practiceDistrict('assault',arena,wave);
        const tank=driver.tank,kinds=sim.wavePlan.bosses;
        renderer.reset();ui.reset();
        // Keep the regular camera and cover. Stage a clear approach to the driver.
        const grid=[];
        for(let x=-16;x<=16;x+=ranged?.5:1)for(let z=-15;z<=15;z+=ranged?.5:1)grid.push({x,z});
        grid.sort((a,b)=>Math.hypot(a.x,a.z)-Math.hypot(b.x,b.z));
        const spots=[];
        if(launch){
          if(wave===67)spots.push({x:0,z:0});
          Object.assign(tank,wave===67?{x:0,z:7.8}:{x:-9.45,z:0});
        }else if(mine){
          spots.push(wave===55?{x:0,z:-3.42}:{x:0,z:10.08});
          Object.assign(tank,wave===55?{x:0,z:5.35}:{x:0,z:3.62});
        }
        if(polar){
          const p=wave===45?{x:-2.75,z:11.18}:{x:0,z:-5.35};
          if(!sim.walkable(p.x,p.z,sizes[kinds[0]].clearance))throw Error('Station site blocked');
          spots.push(p);Object.assign(tank,switches[0]);
        }
        if(works){
          spots.push(wave===35?{x:6.2,z:2.65}:mill);
          Object.assign(tank,wave===35?{x:9.48,z:2.65}:{x:1.65,z:.2});
        }
        if(factory){
          const lead=wave===15?{x:12,z:-2.5}:berths[0];
          const player=wave===15?{x:12,z:6.5}:{x:15,z:10.5};
          if(!sim.walkable(lead.x,lead.z,sizes.factory.clearance)||!sim.walkable(player.x,player.z,.75))throw Error('Factory site blocked');
          spots.push(lead);Object.assign(tank,player);
        }
        for(const lead of grid){
          if(launch||factory||works||polar||mine)break;
          const saw=kinds[0]==='saw',hail=kinds[0]==='hail';
          const goal={x:lead.x,z:lead.z+(melee?(saw?3.35:9):ranged?(saw?3.35:wave===67?12:hail||wave===15?10:8):8)};
          if((ranged||melee)&&!sim.walkable(lead.x,lead.z,sizes[kinds[0]].clearance))continue;
          if(ranged&&(hail||kinds[0]==='squall')&&(!sim.canDrive(goal,{x:goal.x+5.5,z:goal.z},.76)
            ||!sim.walkable(goal.x+5.5,goal.z,.76)||!hail&&!sim.lineOfSight(lead,{x:goal.x+3,z:goal.z})))continue;
          if(melee){
            const lane={x:lead.x,z:lead.z+(saw?4.25:14.7)};
            if(!sim.canDrive(lead,lane,1.25)||!sim.walkable(lane.x,lane.z,1.25)
              ||!sim.canDrive(goal,{x:goal.x+4,z:goal.z},.7))continue;
          }
          if(!sim.walkable(goal.x,goal.z,.75)||!sim.walkable(lead.x,lead.z,CONFIG.enemy[kinds[0]].radius)
            ||!(ranged&&hail)&&!sim.lineOfSight(lead,goal))continue;
          spots.length=0;
          spots.push(lead);
          for(const kind of kinds.slice(1)){
            const spot=grid.find(p=>{
              const d=Math.hypot(goal.x-p.x,goal.z-p.z);
              return d>=6&&d<=11&&p.z<goal.z-3&&sim.walkable(p.x,p.z,CONFIG.enemy[kind].radius)
                &&sim.lineOfSight(p,goal)&&spots.every(q=>Math.hypot(p.x-q.x,p.z-q.z)>3.4);
            });
            if(!spot)break;
            spots.push(spot);
          }
          if(spots.length===kinds.length){Object.assign(tank,goal);break;}
        }
        if(spots.length!==kinds.length)throw Error('No clear staging points on wave '+wave);
        for(const [i,kind] of kinds.entries()){
          const e=sim.createEnemy(kind,spots[i]);
          e.cooldown=.25+.45*sim.enemies.length;
          if(launch){
            sim.expedition.operation.phase=phase;e.hp=e.maxHp*(phase===1?1:phase===2?.58:.29);
          }else if((melee||ranged)&&wave>=18){
            sim.expedition.operation.phase=2;e.hp=e.maxHp*.49;e.enraged=true;
          }
          sim.enemies.push(e);
        }
        sim.spawnTimer=999;sim.remainingToSpawn=kinds[0]==='factory'&&ranged?sim.wavePlan.count-1:0;
        driver.shield=0;driver.charge=0;
        if(melee||ranged){sim.drainEvents();sim.spawnIndex=1;}
        window.advance=steps=>{
          for(let i=0;i<steps;i++){
            renderer.captureMotion(sim);
            const target=sim.enemies[0];
            const input={...emptyInput(),aim:target?{x:target.x,z:target.z}:{x:0,z:0},fire:sim.elapsed>1.9};
            if(ranged){
              input.fire=kinds[0]==='barrier'&&sim.elapsed>.12&&sim.elapsed<1.45;
              if(kinds[0]==='hail'&&sim.elapsed>.78&&sim.elapsed<1.65)input.x=1;
              if(kinds[0]==='squall'&&sim.elapsed>.5&&sim.elapsed<.72)input.x=1;
              if(wave===24&&sim.elapsed>2.51&&sim.elapsed<2.73)input.x=-1;
            }
            if(launch){
              const t=sim.expedition.operation.tick;
              input.fire=wave===65&&t>=103&&t<220||wave===67&&target?.state==='recover';
              if(wave===67&&phase===3&&t===326&&target)sim.killEnemy(target);
              if(wave===65)input.aim={x:-13,z:0};
              else if(phase===1)input.x=t>=37&&t<68?1:0;
              else if(phase===2&&t>=38&&t<248){input.x=tank.z;input.z=-tank.x;}
              else if(phase===3&&t>=39&&t<70)input.x=1;
            }
            if(factory){
              const op=sim.expedition.operation,g=op.production.cycle;
              if(g?.kind==='batch'){
                const line=g.lines[wave===15?0:1];
                input.aim=hinge(g,line);
                input.fire=line.result==='pending'&&op.tick>=line.start+(wave===15?76:44);
              }
            }
            if(works){
              const t=sim.expedition.operation.tick+1;
              if(wave===35){
                input.z=t>=38&&t<=77?-1:0;
                input.fire=t>=225;
              }else{
                input.z=t>=81&&t<102?1:0;
                input.aim=t<81?generator:boiler;
                input.fire=t>12&&t<77||t>180&&t<270;
              }
            }
            if(mine){
              const t=sim.expedition.operation.tick+1;
              if(wave===55){
                input.fire=t===252||t>=336&&t<366;
                if(t<273)input.aim=relays[0];
              }else{
                input.x=t>=34&&tank.x<6.28?1:0;
                input.aim=t<280?anchors[0]:target??anchors[0];
                input.fire=t===168;
              }
            }
            if(polar){
              const t=sim.expedition.operation.tick+1;
              input.x=wave===45?(t>=43&&t<55?1:t>=169&&t<181?-1:0):t>=115&&t<138?1:0;
              input.fire=false;
            }
            if(melee){
              input.fire=false;
              if(wave!==20&&sim.elapsed>.82&&sim.elapsed<1.39)input.x=1;
            }
            sim.updateAll(1/60,new Map([[driver.id,input]]));
          }
          const events=sim.drainEvents();
          for(const event of events)if(event.target===driver.id)event.target=0;
          sim.inPlayer(driver,()=>{
            renderer.handle(events,sim);ui.handle(events,sim);
            renderer.render(sim,steps/60,0,[driver]);ui.update(sim,steps/60,renderer);ui.arrange(sim,renderer);
          });
        };
        return kinds;
      };
    },{launch,melee,ranged,factory,works,polar,mine});
    for(const [index,wave] of waves.entries()){
      const path=dir+'/'+mode+'-'+(launch?index:wave);
      mkdirSync(path,{recursive:true});
      const kinds=await page.evaluate(w=>window.scene(w),[wave,index]);
      if(stills){
        await page.evaluate(()=>window.advance(35));
        if(errors.length)throw Error(errors.join('\n'));
        await page.screenshot({path:path+'.jpg',type:'jpeg',quality:92});
        console.log(mode,wave,kinds.join('+'));continue;
      }
      for(let i=0;i<frames;i++){
        await page.evaluate(n=>window.advance(n),60/fps);
        if(errors.length)throw Error(errors.join('\n'));
        await page.screenshot({path:path+'/'+String(i).padStart(3,'0')+'.jpg',type:'jpeg',quality:88});
      }
      execFileSync('ffmpeg',['-loglevel','error','-y','-framerate',String(fps),'-i',path+'/%03d.jpg',
        '-frames:v',String(frames),'-c:v','libx264','-crf','19','-pix_fmt','yuv420p',path+'.mp4']);
      console.log(mode,wave,kinds.join('+'));
    }
    await page.close();
    if(stills)continue;
    const list=dir+'/'+mode+'.txt';
    writeFileSync(list,waves.map((w,i)=>"file '"+mode+"-"+(launch?i:w)+".mp4'").join('\n'));
    execFileSync('ffmpeg',['-loglevel','error','-y','-f','concat','-i',list,'-c','copy','-movflags','+faststart',dir+'/'+mode+'.mp4']);
  }
}finally{
  await browser?.close();
  await server.close();
}
