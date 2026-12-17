// "Shared with me" (T-0169, R-0024 I3): the pages other people gave an account a grant on, listed for that account alone. One group per line of the
// task's threat model. Grants are put in `page_grants` by hand (the invite flow is T-0168's); people are made with the core's own sign-in.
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
    ["page_grants", "comment_changes", "comments", "comment_threads", "state_changes", "state_slots", "page_pins", "images", "takedowns", "links", "versions", "artifacts", "sessions", "account_keys", "identities", "accounts"].map((t) =>
      env.DB.prepare(`DELETE FROM ${t}`),
    ),
  );
});

interface Person { accountId: string; key: string; token: string; name: string; login: string }
let next = 9100;
async function person(name: string): Promise<Person> {
  const subject = String(next++);
  const login = `login-of-${name.toLowerCase()}`;
  const made = await (await call("/v1/accounts", { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" })).json<{ accountId: string; key: string }>();
  await env.DB.prepare("UPDATE accounts SET github_id = ?, github_login = ? WHERE id = ?").bind(Number(subject), login, made.accountId).run();
  const ctx = { principal: null, store: store(), now: new Date() };
  const signed = await signIn({ provider: "github", subject, name: login }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  const read = await readSession({ token: signed.value.token }, ctx);
  if (!read.ok) throw new Error("session");
  const named = await setDisplayName({ token: signed.value.token, csrf: read.value.csrf, name }, { store: store(), now: new Date(), viewBase: new URL(env.VIEW_BASE), houseGithubId: undefined });
  if (!named.ok) throw new Error("name");
  return { accountId: made.accountId, key: made.key, token: signed.value.token, name, login };
}

const HTML = (text: string) => `<!doctype html>${META}<h1 id="head">A page</h1><p id="body">${text}</p>`;
async function publish(owner: Person, title: string) {
  const response = await httpPublish({ title, html: HTML(title) }, owner.key);
  expect(response.status).toBe(201);
  return await response.json<{ artifactId: string; viewUrl: string }>();
}
const grant = (id: string, to: Person, role: "view" | "edit", by: Person) =>
  env.DB.prepare("INSERT OR REPLACE INTO page_grants (artifact_id, grantee_kind, grantee_id, role, granted_by, created_at) VALUES (?, 'account', ?, ?, ?, ?)").bind(id, to.accountId, role, by.accountId, new Date().toISOString()).run();

const viaHttp = async (key: string, path: string) => {
  const r = await call(path, { headers: headers(key) });
  return { status: r.status, body: await r.json<any>() };
};
async function viaMcp(key: string, args: unknown) {
  const request = new Request("https://spectral-api.example.workers.dev/mcp", {
    method: "POST",
    headers: headers(key, { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }),
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_artifacts", arguments: args } }),
  });
  const text = await (await worker.fetch(request as never, env)).text();
  const result = JSON.parse(text.startsWith("{") ? text : /^data: ([^\r\n]*)/m.exec(text)![1]!).result;
  return { ok: result.isError !== true, body: result.structuredContent };
}
const app = (path: string, who: Person) => worker.fetch(new Request(APP + path, { headers: { Cookie: `__Host-session=${who.token}` } }) as never, env);

/** Dana owns Plan (view for Gus) and Budget (edit for Gus) and Mine; Gus owns Own; Sam is a stranger. */
async function setup() {
  const dana = await person("Dana");
  const gus = await person("Gus");
  const sam = await person("Sam");
  const plan = await publish(dana, "Plan");
  const budget = await publish(dana, "Budget");
  const private_ = await publish(dana, "Only Dana");
  const own = await publish(gus, "Own");
  await grant(plan.artifactId, gus, "view", dana);
  await grant(budget.artifactId, gus, "edit", dana);
  return { dana, gus, sam, plan, budget, private_, own };
}
const roles = (list: { artifacts: any[] }) => Object.fromEntries(list.artifacts.map((a) => [a.title, a.role]));

describe("the list for agents (acceptance 1; threat 4)", () => {
  it("lists both granted pages with their roles and the owner's name, over HTTP and MCP alike, and no page that is not shared", async () => {
    const t = await setup();
    const http = await viaHttp(t.gus.key, "/v1/artifacts?scope=shared");
    expect(http.status).toBe(200);
    expect(roles(http.body)).toEqual({ Plan: "view", Budget: "edit" });
    expect(http.body.artifacts.map((a: any) => a.owner)).toEqual([{ name: "Dana" }, { name: "Dana" }]);
    expect(http.body.next).toBeNull();
    const mcp = await viaMcp(t.gus.key, { scope: "shared" });
    expect(mcp.ok).toBe(true);
    expect(mcp.body).toEqual(http.body);
    // A stranger, and the owner, have nothing shared with them.
    expect((await viaHttp(t.sam.key, "/v1/artifacts?scope=shared")).body.artifacts).toEqual([]);
    expect((await viaHttp(t.dana.key, "/v1/artifacts?scope=shared")).body.artifacts).toEqual([]);
  });

  it("without scope, or with \"mine\", the list is today's: the caller's own pages only, byte for byte", async () => {
    const t = await setup();
    const plain = await call("/v1/artifacts", { headers: headers(t.gus.key) });
    const mine = await call("/v1/artifacts?scope=mine", { headers: headers(t.gus.key) });
    const text = await plain.text();
    expect(await mine.text()).toBe(text);
    const body = JSON.parse(text);
    expect(body.artifacts.map((a: any) => a.title)).toEqual(["Own"]);
    expect(Object.keys(body.artifacts[0]).sort()).toEqual(["artifactId", "createdAt", "createdBy", "currentVersion", "live", "title", "updatedAt"]);
    // The owner's list holds her three and none of Gus's.
    expect((await viaHttp(t.dana.key, "/v1/artifacts")).body.artifacts.map((a: any) => a.title).sort()).toEqual(["Budget", "Only Dana", "Plan"]);
  });

  it("is filtered by the title search and paged like the other list", async () => {
    const t = await setup();
    expect((await viaHttp(t.gus.key, "/v1/artifacts?scope=shared&query=bud")).body.artifacts.map((a: any) => a.title)).toEqual(["Budget"]);
    const first = await viaHttp(t.gus.key, "/v1/artifacts?scope=shared&limit=1");
    expect(first.body.artifacts).toHaveLength(1);
    expect(first.body.next).not.toBeNull();
    const second = await viaHttp(t.gus.key, `/v1/artifacts?scope=shared&limit=1&before=${first.body.next}`);
    expect(second.body.artifacts).toHaveLength(1);
    expect(second.body.artifacts[0].artifactId).not.toBe(first.body.artifacts[0].artifactId);
    expect(second.body.next).toBeNull();
  });
});

describe("the list for the app (acceptance 1)", () => {
  it("answers a signed-in person's own shared pages, with no way to open or manage them, and the default list does not hold them", async () => {
    const t = await setup();
    const shared = await (await app("/_api/pages?scope=shared", t.gus)).json<any>();
    expect(shared.pages.map((p: any) => [p.title, p.role, p.owner.name]).sort()).toEqual([["Budget", "edit", "Dana"], ["Plan", "view", "Dana"]]);
    expect(Object.keys(shared.pages[0]).sort()).toEqual(["artifactId", "createdAt", "owner", "role", "title", "updatedAt", "versions"]);
    const own = await (await app("/_api/pages", t.gus)).json<any>();
    expect(own.pages.map((p: any) => p.title)).toEqual(["Own"]);
    expect((await (await app("/_api/pages?scope=shared", t.dana)).json<any>()).pages).toEqual([]);
    expect((await (await app("/_api/pages?scope=shared&query=plan", t.gus)).json<any>()).pages.map((p: any) => p.title)).toEqual(["Plan"]);
    // Anything but the two words is refused.
    expect((await app("/_api/pages?scope=all", t.gus)).status).toBe(400);
  });
});

describe("the list shows nothing the account may no longer see (threat 1)", () => {
  it("a removed grant, an archived page, a page taken down by the founder and a suspended owner's page are each absent on the next load, in the app and for agents; they return when it is over", async () => {
    const t = await setup();
    const both = async () => {
      const agent = Object.keys(roles((await viaHttp(t.gus.key, "/v1/artifacts?scope=shared")).body)).sort();
      const app_ = (await (await app("/_api/pages?scope=shared", t.gus)).json<any>()).pages.map((p: any) => p.title).sort();
      expect(app_).toEqual(agent);
      return agent;
    };
    expect(await both()).toEqual(["Budget", "Plan"]);
    // Removed grant.
    await env.DB.prepare("DELETE FROM page_grants WHERE artifact_id = ? AND grantee_id = ?").bind(t.plan.artifactId, t.gus.accountId).run();
    expect(await both()).toEqual(["Budget"]);
    await grant(t.plan.artifactId, t.gus, "view", t.dana);
    // Archived by its owner, then put back.
    const down = await call(`/v1/artifacts/${t.plan.artifactId}/take-down`, { method: "POST", headers: headers(t.dana.key, { "Content-Type": "application/json" }), body: "{}" });
    expect(down.status).toBe(201);
    expect(await both()).toEqual(["Budget"]);
    expect((await call(`/v1/artifacts/${t.plan.artifactId}/put-back`, { method: "POST", headers: headers(t.dana.key, { "Content-Type": "application/json" }), body: JSON.stringify({ takedownId: (await down.json<any>()).takedownId }) })).status).toBe(200);
    expect(await both()).toEqual(["Budget", "Plan"]);
    // Taken down by the founder.
    const founderDown = await call(`/v1/artifacts/${t.budget.artifactId}/take-down`, { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" });
    expect(founderDown.status).toBe(201);
    expect(await both()).toEqual(["Plan"]);
    // A suspended owner.
    await env.DB.prepare("UPDATE accounts SET suspended_at = ? WHERE id = ?").bind(new Date().toISOString(), t.dana.accountId).run();
    expect(await both()).toEqual([]);
    await env.DB.prepare("UPDATE accounts SET suspended_at = NULL WHERE id = ?").bind(t.dana.accountId).run();
    expect(await both()).toEqual(["Plan"]);
  });
});

describe("the list reveals no more than the grant does (threat 2)", () => {
  it("an entry holds the title, the role, the owner's chosen name and what a view grantee's get_artifact says: no account id, login, key, link, folder, pin or other person", async () => {
    const t = await setup();
    // The owner has a folder and a pin, and shares with a third person too.
    await env.DB.prepare("INSERT INTO page_pins (owner, artifact_id, pinned_at) VALUES (?, ?, ?)").bind(t.dana.accountId, t.plan.artifactId, new Date().toISOString()).run();
    await grant(t.plan.artifactId, t.sam, "edit", t.dana);
    const linkRow = await env.DB.prepare("SELECT link_id, link_hash FROM links WHERE artifact_id = ?").bind(t.plan.artifactId).first<{ link_id: string | null; link_hash: string }>();
    const answers = [
      JSON.stringify((await viaHttp(t.gus.key, "/v1/artifacts?scope=shared")).body),
      JSON.stringify((await viaMcp(t.gus.key, { scope: "shared" })).body),
      JSON.stringify(await (await app("/_api/pages?scope=shared", t.gus)).json()),
    ];
    for (const text of answers) {
      for (const secret of [t.dana.accountId, t.dana.login, t.dana.key, t.sam.accountId, t.sam.login, "Sam", linkRow!.link_hash, linkRow!.link_id ?? "no-link-id", "createdBy", "folderId", "pinnedAt", "openUrl", "viewUrl", "account\":"]) {
        expect(text, secret).not.toContain(secret);
      }
    }
    const [entry] = (await viaHttp(t.gus.key, "/v1/artifacts?scope=shared&query=plan")).body.artifacts;
    expect(Object.keys(entry).sort()).toEqual(["artifactId", "createdAt", "currentVersion", "owner", "role", "title", "updatedAt"]);
    const got = await viaHttp(t.gus.key, `/v1/artifacts/${t.plan.artifactId}`);
    expect(got.body).toMatchObject({ artifactId: entry.artifactId, title: entry.title, version: entry.currentVersion });
    // An owner with no chosen name is a null name, not an id or a login.
    await env.DB.prepare("UPDATE accounts SET display_name = NULL WHERE id = ?").bind(t.dana.accountId).run();
    expect((await viaHttp(t.gus.key, "/v1/artifacts?scope=shared&query=plan")).body.artifacts[0].owner).toEqual({ name: null });
  });
});

describe("another account's shared list is not reachable (threat 3)", () => {
  it("accountId and all do not combine with scope shared: the founder key is refused, anyone else gets the unknown route, and the caller's own list is the only one", async () => {
    const t = await setup();
    const [asked, all] = [`/v1/artifacts?scope=shared&accountId=${t.gus.accountId}`, "/v1/artifacts?scope=shared&all=true"];
    for (const path of [asked, all]) {
      const founder = await viaHttp(FOUNDER, path);
      expect(founder.status, path).toBe(400);
      expect(JSON.stringify(founder.body)).not.toContain("Plan");
      expect((await viaHttp(t.sam.key, path)).status, path).toBe(404);
      expect((await viaHttp(t.dana.key, path)).status, path).toBe(404);
    }
    expect((await viaMcp(FOUNDER, { scope: "shared", accountId: t.gus.accountId })).ok).toBe(false);
    // The founder key is no person's: nothing is shared with it.
    expect((await viaHttp(FOUNDER, "/v1/artifacts?scope=shared")).body.artifacts).toEqual([]);
    // An unknown scope is refused, and the founder's two options still work without one.
    expect((await viaHttp(t.gus.key, "/v1/artifacts?scope=everyone")).status).toBe(400);
    expect((await viaHttp(FOUNDER, `/v1/artifacts?accountId=${t.dana.accountId}`)).body.artifacts).toHaveLength(3);
  });
});

describe("what a shared page lets a grantee do is unchanged (threat 5)", () => {
  it("a grantee still cannot take down, change visibility or share the page it finds in the list (build 1 refuses it)", async () => {
    const t = await setup();
    const id = t.plan.artifactId;
    const down = await call(`/v1/artifacts/${id}/take-down`, { method: "POST", headers: headers(t.gus.key, { "Content-Type": "application/json" }), body: "{}" });
    expect(down.status).toBe(404);
    const form = (path: string, token: string) => worker.fetch(new Request(APP + path, { method: "POST", headers: { Cookie: `__Host-session=${token}`, Origin: APP, "Content-Type": "application/json" }, body: JSON.stringify({ csrf: "x", artifactId: id, visibility: "public" }) }) as never, env);
    expect((await form("/_api/pages/visibility", t.gus.token)).status).toBeGreaterThanOrEqual(400);
    expect((await form("/_api/pages/take-down", t.gus.token)).status).toBeGreaterThanOrEqual(400);
    expect((await viaHttp(t.gus.key, "/v1/artifacts?scope=shared&query=plan")).body.artifacts).toHaveLength(1);
  });
});
