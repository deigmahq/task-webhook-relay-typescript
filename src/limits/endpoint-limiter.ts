import { ENDPOINT_LIMIT, ENDPOINT_WINDOW_MS } from "../../config/relay.ts";
import type { AttemptLog } from "../attempts.ts";

export interface Budget {
  /** Attempts an endpoint may be sent in any window. */
  readonly limit: number;
  readonly windowMs: number;
}

/**
 * Keeps the relay from overwhelming a subscriber: an endpoint is sent at most `limit` requests in
 * any `windowMs`. The count is the dispatcher's own record of attempts, so retries use up the same
 * budget as first attempts.
 */
export class EndpointLimiter {
  constructor(
    private readonly log: AttemptLog,
    private readonly budget: Budget = { limit: ENDPOINT_LIMIT, windowMs: ENDPOINT_WINDOW_MS },
  ) {}

  /** Resolves when the endpoint may be sent another request. */
  async turn(endpointId: string): Promise<void> {
    for (;;) {
      const now = Date.now();
      const since = now - this.budget.windowMs;
      if (this.log.count(endpointId, since) < this.budget.limit) return;
      const earliest = this.log.earliest(endpointId, since) ?? now;
      await new Promise<void>((resolve) => setTimeout(resolve, earliest + this.budget.windowMs - now));
    }
  }
}
