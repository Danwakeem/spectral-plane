// Inviting a person to a private page by link (T-0168, R-0024 I2, R-0020 §10). One group per line of the task's threat model. People are made with the
// core's own sign-in and have a key each (for the agent's side); the invite is made with the app's JSON write, and opened and answered at the
// addresses a browser uses. The secret of a link is read only from the one answer that carries it.
import { readSession, setDisplayName, sha256Hex, signIn } from "@spectral/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { artifactStore } from "../src/store";
import { call, env, headers, httpPublish, META, migrate } from "./helpers";

const APP = "https://app.speck.page";
const FOUNDER = "founder-test-key";
const store = () => artifactStore(env);

beforeAll(migrate);
beforeEach(async () => {
  await env.DB.batch(
    ["invites", "page_grants", "comment_changes", "comments", "comment_threads", "state_changes", "state_slots", "page_pins", "images", "takedowns", "links", "versions", "artifacts", "sessions", "account_keys", "identities", "accounts"].map((t) =>
      env.DB.prepare(`DELETE FROM ${t}`),
    ),
  );
});
afterEach(() => vi.restoreAllMocks());

interface Person { accountId: string; key: string; token: string; csrf: string; name: string }
let next = 8100;
/** A person with an account, a key and a session; `named: false` leaves them with no display name. */
async function person(name: string, named = true): Promise<Person> {
  const subject = String(next++);
  const made = await (await call("/v1/accounts", { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" })).json<{ accountId: string; key: string }>();
  await env.DB.prepare("UPDATE accounts SET github_id = ?, github_login = ? WHERE id = ?").bind(Number(subject), name, made.accountId).run();
  const ctx = { principal: null, store: store(), now: new Date() };
  const signed = await signIn({ provider: "github", subject, name }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  const read = await readSession({ token: signed.value.token }, ctx);
  if (!read.ok) throw new Error("session");
  if (named) {
    const done = await setDisplayName({ token: signed.value.token, csrf: read.value.csrf, name }, { store: store(), now: new Date(), viewBase: new URL(env.VIEW_BASE), houseGithubId: undefined });
    if (!done.ok) throw new Error("name");
  }
  return { accountId: made.accountId, key: made.key, token: signed.value.token, csrf: read.value.csrf, name };
}

const HTML = (text: string) => `<!doctype html>${META}<h1 id="head">A page</h1><p id="body">${text}</p>`;
async function publish(owner: Person, title = "Plan") {
  const response = await httpPublish({ title, html: HTML(title) }, owner.key);
  expect(response.status).toBe(201);
  return (await response.json<{ artifactId: string }>()).artifactId;
}

const app = (path: string, init: RequestInit & { token?: string | null } = {}) => {
  const { token, ...rest } = init;
  const request = new Request(APP + path, { redirect: "manual", ...rest });
  if (token) request.headers.set("Cookie", `__Host-session=${token}`);
  return worker.fetch(request as never, env);
};
interface FormOpts { token: string | null; csrf?: string | null; origin?: string | null; fields?: Record<string, string>; auth?: string }
const form = (path: string, p: FormOpts) =>
  app(path, {
    method: "POST",
    token: p.token,
    headers: { "Content-Type": "application/x-www-form-urlencoded", ...(p.origin === null ? {} : { Origin: p.origin ?? APP }), ...(p.auth === undefined ? {} : { Authorization: `Bearer ${p.auth}` }) },
    body: new URLSearchParams({ ...(p.csrf === null ? {} : { csrf: p.csrf ?? "" }), ...p.fields }).toString(),
  });
const json = (path: string, p: { token: string | null; csrf?: string | null; origin?: string | null; body?: Record<string, unknown>; auth?: string }) =>
  app(path, {
    method: "POST",
    token: p.token,
    headers: { "Content-Type": "application/json", ...(p.origin === null ? {} : { Origin: p.origin ?? APP }), ...(p.auth === undefined ? {} : { Authorization: `Bearer ${p.auth}` }) },
    body: JSON.stringify({ ...(p.csrf === null ? {} : { csrf: p.csrf }), ...p.body }),
  });

/** The app's write that makes an invite (T-0181): the person's session and form token; the answer holds the link once. */
const making = (artifactId: string, p: { token: string | null; csrf?: string | null; origin?: string | null; role?: string; auth?: string }) =>
  json("/_api/pages/access/invite", { token: p.token, csrf: p.csrf, origin: p.origin, auth: p.auth, body: { artifactId, ...(p.role === undefined ? {} : { role: p.role }) } });
/** Makes an invite as the app does, and returns the secret in the link of the answer. */
async function invite(owner: Person, artifactId: string, role: "view" | "edit" = "view"): Promise<string> {
  const response = await making(artifactId, { token: owner.token, csrf: owner.csrf, role });
  expect(response.status).toBe(200);
  const secret = /^https:\/\/app\.speck\.page\/invite\/([0-9a-f]{64})$/.exec((await response.json<{ link: string }>()).link)?.[1];
  if (secret === undefined) throw new Error("no link in the answer");
  return secret;
}
const open = (who: Person | null, secret: string) => app(`/invite/${secret}`, { token: who?.token ?? null });
const accept = (who: Person | null, secret: string, over: Partial<FormOpts> & { decision?: string } = {}) =>
  form(`/invite/${secret}`, { token: who?.token ?? null, csrf: who?.csrf, ...over, fields: { decision: over.decision ?? "accept", ...over.fields } });
const rows = async () => (await env.DB.prepare("SELECT * FROM invites ORDER BY created_at, id").all<Record<string, unknown>>()).results;
const grants = async (id?: string) =>
  (await env.DB.prepare(`SELECT artifact_id, grantee_id, role, granted_by FROM page_grants ${id === undefined ? "" : "WHERE artifact_id = ?"} ORDER BY grantee_id`).bind(...(id === undefined ? [] : [id])).all<{ artifact_id: string; grantee_id: string; role: string; granted_by: string }>()).results;
const API = (who: Person, path: string) => app(`/_api/pages/${path}`, { token: who.token });
const UNUSABLE = "This invite link can&#39;t be used. Ask the person who sent it for a new one.";
const textOf = async (r: Response) => ({ status: r.status, text: await r.text() });
const RANDOM = "c0".repeat(32);

describe("making an invite (threat 1, 3, 4, 5)", () => {
  it("answers the link once, no-store, with no redirect and no cookie; the database holds the SHA-256 only (acceptance 1, 3; threat 3, 5)", async () => {
    const owner = await person("Dana");
    const id = await publish(owner);
    const response = await making(id, { token: owner.token, csrf: owner.csrf, role: "view" });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.getSetCookie()).toEqual([]);
    const answer = await response.json<{ link: string; role: string; expiresAt: string }>();
    const secret = /^https:\/\/app\.speck\.page\/invite\/([0-9a-f]{64})$/.exec(answer.link)?.[1]!;
    expect(secret).toBeDefined();
    expect(answer.role).toBe("view");
    expect(Object.keys(answer).sort()).toEqual(["expiresAt", "link", "role"]);
    expect([...response.headers.values()].join("\n")).not.toContain(secret);
    const [row] = await rows();
    expect(row).toMatchObject({ kind: "page", target_id: id, role: "view", created_by: owner.accountId, used_at: null, used_by: null, revoked_at: null, fingerprint: await sha256Hex(secret) });
    expect(JSON.stringify(row)).not.toContain(secret);
    expect(Date.parse(row!.expires_at as string) - Date.parse(row!.created_at as string)).toBe(7 * 86_400_000);
    // The secret comes back from no other route: the access list names the invite by its id only.
    const listed = await (await API(owner, `${id}/access`)).text();
    expect(listed).not.toContain(secret);
    expect(listed).toContain(row!.id as string);
  });

  it("only view or edit: any other role, or none, makes nothing; an edit link is stored as edit", async () => {
    const owner = await person("Dana");
    const id = await publish(owner);
    for (const role of ["manage", "owner", "", "VIEW", "view edit"]) {
      const r = await making(id, { token: owner.token, csrf: owner.csrf, role });
      expect(r.status, role).toBe(400);
    }
    expect((await making(id, { token: owner.token, csrf: owner.csrf })).status).toBe(400);
    expect(await rows()).toEqual([]);
    await invite(owner, id, "edit");
    expect((await rows())[0]).toMatchObject({ role: "edit" });
  });

  it("is a same-origin write with the form token: no session, a wrong or missing token, a foreign or missing Origin and a key are each refused, and nothing is made (acceptance 3)", async () => {
    const owner = await person("Dana");
    const id = await publish(owner);
    const role = "view";
    const refused = [
      await making(id, { token: null, csrf: owner.csrf, role }),
      await making(id, { token: owner.token, csrf: "wrong", role }),
      await making(id, { token: owner.token, csrf: null, role }),
      await making(id, { token: owner.token, csrf: owner.csrf, origin: "https://evil.example", role }),
      await making(id, { token: owner.token, csrf: owner.csrf, origin: "https://speck.page", role }),
      await making(id, { token: owner.token, csrf: owner.csrf, origin: null, role }),
      await making(id, { token: owner.token, csrf: owner.csrf, auth: owner.key, role }),
      await making(id, { token: null, auth: owner.key, csrf: owner.csrf, role }),
      await making(id, { token: null, auth: owner.key, csrf: null, role }),
    ];
    expect(refused.map((r) => r.status)).toEqual([401, 403, 403, 403, 403, 403, 403, 403, 403]);
    expect(await rows()).toEqual([]);
    // A cross-site browser request (Sec-Fetch-Site) is refused whatever its Origin says.
    const crossSite = await app("/_api/pages/access/invite", {
      method: "POST",
      token: owner.token,
      headers: { "Content-Type": "application/json", Origin: APP, "Sec-Fetch-Site": "cross-site" },
      body: JSON.stringify({ csrf: owner.csrf, artifactId: id, role }),
    });
    expect(crossSite.status).toBe(403);
    // The old form post is gone: no page, no invite.
    const old = await form(`/pages/${id}/invite`, { token: owner.token, csrf: owner.csrf, fields: { role } });
    expect(old.status).toBe(404);
    expect(await rows()).toEqual([]);
    // No key, connection or /v1 route makes, lists or accepts one: no tool and no route of that kind exists.
    const tools = await worker.fetch(
      new Request("https://spectral-api.example.workers.dev/mcp", {
        method: "POST",
        headers: headers(owner.key, { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }),
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      }) as never,
      env,
    );
    expect((await tools.text()).toLowerCase()).not.toContain("invite");
    for (const path of [`/v1/artifacts/${id}/invites`, `/v1/artifacts/${id}/invite`, `/v1/invites`]) {
      const r = await call(path, { method: "POST", headers: headers(owner.key, { "Content-Type": "application/json" }), body: JSON.stringify({ role: "view" }) });
      expect(r.status, path).toBe(404);
    }
  });

  it("a grantee of either role, a stranger and an unknown page all get the same answer, and make nothing", async () => {
    const owner = await person("Dana");
    const viewer = await person("Vera");
    const editor = await person("Eli");
    const stranger = await person("Sam");
    const id = await publish(owner);
    const other = await publish(owner, "Other");
    await env.DB.batch(
      [[viewer, "view"], [editor, "edit"]].map(([who, role]) =>
        env.DB.prepare("INSERT INTO page_grants (artifact_id, grantee_kind, grantee_id, role, granted_by, created_at) VALUES (?, 'account', ?, ?, ?, ?)").bind(id, (who as Person).accountId, role, owner.accountId, "2026-12-17T00:00:00.000Z"),
      ),
    );
    const answers = [];
    for (const who of [viewer, editor, stranger]) answers.push(await textOf(await making(id, { token: who.token, csrf: who.csrf, role: "view" })));
    answers.push(await textOf(await making(crypto.randomUUID(), { token: owner.token, csrf: owner.csrf, role: "view" })));
    expect(answers.map((a) => a.status)).toEqual([404, 404, 404, 404]);
    expect(new Set(answers.map((a) => a.text)).size).toBe(1);
    expect(await rows()).toEqual([]);
    // The grantee cannot read the access list nor change it either: each is the unknown-page answer, equal to the stranger's.
    const owned = await invite(owner, other);
    const row = (await rows())[0]!;
    const listed = [await textOf(await API(viewer, `${other}/access`)), await textOf(await API(editor, `${other}/access`)), await textOf(await API(stranger, `${other}/access`)), await textOf(await API(editor, `${crypto.randomUUID()}/access`))];
    expect(listed.map((l) => l.status)).toEqual([404, 404, 404, 404]);
    expect(new Set(listed.map((l) => l.text)).size).toBe(1);
    for (const who of [viewer, editor, stranger]) {
      const revoke = await json("/_api/pages/access/revoke-invite", { token: who.token, csrf: who.csrf, body: { artifactId: other, inviteId: row.id } });
      const remove = await json("/_api/pages/access/remove", { token: who.token, csrf: who.csrf, body: { artifactId: id, person: "0".repeat(32) } });
      expect([revoke.status, remove.status]).toEqual([404, 404]);
    }
    expect((await rows())[0]!.revoked_at).toBeNull();
    expect(owned).toMatch(/^[0-9a-f]{64}$/);
  });

  it("an archived page cannot be shared", async () => {
    const owner = await person("Dana");
    const id = await publish(owner);
    expect((await call(`/v1/artifacts/${id}/take-down`, { method: "POST", headers: headers(owner.key, { "Content-Type": "application/json" }), body: "{}" })).status).toBe(201);
    expect((await making(id, { token: owner.token, csrf: owner.csrf, role: "view" })).status).toBe(409);
    expect(await rows()).toEqual([]);
  });
});

describe("the invite address, signed out and signed in (threats 1, 2, 5; acceptance 1, 2, 6)", () => {
  it("signed out, every address of the right shape is the one sentence: the same bytes for a live link and an unknown one, nothing named, the address kept for sign-in", async () => {
    const owner = await person("Dana");
    const id = await publish(owner, "Secret plan");
    const secret = await invite(owner, id);
    const live = await open(null, secret);
    const unknown = await open(null, RANDOM);
    const [a, b] = [await live.text(), await unknown.text()];
    expect(a).toBe(b);
    expect(a).toContain("Someone invited you to something on Speck. Sign in to see what it is.");
    expect(a).not.toMatch(/Secret plan|Dana|\b(view|edit)\b/i);
    expect(live.status).toBe(200);
    expect(live.headers.get("cache-control")).toBe("no-store");
    expect(live.headers.get("referrer-policy")).toBe("no-referrer");
    expect(live.headers.get("location")).toBeNull();
    const cookie = live.headers.getSetCookie();
    expect(cookie).toHaveLength(1);
    expect(atob(cookie[0]!.split(";")[0]!.split("=")[1]!.replaceAll("-", "+").replaceAll("_", "/"))).toBe(`invite=${secret}`);
    // Not the one shape: nothing here.
    for (const path of ["/invite/abc", `/invite/${secret}0`, `/invite/${secret.toUpperCase()}`, `/invite/${secret}/`, `/invite//evil.example`, "/invite/"]) expect((await app(path)).status, path).toBe(404);
    // Reading changes nothing.
    expect((await rows())[0]).toMatchObject({ used_at: null, revoked_at: null });
  });

  it("a cross-site click with no cookie gets the hop to the same address; our own document's request gets the page; the hop is never a redirect elsewhere", async () => {
    const hop = (site: string, path = `/invite/${RANDOM}`) => app(path, { headers: { "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document", "Sec-Fetch-Site": site } });
    const first = await hop("cross-site");
    const html = await first.text();
    expect(html).toContain(`<meta http-equiv="refresh" content="0;url=/invite/${RANDOM}">`);
    expect(first.headers.get("location")).toBeNull();
    expect(first.headers.getSetCookie()).toEqual([]);
    expect(first.headers.get("cache-control")).toBe("no-store");
    expect(await (await hop("same-origin")).text()).toContain("Sign in to see what it is.");
    expect(await (await hop("none")).text()).toContain("Sign in to see what it is.");
    // Only the one shape hops.
    expect(await (await hop("cross-site", "/invite/x")).text()).not.toContain("refresh");
  });

  it("signed in: the offer names the person, the role and the page (as text), with Accept and No thanks, on a no-store page that sends no path as a referrer", async () => {
    const owner = await person("Dana");
    const guest = await person("Gus");
    const id = await publish(owner, "<b>Plan</b>");
    const secret = await invite(owner, id, "edit");
    const response = await open(guest, secret);
    const html = await response.text();
    expect(html).toContain("Dana invited you to view and change the page &lt;b&gt;Plan&lt;/b&gt;");
    expect(html).toContain('value="accept"');
    expect(html).toContain("No thanks");
    expect(html).toContain(`name="csrf" value="${guest.csrf}"`);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(html).toContain('<meta name="referrer" content="strict-origin">');
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(await grants()).toEqual([]);
    expect((await rows())[0]).toMatchObject({ used_at: null });
  });

  it("a sign-in name the rules refuse still gets the name step; with no display name and one the rules accept, no name step: the offer says the name, Accept saves it (T-0179)", async () => {
    const owner = await person("Dana");
    const guest = await person("Gus-Gee", false);
    const id = await publish(owner);
    const secret = await invite(owner, id);
    const offer = await (await open(guest, secret)).text();
    expect(offer).toContain('value="accept"');
    expect(offer).not.toContain('name="name"');
    expect(offer).toContain("People with access to this page will see you as <strong>Gus-Gee</strong>");
    expect(await grants(id)).toEqual([]);
    const done = await accept(guest, secret);
    expect(done.status).toBe(303);
    expect(done.headers.get("location")).toBe(`/pages/${id}`);
    expect((await grants(id)).map((g) => g.grantee_id)).toEqual([guest.accountId]);
    expect((await (await API(owner, `${id}/access`)).json<any>()).people).toEqual([{ handle: expect.any(String), name: "Gus-Gee", role: "view", since: expect.any(String) }]);
  });

  it("the sign-in name is written in the accept's own batch and only where no name is set: one chosen in the meantime is never overwritten (T-0181, acceptance 6)", async () => {
    const owner = await person("Dana");
    const late = await person("Gus-Late", false);
    const early = await person("Gus-Early", false);
    const id = await publish(owner);
    const nameOf = async (p: Person) => (await env.DB.prepare("SELECT display_name FROM accounts WHERE id = ?").bind(p.accountId).first<{ display_name: string | null }>())?.display_name ?? null;
    const at = new Date().toISOString();
    // The capability read "no name" and offers to take the sign-in name; the person sets a name before the batch runs (another tab). The accept still happens, the name stays theirs.
    await env.DB.prepare("UPDATE accounts SET display_name = 'Chosen Late' WHERE id = ?").bind(late.accountId).run();
    const first = await sha256Hex(await invite(owner, id));
    expect(await store().acceptInvite({ fingerprint: first, account: late.accountId, at, maxGrants: 50, takeName: "Gus-Late" })).toBe(id);
    expect(await nameOf(late)).toBe("Chosen Late");
    expect((await grants(id)).map((g) => g.grantee_id)).toEqual([late.accountId]);
    // With no name set, the same call takes the sign-in name, with the accept.
    const second = await sha256Hex(await invite(owner, id));
    expect(await store().acceptInvite({ fingerprint: second, account: early.accountId, at, maxGrants: 50, takeName: "Gus-Early" })).toBe(id);
    expect(await nameOf(early)).toBe("Gus-Early");
    // A refused accept (the invite is spent) writes no name.
    const third = await person("Gus-Third", false);
    expect(await store().acceptInvite({ fingerprint: first, account: third.accountId, at, maxGrants: 50, takeName: "Gus-Third" })).toBeNull();
    expect(await nameOf(third)).toBeNull();
  });

  it("a chosen display name is left alone, and an invite that cannot be accepted saves no name (T-0179)", async () => {
    const owner = await person("Dana");
    const named = await person("Gus");
    const nameOf = async (p: Person) => (await env.DB.prepare("SELECT display_name FROM accounts WHERE id = ?").bind(p.accountId).first<{ display_name: string | null }>())?.display_name ?? null;
    // Named by choice: the page says nothing of taking a name, and Accept changes nothing about it.
    await setDisplayName({ token: named.token, csrf: named.csrf, name: "Chosen" }, { store: store(), now: new Date(), viewBase: new URL(env.VIEW_BASE), houseGithubId: undefined });
    const id = await publish(owner);
    const secret = await invite(owner, id);
    expect(await (await open(named, secret)).text()).not.toContain("will see you as");
    expect((await accept(named, secret)).status).toBe(303);
    expect(await nameOf(named)).toBe("Chosen");
    // Nothing accepted, nothing saved: a dead link, the maker's own link, a held page, a public page.
    const guest = await person("Gus-Two", false);
    await accept(guest, RANDOM);
    expect(await nameOf(guest)).toBeNull();
    const maker = await person("Olga", false);
    const makers = await publish(maker, "Mine");
    await accept(maker, await invite(maker, makers));
    expect(await nameOf(maker)).toBeNull();
    const held = await person("Hal", false);
    await env.DB.prepare("INSERT INTO page_grants (artifact_id, grantee_kind, grantee_id, role, granted_by, created_at) VALUES (?, 'account', ?, 'view', ?, ?)").bind(id, held.accountId, owner.accountId, new Date().toISOString()).run();
    await accept(held, await invite(owner, id));
    expect(await nameOf(held)).toBeNull();
    const second = await publish(owner, "Second");
    const later = await invite(owner, second);
    await setVisibility(owner, second, "public");
    const publicGuest = await person("Pia", false);
    expect(await (await accept(publicGuest, later)).text()).toContain("This page is public");
    expect(await nameOf(publicGuest)).toBeNull();
  });

  it("with no display name, a name comes first; the answer draws the offer again, never a redirect", async () => {
    const owner = await person("Dana");
    const guest = await person("Admin", false);
    const id = await publish(owner);
    const secret = await invite(owner, id);
    const first = await (await open(guest, secret)).text();
    expect(first).toContain('name="name"');
    expect(first).not.toContain('value="accept"');
    const refused = await accept(guest, secret, { decision: "name", fields: { name: "   " } });
    expect(refused.status).toBe(200);
    expect(await refused.text()).toContain('name="name"');
    const named = await accept(guest, secret, { decision: "name", fields: { name: "Gus G" } });
    expect(named.status).toBe(200);
    expect(named.headers.get("location")).toBeNull();
    const html = await named.text();
    expect(html).toContain('value="accept"');
    expect(html).toContain("Dana invited you to view the page Plan");
    expect((await rows())[0]).toMatchObject({ used_at: null });
  });

  it("an Accept posted by a person with no display name asks for the name and accepts nothing; after the name the same invite accepts, and the owner's list shows it (T-0176)", async () => {
    const owner = await person("Dana");
    const guest = await person("Admin", false);
    const id = await publish(owner);
    const secret = await invite(owner, id);
    const early = await accept(guest, secret);
    expect(early.status).toBe(200);
    expect(early.headers.get("location")).toBeNull();
    const asked = await early.text();
    expect(asked).toContain('name="name"');
    expect(asked).not.toContain('value="accept"');
    expect(await grants(id)).toEqual([]);
    expect((await rows())[0]).toMatchObject({ used_at: null, used_by: null });
    // The detour answers an unusable link as ever, and reveals nothing more than the page does: the name step names the inviter, as when the page is opened.
    expect(await textOf(await accept(guest, RANDOM))).toEqual(await textOf(await accept(await person("Named"), RANDOM)));
    expect(asked).toBe(await (await open(guest, secret)).text());
    await accept(guest, secret, { decision: "name", fields: { name: "Gus G" } });
    const done = await accept(guest, secret);
    expect(done.status).toBe(303);
    expect(done.headers.get("location")).toBe(`/pages/${id}`);
    expect((await grants(id)).map((g) => g.grantee_id)).toEqual([guest.accountId]);
    expect((await (await API(owner, `${id}/access`)).json<any>()).people).toEqual([{ handle: expect.any(String), name: "Gus G", role: "view", since: expect.any(String) }]);
  });

  it("a person whose sign-in name is refused who declines needs no name, and on a dead link gets the one page", async () => {
    const owner = await person("Dana");
    const guest = await person("Admin", false);
    const id = await publish(owner);
    const secret = await invite(owner, id);
    expect((await accept(guest, secret, { decision: "decline" })).status).toBe(200);
    expect(await grants(id)).toEqual([]);
    expect((await (await accept(guest, RANDOM)).text())).toContain(UNUSABLE);
  });
});

describe("accepting (acceptance 1, 3; threats 2, 3, 5)", () => {
  it("Accept makes the one grant at the stored role, spends the invite and goes to the page, with no secret in the redirect; the person sees the page and comments, and cannot revise or resolve", async () => {
    const owner = await person("Dana");
    const guest = await person("Gus");
    const id = await publish(owner);
    const secret = await invite(owner, id, "view");
    // A role in the form changes nothing: it is the one stored at making.
    const done = await accept(guest, secret, { fields: { role: "edit" } });
    expect(done.status).toBe(303);
    expect(done.headers.get("location")).toBe(`/pages/${id}`);
    expect([...done.headers.values()].join("\n")).not.toContain(secret);
    expect(await grants(id)).toEqual([{ artifact_id: id, grantee_id: guest.accountId, role: "view", granted_by: owner.accountId }]);
    expect((await rows())[0]).toMatchObject({ used_by: guest.accountId });
    expect((await rows())[0]!.used_at).not.toBeNull();
    // The app: the page with its role and whose it is; the frame (with the page's pictures it draws); the preview; a comment.
    const page = await (await API(guest, id)).json<any>();
    expect(page).toMatchObject({ id, role: "view", ownerName: "Dana", openUrl: null });
    const frame = await app(`/_frame/pages/${id}?v=1`, { token: guest.token, headers: { "Sec-Fetch-Dest": "iframe", "Sec-Fetch-Site": "same-origin" } });
    expect(frame.status).toBe(200);
    expect((await API(guest, `${id}/preview`)).status).toBe(200);
    const comment = await json("/_api/pages/comments", { token: guest.token, csrf: guest.csrf, body: { artifactId: id, version: 1, text: "Looks good" } });
    expect(comment.status).toBe(200);
    const thread = (await comment.json<any>()).threadId as string;
    // It cannot resolve, revise, or share, by the app or by its agent.
    expect((await json("/_api/pages/comments/resolve", { token: guest.token, csrf: guest.csrf, body: { artifactId: id, threadId: thread, resolved: true } })).status).toBeGreaterThanOrEqual(400);
    const revise = await call(`/v1/artifacts/${id}/versions`, { method: "POST", headers: headers(guest.key, { "Content-Type": "application/json" }), body: JSON.stringify({ baseVersion: 1, html: HTML("changed") }) });
    expect(revise.status).toBe(404);
    expect((await making(id, { token: guest.token, csrf: guest.csrf, role: "view" })).status).toBe(404);
    expect((await API(guest, `${id}/access`)).status).toBe(404);
  });

  it("an edit link: the grantee's agent revises the page", async () => {
    const owner = await person("Dana");
    const guest = await person("Gus");
    const id = await publish(owner);
    const secret = await invite(owner, id, "edit");
    expect((await accept(guest, secret)).status).toBe(303);
    expect((await grants(id))[0]).toMatchObject({ role: "edit" });
    const revise = await call(`/v1/artifacts/${id}/versions`, { method: "POST", headers: headers(guest.key, { "Content-Type": "application/json" }), body: JSON.stringify({ baseVersion: 1, html: HTML("by the guest") }) });
    expect(revise.status).toBe(201);
  });

  it("an invite for one page grants nothing on another", async () => {
    const owner = await person("Dana");
    const guest = await person("Gus");
    const one = await publish(owner, "One");
    const two = await publish(owner, "Two");
    await accept(guest, await invite(owner, one, "edit"));
    expect((await API(guest, one)).status).toBe(200);
    expect((await API(guest, two)).status).toBe(404);
    expect(await grants(two)).toEqual([]);
  });

  it("two accepts at once make one grant, and an invite is spent once (acceptance 3)", async () => {
    const owner = await person("Dana");
    const [one, two] = [await person("Gus"), await person("Gia")];
    const id = await publish(owner);
    const secret = await invite(owner, id);
    const both = await Promise.all([accept(one, secret), accept(two, secret)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 303]);
    expect(await grants(id)).toHaveLength(1);
    // The loser got the one page.
    const loser = both.find((r) => r.status === 200)!;
    expect(await loser.text()).toContain(UNUSABLE);
    // The same person twice at once: one grant as well.
    const secret2 = await invite(owner, await publish(owner, "Two"));
    const [x, y] = await Promise.all([accept(one, secret2), accept(one, secret2)]);
    expect([x.status, y.status].filter((s) => s === 303)).toHaveLength(1);
    expect(await grants()).toHaveLength(2);
  });

  it("a used, expired, revoked and unknown link, an archived page, a suspended owner, and a maker who no longer manages the page each give the one page, the same bytes (acceptance 2)", async () => {
    const owner = await person("Dana");
    const guest = await person("Gus");
    const later = await person("Lee");
    const id = await publish(owner);
    const bytes = async (secret: string) => textOf(await open(guest, secret));
    const unknown = await bytes(RANDOM);
    expect(unknown.text).toContain(UNUSABLE);
    // used
    const used = await invite(owner, id);
    expect((await accept(later, used)).status).toBe(303);
    expect(await bytes(used)).toEqual(unknown);
    expect(await textOf(await accept(guest, used))).toEqual(unknown);
    // expired
    const expired = await invite(owner, id);
    await env.DB.prepare("UPDATE invites SET expires_at = '2020-01-01T00:00:00.000Z' WHERE fingerprint = ?").bind(await sha256Hex(expired)).run();
    expect(await bytes(expired)).toEqual(unknown);
    expect(await textOf(await accept(guest, expired))).toEqual(unknown);
    // revoked, by the owner, through the app's route
    const revoked = await invite(owner, id);
    const list = await (await API(owner, `${id}/access`)).json<any>();
    expect(list.invites).toHaveLength(1);
    expect((await json("/_api/pages/access/revoke-invite", { token: owner.token, csrf: owner.csrf, body: { artifactId: id, inviteId: list.invites[0].inviteId } })).status).toBe(200);
    expect(await bytes(revoked)).toEqual(unknown);
    expect(await textOf(await accept(guest, revoked))).toEqual(unknown);
    // an archived page, and the same page put back
    const live = await invite(owner, id);
    await call(`/v1/artifacts/${id}/take-down`, { method: "POST", headers: headers(owner.key, { "Content-Type": "application/json" }), body: "{}" });
    expect(await bytes(live)).toEqual(unknown);
    expect(await textOf(await accept(guest, live))).toEqual(unknown);
    await env.DB.prepare("UPDATE takedowns SET undone_at = ?").bind("2026-12-17T00:00:00.000Z").run();
    await env.DB.prepare("UPDATE links SET revoked_at = NULL").run();
    expect((await bytes(live)).text).toContain("invited you to view the page Plan");
    // a suspended owner
    await env.DB.prepare("UPDATE accounts SET suspended_at = ? WHERE id = ?").bind("2026-12-17T00:00:00.000Z", owner.accountId).run();
    expect(await bytes(live)).toEqual(unknown);
    expect(await textOf(await accept(guest, live))).toEqual(unknown);
    await env.DB.prepare("UPDATE accounts SET suspended_at = NULL WHERE id = ?").bind(owner.accountId).run();
    // a maker who no longer manages the page
    await env.DB.prepare("UPDATE artifacts SET owner = ? WHERE id = ?").bind(later.accountId, id).run();
    expect(await bytes(live)).toEqual(unknown);
    expect(await textOf(await accept(guest, live))).toEqual(unknown);
    expect(await grants(id)).toEqual([{ artifact_id: id, grantee_id: later.accountId, role: "view", granted_by: owner.accountId }]);
  });

  it("the maker opening their own link spends nothing and says so; a person who already has access spends nothing either (acceptance 6)", async () => {
    const owner = await person("Dana");
    const guest = await person("Gus");
    const id = await publish(owner);
    const mine = await invite(owner, id, "edit");
    const html = await (await open(owner, mine)).text();
    expect(html).toContain("This is your own invite link");
    expect(html).toContain("Nothing was used");
    const posted = await accept(owner, mine);
    expect(posted.status).toBe(200);
    expect(await posted.text()).toContain("Nothing was used");
    expect(await grants()).toEqual([]);
    expect((await rows())[0]).toMatchObject({ used_at: null, used_by: null });
    // Once the guest has access, another link to the same page tells them so.
    await accept(guest, await invite(owner, id));
    const more = await invite(owner, id, "edit");
    expect(await (await open(guest, more)).text()).toContain("You already have access");
    expect((await accept(guest, more)).status).toBe(200);
    expect((await grants(id))[0]).toMatchObject({ role: "view" });
    expect((await rows()).filter((r) => r.used_at === null)).toHaveLength(2);
  });

  it("No thanks changes nothing: the link still works", async () => {
    const owner = await person("Dana");
    const guest = await person("Gus");
    const id = await publish(owner);
    const secret = await invite(owner, id);
    const declined = await accept(guest, secret, { decision: "decline" });
    expect(declined.status).toBe(200);
    expect(await declined.text()).toContain("Nothing was changed");
    expect((await rows())[0]).toMatchObject({ used_at: null, revoked_at: null });
    expect((await accept(guest, secret)).status).toBe(303);
  });

  it("an answer needs the session, its form token and our own origin: otherwise it is refused and spends nothing", async () => {
    const owner = await person("Dana");
    const guest = await person("Gus");
    const id = await publish(owner);
    const secret = await invite(owner, id);
    const refused = [
      await accept(null, secret, { csrf: guest.csrf }),
      await accept(guest, secret, { csrf: "wrong" }),
      await accept(guest, secret, { csrf: null }),
      await accept(guest, secret, { origin: "https://evil.example" }),
      await accept(guest, secret, { origin: null }),
      await accept(guest, secret, { decision: "something else" }),
      await form(`/invite/${secret}`, { token: null, auth: guest.key, csrf: guest.csrf, fields: { decision: "accept" } }),
      // Another person's token is not this one's.
      await accept(guest, secret, { csrf: owner.csrf }),
    ];
    expect(refused.map((r) => r.status)).toEqual(new Array(refused.length).fill(403));
    expect(await grants()).toEqual([]);
    expect((await rows())[0]).toMatchObject({ used_at: null });
    // A GET never answers an accept, and a method other than GET and POST is unknown.
    expect((await app(`/invite/${secret}`, { method: "PUT", token: guest.token })).status).toBe(404);
  });

  it("at most 50 people hold a grant on a page: the 51st accept is the one page and the invite stays unspent", async () => {
    const owner = await person("Dana");
    const guest = await person("Gus");
    const id = await publish(owner);
    const secret = await invite(owner, id);
    await env.DB.batch(
      Array.from({ length: 50 }, (_, i) =>
        env.DB.prepare("INSERT INTO page_grants (artifact_id, grantee_kind, grantee_id, role, granted_by, created_at) VALUES (?, 'account', ?, 'view', ?, ?)").bind(id, `filler-${i}`, owner.accountId, "2026-12-17T00:00:00.000Z"),
      ),
    );
    expect(await (await accept(guest, secret)).text()).toContain(UNUSABLE);
    expect((await rows())[0]).toMatchObject({ used_at: null });
    expect(await grants(id)).toHaveLength(50);
    const full = await making(id, { token: owner.token, csrf: owner.csrf, role: "view" });
    expect(full.status).toBe(429);
    expect(await full.text()).toContain("50 people have access");
  });
});

describe("the bounds hold, also at once (threat 8)", () => {
  it("at most 20 live invites a page, under 25 calls at once; a revoked one frees a place", async () => {
    const owner = await person("Dana");
    const id = await publish(owner);
    const made = await Promise.all(Array.from({ length: 25 }, () => making(id, { token: owner.token, csrf: owner.csrf, role: "view" })));
    expect(made.filter((r) => r.status === 200)).toHaveLength(20);
    expect(made.filter((r) => r.status === 429)).toHaveLength(5);
    expect(await rows()).toHaveLength(20);
    const refused = await textOf(made.find((r) => r.status === 429)!);
    expect(refused.text).toContain("20 live invites");
    const list = await (await API(owner, `${id}/access`)).json<any>();
    expect(list.invites).toHaveLength(20);
    await json("/_api/pages/access/revoke-invite", { token: owner.token, csrf: owner.csrf, body: { artifactId: id, inviteId: list.invites[0].inviteId } });
    expect((await making(id, { token: owner.token, csrf: owner.csrf, role: "view" })).status).toBe(200);
  });

  it("at most 50 made per account per UTC day, across pages, under calls at once; another account is not held back", async () => {
    const owner = await person("Dana");
    const other = await person("Olu");
    const pages = [await publish(owner, "A"), await publish(owner, "B"), await publish(owner, "C")];
    const at = new Date().toISOString();
    // 48 made today already (written by hand), spread over a page that does not exist so that no per-page bound is near.
    await env.DB.batch(
      Array.from({ length: 48 }, (_, i) =>
        env.DB.prepare("INSERT INTO invites (id, fingerprint, kind, target_id, role, created_by, created_at, expires_at, revoked_at) VALUES (?, ?, 'page', ?, 'view', ?, ?, ?, ?)").bind(crypto.randomUUID(), `old-${i}`, `gone-${i}`, owner.accountId, at, at, at),
      ),
    );
    const made = await Promise.all(pages.map((id) => making(id, { token: owner.token, csrf: owner.csrf, role: "view" })));
    expect(made.map((r) => r.status).sort()).toEqual([200, 200, 429]);
    expect(await textOf(made.find((r) => r.status === 429)!)).toMatchObject({ text: expect.stringContaining("50 invites today") });
    // Yesterday's do not count.
    await env.DB.prepare("UPDATE invites SET created_at = '2020-01-01T00:00:00.000Z' WHERE fingerprint LIKE 'old-%'").run();
    expect((await making(pages[0]!, { token: owner.token, csrf: owner.csrf, role: "view" })).status).toBe(200);
    expect((await making(await publish(other), { token: other.token, csrf: other.csrf, role: "view" })).status).toBe(200);
  });
});

describe("who has access, and removing it (threats 4, 6, 7; acceptance 4)", () => {
  it("lists display names, roles and live invites, and no account id, address or secret; a grantee, a stranger, no session and a key each cannot read it", async () => {
    const owner = await person("Dana");
    const guest = await person("Gus");
    const id = await publish(owner);
    await accept(guest, await invite(owner, id, "edit"));
    const secret = await invite(owner, id);
    const response = await API(owner, `${id}/access`);
    expect(response.status).toBe(200);
    const text = await response.text();
    const list = JSON.parse(text);
    expect(list.people).toEqual([{ handle: expect.stringMatching(/^[0-9a-f]{32}$/), name: "Gus", role: "edit", since: expect.any(String) }]);
    expect(list.invites).toEqual([{ inviteId: expect.any(String), role: "view", createdAt: expect.any(String), expiresAt: expect.any(String) }]);
    for (const secretish of [guest.accountId, owner.accountId, guest.key, secret, await sha256Hex(secret), "user:", "@"]) expect(text, secretish).not.toContain(secretish);
    expect((await app(`/_api/pages/${id}/access`)).status).toBe(401);
    expect((await app(`/_api/pages/${id}/access`, { token: owner.token, headers: { Authorization: `Bearer ${owner.key}` } })).status).toBe(403);
  });

  it("Remove ends access on the next request, by the app and by the person's agent; the others it names are untouched", async () => {
    const owner = await person("Dana");
    const guest = await person("Gus");
    const keep = await person("Kim");
    const id = await publish(owner);
    await accept(guest, await invite(owner, id, "edit"));
    await accept(keep, await invite(owner, id, "view"));
    const agent = (who: Person) => call(`/v1/artifacts/${id}`, { headers: headers(who.key) });
    expect([(await API(guest, id)).status, (await agent(guest)).status]).toEqual([200, 200]);
    const list = await (await API(owner, `${id}/access`)).json<any>();
    const handle = list.people.find((p: any) => p.name === "Gus").handle as string;
    // Only the owner, with the form token and the origin.
    for (const bad of [{ token: owner.token, csrf: "wrong" }, { token: owner.token, csrf: owner.csrf, origin: "https://evil.example" }, { token: null, csrf: owner.csrf }]) {
      expect((await json("/_api/pages/access/remove", { ...bad, body: { artifactId: id, person: handle } })).status).toBeGreaterThanOrEqual(401);
    }
    expect((await grants(id)).map((g) => g.grantee_id).sort()).toEqual([guest.accountId, keep.accountId].sort());
    expect((await json("/_api/pages/access/remove", { token: owner.token, csrf: owner.csrf, body: { artifactId: id, person: handle } })).status).toBe(200);
    // The next request: the unknown-page answer, equal to a stranger's.
    const stranger = await person("Sam");
    expect([await textOf(await API(guest, id)), await textOf(await agent(guest))]).toEqual([await textOf(await API(stranger, id)), await textOf(await agent(stranger))]);
    expect([(await API(keep, id)).status, (await agent(keep)).status]).toEqual([200, 200]);
    // A second Remove, or a made-up person, is "no such person"; the person can be invited again.
    expect((await json("/_api/pages/access/remove", { token: owner.token, csrf: owner.csrf, body: { artifactId: id, person: handle } })).status).toBe(404);
    expect((await json("/_api/pages/access/remove", { token: owner.token, csrf: owner.csrf, body: { artifactId: id, person: "zz" } })).status).toBe(404);
    expect((await accept(guest, await invite(owner, id))).status).toBe(303);
  });

  it("Revoke makes the link the one page; an id of a used or other page's invite is refused", async () => {
    const owner = await person("Dana");
    const guest = await person("Gus");
    const [a, b] = [await publish(owner, "A"), await publish(owner, "B")];
    const secret = await invite(owner, a);
    const used = await invite(owner, a);
    await accept(guest, used);
    const list = await (await API(owner, `${a}/access`)).json<any>();
    expect(list.invites).toHaveLength(1);
    const id = list.invites[0].inviteId as string;
    // The invite of page A cannot be revoked through page B, and a used one is not live.
    expect((await json("/_api/pages/access/revoke-invite", { token: owner.token, csrf: owner.csrf, body: { artifactId: b, inviteId: id } })).status).toBe(404);
    const usedId = (await rows()).find((r) => r.used_by !== null)!.id as string;
    expect((await json("/_api/pages/access/revoke-invite", { token: owner.token, csrf: owner.csrf, body: { artifactId: a, inviteId: usedId } })).status).toBe(404);
    expect((await json("/_api/pages/access/revoke-invite", { token: owner.token, csrf: "wrong", body: { artifactId: a, inviteId: id } })).status).toBe(403);
    expect((await open(guest, secret)).status).toBe(200);
    expect((await json("/_api/pages/access/revoke-invite", { token: owner.token, csrf: owner.csrf, body: { artifactId: a, inviteId: id } })).status).toBe(200);
    expect(await (await open(guest, secret)).text()).toContain(UNUSABLE);
    expect((await json("/_api/pages/access/revoke-invite", { token: owner.token, csrf: owner.csrf, body: { artifactId: a, inviteId: id } })).status).toBe(404);
  });
});

const SENTENCE = "This page is public: anyone with the link can already open it. Make it private to invite people.";
const setVisibility = async (owner: Person, id: string, visibility: "public" | "restricted") =>
  expect((await json("/_api/pages/visibility", { token: owner.token, csrf: owner.csrf, body: { artifactId: id, visibility } })).status).toBe(200);

describe("invites are for private pages only (T-0175, FDN-086)", () => {
  it("a public page refuses the make with the sentence and makes nothing; a private page works; a stranger's answer is the same as before (acceptance 1; threat 1)", async () => {
    const owner = await person("Dana");
    const stranger = await person("Sam");
    const id = await publish(owner);
    const strangerPrivate = await textOf(await making(id, { token: stranger.token, csrf: stranger.csrf, role: "view" }));
    await setVisibility(owner, id, "public");
    const refused = await textOf(await making(id, { token: owner.token, csrf: owner.csrf, role: "view" }));
    expect(refused.status).toBe(409);
    expect(refused.text).toContain(SENTENCE);
    expect(await rows()).toEqual([]);
    // The order of checks holds: a stranger (and an unknown page) are told what they were told before, whatever the visibility.
    const strangerPublic = await textOf(await making(id, { token: stranger.token, csrf: stranger.csrf, role: "view" }));
    const unknown = await textOf(await making(crypto.randomUUID(), { token: stranger.token, csrf: stranger.csrf, role: "view" }));
    expect(strangerPublic).toEqual(strangerPrivate);
    expect(strangerPublic).toEqual(unknown);
    expect(strangerPublic.text).not.toContain("public");
    // A bad role on a public page is still the role error, and an owner's wrong token still the refusal: the sentence is the last check.
    expect((await making(id, { token: owner.token, csrf: "wrong", role: "view" })).status).not.toBe(409);
    await setVisibility(owner, id, "restricted");
    await invite(owner, id);
    expect(await rows()).toHaveLength(1);
  });

  it("accepting while the page is public is refused with the sentence and makes no grant; the invite is kept and the same link works once the page is private again; No thanks still works (acceptance 2; threat 2)", async () => {
    const owner = await person("Dana");
    const guest = await person("Gus");
    const id = await publish(owner, "Secret plans");
    const secret = await invite(owner, id);
    await setVisibility(owner, id, "public");
    const offered = await textOf(await open(guest, secret));
    expect(offered.status).toBe(200);
    expect(offered.text).toContain(SENTENCE);
    expect(offered.text).not.toContain('value="accept"');
    expect(offered.text).not.toContain("Secret plans");
    expect(offered.text).not.toContain("Dana");
    const refused = await textOf(await accept(guest, secret));
    expect(refused.text).toContain(SENTENCE);
    expect(refused.text).not.toContain("Secret plans");
    expect(await grants(id)).toEqual([]);
    expect((await rows())[0]).toMatchObject({ used_at: null, used_by: null, revoked_at: null });
    expect((await accept(guest, secret, { decision: "decline" })).status).toBe(200);
    // A signed-out caller and an unknown link learn nothing new: the page is public, and the secret alone shows nothing.
    expect((await textOf(await open(null, secret))).text).not.toContain(SENTENCE);
    expect((await textOf(await open(guest, RANDOM))).text).toContain(UNUSABLE);
    await setVisibility(owner, id, "restricted");
    expect(await (await open(guest, secret)).text()).toContain("You are invited");
    expect((await accept(guest, secret)).status).toBe(303);
    expect(await grants(id)).toHaveLength(1);
  });

  it("an existing grant keeps working when the page is made public, and a pending invite and the people list stay (acceptance 3; threat 3)", async () => {
    const owner = await person("Dana");
    const viewer = await person("Vera");
    const editor = await person("Eli");
    const id = await publish(owner, "Shared plan");
    for (const [who, role] of [[viewer, "view"], [editor, "edit"]] as const) expect((await accept(who, await invite(owner, id, role))).status).toBe(303);
    const pending = await invite(owner, id);
    await setVisibility(owner, id, "public");
    expect(await grants(id)).toHaveLength(2);
    const shared = await (await app("/_api/pages?scope=shared", { token: viewer.token })).json<{ pages: { artifactId: string; role: string }[] }>();
    expect(shared.pages.map((p) => [p.artifactId, p.role])).toEqual([[id, "view"]]);
    expect((await app(`/_api/pages/${id}`, { token: viewer.token })).status).toBe(200);
    const revise = await call(`/v1/artifacts/${id}/versions`, { method: "POST", headers: headers(editor.key, { "Content-Type": "application/json" }), body: JSON.stringify({ baseVersion: 1, html: HTML("by the editor") }) });
    expect(revise.status).toBe(201);
    const access = await (await API(owner, `${id}/access`)).json<{ people: unknown[]; invites: unknown[] }>();
    expect([access.people.length, access.invites.length]).toEqual([2, 1]);
    expect((await rows()).filter((r) => r.used_at === null && r.revoked_at === null)).toHaveLength(1);
    expect(pending).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("the secret stays out of everything else (threat 1)", () => {
  it("no log line, no answer of the access routes and no header other than the page that shows it holds the secret", async () => {
    const lines: string[] = [];
    for (const method of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void lines.push(args.map(String).join(" ")));
    const owner = await person("Dana");
    const guest = await person("Gus", false);
    const id = await publish(owner);
    const secret = await invite(owner, id);
    const seen: Response[] = [
      await open(null, secret),
      await open(guest, secret),
      await accept(guest, secret, { decision: "name", fields: { name: "Gus" } }),
      await accept(guest, secret, { decision: "decline" }),
      await accept(guest, secret),
      await open(guest, secret),
      await API(owner, `${id}/access`),
      await app(`/_api/pages/${id}`, { token: guest.token }),
      await accept(guest, secret, { csrf: "wrong" }),
    ];
    for (const r of seen) expect([...r.headers.entries()].map(([k, v]) => `${k}: ${v}`).join("\n").replace(/__Host-authorize=[^;]*/g, "")).not.toContain(secret);
    expect(lines.join("\n")).not.toContain(secret);
    // The answers other than the two pages that carry it say nothing of it.
    for (const r of seen.slice(6, 8)) expect(await r.text()).not.toContain(secret);
  });
});

describe("the account join carries invites (R-0020 §5.1)", () => {
  it("the absorbed account's invites follow it, so that none names it", async () => {
    const survivor = await person("Eli");
    const ctx = { principal: null, store: store(), now: new Date() };
    const signed = await signIn({ provider: "google", subject: "g-9988", name: "empty" }, ctx);
    if (!signed.ok) throw new Error("sign-in");
    const absorbedId = await readSession({ token: signed.value.token }, ctx).then((r) => (r.ok ? r.value.accountId : ""));
    const at = "2026-12-17T00:00:00.000Z";
    await env.DB.prepare("INSERT INTO invites (id, fingerprint, kind, target_id, role, created_by, created_at, expires_at, used_by, used_at) VALUES ('i1', 'f1', 'page', 'p1', 'view', ?1, ?2, ?2, ?1, ?2)").bind(absorbedId, at).run();
    const done = await store().addIdentity({
      accountId: survivor.accountId,
      provider: "google",
      subject: "g-9988",
      name: "empty",
      emailHash: null,
      emailHosted: false,
      houseIdentity: null,
      absorb: { survivor: survivor.accountId, absorbed: absorbedId },
      session: null,
      at: new Date().toISOString(),
      sessionFingerprint: await sha256Hex(survivor.token),
    });
    expect(done).toBe("absorbed");
    expect((await rows())[0]).toMatchObject({ created_by: survivor.accountId, used_by: survivor.accountId });
  });
});
