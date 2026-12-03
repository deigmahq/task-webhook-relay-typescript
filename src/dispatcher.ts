import {
  DELIVERY_TIMEOUT_MS,
  ENDPOINT_LIMIT,
  ENDPOINT_WINDOW_MS,
  MAX_ATTEMPTS,
  RETRY_SCHEDULE_MS,
} from "../config/relay.ts";
import { AttemptLog } from "./attempts.ts";
import { EndpointLimiter } from "./limits/endpoint-limiter.ts";
import { sign } from "./signing.ts";
import { stepDelay } from "./stepdelay.ts";
import type { Delivery, DeliveryResult, Transport, TransportReply, TransportRequest } from "./types.ts";

export interface DispatcherOptions {
  readonly transport: Transport;
  readonly log?: AttemptLog;
  readonly limiter?: EndpointLimiter;
  readonly timeoutMs?: number;
  readonly maxAttempts?: number;
  readonly scheduleMs?: readonly number[];
}

type Outcome =
  | { readonly kind: "reply"; readonly reply: TransportReply }
  | { readonly kind: "timeout" }
  | { readonly kind: "error"; readonly message: string };

/**
 * Delivers one event to one endpoint: sends the request, waits for the answer, and sends it again
 * when the answer is late, missing or a server error.
 *
 * Every request put on the wire is one attempt and is recorded in the log, answered or not; the
 * endpoint limiter budgets against that record.
 */
export class Dispatcher {
  readonly log: AttemptLog;
  private readonly transport: Transport;
  private readonly limiter: EndpointLimiter;
  private readonly timeoutMs: number;
  private readonly maxAttempts: number;
  private readonly scheduleMs: readonly number[];

  constructor(options: DispatcherOptions) {
    this.transport = options.transport;
    this.log = options.log ?? new AttemptLog();
    this.limiter =
      options.limiter ??
      new EndpointLimiter(this.log, { limit: ENDPOINT_LIMIT, windowMs: ENDPOINT_WINDOW_MS });
    this.timeoutMs = options.timeoutMs ?? DELIVERY_TIMEOUT_MS;
    this.maxAttempts = options.maxAttempts ?? MAX_ATTEMPTS;
    this.scheduleMs = options.scheduleMs ?? RETRY_SCHEDULE_MS;
  }

  async deliver(delivery: Delivery): Promise<DeliveryResult> {
    for (;;) {
      await this.limiter.turn(delivery.endpoint.id);
      delivery.attempts += 1;
      const request = this.requestFor(delivery);
      this.log.record(delivery.endpoint.id, request.deliveryId);

      const outcome = await this.send(request);
      if (outcome.kind === "reply" && outcome.reply.status >= 200 && outcome.reply.status < 300) {
        return { status: "delivered", deliveryId: delivery.deliveryId, attempts: delivery.attempts };
      }
      if (!retryable(outcome)) {
        return this.failed(delivery, describe(outcome));
      }
      if (delivery.attempts >= this.maxAttempts) {
        return this.failed(delivery, `gave up after ${delivery.attempts} attempts: ${describe(outcome)}`);
      }
      await sleep(stepDelay(delivery.attempts, this.scheduleMs));
    }
  }

  private requestFor(delivery: Delivery): TransportRequest {
    const body = JSON.stringify({
      id: delivery.event.id,
      type: delivery.event.type,
      payload: delivery.event.payload,
    });
    // Every request carries an id of its own, so that a log line names exactly one request.
    const deliveryId =
      delivery.attempts === 1 ? delivery.deliveryId : `${delivery.deliveryId}.${delivery.attempts}`;
    return {
      url: delivery.endpoint.url,
      deliveryId,
      attempt: delivery.attempts,
      headers: {
        "content-type": "application/json",
        "x-relay-delivery": deliveryId,
        "x-relay-attempt": String(delivery.attempts),
        "x-relay-signature": sign(body),
      },
      body,
    };
  }

  private async send(request: TransportRequest): Promise<Outcome> {
    const answered: Promise<Outcome> = this.transport.send(request).then(
      (reply) => ({ kind: "reply", reply }),
      (error: unknown) => ({ kind: "error", message: error instanceof Error ? error.message : String(error) }),
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<Outcome>((resolve) => {
      timer = setTimeout(() => resolve({ kind: "timeout" }), this.timeoutMs);
    });
    try {
      return await Promise.race([answered, timedOut]);
    } finally {
      clearTimeout(timer);
    }
  }

  private failed(delivery: Delivery, reason: string): DeliveryResult {
    return { status: "failed", deliveryId: delivery.deliveryId, attempts: delivery.attempts, reason };
  }
}

/** A timeout, a transport error, a server error, "too many requests" and "request timeout" are worth another try. */
function retryable(outcome: Outcome): boolean {
  if (outcome.kind !== "reply") return true;
  const { status } = outcome.reply;
  return status >= 500 || status === 408 || status === 429;
}

function describe(outcome: Outcome): string {
  if (outcome.kind === "timeout") return "no answer in time";
  if (outcome.kind === "error") return outcome.message;
  return `the endpoint answered ${outcome.reply.status}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
