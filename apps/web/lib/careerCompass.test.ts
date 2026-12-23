import {decodePlan,emptyPlan,planKey,shareSummary,toggleTask,tracks,validateEvidence} from './careerCompass';
const raw={source:'DivineCode internal judge',period:{days:90,from:'2026-09-24T00:00:00Z',to:'2026-12-23T00:00:00Z'},attempts:12,uniqueSolved:3,distinctProblems:7,sampleLimit:500,truncated:false,focus:[{topic:'graphs',tried:5,solved:1}]};
test('guest, account, and unidentified account scopes never collide',()=>{
 expect(planKey()).not.toEqual(planKey({id:'guest'},true));
 expect(planKey({id:'a'},true)).not.toEqual(planKey({id:'b'},true));
 expect(planKey({},true)).toBeNull();
});
test('track progress remains separate and only valid unique task IDs are accepted',()=>{
 const a=toggleTask(emptyPlan(),'practice');
 const b=toggleTask({...a,track:'ml'},'resume');
 expect(b.done.software).toEqual(['practice']);expect(b.done.ml).toEqual(['resume']);
 expect(decodePlan(JSON.stringify({track:'backend',done:{software:['practice','practice','invalid'],ml:['resume']}}))).toEqual({track:'backend',done:{software:['practice'],ml:['resume']}});
 expect(decodePlan('bad')).toEqual(emptyPlan());
 expect(decodePlan('{"track":"bad"}')).toEqual(emptyPlan());
 expect(toggleTask(b,'resume').done.ml).toEqual([]);
 expect(Object.values(tracks).every(t=>t.tasks.length===5)).toBe(true);
});
test('validated evidence rejects malformed or contradictory totals and source',()=>{
 expect(validateEvidence(raw)).toMatchObject({uniqueSolved:3,distinctProblems:7,focus:[{topic:'graphs',tried:5,solved:1}]});
 for(const bad of [{...raw,source:'external'},{...raw,uniqueSolved:9},{...raw,attempts:-2},{...raw,sampleLimit:1},{...raw,period:{days:90,from:'x',to:'y'}}])expect(validateEvidence(bad)).toBeNull();
 expect(validateEvidence({...raw,focus:[{topic:'too little',tried:1,solved:0},{topic:'wrong',tried:3,solved:4}]})?.focus).toEqual([]);
});
test('zero evidence is distinct from missing evidence and copied text requires opt-in',()=>{
 const zero=validateEvidence({...raw,attempts:0,uniqueSolved:0,distinctProblems:0,focus:[]})!;
 expect(zero.attempts).toBe(0);
 const p=toggleTask(emptyPlan(),'practice');
 expect(shareSummary(p)).toContain('Judged practice evidence not included');
 expect(shareSummary(p,validateEvidence(raw)!)).toContain('3/7 distinct problems solved');
 expect(shareSummary(p)).toContain('Self-reported preparation: 1/5');
 expect(shareSummary(p,zero)).toContain('0/0 distinct problems solved');
 expect(shareSummary(p,validateEvidence({...raw,truncated:true})!)).toContain('capped');
 expect(shareSummary(p,validateEvidence(raw)!)).not.toContain('graphs');
 expect(shareSummary(p)).toContain('not an independently authenticated credential');
});
