// Spaces S4a (T-0217, R-0026): inviting people to a shared space by a link, accepting it, the members, leaving and removing, and the public-pages setting, through the app's own /_api/ routes
// and the server-rendered accept pages. One group for each line of the task's threat model:
//   the link is a one-time secret (hashed, expiring, single-use, dead when revoked, when its maker stops being an Admin or when the space's creator is suspended);
//   only an Admin makes, lists or revokes invites, sees members, removes one or changes the setting; the others get the stranger's answer or a plain refusal;
//   the caps (50 members, 50 live invites, 20 memberships) hold when requests come at once; nobody gains a role by accepting twice, by a revoked, expired or used link, by racing a revoke,
//   or through the account join; the last Admin cannot leave or be removed, not even by two requests at once; a removed member reads nothing of the space at the next request, by any route;
//   turning public pages off makes the space's public pages private in one action and nothing can make one public after; no account id, sign-in name or email of a member is ever returned.
import { readSession, setDisplayName, sha256Hex, signIn, viewArtifact, viewPage, writeState } from "@spectral/core";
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
let next = 9700;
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

// ===== 1. the flow of the first acceptance criterion =============================================================================================================
describe("an Admin invites a person, who accepts and works as a Contributor", () => {
  it("makes the link once (no-store, no cookie, no redirect, hashed, seven days), the person accepts through the pages, and the link works once", async () => {
    const { ada, spaceId } = await setup();
    const made = await post(invitePath, ada, { space: spaceId, role: "contributor" });
    expect(made.status, made.text).toBe(200);
    expect(made.headers.get("cache-control")).toBe("no-store");
    expect(made.headers.get("location")).toBeNull();
    expect(made.headers.getSetCookie()).toEqual([]);
    expect(Object.keys(made.body).sort()).toEqual(["expiresAt", "link", "role"]);
    const secret = /^https:\/\/app\.speck\.page\/invite\/([0-9a-f]{64})$/.exec(made.body.link)?.[1]!;
    expect(secret).toBeDefined();
    expect([...made.headers.values()].join("\n")).not.toContain(secret);
    const [row] = await inviteRows();
    expect(row).toMatchObject({ kind: "space", target_id: spaceId, role: "contributor", created_by: ada.accountId, used_at: null, revoked_at: null, fingerprint: await sha256Hex(secret) });
    expect(JSON.stringify(row)).not.toContain(secret);
    expect(Date.parse(row!.expires_at) - Date.parse(row!.created_at)).toBe(7 * 86_400_000);
    // The secret comes back from no other route.
    expect((await accessOf(ada, spaceId)).text).not.toContain(secret);
    expect((await get("/_api/spaces", ada)).text).not.toContain(secret);

    const eli = await person("Eli");
    expect(await listed(eli)).toEqual([]);
    // Signed out: one page with one sentence, no name of the space, the address kept for after sign-in.
    const out = await open(null, secret);
    const outText = await out.text();
    expect(out.status).toBe(200);
    expect(outText).toContain("Sign in to continue");
    expect(outText).not.toContain("Team");
    expect(out.headers.getSetCookie().join(";")).toContain(btoa(`invite=${secret}`).replace(/=+$/, "").replaceAll("+", "-").replaceAll("/", "_"));
    // Signed in: the offer names the space and the role; nothing is changed by looking.
    const offer = await (await open(eli, secret)).text();
    expect(offer).toContain("the space Team");
    expect(offer).toContain("a Contributor");
    expect(await roleIn(spaceId, eli)).toBeNull();
    // No thanks changes nothing.
    expect((await (await accept(eli, secret, "decline")).text())).toContain("Nothing was changed");
    expect(await roleIn(spaceId, eli)).toBeNull();
    const done = await accept(eli, secret);
    expect(joined(done, spaceId), `${done.status} ${done.headers.get("location")}`).toBe(true);
    expect(done.headers.get("location")).not.toContain(secret);
    expect(await listed(eli)).toEqual([{ id: spaceId, name: "Team", role: "contributor", publicPages: true }]);
    // What a Contributor can do: copy a template in (private, in the space), but not manage.
    const copied = await post("/_api/templates/copy", eli, { templateId: "board", space: spaceId });
    expect(copied.status, copied.text).toBe(200);
    expect((await accessOf(eli, spaceId)).status).toBe(403);
    // The link is used up: for the same person, for another, for the maker.
    const [used] = await inviteRows();
    expect(used).toMatchObject({ used_by: eli.accountId });
    const fay = await person("Fay");
    for (const who of [eli, fay, ada]) expect(await (await open(who, secret)).text()).toContain(UNUSABLE);
    expect(await (await accept(fay, secret)).text()).toContain(UNUSABLE);
    expect(await roleIn(spaceId, fay)).toBeNull();
    expect(await count("space_members WHERE space_id = ?", spaceId)).toBe(4);
  });

  it("draws the space's name and the inviter's name as text, and a person with no name is asked for one first, then joins", async () => {
    const ada = await person("Ada <b>Admin</b>");
    const spaceId = await makeSpaceRow(ada, 1, `A & <i>B</i> "x"`);
    const secret = await invite(ada, spaceId, "viewer");
    const guest = await person("Gus", false);
    // The sign-in name "login-of-gus" is acceptable as a display name, so it is taken and shown.
    const offer = await (await open(guest, secret)).text();
    expect(offer).toContain("A &amp; &lt;i&gt;B&lt;/i&gt; &quot;x&quot;");
    expect(offer).toContain("Ada &lt;b&gt;Admin&lt;/b&gt;");
    expect(offer).not.toContain("<i>B</i>");
    expect(offer).toContain("a Viewer");
    expect(joined(await accept(guest, secret), spaceId)).toBe(true);
    expect(await roleIn(spaceId, guest)).toBe("viewer");
    expect((await env.DB.prepare("SELECT display_name FROM accounts WHERE id = ?").bind(guest.accountId).first<{ display_name: string | null }>())!.display_name).toBe("login-of-gus");
  });

  it("answers an invite made for each role with that role, and for no other", async () => {
    const { ada, spaceId } = await setup();
    for (const role of ["viewer", "contributor", "admin"]) {
      const secret = await invite(ada, spaceId, role);
      const who = await person(`P${role}`);
      expect(joined(await accept(who, secret), spaceId)).toBe(true);
      expect(await roleIn(spaceId, who), role).toBe(role);
    }
    for (const role of ["owner", "manage", "ADMIN", "", " admin", "view", "edit"]) expect((await post(invitePath, ada, { space: spaceId, role })).status, role).toBe(400);
    expect((await post(invitePath, ada, { space: spaceId })).status).toBe(400);
    expect(await count("invites")).toBe(3);
  });
});

// ===== 2. who may do what =====================================================================================================================================
describe("only an Admin manages a space; the others get the stranger's answer or a plain refusal", () => {
  const calls = (space: string) => [
    (p: Person) => get(`/_api/spaces/access?space=${space}`, p),
    (p: Person) => post(invitePath, p, { space, role: "viewer" }),
    (p: Person) => post("/_api/spaces/revoke-invite", p, { space, inviteId: newId() }),
    (p: Person) => post("/_api/spaces/remove-member", p, { space, person: "0".repeat(32) }),
    (p: Person) => post("/_api/spaces/public-pages", p, { space, publicPages: false }),
  ];
  const snapshot = async () => JSON.stringify([await inviteRows(), (await env.DB.prepare("SELECT * FROM space_members ORDER BY space_id, account_id").all()).results, (await env.DB.prepare("SELECT id, public_pages FROM spaces ORDER BY id").all()).results]);

  it("gives a non-member exactly the answer for a space that does not exist, on every route, and changes nothing", async () => {
    const { sam, spaceId } = await setup();
    const before = await snapshot();
    const missing = newId();
    const real = calls(spaceId);
    const none = calls(missing);
    for (let i = 0; i < real.length; i++) {
      const a = await real[i]!(sam);
      const b = await none[i]!(sam);
      expect(a.status, `route ${i}`).toBe(404);
      expect(a.text, `route ${i}`).toBe(b.text.replace(missing, spaceId));
      expect(a.body.error.code).toBe("not_found");
    }
    // Malformed input is judged after the space: a stranger's answer does not depend on the field.
    expect((await post(invitePath, sam, { space: spaceId, role: "nonsense" })).status).toBe(404);
    expect((await post("/_api/spaces/public-pages", sam, { space: spaceId, publicPages: "yes" })).status).toBe(404);
    expect((await post("/_api/spaces/leave", sam, { space: spaceId })).status).toBe(404);
    expect((await get("/_api/spaces/access", sam)).status).toBe(404);
    expect((await get(`/_api/spaces/access?space=${sam.accountId}`, sam)).status).toBe(404);
    expect(await snapshot()).toBe(before);
  });

  it("refuses a Viewer and a Contributor in plain words (403 refused), nothing changes, and a member sees the space but never its secrets", async () => {
    const { ada, cy, vi, spaceId } = await setup();
    const secret = await invite(ada, spaceId, "viewer");
    const before = await snapshot();
    for (const who of [cy, vi]) {
      for (const [i, run] of calls(spaceId).entries()) {
        const r = await run(who);
        expect(r.status, `${who.name} route ${i}`).toBe(403);
        expect(r.body.error.code).toBe("refused");
        expect(r.body.error.message).toMatch(/^only an Admin of a space can /);
        expect(r.text).not.toContain(secret);
      }
    }
    expect(await snapshot()).toBe(before);
    // A member of the space who is no Admin of it is still a stranger to another space.
    const other = await makeSpaceRow(await person("Otto"));
    expect((await accessOf(cy, other)).status).toBe(404);
  });

  it("refuses a request with no session, a bad form token, a stranger's Origin and a key, and writes nothing", async () => {
    const { ada, spaceId } = await setup();
    const before = await snapshot();
    const bodies: Array<[string, Record<string, unknown>]> = [
      [invitePath, { space: spaceId, role: "viewer" }],
      ["/_api/spaces/revoke-invite", { space: spaceId, inviteId: newId() }],
      ["/_api/spaces/remove-member", { space: spaceId, person: "0".repeat(32) }],
      ["/_api/spaces/leave", { space: spaceId }],
      ["/_api/spaces/public-pages", { space: spaceId, publicPages: false }],
    ];
    for (const [path, body] of bodies) {
      expect((await post(path, ada, body, { token: null })).status, `${path} no session`).toBe(401);
      expect((await post(path, ada, body, { csrf: "wrong" })).status, `${path} bad token`).toBe(403);
      expect((await post(path, ada, body, { csrf: undefined, origin: null })).status, `${path} no origin`).toBe(403);
      expect((await post(path, ada, body, { origin: "https://elsewhere.invalid" })).status, `${path} origin`).toBe(403);
      const withKey = await app(path, { method: "POST", token: ada.token, headers: { "Content-Type": "application/json", Origin: APP, Authorization: `Bearer ${ada.key}` }, body: JSON.stringify({ csrf: ada.csrf, ...body }) });
      expect(withKey.status, `${path} key`).toBe(403);
    }
    expect((await app(`/_api/spaces/access?space=${spaceId}`)).status).toBe(401);
    expect((await app(`/_api/spaces/access?space=${spaceId}`, { token: ada.token, headers: { Authorization: `Bearer ${ada.key}` } })).status).toBe(403);
    expect(await snapshot()).toBe(before);
  });

  it("does not let a session inside the hold of a join make an invite (and makes none)", async () => {
    const { ada, spaceId } = await setup();
    // Inside the hold: the join was a minute ago and the way this session came in by was added after it.
    await env.DB.prepare("UPDATE accounts SET email_joined_at = ? WHERE id = ?").bind(new Date(Date.now() - 60_000).toISOString(), ada.accountId).run();
    await env.DB.prepare("UPDATE identities SET created_at = ? WHERE account_id = ?").bind(new Date().toISOString(), ada.accountId).run();
    const r = await post(invitePath, ada, { space: spaceId, role: "viewer" });
    // T-0225: every held refusal of the space routes is one answer, 403 with the code held (it was 400 with words).
    expect(r.status).toBe(403);
    expect(r.body).toEqual({ error: { code: "held" } });
    expect(await count("invites")).toBe(0);
    await env.DB.prepare("UPDATE accounts SET email_joined_at = NULL WHERE id = ?").bind(ada.accountId).run();
    expect((await post(invitePath, ada, { space: spaceId, role: "viewer" })).status).toBe(200);
  });

  it("lists members as a display name, a role and an opaque handle, and live invites by id; never an account id, sign-in name or secret", async () => {
    const { ada, cy, vi, spaceId } = await setup();
    const secret = await invite(ada, spaceId, "viewer");
    const r = await accessOf(ada, spaceId);
    expect(r.status).toBe(200);
    expect(r.body.members.map((m: any) => [m.name, m.role, m.you]).sort()).toEqual([["Ada", "admin", true], ["Cy", "contributor", false], ["Vi", "viewer", false]]);
    for (const m of r.body.members) {
      expect(Object.keys(m).sort()).toEqual(["handle", "name", "role", "since", "you"]);
      expect(m.handle).toMatch(/^[0-9a-f]{32}$/);
    }
    expect(r.body.invites).toHaveLength(1);
    expect(Object.keys(r.body.invites[0]).sort()).toEqual(["createdAt", "expiresAt", "inviteId", "role"]);
    expect(r.body.max).toEqual({ invites: 50, members: 50 });
    expect(r.body.publicPages).toBe(true);
    for (const who of everyone) {
      expect(r.text).not.toContain(who.accountId);
      expect(r.text).not.toContain(`login-of-${who.name.toLowerCase().replace(/[^a-z0-9]/g, "")}`);
    }
    expect(r.text).not.toContain(secret);
    // The handle is not the page-author key either, and differs in another space.
    const other = await makeSpaceRow(ada);
    await member(other, cy, "viewer");
    const there = (await accessOf(ada, other)).body.members.find((m: any) => m.name === "Cy").handle;
    const here = r.body.members.find((m: any) => m.name === "Cy").handle;
    expect(there).not.toBe(here);
    // A handle of another space names nobody here: nothing is removed.
    expect((await post("/_api/spaces/remove-member", ada, { space: spaceId, person: there })).status).toBe(404);
    expect(await roleIn(spaceId, cy)).toBe("contributor");
    expect(await roleIn(other, vi)).toBeNull();
  });
});

// ===== 3. the link is a secret that dies ======================================================================================================================
describe("a link dies when it is used, revoked, expired, its maker stops being an Admin, or the space's creator is suspended", () => {
  it("is refused as one unusable page whatever the reason, and no role is gained", async () => {
    const { ada, cy, spaceId } = await setup();
    const eli = await person("Eli");
    const live = async () => await open(eli, await invite(ada, spaceId, "admin"));
    expect(await (await live()).text()).toContain("invited you to manage the space");
    const reasons: Array<[string, (secret: string) => Promise<unknown>]> = [
      ["revoked", async (s) => post("/_api/spaces/revoke-invite", ada, { space: spaceId, inviteId: (await env.DB.prepare("SELECT id FROM invites WHERE fingerprint = ?").bind(await sha256Hex(s)).first<{ id: string }>())!.id })],
      ["expired", async (s) => env.DB.prepare("UPDATE invites SET expires_at = ? WHERE fingerprint = ?").bind(new Date(Date.now() - 1000).toISOString(), await sha256Hex(s)).run()],
      ["maker demoted", async () => env.DB.prepare("UPDATE space_members SET role = 'contributor' WHERE account_id = ?").bind(ada.accountId).run()],
      ["maker removed", async () => env.DB.prepare("DELETE FROM space_members WHERE account_id = ?").bind(ada.accountId).run()],
      ["creator suspended", async () => suspend(ada, true)],
    ];
    for (const [why, kill] of reasons) {
      await env.DB.batch(["invites", "space_members"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
      await suspend(ada, false);
      await member(spaceId, ada, "admin");
      await member(spaceId, cy, "admin");
      const secret = await invite(ada, spaceId, "admin");
      await kill(secret);
      expect(await (await open(eli, secret)).text(), why).toContain(UNUSABLE);
      const r = await accept(eli, secret);
      expect(await r.text(), why).toContain(UNUSABLE);
      expect(await roleIn(spaceId, eli), why).toBeNull();
    }
    // A used link stays used; a link of a space that is gone is one unusable page too, and a secret nobody made is the same page.
    expect(await (await open(eli, "ab".repeat(32))).text()).toContain(UNUSABLE);
    await suspend(ada, false);
    await member(spaceId, ada, "admin");
    const secret = await invite(ada, spaceId);
    await env.DB.prepare("DELETE FROM spaces WHERE id = ?").bind(spaceId).run();
    expect(await (await open(eli, secret)).text()).toContain(UNUSABLE);
  });

  it("makes no invite while the creator is suspended, and none as a non-Admin whose row was removed a moment ago", async () => {
    const { ada, cy, vi, spaceId } = await setup();
    await suspend(ada, true);
    // The creator's own session ends at once; a second Admin keeps the space's management but the space takes nobody in.
    const bo = await person("Bo");
    await member(spaceId, bo, "admin");
    const r = await post(invitePath, bo, { space: spaceId, role: "viewer" });
    expect(r.status).toBe(409);
    expect(await count("invites")).toBe(0);
    // A Viewer and a Contributor cannot see a space that is not served: the stranger's answer, not a refusal that says it exists.
    expect((await accessOf(cy, spaceId)).status).toBe(404);
    expect((await accessOf(vi, spaceId)).status).toBe(404);
    expect((await post("/_api/spaces/leave", vi, { space: spaceId })).status).toBe(404);
    await suspend(ada, false);
    await env.DB.prepare("DELETE FROM space_members WHERE account_id = ?").bind(bo.accountId).run();
    expect((await post(invitePath, bo, { space: spaceId, role: "viewer" })).status).toBe(404);
  });

  it("revokes by the Admin only, by id, for this space only; an unknown, used or other space's id is 'no such invite'", async () => {
    const { ada, cy, spaceId } = await setup();
    const other = await makeSpaceRow(ada);
    const mine = await invite(ada, spaceId, "viewer");
    await invite(ada, other, "viewer");
    const [first, second] = await inviteRows();
    expect((await post("/_api/spaces/revoke-invite", cy, { space: spaceId, inviteId: first!.id })).status).toBe(403);
    // The other space's id under this space is not found, and the invite stays.
    expect((await post("/_api/spaces/revoke-invite", ada, { space: spaceId, inviteId: second!.id })).body.error).toEqual({ code: "not_found", message: "no such invite" });
    for (const id of ["nope", "", null, newId()]) expect((await post("/_api/spaces/revoke-invite", ada, { space: spaceId, inviteId: id })).status).toBe(404);
    expect((await inviteRows()).map((r) => r.revoked_at)).toEqual([null, null]);
    const done = await post("/_api/spaces/revoke-invite", ada, { space: spaceId, inviteId: first!.id });
    expect(done.body).toEqual({ revoked: true });
    expect((await post("/_api/spaces/revoke-invite", ada, { space: spaceId, inviteId: first!.id })).status).toBe(404);
    expect((await accessOf(ada, spaceId)).body.invites).toEqual([]);
    expect(await (await open(await person("Eli"), mine)).text()).toContain(UNUSABLE);
  });

  it("gives a person already in the space the higher of the two roles, and spends nothing when the link gives no more", async () => {
    const { ada, cy, vi, spaceId } = await setup();
    // An Admin with a viewer link, and a Contributor with a contributor link: nothing spent, role kept, the link still live for someone else.
    const viewerLink = await invite(ada, spaceId, "viewer");
    const bo = await person("Bo");
    await member(spaceId, bo, "admin");
    expect(await (await open(bo, viewerLink)).text()).toContain("You already belong");
    const r = await accept(bo, viewerLink);
    expect(r.status).toBe(200);
    expect(await roleIn(spaceId, bo)).toBe("admin");
    expect((await inviteRows())[0]).toMatchObject({ used_at: null, used_by: null });
    // A Viewer with a contributor link is raised, and the link is spent; with an admin link, to Admin.
    const contributorLink = await invite(ada, spaceId, "contributor");
    expect(await (await open(vi, contributorLink)).text()).toContain("Accepting raises your role");
    expect(joined(await accept(vi, contributorLink), spaceId)).toBe(true);
    expect(await roleIn(spaceId, vi)).toBe("contributor");
    expect(await count("space_members WHERE space_id = ?", spaceId)).toBe(4);
    // Then the same person with a viewer link again loses nothing.
    const again = await invite(ada, spaceId, "viewer");
    await accept(vi, again);
    expect(await roleIn(spaceId, vi)).toBe("contributor");
    // A person gains nothing from a link they made themselves, and it is not spent.
    const own = await invite(ada, spaceId, "admin");
    expect(await (await open(ada, own)).text()).toContain("your own invite link");
    expect((await accept(ada, own)).status).toBe(200);
    expect((await inviteRows()).filter((r) => r.used_at !== null)).toHaveLength(1);
    expect(await roleIn(spaceId, cy)).toBe("contributor");
  });

  it("is accepted by one of two people at once, and by one of two requests of the same person", async () => {
    const { ada, spaceId } = await setup();
    const secret = await invite(ada, spaceId, "viewer");
    const [p, q] = [await person("Pat"), await person("Quin")];
    const results = await Promise.all([accept(p, secret), accept(q, secret), accept(p, secret)]);
    expect(results.filter((r) => r.status === 303)).toHaveLength(1);
    expect(await count("space_members WHERE space_id = ? AND role = 'viewer'", spaceId)).toBe(2);
    expect(await count("invites WHERE used_at IS NOT NULL")).toBe(1);
  });

  it("holds when an accept races a revoke: the person is a member only if the link was spent", async () => {
    const { ada, spaceId } = await setup();
    for (let round = 0; round < 3; round++) {
      const secret = await invite(ada, spaceId, "viewer");
      const eli = await person(`Eli${round}`);
      const id = (await env.DB.prepare("SELECT id FROM invites WHERE fingerprint = ?").bind(await sha256Hex(secret)).first<{ id: string }>())!.id;
      await Promise.all([accept(eli, secret), post("/_api/spaces/revoke-invite", ada, { space: spaceId, inviteId: id })]);
      const row = (await env.DB.prepare("SELECT used_by, revoked_at FROM invites WHERE id = ?").bind(id).first<{ used_by: string | null; revoked_at: string | null }>())!;
      const isMember = (await roleIn(spaceId, eli)) !== null;
      expect(isMember).toBe(row.used_by === eli.accountId);
      if (!isMember) expect(row.revoked_at).not.toBeNull();
    }
  });
});

// ===== 4. the caps hold under requests at once =================================================================================================================
describe("the caps are in the writing statements", () => {
  it("makes at most 50 live invites in a space, also when requests come at once; used and revoked ones do not count", async () => {
    const { ada, spaceId } = await setup();
    const at = new Date().toISOString();
    const expires = new Date(Date.now() + 86_400_000).toISOString();
    const put = (n: number, extra = "NULL, NULL") =>
      env.DB.batch(Array.from({ length: n }, () => env.DB.prepare(`INSERT INTO invites (id, fingerprint, kind, target_id, role, created_by, created_at, expires_at, used_by, used_at) VALUES (?, ?, 'space', ?, 'viewer', ?, ?, ?, ${extra})`).bind(newId(), newId(), spaceId, ada.accountId, at, expires)));
    await put(2, "'x', '2026-01-01T00:00:00.000Z'");
    await put(46);
    // 46 live: four more at once allow exactly four of five.
    const five = await Promise.all(Array.from({ length: 5 }, () => post(invitePath, ada, { space: spaceId, role: "viewer" })));
    expect(five.filter((r) => r.status === 200)).toHaveLength(4);
    const refused = five.find((r) => r.status !== 200)!;
    expect(refused.status).toBe(429);
    expect(refused.body.error.message).toContain("50 live invites");
    expect(await count("invites WHERE kind = 'space' AND used_at IS NULL")).toBe(50);
    // Revoking one makes room for one; an expired one never counted.
    const id = (await env.DB.prepare("SELECT id FROM invites WHERE used_at IS NULL LIMIT 1").first<{ id: string }>())!.id;
    await post("/_api/spaces/revoke-invite", ada, { space: spaceId, inviteId: id });
    expect((await post(invitePath, ada, { space: spaceId, role: "viewer" })).status).toBe(200);
    expect((await post(invitePath, ada, { space: spaceId, role: "viewer" })).status).toBe(429);
    // Another space is counted by itself.
    expect((await post(invitePath, ada, { space: await makeSpaceRow(ada), role: "viewer" })).status).toBe(200);
  });

  it("takes at most 50 members: two invites accepted at once for the last place give it to one, and the other sees why", async () => {
    const { ada, spaceId } = await setup();
    const at = new Date().toISOString();
    await env.DB.batch(Array.from({ length: 46 }, () => env.DB.prepare("INSERT INTO space_members (space_id, account_id, role, added_at) VALUES (?, ?, 'viewer', ?)").bind(spaceId, newId(), at)));
    expect(await count("space_members WHERE space_id = ?", spaceId)).toBe(49);
    const [a, b] = [await invite(ada, spaceId, "viewer"), await invite(ada, spaceId, "viewer")];
    const [p, q] = [await person("Pat"), await person("Quin")];
    const [ra, rb] = await Promise.all([accept(p, a), accept(q, b)]);
    expect([ra.status, rb.status].sort()).toEqual([200, 303]);
    expect(await count("space_members WHERE space_id = ?", spaceId)).toBe(50);
    const loser = ra.status === 200 ? ra : rb;
    expect(await loser.text()).toContain("50 members");
    // The unspent link is still live, and the page for it says the space is full; once someone leaves it works.
    const waiting = ra.status === 200 ? a : b;
    const waitingPerson = ra.status === 200 ? p : q;
    expect(await (await open(waitingPerson, waiting)).text()).toContain("50 members");
    expect(await count("invites WHERE used_at IS NULL")).toBe(1);
    const gone = (await env.DB.prepare("SELECT account_id FROM space_members WHERE space_id = ? AND account_id NOT IN (SELECT id FROM accounts) LIMIT 1").bind(spaceId).first<{ account_id: string }>())!.account_id;
    await env.DB.prepare("DELETE FROM space_members WHERE space_id = ? AND account_id = ?").bind(spaceId, gone).run();
    expect(joined(await accept(waitingPerson, waiting), spaceId)).toBe(true);
  });

  it("lets a person belong to at most 20 spaces: two links to two spaces accepted at once take one place, and a member of 20 is refused in words", async () => {
    const eli = await person("Eli");
    const [a1, a2] = [await person("Ann"), await person("Abe")];
    const at = new Date().toISOString();
    await env.DB.batch(Array.from({ length: 18 }, () => env.DB.prepare("INSERT INTO space_members (space_id, account_id, role, added_at) VALUES (?, ?, 'viewer', ?)").bind(newId(), eli.accountId, at)));
    const [s1, s2] = [await makeSpaceRow(a1), await makeSpaceRow(a2)];
    const [l1, l2] = [await invite(a1, s1, "viewer"), await invite(a2, s2, "viewer")];
    // 18 + 2 = 20: both fit. Make it 19 first.
    await env.DB.prepare("INSERT INTO space_members (space_id, account_id, role, added_at) VALUES (?, ?, 'viewer', ?)").bind(newId(), eli.accountId, at).run();
    const [r1, r2] = await Promise.all([accept(eli, l1), accept(eli, l2)]);
    expect([r1.status, r2.status].sort()).toEqual([200, 303]);
    expect(await count("space_members WHERE account_id = ?", eli.accountId)).toBe(20);
    const refused = r1.status === 200 ? r1 : r2;
    expect(await refused.text()).toContain("20 spaces");
    const s3 = await makeSpaceRow(a1);
    const l3 = await invite(a1, s3, "viewer");
    expect(await (await accept(eli, l3)).text()).toContain("20 spaces");
    expect(await roleIn(s3, eli)).toBeNull();
    // A link that raises a role in a space the person is in needs no new place.
    const s4 = (await env.DB.prepare("SELECT space_id FROM space_members WHERE account_id = ? AND space_id IN (?, ?)").bind(eli.accountId, s1, s2).first<{ space_id: string }>())!.space_id;
    const admin = s4 === s1 ? a1 : a2;
    const up = await invite(admin, s4, "contributor");
    expect(joined(await accept(eli, up), s4)).toBe(true);
    expect(await roleIn(s4, eli)).toBe("contributor");
  });
});

// ===== 5. members, leaving and removing =======================================================================================================================
describe("members leave and are removed; the last Admin stays", () => {
  const handleOf = async (admin: Person, spaceId: string, name: string) => (await accessOf(admin, spaceId)).body.members.find((m: any) => m.name === name).handle as string;

  it("removes a member by handle: the Admin does, a Contributor does not, and the person's own handle is a leaving", async () => {
    const { ada, cy, vi, spaceId } = await setup();
    const bo = await person("Bo");
    await member(spaceId, bo, "admin");
    const viHandle = await handleOf(ada, spaceId, "Vi");
    expect((await post("/_api/spaces/remove-member", cy, { space: spaceId, person: viHandle })).status).toBe(403);
    for (const bad of ["x", 7, null, "A".repeat(32), "0".repeat(31)]) expect((await post("/_api/spaces/remove-member", ada, { space: spaceId, person: bad })).status).toBe(404);
    expect(await roleIn(spaceId, vi)).toBe("viewer");
    expect((await post("/_api/spaces/remove-member", ada, { space: spaceId, person: viHandle })).body).toEqual({ removed: true });
    expect(await roleIn(spaceId, vi)).toBeNull();
    expect(await listed(vi)).toEqual([]);
    expect((await post("/_api/spaces/remove-member", ada, { space: spaceId, person: viHandle })).status).toBe(404);
    // An Admin may remove another Admin while one remains, and may "remove" themself.
    expect((await post("/_api/spaces/remove-member", ada, { space: spaceId, person: await handleOf(ada, spaceId, "Bo") })).status).toBe(200);
    expect(await roleIn(spaceId, bo)).toBeNull();
    expect(await roleIn(spaceId, ada)).toBe("admin");
  });

  it("lets any member leave, and never the last Admin, in words, by either route", async () => {
    const { ada, cy, vi, sam, spaceId } = await setup();
    expect((await post("/_api/spaces/leave", vi, { space: spaceId })).body).toEqual({ left: true });
    expect((await post("/_api/spaces/leave", cy, { space: spaceId })).body).toEqual({ left: true });
    expect((await post("/_api/spaces/leave", vi, { space: spaceId })).status).toBe(404);
    expect(await roleIn(spaceId, vi)).toBeNull();
    expect((await post("/_api/spaces/leave", sam, { space: spaceId })).status).toBe(404);
    const refused = await post("/_api/spaces/leave", ada, { space: spaceId });
    expect(refused.status).toBe(409);
    expect(refused.body.error.message).toBe("this is the last Admin of the space, and a space needs one. Invite someone as an Admin first.");
    const own = await post("/_api/spaces/remove-member", ada, { space: spaceId, person: await handleOf(ada, spaceId, "Ada") });
    expect(own.status).toBe(409);
    expect(own.body.error.message).toContain("last Admin");
    expect(await roleIn(spaceId, ada)).toBe("admin");
  });

  it("holds the last-Admin rule when two Admins leave or remove each other at once", async () => {
    const { ada, spaceId } = await setup();
    const bo = await person("Bo");
    await member(spaceId, bo, "admin");
    const [r1, r2] = await Promise.all([post("/_api/spaces/leave", ada, { space: spaceId }), post("/_api/spaces/leave", bo, { space: spaceId })]);
    expect([r1.status, r2.status].sort()).toEqual([200, 409]);
    expect(await count("space_members WHERE space_id = ? AND role = 'admin'", spaceId)).toBe(1);
    // Two Admins removing each other at once.
    const [x, y] = (await roleIn(spaceId, ada)) === "admin" ? [ada, bo] : [bo, ada];
    await member(spaceId, y, "admin");
    const hx = await handleOf(x, spaceId, x.name);
    const hy = await handleOf(x, spaceId, y.name);
    const [m1, m2] = await Promise.all([post("/_api/spaces/remove-member", x, { space: spaceId, person: hy }), post("/_api/spaces/remove-member", y, { space: spaceId, person: hx })]);
    // The second request comes from someone no longer in the space: the stranger's answer.
    expect([m1.status, m2.status].sort()).toEqual([200, 404]);
    expect(await count("space_members WHERE space_id = ? AND role = 'admin'", spaceId)).toBe(1);
  });

  it("ends, with the row, the person's live space invites, their page invites of the space's pages, their pins and their grants there; others' stay", async () => {
    const { ada, cy, vi, spaceId } = await setup();
    const bo = await person("Bo");
    await member(spaceId, bo, "admin");
    const pageId = await page(ada, spaceId);
    const personal = await page(bo);
    // Bo's invites: a space link, and a page invite on a space page (an Admin may share it, `mayShare`); Ada's link must stay. Cy and Bo pin the page; Vi holds a grant on it.
    const boLink = await invite(bo, spaceId, "viewer");
    const adaLink = await invite(ada, spaceId, "viewer");
    const pageInvite = await post("/_api/pages/access/invite", bo, { artifactId: pageId, role: "view" });
    expect(pageInvite.status, pageInvite.text).toBe(200);
    const pageSecret = /\/invite\/([0-9a-f]{64})$/.exec(pageInvite.body.link)![1]!;
    const personalInvite = await post("/_api/pages/access/invite", bo, { artifactId: personal, role: "view" });
    expect(personalInvite.status).toBe(200);
    for (const who of [cy, bo]) expect((await post("/_api/pages/pin", who, { artifactId: pageId, pinned: true, space: spaceId })).status, who.name).toBe(200);
    await env.DB.prepare("INSERT INTO page_grants (artifact_id, grantee_kind, grantee_id, role, granted_by, created_at) VALUES (?, 'account', ?, 'view', ?, ?)").bind(pageId, bo.accountId, ada.accountId, new Date().toISOString()).run();
    await env.DB.prepare("INSERT INTO page_grants (artifact_id, grantee_kind, grantee_id, role, granted_by, created_at) VALUES (?, 'account', ?, 'view', ?, ?)").bind(pageId, vi.accountId, ada.accountId, new Date().toISOString()).run();
    // Before: the page invite works for a guest (it would be accepted).
    const guest = await person("Gus");
    expect(await (await open(guest, pageSecret)).text()).toContain("invited you to view the page");

    expect((await post("/_api/spaces/remove-member", ada, { space: spaceId, person: (await accessOf(ada, spaceId)).body.members.find((m: any) => m.name === "Bo").handle })).status).toBe(200);

    const revoked = Object.fromEntries((await inviteRows()).map((r) => [r.fingerprint, r.revoked_at !== null]));
    expect(revoked[await sha256Hex(boLink)]).toBe(true);
    expect(revoked[await sha256Hex(adaLink)]).toBe(false);
    expect(revoked[await sha256Hex(pageSecret)]).toBe(true);
    // Bo's invite on his own personal page is his own and stays.
    expect((await inviteRows()).filter((r) => r.kind === "page" && r.target_id === personal).map((r) => r.revoked_at)).toEqual([null]);
    expect(await (await open(guest, pageSecret)).text()).toContain(UNUSABLE);
    expect(await (await open(guest, boLink)).text()).toContain(UNUSABLE);
    expect(joined(await accept(guest, adaLink), spaceId)).toBe(true);
    // Pins and grants.
    expect((await env.DB.prepare("SELECT owner FROM page_pins WHERE artifact_id = ?").bind(pageId).all<{ owner: string }>()).results.map((r) => r.owner)).toEqual([cy.accountId]);
    expect((await env.DB.prepare("SELECT grantee_id FROM page_grants WHERE artifact_id = ?").bind(pageId).all<{ grantee_id: string }>()).results.map((r) => r.grantee_id)).toEqual([vi.accountId]);
    // Bo's own page is still his.
    expect((await get(`/_api/pages/${personal}`, bo)).status).toBe(200);
    // An Admin leaving by themself does the same.
    await member(spaceId, bo, "admin");
    const again = await invite(bo, spaceId, "viewer");
    expect((await post("/_api/spaces/leave", bo, { space: spaceId })).status).toBe(200);
    expect(await (await open(await person("Hal"), again)).text()).toContain(UNUSABLE);
  });

  it("makes a removed member read nothing of the space at the next request, by the app, /v1 and MCP, and their key cannot publish into it", async () => {
    const { ada, cy, spaceId } = await setup();
    const pageId = await page(ada, spaceId);
    const publicId = await page(ada, spaceId, true);
    const asCy = async () => ({
      appPage: (await get(`/_api/pages/${pageId}`, cy)).status,
      appList: (await get(`/_api/pages?space=${spaceId}`, cy)).status,
      appSpaces: (await listed(cy)).length,
      v1: (await call(`/v1/artifacts/${pageId}`, { headers: headers(cy.key) })).status,
      v1List: (await (await call(`/v1/artifacts?space=${spaceId}`, { headers: headers(cy.key) })).text()).includes(pageId),
      publish: (await httpPublish({ title: "Mine", html: HTML("x"), space: spaceId } as never, cy.key)).status,
      mcp: await mcpGet(cy.key, pageId),
    });
    expect(await asCy()).toEqual({ appPage: 200, appList: 200, appSpaces: 1, v1: 200, v1List: true, publish: 201, mcp: true });
    expect((await post("/_api/spaces/remove-member", ada, { space: spaceId, person: (await accessOf(ada, spaceId)).body.members.find((m: any) => m.name === "Cy").handle })).status).toBe(200);
    expect(await asCy()).toEqual({ appPage: 404, appList: 404, appSpaces: 0, v1: 404, v1List: false, publish: 404, mcp: false });
    // The space's public page is public to everyone, member or not: that is what public means.
    expect((await viewArtifact({ linkId: await linkOf(publicId) }, { store: store() })).ok).toBe(true);
  });
});

async function mcpGet(key: string, artifactId: string): Promise<boolean> {
  const request = new Request("https://spectral-api.example.workers.dev/mcp", {
    method: "POST",
    headers: headers(key, { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }),
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_artifact", arguments: { artifactId } } }),
  });
  const text = await (await worker.fetch(request as never, env)).text();
  const result = JSON.parse(text.startsWith("{") ? text : /^data: ([^\r\n]*)/m.exec(text)![1]!).result;
  return result.isError === false;
}

// ===== 6. the public-pages setting ============================================================================================================================
describe("a space that forbids public pages", () => {
  const served = async (id: string) => [(await viewArtifact({ linkId: await linkOf(id) }, { store: store() })).ok, (await viewPage({ linkId: await linkOf(id) }, { store: store() })).ok];
  const write = async (id: string) =>
    (await writeState({ linkId: await linkOf(id), body: new TextEncoder().encode(JSON.stringify({ key: "k", value: 1, baseSeq: 1 })) }, { store: store(), now: new Date() })).ok;

  it("makes the space's public pages private in one action, says how many, clears visitor edits, and the viewer then refuses them", async () => {
    const { ada, cy, vi, spaceId } = await setup();
    const other = await makeSpaceRow(ada);
    const [p1, p2, p3, r1] = [await page(ada, spaceId, true), await page(cy, spaceId, true), await page(ada, spaceId, true), await page(ada, spaceId)];
    const [elsewhere, mine] = [await page(ada, other, true), await page(ada, undefined, true)];
    await env.DB.prepare("UPDATE artifacts SET visitor_edits = 'on' WHERE id IN (?, ?, ?)").bind(p2, elsewhere, mine).run();
    expect((await call(`/v1/artifacts/${p2}/state`, { method: "POST", headers: headers(cy.key, { "Content-Type": "application/json" }), body: JSON.stringify({ key: "k", value: 0, baseSeq: 0 }) })).status).toBe(200);
    expect(await served(p1)).toEqual([true, true]);
    expect(await write(p2)).toBe(true);
    // Everyone in the space sees the setting; the Viewer too.
    for (const who of [ada, cy, vi]) expect((await listed(who)).filter((s) => s.id === spaceId).map((s) => s.publicPages)).toEqual([true]);

    const off = await post("/_api/spaces/public-pages", ada, { space: spaceId, publicPages: false });
    expect(off.status, off.text).toBe(200);
    expect(off.body).toEqual({ publicPages: false, madePrivate: 3 });
    for (const id of [p1, p2, p3, r1]) expect(await visibilityOf(id)).toBe("restricted");
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM artifacts WHERE owner = ? AND visitor_edits IS NOT NULL").bind(spaceId).first<{ n: number }>())!.n).toBe(0);
    for (const id of [p1, p2, p3]) expect(await served(id), id).toEqual([false, false]);
    expect(await write(p2)).toBe(false);
    for (const who of [ada, cy, vi]) expect((await listed(who)).filter((s) => s.id === spaceId).map((s) => s.publicPages)).toEqual([false]);
    expect((await listed(ada)).find((s) => s.id === other)!.publicPages).toBe(true);
    // Pages outside the space are as they were.
    expect(await visibilityOf(elsewhere)).toBeNull();
    expect(await visibilityOf(mine)).toBeNull();
    expect((await env.DB.prepare("SELECT visitor_edits FROM artifacts WHERE id = ?").bind(elsewhere).first<{ visitor_edits: string | null }>())!.visitor_edits).toBe("on");
    expect(await served(mine)).toEqual([true, true]);
    // The same again changes no page and says 0.
    expect((await post("/_api/spaces/public-pages", ada, { space: spaceId, publicPages: false })).body).toEqual({ publicPages: false, madePrivate: 0 });
  });

  it("stays off: no route makes a page of the space public, for any role, single or bulk, and a move in arrives private", async () => {
    const { ada, cy, spaceId } = await setup(0);
    const id = await page(ada, spaceId);
    for (const who of [ada, cy]) {
      const r = await post("/_api/pages/visibility", who, { artifactId: id, visibility: "public", space: spaceId });
      expect(r.status, who.name).toBe(409);
      const bulk = await post("/_api/pages/bulk", who, { action: "public", items: [{ artifactId: id }], space: spaceId });
      expect(JSON.stringify(bulk.body)).not.toContain('"ok":true,"artifactId"');
      expect(await visibilityOf(id)).toBe("restricted");
    }
    const mine = await page(cy, undefined, true);
    const moved = await post("/_api/pages/move-space", cy, { artifactIds: [mine], target: spaceId });
    expect(moved.status).toBe(200);
    expect(await visibilityOf(mine)).toBe("restricted");
    expect(await store().setVisibility({ artifactId: id, owner: spaceId, house: false, visibility: null })).toBe(false);
    // Allowing again changes no page, and then a Contributor may make a page public.
    const on = await post("/_api/spaces/public-pages", ada, { space: spaceId, publicPages: true });
    expect(on.body).toEqual({ publicPages: true, madePrivate: 0 });
    expect(await visibilityOf(id)).toBe("restricted");
    expect((await post("/_api/pages/visibility", cy, { artifactId: id, visibility: "public", space: spaceId })).status).toBe(200);
  });

  it("lets no page slip through a make-public that comes at the same moment", async () => {
    const { ada, cy, spaceId } = await setup();
    const pages = [await page(ada, spaceId), await page(ada, spaceId), await page(ada, spaceId)];
    await Promise.all([post("/_api/spaces/public-pages", ada, { space: spaceId, publicPages: false }), ...pages.map((id) => post("/_api/pages/visibility", cy, { artifactId: id, visibility: "public", space: spaceId }))]);
    expect(await count("artifacts WHERE owner = ? AND visibility IS NULL", spaceId)).toBe(0);
    expect((await env.DB.prepare("SELECT public_pages FROM spaces WHERE id = ?").bind(spaceId).first<{ public_pages: number }>())!.public_pages).toBe(0);
  });

  it("is changed by an Admin only, with a true or false", async () => {
    const { ada, spaceId } = await setup();
    for (const bad of ["false", 0, null, undefined, "no"]) expect((await post("/_api/spaces/public-pages", ada, { space: spaceId, publicPages: bad })).status, String(bad)).toBe(400);
    expect((await env.DB.prepare("SELECT public_pages FROM spaces WHERE id = ?").bind(spaceId).first<{ public_pages: number }>())!.public_pages).toBe(1);
  });
});

// ===== 7. the account join ====================================================================================================================================
describe("the account join gives no role the two accounts did not hold", () => {
  async function absorbedAccount(survivor: Person) {
    const ctx = { principal: null, store: store(), now: new Date() };
    const signed = await signIn({ provider: "google", subject: `g-${next++}`, name: "empty" }, ctx);
    if (!signed.ok) throw new Error("sign-in");
    const id = (await readSession({ token: signed.value.token }, ctx).then((r) => (r.ok ? r.value.accountId : "")))!;
    const absorb = { survivor: survivor.accountId, absorbed: id };
    const join = async () =>
      store().addIdentity({
        accountId: survivor.accountId,
        provider: "google",
        subject: (await env.DB.prepare("SELECT subject FROM identities WHERE account_id = ?").bind(id).first<{ subject: string }>())!.subject,
        name: "empty",
        emailHash: null,
        emailHosted: false,
        houseIdentity: null,
        absorb,
        session: null,
        at: new Date().toISOString(),
        sessionFingerprint: await sha256Hex(survivor.token),
      });
    return { id, join };
  }

  it("keeps the links the absorbed Admin made, now the survivor's, and the survivor cannot use them on themself; the higher role of two memberships stays", async () => {
    const owner = await person("Olga");
    const survivor = await person("Eli");
    const guest = await person("Gus");
    const spaceId = await makeSpaceRow(owner);
    const lower = await makeSpaceRow(owner);
    const { id, join } = await absorbedAccount(survivor);
    // The absorbed account is an Admin of the space with a live link, and Contributor in `lower`; the survivor is a Viewer in both. A link for the survivor's own account makes nothing of them.
    await env.DB.prepare("INSERT INTO space_members (space_id, account_id, role, added_at) VALUES (?, ?, 'admin', ?)").bind(spaceId, id, new Date().toISOString()).run();
    await env.DB.prepare("INSERT INTO space_members (space_id, account_id, role, added_at) VALUES (?, ?, 'contributor', ?)").bind(lower, id, new Date().toISOString()).run();
    await member(spaceId, survivor, "viewer");
    await member(lower, survivor, "viewer");
    await env.DB.prepare("INSERT INTO invites (id, fingerprint, kind, target_id, role, created_by, created_at, expires_at) VALUES (?, ?, 'space', ?, 'viewer', ?, ?, ?)").bind(newId(), await sha256Hex("c1".repeat(32)), spaceId, id, new Date().toISOString(), new Date(Date.now() + 86_400_000).toISOString()).run();
    // Before the join the survivor, a Viewer, is offered nothing of that sort ("already": the link gives no more).
    expect(await (await open(survivor, "c1".repeat(32))).text()).toContain("You already belong");
    expect(await join()).toBe("absorbed");
    expect(await roleIn(spaceId, survivor)).toBe("admin");
    expect(await roleIn(lower, survivor)).toBe("contributor");
    expect(await count("space_members WHERE account_id = ?", id)).toBe(0);
    // The link follows the survivor (an Admin now), so it still works for a guest; the survivor's own link is "your own".
    expect((await inviteRows())[0]).toMatchObject({ created_by: survivor.accountId });
    expect(await (await open(survivor, "c1".repeat(32))).text()).toContain("your own invite link");
    expect(await (await open(guest, "c1".repeat(32))).text()).toContain("the space Team");
    expect(joined(await accept(guest, "c1".repeat(32)), spaceId)).toBe(true);
    expect(await roleIn(spaceId, guest)).toBe("viewer");
  });

  it("ends a link whose absorbed maker leaves the survivor no longer an Admin of that space", async () => {
    const owner = await person("Olga");
    const survivor = await person("Eli");
    const guest = await person("Gus");
    const spaceId = await makeSpaceRow(owner);
    const { id, join } = await absorbedAccount(survivor);
    await env.DB.prepare("INSERT INTO space_members (space_id, account_id, role, added_at) VALUES (?, ?, 'contributor', ?)").bind(spaceId, id, new Date().toISOString()).run();
    // A link made while the maker was an Admin (the row was lowered since): it was already dead; the join does not revive it.
    await env.DB.prepare("INSERT INTO invites (id, fingerprint, kind, target_id, role, created_by, created_at, expires_at) VALUES (?, ?, 'space', ?, 'admin', ?, ?, ?)").bind(newId(), await sha256Hex("c2".repeat(32)), spaceId, id, new Date().toISOString(), new Date(Date.now() + 86_400_000).toISOString()).run();
    await member(spaceId, survivor, "viewer");
    expect(await join()).toBe("absorbed");
    expect(await roleIn(spaceId, survivor)).toBe("contributor");
    expect(await (await open(guest, "c2".repeat(32))).text()).toContain(UNUSABLE);
    expect(await roleIn(spaceId, guest)).toBeNull();
  });
});

// ===== 8. what nothing may reveal ==============================================================================================================================
describe("answers", () => {
  it("never carry an account id, a sign-in name or an address of a person", async () => {
    const text = answers.join("\n");
    expect(answers.length).toBeGreaterThan(50);
    for (const who of everyone) {
      expect(text).not.toContain(who.accountId);
      expect(text).not.toContain(`login-of-${who.name.toLowerCase().replace(/[^a-z0-9]/g, "")}`);
      expect(text).not.toContain(who.token);
      expect(text).not.toContain(who.key);
    }
  });
});
