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
