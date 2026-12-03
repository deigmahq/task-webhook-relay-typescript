import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { AttemptLog } from "../src/attempts.ts";
import { Dispatcher } from "../src/dispatcher.ts";
import { EndpointLimiter } from "../src/limits/endpoint-limiter.ts";
import { answers, delivery, endpoint, lost, ok, ScriptedTransport } from "./support.ts";

beforeEach(() => {
  vi.useFakeTimers({ now: 0 });
});

afterEach(() => {
  vi.useRealTimers();
});

const alpha = endpoint("ep_alpha");
const beta = endpoint("ep_beta");

function dispatcherFor(transport: ScriptedTransport, limit: number, extra: { timeoutMs?: number; scheduleMs?: number[] } = {}) {
  const log = new AttemptLog();
  const limiter = new EndpointLimiter(log, { limit, windowMs: 1_000 });
  return new Dispatcher({ transport, log, limiter, ...extra });
}

async function run(work: () => Promise<unknown>): Promise<void> {
  const done = work();
  await vi.runAllTimersAsync();
  await done;
}

test("requests to an endpoint wait once its budget for the window is spent", async () => {
  const transport = new ScriptedTransport();
  const dispatcher = dispatcherFor(transport, 3);

  await run(async () => {
    for (const id of ["evt_4001", "evt_4002", "evt_4003", "evt_4004", "evt_4005"]) {
      await dispatcher.deliver(delivery(id, alpha));
    }
  });

  expect(transport.requests.map((r) => r.at)).toEqual([0, 0, 0, 1_000, 1_000]);
});

test("every endpoint has a budget of its own", async () => {
  const transport = new ScriptedTransport();
  const dispatcher = dispatcherFor(transport, 1);

  await run(async () => {
    await dispatcher.deliver(delivery("evt_4006", alpha));
    await dispatcher.deliver(delivery("evt_4007", beta));
    await dispatcher.deliver(delivery("evt_4008", alpha));
  });

  expect(transport.requests.map((r) => [r.endpointId, r.at])).toEqual([
    ["ep_alpha", 0],
    ["ep_beta", 0],
    ["ep_alpha", 1_000],
  ]);
});

test("a retry spends the same budget as a first attempt", async () => {
  const transport = new ScriptedTransport({ ep_alpha: [answers(503), answers(503), ok()] });
  const dispatcher = dispatcherFor(transport, 3, { scheduleMs: [10, 10] });

  await run(async () => {
    await dispatcher.deliver(delivery("evt_4009", alpha));
    await dispatcher.deliver(delivery("evt_4010", alpha));
  });

  // Three attempts at 0, 10 and 20 used up the budget of 3; the next request waits for the first to age out.
  expect(transport.requests.map((r) => r.at)).toEqual([0, 10, 20, 1_000]);
});

test("a request that timed out still counts as an attempt", async () => {
  const transport = new ScriptedTransport({ ep_alpha: [lost(), ok()] });
  const dispatcher = dispatcherFor(transport, 2, { timeoutMs: 100, scheduleMs: [10] });

  await run(async () => {
    await dispatcher.deliver(delivery("evt_4011", alpha));
    await dispatcher.deliver(delivery("evt_4012", alpha));
  });

  expect(transport.requests.map((r) => r.at)).toEqual([0, 110, 1_000]);
});
