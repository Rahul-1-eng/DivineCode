import {dailyPracticePicks} from './dailyPracticePicks';

const day='Sat Dec 26 2026';
const p=(id:string,difficulty?:string)=>({id,difficulty});
test('selects each actual difficulty once and is stable across catalog ordering',()=>{
 const rows=[p('a','Hard'),p('b','Easy'),p('c','Medium'),p('d','Easy')];
 const result=dailyPracticePicks(rows,day);
 expect(result.map(r=>r.problem.difficulty)).toEqual(['Easy','Medium','Hard']);
 expect(dailyPracticePicks([...rows].reverse(),day)).toEqual(result);
});
test('fills gaps without relabeling hard or unknown problems',()=>{
 const result=dailyPracticePicks([p('a','Hard'),p('b','Hard'),p('c')],day);
 expect(result.map(r=>r.title)).toEqual(['Arena','More practice','More practice']);
 expect(new Set(result.map(r=>r.problem.id)).size).toBe(3);
});
test('small catalogs and duplicate records show only real distinct picks',()=>{
 expect(dailyPracticePicks([p('a','Easy'),p('a','Easy')],day)).toEqual([{problem:p('a','Easy'),title:'Warm-up'}]);
 expect(dailyPracticePicks([],day)).toEqual([]);
});
test('hidden difficulty does not qualify for a named band',()=>{
 const hidden={id:'a',difficulty:'Easy',difficultyEvidence:{state:'hidden'}};
 expect(dailyPracticePicks([hidden],day)).toEqual([{problem:hidden,title:'More practice'}]);
});
