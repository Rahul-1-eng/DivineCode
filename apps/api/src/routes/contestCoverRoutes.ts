import {Router} from 'express';
import rateLimit from 'express-rate-limit';
import {randomUUID} from 'node:crypto';
import {prisma} from '../prisma/client';
import {viewerFromRequest} from '../modules/contests/contestRules';
import {coverIsPublic,coverMember,parseContestCoverInput,validCoverRevision} from '../modules/contests/contestCoverService';
import {validateContestCoverImage} from '../utils/authoredProblemImage';

export const contestCoverRouter=Router();
const writeLimit=rateLimit({windowMs:60000,limit:12,standardHeaders:true,legacyHeaders:false,message:{error:'Please wait before editing artwork again.'}});
contestCoverRouter.get('/:id/cover',async(req,res)=>{
 res.set('Cache-Control','private, no-store');
 try{
  const viewer=viewerFromRequest(req),contest=await prisma.contest.findUnique({where:{id:req.params.id},select:{createdById:true,status:true}});
  const publiclyVisible=!!contest&&coverIsPublic(contest.status);
  if(!contest||(!publiclyVisible&&(!viewer.userId||viewer.userId!==contest.createdById)))return res.status(404).json({error:'Artwork not found.'});
  if(req.query.rev!==undefined&&!validCoverRevision(req.query.rev))return res.status(404).json({error:'Artwork not found.'});
  const cover=await prisma.contestCover.findUnique({where:{contestId:req.params.id},select:{imageData:true,revision:true}});
  if(!cover||!validCoverRevision(cover.revision)||(req.query.rev!==undefined&&req.query.rev!==cover.revision))return res.status(404).json({error:'Artwork not found.'});
  const image=validateContestCoverImage(cover.imageData);if(!image)return res.status(404).json({error:'Artwork not found.'});
  const split=image.indexOf(','),mime=image.slice(5,split).split(';')[0];
  res.set('Content-Type',mime).set('X-Content-Type-Options','nosniff').set('Content-Disposition','inline');
  if(publiclyVisible)res.set('Cache-Control','public, max-age=60, must-revalidate').set('ETag','"'+cover.revision+'"');
  return res.send(Buffer.from(image.slice(split+1),'base64'));
 }catch{return res.status(503).json({error:'Artwork is temporarily unavailable.'});}
});
contestCoverRouter.put('/:id/cover',writeLimit,async(req,res)=>{
 res.set('Cache-Control','private, no-store');
 const viewer=viewerFromRequest(req);
 if(!coverMember(viewer))return res.status(401).json({error:'A member account is required to publish artwork.'});
 try{
  const contest=await prisma.contest.findUnique({where:{id:req.params.id},select:{createdById:true}});
  if(!contest||contest.createdById!==viewer.userId)return res.status(403).json({error:'Only the contest owner can edit its cover.'});
  const input=parseContestCoverInput(req.body);
  if(!input)return res.status(400).json({error:'Provide an authorized, compact PNG or JPEG cover and confirm public visibility.'});
  const revision=randomUUID();
  await prisma.contestCover.upsert({where:{contestId:req.params.id},create:{contestId:req.params.id,imageData:input.image,revision},update:{imageData:input.image,revision}});
  return res.json({hasCustomCover:true,coverRevision:revision});
 }catch{return res.status(503).json({error:'Artwork could not be saved; your current cover is unchanged.'});}
});
contestCoverRouter.delete('/:id/cover',writeLimit,async(req,res)=>{
 res.set('Cache-Control','private, no-store');
 const viewer=viewerFromRequest(req);
 if(!coverMember(viewer))return res.status(401).json({error:'A member account is required to edit artwork.'});
 try{
  const contest=await prisma.contest.findUnique({where:{id:req.params.id},select:{createdById:true}});
  if(!contest||contest.createdById!==viewer.userId)return res.status(403).json({error:'Only the contest owner can edit its cover.'});
  await prisma.contestCover.deleteMany({where:{contestId:req.params.id}});
  return res.json({hasCustomCover:false,coverRevision:null});
 }catch{return res.status(503).json({error:'Artwork could not be removed; please retry.'});}
});
