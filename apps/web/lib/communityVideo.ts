import {youtubeId} from './practiceResources';
export type Tutorial={publicShare?:true;id:string;title?:string;description?:string;tags?:string[];createdAt?:string;videoUrl?:string|null;authorId?:string|null;author?:{username?:string;name?:string;id?:string}|null};
export function videoSource(raw:unknown):{link:string;embed?:string;provider:string}|null{
  if(typeof raw!=='string'||raw.length>2048)return null;
  try{
    const u=new URL(raw);if(!['https:','http:'].includes(u.protocol)||u.username||u.password||!u.hostname)return null;
    const id=youtubeId(u.href);
    if(id)return {link:'https://www.youtube.com/watch?v='+id,embed:'https://www.youtube-nocookie.com/embed/'+id,provider:'YouTube'};
    if(u.protocol==='https:'&&!u.port&&(u.hostname==='vimeo.com'||u.hostname==='www.vimeo.com'||u.hostname==='player.vimeo.com')){
      const m=u.pathname.match(/^\/(?:video\/)?(\d{1,15})\/?$/);
      if(m)return{link:'https://vimeo.com/'+m[1],embed:'https://player.vimeo.com/video/'+m[1]+'?dnt=1',provider:'Vimeo'};
    }
    return {link:u.href,provider:'External site'};
  }catch{return null;}
}
const norm=(s:unknown)=>typeof s==='string'?s.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim():'';
export const tutorialTopics=[
  {id:'arrays',label:'Arrays & strings',terms:['array','string','sliding window','two pointers']},
  {id:'graphs',label:'Graphs & trees',terms:['graph','tree','bfs','dfs','shortest path']},
  {id:'dp',label:'Dynamic programming',terms:['dynamic programming','dp','knapsack','subsequence']},
  {id:'system',label:'System design',terms:['system design','backend','database','cache','queue']},
  {id:'ai',label:'AI engineering',terms:['ai engineering','retrieval','rag','machine learning','llm']}
];
function publicText(post:Tutorial){return [post.title,post.description,post.author?.username,post.author?.name,...(Array.isArray(post.tags)?post.tags:[])].map(norm).join(' ');}
export function filterTutorials<T extends Tutorial>(posts:T[],query:string,topic:string,videoOnly:boolean){
  const words=norm(query).split(/\s+/).filter(Boolean),tag=tutorialTopics.find(t=>t.id===topic);
  return posts.filter(post=>{
    const content=publicText(post);
    return words.every(word=>content.includes(word))&&(!tag||tag.terms.some(term=>content.includes(term)))&&(!videoOnly||Boolean(videoSource(post.videoUrl)));
  }).sort((a,b)=>(Date.parse(b.createdAt||'')||0)-(Date.parse(a.createdAt||'')||0));
}
export function normalizeTutorial(raw:unknown):Tutorial|null{
  if(!raw||typeof raw!=='object')return null;
  const p=raw as Record<string,any>;
  if(typeof p.id!=='string'||!p.id||typeof p.title!=='string'||!p.title.trim())return null;
  if(p.visibility!==undefined&&p.visibility!=='PUBLIC')return null;
  if(p.approved===false||p.isCommunity===false)return null;
  const a=p.author;
  return {...(p.visibility==='PUBLIC'&&p.approved===true&&p.isCommunity===true?{publicShare:true as const}:{}),id:p.id,title:p.title,description:typeof p.description==='string'?p.description:'',
    tags:Array.isArray(p.tags)?p.tags.filter((t:unknown)=>typeof t==='string'):[],createdAt:typeof p.createdAt==='string'?p.createdAt:'',
    videoUrl:typeof p.videoUrl==='string'?p.videoUrl:null,authorId:typeof p.authorId==='string'?p.authorId:null,
    author:a&&typeof a==='object'?{id:typeof a.id==='string'?a.id:undefined,username:typeof a.username==='string'?a.username:undefined,name:typeof a.name==='string'?a.name:undefined}:null};
}
export function updateTutorialFeed<T extends Tutorial>(previous:T[],post:T){
  if(!post||typeof post.id!=='string'||!post.id||typeof post.title!=='string')return previous;
  return [post,...previous.filter(item=>item.id!==post.id)].sort((a,b)=>(Date.parse(b.createdAt||'')||0)-(Date.parse(a.createdAt||'')||0)).slice(0,50);
}
export function recentVideoSearch(query:string,topic:string){
  const label=tutorialTopics.find(t=>t.id===topic)?.label;
  const explicit=query.trim().replace(/\s+/g,' ').slice(0,100);
  return 'https://www.youtube.com/results?search_query='+encodeURIComponent([explicit,label, 'programming tutorial'].filter(Boolean).join(' '));
}
