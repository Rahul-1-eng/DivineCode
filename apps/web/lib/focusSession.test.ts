import {advanceSession,bfsTrace,GRAPH,newSession,phaseSeconds,remainingSeconds,stairTrace,toggleTimer,validSession} from './focusSession';
test('timer pauses, resumes and never invents completion',()=>{
 let s=newSession(15);expect(s.remaining).toBe(180);
 s=toggleTimer(s,1000);expect(remainingSeconds(s,61000)).toBe(120);
 s=toggleTimer(s,61000);expect(s.endsAt).toBeNull();expect(remainingSeconds(s,999999)).toBe(120);
 s=toggleTimer(s,70000);expect(remainingSeconds(s,999999)).toBe(0);expect(s.phase).toBe(0);
 s=advanceSession(s);expect(s).toMatchObject({phase:1,remaining:540,endsAt:null});
 s=advanceSession(advanceSession(s));expect(s).toMatchObject({phase:3,remaining:0});expect(advanceSession(s)).toBe(s);
});
test('session variants and saved state validation',()=>{
 for(const m of [15,30,60] as const){expect([0,1,2].reduce((n,p)=>n+phaseSeconds(m,p),0)).toBe(m*60);expect(validSession(newSession(m))).toEqual(newSession(m));}
 for(const x of [null,{}, {...newSession(15),remaining:181},{...newSession(15),phase:4},{...newSession(15),endsAt:Infinity}])expect(validSession(x)).toBeUndefined();
});
test('breadth-first search visits each node only once and uses FIFO',()=>{
 const s=bfsTrace('A');expect(s[0]).toEqual({queue:['A'],visited:['A'],current:null,added:['A']});
 expect(s.slice(1).map(x=>x.current)).toEqual(['A','B','C','D','E','F']);expect(s.at(-1)?.queue).toEqual([]);
 for(const v of Object.keys(GRAPH)){const trace=bfsTrace(v);expect(new Set(trace.at(-1)?.visited).size).toBe(6);expect(trace).toHaveLength(7);}
 expect(bfsTrace('invalid')).toEqual([]);expect(bfsTrace('A',{A:[],B:[]})).toHaveLength(2);
});
test('stair DP uses correct base cases and recurrence',()=>{
 expect(stairTrace(0)).toEqual([1]);expect(stairTrace(6)).toEqual([1,1,2,3,5,8,13]);expect(stairTrace(20).at(-1)).toBe(10946);expect(stairTrace(-1)).toEqual([]);
});
