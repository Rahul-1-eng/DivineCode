const IN_FLIGHT_STATES = new Set(['waiting', 'active', 'delayed', 'paused', 'waiting-children']);

export function isJudgeSubmissionInFlight(state: string | null): boolean {
  return state !== null && IN_FLIGHT_STATES.has(state);
}

export function isJudgeSubmissionTerminal(status: string): boolean {
  return status === 'FINISHED' || status === 'FAILED';
}
