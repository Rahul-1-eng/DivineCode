type ScoredTurn = {
  role: string;
  correctnessScore?: number | null;
  complexityScore?: number | null;
  communicationScore?: number | null;
  hintProvided?: boolean;
};

function average(values: number[]) {
  return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;
}

export function calculateInterviewRoundScorecard(turns: ScoredTurn[]) {
  const interviewerTurns = turns.filter((turn) => turn.role === 'INTERVIEWER');
  const scored = <K extends 'correctnessScore' | 'complexityScore' | 'communicationScore'>(key: K) =>
    interviewerTurns.flatMap((turn) => typeof turn[key] === 'number' ? [turn[key] as number] : []);

  return {
    correctness: average(scored('correctnessScore')),
    complexity: average(scored('complexityScore')),
    communication: average(scored('communicationScore')),
    hintsUsed: interviewerTurns.filter((turn) => turn.hintProvided === true).length
  };
}
