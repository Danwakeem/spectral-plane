// Connecting, checking and removing a space's own domain (T-0260, R-0027 §2 to §4): the capabilities on D1 in workerd, with the Worker's own
// Cloudflare and DNS clients answered by the stand-in of domain-standin.ts. Nothing here reaches Cloudflare or a resolver.
import {
  checkDomain,
  connectDomain,
  DOMAIN_CAP,
  DOMAIN_CLAIMS_PER_ACCOUNT,
  DOMAIN_JOB_ROWS,
  domainName,
  getDomain,
  readSession,
  removeDomain,
  signIn,
  tendDomains,
  viewSiteHost,
} from "@spectral/core";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { domainClients } from "../src/domains";
import type { Env } from "../src/env";
import worker from "../src/index";
import { artifactStore } from "../src/store";
import { domainStandIn, STANDIN_TOKEN, STANDIN_ZONE } from "./domain-standin";
import { call, env, headers, migrate } from "./helpers";

const FOUNDER = "founder-test-key";
const store = () => artifactStore(env);
const HOST = "pages.example.com";
const MINUTE = 60_000;

let cloud = domainStandIn();
const configured = (): Env => ({ ...env, CF_HOSTNAMES_TOKEN: STANDIN_TOKEN, CF_ZONE_ID: STANDIN_ZONE, DOMAIN_FETCH: cloud.fetch });

beforeAll(migrate);
beforeEach(async () => {
  cloud = domainStandIn();
  await env.DB.batch(
    ["domains", "domain_quota", "page_names", "invites", "space_members", "spaces", "takedowns", "links", "versions", "artifacts", "sessions", "account_keys", "identities", "accounts"].map((t) =>
      env.DB.prepare(`DELETE FROM ${t}`),
    ),
  );
});

interface Person { accountId: string; key: string; token: string; csrf: string }
let next = 26000;
async function person(): Promise<Person> {
  const subject = String(next++);
  const made = await (await call("/v1/accounts", { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" })).json<{ accountId: string; key: string }>();
  await env.DB.prepare("UPDATE accounts SET github_id = ?, github_login = ? WHERE id = ?").bind(Number(subject), `n${subject}`, made.accountId).run();
  const ctx = { principal: null, store: store(), now: new Date() };
  const signed = await signIn({ provider: "github", subject, name: `n${subject}` }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  const read = await readSession({ token: signed.value.token }, ctx);
  if (!read.ok) throw new Error("session");
  return { accountId: made.accountId, key: made.key, token: signed.value.token, csrf: read.value.csrf };
}

/** The context of a request `later` ms from now. */
const ctx = (later = 0, clients = domainClients(configured())) => ({ store: store(), now: new Date(Date.now() + later), viewBase: new URL(env.VIEW_BASE), houseGithubId: undefined, domains: clients });
const input = (p: Person, more: Record<string, unknown> = {}) => ({ token: p.token, csrf: p.csrf, ...more });
const connect = (p: Person, hostname: string = HOST, more: Record<string, unknown> = {}) => connectDomain(input(p, { hostname, ...more }), ctx());
const check = (p: Person, more: Record<string, unknown> = {}, later = 0) => checkDomain(input(p, more), ctx(later));
const remove = (p: Person, more: Record<string, unknown> = {}) => removeDomain(input(p, more), ctx());
const tend = (run: "frequent" | "nightly", later = 0) => tendDomains(run, ctx(later));

async function domainOf(result: ReturnType<typeof getDomain>) {
  const answer = await result;
  if (!answer.ok) throw new Error(`${answer.error.code}: ${answer.error.message}`);
  return answer.value.domain;
}
const stateOf = async (p: Person) => (await domainOf(getDomain(input(p), ctx())))?.state ?? null;
/** Writes the record the claim asks for at the stand-in's DNS. */
async function pointAt(p: Person, more: Record<string, unknown> = {}) {
  const domain = (await domainOf(getDomain(input(p, more), ctx())))!;
  cloud.dns.set(domain.hostname, { cname: domain.record.target });
}
/** Connects, adds the record, checks, activates and checks: a live domain. */
async function live(p: Person, hostname = HOST) {
  await domainOf(connect(p, hostname));
  await pointAt(p);
  await domainOf(check(p));
  cloud.activate();
  expect((await domainOf(check(p)))?.state).toBe("live");
}
const served = async (hostname = HOST) => (await viewSiteHost({ host: hostname }, { store: store() })).ok;
const rows = async () => (await env.DB.prepare("SELECT owner, hostname, state, held, cf_id AS cfId, reason FROM domains ORDER BY rowid").all<{ owner: string; hostname: string; state: string; held: number; cfId: string | null; reason: string | null }>()).results;
const held = async () => (await env.DB.prepare("SELECT COUNT(*) AS n FROM domains WHERE held = 1").first<{ n: number }>())!.n;
const sql = (query: string, ...binds: unknown[]) => env.DB.prepare(query).bind(...binds).run();
/** `n` rows of other owners that hold a place. */
const fill = (n: number) =>
  env.DB.batch(
    Array.from({ length: n }, (_, i) =>
      env.DB.prepare("INSERT INTO domains (id, owner, hostname, token, state, held, cf_id, created_by, created_at, checked_at) VALUES (?, ?, ?, 'tok', 'failed', 1, ?, 'x', 'x', ?)")
        .bind(`fill-${i}`, `owner-${i}`, `n${i}.example.org`, `fill-${i}`, new Date().toISOString()),
    ),
  );

describe("the names that may be connected", () => {
  it.each([
    ["Pages.Example.COM.", "pages.example.com"],
    [" pages.example.com ", "pages.example.com"],
    ["a.b.example.co.uk", "a.b.example.co.uk"],
    ["bücher.example.com", "xn--bcher-kva.example.com"],
  ])("takes %j", (given, hostname) => expect(domainName(given)).toEqual({ hostname }));

  it.each([
    "example.com", "example.co.uk", "localhost", "192.0.2.1", "[2001:db8::1]", "*.example.com", "pages.example.com:443", "pages.example.com/x",
    "https://pages.example.com", "a@pages.example.com", "pages%2eexample.com", "pages.example.com?name=a", "speck.page", "app.speck.page",
    "x.domains.speck.page", "me.workers.dev", "printer.office.local", "a.b.localhost", "a.b.internal", "1.0.0.127.in-addr.arpa",
    `${"a".repeat(64)}.example.com`, `${"a.".repeat(130)}com`, "", null, 7,
  ])("refuses %j", (given) => expect(domainName(given)).toHaveProperty("problem"));
});

describe("connect, check, live", () => {
  it("shows the record and creates nothing, says why a record is wrong, then creates once and goes live", async () => {
    const a = await person();
    expect(await domainOf(getDomain(input(a), ctx()))).toBeNull();

    const claim = (await domainOf(connect(a, "Pages.Example.com")))!;
    expect(claim).toMatchObject({ hostname: HOST, state: "waiting", reason: null, record: { type: "CNAME", name: HOST } });
    expect(claim.record.target).toMatch(/^[0-9a-z]{26}\.domains\.speck\.page$/);
    expect(cloud.hostnames.size).toBe(0);

    for (const [record, words] of [
      [undefined, /no DNS record/],
      [{ cname: "elsewhere.example.net" }, /points somewhere else/],
      [{ cname: `x${claim.record.target}` }, /points somewhere else/], [{ cname: `${claim.record.target}.example.net` }, /points somewhere else/],
      [{ proxied: true }, /DNS only/],
    ] as const) {
      if (record) cloud.dns.set(HOST, record);
      const failed = (await domainOf(check(a)))!;
      expect([failed.state, failed.reason]).toEqual(["failed", expect.stringMatching(words)]);
    }
    expect([cloud.creates(), await held()]).toEqual([0, 0]);

    cloud.dns.set(HOST, { cname: claim.record.target.toUpperCase() });
    expect((await domainOf(check(a)))!.state).toBe("issuing");
    expect([cloud.creates(), await held(), await served()]).toEqual([1, 1, false]);
    // One status is not both; checking again creates nothing more.
    cloud.activate("active", "pending_issuance");
    expect((await domainOf(check(a)))!.state).toBe("issuing");
    cloud.activate();
    expect((await domainOf(check(a)))!.state).toBe("live");
    expect([cloud.creates(), await served()]).toEqual([1, true]);
  });

  it("takes no empty DNS answer for a claim that is not live", async () => {
    const a = await person();
    await domainOf(connect(a));
    // The name exists and neither question returns a record.
    cloud.dns.set(HOST, {});
    // A waiting claim, then the failed one it becomes.
    for (let i = 0; i < 2; i++) expect(await domainOf(check(a))).toMatchObject({ state: "failed", reason: expect.stringMatching(/no DNS record/) });
    expect([cloud.creates(), await held()]).toEqual([0, 0]);
    await pointAt(a);
    expect((await domainOf(check(a)))!.state).toBe("issuing");
    cloud.dns.set(HOST, {});
    expect((await domainOf(check(a)))!.state).toBe("failed");
  });

  it("changes nothing when DNS or the quota cannot be read", async () => {
    const a = await person();
    await domainOf(connect(a));
    await pointAt(a);
    cloud.failDns = true;
    expect(await check(a)).toMatchObject({ ok: false, error: { code: "unavailable" } });
    cloud.failDns = false;
    cloud.failQuota = true;
    expect(await check(a)).toMatchObject({ ok: false, error: { code: "unavailable" } });
    expect([await stateOf(a), cloud.creates(), await held()]).toEqual(["waiting", 0, 0]);
  });

  it.each([
    ["moved", "active", /no longer points/],
    ["blocked", "pending_validation", /refused/],
    ["deleted", "pending_validation", /dropped/],
    ["pending", "validation_timed_out", /No certificate/],
  ])("fails on Cloudflare's %s / %s, and asks for a recheck on the next press", async (status, sslStatus, words) => {
    const a = await person();
    await domainOf(connect(a));
    await pointAt(a);
    await domainOf(check(a));
    cloud.activate(status, sslStatus);
    const failed = (await domainOf(check(a)))!;
    expect([failed.state, failed.reason]).toEqual(["failed", expect.stringMatching(words)]);
    cloud.activate();
    expect((await domainOf(check(a)))!.state).toBe("live");
    expect(cloud.calls.filter((c) => c.startsWith("PATCH "))).toHaveLength(1);
    expect(cloud.creates()).toBe(1);
  });
});

describe("who holds a name", () => {
  it("lets a newer claim that passes DNS take the hostname and its place, and no other", async () => {
    const [a, b] = [await person(), await person()];
    await live(a);
    const id = cloud.named(HOST)[0]!.id;

    // B may claim the name, which changes nothing for A until B's own target is in DNS.
    await domainOf(connect(b));
    expect((await domainOf(check(b)))!.state).toBe("failed");
    expect([await stateOf(a), await served(), await held()]).toEqual(["live", true, 1]);

    await pointAt(b);
    cloud.used = DOMAIN_CAP;
    // Full or not: a takeover creates nothing.
    expect((await domainOf(check(b)))!.state).toBe("live");
    expect([await held(), cloud.creates(), cloud.hostnames.size]).toEqual([1, 1, 1]);
    expect(await rows()).toMatchObject([
      { owner: a.accountId, state: "failed", held: 0, cfId: null, reason: expect.stringMatching(/Another claim/) },
      { owner: b.accountId, state: "live", held: 1, cfId: id },
    ]);
    expect((await viewSiteHost({ host: HOST }, { store: store() })).ok).toBe(true);
    // A's own check, on a record that names B, gets nothing back.
    expect((await domainOf(check(a)))!.state).toBe("failed");
    expect(await stateOf(b)).toBe("live");
  });

  it("lets a pending claim block nobody", async () => {
    const [a, b] = [await person(), await person()];
    await domainOf(connect(a));
    await live(b);
    expect(await served()).toBe(true);
  });

  it("gives a removed name to another only once DNS names the new claim", async () => {
    const [a, b] = [await person(), await person()];
    await live(a);
    const left = cloud.dns.get(HOST)!;
    cloud.failDelete = true;
    expect(await domainOf(remove(a))).toBeNull();
    await domainOf(connect(b));
    // The record A left behind proves nothing for B.
    expect((await domainOf(check(b)))!.reason).toMatch(/points somewhere else/);
    expect(cloud.dns.get(HOST)).toEqual(left);
    expect(await served()).toBe(false);
    await pointAt(b);
    expect((await domainOf(check(b)))!.state).toBe("live");
    // A's row went to B with its place: the cron has nothing to delete.
    cloud.failDelete = false;
    await tend("frequent");
    expect([(await rows()).map((r) => r.owner), await held(), cloud.hostnames.size]).toEqual([[b.accountId], 1, 1]);
  });
});

describe("the cap", () => {
  it("refuses the 51st place before any create, also for two at once", async () => {
    const [a, b] = [await person(), await person()];
    await domainOf(connect(a));
    await domainOf(connect(b, "other.example.com"));
    await pointAt(a);
    await pointAt(b);
    await fill(DOMAIN_CAP - 1);
    const results = await Promise.all([check(a), check(b)]);
    expect(results.map((r) => (r.ok ? r.value.domain!.state : r.error.code)).sort()).toEqual(["issuing", "limit_reached"]);
    expect([await held(), cloud.creates()]).toEqual([DOMAIN_CAP, 1]);
    expect(await check(results[0]!.ok ? b : a)).toMatchObject({ ok: false, error: { code: "limit_reached" } });
    expect(cloud.creates()).toBe(1);
  });

  it("holds in the store's one batch for simultaneous attempts", async () => {
    await fill(DOMAIN_CAP - 3);
    for (let i = 0; i < 8; i++) {
      await sql("INSERT INTO domains (id, owner, hostname, token, state, held, created_by, created_at) VALUES (?, ?, ?, 'tok', 'waiting', 0, 'x', 'x')", `c${i}`, `c${i}`, `c${i}.example.net`);
    }
    const at = new Date().toISOString();
    const outcomes = await Promise.all(Array.from({ length: 8 }, (_, i) => store().reserveDomain({ id: `c${i}`, max: DOMAIN_CAP, at, replaced: "r" })));
    expect(outcomes.filter((o) => o === "reserved")).toHaveLength(3);
    expect(await held()).toBe(DOMAIN_CAP);
  });

  it("refuses when Cloudflare's own count is at the cap, at connect and at the check", async () => {
    const a = await person();
    cloud.used = DOMAIN_CAP;
    expect(await connect(a)).toMatchObject({ ok: false, error: { code: "limit_reached" } });
    expect(await rows()).toEqual([]);
    cloud.used = DOMAIN_CAP - 1;
    await domainOf(connect(a));
    await pointAt(a);
    cloud.used = DOMAIN_CAP;
    expect(await check(a)).toMatchObject({ ok: false, error: { code: "limit_reached" } });
    expect([cloud.creates(), await held()]).toEqual([0, 0]);
  });

  it.each(["before", "after"] as const)("keeps the place of a create lost %s it arrived, until Cloudflare is asked by name", async (lost) => {
    const a = await person();
    await domainOf(connect(a));
    await pointAt(a);
    cloud.failCreate = lost;
    expect((await domainOf(check(a)))!.state).toBe("issuing");
    expect([await held(), cloud.creates()]).toEqual([1, 1]);
    // Too soon to believe "not there", and too soon to send another.
    await tend("frequent");
    await domainOf(check(a));
    if (lost === "before") expect([(await rows())[0]!.held, cloud.creates()]).toEqual([1, 1]);
    cloud.failCreate = null;
    await tend("frequent", 10 * MINUTE);
    if (lost === "after") {
      expect((await rows())[0]).toMatchObject({ held: 1, cfId: cloud.named(HOST)[0]!.id, state: "issuing" });
      cloud.activate();
      await tend("frequent", 11 * MINUTE);
      expect(await stateOf(a)).toBe("live");
    } else {
      expect((await rows())[0]).toMatchObject({ held: 0, state: "failed", reason: expect.stringMatching(/try once more/) });
      expect((await domainOf(check(a)))!.state).toBe("issuing");
      expect([await held(), cloud.creates()]).toEqual([1, 2]);
    }
  });
});

describe("a lost create, while the zone has other hostnames", () => {
  /** A claim whose create was lost, on a zone where `total_count` is more than the list by name returns. */
  async function lostCreate(lost: "before" | "after") {
    cloud.hostnames.set("other", { id: "other", hostname: "other.example.org", status: "active", sslStatus: "active" });
    const a = await person();
    await domainOf(connect(a));
    await pointAt(a);
    cloud.failCreate = lost;
    await domainOf(check(a));
    cloud.failCreate = null;
    return a;
  }

  it("is recorded by the cron when it arrived, and freed by the cron when it did not", async () => {
    await lostCreate("after");
    await tend("frequent", 10 * MINUTE);
    expect((await rows())[0]).toMatchObject({ held: 1, cfId: cloud.named(HOST)[0]!.id });
    await env.DB.prepare("DELETE FROM domains").run();
    cloud.hostnames.clear();

    await lostCreate("before");
    await tend("frequent", 10 * MINUTE);
    expect([(await rows())[0]!.held, await held()]).toEqual([0, 0]);
  });

  it("lets Check again send another", async () => {
    const a = await lostCreate("before");
    expect((await domainOf(check(a, {}, 10 * MINUTE)))!.state).toBe("issuing");
    expect([cloud.creates(), cloud.named(HOST).length]).toEqual([2, 1]);
  });

  it.each(["before", "after"] as const)("lets Remove finish (lost %s it arrived)", async (lost) => {
    const a = await lostCreate(lost);
    await removeDomain(input(a), ctx(10 * MINUTE));
    expect([await rows(), cloud.named(HOST).length]).toEqual([[], 0]);
  });
});

describe("removal and the cron", () => {
  it("stops serving in the same write, keeps the place until the delete is confirmed, and lets the owner connect another", async () => {
    const a = await person();
    await live(a);
    cloud.failDelete = true;
    expect(await domainOf(remove(a))).toBeNull();
    expect([await served(), await held(), cloud.hostnames.size]).toEqual([false, 1, 1]);
    expect((await rows())[0]).toMatchObject({ state: "removing", held: 1 });
    await tend("frequent");
    expect(await held()).toBe(1);

    expect((await domainOf(connect(a, "new.example.com")))!.state).toBe("waiting");
    cloud.failDelete = false;
    await tend("frequent");
    expect([await held(), cloud.hostnames.size]).toEqual([0, 0]);
    expect((await rows()).map((r) => r.hostname)).toEqual(["new.example.com"]);
  });

  it("deletes a claim that holds nothing at once", async () => {
    const a = await person();
    await domainOf(connect(a));
    const calls = cloud.calls.length;
    await domainOf(remove(a));
    expect([await rows(), cloud.calls.length]).toEqual([[], calls]);
  });

  it("marks a live domain failed at night when the record or Cloudflare no longer says so, and reads the count", async () => {
    const [a, b, c] = [await person(), await person(), await person()];
    await live(a, "a.example.com");
    await live(b, "b.example.com");
    await live(c, "c.example.com");
    cloud.dns.set("a.example.com", { cname: "elsewhere.example.net" });
    cloud.named("b.example.com")[0]!.status = "pending";
    // A renewal's certificate status does not take a live domain down.
    cloud.named("c.example.com")[0]!.sslStatus = "pending_issuance";
    cloud.used = 7;
    expect(await tend("nightly", MINUTE)).toEqual({ uncounted: true });
    expect([await stateOf(a), await stateOf(b), await stateOf(c)]).toEqual(["failed", "failed", "live"]);
    expect([await served("a.example.com"), await served("c.example.com"), await held()]).toEqual([false, true, 3]);
    expect(await env.DB.prepare("SELECT used FROM domain_quota").first()).toEqual({ used: 7 });
  });

  it("frees the place once Cloudflare has dropped a failed hostname", async () => {
    const a = await person();
    await live(a);
    cloud.dns.delete(HOST);
    await tend("nightly", MINUTE);
    cloud.hostnames.clear();
    await tend("nightly", 2 * MINUTE);
    await tend("frequent", 20 * MINUTE);
    expect((await rows())[0]).toMatchObject({ held: 0, state: "failed", cfId: null });
  });

  it("stops serving at once a live domain Cloudflare no longer has", async () => {
    const a = await person();
    await live(a);
    cloud.hostnames.clear();
    await tend("nightly", MINUTE);
    expect([await served(), (await rows())[0]]).toMatchObject([false, { state: "failed", held: 1, cfId: null, reason: expect.stringMatching(/dropped/) }]);
    await tend("frequent", 20 * MINUTE);
    expect(await held()).toBe(0);
  });

  /** The stand-in, except for the requests `say` answers itself. */
  const otherwise = (say: (url: string, init: RequestInit) => Response | Promise<Response | undefined> | undefined) => {
    const real = cloud.fetch;
    return domainClients({ ...configured(), DOMAIN_FETCH: async (url: string, init: RequestInit) => (await say(url, init)) ?? real(url, init) });
  };
  // A 404 that says nothing of the hostname: the zone's route or id is wrong, or something else answered.
  const otherNotFound = [
    () => Response.json({ success: false, errors: [{ code: 7003, message: "No route for the URI" }], result: null }, { status: 404 }),
    () => Response.json({ success: false, errors: [{ code: 1431 }], result: null }, { status: 404 }),
    () => new Response("<html>not found</html>", { status: 404 }),
    () => Response.json({ success: false }, { status: 404 }),
  ];

  it.each(otherNotFound)("keeps the place when a delete is answered with another 404 (%#)", async (answer) => {
    const a = await person();
    await live(a);
    await removeDomain(input(a), ctx(0, otherwise((_url, init) => (init.method === "DELETE" ? answer() : undefined))));
    expect([await served(), await held(), cloud.hostnames.size]).toEqual([false, 1, 1]);
    await tend("frequent", MINUTE);
    expect([await held(), cloud.hostnames.size]).toEqual([0, 0]);
  });

  it.each(otherNotFound)("leaves a live domain live when reading its hostname is answered with another 404 (%#)", async (answer) => {
    const a = await person();
    await live(a);
    await tendDomains("nightly", ctx(MINUTE, otherwise((url) => (url.includes("/custom_hostnames/standin-") ? answer() : undefined))));
    expect([await served(), (await rows())[0]]).toMatchObject([true, { state: "live", cfId: "standin-1" }]);
  });

  it.each([
    { page: 1, per_page: 20, count: 20, total_count: 45, total_pages: 3 },
    { total_pages: 2 },
    { total_count: 21 },
    undefined,
    // A full page, though the paging says it is the only one.
    { page: 1, per_page: 1000, count: 1000, total_count: 1000, total_pages: 1 },
  ])("keeps the place when the list that lacks the name may not be all of it (%j)", async (result_info) => {
    const a = await person();
    await domainOf(connect(a));
    await pointAt(a);
    cloud.failCreate = "after";
    await check(a);
    cloud.failCreate = null;
    const others = Array.from({ length: result_info?.count ?? 20 }, (_, i) => ({ id: `z${i}`, hostname: `z${i}.example.org`, status: "active", ssl: { status: "active" } }));
    const partial = otherwise((url) => (url.includes("custom_hostnames?") ? Response.json({ success: true, errors: [], result: others, result_info }) : undefined));
    await tendDomains("frequent", ctx(10 * MINUTE, partial));
    await removeDomain(input(a), ctx(20 * MINUTE, partial));
    expect([await held(), cloud.hostnames.size]).toEqual([1, 1]);
    await tend("frequent", 30 * MINUTE);
    expect([await held(), cloud.hostnames.size]).toEqual([0, 0]);
  });

  it("counts the hostname of a create that a check sends while the domain is being removed", async () => {
    const a = await person();
    await domainOf(connect(a));
    await pointAt(a);
    cloud.failCreate = "before";
    await check(a);
    cloud.failCreate = null;
    // Forced order: the removal reads the row; a check retries the create, which is held on its way; the removal then writes and looks.
    let arrive!: () => void;
    const gate = new Promise<void>((resolve) => (arrive = resolve));
    let sent!: () => void;
    const posted = new Promise<void>((resolve) => (sent = resolve));
    const slow = otherwise(async (_url, init) => {
      if (init.method === "POST") {
        sent();
        await gate;
      }
      return undefined;
    });
    let checking!: ReturnType<typeof checkDomain>;
    const base = ctx(10 * MINUTE);
    const hooked = {
      ...base.store,
      removeDomain: async (id: string) => {
        checking = checkDomain(input(a), ctx(10 * MINUTE, slow));
        await posted;
        await base.store.removeDomain(id);
      },
    };
    await removeDomain(input(a), { ...base, store: hooked });
    arrive();
    await checking;
    expect([await held(), cloud.hostnames.size]).toEqual([1, 1]);
    await tend("frequent", 20 * MINUTE);
    expect([await held(), cloud.hostnames.size]).toEqual([0, 0]);
  });

  it("does not delete a removed row whose id was cleared and whose create was sent again since it was read", async () => {
    const a = await person();
    await live(a);
    // Forced order: the removal reads the row and its id; one check finds the hostname gone and clears the id, the next sends a create,
    // which is held on its way; the removal then writes, deletes the old id and deletes the row.
    let arrive!: () => void;
    const gate = new Promise<void>((resolve) => (arrive = resolve));
    let sent!: () => void;
    const posted = new Promise<void>((resolve) => (sent = resolve));
    const slow = otherwise(async (_url, init) => {
      if (init.method === "POST") {
        sent();
        await gate;
      }
      return undefined;
    });
    let checking!: ReturnType<typeof checkDomain>;
    const base = ctx(10 * MINUTE);
    const hooked = {
      ...base.store,
      removeDomain: async (id: string) => {
        cloud.hostnames.clear();
        await domainOf(check(a, {}, 10 * MINUTE));
        expect((await rows())[0]).toMatchObject({ held: 1, cfId: null });
        checking = checkDomain(input(a), ctx(10 * MINUTE, slow));
        await posted;
        await base.store.removeDomain(id);
      },
    };
    await removeDomain(input(a), { ...base, store: hooked });
    arrive();
    await checking;
    expect([await held(), cloud.hostnames.size]).toEqual([1, 1]);
    await tend("frequent", 20 * MINUTE);
    expect([await held(), cloud.hostnames.size]).toEqual([0, 0]);
  });

  it("keeps a live domain live on an answer with no record, until Cloudflare says it has moved", async () => {
    const a = await person();
    await live(a);
    // The name exists and neither question returns a record.
    cloud.dns.set(HOST, {});
    await tend("nightly", MINUTE);
    expect((await domainOf(check(a)))!.state).toBe("live");
    expect(await served()).toBe(true);
    cloud.activate("moved");
    await tend("nightly", 2 * MINUTE);
    expect([await served(), (await rows())[0]!.reason]).toEqual([false, expect.stringMatching(/no longer points here/)]);
  });

  it("looks at only so many rows in one run", async () => {
    await fill(DOMAIN_CAP);
    await sql("UPDATE domains SET state = 'removing'");
    await tend("frequent");
    expect(cloud.calls).toHaveLength(DOMAIN_JOB_ROWS.frequent);
    expect(await held()).toBe(DOMAIN_CAP - DOMAIN_JOB_ROWS.frequent);
  });

  it("runs from the Worker's two crons, and asks nothing where domains are not configured", async () => {
    const a = await person();
    await live(a);
    cloud.failDelete = true;
    await domainOf(remove(a));
    cloud.failDelete = false;
    const run = (cron: string, on: Env) => worker.scheduled!({ cron, scheduledTime: Date.now() } as never, on as never);
    const before = cloud.calls.length;
    for (const on of [{ ...configured(), CF_HOSTNAMES_TOKEN: undefined }, { ...configured(), CF_ZONE_ID: undefined }]) {
      await run("*/10 * * * *", on);
      await run("17 3 * * *", on);
    }
    expect([cloud.calls.length, await held()]).toEqual([before, 1]);
    await run("*/10 * * * *", configured());
    expect(await held()).toBe(0);
    await run("17 3 * * *", configured());
    expect(cloud.calls.at(-1)).toMatch(/\/quota$/);
  });
});

describe("spaces and limits", () => {
  async function spaceOf(admin: Person) {
    const id = crypto.randomUUID();
    const at = new Date().toISOString();
    await sql("INSERT INTO spaces (id, name, created_by, created_at, public_pages) VALUES (?, 'Team', ?, ?, 1)", id, admin.accountId, at);
    await sql("INSERT INTO space_members (space_id, account_id, role, added_at) VALUES (?, ?, 'admin', ?)", id, admin.accountId, at);
    return id;
  }

  it("removes a space's domain with the space", async () => {
    const a = await person();
    const space = await spaceOf(a);
    await domainOf(connect(a, HOST, { space }));
    await pointAt(a, { space });
    await domainOf(check(a, { space }));
    cloud.activate();
    await domainOf(check(a, { space }));
    expect(await served()).toBe(true);
    expect(await store().deleteSpace({ space, by: a.accountId })).toBe("deleted");
    expect([await served(), (await rows())[0]!.state]).toEqual([false, "removing"]);
    await tend("frequent");
    expect([await rows(), cloud.hostnames.size]).toEqual([[], 0]);
  });

  it("bounds the claims of one account", async () => {
    const a = await person();
    for (let i = 0; i < DOMAIN_CLAIMS_PER_ACCOUNT; i++) await domainOf(connect(a, `s${i}.example.com`, { space: await spaceOf(a) }));
    expect(await connect(a)).toMatchObject({ ok: false, error: { code: "limit_reached" } });
  });
});

describe("a call to Cloudflare or the resolver that does not succeed (T-0268)", () => {
  const REFUSED = /not set up correctly on our side yet\. Nothing is wrong with your record/;
  const SILENT = /did not answer just now/;
  // The log guard keeps the console it finds when it loads, so the clients are loaded again behind a spy.
  const lines: string[] = [];
  let fresh: typeof domainClients;
  beforeAll(async () => {
    const spy = vi.spyOn(console, "error").mockImplementation((line) => void lines.push(String(line)));
    vi.resetModules();
    ({ domainClients: fresh } = await import("../src/domains"));
    return () => spy.mockRestore();
  });
  beforeEach(() => void (lines.length = 0));

  const press = (p: Person, later = 0) => checkDomain(input(p), ctx(later, fresh(configured())));
  /** A claim whose record is right. */
  async function ready() {
    const a = await person();
    await domainOf(connect(a));
    await pointAt(a);
    return a;
  }
  /** What an answer says, holding a name and a token that must reach no log. */
  const telling = [{ code: 10000, message: `no access to ${HOST} with Bearer v1.0-abcdef0123456789` }, { code: "secret-code" }, ...[1, 2, 3, 4, 5].map((code) => ({ code }))];

  it.each([401, 403])("says on a %i from the quota that the service is not set up, logs the status and codes alone, and takes no place", async (status) => {
    await fill(2);
    const a = await ready();
    cloud.refuse.quota = { status, errors: telling };
    expect(await press(a)).toMatchObject({ ok: false, error: { code: "unavailable", message: expect.stringMatching(REFUSED) } });
    expect(lines).toEqual([`{"event":"domain_cloudflare","op":"quota","status":${status},"codes":[10000,1,2,3,4]}`]);
    expect([await held(), cloud.creates(), await stateOf(a)]).toEqual([2, 0, "waiting"]);
  });

  it("says the same of a refused create, keeps the one place reserved before it, and frees none", async () => {
    await fill(2);
    const a = await ready();
    cloud.refuse.create = { status: 403, errors: telling };
    expect(await press(a)).toMatchObject({ ok: false, error: { message: expect.stringMatching(REFUSED) } });
    expect(lines).toEqual(['{"event":"domain_cloudflare","op":"create","status":403,"codes":[10000,1,2,3,4]}']);
    expect(await held()).toBe(3);
    expect(await domainOf(getDomain(input(a), ctx()))).toMatchObject({ state: "failed", reason: expect.stringMatching(/record was found/) });
    // Set right again: the next press, once the create has had its time, sends it and takes no second place.
    delete cloud.refuse.create;
    expect((await domainOf(press(a, 10 * MINUTE)))!.state).toBe("issuing");
    expect([await held(), cloud.creates()]).toEqual([3, 2]);
  });

  it("keeps today's words for a 500, and for a call that gets no answer logs a null status", async () => {
    const a = await ready();
    cloud.refuse.quota = { status: 500 };
    expect(await press(a)).toMatchObject({ ok: false, error: { message: expect.stringMatching(SILENT) } });
    cloud.refuse = {};
    cloud.failCreate = "before";
    expect((await domainOf(press(a)))!.state).toBe("issuing");
    expect(lines).toEqual([
      '{"event":"domain_cloudflare","op":"quota","status":500,"codes":[9109]}',
      '{"event":"domain_cloudflare","op":"create","status":null,"codes":[]}',
    ]);
  });

  it("logs a DNS read that fails by its status alone", async () => {
    const a = await ready();
    cloud.failDns = true;
    await press(a);
    expect(lines).toEqual(['{"event":"domain_dns","status":500}']);
  });

  it.each([[403, REFUSED], [500, SILENT]])("drops the record problem once the record is right, though the call then gets a %i", async (status, words) => {
    const a = await person();
    await domainOf(connect(a));
    cloud.dns.set(HOST, { proxied: true });
    expect((await domainOf(press(a)))!.reason).toMatch(/DNS only/);
    await pointAt(a);
    cloud.refuse.quota = { status };
    expect(await press(a)).toMatchObject({ ok: false, error: { message: expect.stringMatching(words) } });
    expect(await domainOf(getDomain(input(a), ctx()))).toMatchObject({ state: "failed", reason: expect.stringMatching(/record was found/) });
    expect([await held(), cloud.creates()]).toEqual([0, 0]);
  });

  it.each([["recheck", 403], ["recheck", 500], ["get", 403], ["get", 500]] as const)("does so for a domain that holds its place, on %s answering %i", async (op, status) => {
    const a = await ready();
    await domainOf(press(a));
    cloud.dns.set(HOST, { proxied: true });
    await press(a);
    await pointAt(a);
    cloud.refuse[op] = { status };
    const said = await press(a);
    if (status === 403) expect(said).toMatchObject({ ok: false, error: { message: expect.stringMatching(REFUSED) } });
    else if (op === "recheck") expect(said).toMatchObject({ ok: false, error: { message: expect.stringMatching(SILENT) } });
    expect(await domainOf(getDomain(input(a), ctx()))).toMatchObject({ state: "failed", reason: expect.stringMatching(/record was found/) });
    expect([await held(), cloud.creates()]).toEqual([1, 1]);
  });
});
