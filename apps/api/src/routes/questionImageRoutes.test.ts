jest.mock('../modules/ai/geminiKeys',()=>({geminiConfigured:jest.fn(()=>true),geminiModel:jest.fn(()=> 'gemini-flash-latest'),geminiGenerateContent:jest.fn()}));
jest.mock('../modules/contests/contestRules',()=>({resolvedViewerFromRequest:jest.fn(async()=>({userId:'author',email:'author@example.test'}))}));
jest.mock('../queues/redis',()=>({getSharedRedisConnection:jest.fn()}));
jest.mock('../modules/ai/interviewTurnRateLimit',()=>({consumeInterviewTurnQuota:jest.fn(async()=>{})}));
import {parseQuestionDraft,questionImageBody,questionImageRouter} from './questionImageRoutes';
import {geminiGenerateContent} from '../modules/ai/geminiKeys';
import {resolvedViewerFromRequest} from '../modules/contests/contestRules';
import {consumeInterviewTurnQuota} from '../modules/ai/interviewTurnRateLimit';
import express from 'express';
import type {Server} from 'http';
const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAeImBZsAAAAASUVORK5CYII=';
const draft={title:'Sum',statement:'Print the sum.',inputFormat:'Two integers',outputFormat:'Their sum',constraints:'',examples:[{input:'1 2',output:'3'}],warnings:['Review unclear constraints.']};
const answer=(value:unknown=draft)=>({candidates:[{finishReason:'STOP',content:{parts:[{thought:true,text:'ignore'},{text:JSON.stringify(value)}]}}]});
test('bounded actual image part and validated provider result, not model thoughts',()=>{
 expect(questionImageBody(image).contents[0].parts[1]).toEqual({inlineData:{mimeType:'image/png',data:image.split(',')[1]}});
 expect(parseQuestionDraft(answer())).toEqual(draft);
 expect(parseQuestionDraft(answer({...draft,statement:'',unexpected:'x'}))).toBeNull();
 expect(parseQuestionDraft({candidates:[{finishReason:'MAX_TOKENS',content:{parts:[{text:JSON.stringify(draft)}]}}]})).toBeNull();
});
test('entry point accepts only signed-in consenting authors and keeps output private',async()=>{
 const app=express();app.use(express.json());app.use('/api/v2/question-image',questionImageRouter);
 let server:Server;
 await new Promise<void>(resolve=>{server=app.listen(0,'127.0.0.1',()=>resolve());});
 try{
  const port=(server!.address() as {port:number}).port;
  const post=(body:unknown)=>fetch('http://127.0.0.1:'+port+'/api/v2/question-image/extract',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  (geminiGenerateContent as jest.Mock).mockClear();
  (resolvedViewerFromRequest as jest.Mock).mockResolvedValueOnce({userId:'guest',email:'fixture@guest.invalid'});
  expect((await post({image,consent:true})).status).toBe(401);
  expect((await post({image,consent:false})).status).toBe(400);
  expect((await post({image:'https://example.test/private.png',consent:true})).status).toBe(400);
  expect(geminiGenerateContent).not.toHaveBeenCalled();
  (consumeInterviewTurnQuota as jest.Mock).mockRejectedValueOnce(Error('quota'));
  expect((await post({image,consent:true})).status).toBe(429);
  expect(geminiGenerateContent).not.toHaveBeenCalled();
  (geminiGenerateContent as jest.Mock).mockResolvedValueOnce(answer());
  const success=await post({image,consent:true});
  expect(success.status).toBe(200);
  expect(success.headers.get('cache-control')).toContain('no-store');
  expect(await success.json()).toEqual({draft});
  (geminiGenerateContent as jest.Mock).mockResolvedValueOnce(answer({}));
  expect((await post({image,consent:true})).status).toBe(422);
 }finally{server!.closeAllConnections?.();await new Promise<void>(resolve=>server!.close(()=>resolve()));}
});
