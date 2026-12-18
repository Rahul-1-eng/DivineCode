import {contestElo,placementCurve} from './contestElo';
const me={id:'me',teamId:null,rating:1200,rank:1};
const you={...me,id:'you',rank:2};
describe('contest Elo',()=>{
  test('equal players split a decisive game by sixteen',()=>{
    expect(contestElo(me,[me,you]).after).toBe(1216);
    expect(contestElo(you,[me,you]).after).toBe(1184);
    expect(placementCurve(me,[me,you])).toEqual([16,-16]);
  });
  test('a tie gives half credit and a solo entry stays level',()=>{
    expect(contestElo(me,[me,{...you,rank:1}]).delta).toBe(0);
    expect(contestElo(me,[me]).delta).toBe(0);
  });
  test('each opposing team occupies one finish position, teammates are excluded',()=>{
    const player={...me,teamId:'a'};
    const field=[player,{...player,id:'mate'}, {...you,teamId:'b'},{...you,id:'opponent',teamId:'b'}];
    expect(contestElo(player,field)).toMatchObject({opponents:2,delta:16});
    expect(placementCurve(player,field)).toEqual([16,-16]);
  });
  test('preserves the floor and rewards upsets',()=>{
    expect(contestElo({...me,rating:100,rank:3},[{...you,rating:100}]).after).toBe(100);
    expect(contestElo(me,[{...you,rating:1600}]).delta).toBeGreaterThan(16);
  });
});
