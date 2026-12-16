// A link gives view only (T-0148, R-0022 §2.1). Without a key, a change to a page's state is refused unless the page is public and its owner turned on
// "Anyone with the link can change its data" in the app. One group per "must hold" point of the task's threat model:
// (5 is tested at the statement, in guest-state.test.ts.)
//   1 off means no keyless change by any route; 2 only the session route turns it on; 3 a restricted page answers as an unknown link;
//   4 making a page restricted clears it; 5 turning it off cannot race a write (also in guest-state.test.ts); 6 the cap and "existing slots only" still bind;
//   7 the Worker from before the migration still runs (rollback.test.ts).
import { readSession, setMyNewPages, signIn, viewState, writeState } from "@spectral/core";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import { artifactStore } from "../src/store";
import { call, env, headers, KEY, META, migrate, rpc, tool } from "./helpers";

const APP = "https://app.speck.page";
const FOUNDER = "founder-test-key";
const VIEW = new URL("https://speck.page");
const store = artifactStore(env);
const html = (title: string) => `<!doctype html><html><head>${META}</head><body><p>${title}</p></body></html>`;

beforeAll(migrate);
beforeEach(async () => {
  await env.DB.batch(["state_changes", "state_slots", "images", "takedowns", "links", "versions", "artifacts", "sessions"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});

interface Person { accountId: string; key: string; token: string; csrf: string }
let nextGithub = 71000;
async function person(): Promise<Person> {
  const githubId = nextGithub++;
  const made = await (await call("/v1/accounts", { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" })).json<{ accountId: string; key: string }>();
  await env.DB.prepare("UPDATE accounts SET github_id = ?, github_login = 'someone' WHERE id = ?").bind(githubId, made.accountId).run();
  const ctx = { principal: null, store, now: new Date() };
  const signed = await signIn({ provider: "github", subject: String(githubId), name: "someone" }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  const read = await readSession({ token: signed.value.token }, ctx);
  if (!read.ok) throw new Error("session");
  return { accountId: made.accountId, key: made.key, token: signed.value.token, csrf: read.value.csrf };
}
async function app(path: string, init: RequestInit & { token?: string | null } = {}) {
  const { token, ...rest } = init;
  const request = new Request(APP + path, { redirect: "manual", ...rest });
  if (token) request.headers.set("Cookie", `__Host-session=${token}`);
  return worker.fetch(request as never, env as never);
}
async function change(path: string, p: { token: string | null; csrf?: string | null }, fields: Record<string, unknown>, over: { origin?: string | null; headers?: Record<string, string> } = {}) {
  const response = await app(path, {
    method: "POST",
    token: p.token,
    headers: { "Content-Type": "application/json", ...(over.origin === null ? {} : { Origin: over.origin ?? APP }), ...over.headers },
    body: JSON.stringify({ ...(p.csrf === null ? {} : { csrf: p.csrf }), ...fields }),
  });
  return { status: response.status, body: (await response.json()) as any };
}
const post = (path: string, body: unknown, key: string) => call(path, { method: "POST", headers: headers(key, { "Content-Type": "application/json" }), body: JSON.stringify(body) });
const setting = (p: Person, artifactId: string, visibility: "public" | "restricted", visitorsCanChange?: unknown) =>
  change("/_api/pages/visibility", p, { artifactId, visibility, ...(visitorsCanChange === undefined ? {} : { visitorsCanChange }) });
const column = async (artifactId: string) => (await env.DB.prepare("SELECT visitor_edits AS v FROM artifacts WHERE id = ?").bind(artifactId).first<{ v: string | null }>())!.v;
const NOW = new Date();
const guestBody = (key: string, value: unknown, baseSeq: number) => new TextEncoder().encode(JSON.stringify({ key, value, baseSeq }));
const guest = (linkId: string, key: string, value: unknown, baseSeq: number) => writeState({ linkId, body: guestBody(key, value, baseSeq) }, { store, now: NOW });
const slot = async (artifactId: string, key = "k") => env.DB.prepare("SELECT value, seq FROM state_slots WHERE artifact_id = ? AND key = ?").bind(artifactId, key).first<{ value: string; seq: number }>();

/** A person's public page with one slot "k" (made by the agent), plus its link id. */
async function publicPage(p: Person) {
  await setMyNewPages({ token: p.token, csrf: p.csrf, newPages: "public" }, { store, now: NOW, viewBase: VIEW, houseGithubId: undefined });
  const made = await (await post("/v1/artifacts", { title: "board", html: html("board") }, p.key)).json<{ artifactId: string; viewUrl: string; visibility: string }>();
  expect(made.visibility).toBe("public");
  expect((await post(`/v1/artifacts/${made.artifactId}/state`, { key: "k", value: "one", baseSeq: 0 }, p.key)).status).toBe(200);
  const linkId = (await env.DB.prepare("SELECT link_id FROM links WHERE artifact_id = ?").bind(made.artifactId).first<{ link_id: string }>())!.link_id;
  return { artifactId: made.artifactId, linkId };
}

describe("1: with the setting off, no request without a key changes state", () => {
  it("refuses a guest change with `refused`, writes nothing, and the read says visitorsCanChange false", async () => {
    const p = await person();
    const page = await publicPage(p);
    const refused = await guest(page.linkId, "k", "two", 1);
    expect(refused).toEqual({ ok: false, error: { code: "refused", message: expect.stringContaining("view only") } });
    expect(await slot(page.artifactId)).toEqual({ value: '"one"', seq: 1 });
    const read = await viewState({ linkId: page.linkId }, { store });
    expect(read).toMatchObject({ ok: true, value: { visitorsCanChange: false, seq: 1, slots: { k: { value: "one" } } } });
  });

  it("refuses the same change over /v1 and MCP when no key is sent, and keeps working with the key", async () => {
    const p = await person();
    const page = await publicPage(p);
    const body = { key: "k", value: "two", baseSeq: 1 };
    expect((await call(`/v1/artifacts/${page.artifactId}/state`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).status).toBe(401);
    const noKey = await tool("set_state", { artifactId: page.artifactId, ...body }, null);
    expect(noKey.isError).toBe(true);
    expect(noKey.structuredContent.error.code).toBe("unauthorized");
    expect(await slot(page.artifactId)).toEqual({ value: '"one"', seq: 1 });
    // Criterion 5: the agent's change with its key works as before, and the next read sees it.
    expect((await post(`/v1/artifacts/${page.artifactId}/state`, body, p.key)).status).toBe(200);
    expect((await tool("read_state", { artifactId: page.artifactId }, p.key)).structuredContent).toMatchObject({ slots: [{ key: "k", value: "two", by: expect.any(String) }] });
    expect(await viewState({ linkId: page.linkId }, { store })).toMatchObject({ ok: true, value: { slots: { k: { value: "two", by: "agent" } } } });
  });
});

describe("2: only the session route, with its form token and Origin, turns the setting on", () => {
  it("turns it on for the owner's own public page, and a guest change then saves; the pages list says so", async () => {
    const p = await person();
    const page = await publicPage(p);
    expect(await setting(p, page.artifactId, "public", true)).toEqual({ status: 200, body: { artifactId: page.artifactId, visibility: "public", visitorsCanChange: true } });
    expect(await column(page.artifactId)).toBe("on");
    expect(await guest(page.linkId, "k", "two", 1)).toEqual({ ok: true, value: { key: "k", seq: 2 } });
    expect(await slot(page.artifactId)).toEqual({ value: '"two"', seq: 2 });
    expect(await viewState({ linkId: page.linkId }, { store })).toMatchObject({ ok: true, value: { visitorsCanChange: true } });
    expect((await (await app("/_api/pages", { token: p.token })).json<any>()).pages[0]).toMatchObject({ id: page.artifactId, visitorsCanChange: true });
    expect(await (await app(`/_api/pages/${page.artifactId}`, { token: p.token })).json()).toMatchObject({ visitorsCanChange: true });
    // Public, the field left out: the page keeps what it has. Turned off: a guest is refused again.
    expect((await setting(p, page.artifactId, "public")).body.visitorsCanChange).toBe(true);
    expect((await setting(p, page.artifactId, "public", false)).body.visitorsCanChange).toBe(false);
    expect(await column(page.artifactId)).toBeNull();
    expect(await guest(page.linkId, "k", "three", 2)).toMatchObject({ ok: false, error: { code: "refused" } });
  });

  it("a change of only the visitors setting never changes visibility: on a restricted page it changes nothing", async () => {
    const p = await person();
    const page = await publicPage(p);
    const flag = (on: unknown) => change("/_api/pages/visibility", p, { artifactId: page.artifactId, visitorsCanChange: on });
    // On a public page it sets and clears the setting, and the page stays public.
    expect((await flag(true)).body).toEqual({ artifactId: page.artifactId, visibility: "public", visitorsCanChange: true });
    expect(await column(page.artifactId)).toBe("on");
    expect((await flag(false)).body.visitorsCanChange).toBe(false);
    expect(await column(page.artifactId)).toBeNull();
    // The page was made private in another tab: a stale tab's "visitors" choice is refused and the page stays private.
    await setting(p, page.artifactId, "restricted");
    const stale = await flag(false);
    expect(stale).toMatchObject({ status: 409, body: { error: { code: "conflict" } } });
    expect((await flag(true)).status).toBe(409);
    expect(await column(page.artifactId)).toBeNull();
    const visibility = async () => (await env.DB.prepare("SELECT visibility FROM artifacts WHERE id = ?").bind(page.artifactId).first<{ visibility: string | null }>())!.visibility;
    expect(await visibility()).toBe("restricted");
    expect(await viewState({ linkId: page.linkId }, { store })).toEqual(await viewState({ linkId: "0".repeat(26) }, { store }));
    expect(await guest(page.linkId, "k", "two", 1)).toEqual(await guest("0".repeat(26), "k", "two", 1));
    // Not a boolean, and another account's page: refused, nothing changed.
    expect((await flag("true")).status).toBe(400);
    expect((await change("/_api/pages/visibility", p, { artifactId: page.artifactId })).status).toBe(400);
    const other = await person();
    expect((await change("/_api/pages/visibility", other, { artifactId: page.artifactId, visitorsCanChange: true })).status).toBe(404);
    expect(await column(page.artifactId)).toBeNull();
    expect(await visibility()).toBe("restricted");
  });

  it("refuses a key, another account, no session, a wrong Origin, a wrong form token and bad values, and changes nothing", async () => {
    const owner = await person();
    const other = await person();
    const page = await publicPage(owner);
    const fields = { artifactId: page.artifactId, visibility: "public", visitorsCanChange: true };
    const path = "/_api/pages/visibility";
    expect((await change(path, { token: owner.token, csrf: owner.csrf }, fields, { headers: { Authorization: `Bearer ${owner.key}` } })).status).toBe(403);
    expect((await change(path, { token: null, csrf: owner.csrf }, fields, { headers: { Authorization: `Bearer ${owner.key}` } })).status).toBe(403);
    expect((await change(path, { token: null, csrf: owner.csrf }, fields)).status).toBe(401);
    expect((await change(path, { token: owner.token, csrf: owner.csrf }, fields, { origin: "https://evil.example" })).status).toBe(403);
    expect((await change(path, { token: owner.token, csrf: owner.csrf }, fields, { origin: null })).status).toBe(403);
    expect((await change(path, { token: owner.token, csrf: "0".repeat(64) }, fields)).status).toBe(403);
    expect((await change(path, { token: owner.token, csrf: null }, fields)).status).toBe(403);
    expect((await change(path, { token: other.token, csrf: other.csrf }, fields)).status).toBe(404);
    for (const bad of ["true", 1, "on", null, {}]) expect((await setting(owner, page.artifactId, "public", bad)).status, String(bad)).toBe(400);
    expect(await column(page.artifactId)).toBeNull();
    expect(await guest(page.linkId, "k", "two", 1)).toMatchObject({ ok: false, error: { code: "refused" } });
  });

  it("is not set by a publish, a revision, an MCP tool or any /v1 route, whatever fields they carry", async () => {
    const p = await person();
    await setMyNewPages({ token: p.token, csrf: p.csrf, newPages: "public" }, { store, now: NOW, viewBase: VIEW, houseGithubId: undefined });
    const extra = { visitorsCanChange: true, visitor_edits: "on", visitorEdits: true };
    const http = await (await post("/v1/artifacts", { title: "a", html: html("a"), ...extra }, p.key)).json<{ artifactId: string }>();
    const mcp = (await tool("publish_artifact", { title: "b", html: html("b"), ...extra }, p.key)).structuredContent as { artifactId: string };
    for (const a of [http, mcp]) {
      expect(await column(a.artifactId)).toBeNull();
      expect((await post(`/v1/artifacts/${a.artifactId}/versions`, { baseVersion: 1, html: html("a2"), ...extra }, p.key)).status).toBe(201);
      await tool("revise_artifact", { artifactId: a.artifactId, baseVersion: 2, html: html("a3"), ...extra }, p.key);
      expect(await post(`/v1/artifacts/${a.artifactId}/visibility`, { visibility: "public", ...extra }, p.key).then((r) => r.status)).toBeGreaterThanOrEqual(400);
      expect(await column(a.artifactId)).toBeNull();
    }
    const tools = (await rpc("tools/list", {}))?.result?.tools as { name: string; inputSchema: { properties?: object } }[];
    for (const t of tools) expect(JSON.stringify(t.inputSchema), t.name).not.toMatch(/visitorsCanChange|visitor_edits/);
    // A page that was on, revised with a key, stays as the owner set it.
    const page = await publicPage(p);
    await setting(p, page.artifactId, "public", true);
    expect((await post(`/v1/artifacts/${page.artifactId}/versions`, { baseVersion: 1, html: html("again"), visitorsCanChange: false }, p.key)).status).toBe(201);
    expect(await column(page.artifactId)).toBe("on");
  });
});

describe("3 and 4: a restricted or taken-down page, and making a page restricted", () => {
  it("answers a restricted page as an unknown link whatever its column holds, and clears the setting when it is made restricted", async () => {
    const p = await person();
    const page = await publicPage(p);
    await setting(p, page.artifactId, "public", true);
    expect((await setting(p, page.artifactId, "restricted")).body).toEqual({ artifactId: page.artifactId, visibility: "restricted", visitorsCanChange: false });
    expect(await column(page.artifactId)).toBeNull();
    // Made public again with no field: still off. Only an explicit tick reopens it.
    expect((await setting(p, page.artifactId, "public")).body.visitorsCanChange).toBe(false);
    expect(await guest(page.linkId, "k", "two", 1)).toMatchObject({ ok: false, error: { code: "refused" } });
    // Even with the column forced on under a restricted page: the unknown-link answer, and nothing written.
    await setting(p, page.artifactId, "restricted");
    await env.DB.prepare("UPDATE artifacts SET visitor_edits = 'on' WHERE id = ?").bind(page.artifactId).run();
    const unknown = await guest("0".repeat(26), "k", "two", 1);
    expect(await guest(page.linkId, "k", "two", 1)).toEqual(unknown);
    expect(await viewState({ linkId: page.linkId }, { store })).toEqual(await viewState({ linkId: "0".repeat(26) }, { store }));
    expect(await slot(page.artifactId)).toEqual({ value: '"one"', seq: 1 });
    // Nor does the app's list say true for it (a page made restricted by the Worker from before the column keeps its value).
    expect((await (await app("/_api/pages", { token: p.token })).json<any>()).pages[0]).toMatchObject({ id: page.artifactId, visibility: "restricted", visitorsCanChange: false });
    // A tick together with "restricted" is not a way to keep it: refused.
    expect((await setting(p, page.artifactId, "restricted", true)).status).toBe(400);
  });

  it("answers a taken-down page as an unknown link, with the setting on", async () => {
    const p = await person();
    const page = await publicPage(p);
    await setting(p, page.artifactId, "public", true);
    expect((await post(`/v1/artifacts/${page.artifactId}/take-down`, {}, p.key)).status).toBe(201);
    const unknown = await guest("0".repeat(26), "k", "two", 1);
    expect(await guest(page.linkId, "k", "two", 1)).toEqual(unknown);
    expect(await slot(page.artifactId)).toEqual({ value: '"one"', seq: 1 });
  });
});

describe("6: with the setting on, the daily cap and existing slots only still bind a guest", () => {
  it("creates no slot and stops at 200 changes in a day", async () => {
    const p = await person();
    const page = await publicPage(p);
    await setting(p, page.artifactId, "public", true);
    expect(await guest(page.linkId, "new", "x", 1)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await slot(page.artifactId, "new")).toBeNull();
    const at = new Date().toISOString();
    await env.DB.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 199)
       INSERT INTO state_changes (artifact_id, seq, key, value, created_at, created_by) SELECT ?1, i + 1, 'k', '"x"', ?2, 'guest' FROM n`,
    ).bind(page.artifactId, at).run();
    await env.DB.prepare("UPDATE state_slots SET seq = 200 WHERE artifact_id = ? AND key = 'k'").bind(page.artifactId).run();
    expect(await guest(page.linkId, "k", "two", 200)).toMatchObject({ ok: true });
    expect(await guest(page.linkId, "k", "three", 201)).toMatchObject({ ok: false, error: { code: "too_large", message: expect.stringContaining("200") } });
    expect((await slot(page.artifactId))!.value).toBe('"two"');
  });
});
