import {isWalkable,type Vec} from './divineVerse';
// This is a fictional game animation, not a real flight or aircraft control system.
export const airStops=[
 {name:'Hostel Skylane',point:{x:0,z:32},exit:{x:0,z:36}},
 {name:'Academy Skylane',point:{x:-12,z:-25},exit:{x:-12,z:-21}}
] as const;
export type AirPhase='landed'|'takeoff'|'cruise'|'landing';
export type AirPose=Vec&{altitude:number;phase:AirPhase;stop:number;next:number;heading:number;remaining:number};
const dwell=6,lift=3,cross=7,leg=dwell+2*lift+cross;
export const airCycle=leg*2;
export function airPose(seconds:number):AirPose{
 const t=Number.isFinite(seconds)?((seconds%airCycle)+airCycle)%airCycle:0;
 const stop=Math.floor(t/leg),next=1-stop,elapsed=t%leg;
 const a=airStops[stop].point,b=airStops[next].point,heading=Math.atan2(b.x-a.x,b.z-a.z);
 if(elapsed<dwell)return {...a,altitude:0,phase:'landed',stop,next,heading,remaining:dwell-elapsed};
 const e=elapsed-dwell;
 if(e<lift)return {...a,altitude:16*e/lift,phase:'takeoff',stop,next,heading,remaining:lift-e};
 if(e<lift+cross){const f=(e-lift)/cross;return {x:a.x+(b.x-a.x)*f,z:a.z+(b.z-a.z)*f,altitude:16,phase:'cruise',stop,next,heading,remaining:lift+cross-e};}
 return {...b,altitude:16*(1-(e-lift-cross)/lift),phase:'landing',stop,next,heading,remaining:2*lift+cross-e};
}
export function canBoardAir(p:Vec,air:AirPose){return air.phase==='landed'&&isWalkable(p)&&Math.hypot(p.x-air.x,p.z-air.z)<=5;}
export function airExit(air:AirPose):Vec|null{return air.phase==='landed'?{...airStops[air.stop].exit}:null;}
