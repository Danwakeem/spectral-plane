// T-0123: staying signed in. The hop (a cross-site arrival at a screen is sent to the same address again, so that the Strict session
// cookie comes along) and renewal (a session in use lives 30 days from its last renewal).
import { signIn } from "@spectral/core";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import { skeletonFor, skeletonKind } from "../src/skeleton";
import { artifactStore } from "../src/store";
import { env, migrate } from "./helpers";

const APP = "https://app.speck.page";
const ID = "0f0e0d0c-0b0a-4908-8706-050403020100";
const POLICY = "default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
const DAY = 86_400_000;

beforeAll(migrate);
beforeEach(async () => {
  await env.DB.batch([env.DB.prepare("DELETE FROM sessions"), env.DB.prepare("DELETE FROM identities"), env.DB.prepare("DELETE FROM accounts")]);
});

const NAV = { "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" };
const from = (site: string | null, extra: Record<string, string> = {}) => ({ ...NAV, ...(site === null ? {} : { "sec-fetch-site": site }), ...extra });
const get = (path: string, headers: Record<string, string> = {}, init: RequestInit = {}) =>
  worker.fetch(new Request(APP + path, { redirect: "manual", headers, ...init }) as never, env);
const isHop = async (response: Response) => response.status === 200 && (await response.clone().text()).includes('<div class="sk sk-');
const refreshOf = (html: string) => /<meta http-equiv="refresh" content="0;url=([^"]*)">/.exec(html)?.[1]?.replaceAll("&amp;", "&").replaceAll("&quot;", '"');

let subject = 100;
async function session(): Promise<{ token: string; accountId: string; fingerprint: string }> {
  const ctx = { principal: null, store: artifactStore(env), now: new Date() };
  const signed = await signIn({ provider: "github", subject: String(subject++), name: "someone" }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  const row = await env.DB.prepare("SELECT fingerprint, account_id AS accountId FROM sessions WHERE account_id = ?").bind(signed.value.accountId).first<{ fingerprint: string; accountId: string }>();
  return { token: signed.value.token, accountId: row!.accountId, fingerprint: row!.fingerprint };
}
const endOf = async (fingerprint: string) => (await env.DB.prepare("SELECT expires_at AS e FROM sessions WHERE fingerprint = ?").bind(fingerprint).first<{ e: string }>())?.e ?? null;
const setEnd = (fingerprint: string, ms: number) => env.DB.prepare("UPDATE sessions SET expires_at = ? WHERE fingerprint = ?").bind(new Date(ms).toISOString(), fingerprint).run();

describe("the hop of the screens", () => {
  const screens = ["/", "/pages", "/access", "/account", "/keys", `/pages/${ID}`, `/spaces/${ID}`, "/pages?q=a%20b&x=1", `/pages/${ID}?v=2&thread=t`, "/account?done=add-failed&p=github", "/next/pages", "/next"];

  it("answers a cross-site or same-site navigation without a session cookie with the one skeleton page, to the same address", async () => {
    for (const path of screens) {
      for (const site of ["cross-site", "same-site"]) {
        const response = await get(path, from(site));
        const html = await response.text();
        expect(response.status, path).toBe(200);
        expect(html, path).toContain('<div class="sk sk-');
        expect(refreshOf(html), path).toBe(path);
        expect(html).toContain(`href="${path.replaceAll("&", "&amp;")}"`);
        expect(html).not.toMatch(/<script|<h1/i);
        expect(response.headers.getSetCookie(), path).toEqual([]);
      }
    }
  });

  it("is not given for same-origin, none, no header, a bad value, a request with the cookie, a non-navigation, a POST or a HEAD", async () => {
    const today = async (path: string, headers: Record<string, string>, init: RequestInit = {}) => !(await isHop(await get(path, headers, init)));
    for (const site of ["same-origin", "none", null, "", "Cross-Site", "unknown"]) {
      expect(await today("/pages", from(site)), String(site)).toBe(true);
    }
    expect(await today("/pages", from("cross-site", { cookie: `__Host-session=${"a".repeat(64)}` }))).toBe(true);
    expect(await today("/pages", { ...from("cross-site"), "sec-fetch-mode": "cors" })).toBe(true);
    expect(await today("/pages", { ...from("cross-site"), "sec-fetch-mode": "no-cors" })).toBe(true);
    expect(await today("/pages", { ...from("cross-site"), "sec-fetch-dest": "iframe" })).toBe(true);
    expect(await today("/pages", { ...from("cross-site"), "sec-fetch-dest": "image" })).toBe(true);
    expect(await today("/pages", { "sec-fetch-site": "cross-site" })).toBe(true);
    expect(await today("/pages", from("cross-site"), { method: "POST", body: "x=1" })).toBe(true);
    expect(await today("/pages", from("cross-site"), { method: "HEAD" })).toBe(true);
    // A browser that sends no Sec-Fetch headers gets today's answer.
    const old = await get("/pages");
    expect(old.status).toBe(303);
    expect(old.headers.get("location")).toBe("/");
  });

  it("never reaches /_api/, /_frame/, files, other pages or other addresses", async () => {
    const never = [
      "/_api/session", "/_api/pages", "/_api/landing", `/_frame/pages/${ID}?v=1`, "/_app/assets/index.js", "/favicon.svg", "/app.css", "/account/picture/abc",
      "/pages/not-an-id", "/pages/", "/pagesx", "/spaces/abc", "/spaces/", `/spaces/${ID}/x`, "//evil.example", "/next-x", "/auth/github", "/authorize-x", "/nothing-here", "/v1/artifacts", "/mcp",
    ];
    for (const path of never) {
      const response = await get(path, from("cross-site", { origin: "https://evil.example" }));
      expect(await isHop(response), path).toBe(false);
    }
  });

  it("cannot loop: the follow-up begun by our own document is same-origin and gets today's answer; a screen with no session sends home", async () => {
    const second = await get("/pages?q=1", from("same-origin"));
    expect(second.status).toBe(303);
    expect(second.headers.get("location")).toBe("/");
    const home = await get("/", from("same-origin"));
    expect(home.status).toBe(200);
    expect(await home.text()).toContain("Continue with GitHub");
  });

  it("keeps a signed-in follow-up on the screen", async () => {
    const mine = await session();
    const response = await get("/account?x=1", from("same-origin", { cookie: `__Host-session=${mine.token}` }));
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('<div id="root">');
  });

  it("is the same bytes for everyone, whether or not an account or a session exists", async () => {
    const before = await get("/pages?q=1", from("cross-site"));
    const bodyBefore = await before.text();
    const mine = await session();
    const withAccount = await get("/pages?q=1", from("cross-site", { "user-agent": "other", "accept-language": "de" }));
    const withOther = await get("/pages?q=1", from("cross-site", { cookie: "unrelated=1" }));
    expect(await withAccount.text()).toBe(bodyBefore);
    expect(await withOther.text()).toBe(bodyBefore);
    expect([...withAccount.headers]).toEqual([...before.headers]);
    expect(mine.token).toBeTruthy();
  });

  it("only ever targets its own path and query, never an address taken from the request", async () => {
    const response = await get(`/next//evil.example/x?u=https://evil.example&"><script>`, from("cross-site"));
    const html = await response.text();
    const target = refreshOf(html)!;
    expect(target.startsWith("/next//evil.example/x")).toBe(true);
    expect(target.startsWith("//")).toBe(false);
    expect(html).not.toContain("<script>");
    expect(html).not.toMatch(/(?:href|url)="?https?:/);
  });

  it("has the security headers of every page of the app, unchanged", async () => {
    const hop = await get("/pages", from("cross-site"));
    const home = await get("/", from("same-origin"));
    expect(hop.headers.get("content-security-policy")).toBe(POLICY);
    expect(hop.headers.get("cache-control")).toBe("no-store");
    expect(hop.headers.get("referrer-policy")).toBe("no-referrer");
    expect(hop.headers.get("x-content-type-options")).toBe("nosniff");
    for (const name of ["content-security-policy", "cache-control", "referrer-policy", "x-content-type-options", "content-type"]) {
      expect(hop.headers.get(name), name).toBe(home.headers.get(name));
    }
  });

  it("shows a skeleton of the app and no heading or button first; the link is there and shows itself later; reduced motion stills it", async () => {
    const html = await (await get("/pages", from("cross-site"))).text();
    expect(html).toContain('<main class="wait">\n<div class="sk sk-shell sk-pages" aria-busy="true"><p class="vh">Loading</p>');
    expect(html).toContain('<p class="later"><a class="button" href="/pages">Continue</a></p>');
    expect(html).not.toMatch(/<h1|<h2|<button|<script|<img|\sstyle=/i);
    expect(html).not.toContain("planet");
    const css = await (await get("/app.css")).text();
    expect(css).toContain("@keyframes sk-pulse");
    expect(css).not.toContain("planet-spin");
    expect(css).toMatch(/\.later \{[^}]*opacity: 0; animation: later-show 0s linear 3s forwards; \}/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{ \.sk-b \{ animation: none; \} \}/);
  });

  it("chooses the skeleton from the target's path, from a fixed list, and writes nothing of the request into it", async () => {
    const kind = (target: string) => skeletonKind(target);
    expect(["/", "/pages", "/pages?q=Plan", "/?x=1"].map(kind)).toEqual(["pages", "pages", "pages", "pages"]);
    expect(["/access", "/account?x=1", "/pages/abc", "/next/x", "/pagesx", "//evil.example"].map(kind)).toEqual(Array(6).fill("plain"));
    expect(["/authorize", "/authorize?client_id=x"].map(kind)).toEqual(["allow", "allow"]);
    const odd = skeletonFor('/access?q="><script>alert(1)</script>');
    expect(odd).toBe(skeletonFor("/access"));
    expect(odd).toContain("sk-plain");
    expect(skeletonFor("/authorize?x=1")).not.toContain("sk-top");
    // The page that waits for /access, in a response: the plain skeleton and the same headers.
    const plain = await get("/access", from("cross-site"));
    expect(await plain.text()).toContain('<div class="sk sk-shell sk-plain"');
  });
});

describe("renewal", () => {
  const cookieOfAnswer = (response: Response) => response.headers.getSetCookie().filter((c) => c.startsWith("__Host-session="));
  const use = (token: string, path = "/_api/session") => get(path, { cookie: `__Host-session=${token}` });

  it("does nothing to a fresh session", async () => {
    const mine = await session();
    const before = await endOf(mine.fingerprint);
    const response = await use(mine.token);
    expect(response.status).toBe(200);
    expect(cookieOfAnswer(response)).toEqual([]);
    expect(await endOf(mine.fingerprint)).toBe(before);
  });

  it("extends a session used a day after its last renewal to 30 days from then, and sets the same cookie with the full Max-Age", async () => {
    const mine = await session();
    await setEnd(mine.fingerprint, Date.now() + 28.9 * DAY);
    const at = Date.now();
    const response = await use(mine.token);
    expect(response.status).toBe(200);
    expect(cookieOfAnswer(response)).toEqual([`__Host-session=${mine.token}; Max-Age=2592000; Path=/; Secure; HttpOnly; SameSite=Strict`]);
    const end = Date.parse((await endOf(mine.fingerprint))!);
    expect(end).toBeGreaterThanOrEqual(at + 30 * DAY);
    expect(end).toBeLessThan(Date.now() + 30 * DAY + 1000);
    // At most one write a day: the next request finds more than 29 days left.
    const next = await use(mine.token);
    expect(cookieOfAnswer(next)).toEqual([]);
    expect(Date.parse((await endOf(mine.fingerprint))!)).toBe(end);
  });

  it("does not extend one with more than 29 days left, and also renews on a screen and on a write", async () => {
    const mine = await session();
    await setEnd(mine.fingerprint, Date.now() + 29.2 * DAY);
    expect(cookieOfAnswer(await use(mine.token))).toEqual([]);
    await setEnd(mine.fingerprint, Date.now() + 5 * DAY);
    expect(cookieOfAnswer(await use(mine.token, "/pages"))).toHaveLength(1);
    await setEnd(mine.fingerprint, Date.now() + 5 * DAY);
    const write = await get("/_api/account/notice/dismiss", { cookie: `__Host-session=${mine.token}`, origin: APP, "content-type": "application/json" }, { method: "POST", body: "{}" });
    expect(write.status).toBeGreaterThanOrEqual(400);
    expect(cookieOfAnswer(write)).toHaveLength(1);
  });

  it("never renews an expired, a deleted or a suspended session", async () => {
    const expired = await session();
    await setEnd(expired.fingerprint, Date.now() - 1000);
    expect(cookieOfAnswer(await use(expired.token))).toEqual([]);
    expect(Date.parse((await endOf(expired.fingerprint))!)).toBeLessThan(Date.now());

    const gone = await session();
    await env.DB.prepare("DELETE FROM sessions WHERE fingerprint = ?").bind(gone.fingerprint).run();
    expect(cookieOfAnswer(await use(gone.token))).toEqual([]);
    expect(await endOf(gone.fingerprint)).toBeNull();

    const suspended = await session();
    await setEnd(suspended.fingerprint, Date.now() + 5 * DAY);
    const before = await endOf(suspended.fingerprint);
    await env.DB.prepare("UPDATE accounts SET suspended_at = ? WHERE id = ?").bind(new Date().toISOString(), suspended.accountId).run();
    const response = await use(suspended.token);
    expect(response.status).toBe(401);
    expect(cookieOfAnswer(response)).toEqual([]);
    expect(await endOf(suspended.fingerprint)).toBe(before);
  });

  it("leaves sign-out as it is: the session is gone and only the clearing cookie is sent", async () => {
    const mine = await session();
    await setEnd(mine.fingerprint, Date.now() + 5 * DAY);
    const me = await (await use(mine.token)).json<{ csrf: string }>();
    await setEnd(mine.fingerprint, Date.now() + 5 * DAY);
    const out = await get("/auth/sign-out", { cookie: `__Host-session=${mine.token}`, origin: APP, "content-type": "application/x-www-form-urlencoded" }, { method: "POST", body: `csrf=${me.csrf}` });
    expect(out.status).toBe(303);
    expect(cookieOfAnswer(out)).toHaveLength(1);
    expect(cookieOfAnswer(out)[0]).toContain("Max-Age=0");
    expect(await endOf(mine.fingerprint)).toBeNull();
    expect((await use(mine.token)).status).toBe(401);
  });

  it("keeps the frame address and files out of it", async () => {
    const mine = await session();
    await setEnd(mine.fingerprint, Date.now() + 5 * DAY);
    const before = await endOf(mine.fingerprint);
    for (const path of [`/_frame/pages/${ID}?v=1`, "/favicon.svg", "/app.css", "/_app/assets/none.js"]) {
      expect(cookieOfAnswer(await use(mine.token, path)), path).toEqual([]);
    }
    expect(await endOf(mine.fingerprint)).toBe(before);
  });
});
