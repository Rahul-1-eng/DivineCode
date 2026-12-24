import {prisma} from '../../prisma/client';
import {validateContestCoverImage} from '../../utils/authoredProblemImage';

export type CoverInput={image:string;consent:true};
export function parseContestCoverInput(raw:unknown):CoverInput|null{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const value=raw as Record<string,unknown>;
 if(Object.keys(value).some(key=>key!=='image'&&key!=='consent')||value.consent!==true)return null;
 const image=validateContestCoverImage(value.image);
 return image?{image,consent:true}:null;
}
export function coverIsPublic(status:unknown){
 return ['SCHEDULED','RUNNING','FROZEN','ENDED'].includes(String(status||''));
}
export function validCoverRevision(raw:unknown):raw is string{
 return typeof raw==='string'&&/^[A-Za-z0-9-]{1,64}$/.test(raw);
}
export function coverMember(viewer:{userId?:string|null;email?:string|null}){
 return !!viewer.userId&&typeof viewer.email==='string'&&!!viewer.email.trim()&&!viewer.email.toLowerCase().endsWith('@guest.invalid');
}
// Metadata is deliberately separate so unmigrated/temporarily unavailable
// artwork storage never prevents viewing or creating an ordinary contest.
export async function coverRevisions(ids:string[]):Promise<Map<string,string>>{
 if(!ids.length)return new Map();
 try{
  const rows=await prisma.contestCover.findMany({where:{contestId:{in:ids}},select:{contestId:true,revision:true}});
  return new Map(rows.filter(row=>validCoverRevision(row.revision)).map(row=>[row.contestId,row.revision]));
 }catch{return new Map();}
}
