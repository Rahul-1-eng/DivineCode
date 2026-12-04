export function isSubmissionAfterFreeze(
  freezeTime: number | null,
  submissionTime: number,
  freezeEnabled = true
): boolean {
  return freezeEnabled && freezeTime !== null && submissionTime > freezeTime;
}
