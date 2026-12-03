/** An event as the producers hand it to the relay. */
export interface RelayEvent {
  readonly id: string;
  readonly type: string;
  readonly payload: Record<string, unknown>;
}

/** A subscriber's endpoint and the event types it wants. */
export interface Endpoint {
  readonly id: string;
  readonly url: string;
  readonly eventTypes: readonly string[];
}

/**
 * One event on its way to one endpoint. `deliveryId` names the pair (event, endpoint) and is what a
 * subscriber keeps to recognise an event it has already processed.
 */
export interface Delivery {
  readonly deliveryId: string;
  readonly event: RelayEvent;
  readonly endpoint: Endpoint;
  /** Requests put on the wire for this delivery so far. */
  attempts: number;
}

export interface TransportRequest {
  readonly url: string;
  readonly deliveryId: string;
  readonly attempt: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

export interface TransportReply {
  readonly status: number;
}

/** Sends one request to a subscriber. The HTTP implementation lives with the platform's runtime. */
export interface Transport {
  send(request: TransportRequest): Promise<TransportReply>;
}

export type DeliveryResult =
  | { readonly status: "delivered"; readonly deliveryId: string; readonly attempts: number }
  | {
      readonly status: "failed";
      readonly deliveryId: string;
      readonly attempts: number;
      readonly reason: string;
    };
