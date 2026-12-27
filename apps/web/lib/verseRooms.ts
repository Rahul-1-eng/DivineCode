import {cameraInput,type Input,type Vec} from './divineVerse';
export type RoomId='classroom'|'cinema'|'dance';
export const rooms:Record<RoomId,{title:string;place:string;accent:string;description:string}>={
 classroom:{title:'Algorithm classroom',place:'academy',accent:'#52dccc',description:'Walk to the blackboard and study binary search.'},
 cinema:{title:'Engineering cinema',place:'studio',accent:'#aebaff',description:'Watch an original animated lesson on how a request moves through a queue.'},
 dance:{title:'Campus dance studio',place:'studio',accent:'#e3a3f4',description:'Walk onto the floor and try an original silent dance animation.'}
};
export const roomSpawn:Vec={x:0,z:6};
export const lessons=[
 {title:'BINARY SEARCH',body:'Sorted input: [2, 5, 8, 12, 16, 23, 38]',line:'Target = 16 · bounds 0 to 6'},
 {title:'COMPARE THE MIDDLE',body:'Middle index 3 → value 12',line:'12 < 16 · discard left half'},
 {title:'NARROW THE RANGE',body:'Remaining indices 4 to 6',line:'Middle index 5 → 23 · move left'},
 {title:'TARGET FOUND',body:'Index 4 → value 16',line:'O(log n) time · O(1) iterative space'}
];
export const desks=[-2.8,2.8].flatMap(x=>[-1,2,4].map(z=>({x,z,w:2.3,d:1.1})));
export function obstacles(room:RoomId){return room==='dance'?[]:desks;}
export function roomWalkable(p:Vec,room:RoomId){
 return Number.isFinite(p.x)&&Number.isFinite(p.z)&&Math.abs(p.x)<=6.8&&Math.abs(p.z)<=7.1&&!obstacles(room).some(b=>Math.abs(p.x-b.x)<b.w/2+.35&&Math.abs(p.z-b.z)<b.d/2+.35);
}
export function roomStep(p:Vec,input:Input,yaw:number,seconds:number,room:RoomId):Vec{
 if(!roomWalkable(p,room))return {...roomSpawn};
 if(!Number.isFinite(seconds)||seconds<=0||!Number.isFinite(input.dx)||!Number.isFinite(input.dz))return p;
 const v=cameraInput(input,yaw),scale=4*Math.min(.05,seconds)/Math.max(1,Math.hypot(v.dx,v.dz));
 const x={x:p.x+v.dx*scale,z:p.z};const next=roomWalkable(x,room)?x:p;
 const z={x:next.x,z:next.z+v.dz*scale};return roomWalkable(z,room)?z:next;
}
export function nearFeature(p:Vec,room:RoomId){return room==='dance'?Math.abs(p.x)<4&&Math.abs(p.z)<4:p.z<-3.4;}
export function lessonStep(current:number,delta:number){return Math.min(lessons.length-1,Math.max(0,current+delta));}
