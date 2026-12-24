import {Router} from 'express';
import rateLimit from 'express-rate-limit';
import {viewerFromRequest} from '../modules/contests/contestRules';
import {referralStatus,issueReferralLink,referralPilotEnabled} from '../modules/contests/contestReferral';
import {referralAdminCapabilities,previewReferralReview,settleReferralReview,withdrawReferral,ownReferralClaim,ReferralReviewError} from '../modules/contests/contestReferralReview';

export const contestReferralRouter=Router();
const limit=rateLimit({windowMs:60000,limit:12,standardHeaders:true,legacyHeaders:false,message:{error:'Please wait before requesting another referral link.'}});
contestReferralRouter.get('/:id/referral',limit,async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  const viewer=viewerFromRequest(req);
  if(!referralPilotEnabled()||!viewer.userId)return res.json({enabled:false});
  try{return res.json(await referralStatus(req.params.id,viewer.userId));}
  catch{return res.status(503).json({enabled:false});}
});
contestReferralRouter.post('/:id/referral/link',limit,async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  const viewer=viewerFromRequest(req);
  if(!referralPilotEnabled()||!viewer.userId)return res.status(404).json({error:'Referral pilot unavailable.'});
  try{
    const issued=await issueReferralLink(req.params.id,viewer.userId);
    if(!issued)return res.status(409).json({error:'Referral link unavailable. Share the ordinary public contest link instead.'});
    return res.json(issued);
  }catch{return res.status(503).json({error:'Referral link temporarily unavailable.'});}
});

function reviewError(res:any,error:unknown){
  if(error instanceof ReferralReviewError)return res.status(error.status).json({error:error.message});
  // Serializable conflicts, constraint failures and outages do not imply
  // coins moved. Refresh the receipt rather than blindly retrying.
  return res.status(409).json({error:'Could not confirm the review. Refresh the campaign before retrying.'});
}
contestReferralRouter.get('/referral/admin/capabilities',limit,async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  const viewer=viewerFromRequest(req);
  if(!viewer.userId)return res.json({enabled:false});
  return res.json(await referralAdminCapabilities(viewer.userId));
});
contestReferralRouter.get('/:id/referral/admin/review',limit,async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  const viewer=viewerFromRequest(req);
  if(!viewer.userId)return res.status(404).json({error:'Referral administration is unavailable.'});
  try{return res.json(await previewReferralReview(req.params.id,viewer.userId));}catch(error){return reviewError(res,error);}
});
contestReferralRouter.post('/:id/referral/admin/settle',limit,async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  const viewer=viewerFromRequest(req);
  if(!viewer.userId)return res.status(404).json({error:'Referral administration is unavailable.'});
  try{return res.json(await settleReferralReview(req.params.id,viewer.userId,req.body));}catch(error){return reviewError(res,error);}
});
contestReferralRouter.get('/:id/referral/my-claim',limit,async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  const viewer=viewerFromRequest(req);
  if(!viewer.userId||!referralPilotEnabled())return res.json({claim:null});
  try{return res.json({claim:await ownReferralClaim(req.params.id,viewer.userId)});}catch{return res.status(503).json({claim:null});}
});
contestReferralRouter.post('/:id/referral/withdraw',limit,async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  const viewer=viewerFromRequest(req);
  if(!viewer.userId||req.body?.confirm!=='withdraw-pending-referral-v1')return res.status(400).json({error:'Explicit withdrawal confirmation required.'});
  try{return res.json(await withdrawReferral(req.params.id,viewer.userId));}catch(error){return reviewError(res,error);}
});
