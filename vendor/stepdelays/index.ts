/** Retry delays: ladder() and jitter(). */

export const version = "0.2.0";

/** Delay after the given attempt: `baseMs` doubled for each earlier attempt, never above `maxMs`. */
export function ladder(attempt: number, baseMs: number, maxMs: number): number {
  if (attempt < 1 || baseMs < 1 || maxMs < baseMs) throw new RangeError("attempt and baseMs start at 1");
  return Math.min(maxMs, baseMs * 2 ** (attempt - 1));
}

/** `ms` spread by up to `ratio` either way, so clients that failed together do not retry together. */
export function jitter(ms: number, ratio: number, random: () => number = Math.random): number {
  if (ratio < 0 || ratio > 1) throw new RangeError("ratio is between 0 and 1");
  return Math.round(ms * (1 + ratio * (2 * random() - 1)));
}
