// Comments written from the app's commenting view (R-0019 §5, §8; T-0121): POST /_api/pages/comments (a new thread, a reply) and
// POST /_api/pages/comments/resolve (resolve, reopen). These are session writes from a screen that shows an untrusted page, so every write
// rule of the app's /_api/ routes is checked for both routes: the session, the form token, the exact Origin, the JSON content type, no
// Authorization, the body bound (20,480 bytes for the comment route, 2,048 for the other), another account's page, an archived or removed
// page, a suspended account. A comment written this way is stored `via: session`, with no `typed`, and nothing in a body can change that.
import { readSession, signIn } from "@spectral/core";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import { artifactStore } from "../src/store";
import { call, env, headers, httpPublish, KEY, META, migrate } from "./helpers";

const APP = "https://app.speck.page";
const FOUNDER = "founder-test-key";
const JSON_POLICY = "default-src 'none'; frame-ancestors 'none'";
const ADD = "/_api/pages/comments";
const RESOLVE = "/_api/pages/comments/resolve";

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

const post = (path: string, body: unknown, key: string) => call(path, { method: "POST", headers: headers(key, { "Content-Type": "application/json" }), body: JSON.stringify(body) });

interface Person { accountId: string; key: string; token: string; csrf: string }
let nextGithub = 9300;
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
const HTML = `<!doctype html>${META}<h1 id="head">A page</h1><p id="body">Something to comment on.</p>`;
async function publish(title: string, key: string) {
  const response = await httpPublish({ title, html: HTML }, key);
  expect(response.status).toBe(201);
  return (await response.json<{ artifactId: string }>()).artifactId;
}

interface Sent { token?: string | null; origin?: string | null; type?: string | null; extra?: Record<string, string>; raw?: string }
/** A write as the app's own script sends it, and every way to make it wrong. */
async function write(path: string, body: unknown, sent: Sent = {}) {
  const h: Record<string, string> = { ...(sent.extra ?? {}) };
  if (sent.origin !== null) h.Origin = sent.origin ?? APP;
  if (sent.type !== null) h["Content-Type"] = sent.type ?? "application/json";
  if (sent.token) h.Cookie = `__Host-session=${sent.token}`;
  const response = await worker.fetch(new Request(APP + path, { method: "POST", headers: h, body: sent.raw ?? JSON.stringify(body), redirect: "manual" }) as never, env);
  expect(response.headers.get("content-security-policy"), path).toBe(JSON_POLICY);
  expect(response.headers.get("cache-control"), path).toBe("no-store");
  expect([...response.headers.keys()].filter((k) => k.startsWith("access-control-") || k === "set-cookie"), path).toEqual([]);
  return { status: response.status, text: await response.text() };
}
const asJson = (text: string) => JSON.parse(text) as Record<string, any>;
const ANCHOR_OBJECT = { tag: "p", id: "body", snapshot: "Something to comment on.", at: { fx: 0.5, fy: 0.5 } };
/** What the app sends: the anchor as its own JSON text (its fractions are not plain whole numbers, which the body check refuses). */
const ANCHOR = JSON.stringify(ANCHOR_OBJECT);
const add = (a: Person, id: string, extra: Record<string, unknown> = {}, sent: Sent = { token: a.token }) => write(ADD, { csrf: a.csrf, artifactId: id, version: 1, text: "a note", ...extra }, sent);
const resolve = (a: Person, id: string, threadId: string, resolved: boolean, sent: Sent = { token: a.token }) => write(RESOLVE, { csrf: a.csrf, artifactId: id, threadId, resolved }, sent);
const read = async (a: Person, id: string) => {
  const r = await worker.fetch(new Request(`${APP}/_api/pages/${id}/comments`, { headers: { Cookie: `__Host-session=${a.token}` } }) as never, env);
  return (await r.json()) as { threads: { threadId: string; number: number; resolved: boolean; comments: { body: string; via: string; viaName: string | null; author?: { kind: string; name: string | null } }[] }[] };
};
const stored = async () =>
  (await env.DB.prepare("SELECT ch.thread_id, ch.kind, ch.label, ch.via, ch.via_name, c.typed FROM comment_changes ch LEFT JOIN comments c ON c.id = ch.comment_id ORDER BY ch.seq").all()).results;

describe("POST /_api/pages/comments", () => {
  it("writes a thread on a part and on the whole page, and a reply, as the person's own session: via session, no typed, a person's author", async () => {
    const a = await person();
    const id = await publish("mine", a.key);
    const part = await add(a, id, { anchor: ANCHOR, text: "on the part" });
    expect([part.status, part.text]).toEqual([200, expect.any(String)]);
    expect(Object.keys(asJson(part.text)).sort()).toEqual(["artifactId", "commentId", "number", "seq", "threadId"]);
    const whole = await add(a, id, { text: "on the whole page" });
    expect([whole.status, asJson(whole.text).number]).toEqual([200, 2]);
    const reply = await write(ADD, { csrf: a.csrf, artifactId: id, threadId: asJson(part.text).threadId, text: "a reply" }, { token: a.token });
    expect(reply.status).toBe(200);
    const listed = await read(a, id);
    expect(listed.threads.map((t) => [t.number, t.comments.map((c) => c.body)])).toEqual([[1, ["on the part", "a reply"]], [2, ["on the whole page"]]]);
    for (const c of listed.threads.flatMap((t) => t.comments)) expect([c.via, c.viaName, c.author?.kind]).toEqual(["session", null, "person"]);
    expect((await stored()).map((r) => [r.kind, r.via, r.via_name, r.typed, String(r.label).startsWith(`user:${a.accountId}`)])).toEqual([
      ["comment", "session", null, null, true],
      ["comment", "session", null, null, true],
      ["comment", "session", null, null, true],
    ]);
  });

  it("reads nothing from the body that could set how a comment came, its label, its author or `typed`", async () => {
    const a = await person();
    const id = await publish("mine", a.key);
    const r = await add(a, id, { typed: "view", via: "oauth", viaName: "Claude", via_name: "Claude", label: "claude", author: { kind: "agent", name: "Claude" }, account: "someone-else", principal: { account: "x" } });
    expect(r.status).toBe(200);
    expect((await stored()).map((row) => [row.via, row.via_name, row.typed, String(row.label).startsWith(`user:${a.accountId}`)])).toEqual([["session", null, null, true]]);
    expect((await read(a, id)).threads[0]!.comments[0]!.author?.kind).toBe("person");
    // A reply to a thread, and a resolve, the same.
    const t = asJson(r.text).threadId as string;
    await write(ADD, { csrf: a.csrf, artifactId: id, threadId: t, text: "r", typed: "view", via: "key-secret", label: "x" }, { token: a.token });
    await write(RESOLVE, { csrf: a.csrf, artifactId: id, threadId: t, resolved: true, typed: "view", via: "oauth", label: "x" }, { token: a.token });
    expect((await stored()).map((row) => [row.kind, row.via, row.via_name, row.typed])).toEqual([["comment", "session", null, null], ["comment", "session", null, null], ["resolve", "session", null, null]]);
  });

  it("refuses with a request that does not carry everything a write of this app carries, and writes nothing", async () => {
    const a = await person();
    const id = await publish("mine", a.key);
    const ok = { csrf: a.csrf, artifactId: id, version: 1, text: "x" };
    const cases: [string, Promise<{ status: number; text: string }>, number][] = [
      ["no session", write(ADD, ok, {}), 401],
      ["a session that is gone", write(ADD, ok, { token: "0".repeat(64) }), 401],
      ["Authorization", write(ADD, ok, { token: a.token, extra: { Authorization: `Bearer ${a.key}` } }), 403],
      ["Authorization alone", write(ADD, ok, { extra: { Authorization: `Bearer ${a.key}` } }), 403],
      ["another Origin", write(ADD, ok, { token: a.token, origin: "https://evil.example" }), 403],
      ["the viewer's Origin", write(ADD, ok, { token: a.token, origin: "https://speck.page" }), 403],
      ["Origin null", write(ADD, ok, { token: a.token, origin: "null" }), 403],
      ["no Origin", write(ADD, ok, { token: a.token, origin: null }), 403],
      ["Sec-Fetch-Site cross-site", write(ADD, ok, { token: a.token, extra: { "Sec-Fetch-Site": "cross-site" } }), 403],
      ["a form content type", write(ADD, ok, { token: a.token, type: "application/x-www-form-urlencoded", raw: new URLSearchParams({ csrf: a.csrf, artifactId: id, version: "1", text: "x" }).toString() }), 403],
      ["text/plain", write(ADD, ok, { token: a.token, type: "text/plain" }), 403],
      ["no content type", write(ADD, ok, { token: a.token, type: null }), 403],
      ["no form token", write(ADD, { artifactId: id, version: 1, text: "x" }, { token: a.token }), 403],
      ["a wrong form token", write(ADD, { ...ok, csrf: "0".repeat(64) }, { token: a.token }), 403],
      ["another session's form token", write(ADD, { ...ok, csrf: (await person()).csrf }, { token: a.token }), 403],
      ["a body that is not an object", write(ADD, null, { token: a.token, raw: "[1]" }), 403],
      ["a body with a name twice", write(ADD, null, { token: a.token, raw: `{"csrf":"${a.csrf}","artifactId":"${id}","version":1,"text":"x","text":"y"}` }), 403],
    ];
    for (const [name, answer, status] of cases) expect([name, (await answer).status], name).toEqual([name, status]);
    expect(await stored()).toEqual([]);
  });

  it("takes a body of 20,480 bytes and refuses 20,481, whatever the note", async () => {
    const a = await person();
    const id = await publish("mine", a.key);
    const sized = (bytes: number) => {
      const body = { csrf: a.csrf, artifactId: id, version: 1, text: "é".repeat(100), pad: "" };
      const empty = new TextEncoder().encode(JSON.stringify(body)).length;
      body.pad = "x".repeat(bytes - empty);
      expect(new TextEncoder().encode(JSON.stringify(body)).length).toBe(bytes);
      return body;
    };
    const exact = await write(ADD, sized(20_480), { token: a.token });
    expect(exact.status).toBe(200);
    const over = await write(ADD, sized(20_481), { token: a.token });
    expect([over.status, over.text]).toEqual([403, '{"error":{"code":"refused"}}']);
    expect((await stored()).length).toBe(1);
    // The longest note (4,000 characters, here of 4 bytes each: 16,000) fits the bound with the keys and the token, and the core's own limit speaks for one more.
    const note = (text: string) => write(ADD, { csrf: a.csrf, artifactId: id, version: 1, text }, { token: a.token });
    expect((await note("😀".repeat(4_000))).status).toBe(200);
    const big = await note("😀".repeat(4_001));
    expect([big.status, asJson(big.text).error.code]).toEqual([400, "invalid_request"]);
    expect(asJson(big.text).error.message).toEqual(expect.any(String));
    // The resolve route and the others keep 2,048.
    const t = asJson(exact.text).threadId as string;
    const padded = (n: number) => ({ csrf: a.csrf, artifactId: id, threadId: t, resolved: true, pad: "x".repeat(n) });
    const small = new TextEncoder().encode(JSON.stringify(padded(0))).length;
    expect((await write(RESOLVE, padded(2048 - small), { token: a.token })).status).toBe(200);
    expect((await write(RESOLVE, padded(2049 - small), { token: a.token })).status).toBe(403);
  });

  it("answers the core's own words for a refusal of the core, and nothing of the request's text", async () => {
    const a = await person();
    const id = await publish("mine", a.key);
    const secret = "<script>alert(1)</script>";
    const stale = await add(a, id, { version: 2, text: secret });
    expect([stale.status, asJson(stale.text).error.code]).toEqual([409, "conflict"]);
    expect(asJson(stale.text).error.message).toEqual(expect.any(String));
    expect(stale.text).not.toContain("script");
    const empty = await add(a, id, { text: "   " });
    expect([empty.status, asJson(empty.text).error.code, typeof asJson(empty.text).error.message]).toEqual([400, "invalid_request", "string"]);
    const badAnchor = await add(a, id, { anchor: "not an object" });
    expect([badAnchor.status, asJson(badAnchor.text).error.code]).toEqual([400, "invalid_request"]);
    expect((await add(a, id, { anchor: JSON.stringify({ tag: "p", snapshot: "x", extra: 1 }) })).status).toBe(400);
    // The body check is the app's one: an anchor sent as an object with fractions in it is a body that is refused, as for every write.
    expect((await add(a, id, { anchor: ANCHOR_OBJECT })).status).toBe(403);
    const badThread = await write(ADD, { csrf: a.csrf, artifactId: id, threadId: "nope", text: "x" }, { token: a.token });
    expect(badThread.status).toBe(400);
    expect(await stored()).toEqual([]);
  });

  it("refuses another account's page, an unknown page, an archived page, a removed page and a suspended account's session", async () => {
    const a = await person();
    const b = await person();
    const theirs = await publish("theirs", b.key);
    const archived = await publish("archived", a.key);
    expect((await post(`/v1/artifacts/${archived}/take-down`, {}, a.key)).status).toBe(201);
    const removed = await publish("removed", a.key);
    expect((await post(`/v1/artifacts/${removed}/take-down`, {}, FOUNDER)).status).toBe(201);
    const unknown = "00000000-0000-7000-8000-000000000000";
    const answers = [];
    for (const id of [theirs, archived, removed, unknown]) answers.push(await add(a, id));
    // Each is the core's one answer for "no such page, or it is not live", and no two can be told apart.
    expect(new Set(answers.map((r) => r.text)).size).toBe(1);
    expect(answers.map((r) => r.status)).toEqual([404, 404, 404, 404]);
    expect(asJson(answers[0]!.text).error.code).toBe("not_found");
    // The same for a resolve, a reopen and a reply.
    const mine = await publish("mine", a.key);
    const t = asJson((await add(a, mine)).text).threadId as string;
    const others = [await resolve(a, theirs, t, true), await resolve(a, unknown, t, true), await write(ADD, { csrf: a.csrf, artifactId: theirs, threadId: t, text: "x" }, { token: a.token })];
    expect(others.map((r) => r.status)).toEqual([404, 404, 404]);
    expect(new Set(others.map((r) => r.text)).size).toBe(1);
    // Archive the page with the thread: a resolve and a reply are refused with the same words, and the page keeps what it had.
    expect((await post(`/v1/artifacts/${mine}/take-down`, {}, a.key)).status).toBe(201);
    expect((await resolve(a, mine, t, true)).text).toBe(answers[0]!.text);
    expect((await write(ADD, { csrf: a.csrf, artifactId: mine, threadId: t, text: "x" }, { token: a.token })).text).toBe(answers[0]!.text);
    expect((await stored()).length).toBe(1);
    // A suspended account has no session.
    await env.DB.prepare("UPDATE accounts SET suspended_at = 'now' WHERE id = ?").bind(b.accountId).run();
    expect((await add(b, theirs)).status).toBe(401);
    expect((await resolve(b, theirs, t, true)).status).toBe(401);
  });

  it("counts against the account: the day's 300 writes with the keys' own, and the page's 200 threads and a thread's 50 comments", async () => {
    const a = await person();
    const id = await publish("mine", a.key);
    const first = asJson((await add(a, id)).text);
    // 299 writes of the account today (the first, and 298 made by a key): the next is the 300th, and the one after is refused in the core's words.
    await env.DB.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 298)
       INSERT INTO comment_changes (artifact_id, seq, thread_id, kind, comment_id, label, via, via_name, bytes, created_at)
       SELECT ?, 1000 + i, ?, 'reopen', NULL, 'x', 'account-key', 'k', 0, ? FROM n`,
    ).bind(id, first.threadId, new Date().toISOString()).run();
    expect((await write(ADD, { csrf: a.csrf, artifactId: id, threadId: first.threadId, text: "the 300th" }, { token: a.token })).status).toBe(200);
    for (const over of [await add(a, id), await resolve(a, id, first.threadId, true), await write(ADD, { csrf: a.csrf, artifactId: id, threadId: first.threadId, text: "301" }, { token: a.token })]) {
      expect([over.status, asJson(over.text).error.code, asJson(over.text).error.message]).toEqual([429, "limit_reached", expect.stringContaining("300 comment writes in a day")]);
    }
    // Yesterday's do not count.
    await env.DB.prepare("UPDATE comment_changes SET created_at = '2020-01-01T00:00:00.000Z'").run();
    // 200 threads on a page, resolved ones counted.
    const page = await publish("threads", a.key);
    await env.DB.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 199)
       INSERT INTO comment_threads (id, artifact_id, number, version, anchor, created_at)
       SELECT 'seed-' || i, ?, i, 1, NULL, '2026-12-15T00:00:00.000Z' FROM n`,
    ).bind(page).run();
    expect((await add(a, page)).status).toBe(200);
    const over = await add(a, page);
    expect([over.status, asJson(over.text).error.code, asJson(over.text).error.message]).toEqual([429, "limit_reached", expect.stringContaining("200 comment threads")]);
    // 50 comments in a thread.
    const crowded = await publish("crowded", a.key);
    const t = asJson((await add(a, crowded)).text).threadId as string;
    for (let i = 2; i <= 50; i++) expect((await write(ADD, { csrf: a.csrf, artifactId: crowded, threadId: t, text: String(i) }, { token: a.token })).status).toBe(200);
    const full = await write(ADD, { csrf: a.csrf, artifactId: crowded, threadId: t, text: "51" }, { token: a.token });
    expect([full.status, asJson(full.text).error.message]).toEqual([429, expect.stringContaining("50 comments")]);
    // A resolve is not a comment: the thread can still be resolved at its limit.
    expect((await resolve(a, crowded, t, true)).status).toBe(200);
  });
});

describe("POST /_api/pages/comments/resolve", () => {
  it("resolves and reopens, the same state again is done, and every write rule of the app holds", async () => {
    const a = await person();
    const id = await publish("mine", a.key);
    const t = asJson((await add(a, id)).text).threadId as string;
    expect(asJson((await resolve(a, id, t, true)).text)).toEqual({ artifactId: id, threadId: t, resolved: true, seq: expect.any(Number) });
    expect((await read(a, id)).threads[0]!.resolved).toBe(true);
    expect((await resolve(a, id, t, true)).status).toBe(200);
    expect((await resolve(a, id, t, false)).status).toBe(200);
    expect((await read(a, id)).threads[0]!.resolved).toBe(false);
    expect((await stored()).map((r) => [r.kind, r.via, r.typed])).toEqual([["comment", "session", null], ["resolve", "session", null], ["reopen", "session", null]]);
    const ok = { csrf: a.csrf, artifactId: id, threadId: t, resolved: true };
    const cases: [string, { status: number }, number][] = [
      ["no session", await write(RESOLVE, ok, {}), 401],
      ["Authorization", await write(RESOLVE, ok, { token: a.token, extra: { Authorization: `Bearer ${a.key}` } }), 403],
      ["another Origin", await write(RESOLVE, ok, { token: a.token, origin: "https://evil.example" }), 403],
      ["a form content type", await write(RESOLVE, ok, { token: a.token, type: "application/x-www-form-urlencoded", raw: "a=1" }), 403],
      ["no form token", await write(RESOLVE, { ...ok, csrf: undefined }, { token: a.token }), 403],
      ["a wrong form token", await write(RESOLVE, { ...ok, csrf: "0".repeat(64) }, { token: a.token }), 403],
      ["resolved not a boolean", await write(RESOLVE, { ...ok, resolved: "true" }, { token: a.token }), 400],
      ["a thread id that is not one", await write(RESOLVE, { ...ok, threadId: "x" }, { token: a.token }), 400],
    ];
    for (const [name, answer, status] of cases) expect([name, answer.status], name).toEqual([name, status]);
    // Only these routes: another method on either is an unknown route.
    for (const path of [ADD, RESOLVE]) expect((await worker.fetch(new Request(APP + path, { method: "GET", headers: { Cookie: `__Host-session=${a.token}` } }) as never, env)).status, path).toBe(404);
  });
});
