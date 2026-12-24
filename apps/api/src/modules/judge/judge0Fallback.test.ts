jest.mock('../../prisma/client',()=>({prisma:{}}));
jest.mock('../standings/standingService',()=>({}));
jest.mock('../ai/aiService',()=>({}));
jest.mock('../../queues/redis',()=>({getSharedRedisConnection:jest.fn()}));
import {getSharedRedisConnection} from '../../queues/redis';
import {compatibleJudge0Language,judge0FallbackConfig,readJudge0Result,runJudge0Fallback} from './judge0Fallback';
import {executeSubmission,submitToWandbox} from './judge0Service';
const token='f3fe0215-72f3-4fe6-97f5-353df6682db4';
const encoded=(x:string)=>Buffer.from(x).toString('base64');
const names=['','In Queue','Processing','Accepted','Wrong Answer','Time Limit Exceeded','Compilation Error','Runtime Error (SIGSEGV)','Runtime Error (SIGXFSZ)','Runtime Error (SIGFPE)','Runtime Error (SIGABRT)','Runtime Error (NZEC)','Runtime Error (Other)','Internal Error','Exec Format Error'];
const answer=(id:number,stdout:string|null=null,stderr:string|null=null,compile:string|null=null)=>({
  status:{id,description:names[id]},stdout:stdout===null?null:encoded(stdout),stderr:stderr===null?null:encoded(stderr),compile_output:compile===null?null:encoded(compile)
});
const compatibleCatalog=[{id:109,name:'Python (3.13.8)'}];
const env={JUDGE0_FALLBACK_ENABLED:'true',JUDGE0_FALLBACK_DAILY_LIMIT:'20',JUDGE0_URL:'https://judge.example.com',JUDGE0_API_KEY:'fixture-only-token'};
const config=judge0FallbackConfig(env)!;
const input={sourceCode:'print(42)',stdin:'sample',language:'python' as const};
const original=global.fetch;
let count=0,redis:any;
beforeEach(()=>{
  Object.assign(process.env,env,{JUDGE0_URL:'https://judge-'+(++count)+'.example.com'});
  redis={status:'ready',eval:jest.fn().mockResolvedValue(1),set:jest.fn().mockResolvedValue('OK')};
  (getSharedRedisConnection as jest.Mock).mockReturnValue(redis);
});
afterEach(()=>{
  global.fetch=original;
  for(const key of Object.keys(env))delete process.env[key];
  jest.clearAllMocks();
});

test('fallback is denied without explicit opt in, HTTPS trusted host, credentials and daily limit',()=>{
 expect(judge0FallbackConfig({})).toBeNull();
 for(const patch of [{JUDGE0_FALLBACK_ENABLED:'false'},{JUDGE0_URL:'http://judge.example.com'},{JUDGE0_URL:'https://127.0.0.1'},{JUDGE0_URL:'https://judge.example.com/?token=x'},
  {JUDGE0_URL:'https://user:pass@judge.example.com'},{JUDGE0_API_KEY:''},{JUDGE0_API_KEY:'x\r\ny'},{JUDGE0_FALLBACK_DAILY_LIMIT:''},{JUDGE0_FALLBACK_DAILY_LIMIT:'101'}])expect(judge0FallbackConfig({...env,...patch})).toBeNull();
 expect(config).toMatchObject({base:'https://judge.example.com',dailyLimit:20});
});
test('only matching compiler catalog IDs are accepted; no guessed older IDs or multi-file mode',()=>{
 expect(compatibleJudge0Language(compatibleCatalog,'python')).toBe(109);
 for(const catalog of [[{id:71,name:'Python (3.8.1)'}],[{id:109,name:'Python (3.13.8)',is_archived:true}],[{id:89,name:'Python (3.13.8)'}],[...compatibleCatalog,...compatibleCatalog]])
 expect(compatibleJudge0Language(catalog,'python')).toBeNull();
 expect(compatibleJudge0Language([{id:42,name:'C++ (GCC 13.2.0)' }],'c++')).toBe(42);
 expect(compatibleJudge0Language([{id:42,name:'C++ (GCC 13.2.0)' }],'c')).toBeNull();
});
test('Judge0 raw result separates stderr, accepts explicitly empty stdout, rejects malformed or unexpected grades',()=>{
 expect(readJudge0Result(answer(3,'42','debug'))).toEqual({status:'ACCEPTED',stdout:'42',stderr:'debug'});
 expect(readJudge0Result(answer(3,null,'42'))).toEqual({status:'ACCEPTED',stdout:'',stderr:'42'});
 expect(readJudge0Result({status:{id:1,description:'In Queue'}})).toBe('PENDING');
 expect(readJudge0Result(answer(6,null,null,'compile error'))).toMatchObject({status:'COMPILATION_ERROR',compile_output:'compile error'});
 expect(readJudge0Result(answer(5))).toMatchObject({status:'TIME_LIMIT_EXCEEDED'});
 expect(readJudge0Result(answer(11,null,'exception'))).toMatchObject({status:'RUNTIME_ERROR',stderr:'exception'});
 for(const value of [answer(4,'42'),answer(13),answer(14),{status:{id:3,description:'Accepted'}},{...answer(3),stdout:'NOT BASE64!'},{...answer(3),stdout:'/w=='},{...answer(3),status:{id:'3',description:'Accepted'}},{...answer(3),status:{id:3,description:'Internal Error'}}])expect(readJudge0Result(value)).toMatchObject({status:'JUDGE_ERROR'});
});
test('one trusted POST, bounded token polling, network disabled, never send expected output',async()=>{
 const gate={reserve:jest.fn().mockResolvedValue(true),cooldown:jest.fn().mockResolvedValue(undefined)};
 const send=jest.fn().mockResolvedValueOnce(Response.json(compatibleCatalog)).mockResolvedValueOnce(Response.json({token},{status:201})).mockResolvedValueOnce(Response.json(answer(1))).mockResolvedValueOnce(Response.json(answer(3,'42','debug')));
 await expect(runJudge0Fallback(config,input,10000,{gate,fetch:send,sleep:async()=>{}})).resolves.toEqual({status:'ACCEPTED',stdout:'42',stderr:'debug'});
 expect(gate.reserve).toHaveBeenCalledWith(20);
 expect(send.mock.calls.filter(([,opts])=>opts.method==='POST')).toHaveLength(1);
 const [url,opts]=send.mock.calls[1],body=JSON.parse(opts.body);
 expect(url).toContain('/submissions?base64_encoded=true&wait=false');
 expect(opts).toMatchObject({redirect:'error',headers:{'X-Auth-Token':'fixture-only-token'}});
 expect(body).toMatchObject({language_id:109,stdin:encoded('sample'),source_code:encoded('print(42)'),enable_network:false,number_of_runs:1,cpu_time_limit:2,wall_time_limit:5,memory_limit:256000,max_file_size:128,redirect_stderr_to_stdout:false});
 expect(body).not.toHaveProperty('expected_output');expect(body).not.toHaveProperty('callback_url');expect(body).not.toHaveProperty('additional_files');
 expect(send.mock.calls[2][0]).toContain(token);
});
test('budget/circuit denial makes no provider calls; missing catalog match never creates submission',async()=>{
 const send=jest.fn().mockResolvedValue(Response.json([{id:71,name:'Python (3.8.1)'}]));
 const gate={reserve:jest.fn().mockResolvedValue(false),cooldown:jest.fn().mockResolvedValue(undefined)};
 await expect(runJudge0Fallback(config,input,10000,{gate,fetch:send})).resolves.toMatchObject({status:'JUDGE_ERROR'});expect(send).not.toHaveBeenCalled();
 gate.reserve.mockResolvedValue(true);
 await expect(runJudge0Fallback(config,input,10000,{gate,fetch:send})).resolves.toMatchObject({status:'JUDGE_ERROR'});
 expect(send).toHaveBeenCalledTimes(1);expect(send.mock.calls[0][1].method).toBe('GET');
});
test('ambiguous fallback POST or bounded poll never re-posts and opens circuit',async()=>{
 const gate={reserve:jest.fn().mockResolvedValue(true),cooldown:jest.fn().mockResolvedValue(undefined)};
 const send=jest.fn().mockResolvedValueOnce(Response.json(compatibleCatalog)).mockRejectedValueOnce(new TypeError('network dropped'));
 await expect(runJudge0Fallback(config,input,10000,{gate,fetch:send})).resolves.toMatchObject({status:'JUDGE_ERROR'});
 expect(send.mock.calls.filter(([,opts])=>opts.method==='POST')).toHaveLength(1);expect(gate.cooldown).toHaveBeenCalledTimes(1);
 send.mockReset().mockResolvedValueOnce(Response.json(compatibleCatalog)).mockResolvedValueOnce(Response.json({token},{status:201})).mockImplementation(async()=>Response.json(answer(2)));
 await expect(runJudge0Fallback(config,input,10000,{gate,fetch:send,sleep:async()=>{}})).resolves.toMatchObject({status:'JUDGE_ERROR'});
 expect(send.mock.calls.filter(([,opts])=>opts.method==='POST')).toHaveLength(1);expect(send).toHaveBeenCalledTimes(9);
});
test('primary judged responses, malformed successes and rejected inputs never activate fallback',async()=>{
 for(const primary of [
  Response.json({status:'0',program_output:'42'}),
  Response.json({status:'1',compiler_error:'compile error'}),
  Response.json({status:'1',program_error:'exception'}),
  Response.json({status:'weird'}),
  new Response('Bad input',{status:400})
 ]){
   const send=jest.fn().mockResolvedValueOnce(primary);global.fetch=send;
   await executeSubmission('print(42)','python','','42');expect(send).toHaveBeenCalledTimes(1);
 }
 expect(redis.eval).not.toHaveBeenCalled();
});
test('actual execution entry routes primary outage through shared Redis gate and local comparison',async()=>{
 const send=jest.fn().mockResolvedValueOnce(new Response('',{status:503})).mockResolvedValueOnce(Response.json(compatibleCatalog))
 .mockResolvedValueOnce(Response.json({token},{status:201})).mockResolvedValueOnce(Response.json(answer(3,'','42')));
 global.fetch=send;
 await expect(executeSubmission('print(42)','python','','42')).resolves.toMatchObject({verdict:'WRONG_ANSWER',stdout:'',stderr:'42'});
 expect(redis.eval).toHaveBeenCalledTimes(1);
 const args=redis.eval.mock.calls[0];expect(args.slice(-2)).toEqual([6,20]);expect(args[4]).toContain('circuit');
 expect(send.mock.calls.filter(([,opts])=>opts.method==='POST')).toHaveLength(2); // primary attempt + one fallback
});
test('Redis unavailable, disabled flag, or global budget exhaustion prevents provider fallback',async()=>{
 for(const denied of ['redis','flag','budget']){
   redis.status=denied==='redis'?'reconnecting':'ready';
   process.env.JUDGE0_FALLBACK_ENABLED=denied==='flag'?'false':'true';
   redis.eval.mockResolvedValue(denied==='budget'?0:1);
   const send=jest.fn().mockResolvedValueOnce(new Response('',{status:503}));global.fetch=send;
   await expect(executeSubmission('print(42)','python','')).resolves.toMatchObject({verdict:'JUDGE_ERROR'});expect(send).toHaveBeenCalledTimes(1);
 }
});
test('unscored fallback failure returns judge error rather than automatic second submission',async()=>{
 const send=jest.fn().mockResolvedValueOnce(new Response('',{status:503})).mockResolvedValueOnce(Response.json(compatibleCatalog)).mockRejectedValueOnce(new TypeError('lost fallback response'));
 global.fetch=send;await expect(submitToWandbox(input,{retryTransientFailures:true,allowPracticeFallback:true})).resolves.toMatchObject({status:'JUDGE_ERROR'});
 expect(send.mock.calls.filter(([,opts])=>opts.method==='POST')).toHaveLength(2);expect(redis.set).toHaveBeenCalledTimes(1);
});

test('scored queue and hidden inputs never switch engine even if alternate is enabled',async()=>{
 const send=jest.fn().mockResolvedValueOnce(new Response('',{status:503}));global.fetch=send;
 await expect(submitToWandbox(input,{retryTransientFailures:true,allowPracticeFallback:false})).rejects.toThrow('Wandbox temporarily unavailable');
 expect(send).toHaveBeenCalledTimes(1);expect(redis.eval).not.toHaveBeenCalled();
});
