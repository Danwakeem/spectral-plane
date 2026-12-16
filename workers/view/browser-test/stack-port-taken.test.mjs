// A port another process takes between 'freePort' and Wrangler's bind no longer fails a test file (T-0138):
// the first try is given a taken port for the API, and the stack still comes up, on the second try.
import { createServer } from "node:net";
import { afterAll, beforeAll, expect, it } from "vitest";
import { freePort, KEY, startStack } from "./stack.mjs";

let holder, stack;

beforeAll(async () => {
  holder = createServer();
  await new Promise((resolve) => holder.listen(0, "127.0.0.1", resolve));
});

afterAll(async () => {
  await stack?.stop();
  holder?.close();
});

it("starts again on new ports when the first try's port is taken", async () => {
  const taken = holder.address().port;
  const picked = [];
  // The first try's API port is the held one; every later choice is free.
  const pickPort = async () => {
    const port = picked.length === 0 ? taken : await freePort();
    picked.push(port);
    return port;
  };
  stack = await startStack({ pickPort });
  expect(picked.length).toBeGreaterThan(2); // a second try chose more ports
  expect(stack.api).not.toContain(`:${taken}`);
  const link = await stack.publish("<!doctype html><p>up</p>");
  expect(link).toBeTruthy();
  expect((await fetch(`${stack.api}/healthz`)).ok).toBe(true);
  expect(KEY).toBeTruthy();
}, 150_000);
