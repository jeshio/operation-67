import type {BattleMode} from './battle-mode';
import type {Commit} from './protocol';

export const KITS=[
  {name:'Базовый',level:1,color:0x829ca2},
  {name:'Полюс',level:1,color:0x28dddb},
  {name:'Заря',level:2,color:0xff7559},
  {name:'Янтарь',level:4,color:0xffbd36},
] as const;
const BONUS=40;
const limit=1e8;
const number=(n:unknown)=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=limit?n:0;
export const careerDay=(now:Date)=>Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())/86400000;
interface Cursor {key:string;time:number;wave:number;score:number;xp:number}
interface Progress {xp:number;waves:number;points:number;time:number;date:number;today:number;completed:number;kit:number;recent:Cursor[]}

export class Career {
  private p:Progress={xp:0,waves:0,points:0,time:0,date:0,today:0,completed:0,kit:0,recent:[]};
  constructor(private storage:Pick<Storage,'getItem'|'setItem'>|null,private key:string){
    try{
      const data=JSON.parse(storage?.getItem(key)??'null');
      if(!data)return;
      for(const field of ['xp','waves','points','time','date','today','completed'] as const)this.p[field]=number(data[field]);
      const kit=number(data.kit);
      if(KITS[kit]?.level<=this.level)this.p.kit=kit;
      if(Array.isArray(data.recent))for(const item of data.recent.slice(-12)){
        if(typeof item?.key==='string'&&item.key.length<=160)this.p.recent.push({key:item.key,
          time:number(item.time),score:number(item.score),wave:number(item.wave),xp:number(item.xp)});
      }
    }catch{/* Corrupt or unavailable local storage leaves a usable in-memory profile. */}
  }
  progress(){return structuredClone(this.p);}
  get level(){return 1+Math.floor(this.p.xp/100);}
  get xp(){return this.p.xp;}
  get equipped(){return this.p.kit;}
  get badges(){
    return [
      {name:'На связи',detail:'5 минут в бою',earned:this.p.time>=300},
      {name:'Рубеж',detail:'5 волн пройдено',earned:this.p.waves>=5},
      {name:'Отряд 67',detail:'6 700 очков отряда',earned:this.p.points>=6700},
      {name:'Вахта',detail:'3 задания дня',earned:this.p.completed>=3},
    ];
  }
  daily(now=new Date()){
    const date=careerDay(now);
    const task=[
      {label:'Проведи 3 минуты в бою',goal:180,unit:' с',stat:'time'},
      {label:'Пройди 3 волны в отряде',goal:3,unit:'',stat:'wave'},
      {label:'Набери 1 500 очков с отрядом',goal:1500,unit:'',stat:'score'},
    ][date%3];
    return {...task,date,bonus:BONUS,value:date===this.p.date?Math.min(task.goal,this.p.today):0};
  }
  equip(index:number){
    if(!Number.isInteger(index)||!KITS[index]||KITS[index].level>this.level)return false;
    this.p.kit=index;this.save();return true;
  }
  earned(id:string,round:number){return this.p.recent.find(row=>row.key===id+':'+round)?.xp??0;}
  // Use cumulative confirmed milestones so replay, rollback, and a new host cannot double pay.
  observe({matchId,round,state}:Commit,mode:BattleMode,now=new Date()){
    if(round<1||state.phase==='menu'||!Number.isFinite(state.elapsed)||state.elapsed<0)return;
    const key=matchId+':'+round,coop=mode==='coop';
    const time=number(Math.floor(state.elapsed/15)*15);
    const wave=coop?number(state.wave-1):0;
    const score=coop?number(Math.floor(state.score)):0;
    let row=this.p.recent.find(item=>item.key===key);
    if(!row){
      // A late join starts at the current team totals.
      row={key,time,wave,score,xp:0};
      if(state.elapsed<5){row.score=0;row.wave=0;}
      this.p.recent.push(row);
      if(this.p.recent.length>12)this.p.recent.shift();
      this.save();
    }
    const seconds=Math.max(0,time-row.time),waves=Math.max(0,wave-row.wave),points=Math.max(0,score-row.score);
    if(!seconds&&!waves&&!points)return;
    row.time+=seconds;row.wave+=waves;row.score+=points;
    const previousAwards=Math.floor(this.p.points/250);
    this.p.time+=seconds;this.p.waves+=waves;this.p.points+=points;
    let earned=seconds/3+waves*15+(Math.floor(this.p.points/250)-previousAwards)*5;
    const task=this.daily(now);
    this.p.date=task.date;
    this.p.today=task.value+(task.stat==='wave'?waves:task.stat==='score'?points:seconds);
    if(task.value<task.goal&&this.p.today>=task.goal){earned+=BONUS;this.p.completed++;}
    this.p.xp+=earned;row.xp+=earned;this.save();
  }
  private save(){try{this.storage?.setItem(this.key,JSON.stringify(this.p));}catch{/* Session progress still works. */}}
}
