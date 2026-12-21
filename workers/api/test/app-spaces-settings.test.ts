// Spaces S6 (T-0221, R-0026 build 7, FDN-091): an Admin renames a space, changes a member's role and deletes a space that has no pages, through the app's own /_api/ routes. One group for
// each line of the task's threat model:
//   a non-member gets the unknown-space answer byte for byte, a Viewer or Contributor a plain refusal, and the writing statement checks the Admin again (the store is called directly);
//   a role outside the three, a handle of another space or a Contributor raising themself changes nothing;
//   the last LIVE Admin (not suspended) cannot leave, be removed or lower themself, not even when two requests come at once;
//   a space with a page in any state is not deleted, a deleted space answers like an unknown one everywhere, and the creator has the slot back.
import { readSession, setDisplayName, signIn } from "@spectral/core";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import { artifactStore } from "../src/store";
import { call, env, headers, httpPublish, META, migrate } from "./helpers";

const APP = "https://app.speck.page";
const FOUNDER = "founder-test-key";
const store = () => artifactStore(env);

beforeAll(migrate);
beforeEach(async () => {
  await env.DB.batch(
    ["invites", "space_members", "spaces", "page_grants", "page_folders", "folders", "page_pins", "state_changes", "state_slots", "images", "takedowns", "links", "versions", "artifacts", "sessions", "account_keys", "identities", "accounts"].map((t) =>
      env.DB.prepare(`DELETE FROM ${t}`),
    ),
  );
});

interface Person { accountId: string; key: string; token: string; csrf: string; name: string }
let next = 9800;
const everyone: Person[] = [];
async function person(name: string, named = true): Promise<Person> {
  const subject = String(next++);
  const login = `login-of-${name.toLowerCase().replace(/[^a-z0-9]/g, "")}`;
  const made = await (await call("/v1/accounts", { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" })).json<{ accountId: string; key: string }>();
  await env.DB.prepare("UPDATE accounts SET github_id = ?, github_login = ? WHERE id = ?").bind(Number(subject), login, made.accountId).run();
  const ctx = { principal: null, store: store(), now: new Date() };
  const signed = await signIn({ provider: "github", subject, name: login }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  const read = await readSession({ token: signed.value.token }, ctx);
  if (!read.ok) throw new Error("session");
  if (named) {
    const done = await setDisplayName({ token: signed.value.token, csrf: read.value.csrf, name }, { store: store(), now: new Date(), viewBase: new URL(env.VIEW_BASE), houseGithubId: undefined });
    if (!done.ok && !/[<>&"]/.test(name)) throw new Error("name");
  }
  // A display name with characters the rules refuse is put in by hand, to see it drawn as text.
  if (named && /[<>&"]/.test(name)) await env.DB.prepare("UPDATE accounts SET display_name = ? WHERE id = ?").bind(name, made.accountId).run();
  const who = { accountId: made.accountId, key: made.key, token: signed.value.token, csrf: read.value.csrf, name };
  everyone.push(who);
  return who;
}

// --- the app's routes -------------------------------------------------------------------------------------------------------------------------------
interface Said { status: number; text: string; body: any; headers: Headers }
const answers: string[] = [];
const said = async (response: Response): Promise<Said> => {
  const text = await response.text();
  answers.push(text);
  let body: any = null;
  try {
    body = JSON.parse(text);
  } catch {
    // not JSON
  }
  return { status: response.status, text, body, headers: response.headers };
};
function app(path: string, init: RequestInit & { token?: string | null } = {}) {
  const { token, ...rest } = init;
  const request = new Request(APP + path, { redirect: "manual", ...rest });
  if (token) request.headers.set("Cookie", `__Host-session=${token}`);
  return worker.fetch(request as never, env);
}
const get = async (path: string, p: Pick<Person, "token">): Promise<Said> => said(await app(path, { token: p.token }));
async function post(path: string, p: Pick<Person, "token" | "csrf">, fields: Record<string, unknown>, over: { token?: string | null; csrf?: unknown; origin?: string | null } = {}): Promise<Said> {
  return said(
    await app(path, {
      method: "POST",
      token: over.token === undefined ? p.token : over.token,
      headers: { "Content-Type": "application/json", ...(over.origin === null ? {} : { Origin: over.origin ?? APP }) },
      body: JSON.stringify({ csrf: over.csrf === undefined ? p.csrf : over.csrf, ...fields }),
    }),
  );
}
const newId = () => crypto.randomUUID();
const count = async (sql: string, ...args: unknown[]) => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${sql}`).bind(...args).first<{ n: number }>())!.n;

// --- rows put in by hand ----------------------------------------------------------------------------------------------------------------------------
const makeSpaceRow = async (createdBy: Person, publicPages = 1, name = "Team") => {
  const id = newId();
  await env.DB.prepare("INSERT INTO spaces (id, name, created_by, created_at, public_pages) VALUES (?, ?, ?, ?, ?)").bind(id, name, createdBy.accountId, new Date().toISOString(), publicPages).run();
  await member(id, createdBy, "admin");
  return id;
};
const member = (spaceId: string, who: Person, role: string) =>
  env.DB.prepare("INSERT OR REPLACE INTO space_members (space_id, account_id, role, added_at) VALUES (?, ?, ?, ?)").bind(spaceId, who.accountId, role, new Date().toISOString()).run();
const roleIn = async (spaceId: string, who: Person) => (await env.DB.prepare("SELECT role FROM space_members WHERE space_id = ? AND account_id = ?").bind(spaceId, who.accountId).first<{ role: string }>())?.role ?? null;
const suspend = (who: Person, on: boolean) => env.DB.prepare("UPDATE accounts SET suspended_at = ? WHERE id = ?").bind(on ? new Date().toISOString() : null, who.accountId).run();
const HTML = (text: string) => `<!doctype html>${META}<h1 id="head">A page</h1><p id="body">${text}</p>`;
/** A page of `owner`, moved into `spaceId` if one is given (restricted unless `isPublic`). */
async function page(owner: Person, spaceId?: string, isPublic = false) {
  const response = await httpPublish({ title: "Plan", html: HTML("one") }, owner.key);
  expect(response.status).toBe(201);
  const id = (await response.json<{ artifactId: string }>()).artifactId;
  if (spaceId) await env.DB.prepare("UPDATE artifacts SET owner = ? WHERE id = ?").bind(spaceId, id).run();
  await env.DB.prepare("UPDATE artifacts SET visibility = ? WHERE id = ?").bind(isPublic ? null : "restricted", id).run();
  return id;
}
const visibilityOf = async (id: string) => (await env.DB.prepare("SELECT visibility FROM artifacts WHERE id = ?").bind(id).first<{ visibility: string | null }>())!.visibility;
const linkOf = async (id: string) => (await env.DB.prepare("SELECT link_id FROM links WHERE artifact_id = ?").bind(id).first<{ link_id: string }>())!.link_id;
const inviteRows = async () => (await env.DB.prepare("SELECT * FROM invites ORDER BY created_at, id").all<Record<string, any>>()).results;

// --- invites, as the app and the browser make them --------------------------------------------------------------------------------------------------
const invitePath = "/_api/spaces/invite";
/** Makes a space invite as the app does and returns the secret in the link of the answer. */
async function invite(admin: Person, space: string, role = "contributor"): Promise<string> {
  const r = await post(invitePath, admin, { space, role });
  expect(r.status, r.text).toBe(200);
  const secret = /^https:\/\/app\.speck\.page\/invite\/([0-9a-f]{64})$/.exec(r.body.link)?.[1];
  if (secret === undefined) throw new Error("no link in the answer");
  return secret;
}
const open = (who: Person | null, secret: string) => app(`/invite/${secret}`, { token: who?.token ?? null });
const accept = (who: Person | null, secret: string, decision = "accept") =>
  app(`/invite/${secret}`, {
    method: "POST",
    token: who?.token ?? null,
    headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: APP },
    body: new URLSearchParams({ csrf: who?.csrf ?? "", decision }).toString(),
  });
const UNUSABLE = "This invite link can&#39;t be used. Ask the person who sent it for a new one.";
const joined = (r: Response, spaceId: string) => r.status === 303 && r.headers.get("location") === `/pages?space=${spaceId}`;
const listed = async (p: Person) => (await get("/_api/spaces", p)).body.spaces as { id: string; name: string; role: string; publicPages: boolean }[];
const roleOfIn = async (p: Person, spaceId: string) => (await listed(p)).find((s) => s.id === spaceId)?.role ?? null;
const accessOf = (admin: Person, space: string) => get(`/_api/spaces/access?space=${space}`, admin);

/** A space with an Admin, a Contributor, a Viewer and a person who is no member. */
async function setup(publicPages = 1) {
  const [ada, cy, vi, sam] = [await person("Ada"), await person("Cy"), await person("Vi"), await person("Sam")];
  const spaceId = await makeSpaceRow(ada, publicPages);
  await member(spaceId, cy, "contributor");
  await member(spaceId, vi, "viewer");
  return { ada, cy, vi, sam, spaceId };
}

// --- what this file adds ----------------------------------------------------------------------------------------------------------------------------
const RENAME = "/_api/spaces/rename";
const ROLE = "/_api/spaces/member-role";
const DELETE = "/_api/spaces/delete";
const missingSpace = () => newId();
const handleOf = async (admin: Person, spaceId: string, name: string) => (await get(`/_api/spaces/access?space=${spaceId}`, admin)).body.members.find((m: any) => m.name === name).handle as string;
const nameOf = async (spaceId: string) => (await env.DB.prepare("SELECT name FROM spaces WHERE id = ?").bind(spaceId).first<{ name: string }>())?.name ?? null;
const snapshot = async () =>
  JSON.stringify([
    (await env.DB.prepare("SELECT * FROM space_members ORDER BY space_id, account_id").all()).results,
    (await env.DB.prepare("SELECT id, name FROM spaces ORDER BY id").all()).results,
  ]);
const asAccount = (who: Person) => who.accountId;
/** A page of `owner` in the space, in one of its three states. */
async function pageIn(owner: Person, spaceId: string, state: "shown" | "archived" | "taken down") {
  const response = await httpPublish({ title: "Plan", html: HTML("one") }, owner.key);
  expect(response.status).toBe(201);
  const id = (await response.json<{ artifactId: string }>()).artifactId;
  await env.DB.prepare("UPDATE artifacts SET owner = ?, visibility = 'restricted' WHERE id = ?").bind(spaceId, id).run();
  if (state === "archived") await env.DB.prepare("UPDATE links SET revoked_at = ? WHERE artifact_id = ?").bind(new Date().toISOString(), id).run();
  if (state === "taken down") await env.DB.prepare("INSERT INTO takedowns (artifact_id, created_at, created_by) VALUES (?, ?, 'founder')").bind(id, new Date().toISOString()).run();
  return id;
}

// ===== 1. who may rename, change a role and delete ================================================================================================================
describe("only an Admin renames, changes a role or deletes; a stranger gets the unknown-space answer", () => {
  const calls = (space: string) => [
    (p: Person) => post(RENAME, p, { space, name: "Other" }),
    (p: Person) => post(ROLE, p, { space, person: "0".repeat(32), role: "viewer" }),
    (p: Person) => post(DELETE, p, { space }),
  ];

  it("gives a non-member exactly the answer for a space that does not exist, whatever the other fields, and changes nothing", async () => {
    const { sam, spaceId } = await setup();
    const before = await snapshot();
    const missing = missingSpace();
    const real = calls(spaceId);
    const none = calls(missing);
    for (let i = 0; i < real.length; i++) {
      const a = await real[i]!(sam);
      const b = await none[i]!(sam);
      expect(a.status, `route ${i}`).toBe(404);
      expect(a.text, `route ${i}`).toBe(b.text.replace(missing, spaceId));
      expect(a.body.error.code).toBe("not_found");
    }
    // Bad fields are judged after the space, and an account's id is no space.
    expect((await post(RENAME, sam, { space: spaceId, name: "" })).status).toBe(404);
    expect((await post(ROLE, sam, { space: spaceId, person: "0".repeat(32), role: "root" })).status).toBe(404);
    expect((await post(DELETE, sam, { space: sam.accountId })).status).toBe(404);
    expect((await post(DELETE, sam, {})).status).toBe(404);
    expect(await snapshot()).toBe(before);
  });

  it("refuses a Viewer and a Contributor in plain words (403 refused) and changes nothing", async () => {
    const { cy, vi, spaceId } = await setup();
    const before = await snapshot();
    for (const who of [cy, vi]) {
      for (const [i, run] of calls(spaceId).entries()) {
        const r = await run(who);
        expect(r.status, `${who.name} route ${i}`).toBe(403);
        expect(r.body.error.code).toBe("refused");
        expect(r.body.error.message).toMatch(/^only an Admin of a space can /);
      }
    }
    expect(await snapshot()).toBe(before);
  });

  it("refuses no session, a bad form token and a stranger's Origin, and a member of another space has no say here", async () => {
    const { ada, spaceId } = await setup();
    const handle = await handleOf(ada, spaceId, "Cy");
    const fields: [string, Record<string, unknown>][] = [[RENAME, { space: spaceId, name: "Hacked" }], [ROLE, { space: spaceId, person: handle, role: "viewer" }], [DELETE, { space: spaceId }]];
    const start = await snapshot();
    for (const [path, body] of fields) {
      expect((await post(path, ada, body, { token: null })).status, path).toBe(401);
      expect((await post(path, ada, body, { csrf: "wrong" })).status, path).not.toBe(200);
      expect((await post(path, ada, body, { origin: "https://evil.example" })).status, path).not.toBe(200);
      expect((await post(path, ada, body, { origin: null })).status, path).not.toBe(200);
    }
    expect(await snapshot()).toBe(start);
    const otto = await person("Otto");
    await makeSpaceRow(otto);
    const before = await snapshot();
    for (const [path, body] of fields) expect((await post(path, otto, body)).status, path).toBe(404);
    expect(await snapshot()).toBe(before);
  });

  it("is checked again in the writing statement: the store refuses a non-Admin, a suspended Admin and an account that is no member, even when asked directly", async () => {
    const { ada, cy, vi, sam, spaceId } = await setup();
    const bo = await person("Bo");
    await member(spaceId, bo, "admin");
    await suspend(bo, true);
    for (const by of [cy, vi, sam, bo]) {
      expect(await store().renameSpace({ space: spaceId, by: asAccount(by), name: "Hacked" }), `rename by ${by.name}`).toBe(false);
      expect(await store().setSpaceMemberRole({ space: spaceId, account: asAccount(vi), role: "admin", by: asAccount(by) }), `role by ${by.name}`).toBe("refused");
      expect(await store().deleteSpace({ space: spaceId, by: asAccount(by) }), `delete by ${by.name}`).toBe("refused");
    }
    // A role outside the three is refused by the statement too.
    expect(await store().setSpaceMemberRole({ space: spaceId, account: asAccount(vi), role: "owner" as never, by: asAccount(ada) })).toBe("refused");
    expect(await roleIn(spaceId, vi)).toBe("viewer");
    expect(await nameOf(spaceId)).toBe("Team");
    expect(await count("spaces WHERE id = ?", spaceId)).toBe(1);
  });
});

// ===== 2. rename ================================================================================================================================================
describe("renaming a space", () => {
  it("renames it for an Admin, with the rules of making one, and everyone in it sees the new name", async () => {
    const { ada, cy, spaceId } = await setup();
    const done = await post(RENAME, ada, { space: spaceId, name: "  Studio <i>two</i>  " });
    expect(done.status, done.text).toBe(200);
    expect(done.body).toEqual({ space: { id: spaceId, name: "Studio <i>two</i>" } });
    expect(done.headers.get("cache-control")).toBe("no-store");
    expect(await nameOf(spaceId)).toBe("Studio <i>two</i>");
    for (const who of [ada, cy]) expect((await listed(who)).find((s) => s.id === spaceId)?.name).toBe("Studio <i>two</i>");
    // A name need not be unique, and an Admin may keep the same one.
    await makeSpaceRow(ada, 1, "Studio <i>two</i>");
    expect((await post(RENAME, ada, { space: spaceId, name: "Studio <i>two</i>" })).status).toBe(200);
    // The rules of making a space.
    for (const bad of ["", "   ", "x".repeat(61), "bad\u0007name", "zero\u200bwidth", 7, null]) {
      const r = await post(RENAME, ada, { space: spaceId, name: bad });
      expect(r.status, JSON.stringify(bad)).toBe(400);
      expect(r.body.error.code).toBe("invalid_request");
    }
    expect((await post(RENAME, ada, { space: spaceId, name: "x".repeat(61) })).body.error.message).toBe((await post("/_api/spaces/make", ada, { name: "x".repeat(61) })).body.error.message);
    expect((await post(RENAME, ada, { space: spaceId, name: "x".repeat(60) })).status).toBe(200);
    expect(await nameOf(spaceId)).toBe("x".repeat(60));
  });

  it("is refused for an Admin who was removed a moment ago", async () => {
    const { ada, spaceId } = await setup();
    const bo = await person("Bo");
    await member(spaceId, bo, "admin");
    expect((await post(RENAME, bo, { space: spaceId, name: "By Bo" })).status).toBe(200);
    await env.DB.prepare("DELETE FROM space_members WHERE account_id = ?").bind(bo.accountId).run();
    expect((await post(RENAME, bo, { space: spaceId, name: "Again" })).status).toBe(404);
    expect(await nameOf(spaceId)).toBe("By Bo");
    expect(ada.name).toBe("Ada");
  });
});

// ===== 3. roles =================================================================================================================================================
describe("changing a member's role", () => {
  it("sets each of the three roles by handle, and the change is in force at the member's next request", async () => {
    const { ada, cy, spaceId } = await setup();
    const handle = await handleOf(ada, spaceId, "Cy");
    const publishes = async () => (await httpPublish({ title: "Mine", html: HTML("x"), space: spaceId } as never, cy.key)).status;
    expect(await publishes()).toBe(201);
    for (const role of ["viewer", "admin", "contributor"]) {
      const r = await post(ROLE, ada, { space: spaceId, person: handle, role });
      expect(r.status, r.text).toBe(200);
      expect(r.body).toEqual({ role });
      expect(await roleIn(spaceId, cy)).toBe(role);
      expect(await roleOfIn(cy, spaceId)).toBe(role);
      if (role === "viewer") expect(await publishes()).not.toBe(201);
      if (role === "admin") expect((await get(`/_api/spaces/access?space=${spaceId}`, cy)).status).toBe(200);
    }
    expect(await publishes()).toBe(201);
    // Lowered from Admin, the open session of the person manages nothing from then on.
    await post(ROLE, ada, { space: spaceId, person: handle, role: "admin" });
    await post(ROLE, ada, { space: spaceId, person: handle, role: "viewer" });
    expect((await get(`/_api/spaces/access?space=${spaceId}`, cy)).status).toBe(403);
    expect((await post(RENAME, cy, { space: spaceId, name: "Mine now" })).status).toBe(403);
  });

  it("refuses a role outside the three, a bad handle, a handle of another space and a Contributor raising themself, and changes nothing", async () => {
    const { ada, cy, vi, spaceId } = await setup();
    const otto = await person("Otto");
    const other = await makeSpaceRow(otto);
    await member(other, vi, "viewer");
    const handle = await handleOf(ada, spaceId, "Cy");
    const before = await snapshot();
    for (const bad of ["owner", "Admin", "", null, 3, ["admin"], { role: "admin" }]) {
      const r = await post(ROLE, ada, { space: spaceId, person: handle, role: bad });
      expect(r.status, JSON.stringify(bad)).toBe(400);
      expect(r.body.error.code).toBe("invalid_request");
    }
    for (const bad of ["x", 7, null, "A".repeat(32), "0".repeat(31), "0".repeat(32)]) expect((await post(ROLE, ada, { space: spaceId, person: bad, role: "admin" })).status, String(bad)).toBe(404);
    // The handle of Vi in the other space is no handle of anyone in this one, and Otto cannot use a handle of this space in his.
    const viInOther = await handleOf(otto, other, "Vi");
    expect((await post(ROLE, ada, { space: spaceId, person: viInOther, role: "admin" })).status).toBe(404);
    expect((await post(ROLE, otto, { space: other, person: handle, role: "admin" })).status).toBe(404);
    // A Contributor raising themself, or a Viewer, by their own handle.
    expect((await post(ROLE, cy, { space: spaceId, person: await handleOf(ada, spaceId, "Cy"), role: "admin" })).status).toBe(403);
    expect((await post(ROLE, vi, { space: spaceId, person: await handleOf(ada, spaceId, "Vi"), role: "admin" })).status).toBe(403);
    expect(await snapshot()).toBe(before);
  });

  it("lets an Admin lower themself only while another live Admin remains, and says so in words", async () => {
    const { ada, spaceId } = await setup();
    const me = await handleOf(ada, spaceId, "Ada");
    const alone = await post(ROLE, ada, { space: spaceId, person: me, role: "contributor" });
    expect(alone.status).toBe(409);
    expect(alone.body.error.code).toBe("conflict");
    expect(alone.body.error.message).toBe("this is the last Admin of the space, and a space needs one. Invite someone as an Admin first.");
    expect(await roleIn(spaceId, ada)).toBe("admin");
    // Staying an Admin is no change to refuse.
    expect((await post(ROLE, ada, { space: spaceId, person: me, role: "admin" })).status).toBe(200);
    const bo = await person("Bo");
    await member(spaceId, bo, "admin");
    expect((await post(ROLE, ada, { space: spaceId, person: me, role: "viewer" })).status).toBe(200);
    expect(await roleIn(spaceId, ada)).toBe("viewer");
    expect(await roleIn(spaceId, bo)).toBe("admin");
    // Bo is now the last one: lowering Bo is refused, by Bo.
    expect((await post(ROLE, bo, { space: spaceId, person: await handleOf(bo, spaceId, "Bo"), role: "viewer" })).status).toBe(409);
    // And an Admin may lower another Admin while they themself stay.
    await member(spaceId, ada, "admin");
    expect((await post(ROLE, bo, { space: spaceId, person: await handleOf(bo, spaceId, "Ada"), role: "viewer" })).status).toBe(200);
  });

  it("counts only live Admins: a suspended Admin is no second Admin, for lowering, leaving and removing", async () => {
    const { ada, spaceId } = await setup();
    const bo = await person("Bo");
    await member(spaceId, bo, "admin");
    await suspend(bo, true);
    const me = await handleOf(ada, spaceId, "Ada");
    const lower = await post(ROLE, ada, { space: spaceId, person: me, role: "viewer" });
    expect([lower.status, lower.body.error.code]).toEqual([409, "conflict"]);
    const leave = await post("/_api/spaces/leave", ada, { space: spaceId });
    expect([leave.status, leave.body.error.code]).toEqual([409, "conflict"]);
    const removeSelf = await post("/_api/spaces/remove-member", ada, { space: spaceId, person: me });
    expect(removeSelf.status).toBe(409);
    expect(await roleIn(spaceId, ada)).toBe("admin");
    // Lowering or removing the suspended Admin is fine: Ada stays.
    expect((await post(ROLE, ada, { space: spaceId, person: await handleOf(ada, spaceId, "Bo"), role: "viewer" })).status).toBe(200);
    // Once Bo is restored and an Admin again, Ada may leave.
    await suspend(bo, false);
    await member(spaceId, bo, "admin");
    expect((await post("/_api/spaces/leave", ada, { space: spaceId })).status).toBe(200);
    // The statement counts the same way: with Bo suspended again, Bo cannot be left as the only Admin by the store.
    await suspend(bo, true);
    const cy2 = await person("Cy2");
    await member(spaceId, cy2, "admin");
    expect(await store().removeSpaceMember({ space: spaceId, account: asAccount(cy2), by: asAccount(cy2), at: new Date().toISOString() })).toBe("last_admin");
  });

  it("holds when two requests come at once: two Admins lowering each other, or themselves, leave one live Admin", async () => {
    const { ada, spaceId } = await setup();
    const bo = await person("Bo");
    await member(spaceId, bo, "admin");
    const [ha, hb] = [await handleOf(ada, spaceId, "Ada"), await handleOf(ada, spaceId, "Bo")];
    const [m1, m2] = await Promise.all([post(ROLE, ada, { space: spaceId, person: hb, role: "viewer" }), post(ROLE, bo, { space: spaceId, person: ha, role: "viewer" })]);
    expect([m1.status, m2.status].filter((s) => s === 200)).toHaveLength(1);
    expect([m1.status, m2.status].filter((s) => s !== 200)[0]).toBeGreaterThanOrEqual(403);
    expect(await count("space_members WHERE space_id = ? AND role = 'admin'", spaceId)).toBe(1);
    // Both lowering themselves.
    await member(spaceId, ada, "admin");
    await member(spaceId, bo, "admin");
    const [s1, s2] = await Promise.all([post(ROLE, ada, { space: spaceId, person: ha, role: "viewer" }), post(ROLE, bo, { space: spaceId, person: hb, role: "viewer" })]);
    expect([s1.status, s2.status].sort()).toEqual([200, 409]);
    expect(await count("space_members WHERE space_id = ? AND role = 'admin'", spaceId)).toBe(1);
  });
});

// ===== 4. delete ================================================================================================================================================
describe("deleting a space", () => {
  it("refuses while any page of the space remains, shown, archived or taken down, in words, and keeps everything", async () => {
    for (const state of ["shown", "archived", "taken down"] as const) {
      const { ada, cy, spaceId } = await setup();
      const id = await pageIn(cy, spaceId, state);
      const before = await snapshot();
      const r = await post(DELETE, ada, { space: spaceId });
      expect(r.status, state).toBe(409);
      expect(r.body.error.code).toBe("conflict");
      expect(r.body.error.message).toContain("still has pages");
      expect(await snapshot()).toBe(before);
      expect(await count("artifacts WHERE id = ? AND owner = ?", id, spaceId)).toBe(1);
      // Once the page leaves, the space can go.
      await env.DB.prepare("UPDATE artifacts SET owner = ? WHERE id = ?").bind(cy.accountId, id).run();
      expect((await post(DELETE, ada, { space: spaceId })).status, state).toBe(200);
      await env.DB.batch(["takedowns", "links", "versions", "artifacts"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
    }
  });

  it("deletes an empty space with its memberships, invites, folders and pins in one go, and its id then answers as an unknown one everywhere", async () => {
    const { ada, cy, vi, sam, spaceId } = await setup();
    const secret = await invite(ada, spaceId, "viewer");
    const other = await makeSpaceRow(ada, 1, "Keep");
    await member(other, cy, "viewer");
    const otherInvite = await invite(ada, other, "viewer");
    const now = new Date().toISOString();
    await env.DB.prepare("INSERT INTO folders (id, owner, name, parent_id, created_at) VALUES (?, ?, 'Docs', NULL, ?), (?, ?, 'Docs', NULL, ?)").bind(newId(), spaceId, now, newId(), other, now).run();
    await env.DB.prepare("INSERT INTO page_pins (owner, artifact_id, pinned_at) VALUES (?, ?, ?), (?, ?, ?)").bind(spaceId, newId(), now, other, newId(), now).run();
    const mine = await page(sam);

    const done = await post(DELETE, ada, { space: spaceId });
    expect(done.status, done.text).toBe(200);
    expect(done.body).toEqual({ deleted: true });
    expect(done.headers.get("cache-control")).toBe("no-store");
    for (const table of ["spaces WHERE id = ?", "space_members WHERE space_id = ?", "invites WHERE target_id = ?", "folders WHERE owner = ?", "page_pins WHERE owner = ?"]) expect(await count(table, spaceId), table).toBe(0);
    // The other space is untouched, and so is a person's own page.
    for (const [table, expected] of [["spaces WHERE id = ?", 1], ["space_members WHERE space_id = ?", 2], ["invites WHERE target_id = ?", 1], ["folders WHERE owner = ?", 1], ["page_pins WHERE owner = ?", 1]] as const) expect(await count(table, other), table).toBe(expected);
    expect(await count("artifacts WHERE id = ?", mine)).toBe(1);

    // Everywhere the deleted id answers as one that never was.
    const never = newId();
    const asked = async (p: Person, id: string) => [
      (await get(`/_api/spaces/access?space=${id}`, p)).text.replace(id, "ID"),
      (await post("/_api/spaces/leave", p, { space: id })).text.replace(id, "ID"),
      (await post(RENAME, p, { space: id, name: "x" })).text.replace(id, "ID"),
      (await post(DELETE, p, { space: id })).text.replace(id, "ID"),
      (await get(`/_api/pages?space=${id}`, p)).text.replace(id, "ID"),
      (await call(`/v1/artifacts?space=${id}`, { headers: headers(p.key) })).status,
      (await httpPublish({ title: "Mine", html: HTML("x"), space: id } as never, p.key)).status,
    ];
    for (const who of [ada, cy, vi]) expect(await asked(who, spaceId), who.name).toEqual(await asked(who, never));
    expect((await listed(ada)).map((s) => s.id)).toEqual([other]);
    expect((await listed(vi)).map((s) => s.id)).toEqual([]);
    const whoami = await call("/v1/whoami", { headers: headers(cy.key) });
    expect(JSON.stringify(await whoami.json())).not.toContain(spaceId);
    // Its invite link is dead, the other's is not.
    const guest = await person("Gus");
    expect(await (await open(guest, secret)).text()).toContain(UNUSABLE);
    expect(joined(await accept(guest, otherInvite), other)).toBe(true);
  });

  it("gives the creator the slot back (the limit counts existing spaces), and a space made by someone else frees nobody's", async () => {
    const [ada, bo] = [await person("Ada"), await person("Bo")];
    const ids: string[] = [];
    for (const n of ["One", "Two", "Three"]) {
      const r = await post("/_api/spaces/make", ada, { name: n });
      expect(r.status, r.text).toBe(200);
      ids.push(r.body.space.id);
    }
    expect((await post("/_api/spaces/make", ada, { name: "Four" })).status).toBe(429);
    // Bo, who did not make it, is an Admin too, deletes it, and the slot is Ada's.
    await member(ids[0]!, bo, "admin");
    expect((await post(DELETE, bo, { space: ids[0] })).status).toBe(200);
    expect((await post("/_api/spaces/make", ada, { name: "Four" })).status).toBe(200);
    expect((await post("/_api/spaces/make", ada, { name: "Five" })).status).toBe(429);
    expect((await post("/_api/spaces/make", bo, { name: "Bo's" })).status).toBe(200);
  });

  it("does not lose a page that arrives while the space is deleted: the page is in a space that exists, or the space is still there", async () => {
    for (let round = 0; round < 3; round++) {
      const { ada, spaceId } = await setup();
      const mine = await page(ada);
      const [moved, deleted] = await Promise.all([post("/_api/pages/move-space", ada, { artifactIds: [mine], target: spaceId }), post(DELETE, ada, { space: spaceId })]);
      expect(moved.status, moved.text).toBe(200);
      const owner = (await env.DB.prepare("SELECT owner FROM artifacts WHERE id = ?").bind(mine).first<{ owner: string }>())!.owner;
      if (deleted.status === 200) {
        expect(owner).toBe(ada.accountId);
        expect(moved.body.results[0].ok).toBe(false);
        expect(await count("spaces WHERE id = ?", spaceId)).toBe(0);
      } else {
        expect(deleted.status).toBe(409);
        expect(owner).toBe(spaceId);
        expect(await count("spaces WHERE id = ?", spaceId)).toBe(1);
      }
      expect(await count("artifacts a WHERE a.owner NOT IN (SELECT id FROM accounts) AND a.owner NOT IN (SELECT id FROM spaces)")).toBe(0);
    }
  });
});

// ===== 5. a session inside the hold of a join by address manages nothing (T-0225, FDN-096) ========================================================================
const REMOVE = "/_api/spaces/remove-member";
const PUBLIC_PAGES = "/_api/spaces/public-pages";
/** Puts the account inside the hold of a join by address, and its one way (the session's) as newer than the join (`held`), or older than it (the owner's side). */
async function hold(who: Person, held: boolean) {
  await env.DB.prepare("UPDATE accounts SET email_joined_at = ? WHERE id = ?").bind(new Date(Date.now() - 60_000).toISOString(), who.accountId).run();
  await env.DB.prepare("UPDATE identities SET created_at = ? WHERE account_id = ?").bind(held ? new Date().toISOString() : new Date(Date.now() - 86_400_000).toISOString(), who.accountId).run();
}
const publicPageState = async (spaceId: string) => (await env.DB.prepare("SELECT public_pages FROM spaces WHERE id = ?").bind(spaceId).first<{ public_pages: number }>())!.public_pages;

describe("a held session manages nothing (T-0225)", () => {
  // Each action, with a state that shows whether it was written, and the same request made again after the hold ends.
  const actions = (s: { cy: Person; spaceId: string }, cyHandle: string) =>
    [
      { name: "role change", path: ROLE, fields: { space: s.spaceId, person: cyHandle, role: "viewer" }, read: () => roleIn(s.spaceId, s.cy), unchanged: "contributor" },
      { name: "raise to Admin", path: ROLE, fields: { space: s.spaceId, person: cyHandle, role: "admin" }, read: () => roleIn(s.spaceId, s.cy), unchanged: "contributor" },
      { name: "remove a member", path: REMOVE, fields: { space: s.spaceId, person: cyHandle }, read: () => roleIn(s.spaceId, s.cy), unchanged: "contributor" },
      { name: "public pages off", path: PUBLIC_PAGES, fields: { space: s.spaceId, publicPages: false }, read: () => publicPageState(s.spaceId), unchanged: 1 },
      { name: "delete", path: DELETE, fields: { space: s.spaceId }, read: () => nameOf(s.spaceId), unchanged: "Team" },
    ] as const;

  it("refuses a held Admin with 403 held and writes nothing; the same account by the older way succeeds", async () => {
    const { ada, cy, spaceId } = await setup();
    const cyHandle = await handleOf(ada, spaceId, "Cy");
    const pageId = await page(cy, spaceId, true);
    for (const a of actions({ cy, spaceId }, cyHandle)) {
      await hold(ada, true);
      const before = await snapshot();
      const r = await post(a.path, ada, a.fields);
      expect(r.status, a.name).toBe(403);
      expect(r.body, a.name).toEqual({ error: { code: "held" } });
      expect(await snapshot(), a.name).toBe(before);
      expect(await a.read(), a.name).toBe(a.unchanged);
      expect(await visibilityOf(pageId), a.name).toBeNull();
      // The same account, the same request, from a session that came in by the way that was here before the join.
      await hold(ada, false);
      // A space with a page is not deleted (409): the page leaves for the older-way attempt.
      if (a.name === "delete") await env.DB.prepare("UPDATE artifacts SET owner = ? WHERE id = ?").bind(cy.accountId, pageId).run();
      expect((await post(a.path, ada, a.fields)).status, a.name).toBe(200);
      expect(await a.read(), a.name).not.toBe(a.unchanged);
      // Put everything back for the next action.
      await env.DB.prepare("DELETE FROM spaces WHERE id = ?").bind(spaceId).run();
      await env.DB.prepare("DELETE FROM space_members WHERE space_id = ?").bind(spaceId).run();
      await env.DB.prepare("INSERT INTO spaces (id, name, created_by, created_at, public_pages) VALUES (?, 'Team', ?, ?, 1)").bind(spaceId, ada.accountId, new Date().toISOString()).run();
      await member(spaceId, ada, "admin");
      await member(spaceId, cy, "contributor");
      await env.DB.prepare("UPDATE artifacts SET visibility = NULL, owner = ? WHERE id = ?").bind(spaceId, pageId).run();
    }
  });

  it("turning public pages back on is not refused for a held Admin", async () => {
    const { ada, spaceId } = await setup(0);
    await hold(ada, true);
    const r = await post(PUBLIC_PAGES, ada, { space: spaceId, publicPages: true });
    expect(r.status).toBe(200);
    expect(await publicPageState(spaceId)).toBe(1);
  });

  it("gives a held non-member, Viewer and Contributor exactly the bytes an unheld one gets", async () => {
    const { ada, cy, vi, sam, spaceId } = await setup();
    const cyHandle = await handleOf(ada, spaceId, "Cy");
    const stranger = missingSpace();
    for (const a of actions({ cy, spaceId }, cyHandle)) {
      for (const who of [sam, vi, cy]) {
        await hold(who, false);
        const plain = await post(a.path, who, a.fields);
        const absent = who === sam ? await post(a.path, who, { ...a.fields, space: stranger }) : null;
        await hold(who, true);
        const held = await post(a.path, who, a.fields);
        expect(held.status, `${a.name} ${who.name}`).toBe(who === sam ? 404 : 403);
        expect(held.text, `${a.name} ${who.name}`).toBe(plain.text);
        if (absent) expect(held.text, `${a.name} ${who.name} absent`).toBe(absent.text);
        await hold(who, false);
      }
    }
    expect(await roleIn(spaceId, cy)).toBe("contributor");
  });
});
