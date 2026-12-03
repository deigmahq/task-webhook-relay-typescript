# Webhook Relay

Accepts events from our services and delivers them to the endpoints that subscribed to them,
retrying when a delivery fails.

## Subscribers receive some events twice after a slow response

Support ticket #3317. The orders service (`ep_orders`) processed `evt_1042` twice. Its first answer
took 14 s, longer than the relay's 10 s delivery timeout, so the relay sent the request again one
second later. The orders service's log shows two requests for the one event, at 0 s and 11 s, with
the delivery ids `evt_1042:ep_orders` and `evt_1042:ep_orders.2`, and both were processed.

Other subscribers whose answers are slow see the same thing.

Expected: a subscriber processes an event once, however many requests it took to deliver it.

## How it fits together

- `src/relay.ts` takes an event and queues one delivery per endpoint that subscribed to its type.
- `src/dispatcher.ts` sends a delivery's request, waits for the answer and sends it again when the
  answer is late, missing or a server error. Every request carries `x-relay-delivery`, the id the
  subscriber keeps to recognise an event it has processed, and `x-relay-attempt`.
- `src/limits/` keeps each endpoint to its budget of requests per window.
- `config/relay.ts` holds the timeout, the retry schedule, the budget and the signing key.
- The HTTP transport lives with the platform's runtime. Here the tests use `ScriptedTransport`
  (`tests/support.ts`), which plays a script for each endpoint and keeps the delivery ids its
  subscribers have processed.

## What to send back

About 30-45 minutes. Open a pull request on your copy of this repository, as you would at work, with
a short description of what you changed and anything you noticed along the way.

## Running it

Node 22 or newer.

```
npm ci
npm test
```
