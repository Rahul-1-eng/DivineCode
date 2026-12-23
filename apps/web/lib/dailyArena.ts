export const LEVELS = ['starter','builder','contender'] as const;
export type Level = typeof LEVELS[number];
export type Puzzle = { kind:string; title:string; topic:string; question:string; data:string[]; answer:number; hint:string; explanation:string };
export type ArenaHistory = Record<string,Partial<Record<Level,'solved'|'revealed'>>>;

export function utcDay(now=new Date()) { return now.toISOString().slice(0,10); }
export function isLevel(value:unknown): value is Level {return typeof value==='string' && LEVELS.some(l=>l===value);}
export function isDay(value:unknown): value is string {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const d=new Date(value+'T00:00:00Z');return Number.isFinite(d.getTime())&&utcDay(d)===value;
}
export function shiftDay(day:string,offset:number){return utcDay(new Date(Date.parse(day+'T00:00:00Z')+offset*86400000));}
export function selectedDay(value:unknown,today:string){return isDay(value)&&value<=today&&value>=shiftDay(today,-31)?value:today;}
export function arenaKey(userId:unknown,authenticated:boolean){
  return !authenticated?'dc:arena:v1:guest':typeof userId==='string'&&userId?'dc:arena:v1:member:'+userId:null;
}
function makeRandom(seed:string){
  let x=2166136261;
  for(let i=0;i<seed.length;i++)x=Math.imul(x^seed.charCodeAt(i),16777619);
  return (lo:number,hi:number)=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return lo+x%(hi-lo+1);};
}
export function dailyPuzzle(day:string,level:Level):Puzzle{
  if(!isDay(day))throw new Error('Invalid puzzle date');
  const r=makeRandom(day+':'+level+':v1'),variant=Math.floor(Date.parse(day+'T00:00:00Z')/86400000)%3;
  const a=Array.from({length:level==='starter'?7:8},()=>r(-5,12)),list='Values: ['+a.join(', ')+']';
  if(level==='starter'){
    if(variant===0){
      const answer=a.filter(x=>x>0).reduce((s,x)=>s+x,0);
      return {kind:'positive-sum',title:'Positive power',topic:'implementation',question:'Find the sum of strictly positive values. Ignore zero and negative values.',data:[list],answer,hint:'Make one pass; add a value only when it is greater than zero.',explanation:'The positive values are '+(a.filter(x=>x>0).join(', ')||'none')+'. Their sum is '+answer+'. One scan takes O(n) time.'};
    }
    if(variant===1){
      const target=a[r(0,a.length-1)],answer=a.filter(x=>x===target).length;
      return {kind:'frequency',title:'Find the frequency',topic:'implementation',question:'How many times does the target appear? Count every occurrence.',data:[list,'Target: '+target],answer,hint:'Compare each array value with the target.',explanation:'Exactly '+answer+' elements equal '+target+'. A single scan takes O(n) time.'};
    }
    let sum=0,best=-Infinity;const prefixes=a.map(x=>{sum+=x;best=Math.max(best,sum);return sum;});
    return {kind:'prefix-max',title:'Prefix peak',topic:'implementation',question:'Find the largest sum of a non-empty prefix (starting at index 0).',data:[list],answer:best,hint:'Grow the prefix by one value and track the maximum running sum.',explanation:'The prefix sums are '+prefixes.join(', ')+'. The largest is '+best+'. One scan takes O(n) time.'};
  }
  if(level==='builder'){
    if(variant===0){
      let answer=0;for(let i=0;i<a.length;i++)for(let j=i+1;j<a.length;j++)if(a[i]>a[j])answer++;
      return {kind:'inversions',title:'Out of order',topic:'sortings',question:'Count pairs (i, j) with i < j and a[i] > a[j]. Equal values are not inversions.',data:[list],answer,hint:'For each value, count smaller values strictly to its right.',explanation:'Counting every qualifying pair gives '+answer+'. For large arrays, merge sort counts inversions in O(n log n).'};
    }
    if(variant===1){
      const b=Array.from({length:9},()=>r(1,5));let left=0,best=0;const last=new Map<number,number>();
      for(let right=0;right<b.length;right++){left=Math.max(left,(last.get(b[right])??-1)+1);last.set(b[right],right);best=Math.max(best,right-left+1);}
      return {kind:'distinct-window',title:'No repeats',topic:'two pointers',question:'What is the length of the longest contiguous subarray with all distinct values?',data:['Values: ['+b.join(', ')+']'],answer:best,hint:'Slide the left boundary past a repeated value.',explanation:'The longest window has length '+best+'. Track the last position of each value with a map and move the left boundary; O(n) expected time.'};
    }
    const k=r(2,4);let sum=a.slice(0,k).reduce((s,x)=>s+x,0),answer=sum;
    for(let i=k;i<a.length;i++){sum+=a[i]-a[i-k];answer=Math.min(answer,sum);}
    return {kind:'min-window',title:'Window minimizer',topic:'two pointers',question:'Find the minimum sum among contiguous subarrays of exactly the given length.',data:[list,'Window length: '+k],answer,hint:'Move a fixed-size window: subtract the outgoing value and add the incoming one.',explanation:'The smallest window sum is '+answer+'. This takes O(n) time and O(1) extra space.'};
  }
  if(variant===0){
    const dp=a.map(()=>1);for(let i=0;i<a.length;i++)for(let j=0;j<i;j++)if(a[j]<a[i])dp[i]=Math.max(dp[i],dp[j]+1);
    const answer=Math.max(...dp);
    return {kind:'lis',title:'The rising sequence',topic:'dp',question:'Find the length of the longest strictly increasing subsequence. Elements need not be contiguous.',data:[list],answer,hint:'Let dp[i] be the longest increasing subsequence ending at index i.',explanation:'The DP values are '+dp.join(', ')+'. Their maximum is '+answer+'. This recurrence takes O(n²); a tails array improves it to O(n log n).'};
  }
  if(variant===1){
    const b=Array.from({length:9},()=>r(-3,5)),target=r(-2,7),freq=new Map([[0,1]]);let sum=0,answer=0;
    for(const x of b){sum+=x;answer+=freq.get(sum-target)||0;freq.set(sum,(freq.get(sum)||0)+1);}
    return {kind:'subarray-count',title:'Target hunt',topic:'data structures',question:'Count non-empty contiguous subarrays with sum exactly equal to the target. Negative values are allowed.',data:['Values: ['+b.join(', ')+']','Target: '+target],answer,hint:'A prefix P matches earlier prefixes equal to P − target.',explanation:'The number of qualifying subarrays is '+answer+'. Keep counts of previous prefix sums, beginning with prefix 0; O(n) expected time.'};
  }
  const edges:[[number,number,number],[number,number,number],[number,number,number],[number,number,number],[number,number,number],[number,number,number],[number,number,number]]=[[0,1,r(1,9)],[0,2,r(1,9)],[1,2,r(1,9)],[1,3,r(1,9)],[2,3,r(1,9)],[2,4,r(1,9)],[3,4,r(1,9)]];
  const d=[0,Infinity,Infinity,Infinity,Infinity],seen=new Set<number>();
  for(let i=0;i<5;i++){let v=-1;for(let j=0;j<5;j++)if(!seen.has(j)&&(v===-1||d[j]<d[v]))v=j;seen.add(v);for(const [x,y,w] of edges){if(x===v)d[y]=Math.min(d[y],d[v]+w);if(y===v)d[x]=Math.min(d[x],d[v]+w);}}
  return {kind:'shortest-path',title:'Shortest route',topic:'shortest paths',question:'Find the minimum total edge weight from A to E in this undirected graph. All weights are positive.',data:edges.map(([x,y,w])=>String.fromCharCode(65+x)+' ↔ '+String.fromCharCode(65+y)+': '+w),answer:d[4],hint:'Use Dijkstra: repeatedly settle the unvisited node with the smallest known distance.',explanation:'Distances from A to A, B, C, D, E are '+d.join(', ')+'. The answer is '+d[4]+'.'};
}
export function parseAnswer(value:string){const text=value.trim();return /^-?\d{1,6}$/.test(text)?Number(text):null;}
export function readHistory(raw:unknown,today:string):ArenaHistory{
  if(typeof raw!=='object'||raw===null||Array.isArray(raw))return {};
  const out:ArenaHistory={};
  for(const [day,entries] of Object.entries(raw)){
    if(!isDay(day)||day>today||day<shiftDay(today,-120)||typeof entries!=='object'||entries===null)continue;
    const clean:Partial<Record<Level,'solved'|'revealed'>>={};
    for(const level of LEVELS){const v=(entries as Record<string,unknown>)[level];if(v==='solved'||v==='revealed')clean[level]=v;}
    if(Object.keys(clean).length)out[day]=clean;
  }return out;
}
export function recordResult(history:ArenaHistory,day:string,level:Level,result:'solved'|'revealed',today:string):ArenaHistory{
  if(day!==today||history[day]?.[level])return history;
  return readHistory({...history,[day]:{...history[day],[level]:result}},today);
}
export function streak(history:ArenaHistory,today:string){
  const done=(day:string)=>Object.values(history[day]||{}).includes('solved');
  let day=done(today)?today:shiftDay(today,-1),count=0;
  while(count<=120&&done(day)){count++;day=shiftDay(day,-1);}
  return count;
}
