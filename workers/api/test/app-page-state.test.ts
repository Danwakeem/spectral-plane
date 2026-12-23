// A page's saved data inside the app's frame (T-0157): the two routes the app's shell calls for the page it shows, and the frame document's shim.
// The boundaries: the owner's session and form token only (no key, no stranger, no other origin), live pages only, any visibility, and the viewer's /s/ unchanged.
import { framePolicy, frameHeaders, readSession, setMyNewPages, signIn, viewState, writeState } from "@spectral/core";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import { artifactStore } from "../src/store";
import { call, env, headers, META, migrate } from "./helpers";

const APP = "https://app.speck.page";
const VIEW = "https://speck.page";
const FOUNDER = "founder-test-key";
const store = artifactStore(env);
const HTML = `<!doctype html><html><head>${META}</head><body><p>state page</p></body></html>`;

beforeAll(migrate);
beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM state_changes"),
    env.DB.prepare("DELETE FROM state_slots"),
    env.DB.prepare("DELETE FROM takedowns"),
    env.DB.prepare("DELETE FROM links"),
    env.DB.prepare("DELETE FROM versions"),
    env.DB.prepare("DELETE FROM artifacts"),
    env.DB.prepare("DELETE FROM sessions"),
  ]);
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
const post = (path: string, body: unknown, key: string) => call(path, { method: "POST", headers: headers(key, { "Content-Type": "application/json" }), body: JSON.stringify(body) });
async function publish(p: Person, visibility: "public" | "restricted") {
  await setMyNewPages({ token: p.token, csrf: p.csrf, newPages: visibility }, { store, now: new Date(), viewBase: new URL(VIEW), houseGithubId: undefined });
  const response = await post("/v1/artifacts", { title: "state", html: HTML }, p.key);
  expect(response.status).toBe(201);
  const { artifactId } = await response.json<{ artifactId: string }>();
  const link = await env.DB.prepare("SELECT link_id FROM links WHERE artifact_id = ?").bind(artifactId).first<{ link_id: string }>();
  return { artifactId, linkId: link!.link_id };
}
const setSlot = async (key: string, artifactId: string, slot: string, value: unknown, baseSeq = 0) => {
  const done = await post("/v1/artifacts/" + artifactId + "/state", { key: slot, value, baseSeq }, key);
  return done.status;
};

function app(path: string, init: RequestInit & { token?: string | null } = {}) {
  const { token, ...rest } = init;
  const request = new Request(APP + path, { redirect: "manual", ...rest });
  if (token) request.headers.set("Cookie", `__Host-session=${token}`);
  return worker.fetch(request as never, env as never);
}
const read = async (id: string, token: string | null, extra: Record<string, string> = {}) => {
  const r = await app(`/_api/pages/${id}/state`, { token, headers: extra });
  return { status: r.status, body: (await r.json()) as any, headers: r.headers };
};
async function write(p: { token: string | null; csrf?: string | null }, fields: Record<string, unknown>, over: { origin?: string | null; headers?: Record<string, string> } = {}) {
  const r = await app("/_api/pages/state", {
    method: "POST",
    token: p.token,
    headers: { "Content-Type": "application/json", ...(over.origin === null ? {} : { Origin: over.origin ?? APP }), ...over.headers },
    body: JSON.stringify({ ...(p.csrf === null ? {} : { csrf: p.csrf }), ...fields }),
  });
  return { status: r.status, body: (await r.json()) as any, headers: r.headers };
}
const change = (p: Person, artifactId: string, key: string, value: unknown, baseSeq: number) => write(p, { artifactId, key, baseSeq, valueJson: JSON.stringify(value) });

// The line "Visitors can't change this page's data." (T-0252) is drawn in React only for the role "manage", which this answer gives. For a grantee who may
// edit, `visitorsCanChange` is false here too, so the role is what keeps the line from them.
describe("the role the page view reads for the owner's line about visitors (T-0252)", () => {
  it("is 'manage' for the owner and 'edit' for a person who may edit, on a public page with saved data and visitors off", async () => {
    const owner = await person();
    const editor = await person();
    const { artifactId } = await publish(owner, "public");
    expect(await setSlot(owner.key, artifactId, "board", 1)).toBe(200);
    await env.DB.prepare("INSERT INTO page_grants (artifact_id, grantee_kind, grantee_id, role, granted_by, created_at) VALUES (?, 'account', ?, 'edit', ?, ?)")
      .bind(artifactId, editor.accountId, owner.accountId, new Date().toISOString()).run();
    const pageAs = async (p: Person) => (await (await app(`/_api/pages/${artifactId}`, { token: p.token })).json()) as Record<string, unknown>;
    expect(await pageAs(owner)).toMatchObject({ role: "manage", visibility: "public", visitorsCanChange: false });
    expect(await pageAs(editor)).toMatchObject({ role: "edit", visibility: "public", visitorsCanChange: false });
    // Both see the saved data, the other half of what the screen needs to draw the line.
    for (const p of [owner, editor]) expect(Object.keys((await read(artifactId, p.token)).body.slots)).toEqual(["board"]);
  });
});

describe("the owner reads and writes a page's data from the app", () => {
  for (const visibility of ["public", "restricted"] as const) {
    it(`on a ${visibility} page: reads what an agent saved in the viewer's shape, writes, and conflicts as setState does`, async () => {
      const a = await person();
      const { artifactId, linkId } = await publish(a, visibility);
      expect(await setSlot(a.key, artifactId, "board", { rev: 1 })).toBe(200);
      const first = await read(artifactId, a.token);
      expect(first.status).toBe(200);
      expect(first.body).toEqual({ seq: 1, visitorsCanChange: true, slots: { board: { value: { rev: 1 }, seq: 1, at: expect.any(String), by: "agent" } } });
      // The same shape the viewer gives a guest, for a public page; a restricted one is unknown there.
      const viewer = await viewState({ linkId }, { store });
      if (visibility === "public") expect(viewer.ok && Object.keys(viewer.value)).toEqual(Object.keys(first.body));
      else expect(viewer.ok).toBe(false);

      expect(await change(a, artifactId, "board", { rev: 2 }, 1)).toMatchObject({ status: 200, body: { key: "board", seq: 2 } });
      expect(await change(a, artifactId, "extra", "new", 0)).toMatchObject({ status: 200, body: { key: "extra", seq: 3 } });
      // A stale baseSeq is the conflict setState gives, with its words.
      const stale = await change(a, artifactId, "board", { rev: 9 }, 1);
      expect(stale.status).toBe(409);
      expect(stale.body.error.code).toBe("conflict");
      expect(stale.body.error.message).toContain("seq 2");
      // The same value again is recorded once; null removes; a value over 2,048 bytes and a bad key are refused with the viewer's statuses.
      expect(await change(a, artifactId, "board", { rev: 2 }, 2)).toMatchObject({ status: 200, body: { seq: 2 } });
      expect(await change(a, artifactId, "extra", null, 3)).toMatchObject({ status: 200 });
      expect((await change(a, artifactId, "big", "x".repeat(2100), 0)).status).toBe(413);
      expect((await change(a, artifactId, "Bad Key", 1, 0)).status).toBe(400);
      expect((await write(a, { artifactId, key: "k", baseSeq: 0 })).status).toBe(400);
      expect((await write(a, { artifactId, key: "k", baseSeq: 0, valueJson: "{not json" })).status).toBe(400);
      const after = await read(artifactId, a.token);
      expect(Object.keys(after.body.slots)).toEqual(["board"]);
      // The write is recorded as the owner, a value the stored text already takes.
      const by = await env.DB.prepare("SELECT updated_by FROM state_slots WHERE artifact_id = ? AND key = 'board'").bind(artifactId).first<{ updated_by: string }>();
      expect(by!.updated_by).toBe(`user:${a.accountId}`);
    });
  }

  it("answers a stranger, an unknown id and an archived page as one 'not found', on both routes", async () => {
    const a = await person();
    const b = await person();
    const { artifactId } = await publish(a, "restricted");
    const unknown = "00000000-0000-4000-8000-000000000000";
    const mine = await read(artifactId, a.token);
    expect(mine.status).toBe(200);
    const stranger = await read(artifactId, b.token);
    const nothing = await read(unknown, b.token);
    expect(stranger.status).toBe(404);
    expect({ ...stranger, headers: undefined }).toEqual({ ...nothing, headers: undefined });
    const theirs = await write(b, { artifactId, key: "k", baseSeq: 0, valueJson: "1" });
    const none = await write(b, { artifactId: unknown, key: "k", baseSeq: 0, valueJson: "1" });
    expect(theirs.status).toBe(404);
    expect({ ...theirs, headers: undefined }).toEqual({ ...none, headers: undefined });
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM state_slots").first<{ n: number }>())!.n).toBe(0);

    // Archived (taken down by its owner): nothing to read or write, and putting it back brings the data back.
    expect(await setSlot(a.key, artifactId, "board", 1)).toBe(200);
    const taken = await app("/_api/pages/take-down", { method: "POST", token: a.token, headers: { "Content-Type": "application/json", Origin: APP }, body: JSON.stringify({ csrf: a.csrf, artifactId }) });
    expect(taken.status).toBe(200);
    expect((await read(artifactId, a.token)).status).toBe(404);
    expect((await change(a, artifactId, "board", 2, 1)).status).toBe(404);
  });
});

describe("only the owner's session reaches the routes", () => {
  it("refuses a key alone, a key beside a session, no session, a wrong origin, a wrong or missing form token, and anything on the GET with Authorization", async () => {
    const a = await person();
    const { artifactId } = await publish(a, "public");
    expect(await setSlot(a.key, artifactId, "board", 1)).toBe(200);
    const fields = { artifactId, key: "board", baseSeq: 1, valueJson: "2" };
    // A key alone (no cookie), and a key beside the session: refused, nothing written.
    expect((await app(`/_api/pages/${artifactId}/state`, { headers: { Authorization: `Bearer ${a.key}` } })).status).toBe(403);
    expect((await read(artifactId, a.token, { Authorization: `Bearer ${a.key}` })).status).toBe(403);
    expect((await write(a, fields, { headers: { Authorization: `Bearer ${a.key}` } })).status).toBe(403);
    expect((await write({ token: null, csrf: a.csrf }, fields, { headers: { Authorization: `Bearer ${a.key}` } })).status).toBe(403);
    expect((await write({ token: null, csrf: a.csrf }, fields)).status).toBe(401);
    expect((await read(artifactId, null)).status).toBe(401);
    // Another origin, none, the viewer's: refused. A cross-site fetch is refused too.
    expect((await write(a, fields, { origin: "https://speck.page" })).status).toBe(403);
    expect((await write(a, fields, { origin: null })).status).toBe(403);
    expect((await write(a, fields, { headers: { "Sec-Fetch-Site": "cross-site" } })).status).toBe(403);
    // A wrong or missing form token, and another session's.
    expect((await write({ token: a.token, csrf: "wrong" }, fields)).status).toBe(403);
    expect((await write({ token: a.token, csrf: null }, fields)).status).toBe(403);
    const b = await person();
    expect((await write({ token: a.token, csrf: b.csrf }, fields)).status).toBe(403);
    // Too large a body is refused before it is read as a write.
    expect((await write(a, { ...fields, valueJson: "\"" + "x".repeat(9000) + "\"" })).status).toBe(403);
    // Nothing of all that changed the page, and no answer sets a cookie or permits another origin.
    const now = await read(artifactId, a.token);
    expect(now.body.slots.board.value).toBe(1);
    expect(now.headers.get("access-control-allow-origin")).toBeNull();
    expect(now.headers.get("set-cookie")).toBeNull();
    expect(now.headers.get("content-security-policy")).toBe("default-src 'none'; frame-ancestors 'none'");
  });

  it("leaves the viewer's /s/ alone: a restricted page is unknown there, and a guest still follows the owner's checkbox", async () => {
    const a = await person();
    const hidden = await publish(a, "restricted");
    expect(await setSlot(a.key, hidden.artifactId, "board", 1)).toBe(200);
    expect(await change(a, hidden.artifactId, "board", 2, 1)).toMatchObject({ status: 200 });
    expect((await viewState({ linkId: hidden.linkId }, { store })).ok).toBe(false);
    const open = await publish(a, "public");
    expect(await setSlot(a.key, open.artifactId, "board", 1)).toBe(200);
    expect(await change(a, open.artifactId, "board", 2, 1)).toMatchObject({ status: 200 });
    const guest = await writeState({ linkId: open.linkId, body: new TextEncoder().encode(JSON.stringify({ key: "board", value: 3, baseSeq: 2 })) }, { store, now: new Date() });
    expect(guest.ok).toBe(false);
    expect(!guest.ok && guest.error.code).toBe("refused");
    expect((await viewState({ linkId: open.linkId }, { store })).ok).toBe(true);
  });
});

describe("a guest's slot", () => {
  it("is passed through as 'guest' in the owner's read, as /s/ does, with no account id anywhere", async () => {
    const a = await person();
    const { artifactId, linkId } = await publish(a, "public");
    expect((await app("/_api/pages/visibility", { method: "POST", token: a.token, headers: { "Content-Type": "application/json", Origin: APP }, body: JSON.stringify({ csrf: a.csrf, artifactId, visibility: "public", visitorsCanChange: true }) })).status).toBe(200);
    expect(await setSlot(a.key, artifactId, "agentslot", 1)).toBe(200);
    expect(await setSlot(a.key, artifactId, "guestslot", 1)).toBe(200);
    const before = (await read(artifactId, a.token)).body.slots.guestslot.seq;
    const done = await writeState({ linkId, body: new TextEncoder().encode(JSON.stringify({ key: "guestslot", value: 2, baseSeq: before })) }, { store, now: new Date() });
    expect(done.ok).toBe(true);
    expect(await change(a, artifactId, "ownerslot", 3, 0)).toMatchObject({ status: 200 });
    const seen = await read(artifactId, a.token);
    expect(seen.body.slots.guestslot.by).toBe("guest");
    expect(seen.body.slots.agentslot.by).toBe("agent");
    expect(seen.body.slots.ownerslot.by).toBe("agent");
    expect(JSON.stringify(seen.body)).not.toContain(a.accountId);
  });
});

describe("the frame document", () => {
  it("has the shim after the frame script and the same headers as before, and holds no secret", async () => {
    const a = await person();
    const { artifactId } = await publish(a, "restricted");
    const r = await app(`/_frame/pages/${artifactId}?v=1`, { token: a.token, headers: { "Sec-Fetch-Dest": "iframe", "Sec-Fetch-Site": "same-origin" } });
    expect(r.status).toBe(200);
    expect([...r.headers].sort()).toEqual(
      [...frameHeaders(VIEW).map(([n, v]) => [n.toLowerCase(), v]), ["cache-control", "no-store, no-transform"], ["cross-origin-opener-policy", "same-origin"]].filter((h, i, all) => all.findIndex((x) => x[0] === h[0]) === i).sort() as [string, string][],
    );
    expect(r.headers.get("content-security-policy")).toBe(framePolicy(VIEW));
    expect(framePolicy(VIEW)).toContain("connect-src 'none'");
    expect(framePolicy(VIEW).startsWith("sandbox allow-scripts")).toBe(true);
    const body = await r.text();
    expect(body).toContain("window.fetch=function");
    expect(body).toContain("e.source!==window.parent");
    expect(body.endsWith(HTML)).toBe(true);
    expect(body).not.toMatch(/setTimeout|setInterval/);
    for (const secret of [a.key, a.token, a.csrf, FOUNDER]) expect(body).not.toContain(secret);
  });
});
