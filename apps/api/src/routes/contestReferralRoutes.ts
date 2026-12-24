import {Router} from 'express';
import rateLimit from 'express-rate-limit';
import {viewerFromRequest} from '../modules/contests/contestRules';
import {referralStatus,issueReferralLink,referralPilotEnabled} from '../modules/contests/contestReferral';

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
