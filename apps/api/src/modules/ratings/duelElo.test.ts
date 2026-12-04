import { calculateDuelEloChanges } from './duelElo';

describe('calculateDuelEloChanges', () => {
  it('is zero-sum for a win/loss at equal ratings', () => {
    const result = calculateDuelEloChanges(1200, 1200, 1);
    expect(result.playerA.delta).toBe(16);
    expect(result.playerB.delta).toBe(-16);
    expect(result.playerA.delta + result.playerB.delta).toBe(0);
  });

  it('keeps equal-rated draws unchanged and rewards an upset more', () => {
    const draw = calculateDuelEloChanges(1200, 1200, 0.5);
    const upset = calculateDuelEloChanges(1000, 1600, 1);
    const expectedWin = calculateDuelEloChanges(1600, 1000, 1);

    expect(draw.playerA.delta).toBe(0);
    expect(draw.playerB.delta).toBe(0);
    expect(upset.playerA.delta).toBeGreaterThan(expectedWin.playerA.delta);
  });
});
