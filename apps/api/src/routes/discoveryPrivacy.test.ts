jest.mock('../prisma/client',()=>({prisma:{
 user:{findUnique:jest.fn(),upsert:jest.fn(),findMany:jest.fn()},
 contest:{findUnique:jest.fn()},
 notification:{create:jest.fn()},
 problem:{create:jest.fn()},
 liveRoom:{create:jest.fn(),updateMany:jest.fn()}
}}));
jest.mock('nodemailer',()=>({__esModule:true,default:{createTransport:jest.fn()}}));
import express from 'express';
import type {Server} from 'node:http';
import {prisma} from '../prisma/client';
import {communityRouter} from './communityRoutes';
import {liveRouter} from './liveRoutes';
import nodemailer from 'nodemailer';
import {announceContestDiscovery,contestPublishedForDiscovery,contestPublicShareAllowed} from '../modules/contests/publicDiscovery';
import {sanitizeContestForViewer} from '../modules/contests/contestRules';
const db=prisma as any;
const emit=jest.fn();
const published={id:'public-round',status:'SCHEDULED',type:'SOLO',title:'Public round',startTime:new Date('2099-01-01')};
test('only published unambiguous individual contests produce public share permission',()=>{
 expect(contestPublicShareAllowed(published)).toBe(true);
 expect(sanitizeContestForViewer(published,{}).publicShare).toBe(true);
 for(const patch of [{status:'DRAFT'},{status:'CANCELLED'},{status:undefined},{type:'GROUP'},{type:undefined},{inviteOnly:true},{isPrivate:true},{visibility:'PRIVATE'},{id:'../secret'}]){
   const contest={...published,...patch};expect(contestPublicShareAllowed(contest)).toBe(false);expect(sanitizeContestForViewer(contest,{}).publicShare).toBe(false);
 }
 expect(contestPublishedForDiscovery({...published,type:'GROUP'})).toBe(true);
});
test('contest discovery calls only the system notice writer and never queries recipients',async()=>{
 jest.clearAllMocks();db.notification.create.mockResolvedValue({id:'fixture-notice'});
 for(const patch of [{status:'DRAFT'},{status:'CANCELLED'},{isPrivate:true},{inviteOnly:true}]){
  expect(await announceContestDiscovery({...published,...patch},'Fixture',{emit},db)).toBe(false);
 }
 expect(db.user.upsert).not.toHaveBeenCalled();expect(db.notification.create).not.toHaveBeenCalled();expect(emit).not.toHaveBeenCalled();
 expect(await announceContestDiscovery(published,'Fixture',{emit},db)).toBe(true);
 expect(db.user.upsert).toHaveBeenCalledWith(expect.objectContaining({where:{id:'ALL'}}));
 expect(db.notification.create).toHaveBeenCalledTimes(1);
 expect(emit.mock.calls.map(c=>c[0])).toEqual(['global_ticker','new_notification']);
 expect(db.user.findMany).not.toHaveBeenCalled();expect(nodemailer.createTransport).not.toHaveBeenCalled();
});
test('community upload and public go-live send only in-app notices and reject hidden-linked streams',async()=>{
 jest.clearAllMocks();
 db.user.findUnique.mockResolvedValue({id:'fixture',email:'fixture@example.invalid',name:'Fixture',username:'Fixture'});
 db.problem.create.mockResolvedValue({id:'p',title:'Public tutorial',approved:true,isCommunity:true,visibility:'PUBLIC'});
 db.liveRoom.create.mockResolvedValue({id:'room',title:'Public stream',status:'LIVE',contest:published});
 db.notification.create.mockResolvedValue({id:'notice'});
 const app=express();app.use(express.json());app.use((req:any,_res,next)=>{req.user={id:'fixture',email:'fixture@example.invalid'};next();});app.set('io',{emit});
 app.use('/community',communityRouter);app.use('/live',liveRouter);
 let server:Server;await new Promise<void>(resolve=>{server=app.listen(0,'127.0.0.1',()=>resolve());});
 try{
  const base='http://127.0.0.1:'+(server!.address() as any).port;
  const post=(url:string,body:unknown)=>fetch(base+url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  expect((await post('/community/upload',{title:'Public tutorial',description:'',videoUrl:null})).status).toBe(201);
  expect(emit.mock.calls.map(c=>c[0])).toEqual(['new_notification','new_community_post','global_ticker']);
  emit.mockClear();db.notification.create.mockClear();
  db.problem.create.mockResolvedValueOnce({id:'private',title:'Private',approved:false,isCommunity:true,visibility:'PRIVATE'});
  expect((await post('/community/upload',{title:'Private',description:'',videoUrl:null})).status).toBe(201);
  expect(emit).not.toHaveBeenCalled();expect(db.notification.create).not.toHaveBeenCalled();
  db.contest.findUnique.mockResolvedValueOnce({id:'draft',status:'DRAFT'});
  expect((await post('/live/rooms',{title:'Draft stream',contestId:'draft'})).status).toBe(403);
  expect(db.liveRoom.create).not.toHaveBeenCalled();expect(emit).not.toHaveBeenCalled();
  db.contest.findUnique.mockResolvedValueOnce(published);
  expect((await post('/live/rooms',{title:'Public stream',contestId:published.id})).status).toBe(201);
  expect(emit.mock.calls.map(c=>c[0])).toEqual(['new_notification','live_room_started','global_ticker']);
  emit.mockClear();db.notification.create.mockClear();
  db.contest.findUnique.mockResolvedValueOnce(published);
  db.liveRoom.create.mockResolvedValueOnce({id:'race',title:'Race stream',status:'LIVE',contest:{...published,status:'CANCELLED'}});
  expect((await post('/live/rooms',{title:'Race stream',contestId:published.id})).status).toBe(201);
  expect(emit).not.toHaveBeenCalled();expect(db.notification.create).not.toHaveBeenCalled();
  expect(db.user.findMany).not.toHaveBeenCalled();expect(nodemailer.createTransport).not.toHaveBeenCalled();
 }finally{server!.closeAllConnections?.();await new Promise<void>(resolve=>server!.close(()=>resolve()));}
});
