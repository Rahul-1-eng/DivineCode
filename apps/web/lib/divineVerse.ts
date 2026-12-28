// Original fictional learning district. All coordinates are virtual, never GPS.
export type Vec = {x:number;z:number};
export type Landmark = {
 id:string;name:string;mentor:string;detail:string;href:string;challenge:string;
 choices:readonly string[];answer:number;explanation:string;x:number;z:number;w:number;d:number;h:number;color:string;gate:Vec;
};
export const landmarks:Landmark[]=[
 {id:'academy',name:'Algorithm Academy',mentor:'Mira · Algorithms mentor',detail:'Learn how to choose the right algorithm and practise with real problem sets.',href:'/training',challenge:'A sorted array has 1,024 entries. Which approach finds a target using at most about 11 comparisons?',choices:['Linear scan','Binary search','Bubble sort'],answer:1,explanation:'Binary search halves the remaining range each step: log₂(1024) = 10.',x:-26,z:-24,w:18,d:14,h:9,color:'#29d4ca',gate:{x:-26,z:-14}},
 {id:'arena',name:'Contest Arena',mentor:'Ravi · Contest coach',detail:'Enter rated or unrated competitions and follow actual standings.',href:'/contests',challenge:'Your solution takes O(n²). For n = 100,000, approximately how many pair operations could it require?',choices:['100,000','10,000,000,000','17'],answer:1,explanation:'Quadratic growth is n × n. That is 10 billion operations, so look for a more efficient approach.',x:25,z:-24,w:20,d:16,h:7,color:'#f6bc6a',gate:{x:25,z:-13}},
 {id:'studio',name:'Engineering Studio',mentor:'Dev · Systems mentor',detail:'Explore architecture, queues, caches and practical engineering labs.',href:'/studio',challenge:'A video processing job takes 60 seconds. What keeps an HTTP request responsive?',choices:['Run all processing before responding','Store jobs only in client memory','Queue the work and let a worker process it'],answer:2,explanation:'A durable queue decouples the request from long-running processing. Workers can retry jobs without blocking the client.',x:-26,z:24,w:18,d:14,h:10,color:'#86a8ff',gate:{x:-26,z:14}},
 {id:'interview',name:'Interview Lab',mentor:'Anya · Interview coach',detail:'Rehearse technical explanations in the free guided interview warm-up.',href:'/recruiter/warmup',challenge:'When asked to design an API, what should you do first?',choices:['Clarify requirements and constraints','Start coding the database immediately','Choose the largest possible model'],answer:0,explanation:'Clarifying requirements makes trade-offs meaningful and prevents solving the wrong problem.',x:25,z:24,w:18,d:14,h:12,color:'#df9dff',gate:{x:25,z:14}},
 {id:'career',name:'Career Centre',mentor:'Isha · Career guide',detail:'Prepare a career checklist and review private judged practice evidence.',href:'/career',challenge:'Which is the strongest evidence for a résumé project?',choices:['An unverified claim of 1 million users','A reproducible test and a clear explanation of limitations','A list of technologies without implementation'],answer:1,explanation:'Reproducible evidence and accurate limitations let a reviewer verify what really works.',x:0,z:-39,w:13,d:12,h:14,color:'#9ee9a9',gate:{x:0,z:-29}}
];
export const hostelBuilding={x:0,z:43,w:14,d:7,h:8};
export const campusStructures=[...landmarks,hostelBuilding];
export const spawn:Vec={x:0,z:10};
export const bound=48;
export type Input={dx:number;dz:number};
export function isWalkable(p:Vec,clearance=.8){
 return Number.isFinite(p.x)&&Number.isFinite(p.z)&&Math.abs(p.x)<=bound-Math.max(0,clearance-.8)&&Math.abs(p.z)<=bound-Math.max(0,clearance-.8)&&Math.hypot(p.x,p.z)>=4.8+clearance&&
 !campusStructures.some(b=>Math.abs(p.x-b.x)<b.w/2+clearance&&Math.abs(p.z-b.z)<b.d/2+clearance);
}
export function step(p:Vec,input:Input,seconds:number,fast=false,cart=false):Vec{
 const clearance=cart?2:.8;
 if(!isWalkable(p,clearance))return {...spawn};
 if(!Number.isFinite(input.dx)||!Number.isFinite(input.dz)||!Number.isFinite(seconds))return p;
 const length=Math.hypot(input.dx,input.dz);if(!length||seconds<=0)return p;
 const dt=Math.min(seconds,0.05)*(cart?18:fast?13:7);
 const dx=input.dx/Math.max(1,length)*dt,dz=input.dz/Math.max(1,length)*dt;
 let next=p;
 const x={x:p.x+dx,z:p.z};if(isWalkable(x,clearance))next=x;
 const z={x:next.x,z:next.z+dz};if(isWalkable(z,clearance))next=z;
 return next;
}
export function nearby(p:Vec){return landmarks.find(b=>Math.hypot(b.gate.x-p.x,b.gate.z-p.z)<=4);}
export function readCompleted(raw:unknown):string[]{
 try{const ids=typeof raw==='string'?JSON.parse(raw):raw;
 return Array.isArray(ids)?landmarks.filter(b=>ids.includes(b.id)).map(b=>b.id):[];
 }catch{return [];}
}
export function completeMission(completed:string[],id:string,answer:number){
 const mission=landmarks.find(b=>b.id===id);
 if(!mission||answer!==mission.answer)return {correct:false,completed:readCompleted(completed)};
 return {correct:true,completed:readCompleted([...completed,id])};
}
export function xp(completed:string[]){return readCompleted(completed).length*100;}

// Camera-relative controls remain independent of the network and model rendering.
export function cameraInput(input:Input,yaw:number):Input{
 if(!Number.isFinite(yaw))return input;
 const c=Math.cos(yaw),s=Math.sin(yaw);return {dx:input.dx*c+input.dz*s,dz:-input.dx*s+input.dz*c};
}
export function canBoard(p:Vec){return isWalkable(p,2);}
export function cameraDistance(p:Vec,yaw:number,distance:number,height:number){
 // Shorten the camera arm before it reaches architecture or the central fountain.
 for(let d=.5;d<=distance;d+=.5){
  const x=p.x+Math.sin(yaw)*d,z=p.z+Math.cos(yaw)*d,y=1.5+(height-1.5)*d/distance;
  if(campusStructures.some(b=>Math.abs(x-b.x)<b.w/2+.4&&Math.abs(z-b.z)<b.d/2+.4&&y<b.h+.6)||Math.hypot(x,z)<5.2&&y<3.2)return Math.max(.4,d-.5);
 }
 return distance;
}
