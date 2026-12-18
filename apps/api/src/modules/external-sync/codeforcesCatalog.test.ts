import { restoreCatalog, catalogQuery, filterCatalog, normalizeCatalog, catalogContestInput, getCodeforcesCatalog } from './codeforcesCatalog';
import axios from 'axios';

jest.mock('axios');
const provider = {
  problems: [
    {contestId: 2000,index:'A',name:'Array sorting',type:'PROGRAMMING',rating:800,tags:['sortings','implementation']},
    {contestId: 2001,index:'B',name:'Graph path',type:'PROGRAMMING',rating:1500,tags:['graphs','dp']},
    {contestId: 2002,index:'C',name:'Graph tree',type:'PROGRAMMING',rating:1800,tags:['graphs','trees']},
    {contestId: 2003,index:'D',name:'Unrated',type:'PROGRAMMING',tags:['math']},
    {contestId: 2004,index:'E',name:'Not programming',type:'QUESTION',rating:900,tags:[]},
    {contestId: 2005,index:'../unsafe',name:'Invalid',type:'PROGRAMMING',rating:900,tags:[]}
  ],
  problemStatistics:[{contestId:2000,index:'A',solvedCount:15000},{contestId:2001,index:'B',solvedCount:9000},{contestId:2002,index:'C',solvedCount:3000}]
};
const rows=normalizeCatalog(provider);
describe('Codeforces catalog',()=>{
  test('normalizes valid rated questions and canonical links only',()=>{
    expect(rows.map(p=>p.id)).toEqual(['2000A','2001B','2002C']);
    expect(rows[0]).toMatchObject({url:'https://codeforces.com/problemset/problem/2000/A',solvedCount:15000});
  });
  test('filters by rating, topic and name and orders recent contest first',()=>{
    const response=filterCatalog(rows,catalogQuery.parse({topic:'graphs',min:1300,max:1900,q:'graph',limit:1}));
    expect(response.total).toBe(2); expect(response.problems[0].id).toBe('2002C'); expect(response.nextOffset).toBe(1);
  });
  test('supports popular and difficulty ordering',()=>{
    expect(filterCatalog(rows,catalogQuery.parse({sort:'popular'})).problems[0].id).toBe('2000A');
    expect(filterCatalog(rows,catalogQuery.parse({sort:'difficulty',offset:1})).problems[0].id).toBe('2001B');
  });
  test('validates bounds and refuses fabricated empty provider data',()=>{
    expect(catalogQuery.safeParse({min:1800,max:1000}).success).toBe(false);
    expect(catalogQuery.safeParse({limit:999}).success).toBe(false);
    expect(()=>normalizeCatalog({problems:[],problemStatistics:[]})).toThrow();
  });
  test('preserves the official URL for external judging',()=>{
    expect(catalogContestInput(rows[1])).toMatchObject({platform:'CODEFORCES',externalId:'2001B',url:rows[1].url});
  });
  test('coalesces concurrent provider requests and reuses the cache',async()=>{
    (axios.get as jest.Mock).mockResolvedValue({data:{status:'OK',result:provider}});
    const [a,b]=await Promise.all([getCodeforcesCatalog(),getCodeforcesCatalog()]);
    expect(a).toBe(b);expect(await getCodeforcesCatalog()).toBe(a);expect(axios.get).toHaveBeenCalledTimes(1);
  });
});

test('only recent, validated catalog snapshots can supply practice links',()=>{
  const now=Date.now();
  const problems=normalizeCatalog(provider);
  const saved={fetchedAt:now,problems:[{...problems[0],url:'https://example.invalid/'}]};
  expect(restoreCatalog(JSON.stringify(saved),now)?.problems[0].url).toBe(problems[0].url);
  expect(restoreCatalog(JSON.stringify(saved),now+86400000)).toBeUndefined();
  saved.problems[0].rating=-1;
  expect(restoreCatalog(JSON.stringify(saved),now)).toBeUndefined();
});
