// The commenting view's server side (R-0019 §4, §5, §8; T-0119): the frame address, the two reads under /_api/, and the shell's
// frame-src. The frame address is the boundary of the task: page html, written by an agent, is served on the app's origin, sandboxed by its
// own header and only to a frame of the app. Every refusal is the app's ordinary unknown-route answer, byte for byte.
import { framePolicy, readSession, signIn } from "@spectral/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CSP, FAVICON_ICO_SOURCE, IMAGE_SOURCE, SDK_SOURCE, STATE_SOURCE } from "../../view/src/header-constants";
import worker from "../src/index";
import { artifactStore } from "../src/store";
import { call, env, headers, httpPublish, KEY, META, migrate } from "./helpers";

const APP = "https://app.speck.page";
const VIEW = "https://speck.page";
const FOUNDER = "founder-test-key";
const JSON_POLICY = "default-src 'none'; frame-ancestors 'none'";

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
let nextGithub = 9100;
async function person(): Promise<Person> {
  const githubId = nextGithub++;
  const made = await (await post("/v1/accounts", {}, FOUNDER)).json<{ accountId: string; key: string }>();
  await env.DB.prepare("UPDATE accounts SET github_id = ?, github_login = 'someone' WHERE id = ?").bind(githubId, made.accountId).run();
  const ctx = { principal: null, store: artifactStore(env), now: new Date() };
  const signed = await signIn({ provider: "github", subject: String(githubId), name: "someone" }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  const read = await readSession({ token: signed.value.token }, ctx);
  if (!read.ok) throw new Error("session");
  return { accountId: made.accountId, key: made.key, token: signed.value.token, csrf: read.value.csrf };
}
/** The page's html carries a marker that would show in any answer that leaked it, and the awkward bytes the frame must pass on unchanged. */
const HTML = `<!doctype html>${META}<h1 id="head">Frame page é中</h1><p>second   spaces\r\nand a CRLF</p><script>1<2&&"</";</script>`;
async function publish(title: string, key: string, html = HTML) {
  const response = await httpPublish({ title, html }, key);
  expect(response.status).toBe(201);
  const body = await response.json<{ artifactId: string }>();
  return body.artifactId;
}

const request = (host: string, path: string, init: RequestInit & { token?: string | null } = {}) => {
  const { token, ...rest } = init;
  const r = new Request(host + path, { redirect: "manual", ...rest });
  if (token) r.headers.set("Cookie", `__Host-session=${token}`);
  return worker.fetch(r as never, env);
};
const app = (path: string, init: RequestInit & { token?: string | null } = {}) => request(APP, path, init);
/** What a browser sends for a frame of the app. */
const FRAMED = { "Sec-Fetch-Dest": "iframe", "Sec-Fetch-Site": "same-origin" };
const frame = (id: string, version: number | string, token: string | null, extra: Record<string, string> = FRAMED, host = APP) =>
  request(host, `/_frame/pages/${id}?v=${version}`, { token, headers: extra });
async function api(path: string, token: string | null, extra: Record<string, string> = {}) {
  const response = await app(path, { token, headers: extra });
  expect(response.headers.get("content-security-policy"), path).toBe(JSON_POLICY);
  expect(response.headers.get("cache-control"), path).toBe("no-store");
  expect([...response.headers.keys()].filter((h) => h.startsWith("access-control-") || h === "set-cookie"), path).toEqual([]);
  return { status: response.status, text: await response.text() };
}
/** Status, headers and body: what "the same answer" means. */
async function shape(response: Response) {
  return { status: response.status, headers: [...response.headers].sort(), body: await response.text() };
}

describe("framePolicy", () => {
  it("is the viewer's policy for the page with exactly three directives changed, built from the imported constant", () => {
    const viewer = CSP.replaceAll(SDK_SOURCE, VIEW + "/_sdk/").replaceAll(STATE_SOURCE, VIEW + "/s/").replaceAll(IMAGE_SOURCE, VIEW + "/i/").split("; ");
    const ours = framePolicy(VIEW).split("; ");
    // The same directives in the same order; the only ones that differ are the three of R-0019 §4.2.
    expect(ours.map((d) => d.split(" ")[0])).toEqual(viewer.map((d) => d.split(" ")[0]));
    const differ = ours.filter((d, i) => d !== viewer[i]);
    expect(differ).toEqual(["connect-src 'none'", `base-uri ${VIEW}/`, "frame-ancestors 'self'"]);
    expect(viewer.filter((d, i) => d !== ours[i])).toEqual([`connect-src ${VIEW}/s/`, "base-uri 'none'", "frame-ancestors 'none'"]);
    // The sandbox is in it, and it is the plain constant, not the live page's (no favicon addresses: T-0117).
    expect(ours[0]).toBe("sandbox allow-scripts");
    expect(CSP).not.toContain(FAVICON_ICO_SOURCE);
    expect(framePolicy(VIEW)).not.toMatch(/favicon|unsafe-eval|\*/);
  });
});

describe("the frame address", () => {
  it("serves the document of the owner's live page to a frame of the app, with exactly this header set, our part at byte 0 and the stored bytes after it", async () => {
    const a = await person();
    const id = await publish("mine", a.key);
    const r = await frame(id, 1, a.token);
    expect(r.status).toBe(200);
    expect([...r.headers].sort()).toEqual(
      [
        ["cache-control", "no-store, no-transform"],
        ["content-security-policy", framePolicy(VIEW)],
        ["content-type", "text/html; charset=utf-8"],
        ["cross-origin-opener-policy", "same-origin"],
        ["permissions-policy", "camera=(), microphone=(), geolocation=(), usb=(), payment=(), clipboard-read=()"],
        ["referrer-policy", "no-referrer"],
        ["x-content-type-options", "nosniff"],
        ["x-robots-tag", "noindex, nofollow"],
      ].sort(),
    );
    const body = await r.text();
    // Ours at byte 0: the doctype, our own <base>, the page's policy as a <meta> (without sandbox and frame-ancestors), the referrer, the frame script.
    expect(body.startsWith(`<!DOCTYPE html><base href="${VIEW}/"><meta http-equiv="Content-Security-Policy" content="`)).toBe(true);
    const meta = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(body)![1]!;
    expect(meta).toContain("base-uri 'none'");
    expect(meta).toContain(`connect-src ${VIEW}/s/`);
    expect(meta).not.toMatch(/sandbox|frame-ancestors/);
    expect(body).toContain('<meta name="referrer" content="no-referrer"><script>');
    // The stored page's bytes come after our part, unchanged, to the last byte.
    expect(body.endsWith(HTML)).toBe(true);
    expect(body.indexOf(HTML)).toBe(body.length - HTML.length);
    expect(body.slice(0, body.length - HTML.length)).not.toContain("Frame page");
    // The look is not inlined (the page loads it from the viewer through <base>), and no key or secret is in it.
    expect(body).not.toMatch(/<style>/);
    for (const secret of [a.key, a.token, a.csrf, KEY, FOUNDER]) expect(body).not.toContain(secret);
  });

  it("is not touched by the look cookie: the frame answer is byte-identical, with the same headers, and no Vary (T-0194)", async () => {
    const a = await person();
    const id = await publish("rooted", a.key, `<!doctype html><html lang="en"><head>${META}</head><body><p>hello</p></body></html>`);
    const plain = await frame(id, 1, a.token);
    expect(plain.status).toBe(200);
    const plainText = await plain.text();
    expect(plainText).toContain('<html lang="en">');
    for (const look of ["dark.arcade", "light.normal", "system.normal"]) {
      const r = await frame(id, 1, null, { ...FRAMED, Cookie: `__Host-session=${a.token}; spectral-look=${look}` });
      expect(await r.text(), look).toBe(plainText);
      expect([...r.headers].sort(), look).toEqual([...plain.headers].sort());
      expect(r.headers.get("vary"), look).toBeNull();
    }
  });
  it("answers a revised page's new version, and refuses the stale one", async () => {
    const a = await person();
    const id = await publish("mine", a.key);
    expect((await post(`/v1/artifacts/${id}/versions`, { baseVersion: 1, title: "mine", html: HTML.replace("Frame page", "Second page") }, a.key)).status).toBe(201);
    const unknown = await shape(await app("/_frame/pages/nothing", { token: a.token, headers: FRAMED }));
    expect(await shape(await frame(id, 1, a.token))).toEqual(unknown);
    const now = await frame(id, 2, a.token);
    expect(now.status).toBe(200);
    expect(await now.text()).toContain("Second page");
  });

  it("refuses with the unknown route's answer, byte for byte, in every way it can be asked wrongly", async () => {
    const a = await person();
    const b = await person();
    const id = await publish("mine", a.key);
    const theirs = await publish("theirs", b.key);
    const removed = await publish("removed", a.key);
    expect((await post(`/v1/artifacts/${removed}/take-down`, {}, FOUNDER)).status).toBe(201);
    const archived = await publish("archived", a.key);
    expect((await post(`/v1/artifacts/${archived}/take-down`, {}, a.key)).status).toBe(201);
    // The app's own answer to an address it does not have.
    const unknown = await shape(await app("/nothing-here", { token: a.token }));
    expect(unknown.status).toBe(404);
    expect(unknown.body).toContain("There is nothing at this address");
    const same = async (label: string, response: Response) => expect(await shape(response), label).toEqual(unknown);

    // The destination and the site: wrong, and each one absent (a browser that sends neither is refused: it fails closed).
    for (const dest of ["document", "frame", "IFRAME", "embed", "object", "empty", ""]) await same(`dest ${dest}`, await frame(id, 1, a.token, { ...FRAMED, "Sec-Fetch-Dest": dest }));
    for (const site of ["cross-site", "same-site", "none", "SAME-ORIGIN", ""]) await same(`site ${site}`, await frame(id, 1, a.token, { ...FRAMED, "Sec-Fetch-Site": site }));
    await same("no dest", await frame(id, 1, a.token, { "Sec-Fetch-Site": "same-origin" }));
    await same("no site", await frame(id, 1, a.token, { "Sec-Fetch-Dest": "iframe" }));
    await same("neither", await frame(id, 1, a.token, {}));
    // The version: stale, ahead, malformed, missing, repeated, or with anything else in the query.
    for (const v of [0, 2, 3, "01", "1.0", "-1", "1e0", " 1", "x", "", "1&v=1", "1&x=1", "1%00"]) await same(`v ${v}`, await frame(id, v, a.token));
    await same("no v", await app(`/_frame/pages/${id}`, { token: a.token, headers: FRAMED }));
    await same("other query", await app(`/_frame/pages/${id}?x=1`, { token: a.token, headers: FRAMED }));
    // Who asks: no session, a session that is gone, a key (alone or beside the session).
    await same("no session", await frame(id, 1, null));
    await same("a session that is gone", await frame(id, 1, "0".repeat(64)));
    await same("a key alone", await frame(id, 1, null, { ...FRAMED, Authorization: `Bearer ${a.key}` }));
    await same("a key beside the session", await frame(id, 1, a.token, { ...FRAMED, Authorization: `Bearer ${a.key}` }));
    // Which page: another account's, an archived one, one removed by the founder, an unknown id, a malformed id.
    await same("another account's", await frame(theirs, 1, a.token));
    await same("archived", await frame(archived, 1, a.token));
    await same("removed", await frame(removed, 1, a.token));
    await same("unknown", await frame("00000000-0000-7000-8000-000000000000", 1, a.token));
    await same("malformed id", await frame("not-an-id", 1, a.token));
    await same("an id of upper case", await frame(id.toUpperCase(), 1, a.token));
    // The method: only GET.
    await same("POST", await app(`/_frame/pages/${id}?v=1`, { method: "POST", token: a.token, headers: { ...FRAMED, Origin: APP, "Content-Type": "application/json" }, body: "{}" }));
    // And the page itself still answers, so none of the above is a broken test.
    expect((await frame(id, 1, a.token)).status).toBe(200);
  });

  it("answers the still form (T-0185) with a policy that runs no script, and refuses it in every way the live address refuses", async () => {
    const a = await person();
    const b = await person();
    const id = await publish("mine", a.key);
    const theirs = await publish("theirs", b.key);
    const removed = await publish("removed", a.key);
    expect((await post(`/v1/artifacts/${removed}/take-down`, {}, FOUNDER)).status).toBe(201);
    const archived = await publish("archived", a.key);
    expect((await post(`/v1/artifacts/${archived}/take-down`, {}, a.key)).status).toBe(201);
    const still = (page: string, version: number | string, token: string | null, extra: Record<string, string> = FRAMED, host = APP) =>
      request(host, `/_frame/pages/${page}?v=${version}&still=1`, { token, headers: extra });
    const ok = await still(id, 1, a.token);
    expect(ok.status).toBe(200);
    const policy = ok.headers.get("content-security-policy")!;
    const directives = policy.split("; ");
    expect(directives).toContain("sandbox");
    expect(policy).not.toContain("allow-");
    expect(directives).toContain("script-src 'none'");
    expect(directives).toContain("frame-ancestors 'self'");
    expect(directives).toContain("frame-src 'none'");
    // Every other header is the live frame's.
    const live = await frame(id, 1, a.token);
    for (const name of ["cache-control", "content-type", "permissions-policy", "referrer-policy", "x-content-type-options", "x-robots-tag"]) expect(ok.headers.get(name), name).toBe(live.headers.get(name));
    // The document says the same in its own <meta>: no script by either.
    const body = await ok.text();
    expect(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(body)![1]).toContain("script-src 'none'");
    expect(body.endsWith(HTML)).toBe(true);

    const unknown = await shape(await app("/nothing-here", { token: a.token }));
    const same = async (label: string, response: Response) => expect(await shape(response), label).toEqual(unknown);
    for (const dest of ["document", "frame", "IFRAME", "embed", "object", "empty", ""]) await same(`dest ${dest}`, await still(id, 1, a.token, { ...FRAMED, "Sec-Fetch-Dest": dest }));
    for (const site of ["cross-site", "same-site", "none", "SAME-ORIGIN", ""]) await same(`site ${site}`, await still(id, 1, a.token, { ...FRAMED, "Sec-Fetch-Site": site }));
    await same("neither", await still(id, 1, a.token, {}));
    for (const v of [0, 2, "01", "x", "", "1&v=1"]) await same(`v ${v}`, await still(id, v, a.token));
    for (const q of ["?still=1", "?still=1&v=1", `?v=1&still=0`, `?v=1&still=`, `?v=1&still=1&x=1`, `?v=1&still=1&still=1`, `?v=1&STILL=1`]) await same(`query ${q}`, await app(`/_frame/pages/${id}${q}`, { token: a.token, headers: FRAMED }));
    await same("no session", await still(id, 1, null));
    await same("a session that is gone", await still(id, 1, "0".repeat(64)));
    await same("a key alone", await still(id, 1, null, { ...FRAMED, Authorization: `Bearer ${a.key}` }));
    await same("a key beside the session", await still(id, 1, a.token, { ...FRAMED, Authorization: `Bearer ${a.key}` }));
    await same("another account's", await still(theirs, 1, a.token));
    await same("archived", await still(archived, 1, a.token));
    await same("removed", await still(removed, 1, a.token));
    await same("unknown", await still("00000000-0000-7000-8000-000000000000", 1, a.token));
    await same("POST", await app(`/_frame/pages/${id}?v=1&still=1`, { method: "POST", token: a.token, headers: { ...FRAMED, Origin: APP, "Content-Type": "application/json" }, body: "{}" }));
    for (const host of ["https://spectral-api.example.workers.dev", VIEW, "https://elsewhere.example"]) {
      const other = await shape(await request(host, "/nothing-here", { token: a.token, headers: FRAMED }));
      expect((await shape(await still(id, 1, a.token, FRAMED, host))).body, host).toBe(other.body);
    }
  });

  it("is served on the app's host only: any other host gives that host's own unknown-route answer", async () => {
    const a = await person();
    const id = await publish("mine", a.key);
    for (const host of ["https://spectral-api.example.workers.dev", VIEW, "https://elsewhere.example"]) {
      const other = await shape(await request(host, "/nothing-here", { token: a.token, headers: FRAMED }));
      const framed = await shape(await frame(id, 1, a.token, FRAMED, host));
      expect(framed.status, host).toBe(404);
      expect(framed.body, host).toBe(other.body);
      expect(framed.body, host).not.toContain("Frame page");
    }
  });

  it("is refused to an account that is suspended: it has no session", async () => {
    const a = await person();
    const id = await publish("mine", a.key);
    expect((await frame(id, 1, a.token)).status).toBe(200);
    await env.DB.prepare("UPDATE accounts SET suspended_at = 'now' WHERE id = ?").bind(a.accountId).run();
    const unknown = await shape(await app("/nothing-here", { token: a.token }));
    expect(await shape(await frame(id, 1, a.token))).toEqual(unknown);
  });
});

describe("GET /_api/pages/<id>/preview and /comments", () => {
  const addThread = async (id: string, key: string, text: string) => (await (await post(`/v1/artifacts/${id}/comments`, { version: 1, text }, key)).json<{ threadId: string }>()).threadId;

  it("answers the owner the page and every thread, resolved ones too, and nothing that is a key or a secret", async () => {
    const a = await person();
    const id = await publish("mine <b>", a.key);
    const one = await addThread(id, a.key, "first note");
    await addThread(id, a.key, "second note");
    expect((await post(`/v1/artifacts/${id}/comments/${one}/resolve`, {}, a.key)).status).toBeLessThan(300);
    const preview = await api(`/_api/pages/${id}/preview`, a.token);
    expect(preview.status).toBe(200);
    expect(JSON.parse(preview.text)).toEqual({ artifactId: id, title: "mine <b>", version: 1, html: HTML });
    const list = await api(`/_api/pages/${id}/comments`, a.token);
    expect(list.status).toBe(200);
    const body = JSON.parse(list.text);
    expect(body).toMatchObject({ artifactId: id, version: 1, threads: [{ number: 1, resolved: true }, { number: 2, resolved: false }] });
    expect(body.threads[0].comments[0]).toMatchObject({ body: "first note", via: expect.any(String), author: { kind: "agent" } });
    for (const text of [preview.text, list.text]) for (const secret of [a.key, a.token, a.csrf, KEY, FOUNDER, "e2e-publish-key"]) expect(text).not.toContain(secret);
  });

  it("refuses without a session, with a key, for another account's page and for an id that is nobody's, and says nothing of which", async () => {
    const a = await person();
    const b = await person();
    const theirs = await publish("theirs", b.key);
    for (const kind of ["preview", "comments"]) {
      const path = (id: string) => `/_api/pages/${id}/${kind}`;
      expect(await api(path(theirs), null)).toEqual({ status: 401, text: '{"error":{"code":"unauthorized"}}' });
      expect(await api(path(theirs), "0".repeat(64))).toEqual({ status: 401, text: '{"error":{"code":"unauthorized"}}' });
      expect(await api(path(theirs), a.token, { Authorization: `Bearer ${a.key}` })).toEqual({ status: 403, text: '{"error":{"code":"refused"}}' });
      expect(await api(path(theirs), null, { Authorization: `Bearer ${b.key}` })).toEqual({ status: 403, text: '{"error":{"code":"refused"}}' });
      const another = await api(path(theirs), a.token);
      expect(another).toEqual({ status: 404, text: '{"error":{"code":"not_found"}}' });
      expect(await api(path("00000000-0000-7000-8000-000000000000"), a.token)).toEqual(another);
      // Not an id at all: an unknown route.
      expect((await app(path("nothing"), { token: a.token })).status).toBe(404);
    }
    // Another method is an unknown route.
    expect((await app(`/_api/pages/${theirs}/comments`, { method: "POST", token: b.token, headers: { Origin: APP, "Content-Type": "application/json" }, body: "{}" })).status).toBe(404);
  });

  it("an archived page: the preview is the unknown answer, the list still works; a removed page the same; restored, both work", async () => {
    const a = await person();
    const id = await publish("mine", a.key);
    await addThread(id, a.key, "kept note");
    const notFound = { status: 404, text: '{"error":{"code":"not_found"}}' };
    expect((await post(`/v1/artifacts/${id}/take-down`, {}, a.key)).status).toBe(201);
    expect(await api(`/_api/pages/${id}/preview`, a.token)).toEqual(notFound);
    const listed = await api(`/_api/pages/${id}/comments`, a.token);
    expect(listed.status).toBe(200);
    expect(JSON.parse(listed.text).threads[0].comments[0].body).toBe("kept note");
    const takedown = (await env.DB.prepare("SELECT id FROM takedowns WHERE artifact_id = ?").bind(id).first<{ id: number }>())!.id;
    expect((await post(`/v1/artifacts/${id}/put-back`, { takedownId: takedown }, a.key)).status).toBeLessThan(300);
    expect((await api(`/_api/pages/${id}/preview`, a.token)).status).toBe(200);

    const gone = await publish("removed", a.key);
    await addThread(gone, a.key, "removed note");
    expect((await post(`/v1/artifacts/${gone}/take-down`, {}, FOUNDER)).status).toBe(201);
    expect(await api(`/_api/pages/${gone}/preview`, a.token)).toEqual(notFound);
    expect((await api(`/_api/pages/${gone}/comments`, a.token)).status).toBe(200);
  });

  it("a suspended account has no session, so both reads are signed out", async () => {
    const a = await person();
    const id = await publish("mine", a.key);
    await env.DB.prepare("UPDATE accounts SET suspended_at = 'now' WHERE id = ?").bind(a.accountId).run();
    for (const kind of ["preview", "comments"]) expect(await api(`/_api/pages/${id}/${kind}`, a.token)).toEqual({ status: 401, text: '{"error":{"code":"unauthorized"}}' });
  });
});

describe("the shell of the commenting view", () => {
  it("is the shell at /pages/<id> for a session, home without one, and nothing for what is not an id; every shell names the frame address in frame-src", async () => {
    const a = await person();
    const id = await publish("mine", a.key);
    const out = await app(`/pages/${id}`, { token: a.token });
    expect(out.status).toBe(200);
    expect(out.headers.get("content-security-policy")).toMatch(
      /^default-src 'none'; script-src 'self'; style-src 'self' 'nonce-[0-9a-f]{64}'; font-src 'self'; img-src 'self'; connect-src 'self'; frame-src https:\/\/app\.speck\.page\/_frame\/; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'$/,
    );
    expect(await out.text()).not.toContain(id);
    // An id nobody has still gets the shell: the screen's loader says there is nothing at the address.
    expect((await app("/pages/00000000-0000-7000-8000-000000000000", { token: a.token })).status).toBe(200);
    const home = await app(`/pages/${id}`);
    expect([home.status, home.headers.get("location")]).toEqual([303, "/"]);
    for (const path of ["/pages/nothing", `/pages/${id}/`, `/pages/${id}/x`, `/pages/${id.toUpperCase()}`]) expect((await app(path, { token: a.token })).status, path).toBe(404);
    expect((await app(`/pages/${id}`, { method: "POST", token: a.token, headers: { Origin: APP }, body: "x" })).status).toBe(404);
    // Every other screen's shell has the same policy, and the server-rendered pages keep theirs.
    for (const path of ["/pages", "/access", "/account"]) expect((await app(path, { token: a.token })).headers.get("content-security-policy"), path).toContain(`frame-src ${APP}/_frame/; `);
    expect((await app("/nothing-here", { token: a.token })).headers.get("content-security-policy")).toBe("default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  });
});
