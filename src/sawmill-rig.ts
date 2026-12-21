import * as THREE from 'three';
import { clamp01, guiding, type Sweep } from './melee-shape';
import { miniature } from './miniature';

const links=new THREE.TorusGeometry(.118,.037,5,10);
const metal=new THREE.MeshStandardMaterial({color:0x9baabb,roughness:.39,metalness:.37});
const glow=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
const amber=0xffb623,ink=0x172331,steel=0x8795a2;

// All components hang off the same boom and spindle as the targetable disc.
export function millRig(body:THREE.Group,arm:THREE.Group,tool:THREE.Group,variant:number){
  const winch=miniature('mill/winch/'+variant,m=>{
    m.drum(ink,0,1.85,0,.61,.32,'y',18);
    m.drum(steel,0,2.03,0,.51,.08,'y',18);
    m.drum(ink,0,2.085,0,.37,.05,'y',16);
    for(let i=0;i<variant;i++)m.block(variant===3?0xff6333:amber,(i-(variant-1)/2)*.22,2.13,0,.12,.05,.44,.025);
    for(const x of [-1,1]){
      m.block(ink,x*1.22,1.26,0,.52,.19,1.32,.09,.04);
      for(let j=-2;j<=2;j++)m.block(amber,x*1.22,1.38,.24*j,.4,.05,.105,.015);
    }
  });
  body.add(winch);
  const lamps=variant===3?miniature('mill/tracking',m=>{
    for(const sign of [-1,1]){
      m.block(0xff4512,sign*1.2,1.42,.72,.5,.1,.13,.025);
      m.block(0xffeca1,sign*1.2,1.42,.91,.32,.1,.1,.02);
    }
  },glow):undefined;
  if(lamps)body.add(lamps);
  const rams=miniature('mill/rams',m=>{
    for(const x of [-.23,.23]){
      m.drum(steel,x,.03,.52,.058,.85,'z',8);
      m.drum(ink,x,.03,.26,.09,.38,'z',8);
      m.drum(amber,x,.03,.43,.095,.045,'z',8);
    }
  });
  arm.add(rams);
  const chain=new THREE.InstancedMesh(links,metal,52);
  for(let i=0;i<52;i++)chain.setColorAt(i,new THREE.Color(i%5?0xe8f6ff:amber));
  chain.frustumCulled=false;body.add(chain);
  const hinge=new THREE.Object3D();
  const hot=miniature('mill/teeth',m=>{
    for(let j=0;j<16;j++){
      const a=j*Math.PI/8,point=(da:number,r:number):[number,number,number]=>[Math.cos(a+da)*r,.083,Math.sin(a+da)*r];
      m.face(j%4?0xff5111:0xffdb66,point(.11,.55),point(.26,.63),point(.23,.89),point(0,.6));
    }
  },glow);
  tool.add(hot);
  const vents=miniature('mill/heat',m=>{
    for(const sign of [-1,1]){
      for(let j=0;j<5;j++)m.block(j%2?0xffcc47:0xff5d19,sign*1.22,1.39,(j-2)*.24,.39,.05,.08);
      m.drum(0xff6c13,sign*.88,1.78,-1.15,.106,.11,'y',10);
    }
  },glow);
  body.add(vents);
  const exhaust=miniature('mill/exhaust',m=>{
    for(const sign of [-1,1]){
      m.drum(0xff6415,sign*.88,.25,-1.15,.107,.52,'y',8);
      m.drum(0xffc445,sign*.88,.16,-1.15,.126,.34,'y',8);
    }
  },glow);
  exhaust.position.y=1.79;body.add(exhaust);
  return (m:Sweep|undefined,t:number,phase:number,redline:boolean,rpm:number,distance:number,reduced:boolean,death:number)=>{
    const loose=m?.mill.mode==='chain'&&distance>1.91;
    const run=m&&t>=m.fire&&t<m.end;
    if(lamps)lamps.visible=!death&&!!m&&guiding(m,t);
    const length=loose?distance-1.9:0;
    chain.count=loose?Math.min(52,Math.ceil(length/.26)):0;
    if(chain.count){
      const sin=Math.sin(arm.rotation.y),cos=Math.cos(arm.rotation.y);
      for(let i=0;i<chain.count;i++){
        const u=(i+.5)/chain.count,r=1.9+u*length;
        hinge.position.set(r*sin,arm.position.y-.1*u-Math.sin(u*Math.PI)*length*.021,r*cos);
        hinge.rotation.set(Math.PI/2,arm.rotation.y,0,'YXZ');
        hinge.rotateY(i%2 ? 0.6 : -.6);
        hinge.scale.set(.89,1.48,1);hinge.updateMatrix();chain.setMatrixAt(i,hinge.matrix);
      }
      chain.instanceMatrix.needsUpdate=true;
    }
    hot.rotation.y=rpm;
    hot.visible=!death&&(phase>.4||!!run);
    vents.visible=!death&&(redline||phase>.08);
    vents.scale.y=1+(redline&&!reduced ? 0.034*Math.abs(Math.sin(t*.24)) : 0);
    exhaust.visible=!death&&(redline||phase>0&&phase<1);
    exhaust.scale.y=reduced ? 0.6 : 0.8+.57*Math.sin(t*.56)**2;
    winch.position.y=phase*.08;
    rams.scale.y=1+phase*.38;
    if(death&&!reduced){
      tool.position.x+=2.6*death;
      tool.position.z+=1.75*death;
      tool.rotation.z=death*2.1;
      hot.visible=false;chain.count=0;
    }
    const travel=m?.mill.travel??0;
    const lean=run&&travel>1&&m?Math.sin(Math.PI*clamp01((t-m.fire)/(m.end-m.fire))):0;
    const home=m?.mill.home;
    const drift=m&&home&&run?((m.origin.x-home.x)*Math.cos(m.angle)-(m.origin.z-home.z)*Math.sin(m.angle)):0;
    body.rotation.z=reduced?0:-drift*.04+lean*(m?.mill.side??1)*.062+(redline?Math.sin(t*.54)*.013:0);
  };
}
