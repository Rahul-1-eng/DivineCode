import {isWalkable,type Vec} from './divineVerse';
export const shuttleStops=[
 {name:'South plaza',point:{x:0,z:14},exit:{x:0,z:10}},
 {name:'Engineering Studio',point:{x:-25,z:14},exit:{x:-26,z:14}},
 {name:'Algorithm Academy',point:{x:-25,z:-14},exit:{x:-26,z:-14}},
 {name:'Career Centre',point:{x:0,z:-29},exit:{x:0,z:-27}},
 {name:'Contest Arena',point:{x:25,z:-13},exit:{x:25,z:-12}},
 {name:'Interview Lab',point:{x:25,z:14},exit:{x:25,z:13}}
] as const;
export const shuttleDwell=5;
const speed=10;
const paths:Vec[][]=[
 [shuttleStops[0].point,shuttleStops[1].point],
 [shuttleStops[1].point,shuttleStops[2].point],
 [shuttleStops[2].point,{x:0,z:-14},shuttleStops[3].point],
 [shuttleStops[3].point,{x:0,z:-13},shuttleStops[4].point],
 [shuttleStops[4].point,shuttleStops[5].point],
 [shuttleStops[5].point,shuttleStops[0].point]
];
export const shuttlePath=paths.flatMap(p=>p.slice(0,-1));
type Segment={a:Vec;b:Vec;length:number;heading:number};
const segments=paths.map(p=>p.slice(0,-1).map((a,i):Segment=>{const b=p[i+1];return {a,b,length:Math.hypot(b.x-a.x,b.z-a.z),heading:Math.atan2(b.x-a.x,b.z-a.z)};}));
const durations=segments.map(s=>s.reduce((a,b)=>a+b.length/speed,0));
export const shuttleCycle=durations.reduce((a,b)=>a+b+shuttleDwell,0);
export type ShuttlePose=Vec&{heading:number;stop:number;next:number;dwelling:boolean;remaining:number};
export function shuttlePose(seconds:number):ShuttlePose{
 let elapsed=Number.isFinite(seconds)?((seconds%shuttleCycle)+shuttleCycle)%shuttleCycle:0;
 for(let i=0;i<paths.length;i++){
  const next=(i+1)%paths.length;
  if(elapsed<shuttleDwell)return {...shuttleStops[i].point,heading:segments[i][0].heading,stop:i,next,dwelling:true,remaining:shuttleDwell-elapsed};
  elapsed-=shuttleDwell;
  if(elapsed<durations[i]){
   const remaining=durations[i]-elapsed;let distance=elapsed*speed;
   for(const s of segments[i]){if(distance<s.length)return {x:s.a.x+(s.b.x-s.a.x)*distance/s.length,z:s.a.z+(s.b.z-s.a.z)*distance/s.length,heading:s.heading,stop:i,next,dwelling:false,remaining};distance-=s.length;}
  }
  elapsed-=durations[i];
 }
 return {...shuttleStops[0].point,heading:segments[0][0].heading,stop:0,next:1,dwelling:true,remaining:shuttleDwell};
}
export function canBoardShuttle(p:Vec,bus:ShuttlePose){return bus.dwelling&&isWalkable(p)&&Math.hypot(p.x-bus.x,p.z-bus.z)<=5;}
export function shuttleExit(bus:ShuttlePose):Vec|null {return bus.dwelling?{...shuttleStops[bus.stop].exit}:null;}
