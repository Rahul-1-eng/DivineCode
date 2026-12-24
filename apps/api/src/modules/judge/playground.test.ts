jest.mock('../../prisma/client',()=>({prisma:{}}));
jest.mock('../standings/standingService',()=>({}));
jest.mock('../ai/aiService',()=>({}));
import {executeSubmission} from './judge0Service';

const original=global.fetch;
afterEach(()=>{global.fetch=original;});

test('playground returns plain output and an explicit verdict only when comparing',async()=>{
  global.fetch=jest.fn().mockImplementation(async()=>Response.json({status:'0',program_output:'42\n',program_message:'42\n'}));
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

test('empty expected output is compared, stderr cannot become stdout, and unsupported languages never reach provider',async()=>{
  const mock=jest.fn().mockImplementation(async()=>Response.json({status:'0',program_output:'',program_error:'42',program_message:'42'}));global.fetch=mock;
  await expect(executeSubmission('print(42)','python','','42')).resolves.toMatchObject({verdict:'WRONG_ANSWER'});
  await expect(executeSubmission('print(42)','python','','')).resolves.toMatchObject({verdict:'ACCEPTED'});
  await expect(executeSubmission('print(42)','python','')).resolves.toMatchObject({verdict:'EXECUTED'});
  mock.mockClear();await expect(executeSubmission('print(42)','not-python','')).resolves.toMatchObject({verdict:'JUDGE_ERROR'});expect(mock).not.toHaveBeenCalled();
});
