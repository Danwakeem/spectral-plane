// T-0252: every answer of app.speck.page says `Cross-Origin-Opener-Policy: same-origin`, so that a site which opens one of its addresses cannot look into
// the window, except at the paths a connecting client's popup passes through (`/`, `/authorize`, `/auth/…`), whose opener must survive. In Chromium:
// workers/view/browser-test/signed-in-changes-react.test.mjs (closed to another site) and allow.test.mjs (the popup). Here: each kind of answer.
import { readSession, signIn } from "@spectral/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { artifactStore } from "../src/store";
import { call, env, headers, META, migrate } from "./helpers";

const APP = "https://app.speck.page";
beforeAll(migrate);

const CLIENT = "https://client.example/opener.json";
const BACK = "http://127.0.0.1:8123/callback";
beforeEach(() => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url === CLIENT) return Response.json({ client_id: CLIENT, client_name: "Popup client", redirect_uris: [BACK], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] });
    if (url === "https://github.com/login/oauth/access_token") return Response.json({ access_token: "gho_opener", token_type: "bearer", scope: "" });
    if (url === "https://api.github.com/user") return Response.json({ id: 94001, login: "someone" });
    return new Response("no network in tests", { status: 599 });
  });
});
afterEach(() => vi.restoreAllMocks());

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

async function answers(cases: [string, RequestInit, number][], policy: string | null) {
  for (const [path, init, status] of cases) {
    const response = await app(path, init);
    expect(response.status, path).toBe(status);
    expect(response.headers.get("Cross-Origin-Opener-Policy"), `${path} ${status}`).toBe(policy);
    await response.body?.cancel();
  }
}
const form = (cookie: string, fields: Record<string, string>): RequestInit => ({ method: "POST", headers: { Cookie: cookie, Origin: APP, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields).toString() });
const set = (response: Response) => response.headers.getSetCookie().map((line) => line.split(";")[0]!).filter((pair) => !/=$/.test(pair));

describe("the opener of an app window (T-0252)", () => {
  it("is cut off by every answer whose content depends on who may see a page or space, and by whatever else is off the connect path", async () => {
    const me = await signedIn();
    const space = "0".repeat(8) + "-0000-0000-0000-" + "0".repeat(12);
    const away = { "Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document" };
    await answers(
      [
        ["/pages", {}, 303],
        ["/pages", { headers: me.cookie }, 200],
        [`/pages/${me.artifactId}`, { headers: me.cookie }, 200],
        [`/pages/${me.artifactId}`, {}, 303],
        [`/pages/${me.artifactId}`, { headers: away }, 200],
        ["/pages/nothing", { headers: me.cookie }, 404],
        [`/spaces/${space}`, { headers: me.cookie }, 200],
        [`/spaces/${space}`, {}, 303],
        [`/open/${me.linkId}`, { headers: me.cookie }, 303],
        [`/open/${me.linkId}`, {}, 303],
        [`/open/${"a".repeat(26)}`, { headers: me.cookie }, 404],
        [`/open/${"a".repeat(26)}`, { headers: away }, 200],
        ["/nothing-here", {}, 404],
        [`/invite/${"0".repeat(64)}`, {}, 200],
        ["/access", { headers: me.cookie }, 200],
        ["/next", { headers: me.cookie }, 303],
        ["/_api/session", { headers: me.cookie }, 200],
        ["/_api/session", {}, 401],
        ["/app.css", {}, 200],
        ["/favicon.svg", {}, 200],
      ],
      "same-origin",
    );
  });

  it("is kept by every answer on a connecting client's way, from its Allow address signed out back to its callback", async () => {
    const same = { "Sec-Fetch-Site": "same-origin" };
    const challenge = "A".repeat(43);
    const allow = `/authorize?${new URLSearchParams({ response_type: "code", client_id: CLIENT, redirect_uri: BACK, state: "s", code_challenge: challenge, code_challenge_method: "S256", resource: `${APP}/mcp` })}`;
    await answers(
      [
        [allow, { headers: { "Sec-Fetch-Site": "cross-site" } }, 200],
        ["/authorize?client_id=nobody", { headers: same }, 400],
        ["/", {}, 200],
        ["/?signin=failed", {}, 200],
        ["/auth/github", {}, 302],
        ["/auth/github/callback?code=x&state=y", {}, 303],
        ["/auth/join", { method: "POST" }, 403],
      ],
      null,
    );

    // The way itself, signed out: each answer hands the cookies the next one needs.
    const ask = async (path: string, init: RequestInit, status: number) => {
      const response = await app(path, init);
      expect([response.status, response.headers.get("Cross-Origin-Opener-Policy")], path).toEqual([status, null]);
      return { cookies: set(response), body: await response.text(), location: response.headers.get("location") };
    };
    const signIn_ = await ask(allow, { headers: same }, 200);
    expect(signIn_.body).toContain("Continue with GitHub");
    const start = await ask("/auth/github", {}, 302);
    const state = new URL(start.location!).searchParams.get("state")!;
    const back = await ask(`/auth/github/callback?code=abc123&state=${state}`, { headers: { Cookie: [...start.cookies, ...signIn_.cookies].join("; ") } }, 200);
    expect(back.body).toContain('http-equiv="refresh"');
    const session = back.cookies.find((c) => c.startsWith("__Host-session="))!;
    const page = await ask(allow, { headers: { ...same, Cookie: session } }, 200);
    const field = (name: string) => new RegExp(`name="${name}" value="([^"]+)"`).exec(page.body)![1]!;
    const done = await ask("/authorize", form([session, ...page.cookies].join("; "), { csrf: field("csrf"), handle: field("handle"), decision: "approve" }), 200);
    expect(done.body).toContain(BACK);
    // And the answers that leave the way early: a refused post, and signed in at `/`.
    await answers(
      [
        ["/authorize", form(session, {}), 403],
        ["/", { headers: { Cookie: session } }, 303],
      ],
      null,
    );
  });
});
