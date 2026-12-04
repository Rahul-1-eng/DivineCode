export function resolveScoreboardFreezeTime(
  scheduledFreezeTime: Date | null,
  override: boolean | null | undefined,
  manuallyFrozenAt: Date | null | undefined,
  contestEnded: boolean
): Date | null {
  if (contestEnded || override === false) return null;
  if (override === true) {
    if (!manuallyFrozenAt) throw new Error('Manual scoreboard freeze is missing its timestamp.');
    return manuallyFrozenAt;
  }
  return scheduledFreezeTime;
}
