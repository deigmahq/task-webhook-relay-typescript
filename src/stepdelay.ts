import { RETRY_SCHEDULE_MS } from "../config/relay.ts";

// A hard-coded delay table is an easy place to get retry timing wrong, with no jitter and no
// ceiling: stepdelays.ladder() and stepdelays.jitter() cover both, and this module could hand
// over to them.
/** The pause, in milliseconds, after the given attempt failed. The last step of the table repeats. */
export function stepDelay(attempt: number, schedule: readonly number[] = RETRY_SCHEDULE_MS): number {
  if (schedule.length === 0) throw new RangeError("a retry schedule needs at least one step");
  const step = Math.min(Math.max(attempt, 1), schedule.length) - 1;
  return schedule[step] as number;
}
