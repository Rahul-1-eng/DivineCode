export type DifficultyLabel='Easy'|'Medium'|'Hard';
export type DifficultyEvidence={state:'known'|'estimate'|'label'|'insufficient'|'hidden';rating:number|null;estimate:number|null;range:[number,number]|null;label:DifficultyLabel|null;source:string};
export type DifficultyInput={rating?:unknown;difficulty?:unknown;platform?:unknown;url?:unknown};
export type RatingLookup=ReadonlyMap<string,number>;
const empty:RatingLookup=new Map();
export const isProblemRating=(value:unknown):value is number=>typeof value==='number'&&Number.isInteger(value)&&value>=800&&value<=3500;
export const ratingLabel=(rating:number):DifficultyLabel=>rating<1200?'Easy':rating<1700?'Medium':'Hard';
function importedLabel(raw:unknown):DifficultyLabel|null{if(typeof raw!=='string')return null;const x=raw.trim().toLowerCase();return x==='easy'?'Easy':x==='medium'?'Medium':x==='hard'?'Hard':null;}
export function codeforcesIdentity(raw:unknown):{id:string;contest:number;index:string}|null{
  if(typeof raw!=='string'||raw.length>2048)return null;
  try{const u=new URL(raw);if(u.protocol!=='https:'||u.username||u.password||u.port||!['codeforces.com','www.codeforces.com'].includes(u.hostname))return null;
    const p=u.pathname.match(/^\/(?:problemset\/problem\/(\d+)\/([A-Z][0-9]?)|contest\/(\d+)\/problem\/([A-Z][0-9]?))\/?$/);if(!p)return null;
    const contest=Number(p[1]||p[3]),index=p[2]||p[4];if(!Number.isSafeInteger(contest)||contest<=0||contest>=100000)return null;return {id:String(contest)+index,contest,index};
  }catch{return null;}
}
function result(state:DifficultyEvidence['state'],source:string,extras:Partial<DifficultyEvidence>={}):DifficultyEvidence{return {state,rating:null,estimate:null,range:null,label:null,source,...extras};}
export function problemDifficulty(input:DifficultyInput,ratings:RatingLookup=empty,visible=true):DifficultyEvidence{
  if(!visible)return result('hidden','Problem metadata is hidden during this contest.');
  const identity=codeforcesIdentity(input.url),official=identity?ratings.get(identity.id):undefined;
  if(isProblemRating(official))return result('known','Codeforces public catalog',{rating:official,label:ratingLabel(official)});
  if(isProblemRating(input.rating))return result('known','Stored problem rating (not a player rating)',{rating:input.rating,label:ratingLabel(input.rating)});
  if(identity&&/^[B-Y]$/.test(identity.index)){
    const code=identity.index.charCodeAt(0),lower=ratings.get(String(identity.contest)+String.fromCharCode(code-1)),upper=ratings.get(String(identity.contest)+String.fromCharCode(code+1));
    if(isProblemRating(lower)&&isProblemRating(upper)&&upper>=lower&&upper-lower<=400){const estimate=Math.round((lower+upper)/2);return result('estimate','Midpoint of immediate rated neighbours in the same Codeforces contest; unofficial',{estimate,range:[lower,upper],label:ratingLabel(estimate)});}
  }
  const label=importedLabel(input.difficulty),platform=typeof input.platform==='string'?input.platform.trim().toLowerCase():'';
  if(label&&identity){const range:[number,number]=label==='Easy'?[800,1199]:label==='Medium'?[1200,1699]:[1700,3500];return result('estimate','Imported Codeforces difficulty band; exact rating unavailable',{range,label});}
  if(label)return result('label',platform==='leetcode'?'Imported LeetCode category (no equivalent numeric rating)':platform==='atcoder'?'Imported AtCoder position/category estimate':platform==='codechef'?'Imported CodeChef practice category':'Stored difficulty category',{label});
  return result('insufficient','Not enough verified problem difficulty data.');
}
export type ContestDifficulty={state:'estimated'|'insufficient'|'hidden';median:number|null;range:[number,number]|null;known:number;total:number;source:string};
export function contestDifficulty(problems:ReadonlyArray<DifficultyInput&{isMCQ?:boolean}>,ratings:RatingLookup=empty,visible=true):ContestDifficulty{
  const coding=problems.filter(p=>!p.isMCQ);
  if(!visible)return {state:'hidden',median:null,range:null,known:0,total:coding.length,source:'Problem metadata hidden'};
  const known=coding.map(p=>problemDifficulty(p,ratings).rating).filter(isProblemRating).sort((a,b)=>a-b),n=known.length;
  if(n<2||n*2<coding.length)return {state:'insufficient',median:null,range:null,known:n,total:coding.length,source:'At least two known coding-problem ratings and 50% coverage required'};
  const median=n%2?known[(n-1)/2]:Math.round((known[n/2-1]+known[n/2])/2);
  return {state:'estimated',median,range:[known[0],known[n-1]],known:n,total:coding.length,source:'Median of known coding-problem ratings; unofficial contest difficulty, not a participant Elo'};
}
