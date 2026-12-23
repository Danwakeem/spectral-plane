// T-0251: the Durable Object class exists and nothing reaches it. The check of "nothing" reads the Workers' sources: it
// shows that no other source file names the binding or the class, or `ctx.exports` (which reaches an exported class
// without a binding). It does not prove that no name is put together at run time, and says nothing about a library.
import { describe, expect, it } from "vitest";
import { env } from "./helpers";

declare global {
  interface ImportMeta {
    glob(patterns: string[], options: { query: "?raw"; import: "default"; eager: true }): Record<string, string>;
  }
}

const sources = import.meta.glob(["../src/**/*.{ts,js}", "../../view/src/**/*.ts", "../../../packages/*/src/**/*.ts"], {
  query: "?raw",
  import: "default",
  eager: true,
});

describe("the agent's Durable Object (T-0251)", () => {
  it("is bound in workerd", () => {
    // Making an id creates no object.
    expect(env.AGENT_CHAT?.idFromName("a-chat").toString()).toMatch(/^[0-9a-f]{64}$/);
  });

  it("is named by no request path", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(20);
    const lines = Object.entries(sources).flatMap(([file, text]) =>
      text
        .split("\n")
        .filter((line) => /AGENT_CHAT|AgentChat|agent-chat|ctx\??\.exports/.test(line))
        .map((line) => `${file}: ${line.trim()}`),
    );
    expect(lines.filter((l) => !l.startsWith("../src/agent-chat.ts: ")).sort()).toEqual([
      '../src/env.ts: AGENT_CHAT?: DurableObjectNamespace<import("./agent-chat").AgentChat>;',
      '../src/index.ts: export { AgentChat } from "./agent-chat";',
    ]);
  });
});
