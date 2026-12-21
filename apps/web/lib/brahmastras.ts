import { localDay } from './training';

export const patterns = [
  {id:'window', name:'Sliding window', tag:'two pointers', cost:'O(n)', clue:'A fixed number of neighbours move together. What leaves the group each time it shifts?', rule:'Keep the running total. Subtract the value leaving on the left, then add the new value on the right.', trap:'A window has to be consecutive. Picking the largest values anywhere can overestimate the total.'},
  {id:'pairs', name:'Two pointers', tag:'two pointers', cost:'O(n)', clue:'Compare the smallest and largest numbers first. If they fall short, can the smallest work with anyone else?', rule:'In a sorted row, move the left end up when the sum is small and the right end down when it is large. On a match, move both.', trap:'Count a pair once. A number cannot pair with itself at the same position.'},
  {id:'search', name:'Binary search', tag:'binary search', cost:'O(log n)', clue:'Imagine a row of closed gates followed by open gates. Where is the first open one?', rule:'Keep the leftmost possible position and an exclusive upper bound. On a match, keep searching to the left.', trap:'The first ticket is position 1. Equal values qualify, so keep the first occurrence.'},
  {id:'prefix', name:'Prefix sums', tag:'data structures', cost:'O(n) setup · O(1) per query', clue:'If you know the totals up to Friday and up to Monday, what does their difference tell you?', rule:'Save a total after each item, starting with zero. Subtract the total just before the range from the total at its end.', trap:'Both endpoints count. Subtract the total before the first day, or you lose that day.'},
  {id:'dp', name:'Dynamic programming', tag:'dp', cost:'O(n)', clue:'Every day offers two choices. If you work today, which earlier day could you last have worked?', rule:'Compare skipping today with taking today plus the best total from two days ago. Save the larger one.', trap:'The biggest single reward can be worth less than its two neighbours together.'},
  {id:'graph', name:'Breadth-first search', tag:'graphs', cost:'O(V + E)', clue:'Picture a ripple starting at A. Every station reached by the same ripple is equally far away.', rule:'Visit all stations one ride away before trying two rides. Mark a station when you first reach it.', trap:'Count the lines you travel, not the stations. Each line costs one ride, whatever its length.'}
] as const;

export type Pattern = typeof patterns[number];
export type Id = Pattern['id'];
export type Frame = { active:number[]; text:string; values?:number[] };
export type Drill = {
  id:Id; seed:number; cells:number[]; question:string; answer:number; frames:Frame[];
  edges?:number[][]; target?:number; range?:number[];
};
export function patternFor(value:unknown){
  return patterns.find(p=>p.id===value);
}
export function validSeed(seed:unknown):seed is number{
  return typeof seed==='number' && Number.isSafeInteger(seed) && seed>0 && seed<=0xffffffff;
}

// A problem link contains only a public seed and a pattern. Progress never enters the URL.
export function drill(id:Id,seed:number):Drill {
  let state=seed;
  function pick(n:number){
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    return Math.floor(state/4294967296*n);
  }
  const cells=Array.from({length:7},()=>pick(9)+1);
  const frames:Frame[]=[];
  const base={id,seed,cells,frames};
  const segment=(l:number,r:number)=>Array.from({length:r-l+1},(_,i)=>l+i);
  const n=cells.length;
  if(id==='window'){
    const k=2+pick(3);
    let sum=0,answer=0;
    for(let i=0;i<n;i++){
      sum+=cells[i];
      if(i>=k)sum-=cells[i-k];
      if(i+1<k)continue;
      answer=Math.max(answer,sum);
      const active=segment(i-k+1,i);
      const move=i<k?'Add the first '+k+' days': 'Drop '+cells[i-k]+' and add '+cells[i];
      frames.push({active,text:move+'. The window totals '+sum+'. Best so far: '+answer+'.'});
    }
    return {...base,target:k,answer,question:'These are your daily solves. What is the largest total over '+k+' consecutive days?'};
  }
  if(id==='pairs'){
    for(let i=1;i<n;i++)cells[i]=cells[i-1]+1+pick(4);
    const target=cells[pick(3)]+cells[4+pick(3)];
    let l=0,r=n-1,answer=0;
    while(l<r){
      const sum=cells[l]+cells[r];
      const active=[l,r];
      const why=cells[l]+' + '+cells[r]+' = '+sum+'. ';
      let move:string;
      if(sum===target){answer++;l++;r--;move='Match! Move both ends inward.';}
      else if(sum<target){l++;move='Too small. Move the left end right.';}
      else{r--;move='Too large. Move the right end left.';}
      frames.push({active,text:why+move+' Pairs found: '+answer+'.'});
    }
    return {...base,answer,target,question:'How many different pairs of these sorted values add up to '+target+'? Count each pair only once.'};
  }
  if(id==='search'){
    cells.sort((a,b)=>a-b);
    const target=1+pick(cells[n-1]);
    let lo=0,hi=n;
    while(lo<hi){
      const mid=(lo+hi)>>>1;
      const found=cells[mid]>=target;
      if(found)hi=mid;
      else lo=mid+1;
      frames.push({active:[mid],text:'Position '+(mid+1)+' has '+cells[mid]+'. '+(found?'It qualifies. Check for an earlier one.':'It falls short. Discard this position and everything to its left.')});
    }
    frames.push({active:[lo],text:'The bounds meet. Position '+(lo+1)+' is the first that qualifies.'});
    return {...base,answer:lo+1,target,question:'These rooms are ordered by size. What is the first position with at least '+target+' seats? Start counting at 1.'};
  }
  if(id==='prefix'){
    const l=1+pick(3),r=l+1+pick(n-l-1);
    const prefix=[0];
    for(let i=0;i<n;i++){
      prefix.push(prefix[i]+cells[i]);
      frames.push({active:[i],values:prefix.slice(1),text:'Day '+(i+1)+' adds '+cells[i]+'. The running total is now '+prefix[i+1]+'.'});
    }
    const answer=prefix[r+1]-prefix[l];
    frames.push({active:segment(l,r),values:prefix.slice(1),text:'Remove the total through day '+l+' from the total through day '+(r+1)+'. That gives '+prefix[r+1]+' − '+prefix[l]+' = '+answer+'.'});
    return {...base,answer,range:[l,r],question:'These are daily ticket sales. How many tickets sold from day '+(l+1)+' through day '+(r+1)+', including both days?'};
  }
  if(id==='dp'){
    const best:number[]=[];
    for(let i=0;i<n;i++){
      const skip=best[i-1]||0,prior=best[i-2]||0,take=prior+cells[i];
      best.push(Math.max(skip,take));
      frames.push({active:[i],values:[...best],text:'Day '+(i+1)+'. Skip it for '+skip+' or take it for '+prior+' + '+cells[i]+' = '+take+'. The better total is '+best[i]+'.'});
    }
    const active:number[]=[];
    for(let i=n-1;i>=0;){
      if(best[i]===(best[i-1]||0))i--;
      else{active.unshift(i);i-=2;}
    }
    frames.push({active,values:best,text:'One optimal schedule takes days '+active.map(i=>i+1).join(', ')+'. Total: '+best[n-1]+'.'});
    return {...base,answer:best[n-1],question:'Each day earns the points shown. You must rest after a workday. What is the most you can earn?'};
  }
  const edges=[[0,1],[0,2],[1,3],[2,3],[3,4],[4,5],[5,6]];
  for(const link of [[1,4],[2,5],[3,6],[1,2],[4,6]])if(pick(2))edges.push(link);
  const distances=Array(n).fill(-1);
  distances[0]=0;
  let front=[0],layer=0;
  while(front.length){
    frames.push({active:front,values:[...distances],text:layer?'After '+layer+' ride'+(layer===1?'':'s')+', reach '+front.map(i=>'ABCDEFG'[i]).join(', ')+' for the first time.':'Start at A. You have taken zero rides.'});
    if(front.includes(6))break;
    const next:number[]=[];
    for(const a of front)for(const [u,v] of edges){
      const b=a===u?v:a===v?u:-1;
      if(b>=0&&distances[b]===-1){distances[b]=layer+1;next.push(b);}
    }
    front=next;layer++;
  }
  return {...base,cells:distances.map((_,i)=>i),edges,answer:distances[6],question:'Each line is a two-way train ride. What is the fewest rides from A to G? Lines only meet at the labelled stations.'};
}

export type Practice = { tried:number; solved:number; streak:number; due:string; missed?:number; last:number };
export type Log = Partial<Record<Id,Practice>>;
export function parseLog(raw:string|null):Log{
  const safe:Log={};
  try{
    const data=JSON.parse(raw||'{}');
    for(const {id} of patterns){
      const p=data?.[id];
      if(!p||!validSeed(p.last)||![p.tried,p.solved,p.streak].every(x=>Number.isSafeInteger(x)&&x>=0)
        ||p.tried<1||p.solved>p.tried||p.streak>p.solved||typeof p.due!=='string'||!/^\d{4}-\d\d-\d\d$/.test(p.due))continue;
      safe[id]={last:p.last,tried:p.tried,solved:p.solved,streak:p.streak,due:p.due,missed:validSeed(p.missed)?p.missed:undefined};
    }
  }catch{}
  return safe;
}
export function recordDrill(log:Log,d:Drill,correct:boolean,now:Date):Log{
  const prev=log[d.id];
  const streak=correct?(prev?.streak||0)+1:0;
  const missed=correct?(prev?.missed===d.seed?undefined:prev?.missed):d.seed;
  const due=localDay(now,missed?0:[0,1,3,7,14][Math.min(4,streak)]);
  return {...log,[d.id]:{tried:(prev?.tried||0)+1,solved:(prev?.solved||0)+Number(correct),last:d.seed,streak,missed,due}};
}
export function recommended(log:Log,day:string,focus?:string):Pattern[]{
  function score(p:Pattern){
    const item=log[p.id];
    if(item?.missed)return 0;
    if(item&&item.due<=day)return 1;
    if(p.tag===focus&&!item)return 2;
    if(!item)return 3;
    return 4;
  }
  return [...patterns].sort((a,b)=>score(a)-score(b)||(log[a.id]?.due||'').localeCompare(log[b.id]?.due||''));
}
