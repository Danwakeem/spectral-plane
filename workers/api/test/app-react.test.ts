// The React app's adapter (T-0107, R-0018 §5): the shell and its policy, the built files, and the session-only JSON
// routes under /_api/. One group per line of the task's threat model. A session is made with the core's own sign-in; pages are
// published over HTTP with the keys of the accounts.
import { readSession, signIn } from "@spectral/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { SKELETON_CSS } from "../src/app-style";
import { artifactStore } from "../src/store";
import { call, env, headers, httpPublish, KEY, linkIdOf, META, migrate, publicNewPages } from "./helpers";

const APP = "https://app.speck.page";
const FOUNDER = "founder-test-key";
// The policies, written out: a change to them is a change to a boundary and must change these lines too.
const JSON_POLICY = "default-src 'none'; frame-ancestors 'none'";
const ASSET_POLICY = "default-src 'none'";
const shellPolicy = (nonce: string) =>
  `default-src 'none'; script-src 'self'; style-src 'self' 'nonce-${nonce}'; font-src 'self'; img-src 'self'; connect-src 'self'; frame-src ${APP}/_frame/; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'`;
const page = (title: string) => ({ title, html: `<!doctype html>${META}<p>${title}</p>` });

beforeAll(migrate);
beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM comment_changes"),
    env.DB.prepare("DELETE FROM comments"),
    env.DB.prepare("DELETE FROM comment_threads"),
    env.DB.prepare("DELETE FROM takedowns"),
    env.DB.prepare("DELETE FROM links"),
    env.DB.prepare("DELETE FROM versions"),
    env.DB.prepare("DELETE FROM artifacts"),
    env.DB.prepare("DELETE FROM sessions"),
  ]);
});
afterEach(() => vi.restoreAllMocks());

const post = (path: string, body: unknown, key: string) =>
  call(path, { method: "POST", headers: headers(key, { "Content-Type": "application/json" }), body: JSON.stringify(body) });

interface Person { accountId: string; key: string; token: string; csrf: string }
let nextGithub = 7000;
async function person(): Promise<Person> {
  const githubId = nextGithub++;
  const made = await (await post("/v1/accounts", {}, FOUNDER)).json<{ accountId: string; key: string }>();
  await env.DB.prepare("UPDATE accounts SET github_id = ?, github_login = 'someone' WHERE id = ?").bind(githubId, made.accountId).run();
  await publicNewPages(made.accountId);
  const ctx = { principal: null, store: artifactStore(env), now: new Date() };
  const signed = await signIn({ provider: "github", subject: String(githubId), name: "someone" }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  const read = await readSession({ token: signed.value.token }, ctx);
  if (!read.ok) throw new Error("session");
  return { accountId: made.accountId, key: made.key, token: signed.value.token, csrf: read.value.csrf };
}
async function publish(title: string, key: string) {
  const response = await httpPublish(page(title), key);
  expect(response.status).toBe(201);
  const body = await response.json<{ artifactId: string; viewUrl: string }>();
  return { artifactId: body.artifactId, link: linkIdOf(body.viewUrl), viewUrl: body.viewUrl };
}

/** A request to the app's host, straight to the Worker. */
const app = (path: string, init: RequestInit & { token?: string | null } = {}) => {
  const { token, ...rest } = init;
  const request = new Request(APP + path, { redirect: "manual", ...rest });
  if (token) request.headers.set("Cookie", `__Host-session=${token}`);
  return worker.fetch(request as never, env);
};
/** Every JSON answer: the JSON policy, never cached, no cookie set, no CORS header. */
async function api(path: string, init: RequestInit & { token?: string | null } = {}) {
  const response = await app(path, init);
  expect(response.headers.get("content-security-policy"), path).toBe(JSON_POLICY);
  expect(response.headers.get("cache-control"), path).toBe("no-store");
  expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  expect(response.headers.get("content-type")).toBe("application/json; charset=utf-8");
  expect([...response.headers.keys()].filter((h) => h.startsWith("access-control-") || h === "set-cookie"), path).toEqual([]);
  return { status: response.status, body: (await response.json()) as any };
}
const change = (path: string, p: { token: string | null; csrf?: unknown; origin?: string | null; type?: string; fields?: Record<string, unknown>; extra?: Record<string, string>; raw?: string }) =>
  api(path, {
    method: "POST",
    token: p.token,
    headers: { "Content-Type": p.type ?? "application/json", ...(p.origin === null ? {} : { Origin: p.origin ?? APP }), ...p.extra },
    body: p.raw ?? JSON.stringify({ ...(p.csrf === undefined ? {} : { csrf: p.csrf }), ...p.fields }),
  });
const archive = (p: Person, artifactId: string, over: Partial<Parameters<typeof change>[1]> = {}) =>
  change("/_api/pages/take-down", { token: p.token, csrf: p.csrf, fields: { artifactId }, ...over });
const restore = (p: Person, artifactId: string, takedownId: unknown, over: Partial<Parameters<typeof change>[1]> = {}) =>
  change("/_api/pages/put-back", { token: p.token, csrf: p.csrf, fields: { artifactId, takedownId }, ...over });
const live = async (artifactId: string) =>
  (await env.DB.prepare("SELECT EXISTS (SELECT 1 FROM links WHERE artifact_id = ? AND revoked_at IS NULL) AS live").bind(artifactId).first<{ live: number }>())!.live === 1;
const takedownRows = async () => (await env.DB.prepare("SELECT COUNT(*) AS n FROM takedowns").first<{ n: number }>())!.n;

describe("the shell and the built files", () => {
  it("sends no session to the home page, and a session the shell with the policy, a fresh nonce, and nothing inline", async () => {
    const a = await person();
    for (const path of ["/pages", "/access", "/account"]) {
      const out = await app(path);
      expect(out.status, path).toBe(303);
      expect(out.headers.get("location"), path).toBe("/");
    }
    const one = await app("/pages", { token: a.token });
    const two = await app("/pages", { token: a.token });
    expect(one.status).toBe(200);
    const text = await one.text();
    const nonce = /<meta name="style-nonce" content="([0-9a-f]{64})">/.exec(text)![1]!;
    expect(one.headers.get("content-security-policy")).toBe(shellPolicy(nonce));
    expect(nonce).not.toBe(/content="([0-9a-f]{64})"/.exec(await two.text())![1]);
    // Nothing loose, and the one address in it is the frame directive's (T-0119): the app's own frame addresses.
    expect(one.headers.get("content-security-policy")!.replace(`frame-src ${APP}/_frame/; `, "")).not.toMatch(/unsafe-|\*|https?:/);
    expect(one.headers.get("cache-control")).toBe("no-store");
    expect(one.headers.get("referrer-policy")).toBe("no-referrer");
    expect(one.headers.get("x-content-type-options")).toBe("nosniff");
    expect(text).toContain('<meta name="referrer" content="same-origin">');
    // One module script from our own path, a style sheet from it, and no inline script, style, handler or data.
    expect([...text.matchAll(/<script\b[^>]*>/g)].map((m) => m[0])).toEqual([expect.stringMatching(/^<script type="module" src="\/_app\/assets\/index-[A-Za-z0-9_-]+\.js">$/)]);
    expect(text).not.toMatch(/<script[^>]*>[^<]/);
    // The one <style> is the skeleton's sheet (T-0125), under this answer's nonce; no style attribute, no handler.
    expect([...text.matchAll(/<style\b[^>]*>/gi)].map((m) => m[0])).toEqual([`<style nonce="${nonce}">`]);
    expect(text).toContain(`<style nonce="${nonce}">${SKELETON_CSS}</style>`);
    expect(text).not.toMatch(/\sstyle=|\son[a-z]+=/i);
    expect(text).toContain('<div id="root"><div class="sk sk-shell sk-pages" aria-busy="true">');
    expect(text).not.toContain(a.csrf);
    expect(text).not.toContain(a.accountId);
  });
  it("serves a space's own screen (/spaces/<id>) as the shell with the same policy as /pages, sends no session home keeping the way back, and serves nothing for a bad form (T-0221)", async () => {
    const a = await person();
    const id = "01a27cc6-8a49-4681-adac-468b80dd13f5";
    const shell = await app(`/spaces/${id}`, { token: a.token });
    const nonce = /<meta name="style-nonce" content="([0-9a-f]{64})">/.exec(await shell.text())![1]!;
    expect([shell.status, shell.headers.get("content-security-policy"), shell.headers.get("cache-control")]).toEqual([200, shellPolicy(nonce), "no-store"]);
    const signedOut = await app(`/spaces/${id}`);
    expect([signedOut.status, signedOut.headers.get("location")]).toEqual([303, "/"]);
    expect(atob(signedOut.headers.getSetCookie()[0]!.split(";")[0]!.split("=")[1]!.replaceAll("-", "+").replaceAll("_", "/"))).toBe(`space=${id}`);
    for (const bad of ["/spaces/abc", "/spaces/", "/spaces", `/spaces/${id.toUpperCase()}`, `/spaces/${id}/x`]) expect((await app(bad, { token: a.token })).status, bad).not.toBe(200);
  });

  it("paints the first frame in the look cookie's mode and theme, and ignores any other value (T-0194)", async () => {
    const a = await person();
    const html = async (path: string, look: string | null) => {
      const request = new Request(APP + path, { redirect: "manual" });
      request.headers.set("Cookie", [look === null ? "" : `spectral-look=${look}`, path === "/" ? "" : `__Host-session=${a.token}`].filter(Boolean).join("; "));
      const out = await worker.fetch(request as never, env);
      expect(out.status, look ?? "none").toBe(200);
      expect(out.headers.get("cache-control")).toBe("no-store");
      return { text: await out.text(), out };
    };
    const open = (text: string) => /<html [^>]*>/.exec(text)![0];
    expect(open((await html("/pages", null)).text)).toBe('<html lang="en">');
    expect(open((await html("/pages", "dark.normal")).text)).toBe('<html lang="en" class="dark" data-mode="dark" data-theme="normal">');
    expect(open((await html("/pages", "light.arcade")).text)).toBe('<html lang="en" data-mode="light" data-theme="arcade">');
    expect(open((await html("/pages", "dark.arcade")).text)).toBe('<html lang="en" class="dark" data-mode="dark" data-theme="arcade">');
    // Follow the device: nothing forces a mode.
    expect(open((await html("/pages", "system.normal")).text)).toBe('<html lang="en" data-mode="system" data-theme="normal">');
    // The server-rendered pages follow the mode (and carry the theme's name, which their sheet does not use).
    const home = await html("/", "dark.arcade");
    expect(open(home.text)).toBe('<html lang="en" class="dark" data-mode="dark" data-theme="arcade">');
    expect(home.out.headers.get("vary")).toBe("Cookie");
    expect((await html("/pages", "dark.normal")).out.headers.get("content-security-policy")).toMatch(/^default-src 'none'; script-src 'self'/);
    // A value outside the closed list changes nothing and is nowhere in the answer.
    for (const hostile of ['"><script>alert(1)</script>', "dark.normal.x", "DARK.normal", "dark", "dark.normal" + "a".repeat(5000), "dark.normal; spectral-look=light.normal"]) {
      for (const path of ["/pages", "/"]) {
        const { text } = await html(path, hostile);
        expect(open(text), hostile.slice(0, 20)).toBe('<html lang="en">');
        expect(text).not.toContain("alert(1)");
        expect(text).not.toContain("aaaaaaaa");
      }
    }
    // Twice in one request is ambiguous, and so no cookie.
    const twice = new Request(APP + "/", { headers: { Cookie: "spectral-look=dark.normal; spectral-look=light.normal" } });
    expect(open(await (await worker.fetch(twice as never, env)).text())).toBe('<html lang="en">');
    expect(SKELETON_CSS).toContain(':root[data-mode="dark"] .sk-shell');
  });

  it("serves the files named by the shell under their own path, immutable, and nothing else", async () => {
    const a = await person();
    const text = await (await app("/pages", { token: a.token })).text();
    for (const address of [/src="(\/_app\/assets\/[^"]+)"/, /href="(\/_app\/assets\/[^"]+)"/].map((r) => r.exec(text)![1]!)) {
      const r = await app(address);
      expect(r.status, address).toBe(200);
      expect(r.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
      expect(r.headers.get("content-security-policy")).toBe(ASSET_POLICY);
      expect(r.headers.get("cross-origin-resource-policy")).toBe("same-origin");
      expect(r.headers.get("x-content-type-options")).toBe("nosniff");
      expect([...r.headers.keys()].filter((h) => h.startsWith("access-control-") || h === "set-cookie")).toEqual([]);
      expect((await r.arrayBuffer()).byteLength).toBeGreaterThan(100);
    }
    // Not the index file, the manifest, other paths of the directory, a sibling of the folder, or anything off the host.
    for (const path of ["/_app/index.html", "/_app/.vite/manifest.json", "/_app/assets/", "/_app/assets/nope.js", "/_app/assets/..%2Findex.html", "/_app/assets/a/b.js", "/index.html", "/assets/index.html"]) {
      expect((await app(path)).status, path).toBe(404);
    }
    expect((await app(/src="([^"]+)"/.exec(text)![1]!, { method: "POST", body: "x" })).status).toBe(404);
    // On any other host these paths are unknown too.
    const other = await worker.fetch(new Request("https://spectral-api.example.workers.dev/_app/assets/x.js") as never, env);
    expect(other.status).toBe(404);
    expect((await call("/_api/session")).status).toBe(404);
  });
  it("leaves every server-rendered page its old policy, byte for byte", async () => {
    const a = await person();
    const OLD = "default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
    // `/keys` and `/next/…` answer a redirect, which carries the same set.
    for (const path of ["/", "/keys", "/next/pages", "/app.css", "/nothing-here", "/next/nothing-here"]) {
      expect((await app(path, { token: a.token })).headers.get("content-security-policy"), path).toBe(OLD);
    }
  });
  it("sends the old addresses to the screens' main addresses with their query, and a visitor with no session home, as /pages always did", async () => {
    const a = await person();
    const to = async (path: string, token: string | null) => {
      const r = await app(path, { token });
      expect(r.status, path).toBe(303);
      expect(await r.text(), path).toBe("");
      return r.headers.get("location");
    };
    expect(await to("/next/pages", a.token)).toBe("/pages");
    expect(await to("/next/access", a.token)).toBe("/access");
    expect(await to("/next/account", a.token)).toBe("/account");
    expect(await to("/next/pages?q=hello%20world", a.token)).toBe("/pages?q=hello%20world");
    expect(await to("/keys", a.token)).toBe("/access");
    expect(await to("/keys?done=held", a.token)).toBe("/access?done=held");
    // The target is a fixed path: nothing in the request picks another, whatever the query holds.
    expect(await to("/next/pages?q=%0d%0aLocation:%20https://evil.example", a.token)).toBe("/pages?q=%0d%0aLocation:%20https://evil.example");
    expect(await to("/keys?x=https://evil.example//", a.token)).toBe("/access?x=https://evil.example//");
    for (const path of ["/next", "/next/", "/next/nothing-here", "/next/pages/", "/next//evil.example"]) expect(await to(path, a.token), path).toBe("/pages");
    // No session: home, for every one of them (`/next/…` and `/keys` answered so before this change).
    for (const path of ["/next", "/next/pages", "/next/access", "/next/account?x=1", "/next/nothing-here", "/keys", "/keys?done=held"]) expect(await to(path, null), path).toBe("/");
    expect(await to("/keys", "0".repeat(64))).toBe("/");
    // Only a GET moves. POST /keys is the server-rendered step that shows a key once; the rest are unknown routes.
    for (const path of ["/next/pages", "/pages", "/access", "/account"]) {
      expect((await app(path, { method: "POST", token: a.token, headers: { Origin: APP }, body: "x" })).status, path).toBe(404);
    }
  });
  it("serves the planet as the app's icon: the SVG and the ICO, public, from its own origin, under a policy that allows nothing", async () => {
    for (const [path, type] of [["/favicon.svg", "image/svg+xml"], ["/favicon.ico", "image/x-icon"]] as const) {
      const r = await app(path);
      expect(r.status, path).toBe(200);
      expect(r.headers.get("content-type")).toBe(type);
      expect(r.headers.get("content-security-policy")).toBe(ASSET_POLICY);
      expect(r.headers.get("x-content-type-options")).toBe("nosniff");
      expect(r.headers.get("cross-origin-resource-policy")).toBe("same-origin");
      expect(r.headers.get("cache-control")).toBe("public, max-age=86400");
      expect([...r.headers.keys()].filter((h) => h.startsWith("access-control-") || h === "set-cookie")).toEqual([]);
      const bytes = new Uint8Array(await r.arrayBuffer());
      expect(bytes.byteLength).toBeGreaterThan(200);
      if (path === "/favicon.ico") {
        // An ICO: reserved 0, type 1, three images, the first of them a PNG.
        expect([...bytes.slice(0, 6)]).toEqual([0, 0, 1, 0, 3, 0]);
        expect([...bytes.slice(54, 58)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
      } else {
        const svg = new TextDecoder().decode(bytes);
        expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="/);
        // A drawing and nothing else: no script, no handler, no outside address, no style.
        expect(svg).not.toMatch(/<script|\son[a-z]+=|https?:\/\/(?!www\.w3\.org)|<style|\sstyle=|<image|foreignObject/i);
      }
      expect((await app(path, { method: "HEAD" })).status).toBe(200);
      expect((await app(path, { method: "POST", body: "x" })).status).toBe(404);
    }
    // On any other host these are unknown routes, as every address of the app is.
    expect((await worker.fetch(new Request("https://spectral-api.example.workers.dev/favicon.svg") as never, env)).status).toBe(404);
  });
  it("links the icon from the shell and from every server-rendered page", async () => {
    const a = await person();
    const links = '<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="icon" href="/favicon.ico" sizes="48x48">';
    for (const [path, token] of [["/pages", a.token], ["/access", a.token], ["/account", a.token], ["/", null], ["/nothing-here", null]] as const) {
      expect(await (await app(path, { token })).text(), path).toContain(links);
    }
  });
});

describe("GET /_api/session and /_api/pages", () => {
  it("answers the name, a picture address and the form token, and refuses without a session", async () => {
    const a = await person();
    const s = await api("/_api/session", { token: a.token });
    expect(s).toEqual({ status: 200, body: { name: "someone", picture: null, csrf: a.csrf } });
    expect(await api("/_api/session")).toEqual({ status: 401, body: { error: { code: "unauthorized" } } });
    expect(await api("/_api/session", { token: "0".repeat(64) })).toEqual({ status: 401, body: { error: { code: "unauthorized" } } });
    // Another method is an unknown route, as for any other address of the app.
    expect((await app("/_api/session", { token: a.token, method: "POST", headers: { Origin: APP, "Content-Type": "application/json" }, body: "{}" })).status).toBe(404);
    expect((await app("/_api/pages/take-down", { token: a.token })).status).toBe(404);
  });
  it("lists the person's own pages only, newest first, with what a card needs, and never a key", async () => {
    const a = await person();
    const b = await person();
    const first = await publish("first <i>page</i>", a.key);
    const second = await publish("second page", a.key);
    await publish("not yours", b.key);
    expect((await post(`/v1/artifacts/${second.artifactId}/versions`, { baseVersion: 1, ...page("second page v2") }, a.key)).status).toBe(201);
    const t = await api("/_api/pages", { token: a.token });
    expect(t.status).toBe(200);
    expect(t.body.pages.map((p: any) => p.title)).toEqual(["second page v2", "first <i>page</i>"]);
    expect(t.body.next).toBeNull();
    expect(t.body.pages[0]).toEqual({
      id: second.artifactId,
      title: "second page v2",
      version: 2,
      createdAt: expect.stringMatching(/^\d{4}-/),
      updatedAt: expect.stringMatching(/^\d{4}-/),
      state: "published",
      openUrl: second.viewUrl,
      putBackId: null,
      openComments: 0,
      folderId: null,
      pinnedAt: null,
      visibility: "public",
      visitorsCanChange: false,
    });
    expect(Object.keys(t.body.pages[0]).sort()).toEqual(["createdAt", "folderId", "id", "openComments", "openUrl", "pinnedAt", "putBackId", "state", "title", "updatedAt", "version", "visibility", "visitorsCanChange"]);
    expect(first.artifactId).toBe(t.body.pages[1].id);
    const text = JSON.stringify(t.body);
    for (const secret of [a.key, b.key, a.token, a.csrf, "test-publish-key", "e2e-publish-key", FOUNDER]) expect(text).not.toContain(secret);
    expect(await api("/_api/pages")).toEqual({ status: 401, body: { error: { code: "unauthorized" } } });
  });
  it("is 50 a page with a cursor, and refuses one it did not give", async () => {
    const a = await person();
    for (let i = 0; i < 52; i++) await publish(`p${String(i).padStart(2, "0")}`, a.key);
    const one = await api("/_api/pages", { token: a.token });
    expect(one.body.pages).toHaveLength(50);
    const two = await api(`/_api/pages?before=${encodeURIComponent(one.body.next)}`, { token: a.token });
    expect(two.body.pages.map((p: any) => p.title)).toEqual(["p01", "p00"]);
    expect(two.body.next).toBeNull();
    expect((await api("/_api/pages?before=nonsense", { token: a.token })).status).toBe(400);
  });
  it("counts open comment threads and shows archived and removed states", async () => {
    const a = await person();
    const open = await publish("open", a.key);
    const down = await publish("down", a.key);
    const removed = await publish("removed", a.key);
    const add = async (id: string, text: string) => (await (await post(`/v1/artifacts/${id}/comments`, { version: 1, text }, a.key)).json<{ threadId: string }>()).threadId;
    await add(open.artifactId, "one");
    const second = await add(open.artifactId, "two");
    await add(open.artifactId, "three");
    expect((await post(`/v1/artifacts/${open.artifactId}/comments/${second}/resolve`, {}, a.key)).status).toBeLessThan(300);
    expect((await post(`/v1/artifacts/${down.artifactId}/take-down`, {}, a.key)).status).toBe(201);
    expect((await post(`/v1/artifacts/${removed.artifactId}/take-down`, {}, FOUNDER)).status).toBe(201);
    const byTitle = Object.fromEntries((await api("/_api/pages", { token: a.token })).body.pages.map((p: any) => [p.title, p]));
    expect(byTitle.open).toMatchObject({ state: "published", openComments: 2 });
    expect(byTitle.down).toMatchObject({ state: "archived", openUrl: null, putBackId: expect.any(Number) });
    expect(byTitle.removed).toMatchObject({ state: "removed", openUrl: null, putBackId: null });
  });
});

describe("POST /_api/pages/take-down and /_api/pages/put-back", () => {
  it("archives and restores the person's own page, as take-down and put-back do on the public page", async () => {
    const a = await person();
    const mine = await publish("mine", a.key);
    expect((await app(new URL(mine.viewUrl).pathname)).status).toBeDefined();
    const down = await archive(a, mine.artifactId);
    expect(down).toEqual({ status: 200, body: { ok: true } });
    expect(await live(mine.artifactId)).toBe(false);
    const listed = (await api("/_api/pages", { token: a.token })).body.pages[0];
    expect(listed).toMatchObject({ state: "archived", openUrl: null });
    expect(await restore(a, mine.artifactId, listed.putBackId)).toEqual({ status: 200, body: { ok: true } });
    expect(await live(mine.artifactId)).toBe(true);
    // The same take-down the agent's own key makes: one more row each time.
    expect(await takedownRows()).toBe(1);
  });
  it("refuses every request that is not exactly the app's own, and changes nothing", async () => {
    const a = await person();
    const mine = await publish("mine", a.key);
    const refused = async (p: Parameters<typeof change>[1], status = 403, code = "refused") => {
      expect(await change("/_api/pages/take-down", { fields: { artifactId: mine.artifactId }, ...p })).toEqual({ status, body: { error: { code } } });
      expect(await live(mine.artifactId)).toBe(true);
      expect(await takedownRows()).toBe(0);
    };
    await refused({ token: null, csrf: a.csrf }, 401, "unauthorized");
    await refused({ token: a.token, csrf: a.csrf, origin: null });
    await refused({ token: a.token, csrf: a.csrf, origin: "https://speck.page" });
    await refused({ token: a.token, csrf: a.csrf, origin: "https://app.speck.page.evil.example" });
    await refused({ token: a.token, csrf: a.csrf, origin: "null" });
    await refused({ token: a.token, csrf: a.csrf, type: "application/x-www-form-urlencoded", raw: `csrf=${a.csrf}&artifactId=${mine.artifactId}` });
    await refused({ token: a.token, csrf: a.csrf, type: "text/plain", raw: JSON.stringify({ csrf: a.csrf, artifactId: mine.artifactId }) });
    await refused({ token: a.token, csrf: a.csrf, type: "application/json; charset=utf-8" });
    await refused({ token: a.token, csrf: a.csrf, extra: { "Sec-Fetch-Site": "same-site" } });
    await refused({ token: a.token, csrf: a.csrf, extra: { "Sec-Fetch-Site": "cross-site" } });
    await refused({ token: a.token, csrf: a.csrf, extra: { Authorization: `Bearer ${a.key}` } });
    await refused({ token: a.token, csrf: a.csrf, raw: "{not json" });
    await refused({ token: a.token, csrf: a.csrf, raw: "[]" });
    await refused({ token: a.token, csrf: a.csrf, raw: `{"csrf":"${a.csrf}","artifactId":"${mine.artifactId}","artifactId":"x"}` });
    await refused({ token: a.token, csrf: a.csrf, raw: JSON.stringify({ csrf: a.csrf, artifactId: mine.artifactId, pad: "x".repeat(3000) }) });
    // A valid session and a missing or wrong token.
    await refused({ token: a.token }, 403);
    await refused({ token: a.token, csrf: "" }, 403);
    await refused({ token: a.token, csrf: "0".repeat(64) }, 403);
    await refused({ token: a.token, csrf: 7 }, 403);
    await refused({ token: a.token, csrf: [a.csrf] }, 403);
    // A session that is gone, with everything else right: signed out.
    expect(await change("/_api/pages/take-down", { token: "0".repeat(64), csrf: a.csrf, fields: { artifactId: mine.artifactId } })).toEqual({ status: 401, body: { error: { code: "unauthorized" } } });
  });
  it("refuses an Authorization header alone, with no session, and the person's key as a bearer", async () => {
    const a = await person();
    const mine = await publish("mine", a.key);
    for (const path of ["/_api/pages", "/_api/session"]) {
      expect((await api(path, { headers: { Authorization: `Bearer ${a.key}` } })).status).toBe(403);
      expect((await api(path, { token: a.token, headers: { Authorization: `Bearer ${a.key}` } })).status).toBe(403);
    }
    const r = await api("/_api/pages/take-down", { method: "POST", headers: { Authorization: `Bearer ${a.key}`, "Content-Type": "application/json", Origin: APP }, body: JSON.stringify({ artifactId: mine.artifactId, csrf: a.csrf }) });
    expect(r.status).toBe(403);
    expect(await live(mine.artifactId)).toBe(true);
  });
  it("does not let a session reach another account's page, and does not say whether it exists", async () => {
    const a = await person();
    const b = await person();
    const theirs = await publish("theirs", b.key);
    expect(await archive(a, theirs.artifactId)).toEqual({ status: 404, body: { error: { code: "not_found" } } });
    expect(await archive(a, "0".repeat(26))).toEqual({ status: 404, body: { error: { code: "not_found" } } });
    expect(await live(theirs.artifactId)).toBe(true);
    expect((await archive(b, theirs.artifactId)).status).toBe(200);
    const row = (await env.DB.prepare("SELECT id FROM takedowns").first<{ id: number }>())!;
    expect(await restore(a, theirs.artifactId, row.id)).toEqual({ status: 404, body: { error: { code: "not_found" } } });
    expect(await live(theirs.artifactId)).toBe(false);
    expect(JSON.stringify((await api("/_api/pages", { token: a.token })).body)).not.toContain("theirs");
  });
  it("does not undo the founder's take-down, and refuses a stale or malformed receipt", async () => {
    const a = await person();
    const mine = await publish("mine", a.key);
    expect((await post(`/v1/artifacts/${mine.artifactId}/take-down`, {}, FOUNDER)).status).toBe(201);
    const row = (await env.DB.prepare("SELECT id FROM takedowns").first<{ id: number }>())!;
    expect(await restore(a, mine.artifactId, row.id)).toEqual({ status: 409, body: { error: { code: "taken_down_by_founder" } } });
    expect(await live(mine.artifactId)).toBe(false);
    const other = await publish("other", a.key);
    expect((await archive(a, other.artifactId)).status).toBe(200);
    const id = (await env.DB.prepare("SELECT id FROM takedowns WHERE artifact_id = ?").bind(other.artifactId).first<{ id: number }>())!.id;
    expect((await restore(a, other.artifactId, id + 100)).status).toBe(409);
    for (const bad of ["x", 0, -1, 1.5, null, "1e3"]) expect((await restore(a, other.artifactId, bad)).status, String(bad)).toBeGreaterThanOrEqual(400);
    expect(await live(other.artifactId)).toBe(false);
    expect((await restore(a, other.artifactId, id)).status).toBe(200);
    // A second archive of a page already archived is the core's own answer, not a new row.
    expect((await archive(a, other.artifactId)).status).toBe(200);
  });
  it("answers with fixed words and no text of the request, and sets no cookie", async () => {
    const a = await person();
    const r = await archive(a, "<script>alert(1)</script>");
    expect(r.status).toBe(404);
    expect(JSON.stringify(r.body)).toBe('{"error":{"code":"not_found"}}');
  });
});

// T-0196: one request for the bulk bar. The core does each page by the single-page capability, so every group compares with what the single route answers.
describe("POST /_api/pages/bulk", () => {
  const bulk = (p: Person, action: unknown, items: unknown, over: Partial<Parameters<typeof change>[1]> = {}) =>
    change("/_api/pages/bulk", { token: p.token, csrf: p.csrf, fields: { action, items }, ...over });
  const ids = (list: { artifactId: string }[]) => list.map((x) => ({ artifactId: x.artifactId }));
  const answers = (r: { body: any }) => r.body.results.map((x: any) => (x.ok ? "ok" : x.code));
  const share = (artifactId: string, who: Person, role: "view" | "edit", by: Person) =>
    env.DB.prepare("INSERT INTO page_grants (artifact_id, grantee_kind, grantee_id, role, granted_by, created_at) VALUES (?, 'account', ?, ?, ?, ?)").bind(artifactId, who.accountId, role, by.accountId, new Date().toISOString()).run();
  const UNKNOWN = "11111111-2222-4333-8444-555555555555";

  it("archives each page as the single action does: own done, another's, shared (viewer or editor), unknown and malformed answer not found, a duplicate once", async () => {
    await env.DB.prepare("DELETE FROM page_grants").run();
    const a = await person();
    const b = await person();
    const one = await publish("one", a.key);
    const two = await publish("two", a.key);
    const theirs = await publish("theirs", b.key);
    const viewed = await publish("viewed", b.key);
    const edited = await publish("edited", b.key);
    await share(viewed.artifactId, a, "view", b);
    await share(edited.artifactId, a, "edit", b);
    const r = await bulk(a, "archive", [...ids([one, theirs, viewed, edited]), { artifactId: UNKNOWN }, { artifactId: "<x>" }, {}, ...ids([one, two])]);
    expect(r.status).toBe(200);
    expect(answers(r)).toEqual(["ok", "not_found", "not_found", "not_found", "not_found", "not_found", "invalid_request", "ok"]);
    expect(r.body.results.map((x: any) => x.artifactId)).toEqual([one.artifactId, theirs.artifactId, viewed.artifactId, edited.artifactId, UNKNOWN, null, null, two.artifactId]);
    // No text of the request comes back, and only what the single action says.
    expect(JSON.stringify(r.body)).not.toContain("<x>");
    expect([await live(one.artifactId), await live(two.artifactId)]).toEqual([false, false]);
    for (const p of [theirs, viewed, edited]) expect(await live(p.artifactId)).toBe(true);
    expect(await takedownRows()).toBe(2);
    // What the single route answers for the same pages is what the list said.
    for (const p of [theirs, viewed, edited]) expect((await archive(a, p.artifactId)).status).toBe(404);
  });
  it("restores as put-back does: never a founder's take-down, never a stale receipt, never another's page", async () => {
    const a = await person();
    const b = await person();
    const mine = await publish("mine", a.key);
    const founder = await publish("founder", a.key);
    const stale = await publish("stale", a.key);
    const theirs = await publish("theirs", b.key);
    for (const p of [mine, stale]) expect((await archive(a, p.artifactId)).status).toBe(200);
    expect((await archive(b, theirs.artifactId)).status).toBe(200);
    expect((await post(`/v1/artifacts/${founder.artifactId}/take-down`, {}, FOUNDER)).status).toBe(201);
    const receipt = async (id: string) => (await env.DB.prepare("SELECT id FROM takedowns WHERE artifact_id = ?").bind(id).first<{ id: number }>())!.id;
    const r = await bulk(a, "restore", [
      { artifactId: mine.artifactId, takedownId: await receipt(mine.artifactId) },
      { artifactId: founder.artifactId, takedownId: await receipt(founder.artifactId) },
      { artifactId: stale.artifactId, takedownId: (await receipt(stale.artifactId)) + 100 },
      { artifactId: theirs.artifactId, takedownId: await receipt(theirs.artifactId) },
      { artifactId: UNKNOWN, takedownId: 1 },
    ]);
    expect(answers(r)).toEqual(["ok", "taken_down_by_founder", "conflict", "not_found", "not_found"]);
    expect([await live(mine.artifactId), await live(founder.artifactId), await live(stale.artifactId), await live(theirs.artifactId)]).toEqual([true, false, false, false]);
    // A bulk restore that names a page's founder take-down by another page's receipt, or names none, does nothing either.
    const none = await bulk(a, "restore", [{ artifactId: founder.artifactId }, { artifactId: stale.artifactId, takedownId: "x" }]);
    expect(answers(none).every((x: string) => x !== "ok")).toBe(true);
    expect(await live(founder.artifactId)).toBe(false);
    expect(await live(stale.artifactId)).toBe(false);
  });
  it("makes public, private, pins and unpins as the single routes do, and exposes no taken-down or foreign page", async () => {
    await env.DB.prepare("DELETE FROM page_grants").run();
    const a = await person();
    const b = await person();
    const mine = await publish("mine", a.key);
    const down = await publish("down", a.key);
    const removed = await publish("removed", a.key);
    const theirs = await publish("theirs", b.key);
    const edited = await publish("edited", b.key);
    await share(edited.artifactId, a, "edit", b);
    expect((await archive(a, down.artifactId)).status).toBe(200);
    expect((await post(`/v1/artifacts/${removed.artifactId}/take-down`, {}, FOUNDER)).status).toBe(201);
    const list = [mine, down, removed, theirs, edited];
    const stateOf = async (id: string) => (await api("/_api/pages", { token: (id === theirs.artifactId ? b : a).token })).body.pages.find((x: any) => x.id === id);
    const priv = await bulk(a, "private", ids(list));
    // What the single route answers for each of these pages now, on a copy of the same state, is the same answer.
    const single = async (action: string, id: string) => {
      const r = await change("/_api/pages/visibility", { token: a.token, csrf: a.csrf, fields: { artifactId: id, visibility: action } });
      return r.status === 200 ? "ok" : r.body.error.code;
    };
    expect(answers(priv)).toEqual(await Promise.all(list.map((p) => single("restricted", p.artifactId))));
    expect(answers(priv).slice(3)).toEqual(["not_found", "not_found"]);
    const pub = await bulk(a, "public", ids(list));
    expect(answers(pub)).toEqual(await Promise.all(list.map((p) => single("public", p.artifactId))));
    expect(pub.body.results[3]).toMatchObject({ ok: false, code: "not_found" });
    expect((await stateOf(theirs.artifactId)).visibility).toBe("public");
    // Pages that are down stay unreachable at their links, whichever way the visibility answers.
    expect(await live(down.artifactId)).toBe(false);
    expect(await live(removed.artifactId)).toBe(false);
    expect((await app(new URL(down.viewUrl).pathname)).status).toBe(404);
    expect((await app(new URL(removed.viewUrl).pathname)).status).toBe(404);
    const pinned = await bulk(a, "pin", ids(list));
    expect(answers(pinned).slice(3)).toEqual(["not_found", "not_found"]);
    expect((await stateOf(mine.artifactId)).pinnedAt).not.toBeNull();
    expect((await stateOf(theirs.artifactId)).pinnedAt).toBeNull();
    expect(answers(await bulk(a, "unpin", ids(list))).slice(0, 1)).toEqual(["ok"]);
    expect((await stateOf(mine.artifactId)).pinnedAt).toBeNull();
  });
  it("refuses a list that is empty, too long or malformed, and an unknown action, before changing anything", async () => {
    const a = await person();
    const mine = await publish("mine", a.key);
    const refused = async (action: unknown, items: unknown) => {
      const r = await bulk(a, action, items);
      expect({ status: r.status, code: r.body.error?.code }).toEqual({ status: 400, code: "invalid_request" });
      expect(await live(mine.artifactId)).toBe(true);
    };
    await refused("archive", []);
    await refused("archive", "x");
    await refused("archive", { artifactId: mine.artifactId });
    await refused("delete", [{ artifactId: mine.artifactId }]);
    await refused(undefined, [{ artifactId: mine.artifactId }]);
    // The limit is 50: 51 names, the real page among them, change nothing; 50 are answered one by one.
    await refused("archive", [{ artifactId: mine.artifactId }, ...Array.from({ length: 50 }, () => ({ artifactId: UNKNOWN }))]);
    const fifty = await bulk(a, "archive", Array.from({ length: 50 }, (_, n) => ({ artifactId: n === 0 ? mine.artifactId : `${UNKNOWN.slice(0, -2)}${String(n).padStart(2, "0")}` })));
    expect(fifty.status).toBe(200);
    expect(fifty.body.results).toHaveLength(50);
    expect(answers(fifty)[0]).toBe("ok");
  });
  it("refuses every request that is not exactly the app's own, and changes nothing", async () => {
    const a = await person();
    const mine = await publish("mine", a.key);
    const items = [{ artifactId: mine.artifactId }];
    const refused = async (p: Parameters<typeof change>[1], status = 403, code = "refused") => {
      expect(await change("/_api/pages/bulk", { fields: { action: "archive", items }, ...p })).toEqual({ status, body: { error: { code } } });
      expect(await live(mine.artifactId)).toBe(true);
      expect(await takedownRows()).toBe(0);
    };
    await refused({ token: null, csrf: a.csrf }, 401, "unauthorized");
    await refused({ token: "0".repeat(64), csrf: a.csrf }, 401, "unauthorized");
    await refused({ token: a.token, csrf: a.csrf, origin: null });
    await refused({ token: a.token, csrf: a.csrf, origin: "https://speck.page" });
    await refused({ token: a.token, csrf: a.csrf, origin: "null" });
    await refused({ token: a.token, csrf: a.csrf, type: "text/plain", raw: JSON.stringify({ csrf: a.csrf, action: "archive", items }) });
    await refused({ token: a.token, csrf: a.csrf, extra: { "Sec-Fetch-Site": "cross-site" } });
    await refused({ token: a.token, csrf: a.csrf, extra: { Authorization: `Bearer ${a.key}` } });
    await refused({ token: a.token, csrf: a.csrf, raw: "[]" });
    await refused({ token: a.token, csrf: a.csrf, raw: JSON.stringify({ csrf: a.csrf, action: "archive", items, pad: "x".repeat(9000) }) });
    await refused({ token: a.token });
    await refused({ token: a.token, csrf: "0".repeat(64) });
    // Another person's form token does not work on this session.
    const b = await person();
    await refused({ token: a.token, csrf: b.csrf });
    // No key route and no MCP tool: a key cannot reach it.
    expect((await api("/_api/pages/bulk", { method: "POST", headers: { Authorization: `Bearer ${a.key}`, "Content-Type": "application/json", Origin: APP }, body: JSON.stringify({ csrf: a.csrf, action: "archive", items }) })).status).toBe(403);
  });
  it("when storage fails on one page, that page says unavailable, the others are done, and no page is in a state a single action could not make", async () => {
    const a = await person();
    const [x, y, z] = [await publish("x", a.key), await publish("y", a.key), await publish("z", a.key)];
    let writes = 0;
    const db = new Proxy(env.DB, {
      get: (target, name) =>
        name === "prepare"
          ? (sql: string) => {
              if (sql.startsWith("INSERT INTO page_pins") && ++writes === 2) throw new Error("D1 is not answering");
              return target.prepare(sql);
            }
          : (target as any)[name].bind(target),
    });
    const request = new Request(`${APP}/_api/pages/bulk`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: APP, Cookie: `__Host-session=${a.token}` },
      body: JSON.stringify({ csrf: a.csrf, action: "pin", items: ids([x, y, z]) }),
    });
    const response = await worker.fetch(request as never, { ...env, DB: db } as never);
    expect(response.status).toBe(200);
    expect(answers({ body: await response.json() })).toEqual(["ok", "unavailable", "ok"]);
    const pinned = (await api("/_api/pages", { token: a.token })).body.pages.filter((p: any) => p.pinnedAt !== null).map((p: any) => p.id).sort();
    expect(pinned).toEqual([x.artifactId, z.artifactId].sort());
  });
});
