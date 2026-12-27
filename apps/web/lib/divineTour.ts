import {landmarks,spawn,isWalkable,type Vec} from './divineVerse';
export type Stop={name:string;point:Vec};
const landmark=(id:string):Stop=>{const b=landmarks.find(x=>x.id===id)!;return {name:b.name,point:b.gate};};
export const tourStops:Stop[]=[{name:'South plaza',point:{x:0,z:15}},landmark('studio'),landmark('academy'),landmark('career'),landmark('arena'),landmark('interview'),{name:'Return to plaza',point:spawn}];
export const tourLimit=180_000;
export type Tour={started:number;next:number;distance:number;last:Vec;elapsed:number;timed:boolean;status:'active'|'complete'|'expired'|'cancelled'};
export function startTour(now:number,timed:boolean):Tour{return {started:now,next:0,distance:0,last:{...spawn},elapsed:0,timed,status:'active'};}
export function clockTour(t:Tour,now:number):Tour{
 if(t.status!=='active'||!Number.isFinite(now))return t;
 const elapsed=Math.max(t.elapsed,now-t.started);return {...t,elapsed,status:t.timed&&elapsed>=tourLimit?'expired':'active'};
}
export function moveTour(t:Tour,p:Vec,now:number):Tour{
 const r=clockTour(t,now);if(r.status!=='active'||!isWalkable(p))return r;
 const distance=Math.hypot(p.x-r.last.x,p.z-r.last.z);
 // Samples come from the actual simulation. Discontinuous jumps cannot count as travel.
 if(distance>12)return {...r,status:'cancelled'};
 const stop=tourStops[r.next];if(!stop)return r;
 const reached=Math.hypot(p.x-stop.point.x,p.z-stop.point.z)<=2.6;
 const next=r.next+(reached?1:0);
 return {...r,last:{...p},distance:r.distance+distance,next,status:next===tourStops.length?'complete':'active'};
}
export function cancelTour(t:Tour|null):Tour|null{return t?.status==='active'?{...t,status:'cancelled'}:t;}
export function formatDuration(ms:number){const sec=Math.max(0,Math.ceil(ms/1000));return `${Math.floor(sec/60)}:${String(sec%60).padStart(2,'0')}`;}
// Fictional pedestrian loops only; these are not live users or location data.
export const npcPaths:Vec[][]=[
 [{x:-24,z:-14},{x:-24,z:14},{x:-13,z:14},{x:-13,z:-14}],
 [{x:24,z:14},{x:24,z:-14},{x:13,z:-14},{x:13,z:14}],
 [{x:-10,z:-14},{x:10,z:-14},{x:10,z:-26},{x:-10,z:-26}],
 [{x:10,z:14},{x:-10,z:14},{x:-10,z:22},{x:10,z:22}]
];
export function npcPose(path:Vec[],time:number,speed=2.2){
 if(path.length<2||!Number.isFinite(time)||!Number.isFinite(speed)||speed<=0)return {x:path[0]?.x??0,z:path[0]?.z??0,heading:0};
 const lengths=path.map((a,i)=>Math.hypot(path[(i+1)%path.length].x-a.x,path[(i+1)%path.length].z-a.z));
 const total=lengths.reduce((a,b)=>a+b,0);if(!total)return {...path[0],heading:0};
 let d=((time*speed)%total+total)%total;
 for(let i=0;i<path.length;i++){const len=lengths[i];if(len&&d<len){const a=path[i],b=path[(i+1)%path.length];return {x:a.x+(b.x-a.x)*d/len,z:a.z+(b.z-a.z)*d/len,heading:Math.atan2(b.x-a.x,b.z-a.z)};}d-=len;}
 return {...path[0],heading:0};
}
