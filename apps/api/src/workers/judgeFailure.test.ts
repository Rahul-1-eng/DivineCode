jest.mock('../prisma/client',()=>({prisma:{submission:{updateMany:jest.fn(),findUnique:jest.fn()}}}));
jest.mock('../queues/queues',()=>({getJudgeDeadLetterQueue:jest.fn()}));
import {Job} from 'bullmq';
import {prisma} from '../prisma/client';
import {getJudgeDeadLetterQueue} from '../queues/queues';
import {handleTerminalJudgeFailure} from './judgeFailure';

const update=prisma.submission.updateMany as jest.Mock;
const find=prisma.submission.findUnique as jest.Mock;
const add=jest.fn(async (name:string,data:any,opts:any)=>{
 const j=Object.create(Job.prototype);
 Object.assign(j,{name,opts});
 j.validateOptions({data:JSON.stringify(data)});
});
const emit=jest.fn();
const io={to:jest.fn(()=>({emit}))} as any;
const failed={id:'judge-s1',data:{submissionId:'s1'},opts:{attempts:2},attemptsMade:2};

beforeEach(()=>{
 jest.clearAllMocks();
 update.mockResolvedValue({count:1});find.mockResolvedValue({id:'s1',verdict:'JUDGE_ERROR'});
 (getJudgeDeadLetterQueue as jest.Mock).mockReturnValue({add});
});

test('retryable failure leaves submission and dead-letter queue untouched',async()=>{
 await handleTerminalJudgeFailure({...failed,attemptsMade:1},new Error('timeout'),io);
 expect(update).not.toHaveBeenCalled();expect(add).not.toHaveBeenCalled();
});

test('exhausted attempts create a valid BullMQ dead-letter identifier and notify owner',async()=>{
 await handleTerminalJudgeFailure(failed,new Error('timeout'),io);
 expect(update).toHaveBeenCalledWith(expect.objectContaining({where:{id:'s1',status:{in:['QUEUED','RUNNING']}},data:expect.objectContaining({status:'FINISHED',verdict:'JUDGE_ERROR'})}));
 expect(add).toHaveBeenCalledWith('judge-dead-letter',{submissionId:'s1',originalJobId:'judge-s1',attemptsMade:2,failure:'timeout'},{jobId:'judge-dead-letter-s1'});
 expect(io.to).toHaveBeenCalledWith('submission:s1');expect(emit).toHaveBeenCalledWith('submission:judged',{id:'s1',verdict:'JUDGE_ERROR'});
 // Installed BullMQ rejects the previous two-part colon-delimited identifier.
 expect(()=>{const j=Object.create(Job.prototype);Object.assign(j,{name:'judge-dead-letter',opts:{jobId:'judge-dead-letter:s1'}});j.validateOptions({data:'{}'});}).toThrow('Custom Id cannot contain :');
});

test('already terminal submission is not overwritten or dead-lettered again',async()=>{
 update.mockResolvedValue({count:0});
 await handleTerminalJudgeFailure(failed,new Error('timeout'),io);
 expect(add).not.toHaveBeenCalled();expect(find).not.toHaveBeenCalled();expect(emit).not.toHaveBeenCalled();
});
