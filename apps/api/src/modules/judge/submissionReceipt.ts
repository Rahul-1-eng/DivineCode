import {prisma} from '../../prisma/client';

// Deliberately independent of async judging flags: both queued and synchronous
// submissions can be observed safely. Never include source code, testcase data,
// compiler output or another participant's identity in a recovery receipt.
export async function loadSubmissionReceipt(userId:string|undefined,id:string){
  if(!userId||typeof id!=='string'||!id||id.length>128)return null;
  return prisma.submission.findFirst({where:{id,userId},select:{id:true,status:true,verdict:true,contestId:true,contestProblemId:true,createdAt:true,judgedAt:true}});
}
