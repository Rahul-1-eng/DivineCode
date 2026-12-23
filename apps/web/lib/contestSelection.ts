import type {CatalogProblem} from '../components/ProblemCatalog';
export const LIMIT=26;
const VALID_ID=/^[1-9]\d{0,4}[A-Z]\d?$/;
export function orderedIds(values:unknown[]):string[]{
  return Array.from(new Set(values.filter((id):id is string=>typeof id==='string'&&VALID_ID.test(id)))).slice(0,LIMIT);
}
export function appendSelection(current:CatalogProblem[],incoming:CatalogProblem[]):CatalogProblem[]{
  const seen=new Set<string>(),result:CatalogProblem[]=[];
  for(const p of [...current,...incoming]){
    if(!p||typeof p.id!=='string'||!VALID_ID.test(p.id)||seen.has(p.id)||result.length===LIMIT)continue;
    seen.add(p.id);result.push(p);
  }
  return result;
}
export function contestLink(ids:unknown[]):string{
  const values=orderedIds(ids);
  return values.length?'/contests/create?set='+encodeURIComponent(values.join(',')):'';
}
export function catalogCandidate(problem:{originalUrl?:unknown;title?:unknown;tags?:unknown;rating?:unknown}):CatalogProblem|null{
  try{
    if(typeof problem.originalUrl!=='string'||typeof problem.title!=='string')return null;
    const url=new URL(problem.originalUrl);
    if(url.protocol!=='https:'||url.hostname!=='codeforces.com'||url.username||url.password||url.port)return null;
    const match=url.pathname.match(/^\/problemset\/problem\/([1-9]\d{0,4})\/([A-Z]\d?)\/?$/)||url.pathname.match(/^\/contest\/([1-9]\d{0,4})\/problem\/([A-Z]\d?)\/?$/);
    if(!match)return null;
    return {id:match[1]+match[2],title:problem.title,rating:typeof problem.rating==='number'&&problem.rating>=800&&problem.rating<=3500?problem.rating:0,
      tags:Array.isArray(problem.tags)?problem.tags.filter((t):t is string=>typeof t==='string'):[],solvedCount:0,url:'https://codeforces.com/problemset/problem/'+match[1]+'/'+match[2]};
  }catch{return null;}
}
export type RoundProblem={rating?:number;type?:string;catalogId?:string};
export function roundProfile(problems:RoundProblem[],duration:number){
  const bands=[{name:'800–1200',count:0},{name:'1300–1800',count:0},{name:'1900+',count:0},{name:'Unrated / custom',count:0}];
  for(const p of problems){
    const n=p.rating;
    const band=typeof n==='number'&&Number.isFinite(n)&&n>=800&&n<=3500?(n<=1200?0:n<=1800?1:2):3;
    bands[band].count++;
  }
  const known=bands.slice(0,3).reduce((sum,b)=>sum+b.count,0);
  return {bands,known,external:problems.filter(p=>p.type==='URL'||p.catalogId).length,
    minutesPerProblem:problems.length&&Number.isFinite(duration)&&duration>0?Math.round(duration/problems.length):undefined};
}
