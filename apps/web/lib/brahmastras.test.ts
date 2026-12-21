import {drill, Drill, patterns, parseLog, recommended, recordDrill, validSeed} from './brahmastras';

// Small reference solvers, deliberately independent of the walkthrough algorithms.
function reference(d:Drill){
  const a=d.cells;
  if(d.id==='window'){
    const k=d.target!;
    return Math.max(...a.slice(k-1).map((_,i)=>a.slice(i,i+k).reduce((s,x)=>s+x,0)));
  }
  if(d.id==='search')return a.findIndex(x=>x>=d.target!)+1;
  if(d.id==='pairs'){
    let count=0;
    for(let i=0;i<a.length;i++)for(let j=0;j<i;j++)if(a[i]+a[j]===d.target)count++;
    return count;
  }
  if(d.id==='prefix')return a.slice(d.range![0],d.range![1]+1).reduce((s,x)=>s+x,0);
  if(d.id==='dp'){
    let best=0;
    for(let mask=0;mask<(1<<a.length);mask++){
      if(mask&(mask>>1))continue;
      best=Math.max(best,a.reduce((s,x,i)=>s+((mask>>i)&1?x:0),0));
    }
    return best;
  }
  const dist=a.map((_,i)=>a.map((_,j):number=>i===j?0:Infinity));
  for(const [u,v] of d.edges!)dist[u][v]=dist[v][u]=1;
  for(const k of a)for(const i of a)for(const j of a)dist[i][j]=Math.min(dist[i][j],dist[i][k]+dist[k][j]);
  return dist[0][6];
}

test.each(patterns.map(p=>p.id))('%s generates correct answers and valid trace cells',id=>{
  const answers=new Set<number>();
  for(let i=1;i<=500;i++){
    const d=drill(id,i*8123169);
    expect(d.answer).toBe(reference(d));
    expect(d.frames.length).toBeGreaterThan(0);
    expect(d.frames.every(f=>f.active.every(x=>Number.isInteger(x)&&x>=0&&x<d.cells.length))).toBe(true);
    answers.add(d.answer);
  }
  expect(answers.size).toBeGreaterThan(1);
  expect(drill(id,38)).toEqual(drill(id,38));
});
test('a new solve keeps a missed example until it is retried',()=>{
  const date=new Date(2026,11,31,23,55);
  const d=drill('dp',981);
  let log=recordDrill({},d,false,date);
  log=recordDrill(log,drill('dp',1000),true,date);
  expect(log.dp?.missed).toBe(981);
  expect(recommended(log,'2026-12-31','graphs')[0].id).toBe('dp');
  log=recordDrill(log,d,true,date);
  expect(log.dp?.missed).toBeUndefined();
  expect(log.dp?.due).toBe('2027-01-03');
  expect(recommended(log,'2027-01-02','graphs')[0].id).toBe('graph');
  expect(recommended(log,'2027-01-03','graphs')[0].id).toBe('dp');
  expect(parseLog(JSON.stringify(log))).toEqual(log);
});
test('review schedule caps at 14 days and a miss makes the topic due today',()=>{
  let log={};
  for(let i=0;i<5;i++){
    const day=[2,4,8,15,15][i];
    log=recordDrill(log,drill('search',i+1),true,new Date(2026,0,1));
    expect(parseLog(JSON.stringify(log)).search?.due).toBe('2026-01-'+String(day).padStart(2,'0'));
  }
  expect(recordDrill(log,drill('search',9),false,new Date(2026,0,1)).search?.due).toBe('2026-01-01');
});
test('malformed progress and invalid shared seeds are discarded',()=>{
  expect(parseLog('not json')).toEqual({});
  expect(parseLog('{"search":{"last":7,"tried":1,"solved":8,"streak":1,"due":"2026-12-20"}}')).toEqual({});
  for(const seed of [null,undefined,'4',0,-15,0.01,Infinity,NaN,4294967296])expect(validSeed(seed)).toBe(false);
});
