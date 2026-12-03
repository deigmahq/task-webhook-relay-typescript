/** One request put on the wire. */
export interface Attempt {
  readonly endpointId: string;
  readonly deliveryId: string;
  /** Milliseconds since the epoch, when the request was sent. */
  readonly at: number;
}

/**
 * The record of every request the dispatcher has put on the wire, kept in the order they were sent.
 *
 * An attempt is counted when it is sent, whether or not it was answered in time, and a retry is an
 * attempt like any other. The endpoint limiter budgets against these counts.
 */
export class AttemptLog {
  private readonly entries: Attempt[] = [];

  record(endpointId: string, deliveryId: string, at: number = Date.now()): void {
    this.entries.push({ endpointId, deliveryId, at });
  }

  /** Attempts sent to the endpoint after `since`. */
  count(endpointId: string, since: number): number {
    return this.entries.filter((entry) => entry.endpointId === endpointId && entry.at > since).length;
  }

  /** When the earliest attempt after `since` was sent, if there is one. */
  earliest(endpointId: string, since: number): number | undefined {
    return this.entries.find((entry) => entry.endpointId === endpointId && entry.at > since)?.at;
  }

  /** Every attempt sent to the endpoint, oldest first. */
  forEndpoint(endpointId: string): readonly Attempt[] {
    return this.entries.filter((entry) => entry.endpointId === endpointId);
  }
}
