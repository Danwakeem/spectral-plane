// Limits per account, suspension, and the founder's reach and take-down (T-0062, R-0010 S2). One test per
// line of the task's threat model. Every key here is made up for the test, except the ones the founder key makes.
import type { Env } from "../src/env";
import { artifactStore } from "../src/store";
import { ACCOUNT_LIMITS, reviseArtifact, viewArtifact, viewImage, viewState, writeState } from "@spectral/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetFlags } from "../src/flags";
import { call, E2E_KEY, env, headers, httpPublish, KEY, linkIdOf, META, migrate, OTHER_KEY, tool } from "./helpers";

const FOUNDER = "founder-test-key";
const PNG = btoa(String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(40).fill(7)));
const PNG_BYTES = 48;
const html = (title: string) => `<!doctype html>${META}<p>${title}</p>`;
const page = (title: string) => ({ title, html: html(title) });
const PAGE_BYTES = new TextEncoder().encode(html("x")).byteLength;

beforeAll(migrate);
beforeEach(() => {
  resetFlags();
  // Every flag is on, so that the core's rules are what refuses.
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    const body = JSON.parse(init!.body as string);
    return Response.json({
      flags: Object.fromEntries(body.flag_keys_to_evaluate.map((k: string) => [k, { enabled: true }])),
      errorsWhileComputingFlags: false,
    });
  });
});
afterEach(() => vi.restoreAllMocks());

const post = (path: string, body: unknown, key: string | null, extra: Record<string, string> = {}) =>
  call(path, {
    method: "POST",
    headers: headers(key, { "Content-Type": "application/json", ...extra }),
    body: JSON.stringify(body),
  });
const get = (path: string, key: string | null) => call(path, { headers: headers(key) });

interface Issued { accountId: string; keyId: string; key: string }
async function makeAccount(): Promise<Issued> {
  const response = await post("/v1/accounts", {}, FOUNDER);
  expect(response.status).toBe(201);
  return response.json<Issued>();
}
/** Gives the account limits of its own, as a test (or a hand-run change) may. */
const setLimits = (accountId: string, limits: { bytes?: number; pages?: number; perDay?: number }) =>
  env.DB.prepare("UPDATE accounts SET limit_bytes = ?, limit_pages = ?, limit_per_day = ? WHERE id = ?")
    .bind(limits.bytes ?? null, limits.pages ?? null, limits.perDay ?? null, accountId)
    .run();

async function publish(title: string, key: string): Promise<{ artifactId: string; link: string }> {
  const response = await httpPublish(page(title), key);
  expect(response.status, await response.clone().text()).toBe(201);
  const body = await response.json<{ artifactId: string; viewUrl: string }>();
  return { artifactId: body.artifactId, link: linkIdOf(body.viewUrl) };
}
const n = async (sql: string, ...binds: unknown[]) => (await env.DB.prepare(sql).bind(...binds).first<{ n: number }>())!.n;
const blobs = async () => (await env.ARTIFACTS.list()).objects.length;
/** Everything one account holds, and every file in the bucket: a refused request must leave all of it as it was. */
async function held(accountId: string) {
  return {
    pages: await n("SELECT COUNT(*) AS n FROM artifacts WHERE owner = ?", accountId),
    versions: await n("SELECT COUNT(*) AS n FROM versions WHERE artifact_id IN (SELECT id FROM artifacts WHERE owner = ?)", accountId),
    images: await n("SELECT COUNT(*) AS n FROM images WHERE artifact_id IN (SELECT id FROM artifacts WHERE owner = ?)", accountId),
    links: await n("SELECT COUNT(*) AS n FROM links WHERE artifact_id IN (SELECT id FROM artifacts WHERE owner = ?)", accountId),
    blobs: await blobs(),
  };
}
const refusedAs = async (response: Response, limit: RegExp) => {
  const body = await response.json<any>();
  expect(response.status, JSON.stringify(body)).toBe(429);
  expect(body.error.code).toBe("limit_reached");
  expect(body.error.message).toMatch(limit);
};
const mcpRefusedAs = (result: Awaited<ReturnType<typeof tool>>, limit: RegExp) => {
  expect(result.isError).toBe(true);
  expect(result.structuredContent.error.code).toBe("limit_reached");
  expect(result.structuredContent.error.message).toMatch(limit);
};

// The message names the account's own limit (T-0065): the tests above set 10 bytes more than one page and one image.
const STORAGE = /limit of \d+ bytes of stored pages and images/;
const PAGES = /limit of 200 pages/;
const WRITES = /200 publishes and updates in a day/;

describe("the limits of S2", () => {
  it("are written in one place, as the task states them", () => {
    expect(ACCOUNT_LIMITS).toEqual({ storageBytes: 100_000_000, pages: 200, writesPerDay: 200, liveKeys: 5, picturesPerPage: 30, picturesPerDay: 100, fetchesPerDay: 100 });
  });

  it("refuse a publish at the page limit, with a message naming it, over HTTP and MCP, and store nothing", async () => {
    const a = await makeAccount();
    await setLimits(a.accountId, { pages: 2 });
    await publish("one", a.key);
    await publish("two", a.key);
    const before = await held(a.accountId);
    await refusedAs(await httpPublish(page("three"), a.key), PAGES);
    mcpRefusedAs(await tool("publish_artifact", page("three"), a.key), PAGES);
    // Trying again changes nothing either, and leaves no file behind.
    for (let i = 0; i < 3; i++) await refusedAs(await httpPublish(page("three"), a.key), PAGES);
    expect(await held(a.accountId)).toEqual(before);
    // Updating a page is not publishing a new one.
    const first = (await get("/v1/artifacts", a.key).then((r) => r.json<any>())).artifacts[0];
    expect((await post(`/v1/artifacts/${first.artifactId}/versions`, { baseVersion: 1, ...page("again") }, a.key)).status).toBe(201);
  });

  it("refuse a publish, an update, a restore and an image at the storage limit, and store nothing", async () => {
    const a = await makeAccount();
    await setLimits(a.accountId, { bytes: PAGE_BYTES + PNG_BYTES + 10 });
    const first = await publish("x", a.key);
    expect((await post(`/v1/artifacts/${first.artifactId}/images`, { imageBase64: PNG }, a.key)).status).toBe(201);
    const before = await held(a.accountId);
    await refusedAs(await httpPublish(page("y"), a.key), STORAGE);
    mcpRefusedAs(await tool("publish_artifact", page("y"), a.key), STORAGE);
    await refusedAs(await post(`/v1/artifacts/${first.artifactId}/versions`, { baseVersion: 1, ...page("y") }, a.key), STORAGE);
    mcpRefusedAs(await tool("revise_artifact", { artifactId: first.artifactId, baseVersion: 1, ...page("y") }, a.key), STORAGE);
    // A restore makes a version too, and counts its bytes.
    await refusedAs(await post(`/v1/artifacts/${first.artifactId}/versions`, { baseVersion: 1, fromVersion: 1 }, a.key), STORAGE);
    await refusedAs(await post(`/v1/artifacts/${first.artifactId}/images`, { imageBase64: PNG }, a.key), STORAGE);
    mcpRefusedAs(await tool("add_preview_image", { artifactId: first.artifactId, imageBase64: PNG }, a.key), STORAGE);
    expect(await held(a.accountId)).toEqual(before);
    // Images count toward it: more room and the same request goes through.
    await setLimits(a.accountId, { bytes: 10 * (PAGE_BYTES + PNG_BYTES) });
    expect((await post(`/v1/artifacts/${first.artifactId}/images`, { imageBase64: PNG }, a.key)).status).toBe(201);
  });

  it("name the account's own storage limit in bytes or megabytes", async () => {
    const a = await makeAccount();
    await setLimits(a.accountId, { bytes: PAGE_BYTES + 5 });
    await publish("x", a.key);
    const small = await (await httpPublish(page("y"), a.key)).json<any>();
    expect(small.error.message).toContain(`limit of ${PAGE_BYTES + 5} bytes of stored pages and images`);
    const big = await makeAccount();
    await setLimits(big.accountId, { bytes: 2_500_000 });
    await env.DB.prepare("INSERT INTO artifacts (id, title, current_version, created_at, created_by, owner) VALUES ('fill', 'f', 1, 'x', 'agent:test', ?)").bind(big.accountId).run();
    await env.DB.prepare("INSERT INTO versions (artifact_id, version, r2_key, sha256, bytes, created_at, created_by) VALUES ('fill', 1, 'artifacts/fill/v1', 'x', 2500000, 'x', 'agent:test')").run();
    const large = await (await httpPublish(page("y"), big.key)).json<any>();
    expect(large.error.message).toContain("limit of 2.5 MB of stored pages and images");
  });

  it("leave no file behind when the write itself is refused after the file was written (storage, then daily)", async () => {
    const a = await makeAccount();
    const first = await publish("x", a.key);
    const principal = { label: "agent:test", account: a.accountId };
    // The early look is skipped, as it is for a request that passed it before the limit was reached.
    const store = { ...artifactStore(env), breach: async () => null };
    const ctx = { principal, store, now: new Date() };
    for (const limits of [{ bytes: PAGE_BYTES + 5 }, { perDay: 1 }]) {
      await setLimits(a.accountId, limits);
      const before = await held(a.accountId);
      const refused = await reviseArtifact({ artifactId: first.artifactId, baseVersion: 1, ...page("again") }, ctx);
      expect(refused).toMatchObject({ ok: false, error: { code: "limit_reached" } });
      expect(await held(a.accountId)).toEqual(before);
    }
    await setLimits(a.accountId, {});
    expect(await reviseArtifact({ artifactId: first.artifactId, baseVersion: 1, ...page("again") }, ctx)).toMatchObject({ ok: true });
  });

  it("are never passed by racing updates, and no file is left that no version names", async () => {
    const a = await makeAccount();
    const first = await publish("x", a.key);
    // Room for exactly one more version.
    await setLimits(a.accountId, { bytes: PAGE_BYTES * 2 + 40 });
    const answers = await Promise.all(
      Array.from({ length: 6 }, (_, i) => post(`/v1/artifacts/${first.artifactId}/versions`, { baseVersion: 1, ...page(`r${i}`) }, a.key)),
    );
    const statuses = answers.map((r) => r.status).sort();
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s !== 201 && s !== 409 && s !== 429)).toEqual([]);
    const stored = await held(a.accountId);
    expect(stored.versions).toBe(2);
    const named = await n(
      "SELECT (SELECT COUNT(*) FROM versions v JOIN artifacts x ON x.id = v.artifact_id WHERE x.owner = ?1) + (SELECT COUNT(*) FROM images i JOIN artifacts x ON x.id = i.artifact_id WHERE x.owner = ?1) AS n",
      a.accountId,
    );
    expect((await env.ARTIFACTS.list({ prefix: `artifacts/${first.artifactId}/` })).objects).toHaveLength(named);
  });

  it("refuse a publish and an update at the daily limit, until the UTC day turns", async () => {
    const a = await makeAccount();
    await setLimits(a.accountId, { perDay: 3 });
    const first = await publish("one", a.key);
    expect((await post(`/v1/artifacts/${first.artifactId}/versions`, { baseVersion: 1, ...page("two") }, a.key)).status).toBe(201);
    expect((await post(`/v1/artifacts/${first.artifactId}/versions`, { baseVersion: 2, ...page("three") }, a.key)).status).toBe(201);
    const before = await held(a.accountId);
    await refusedAs(await post(`/v1/artifacts/${first.artifactId}/versions`, { baseVersion: 3, ...page("four") }, a.key), WRITES);
    mcpRefusedAs(await tool("revise_artifact", { artifactId: first.artifactId, baseVersion: 3, ...page("four") }, a.key), WRITES);
    await refusedAs(await httpPublish(page("new"), a.key), WRITES);
    mcpRefusedAs(await tool("publish_artifact", page("new"), a.key), WRITES);
    expect(await held(a.accountId)).toEqual(before);
    // An update that was saved, sent again, is still answered: it is no new write.
    expect((await post(`/v1/artifacts/${first.artifactId}/versions`, { baseVersion: 2, ...page("three") }, a.key)).status).toBe(201);
    // Images and state are not publishes and updates.
    expect((await post(`/v1/artifacts/${first.artifactId}/images`, { imageBase64: PNG }, a.key)).status).toBe(201);
    expect((await post(`/v1/artifacts/${first.artifactId}/state`, { key: "k", value: 1, baseSeq: 0 }, a.key)).status).toBe(200);
    // Yesterday's versions do not count.
    await env.DB.prepare("UPDATE versions SET created_at = '2020-01-01T00:00:00.000Z' WHERE artifact_id = ?").bind(first.artifactId).run();
    expect((await post(`/v1/artifacts/${first.artifactId}/versions`, { baseVersion: 3, ...page("four") }, a.key)).status).toBe(201);
  });

  it("are never passed by racing requests: of several at once, exactly the room's worth succeed", async () => {
    const racing = async (limits: { bytes?: number; pages?: number; perDay?: number }, room: number) => {
      const a = await makeAccount();
      await setLimits(a.accountId, limits);
      const blobsBefore = await blobs();
      const responses = await Promise.all(Array.from({ length: 6 }, (_, i) => httpPublish(page(`race ${i}`), a.key)));
      const statuses = responses.map((r) => r.status).sort();
      expect(statuses, JSON.stringify(limits)).toEqual([...Array(room).fill(201), ...Array(6 - room).fill(429)]);
      const stored = await held(a.accountId);
      expect(stored.pages).toBe(room);
      expect(stored.versions).toBe(room);
      expect(stored.links).toBe(room);
      // No file is left for a request that was refused.
      expect(stored.blobs - blobsBefore).toBe(room);
    };
    await racing({ pages: 2 }, 2);
    await racing({ perDay: 3 }, 3);
    await racing({ bytes: 2 * PAGE_BYTES + 100 }, 2);
  });

  it("are not passed by racing images either", async () => {
    const a = await makeAccount();
    const first = await publish("x", a.key);
    await setLimits(a.accountId, { bytes: PAGE_BYTES + 3 * PNG_BYTES + 5 });
    const responses = await Promise.all(Array.from({ length: 6 }, () => post(`/v1/artifacts/${first.artifactId}/images`, { imageBase64: PNG }, a.key)));
    expect(responses.map((r) => r.status).sort()).toEqual([201, 201, 201, 429, 429, 429]);
    expect((await held(a.accountId)).images).toBe(3);
  });

  it("are counted per account: one account at its limit does not stop another, and a house key or e2e is never limited", async () => {
    const a = await makeAccount();
    const b = await makeAccount();
    await setLimits(a.accountId, { pages: 1, bytes: 10 * PAGE_BYTES, perDay: 1 });
    await publish("a1", a.key);
    await refusedAs(await httpPublish(page("a2"), a.key), /limit/);
    // B's allowance is B's own: A's pages do not count against it, nor B's against A.
    await setLimits(b.accountId, { pages: 1 });
    await publish("b1", b.key);
    await refusedAs(await httpPublish(page("b2"), b.key), PAGES);
    // The house and e2e have no account: limits of the accounts do not touch them, and they are not counted.
    for (const key of [KEY, OTHER_KEY, FOUNDER, E2E_KEY]) for (let i = 0; i < 3; i++) await publish(`house ${i}`, key);
    expect(await n("SELECT COUNT(*) AS n FROM artifacts WHERE owner IS NULL")).toBeGreaterThanOrEqual(12);
    // A limit is not a way to spend another account's allowance: a key never names an account.
    expect((await held(a.accountId)).pages).toBe(1);
  });
});

describe("suspension", () => {
  const store = () => artifactStore(env as unknown as Env);
  /** What a stranger holding the page's links gets, as the viewer asks for it. */
  async function viewed(link: string, image: string) {
    const guest = new TextEncoder().encode(JSON.stringify({ key: "k", value: 2, baseSeq: 1 }));
    return {
      page: await viewArtifact({ linkId: link }, { store: store() }),
      image: await viewImage({ imageId: image }, { store: store() }),
      state: await viewState({ linkId: link }, { store: store() }),
      write: await writeState({ linkId: link, body: guest }, { store: store(), now: new Date(), writesEnabled: async () => true }),
    };
  }
  async function personWithPage() {
    const a = await makeAccount();
    const mine = await publish("mine", a.key);
    expect((await post(`/v1/artifacts/${mine.artifactId}/state`, { key: "k", value: 1, baseSeq: 0 }, a.key)).status).toBe(200);
    const image = await (await post(`/v1/artifacts/${mine.artifactId}/images`, { imageBase64: PNG }, a.key)).json<{ imageUrl: string }>();
    return { ...a, ...mine, image: new URL(image.imageUrl).pathname.replace("/i/", "") };
  }

  it("refuses every key of the account on its next request, and answers its links as unknown ones; restoring undoes it all", async () => {
    const a = await personWithPage();
    const second = await (await post(`/v1/accounts/${a.accountId}/keys`, {}, FOUNDER)).json<Issued>();
    const other = await personWithPage();
    const unknown = await viewed("abcdefghjkmnpqrstvwxyz0123", "abcdefghjkmnpqrstvwxyz0123");
    const live = await viewed(a.link, a.image);
    expect(live.page.ok && live.image.ok && live.state.ok && live.write.ok).toBe(true);
    // (The write above changed the slot; the state is then at seq 2.)

    const down = await post(`/v1/accounts/${a.accountId}/suspend`, {}, FOUNDER);
    expect(down.status).toBe(200);
    expect(await down.json()).toEqual({ accountId: a.accountId, suspended: true });

    for (const key of [a.key, second.key]) {
      for (const response of [await get("/v1/whoami", key), await get("/v1/artifacts", key), await httpPublish(page("x"), key), await post(`/v1/artifacts/${a.artifactId}/take-down`, {}, key)]) {
        expect(response.status).toBe(401);
        expect(response.headers.get("WWW-Authenticate")).toBe("Bearer");
      }
      expect((await tool("whoami", {}, key)).structuredContent.error.code).toBe("unauthorized");
      expect((await tool("publish_artifact", page("x"), key)).structuredContent.error.code).toBe("unauthorized");
    }
    // Every route a link reaches answers exactly as an unknown link does.
    expect(await viewed(a.link, a.image)).toEqual(unknown);
    // Nothing was taken down, deleted or changed to do it.
    expect(await n("SELECT COUNT(*) AS n FROM takedowns WHERE artifact_id = ?", a.artifactId)).toBe(0);
    expect(await n("SELECT COUNT(*) AS n FROM links WHERE artifact_id = ? AND revoked_at IS NULL", a.artifactId)).toBe(1);
    // Another account, and the house, are untouched.
    expect((await viewed(other.link, other.image)).page.ok).toBe(true);
    expect((await get("/v1/whoami", other.key)).status).toBe(200);
    // Suspending again is fine, and keeps the first time.
    const firstTime = await env.DB.prepare("SELECT suspended_at AS t FROM accounts WHERE id = ?").bind(a.accountId).first<{ t: string }>();
    expect((await tool("suspend_account", { accountId: a.accountId }, FOUNDER)).isError).toBe(false);
    expect((await env.DB.prepare("SELECT suspended_at AS t FROM accounts WHERE id = ?").bind(a.accountId).first<{ t: string }>())!.t).toBe(firstTime!.t);

    const up = await tool("restore_account", { accountId: a.accountId }, FOUNDER);
    expect(up.structuredContent).toEqual({ accountId: a.accountId, suspended: false });
    for (const key of [a.key, second.key]) expect((await get("/v1/whoami", key)).status).toBe(200);
    const back = await viewed(a.link, a.image);
    expect(back.page.ok && back.image.ok && back.state.ok).toBe(true);
    expect(back.page).toEqual(live.page);
    expect(await get(`/v1/artifacts/${a.artifactId}`, a.key).then((r) => r.status)).toBe(200);
  });

  it("does not reveal that a page exists to someone holding its link", async () => {
    const a = await personWithPage();
    await post(`/v1/accounts/${a.accountId}/suspend`, {}, FOUNDER);
    const answer = await viewArtifact({ linkId: a.link }, { store: store() });
    expect(answer).toEqual(await viewArtifact({ linkId: "abcdefghjkmnpqrstvwxyz0123" }, { store: store() }));
    expect(answer).toEqual({ ok: false, error: { code: "not_found", message: "no such link" } });
    // The founder's own look at it by link is not "someone holding a link": it still works.
    expect((await post("/v1/artifacts/lookup", { link: a.link }, FOUNDER)).status).toBe(200);
  });

  it("cannot be lifted, or got round, by the suspended account: it has no working key, and no one else may restore", async () => {
    const a = await personWithPage();
    const b = await personWithPage();
    await post(`/v1/accounts/${a.accountId}/suspend`, {}, FOUNDER);
    const route = `/v1/accounts/${a.accountId}/restore`;
    const unknownRoute = await (await call("/v1/nothing", { method: "POST", headers: headers(KEY), body: "{}" })).json();
    // Its own key opens nothing, so it is a caller with no key: told there is no such route, as every other is.
    for (const path of [route, `/v1/accounts/${a.accountId}/keys`, "/v1/accounts"]) {
      const response = await post(path, {}, a.key);
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual(unknownRoute);
    }
    expect(await n("SELECT COUNT(*) AS n FROM account_keys WHERE account_id = ?", a.accountId)).toBe(1);
    for (const key of [KEY, OTHER_KEY, E2E_KEY, b.key, null]) {
      const response = await post(route, {}, key);
      expect(response.status, `${key}`).toBe(404);
      expect(await response.json()).toEqual(unknownRoute);
      const viaMcp = await tool("restore_account", { accountId: a.accountId }, key);
      expect(viaMcp.isError).toBe(true);
      expect(viaMcp.structuredContent).toEqual(unknownRoute);
      const suspend = await post(`/v1/accounts/${b.accountId}/suspend`, {}, key);
      expect(await suspend.json()).toEqual(unknownRoute);
      expect((await tool("suspend_account", { accountId: b.accountId }, key)).structuredContent).toEqual(unknownRoute);
    }
    for (const extra of [{ Origin: "https://evil.example" }, { "Sec-Fetch-Site": "cross-site" }] as Record<string, string>[]) {
      expect((await post(route, {}, FOUNDER, extra)).status).toBe(404);
    }
    expect(await n("SELECT COUNT(*) AS n FROM accounts WHERE suspended_at IS NOT NULL AND id = ?", a.accountId)).toBe(1);
    expect(await n("SELECT COUNT(*) AS n FROM accounts WHERE suspended_at IS NOT NULL AND id = ?", b.accountId)).toBe(0);
    expect((await viewed(a.link, a.image)).page.ok).toBe(false);
    // The founder may, and says plainly when there is no such account.
    expect((await post(`/v1/accounts/0194f1a2-0000-7000-8000-000000000000/suspend`, {}, FOUNDER)).status).toBe(404);
    expect((await post(`/v1/accounts/not-an-id/restore`, {}, FOUNDER)).status).toBe(400);
    expect((await post(route, {}, FOUNDER)).status).toBe(200);
  });

  it("is checked in the viewer's own reads, not by a take-down row, so it takes effect at once and undoes cleanly", async () => {
    const a = await personWithPage();
    expect(await store().isLinkLive(await sha(a.link))).toBe(true);
    await env.DB.prepare("UPDATE accounts SET suspended_at = '2026-01-01T00:00:00.000Z' WHERE id = ?").bind(a.accountId).run();
    expect(await store().isLinkLive(await sha(a.link))).toBe(false);
    expect(await store().readLinked(await sha(a.link))).toBeNull();
    expect(await store().readLinkedSlots(await sha(a.link))).toBeNull();
    await env.DB.prepare("UPDATE accounts SET suspended_at = NULL WHERE id = ?").bind(a.accountId).run();
    expect(await store().isLinkLive(await sha(a.link))).toBe(true);
  });
});

async function sha(text: string) {
  const { sha256Hex } = await import("@spectral/core");
  return sha256Hex(text);
}

describe("the founder's reach", () => {
  it("gets, reads, lists and takes down any page that is not e2e's, and cannot change its content", async () => {
    const a = await makeAccount();
    const mine = await publish("theirs", a.key);
    const house = await publish("house", KEY);
    const e2e = await publish("e2e", E2E_KEY);

    // get and read, by id and by link, over HTTP and MCP.
    expect((await get(`/v1/artifacts/${mine.artifactId}`, FOUNDER).then((r) => r.json<any>()))).toMatchObject({ artifactId: mine.artifactId, title: "theirs" });
    expect((await post("/v1/artifacts/lookup", { link: mine.link }, FOUNDER)).status).toBe(200);
    expect((await get(`/v1/artifacts/${mine.artifactId}/versions/1`, FOUNDER).then((r) => r.json<any>())).html).toBe(html("theirs"));
    expect((await tool("get_artifact", { artifactId: mine.artifactId }, FOUNDER)).isError).toBe(false);
    expect((await tool("read_artifact", { artifactId: mine.artifactId, version: 1 }, FOUNDER)).structuredContent.html).toBe(html("theirs"));
    expect((await get(`/v1/artifacts/${house.artifactId}`, FOUNDER)).status).toBe(200);
    // Not e2e's.
    expect((await get(`/v1/artifacts/${e2e.artifactId}`, FOUNDER)).status).toBe(404);
    expect((await post(`/v1/artifacts/${e2e.artifactId}/take-down`, {}, FOUNDER)).status).toBe(404);
    expect((await tool("read_artifact", { artifactId: e2e.artifactId, version: 1 }, FOUNDER)).isError).toBe(true);

    // list: one account's pages, or all pages not made by e2e, each with its account.
    const ids = async (query: string) => ((await get(`/v1/artifacts${query}`, FOUNDER).then((r) => r.json<any>())).artifacts as any[]);
    expect((await ids(`?accountId=${a.accountId}`)).map((x) => x.artifactId)).toEqual([mine.artifactId]);
    const all = await ids("?all=true&limit=100");
    expect(all.find((x) => x.artifactId === mine.artifactId)).toMatchObject({ account: a.accountId, createdBy: `user:${a.accountId}` });
    expect(all.find((x) => x.artifactId === house.artifactId)).toMatchObject({ account: null });
    expect(all.map((x) => x.artifactId)).not.toContain(e2e.artifactId);
    const viaMcp = (await tool("list_artifacts", { all: true, limit: 100 }, FOUNDER)).structuredContent.artifacts.map((x: any) => x.artifactId);
    expect(viaMcp).toContain(mine.artifactId);
    expect(viaMcp).not.toContain(e2e.artifactId);
    expect((await get("/v1/artifacts?all=yes", FOUNDER)).status).toBe(400);
    expect((await get(`/v1/artifacts?all=true&accountId=${a.accountId}`, FOUNDER)).status).toBe(400);
    expect((await get("/v1/artifacts?accountId=nope", FOUNDER)).status).toBe(400);
    // An ordinary list has no account in it, and the founder's own is still the house's.
    expect(JSON.stringify(await get("/v1/artifacts", a.key).then((r) => r.json()))).not.toContain("account\"");
    expect((await ids("")).map((x) => x.artifactId)).not.toContain(mine.artifactId);

    // The founder key cannot change content, state or images, of a person's page or a house page's.
    const before = await n("SELECT COUNT(*) AS n FROM versions WHERE artifact_id = ?", mine.artifactId);
    expect((await post(`/v1/artifacts/${mine.artifactId}/versions`, { baseVersion: 1, ...page("hijack") }, FOUNDER)).status).toBe(404);
    expect((await tool("revise_artifact", { artifactId: mine.artifactId, baseVersion: 1, ...page("hijack") }, FOUNDER)).isError).toBe(true);
    expect((await post(`/v1/artifacts/${mine.artifactId}/state`, { key: "k", value: 1, baseSeq: 0 }, FOUNDER)).status).toBe(404);
    expect((await post(`/v1/artifacts/${mine.artifactId}/images`, { imageBase64: PNG }, FOUNDER)).status).toBe(404);
    expect(await n("SELECT COUNT(*) AS n FROM versions WHERE artifact_id = ?", mine.artifactId)).toBe(before);
    expect(await n("SELECT COUNT(*) AS n FROM images WHERE artifact_id = ?", mine.artifactId)).toBe(0);
    expect(await n("SELECT COUNT(*) AS n FROM state_slots WHERE artifact_id = ?", mine.artifactId)).toBe(0);

    // Take down and put back, over HTTP and MCP.
    const down = await post(`/v1/artifacts/${mine.artifactId}/take-down`, {}, FOUNDER);
    expect(down.status).toBe(201);
    const { takedownId } = await down.json<{ takedownId: number }>();
    expect(await n("SELECT COUNT(*) AS n FROM links WHERE artifact_id = ? AND revoked_at IS NULL", mine.artifactId)).toBe(0);
    expect((await post(`/v1/artifacts/${mine.artifactId}/put-back`, { takedownId }, FOUNDER)).status).toBe(200);
    const down2 = await tool("take_down_artifact", { artifactId: mine.artifactId }, FOUNDER);
    expect((await tool("put_back_artifact", { artifactId: mine.artifactId, takedownId: down2.structuredContent.takedownId }, FOUNDER)).isError).toBe(false);
    expect(await n("SELECT COUNT(*) AS n FROM links WHERE artifact_id = ? AND revoked_at IS NULL", mine.artifactId)).toBe(1);
  });

  it("is the founder's alone: a house key, e2e, a person's key and no key reach nothing of another account's", async () => {
    const a = await makeAccount();
    const b = await makeAccount();
    const mine = await publish("mine", a.key);
    const unknownRoute = await (await call("/v1/nothing", { method: "POST", headers: headers(KEY), body: "{}" })).json();
    for (const key of [KEY, OTHER_KEY, E2E_KEY, b.key]) {
      for (const query of [`?accountId=${a.accountId}`, "?all=true"]) {
        const response = await get(`/v1/artifacts${query}`, key);
        expect(response.status, `${key} ${query}`).toBe(404);
        expect(await response.json()).toEqual(unknownRoute);
      }
      const viaMcp = await tool("list_artifacts", { accountId: a.accountId }, key);
      expect(viaMcp.isError).toBe(true);
      expect(viaMcp.structuredContent).toEqual(unknownRoute);
      expect((await tool("list_artifacts", { all: true }, key)).structuredContent).toEqual(unknownRoute);
      expect((await get(`/v1/artifacts/${mine.artifactId}`, key)).status, `${key}`).toBe(404);
      expect((await post(`/v1/artifacts/${mine.artifactId}/take-down`, {}, key)).status, `${key}`).toBe(404);
      expect((await tool("take_down_artifact", { artifactId: mine.artifactId }, key)).isError).toBe(true);
    }
    for (const query of [`?accountId=${a.accountId}`, "?all=true"]) expect((await get(`/v1/artifacts${query}`, null)).status).toBe(401);
    expect((await get(`/v1/artifacts/${mine.artifactId}`, null)).status).toBe(401);
    expect((await post(`/v1/artifacts/${mine.artifactId}/take-down`, {}, null)).status).toBe(401);
    // Nor a web page that holds the founder key.
    expect((await call(`/v1/artifacts/${mine.artifactId}`, { headers: headers(FOUNDER, { Origin: "https://evil.example" }) })).status).toBe(401);
    expect((await post(`/v1/artifacts/${mine.artifactId}/take-down`, {}, FOUNDER, { "Sec-Fetch-Site": "cross-site" })).status).toBe(401);
    expect(await n("SELECT COUNT(*) AS n FROM takedowns WHERE artifact_id = ?", mine.artifactId)).toBe(0);
  });
});

describe("a take-down by the founder", () => {
  const takedowns = (id: string) => n("SELECT COUNT(*) AS n FROM links WHERE artifact_id = ? AND revoked_at IS NULL", id);

  it("is not undone by the page's owner with a put-back, over HTTP and MCP; the founder's put-back works", async () => {
    const a = await makeAccount();
    const mine = await publish("mine", a.key);
    const { takedownId } = await (await post(`/v1/artifacts/${mine.artifactId}/take-down`, {}, FOUNDER)).json<{ takedownId: number }>();

    const refused = await post(`/v1/artifacts/${mine.artifactId}/put-back`, { takedownId }, a.key);
    expect(refused.status).toBe(409);
    expect((await refused.json<any>()).error.message).toMatch(/taken down by the person who runs the service/);
    const viaMcp = await tool("put_back_artifact", { artifactId: mine.artifactId, takedownId }, a.key);
    expect(viaMcp.isError).toBe(true);
    expect(viaMcp.structuredContent.error.message).toMatch(/only they can put it back/);
    expect(await takedowns(mine.artifactId)).toBe(0);

    // The owner sees the take-down, and who made it, and may still read and update the page.
    expect((await get(`/v1/artifacts/${mine.artifactId}`, a.key).then((r) => r.json<any>())).takedown).toMatchObject({ id: takedownId, createdBy: "founder" });

    expect((await post(`/v1/artifacts/${mine.artifactId}/put-back`, { takedownId }, FOUNDER)).status).toBe(200);
    expect(await takedowns(mine.artifactId)).toBe(1);
    // Afterwards the owner's own take-down and put-back work as ever.
    const own = await (await post(`/v1/artifacts/${mine.artifactId}/take-down`, {}, a.key)).json<{ takedownId: number }>();
    expect((await post(`/v1/artifacts/${mine.artifactId}/put-back`, { takedownId: own.takedownId }, a.key)).status).toBe(200);
    expect(await takedowns(mine.artifactId)).toBe(1);
  });

  it("is not undone by the owner taking the page down again and putting that back", async () => {
    const a = await makeAccount();
    const mine = await publish("mine", a.key);
    await post(`/v1/artifacts/${mine.artifactId}/take-down`, {}, FOUNDER);
    // The owner cannot take the page down again (T-0065): it is down. A row like that may still exist in older
    // data, so one is written directly, and every guarantee below is kept.
    expect((await post(`/v1/artifacts/${mine.artifactId}/take-down`, {}, a.key)).status).toBe(409);
    expect(await n("SELECT COUNT(*) AS n FROM takedowns WHERE artifact_id = ?", mine.artifactId)).toBe(1);
    const legacy = await env.DB.prepare("INSERT INTO takedowns (artifact_id, created_at, created_by) VALUES (?, ?, ?) RETURNING id")
      .bind(mine.artifactId, new Date().toISOString(), "agent:legacy")
      .first<{ id: number }>();
    const own = { takedownId: legacy!.id };
    expect((await post(`/v1/artifacts/${mine.artifactId}/put-back`, { takedownId: own.takedownId }, a.key)).status).toBe(409);
    expect((await tool("put_back_artifact", { artifactId: mine.artifactId, takedownId: own.takedownId }, a.key)).isError).toBe(true);
    expect(await takedowns(mine.artifactId)).toBe(0);
    // The founder puts back the latest, and with it every earlier take-down of its own, so none lingers.
    expect((await post(`/v1/artifacts/${mine.artifactId}/put-back`, { takedownId: own.takedownId }, FOUNDER)).status).toBe(200);
    expect(await takedowns(mine.artifactId)).toBe(1);
    expect(await n("SELECT COUNT(*) AS n FROM takedowns WHERE artifact_id = ? AND undone_at IS NULL", mine.artifactId)).toBe(0);
    const again = await (await post(`/v1/artifacts/${mine.artifactId}/take-down`, {}, a.key)).json<{ takedownId: number }>();
    expect((await post(`/v1/artifacts/${mine.artifactId}/put-back`, { takedownId: again.takedownId }, a.key)).status).toBe(200);
  });

  it("is refused with the founder's own answer whenever any open take-down is the founder's, over HTTP and MCP", async () => {
    const a = await makeAccount();
    const mine = await publish("mine", a.key);
    const founder = await (await post(`/v1/artifacts/${mine.artifactId}/take-down`, {}, FOUNDER)).json<{ takedownId: number }>();
    // The owner cannot add a take-down now; older data may hold one made after the founder's, so one is written.
    const legacy = (await env.DB.prepare("INSERT INTO takedowns (artifact_id, created_at, created_by) VALUES (?, ?, 'agent:legacy') RETURNING id")
      .bind(mine.artifactId, new Date().toISOString())
      .first<{ id: number }>())!.id;
    for (const takedownId of [legacy, founder.takedownId, 999]) {
      const over = await post(`/v1/artifacts/${mine.artifactId}/put-back`, { takedownId }, a.key);
      const body = await over.json<any>();
      expect([over.status, body.error.code]).toEqual([409, "taken_down_by_founder"]);
      expect(body.error.message).toMatch(/taken down by the person who runs the service, so only they can put it back/);
      const viaMcp = await tool("put_back_artifact", { artifactId: mine.artifactId, takedownId }, a.key);
      expect([viaMcp.isError, viaMcp.structuredContent]).toEqual([true, body]);
    }
    expect(await n("SELECT COUNT(*) AS n FROM takedowns WHERE artifact_id = ? AND undone_at IS NOT NULL", mine.artifactId)).toBe(0);
    // Once the founder has put the page back, an ordinary stale number is an ordinary conflict again.
    expect((await post(`/v1/artifacts/${mine.artifactId}/put-back`, { takedownId: legacy }, FOUNDER)).status).toBe(200);
    const stale = await (await post(`/v1/artifacts/${mine.artifactId}/put-back`, { takedownId: founder.takedownId }, a.key)).json<any>();
    expect(stale.error.code).toBe("conflict");
  });

  it("is the same for a house page: only the founder key puts back its own take-down", async () => {
    const house = await publish("house", KEY);
    const { takedownId } = await (await post(`/v1/artifacts/${house.artifactId}/take-down`, {}, FOUNDER)).json<{ takedownId: number }>();
    expect((await post(`/v1/artifacts/${house.artifactId}/put-back`, { takedownId }, OTHER_KEY)).status).toBe(409);
    expect(await takedowns(house.artifactId)).toBe(0);
    expect((await post(`/v1/artifacts/${house.artifactId}/put-back`, { takedownId }, FOUNDER)).status).toBe(200);
    // A take-down by a house agent is still the agent's to undo.
    const own = await (await post(`/v1/artifacts/${house.artifactId}/take-down`, {}, OTHER_KEY)).json<{ takedownId: number }>();
    expect((await post(`/v1/artifacts/${house.artifactId}/put-back`, { takedownId: own.takedownId }, KEY)).status).toBe(200);
  });
});
