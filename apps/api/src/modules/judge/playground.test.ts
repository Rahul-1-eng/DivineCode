jest.mock('../../prisma/client',()=>({prisma:{}}));
jest.mock('../standings/standingService',()=>({}));
jest.mock('../ai/aiService',()=>({}));
import {executeSubmission} from './judge0Service';

const original=global.fetch;
afterEach(()=>{global.fetch=original;});

test('playground returns plain output and an explicit verdict only when comparing',async()=>{
  global.fetch=jest.fn().mockImplementation(async()=>Response.json({status:'0',program_message:'42\n'}));
  await expect(executeSubmission('print(42)','python','')).resolves.toMatchObject({stdout:'42\n',verdict:'EXECUTED'});
  await expect(executeSubmission('print(42)','python','','42')).resolves.toMatchObject({verdict:'ACCEPTED'});
  await expect(executeSubmission('print(42)','python','','0')).resolves.toMatchObject({verdict:'WRONG_ANSWER'});
});
test('judge outages never count as successful executions or wrong answers',async()=>{
  global.fetch=jest.fn().mockImplementation(async()=>new Response('',{status:503}));
  for(const expected of ['','42']){
    await expect(executeSubmission('print(42)','python','',expected)).resolves.toMatchObject({verdict:'JUDGE_ERROR'});
  }
});
