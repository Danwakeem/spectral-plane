// A connected domain's "Sign in" (T-0273, FDN-122): `/pages?domain=<name>` and `GET /_api/domain/space`. The route answers with a space the person
// already belongs to, or with null in every other case alike; signed out, only a host name is kept through sign-in (the target is in allow.test.ts).
import { readSession, signIn } from "@spectral/core";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import { artifactStore } from "../src/store";
import { call, env, headers, migrate } from "./helpers";

const APP = "https://app.speck.page";
const FOUNDER = "founder-test-key";
const AT = "2026-12-01T00:00:00.000Z";

beforeAll(migrate);
beforeEach(async () => {
  await env.DB.batch(["domains", "space_members", "spaces", "sessions", "account_keys", "identities", "accounts"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});

interface Person { accountId: string; key: string; token: string }
let next = 27300;
async function person(): Promise<Person> {
  const subject = String(next++);
  const made = await (await call("/v1/accounts", { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" })).json<{ accountId: string; key: string }>();
  await env.DB.prepare("UPDATE accounts SET github_id = ?, github_login = ? WHERE id = ?").bind(Number(subject), `n${subject}`, made.accountId).run();
  const ctx = { principal: null, store: artifactStore(env), now: new Date() };
  const signed = await signIn({ provider: "github", subject, name: `n${subject}` }, ctx);
  if (!signed.ok || !(await readSession({ token: signed.value.token }, ctx)).ok) throw new Error("sign-in");
  return { accountId: made.accountId, key: made.key, token: signed.value.token };
}

const sql = (query: string, ...binds: unknown[]) => env.DB.prepare(query).bind(...binds).run();
const member = (space: string, p: Person, role: string) => sql("INSERT INTO space_members (space_id, account_id, role, added_at) VALUES (?, ?, ?, ?)", space, p.accountId, role, AT);
async function spaceOf(admin: Person) {
  const id = crypto.randomUUID();
  await sql("INSERT INTO spaces (id, name, created_by, created_at, public_pages) VALUES (?, 'Team', ?, ?, 1)", id, admin.accountId, AT);
  await member(id, admin, "admin");
  return id;
}
const domain = (owner: string, hostname: string, state = "live") =>
  sql("INSERT INTO domains (id, owner, hostname, token, state, held, created_by, created_at) VALUES (?, ?, ?, 'tok', ?, 1, 'x', ?)", hostname, owner, hostname, state, AT);

const get = (path: string, token: string | null, more: Record<string, string> = {}) =>
  worker.fetch(new Request(APP + path, { redirect: "manual", headers: { ...(token === null ? {} : { Cookie: `__Host-session=${token}` }), ...more } }) as never, env as never);
/** The route's answer, as it is sent: status, headers and bytes. */
async function ask(name: string | null, token: string | null, more: Record<string, string> = {}) {
  const response = await get(`/_api/domain/space${name === null ? "" : `?${new URLSearchParams({ domain: name })}`}`, token, more);
  return { status: response.status, headers: Object.fromEntries(response.headers), text: await response.text() };
}

describe("GET /_api/domain/space", () => {
  it("names the space that owns the live domain to a member of it, whatever their role", async () => {
    const [admin, contributor, viewer] = [await person(), await person(), await person()];
    const space = await spaceOf(admin);
    await member(space, contributor, "contributor");
    await member(space, viewer, "viewer");
    await domain(space, "team.example.com");
    for (const who of [admin, contributor, viewer]) {
      const answer = await ask("team.example.com", who.token);
      expect([answer.status, JSON.parse(answer.text)]).toEqual([200, { space }]);
    }
    // The name is compared as it is stored: the case and a trailing dot are the address's, not the name's.
    expect(JSON.parse((await ask("TEAM.Example.com.", viewer.token)).text)).toEqual({ space });
  });

  it("answers every other case the same, byte for byte", async () => {
    const [admin, stranger] = [await person(), await person()];
    const space = await spaceOf(admin);
    await domain(space, "team.example.com");
    await domain(stranger.accountId, "own.example.com");
    await domain(admin.accountId, "admins.example.com");
    const notLive: string[] = [];
    for (const state of ["waiting", "issuing", "failed", "removing"]) {
      const other = await spaceOf(stranger);
      await domain(other, `${state}.example.com`, state);
      notLive.push(`${state}.example.com`);
    }
    const unknown = await ask("unknown.example.com", stranger.token);
    expect([unknown.status, unknown.text]).toEqual([200, '{"space":null}']);
    const others = ["team.example.com", "own.example.com", "admins.example.com", ...notLive, "not a name", "https://team.example.com/", "team.example.com:443", "192.0.2.1", "", null];
    for (const name of others) expect(await ask(name, stranger.token), String(name)).toEqual(unknown);
    // A space whose creator is suspended has no live site, for a member as for anyone.
    await sql("UPDATE accounts SET suspended_at = ? WHERE id = ?", AT, admin.accountId);
    const helper = await person();
    await member(space, helper, "admin");
    expect(await ask("team.example.com", helper.token)).toEqual(unknown);
  });

  it("is for the session alone: no session is 401, and a request that carries a key is refused", async () => {
    const admin = await person();
    await domain(await spaceOf(admin), "team.example.com");
    for (const token of [null, "0".repeat(64)]) {
      const live = await ask("team.example.com", token);
      expect([live.status, live.text]).toEqual([401, '{"error":{"code":"unauthorized"}}']);
      expect(await ask("unknown.example.com", token)).toEqual(live);
    }
    for (const token of [null, admin.token]) expect((await ask("team.example.com", token, { Authorization: `Bearer ${admin.key}` })).status).toBe(403);
  });
});

describe("GET /pages?domain=", () => {
  const kept = (response: Response) =>
    response.headers.getSetCookie().map((line) => atob(line.split(";")[0]!.split("=")[1]!.replaceAll("-", "+").replaceAll("_", "/")));
  const to = async (path: string) => {
    const response = await get(path, null);
    return [response.status, response.headers.get("location"), kept(response)];
  };

  it("keeps only a host name while the person signs in, and looks nothing up", async () => {
    // Connected or not, the answer is the same.
    await domain((await person()).accountId, "live.example.com");
    for (const name of ["live.example.com", "unknown.example.com"]) expect(await to(`/pages?domain=${name}`)).toEqual([303, "/", [`domain=${name}`]]);
    expect(await to("/pages?domain=Pages.Example.com.&next=https://evil.example")).toEqual([303, "/", ["domain=pages.example.com"]]);
    // Anything that is not a host name is dropped, and the visitor is answered as at /pages.
    for (const bad of ["https://evil.example/", "//evil.example", "evil.example/path", "a@evil.example", "localhost", "192.0.2.1", "a b.example.com", ""]) {
      expect(await to(`/pages?${new URLSearchParams({ domain: bad })}`), bad).toEqual([303, "/", []]);
    }
  });

  it("takes a person who is signed in and arrives from the domain through the hop to the same address, then the shell", async () => {
    const navigation = { "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" };
    const hop = await get("/pages?domain=pages.example.com", null, { ...navigation, "sec-fetch-site": "cross-site" });
    expect([hop.status, hop.headers.getSetCookie()]).toEqual([200, []]);
    expect(await hop.text()).toContain('<meta http-equiv="refresh" content="0;url=/pages?domain=pages.example.com">');
    const shell = await get("/pages?domain=pages.example.com", (await person()).token, { ...navigation, "sec-fetch-site": "same-origin" });
    expect(await shell.text()).toContain('<div id="root">');
  });
});
