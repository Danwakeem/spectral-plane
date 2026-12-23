// T-0252: every answer of app.speck.page says `Cross-Origin-Opener-Policy: same-origin`, so that a site which opens one of its addresses cannot look into
// the window (workers/view/browser-test/signed-in-changes-react.test.mjs shows that in Chromium). Here: the header, on each kind of answer the app gives.
import { readSession, signIn } from "@spectral/core";
import { beforeAll, describe, expect, it } from "vitest";
import worker from "../src/index";
import { artifactStore } from "../src/store";
import { call, env, headers, META, migrate } from "./helpers";

const APP = "https://app.speck.page";
beforeAll(migrate);

const app = (path: string, init: RequestInit = {}) => worker.fetch(new Request(APP + path, { redirect: "manual", ...init }) as never, env as never);

async function signedIn() {
  const made = await (await call("/v1/accounts", { method: "POST", headers: headers("founder-test-key", { "Content-Type": "application/json" }), body: "{}" })).json<{ accountId: string; key: string }>();
  await env.DB.prepare("UPDATE accounts SET github_id = 94001, github_login = 'someone' WHERE id = ?").bind(made.accountId).run();
  const ctx = { principal: null, store: artifactStore(env), now: new Date() };
  const signed = await signIn({ provider: "github", subject: "94001", name: "someone" }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  const session = await readSession({ token: signed.value.token }, ctx);
  if (!session.ok) throw new Error("session");
  const published = await (await call("/v1/artifacts", { method: "POST", headers: headers(made.key, { "Content-Type": "application/json" }), body: JSON.stringify({ title: "mine", html: `<!doctype html>${META}<body><p>x</p></body>` }) })).json<{ artifactId: string }>();
  const link = await env.DB.prepare("SELECT link_id FROM links WHERE artifact_id = ?").bind(published.artifactId).first<{ link_id: string }>();
  return { cookie: { Cookie: `__Host-session=${signed.value.token}` }, artifactId: published.artifactId, linkId: link!.link_id };
}

describe("the opener of an app window (T-0252)", () => {
  it("is cut off by every answer of the app: its pages, their errors, its redirects, its data and its files", async () => {
    const me = await signedIn();
    const cases: [string, RequestInit, number][] = [
      ["/", {}, 200],
      ["/", { headers: me.cookie }, 303],
      ["/pages", {}, 303],
      [`/pages/${me.artifactId}`, { headers: me.cookie }, 200],
      [`/pages/${me.artifactId}`, { headers: { "Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document" } }, 200],
      [`/open/${me.linkId}`, { headers: me.cookie }, 303],
      [`/open/${me.linkId}`, {}, 303],
      [`/open/${"a".repeat(26)}`, { headers: me.cookie }, 404],
      ["/nothing-here", {}, 404],
      ["/authorize?client_id=nobody", { headers: { "Sec-Fetch-Site": "same-origin" } }, 400],
      [`/invite/${"0".repeat(64)}`, {}, 200],
      ["/auth/github", {}, 302],
      ["/auth/github/callback?code=x&state=y", {}, 303],
      ["/_api/session", { headers: me.cookie }, 200],
      ["/_api/session", {}, 401],
      ["/app.css", {}, 200],
      ["/favicon.svg", {}, 200],
    ];
    for (const [path, init, status] of cases) {
      const response = await app(path, init);
      expect(response.status, path).toBe(status);
      expect(response.headers.get("Cross-Origin-Opener-Policy"), path).toBe("same-origin");
      await response.body?.cancel();
    }
  });
});
