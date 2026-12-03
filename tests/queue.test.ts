import { expect, test } from "vitest";

import { InMemoryQueue } from "../src/queue.ts";

test("items come out in the order they went in", () => {
  const queue = new InMemoryQueue<string>();
  queue.enqueue("a");
  queue.enqueue("b");

  expect(queue.size).toBe(2);
  expect([queue.dequeue(), queue.dequeue(), queue.dequeue()]).toEqual(["a", "b", undefined]);
  expect(queue.size).toBe(0);
});
