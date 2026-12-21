// The same leaking fixture through Wrangler's own bundling and the real configs
// ('npm run dev' with the fixture as entry), which is what a deploy builds from.
import { afterAll, describe, expect, it } from "vitest";
import { newLinkId } from "../../../packages/core/src/ids.ts";
import { startStack } from "./stack.mjs";

let stack;
afterAll(() => stack?.stop());

describe("log-guard under Wrangler's bundling", () => {
  it("drops what the leaking module logs, in both Workers", async () => {
    stack = await startStack({
      entries: { api: "../test/fixtures/api-entry.mjs", view: "../test/fixtures/view-entry.mjs" },
    });
    const secret = newLinkId();
    await stack.publish("<p>x</p>");
    await fetch(`${stack.api}/healthz`, { headers: { "x-secret": secret } });
    const response = await fetch(`${stack.view}/a/${secret}`);
    expect(response.status).toBe(404);
    // On a failure, the stack's logs say which Workers answered (T-0224).
    expect(Number(response.headers.get("x-tried")), `x-tried missing; stack logs:\n${stack.logs.join("")}`).toBeGreaterThan(20);
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const output = stack.logs.join("");
    // The capture sees the Workers' own lines.
    expect(output).toContain('{"event":"publish","status":201}');
    expect(output).not.toContain("leaked:");
    // Wrangler's request lines name the path; they are the tool's, not a Worker's.
    const rest = output.split("\n").filter((line) => !/\[wrangler:/.test(line));
    expect(rest.join("\n")).not.toContain(secret);
  }, 120_000);
});
