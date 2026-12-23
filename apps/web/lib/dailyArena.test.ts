import { arenaKey,dailyPuzzle,isDay,isLevel,parseAnswer,readHistory,recordResult,selectedDay,shiftDay,streak,LEVELS } from './dailyArena';
describe('Daily Arena',()=>{
  const today='2026-12-23';
  it('validates UTC dates and shares only past 31 days',()=>{
    expect(isDay('2026-02-30')).toBe(false);expect(isDay('2028-02-29')).toBe(true);
    expect(selectedDay('2099-01-01',today)).toBe(today);expect(selectedDay('2026-12-22',today)).toBe('2026-12-22');
    expect(isLevel('builder')).toBe(true);expect(isLevel(['builder'])).toBe(false);
  });
  it('generates deterministic rotating puzzles in all three levels',()=>{
    for(const level of LEVELS){const kinds=new Set<string>();for(let n=0;n<90;n++){
      const day=shiftDay(today,-n),p=dailyPuzzle(day,level);
      expect(p).toEqual(dailyPuzzle(day,level));expect(Number.isInteger(p.answer)).toBe(true);expect(p.data.length).toBeGreaterThan(0);kinds.add(p.kind);
    }expect(kinds.size).toBe(3);}
  });
  it('parses exact integers only',()=>{expect(parseAnswer(' -5 ')).toBe(-5);expect(parseAnswer('1e3')).toBeNull();expect(parseAnswer('7.0')).toBeNull();expect(parseAnswer('')).toBeNull();});
  it('separates guests and member IDs, never falls back to email',()=>{expect(arenaKey(undefined,false)).toBe('dc:arena:v1:guest');expect(arenaKey('a',true)).not.toBe(arenaKey('b',true));expect(arenaKey(undefined,true)).toBeNull();});
  it('does not backfill streaks or reward revealed solutions',()=>{
    const yesterday=shiftDay(today,-1);let h=recordResult({},yesterday,'starter','solved',today);expect(h).toEqual({});
    h=recordResult(h,today,'starter','revealed',today);expect(recordResult(h,today,'starter','solved',today)).toEqual(h);expect(streak(h,today)).toBe(0);
    h=recordResult(h,today,'builder','solved',today);expect(streak(h,today)).toBe(1);
    const plus=recordResult(h,shiftDay(today,1),'starter','solved',shiftDay(today,1));expect(streak(plus,shiftDay(today,1))).toBe(2);
  });
  it('discards corrupt, future and stale stored progress',()=>{expect(readHistory({'invalid':{},[today]:{starter:'solved',builder:'bogus'},'2099-01-01':{starter:'solved'}},today)).toEqual({[today]:{starter:'solved'}});});
});

it('matches independent exhaustive oracles for generated puzzles',()=>{
  for(const level of LEVELS)for(let n=0;n<60;n++){
    const p=dailyPuzzle(shiftDay('2026-12-23',-n),level);
    const a=p.kind==='shortest-path'?[]:JSON.parse(p.data[0].split(': ')[1]) as number[];
    let expected=0;
    if(p.kind==='positive-sum')expected=a.reduce((s,x)=>x>0?s+x:s,0);
    else if(p.kind==='frequency')expected=a.filter(x=>x===Number(p.data[1].split(': ')[1])).length;
    else if(p.kind==='prefix-max')expected=Math.max(...a.map((_,i)=>a.slice(0,i+1).reduce((s,x)=>s+x,0)));
    else if(p.kind==='inversions')expected=a.flatMap((x,i)=>a.slice(i+1).filter(y=>x>y)).length;
    else if(p.kind==='distinct-window'){
      for(let i=0;i<a.length;i++)for(let j=i+1;j<=a.length;j++){const b=a.slice(i,j);if(new Set(b).size===b.length)expected=Math.max(expected,b.length);}
    }else if(p.kind==='min-window'){
      const k=Number(p.data[1].split(': ')[1]);expected=Math.min(...a.slice(k-1).map((_,i)=>a.slice(i,i+k).reduce((s,x)=>s+x,0)));
    }else if(p.kind==='lis'){
      for(let mask=1;mask<1<<a.length;mask++){
        const b=a.filter((_,i)=>mask&(1<<i));if(b.every((x,i)=>i===0||b[i-1]<x))expected=Math.max(expected,b.length);
      }
    }else if(p.kind==='subarray-count'){
      const target=Number(p.data[1].split(': ')[1]);
      for(let i=0;i<a.length;i++)for(let j=i+1;j<=a.length;j++)if(a.slice(i,j).reduce((s,x)=>s+x,0)===target)expected++;
    }else{
      const edges=p.data.map(s=>{const [nodes,weight]=s.split(': ');const [x,y]=nodes.split(' ↔ ');return [x,y,Number(weight)] as const;});
      const distances:number[][]=Array.from({length:5},(_,i)=>Array.from({length:5},(_,j)=>i===j?0:Infinity));
      for(const [x,y,w] of edges){const i=x.charCodeAt(0)-65,j=y.charCodeAt(0)-65;distances[i][j]=distances[j][i]=w;}
      for(let k=0;k<5;k++)for(let i=0;i<5;i++)for(let j=0;j<5;j++)distances[i][j]=Math.min(distances[i][j],distances[i][k]+distances[k][j]);
      expected=distances[0][4];
    }
    expect(p.answer).toBe(expected);
  }
});
