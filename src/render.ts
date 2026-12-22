import { quarterAlert } from './quarter-alert';
import { districtSurface } from './district-height';
import { MineView } from './mine-view';
import {BattleDetails} from './battle-details';
import {overRiver} from './battle-contact';
import { repairStatus } from './siege-shape';
import { ORBIT as ARRIVAL, orbitAge } from './orbit';
import { stroke as transition } from './launch-sequence';
import { chassisHeight, pulseLight, pulsePass, safeGap } from './walker-shape';
import { PolarView } from './polar-view';
import { FoundryView } from './foundry-view';
import { buildFoundry } from './foundry-model';
import { MILL } from './foundry-shape';
import { WorksView } from './works-view';
import { ArsenalSmoke } from './arsenal-smoke';
import { buildArsenal } from './arsenal-model';
import { FIREBOX } from './factory-shape';
import { DOCK, dockFreight, freight } from './arsenal-shape';
import { buildFactory } from './factory-model';
import { FactoryWarning } from './factory-warning';
import { principalSize, excavatorWave, principalKind, sizes } from './boss-size';
import { buildGunner } from './ranged-model';
import { RACK, rangedKind } from './ranged-shape';
import { VISE, viseSpec, wing } from './vise-shape';
import { RangedWarning } from './ranged-warning';
import { artilleryPosition } from './artillery';
import { SquallRounds } from './squall-rounds';
import { rotarySpec } from './squall-shape';
import { borerShake } from './borer-camera';
import { buildMachine } from './melee-model';
import { borerCues as cue, breakerDeath, clamp01, toolKind } from './melee-shape';
import { MeleeWarning } from './melee-warning';
import { wreckActive, wreckTiming, type Operation } from './operation';
import { CoreWarning } from './core-warning';
import { buildCitadel } from './citadel-model';
import { LaunchView } from './launch-view';
import { launchField } from './arenas';
import { POLE } from './pole-shape';
import { HURRICANE, overheated, relative } from './hurricane-shape';
import { portContainer } from './hurricane-model';
import { depot,obstacleModel } from './arena-models';
import { KITS } from './career';
import { fury, type Role } from './roles';
import { FortressWaves } from './fortress-waves';
import { frontIntensity } from './fortress-front';
import { powerFields, RoleEffects } from './role-effects';
import { HangarView } from './hangar-view';
import { SectorView } from './sector-view';
import { SECTOR, sectorRadius, sectorWeather, STATION_STRUCTURES } from './sector';
import { RACE } from './race';
import { RaceView } from './race-view';
import { activeHoliday } from './holiday';
import { HolidayView } from './holiday-view';
import { buildHolidayScenery } from './holiday-scenery';
import { RaceBossView } from './race-boss-view';
import { isRaceBossKind } from './race-boss';
import { flightCount } from './artillery';
import { ArtilleryView } from './artillery-view';
import { RACE_DISTRICT_BOUNDS } from './race-map';
import { YardView } from './yard-view';
import { INTERCEPT } from './intercept';
import { fitHud } from './view';
import { aimsAtGround } from './evolutions';
import { buildTankModel,specializationModel, ventWarm, ventHot } from './tank-model';
import { HULL, PROJECTILE, enemyModelScale } from './tank-shape';
import { ShotTrails, type TrailShot } from './shot-trails';
import { SupportView } from './support-view';
import { textureCanvas } from './texture-canvas';
import type { ArenaFrame, ArenaMessage, ArenaThread } from './arena-thread';
import { ArenaScene, batchRigid, ParticleBatches } from './render-batches';
import { EclipseHazards } from './eclipse-hazards';
import { EclipseShots } from './eclipse-shots';
import type { Member } from './coop';
import { EclipseDarkness } from './eclipse-darkness';
import { EclipseWorld } from './eclipse-world';
import { COUNTDOWN, darkness, INTRO, isHidden, MIRRORS, seconds, SHADES } from './eclipse';
import { shadeModel } from './shade-model';
import { ELITES } from './expedition';

import { StreetView } from './street-view';
import { aimArea } from './skill-view';
import { canShift } from './tempest';
import { BlastMarks } from './blast-marks';
import { DistrictPreview, type NorthWorld } from './north-world';
import { Emitter, Exhaust, terrain } from './tank-exhaust';
import { TankAnimation, TrackBatches } from './tank-animation';
import { TankLod, desktopBudget } from './tank-lod';
import { MobileQuality } from './mobile-quality';
import { TankShadows } from './tank-shadows';
import { TankCondition } from './tank-condition';
import { MODULES } from './modules';
import { placeLootLabels, type LabelRect, type LootLabel } from './loot-labels';
import { addModuleParts } from './module-view';
import { armorHit, bossBlastAge, DamagePulse, hitFeedback, ShotFeedback } from './feedback';
import { ChaseHud } from './chase-hud';
import { friendlyDriver } from './chase-awareness';
import { alignToSurface, deckRise, markerHeight } from './crossing-height';
import { Suspension, DriveMotion, type DriveFrame } from './drive-motion';
import { DriveEffects, seatArtillery, suspendHull } from './drive-effects';
import { coverFade } from './cover-fade';
import { makePickup, updatePickup } from './pickup-view';
import { ARTILLERY_GUN, GUN, HEAVY_SHELL, isHeavyShell, isSniperLine, SNIPER } from './weapons';
import { SniperEffects } from './sniper-effects';
import { AimSector } from './aim-sector';
import * as THREE from 'three';
import { fortressPhase, stowTurret } from './fortress-view';
import { ArenaCamera, cameraFrame, projectPoint, groundPoint, stickDirection, viewWidth, type BattleCamera, type CameraMode } from './camera';
import { calculateLayout, type ArenaLayout } from './view';
import { SKINS } from './coop';
import { MotionFrames,turn } from './motion';
import { CONFIG as C, BALANCE as B, ENEMY_META, type EnemyKind } from './config';
import type { Simulation, Tank, Enemy, GameEvent, Point, Input } from './simulation';

const mat = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.84, ...extra });
const zoneEdge=new THREE.MeshBasicMaterial({color:0x074855,toneMapped:false});
const zoneOutline=new THREE.RingGeometry(.87,1.035,48);
const kitPaint=KITS.map(({color})=>mat(color));
const skinPaint=SKINS.map(s=>mat(s.color));
const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
const pineGeometry=new THREE.ConeGeometry(1,1,6);
const cylinderGeometry = new THREE.CylinderGeometry(1, 1, 1, 10);
const sphereGeometry = new THREE.IcosahedronGeometry(1, 0);
const heavyShellGeometry=new THREE.LatheGeometry([
  [0,-.5],[.71,-.5],[.88,-.36],[.88,-.27],[1,-.22],[1,.04],[.87,.2],[.54,.38],[.13,.49],[0,.5],
].map(([radius,z])=>new THREE.Vector2(radius,z)),12).rotateX(Math.PI/2);
const heavyShellColors=new Float32Array(heavyShellGeometry.attributes.position.count*3);
const shellCopper=new THREE.Color(0xf05728), shellBand=new THREE.Color(0xff9a4f), shellTip=new THREE.Color(0xffefb5);
for(let i=0;i<heavyShellGeometry.attributes.position.count;i++){
  const z=heavyShellGeometry.attributes.position.getZ(i);
  const color=z>.21?shellTip:z>-.27?shellBand:shellCopper;
  color.toArray(heavyShellColors,i*3);
}
heavyShellGeometry.setAttribute('color',new THREE.BufferAttribute(heavyShellColors,3));
const heavyShellMaterial=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
const ringGeometry = new THREE.RingGeometry(0.9, 1, 40);
const flagGeometry = new THREE.PlaneGeometry(1.9, 1.2, 10, 2);
const discGeometry = new THREE.CircleGeometry(1, 40);
const echoShield = new THREE.MeshBasicMaterial({color:0xff174a,wireframe:true,transparent:true,opacity:.32,depthWrite:false});
const shieldGeometry = new THREE.SphereGeometry(1.55, 16, 10);
const shieldMaterial = new THREE.MeshBasicMaterial({ color: 0x79ffe9, wireframe: true, transparent: true, opacity: 0.19, depthWrite: false });
const materials = {
  snow: mat(0xd9e9ec), edge: mat(0x71969e), concrete: mat(0x617783), metal: mat(0x273d49), black: mat(0x142730),
  wood: mat(0x96734d), stripe: mat(0xf4b65e), white: mat(0xe9f5ed), blue: mat(C.player.color), yellow: mat(C.lev.color), red: mat(0xc85650),
  glass: mat(0x83f3ed, { emissive: 0x65ded9, emissiveIntensity: 0.5 }),
};
const enemyPaint = Object.fromEntries(Object.entries(ENEMY_META).map(([k, v]) => [k, mat(v.color)])) as Record<EnemyKind, THREE.MeshStandardMaterial>;
const stationPaint = {
  road: mat(0x6e8797), asphalt: mat(0x526b79), garage: mat(0x557683),
  relay: mat(0x416474), ceramic: mat(0xdfad60), roof: mat(0xadc4ca),
  beacon: new THREE.MeshBasicMaterial({ color: 0xff6253, toneMapped:false }),
};
const sunTint = new THREE.Color(0xffedd3);
const burstTint=new THREE.Color(0xff7436),returnTint=new THREE.Color(0xb974ff);
const raceSunTints = [0xc1dbff,0xbad7ff,0xb0deff,0xcacff8].map(color=>new THREE.Color(color));
const raceSky = new THREE.Color(0x243b52);

function box(w: number, h: number, d: number, material: THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(boxGeometry, material); m.scale.set(w, h, d); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m;
}
function cylinder(r: number, h: number, material: THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(cylinderGeometry, material); m.scale.set(r, h, r); m.position.set(x, y, z); m.castShadow = true; return m;
}
function label(text: string, color = '#f0f8ef', bg = '#152735', width = 3.2, height = 0.75) {
  const canvas = textureCanvas(); canvas.width = 512; canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(3, 3, 506, 122, 20); ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.globalAlpha = 0.5; ctx.stroke(); ctx.globalAlpha = 1;
  ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const lines=text.split('\n');lines.forEach((line,i)=>{const size=lines.length>1?43:61;ctx.font=`800 ${size}px Arial`;const measured=ctx.measureText(line).width;if(measured>470)ctx.font=`800 ${Math.floor(size*470/measured)}px Arial`;ctx.fillText(line,256,lines.length>1?38+i*53:69);});
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true })); sprite.scale.set(width, height, 1); sprite.renderOrder = 5; return sprite;
}
function decal(text: string, w: number, d: number, color = '#728e96') {
  const canvas = textureCanvas(); canvas.width = 512; canvas.height = 128;
  const ctx = canvas.getContext('2d')!; ctx.fillStyle = color; ctx.font = '900 95px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 256, 67, 480);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false })); mesh.rotation.x = -Math.PI / 2; mesh.position.y = 0.018; return mesh;
}
type MachineView=ReturnType<typeof buildMachine|typeof buildGunner|typeof buildFactory|
  typeof buildArsenal|typeof buildFoundry|typeof buildCitadel>;
interface TankView {
  mount?:Pick<ReturnType<typeof buildTankModel>,'flex'|'barrel'|'second'>;
  turretYaw?:number;
  flex?:number;
  emitter:Emitter;
  suspension?:Suspension;
  motion?:TankAnimation;
  setDetail?:ReturnType<typeof buildTankModel>['setDetail'];
  tracks?:THREE.Mesh;
  machine?:MachineView;
  lastEnemy?:Enemy;
  retired?:number;
  form?:number;
  animateShade?:ReturnType<typeof shadeModel>;
  kind:EnemyKind;
  kit:number;
  vents?:THREE.Mesh;
  condition:TankCondition;
  root: THREE.Group;
  body: THREE.Group;
  turret: THREE.Group;
  gun: THREE.Group;
  powerGuns: THREE.Group;
  shield: THREE.Mesh;
  health: THREE.Mesh;
  warning: THREE.Mesh;
  label?: THREE.Sprite;
  appearance?:string;
}
interface PickupNotice { sprite: THREE.Sprite; life: number; baseY: number; }
interface Particle { mesh: THREE.Mesh; vx: number; vy: number; vz: number; life: number; max: number; size: number; bossAt?:number; mode: 'spark' | 'smoke' | 'fire' | 'ring' | 'debris' | 'streak' | 'plate'; }

export class GameRenderer {
  renderer: THREE.WebGLRenderer; scene = new ArenaScene(); camera: BattleCamera;
  cameraMode:CameraMode='chase';
  private tanks = new Map<number, TankView>(); private bulletViews = new Map<number, THREE.Mesh>(); private portalViews = new Map<number, THREE.Group>();
  private supportView=new SupportView();private installFlash=new Map<number,number>();
  skillPreview?:{x:number;z:number};
  private skillAim?:Point;
  private chaseYaw?:number;
  setAim(player:Point,input:Pick<Input,'aim'>){
    this.skillAim=input.aim;
    // Measure from the same position used to build the target, before driving
    // or network reconciliation changes it during this frame.
    this.chaseYaw=this.cameraMode==='chase'?Math.atan2(input.aim.x-player.x,input.aim.z-player.z):undefined;
  }
  private readonly squallRounds=new SquallRounds();
  private aimSector = new AimSector(); private shotTrails=new ShotTrails(); aiming=false; aimAllowed=false;
  kit=0;
  private previewKit=-1;
  private details=new BattleDetails(this.scene);
  private crew:readonly Member[]=[];
  private roleEffects=new RoleEffects(this.scene);
  private fortressWaves=new FortressWaves(this.scene);
  private previewRole?:Role;
  private preview?:TankView;private previewSkin=-1;private previewRect?:DOMRect;
  private readonly showroom = new HangarView();
  private ownShotMaterial = new THREE.MeshBasicMaterial({ color: 0x89fff1, toneMapped: false });
  private coopWorld = new THREE.Group();
  private yardWorld = new THREE.Group();
  private sectorWorld = new THREE.Group();
  private raceView?: RaceView;
  private holidayView:HolidayView;
  private raceBossViews=new Map<number,RaceBossView>();
  private artilleryView=new ArtilleryView();
  private sectors?:SectorView;
  private stationDish?: THREE.Group;
  private yard?:YardView;
  private obstacleViews = new Map<number, THREE.Group>(); private obstacleSignature = '';
  private particles: Particle[] = []; private particleMat = mat(0xffb349, { emissive: 0xff9529, emissiveIntensity: 0.4 });
  private shotMaterial = new THREE.MeshBasicMaterial({ color: 0xffe5a4 }); private enemyShotMaterial = new THREE.MeshBasicMaterial({ color: 0xff594e }); private powerShotMaterial = new THREE.MeshBasicMaterial({ color: 0x91fff5 });
  private treadColor=new THREE.Color(0x292c30);
  private trackMesh: THREE.InstancedMesh; private trackIndex = 0; private trackTimer = 0; private exhaust=new Exhaust(this.scene);
  private printTime=new THREE.InstancedBufferAttribute(new Float32Array(C.limits.tracks),1);
  private printClock={value:0};
  private scratch = new THREE.Object3D(); private auroras: THREE.Mesh[] = [];
  private doorLeft: THREE.Mesh; private doorRight: THREE.Mesh; private clock = 0;
  private particlePool: THREE.Mesh[] = [];
  private steamMat = new THREE.MeshBasicMaterial({color:0xdafaff,transparent:true,opacity:.53,depthWrite:false,toneMapped:false});
  private smokeMat = new THREE.MeshBasicMaterial({ color: 0x50616a, transparent: true, opacity: 0.36, depthWrite: false });
  private fireMat = new THREE.MeshBasicMaterial({ color: 0xffd66e, transparent: true, opacity: 0.85, depthWrite: false });
  private flameMat = new THREE.MeshBasicMaterial({ color: 0xff6824, transparent:true, opacity:.84, depthWrite:false, toneMapped:false });
  private ringMat = new THREE.MeshBasicMaterial({ color: 0xffa951, transparent: true, opacity: 0.65, side: THREE.DoubleSide, forceSinglePass:true, depthWrite: false });
  private clusterArea = new THREE.MeshBasicMaterial({color:0xffbd39,transparent:true,opacity:.11,depthWrite:false,toneMapped:false});
  private dangerEdge = new THREE.MeshBasicMaterial({color:0xff4731,transparent:true,opacity:.97,depthWrite:false,toneMapped:false});
  private warningMat = new THREE.MeshBasicMaterial({ color: 0xff4947, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false });
  private zoneMat = new THREE.MeshBasicMaterial({ color: 0x55efd7, transparent: true, opacity: 0.2, side: THREE.DoubleSide, forceSinglePass:true, depthWrite: false });
  private zoneRingMat = new THREE.MeshBasicMaterial({ color: 0x57ffda, side: THREE.DoubleSide, toneMapped:false });
  private mineView?:MineView;
  private polarView?:PolarView;
  private worksView?:WorksView;
  private foundryView?:FoundryView;
  private arsenalSmoke?:ArsenalSmoke;
  private factoryWarning?:FactoryWarning;
  private rangedWarning?:RangedWarning;
  private slug=new THREE.MeshBasicMaterial({color:0xffb331,toneMapped:false});
  private countdown=new THREE.MeshBasicMaterial({color:0xfff7a1,transparent:true,depthWrite:false,depthTest:false,toneMapped:false});
  private missileShadow=new THREE.MeshBasicMaterial({color:0x2a1523,transparent:true,opacity:.67,depthWrite:false});
  private toolWarning?:MeleeWarning;
  private strikeView?:CoreWarning;
  private launchView?:LaunchView;
  private hazardViews = new Map<number, THREE.Group>(); private pickupViews = new Map<number, THREE.Group>();
  private flag?: THREE.Mesh; private flagCloth = this.makeFlagMaterial(); private pickupNotices: PickupNotice[] = [];
  private zone?: THREE.Group; private zoneName = ''; private shake = 0;
  private delayedBlasts: { at: Point; delay: number; boss?:boolean }[] = [];
  private get chaseEffects(){return !this.reducedMotion&&(this.remoteCamera?'fov' in this.remoteCamera:this.cameraMode==='chase');}
  private reducedMotion = typeof window!=='undefined'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private damagePulse=new DamagePulse();
  private shots=new ShotFeedback();
  private bossBlastLeft=0;
  private blastFraming=0;
  get showingBossBlast(){return this.bossBlastLeft>0;}
  private chaseHud?:ChaseHud;
  get awareness(){return this.chaseHud?.state;}
  private hitMarker?:HTMLDivElement;
  private clearHitMarker(){
    this.hitMarker?.remove();
    this.hitMarker=undefined;
  }
  get damageOpacity(){return this.damagePulse.edge * (this.reducedMotion ? 0.5 : 1);}
  private mobile = typeof window==='undefined'||window.matchMedia('(pointer: coarse)').matches;
  private marks=new BlastMarks();
  private streets=new StreetView();
  private north?:NorthWorld;
  private districtPreview=new DistrictPreview();
  private shaderQueue:THREE.Mesh[]=[];
  private pendingPrograms:THREE.WebGLProgram[]=[];
  private shaderScene?:'lobby'|'battle';
  private activeDistrict?:NorthWorld['id'];
  private surface:ReturnType<typeof districtSurface>;
  private elevation(p:Point){return this.surface?.(p.x,p.z)??0;}
  private hangarBuilding=depot();
  private floodlights:THREE.Mesh[]=[];
  private eclipseWorld?:EclipseWorld;
  private blindness?:EclipseDarkness;
  private litShots=new Map<THREE.Material,THREE.Material>();
  private eclipseShots=new EclipseShots(this.scene);
  private sniperEffects=new SniperEffects(this.scene);
  private eclipseHazards=new EclipseHazards(this.scene);
  private sky=new THREE.HemisphereLight(0xccefff,0x678493,2.4);
  private festive=new THREE.Group();
  private quality=new MobileQuality();
  private readonly runningGear=new TrackBatches(this.scene);
  private readonly tankLod=new TankLod();
  private tankShadows?:TankShadows;
  private get simplified(){return this.mobile&&this.quality.simplified;}
  private previewTime=1;
  private idleTime=1;
  private effects=new ParticleBatches(this.scene,C.limits.particles);
  private sunlight!: THREE.DirectionalLight;
  private cameraRig!: ArenaCamera;
  private motion = new MotionFrames();
  private driveMotion=new DriveMotion();
  private driveEffects?:DriveEffects;
  drive?:DriveFrame;
  private insetProbe?: HTMLDivElement;
  private host?:HTMLElement;
  private remoteRatio=1;
  private remoteCamera?:ArenaFrame['camera'];
  thread?:ArenaThread;
  layout: ArenaLayout = calculateLayout(1,1,false);
  readonly hudExclusions:LabelRect[]=[];
  constructor(target:HTMLElement|OffscreenCanvas) {
    const canvas='append' in target?undefined:target;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    if('append' in target)this.host=target;
    else this.quality.level=1;
    this.updatePixelRatio();
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.15;
    if(this.host){
      this.renderer.domElement.setAttribute('aria-label', 'Снежная танковая арена. На компьютере используйте WASD и мышь.');
      this.host.append(this.renderer.domElement);
      this.insetProbe=document.createElement('div'); this.insetProbe.setAttribute('aria-hidden','true');
      this.insetProbe.style.cssText='position:absolute;visibility:hidden;pointer-events:none;padding:var(--safe-top,8px) var(--safe-right,16px) var(--safe-bottom,14px) var(--safe-left,16px)';
      this.host.append(this.insetProbe);
    }
    this.scene.add(this.supportView.root,this.streets.root);
    this.camera = new THREE.OrthographicCamera(-35, 35, 20, -20, 0.1, 180); this.camera.position.set(29, 43, 34); this.camera.lookAt(0, 0, 0); this.cameraRig = new ArenaCamera(this.camera);
    this.scene.add(this.sky);
    const light = new THREE.DirectionalLight(0xffedd3, 3.1); light.position.set(-15, 28, 9); light.castShadow = true;
    this.sunlight = light; light.shadow.mapSize.set(this.mobile ? 1024 : 2048, this.mobile ? 1024 : 2048); light.shadow.camera.left = -30; light.shadow.camera.right = 30; light.shadow.camera.top = 25; light.shadow.camera.bottom = -25; light.shadow.normalBias = 0.035; light.shadow.bias = -0.0002; this.scene.add(light);
    this.scene.fog = new THREE.FogExp2(0x5a7e91, 0.004);
    this.scene.add(this.coopWorld,this.yardWorld,this.sectorWorld,light.target);
    this.scene.add(this.marks.mesh,this.marks.craters);
    this.buildWorld();
    this.buildYard();
    this.buildStation();
    this.scene.add(this.aimSector.root,this.squallRounds.root,this.shotTrails.root,this.artilleryView.root);
    const hangar = new THREE.Group(); hangar.position.set(0, 0, 13.6);
    hangar.add(this.hangarBuilding);
    this.doorLeft = box(2.9, 2.8, 0.2, materials.metal, -1.48, 1.4, -1.5); this.doorRight = box(2.9, 2.8, 0.2, materials.metal, 1.48, 1.4, -1.5); hangar.add(this.doorLeft, this.doorRight);
    const sign = label('АНГАР 67', '#ffca77', '#1a3441', 4.2, 0.8); sign.renderOrder=2;sign.position.set(0, 4.05, 0); hangar.add(sign); this.coopWorld.add(hangar);
    this.trackMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry().rotateX(-Math.PI/2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite:false, opacity: 0.45 }), C.limits.tracks);
    this.trackMesh.geometry.setAttribute('printed',this.printTime);
    (this.trackMesh.material as THREE.Material).onBeforeCompile=shader=>{
      shader.uniforms.printClock=this.printClock;
      shader.vertexShader='attribute float printed; uniform float printClock; varying float ink67;\n'+
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nink67=1.-smoothstep(1.,4.,printClock-printed);');
      shader.fragmentShader='varying float ink67;\n'+shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a*=ink67;');
    };
    this.trackMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.trackMesh.frustumCulled = false; this.clearTracks(); this.scene.add(this.trackMesh);
    batchRigid(this.coopWorld,new Set<THREE.Object3D>([this.doorLeft,this.doorRight]),true);
    batchRigid(this.yardWorld,new Set(),true);
    batchRigid(this.sectorWorld,new Set([this.stationDish]),true);
    this.coopWorld.add(this.festive);buildHolidayScenery(this.festive,'coop');
    buildHolidayScenery(this.sectorWorld,'sector');
    this.holidayView=new HolidayView();
    this.scene.add(this.holidayView.root);
    if(!this.host)this.applyQuality();
    this.resize();
  }
  clearTracks() { this.trackMesh.count=0;this.trackIndex=0;this.exhaust.clear(); }
  private buildWorld() {
    this.coopWorld.add(box(39.4, 1, 31.4, materials.edge, 0, -0.7), box(39.1, 0.35, 31.1, materials.snow, 0, -0.2));
    const sector = decal('СЕКТОР 67', 8, 1.5); sector.position.set(-0.5, 0.015, 2.9); this.coopWorld.add(sector);
    const arrow = decal('▲  ▲  ▲', 4, 0.6, '#ab9270'); arrow.position.set(0, 0.022, 9.5); this.coopWorld.add(arrow);
    for (let x = -18; x <= 18; x += 3) for (const z of [-15.1, 15.1]) {
      if (z > 0 && Math.abs(x) < 5) continue;
      this.coopWorld.add(box(0.15, 0.8, 0.15, materials.metal, x, 0.4, z), box(2.8, 0.08, 0.08, materials.metal, x + 1.4, 0.65, z));
    }
    for (let z = -13.5; z < 15; z += 3) for (const x of [-19.1, 19.1]) this.coopWorld.add(box(0.15, 0.8, 0.15, materials.metal, x, 0.4, z), box(0.08, 0.08, 2.8, materials.metal, x, 0.65, z + 1.4));
    for (const [x, z, scale] of [[-23,-13,1.4],[-22,-8,1],[-24,1,1.2],[-22,9,1.1],[-18,-20,1.4],[-12,-21,1],[-4,-22,1.3],[4,-21,1.2],[15,-20,1.5],[23,-12,1.25],[24,-3,1],[23,6,1.3],[-13,19,1],[13,19,1.1]]) this.tree(x, z, scale);
    for (let i = 0; i < 11; i++) {
      const mountain = new THREE.Mesh(new THREE.ConeGeometry(6 + i % 3, 7 + i % 4 * 2, 5), mat(i % 2 ? 0x507380 : 0x7898a2));
      mountain.position.set(-44 + i * 8, 0.5, -37 - i % 3 * 2); mountain.rotation.y = i; this.coopWorld.add(mountain);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(2.8, 3.4, 5), materials.snow); cap.position.copy(mountain.position); cap.position.y += 3.5 + i % 4; cap.rotation.y = i; this.coopWorld.add(cap);
    }
    for (let j = 0; j < 3; j++) {
      const positions: number[] = [], indices: number[] = [];
      for (let i = 0; i <= 40; i++) { const s = -40 + i * 2, x = -14 + s * 0.761 - j, z = -17 - s * 0.649 - j, y = 0.5 + Math.sin(i * 0.19 + j) * 1.2 + j * 1.2; positions.push(x, y, z, x, y + 2.6, z); if (i < 40) { const n = i * 2; indices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2); } }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); geo.setIndex(indices);
      const ribbon = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: [0x61e4bb, 0x75c3ef, 0xac94e4][j], transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false })); this.auroras.push(ribbon); this.coopWorld.add(ribbon);
    }
    for (const x of [-17, 17]) for (const z of [-12.5, 12.5]) {
      const lamp=box(0.75, 0.22, 0.4, materials.glass, x, 4.5, z);
      this.floodlights.push(lamp);
      this.coopWorld.add(cylinder(0.12, 4.5, materials.metal, x, 2.25, z),lamp);
    }
  }
  private buildYard() {
    const {halfWidth,halfDepth}=INTERCEPT.arena;
    this.yardWorld.add(
      box(halfWidth*2+1.4,1,halfDepth*2+1.4,materials.edge,0,-.7),
      box(halfWidth*2+36,.1,halfDepth*2+32,materials.edge,0,-1.23),
    );
    const markings=mat(0x536d78);
    for (let x=2-halfWidth;x<halfWidth;x+=4) for(const z of [-halfDepth,halfDepth]){
      this.yardWorld.add(box(.18,1,.18,materials.metal,x,.5,z),box(3.9,.12,.1,materials.metal,x,.75,z));
    }
    for(const exit of INTERCEPT.exits){
      const base = new THREE.Group();base.position.set(exit.x,.07,exit.z);
      const ring = new THREE.Mesh(ringGeometry,this.zoneRingMat);ring.rotation.x=-Math.PI/2;ring.scale.setScalar(INTERCEPT.gateRadius);
      base.add(ring,box(.16,.04,3,markings),box(3,.04,.16,markings));
      const sign = label(exit.name.toUpperCase(),'#adffdd','#163c44',3.3,.7);sign.position.y=2.2;base.add(sign);
      this.yardWorld.add(base);
    }
    this.yardWorld.visible=false;
  }
  private buildStation() {
    const {halfWidth,halfDepth}=SECTOR.arena;
    this.sectorWorld.add(
      box(halfWidth*2+1.4,1,halfDepth*2+1.4,materials.edge,0,-.7),
      box(halfWidth*2+1,.35,halfDepth*2+1,materials.snow,0,-.2),
      box(halfWidth*2+28,.1,halfDepth*2+28,materials.edge,0,-1.23),
      box(56,.024,7.2,stationPaint.road,0,-.013,7),
      box(7.4,.025,37,stationPaint.road,0,-.012,-1.5),
    );
    for(let x=-28;x<=28;x+=4){
      this.sectorWorld.add(box(1.7,.02,.1,materials.snow,x,.012,7));
      for(const z of [-halfDepth,halfDepth])this.sectorWorld.add(
        box(.15,1.05,.15,materials.metal,x,.52,z),
        box(3.9,.12,.09,materials.metal,x+1.8,.78,z),
      );
    }
    const names=decal('РАДИОСТАНЦИЯ 67',12,1.6,'#355260');
    names.position.set(0,.026,16.5);this.sectorWorld.add(names);
    for(const point of SECTOR.sites){
      this.sectorWorld.add(box(7.7,.035,7.7,stationPaint.asphalt,point.x,.009,point.z));
      const tag=decal(point.name.toUpperCase(),6.2,.95,'#edfaf6');
      tag.position.set(point.x,.035,point.z+3.15);this.sectorWorld.add(tag);
    }
    for(const structure of STATION_STRUCTURES)this.buildStationStructure(structure);
    this.sectorWorld.visible=false;
  }

  private buildStationStructure(structure: typeof STATION_STRUCTURES[number]) {
    const {x,z,w,d,model}=structure;
    const group=new THREE.Group();group.position.set(x,0,z);this.sectorWorld.add(group);
    if(model==='mast'){
      group.add(box(w,.56,d,materials.concrete,0,.26),box(w+.1,.12,d+.1,materials.snow,0,.6));
      const xLeg=w/2-.45, zLeg=d/2-.45;
      for(const x of [-xLeg,xLeg])for(const z of [-zLeg,zLeg])group.add(box(.2,8.5,.2,materials.metal,x,4.7,z));
      for(const z of [-zLeg,zLeg])for(let row=0;row<3;row++){
        const angle=Math.atan2(2*xLeg,2.4);
        const brace=box(.13,Math.hypot(2*xLeg,2.4),.15,materials.metal,0,1.6+row*2.4,z);
        brace.rotation.z=row%2?angle:-angle;
        group.add(brace,box(w-.45,.11,.14,materials.metal,0,2.8+row*2.4,z));
      }
      group.add(box(w-.25,.25,d-.25,materials.metal,0,8.5),cylinder(.075,1.2,materials.white,0,9.1),cylinder(.16,.18,stationPaint.beacon,0,9.75));
      this.stationDish=new THREE.Group();this.stationDish.position.set(0,7.65,.28);
      const dish=new THREE.Mesh(new THREE.SphereGeometry(1.48,20,10,0,Math.PI*2,0,Math.PI*.42),materials.snow);
      dish.rotation.x=Math.PI*.62;dish.castShadow=true;
      this.stationDish.add(dish,cylinder(.075,1.25,materials.metal,0,-.43,.88));
      group.add(this.stationDish);
    }else if(model==='garage'){
      group.add(box(w,2.35,d,stationPaint.garage,0,1.17),box(w+.18,.24,d+.23,materials.snow,0,2.44));
      for(const door of [-1,0,1]){
        const cx=door*w*.29;
        group.add(box(w*.24,1.84,.12,materials.metal,cx,.95,d/2+.065),
          box(w*.24,.09,.04,stationPaint.roof,cx,.73,d/2+.14),
          box(w*.24,.09,.04,stationPaint.roof,cx,1.2,d/2+.14));
      }
    }else if(model==='transformer'){
      group.add(box(w,.55,d,materials.concrete,0,.26),box(w,1.12,d,stationPaint.relay,0,1.1),box(w+.08,.16,d+.08,stationPaint.roof,0,1.73));
      for(const x of [-w*.32,0,w*.32]){
        group.add(cylinder(.13,.85,materials.metal,x,2.07,-d*.22));
        for(const y of [1.95,2.13,2.31])group.add(cylinder(.28,.11,stationPaint.ceramic,x,y,-d*.22));
        group.add(box(.55,.38,.07,materials.stripe,x,1.25,d/2+.043));
      }
    }else{
      const height=model==='relay'?1.5:1.04;
      group.add(box(w,height,d,model==='relay'?stationPaint.relay:materials.concrete,0,height/2),box(w+.1,.14,d+.16,materials.snow,0,height+.06));
      if(model==='relay'){
        group.add(box(w*.62,.58,.08,materials.glass,0,.84,d/2+.05),cylinder(.05,1.1,materials.metal,w*.32,height+.55));
      }else{
        for(let x=-w/2+.35;x<w/2;x+=.64)group.add(box(.31,.18,.05,materials.stripe,x,.64,d/2+.04));
      }
    }
  }

  private tree(x: number, z: number, scale: number) {
    const g = new THREE.Group(); g.position.set(x, -0.4, z); g.scale.setScalar(scale); g.add(cylinder(0.18, 1.5, materials.wood, 0, 0.5));
    for (let i = 0; i < 3; i++) { const mesh = new THREE.Mesh(pineGeometry, mat(0x3b6468)); mesh.scale.set(1.4-i*.3,2.2-i*.3,1.4-i*.3); mesh.position.y = 1.5 + i * 0.8; mesh.castShadow = true; g.add(mesh); const snow = new THREE.Mesh(pineGeometry, materials.snow); snow.scale.set(1.23-i*.3,1.8-i*.3,1.23-i*.3); snow.position.y = mesh.position.y + 0.3; g.add(snow); }
    this.coopWorld.add(g);
  }
  private makeTank(id: number, kind: EnemyKind = 'light', info?:Tank,register=true,kit=0,form=0,op?:Operation,splitTracks=false): TankView {
    const root=new THREE.Group(),friendly=id<2;
    const paint=info?.skin!==undefined?skinPaint[info.skin]:id===0?materials.blue:id===1?materials.yellow:enemyPaint[kind];
    const shade=(info as Enemy|undefined)?.shade;
    const echo=shade?.type==='echo';
    const machine=op&&kind==='citadel'?buildCitadel():op&&kind==='factory'?(op.foundry?buildFoundry():op.arsenal?buildArsenal():buildFactory()):op&&toolKind(kind)?buildMachine(kind,op.variant):op&&rangedKind(kind)?buildGunner(kind,op.variant):undefined;
    const model=machine??buildTankModel(kind,friendly||echo,paint,kit,!register,info?.role,splitTracks);
    const tracks='tracks' in model?model.tracks:undefined;
    const motion=tracks?new TankAnimation():undefined;
    if(tracks&&motion){
      // Retain the suspension transform, draw via the shared LOD batch.
      tracks.visible=false;
      root.add(tracks);
    }
    const {body,turret,gun,powerGuns}=model,vents=shade?undefined:model.vents;
    // Start at the actual heading. Smoothing from zero would leave two
    // semicircular track marks under a stationary tank after every spawn.
    if(info&&friendly)body.rotation.y=info.bodyAngle??0;
    if(friendly){body.name='tank-chassis-'+id;turret.name='tank-turret-'+id;}
    if(form&&info?.role&&info.kit?.spec!==undefined)
      turret.add(specializationModel(info.role,info.kit.spec,form>4?3:form>2?2:1));
    const animateShade=shade&&shadeModel(shade.type,body,turret,gun);
    root.add(body,turret);
    const shield = new THREE.Mesh(shieldGeometry, shieldMaterial); shield.position.y = 0.7; shield.visible = false; root.add(shield);
    const health = box(1.3, 0.08, 0.08, materials.red, 0, machine?4.25:2.1, 0); health.visible = false; root.add(health);
    const warning = new THREE.Mesh(ringGeometry, this.ringMat); warning.rotation.x = -Math.PI/2; warning.position.y = 0.1; warning.scale.setScalar(1.5); warning.visible = false; root.add(warning);
    let tag: THREE.Sprite | undefined;
    if (friendly && !info?.displayName) { tag = label(id === 0 ? C.player.name : C.lev.name, id === 0 ? '#b9f5ff' : '#ffdb83', '#173242', id === 0 ? 2.5 : 2.75, 0.58); tag.position.y = 2.25; root.add(tag); }
    const elite=(info as Enemy|undefined)?.elite;
    if(shade&&info&&(echo||ENEMY_META[kind].tier==='regular'&&shade.type!=='spawn')){
      tag=label(echo?info.displayName??'Двойник':SHADES[shade.type].name,'#ffe0bd','#510c20',echo?5.1:2.8,echo?1.25:.82);
      tag.position.y=2.65;root.add(tag);
    }else if(!friendly&&kind==='dockBomb'){
      tag=label('КАМИКАДЗЕ','#fff3cf','#961d14',3.94,.92);
      tag.position.y=2.87;tag.visible=false;root.add(tag);
    }else if(!friendly&&elite){
      const {name,color}=ELITES[elite];
      tag=label(name,'#'+color.toString(16).padStart(6,'0'),'#182131',2.45,.7);
      tag.position.y=2.7;root.add(tag);
    }
    if(id===1)root.scale.setScalar(GUN.levScale);
    else if(!friendly&&op&&principalKind(kind)&&!machine){
      const {radius,height}=sizes[kind];root.scale.set(radius,height,radius);
    }else if(!friendly&&!machine)root.scale.setScalar(enemyModelScale(kind));
    if((friendly||echo)&&info?.modules?.length)addModuleParts(info.modules,body,turret,gun,powerGuns);
    const chassis=machine&&'hull' in machine&&machine.hull instanceof THREE.Group?machine.hull:body;
    this.scene.add(root);
    const view:TankView={
      mount:'flex' in model?model:undefined,
      emitter:new Emitter(),suspension:tracks?new Suspension():undefined,motion,
      setDetail:'setDetail' in model?model.setDetail:undefined,tracks,machine,form,animateShade,kind,kit,vents,
      condition:new TankCondition(root,chassis,turret),root,body,turret,gun,powerGuns,shield,health,warning,label:tag,
      appearance:`${info?.skin}:${info?.displayName}:${info?.role??''}:${info?.modules?.join(',')??''}`
    };
    if(register)this.tanks.set(id,view);
    return view;
  }
  hangar(skin:number,rect?:DOMRect,role?:Role){
    const changed=!!rect!==!!this.previewRect;
    this.previewRect=rect;
    if(changed)this.updatePixelRatio();
    if(!rect || skin===this.previewSkin&&this.kit===this.previewKit&&role===this.previewRole)return;
    this.previewRole=role;
    this.previewKit=this.kit;
    if(this.preview)this.disposeGroup(this.preview.root);
    this.preview=this.makeTank(0,'light',{skin,role,displayName:'preview'} as Tank,false,this.kit);
    this.preview.root.position.y=-.09;
    this.preview.turret.rotation.y=.17;
    this.showroom.scene.add(this.preview.root);
    this.previewSkin=skin;this.previewTime=1;
  }
  setMobile(enabled: boolean) {
    if(!enabled)this.thread?.stop();
    this.mobile = enabled;
    if(!enabled)this.clearPreparation();
    this.quality.resetSamples();
    this.applyQuality();
    this.resize();
  }
  private updatePixelRatio(){
    const cap=this.mobile?(this.previewRect?1.25:this.quality.scale):1.75;
    const ratio=Math.min(this.host?devicePixelRatio:this.remoteRatio,cap);
    if(this.renderer.getPixelRatio()!==ratio)this.renderer.setPixelRatio(ratio);
  }
  private applyQuality(){
    this.updatePixelRatio();
    // Only the arena light changes. The hangar has its own light and shadow map.
    this.sunlight.castShadow=!this.simplified;
    const shadow=this.sunlight.shadow,size=this.mobile?1024:2048;
    if(this.simplified||shadow.mapSize.x!==size){
      shadow.map?.dispose();shadow.map=null;
      shadow.mapSize.set(size,size);
    }
    if(this.simplified)this.contactShadows();
    this.tankShadows?.clear();
    const limit=this.mobile?this.quality.particles:C.limits.particles;
    while(this.particles.length>limit)this.particlePool.push(this.particles.pop()!.mesh);
  }
  private contactShadows(){
    if(!this.tankShadows){
      this.tankShadows=new TankShadows();
      this.scene.add(this.tankShadows.mesh);
    }
    return this.tankShadows;
  }
  private clearPreparation(){
    this.districtPreview.clear();
    this.shaderQueue.length=0;
    this.pendingPrograms.length=0;
    this.shaderScene=undefined;
  }
  // Pre-link one shadowless variant per frame. The lobby already contains
  // tanks and scenery. The first battle adds the district floor and props.
  private prepareShaders(stage:'lobby'|'battle'){
    if(this.shaderScene!==stage){
      this.shaderScene=stage;
      const meshes=new Map<string,THREE.Mesh>();
      this.scene.traverseVisible(o=>{
        if(!(o instanceof THREE.Mesh)||o.children.length)return;
        const m=o.material;
        if(o.name==='running-gear'){meshes.set('running-gear',o);return;}
        // Near-camera cover has its own transparent, depth-writing shader.
        if(!(m instanceof THREE.MeshStandardMaterial)||!m.depthWrite)return;
        const instance=o instanceof THREE.InstancedMesh?(o.instanceColor?'color':'plain'):'single';
        meshes.set([instance,m.side,m.vertexColors,!!m.map,m.alphaTest,m.transparent,m.customProgramCacheKey()].join('/'),o);
      });
      this.shaderQueue=[this.contactShadows().mesh,...meshes.values()];
    }
    const mesh=this.shaderQueue.pop();
    if(!mesh){
      // Three defers looking up uniforms/attributes until the first draw.
      // Resolve at most one linked program per frame, never a disposed one.
      const program=this.pendingPrograms[0];
      if(!program)return;
      if(this.renderer.info.programs?.includes(program)){
        const gl=this.renderer.getContext(),ext=gl.getExtension('KHR_parallel_shader_compile');
        if(ext&&!gl.getProgramParameter(program.program,ext.COMPLETION_STATUS_KHR))return;
        program.getUniforms();
      }
      this.pendingPrograms.shift();
      return;
    }
    // A roster or loadout change can retire a tank between queued frames.
    let root:THREE.Object3D=mesh;
    while(root.parent)root=root.parent;
    if(root!==this.scene)return;
    const shadow=this.sunlight.castShadow;
    try{
      this.sunlight.castShadow=false;
      const programs=this.renderer.info.programs,before=programs?.length??0;
      this.renderer.compile(mesh,this.camera,this.scene);
      if(programs)this.pendingPrograms.push(...programs.slice(before));
    }finally{
      this.sunlight.castShadow=shadow;
    }
  }
  aimDirection(player: Point, screenDirection: { x: number; y: number }): Point {
    const center = projectPoint(this.camera,this.layout,player,.75+this.elevation(player)), rect = this.renderer.domElement.getBoundingClientRect();
    const target = this.aim(rect.left + center.x + screenDirection.x * 100, rect.top + center.y + screenDirection.y * 100);
    const x = target.x - player.x, z = target.z - player.z, length = Math.hypot(x, z) || 1;
    return { x: x / length, z: z / length };
  }
  resize() {
    if(!this.host||!this.insetProbe)return;
    const w = this.host.clientWidth, h = this.host.clientHeight, style=getComputedStyle(this.insetProbe);
    const layout=calculateLayout(w,h,this.mobile,{top:parseFloat(style.paddingTop)||8,right:parseFloat(style.paddingRight)||16,bottom:parseFloat(style.paddingBottom)||14,left:parseFloat(style.paddingLeft)||16});

    if (JSON.stringify(layout)===JSON.stringify(this.layout)) return;
    this.layout=layout;
    this.hudExclusions.length=0;
    document.body.classList.toggle('portrait-mode',this.layout.portrait);
    document.body.style.setProperty('--view-top',`${this.layout.free.top}px`);document.body.style.setProperty('--view-bottom',`${this.layout.free.bottom}px`);
    this.renderer.setSize(w,h);this.cameraRig.configure(this.layout);
  }
  aim(clientX: number, clientY: number): Point {
    const rect=this.renderer.domElement.getBoundingClientRect();
    return groundPoint(this.camera,this.layout,{x:clientX-rect.left,y:clientY-rect.top},this.surface);
  }
  setHudBounds(top:number,bottom:number){
    const next=fitHud(this.layout,Math.round(top),Math.round(bottom));
    if(next.free.top===this.layout.free.top&&next.free.bottom===this.layout.free.bottom)return;
    this.layout=next;this.cameraRig.configure(next);
    document.body.style.setProperty('--view-top',`${this.layout.free.top}px`);document.body.style.setProperty('--view-bottom',`${this.layout.free.bottom}px`);
  }
  screen(point: Point,height=.75) {
    const p=this.motion.point(point);
    return projectPoint(this.camera,this.layout,p,height+this.elevation(p));
  }
  pixelsPerUnit(tank:Tank){
    const p=this.motion.point(tank);
    return this.layout.width/viewWidth(this.camera,p,.75+this.elevation(p));
  }
  stickDirection(stick: { x: number; y: number }) { return stickDirection(this.camera, this.layout, stick); }
  captureMotion(sim: Simulation) { this.motion.capture([...(sim.allies??[sim.player,sim.lev]),...sim.enemies,...sim.bullets]); }
  movement(x:number,y:number):Point {
    const m=this.camera.matrixWorld.elements;
    return {x:m[0]*x+m[2]*y,z:m[2]*x-m[0]*y};
  }
  private repairTag?:{text:string;tag:THREE.Sprite;track:THREE.Sprite;fill:THREE.Sprite};
  private updateRepairTag(job?:ReturnType<typeof repairStatus>){
    if(this.repairTag&&this.repairTag.text!==job?.text){
      for(const sprite of [this.repairTag.tag,this.repairTag.track,this.repairTag.fill]){
        sprite.removeFromParent();sprite.material.map?.dispose();sprite.material.dispose();
      }
      this.repairTag=undefined;
    }
    if(!job)return;
    if(!this.repairTag){
      const tag=label('✚ '+job.text.toUpperCase(),'#a5ffd3','#08372c');
      const strip=(color:number)=>new THREE.Sprite(new THREE.SpriteMaterial({color,depthTest:false,depthWrite:false}));
      const track=strip(0x06291f),fill=strip(0x43ffa4);
      tag.renderOrder=8;track.renderOrder=9;fill.renderOrder=10;
      this.scene.add(tag,track,fill);
      this.repairTag={text:job.text,tag,track,fill};
    }
    const {tag,track,fill}=this.repairTag;
    const pixel=viewWidth(this.camera,job.p,2.26)/this.layout.width/this.camera.zoom;
    const width=pixel*(this.mobile?116:136),height=width*.22;
    // Keep the line between the drone and its patient unobstructed.
    const m=this.camera.matrixWorld.elements,dx=job.q.x-job.p.x,dz=job.q.z-job.p.z;
    const above=job.working&&dx*m[4]+dz*m[6]>0;
    tag.position.set(0,above?-height-2.4:height*.92+1.35,0).applyQuaternion(this.camera.quaternion);
    tag.position.x+=job.p.x;tag.position.y+=2.26;tag.position.z+=job.p.z;
    tag.scale.set(width,height,1);
    track.visible=fill.visible=job.working;
    track.position.set(0,-height*.57,0).applyQuaternion(this.camera.quaternion).add(tag.position);
    track.scale.set(width,height*.22,1);
    fill.position.set(width*(job.progress-1)/2,0,0).applyQuaternion(this.camera.quaternion).add(track.position);
    fill.scale.set(width*job.progress,height*.14,1);
  }
  reset() {
    this.thread?.stop();
    this.clearPreparation();
    this.updateRepairTag();
    this.quality.resetSamples();
    this.updatePixelRatio();
    this.tankShadows?.clear();
    this.hudExclusions.length=0;
    this.fortressWaves.reset();this.roleEffects.reset();this.blindness?.reset();this.eclipseShots.reset();this.eclipseHazards.reset();
    this.damagePulse.reset();
    this.shots.reset();
    this.bossBlastLeft=this.blastFraming=0;
    this.drive=undefined;
    this.runningGear.clear();this.tankLod.reset();this.driveMotion.reset();this.driveEffects?.clear();
    this.chaseHud?.clear();
    this.clearHitMarker();
    this.chaseYaw=this.skillAim=undefined;
    this.aimSector.reset();this.squallRounds.reset();this.shotTrails.reset();this.sniperEffects.reset();this.skillPreview=undefined;this.aiming=this.aimAllowed=false;this.supportView.reset();this.installFlash.clear();
    this.cameraRig.reset();
    this.motion.reset();
    for (const v of this.tanks.values()) this.disposeGroup(v.root); this.tanks.clear();
    for (const v of this.raceBossViews.values()) this.disposeGroup(v.root); this.raceBossViews.clear();
    this.artilleryView.reset();
    for (const v of this.bulletViews.values()) this.scene.remove(v); this.bulletViews.clear();
    for (const v of this.portalViews.values()) { this.disposeGroup(v); v.traverse(o => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); if (o.material instanceof THREE.Material) o.material.dispose(); } }); } this.portalViews.clear();
    for (const p of this.particles) { this.scene.remove(p.mesh); this.particlePool.push(p.mesh); } this.particles = [];
    if(this.toolWarning)this.toolWarning.root.visible=false;
    if(this.mineView)this.mineView.root.visible=false;
    if(this.polarView)this.polarView.root.visible=false;
    if(this.worksView)this.worksView.root.visible=false;
    if(this.foundryView)this.foundryView.root.visible=false;
    this.arsenalSmoke?.reset();
    if(this.factoryWarning)this.factoryWarning.root.visible=false;
    if(this.rangedWarning)this.rangedWarning.root.visible=false;
    if(this.strikeView)this.strikeView.root.visible=false;
    if(this.launchView)this.launchView.root.visible=false;
    for (const g of this.hazardViews.values()) this.scene.remove(g); this.hazardViews.clear();
    for (const g of this.pickupViews.values()) this.disposeGroup(g); this.pickupViews.clear();
    if (this.zone) this.disposeGroup(this.zone); this.zone = undefined; this.flag = undefined; for (const n of this.pickupNotices) this.disposeGroup(n.sprite); this.pickupNotices = []; this.zoneName = ''; this.shake = 0; this.delayedBlasts = [];
    this.details.reset();this.crew=[];this.streets.reset();this.marks.clear();this.clock=0;this.trackTimer=0;this.clearTracks(); this.obstacleSignature = 'reset';
  }
  private disposeGroup(g: THREE.Object3D) { for(const m of g.userData.ownedMaterials??[])m.dispose();g.traverse(o => { if(o instanceof THREE.InstancedMesh)o.dispose(); if (o instanceof THREE.Sprite) { o.material.map?.dispose(); o.material.dispose(); } }); g.removeFromParent(); }
  private makeFlagMaterial() {
    const canvas = textureCanvas(); canvas.width = 256; canvas.height = 160;
    const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#188fc0'; ctx.fillRect(0, 0, 256, 160); ctx.fillStyle = '#ffbd58'; ctx.fillRect(0, 0, 25, 160);
    ctx.fillStyle = '#fffbe8'; ctx.font = '900 110px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('67', 144, 88);
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    return mat(0xffffff, { map: texture, side: THREE.DoubleSide, roughness: 0.9, emissive: 0x164a60, emissiveIntensity: 0.2 });
  }
  private pickupNotice(e: GameEvent) {
    // GameUI reuses a single DOM caption on phones, without a new WebGL texture.
    if(this.mobile){this.particle(e,'ring',.75,.5,e.pickupKind==='heal');return;}
    if (this.pickupNotices.length >= 5) this.disposeGroup(this.pickupNotices.shift()!.sprite);
    // Stack simultaneous drops so each effect stays readable.
    for (const n of this.pickupNotices) n.baseY += 1.6;
    const color = e.pickupKind === 'heal' ? '#a7ffe0' : e.pickupKind === 'charge' ? '#ffda8b' : '#e4c3ff';
    const sprite = label(e.text ?? '', color, e.module?MODULES[e.module].labelBg:'#142c3c', 8, 1.5); sprite.position.set(e.x, 3.4, e.z); this.scene.add(sprite);
    this.pickupNotices.push({ sprite, life: 2, baseY: 3.4 }); this.particle(e, 'ring', 0.75, 0.5, e.pickupKind === 'heal');
  }
  private particle(at: Point & { y?: number }, mode: Particle['mode'], size: number, life: number, blue = false) {
    if (this.particles.length >= (this.mobile ? this.quality.particles : C.limits.particles)) { const old = this.particles.shift()!; this.scene.remove(old.mesh); this.particlePool.push(old.mesh); }
    const mesh = this.particlePool.pop() ?? new THREE.Mesh();
    const metal=mode==='debris'||mode==='plate';
    mesh.geometry = mode === 'ring' ? ringGeometry : metal ? boxGeometry : sphereGeometry;
    mesh.material = blue ? materials.glass : mode === 'smoke' ? this.smokeMat : mode === 'fire' ? this.fireMat : mode === 'ring' ? this.ringMat : metal ? materials.metal : this.particleMat;
    mesh.rotation.set(mode === 'ring' ? -Math.PI / 2 : 0, 0, 0, 'XYZ'); mesh.scale.setScalar(size); mesh.position.set(at.x, (at.y ?? (mode === 'ring' ? 0.08 : 0.8))+this.elevation(at), at.z);
    const airborne = mode === 'spark' || mode === 'debris';
    const particle={ mesh, mode, size, life, max: life, vx: airborne ? (Math.random() - 0.5) * 9 : 0, vz: airborne ? (Math.random() - 0.5) * 9 : 0, vy: airborne ? 3 + Math.random() * 6 : mode === 'smoke' ? 1.8 : 0 };
    this.particles.push(particle);
    return particle;
  }
  private siegeImpact(e:GameEvent,sim:Simulation){
    const op=sim.expedition!.operation!,w=op.siege!.walk;
    const boss=sim.enemies.find(q=>q.id===e.target);
    if(!boss)return;
    const breach=e.siegeHit==='breach',a=Math.atan2(e.x-boss.x,e.z-boss.z);
    const nx=Math.sin(a),nz=Math.cos(a),lift=w?chassisHeight(w,op.tick):0;
    const at={x:e.x+nx*.24,z:e.z+nz*.24,y:1.18+lift*.75};
    // Cold glancing streaks skim the skirt. A breach flashes behind the
    // rim and vents through the opening, without covering the next warning.
    const core=this.particle(at,'fire',breach ? .83 : .31,breach ? .2 : .095);
    if(!breach)core.mesh.material=this.steamMat;
    if(this.reducedMotion)return;
    if(breach){
      const vent=this.particle({x:e.x-nx*.42,z:e.z-nz*.42,y:at.y+.6},'fire',.62,.28);
      vent.vy=4;
      const smoke=this.particle(at,'smoke',.51,.46);
      smoke.vx=nx*1.7;smoke.vz=nz*1.7;smoke.vy=3.5;
    }
    const side=Math.random()<.5?-1:1;
    const count=this.mobile||this.simplified?3:6;
    for(let i=0;i<count;i++){
      const yaw=a+(breach?(Math.random()-.5)*1.9:side*(1.08+.43*Math.random()));
      const speed=(breach?5:10)+Math.random()*6,up=1.6+Math.random()*(breach?7:3);
      const spark=this.particle(at,'streak',breach ? .075 : .054,.1+Math.random()*.14);
      spark.vx=Math.sin(yaw)*speed;spark.vz=Math.cos(yaw)*speed;spark.vy=up;
      spark.mesh.material=breach||i%2?this.fireMat:this.steamMat;
      spark.mesh.rotation.set(-Math.atan2(up,speed),yaw,0,'YXZ');
    }
    for(let i=0;i<(breach?2:1);i++){
      const chip=this.particle(at,'debris',.1+Math.random()*.09,.44);
      chip.vx+=nx*4;chip.vz+=nz*4;
    }
  }
  private scatterArmor(at:Point & {y?:number},scale:number){
    const count=this.simplified?3:this.mobile?5:8;
    const start=Math.random()*Math.PI*2;
    for(let i=0;i<count;i++){
      const yaw=start+(i+Math.random()*.48)*Math.PI*2/count;
      const x=Math.sin(yaw),z=Math.cos(yaw),speed=2.2+Math.random()*3.3;
      const plate=this.particle(at,'plate',scale*(.16+Math.random()*.17),1.05+Math.random()*.32);
      plate.mesh.rotation.y=yaw;
      plate.vx=x*speed;plate.vz=z*speed;plate.vy=2.5+Math.random()*4;
      const spark=this.particle(at,'streak',.065*scale,.16+Math.random()*.14);
      spark.vx=x*speed*2.6;spark.vz=z*speed*2.6;spark.vy=2+Math.random()*7;
      spark.mesh.rotation.set(-Math.atan2(spark.vy,speed*2.6),yaw,0,'YXZ');
      spark.mesh.material=this.fireMat;
      if(i%2)continue;
      const flare=this.particle({x:at.x+x*scale*.48,y:at.y??.65,z:at.z+z*scale*.48},'fire',scale*.61,.32+Math.random()*.16);
      flare.mesh.material=this.flameMat;
      flare.vx=x*1.1;flare.vz=z*1.1;flare.vy=1.5+Math.random()*2.4;
    }
  }
  private blast(at: Point & {y?:number}, scale: number,quick=false,debris?:'armor'|'boss') {
    if((at.y??0)<1.4)this.marks.add(at,scale);
    const core=this.particle(at, 'fire', scale * 0.8, 0.3);
    if(!quick)this.particle({x:at.x,z:at.z}, 'ring', scale, 0.65);
    if(debris&&this.chaseEffects)this.scatterArmor(at,scale);
    else for (let i = 0; i < (this.reducedMotion?0:this.simplified?2:this.mobile?4:7); i++) this.particle(at, 'debris', scale * (0.08 + Math.random() * 0.16), 0.8 + Math.random() * 0.5);
    // Keep the shot and the exposed plate visible through impact debris.
    for (let i = 0; i < (this.reducedMotion?1:quick||this.simplified?2:this.mobile?3:5); i++)
      this.particle({ x: at.x + (Math.random() - 0.5) * scale, y:at.y, z: at.z + (Math.random() - 0.5) * scale },
        'smoke',scale*(quick ? 0.24 : 0.4),quick ? 0.32+Math.random()*0.16 : 1+Math.random());
    // The pool can evict old particles while adding this burst. Tag just its
    // own particles, leaving every other impact and the simulation clock alone.
    if(debris==='boss'&&this.chaseEffects){
      for(let i=this.particles.length-1;i>=0;i--){
        this.particles[i].bossAt=this.clock;
        if(this.particles[i]===core)break;
      }
    }
  }
  private artilleryImpact(p:Point,scale:number,thunder=false){
    this.marks.impact(p,scale);
    this.blast(p,scale*.86,!thunder||this.reducedMotion);
    if(this.reducedMotion)return;
    const count=this.simplified?3:this.mobile?6:12;
    for(let i=0;i<count;i++){
      const a=i*Math.PI*2/count+Math.random()*.23,dx=Math.sin(a),dz=Math.cos(a);
      const dirt=this.particle({x:p.x+dx*.44,z:p.z+dz*.44,y:.18},'debris',.12+.12*Math.random(),.95);
      dirt.mesh.material=materials.wood;
      dirt.vx=dx*scale*1.35;dirt.vz=dz*scale*1.35;dirt.vy=3+Math.random()*3;
      if(i%2)continue;
      const dust=this.particle({x:p.x+dx*.6,z:p.z+dz*.6,y:.19},'smoke',.57,.86);
      dust.vx=dx*scale;dust.vz=dz*scale;dust.vy=.39;
    }
    for(let i=0;i<3;i++){
      const ash=this.particle(p,'smoke',.32,1.65+i*.6);
      ash.vx=.21-i*.23;ash.vy=.67+i*.13;
    }
  }
  private heavyMuzzle(tip:NonNullable<GameEvent['muzzles']>[number]) {
    this.particle(tip,'fire',.66,.15);
    const speed=Math.hypot(tip.vx,tip.vz)||1, x=tip.vx/speed,z=tip.vz/speed;
    const count=this.mobile||this.reducedMotion?2:4;
    for(let i=0;i<count;i++){
      const side=(i-(count-1)/2)*.21;
      const puff=this.particle({x:tip.x+z*side,y:tip.y+.09*i,z:tip.z-x*side},'smoke',.38+i*.09,.53+i*.085);
      puff.vx=x*(1.9+i*.4)+z*side*1.6;
      puff.vz=z*(1.9+i*.4)-x*side*1.6;
      puff.vy=.62+i*.17;
    }
  }
  handle(events: GameEvent[], sim?:Simulation) {
    // Camera and sight belong to the main thread, even when the arena is offscreen.
    if(this.host&&sim&&events.length&&this.cameraMode==='chase'){
      this.chaseHud??=new ChaseHud(this.host);
      this.chaseHud.state.handle(events,sim);
      // Keep a visible boss breakup in frame, including on the frame the
      // host opens the next talent window. Off-screen kills need no delay.
      if(!this.reducedMotion)for(const e of events){
        if(e.type!=='explode'||e.tier!=='boss'||e.target===undefined)continue;
        const {x,y}=this.screen(e);
        if(x<0||x>this.layout.width||y<0||y>this.layout.height)continue;
        this.bossBlastLeft=Math.max(this.bossBlastLeft,.7+(e.weapon==='drill'?cue.rupture:0));
        this.blastFraming=this.chaseHud.state.bossProximity;
      }
      const match=sim.intercept??sim.sector??sim.race;
      const mark=this.shots.handle(events,sim.localId,sim.player.role??match?.roles[sim.localId]);
      if(mark){
        this.hitMarker?.remove();
        const marker=this.hitMarker=document.createElement('div');
        marker.className='shot-confirm';
        marker.dataset.result=mark;
        marker.style.setProperty('--duration',this.shots.markTime+'s');
        marker.setAttribute('aria-hidden','true');
        this.host.append(marker);
      }
    }
    if(this.thread&&events.length){
      this.thread.capture(events);
      if(this.thread.active){
        for(const e of events)if(armorHit(e))this.damagePulse.strike(hitFeedback(e,sim?.player.hp,sim?.player.maxHp).opacity);
        return;
      }
    }
    this.streets.handle(events);
    const night=sim?.expedition?.eclipse;
    if(night&&events.length&&!this.reducedMotion)this.eclipseShots.handle(events,this.clock);
    const lastTick=events.at(-1)?.tick;
    for (const e of events) {
      if(sim?.expedition?.operation?.thunder){
        if(e.type==='explode'&&e.artillery==='rocket'){
          for(const at of e.impacts??[e]){
            this.marks.impact(at,e.blastRadius??1.4);
            if(!this.reducedMotion)this.details.smolder(at,this.clock);
          }
        }
        if(!this.reducedMotion&&e.type==='scenery'&&e.owner==='facade')this.details.shatter(e,this.clock);
      }
      const material=sim&&this.chaseEffects&&this.details.handle(e,sim,this.clock,this.crew);
      if(e.type==='rescue'&&e.target!==undefined&&sim?.soloCrew)this.roleEffects.rescue(e.target===0?sim.localId:e.target,this.clock);
      if(e.type==='hit'&&e.armorSide&&e.actorId!==undefined)
        this.roleEffects.assault.impact(e.actorId,e.armorSide,this.clock);
      const rotary=e.weapon==='squall'&&sim?.expedition?.operation&&
        (e.type==='shot'||e.type==='hit'||e.type==='shield');
      if(rotary){
        const age=lastTick!==undefined&&e.tick!==undefined?Math.max(0,lastTick-e.tick)/60:0;
        this.squallRounds.event(e,this.clock-age);
        if(e.type==='shot')continue;
      }
      if(sim?.expedition?.operation?.hurricane||sim?.expedition?.operation?.pole||sim?.expedition?.operation?.thunder){
        const pole=sim.expedition.operation.pole;
        if(pole&&e.type==='scenery'&&e.weapon==='orbit-hit'){
          if(!this.reducedMotion)this.shake=Math.max(this.shake,.4);
          this.blast({...e,y:.56},2.8,true);
        }
        if(e.type==='explode'&&e.weapon==='hail'){
          const a=sim.expedition.operation.wreck?.angle??0;
          for(const [delay,dx] of pole?[[.51,-2.7],[1.09,2.7],[1.67,-2.7],[2.25,2.7],[POLE.rupture,0]]:sim.expedition.operation.thunder?[[.52,-1.51],[1.22,1.51],[RACK.rupture,0]]:[[.45,0],[1.02,-1.71],[1.93,1.71],[HURRICANE.rupture,0],[2.8,-.61]]){
            const at=relative(e,a,dx,pole?delay<1.6?3.31:dx?-3.31:0:-.78);
            const rupture=pole?POLE.rupture:sim.expedition.operation.thunder?RACK.rupture:HURRICANE.rupture;
            this.delayedBlasts.push({at,delay,boss:delay===rupture});
          }
          continue;
        }
        if(e.type==='phase'&&e.weapon==='hail'&&!this.reducedMotion)this.shake=Math.max(this.shake,.18);
        if(e.type==='scenery'&&e.owner==='hail'){
          if(e.weapon==='seek'||e.weapon==='backfire'){
            const impact=e.weapon==='backfire';
            if(!this.reducedMotion)this.shake=Math.max(this.shake,impact ? .33 : .135);
            if(impact)this.blast({...e,y:1.32},2.05,true);
            this.particle({...e,y:2.32},'fire',1.04,.21);
            for(let i=0;i<(this.reducedMotion?2:10);i++){
              const puff=this.particle({...e,y:2.07},'smoke',.77,.68);
              puff.vx=3.6*Math.sin(i*.63);puff.vz=3.6*Math.cos(i*.63);puff.vy=1.9;
            }
          }else if(e.weapon==='split'||e.weapon==='intercept'||e.weapon==='misfire'){
            const split=e.weapon==='split';
            this.particle(e,'fire',split?1.12:.64,.19);
            for(let i=0;i<(this.reducedMotion?3:12);i++){
              const spark=this.particle(e,'spark',.17,.37);
              spark.vx=7*Math.cos(i*Math.PI/6);spark.vz=7*Math.sin(i*Math.PI/6);spark.vy=split?-2:2;
            }
          }else if(e.weapon==='splash'){
            this.particle(e,'ring',1.37,.52,true);
            for(let i=0;i<(this.reducedMotion?2:11);i++){
              const spray=this.particle({...e,y:.1},'spark',.29,.85,true);
              spray.vx*=.55;spray.vz*=.55;spray.vy=7+i*.59;
            }
          }else if(e.weapon==='rack-off'||e.weapon==='radar-off')this.blast({...e,y:2.18},1.15,true);
          else if(e.weapon==='defence'||e.weapon==='feed'||e.weapon==='entry'){
            if(!this.reducedMotion)this.shake=Math.max(this.shake,.105);
            for(let i=0;i<8;i++)this.particle({...relative(e,i*Math.PI/4,0,3.2),y:.19},'smoke',.68,.93);
          }
        }
        if(e.type==='launch'&&e.artillery==='rocket'&&!this.reducedMotion){
          if(e.y===HURRICANE.splitHeight)continue;
          const flash=this.particle(e,'fire',.77,.13);flash.vy=4;
          const puff=this.particle({...e,y:sim.expedition.operation.thunder?e.y:.3},'smoke',.58,.63);
          puff.vx=(Math.random()-.5)*8;puff.vz=(Math.random()-.5)*8;
        }
        if(e.type==='explode'&&e.artillery==='rocket'&&!this.reducedMotion)
          this.shake=Math.max(this.shake,.126*Math.max(0,1-Math.hypot(e.x-sim.player.x,e.z-sim.player.z)/17));
      }
      if(sim?.expedition?.operation?.foundry&&e.type==='explode'&&e.weapon==='factory'){
        const angle=sim.expedition.operation.wreck?.angle??0;
        for(const [delay,x,z] of [[.19,4,4],[.66,-3,4],[1.23,-5,-3],[2.11,5,-2],[3.21,3,4],[4.38,-4,-1],[5.11,0,3],[6.25,-2,0],[MILL.rupture,0,0],[6.61,2,1],[7,-2,-2]])
          this.delayedBlasts.push({at:relative(e,angle,x,z),delay,boss:delay===MILL.rupture});
        continue;
      }
      if(sim?.expedition?.operation?.boiler&&e.type==='explode'&&e.weapon==='factory'){
        const angle=sim.expedition.operation.wreck?.angle??0;
        for(const [delay,x,z] of [[.28,-1.76,-1.39],[.82,1.76,-1.39],[1.32,0,2.84],[FIREBOX.rupture,0,0]])
          this.delayedBlasts.push({at:relative(e,angle,x,z),delay,boss:delay===FIREBOX.rupture});
        continue;
      }
      if(sim?.expedition?.operation?.arsenal&&e.type==='explode'&&e.weapon==='factory'){
        const angle=sim.expedition.operation.wreck?.angle??0;
        for(const [delay,dx] of [[.21,-3.1],[.75,2.85],[1.42,-1.99],[2.07,2.68],[DOCK.rupture,0]])
          this.delayedBlasts.push({at:relative(e,angle,dx,delay<1?2.36:-1.45),delay,boss:delay===DOCK.rupture});
        continue;
      }
      if(e.type==='scenery'&&e.owner==='citadel'&&e.weapon?.startsWith('omega-')){
        const slam=e.weapon==='omega-impact',arc=e.weapon==='omega-shatter'||e.weapon==='omega-stun';
        if(slam||arc)this.blast({...e,y:slam ? .37 : 1.98},slam?1.75:.93,true);
        if(!this.reducedMotion)this.shake=Math.max(this.shake,slam ? .21 : e.weapon==='omega-blast' ? .16 : arc ? .078 : 0);
        continue;
      }
      if(e.type==='scenery'&&e.owner==='citadel'&&e.weapon?.startsWith('siege-')){
        if(e.weapon==='siege-break'||e.weapon==='siege-jam'||e.weapon==='siege-shatter'||
           e.weapon==='siege-sever'||e.weapon==='siege-short'||e.weapon==='siege-reflect'){
          this.blast({...e,y:2.3},e.weapon==='siege-break'?1.52:.94,true);
          if(!this.reducedMotion)this.shake=Math.max(this.shake,.13);
        }
        if(!this.reducedMotion){
          if(e.weapon.startsWith('siege-orbit-')){
            const drop=e.weapon==='siege-orbit-fall',dock=e.weapon==='siege-orbit-dock';
            if(drop||dock)this.blast({...e,y:drop?12:5},drop?2.5:1.72,true,drop?'boss':undefined);
            this.shake=Math.max(this.shake,drop ? .28 : dock ? .44 : e.weapon==='siege-orbit-ignite' ? .19 : .07);
          }
          const force=e.weapon==='siege-stamp' ? .23 : e.weapon==='siege-collapse' ? .3 : e.weapon==='siege-shed' ? .18 :
            e.weapon==='siege-pulse'||e.weapon==='siege-absorb' ? .11 : e.weapon==='siege-clamp' ? .074 : 0;
          this.shake=Math.max(this.shake,force);
          if(e.weapon==='siege-collapse'||e.weapon==='siege-clamp')this.blast({...e,y:2.05},force*6,true,e.weapon==='siege-collapse'?'boss':undefined);
        }
        if(!this.reducedMotion&&e.weapon==='siege-fan')this.shake=Math.max(this.shake,.117);
        if(!this.reducedMotion&&e.weapon==='siege-fire'){
          for(let j=0;j<4;j++)this.particle({...e,y:4.45},'smoke',1.14,.4);
          this.shake=Math.max(this.shake,.066);
        }
      }
      if(e.type==='scenery'&&e.owner==='factory'){
        if(e.weapon==='derail'||e.weapon==='meltdown'||e.weapon==='recycle'){
          if(!this.reducedMotion)this.shake=Math.max(this.shake,e.weapon==='derail' ? .49 : .19);
          for(let j=0;j<13;j++)this.particle({...e,x:e.x+Math.sin(j)*5,y:2.4,z:e.z+Math.cos(j)*3},j%2?'spark':'fire',.94,.58);
        }
        if(e.weapon==='detonation'){
          this.blast({...e,y:.69},2.06,true);
          if(!this.reducedMotion)this.shake=Math.max(this.shake,.18);
        }
        if(e.weapon==='patch'||e.weapon==='bumper'||e.weapon==='fuse'||e.weapon==='arc'){
          const spark=this.particle({...e,y:e.weapon==='patch'?2.3:1.35},e.weapon==='fuse'?'fire':'spark',.41,.23);
          spark.vy=1.46;
        }
        if(e.weapon==='slam'||e.weapon==='cookoff'||e.weapon==='shear'||e.weapon==='cable'){
          const impact=e.weapon==='slam';
          this.blast({...e,y:impact ? .22 : 2.04},impact?2.52:1.13,true);
          if(!this.reducedMotion)this.shake=Math.max(this.shake,impact ? .32 : .125);
        }
        if(e.weapon==='beam-down')for(let i=-3;i<=3;i++)
          this.particle({...e,x:e.x+i*1.11,y:.38},'smoke',1.12,.47);
        if(e.weapon==='overheat')this.particle({...e,y:2.35},'fire',1.18,.29);
        if(e.weapon==='dent'||e.weapon==='snap'){
          this.particle({...e,y:1.98},'fire',e.weapon==='snap' ? .82 : .36,.18);
          if(e.weapon==='snap')this.particle({...e,y:1.53},'smoke',.86,.46);
        }
        if(e.weapon==='motor'||e.weapon==='return')this.particle({...e,y:.6},'ring',1.36,.36,true);
        if(e.weapon==='vent-open'){
          const g=sim?.expedition?.operation?.production?.cycle;
          if(g?.kind==='steam'&&!this.reducedMotion)for(const i of [-1,0,1]){
            const puff=this.particle({...e,y:1.2},'smoke',1.3,.42);
            const dir=g.direction+i*(g.lance ? .12 : .36);
            puff.vx=Math.sin(dir)*6;puff.vz=Math.cos(dir)*6;
          }
        }
      }
      if(e.type==='shield'&&e.weapon==='barrier'){
        const g=sim?.expedition?.operation?.ranged;
        if(g?.kind==='barrier'){
          const side=(e.x-g.origin.x)*Math.cos(g.angle)-(e.z-g.origin.z)*Math.sin(g.angle)<0?-1:1;
          const arc=this.tanks.get(g.source)?.body.getObjectByName('gate-arc-'+side);
          if(arc){
            const tick=sim!.expedition!.operation!.tick;
            const panel=wing(g,side,tick).box;
            const u=(e.x-panel.x)*Math.cos(panel.yaw)-(e.z-panel.z)*Math.sin(panel.yaw);
            arc.userData={tick,x:u/viseSpec(g.press.variant).scale,edge:Math.sign(u)*VISE.wing/2};
          }
        }
        this.particle({...e,y:1},'ring',.74,.18,true);
        this.particle({...e,y:1.15},'spark',.26,.15,true);
      }
      if(e.type==='scenery'&&e.weapon==='jam')this.particle({...e,y:1.32},'fire',.44,.15);
      if(sim?.expedition?.operation?.mine&&e.type==='scenery'&&!this.reducedMotion){
        if(e.weapon==='pin-shot'||e.weapon==='relay-cut'&&!sim.expedition.operation.vise)
          for(let i=0;i<6;i++)this.particle({...e,y:1.22},'spark',.17,.36,true);
        if(e.weapon==='seam-break'||e.weapon==='rockfall'){
          const falling=e.weapon==='rockfall';
          for(let j=0;j<10;j++){
            const u=(j-4.5)/5;
            const dx=falling?Math.sin(j*2.4)*1.8:e.x?0:u*2.62;
            const dz=falling?Math.cos(j*2.4)*1.8:e.x?u*1.69:0;
            this.particle({x:e.x+dx,y:.36,z:e.z+dz},'smoke',.49,.38);
          }
        }
      }
      if(sim?.expedition?.operation?.vise&&e.type==='scenery'&&e.owner==='barrier'){
        const broken=e.weapon==='drive-off'||e.weapon==='gun-off'||e.weapon==='seize'||e.weapon==='relay-cut';
        const impact=e.weapon==='wave'||e.weapon==='slam'||e.weapon==='crush'||e.weapon==='pulse'||e.weapon==='grid-pulse';
        if(broken||impact){
          this.particle({...e,y:broken?1.85:.4},broken?'fire':'ring',broken ? .95 : 3.8,.32,true);
          if(!this.reducedMotion){
            this.shake=Math.max(this.shake,e.weapon==='crush' ? .29 : impact ? .19 : .11);
            for(let i=0;i<9;i++)this.particle({...e,y:1.3},'spark',.19,.48,true);
          }
        }
      }
      if(!this.reducedMotion&&(e.type==='scenery'&&e.weapon==='vent'||sim?.expedition?.operation&&e.type==='explode'&&e.weapon==='hail')){
        for(const side of [-1,1])this.particle({x:e.x+side*.54,z:e.z,y:1.18},'smoke',.48,.62);
      }
      if(e.type==='shot'&&e.owner==='roma'&&(!sim?.network||e.source===sim.localId))this.aimSector.pulse();
      if(e.type==='shot'&&e.artillery==='shell'){
        this.particle(e,'fire',this.reducedMotion ? .42 : .69,.14);
        const puff=this.particle(e,'smoke',.49,.48);
        puff.vy=2.6;
      }
      if(e.type==='shot'&&!(night&&e.owner==='enemy'))for(const tip of e.muzzles??[]){
        if(isHeavyShell(e))this.heavyMuzzle(tip);
        else if(this.chaseEffects&&e.owner==='enemy'&&e.weapon==='shooter')
          this.particle(this.details.muzzle(e,tip,this.clock),'fire',.27,.095);
        else this.particle(tip,'fire',e.owner==='roma'&&(!sim?.network||e.source===sim.localId) ? 0.24 : .19,.075,e.muzzles!.length===2);
      }
      if(e.type==='launch'&&!(night&&e.artillery==='shell')){
        const rocket=e.artillery==='rocket';
        this.particle(e,'fire',rocket ? 0.59 : .42,rocket ? 0.19 : .14);
        this.particle(e,'smoke',rocket ? 0.58 : .42,.54);
      }
      if(!this.reducedMotion&&(e.type==='scenery'&&e.weapon==='plate'||
        (e.type==='hit'||e.type==='crate')&&e.weapon==='breaker')){
        if(e.actorId===sim?.localId)this.shake=Math.max(this.shake,e.type==='scenery' ? 0.16 : 0.075);
        for(let i=0;i<(this.mobile?6:12);i++){
          const spark=this.particle({...e,y:.76},'spark',.16,.27+.017*i);
          spark.vx=Math.cos(2.4*i)*9;spark.vz=Math.sin(2.4*i)*9;spark.vy=2+(i%5)*1.65;
        }
      }
      if(e.type==='scenery'&&e.weapon==='fortress'&&e.blastRadius){
        if(e.powered&&e.actorId!==undefined)this.roleEffects.discharge(e.actorId,e.damage);
        if(!this.reducedMotion){
          const intensity=frontIntensity(!!e.powered,e.damage);
          this.shake=Math.max(this.shake,.19*intensity);
          for(let i=0;i<Math.round(6*intensity);i++){
            const angle=i*2.4;
            const spark=this.particle({...e,y:.65},'spark',.2,.46,true);
            spark.vx=Math.cos(angle)*10;spark.vz=Math.sin(angle)*10;spark.vy=5+i*.63;
          }
        }
      }
      if(e.type==='scenery'&&e.weapon==='lightning'||e.type==='explode'&&e.weapon==='storm'){
        this.roleEffects.tempest.lightning.hit(e,this.clock);
        continue;
      }
      if(e.type==='scenery'&&e.weapon==='discharge'&&e.actorId!==undefined){
        this.roleEffects.tempest.flash(e,this.clock);
        if(e.powered){
          if(sim&&overRiver(sim,e)){if(!this.reducedMotion)this.details.splash(e,e,this.clock);}
          else this.artilleryImpact(e,e.amount===200?3.35:2.65,true);
        }
      }
      if(e.type==='explode'&&e.weapon==='arc'&&e.powered){
        if(sim&&overRiver(sim,e)){if(!this.reducedMotion)this.details.splash(e,e,this.clock);}
        else this.artilleryImpact(e,2.32);
        continue;
      }
      if(e.weapon==='reflect'&&e.type==='shield'||(e.weapon==='core'||e.weapon==='repulse')&&e.type==='scenery')this.roleEffects.energy.event(e,this.clock);
      if(e.type==='achievement'&&e.weapon==='chain'&&e.actorId===sim?.localId)this.pickupNotice({...e,pickupKind:'rapid'});
      if(e.type==='dash'&&e.actorId!==undefined&&sim?.expedition&&!this.reducedMotion)this.roleEffects.dash(e.actorId,this.clock);
      if(e.type==='shield'&&e.owner==='roma'&&sim?.allies&&!this.reducedMotion)
        this.roleEffects.block(e,sim.allies,this.clock,sim.elapsed);
      if(e.type==='upgrade')this.installFlash.set(e.actorId??0,this.clock+1);
      if(e.type==='scenery'&&e.owner&&toolKind(e.owner)&&!this.reducedMotion){
        if(e.weapon==='heave'){
          for(let i=0;i<(this.mobile?4:9);i++)this.particle({...e,y:.6},i%3?'debris':'smoke',i%3 ? .16 : .38,.36);
        }
        const smoke=e.weapon==='surge'||e.weapon==='open'||e.weapon==='chain';
        if(smoke||e.weapon==='metal'||e.weapon==='cut'||e.weapon==='brake'||e.weapon==='reel'){
          const count=this.mobile?3:7;
          for(let i=0;i<count;i++)this.particle({...e,y:.5},smoke?'smoke':'spark',smoke ? .34 : .135,.28);
        }
      }
      if(e.type==='knockback'&&!this.reducedMotion){for(let i=0;i<4;i++)this.particle(e,'smoke',.22,.4);}
      if(e.type==='rescue')this.pickupNotice({...e,text:'Снова в бою!',pickupKind:'heal'});
      if(e.type==='achievement'&&e.weapon==='duty'&&e.actorId===sim?.localId)this.pickupNotice({...e,pickupKind:'charge'});
      if(e.type==='evade'&&e.actorId===sim?.localId)this.pickupNotice({...e,text:sim?.player.role==='scout'?'Уклонение · урон ×2':e.amount?`Рывок! +${e.amount} ⚡`:'Точный рывок!',pickupKind:'charge'});
      if(e.type==='zoneRepair'&&(!sim?.network||e.actorId===sim.localId))this.pickupNotice({...e,pickupKind:'heal'});
      if(e.type==='supplyLand'){for(let i=0;i<8;i++){this.particle(e,'debris',.16,.7);this.particles.at(-1)!.mesh.material=materials.wood;}for(let i=0;i<5;i++)this.particle(e,'smoke',.3,.5);}
      if (e.type === 'pickup' && (!sim?.network || e.actorId===sim.localId)) this.pickupNotice(e);
      if(e.type==='upgrade')this.particle(e,'ring',.85,.55,true);
      if(e.type==='landing'&&!this.reducedMotion){for(let i=0;i<3;i++)this.particle(e,'smoke',.18,.3);}
      const contact=this.chaseEffects&&e.type==='hit'&&e.impacts?.[0];
      if (armorHit(e)) {
        const impact=hitFeedback(e,sim?.player.hp,sim?.player.maxHp);
        this.damagePulse.strike(impact.opacity);
        this.shake=Math.max(this.shake,impact.shake);
        if(rotary||e.armorSide&&e.armorSide!=='rear')continue;
        const at=contact?{...contact,y:e.y??1}:{...e,y:1};
        if(!night||this.reducedMotion)this.particle(at,'fire',impact.blast,impact.duration);
        const sparks=this.reducedMotion?2:this.mobile?Math.min(6,impact.sparks):impact.sparks;
        for(let i=0;i<sparks;i++)this.particle(at,'spark',.1,impact.duration);
        continue;
      }
      if(sim?.expedition?.eclipse&&e.type==='explode'&&e.target!==undefined&&e.target>1){
        for(let i=0;i<(this.reducedMotion?2:11);i++)this.particle(e,'smoke',.22,.95);
      }
      if(e.type==='explode'&&e.owner==='hazard'&&e.weapon==='sniper')continue;
      if(night&&e.type==='explode'&&e.owner==='hazard'&&(e.weapon==='circle'||e.weapon==='ring'))continue;
      // This machine breaks apart on its own timeline. Do not hide its
      // moving drill behind the generic sequence of random boss blasts.
      if(e.type==='explode'&&e.weapon==='drill'&&sim?.expedition?.operation&&excavatorWave(sim.wave)&&
        e.target!==undefined&&(sim.expedition.operation.wreck?.id===e.target||this.tanks.get(e.target)?.lastEnemy?.excavator)){
        if(this.chaseEffects)this.delayedBlasts.push({at:e,delay:sim.wave===60?breakerDeath.rupture:cue.rupture,boss:true});
        continue;
      }
      if (e.type === 'explode' || e.type === 'crate') {
        const scale=e.blastRadius!==undefined?Math.min(3.1,.75+e.blastRadius*.56)
          :e.tier==='boss'?2.2:e.tier==='mini'?1.4:e.owner==='hazard' ? 0.65 : .9;
        const quick=!!(sim?.expedition?.operation?.thunder||sim?.expedition?.operation?.hurricane)&&e.artillery==='rocket'||e.weapon==='breaker'||e.weapon==='arc'&&sim?.allies?.some(t=>t.id===e.source&&t.role==='assault');
        const debris=e.type!=='explode'?undefined:e.tier==='boss'?'boss':e.target!==undefined?'armor':undefined;
        for(const impact of e.impacts??[e]){
          if(sim&&overRiver(sim,impact)){
            if(!this.reducedMotion)this.details.splash(e,impact,this.clock);
          }else this.blast(impact,scale,quick,debris);
        }
        if(!this.reducedMotion&&sim?.expedition?.operation?.vise&&e.weapon==='barrier'&&e.type==='explode'){
          const a=this.tanks.get(e.target!)?.body.rotation.y??0;
          for(const side of [-1,1])this.delayedBlasts.push({at:{x:e.x+side*2.1*Math.cos(a),z:e.z-side*2.1*Math.sin(a)},delay:side<0 ? .15 : .44});
          this.delayedBlasts.push({at:e,delay:.82});this.shake=.23;
        }
        if(!this.reducedMotion&&sim?.expedition?.operation&&e.weapon==='squall'&&e.type==='explode'){
          const spec=rotarySpec(sim.expedition.operation.variant);
          const a=this.tanks.get(e.target!)?.body.rotation.y??0;
          for(const side of [-1,1]){
            const at={x:e.x+side*spec.pivot*Math.cos(a),z:e.z-side*spec.pivot*Math.sin(a),y:spec.height};
            this.delayedBlasts.push({at,delay:side<0 ? .18 : .46});
          }
        }
        if (e.tier === 'boss') { this.shake = .28; for (let i = 1; i <= 4; i++) this.delayedBlasts.push({ at: { x: e.x + (Math.random() - 0.5) * 3, z: e.z + (Math.random() - 0.5) * 3 }, delay: i * 0.16 }); }
      }
      if(e.siegeHit&&sim?.expedition?.operation?.siege){
        this.siegeImpact(e,sim);
        continue;
      }
      if(rotary)continue;
      if(contact){
        const at={...contact,y:e.y??1};
        this.particle(at,'fire',.27,.13);
        for(let i=0;i<(this.mobile?3:5);i++)this.particle(at,'spark',.09,.24+Math.random()*.16);
        continue;
      }
      if(material&&e.type==='hit')continue;
      const count = e.type === 'power' ? 30 : e.type === 'heal' || e.type === 'pickup' ? 12 : e.type === 'hit' ? 4 : e.type === 'shield' || e.type === 'dash' ? 10 : 0;
      for (let i = 0; i < count*(this.reducedMotion ? 0.2 : this.mobile ? 0.6 : 1); i++) this.particle(e, 'spark', 0.07 + Math.random() * 0.07, 0.4 + Math.random() * 0.6, ['power', 'heal', 'shield', 'dash'].includes(e.type));
      if (e.type === 'phase') { this.particle(e, 'ring', 2.5, 0.9); this.particle(e, 'fire', 1.5, 0.25); }
      if (e.type === 'capture' && e.text === 'complete') this.particle(e, 'ring', 3, 1, true);
    }
  }
  private objectives(sim: Simulation,dim:boolean) {
    const c = sim.capture??(sim.repairZone?{...sim.repairZone,name:'Ремонтная зона',status:'complete',progress:1,hold:0,duration:1}:null);
    if (c?.name !== this.zoneName) {
      if (this.zone) this.disposeGroup(this.zone); this.zone = undefined; this.flag = undefined; this.zoneName = c?.name ?? '';
      if (c) {
        this.zone = new THREE.Group(); this.zone.position.set(c.x, 0.05, c.z);
        const disc = new THREE.Mesh(discGeometry, this.zoneMat), ring = new THREE.Mesh(ringGeometry, this.zoneRingMat);
        const radius=sim.sector?SECTOR.radius:B.capture.radius;
        for (const m of [disc, ring]) { m.rotation.x = -Math.PI / 2; m.scale.setScalar(radius); this.zone.add(m); }
        const line=new THREE.Mesh(zoneOutline,zoneEdge);
        line.rotation.x=ring.rotation.x;line.scale.copy(ring.scale);line.position.y=.003;
        ring.position.y=.01;ring.renderOrder=2;
        this.zone.add(line);
        const mast = new THREE.Group(); mast.position.set(-radius + 0.3, 0, 0);
        mast.add(cylinder(0.32, 0.18, materials.metal, 0, 0.12), cylinder(0.075, 3.9, materials.white, 0, 1.95), cylinder(0.12, 0.18, materials.stripe, 0, 3.98));
        this.flag = new THREE.Mesh(flagGeometry, this.flagCloth); this.flag.rotation.y = 0.7; this.flag.position.set(Math.cos(0.7) * 0.95, 0.85, -Math.sin(0.7) * 0.95); this.flag.castShadow = true; mast.add(this.flag); this.zone.add(mast);
        this.scene.add(this.zone);
      }
    }
    if (this.zone && c && this.flag) {
      this.zone.visible = true;
      this.zone.position.set(c.x,markerHeight(this.surface,c.x,c.z,B.capture.radius,.05),c.z);
      const mast=this.zone.children[3];
      if(this.surface)mast.position.y=.05+this.surface(c.x+mast.position.x,c.z)-this.zone.position.y;
      for(let i=0;i<3;i++)this.zone.children[i].visible=!sim.sector;
      if(sim.sector)this.zone.children[3].position.x=.3-sectorRadius(sim.sector,sim.elapsed);
      const progress = Math.min(1, (c.progress + c.hold) / c.duration);
      this.flag.visible=!sim.sector||sim.sector.finalAt===null;
      this.flag.position.y = 0.85 + progress * 2.5;
      this.flagCloth.color.setHex(c.status === 'contested' ? 0xffb79d : progress > 0 ? 0xffffff : 0x87949b);
      const vertices = flagGeometry.attributes.position;
      for (let i = 0; i < vertices.count; i++) { const x = vertices.getX(i); vertices.setZ(i, this.reducedMotion ? 0 : Math.sin((x + 0.95) * 5 - this.clock * 5) * (x + 0.95) * 0.11); }
      vertices.needsUpdate = true; flagGeometry.computeVertexNormals();
      (this.zone.children[0] as THREE.Mesh).material = c.status === 'contested' ? this.warningMat : this.zoneMat;
    }
    const night=sim.expedition?.eclipse;
    if(night)this.eclipseHazards.update(sim.hazards,this.reducedMotion,dim,sim.arenaBounds,this.surface?deckRise:0);
    this.sniperEffects.update(sim,this.reducedMotion,dim);
    const op=sim.expedition?.operation;
    if(op?.mine){
      if(!this.mineView){this.mineView=new MineView();this.scene.add(this.mineView.root);}
      this.mineView.update(sim,this.reducedMotion,this.camera);
    }else if(this.mineView)this.mineView.root.visible=false;
    if(op?.polar){
      if(!this.polarView){this.polarView=new PolarView();this.scene.add(this.polarView.root);}
      this.polarView.update(sim,this.reducedMotion,this.simplified,this.camera);
    }else if(this.polarView)this.polarView.root.visible=false;
    if(op?.foundry){
      if(!this.foundryView){this.foundryView=new FoundryView();this.scene.add(this.foundryView.root);}
      this.foundryView.update(sim,this.reducedMotion);
    }else if(this.foundryView)this.foundryView.root.visible=false;
    if(op?.works){
      if(!this.worksView){this.worksView=new WorksView();this.scene.add(this.worksView.root);}
      this.worksView.update(sim,this.reducedMotion);
    }else if(this.worksView)this.worksView.root.visible=false;
    if(op&&(op.production||sim.wave===29||sim.wave===14)){
      if(!this.factoryWarning){
        this.factoryWarning=new FactoryWarning();
        this.scene.add(this.factoryWarning.root);
      }
      this.factoryWarning.update(sim,this.reducedMotion);
    }else if(this.factoryWarning)this.factoryWarning.root.visible=false;
    if(op?.ranged||op?.vise?.chase||op?.hurricane){
      if(!this.rangedWarning){
        this.rangedWarning=new RangedWarning();
        this.scene.add(this.rangedWarning.root);
      }
      this.rangedWarning.update(sim,this.reducedMotion);
    }else if(this.rangedWarning)this.rangedWarning.root.visible=false;
    if(op?.melee){
      if(!this.toolWarning){
        this.toolWarning=new MeleeWarning();
        this.scene.add(this.toolWarning.root);
      }
      this.toolWarning.update(op,this.reducedMotion,this.surface);
    }else if(this.toolWarning)this.toolWarning.root.visible=false;
    if(op?.attack){
      if(!this.strikeView){this.strikeView=new CoreWarning();this.scene.add(this.strikeView.root);}
      this.strikeView.update(sim,'fov' in this.camera);
    }else if(this.strikeView)this.strikeView.root.visible=false;
    if(op?.base&&!op.fort){
      if(!this.launchView){this.launchView=new LaunchView();this.scene.add(this.launchView.root);}
      this.launchView.update(sim,this.reducedMotion,this.camera);
    }else if(this.launchView)this.launchView.root.visible=false;
    const hazardIds = new Set<number>();
    for (const h of sim.hazards) {
      if(isSniperLine(h)||night&&h.kind==='circle')continue;
      const missile=op&&h.kind==='circle'&&h.artillery?.style==='rocket'?h.artillery:undefined;
      if(missile&&h.hit)continue;
      hazardIds.add(h.id);
      let g = this.hazardViews.get(h.id);
      if (!g) {
        g = new THREE.Group(); const fill = new THREE.Mesh(h.kind === 'circle' ? discGeometry : boxGeometry, this.warningMat);
        if (h.kind === 'circle') {
          fill.rotation.x = -Math.PI / 2; fill.scale.setScalar(h.radius);
          const edge = new THREE.Mesh(ringGeometry, missile?.payload==='cluster'?this.ringMat:sim.expedition?this.dangerEdge:this.ringMat);
          edge.rotation.x = -Math.PI / 2; edge.scale.setScalar(h.radius);g.add(edge);
          if(missile){
            const ring=new THREE.Mesh(ringGeometry,this.countdown),shadow=new THREE.Mesh(discGeometry,this.missileShadow);
            ring.rotation.x=shadow.rotation.x=-Math.PI/2;
            ring.renderOrder=6;shadow.renderOrder=3;
            g.add(ring,shadow);
          }
        }
        else {
          const count=h.artillery?flightCount(h):1,part=h.length/count;
          fill.scale.set(h.radius*2,.03,part);
          for(let i=0;i<count;i++){
            fill.position.z=(i+.5)*part;
            if(i<count-1)g.add(fill.clone());
          }
        }
        const span=h.kind==='line'?h.length+h.radius:h.radius;
        g.add(fill); g.position.set(h.x,markerHeight(this.surface,h.x,h.z,span,.11),h.z);
        g.rotation.y = h.kind==='line'?h.angle:0; this.scene.add(g); this.hazardViews.set(h.id, g);
      }
      if(missile){
        const u=1-h.delay/missile.duration,point=artilleryPosition(missile,h,u);
        g.children[1].scale.setScalar(h.radius*(.12+.88*u));
        g.children[2].position.set(point.x-h.x,.018,point.z-h.z);
        g.children[2].scale.setScalar(.18+u*.23);
      }
      g.renderOrder=night?1:0;
      for(let i=h.kind==='line'?0:g.children.length-1;i<g.children.length;i++){
        const section=g.children[i] as THREE.Mesh;
        section.visible=!((h.artillery?.intercepted??0)&(1<<i));
        section.material=missile?.payload==='cluster'?this.clusterArea:h.delay>0?this.warningMat:this.fireMat;
      }
    }
    for (const [id, g] of this.hazardViews) if (!hazardIds.has(id)) { this.scene.remove(g); this.hazardViews.delete(id); }
    const ids = new Set(sim.pickups.map(p => p.id));
    for (const [id, g] of this.pickupViews) if (!ids.has(id)) { this.disposeGroup(g); this.pickupViews.delete(id); }
    for (const p of sim.pickups) {
      let g = this.pickupViews.get(p.id);
      const block=p.kind==='module'&&Math.hypot(p.x-sim.player.x,p.z-sim.player.z)<3?sim.moduleBlock(p,sim.player):'';
      const key=`${p.kind}:${p.module}:${this.mobile}`;
      if(g&&g.userData.displayKey!==key){this.disposeGroup(g);this.pickupViews.delete(p.id);g=undefined;}
      if(!g){g=makePickup(p,this.mobile?undefined:label);g.userData.displayKey=key;this.scene.add(g);this.pickupViews.set(p.id,g);}
      const lock=g.getObjectByName('pickup-lock');if(lock)lock.visible=!!block;
      if(p.kind==='module'&&p.batchId&&p.batchId===sim.lootBatch?.id&&wreckActive(sim.expedition?.operation)){
        g.visible=false;continue;
      }
      updatePickup(g,p,this.clock,viewWidth(this.camera,p)/this.layout.width,this.mobile,this.reducedMotion,sim.elapsed,this.layout.phoneLandscape);
      g.position.y+=this.elevation(g.position);
    }
    // On touch the crate itself is the legend. Skip all texture, projection and packing work.
    if(this.mobile||!sim.pickups.length)return;
    const labels:LootLabel[]=[];
    for(const p of sim.pickups){
      const g=this.pickupViews.get(p.id)!,tag=g.getObjectByName('pickup-label');if(!tag)continue;g.updateMatrixWorld(true);
      const q=tag.getWorldPosition(new THREE.Vector3()).project(this.camera);
      const x=(q.x+1)*this.layout.width/2,y=(1-q.y)*this.layout.height/2;
      const upp=viewWidth(this.camera,p,tag.position.y+g.position.y)/this.layout.width;
      tag.visible=g.visible&&q.z>=-1&&q.z<=1&&x>-50&&x<this.layout.width+50&&y>30&&y<this.layout.height-60;
      if(tag.visible)labels.push({id:p.id,x,y,width:tag.scale.x/upp,height:tag.scale.y/upp,module:p.kind==='module'});
    }
    const own=this.screen(sim.player);
    const labelTop=this.layout.free.top;
    const labelBottom=this.layout.height-70;
    const reserved=sim.player.hp>0?[{left:own.x-32,top:own.y-55,width:64,height:80}]:[];
    if(labels.length)reserved.push(...this.hudExclusions);
    for(const p of sim.pickups)if(p.kind==='module'){
      const root=this.pickupViews.get(p.id)!,body=root.getObjectByName('pickup-body')!;if(!root.visible)continue;
      const center=body.getWorldPosition(new THREE.Vector3()).project(this.camera),x=(center.x+1)*this.layout.width/2,y=(1-center.y)*this.layout.height/2;
      if(center.z< -1||center.z>1)continue;
      const radius=1.4*body.scale.x*this.layout.width/viewWidth(this.camera,p);reserved.push({left:x-radius,top:y-radius,width:radius*2,height:radius*2});
    }
    const packed=placeLootLabels(labels,this.layout.width,labelTop,labelBottom,reserved);
    for(const p of sim.pickups){
      const g=this.pickupViews.get(p.id)!,tag=g.getObjectByName('pickup-label'),line=g.getObjectByName('pickup-leader');if(!tag||!line)continue;
      const rect=packed.get(p.id);tag.visible=!!rect;line.visible=!!rect&&g.visible;
      if(!rect)continue;
      tag.scale.x=rect.width*viewWidth(this.camera,p,tag.position.y+g.position.y)/this.layout.width;
      const ndc=tag.getWorldPosition(new THREE.Vector3()).project(this.camera);
      ndc.x=(rect.left+rect.width/2)/this.layout.width*2-1;ndc.y=1-(rect.top+rect.height/2)/this.layout.height*2;
      const world=ndc.unproject(this.camera);tag.position.copy(world.sub(g.position));
      const start=new THREE.Vector3(0,g.getObjectByName('pickup-body')!.position.y+.4,0);
      const direction=tag.position.clone().sub(start);line.position.copy(start);line.scale.set(1,direction.length(),1);line.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),direction.normalize());
    }
  }
  drawRemote(view:Simulation,frame:Extract<ArenaMessage,{type:'frame'}>){
    const {width,height}=frame.layout;
    if(this.layout.width!==width||this.layout.height!==height)this.renderer.setSize(width,height,false);
    if(this.remoteRatio!==frame.ratio){
      this.remoteRatio=frame.ratio;
      this.updatePixelRatio();
    }
    this.layout=frame.layout;
    this.hudExclusions.length=0;
    this.hudExclusions.push(...frame.exclusions);
    this.remoteCamera=frame.camera;
    this.reducedMotion=frame.reducedMotion;
    Object.assign(this,frame.controls);
    this.crew=frame.members;this.handle(frame.events,view);
    this.render(view,frame.dt,1,frame.members);
  }
  render(sim: Simulation, dt: number, alpha=1, members:readonly Member[]=[], overview=false) {
    this.crew=members;
    const driving=this.aimAllowed&&sim.phase==='playing'&&!sim.opening&&!overview&&!sim.focus&&sim.player.hp>0;
    if(this.host&&driving&&this.cameraMode==='chase'&&sim.breakTime<=0){
      this.chaseHud??=new ChaseHud(this.host);
      this.chaseHud.update(sim,this.chaseYaw??sim.player.angle,dt,this.mobile);
    }else if(this.chaseHud)this.chaseHud.clear();
    if(!driving||this.cameraMode!=='chase'){
      this.shots.reset();
      this.bossBlastLeft=0;
    }else this.bossBlastLeft=Math.max(0,this.bossBlastLeft-dt);
    const recoil=this.shots.advance(dt);
    if(this.hitMarker&&!this.shots.markTime)this.clearHitMarker();
    if(this.previewRect&&this.preview){
      this.previewTime+=dt;
      if(this.mobile&&this.previewTime<1/30-.001)return;
      const elapsed=Math.min(.1,this.previewTime);
      this.previewTime=0;
      this.showroom.draw(this.renderer,this.preview.root,this.previewRect,this.layout.width,this.layout.height,this.reducedMotion?0:elapsed);
      return;
    }
    if(this.mobile&&(sim.phase==='menu'||sim.phase==='over')){
      this.idleTime+=dt;
      if(this.idleTime<1/12)return;
      dt=Math.min(.1,this.idleTime);this.idleTime=0;
    }else this.idleTime=1;
    const mobileSquad=this.mobile&&sim.network&&!sim.pvp&&!sim.expedition?.eclipse;
    this.scene.visibleOnly=mobileSquad&&sim.phase==='playing';
    const ratio=this.host?devicePixelRatio:this.remoteRatio;
    if(!this.thread?.active&&this.mobile&&sim.phase==='playing'&&this.quality.sample(dt,mobileSquad?ratio:undefined))this.applyQuality();
    const threaded=this.thread?.available&&this.scene.visibleOnly&&!overview&&this.simplified;
    if(!threaded)this.thread?.stop();
    const moving = sim.phase !== 'paused' && sim.phase !== 'over'; const delta = moving ? dt : 0; this.clock += delta;
    const chaseYaw=driving&&(this.cameraMode==='chase'||this.remoteCamera)?this.chaseYaw:undefined;
    const playerPose=this.motion.sample(sim.player,alpha,!moving,chaseYaw);
    if(!this.remoteCamera){
      if(driving&&this.cameraMode==='chase')this.drive=this.driveMotion.update(playerPose,delta,sim.dashTime);
      else if(this.drive){this.driveMotion.reset();this.drive=undefined;}
    }
    const tankPose=(tank:Tank)=>tank.id===sim.player.id?playerPose:this.motion.sample(tank,alpha,!moving);
    for(const t of sim.allies??[])tankPose(t);
    const focus=sim.focus?this.motion.point(sim.focus):playerPose;
    const night=sim.expedition?.eclipse;
    const dim=night&&sim.phase==='playing'?darkness(night):undefined;
    const intro=night?seconds(night)+INTRO:0;
    const echoTime=night?seconds(night)-MIRRORS:0;
    const wide=night&&!this.reducedMotion
      ?Math.max(0,Math.min(1,echoTime+1,(COUNTDOWN-1-echoTime)/2)):0;
    const opening=night&&!this.reducedMotion&&intro<INTRO?Math.min(1,Math.max(0,(intro-5)/4)):0;
    const tactical=(sim.player.role??(sim.intercept??sim.race??sim.sector)?.roles[sim.player.id])==='artillery'&&sim.phase==='playing'&&sim.player.hp>0;
    let framingZoom=(tactical&&!opening ? .9:1)-(this.layout.portrait ? 0.65 : .27)*opening-(this.layout.portrait ? 0.44 : .21)*wide;
    let center=wide?{x:focus.x*(1-wide),z:focus.z*(1-wide)}:focus;
    const operation=sim.expedition?.operation;
    const arrival=operation?.production?sim.portals.find(p=>p.kind==='factory'):operation?.thunder||operation?.hurricane||operation?.pole?sim.portals.find(p=>p.kind==='hail'):operation&&excavatorWave(sim.wave)?sim.portals.find(p=>p.kind==='drill'):undefined;
    const finale=wreckActive(operation)?operation!.wreck:undefined;
    const age=finale?(operation!.tick-finale.start)/60:0;
    const clear=operation?wreckTiming(operation).clear:breakerDeath.clear;
    const wreck=operation?.issued&&!operation.wreck&&excavatorWave(sim.wave)?[...this.tanks.values()].find(v=>v.lastEnemy?.excavator):undefined;
    const field=sim.districtField;
    const enteringPort=sim.wave===61&&operation?.base&&!sim.enemies.length&&operation.tick<90;
    if(field===launchField){
      const u=this.reducedMotion?1:clamp01((sim.elapsed-sim.expedition!.started)/2.25);
      const pan=u*u*(3-2*u);
      const pair=operation?.siege?.omega?.pair;
      const keep=pair?operation!.siege!.walk!.origin:operation?.siege?.walk&&sim.enemies.find(e=>e.id===operation.siege?.source);
      const dx=focus.x-(keep?.x??0),dz=focus.z-(keep?.z??0);
      const d=Math.max(1,Math.hypot(dx,dz));
      const look=Math.min(this.layout.portrait ? .71 : .57,(this.layout.portrait?12:10)/d);
      // Frame the crown along the camera's depth axis independently of the
      // lateral follow. Limit the lead so the driver stays above the controls.
      const depth=dx*.65+dz*.76;
      const lift=this.layout.portrait?2:this.layout.phoneLandscape?9:6.7;
      const lead=Math.max(-12,Math.min(this.layout.phoneLandscape?19.1:17.8,.7*depth+lift));
      const shift=(lead-depth*look)*pan;
      center={x:focus.x-dx*look*pan-shift*.65,z:focus.z-dz*look*pan-shift*.76+3*(1-pan)};
      const zoom=this.layout.portrait ? .68 : this.layout.phoneLandscape ? .51 : .96;
      framingZoom*=zoom*(.68+.32*pan);
      const elapsed=orbitAge(operation);
      if(keep&&elapsed>=0){
        const pull=this.reducedMotion?1:transition(elapsed,20,167);
        const high=this.reducedMotion?0:transition(elapsed,ARRIVAL.shadow,110)*(1-transition(elapsed,ARRIVAL.brake,134));
        const lead=4.2+high*5;
        // Include the driver even when the kill shot came from a corner.
        // Pad the framing on the camera's axes, not the rotated world axes.
        const side=.76*dx-.65*dz;
        const x=Math.sign(side)*Math.max(Math.min(4,.25*Math.abs(side)),(Math.abs(side)-13)/2);
        const z=Math.sign(depth)*Math.max(Math.min(4,.25*Math.abs(depth)),(Math.abs(depth)-15)/2)-lead;
        center.x+=(keep.x+.76*x+.65*z-center.x)*pull;
        center.z+=(keep.z-.65*x+.76*z-center.z)*pull;
        framingZoom*=1-pull*(.12+high*.13);
        const {portrait,phoneLandscape,width,height}=this.layout,aspect=width/height;
        const half=portrait?12:phoneLandscape?Math.max(10.5*aspect,width/38):Math.max(29,20.5*aspect);
        const fit=Math.min(half/(Math.abs(side-x)+3),half/aspect/(.694*Math.abs(depth-z)+6));
        framingZoom+=Math.min(0,fit-framingZoom)*pull;
        if(pair){
          const u=this.reducedMotion?1:transition(elapsed,ARRIVAL.ready,59);
          const [a,b]=sim.enemies;
          const mid=a.hp&&b.hp?{x:(a.x+b.x)/2,z:(a.z+b.z)/2}:a.hp?a:b;
          const k=Math.min(.45,7/Math.max(1,Math.hypot(mid.x-focus.x,mid.z-focus.z)));
          center.x+=(focus.x+(mid.x-focus.x)*k-1.3-center.x)*u;
          center.z+=(focus.z+(mid.z-focus.z)*k-1.52-center.z)*u;
          framingZoom+=(zoom-framingZoom)*u;
        }
      }
    }else if(operation?.base&&!operation.fort&&(overview||(enteringPort||sim.breakTime>0)&&!this.reducedMotion)){
      // Only widen on a clear field. Ease back to the driver before the
      // next portal, except for the continuous approach to the final apron.
      const elapsed=sim.elapsed-sim.expedition!.started-operation.tick/60;
      const u=overview?1:enteringPort&&!sim.breakTime?clamp01((90-operation.tick)/60):
        clamp01(Math.min(elapsed/1.27,sim.wave===66?1:sim.breakTime/1.28));
      // On desktop put the tower just to the right of the award banners.
      const pan=u*u*(3-2*u),{portrait,phoneLandscape}=this.layout;
      const x=portrait?2:phoneLandscape?-8:-15,z=portrait||phoneLandscape?-9:1;
      const zoom=portrait ? .35 : phoneLandscape ? .29 : .50;
      const distance=Math.hypot(focus.x-x,focus.z-z);
      const pull=pan*Math.min(1,(portrait?21:phoneLandscape?24:33)/Math.max(1,distance));
      center={x:focus.x*(1-pull)+x*pull,z:focus.z*(1-pull)+z*pull};
      framingZoom*=1-(1-zoom)*pan;
    }else if(operation&&(operation.production||operation.thunder||operation.pole||this.layout.portrait||this.layout.phoneLandscape)){
      const boss=arrival??sim.enemies.find(e=>principalKind(e.kind))??(finale?{...finale,kind:operation.production?'factory' as const:operation.thunder||operation.hurricane||operation.pole?'hail' as const:'drill' as const}:wreck?.lastEnemy);
      const radius=boss&&principalKind(boss.kind)?principalSize(boss.kind,sim.wave).radius:0;
      if(boss&&radius>2.5){
        const dx=boss.x-focus.x,dz=boss.z-focus.z;
        const battery=operation.production||operation.pole||operation.thunder||operation.hurricane&&this.layout.portrait;
        const near=clamp01(((operation.foundry?50:battery?34:22)-Math.hypot(dx,dz))/8);
        // Keep the controls anchored to the driver while fitting the near side
        // of a large chassis and its firing lane in portrait.
        const stage=arrival?Math.min(1,(C.waves.warning-arrival.remaining)/.52):
          finale?clamp01((clear-age)/1.16):
          wreck?.retired!==undefined?Math.max(0,1-(this.clock-wreck.retired)/cue.clear):1;
        const weight=near*near*(3-2*near)*stage*stage*(3-2*stage);
        const look=Math.min(operation.foundry ? .45 : operation.pole ? .52 : operation.arsenal ? .47 : operation.thunder ? .49 : battery ? .45 : .32,(operation.foundry?17:operation.pole?12:operation.arsenal?10:operation.thunder?9:battery?7.4:3.5)/Math.max(1,Math.hypot(dx,dz)))*weight;
        center={x:focus.x+dx*look,z:focus.z+dz*look};
        const desktopBattery=(operation.boiler||operation.arsenal||operation.pole||operation.thunder)&&!this.layout.portrait&&!this.layout.phoneLandscape;
        framingZoom*=1-weight*(operation.foundry?Math.min(.44,.18+Math.hypot(dx,dz)*.008):desktopBattery ? .085 : battery?Math.min(.35,Math.hypot(dx,dz)*.014):.035*radius);
      }
    }
    if(finale&&!operation?.production&&!operation?.thunder&&!operation?.pole&&!operation?.hurricane&&!this.reducedMotion&&!sim.remainingToSpawn&&!sim.enemies.length&&!sim.portals.length&&
        !operation?.mine?.loads.some(t=>t>0)){
      // Keep the driver in shot. Ease back to the play view before loot lands.
      const u=clamp01(Math.min(age/1.2,(clear-age)/1.35));
      const dx=finale.x-center.x,dz=finale.z-center.z;
      const pull=u*u*(3-2*u)*Math.min(.62,6/Math.max(1,Math.hypot(dx,dz)));
      center={x:center.x+dx*pull,z:center.z+dz*pull};
    }
    if(sim.race&&sim.phase!=='menu'){
      const station=RACE.stops.find(s=>Math.abs(s.x-focus.x)<25);
      if(station){
        const approach=Math.min(1,(25-Math.abs(station.x-focus.x))/16);
        const weight=approach*approach*(3-2*approach);
        framingZoom*=1-weight*(this.layout.portrait ? 0.27 : 0.12);
        // Look into the yard, limiting the shift to keep the local tank under control.
        const shift=(d:number)=>Math.max(-3,Math.min(3,d*.35))*weight;
        center={x:focus.x+shift(station.x+2-focus.x),z:focus.z+shift(-focus.z)};
      }
    }
    const district=sim.expedition?.arena;
    const surface=districtSurface(district,field);
    if(district!==this.activeDistrict||this.surface!==surface||field===launchField&&this.north?.field!==field){
      this.surface=surface;
      if(this.activeDistrict===1||this.activeDistrict===2||this.activeDistrict===3)this.marks.clear();
      if(this.activeDistrict!==undefined)this.fortressWaves.reset();
      this.activeDistrict=district;
      this.cameraRig.reset();this.clearTracks();
      // The hangar and the first district reuse numeric crate IDs at different locations.
      for(const group of this.obstacleViews.values())this.disposeGroup(group);
      this.obstacleViews.clear();this.obstacleSignature='';
    }
    if(this.remoteCamera){
      // Match the exact projection used by touch aiming and screen-space markers.
      this.camera=this.cameraRig.restore(this.remoteCamera,this.layout);
    }else{
      const mode=sim.phase==='menu'||sim.phase==='intro'||sim.opening||overview?'classic':this.cameraMode;
      if(mode==='classic'){
        this.camera=this.cameraRig.camera;
        this.camera.zoom=framingZoom;
        this.cameraRig.update(center,sim.phase,delta,this.reducedMotion,sim.previousPhase,
          sim.pvp||district!==undefined?sim.arenaBounds:undefined,district!==undefined);
      }else{
        const angle='angle' in focus&&typeof focus.angle==='number'?focus.angle:sim.player.angle;
        this.camera=this.cameraRig.perspective({
          player:focus,elevation:this.elevation(focus),angle,zoom:framingZoom,recoil,
          dashing:driving&&sim.dashTime>0,
          surrounding:this.awareness?.surrounding,
          bossProximity:Math.max(this.awareness?.bossProximity??0,this.showingBossBlast?this.blastFraming:0),
          obstacles:sim.obstacles,tallCrate:district===5?dockFreight:undefined,
        },delta,this.reducedMotion);
        if(this.chaseHud&&driving){
          if(!sim.network)for(const enemy of sim.enemies)tankPose(enemy);
          this.chaseHud.sight(sim,this,this.skillAim);
        }
      }
      if(this.thread&&threaded){
        const {aiming,aimAllowed,skillAim,skillPreview,kit}=this;
        if(this.thread.submit(dt,{view:sim,members,layout:this.layout,ratio,reducedMotion:this.reducedMotion,
          exclusions:this.hudExclusions,camera:cameraFrame(this.camera),
          controls:{aiming,aimAllowed,chaseYaw,skillAim,skillPreview,kit,drive:this.drive}})){
          // Network poses are already interpolated. Project HUD markers
          // directly from them, without retaining the previous local draw.
          this.motion.reset();
          this.damagePulse.advance(dt);
          return;
        }
      }
    }
    const raceOnField=!!sim.race&&sim.phase!=='menu';
    this.yardWorld.visible=!!sim.intercept;this.sectorWorld.visible=sim.sector?.map===0;this.coopWorld.visible=(!sim.pvp&&district===undefined)||!!sim.race&&!raceOnField;
    const holiday=sim.phase==='playing'?activeHoliday(sim.holiday,sim.elapsed):undefined;
    const drivers=holiday?(sim.allies??[sim.player]).map(tank=>({...tank,...tankPose(tank)})):[];
    this.holidayView.root.visible=!night||intro<4;
    const blackout=!!night&&intro>=3;
    this.festive.visible=!blackout;
    this.holidayView.update(holiday,sim.elapsed,night&&intro>2?0:delta,focus,this.camera,drivers,sim.race,this.mobile,this.reducedMotion,this.simplified);
    if(sim.race&&raceOnField){
      if(!this.raceView){this.raceView=new RaceView(decal);this.scene.add(this.raceView.root);}
      this.raceView.render(sim.race,sim.elapsed,sim.hazards,sim.enemies,dt,this.reducedMotion,sim.localId);
    }else{
      if(this.raceView)this.raceView.root.visible=false;
    }
    if(sim.sector){
      if(!this.sectors){this.sectors=new SectorView(decal);this.scene.add(this.sectors.root);}
      this.sectors.root.visible=true;
      this.sectors.update(sim.sector,sim.elapsed,sim.localId,sim.capture?.status==='contested',sim.phase==='playing',this.reducedMotion);
      if(this.stationDish)this.stationDish.rotation.y=this.reducedMotion ? 0.6 : this.clock*.36;
    }else if(this.sectors)this.sectors.root.visible=false;
    const arena=district;
    // Light pools are baked into both ground textures. Rebuild only on the
    // change of district, power state or static cover.
    const launchPad=!!sim.expedition?.operation?.fort;
    const eastPass=!!sim.expedition?.operation?.mine&&sim.wave===60;
    const alteredCover=!!sim.expedition?.operation&&(sim.wave===9||sim.wave===15||sim.wave===18||sim.wave===20||sim.wave===25||sim.wave===27||sim.wave===30||sim.wave===35||sim.wave===45||sim.wave===50||sim.wave===55);
    if(arena!==undefined&&field&&(this.north?.id!==arena||this.north.blackout!==blackout||this.north.launchPad!==launchPad||this.north.eastPass!==eastPass||this.north.alteredCover!==alteredCover||this.north.field!==field)){
      this.north?.dispose();
      this.north=this.districtPreview.take(arena,field,sim.obstacles,blackout,eastPass,launchPad,alteredCover);
      this.scene.add(this.north.root);
    }
    if(this.north){
      this.north.root.visible=arena!==undefined;
      if(this.north.root.visible)this.north.update(this.clock,this.reducedMotion,sim,this.camera instanceof THREE.PerspectiveCamera);
    }
    this.fortressWaves.update(sim.life?.fronts,sim.elapsed,this.reducedMotion,this.mobile,arena===undefined?undefined:this.north?.floor);
    const lightX=sim.pvp||district!==undefined?focus.x:0,lightZ=sim.pvp||district!==undefined?focus.z:0;
    this.sunlight.target.position.set(lightX,0,lightZ);
    this.sunlight.position.set(lightX-15,28,lightZ+9);
    this.sunlight.intensity=raceOnField?1.86:!sim.pvp&&arena===1?1.8:3.1;
    this.scene.background=raceOnField?raceSky:arena===undefined?null:this.north!.background;
    if(raceOnField){
      const district=RACE_DISTRICT_BOUNDS.findIndex(x=>x>focus.x)-1;
      this.sunlight.color.lerp(raceSunTints[district]??sunTint,1-Math.exp(-delta/.34));
    }else this.sunlight.color.copy(arena===undefined?sunTint:this.north!.sun);
    const wave=operation?.siege?.walk;
    if(operation&&wave&&!operation.siege!.done&&!this.reducedMotion&&(wave.move==='out'||wave.move==='back')){
      const charge=pulseLight(wave,operation.tick),pass=pulsePass(wave,operation.tick,sim.player);
      this.sunlight.color.lerp(wave.move==='out'?burstTint:returnTint,.48*charge+.33*pass);
      this.sunlight.intensity+=1.2*charge+1.7*pass;
      if(pass&&moving)this.shake=Math.max(this.shake,pass*(safeGap(wave,sim.player) ? .115 : .264));
    }
    const weather=sim.sector&&sectorWeather(sim.sector,sim.elapsed);
    if(weather==='night'||weather==='blackout'){
      this.sunlight.color.setHex(0x779cee);
      this.sunlight.intensity=weather==='night'?1.5:.38;
    }
    const cargo=sim.intercept?.cargo;
    if(night){
      this.eclipseWorld??=new EclipseWorld(this.scene);
      this.eclipseWorld.update(sim,night,this.camera,this.sunlight,this.sky,this.reducedMotion);
    }else if(this.eclipseWorld?.root.visible){
      this.eclipseShots.reset();this.eclipseHazards.reset();
      this.eclipseWorld.root.visible=false;this.sky.color.setHex(0xccefff);this.sky.intensity=2.4;
    }
    if(!night){
      const dark=quarterAlert(operation).dark;
      this.sky.intensity=2.4-dark*1.04;
      this.sunlight.intensity*=1-.49*dark;
    }
    const ready=aimsAtGround(sim.player)&&(sim.elapsed>=(sim.player.kit?.next??Infinity)||canShift(sim.player,sim.elapsed)||sim.player.role==='assault'&&!!sim.player.kit?.field);
    const preview=this.aimAllowed&&ready?this.skillPreview:undefined;
    const cursor=this.aimAllowed&&(tactical||!this.mobile&&ready&&this.aiming)?this.skillAim:undefined;
    const target=preview??cursor;
    const area=target&&!sim.breakTime?aimArea(sim,target,!!preview):undefined;
    this.streets.update(sim,delta,focus,this.reducedMotion,this.mobile,area);
    const carrier=cargo?.carrier!=null?sim.allies?.find(tank=>tank.id===cargo.carrier):undefined;
    if(sim.intercept){
      this.yard??=new YardView(this.yardWorld,decal);
      this.yard.update(sim.intercept,sim.elapsed,sim.phase==='playing',carrier,this.reducedMotion);
    }
    // Static district cover is part of the combined world mesh. Only crates
    // and the independent non-expedition modes need per-obstacle views.
    const props=field===launchField?sim.obstacles.filter(o=>o.kind==='crate'):
      district===5&&sim.life?sim.obstacles.filter(dockFreight):sim.life||sim.intercept?[]:district===undefined&&!sim.sector?sim.obstacles:sim.obstacles.filter(o=>o.kind==='crate');
    const signature = props.map(o => o.id).join(',');
    if (signature !== this.obstacleSignature) {
      for (const [id, group] of this.obstacleViews) if (!props.some(o => o.id === id)) { this.disposeGroup(group); this.obstacleViews.delete(id); }
      for (const o of props) if (!sim.race&&!this.obstacleViews.has(o.id)) {
        const group = new THREE.Group(); group.position.set(o.x, this.elevation(o), o.z);
        const model=district===5&&freight(o.id)?portContainer(o):obstacleModel(o,!!sim.intercept);
        group.add(coverFade(model));
        this.scene.add(group); this.obstacleViews.set(o.id, group);
      }
      this.obstacleSignature = signature;
    }
    // Dock freight switches from permanent cover to a destructible
    // obstacle on waves 25, 27 and 30. A dropped crate can change position.
    if(district===5){
      const hp=operation?.hurricane?210:operation?.arsenal?180:140;
      for(const o of props)if(freight(o.id)){
        const view=this.obstacleViews.get(o.id);
        if(!view)continue;
        view.position.set(o.x,this.elevation(o),o.z);
        const damage=1-o.hp/hp;
        view.scale.y=1-.42*damage;view.rotation.z=damage*.14;
        if(damage>.32&&!this.reducedMotion&&Math.floor((this.clock-delta)*4)!==Math.floor(this.clock*4))
          this.particle({...o,y:1.62},'smoke',.39,.94);
      }
    }
    if(operation?.production&&!this.reducedMotion){
      const pipe=operation.boiler?FIREBOX:DOCK;
      const a=operation.arsenal??operation.foundry,boss=sim.enemies.find(e=>e.kind==='factory');
      if(!this.arsenalSmoke){
        this.arsenalSmoke=new ArsenalSmoke();this.scene.add(this.arsenalSmoke.mesh);
      }
      this.arsenalSmoke.update(operation,boss,sim.player,delta,this.mobile,this.surface);
      const base=finale??boss,rate=finale||(a?.boost??0)>operation.tick?15:6;
      if(base&&Math.floor(this.clock*rate)!==Math.floor((this.clock-delta)*rate)){
        const angle=finale?.angle??boss!.bodyAngle;
        for(const k of [-1,1]){
          const at=relative(base,angle,k*pipe.pipeX,pipe.pipeZ);
          if(finale){
            const puff=this.particle({...at,y:2.7},'smoke',.93,.91);
            puff.vy=2.1+Math.random()*1.47;
          }
          if(finale||(a?.boost??0)>operation.tick)this.particle({...at,y:finale?2.36:pipe.pipeY},'fire',.47,.29);
        }
      }
    }else if(this.arsenalSmoke?.mesh.visible)this.arsenalSmoke.reset();
    if(operation?.hurricane||operation?.thunder){
      if(finale&&!this.reducedMotion&&Math.floor(this.clock*20)!==Math.floor((this.clock-delta)*20)){
        const side=age<1.8?-1:1;
        const source=relative(finale,finale.angle,side*1.53,-.68);
        const puff=this.particle({...source,y:age<2.4?2.85:1.33},'smoke',age<2.4 ? .63 : 1.35,1);
        puff.vy=2.3+Math.random()*1.6;
        if(age<3.16){
          this.particle({...source,y:2.45},'fire',.5+Math.random()*.67,.27);
          for(let i=0;i<3;i++)this.particle({...source,y:2.6},'spark',.11,.55);
        }
      }
      const boss=sim.enemies.find(e=>e.kind==='hail');
      if(boss&&!this.reducedMotion){
        const vent=operation.thunder?boss.state==='recover':overheated(operation);
        const rate=vent?14:boss.hp<=.2*boss.maxHp?18:5;
        if(Math.floor((this.clock-delta)*rate)!==Math.floor(this.clock*rate)){
          for(const side of [-1,1]){
            if(vent){
              const at=relative(boss,boss.bodyAngle,side*2.38,-1.53);
              const puff=this.particle({...at,y:3.45},'smoke',.51,.68);
              puff.mesh.material=this.steamMat;
              puff.vx=side*2.6*Math.cos(boss.bodyAngle);puff.vz=-side*2.6*Math.sin(boss.bodyAngle);
              puff.vy=3.3+Math.random()*1.4;
              continue;
            }
            const broken=!!operation.hurricane&&!operation.hurricane.parts[1+side].hp;
            const at=relative(boss,boss.bodyAngle,side*1.92,broken?-.59:operation.thunder?-3.27:-4.06);
            const plume=this.particle({...at,y:2.64},'smoke',broken ? .54 : .26,.75);
            plume.vy=2.23;
            if(broken||rate===18)this.particle({...at,y:2.55},'spark',.135,.4);
          }
        }
      }
      if(!this.reducedMotion&&Math.floor((this.clock-delta)*6)!==Math.floor(this.clock*6)){
        for(const f of operation.hurricane?.burns??[]){
          const spark=this.particle({...relative(f,f.angle,0,Math.sin(this.clock*19)*f.half),y:.54},'spark',.13,.29);
          spark.vx*=.22;spark.vz*=.22;spark.vy=3.4;
        }
      }
    }
    const friends=sim.allies??[sim.player,sim.lev];
    const present = new Set([...friends.map(t=>t.id), ...sim.enemies.map(e => e.id)]);
    if(arrival&&operation){
      // Render the real rig during the portal countdown and keep it under
      // the same id at handoff. No collidable enemy exists until spawn.
      present.add(arrival.id);
      const v=this.tanks.get(arrival.id)??this.makeTank(arrival.id,arrival.kind,undefined,true,0,0,operation);
      if(v.machine&&'enter' in v.machine){
        const gap=(p:Point)=>Math.hypot(p.x-arrival.x,p.z-arrival.z);
        const target=friends.reduce((best,p)=>p.hp>0&&(best.hp<=0||gap(p)<gap(best))?p:best,sim.player);
        v.root.position.set(arrival.x,GUN.rootY,arrival.z);
        v.machine.enter(arrival,operation.tick,Math.atan2(target.x-arrival.x,target.z-arrival.z),this.reducedMotion);
      }
    }
    if(finale&&operation){
      present.add(finale.id);
      const v=this.tanks.get(finale.id)??this.makeTank(finale.id,operation.production?'factory':operation.thunder||operation.hurricane||operation.pole?'hail':'drill',undefined,true,0,0,operation);
      if(v.machine&&'retire' in v.machine){
        v.root.visible=true;
        v.health.visible=v.shield.visible=v.turret.visible=v.warning.visible=false;
        v.root.position.set(finale.x,GUN.rootY,finale.z);
        v.body.rotation.y=finale.angle;
        v.machine.retire(finale,age,this.reducedMotion);
      }
    }
    for (const [id, view] of this.tanks) if (!present.has(id)) {
      if(id===operation?.wreck?.id){
        this.disposeGroup(view.root);this.tanks.delete(id);continue;
      }
      if(view.machine&&'retire' in view.machine&&view.lastEnemy&&operation?.issued&&excavatorWave(sim.wave)){
        view.retired??=this.clock;
        const age=this.clock-view.retired;
        if(age<cue.clear){
          view.health.visible=view.shield.visible=false;
          view.machine.retire(view.lastEnemy,age,this.reducedMotion);
          continue;
        }
      }else if(view.machine&&operation&&view.lastEnemy&&!this.reducedMotion){
        view.retired??=this.clock;
        const age=(this.clock-view.retired)/(view.kind==='citadel'?1.35:view.kind==='barrier'&&operation.vise?(operation.variant===3?1.52:1.16):view.kind==='squall'?(.7+operation.variant*.18):.46);
        if(age<1){
          view.machine.update(view.lastEnemy,operation,false,age);
          view.health.visible=false;view.root.position.y=-.55*age*age;
          continue;
        }
      }
      this.disposeGroup(view.root);this.tanks.delete(id);
    }
    const shadows=this.simplified?this.tankShadows:undefined;
    shadows?.clear();
    const drive=this.reducedMotion?undefined:this.drive;
    if(!drive)this.driveEffects?.clear();
    const priorPrints=this.trackIndex;
    const lod=this.tankLod;
    this.runningGear.clear();
    lod.begin(this.camera,delta);
    const consider=(t:Tank,scale:number,friendly:boolean)=>{
      if(t.hp<=0||t.netInactive)return;
      const p=tankPose(t);
      lod.consider(this.camera,this.layout.width,p,.75+this.elevation(p),scale,t.id,t.id===sim.localId,
        friendly,Math.hypot(p.x-playerPose.x,p.z-playerPose.z));
    };
    for(const t of friends)consider(t,t.id===1?GUN.levScale:1,friendlyDriver(sim,t.id));
    for(const e of sim.enemies){
      const rig=operation&&(toolKind(e.kind)||rangedKind(e.kind)||e.kind==='factory'||e.kind==='citadel');
      if(rig&&toolKind(e.kind)&&!isHidden(e))
        consider(e,principalSize(e.kind,sim.wave).radius,false);
      else if(!rig&&!isRaceBossKind(e.kind)&&!e.shade&&!isHidden(e))
        consider(e,enemyModelScale(e.kind),false);
    }
    const vehicles=this.mobile?this.quality.vehicles:desktopBudget;
    lod.resolve(vehicles);
    if(!vehicles.spray)this.driveEffects?.clear();
    if(!vehicles.exhaust)this.exhaust.clear();
    const updateTank = (t: Tank, kind: EnemyKind = 'light') => {
      const pose=tankPose(t);
      const kit=t.id===sim.localId?this.kit:0;
      const cached=this.tanks.get(t.id);
      const form=(t.id<0||(t as Enemy).shade?.type==='echo')&&t.kit?.spec!==undefined?1+t.kit.spec+(sim.wave>60?4:sim.wave>50?2:0):0;
      if(cached&&(!!cached.machine!==!!(operation&&(toolKind(kind)||rangedKind(kind)||kind==='factory'||kind==='citadel'))||cached.form!==form||cached.kind!==kind||cached.kit!==kit||!!cached.animateShade!==!!(t as Enemy).shade||cached.appearance!==`${t.skin}:${t.displayName}:${t.role??''}:${t.modules?.join(',')??''}`)){
        this.disposeGroup(cached.root);this.tanks.delete(t.id);
      }
      const local=t.id===sim.localId;
      const v=this.tanks.get(t.id)??this.makeTank(t.id,kind,t,true,kit,form,operation,!this.reducedMotion&&!(t as Enemy).shade);
      const detail=lod.get(t.id);
      const boss=t.id>1&&ENEMY_META[kind].tier!=='regular';
      // Keep unique armour and attack cues even when the chassis is tiny.
      if(detail)v.setDetail?.(boss&&detail.detail===2?1:detail.detail);
      else if(t.netInactive)v.setDetail?.(2);
      v.root.position.set(pose.x,GUN.rootY+this.elevation(pose),pose.z);
      const move=operation?.melee;
      if(!this.reducedMotion&&move?.kind==='drill'&&move.bore.mode==='bridge'&&move.hit.includes(t.id)){
        const u=(operation!.tick-move.fire)/18;
        if(u>0&&u<1)v.root.position.y+=.64*4*u*(1-u);
      }
      if(v.vents){
        const hot=(t as Enemy).enraged;
        v.vents.material=hot?ventHot:ventWarm;
        v.vents.scale.y=hot?(this.reducedMotion?2.45:2.45+.32*Math.sin(this.clock*7)):.64;
        v.health.position.y=2.54;
      }
      v.condition.update(t,this.clock,this.reducedMotion,(this.installFlash.get(t.id)??0)>this.clock,
        t.id===sim.player.id?this.damagePulse.armor:0,sim.elapsed);
      v.body.rotation.y = t.id > 1 ? pose.bodyAngle! : turn(v.body.rotation.y,pose.bodyAngle!,1-Math.exp(-delta/.065));
      if(v.tracks){
        if(!detail)v.motion?.reset();
        if(v.motion&&detail){
          if(detail.rank<vehicles.animation)v.motion.move(pose,v.body.rotation.y,delta,v.root.scale.x);
          else v.motion.reset();
        }
        const ride=detail&&detail.rank<vehicles.suspension?
          v.suspension?.sample(t,pose,v.body.rotation.y,this.clock,delta,local?drive:undefined,boss||kind==='juggernaut'):undefined;
        if(!ride)v.suspension?.reset();
        suspendHull(v.body,v.turret,v.tracks,ride,this.surface);
        v.tracks.scale.z=v.body.scale.z;
        if(local&&drive&&vehicles.spray>0){
          this.driveEffects??=new DriveEffects(this.scene);
          this.driveEffects.update(drive,pose,v.body.rotation.y,delta,this.mobile,this.surface,terrain(district,pose));
        }
      }else if(!v.machine){
        // Special and reduced-motion models have the tracks baked into the hull.
        alignToSurface(v.body.rotation,pose.x,pose.z,v.body.rotation.y,this.surface);
      }
      v.turret.rotation.y=pose.angle!;
      if(!v.machine&&kind!=='mortar'&&t.role!=='artillery'){
        // Stabilise the turret and pitch just the barrel towards its visual muzzle.
        const yaw=pose.angle!,length=GUN.normalTip*v.root.scale.x;
        const tip=this.surface?.(pose.x+Math.sin(yaw)*length,pose.z+Math.cos(yaw)*length)??0;
        v.gun.rotation.x=v.powerGuns.rotation.x=Math.atan2(v.root.position.y-GUN.rootY-tip,length);
      }
      v.gun.position.z = -t.recoil * (t.role==='artillery'?ARTILLERY_GUN.recoil:GUN.normalRecoil); v.powerGuns.position.z = -t.recoil * GUN.powerRecoil;
      const mount=v.mount;
      if(mount?.flex){
        const mast=mount.flex;
        const diff=pose.angle!-(v.turretYaw??pose.angle!);
        const speed=Math.atan2(Math.sin(diff),Math.cos(diff))/Math.max(.01,delta);
        const target=Math.max(-.25,Math.min(.25,speed*.032+(v.body.rotation.z*.74)));
        v.flex=this.reducedMotion?0:THREE.MathUtils.damp(v.flex??0,target,13,delta);
        mast[0]=v.flex;
        mast[1]=this.reducedMotion?0:v.body.rotation.x*.85+t.recoil*.095;
        v.turretYaw=pose.angle!;
      }
      if(mount?.second){
        const shift=v.gun.position.z;
        const right=this.details.barrel(t.id)>0;
        mount.second.position.z=right||!this.chaseEffects?shift:0;
        mount.barrel.position.z=!right||!this.chaseEffects?shift:0;
        v.gun.position.z=0;
      }
      if(t.role==='artillery'||kind==='mortar')seatArtillery(v.gun,pose,pose.angle!,this.surface);
      if(t.id<0&&t.role==='guardian'){
        const stowed=stowTurret(fortressPhase(t,this.reducedMotion));
        v.turret.scale.setScalar(1-.98*stowed);
        v.turret.visible=stowed<1;
      }
      const powered = sim.network ? (t.netPower??0)>0 : t.id === 0 && sim.powerTime > 0; v.powerGuns.visible = powered&&fury(t); v.gun.visible = !v.powerGuns.visible; v.shield.visible = powered || (sim.network?(t.netShield??0)>0:t.id === 0 && sim.dashTime > 0); v.root.visible = t.hp > 0; v.warning.visible = t.id > 1 && kind!=='sniper' && (t as Enemy).state === 'windup'; v.warning.scale.setScalar(1.4 + Math.sin(this.clock*16)*0.08);
      if(kind==='dockBomb'||kind==='dockRam'){
        const vehicle=t as Enemy;
        const armed=vehicle.state==='windup'||vehicle.state==='execute';
        v.warning.visible=armed&&kind==='dockBomb';
        if(kind==='dockBomb'&&v.label)v.label.visible=armed;
        if(kind==='dockRam')v.gun.position.z=vehicle.state==='execute' ? .31 : armed?-.16:0;
        else if(!this.reducedMotion){
          v.turret.scale.setScalar(armed?1.08+.095*Math.sin(this.clock*23):1);
          v.turret.rotation.x=vehicle.state==='execute' ? .14 : 0;
        }
      }
      if(kind==='dockWelder'&&(t as Enemy).dockPart!==undefined)v.warning.visible=false;
      if(kind==='sniper'&&!v.animateShade&&!this.reducedMotion){
        const shot=sim.hazards.find(h=>h.source===t.id&&h.delay<=0&&isSniperLine(h));
        if(shot)v.gun.position.z=-.42*(shot.life/SNIPER.duration)**2;
      }
      if(t.id<0&&t.role){
        if(t.role==='assault'&&sim.expedition){
          v.shield.material=shieldMaterial;
          v.shield.visible=(t.netShield??0)>0;
        }else{
          v.shield.material=powered?powerFields[t.role]:shieldMaterial;
          if(powered&&!t.netInactive)v.shield.visible=false;
        }
      }
      if(v.label&&t.id>1)v.label.visible=!dim||dim.depth<.5;
      if(v.machine&&operation){
        const e=t as Enemy;
        v.lastEnemy=e;v.warning.visible=false;v.turret.visible=false;
        // Snow masks the rig pixel by pixel. Radar contact only controls the map.
        if(!operation.pole&&!operation.hurricane&&(operation.foundry||operation.arsenal||operation.fort||operation.melee||operation.ranged||operation.vise?.chase||operation.production?.cycle)){
          v.body.rotation.y=e.bodyAngle;
          v.root.position.set(e.x,GUN.rootY+this.elevation(e),e.z);
        }
        v.machine.update(e,operation,this.reducedMotion);
        const wheels=v.condition.wheels;
        if(wheels){
          if(this.reducedMotion||!v.root.visible||isHidden(e)||vehicles.emergency)wheels.reset();
          else{
            wheels.move(v.root.position,v.body.rotation.y,delta);
            if('outlet' in v.machine&&detail?.visible&&!dim&&sim.phase==='playing'&&vehicles.exhaust){
              this.exhaust.emit(v.emitter,t,v.root.position,v.body.rotation.y,1.5,wheels,delta,
                detail.rank<vehicles.exhaust?1:0,false,district,this.surface,v.machine.outlet);
            }
          }
        }
      }
      v.warning.renderOrder=night?6:0;
      if(v.animateShade){
        const e=t as Enemy;
        if(v.label&&e.shade?.type==='echo'){
          v.label.scale.set(5.1*(1+.1*wide),1.25*(1+.4*wide),1);
        }
        v.root.visible=t.hp>0&&v.animateShade(e,this.clock,this.reducedMotion);
        v.shield.visible=!!e.shade?.power&&e.role==='guardian'||(e.shade?.shieldUntil??0)>sim.elapsed;
        if(e.shade?.type==='echo')v.shield.material=echoShield;
        v.powerGuns.visible=!!e.shade?.power&&e.role==='assault';
        v.gun.visible=!v.powerGuns.visible;
        if(e.role==='scout'&&e.shade?.power)v.root.visible=this.reducedMotion||Math.cos(this.clock*4)>.15;
      }
      v.shield.rotation.y = this.clock * 0.5;
      const chaseBars=driving&&this.camera instanceof THREE.PerspectiveCamera&&sim.breakTime<=0&&
        (t.id>1||!friendlyDriver(sim,t.id));
      v.health.visible = !chaseBars && (t.id > 1 || sim.pvp && t.id!==sim.localId) && t.hp > 0 && t.hp < t.maxHp && !(t as Enemy).excavator?.buried;
      v.health.scale.x = 1.3 * t.hp / t.maxHp;
      if(shadows&&v.root.visible&&!isHidden(t as Enemy)&&kind!=='citadel'){
        const scale=v.machine&&principalKind(kind)?principalSize(kind,sim.wave).radius:v.root.scale.x;
        shadows.add(v.root.position,v.body.rotation.y,scale,this.surface);
      }
      if(v.tracks&&v.motion&&v.root.visible&&(detail?.visible||t.netInactive))
        this.runningGear.add(v.tracks,v.motion.phase);
      if(detail&&v.motion&&v.root.visible&&!dim&&!this.reducedMotion&&sim.phase==='playing'){
        const m=v.motion,e=v.emitter,yaw=v.body.rotation.y,scale=v.root.scale.x;
        const floor=terrain(district,pose);
        if(vehicles.exhaust&&(detail.rank<vehicles.exhaust||e.strength>0||detail.rank<vehicles.spray)){
          this.exhaust.emit(e,t,v.root.position,yaw,scale,m,delta,
            detail.rank<vehicles.exhaust?(detail.detail===0?1:.5):0,
            detail.rank<vehicles.spray&&!(local&&drive),district,this.surface);
        }
        if(detail.rank<vehicles.marks&&delta>0){
          e.left+=m.left*delta;e.right+=m.right*delta;
          for(const side of [-1,1]){
            const distance=side<0?e.left:e.right;
            if(Math.abs(distance)<(local ? 0.23 : 0.4)*scale)continue;
            if(side<0)e.left=0;else e.right=0;
            const offset=side*HULL.trackX*scale;
            const x=pose.x+Math.cos(yaw)*offset,z=pose.z-Math.sin(yaw)*offset;
            this.scratch.position.set(x,.009+(this.surface?.(x,z)??0),z);
            alignToSurface(this.scratch.rotation,x,z,yaw,this.surface);
            this.scratch.scale.set(.31*scale,.008,Math.min(.62,Math.abs(distance)+.035)*(.45+.55*floor.amount));
            this.scratch.updateMatrix();
            const index=this.trackIndex++%C.limits.tracks;
            this.printTime.setX(index,this.clock);
            this.trackMesh.setMatrixAt(index,this.scratch.matrix);
            this.trackMesh.setColorAt(index,local?kitPaint[this.kit].color:this.treadColor);
          }
        }
      }else if(!v.root.visible||t.netInactive||isHidden(t as Enemy))this.exhaust.hide(t.id);
      return v;
    };
    const mode=sim.intercept??sim.race??sim.sector;
    // Hull attachments and the model must use the same displayed turn, even
    // when prediction has already reversed the simulation's heading.
    const displayed=friends.map(t=>{
      const v=updateTank(mode?.roles[t.id]==='artillery'?{...t,role:'artillery'}:t);
      return {...t,bodyAngle:v.body.rotation.y,angle:v.turret.rotation.y};
    });
    // The breaker already has a firing line. Only touch targeting needs its ground preview.
    const showArea=!!preview||(this.aiming&&sim.player.role!=='assault');
    const guide=sim.phase==='playing'&&!sim.breakTime&&!sim.opening&&sim.player.hp>0
      ?{id:sim.localId,aim:showArea?area:undefined}:undefined;
    this.roleEffects.update(displayed,this.clock,this.reducedMotion,sim.soloCrew&&friends.length===1,t=>this.motion.point(t),sim.wave,sim.elapsed,guide,members,this.surface,
      this.camera instanceof THREE.PerspectiveCamera?sim.player.id:undefined,sim);
    this.details.update(sim,this.clock,!this.reducedMotion&&sim.phase!=='menu',drive,members,t=>this.motion.point(t),this.surface);
    const bossIds=new Set<number>();
    for(const enemy of sim.enemies){
      if(operation?.siege&&enemy.kind==='citadel')continue;
      if(!isRaceBossKind(enemy.kind)){updateTank(enemy,enemy.kind);continue;}
      bossIds.add(enemy.id);
      let view=this.raceBossViews.get(enemy.id);
      if(!view){
        view=new RaceBossView(enemy.kind);
        this.raceBossViews.set(enemy.id,view);
        this.scene.add(view.root);
      }
      const pose=this.motion.sample(enemy,alpha,!moving);
      view.root.visible=true;
      view.update(enemy,{x:pose.x,z:pose.z,bodyAngle:pose.bodyAngle??enemy.bodyAngle},delta,this.clock,this.reducedMotion);
      shadows?.add(pose,pose.bodyAngle??enemy.bodyAngle,enemyModelScale(enemy.kind));
    }
    this.runningGear.flush();
    shadows?.flush();
    for(const [id,view] of this.raceBossViews)if(!bossIds.has(id)){
      this.disposeGroup(view.root);
      this.raceBossViews.delete(id);
    }
    if(night)this.eclipseShots.begin(this.clock,this.reducedMotion,!!dim,this.surface);
    this.artilleryView.update(sim.hazards,delta,this.reducedMotion,night?this.eclipseShots:undefined,sim);
    this.aimSector.update({ ...playerPose, recoil:sim.player.recoil, angle: playerPose.angle ?? sim.player.angle }, sim.obstacles, !tactical && !sim.fortressActive && this.aimAllowed && sim.player.hp > 0 && sim.phase === 'playing', sim.powerTime > 0&&fury(sim.player),delta,this.reducedMotion,this.aiming,this.surface);
    const open = sim.phase === 'menu' ? 0.85 : sim.phase === 'intro' || (sim.phase === 'paused' && sim.previousPhase === 'intro') ? Math.min(1, sim.introTime / 1.5) : 1;
    this.doorLeft.position.x = -1.48 - open * 2.4; this.doorRight.position.x = 1.48 + open * 2.4;
    this.squallRounds.begin(this.clock-delta,this.reducedMotion,operation?.variant);
    const bulletIds = new Set<number>();
    const traces:TrailShot[]=[];
    for (const b of sim.bullets) {
      const pose=this.motion.sample(b,alpha,!moving);
      if(night&&b.owner==='enemy'&&this.eclipseShots.add(b,pose,this.reducedMotion))continue;
      if(operation&&b.owner==='enemy'&&b.weapon==='squall'){
        this.squallRounds.add(b,pose);continue;
      }
      bulletIds.add(b.id);
      const heavy=isHeavyShell(b);
      const plasma=b.weapon==='omega-plasma';
      const gun=operation&&b.owner==='enemy'&&b.weapon==='barrier'?this.slug:undefined;
      let mesh=this.bulletViews.get(b.id);
      if(!mesh){
        mesh=heavy?new THREE.Mesh(heavyShellGeometry,heavyShellMaterial):new THREE.Mesh(boxGeometry,this.shotMaterial);
        this.scene.add(mesh);
        this.bulletViews.set(b.id,mesh);
      }
      const own = b.owner === 'roma' && (!sim.network || b.source === sim.localId);
      if(plasma){
        mesh.scale.set(.29,.29,1.04);
        mesh.material=this.ownShotMaterial;
      }else if(gun){
        mesh.scale.set(.32,.29,.47);
        mesh.material=gun;
      }else if(heavy){
        mesh.scale.set(HEAVY_SHELL.radius,HEAVY_SHELL.radius,HEAVY_SHELL.length);
        mesh.material=heavyShellMaterial;
      }
      else{
        mesh.scale.set(own ? .24 : b.power ? .2 : .12, own ? .17 : .12, own ? .7 : b.owner === 'enemy' ? .55 : .85);
        mesh.material=own?this.ownShotMaterial:b.owner==='enemy'?this.enemyShotMaterial:b.power?this.powerShotMaterial:this.shotMaterial;
      }
      // Keep even the plain friendly rounds in the transparent pass above the mask.
      mesh.renderOrder=dim?8:0;
      if(dim&&!Array.isArray(mesh.material)){
        const source=mesh.material;
        let lit=this.litShots.get(source);
        if(!lit){
          lit=source.clone();lit.transparent=true;lit.depthTest=lit.depthWrite=false;
          this.litShots.set(source,lit);
        }
        mesh.material=lit;
      }
      const speed=Math.hypot(b.vx,b.vz)||1;
      const behind=mesh.scale.z/2-(heavy?HEAVY_SHELL.radius:PROJECTILE.radius);
      const x=pose.x-b.vx/speed*behind,z=pose.z-b.vz/speed*behind;
      mesh.position.set(x,(b.y??.75)+(this.surface?.(x,z)??0),z);
      alignToSurface(mesh.rotation,x,z,Math.atan2(b.vx,b.vz),this.surface);
      if(this.chaseEffects&&b.weapon==='shooter')this.details.offset(b.id,mesh,this.clock);
      if(own||heavy||gun||plasma)traces.push({id:b.id,tint:plasma?(b.source===operation?.siege?.source?0xff5926:0x44daff):gun?0xff921e:undefined,x:pose.x,z:pose.z,y:b.y??.75,vx:b.vx,vz:b.vz,power:b.power,heavy});
    }
    this.squallRounds.flush();
    if(night)this.eclipseShots.flush();
    for (const [id, mesh] of this.bulletViews) if (!bulletIds.has(id)) { this.scene.remove(mesh); this.bulletViews.delete(id); }
    this.shotTrails.root.renderOrder=dim?1:0;
    this.shotTrails.update(traces,sim.obstacles,delta,this.reducedMotion,this.surface);
    const portalIds = new Set(sim.portals.map(p => p.id));
    for (const [id, group] of this.portalViews) if (!portalIds.has(id)) { this.disposeGroup(group); group.traverse(o => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); if (o.material instanceof THREE.Material) o.material.dispose(); } }); this.portalViews.delete(id); }
    for (const p of sim.portals) {
      if(p===arrival)continue;
      let group = this.portalViews.get(p.id);
      const meta=ENEMY_META[p.kind],boss=meta.tier!=='regular';
      if(!group){
        group=new THREE.Group();
        const patrol=operation?.variant===1&&p.kind==='barrier'&&!!operation.vise;
        const ring=new THREE.Mesh(new THREE.RingGeometry(.88,1.04,32,1,0,patrol?Math.PI:2*Math.PI),
          new THREE.MeshBasicMaterial({color:patrol?0xff1833:0xff6647,toneMapped:false}));
        if(patrol){
          const blue=new THREE.Mesh(new THREE.RingGeometry(.88,1.04,32,1,Math.PI,Math.PI),
            new THREE.MeshBasicMaterial({color:0x138aff,toneMapped:false}));
          ring.name='patrol-ring';ring.add(blue);
        }
        if(night){
          // The spawn circle is also a warning. Keep its silhouette, but
          // darken the name plate with the scenery.
          ring.material.transparent=true;ring.material.depthWrite=false;ring.renderOrder=5;
        }
        ring.rotation.x=-Math.PI/2;group.add(ring);
        if(boss){
          const column=new THREE.Mesh(new THREE.CylinderGeometry(.76,1,1,12,1,true),
            new THREE.MeshBasicMaterial({color:patrol?0x177aff:0xff9349,transparent:true,opacity:.32,depthWrite:false,toneMapped:false}));
          column.name='column';group.add(column);
          if(operation&&toolKind(p.kind)){
            const symbol=new THREE.Mesh(p.kind==='saw'?new THREE.RingGeometry(.38,.68,16):
              new THREE.ConeGeometry(.47,1.32,10),new THREE.MeshBasicMaterial({color:0xffce50,side:THREE.DoubleSide}));
            symbol.rotation.x=Math.PI/2;symbol.position.y=.78;
            group.add(symbol);
          }
        }
        const tag=label(p.shade?SHADES[p.shade].name:boss?meta.name:'!',
          patrol?'#ffffff':'#ffda97',patrol?'#104ba7':'#592538',boss||p.shade?2.6:.65,.65);
        if(night)tag.renderOrder=2;
        tag.position.y=boss?2.1:1.4;group.add(tag);
        this.scene.add(group);this.portalViews.set(p.id,group);
      }
      group.position.set(p.x,.07+this.elevation(p),p.z);
      group.scale.setScalar((operation&&principalKind(p.kind)?principalSize(p.kind,sim.wave).radius:boss?1.38:1)+(this.reducedMotion?0:Math.sin(this.clock*10)*.06));
      const stripe=group.getObjectByName('patrol-ring');
      if(stripe)stripe.rotation.z=this.reducedMotion?0:p.remaining*5;
      const column=group.getObjectByName('column');
      if(column){column.scale.y=this.reducedMotion?1:1.8-1.6*p.remaining/C.waves.warning;column.position.y=column.scale.y/2;}
    }
    this.objectives(sim,!!dim);this.supportView.update(sim,this.reducedMotion,delta,this.surface);
    if(dim){
      this.blindness??=new EclipseDarkness(this.scene);
      this.blindness.update(dim,this.camera,sim.focus??sim.player,friends,sim.enemies,this.tanks,members,sim.elapsed,this.reducedMotion);
    }else this.blindness?.reset();
    for(const [id,until] of this.installFlash)if(until<=this.clock)this.installFlash.delete(id);
    for (const n of this.pickupNotices) {
      n.life -= delta; const age = 2 - n.life, pop = this.reducedMotion ? 1 : Math.min(1, 0.7 + age * 3);
      n.sprite.position.y = n.baseY + (this.reducedMotion ? 0 : age * 0.75); n.sprite.scale.set(8 * pop, 1.5 * pop, 1); n.sprite.material.opacity = Math.min(1, Math.max(0, n.life / 0.6));
      const projected=n.sprite.position.clone().project(this.camera),y=(1-projected.y)*this.layout.height/2; n.sprite.visible=y>this.layout.free.top+20&&y<this.layout.free.bottom;
      if (n.life <= 0) this.disposeGroup(n.sprite);
    }
    this.pickupNotices = this.pickupNotices.filter(n => n.life > 0);
    for (const b of this.delayedBlasts) { b.delay -= delta; if (b.delay <= 0) this.blast(b.at, 1.5,false,b.boss?'boss':undefined); }
    this.delayedBlasts = this.delayedBlasts.filter(b => b.delay > 0);
    for (const p of this.particles) {
      let step=delta;
      if(p.bossAt!==undefined&&this.chaseEffects){
        const age=this.clock-p.bossAt;
        step=bossBlastAge(age)-bossBlastAge(age-delta);
      }
      p.life -= step; const progress = 1 - Math.max(0, p.life) / p.max;
      if (p.mode === 'spark' || p.mode === 'debris') { p.vy -= step * 12; p.mesh.rotation.x += step * 5; p.mesh.rotation.z += step * 3; }
      if(p.mode==='plate'){
        p.vy-=step*16;
        p.mesh.rotation.x+=step*(p.vx*2+4);
        p.mesh.rotation.z+=step*p.vz*2;
      }
      p.mesh.position.x += p.vx * step; p.mesh.position.y += p.vy * step; p.mesh.position.z += p.vz * step;
      const floor=.1+this.elevation(p.mesh.position);
      if (p.mesh.position.y < floor && p.mode !== 'ring') {
        p.mesh.position.y = floor; p.vy *= -0.3;
        if(p.mode==='plate'){p.vx*=.45;p.vz*=.45;}
      }
      p.mesh.scale.setScalar(p.size * (p.mode === 'ring' ? 0.3 + progress * 3 : p.mode === 'smoke' ? (0.3 + progress * 2) * Math.min(1, (1 - progress) * 4) : p.mode === 'fire' ? 1 - progress : Math.min(1, (1 - progress) * 4)));
      if(p.mode==='streak')p.mesh.scale.z*=9*(1-progress);
      if(p.mode==='plate'){p.mesh.scale.x*=1.7;p.mesh.scale.y*=.38;}
      if (p.life <= 0) { this.scene.remove(p.mesh); this.particlePool.push(p.mesh); }
    }
    this.particles = this.particles.filter(p => p.life > 0);
    this.effects.update(this.particles);
    this.marks.update(delta,this.surface);
    if(dim||this.reducedMotion)this.clearTracks();
    this.exhaust.draw(delta);
    this.printClock.value=this.clock;
    this.trackTimer += delta;
    if (this.trackTimer > 0.07 && sim.phase === 'playing') {
      this.trackTimer = 0;

      const h=operation?.pole??operation?.hurricane,grad=h&&sim.enemies.find(e=>e.kind==='hail');
      if(grad&&h&&!this.reducedMotion&&!dim){
        for(const side of [-1,1]){
          const track=operation?.pole?4.16:2.85;
          const speed=h.speed-side*track*h.turn*60;
          if(Math.abs(speed)<.29)continue;
          const at=relative(grad,grad.bodyAngle,side*track,-Math.sign(speed)*(operation?.pole?6.51:4.41));
          this.scratch.position.set(at.x,.011,at.z);this.scratch.rotation.set(0,grad.bodyAngle,0);
          this.scratch.scale.set(1.21,.01,.21);this.scratch.updateMatrix();
          const index=this.trackIndex++%C.limits.tracks;
          this.trackMesh.setMatrixAt(index,this.scratch.matrix);
          this.printTime.setX(index,this.clock);
          this.trackMesh.setColorAt(index,this.treadColor);
          if(Math.abs(speed)>.79){
            const dust=this.particle({...at,y:.15},'smoke',.34,.46);
            dust.vx*=.24;dust.vz*=.24;dust.vy=.55;
          }
        }
      }
    }
    // Stop submitting the entire print buffer once its newest mark has faded.
    if(this.trackIndex&&this.clock-this.printTime.getX((this.trackIndex-1)%C.limits.tracks)>4)
      this.trackIndex=0;
    if(this.trackIndex!==priorPrints){
      this.trackMesh.count=Math.min(this.trackIndex,C.limits.tracks);
      this.printTime.needsUpdate=true;
      this.trackMesh.instanceMatrix.needsUpdate=true;
      if(this.trackMesh.instanceColor)this.trackMesh.instanceColor.needsUpdate=true;
    }
    this.auroras.forEach((a, i) => { a.position.y = this.reducedMotion ? 0 : Math.sin(this.clock * 0.2 + i) * 0.5; });
    this.damagePulse.advance(dt);
    this.shake = Math.max(0, this.shake - delta * 1.2);
    const sx = !this.reducedMotion && moving ? Math.sin(this.clock * 101) * this.shake : 0, sy = !this.reducedMotion && moving ? Math.cos(this.clock * 83) * this.shake * 0.6 : 0;
    const {x,y,z}=this.camera.position;
    this.camera.position.x+=sx;this.camera.position.y+=sy;
    if(moving&&(operation?.production||operation?.thunder||operation?.hurricane||operation?.pole)&&finale&&!this.reducedMotion){
      const shock=age-(operation.boiler?FIREBOX.rupture:operation.foundry?MILL.rupture:operation.arsenal?DOCK.rupture:operation.pole?POLE.rupture:operation.thunder?RACK.rupture:HURRICANE.rupture);
      if(shock>=0&&shock<.69)this.camera.translateY(.43*Math.sin(41*shock)*(1-shock/.69)**2);
    }
    if(moving&&operation&&excavatorWave(sim.wave)){
      const m=operation.melee;
      const source=arrival??finale??wreck?.lastEnemy??sim.enemies.find(e=>e.excavator);
      const moment=arrival??(finale?{age,final:true}:wreck?.retired!==undefined?{age:this.clock-wreck.retired}:
        m?.kind==='drill'&&m.bore?{charge:m,tick:operation.tick}:undefined);
      if(source&&moment){
        const kick=borerShake(moment,Math.hypot(focus.x-source.x,focus.z-source.z),this.reducedMotion);
        // Let the driver's own hit feedback take priority over the ground shock.
        const mix=1-Math.min(1,this.shake*2.5);
        this.camera.translateX(kick.x*mix);this.camera.translateY(kick.y*mix);
      }
    }
    const siege=operation?.siege;
    if(siege||this.repairTag)this.updateRepairTag(siege&&repairStatus(siege,operation.tick,sim.enemies.find(e=>e.id===siege.source)));
    this.renderer.render(this.scene,this.camera);
    this.camera.position.set(x,y,z);this.camera.updateMatrixWorld();
    if(this.mobile&&sim.network){
      if(sim.phase==='playing'&&sim.breakTime>0&&operation)this.districtPreview.step(sim.wave,this.renderer);
      else this.districtPreview.clear();
      if(!this.simplified&&!sim.pvp&&(sim.phase==='menu'||sim.phase==='playing'))
        this.prepareShaders(sim.phase==='menu'?'lobby':'battle');
    }
  }
  tankStats(){
    return {levels:this.tankLod.counts(),exhaust:this.exhaust.mesh.count,marks:this.trackMesh.count};
  }
  stats() { const frame=this.thread?.frame;return { vehicles:frame?.vehicles??this.tankStats(),threaded:!!frame,pixelRatio:frame?.pixelRatio??this.renderer.getPixelRatio(),friendlySkins:[...this.tanks.entries()].filter(([id])=>id<2).map(([id,v])=>({id,appearance:v.appearance,color:((v.body.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHexString()})),drawCalls:frame?.drawCalls??this.renderer.info.render.calls, triangles:frame?.triangles??this.renderer.info.render.triangles, geometries: this.renderer.info.memory.geometries, textures: this.renderer.info.memory.textures, trails:this.shotTrails.stats(),laser:this.aimSector.root.visible,particles: this.particles.length, tanks: this.tanks.size+this.raceBossViews.size, bullets: this.bulletViews.size+this.squallRounds.count+this.eclipseShots.bullets, portals: this.portalViews.size, hazards: this.hazardViews.size+this.eclipseHazards.count+this.sniperEffects.count, pickups: this.pickupViews.size, particlePool: this.particlePool.length, pickupNotices: this.pickupNotices.length }; }
}
