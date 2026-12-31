// The app's routes for a space's own domain (T-0260): who may call them, and that without a token they refuse and ask nothing of anyone. What
// the capabilities do is in domains.test.ts; Cloudflare and DNS are the stand-in of domain-standin.ts.
import { readSession, signIn } from "@spectral/core";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Env } from "../src/env";
import worker from "../src/index";
import { artifactStore } from "../src/store";
import { domainStandIn, STANDIN_TOKEN, STANDIN_ZONE } from "./domain-standin";
import { call, env, headers, migrate, rpc } from "./helpers";

const APP = "https://app.speck.page";
const FOUNDER = "founder-test-key";
const HOST = "pages.example.com";

let cloud = domainStandIn();
const configured = (): Env => ({ ...env, CF_HOSTNAMES_TOKEN: STANDIN_TOKEN, CF_ZONE_ID: STANDIN_ZONE, DOMAIN_FETCH: cloud.fetch });
const unconfigured = (): Env => ({ ...env, CF_ZONE_ID: STANDIN_ZONE, DOMAIN_FETCH: cloud.fetch });

beforeAll(migrate);
beforeEach(async () => {
  cloud = domainStandIn();
  await env.DB.batch(["domains", "domain_quota", "space_members", "spaces", "sessions", "account_keys", "identities", "accounts"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});

interface Person { accountId: string; key: string; token: string; csrf: string }
let next = 27000;
async function person(): Promise<Person> {
  const subject = String(next++);
  const made = await (await call("/v1/accounts", { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" })).json<{ accountId: string; key: string }>();
  await env.DB.prepare("UPDATE accounts SET github_id = ?, github_login = ? WHERE id = ?").bind(Number(subject), `n${subject}`, made.accountId).run();
  const ctx = { principal: null, store: artifactStore(env), now: new Date() };
  const signed = await signIn({ provider: "github", subject, name: `n${subject}` }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  const read = await readSession({ token: signed.value.token }, ctx);
  if (!read.ok) throw new Error("session");
  return { accountId: made.accountId, key: made.key, token: signed.value.token, csrf: read.value.csrf };
}

interface Over { on?: Env; token?: string | null; csrf?: unknown; origin?: string | null; authorization?: string }
/** A GET of a route, or with `fields` a POST of it, as the app sends them. */
async function app(path: string, p: Person, fields?: Record<string, unknown>, over: Over = {}) {
  const token = over.token === undefined ? p.token : over.token;
  const request = new Request(APP + path, {
    redirect: "manual",
    method: fields ? "POST" : "GET",
    headers: {
      ...(token === null ? {} : { Cookie: `__Host-session=${token}` }),
      ...(fields ? { "Content-Type": "application/json", ...(over.origin === null ? {} : { Origin: over.origin ?? APP }) } : {}),
      ...(over.authorization === undefined ? {} : { Authorization: over.authorization }),
    },
    ...(fields ? { body: JSON.stringify({ csrf: over.csrf === undefined ? p.csrf : over.csrf, ...fields }) } : {}),
  });
  const response = await worker.fetch(request as never, (over.on ?? configured()) as never);
  const text = await response.text();
  expect(text).not.toContain(STANDIN_TOKEN);
  let body: any = null;
  try {
    body = JSON.parse(text);
  } catch {
    // not JSON
  }
  return { status: response.status, body, text };
}

const sql = (query: string, ...binds: unknown[]) => env.DB.prepare(query).bind(...binds).run();
const AT = "2026-12-01T00:00:00.000Z";
const member = (space: string, p: Person, role: string) => sql("INSERT INTO space_members (space_id, account_id, role, added_at) VALUES (?, ?, ?, ?)", space, p.accountId, role, AT);
async function spaceOf(admin: Person) {
  const id = crypto.randomUUID();
  await sql("INSERT INTO spaces (id, name, created_by, created_at, public_pages) VALUES (?, 'Team', ?, ?, 1)", id, admin.accountId, AT);
  await member(id, admin, "admin");
  return id;
}
const rows = async () => (await env.DB.prepare("SELECT owner, hostname, state FROM domains").all()).results;

/** The four routes, about `space` (or the caller's own with null). */
const routes = (p: Person, space: string | null, over: Over = {}) => {
  const named = space === null ? {} : { space };
  return [
    () => app(`/_api/domain${space === null ? "" : `?space=${space}`}`, p, undefined, over),
    () => app("/_api/domain/connect", p, { hostname: "taken.example.com", ...named }, over),
    () => app("/_api/domain/check", p, named, over),
    () => app("/_api/domain/remove", p, named, over),
    () => app("/_api/domain/list-all", p, { listAll: true, ...named }, over),
  ];
};
const answers = async (made: ReturnType<typeof routes>) => {
  const all = [];
  for (const one of made) all.push(await one());
  return all;
};

describe("the domain routes", () => {
  it("connect, check, read and remove for the person and for an Admin of a space, one domain each", async () => {
    const a = await person();
    const space = await spaceOf(a);
    for (const named of [{}, { space }] as const) {
      const query = "space" in named ? `?space=${named.space}` : "";
      expect((await app(`/_api/domain${query}`, a)).body).toEqual({ domain: null });
      const hostname = "space" in named ? "team.example.com" : HOST;
      const claim = await app("/_api/domain/connect", a, { hostname, ...named });
      expect([claim.status, claim.body.domain.state]).toEqual([200, "waiting"]);
      const second = await app("/_api/domain/connect", a, { hostname: "other.example.com", ...named });
      expect([second.status, second.body.error.code]).toEqual([409, "conflict"]);
      cloud.dns.set(hostname, { cname: claim.body.domain.record.target });
      expect((await app("/_api/domain/check", a, named)).body.domain.state).toBe("issuing");
      cloud.activate();
      expect((await app("/_api/domain/check", a, named)).body.domain.state).toBe("live");
      expect((await app(`/_api/domain${query}`, a)).body.domain.hostname).toBe(hostname);
    }
    expect((await app("/_api/domain/remove", a, { space })).body).toEqual({ domain: null });
    expect(await rows()).toEqual([{ owner: a.accountId, hostname: HOST, state: "live" }]);
    const bad = await app("/_api/domain/connect", a, { hostname: "example.com", space });
    expect([bad.status, bad.body.error.message]).toEqual([400, expect.stringMatching(/subdomain/)]);
  });

  it("turns the list of every public page on and off, for the person and for an Admin, and only with a domain", async () => {
    const a = await person();
    const space = await spaceOf(a);
    const flags = async () => (await env.DB.prepare("SELECT owner, list_all FROM domains ORDER BY list_all").all<{ owner: string; list_all: number }>()).results;
    for (const named of [{}, { space }] as const) {
      const none = await app("/_api/domain/list-all", a, { listAll: true, ...named });
      expect([none.status, none.body.error.code], none.text).toEqual([404, "not_found"]);
    }
    await app("/_api/domain/connect", a, { hostname: HOST });
    await app("/_api/domain/connect", a, { hostname: "team.example.com", space });
    const query = `?space=${space}`;
    expect((await app(`/_api/domain${query}`, a)).body.domain.listAll).toBe(false);
    expect((await app("/_api/domain/list-all", a, { listAll: true, space })).body.domain.listAll).toBe(true);
    // Only the named space's domain.
    expect(await flags()).toEqual([{ owner: a.accountId, list_all: 0 }, { owner: space, list_all: 1 }]);
    expect((await app(`/_api/domain${query}`, a)).body.domain.listAll).toBe(true);
    for (const listAll of ["true", 1, null, undefined]) {
      const bad = await app("/_api/domain/list-all", a, { listAll, space });
      expect([bad.status, bad.body.error.code], bad.text).toEqual([400, "invalid_request"]);
    }
    expect((await app("/_api/domain/list-all", a, { listAll: false, space })).body.domain.listAll).toBe(false);
    expect((await app("/_api/domain/list-all", a, { listAll: true })).body.domain.listAll).toBe(true);
    expect(await flags()).toEqual([{ owner: space, list_all: 0 }, { owner: a.accountId, list_all: 1 }]);
    // A domain connected again starts off.
    await app("/_api/domain/remove", a, {});
    expect((await app("/_api/domain/connect", a, { hostname: HOST })).body.domain.listAll).toBe(false);
  });

  it("refuses a Contributor, a Viewer and a stranger on every route, and changes nothing", async () => {
    const [admin, contributor, viewer, stranger] = [await person(), await person(), await person(), await person()];
    const space = await spaceOf(admin);
    await member(space, contributor, "contributor");
    await member(space, viewer, "viewer");
    await app("/_api/domain/connect", admin, { hostname: HOST, space });
    const before = cloud.calls.length;
    for (const who of [contributor, viewer]) {
      for (const said of await answers(routes(who, space))) expect([said.status, said.body.error.code], said.text).toEqual([403, "refused"]);
    }
    for (const said of await answers(routes(stranger, space))) expect([said.status, said.body.error.code], said.text).toEqual([404, "not_found"]);
    expect(await rows()).toEqual([{ owner: space, hostname: HOST, state: "waiting" }]);
    expect(await env.DB.prepare("SELECT list_all FROM domains").first("list_all")).toBe(0);
    expect(cloud.calls.length).toBe(before);
    // A person's own routes never reach another's claim: there is no name for one.
    expect((await app("/_api/domain", stranger)).body).toEqual({ domain: null });
  });

  it("refuses a request that is signed out, has no or a wrong form token or Origin, or carries a key", async () => {
    const a = await person();
    for (const [over, status] of [
      [{ token: null }, 401],
      [{ token: "not-a-session" }, 401],
      [{ authorization: `Bearer ${a.key}` }, 403],
      [{ token: null, authorization: `Bearer ${a.key}` }, 403],
      [{ token: null, authorization: `Bearer ${FOUNDER}` }, 403],
    ] as const) {
      for (const said of await answers(routes(a, null, over))) expect(said.status, said.text).toBe(status);
    }
    for (const over of [{ csrf: null }, { csrf: "wrong" }, { origin: null }, { origin: "https://evil.example.org" }, { origin: "https://speck.page" }]) {
      for (const said of await answers(routes(a, null, over).slice(1))) expect(said.status, JSON.stringify(over)).toBe(403);
    }
    expect([await rows(), cloud.calls.length]).toEqual([[], 0]);
    // No key path under /v1, and no tool.
    expect((await call("/v1/domain", { headers: headers(a.key) })).status).toBe(404);
    const tools = (await rpc("tools/list", {}, a.key)).result.tools.map((t: { name: string }) => t.name);
    expect(tools.filter((name: string) => /domain/i.test(name))).toEqual([]);
  });

  it("refuses every route without a token, and asks nothing of anyone", async () => {
    const a = await person();
    const space = await spaceOf(a);
    for (const named of [null, space]) {
      for (const said of await answers(routes(a, named, { on: unconfigured() }))) {
        expect([said.status, said.body.error.code, said.body.error.message], said.text).toEqual([503, "unavailable", "domains are not available yet"]);
      }
    }
    expect([await rows(), cloud.calls.length]).toEqual([[], 0]);
  });

  it("holds a session that joined by address back from changing a domain", async () => {
    const a = await person();
    await sql("UPDATE accounts SET email_joined_at = ? WHERE id = ?", new Date(Date.now() - 60_000).toISOString(), a.accountId);
    await sql("UPDATE identities SET created_at = ? WHERE account_id = ?", new Date().toISOString(), a.accountId);
    for (const said of (await answers(routes(a, null))).slice(1)) expect([said.status, said.body.error.code], said.text).toEqual([403, "held"]);
    expect([await rows(), cloud.calls.length]).toEqual([[], 0]);
  });
});
