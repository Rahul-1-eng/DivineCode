jest.mock('../../queues/redis',()=>({getSharedRedisConnection:jest.fn()}));
import {getSharedRedisConnection} from '../../queues/redis';
import {PRACTICE_CONSENT,onlinePracticeEnabled,parsePracticeRequest,parseOnlinePracticeResult,runOnlinePractice} from './onlinePractice';
const body={code:'print(42)',stdin:'',language:'python',consent:PRACTICE_CONSENT};
const raw={output:'42\n',error:'warning',exit_code:0,status:'success',signal:null,truncated:false};
const before=process.env;
let evaluate:jest.Mock,remote:jest.SpyInstance;
beforeEach(()=>{
 process.env={...before,ONLINECOMPILER_PRACTICE_ENABLED:'true',ONLINECOMPILER_API_KEY:'fixture-key',ONLINECOMPILER_PRACTICE_DAILY_LIMIT:'100'};
 evaluate=jest.fn().mockResolvedValue(1);(getSharedRedisConnection as jest.Mock).mockReturnValue({status:'ready',eval:evaluate});
 remote=jest.spyOn(global,'fetch').mockResolvedValue(new Response(JSON.stringify(raw),{headers:{'content-type':'application/json'}}));
});
afterEach(()=>{process.env=before;jest.restoreAllMocks();});
test('disabled unless explicit flag, token and bounded cap',async()=>{
 for(const patch of [{ONLINECOMPILER_PRACTICE_ENABLED:'false'},{ONLINECOMPILER_API_KEY:''},{ONLINECOMPILER_PRACTICE_DAILY_LIMIT:'501'}]){
  Object.assign(process.env,patch);expect(onlinePracticeEnabled()).toBe(false);expect((await runOnlinePractice(body,'viewer')).http).toBe(503);
  Object.assign(process.env,{ONLINECOMPILER_PRACTICE_ENABLED:'true',ONLINECOMPILER_API_KEY:'fixture-key',ONLINECOMPILER_PRACTICE_DAILY_LIMIT:'100'});
 }
 expect(remote).not.toHaveBeenCalled();expect(evaluate).not.toHaveBeenCalled();
});
test('no consent or hidden/contest data or unsupported language never reaches provider',async()=>{
 for(const patch of [{consent:false},{consent:undefined},{problemId:'x'},{expectedOutput:''},{testcases:[]},{language:'unknown'},{stdin:'\0'},{code:'x'.repeat(100001)}]){
  expect((await runOnlinePractice({...body,...patch},'user')).http).toBe(400);
 }
 expect(evaluate).not.toHaveBeenCalled();expect(remote).not.toHaveBeenCalled();
});
test('exact native payload fixed HTTPS and separated strictly ungraded output',async()=>{
 const result=await runOnlinePractice(body,'fixture-user');
 expect(evaluate).toHaveBeenCalledTimes(1);
 expect(remote).toHaveBeenCalledTimes(1);
 const [url,opts]=remote.mock.calls[0];
 expect(url).toBe('https://api.onlinecompiler.io/api/run-code-sync/');
 expect(opts).toMatchObject({method:'POST',redirect:'error',headers:{Authorization:'fixture-key'}});
 expect(JSON.parse(opts.body)).toEqual({code:'print(42)',input:'',compiler:'python-3.14',time_limit:3,memory_limit:512});
 expect(result.result).toEqual({provider:'OnlineCompiler.io',judged:false,compiler:'python-3.14',status:'completed',stdout:'42\n',stderr:'warning',exitCode:0,signal:null,truncated:false});
 expect(JSON.stringify(result)).not.toContain('fixture-key');expect(JSON.stringify(opts.body)).not.toContain('fixture-user');
});
test('Redis denial or unavailable quota fails closed',async()=>{
 evaluate.mockResolvedValueOnce(0);expect((await runOnlinePractice(body,'u')).http).toBe(429);
 evaluate.mockRejectedValueOnce(new Error('offline'));expect((await runOnlinePractice(body,'u')).http).toBe(503);
 (getSharedRedisConnection as jest.Mock).mockReturnValue({status:'connecting',eval:evaluate});
 expect((await runOnlinePractice(body,'u')).http).toBe(503);expect(remote).not.toHaveBeenCalled();
});
test('malformed responses cannot claim success; stderr never becomes stdout',()=>{
 for(const patch of [{output:undefined},{error:undefined},{status:'error'},{exit_code:1},{signal:9},{truncated:undefined},{exit_code:'0'}])expect(parseOnlinePracticeResult({...raw,...patch},'python-3.14')).toBeNull();
 expect(parseOnlinePracticeResult({...raw,status:'error',exit_code:124,output:'',error:'timeout',truncated:true},'python-3.14')).toMatchObject({judged:false,status:'program_error',stdout:'',stderr:'timeout',exitCode:124,truncated:true});
 expect(parsePracticeRequest({...body,language:'cpp'})?.compiler).toBe('g++-15');
});
test('provider denial, lost result and malformed body never retry',async()=>{
 remote.mockResolvedValueOnce(new Response('{}',{status:429}));expect((await runOnlinePractice(body,'u')).http).toBe(429);
 remote.mockRejectedValueOnce(new Error('network'));expect((await runOnlinePractice(body,'u')).http).toBe(503);
 remote.mockResolvedValueOnce(new Response('{}',{headers:{'content-type':'application/json'}}));expect((await runOnlinePractice(body,'u')).http).toBe(502);
 expect(remote).toHaveBeenCalledTimes(3);
});
