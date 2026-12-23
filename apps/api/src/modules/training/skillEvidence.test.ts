import {EVIDENCE_LIMIT,summarizeSkillEvidence} from './skillEvidence';
const now=new Date('2026-12-22T00:00:00Z'),since=new Date('2026-09-23T00:00:00Z');
const row=(id:string,verdict:string,tags=['graphs'],topicNames:string[]=[])=>({
  createdAt:now,verdict,problem:{id,tags,problemTopics:topicNames.map(name=>({topic:{name}}))}
});
test('accepted duplicates are attempts, not additional solved problems',()=>{
  const value=summarizeSkillEvidence([row('a','ACCEPTED'),row('a','ACCEPTED'),row('b','WRONG_ANSWER'),row('c','TIME_LIMIT_EXCEEDED')],since,now);
  expect(value).toMatchObject({attempts:4,acceptedAttempts:2,distinctProblems:3,uniqueSolved:1,truncated:false});
  expect(value.topics).toEqual([{topic:'graphs',tried:3,solved:1}]);
  expect(value.focus).toHaveLength(1);
});
test('curated topics deduplicate case-insensitively and unknown evidence stays unknown',()=>{
  const value=summarizeSkillEvidence([row('a','ACCEPTED',['irrelevant'],['DP','dp']),row('b','JUDGE_ERROR'),row('c','ACCEPTED',[])],since,now);
  expect(value.topics).toHaveLength(1);
  expect(value.topics[0]).toMatchObject({tried:1,solved:1});
  expect(value.uniqueSolved).toBe(2);
  expect(value.untagged).toBe(1);
  expect(value.focus).toEqual([]);
  expect(summarizeSkillEvidence([],since,now)).toMatchObject({attempts:0,uniqueSolved:0,topics:[],lastAccepted:null});
});
test('limit and truncation are explicit; no full-history or proficiency claim',()=>{
  const items=Array.from({length:EVIDENCE_LIMIT+1},(_,i)=>row(String(i),'ACCEPTED'));
  expect(summarizeSkillEvidence(items,since,now)).toMatchObject({truncated:true,attempts:EVIDENCE_LIMIT,uniqueSolved:EVIDENCE_LIMIT,sampleLimit:EVIDENCE_LIMIT});
});
