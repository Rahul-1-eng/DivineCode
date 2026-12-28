import {cameraInput,landmarks,type Input,type Vec} from './divineVerse';
export type RoomId='classroom'|'cinema'|'dance'|'arena'|'interview'|'career';
export const rooms:Record<RoomId,{title:string;place:string;accent:string;description:string}>={
 classroom:{title:'Algorithm classroom',place:'academy',accent:'#52dccc',description:'Walk to the blackboard and study binary search.'},
 cinema:{title:'Engineering cinema',place:'studio',accent:'#aebaff',description:'Watch an original animated lesson on how a request moves through a queue.'},
 dance:{title:'Campus dance studio',place:'studio',accent:'#e3a3f4',description:'Walk onto the floor and try an original silent dance animation.'},
 arena:{title:'Contest training room',place:'arena',accent:'#f6bc6a',description:'Walk to the board and practise estimating algorithm complexity.'},
 interview:{title:'Interview practice room',place:'interview',accent:'#df9dff',description:'Walk to the board and rehearse a technical design response.'},
 career:{title:'Career briefing room',place:'career',accent:'#9ee9a9',description:'Walk to the board and prepare a project evidence checklist.'}
};
export const roomSpawn:Vec={x:0,z:6};
export const lessons=[
 {title:'BINARY SEARCH',body:'Sorted input: [2, 5, 8, 12, 16, 23, 38]',line:'Target = 16 · bounds 0 to 6'},
 {title:'COMPARE THE MIDDLE',body:'Middle index 3 → value 12',line:'12 < 16 · discard left half'},
 {title:'NARROW THE RANGE',body:'Remaining indices 4 to 6',line:'Middle index 5 → 23 · move left'},
 {title:'TARGET FOUND',body:'Index 4 → value 16',line:'O(log n) time · O(1) iterative space'}
];
export const isBoardRoom=(room:RoomId)=>room!=='cinema'&&room!=='dance';
export function roomLessons(room:RoomId){
 if(room==='arena')return [
  {title:'COMPLEXITY CHECK',body:'n = 100,000 · nested loops',line:'Estimate the number of pair operations.'},
  {title:'QUADRATIC GROWTH',body:'n × n = 10,000,000,000',line:'Usually too slow for a short contest time limit.'},
  {title:'LOOK FOR STRUCTURE',body:'Sort, hash, or use a prefix sum',line:'Choose a method using the problem constraints.'},
  {title:'TEST THE EDGE CASES',body:'Minimum, maximum, duplicates, negatives',line:'Explain complexity before submitting.'}];
 if(room==='interview')return [
  {title:'CLARIFY FIRST',body:'What must the API do?',line:'Ask about users, scale, constraints and failures.'},
  {title:'DESIGN THE CONTRACT',body:'Inputs, output, permissions and errors',line:'Choose a small, clear interface.'},
  {title:'EXPLAIN TRADE-OFFS',body:'Caching, consistency and reliability',line:'State where the design may fail.'},
  {title:'VALIDATE',body:'Test normal cases and failure paths',line:'Summarize the design and next steps.'}];
 if(room==='career')return [
  {title:'PROJECT EVIDENCE',body:'Choose a reproducible feature',line:'Show the problem and what you built.'},
  {title:'TEST AND MEASURE',body:'Document tests and actual results',line:'Avoid claims you cannot verify.'},
  {title:'WRITE THE STORY',body:'Problem → approach → result',line:'Explain your contribution clearly.'},
  {title:'PREPARE TO DEMO',body:'Live link, source and limitations',line:'Keep private judged evidence separate.'}];
 return lessons;
}
export function roomsAt(place:string){return (Object.keys(rooms) as RoomId[]).filter(id=>rooms[id].place===place);}
export function doorwayRoom(p:Vec):RoomId|undefined{
 const b=landmarks.find(b=>Math.abs(p.x-b.x)<=1.7&&Math.abs(p.z-(b.z+Math.sign(b.gate.z-b.z)*(b.d/2+1)))<=1.35);
 return b?roomsAt(b.id)[0]:undefined;
}
export const desks=[-2.8,2.8].flatMap(x=>[-1,2,5].map(z=>({x,z,w:2.3,d:1.1})));
export type RoomSeat={id:string;position:Vec;approach:Vec};
export function roomSeats(room:RoomId):RoomSeat[]{
 return room==='dance'?[]:desks.map((b,i)=>({id:'seat-'+i,position:{x:b.x,z:b.z+1.15},approach:{x:Math.sign(b.x)*1.25,z:b.z+1.15}}));
}
export function obstacles(room:RoomId){return room==='dance'?[]:[...(room==='cinema'?[]:desks),...roomSeats(room).map(s=>({...s.position,w:.8,d:.75}))];}
export function nearbySeat(p:Vec,room:RoomId):RoomSeat|undefined{
 if(!roomWalkable(p,room))return undefined;
 return roomSeats(room).filter(s=>Math.hypot(p.x-s.approach.x,p.z-s.approach.z)<=.8).sort((a,b)=>Math.hypot(p.x-a.approach.x,p.z-a.approach.z)-Math.hypot(p.x-b.approach.x,p.z-b.approach.z))[0];
}
export function seatExit(seat:RoomSeat,room:RoomId):Vec{
 return roomWalkable(seat.approach,room)?{...seat.approach}:{...roomSpawn};
}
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
