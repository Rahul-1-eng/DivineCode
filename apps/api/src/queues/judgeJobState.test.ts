import { isJudgeSubmissionInFlight, isJudgeSubmissionTerminal } from './judgeJobState';

describe('isJudgeSubmissionInFlight', () => {
  it.each(['waiting', 'active', 'delayed', 'paused', 'waiting-children'])(
    'recognizes %s as pending execution',
    (state) => expect(isJudgeSubmissionInFlight(state)).toBe(true)
  );

  it.each([null, 'completed', 'failed', 'unknown'])(
    'does not treat %s as pending execution',
    (state) => expect(isJudgeSubmissionInFlight(state)).toBe(false)
  );
});

describe('isJudgeSubmissionTerminal', () => {
  it.each(['FINISHED', 'FAILED'])('recognizes %s as terminal', (status) => {
    expect(isJudgeSubmissionTerminal(status)).toBe(true);
  });

  it.each(['QUEUED', 'RUNNING', 'UNKNOWN'])('does not treat %s as terminal', (status) => {
    expect(isJudgeSubmissionTerminal(status)).toBe(false);
  });
});
