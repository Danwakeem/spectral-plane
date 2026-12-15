// Carried-forward requirement (b): header values depend on the two arguments
// only, never on a flag value imported, passed in or read from a global.
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { withPageSecurityHeaders, withSecurityHeaders } from "../src/security-headers.ts";

const ORIGIN = "https://view.example";
const source = () => new Response("x", { status: 201, headers: { "Content-Type": "text/plain" } });
const headersOf = (response) => [...response.headers];

describe("withSecurityHeaders", () => {
  it("keeps status and body, and ignores any extra argument", async () => {
    const plain = withSecurityHeaders(source(), ORIGIN);
    expect(plain.status).toBe(201);
    expect(await plain.text()).toBe("x");
    expect(withSecurityHeaders.length).toBe(2);
    for (const flag of [true, false, "on", { enabled: true }, { "spectral-example": true }]) {
      expect(headersOf(withSecurityHeaders(source(), ORIGIN, flag, flag))).toEqual(headersOf(plain));
    }
  });

  // T-0084 (FDN-053): the header set before pictures in pages, written out, and what differs now: one source.
  it("differs from the set before T-0084 by exactly one img-src source, on our own origin", () => {
    const before =
      `sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' ${ORIGIN}/_sdk/; style-src 'unsafe-inline' ${ORIGIN}/_sdk/; ` +
      `img-src data: blob: ${ORIGIN}/_sdk/; font-src data: ${ORIGIN}/_sdk/; media-src data: blob:; connect-src ${ORIGIN}/s/; ` +
      "form-action 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; webrtc 'block'";
    const now = withSecurityHeaders(source(), ORIGIN).headers.get("Content-Security-Policy");
    expect(now).toBe(before.replace(`img-src data: blob: ${ORIGIN}/_sdk/;`, `img-src data: blob: ${ORIGIN}/_sdk/ ${ORIGIN}/i/;`));
    expect(now.split("; ").filter((directive) => !before.split("; ").includes(directive))).toEqual([`img-src data: blob: ${ORIGIN}/_sdk/ ${ORIGIN}/i/`]);
  });

  // T-0117: a live page's policy is today's policy and two more exact img-src addresses; nothing else, on any answer.
  it("gives a page's policy exactly the planet's two addresses more, and every other answer none", () => {
    const plain =
      `sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' ${ORIGIN}/_sdk/; style-src 'unsafe-inline' ${ORIGIN}/_sdk/; ` +
      `img-src data: blob: ${ORIGIN}/_sdk/ ${ORIGIN}/i/; font-src data: ${ORIGIN}/_sdk/; media-src data: blob:; connect-src ${ORIGIN}/s/; ` +
      "form-action 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; webrtc 'block'";
    const page = withPageSecurityHeaders(source(), ORIGIN);
    expect(page.headers.get("Content-Security-Policy")).toBe(
      plain.replace(`${ORIGIN}/i/;`, `${ORIGIN}/i/ ${ORIGIN}/favicon.ico ${ORIGIN}/favicon.svg;`),
    );
    expect(withSecurityHeaders(source(), ORIGIN).headers.get("Content-Security-Policy")).toBe(plain);
    // Every other header is the same on both.
    const without = (response) => headersOf(response).filter(([name]) => name !== "content-security-policy");
    expect(without(page)).toEqual(without(withSecurityHeaders(source(), ORIGIN)));
  });

  it("overrides weaker values already on the response", () => {
    const weak = new Response("x", {
      headers: { "Content-Security-Policy": "default-src *", "Cache-Control": "public", "Referrer-Policy": "unsafe-url" },
    });
    const secured = withSecurityHeaders(weak, ORIGIN);
    expect(secured.headers.get("Content-Security-Policy")).toMatch(/^sandbox allow-scripts; default-src 'none';/);
    expect(secured.headers.get("Cache-Control")).toBe("no-store, no-transform");
    expect(secured.headers.get("Referrer-Policy")).toBe("no-referrer");
  });

  // Runs the module with every free name routed through a recording scope.
  it("reads no global but Response and Object, so none can carry a flag", async () => {
    const bundled = await build({
      entryPoints: [fileURLToPath(new URL("../src/security-headers.ts", import.meta.url))],
      bundle: true,
      format: "iife",
      globalName: "loaded",
      write: false,
    });
    const read = new Set();
    const scope = new Proxy(
      {},
      {
        has: (_target, name) => name !== "loaded",
        get(_target, name) {
          if (typeof name !== "string") return undefined;
          read.add(name);
          return globalThis[name];
        },
      },
    );
    const loaded = new Function("scope", `with (scope) { ${bundled.outputFiles[0].text}; return loaded; }`)(scope);
    const secured = loaded.withSecurityHeaders(source(), ORIGIN);
    expect(headersOf(secured)).toEqual(headersOf(withSecurityHeaders(source(), ORIGIN)));
    expect([...read].filter((name) => name !== "Object")).toEqual(["Response"]);
  });
});
