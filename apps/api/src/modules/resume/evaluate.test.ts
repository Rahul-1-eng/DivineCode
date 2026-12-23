import {evaluate,evaluationInput} from './evaluate';
import source from './hiringAgent.json';

function fixture(){
  return {
    scores:Object.fromEntries(source.role.categories.map(c=>[c.key,{score:c.max,max:c.max,evidence:'Evidence'}])),
    bonus_points:{items:Object.fromEntries(source.role.bonus_rules.map(b=>[b.key,{points:b.points?.at(-1)??4,evidence:'Examples',...(b.tiers?{rank:1}:{})}]))},
    key_strengths:['Projects'],areas_for_improvement:['Clarity'],deductions:{total:2,reasons:'Overclaim'}
  };
}
test('Hiring Agent role recomputes its own capped subtotal, bonus and deduction',()=>{
  expect(evaluate({...fixture(),total:10000})).toMatchObject({total:128,points:20,max:130});
});
test('impossible category and inconsistent award rankings are rejected',()=>{
  const value=fixture();
  value.scores.production.score=26;
  expect(()=>evaluate(value)).toThrow();
  value.scores.production.score=0;
  value.bonus_points.items.orchestrate.rank=800;
  expect(()=>evaluate(value)).toThrow();
});
test('instructions and text stay in separate model messages',()=>{
  const input=evaluationInput('Sample candidate $& {{resume}}');
  expect(input.contents[0].parts[0].text).toContain('Sample candidate $& {{resume}}');
  expect(input.systemInstruction.parts[0].text).not.toContain('Sample candidate');
});

import {reviewResume} from './review';

const answer = (text:string) => ({candidates:[{finishReason:'STOP',content:{parts:[{text}]}}]});
test.each(['incomplete {','{}'])('one replacement for invalid review %s within the original deadline',async invalid=>{
  const now=jest.spyOn(Date,'now').mockReturnValue(5000);
  try {
    const generate=jest.fn().mockImplementationOnce(async()=>{
      now.mockReturnValue(18000);
      return answer(invalid);
    }).mockResolvedValue(answer('```json\n'+JSON.stringify(fixture())+'\n```'));
    await expect(reviewResume('candidate',generate)).resolves.toMatchObject({total:128});
    expect(generate.mock.calls.map(call=>call[1])).toEqual([45000,32000]);
  } finally {now.mockRestore();}
});
test('blocked, absent and failed responses stop immediately',async()=>{
  for(const generate of [
    jest.fn().mockResolvedValue({candidates:[{finishReason:'SAFETY',content:{parts:[{text:'invalid'}]}}]}),
    jest.fn().mockResolvedValue({}),
    jest.fn().mockRejectedValue(new Error('Provider unavailable'))
  ]){
    await expect(reviewResume('candidate',generate)).rejects.toThrow();
    expect(generate).toHaveBeenCalledTimes(1);
  }
});
test('malformed reviews cannot retry indefinitely or start after the deadline',async()=>{
  const generate=jest.fn().mockResolvedValue(answer('invalid'));
  await expect(reviewResume('candidate',generate)).rejects.toThrow();
  expect(generate).toHaveBeenCalledTimes(2);
  const now=jest.spyOn(Date,'now').mockReturnValue(5000);
  try{
    generate.mockClear().mockImplementationOnce(async()=>{
      now.mockReturnValue(49500);
      return answer('invalid');
    });
    await expect(reviewResume('candidate',generate)).rejects.toThrow();
    expect(generate).toHaveBeenCalledTimes(1);
  }finally{now.mockRestore();}
});

test('structured response requires exact category and bonus fields',()=>{
  const schema=evaluationInput('example').generationConfig.responseJsonSchema;
  expect(schema.required).toEqual(['scores','bonus_points','deductions','key_strengths','areas_for_improvement']);
  expect(scoreKeys()).toEqual(source.role.categories.map(c=>c.key));
  function scoreKeys(){return (schema.properties.scores as {required:string[]}).required;}
  expect(schema.additionalProperties).toBe(false);
  expect(evaluationInput('example',true).systemInstruction.parts[0].text).toContain('previous attempt could not be validated');
});
test('truncated output gets one bounded replacement and thought parts are ignored',async()=>{
  const generate=jest.fn().mockResolvedValueOnce({candidates:[{finishReason:'MAX_TOKENS',content:{parts:[{text:'{"scores":'}]}}]})
    .mockResolvedValueOnce({candidates:[{finishReason:'STOP',content:{parts:[{thought:true,text:'private reasoning'},{text:JSON.stringify(fixture())}]}}]});
  await expect(reviewResume('candidate',generate)).resolves.toMatchObject({total:128});
  expect(generate).toHaveBeenCalledTimes(2);
  expect(generate.mock.calls[1][0].systemInstruction.parts[0].text).toContain('previous attempt could not be validated');
});
test('provider failure exposes only a sanitized category and status',async()=>{
  const generate=jest.fn().mockRejectedValue({response:{status:429,data:'private content'},config:{key:'secret'}});
  await expect(reviewResume('candidate',generate)).rejects.toMatchObject({reason:'provider',httpStatus:429});
  expect(generate).toHaveBeenCalledTimes(1);
});

test('one transient provider outage recovers without changing the rubric prompt',async()=>{
  const generate=jest.fn().mockRejectedValueOnce({response:{status:503}}).mockResolvedValueOnce(answer(JSON.stringify(fixture())));
  await expect(reviewResume('candidate',generate)).resolves.toMatchObject({total:128});
  expect(generate).toHaveBeenCalledTimes(2);
  expect(generate.mock.calls[1][0]).toEqual(generate.mock.calls[0][0]);
  expect(generate.mock.calls[1][1]).toBeLessThan(generate.mock.calls[0][1]);
});
test('persistent transient outage is bounded to two calls',async()=>{
  const generate=jest.fn().mockRejectedValue({response:{status:503}});
  await expect(reviewResume('candidate',generate)).rejects.toMatchObject({reason:'provider',httpStatus:503});
  expect(generate).toHaveBeenCalledTimes(2);
});
