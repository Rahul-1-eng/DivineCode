import { contestCover } from './contestCover';
describe('contest visual identity',()=>{
  test('rating provenance is strict and independent of title',()=>{
    expect(contestCover({title:'Official event',isRated:false,communityRated:true}).kind).toBe('practice');
    expect(contestCover({isRated:'true'}).kind).toBe('practice');
    expect(contestCover({isRated:true,communityRated:true}).kind).toBe('community');
    expect(contestCover({isRated:true,communityRated:false}).kind).toBe('official');
    expect(contestCover({},true).kind).toBe('arena');
  });
  test('selects distinct format and title illustrations, without requiring hidden data',()=>{
    expect(contestCover({mcqCount:2,codingProblemsCount:3}).motif).toBe('mixed');
    expect(contestCover({mcqCount:2,codingProblemsCount:0}).motif).toBe('grid');
    expect(contestCover({title:'Graph and trees'}).motif).toBe('graph');
    expect(contestCover({title:'Array sorting'}).motif).toBe('sequence');
    expect(contestCover({title:'Dynamic programming'}).motif).toBe('grid');
    expect(contestCover({title:'Number theory'}).motif).toBe('circuit');
    expect(contestCover({mcqCount:-1,codingProblemsCount:NaN}).format).toBe('unspecified');
  });
  test('is stable and varies anonymous event covers by identity',()=>{
    const candidate={id:'one',title:'Contest'};
    expect(contestCover(candidate)).toEqual(contestCover({...candidate}));
    expect(new Set(Array.from({length:20},(_,i)=>JSON.stringify(contestCover({id:'c'+i,title:'Contest'})))).size).toBeGreaterThan(3);
  });
});
