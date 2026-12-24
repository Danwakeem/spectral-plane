// The Allow page (T-0072, R-0011 §5): GET and POST /authorize, and the sign-in that resumes it.
// The client is a real client metadata document (the library fetches it; the fetch is
// answered here), a person is made with the core's own sign-in, and what the page grants is read back with the
// library's own list. One group of tests per line of the task's threat model.
import { carryAgentDefaultSpace, DEFAULT_UNUSABLE, readSession, signIn } from "@spectral/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { waitingPage } from "../src/app";
import worker from "../src/index";
import { agentGrants, authorizationServer } from "../src/oauth";
import { artifactStore } from "../src/store";
import { env as baseEnv, headers, META, migrate } from "./helpers";

const APP = "https://app.speck.page";
const RESOURCE = `${APP}/mcp`;
const FOUNDER = "founder-test-key";
const LOOPBACK = "http://127.0.0.1:8123/callback";
const HTTPS_BACK = "https://client.example/callback";
const SECURITY = "default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";

let documents: Map<string, unknown>;
let githubUser: { id: number; login: string };
beforeAll(migrate);
beforeEach(() => {
  documents = new Map();
  githubUser = { id: 91000, login: "allower" };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (documents.has(url)) return Response.json(documents.get(url));
    if (url === "https://github.com/login/oauth/access_token") return Response.json({ access_token: "gho_allow", token_type: "bearer", scope: "" });
    if (url === "https://api.github.com/user") return Response.json(githubUser);
    return new Response("no network in tests", { status: 599 });
  });
});
afterEach(() => vi.restoreAllMocks());

/** The real bindings, or the same with a KV namespace that counts what is done to it (and may fail some of it). */
function withKv(failing: string[] = []) {
  const operations: string[] = [];
  const watched = new Proxy(baseEnv.OAUTH_KV!, {
    get(target, name) {
      const value = Reflect.get(target, name) as unknown;
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        operations.push(String(name));
        if (failing.includes(String(name))) throw new Error("KV is not answering");
        return (value as (...a: unknown[]) => unknown).apply(target, args);
      };
    },
  });
  return { env: { ...baseEnv, OAUTH_KV: watched } as typeof baseEnv, operations };
}

let nextClient = 0;
/** A client that names itself with a document, at an address of its own. */
function client(name = "Test agent", redirectUris = [LOOPBACK, HTTPS_BACK]) {
  const id = `https://client.example/agent-${++nextClient}.json`;
  documents.set(id, { client_id: id, client_name: name, redirect_uris: redirectUris, token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] });
  return id;
}
const b64url = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
async function query(clientId: string, over: Record<string, string> = {}) {
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("v".repeat(43))));
  return new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: LOOPBACK, state: "client-state", code_challenge: challenge, code_challenge_method: "S256", resource: RESOURCE, ...over }).toString();
}

interface Person { accountId: string; token: string; csrf: string }
let nextGithub = 31000;
async function person(): Promise<Person> {
  const ctx = { principal: null, store: artifactStore(baseEnv), now: new Date() };
  const signed = await signIn({ provider: "github", subject: String(nextGithub++), name: "allower" }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  const read = await readSession({ token: signed.value.token }, ctx);
  if (!read.ok) throw new Error("session");
  return { accountId: signed.value.accountId, token: signed.value.token, csrf: read.value.csrf };
}

async function app(path: string, init: RequestInit & { cookies?: string[] } = {}, e = baseEnv) {
  const { cookies, ...rest } = init;
  const request = new Request(APP + path, { redirect: "manual", ...rest });
  if (cookies?.length) request.headers.set("Cookie", cookies.join("; "));
  const response = await worker.fetch(request as never, e);
  expect(response.headers.get("content-security-policy"), path).toBe(SECURITY);
  return response;
}
const sessionCookie = (p: Person) => `__Host-session=${p.token}`;
const pairs = (r: Response) => r.headers.getSetCookie().map((line) => line.split(";")[0]!).filter((pair) => !/=$/.test(pair));
const same = { "Sec-Fetch-Site": "same-origin" };
const grantsOf = (accountId: string) => agentGrants(baseEnv).listGrants(accountId);

/** The Allow page of a signed-in person for a client: the response, its form's handle, and the cookies the form needs. */
async function allowPage(p: Person, clientId: string, over: Record<string, string> = {}, e = baseEnv) {
  const response = await app(`/authorize?${await query(clientId, over)}`, { headers: same, cookies: [sessionCookie(p)] }, e);
  const html = await response.text();
  return { response, html, handle: /name="handle" value="([^"]+)"/.exec(html)?.[1] ?? "", cookies: [sessionCookie(p), ...pairs(response)] };
}
interface Over { csrf?: string | null; origin?: string | null; handle?: string | null; decision?: string; cookies?: string[]; type?: string; space?: string }
function decide(p: Person, page: { handle: string; cookies: string[] }, over: Over = {}, e = baseEnv) {
  const form = new URLSearchParams();
  if (over.csrf !== null) form.set("csrf", over.csrf ?? p.csrf);
  if (over.handle !== null) form.set("handle", over.handle ?? page.handle);
  form.set("decision", over.decision ?? "approve");
  if (over.space !== undefined) form.set("space", over.space);
  return app("/authorize", {
    method: "POST",
    headers: { "Content-Type": over.type ?? "application/x-www-form-urlencoded", ...(over.origin === null ? {} : { Origin: over.origin ?? APP }) },
    body: form.toString(),
    cookies: over.cookies ?? page.cookies,
  }, e);
}
const refreshTarget = (html: string) => /<meta http-equiv="refresh" content="0;url=([^"]*)">/.exec(html)?.[1]?.replaceAll("&amp;", "&");

describe("the Allow page, signed in", () => {
  it("shows who asks (the domain first, then the name), the account, where access goes, what it can do and how to stop it", async () => {
    const p = await person();
    const page = await allowPage(p, client("Claude Test"));
    expect(page.response.status).toBe(200);
    expect(page.html).toContain("<strong>client.example</strong>, which calls itself <strong>Claude Test</strong>");
    expect(page.html.indexOf("client.example")).toBeLessThan(page.html.indexOf("Claude Test"));
    expect(page.html).toContain("publish pages as <strong>allower</strong>");
    expect(page.html).toContain("access is sent to <strong>127.0.0.1</strong>");
    expect(page.html).toContain("This sends access to a program on your computer.");
    expect(page.html).toContain(
      "<p>It publishes pages as you, and reads, comments on, changes and takes down pages where you can. It can never see your keys or your sign-in, or pages you cannot open.</p>",
    );
    expect(page.html).not.toContain("<select");
    expect(page.html).toContain('"Agents you allowed" on <a href="/access">Access</a>');
    expect(page.html).toContain(`name="csrf" value="${p.csrf}"`);
    expect(page.html).toMatch(/name="decision" value="approve">Allow<\/button>/);
    expect(page.html).toMatch(/name="decision" value="deny" class="outline">Deny<\/button>/);
    expect(page.html).not.toMatch(/<script/i);
    // One policy, not two: the library's frame ban is merged into ours; its own cookie ties the handle to this browser.
    expect(page.response.headers.get("x-frame-options")).toBe("DENY");
    expect(page.response.headers.get("cache-control")).toBe("no-store");
    expect(pairs(page.response).filter((c) => c.startsWith("__Host-grant-consent"))).toHaveLength(1);
    // An https redirect address has no warning.
    const secure = await allowPage(p, client(), { redirect_uri: HTTPS_BACK });
    expect(secure.html).toContain("access is sent to <strong>client.example</strong>");
    expect(secure.html).not.toContain("a program on your computer");
  });

  it("allows with the right form: the agent is on the list with its name, and the browser is sent back with the code", async () => {
    const p = await person();
    const page = await allowPage(p, client("Mine"));
    const done = await decide(p, page);
    expect(done.status).toBe(200);
    expect(done.headers.get("location")).toBeNull();
    const back = new URL(refreshTarget(await done.text())!);
    expect(`${back.origin}${back.pathname}`).toBe(LOOPBACK);
    expect(back.searchParams.get("code")).toBeTruthy();
    expect(back.searchParams.get("state")).toBe("client-state");
    expect(done.headers.getSetCookie().some((c) => c.startsWith("__Host-grant-consent") && /Max-Age=0/.test(c))).toBe(true);
    const grants = await grantsOf(p.accountId);
    expect(grants.map((g) => g.metadata)).toEqual([{ clientName: "Mine" }]);
    // The page's handle works once.
    const again = await decide(p, page);
    expect(again.status).toBe(400);
    expect(await grantsOf(p.accountId)).toHaveLength(1);
  });

  it("denies: the client gets access_denied and its state, and no grant is made", async () => {
    const p = await person();
    const page = await allowPage(p, client());
    const done = await decide(p, page, { decision: "deny" });
    const back = new URL(refreshTarget(await done.text())!);
    expect(back.searchParams.get("error")).toBe("access_denied");
    expect(back.searchParams.get("state")).toBe("client-state");
    expect(back.searchParams.get("code")).toBeNull();
    expect(await grantsOf(p.accountId)).toEqual([]);
  });

  it("a second Allow by the same client replaces the first: one grant", async () => {
    const p = await person();
    const id = client("Same client");
    for (let i = 0; i < 2; i++) expect((await decide(p, await allowPage(p, id))).status).toBe(200);
    expect(await grantsOf(p.accountId)).toHaveLength(1);
  });

  it("a stranger's name, domain-less text and redirect host are text: escaped and cut", async () => {
    const p = await person();
    const evil = `<script>alert(1)</script>"><img src=x onerror=alert(2)>${"y".repeat(300)}`;
    const page = await allowPage(p, client(evil));
    expect(page.html).not.toContain("<script>alert");
    expect(page.html).not.toContain("<img");
    expect(page.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(page.html).not.toContain("y".repeat(101));
    await decide(p, page);
    expect(((await grantsOf(p.accountId))[0]!.metadata as { clientName: string }).clientName.length).toBeLessThanOrEqual(103);
  });
});

describe("a reconnect keeps the agent's default space (T-0231, FDN-098)", () => {
  const DB = baseEnv.DB;
  const rows = async () =>
    (await DB.prepare("SELECT account_id AS account, kind, credential_id AS id, space_id AS space, set_at AS at FROM agent_default_space ORDER BY kind, id").all<{ account: string; kind: string; id: string; space: string; at: string }>()).results;
  const insert = (account: string, kind: string, id: string, space: string, at = "2026-01-01T00:00:00.000Z") =>
    DB.prepare("INSERT INTO agent_default_space (account_id, kind, credential_id, space_id, set_at) VALUES (?, ?, ?, ?, ?)").bind(account, kind, id, space, at).run();
  async function space(p: Person, name = "Team") {
    const id = crypto.randomUUID();
    await DB.prepare("INSERT INTO spaces (id, name, created_by, created_at) VALUES (?, ?, ?, ?)").bind(id, name, p.accountId, new Date().toISOString()).run();
    await DB.prepare("INSERT INTO space_members (space_id, account_id, role, added_at) VALUES (?, ?, 'contributor', ?)").bind(id, p.accountId, new Date().toISOString()).run();
    return id;
  }
  beforeEach(async () => void (await DB.prepare("DELETE FROM agent_default_space").run()));

  /** One real Allow through the page; the new grant's id and the code the client is sent back with. */
  async function allow(p: Person, clientId: string) {
    const before = new Set((await grantsOf(p.accountId)).map((g) => g.grantId));
    const done = await decide(p, await allowPage(p, clientId));
    expect(done.status).toBe(200);
    const code = new URL(refreshTarget(await done.text())!).searchParams.get("code")!;
    const made = (await grantsOf(p.accountId)).filter((g) => !before.has(g.grantId));
    expect(made).toHaveLength(1);
    return { grantId: made[0]!.grantId, clientId, code };
  }
  /** The client exchanges its code and calls a tool. */
  async function connect(p: Person, clientId: string) {
    const made = await allow(p, clientId);
    const answer = await worker.fetch(
      new Request(`${APP}/oauth/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "authorization_code", code: made.code, redirect_uri: LOOPBACK, client_id: clientId, code_verifier: "v".repeat(43), resource: RESOURCE }).toString(),
      }) as never,
      baseEnv,
    );
    expect(answer.status).toBe(200);
    const token = ((await answer.json()) as { access_token: string }).access_token;
    const call = async (name: string, args: unknown) => {
      const response = await worker.fetch(
        new Request(RESOURCE, {
          method: "POST",
          headers: headers(token, { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }),
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
        }) as never,
        baseEnv,
      );
      const text = await response.text();
      return { status: response.status, result: response.ok ? JSON.parse(text.startsWith("{") ? text : /^data: ([^\r\n]*)/m.exec(text)![1]!).result : undefined };
    };
    const publish = async () => (await call("publish_artifact", { title: "Plan", html: `<!doctype html>${META}<p>x</p>` })).result;
    return { ...made, call, publish };
  }

  describe("the Allow page offers the default space (T-0232, FDN-099)", () => {
    /** A space of someone else's in which `p` has `role` (none: not a member). */
    async function spaceOf(p: Person, role: "viewer" | "contributor" | "admin" | null, name: string) {
      const owner = await person();
      const id = crypto.randomUUID();
      await DB.prepare("INSERT INTO spaces (id, name, created_by, created_at) VALUES (?, ?, ?, ?)").bind(id, name, owner.accountId, new Date().toISOString()).run();
      if (role !== null) await DB.prepare("INSERT INTO space_members (space_id, account_id, role, added_at) VALUES (?, ?, ?, ?)").bind(id, p.accountId, role, new Date().toISOString()).run();
      return id;
    }
    const controlOf = (html: string) => /<select name="space"[^>]*>(.*?)<\/select>/.exec(html)?.[1] ?? null;
    const optionsOf = (html: string) => [...(controlOf(html) ?? "").matchAll(/<option value="([^"]*)"( selected)?>([^<]*)<\/option>/g)].map((m) => ({ value: m[1]!, selected: m[2] !== undefined, text: m[3]! }));
    const chosenOf = (html: string) => optionsOf(html).find((o) => o.selected)?.value ?? optionsOf(html)[0]?.value;
    const agentRows = async () => (await rows()).filter((r) => r.kind === "agent");
    const rowOf = async (grantId: string) => (await rows()).find((r) => r.id === grantId)?.space ?? null;

    /** One Allow of this client with `space` in the form (or none); the new grant's id. */
    async function allowWith(p: Person, clientId: string, space?: string) {
      const before = new Set((await grantsOf(p.accountId)).map((g) => g.grantId));
      const done = await decide(p, await allowPage(p, clientId), space === undefined ? {} : { space });
      expect(done.status).toBe(200);
      const back = new URL(refreshTarget(await done.text())!);
      expect(back.searchParams.get("code")).toBeTruthy();
      expect([...back.searchParams.keys()].sort()).not.toContain("space");
      const made = (await grantsOf(p.accountId)).filter((g) => !before.has(g.grantId));
      expect(made).toHaveLength(1);
      return made[0]!.grantId;
    }

    it("says it reaches the person's spaces, and lists only the spaces where they are Contributor or Admin, names as text", async () => {
      const p = await person();
      const contributor = await spaceOf(p, "contributor", "Apples <b>&\"</b>");
      const admin = await spaceOf(p, "admin", "Bread");
      await spaceOf(p, "viewer", "Viewed only");
      await spaceOf(p, null, "Strangers");
      const page = await allowPage(p, client());
      expect(page.html).toContain(
        "<p>It publishes to your own pages and your spaces, and reads, comments on, changes and takes down pages, as your role allows. It can never see your keys or your sign-in, or pages you cannot open.</p>",
      );
      expect(page.html).toMatch(/<label class="choice">New pages go to<select name="space"/);
      expect(page.html).toContain("The agent uses this when you name no space. You can change it on Access, and the agent can when you tell it.");
      expect(optionsOf(page.html)).toEqual([
        { value: "personal", selected: false, text: "Your own pages" },
        { value: contributor, selected: false, text: "Apples &lt;b&gt;&amp;&quot;&lt;/b&gt;" },
        { value: admin, selected: false, text: "Bread" },
      ]);
      expect(page.html).not.toContain("<b>&");
      expect(page.html).not.toContain("Viewed only");
      expect(page.html).not.toContain("Strangers");
      expect(page.html).not.toMatch(/<script/i);
    });

    it("shows no control to a person who can publish in no space, and the space words to a Viewer of one", async () => {
      const p = await person();
      await spaceOf(p, "viewer", "Viewed only");
      const page = await allowPage(p, client());
      expect(page.html).toContain("It publishes to your own pages and your spaces");
      expect(page.html).not.toContain("<select");
      expect(page.html).not.toContain("New pages go to");
    });

    it("a chosen space is the new agent's default: a publish with no space lands there", async () => {
      const p = await person();
      const id = client();
      const team = await spaceOf(p, "contributor", "Team");
      const before = new Set((await grantsOf(p.accountId)).map((g) => g.grantId));
      const done = await decide(p, await allowPage(p, id), { space: team });
      const code = new URL(refreshTarget(await done.text())!).searchParams.get("code")!;
      const grantId = (await grantsOf(p.accountId)).find((g) => !before.has(g.grantId))!.grantId;
      expect(await rowOf(grantId)).toBe(team);
      const answer = await worker.fetch(
        new Request(`${APP}/oauth/token`, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: LOOPBACK, client_id: id, code_verifier: "v".repeat(43), resource: RESOURCE }).toString(),
        }) as never,
        baseEnv,
      );
      const token = ((await answer.json()) as { access_token: string }).access_token;
      const published = await worker.fetch(
        new Request(RESOURCE, {
          method: "POST",
          headers: headers(token, { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }),
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "publish_artifact", arguments: { title: "Plan", html: `<!doctype html>${META}<p>x</p>` } } }),
        }) as never,
        baseEnv,
      );
      const text = await published.text();
      const result = JSON.parse(text.startsWith("{") ? text : /^data: ([^\r\n]*)/m.exec(text)![1]!).result;
      expect(result.structuredContent.space).toEqual({ id: team, name: "Team" });
    });

    it("on a reconnect the carried default is preselected, sending the form as it is keeps it, and \"Your own pages\" clears it", async () => {
      const p = await person();
      const id = client();
      const team = await spaceOf(p, "contributor", "Team");
      const other = await spaceOf(p, "admin", "Alpha");
      // A first Allow: nothing is preselected but the first option, the person's own pages.
      expect(chosenOf((await allowPage(p, id)).html)).toBe("personal");
      const first = await allowWith(p, id, team);
      const page = await allowPage(p, id);
      expect(chosenOf(page.html)).toBe(team);
      // Another client has no default to carry.
      expect(chosenOf((await allowPage(p, client())).html)).toBe("personal");
      const second = await allowWith(p, id, chosenOf(page.html));
      expect(await rowOf(second)).toBe(team);
      const third = await allowWith(p, id, "personal");
      expect(await rowOf(third)).toBeNull();
      const fourth = await allowWith(p, id, other);
      expect(await rowOf(fourth)).toBe(other);
      expect(await rowOf(first)).toBe(team);
    });

    it("a default the person may no longer publish to is not preselected, and the field left out still carries it", async () => {
      const p = await person();
      const id = client();
      const team = await spaceOf(p, "contributor", "Team");
      await spaceOf(p, "admin", "Alpha");
      await allowWith(p, id, team);
      await DB.prepare("UPDATE space_members SET role = 'viewer' WHERE space_id = ? AND account_id = ?").bind(team, p.accountId).run();
      expect(chosenOf((await allowPage(p, id)).html)).toBe("personal");
      // An old open page, or one with no control: no `space` field, so the carry of T-0231.
      expect(await rowOf(await allowWith(p, id))).toBe(team);
    });

    it("a forged value sets nothing and carries nothing, and the Allow answers as for any other", async () => {
      const p = await person();
      const team = await spaceOf(p, "contributor", "Team");
      const viewed = await spaceOf(p, "viewer", "Viewed");
      const strange = await spaceOf(p, null, "Strangers");
      const stranger = await person();
      for (const forged of [viewed, strange, crypto.randomUUID(), stranger.accountId, p.accountId, "junk", "", "x".repeat(500)]) {
        const id = client();
        // The client has a default already, so that a forged value is seen to carry nothing as well.
        await insert(p.accountId, "agent", await allowWith(p, id), team);
        expect(await rowOf(await allowWith(p, id, forged)), forged).toBeNull();
      }
    });

    const REPLACES = "<p>You already allow this agent. Allowing again replaces that connection: the old one stops working.</p>";
    const LOST = "The old connection's default space can no longer be used";

    it("says it replaces a connection only when this account already allows this client (T-0233)", async () => {
      const [p, other] = [await person(), await person()];
      const id = client();
      // Another account's grant of the same client, and this account's grant of another one.
      await allowWith(other, id);
      await allowWith(p, client());
      expect((await allowPage(p, id)).html).not.toContain("You already allow");
      await allowWith(p, id);
      const page = await allowPage(p, id);
      expect(page.html).toContain(REPLACES);
      expect(page.html).not.toContain(LOST);
    });

    it("says an old default cannot be used, names no space, and Allow as the form stands leaves none (T-0233)", async () => {
      const p = await person();
      const id = client();
      const team = await spaceOf(p, "contributor", "Old team");
      await spaceOf(p, "admin", "Alpha");
      await allowWith(p, id, team);
      expect((await allowPage(p, id)).html).not.toContain(LOST);
      await DB.prepare("DELETE FROM space_members WHERE space_id = ? AND account_id = ?").bind(team, p.accountId).run();
      const page = await allowPage(p, id);
      expect(page.html).toContain(`<p class="note">${LOST}, so new pages go to your own pages unless you choose a space.</p>`);
      expect(page.html).not.toContain("Old team");
      expect(chosenOf(page.html)).toBe("personal");
      expect(await rowOf(await allowWith(p, id, chosenOf(page.html)))).toBeNull();
    });

    it("with no space to publish in, an unusable default is not carried: the form itself says personal (T-0233)", async () => {
      const p = await person();
      const id = client();
      const team = await spaceOf(p, "contributor", "Old team");
      await allowWith(p, id, team);
      await DB.prepare("UPDATE space_members SET role = 'viewer' WHERE space_id = ? AND account_id = ?").bind(team, p.accountId).run();
      const page = await allowPage(p, id);
      expect(page.html).not.toContain("<select");
      expect(page.html).toContain(`<p class="note">${LOST}, so new pages will go to your own pages.</p>`);
      expect(page.html).not.toContain("Old team");
      const hidden = /<input type="hidden" name="space" value="([^"]*)">/.exec(page.html)?.[1];
      expect(hidden).toBe("personal");
      expect(await rowOf(await allowWith(p, id, hidden))).toBeNull();
    });

    /** The real bindings, but a statement whose text holds `part` fails. */
    const withFailing = (part: string) =>
      ({
        ...baseEnv,
        DB: new Proxy(baseEnv.DB, {
          get(target, name) {
            if (name === "prepare") return (sql: string) => { if (sql.includes(part)) throw new Error("D1 is not answering"); return target.prepare(sql); };
            const value = Reflect.get(target, name) as unknown;
            return typeof value === "function" ? (value as (...a: unknown[]) => unknown).bind(target) : value;
          },
        }),
      }) as typeof baseEnv;

    for (const [what, part] of [["the spaces", "SELECT sp.id AS id, sp.name AS name, sm.role AS role"], ["the carried default", "SELECT space_id FROM agent_default_space WHERE account_id = ?1"]] as const) {
      it(`still shows the page, with no control, when ${what} cannot be read; Allow then carries as with no field (T-0233)`, async () => {
        const p = await person();
        const id = client();
        const team = await spaceOf(p, "contributor", "Team");
        await allowWith(p, id, team);
        const failing = withFailing(part);
        const page = await allowPage(p, id, {}, failing);
        expect(page.response.status).toBe(200);
        expect(page.html).toContain(REPLACES);
        expect(page.html).toContain("It publishes to your own pages and your spaces");
        expect(page.html).not.toMatch(/name="space"/);
        expect(page.html).not.toContain(LOST);
        const before = new Set((await grantsOf(p.accountId)).map((g) => g.grantId));
        expect((await decide(p, page, {}, failing)).status).toBe(200);
        const made = (await grantsOf(p.accountId)).find((g) => !before.has(g.grantId))!;
        expect(await rowOf(made.grantId)).toBe(team);
      });
    }

    it("nothing in the authorize address preselects or sets a space", async () => {
      const p = await person();
      const team = await spaceOf(p, "contributor", "Team");
      const id = client();
      const page = await allowPage(p, id, { space: team, default_space: team, state: team });
      expect(chosenOf(page.html)).toBe("personal");
      expect((await decide(p, page, { space: chosenOf(page.html)! })).status).toBe(200);
      expect(await agentRows()).toEqual([]);
    });

    it("Deny, a refused form and a held session set nothing", async () => {
      const p = await person();
      const team = await spaceOf(p, "contributor", "Team");
      const id = client();
      expect((await decide(p, await allowPage(p, id), { decision: "deny", space: team })).status).toBe(200);
      expect((await decide(p, await allowPage(p, id), { csrf: "wrong", space: team })).status).toBe(403);
      expect((await decide(p, await allowPage(p, id), { origin: "https://evil.example", space: team })).status).toBe(403);
      await DB.prepare("UPDATE accounts SET email_joined_at = ? WHERE id = ?").bind(new Date(Date.now() - 60_000).toISOString(), p.accountId).run();
      await DB.prepare("UPDATE identities SET created_at = ? WHERE account_id = ?").bind(new Date().toISOString(), p.accountId).run();
      const page = await allowPage(p, id);
      expect((await decide(p, page, { space: team })).status).toBe(403);
      expect(await grantsOf(p.accountId)).toEqual([]);
      expect(await agentRows()).toEqual([]);
    });
  });

  it("a publish with no space through the new connection lands in the space; the old grant's row stays and a key's row is untouched", async () => {
    const p = await person();
    const id = client();
    const team = await space(p);
    const first = await connect(p, id);
    // A first Allow of a client has no default.
    expect(await rows()).toEqual([]);
    expect((await first.call("set_default_space", { space: team })).result.isError).toBe(false);
    await insert(p.accountId, "key", "a-key", team);
    const [before] = (await rows()).filter((r) => r.kind === "agent");
    const second = await connect(p, id);
    expect(second.grantId).not.toBe(first.grantId);
    const after = await rows();
    expect(after).toHaveLength(3);
    expect(after).toEqual(expect.arrayContaining([before!, { ...before!, id: second.grantId }, { account: p.accountId, kind: "key", id: "a-key", space: team, at: expect.any(String) }]));
    expect((await second.publish()).structuredContent.space).toEqual({ id: team, name: "Team" });
    expect((await first.call("whoami", {})).status).toBe(401);
  });

  it("an Allow whose code was never used still hands the default on to the next Allow", async () => {
    const p = await person();
    const id = client();
    const team = await space(p);
    const first = await allow(p, id);
    await insert(p.accountId, "agent", first.grantId, team);
    const unused = await allow(p, id);
    expect((await rows()).map((r) => r.id).sort()).toEqual([first.grantId, unused.grantId].sort());
    const third = await connect(p, id);
    expect((await rows()).map((r) => r.id).sort()).toEqual([first.grantId, unused.grantId, third.grantId].sort());
    expect((await third.publish()).structuredContent.space).toEqual({ id: team, name: "Team" });
  });

  it("when several replaced grants have a default, the one set last is taken", async () => {
    const p = await person();
    const id = client();
    const api = authorizationServer(baseEnv).getOAuthApi(baseEnv);
    // Two grants of one client, as only a failed revoke would leave them.
    for (let i = 0; i < 2; i++) {
      const request = await api.parseAuthRequest(new Request(`${APP}/authorize?${await query(id)}`));
      await api.completeAuthorization({ request, userId: p.accountId, metadata: { clientName: "Old" }, scope: [], props: {}, revokeExistingGrants: false });
    }
    const old = (await grantsOf(p.accountId)).map((g) => g.grantId).sort();
    expect(old).toHaveLength(2);
    const [older, newer] = [await space(p, "Older"), await space(p, "Newer")];
    // The later one has the id that sorts last, so that only `set_at` can pick it.
    await insert(p.accountId, "agent", old[0]!, older, "2026-01-01T00:00:00.000Z");
    await insert(p.accountId, "agent", old[1]!, newer, "2026-02-01T00:00:00.000Z");
    const made = await allow(p, id);
    expect((await rows()).filter((r) => r.id === made.grantId)).toEqual([{ account: p.accountId, kind: "agent", id: made.grantId, space: newer, at: "2026-02-01T00:00:00.000Z" }]);
    expect(await rows()).toHaveLength(3);
  });

  it("a different client, another account and a client revoked on Access start with none", async () => {
    const [p, other] = [await person(), await person()];
    const id = client("Mine");
    const team = await space(p);
    const first = await allow(p, id);
    await insert(p.accountId, "agent", first.grantId, team);
    const mine = await rows();
    await allow(p, client("Different"));
    await allow(other, id);
    expect(await rows()).toEqual(mine);
    const revoked = await worker.fetch(new Request(`${APP}/_api/agents/revoke`, { method: "POST", headers: { Cookie: sessionCookie(p), Origin: APP, "Content-Type": "application/json" }, body: JSON.stringify({ csrf: p.csrf, agentId: first.grantId }) }) as never, baseEnv);
    expect(revoked.status).toBe(200);
    await allow(p, id);
    expect(await rows()).toEqual([]);
  });

  it("the same grant id under another account carries nothing", async () => {
    const [p, other] = [await person(), await person()];
    const team = await space(p);
    const [held, fresh] = ["a".repeat(16), "b".repeat(16)];
    await insert(p.accountId, "agent", held, team);
    const before = await rows();
    const done = await carryAgentDefaultSpace({ accountId: other.accountId, agentId: fresh, replace: [held] }, { store: artifactStore(baseEnv) });
    expect(done.ok).toBe(true);
    expect(await rows()).toEqual(before);
  });

  it("a default carried to a space the person has left refuses the publish as unusable", async () => {
    const p = await person();
    const id = client();
    const team = await space(p);
    const first = await allow(p, id);
    await insert(p.accountId, "agent", first.grantId, team);
    await DB.prepare("DELETE FROM space_members WHERE space_id = ?").bind(team).run();
    const second = await connect(p, id);
    expect((await rows()).map((r) => r.id).sort()).toEqual([first.grantId, second.grantId].sort());
    const refused = await second.publish();
    expect(refused.isError).toBe(true);
    expect(refused.structuredContent.error).toEqual({ code: "refused", message: DEFAULT_UNUSABLE });
    expect((await DB.prepare("SELECT COUNT(*) AS n FROM space_members WHERE space_id = ?").bind(team).first<{ n: number }>())!.n).toBe(0);
  });

  it("when the carry fails, the Allow still succeeds and the new grant has no default", async () => {
    const p = await person();
    const id = client();
    const team = await space(p);
    const first = await allow(p, id);
    await insert(p.accountId, "agent", first.grantId, team);
    const before = await rows();
    await DB.prepare("CREATE TRIGGER no_carry BEFORE INSERT ON agent_default_space BEGIN SELECT RAISE(ABORT, 'no'); END").run();
    try {
      const second = await connect(p, id);
      expect(await rows()).toEqual(before);
      expect((await second.publish()).structuredContent.space).toBeNull();
    } finally {
      await DB.prepare("DROP TRIGGER no_carry").run();
    }
  });
});

describe("an Allow cannot be forged, replayed or made for another person", () => {
  it("makes no grant without the form token, with a wrong one, with another origin, without Origin, or as another type", async () => {
    const p = await person();
    const page = await allowPage(p, client());
    const refused = [
      await decide(p, page, { csrf: null }),
      await decide(p, page, { csrf: "0".repeat(64) }),
      await decide(p, page, { origin: "https://speck.page" }),
      await decide(p, page, { origin: "null" }),
      await decide(p, page, { origin: null }),
      await decide(p, page, { type: "text/plain" }),
      await decide(p, page, { decision: "maybe" }),
      await decide(p, page, { handle: null }),
    ];
    expect(refused.map((r) => r.status)).toEqual(Array(8).fill(403));
    expect(await grantsOf(p.accountId)).toEqual([]);
    // The page was not spent by any of that: the right form still works.
    expect((await decide(p, page)).status).toBe(200);
    expect(await grantsOf(p.accountId)).toHaveLength(1);
  });

  it("makes no grant with no session, another person's session, or without the library's browser-bound cookie", async () => {
    const p = await person();
    const other = await person();
    const page = await allowPage(p, client());
    expect((await decide(p, page, { cookies: page.cookies.filter((c) => !c.startsWith("__Host-session")) })).status).toBe(403);
    // The other person's session with this person's form token: refused. With their own token but this page's handle and cookie: the page is not theirs to spend.
    expect((await decide(p, page, { cookies: [sessionCookie(other), ...page.cookies.slice(1)] })).status).toBe(403);
    const asOther = await decide(other, page, { cookies: [sessionCookie(other), ...page.cookies.slice(1)] });
    // The browser-bound cookie is the same, so this is the same browser: the grant is the session's person's, never the page's first viewer's.
    expect(asOther.status).toBe(200);
    expect(await grantsOf(p.accountId)).toEqual([]);
    expect(await grantsOf(other.accountId)).toHaveLength(1);
    const second = await allowPage(p, client());
    expect((await decide(p, second, { cookies: [sessionCookie(p)] })).status).toBe(400);
    expect((await decide(p, second, { handle: "A".repeat(43) })).status).toBe(400);
    expect(await grantsOf(p.accountId)).toEqual([]);
  });

  it("allows the request stored when the page was shown, whatever else the form says", async () => {
    const p = await person();
    const id = client("Stored");
    const page = await allowPage(p, id);
    const form = new URLSearchParams({ csrf: p.csrf, handle: page.handle, decision: "approve", client_id: client("Other"), redirect_uri: "https://evil.example/cb", scope: "x" });
    const done = await app("/authorize", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: APP }, body: form.toString(), cookies: page.cookies });
    const target = new URL(refreshTarget(await done.text())!);
    expect(target.origin).toBe("http://127.0.0.1:8123");
    const [grant] = await grantsOf(p.accountId);
    expect(grant).toMatchObject({ clientId: id, metadata: { clientName: "Stored" } });
    // The grant's props carry the allowed agent's name too (nothing reads it yet): seen in the props of the token it issues.
    const code = target.searchParams.get("code")!;
    const exchanged = await worker.fetch(
      new Request(`${APP}/oauth/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: LOOPBACK, client_id: id, code_verifier: "v".repeat(43), resource: RESOURCE }).toString(),
      }) as never,
      baseEnv,
    );
    expect(exchanged.status).toBe(200);
    const { access_token } = (await exchanged.json()) as { access_token: string };
    const unwrapped = await authorizationServer(baseEnv).getOAuthApi(baseEnv).unwrapToken(access_token);
    expect(unwrapped?.grant.props).toEqual({ clientName: "Stored" });
    // T-0095 reads that name: a comment this agent leaves is labelled "via Stored" (the grant's props, through the real Allow).
    const call = async (name: string, args: object) => {
      const r = await worker.fetch(
        new Request(`${APP}/mcp`, {
          method: "POST",
          headers: headers(access_token, { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }),
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
        }) as never,
        baseEnv,
      );
      const text = await r.text();
      const result = JSON.parse(text.startsWith("{") ? text : /^data: ([^\r\n]*)/m.exec(text)![1]!).result;
      expect(result.isError, text).toBe(false);
      return result.structuredContent ?? JSON.parse(result.content[0].text);
    };
    const made = await call("publish_artifact", { title: "t", html: "<!doctype html><html><head><title>t</title><meta name=\"description\" content=\"d\"><meta property=\"og:title\" content=\"t\"><meta property=\"og:description\" content=\"d\"></head><body><p>hi</p></body></html>" });
    await call("add_comment", { artifactId: made.artifactId, version: 1, text: "from the allowed agent" });
    const listed = await call("list_comments", { artifactId: made.artifactId });
    expect(listed.threads[0].comments[0]).toMatchObject({ via: "oauth", viaName: "Stored" });
  });

  it("makes no grant for a suspended account", async () => {
    const p = await person();
    const page = await allowPage(p, client());
    const suspended = await worker.fetch(new Request(`https://spectral-api.example.workers.dev/v1/accounts/${p.accountId}/suspend`, { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" }) as never, baseEnv);
    expect(suspended.status).toBe(200);
    const done = await decide(p, page);
    expect(done.status).toBe(403);
    expect(await grantsOf(p.accountId)).toEqual([]);
    expect(await done.text()).not.toContain("code=");
  });

  it("makes no grant for an account that has 10 other agents; the page says to revoke one; a repeat of a known client still works", async () => {
    const p = await person();
    const known = client("Known");
    expect((await decide(p, await allowPage(p, known))).status).toBe(200);
    for (let i = 0; i < 9; i++) expect((await decide(p, await allowPage(p, client(`Agent ${i}`)))).status).toBe(200);
    expect(await grantsOf(p.accountId)).toHaveLength(10);
    const eleventh = await decide(p, await allowPage(p, client("Eleventh")));
    expect(eleventh.status).toBe(409);
    const text = await eleventh.text();
    expect(text).toContain("Revoke one under");
    expect(text).toContain("10 minutes");
    expect(refreshTarget(text)).toBeUndefined();
    expect(eleventh.headers.get("location")).toBeNull();
    expect(await grantsOf(p.accountId)).toHaveLength(10);
    expect((await decide(p, await allowPage(p, known))).status).toBe(200);
    expect(await grantsOf(p.accountId)).toHaveLength(10);
  });

  it("makes no grant when the grants cannot be read: a refusal, not a redirect", async () => {
    const p = await person();
    const { env } = withKv(["list"]);
    const page = await allowPage(p, client(), {}, env);
    const done = await decide(p, page, {}, env);
    expect(done.status).toBe(503);
    expect(refreshTarget(await done.text())).toBeUndefined();
    expect(await grantsOf(p.accountId)).toEqual([]);
  });
});

describe("a request that cannot be trusted is shown on our page and goes nowhere", () => {
  it("an unknown client, a wrong redirect address, a missing challenge: our error page, no redirect, no cookie", async () => {
    const p = await person();
    const known = client();
    for (const q of [
      await query("https://client.example/not-there.json"),
      await query("not-a-client"),
      await query(known, { redirect_uri: "https://evil.example/cb" }),
      await query(known, { redirect_uri: "http://127.0.0.1:8123/other" }),
      "",
    ]) {
      for (const who of [null, p]) {
        const response = await app(`/authorize?${q}`, { headers: same, cookies: who ? [sessionCookie(who)] : [] });
        expect(response.status, q).toBe(400);
        expect(response.headers.get("location")).toBeNull();
        expect(response.headers.getSetCookie()).toEqual([]);
        expect(await response.text()).toContain("This cannot be allowed");
      }
    }
  });

  it("a client whose document cannot be fetched is our error page too", async () => {
    const response = await app(`/authorize?${await query("https://nowhere.example/doc.json")}`, { headers: same });
    expect(response.status).toBe(400);
    expect(response.headers.get("location")).toBeNull();
  });

  it("a request that fails after the redirect address was checked is our error page too: no redirect, signed in or not", async () => {
    const p = await person();
    const id = client();
    for (const who of [null, p]) {
      const response = await app(`/authorize?${await query(id, { response_type: "token" })}`, { headers: same, cookies: who ? [sessionCookie(who)] : [] });
      expect(response.status).toBe(400);
      expect(response.headers.get("location")).toBeNull();
      expect(response.headers.getSetCookie()).toEqual([]);
      const page = await response.text();
      expect(page).toContain("This cannot be allowed");
      expect(page).not.toMatch(/http-equiv="refresh"/i);
    }
  });
});

describe("signed out: the hop, and the query kept for after sign-in", () => {
  it("a request from another site gets one page that refreshes to the same request, once; nothing is read from KV", async () => {
    const { env, operations } = withKv();
    const q = await query(client());
    const hop = await app(`/authorize?${q}`, { headers: { "Sec-Fetch-Site": "cross-site" } }, env);
    const html = await hop.text();
    expect(hop.status).toBe(200);
    expect(html).not.toMatch(/<script/i);
    const target = refreshTarget(html)!;
    expect(target.startsWith("/authorize?")).toBe(true);
    expect(new URLSearchParams(target.split("?")[1]).get("_hop")).toBe("1");
    expect(new URLSearchParams(target.split("?")[1]).get("client_id")).toBe(new URLSearchParams(q).get("client_id"));
    expect(operations).toEqual([]);
    // A browser that sends no Sec-Fetch-Site gets the same hop, and the request with the marker is answered, never hopped again.
    expect(refreshTarget(await (await app(`/authorize?${q}`, {}, env)).text())).toBe(target);
    const next = await app(target, {}, env);
    expect(refreshTarget(await next.text())).toBeUndefined();
    expect(next.status).toBe(200);
  });

  it("shows who asks and a sign-in link, keeps the query in a __Host-authorize cookie, and writes nothing to KV", async () => {
    const { env, operations } = withKv();
    const q = await query(client("Claude Test"));
    const response = await app(`/authorize?${q}`, { headers: same }, env);
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain("<strong>client.example</strong>, which calls itself <strong>Claude Test</strong>");
    expect(html).toMatch(/href="\/auth\/github"><svg class="mark [^>]*>.*<\/svg>Continue with GitHub<\/a>/);
    expect(html).not.toContain('name="handle"');
    const [line] = response.headers.getSetCookie();
    expect(line).toMatch(/^__Host-authorize=[A-Za-z0-9_-]+; Max-Age=600; Path=\/; Secure; HttpOnly; SameSite=Lax$/);
    expect(line!.length).toBeLessThan(2048);
    const kept = atob(line!.split(";")[0]!.split("=")[1]!.replaceAll("-", "+").replaceAll("_", "/"));
    expect(new URLSearchParams(kept).get("client_id")).toBe(new URLSearchParams(q).get("client_id"));
    expect(kept).not.toContain("_hop");
    expect(operations.filter((o) => o !== "get")).toEqual([]);
  });

  it("a request too large to keep is refused, not cut", async () => {
    const response = await app(`/authorize?${await query(client(), { state: "s".repeat(1600) })}`, { headers: same });
    expect(response.status).toBe(400);
    expect(response.headers.getSetCookie()).toEqual([]);
  });
});

describe("signing in with the query kept hands back to /authorize, and only there", () => {
  const authorizeCookie = (value: string) => `__Host-authorize=${value}`;
  const encode = (text: string) => btoa(text).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  async function callback(cookies: string[], e = baseEnv) {
    const start = await app("/auth/github", {}, e);
    const state = new URL(start.headers.get("location")!).searchParams.get("state")!;
    return app(`/auth/github/callback?code=abc123&state=${state}`, { cookies: [`__Host-oauth-state=${state}`, ...cookies] }, e);
  }

  it("sends the browser to /authorize with the query the page kept, checked again there, and clears the cookie", async () => {
    const id = client();
    const q = await query(id);
    const done = await callback([authorizeCookie(encode(q))]);
    const html = await done.text();
    expect(refreshTarget(html)).toBe(`/authorize?${q}`.replaceAll("&amp;", "&"));
    expect(html).toContain(`href="/authorize?${q.replaceAll("&", "&amp;")}">Continue</a>`);
    expect(done.headers.getSetCookie().some((c) => c.startsWith("__Host-authorize=;") && /Max-Age=0/.test(c))).toBe(true);
    // The query is checked from the start when it comes back: with the new session the Allow page is shown.
    const session = done.headers.getSetCookie().find((c) => c.startsWith("__Host-session="))!.split(";")[0]!;
    const page = await app(`/authorize?${q}`, { headers: same, cookies: [session] });
    expect(await page.text()).toContain('name="handle"');
  });

  it("whatever the cookie holds, the target is /authorize on this host, or /pages; it cannot point elsewhere", async () => {
    for (const value of ["//evil.example/x", "https://evil.example/", "x=1\"><script>", "..%2F..%2F", "a;b,c"]) {
      const html = await (await callback([authorizeCookie(encode(value))])).text();
      const target = refreshTarget(html)!;
      expect(target.startsWith("/authorize?"), value).toBe(true);
      expect(target.startsWith("//")).toBe(false);
      expect(html).not.toMatch(/<script/i);
    }
    for (const raw of ["!!!notbase64", encode("has space"), encode("a".repeat(1600)), encode("")]) {
      expect(refreshTarget(await (await callback([authorizeCookie(raw)])).text()), raw).toBe("/pages");
    }
  });

  it("brings the person back to a page's own address after sign-in (R-0020 S12): exactly page=<uuid>, to exactly /pages/<uuid>, and nothing else", async () => {
    const id = "01a27cc6-8a49-7681-adac-468b80dd13f5";
    const done = await callback([authorizeCookie(encode(`page=${id}`))]);
    const html = await done.text();
    expect(refreshTarget(html)).toBe(`/pages/${id}`);
    expect(done.headers.getSetCookie().some((c) => c.startsWith("__Host-authorize=;") && /Max-Age=0/.test(c))).toBe(true);
    // Any other text that starts like it is a query for /authorize, as it always was: it never becomes an address of the page route.
    for (const value of [`page=${id}&x=1`, `page=${id.toUpperCase()}`, `page=../../${id}`, `page=//evil.example/${id}`, `xpage=${id}`]) {
      const target = refreshTarget(await (await callback([authorizeCookie(encode(value))])).text())!;
      expect(target.startsWith("/authorize?"), value).toBe(true);
    }
    expect(refreshTarget(await (await callback([authorizeCookie(encode(`page=${id}\n`))])).text())).toBe("/pages");
  });

  it("brings the person back to a space's own screen after sign-in (T-0221): exactly space=<uuid>, to exactly /spaces/<uuid>, and nothing else", async () => {
    const id = "01a27cc6-8a49-4681-adac-468b80dd13f5";
    expect(refreshTarget(await (await callback([authorizeCookie(encode(`space=${id}`))])).text())).toBe(`/spaces/${id}`);
    for (const value of [`space=${id}&x=1`, `space=${id.toUpperCase()}`, `space=../../${id}`, `space=//evil.example/${id}`]) {
      const target = refreshTarget(await (await callback([authorizeCookie(encode(value))])).text())!;
      expect(target.startsWith("/authorize?"), value).toBe(true);
    }
  });

  it("brings the person back to a link's way into the app after sign-in (T-0250): exactly open=<linkId>, to exactly /open/<linkId>, and nothing else", async () => {
    const id = "0123456789abcdefghjkmnpqrs";
    expect(refreshTarget(await (await callback([authorizeCookie(encode(`open=${id}`))])).text())).toBe(`/open/${id}`);
    for (const value of [`open=${id}&x=1`, `open=${id.toUpperCase()}`, `open=${id}0`, `open=../../${id}`, `open=//evil.example/${id}`, "open=https://evil.example/", `xopen=${id}`]) {
      const target = refreshTarget(await (await callback([authorizeCookie(encode(value))])).text())!;
      expect(target.startsWith("/authorize?"), value).toBe(true);
    }
  });

  it("brings the person back to a domain home's Sign in after sign-in (T-0273): exactly domain=<stored host name>, to exactly /pages?domain=<it>, and nothing else", async () => {
    expect(refreshTarget(await (await callback([authorizeCookie(encode("domain=pages.example.com"))])).text())).toBe("/pages?domain=pages.example.com");
    for (const value of ["domain=pages.example.com&x=1", "domain=Pages.Example.com", "domain=pages.example.com.", "domain=pages.example.com/x", "domain=//evil.example", "domain=https://evil.example", "domain=localhost", "domain=192.0.2.1", "xdomain=pages.example.com"]) {
      const target = refreshTarget(await (await callback([authorizeCookie(encode(value))])).text())!;
      expect(target.startsWith("/authorize?"), value).toBe(true);
    }
  });

  it("brings the person back to an invite after sign-in (T-0168, R-0020 S12): exactly invite=<64 hex>, to exactly /invite/<64 hex>, and nothing else", async () => {
    const secret = "ab".repeat(32);
    const done = await callback([authorizeCookie(encode(`invite=${secret}`))]);
    expect(refreshTarget(await done.text())).toBe(`/invite/${secret}`);
    expect(done.headers.getSetCookie().some((c) => c.startsWith("__Host-authorize=;") && /Max-Age=0/.test(c))).toBe(true);
    // Any other text that starts like it is a query for /authorize, as it always was: it never becomes an invite address.
    for (const value of [`invite=${secret}&x=1`, `invite=${secret.toUpperCase()}`, `invite=${secret.slice(2)}`, `invite=${secret}0`, `invite=//evil.example/${secret}`, `xinvite=${secret}`, `invite=${secret}\n`]) {
      const target = refreshTarget(await (await callback([authorizeCookie(encode(value))])).text())!;
      expect(target.startsWith("/authorize?") || target === "/pages", value).toBe(true);
    }
  });

  it("an answer that sets a new session cookie is not given the old one again, though the old session is inside the renewal window (T-0123)", async () => {
    const old = await person();
    await baseEnv.DB.prepare("UPDATE sessions SET expires_at = ? WHERE account_id = ?").bind(new Date(Date.now() + 5 * 86_400_000).toISOString(), old.accountId).run();
    const done = await callback([sessionCookie(old)]);
    const sessions = done.headers.getSetCookie().filter((c) => c.startsWith("__Host-session="));
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).not.toContain(old.token);
  });

  it("with no such cookie the sign-in page hands over to /pages, and shows the skeleton of the app (T-0125)", async () => {
    const html = await (await callback([])).text();
    // The whole page, byte for byte: the same as the page the app builds for this title and target (a stray extra link would show).
    expect(html).toBe(await waitingPage("Signing you in", "/pages").text());
    expect(html).toContain(`<meta http-equiv="refresh" content="0;url=/pages"><title>Signing you in</title>`);
    expect(html).toContain(`<main class="wait">\n<div class="sk sk-shell sk-pages" aria-busy="true">`);
    expect(html).not.toContain("/authorize");
    expect(html).toContain(`<p class="later"><a class="button" href="/pages">Continue</a></p>`);
    expect(html).not.toMatch(/<h1|<script/i);
  });
});
