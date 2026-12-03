import type { Delivery, Endpoint, RelayEvent, Transport, TransportReply, TransportRequest } from "../src/types.ts";

/** What a subscriber does with one request. */
export type Behaviour =
  | { readonly kind: "reply"; readonly status: number; readonly afterMs: number }
  | { readonly kind: "lost" }
  | { readonly kind: "fails"; readonly message: string };

/** The subscriber processes the request and answers 200, `afterMs` after the request arrived. */
export const ok = (afterMs = 0): Behaviour => ({ kind: "reply", status: 200, afterMs });
/** The subscriber answers with a status of its own. */
export const answers = (status: number, afterMs = 0): Behaviour => ({ kind: "reply", status, afterMs });
/** The request never reaches the subscriber, and no answer ever comes. */
export const lost = (): Behaviour => ({ kind: "lost" });
/** The connection breaks before the request is delivered. */
export const fails = (message = "connection reset"): Behaviour => ({ kind: "fails", message });
/** The subscriber processes the request but takes `afterMs` to answer. */
export const slow = (afterMs: number): Behaviour => ok(afterMs);

export interface Processed {
  readonly endpointId: string;
  readonly deliveryId: string;
  readonly eventId: string;
  readonly at: number;
}

export interface Seen {
  readonly endpointId: string;
  readonly request: TransportRequest;
  readonly at: number;
}

/**
 * A transport that needs no network. For each endpoint it plays a script, one behaviour per request
 * in the order the requests arrive (an endpoint with no script left answers 200 at once).
 *
 * The subscribers behind it keep the delivery id of every event they processed, as subscribers are
 * asked to: a request whose delivery id they have processed is answered 200 and not processed again.
 */
export class ScriptedTransport implements Transport {
  readonly requests: Seen[] = [];
  readonly processed: Processed[] = [];
  private readonly scripts = new Map<string, Behaviour[]>();
  private readonly known = new Set<string>();

  constructor(scripts: Record<string, readonly Behaviour[]> = {}) {
    for (const [endpointId, behaviours] of Object.entries(scripts)) {
      this.scripts.set(endpointId, [...behaviours]);
    }
  }

  /** The endpoint whose url this is; the tests give every endpoint a url made from its id. */
  private static endpointOf(url: string): string {
    return url.slice(url.lastIndexOf("/") + 1);
  }

  send(request: TransportRequest): Promise<TransportReply> {
    const endpointId = ScriptedTransport.endpointOf(request.url);
    this.requests.push({ endpointId, request, at: Date.now() });
    const behaviour = this.scripts.get(endpointId)?.shift() ?? ok();
    if (behaviour.kind === "lost") return new Promise<TransportReply>(() => {});
    if (behaviour.kind === "fails") return Promise.reject(new Error(behaviour.message));

    const succeeded = behaviour.status >= 200 && behaviour.status < 300;
    const key = `${endpointId}|${request.deliveryId}`;
    if (succeeded && !this.known.has(key)) {
      this.known.add(key);
      const event = JSON.parse(request.body) as { id: string };
      this.processed.push({ endpointId, deliveryId: request.deliveryId, eventId: event.id, at: Date.now() });
    }
    return new Promise<TransportReply>((resolve) => {
      setTimeout(() => resolve({ status: behaviour.status }), behaviour.afterMs);
    });
  }
}

export const endpoint = (id: string, eventTypes: readonly string[] = ["order.created"]): Endpoint => ({
  id,
  url: `https://subscribers.example/${id}`,
  eventTypes,
});

export const event = (id: string, type = "order.created"): RelayEvent => ({
  id,
  type,
  payload: { order: id.replace("evt_", "ord_") },
});

export const delivery = (eventId: string, target: Endpoint): Delivery => ({
  deliveryId: `${eventId}:${target.id}`,
  event: event(eventId),
  endpoint: target,
  attempts: 0,
});
