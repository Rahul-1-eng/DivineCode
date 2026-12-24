jest.mock('../prisma/client',()=>({prisma:{contest:{findUnique:jest.fn()},contestCover:{findUnique:jest.fn(),upsert:jest.fn(),deleteMany:jest.fn(),findMany:jest.fn()}}}));
import express from 'express';
import {prisma} from '../prisma/client';
import {contestCoverRouter} from './contestCoverRoutes';
import {coverRevisions,parseContestCoverInput} from '../modules/contests/contestCoverService';
import {sanitizeContestForViewer} from '../modules/contests/contestRules';
import {validateAuthoredProblemImage,validateContestCoverImage} from '../utils/authoredProblemImage';
import type {Server} from 'node:http';
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=';
const db=prisma as any;
const identity=(id:string)=>({id,email:id==='guest'?'a@guest.invalid':id+'@example.invalid',name:id});
let server:Server,base:string;
beforeAll(async()=>{
 const app=express();app.use(express.json({limit:'1mb'}));
 app.use((req,res,next)=>{const who=req.get('authorization')?.replace(/^Bearer /,'');if(['owner','outsider','guest'].includes(who||''))(req as any).user=identity(who!);next();});
 app.use('/contests',contestCoverRouter);
 await new Promise<void>(resolve=>{server=app.listen(0,'127.0.0.1',()=>resolve());});base='http://127.0.0.1:'+(server.address() as any).port+'/contests/demo/cover';
});
afterAll(async()=>{server.closeAllConnections?.();await new Promise<void>(resolve=>server.close(()=>resolve()));});
beforeEach(()=>{jest.clearAllMocks();db.contest.findUnique.mockResolvedValue({createdById:'owner',status:'SCHEDULED'});db.contestCover.findUnique.mockResolvedValue({imageData:png,revision:'rev-1'});db.contestCover.upsert.mockResolvedValue({});db.contestCover.deleteMany.mockResolvedValue({count:1});});
const put=(who:string,body:any)=>fetch(base,{method:'PUT',headers:{authorization:'Bearer '+who,'content-type':'application/json'},body:JSON.stringify(body)});
test('public raster response is exact validated content, versioned and cache bounded',async()=>{
 const r=await fetch(base+'?rev=rev-1');
 expect(r.status).toBe(200);expect(r.headers.get('content-type')).toBe('image/png');expect(r.headers.get('x-content-type-options')).toBe('nosniff');expect(r.headers.get('cache-control')).toBe('public, max-age=60, must-revalidate');
 expect(Buffer.from(await r.arrayBuffer())).toEqual(Buffer.from(png.split(',')[1],'base64'));
 expect((await fetch(base+'?rev=old')).status).toBe(404);
 db.contestCover.findUnique.mockResolvedValue({imageData:'https://example.invalid/track',revision:'rev-1'});
 expect((await fetch(base)).status).toBe(404);
});
test('draft or cancelled artwork is visible only to actual owner and never publicly cached',async()=>{
 for(const status of ['DRAFT','CANCELLED']){
  db.contest.findUnique.mockResolvedValue({createdById:'owner',status});db.contestCover.findUnique.mockClear();
  expect((await fetch(base)).status).toBe(404);expect((await fetch(base,{headers:{authorization:'Bearer outsider'}})).status).toBe(404);
  expect(db.contestCover.findUnique).not.toHaveBeenCalled();
  const owner=await fetch(base,{headers:{authorization:'Bearer owner'}});
  expect(owner.status).toBe(200);expect(owner.headers.get('cache-control')).toBe('private, no-store');
 }
});
test('writes require member ownership, explicit consent and valid compact raster',async()=>{
 expect((await put('guest',{image:png,consent:true})).status).toBe(401);
 expect((await put('outsider',{image:png,consent:true})).status).toBe(403);
 expect((await put('owner',{image:png,consent:false})).status).toBe(400);
 expect((await put('owner',{image:'https://example.invalid/cover.png',consent:true})).status).toBe(400);
 expect(db.contestCover.upsert).not.toHaveBeenCalled();
 const r=await put('owner',{image:png,consent:true});expect(r.status).toBe(200);
 const data=await r.json();expect(data.hasCustomCover).toBe(true);expect(data.coverRevision).toMatch(/^[a-f0-9-]{36}$/);
 expect(db.contestCover.upsert.mock.calls[0][0]).toMatchObject({where:{contestId:'demo'},create:{imageData:png},update:{imageData:png}});
 expect((await fetch(base,{method:'DELETE',headers:{authorization:'Bearer outsider'}})).status).toBe(403);expect(db.contestCover.deleteMany).not.toHaveBeenCalled();
 const removed=await fetch(base,{method:'DELETE',headers:{authorization:'Bearer owner'}});expect(await removed.json()).toEqual({hasCustomCover:false,coverRevision:null});expect(db.contestCover.deleteMany).toHaveBeenCalledWith({where:{contestId:'demo'}});
});
test('summary metadata fetch selects only revisions; absent table gracefully returns no covers',async()=>{
 db.contestCover.findMany.mockResolvedValue([{contestId:'demo',revision:'rev-1'}]);
 expect((await coverRevisions(['demo'])).get('demo')).toBe('rev-1');
 expect(db.contestCover.findMany).toHaveBeenCalledWith({where:{contestId:{in:['demo']}},select:{contestId:true,revision:true}});
 db.contestCover.findMany.mockRejectedValue(Error('missing table'));
 expect((await coverRevisions(['demo'])).size).toBe(0);
 const draft={id:'demo',createdById:'owner',status:'DRAFT',startTime:new Date(),durationMinutes:60,coverRevision:'rev-1',cover:{imageData:png}};
 expect(sanitizeContestForViewer(draft,{userId:'outsider'})).toMatchObject({hasCustomCover:false,coverRevision:null});
 expect(sanitizeContestForViewer(draft,{userId:'owner'})).toMatchObject({hasCustomCover:true,coverRevision:'rev-1'});
 const publicContest=sanitizeContestForViewer({...draft,status:'RUNNING'},{});expect(publicContest).toMatchObject({hasCustomCover:true,coverRevision:'rev-1'});
 expect(JSON.stringify(publicContest)).not.toContain('data:image');
});
test('cover size and dimension limits are narrower than question-image limits',()=>{
 expect(parseContestCoverInput({image:png,consent:true})).toEqual({image:png,consent:true});
 expect(parseContestCoverInput({image:png,consent:true,url:'https://example.invalid'})).toBeNull();
 const bytes=Buffer.from(png.split(',')[1],'base64');bytes.writeUInt32BE(1200,16);
 const large='data:image/png;base64,'+bytes.toString('base64');
 expect(validateAuthoredProblemImage(large)).toBe(large);expect(validateContestCoverImage(large)).toBeNull();
 expect(validateContestCoverImage('data:image/png;base64,'+'A'.repeat(180000))).toBeNull();
});
