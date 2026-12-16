// T-0130: pinned pages. The capabilities are tested through the app's own `POST /_api/pages/pin` and the pages list (the adapter adds no rule of its own),
// and the route's refusals: no session, wrong origin, no form token, a key, another account's page, an unknown id.
import { readSession, signIn } from "@spectral/core";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import { artifactStore } from "../src/store";
import { call, env, headers, httpPublish, META, migrate, E2E_KEY, KEY } from "./helpers";

const APP = "https://app.speck.page";
const FOUNDER = "founder-test-key";
const page = (title: string) => ({ title, html: `<!doctype html>${META}<p>${title}</p>` });

beforeAll(migrate);
beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM page_pins"),
    env.DB.prepare("DELETE FROM takedowns"),
    env.DB.prepare("DELETE FROM links"),
    env.DB.prepare("DELETE FROM versions"),
    env.DB.prepare("DELETE FROM artifacts"),
    env.DB.prepare("DELETE FROM sessions"),
  ]);
});

interface Person { accountId: string; key: string; token: string; csrf: string }
let nextGithub = 9500;
async function person(): Promise<Person> {
  const githubId = nextGithub++;
  const made = await (await call("/v1/accounts", { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" })).json<{ accountId: string; key: string }>();
  await env.DB.prepare("UPDATE accounts SET github_id = ?, github_login = 'someone' WHERE id = ?").bind(githubId, made.accountId).run();
  const ctx = { principal: null, store: artifactStore(env), now: new Date() };
  const signed = await signIn({ provider: "github", subject: String(githubId), name: "someone" }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  const read = await readSession({ token: signed.value.token }, ctx);
  if (!read.ok) throw new Error("session");
  return { token: signed.value.token, csrf: read.value.csrf, accountId: signed.value.accountId, key: made.key };
}
async function publish(title: string, key: string): Promise<string> {
  const response = await httpPublish(page(title), key);
  expect(response.status).toBe(201);
  return (await response.json<{ artifactId: string }>()).artifactId;
}
async function app(path: string, init: RequestInit & { token?: string | null } = {}) {
  const { token, ...rest } = init;
  const request = new Request(APP + path, { redirect: "manual", ...rest });
  if (token) request.headers.set("Cookie", `__Host-session=${token}`);
  return await worker.fetch(request as never, env);
}
interface Said { status: number; body: any }
async function pin(p: Pick<Person, "token" | "csrf">, artifactId: unknown, pinned: unknown, over: { token?: string | null; csrf?: unknown; origin?: string | null; type?: string; raw?: string; extra?: Record<string, string> } = {}): Promise<Said> {
  const response = await app("/_api/pages/pin", {
    method: "POST",
    token: over.token === undefined ? p.token : over.token,
    headers: { "Content-Type": over.type ?? "application/json", ...(over.origin === null ? {} : { Origin: over.origin ?? APP }), ...over.extra },
    body: over.raw ?? JSON.stringify({ csrf: over.csrf === undefined ? p.csrf : over.csrf, artifactId, pinned }),
  });
  return { status: response.status, body: await response.json() };
}
const listed = async (p: Pick<Person, "token">) => (await (await app("/_api/pages", { token: p.token })).json<{ pages: any[] }>()).pages;
const pinnedIds = async (p: Pick<Person, "token">) =>
  (await listed(p)).filter((x) => x.pinnedAt !== null).sort((x, y) => y.pinnedAt.localeCompare(x.pinnedAt)).map((x) => x.id);
const nap = () => new Promise((done) => setTimeout(done, 5));

describe("pinning", () => {
  it("pins and unpins one's own page, shows it in the list with the time, and pinning twice keeps the first time", async () => {
    const a = await person();
    const one = await publish("one", a.key);
    const two = await publish("two", a.key);
    expect((await listed(a)).map((x) => x.pinnedAt)).toEqual([null, null]);
    expect(await pin(a, one, true)).toEqual({ status: 200, body: { artifactId: one, pinned: true } });
    await nap();
    expect((await pin(a, two, true)).status).toBe(200);
    const first = (await listed(a)).find((x) => x.id === one)!.pinnedAt;
    expect(first).toMatch(/^\d{4}-/);
    expect(await pinnedIds(a)).toEqual([two, one]);
    await nap();
    expect((await pin(a, one, true)).status).toBe(200);
    expect((await listed(a)).find((x) => x.id === one)!.pinnedAt).toBe(first);
    expect(await pin(a, one, false)).toEqual({ status: 200, body: { artifactId: one, pinned: false } });
    expect(await pinnedIds(a)).toEqual([two]);
    // Unpinning what is not pinned is fine and changes nothing.
    expect((await pin(a, one, false)).status).toBe(200);
    expect(await pinnedIds(a)).toEqual([two]);
  });

  it("is the person's own: another account does not see it, and its pin of the same id does not exist", async () => {
    const a = await person();
    const b = await person();
    const mine = await publish("mine", a.key);
    await publish("theirs", b.key);
    await pin(a, mine, true);
    expect(await pinnedIds(b)).toEqual([]);
    expect(await pinnedIds(a)).toEqual([mine]);
  });

  it("answers the one not_found for another account's page, a house page, an e2e page, an unknown id and a malformed one; nothing is pinned", async () => {
    const a = await person();
    const b = await person();
    const theirs = await publish("theirs", b.key);
    const house = await publish("house", KEY);
    const e2e = await publish("e2e", E2E_KEY);
    const answers = [await pin(a, theirs, true), await pin(a, house, true), await pin(a, e2e, true), await pin(a, crypto.randomUUID(), true), await pin(a, "not-an-id", true), await pin(a, undefined, true), await pin(a, theirs, false)];
    expect(new Set(answers.map((r) => JSON.stringify([r.status, r.body]))).size).toBe(1);
    expect(answers[0]).toEqual({ status: 404, body: { error: { code: "not_found", message: "no such artifact" } } });
    expect((await env.DB.prepare("SELECT COUNT(*) n FROM page_pins").first<{ n: number }>())!.n).toBe(0);
    expect(await pinnedIds(b)).toEqual([]);
  });

  it("keeps the pin of an archived page, flagged in the list so the app can leave it out, and shows it again when put back", async () => {
    const a = await person();
    const id = await publish("p", a.key);
    await pin(a, id, true);
    const down = await app("/_api/pages/take-down", { method: "POST", token: a.token, headers: { "Content-Type": "application/json", Origin: APP }, body: JSON.stringify({ csrf: a.csrf, artifactId: id }) });
    expect(down.status).toBe(200);
    const archived = (await listed(a)).find((x) => x.id === id)!;
    expect(archived.state).toBe("archived");
    expect(archived.pinnedAt).not.toBeNull();
    const put = await app("/_api/pages/put-back", { method: "POST", token: a.token, headers: { "Content-Type": "application/json", Origin: APP }, body: JSON.stringify({ csrf: a.csrf, artifactId: id, takedownId: archived.putBackId }) });
    expect(put.status).toBe(200);
    const back = (await listed(a)).find((x) => x.id === id)!;
    expect([back.state, back.pinnedAt]).toEqual(["published", archived.pinnedAt]);
  });

  it("changes nothing a key, a tool or the viewer sees: the page's own read has no pin", async () => {
    const a = await person();
    const id = await publish("p", a.key);
    const before = await (await call(`/v1/artifacts/${id}`, { headers: headers(a.key) })).text();
    await pin(a, id, true);
    expect(await (await call(`/v1/artifacts/${id}`, { headers: headers(a.key) })).text()).toBe(before);
    expect(before).not.toContain("pinned");
  });
});

describe("the route", () => {
  it("refuses a caller with no session, an expired token, a wrong or missing form token, another origin, a key, a body that is not one JSON object, and a pinned that is not a boolean", async () => {
    const a = await person();
    const id = await publish("p", a.key);
    const gone = { ...a, token: "x".repeat(40) };
    expect((await pin(a, id, true, { token: null })).status).toBe(401);
    expect((await pin(gone, id, true)).status).toBe(401);
    expect((await pin(a, id, true, { csrf: "wrong" })).status).toBe(403);
    expect((await pin(a, id, true, { csrf: undefined, raw: JSON.stringify({ artifactId: id, pinned: true }) })).status).toBe(403);
    expect((await pin(a, id, true, { origin: "https://evil.example" })).status).toBe(403);
    expect((await pin(a, id, true, { origin: null })).status).toBe(403);
    expect((await pin(a, id, true, { type: "text/plain" })).status).toBe(403);
    expect((await pin(a, id, true, { raw: "[1]" })).status).toBe(403);
    expect((await pin(a, id, true, { raw: `{"csrf":"${a.csrf}","csrf":"${a.csrf}"}` })).status).toBe(403);
    expect((await pin(a, id, true, { extra: { Authorization: `Bearer ${a.key}` } })).status).toBe(403);
    expect((await pin(a, id, true, { extra: { "Sec-Fetch-Site": "cross-site" } })).status).toBe(403);
    expect((await pin(a, "x".repeat(3000), true)).status).toBe(403);
    for (const bad of ["true", 1, null, undefined]) expect((await pin(a, id, bad)).status, String(bad)).toBe(400);
    expect((await app("/_api/pages/pin", { token: a.token })).status).toBe(404);
    expect(await pinnedIds(a)).toEqual([]);
    // The one good call still works.
    expect((await pin(a, id, true)).status).toBe(200);
  });
});
