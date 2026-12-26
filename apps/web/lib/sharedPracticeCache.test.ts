import {ApiError} from './api';
import {canRecoverSharedSet,forgetSharedSet,loadSavedSharedSet,publicSharedSet,saveSharedSet,SHARED_CACHE_TTL} from './sharedPracticeCache';
const now=1_800_000_000_000;
const ids='2000A,2001B';
const rows=ids.split(',').map(id=>({id,title:'Problem '+id,rating:1200,tags:['dp'],solvedCount:42,url:'https://evil.invalid',note:'private'}));
const data={problems:rows,fetchedAt:now,stale:false,personalized:true,retry:rows,token:'secret'};
function storage(){
  const map=new Map<string,string>();
  return {getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v)},removeItem:(k:string)=>{map.delete(k)},map};
}
test('exact ordered public set only and canonical URLs, separate account scopes',()=>{
  const s=storage();
  saveSharedSet(s,'one',ids,data,now);
  expect(loadSavedSharedSet(s,'one',ids,now+1)).toEqual({problems:rows.map(({note,url,...r})=>({...r,url:'https://codeforces.com/problemset/problem/'+r.id.slice(0,4)+'/'+r.id.slice(4)})),fetchedAt:now,stale:true});
  expect(loadSavedSharedSet(s,'two',ids,now)).toBeUndefined();
  expect(loadSavedSharedSet(s,'one','2001B,2000A',now)).toBeUndefined();
  expect(JSON.stringify(Array.from(s.map.values()))).not.toMatch(/private|secret|evil|personalized|retry/);
});
test('expiry and future timestamps cannot be revived by saving again',()=>{
  const s=storage();
  saveSharedSet(s,'one',ids,data,now);
  expect(loadSavedSharedSet(s,'one',ids,now+SHARED_CACHE_TTL-1)).toBeDefined();
  expect(loadSavedSharedSet(s,'one',ids,now+SHARED_CACHE_TTL)).toBeUndefined();
  saveSharedSet(s,'one',ids,data,now+SHARED_CACHE_TTL);
  expect(loadSavedSharedSet(s,'one',ids,now+SHARED_CACHE_TTL)).toBeUndefined();
  saveSharedSet(s,'one',ids,{...data,fetchedAt:now+1},now);
  expect(loadSavedSharedSet(s,'one',ids,now)).toBeUndefined();
});
test('partial sets remain displayable but invalidate saved full set; malformed sets never cache',()=>{
  const s=storage();
  saveSharedSet(s,'one',ids,data,now);
  const partial={...data,problems:rows.slice(0,1)};
  expect(publicSharedSet(ids,partial)?.problems).toHaveLength(1);
  saveSharedSet(s,'one',ids,partial,now);
  expect(loadSavedSharedSet(s,'one',ids,now)).toBeUndefined();
  for(const problems of [[rows[1],rows[0]],[rows[0],rows[0]],[null],[{...rows[0],rating:'1200'}],[{...rows[0],tags:[7]}]]){
    expect(publicSharedSet(ids,{...data,problems})).toBeUndefined();
  }
  expect(publicSharedSet('2000A,2000A',data)).toBeUndefined();
});
test('stores at most five recent sets and forgets exact authoritative removals',()=>{
  const s=storage();
  for(let i=1;i<=6;i++)saveSharedSet(s,'one',i+'A',{...data,problems:[{...rows[0],id:i+'A'}]},now);
  expect(loadSavedSharedSet(s,'one','1A',now)).toBeUndefined();
  expect(loadSavedSharedSet(s,'one','2A',now)).toBeDefined();
  forgetSharedSet(s,'one','6A',now);
  expect(loadSavedSharedSet(s,'one','6A',now)).toBeUndefined();
  expect(loadSavedSharedSet(s,'one','2A',now)).toBeDefined();
});
test('storage failures are nonfatal; no fallback on authoritative errors',()=>{
  const s={getItem(){throw Error()},setItem(){throw Error()},removeItem(){throw Error()}};
  expect(()=>saveSharedSet(s,'one',ids,data,now)).not.toThrow();
  expect(loadSavedSharedSet(s,'one',ids,now)).toBeUndefined();
  for(const status of [400,401,403,404,409])expect(canRecoverSharedSet(new ApiError('',status,{retryable:true}))).toBe(false);
  for(const status of [0,408,429,500,502,503,504])expect(canRecoverSharedSet(new ApiError('',status,{}))).toBe(true);
  expect(canRecoverSharedSet(new DOMException('timeout','AbortError'))).toBe(true);
  expect(canRecoverSharedSet(new Error('invalid set'))).toBe(false);
});
