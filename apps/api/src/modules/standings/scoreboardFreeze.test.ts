import { resolveScoreboardFreezeTime } from './scoreboardFreeze';

describe('scoreboard freeze overrides', () => {
  const scheduled = new Date('2026-12-04T20:00:00Z');
  const manual = new Date('2026-12-04T20:30:00Z');

  it('keeps scheduled freeze behavior when no manual override exists', () => {
    expect(resolveScoreboardFreezeTime(scheduled, null, null, false)).toBe(scheduled);
  });

  it('uses the persisted timestamp when the owner freezes the scoreboard', () => {
    expect(resolveScoreboardFreezeTime(scheduled, true, manual, false)).toBe(manual);
  });

  it('removes all freeze cutoffs after an explicit unfreeze', () => {
    expect(resolveScoreboardFreezeTime(scheduled, false, null, false)).toBeNull();
  });

  it('reveals standings once the contest is finalized regardless of override', () => {
    expect(resolveScoreboardFreezeTime(scheduled, true, manual, true)).toBeNull();
  });

  it('rejects inconsistent persisted manual-freeze state', () => {
    expect(() => resolveScoreboardFreezeTime(scheduled, true, null, false))
      .toThrow('Manual scoreboard freeze is missing its timestamp.');
  });
});
