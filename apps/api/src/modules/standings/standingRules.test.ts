import { isSubmissionAfterFreeze } from './standingRules';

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
