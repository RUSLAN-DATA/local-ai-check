export function auditExitCode(
  score: number,
  maxScore: number,
  minScore: number | null,
): number {
  if (minScore !== null) {
    return score < minScore ? 2 : 0;
  }
  return score === maxScore ? 0 : 2;
}

export function parseMinScore(value: string | undefined): number | null {
  if (value === undefined) {
    return null;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 100) {
    throw new Error("--min-score must be an integer from 0 to 100.");
  }
  return parsed;
}
