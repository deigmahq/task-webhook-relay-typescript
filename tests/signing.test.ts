import { createHmac } from "node:crypto";

import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { SIGNING_KEY } from "../config/relay.ts";
import { Dispatcher } from "../src/dispatcher.ts";
import { sign } from "../src/signing.ts";
import { answers, delivery, endpoint, ScriptedTransport } from "./support.ts";

beforeEach(() => {
  vi.useFakeTimers({ now: 0 });
});

afterEach(() => {
  vi.useRealTimers();
});

test("a request carries the signature of its body made with the signing key", async () => {
  const transport = new ScriptedTransport();
  const dispatcher = new Dispatcher({ transport });

  const done = dispatcher.deliver(delivery("evt_3001", endpoint("ep_orders")));
  await vi.runAllTimersAsync();
  await done;

  const { headers, body } = transport.requests[0]!.request;
  const expected = `sha256=${createHmac("sha256", SIGNING_KEY).update(body).digest("hex")}`;
  expect(headers["x-relay-signature"]).toBe(expected);
  expect(headers["content-type"]).toBe("application/json");
});

test("the signature depends on the key", () => {
  expect(sign("{}")).toBe(sign("{}", SIGNING_KEY));
  expect(sign("{}", "another-key")).not.toBe(sign("{}"));
});

test("a retry of the same event carries the same body and signature", async () => {
  const transport = new ScriptedTransport({ ep_orders: [answers(502)] });
  const dispatcher = new Dispatcher({ transport, scheduleMs: [10] });

  const done = dispatcher.deliver(delivery("evt_3002", endpoint("ep_orders")));
  await vi.runAllTimersAsync();
  await done;

  const [first, second] = transport.requests.map((r) => r.request);
  expect(second!.body).toBe(first!.body);
  expect(second!.headers["x-relay-signature"]).toBe(first!.headers["x-relay-signature"]);
});
