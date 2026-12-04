import { getLiveContestSummaries } from './homeContests';

describe('getLiveContestSummaries', () => {
  const now = Date.parse('2026-12-04T10:00:00.000Z');

  it('returns only published contests active at the supplied time', () => {
    const contests = [
      { id: 'active', title: 'Active', status: 'RUNNING', startTime: '2026-12-04T09:00:00.000Z', durationMinutes: 120 },
      { id: 'frozen', title: 'Frozen', status: 'FROZEN', startTime: '2026-12-04T09:30:00.000Z', endTime: '2026-12-04T10:30:00.000Z' },
      { id: 'upcoming', title: 'Upcoming', status: 'SCHEDULED', startTime: '2026-12-04T11:00:00.000Z', durationMinutes: 60 },
      { id: 'draft', title: 'Draft', status: 'DRAFT', startTime: '2026-12-04T09:00:00.000Z', durationMinutes: 60 },
      { id: 'ended', title: 'Ended', status: 'ENDED', startTime: '2026-12-04T08:00:00.000Z', durationMinutes: 60 }
    ];

    expect(getLiveContestSummaries(contests, now).map(({ id }) => id)).toEqual(['active', 'frozen']);
  });

  it('ignores malformed data and limits the strip to three contests', () => {
    const active = Array.from({ length: 5 }, (_, index) => ({
      id: `contest-${index}`,
      title: `Contest ${index}`,
      status: 'RUNNING',
      startTime: '2026-12-04T09:00:00.000Z',
      durationMinutes: 120
    }));

    expect(getLiveContestSummaries([null, {}, ...active], now)).toHaveLength(3);
    expect(getLiveContestSummaries({ contests: active }, now)).toEqual([]);
  });
});
