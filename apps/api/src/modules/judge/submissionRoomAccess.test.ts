import { canJoinSubmissionRoom } from './submissionRoomAccess';

describe('canJoinSubmissionRoom', () => {
  const owner = { userId: 'user-1', email: 'Coder@Example.com' };

  it('allows the submission owner by user ID', () => {
    expect(canJoinSubmissionRoom({ id: 'user-1' }, owner)).toBe(true);
  });

  it('allows the submission owner by normalized email', () => {
    expect(canJoinSubmissionRoom({ email: ' coder@example.COM ' }, owner)).toBe(true);
  });

  it('rejects missing or unrelated identities', () => {
    expect(canJoinSubmissionRoom({}, owner)).toBe(false);
    expect(canJoinSubmissionRoom({ id: 'user-2', email: 'other@example.com' }, owner)).toBe(false);
  });
});
