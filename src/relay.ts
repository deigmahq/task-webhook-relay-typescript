import type { Dispatcher } from "./dispatcher.ts";
import { InMemoryQueue } from "./queue.ts";
import type { Delivery, DeliveryResult, Endpoint, RelayEvent } from "./types.ts";

export interface RelayOptions {
  readonly endpoints: readonly Endpoint[];
  readonly dispatcher: Dispatcher;
  readonly queue?: InMemoryQueue<Delivery>;
}

/** Accepts events, fans each one out to the endpoints that want its type, and delivers them in turn. */
export class Relay {
  private readonly endpoints: readonly Endpoint[];
  private readonly dispatcher: Dispatcher;
  private readonly queue: InMemoryQueue<Delivery>;

  constructor(options: RelayOptions) {
    this.endpoints = options.endpoints;
    this.dispatcher = options.dispatcher;
    this.queue = options.queue ?? new InMemoryQueue<Delivery>();
  }

  /** Queues one delivery per endpoint that subscribes to the event's type; returns what was queued. */
  accept(event: RelayEvent): Delivery[] {
    const queued = this.endpoints
      .filter((endpoint) => endpoint.eventTypes.includes(event.type))
      .map((endpoint): Delivery => ({
        deliveryId: `${event.id}:${endpoint.id}`,
        event,
        endpoint,
        attempts: 0,
      }));
    for (const delivery of queued) this.queue.enqueue(delivery);
    return queued;
  }

  /** Delivers everything queued, oldest first, and reports how each delivery ended. */
  async drain(): Promise<DeliveryResult[]> {
    const results: DeliveryResult[] = [];
    for (let next = this.queue.dequeue(); next !== undefined; next = this.queue.dequeue()) {
      results.push(await this.dispatcher.deliver(next));
    }
    return results;
  }
}
