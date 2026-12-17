import { buildPlan, catalogId, missedProblems, planSchema, selectionSchema } from './plan';

const rows=Array.from({length:240},(_,i)=>({
  id:(i+1)+'A',contestId:i+1,index:'A',title:'Example '+i,rating:1100+i%3*100,tags:['dp'],url:'',solvedCount:0
}));
const settings=planSchema.parse({target:1200,size:3,day:'2026-12-17'});
const problem = (externalId:string)=>({externalId,externalUrl:null});
const attempt = (id:string,verdict:string)=>({contestProblem:problem(id),verdict});

test('daily set is stable and biased toward recent matching rounds without mutating the catalog',()=>{
  const {problems}=buildPlan(rows,settings,[]);
  expect(problems.map(p=>p.rating)).toEqual([1100,1200,1300]);
  expect(problems.every(p=>p.contestId>60)).toBe(true);
  expect(rows[0].id).toBe('1A');
  expect(buildPlan(rows,settings,[]).problems).toEqual(problems);
  const next=buildPlan(rows,{...settings,round:1,exclude:problems.map(p=>p.id)},[]);
  expect(next.problems.every(p=>!problems.includes(p))).toBe(true);
});

test('never fills a sparse set with an unrelated topic or a distant rating',()=>{
  expect(buildPlan(rows,{...settings,topic:'graphs'},[]).problems).toEqual([]);
  expect(buildPlan(rows,{...settings,target:3000},[]).problems).toEqual([]);
  expect(buildPlan(rows.slice(0,1),settings,[]).problems).toHaveLength(1);
});

test('an acceptance overrides repeated mistakes and retries count distinct problems',()=>{
  const plan=buildPlan(rows.slice(0,6),settings,[
    attempt('1A','WRONG_ANSWER'),attempt('1A','ACCEPTED'),attempt('2A','WRONG_ANSWER'),
    attempt('1A','WRONG_ANSWER'),attempt('2A','TIME_LIMIT_EXCEEDED')
  ]);
  expect(plan).toMatchObject({tried:2,solved:1,focus:[{topic:'dp',tried:2,solved:1}]});
  expect(plan.problems.map(p=>p.id)).not.toContain('1A');
  expect(plan.retry.map(p=>p.id)).toEqual(['2A']);
});

test('review keeps contest order and omits solved or duplicate IDs',()=>{
  const probs=['4A','1A','4A','6A'].map((id,i)=>({...problem(id),id:String(i)}));
  expect(missedProblems(probs,['1'])).toEqual(['4A','6A']);
  expect(catalogId({externalId:null,externalUrl:'https://codeforces.com/contest/2070/problem/B1'})).toBe('2070B1');
  expect(catalogId({externalId:null,externalUrl:'https://codeforces.com/problemset/problem/2070/B1'})).toBe('2070B1');
});

test('set and plan bounds are enforced before provider calls',()=>{
  expect(selectionSchema.safeParse(['5B','5B']).success).toBe(false);
  expect(selectionSchema.safeParse(['1B','bad']).success).toBe(false);
  expect(planSchema.safeParse({...settings,target:1855}).success).toBe(false);
  expect(planSchema.safeParse({...settings,size:200}).success).toBe(false);
});
