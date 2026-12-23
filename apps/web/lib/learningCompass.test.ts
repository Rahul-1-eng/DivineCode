import {binarySearchStep,canonicalTopic,chooseRecommendation,SEARCH_ARRAY,studySession,topicProgress} from './learningCompass';
import type {Notebook} from './training';
const today='2026-12-23';
function book(entries:Notebook['entries']={}):Notebook{return {choices:{target:1200,topic:'',size:3,round:0},entries};}
function entry(id:string,tags:string[],done?:string,due?:string){return {problem:{id,title:id,tags,rating:1200,solvedCount:10,url:'https://codeforces.com'},done,due};}
test('goal changes sequence without excluding topics or guessing skill',()=>{
 const b=book(),a=topicProgress(b,'foundation',today),i=topicProgress(b,'interview',today);
 expect(a[1].topic.id).toBe('math');expect(i[1].topic.id).toBe('strings');expect(a).toHaveLength(10);
 expect(chooseRecommendation(b,a,today)).toMatchObject({kind:'learn',source:'Selected learning path and your notebook'});
 expect(a.every(p=>!p.judged&&!p.contest&&p.completed===0)).toBe(true);
});
test('distinct local checkmarks and reviews; aliases never double count or invent judged mastery',()=>{
 const b=book({a:entry('1A',['dp','dynamic programming'],today),b:entry('2A',['dp'],today),duplicate:entry('1A',['dp'],today),c:entry('3A',['dp'],undefined,today)});
 const p=topicProgress(b,'foundation',today,[{topic:'DP',tried:3,solved:1},{topic:'Dynamic Programming',tried:4,solved:2},{topic:'DP',tried:3,solved:4}]);
 const dp=p.find(p=>p.topic.id==='dp')!;
 expect(dp.completed).toBe(2);expect(dp.due).toBe(1);expect(dp.judged).toEqual({topic:'Dynamic Programming',tried:4,solved:2});
 expect(chooseRecommendation(b,p,today).kind).toBe('review');
});
test('recommendation prioritizes verified weak topic but ignores insufficient or malformed evidence',()=>{
 const b=book(),p=topicProgress(b,'foundation',today,[{topic:'Graph',tried:5,solved:1},{topic:'Math',tried:1,solved:0},{topic:'dp',tried:3,solved:9}], [{topic:'strings',tried:3,solved:2}]);
 expect(chooseRecommendation(b,p,today)).toMatchObject({kind:'focus',topic:{topic:{id:'graphs'}},source:'Recent internal judged evidence'});
 const q=topicProgress(b,'foundation',today,[{topic:'graph',tried:1,solved:0}]);
 expect(chooseRecommendation(b,q,today).kind).toBe('learn');
});
test('completed self-marked local milestone advances, not a verified mastery claim',()=>{
 const b=book({a:entry('1A',['implementation'],today),b:entry('2A',['implementation'],today),c:entry('3A',['implementation'],today)});
 const p=topicProgress(b,'foundation',today);expect(p[0].completed).toBe(3);expect(p[0].judged).toBeUndefined();
 expect(chooseRecommendation(b,p,today).topic?.topic.id).toBe('math');
 expect(canonicalTopic('sliding-window')).toBe('two pointers');expect(canonicalTopic('unrelated')).toBeUndefined();
});
test('session times sum to choice and visual search finds edge/missing values without out-of-range indices',()=>{
 for(const m of [15,30,60] as const){const s=studySession(m);expect(s.warm+s.solve+s.review).toBe(m);}
 for(const t of [2,14,31,17]){let state=binarySearchStep(SEARCH_ARRAY,t);for(let i=0;i<10&&!state.done;i++){expect(state.mid).toBeGreaterThanOrEqual(state.left);expect(state.mid).toBeLessThanOrEqual(state.right);state=binarySearchStep(SEARCH_ARRAY,t,state);}expect(state.done).toBe(true);expect(state.found).toBe(SEARCH_ARRAY.includes(t));}
});
