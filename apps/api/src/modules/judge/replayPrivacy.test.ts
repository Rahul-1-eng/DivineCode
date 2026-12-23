jest.mock('../../prisma/client',()=>({prisma:{
  submission:{findUnique:jest.fn()},
  submissionTestResult:{findMany:jest.fn()}
}}));
jest.mock('../standings/standingService',()=>({}));
jest.mock('../ai/aiService',()=>({}));
import {prisma} from '../../prisma/client';
import {judgeQueuedSubmission} from './judge0Service';

test('finished submission replay does not expose hidden testcase or answer relations',async()=>{
  (prisma.submission.findUnique as jest.Mock).mockResolvedValue({
    id:'sample',status:'FINISHED',verdict:'ACCEPTED',language:'cpp',
    problem:{testcases:[{input:'private test',expectedOutput:'private output'}]},
    contestProblem:{mcqData:{correctIndices:[1]},customTestCases:[{input:'private'}]}
  });
  (prisma.submissionTestResult.findMany as jest.Mock).mockResolvedValue([]);
  const result=await judgeQueuedSubmission('sample');
  expect(result.submission).toEqual({id:'sample',status:'FINISHED',verdict:'ACCEPTED',language:'cpp'});
  expect(JSON.stringify(result)).not.toMatch(/private|correctIndices|testcases|mcqData/);
});
