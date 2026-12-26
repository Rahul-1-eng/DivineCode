import {ApiError} from './api';
import {problemUrl,type SetData} from './training';
import {exactWorkshopIds,workshopMatches} from './workshop';
import type {CatalogProblem} from '../components/ProblemCatalog';

export const SHARED_CACHE_TTL=24*60*60_000;
const MAX_SETS=5;
const MAX_BYTES=300_000;
type SavedSet={ids:string;data:SetData};
type Store=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
const key=(scope:string)=>scope+':shared-catalog:v1';

// Select only public catalog metadata. Do not persist request/response extras,
// personal recommendations, notes, credentials or provider-supplied URLs.
export function publicSharedSet(ids:string,value:unknown):SetData|undefined {
  const expected=exactWorkshopIds(ids);
  const input=value as Partial<SetData>|null;
  if(!expected||!input||!Array.isArray(input.problems)||input.problems.length>expected.length||
     !Number.isSafeInteger(input.fetchedAt)||input.fetchedAt!<=0||typeof input.stale!=='boolean')return;
  const problems:CatalogProblem[]=[];
  let previous=-1;
  for(const p of input.problems){
    const position=expected.indexOf(p?.id);
    if(position<=previous||typeof p.title!=='string'||!p.title.trim()||p.title.length>200||
       !Number.isInteger(p.rating)||p.rating<800||p.rating>3500||
       !Array.isArray(p.tags)||p.tags.length>20||!p.tags.every(t=>typeof t==='string'&&t.length<=100)||
       !Number.isSafeInteger(p.solvedCount)||p.solvedCount<0)return;
    previous=position;
    problems.push({id:p.id,title:p.title,rating:p.rating,tags:[...p.tags],solvedCount:p.solvedCount,url:problemUrl(p.id)!});
  }
  return {problems,fetchedAt:input.fetchedAt!,stale:input.stale};
}

export function currentSavedSet(data:SetData,now:number){
  return data.fetchedAt<=now&&now-data.fetchedAt<SHARED_CACHE_TTL;
}
function read(store:Store,scope:string,now:number):SavedSet[]{
  try{
    const raw=store.getItem(key(scope));
    if(!raw||raw.length>MAX_BYTES)return [];
    const value:unknown=JSON.parse(raw);
    if(!Array.isArray(value))return [];
    const result:SavedSet[]=[];
    for(const item of value.slice(0,MAX_SETS)){
      if(typeof item?.ids!=='string'||result.some(entry=>entry.ids===item.ids))continue;
      const data=publicSharedSet(item.ids,item.data);
      if(data&&workshopMatches(item.ids,data.problems.map(p=>p.id))&&currentSavedSet(data,now))result.push({ids:item.ids,data});
    }
    return result;
  }catch{return [];}
}
function write(store:Store,scope:string,entries:SavedSet[]){
  try{
    if(!entries.length)store.removeItem(key(scope));
    else {
      const value=JSON.stringify(entries.slice(0,MAX_SETS));
      if(value.length<=MAX_BYTES)store.setItem(key(scope),value);
    }
  }catch{/* Private browsing or storage quota: ordinary online practice still works. */}
}
export function loadSavedSharedSet(store:Store,scope:string,ids:string,now=Date.now()):SetData|undefined{
  const data=read(store,scope,now).find(item=>item.ids===ids)?.data;
  return data&&{...data,stale:true};
}
export function saveSharedSet(store:Store,scope:string,ids:string,value:unknown,now=Date.now()){
  const entries=read(store,scope,now).filter(item=>item.ids!==ids);
  const data=publicSharedSet(ids,value);
  if(data&&workshopMatches(ids,data.problems.map(p=>p.id))&&currentSavedSet(data,now))entries.unshift({ids,data});
  write(store,scope,entries);
}
export function forgetSharedSet(store:Store,scope:string,ids:string,now=Date.now()){
  write(store,scope,read(store,scope,now).filter(item=>item.ids!==ids));
}
export function canRecoverSharedSet(error:unknown){
  return error instanceof ApiError ? [0,408,429,500,502,503,504].includes(error.status):
    !!error && typeof error==='object' && (error as {name?:unknown}).name==='AbortError';
}
