import { createHmac } from "node:crypto";

import { SIGNING_KEY } from "../config/relay.ts";

/** The value of the signature header for a request body: `sha256=` and the hex HMAC of the body. */
export function sign(body: string, key: string = SIGNING_KEY): string {
  return `sha256=${createHmac("sha256", key).update(body).digest("hex")}`;
}
