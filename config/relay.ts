/** Settings the relay reads when it starts. */

// Delivery
/** How long the relay waits for a subscriber to answer one request. */
export const DELIVERY_TIMEOUT_MS = 10_000;
/** Requests per delivery, the first included. */
export const MAX_ATTEMPTS = 5;
/** Pause before attempt 2, 3, 4 ...; the last step repeats. */
export const RETRY_SCHEDULE_MS: readonly number[] = [1_000, 5_000, 30_000, 120_000];

// Per-endpoint budget: requests, retries included, in any window of this length.
export const ENDPOINT_LIMIT = 20;
export const ENDPOINT_WINDOW_MS = 60_000;

// Subscribers verify the signature header against this shared key.
export const SIGNING_KEY = "rlk_c41e07b9d3a";
