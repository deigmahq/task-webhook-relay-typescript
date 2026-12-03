import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { DELIVERY_TIMEOUT_MS, RETRY_SCHEDULE_MS } from "../config/relay.ts";
import { Dispatcher } from "../src/dispatcher.ts";
import { answers, delivery, endpoint, fails, lost, ScriptedTransport, slow, ok } from "./support.ts";

beforeEach(() => {
  vi.useFakeTimers({ now: 0 });
});

afterEach(() => {
  vi.useRealTimers();
});

/** Runs a promise to the end on the test clock. */
async function finish<T>(promise: Promise<T>): Promise<T> {
  await vi.runAllTimersAsync();
  return promise;
}

const orders = endpoint("ep_orders");

test("a delivery that is answered at once takes one attempt", async () => {
  const transport = new ScriptedTransport();
  const dispatcher = new Dispatcher({ transport });

  const result = await finish(dispatcher.deliver(delivery("evt_1001", orders)));

  expect(result).toEqual({ status: "delivered", deliveryId: "evt_1001:ep_orders", attempts: 1 });
  expect(transport.requests).toHaveLength(1);
  expect(transport.processed.map((p) => p.eventId)).toEqual(["evt_1001"]);
});

test("an answer inside the timeout is not retried", async () => {
  const transport = new ScriptedTransport({ ep_orders: [slow(DELIVERY_TIMEOUT_MS - 1)] });
  const dispatcher = new Dispatcher({ transport });

  const result = await finish(dispatcher.deliver(delivery("evt_1002", orders)));

  expect(result.status).toBe("delivered");
  expect(result.attempts).toBe(1);
  expect(transport.requests).toHaveLength(1);
});

test("a request that gets no answer is retried after the timeout and the pause", async () => {
  const transport = new ScriptedTransport({ ep_orders: [lost(), ok()] });
  const dispatcher = new Dispatcher({ transport });

  const result = await finish(dispatcher.deliver(delivery("evt_1003", orders)));

  expect(result).toEqual({ status: "delivered", deliveryId: "evt_1003:ep_orders", attempts: 2 });
  expect(transport.requests.map((r) => r.at)).toEqual([0, DELIVERY_TIMEOUT_MS + (RETRY_SCHEDULE_MS[0] as number)]);
  expect(transport.requests.map((r) => r.request.attempt)).toEqual([1, 2]);
  expect(transport.processed.map((p) => p.eventId)).toEqual(["evt_1003"]);
});

test("a broken connection is retried", async () => {
  const transport = new ScriptedTransport({ ep_orders: [fails(), ok()] });
  const dispatcher = new Dispatcher({ transport });

  const result = await finish(dispatcher.deliver(delivery("evt_1004", orders)));

  expect(result.status).toBe("delivered");
  expect(result.attempts).toBe(2);
});

test("server errors are retried on the schedule until the attempts run out", async () => {
  const transport = new ScriptedTransport({ ep_orders: [answers(503), answers(503), answers(503), ok()] });
  const dispatcher = new Dispatcher({ transport, maxAttempts: 3, scheduleMs: [100, 200] });

  const result = await finish(dispatcher.deliver(delivery("evt_1005", orders)));

  expect(result.status).toBe("failed");
  expect(result.attempts).toBe(3);
  expect(result).toMatchObject({ reason: expect.stringContaining("503") });
  expect(transport.requests.map((r) => r.at)).toEqual([0, 100, 300]);
  expect(transport.processed).toEqual([]);
});

test("too many requests is retried", async () => {
  const transport = new ScriptedTransport({ ep_orders: [answers(429), ok()] });
  const dispatcher = new Dispatcher({ transport, scheduleMs: [50] });

  const result = await finish(dispatcher.deliver(delivery("evt_1006", orders)));

  expect(result.status).toBe("delivered");
  expect(result.attempts).toBe(2);
});

test("an answer that says the request is wrong is not retried", async () => {
  const transport = new ScriptedTransport({ ep_orders: [answers(400), ok()] });
  const dispatcher = new Dispatcher({ transport });

  const result = await finish(dispatcher.deliver(delivery("evt_1007", orders)));

  expect(result.status).toBe("failed");
  expect(result.attempts).toBe(1);
  expect(transport.requests).toHaveLength(1);
});
