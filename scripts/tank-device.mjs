import {tankScene,moveFleet} from './tank-scene.mjs';

const get=selector=>document.querySelector(selector);
const panel=get('section'),status=get('output'),end=get('#end'),save=get('a'),report=get('pre');
const names={chase:'За танком',classic:'Классическая'};
let scene,running=false,start,last,until,nextUpdate,windowStart,windowEnd;
let samples=[],rows=[],frames=0,total=0;
const round=x=>Math.round(x*10)/10;

function record(){
  if(!samples.length)return;
  const sorted=samples.sort((a,b)=>a-b);
  const quantile=p=>round(sorted[Math.ceil(p*sorted.length)-1]);
  const {r}=scene,stats=r.stats();
  rows.push({camera:r.cameraMode,seconds:round((last-windowStart)/1000),
    frames:sorted.length,fps:round(sorted.length*1000/(last-windowStart)),
    p95:quantile(.95),p99:quantile(.99),max:round(sorted.at(-1)),over50:sorted.filter(v=>v>50).length,
    quality:r.quality.level,scale:stats.pixelRatio,calls:stats.drawCalls,triangles:stats.triangles,
    geometries:stats.geometries,textures:stats.textures,tanks:stats.tanks,vehicles:stats.vehicles});
  samples=[];
}
function finish(reason){
  if(!running)return;
  running=false;
  record();
  end.hidden=status.hidden=true;
  panel.hidden=false;
  get('p').textContent=reason;
  panel.querySelectorAll('button').forEach(b=>b.hidden=true);
  if(!rows.length)return;
  const result={version:get('h1').textContent,reason,width:innerWidth,height:innerHeight,
    dpr:devicePixelRatio,seconds:round((last-start)/1000),rows};
  report.textContent=['Камера · FPS · p95 / p99, мс',...rows.map(row=>
    names[row.camera]+' · '+row.fps+' · '+row.p95+' / '+row.p99)].join('\n');
  save.href=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}));
  save.hidden=false;
  panel.insertBefore(save,report);
}
function draw(now){
  if(!running)return;
  if(start===undefined){
    start=last=windowStart=now;
    until=start+total;
    windowEnd=start+30000;
    nextUpdate=start;
  }
  const interval=now-last;
  if(interval>0)samples.push(interval);
  last=now;
  const {r,s}=scene;
  if(now>=until){finish('Замер завершён. Для нового прогона перезагрузите страницу.');return;}
  if(now>=windowEnd){
    record();
    windowStart=now;windowEnd=now+30000;
    r.cameraMode=r.cameraMode==='classic'?'chase':'classic';
  }
  moveFleet(s,r,(now-start)*Math.PI/1000,Math.min(.1,interval/1000)||1/60);
  if(now>=nextUpdate){
    const fps=frames?Math.round(1000*samples.length/Math.max(1,now-windowStart)):0;
    status.textContent=names[r.cameraMode]+' · '+(fps||'…')+' FPS · '+Math.ceil((until-now)/1000)+' с';
    nextUpdate=now+1000;
  }
  frames++;
  requestAnimationFrame(draw);
}
function run(seconds){
  if(running)return;
  running=true;
  panel.hidden=true;end.hidden=status.hidden=false;
  status.textContent='Подготовка сцены…';
  total=seconds*1000;
  try{
    scene=tankScene(get('main'));
    scene.r.setMobile(true);
    scene.r.cameraMode='chase';
    scene.r.renderer.domElement.addEventListener('webglcontextlost',()=>finish('Потерян контекст WebGL. Замер прерван.'));
    requestAnimationFrame(draw);
  }catch{finish('Не удалось создать сцену. Проверьте поддержку WebGL 2.');}
}
for(const button of panel.querySelectorAll('button'))button.onclick=()=>run(Number(button.dataset.duration));
end.onclick=()=>finish('Тест остановлен вручную.');
document.addEventListener('visibilitychange',()=>{if(document.hidden)finish('При сворачивании тест прерван.');});
window.addEventListener('resize',()=>finish('Размер экрана изменился. Повторите замер.'));
window.addEventListener('error',()=>finish('Ошибка отрисовки. Тест прерван.'));
