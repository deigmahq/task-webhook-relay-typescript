import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { Dispatcher } from "../src/dispatcher.ts";
import { Relay } from "../src/relay.ts";
import { answers, endpoint, event, ScriptedTransport } from "./support.ts";

beforeEach(() => {
  vi.useFakeTimers({ now: 0 });
});

afterEach(() => {
  vi.useRealTimers();
});

const orders = endpoint("ep_orders", ["order.created", "order.paid"]);
const billing = endpoint("ep_billing", ["order.paid"]);

function relayWith(transport: ScriptedTransport, scheduleMs: readonly number[] = [100]) {
  return new Relay({ endpoints: [orders, billing], dispatcher: new Dispatcher({ transport, scheduleMs }) });
}

test("an event is queued once for each endpoint that wants its type", () => {
  const relay = relayWith(new ScriptedTransport());

  const created = relay.accept(event("evt_2001", "order.created"));
  const paid = relay.accept(event("evt_2002", "order.paid"));

  expect(created.map((d) => d.deliveryId)).toEqual(["evt_2001:ep_orders"]);
  expect(paid.map((d) => d.deliveryId)).toEqual(["evt_2002:ep_orders", "evt_2002:ep_billing"]);
});

test("an event nobody subscribes to queues nothing", async () => {
  const relay = relayWith(new ScriptedTransport());

  expect(relay.accept(event("evt_2003", "order.deleted"))).toEqual([]);
  expect(await relay.drain()).toEqual([]);
});

test("queued deliveries go out oldest first and each reports how it ended", async () => {
  const transport = new ScriptedTransport();
  const relay = relayWith(transport);
  relay.accept(event("evt_2004", "order.created"));
  relay.accept(event("evt_2005", "order.paid"));

  const drained = relay.drain();
  await vi.runAllTimersAsync();
  const results = await drained;

  expect(results.map((r) => [r.deliveryId, r.status])).toEqual([
    ["evt_2004:ep_orders", "delivered"],
    ["evt_2005:ep_orders", "delivered"],
    ["evt_2005:ep_billing", "delivered"],
  ]);
  expect(transport.requests.map((r) => r.endpointId)).toEqual(["ep_orders", "ep_orders", "ep_billing"]);
});

test("an endpoint that keeps failing does not hold up the others", async () => {
  const transport = new ScriptedTransport({
    ep_orders: [answers(500), answers(500), answers(500), answers(500), answers(500)],
  });
  const relay = relayWith(transport, [10]);
  relay.accept(event("evt_2006", "order.paid"));

  const drained = relay.drain();
  await vi.runAllTimersAsync();
  const results = await drained;

  expect(results.map((r) => [r.deliveryId, r.status])).toEqual([
    ["evt_2006:ep_orders", "failed"],
    ["evt_2006:ep_billing", "delivered"],
  ]);
});
