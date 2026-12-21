// A port that another process answers on is not this stack's (T-0224): `ready()` must not take a stranger's
// /healthz and 404 for the stack's own dev servers.
import { createServer } from "node:http";
import { afterAll, describe, expect, it } from "vitest";
import { freePort, listenOnFreePort, startStack } from "./stack.mjs";

const strangers = [];
let stack;
afterAll(async () => {
  await stack?.stop();
  for (const server of strangers) await new Promise((resolve) => server.close(resolve));
});

describe("startStack with ports another server already answers on", () => {
  it("does not return the stranger's addresses", async () => {
    // Answers as a ready API (/healthz ok) and as a ready viewer (404 for /a/…).
    const stranger = async () => {
      const server = await listenOnFreePort(
        createServer((request, response) => {
          response.statusCode = request.url === "/healthz" ? 200 : 404;
          response.end();
        }),
      );
      strangers.push(server);
      return server.address().port;
    };
    const first = [await stranger(), await stranger()];
    const picked = [];
    const pickPort = async () => {
      const port = picked.length < 2 ? first[picked.length] : await freePort();
      picked.push(port);
      return port;
    };
    stack = await startStack({ pickPort });
    expect(picked.length).toBeGreaterThan(2);
    expect(stack.api).not.toContain(`:${first[0]}`);
    expect(stack.view).not.toContain(`:${first[1]}`);
    // The addresses are this stack's own Workers: they publish and serve a page.
    const viewUrl = await stack.publish("<p>mine</p>");
    expect((await fetch(viewUrl)).status).toBe(200);
  }, 120_000);
});
