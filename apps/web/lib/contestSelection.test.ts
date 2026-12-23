import {appendSelection,contestLink,orderedIds,roundProfile} from './contestSelection';
const p=(id:string,rating=1200)=>({id,title:id,rating,tags:[],solvedCount:0,url:'https://codeforces.com/problemset/problem/1/A'});
test('selection preserves order, deduplicates and limits a round to 26',()=>{
 const first=[p('1A'),p('2B')];const next=appendSelection(first,[p('2B'),p('3C'),p('invalid'),...Array.from({length:30},(_,i)=>p((i+4)+'A'))]);
 expect(next).toHaveLength(26);expect(next.slice(0,3).map(x=>x.id)).toEqual(['1A','2B','3C']);
 expect(orderedIds(['1A','2B','1A',null,'<script>'])).toEqual(['1A','2B']);
 expect(contestLink(['1A','2B'])).toBe('/contests/create?set=1A%2C2B');
 expect(contestLink(['bad'])).toBe('');
});
test('round profile distinguishes real rating from unspecified and computes only allocation',()=>{
 const profile=roundProfile([{rating:800,type:'URL'},{rating:1700,catalogId:'2B'},{rating:2200},{type:'MCQ'}],60);
 expect(profile.bands.map(b=>b.count)).toEqual([1,1,1,1]);expect(profile.external).toBe(2);expect(profile.minutesPerProblem).toBe(15);
 expect(roundProfile([],120).minutesPerProblem).toBeUndefined();
 expect(roundProfile([{rating:0},{rating:NaN},{rating:9999}],90).known).toBe(0);
});
test('practice bank selection uses only canonical public Codeforces IDs, never invents a difficulty',()=>{
 const {catalogCandidate}=require('./contestSelection');
 expect(catalogCandidate({originalUrl:'https://codeforces.com/contest/2000/problem/A',title:'Array'})).toMatchObject({id:'2000A',rating:0});
 expect(catalogCandidate({originalUrl:'https://codeforces.com.evil.test/problemset/problem/2000/A',title:'bad'})).toBeNull();
});
