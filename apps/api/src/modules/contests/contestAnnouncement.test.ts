import {
  parseContestAnnouncementInput,
  parseContestClarificationAnswer,
  parseContestClarificationQuestion
} from './contestAnnouncement';

describe('parseContestAnnouncementInput', () => {
  it('trims and accepts bounded announcement fields', () => {
    expect(parseContestAnnouncementInput({ title: '  Schedule  ', message: '  Starts at 10:00 UTC.  ' })).toEqual({
      success: true,
      data: { title: 'Schedule', message: 'Starts at 10:00 UTC.' }
    });
  });

  it('rejects empty, oversized, and unexpected input fields', () => {
    expect(parseContestAnnouncementInput({ title: ' ', message: 'Hello' }).success).toBe(false);
    expect(parseContestAnnouncementInput({ title: 'x'.repeat(121), message: 'Hello' }).success).toBe(false);
    expect(parseContestAnnouncementInput({ title: 'Title', message: 'x'.repeat(2001) }).success).toBe(false);
    expect(parseContestAnnouncementInput({ title: 'Title', message: 'Hello', authorId: 'spoofed' }).success).toBe(false);
  });

  it('validates bounded clarification questions and answers', () => {
    expect(parseContestClarificationQuestion({ question: '  Is the input 1-indexed?  ' })).toEqual({
      success: true,
      data: { question: 'Is the input 1-indexed?' }
    });
    expect(parseContestClarificationAnswer({ answer: '  Yes, it is 1-indexed.  ' })).toEqual({
      success: true,
      data: { answer: 'Yes, it is 1-indexed.' }
    });
    expect(parseContestClarificationQuestion({ question: ' ' }).success).toBe(false);
    expect(parseContestClarificationAnswer({ answer: 'x'.repeat(2001) }).success).toBe(false);
    expect(parseContestClarificationAnswer({ answer: 'Yes', approved: true }).success).toBe(false);
  });
});
