// T-0086: the look of the app's pages is plain CSS from /app.css and nothing else. Every page the app serves has no
// `style=` attribute, no <style> element, no script and no outside file, and the response headers are the same fixed set.
import { readSession, signIn } from "@spectral/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { resetFlags } from "../src/flags";
import { GITHUB_MARK, GOOGLE_G, ICON_NAMES, icon } from "../src/icons";
import { artifactStore } from "../src/store";
import { call, env, headers, META, migrate } from "./helpers";

const APP = "https://app.speck.page";
const HEADERS = {
  "content-security-policy": "default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
};

beforeAll(migrate);
beforeEach(() => {
  env.GOOGLE_CLIENT_ID = "design-client.apps.googleusercontent.com";
  env.GOOGLE_CLIENT_SECRET = "design-secret";
  resetFlags();
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) =>
    Response.json({ flags: Object.fromEntries(JSON.parse(init!.body as string).flag_keys_to_evaluate.map((k: string) => [k, { enabled: k !== "spectral-oauth-connectors" }])), errorsWhileComputingFlags: false }),
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  delete env.GOOGLE_CLIENT_ID;
  delete env.GOOGLE_CLIENT_SECRET;
});

// The closed set of drawings: each icon, Google's G, and the two colours of GitHub's mark (one <svg> each).
const KNOWN_SVG = [...ICON_NAMES.map((name) => icon(name)), GOOGLE_G, ...GITHUB_MARK.match(/<svg[\s\S]*?<\/svg>/g)!];

describe("the app's pages carry no inline style, no script and no outside file, and the headers do not change", () => {
  it("holds for every page the app serves, signed out and signed in", async () => {
    const ctx = { principal: null, store: artifactStore(env), now: new Date() };
    const signed = await signIn({ provider: "github", subject: "86001", name: "design" }, ctx);
    if (!signed.ok) throw new Error("sign-in");
    const read = await readSession({ token: signed.value.token }, ctx);
    if (!read.ok) throw new Error("session");
    const { token, csrf } = { token: signed.value.token, csrf: read.value.csrf };
    const get = (path: string, cookie = true) => worker.fetch(new Request(APP + path, { redirect: "manual", headers: cookie ? { Cookie: `__Host-session=${token}` } : {} }) as never, env);
    const post = (path: string, fields: Record<string, string>, origin = APP) =>
      worker.fetch(
        new Request(APP + path, { method: "POST", redirect: "manual", headers: { Cookie: `__Host-session=${token}`, Origin: origin, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields).toString() }) as never,
        env,
      );
    // A page whose title tries to become markup, a taken-down one, and a key.
    const made = await post("/keys", { csrf, name: "laptop" });
    const key = /<pre>([a-z0-9]+)<\/pre>/.exec(await made.clone().text())![1]!;
    for (const title of [`<b onclick="x()" style="color:red">hostile</b>`, "second"]) {
      const r = await call("/v1/artifacts", { method: "POST", headers: headers(key), body: JSON.stringify({ title, html: `<!doctype html>${META}<p>x</p>` }) });
      expect(r.status).toBe(201);
    }
    const pages = [
      made,
      await get("/", false),
      await get("/?signin=failed", false),
      await get("/pages"),
      await get("/pages?done=down"),
      await get("/pages?done=stale"),
      await get("/keys"),
      await get("/keys?done=name"),
      await get("/keys?done=revoked"),
      await get("/pages?before=zzzz"),
      // T-0091: the Account page, its messages, the landing notices, the page that sends the person to the provider, and the hop.
      await get("/account"),
      await get("/account?done=refused&p=google"),
      await get("/account?done=last&p=github"),
      await get("/pages?joined=1"),
      await get("/pages?offer=google"),
      await get("/nothing-here"),
      await post("/pages/take-down", { csrf: "wrong" }, "https://evil.example"),
    ];
    expect(pages.map((p) => p.status)).toContain(404);
    expect(pages.map((p) => p.status)).toContain(403);
    const bodies: string[] = [];
    for (const response of pages) {
      const body = await response.text();
      bodies.push(body);
      expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
      for (const [name, value] of Object.entries(HEADERS)) expect(response.headers.get(name), name).toBe(value);
      expect(body).not.toMatch(/<[^>]*\sstyle\s*=/i);
      expect(body).not.toMatch(/<style/i);
      expect(body).not.toMatch(/<script/i);
      expect(body).not.toMatch(/<[^>]*\son[a-z]+\s*=/i);
      // T-0090: every <svg> is one the icons module wrote, and none can load, run or draw anything else.
      for (const drawing of body.match(/<svg[\s\S]*?<\/svg>/g) ?? []) expect(KNOWN_SVG, drawing).toContain(drawing);
      expect(body).not.toMatch(/<(?:use|image|foreignObject|script|style|link(?![^>]*stylesheet))\b/i);
      expect(body).not.toMatch(/<svg(?![^>]*aria-hidden="true")/);
      // The one style sheet is the only file a page names, and it is on the app's own host.
      expect([...body.matchAll(/(?:href|src)="([^"]*)"/g)].map((m) => m[1]!).filter((u) => /^(https?:)?\/\//.test(u) && !u.startsWith("https://speck.page/a/"))).toEqual([]);
    }
    // The icons are really on the pages that use them: the home page's two marks, a card's actions, Sign out, the alerts.
    const all = bodies.join("\n");
    for (const mark of [GOOGLE_G, GITHUB_MARK]) expect(all).toContain(mark);
    for (const name of ["external-link", "eye-off", "log-out", "key-round", "circle-check", "circle-alert", "plus"] as const) expect(all, name).toContain(icon(name));
    // The page that sends the person to the provider names the provider's address, as the Allow page's hand-back names the
    // agent's: that link is its only outside address, and the page carries no style and no script.
    const toProvider = await post("/account/add/github", { csrf });
    const toBody = await toProvider.text();
    for (const [name, value] of Object.entries(HEADERS)) expect(toProvider.headers.get(name), name).toBe(value);
    expect(toBody).not.toMatch(/<[^>]*\sstyle\s*=|<style|<script|<[^>]*\son[a-z]+\s*=/i);
    expect([...toBody.matchAll(/(?:href|src)="([^"]*)"/g)].map((m) => m[1]!).filter((u) => /^(https?:)?\/\//.test(u)).every((u) => u.startsWith("https://github.com/login/oauth/authorize?"))).toBe(true);
    const css = await get("/app.css", false);
    expect(css.headers.get("content-type")).toBe("text/css; charset=utf-8");
    for (const [name, value] of Object.entries(HEADERS)) expect(css.headers.get(name), name).toBe(value);
    // Nothing in the sheet reaches another file or site (the policy would refuse it, and we do not ask).
    expect(await css.text()).not.toMatch(/@import|url\(|@font-face/i);
  });
});
