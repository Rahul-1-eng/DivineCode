type Listing={id?:string;name?:string;title?:string;company?:string;expertise?:unknown;bio?:string;totalInr?:unknown};
export type DirectorySort='listed'|'fee-low'|'fee-high';
const normalize=(v:unknown)=>typeof v==='string'?v.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim():'';
const specialties=(r:Listing)=>Array.isArray(r.expertise)?r.expertise.filter((e):e is string=>typeof e==='string'&&!!e.trim()).map(e=>e.trim()):[];
export function directorySpecialties(list:Listing[]){
  const seen=new Map<string,string>();for(const item of list)for(const s of specialties(item))if(!seen.has(normalize(s)))seen.set(normalize(s),s);
  return Array.from(seen.values()).sort((a,b)=>a.localeCompare(b));
}
function fee(item:Listing){
  const raw=item.totalInr;if(typeof raw!=='number'&&(typeof raw!=='string'||!raw.trim()))return null;
  const n=Number(raw);return Number.isFinite(n)&&n>=0?n:null;
}
export function findRecruiters<T extends Listing>(list:T[],query:string,specialty:string,order:DirectorySort):T[]{
  const terms=normalize(query).split(/\s+/).filter(Boolean),topic=normalize(specialty);
  const result=list.filter(r=>{
    const fields=[r.name,r.title,r.company,r.bio,...specialties(r)].map(normalize).join(' ');
    return terms.every(term=>fields.includes(term))&&(!topic||specialties(r).some(s=>normalize(s)===topic));
  });
  return order==='listed'?result:result.sort((a,b)=>{
    const x=fee(a),y=fee(b);
    if(x===null)return y===null?0:1;if(y===null)return -1;
    return order==='fee-low'?x-y:y-x;
  });
}
