import { calculateInterviewRoundScorecard } from './interviewScorecard';

describe('calculateInterviewRoundScorecard', () => {
  it('averages interviewer rubric scores and counts explicit hints', () => {
    expect(calculateInterviewRoundScorecard([
      { role: 'CANDIDATE', correctnessScore: 100, hintProvided: true },
      { role: 'INTERVIEWER', correctnessScore: 80, complexityScore: 60, communicationScore: 90, hintProvided: true },
      { role: 'INTERVIEWER', correctnessScore: 100, complexityScore: 80, communicationScore: 70, hintProvided: false }
    ])).toEqual({ correctness: 90, complexity: 70, communication: 80, hintsUsed: 1 });
  });

  it('returns null scores and zero hints when no interviewer rubric exists', () => {
    expect(calculateInterviewRoundScorecard([{ role: 'CANDIDATE' }])).toEqual({
      correctness: null,
      complexity: null,
      communication: null,
      hintsUsed: 0
    });
  });
});
