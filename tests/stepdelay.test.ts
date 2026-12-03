import { expect, test } from "vitest";

import { stepDelay } from "../src/stepdelay.ts";

test("each failed attempt waits for the next step of the schedule", () => {
  const schedule = [1_000, 5_000, 30_000];
  expect([1, 2, 3].map((attempt) => stepDelay(attempt, schedule))).toEqual([1_000, 5_000, 30_000]);
});

test("the last step repeats", () => {
  expect(stepDelay(9, [1_000, 5_000])).toBe(5_000);
});

test("a schedule needs at least one step", () => {
  expect(() => stepDelay(1, [])).toThrow(RangeError);
});
