// Local only. Exercise the actual training screen, snapshot codec and client renderer.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from '@playwright/test';
import {createServer} from 'vite';

const dir='test-artifacts/campaign';
mkdirSync(dir,{recursive:true});
const server=await createServer({envFile:false,optimizeDeps:{entries:['qa-eclipse.html','index.html']},
  server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;
try{
  await server.listen();
  const url='http://127.0.0.1:'+server.httpServer.address().port+'/qa-eclipse.html';
  browser=await chromium.launch({channel:'chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  for(const phone of [false,true]){
    const mode=phone?'phone':'desktop',errors=[];
    const page=await browser.newPage({viewport:phone?{width:390,height:700}:{width:960,height:540},
      isMobile:phone,hasTouch:phone,reducedMotion:phone?'reduce':'no-preference'});
    page.on('pageerror',err=>errors.push(err.message));
    await page.goto(url+'?wave=25');
    await page.waitForSelector('#practice[open]');
    assert.equal(await page.locator('.practice-field select').count(),1);
    assert.equal(await page.locator('#practice-wave option').count(),67);
    const selected=page.locator('#practice-wave option:checked');
    assert.equal(await selected.textContent(),'Волна 25 · Северный порт');
    await page.selectOption('#practice-wave','45');
    assert.equal(await selected.textContent(),'Волна 45 · Полярная станция');
    await page.selectOption('#practice-wave','67');
    assert.equal(await selected.textContent(),'Волна 67 · Космодром');
    const disabled=page.locator('#practice-disabled select');
    assert.ok(await disabled.isVisible());
    assert.equal(await disabled.locator('option').count(),8);
    await disabled.selectOption('7');
    await page.selectOption('#practice-wave','65');
    assert.ok(!await disabled.isVisible());
    await page.click('[data-start=campaign]');
    await page.waitForFunction(()=>document.querySelector('#world-hint')?.textContent.includes('Диверсия'));
    await page.screenshot({path:dir+'/'+mode+'-65.png'});
    await page.keyboard.press('Escape');
    await page.waitForSelector('#practice[open]');
    const results=await page.evaluate(async()=>{
      const [{practiceCampaign},{HostSimulation},{NetworkGame},{pack,unpack},{GameRenderer},
        {validSnapshot,validCheckpoint}]=await Promise.all(
        ['qa-eclipse-scenario','net/host','network','net/codec','render','net/validation'].map(p=>import('/src/'+p+'.ts')));
      const {sim,driver}=practiceCampaign('assault',67);
      const host=new HostSimulation();
      host.context={matchId:'fixture',round:1,hostEpoch:1};host.sim=sim;
      const context={...host.context,battleMode:'coop',
        players:[{id:-1,skin:0,name:driver.name,role:'assault',present:true,connected:true,foreground:true}]};
      sim.spawnTimer=999;sim.obstacles=[];
      Object.assign(driver.tank,{x:0,z:9});
      sim.enemies.push(sim.createEnemy('citadel',{x:0,z:0}));
      sim.spawnIndex=1;sim.remainingToSpawn--;
      const client=new NetworkGame(null,'local',()=>0);
      client.id=driver.id;
      const surface=document.createElement('div');
      surface.style.cssText='position:fixed;inset:0;z-index:10000';
      document.body.append(surface);
      const renderer=new GameRenderer(surface);
      const read=()=>{
        const group=renderer.strikeView;
        return group?.root.visible?[group.marks,group.wash].map(m=>[m.count,
          ...m.instanceMatrix.array.slice(0,m.count*16),...m.instanceColor?.array.slice(0,m.count*3)??[]]):null;
      };
      const frames=[],core=sim.enemies[0];
      driver.shield=30;
      for(const step of [12,60,110,125,359,475,964,1057]){
        if(step===359)core.hp=core.maxHp*2/3;
        if(step===964)core.hp=core.maxHp/3;
        while(host.tick<step)host.step(host.tick*1000/60);
        const packet=unpack(pack(host.snapshot()));
        if(!validSnapshot(packet,context)||!validCheckpoint(unpack(pack(host.checkpoint())),context))
          throw Error('Invalid local campaign frame at '+step);
        client.state=packet.state;client.frames=[{at:0,state:packet.state}];client.snapshotAt=0;
        client.render(1/60);
        sim.inPlayer(driver,()=>renderer.render(sim,1/60,1,[driver]));
        const attack=sim.expedition.operation.attack;
        if(attack?.kind!==(step>=964?'ring':step>=359?'turn':'cross'))throw Error('Wrong Citadel attack '+step);
        if(!renderer.scene.getObjectByName('operation-citadel'))throw Error('Missing Citadel');
        const local=read();
        renderer.render(client.view,1/60,1,packet.state.players);
        frames.push({step,local,remote:read()});
      }
      const {systems}=await import('/src/launch-shape.ts');
      const {systemStrike}=await import('/src/launch.ts');
      const {sim:base,driver:scout}=practiceCampaign('assault',65);
      Object.assign(scout.tank,systems[0].panel);
      base.spawnTimer=999;
      host.sim=base;
      for(const step of [53,96,143,144]){
        while(base.expedition.operation.tick<step)base.updateAll(1/60,new Map());
        if(step===144)for(let j=0;j<4;j++)systemStrike(base,systems[0]);
        const packet=unpack(pack(host.snapshot()));
        if(!validSnapshot(packet,context)||!validCheckpoint(unpack(pack(host.checkpoint())),context))
          throw Error('Invalid panel state '+step);
        client.state=packet.state;client.frames=[{at:0,state:packet.state}];client.snapshotAt=0;client.render(1/60);
        const sites=()=>renderer.launchView.root.children.map(m=>[m.count,...m.instanceMatrix.array.slice(0,16*m.count)]);
        base.inPlayer(scout,()=>renderer.render(base,0,1,[scout]));
        const local=sites();
        renderer.render(client.view,0,1,packet.state.players);
        if(!local.length||JSON.stringify(sites())!==JSON.stringify(local))throw Error('Panel view diverged '+step);
      }
      const {GameAudio}=await import('/src/audio.ts');
      const audio=new GameAudio({muted:false,musicMuted:true,narratorMuted:true});
      if(!await audio.unlock())throw Error('Audio context unavailable');
      const {switches}=await import('/src/polar-shape.ts');
      const {rocket}=await import('/src/ranged-shape.ts');
      const mobile=innerWidth<500;
      if(mobile){renderer.quality.level=2;renderer.setMobile(true);}
      const {mill,panel}=await import('/src/works-shape.ts');
      const {anchors,relays}=await import('/src/mine-shape.ts');
      const {emptyInput}=await import('/src/simulation.ts');
      for(const wave of [3,5,18,20,6,9,10,24,25,27,15,30,35,40,45,50,55,60]){
        const mine=wave===55||wave===60;
        const polar=wave===45||wave===50;
        const works=wave===35||wave===40;
        const factory=wave===15||wave===30||wave===40;
        const ranged=!factory&&![3,5,18,20,35,60].includes(wave);
        const {sim,driver}=practiceCampaign('assault',wave);
        const saw=wave===3||wave===18;
        renderer.reset();host.sim=sim;host.tick=0;
        sim.spawnTimer=999;
        if(!mine&&!works&&!polar)sim.obstacles=[];
        driver.shield=works||polar?30:0;
        Object.assign(driver.tank,wave===60?{x:0,z:3.62}:wave===55?{x:0,z:5.35}:polar?switches[0]:wave===40?panel:wave===35?{x:9.48,z:2.65}:{x:0,z:ranged?8:saw?3.3:9});
        const enemy=sim.createEnemy(sim.wavePlan.bosses[0],wave===60?{x:0,z:10.08}:wave===55?{x:0,z:-3.42}:wave===45?{x:-2.75,z:11.18}:wave===50?{x:0,z:-5.35}:wave===40?mill:wave===35?{x:6.2,z:2.65}:{x:0,z:0});
        sim.enemies=[enemy];sim.spawnIndex=1;sim.remainingToSpawn--;
        if(wave>=18){enemy.hp*=.45;enemy.enraged=true;sim.expedition.operation.phase=2;}
        function inspect(){
          const group=factory?renderer.factoryWarning:ranged?renderer.rangedWarning:renderer.toolWarning,model=renderer.tanks.get(enemy.id);
          if(!model?.machine||model.body.name!=='operation-'+enemy.kind)throw Error('Missing '+enemy.kind);
          const marks=group.marks;
          const floor=mine||works||polar?(mine?renderer.mineView:works?renderer.worksView:renderer.polarView).root.children.filter(m=>m.isInstancedMesh).map(m=>[
            m.count,Array.from(m.instanceMatrix.array.slice(0,m.count*16)),Array.from(m.instanceColor.array.slice(0,m.count*3))
          ]):[];
          if(polar){
            const v=renderer.polarView;
            floor.push([v.wind.visible,v.wind.material.uniforms.wind.value,v.antenna.visible,v.antenna.rotation.y,
              v.lights.marks.count,...v.shafts.map(m=>m.visible)]);
          }
          const joints=[];
          if(factory)model.body.traverse(o=>{
            if(o!==model.body)joints.push([o.visible,o.position.toArray(),o.scale.toArray(),o.rotation.toArray()]);
          });
          return [group.root.visible,marks.count,Array.from(marks.instanceMatrix.array.slice(0,marks.count*16)),
            model.body.children.map(o=>[o.visible,o.position.toArray(),o.rotation.toArray()]),
            [...renderer.hazardViews.values()].map(g=>[g.position.toArray(),g.children.map(c=>c.scale.toArray())]),joints,floor];
        }
        for(const step of (mine?[35,90,91,122,145,184,211,229,254,255,270,351]:polar?[35,56,96,125,145,180,181,200,270,310,357]:factory?[14,35,54,130,151,180,181,226,316,370,405,480]:ranged?[14,35,56,68,95,125,155,200]:[12,35,95,125,170,200])){
          while(host.tick<step){
            if(!mine){host.step(host.tick*1000/60);continue;}
            const t=host.tick+1,input=emptyInput();
            input.aim=wave===60?anchors[0]:relays[0];
            input.x=wave===60&&t>=34&&driver.tank.x<6.28?1:0;
            input.fire=t===(wave===60?168:252);
            sim.updateAll(1/60,new Map([[driver.id,input]]));host.tick=t;
          }
          const packet=unpack(pack(host.snapshot()));
          if(!validSnapshot(packet,context)||!validCheckpoint(unpack(pack(host.checkpoint())),context))
            throw Error('Bad campaign frame '+wave+' / '+step);
          client.state=packet.state;client.frames=[{at:0,state:packet.state}];client.snapshotAt=0;
          client.render(1/60);
          // Freeze the cosmetic clock while rendering both sides of the same tick.
          renderer.clock=step/60;
          sim.inPlayer(driver,()=>{
            audio.handle(packet.events,sim);
            renderer.render(sim,0,1,[driver]);
          });
          const local=inspect();
          if(mine){
            if(!local[6].some(([count])=>count>0)||!renderer.mineView.root.visible)throw Error('Mine view missing');
            const w=sim.expedition.operation.mine;
            if(wave===55&&step===211&&sim.obstacles.filter(o=>o.id===750||o.id===751).length!==2)throw Error('Both walls expected');
            if(wave===55&&step===270&&w.lines[0]!==-1)throw Error('Relay did not disconnect');
            if(wave===60&&step===229&&(!(w.loads[0]>step)||w.rock!==2))throw Error('Missing rock warning');
            if(wave===60&&step===270&&(!(w.loads[0]<0)||Math.abs(enemy.hp/enemy.maxHp-.37)>.0001))throw Error('Wrong collapse');
          }
          if(wave===45&&step===125){
            const v=renderer.polarView;
            if(!v.wind.visible||v.lights.marks.count!==(mobile?14:21)||!v.shafts[0].visible||
              v.lights.marks.renderOrder>=renderer.rangedWarning.marks.renderOrder)throw Error('Missing light or wind');
          }
          if(wave===50&&step===200){
            const g=sim.expedition.operation.ranged;
            if(!g.orbital.returned||local[4].length!==6)throw Error('Missing redirected rockets');
            for(let i=0;i<6;i++){
              const q=rocket(g,i).point;
              if(!local[4].some(([[x,,z]])=>Math.hypot(q.x-x,q.z-z)<.001))throw Error('Bad lock');
            }
          }
          if(works&&(!local[6].some(([count])=>count>0)||!renderer.worksView.root.visible))throw Error('Missing industrial floor');
          if(wave===35&&step===200&&!sim.expedition.operation.works.jamUntil)throw Error('No beam');
          if(wave===40&&step===130&&!sim.expedition.operation.works.hotUntil)throw Error('No boiler');
          if(step===35&&(!local[0]||local[1]<3))throw Error('Missing warning');
          if(!polar&&enemy.kind==='hail'&&step===56&&local[4].length!==(wave===10?3:6))throw Error('Incorrect rocket marks');
          renderer.render(client.view,0,1,packet.state.players);
          const a=JSON.stringify(local),b=JSON.stringify(inspect());
          if(a!==b){
            let i=0;
            while(a[i]===b[i])i++;
            throw Error('Campaign views diverged '+wave+' / '+step+' '+a.slice(i-20,i+60)+' vs '+b.slice(i-20,i+60));
          }
        }
      }
      audio.reset();
      return frames;
    });
    for(const {step,local,remote} of results){
      assert.equal(!!local,step!==125);
      assert.deepEqual(local,remote);
    }
    assert.notDeepEqual(results[0].local,results[1].local);
    assert.notDeepEqual(results[1].local,results[2].local);
    assert.deepEqual(errors,[]);
    await page.close();
    console.log(mode,'training, melee, ranged, assembly, works, whiteout, radar, mine, Citadel and recovery passed');
  }
}finally{
  await browser?.close();
  await server.close();
}
