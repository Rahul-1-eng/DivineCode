import { isCompetitor, rankEntries, isSubmissionAfterFreeze } from './standingRules';

describe('isSubmissionAfterFreeze', () => {
  it('does not freeze submissions when the contest has no freeze time', () => {
    expect(isSubmissionAfterFreeze(null, 200)).toBe(false);
  });

  it('includes submissions at the freeze instant and freezes later submissions', () => {
    expect(isSubmissionAfterFreeze(200, 200)).toBe(false);
    expect(isSubmissionAfterFreeze(200, 201)).toBe(true);
  });

  it('includes all submissions after the contest is finalized and the board is unfrozen', () => {
    expect(isSubmissionAfterFreeze(200, 201, false)).toBe(false);
  });
});

describe('contest standings', () => {
  it('ranks equal teams once each and gives the next solo entry third place', () => {
    const teams = new Map([['a','red'],['b','blue'],['c','red'],['d',null]]);
    const rows = ['d','c','b','a'].map(participantId=>({
      participantId, score:100, penalty:participantId==='d'?2:1, rank:0
    }));
    rankEntries(rows,teams);
    expect(rows.map(r=>[r.participantId,r.rank])).toEqual([['a',1],['b',1],['c',1],['d',3]]);
  });

  it('excludes observers, pending members and non-competing organizers', () => {
    const entry = {isOfficial:true,role:'OWNER',teamId:null};
    expect(isCompetitor(entry)).toBe(false);
    expect(isCompetitor({...entry,teamId:'red'})).toBe(true);
    expect(isCompetitor({...entry,role:'OBSERVER'})).toBe(false);
    expect(isCompetitor({...entry,role:'PARTICIPANT',isOfficial:false})).toBe(false);
  });
});
