import {
  recruiterTurnInputSchema,
  recruiterTurnRequestIdSchema,
  recruiterScorecardTurnEvaluationSchema,
  recruiterTurnEvaluationSchema,
  sessionReportSchema
} from './interviewSchemas';

describe('recruiterTurnInputSchema', () => {
  it('accepts bounded transcript, editor, and execution context', () => {
    expect(recruiterTurnInputSchema.safeParse({
      userResponse: 'Explain the invariant.',
      codeSnapshot: 'const answer = 42;',
      executionResult: 'Accepted'
    }).success).toBe(true);
  });

  it('rejects oversized or missing turn inputs before provider calls', () => {
    expect(recruiterTurnInputSchema.safeParse({ userResponse: '' }).success).toBe(false);
    expect(recruiterTurnInputSchema.safeParse({ userResponse: 'x'.repeat(4001) }).success).toBe(false);
    expect(recruiterTurnInputSchema.safeParse({ userResponse: 'ok', codeSnapshot: 'x'.repeat(4001) }).success).toBe(false);
    expect(recruiterTurnInputSchema.safeParse({ userResponse: 'ok', executionResult: 'x'.repeat(1201) }).success).toBe(false);
    expect(recruiterTurnRequestIdSchema.safeParse('51c6df5c-6516-4b80-8c76-420122af8fbf').success).toBe(true);
    expect(recruiterTurnRequestIdSchema.safeParse('not-a-uuid').success).toBe(false);
  });
});

describe('recruiterTurnEvaluationSchema', () => {
  it('normalizes scores and clears round verdicts before a round concludes', () => {
    const result = recruiterTurnEvaluationSchema.parse({
      speech: 'That approach is clear. How would you handle duplicates?',
      technicalScore: '108.4',
      fluencyScore: 61.6,
      concludeRound: false,
      roundPassed: true
    });

    expect(result).toEqual({
      speech: 'That approach is clear. How would you handle duplicates?',
      technicalScore: 100,
      fluencyScore: 62,
      concludeRound: false,
      roundPassed: null
    });
  });

  it('rejects malformed or missing score fields instead of creating a default score', () => {
    expect(() => recruiterTurnEvaluationSchema.parse({
      speech: 'Please explain your approach in more detail.',
      concludeRound: false
    })).toThrow();
    expect(() => recruiterTurnEvaluationSchema.parse({
      speech: 'Please explain your approach in more detail.',
      technicalScore: Number.NaN,
      fluencyScore: 50,
      concludeRound: false
    })).toThrow();
  });
});

describe('recruiterScorecardTurnEvaluationSchema', () => {
  it('requires bounded rubric scores and an explicit hint signal', () => {
    const result = recruiterScorecardTurnEvaluationSchema.parse({
      speech: 'Your invariant is right. What is the time complexity?',
      technicalScore: 80,
      fluencyScore: 72,
      correctnessScore: 90,
      complexityScore: 70,
      communicationScore: 75,
      hintProvided: true,
      concludeRound: false
    });

    expect(result).toMatchObject({
      correctnessScore: 90,
      complexityScore: 70,
      communicationScore: 75,
      hintProvided: true,
      roundPassed: null
    });
    expect(() => recruiterScorecardTurnEvaluationSchema.parse({
      speech: 'Your invariant is right. What is the time complexity?',
      technicalScore: 80,
      fluencyScore: 72,
      correctnessScore: 90,
      complexityScore: 70,
      concludeRound: false
    })).toThrow();
  });
});

describe('sessionReportSchema', () => {
  it('validates, bounds, and normalizes a structured debrief', () => {
    const result = sessionReportSchema.parse({
      verdictSummary: 'You demonstrated sound fundamentals and clear communication.',
      hireRecommendation: 'HIRE',
      overallScore: '-4',
      strengths: ['  Explained trade-offs clearly  ', 'Used a concrete example'],
      weaknesses: [],
      roundAnalysis: [
        { round: '1', headline: 'Strong fundamentals', analysis: 'You explained the approach clearly.' },
        { round: 2, headline: 'Clear trade-offs', analysis: 'You compared two approaches with appropriate context.' },
        { round: 3, headline: 'Thoughtful reflection', analysis: 'You described a concrete lesson from a past project.' },
        { round: 3, headline: 'Extra output', analysis: 'This entry is safely trimmed from the displayed scorecard.' }
      ],
      actionPlan: ['Practice complexity analysis']
    });

    expect(result.overallScore).toBe(0);
    expect(result.strengths).toEqual(['Explained trade-offs clearly', 'Used a concrete example']);
    expect(result.roundAnalysis).toHaveLength(3);
    expect(result.roundAnalysis[0].round).toBe(1);
    expect(result.actionPlan).toEqual(['Practice complexity analysis']);
  });

  it('defaults optional narrative lists and rejects unsupported recommendations', () => {
    const base = {
      verdictSummary: 'You completed the loop with an uneven but useful performance.',
      hireRecommendation: 'HIRE',
      overallScore: 70
    };

    expect(sessionReportSchema.parse(base)).toMatchObject({
      strengths: [],
      weaknesses: [],
      roundAnalysis: [],
      actionPlan: []
    });
    expect(() => sessionReportSchema.parse({ ...base, hireRecommendation: 'MAYBE' })).toThrow();
  });
});
