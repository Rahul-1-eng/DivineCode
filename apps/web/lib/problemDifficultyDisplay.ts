export function problemDifficultyDisplay(item:{difficultyEvidence?:unknown;difficulty?:unknown;rating?:unknown}):{label:string;hint:string}{
 const e=item.difficultyEvidence as any;const num=(v:unknown)=>typeof v==='number'&&Number.isInteger(v)&&v>=800&&v<=3500;
 if(e?.state==='hidden')return {label:'Difficulty hidden',hint:'Contest settings hide metadata until results.'};
 if(e?.state==='known'&&num(e.rating))return {label:e.rating+(e.source==='Codeforces public catalog'?' · Codeforces rating':' · Stored rating'),hint:e.source||'Known problem metadata'};
 if(e?.state==='estimate'){
   const range=Array.isArray(e.range)&&e.range.length===2&&e.range.every(num)?e.range[0]+'–'+e.range[1]:null;
   if(num(e.estimate))return {label:'~'+e.estimate+' · Estimated'+(range?' ('+range+')':''),hint:e.source||'Unofficial problem difficulty estimate'};
   if(range)return {label:(e.label||'Difficulty')+' · Estimated '+range,hint:e.source||'Unofficial difficulty band'};
 }
 if(e?.state==='label'&&typeof e.label==='string')return {label:e.label+' · Imported category',hint:e.source||'No numeric equivalent confirmed'};
 if(num(item.rating))return {label:item.rating+' · Stored rating',hint:'Stored problem metadata; not player Elo'};
 if(typeof item.difficulty==='string'&&['easy','medium','hard'].includes(item.difficulty.toLowerCase()))return {label:item.difficulty+' · Imported category',hint:'Stored category; exact numeric rating unavailable'};
 return {label:'Not rated · insufficient data',hint:'No verified difficulty metadata available.'};
}
