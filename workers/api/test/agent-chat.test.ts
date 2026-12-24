// T-0251, T-0263: the Durable Object class is reached through one adapter, src/agent.ts. The check of that reads the Workers'
// sources: it shows that no other source file names the binding or the class, or `ctx.exports` (which reaches an exported class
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

  it("is reached through one adapter alone", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(20);
    const lines = Object.entries(sources).flatMap(([file, text]) =>
      text
        .split("\n")
        .filter((line) => /AGENT_CHAT|AgentChat|agent-chat|ctx\??\.exports/.test(line))
        .map((line) => `${file}: ${line.trim()}`),
    );
    // src/agent.ts names each object from an account and a chat a capability checked (test/agent-turn.test.ts).
    expect(lines.filter((l) => !l.startsWith("../src/agent-chat.ts: ") && !l.startsWith("../src/agent.ts: ")).sort()).toEqual([
      '../src/env.ts: AGENT_CHAT?: DurableObjectNamespace<import("./agent-chat").AgentChat>;',
      '../src/index.ts: export { AgentChat } from "./agent-chat";',
    ]);
  });
});
