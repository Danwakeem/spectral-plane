// Browse and the board template (T-0152, R-0022 §7 Build 2). One group per point of the task's threat model:
//   1 a key or agent cannot copy (session, Origin and form token are all needed; no /v1 route, no MCP tool)   2 the copy is the session's account's alone
//   3 the page is the template's own text, served as any page   4 visitors may change data only if the request says so, and never on a restricted copy
//   5 the limits of a publish apply, and a copy makes no Browser Run call   6 an archived or private copy answers as an unknown link
import { copyTemplate, PAGE_TEMPLATES, renderPageTemplate, TEMPLATES, viewState, writeState, type PersonContext } from "@spectral/core";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import { artifactStore } from "../src/store";
import { asBinding, standIn } from "./browser-standin";
import { call, env, headers, migrate, rpc } from "./helpers";
import { readSession, signIn } from "@spectral/core";

const APP = "https://app.speck.page";
const FOUNDER = "founder-test-key";
const VIEW = new URL("https://speck.page");
const store = artifactStore(env);
const NOW = new Date();

beforeAll(migrate);
beforeEach(async () => {
  await env.DB.batch(["state_changes", "state_slots", "images", "takedowns", "links", "versions", "artifacts", "sessions"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});

interface Person { accountId: string; key: string; token: string; csrf: string }
let nextGithub = 82000;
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
async function app(path: string, init: RequestInit & { token?: string | null; e?: typeof env } = {}) {
  const { token, e, ...rest } = init;
  const request = new Request(APP + path, { redirect: "manual", ...rest });
  if (token) request.headers.set("Cookie", `__Host-session=${token}`);
  return worker.fetch(request as never, (e ?? env) as never);
}
async function post(path: string, p: { token: string | null; csrf?: string | null }, fields: Record<string, unknown>, over: { origin?: string | null; headers?: Record<string, string>; e?: typeof env } = {}) {
  const response = await app(path, {
    method: "POST",
    token: p.token,
    e: over.e,
    headers: { "Content-Type": "application/json", ...(over.origin === null ? {} : { Origin: over.origin ?? APP }), ...over.headers },
    body: JSON.stringify({ ...(p.csrf === null ? {} : { csrf: p.csrf }), ...fields }),
  });
  return { status: response.status, body: (await response.json()) as any };
}
const copy = (p: Person, fields: Record<string, unknown> = {}, over = {}) => post("/_api/templates/copy", p, { templateId: "board", visibility: "public", ...fields }, over);
const pagesOf = async (p: Person) => (await (await app("/_api/pages", { token: p.token })).json<any>()).pages as any[];
const count = async (table: string) => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())!.n;
const linkOf = async (artifactId: string) => (await env.DB.prepare("SELECT link_id FROM links WHERE artifact_id = ?").bind(artifactId).first<{ link_id: string }>())!.link_id;
const column = async (artifactId: string) => (await env.DB.prepare("SELECT visitor_edits AS v FROM artifacts WHERE id = ?").bind(artifactId).first<{ v: string | null }>())!.v;
const guest = (linkId: string, key: string, value: unknown, baseSeq: number) => writeState({ linkId, body: new TextEncoder().encode(JSON.stringify({ key, value, baseSeq })) }, { store, now: NOW });
const context = (over: Partial<PersonContext> = {}): PersonContext => ({ store, now: NOW, viewBase: VIEW, houseGithubId: undefined, ...over });

describe("the list", () => {
  it("is the same curated list for any signed-in person, says nothing about an account, and needs a session", async () => {
    const a = await person();
    const b = await person();
    const [one, two] = [await (await app("/_api/templates", { token: a.token })).json<any>(), await (await app("/_api/templates", { token: b.token })).json<any>()];
    expect(one).toEqual(two);
    expect(one.templates).toEqual(TEMPLATES.map(({ id, title, description, category, note, spaceNote }) => ({ id, title, description, category, ...(note === undefined ? {} : { note }), ...(spaceNote === undefined ? {} : { spaceNote }) })));
    expect(one.templates[0]).toMatchObject({ id: "board" });
    expect(JSON.stringify(one)).not.toMatch(new RegExp(`${a.accountId}|${b.accountId}|<html|<script`, "i"));
    const none = await app("/_api/templates");
    expect(none.status).toBe(401);
  });
});

describe("the Browse screen's address", () => {
  it("sends a visitor with no session where /pages sends them, and gives a signed-in person the app's shell", async () => {
    const pages = await app("/pages");
    const browse = await app("/browse");
    expect([browse.status, browse.headers.get("location")]).toEqual([pages.status, pages.headers.get("location")]);
    expect(browse.status).toBe(303);
    const p = await person();
    const shell = await app("/browse", { token: p.token });
    expect(shell.status).toBe(200);
    expect(await shell.text()).toContain('<div id="root">');
    // Only a GET is the app's: a POST to /browse is an unknown route.
    expect((await app("/browse", { method: "POST", token: p.token })).status).toBeGreaterThanOrEqual(400);
  });
});

describe("1: a key or an agent cannot copy a template", () => {
  it("refuses no session, a stranger's Origin, a missing or wrong form token, a key alone, and a key beside a session; nothing is made", async () => {
    const p = await person();
    const form = { templateId: "board", visibility: "public", visitorsCanChange: true };
    expect((await post("/_api/templates/copy", { token: null, csrf: p.csrf }, form)).status).toBe(401);
    expect((await copy(p, {}, { origin: "https://evil.example" })).status).toBe(403);
    expect((await copy(p, {}, { origin: null })).status).toBe(403);
    expect((await copy(p, {}, { headers: { "Sec-Fetch-Site": "cross-site" } })).status).toBe(403);
    expect((await post("/_api/templates/copy", { token: p.token, csrf: null }, form)).status).toBe(403);
    expect((await post("/_api/templates/copy", { token: p.token, csrf: "not-the-token" }, form)).status).toBe(403);
    expect((await post("/_api/templates/copy", { token: p.token, csrf: p.csrf.slice(0, -1) }, form)).status).toBe(403);
    // A key alone: refused (the app's routes read no `Authorization`); with a session beside it the key's header is refused, whatever else is right.
    expect((await post("/_api/templates/copy", { token: null, csrf: p.csrf }, form, { headers: { Authorization: `Bearer ${p.key}` } })).status).toBe(403);
    expect((await copy(p, { visitorsCanChange: true }, { headers: { Authorization: `Bearer ${p.key}` } })).status).toBe(403);
    expect((await app("/_api/templates", { token: p.token, headers: { Authorization: `Bearer ${p.key}` } })).status).toBe(403);
    expect(await count("artifacts")).toBe(0);
  });

  it("has no /v1 route and no MCP tool that copies a template, and a key's publish still cannot make a page public", async () => {
    const p = await person();
    for (const path of ["/v1/templates", "/v1/templates/copy", "/v1/artifacts/copy"]) {
      const response = await call(path, { method: "POST", headers: headers(p.key, { "Content-Type": "application/json" }), body: JSON.stringify({ templateId: "board", visibility: "public" }) });
      expect(response.status, path).toBeGreaterThanOrEqual(400);
      expect(response.status, path).toBeLessThan(500);
    }
    await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
    const { result } = await rpc("tools/list", {});
    expect(result.tools.map((t: any) => t.name).filter((n: string) => /template|copy|browse/i.test(n))).toEqual([]);
    expect((await rpc("tools/call", { name: "copy_template", arguments: { templateId: "board", visibility: "public" } }, p.key)).error).toBeDefined();
    expect(await count("artifacts")).toBe(0);
  });
});

describe("2: the copy is the session's account's alone", () => {
  it("is owned by the session's account whatever the body says, is not seen or changed by another person, and is listed in Pages", async () => {
    const a = await person();
    const b = await person();
    const made = await copy(a, { owner: b.accountId, accountId: b.accountId, createdBy: "founder", artifactId: "00000000-0000-4000-8000-000000000000" });
    expect(made.status, JSON.stringify(made.body)).toBe(200);
    const id: string = made.body.artifactId;
    expect(made.body).toMatchObject({ templateId: "board", templateVersion: 2, visibility: "public", visitorsCanChange: false });
    expect(id).not.toBe("00000000-0000-4000-8000-000000000000");
    // The answer carries the page's public link on the viewer's origin, the address its card on Pages opens; a request cannot choose it.
    expect(made.body.viewUrl).toBe(new URL(`/a/${await linkOf(id)}`, env.VIEW_BASE).href);
    const row = await env.DB.prepare("SELECT owner, created_by FROM artifacts WHERE id = ?").bind(id).first<{ owner: string; created_by: string }>();
    expect(row).toEqual({ owner: a.accountId, created_by: `user:${a.accountId}` });
    expect((await pagesOf(a)).map((x) => x.id)).toEqual([id]);
    expect(await pagesOf(b)).toEqual([]);
    // Another person's session sees an unknown page and changes nothing on it.
    expect((await app(`/_api/pages/${id}`, { token: b.token })).status).toBe(404);
    expect((await post("/_api/pages/visibility", b, { artifactId: id, visibility: "restricted" })).status).toBe(404);
    expect((await post("/_api/pages/visibility", b, { artifactId: id, visitorsCanChange: true })).status).toBe(404);
    expect((await post("/_api/pages/take-down", b, { artifactId: id })).status).toBe(404);
    expect(await column(id)).toBeNull();
    // The owner's key reaches it, and the other person's key does not.
    expect((await call(`/v1/artifacts/${id}/state/read`, { method: "POST", headers: headers(a.key, { "Content-Type": "application/json" }), body: "{}" })).status).toBe(200);
    expect((await call(`/v1/artifacts/${id}/state/read`, { method: "POST", headers: headers(b.key, { "Content-Type": "application/json" }), body: "{}" })).status).toBe(404);
  });
});

describe("3: the page is the template's own text, nothing from the request", () => {
  it("stores the template's html and title unchanged, with the starting state of five lanes' cards, each slot within its bound", async () => {
    const a = await person();
    const made = await copy(a, { title: "<script>alert(1)</script>", html: "<script>alert(1)</script>" });
    const id: string = made.body.artifactId;
    const board = TEMPLATES.find((t) => t.id === "board")!;
    const row = await env.DB.prepare("SELECT title FROM artifacts WHERE id = ?").bind(id).first<{ title: string }>();
    expect(row!.title).toBe(board.title);
    const stored = await env.ARTIFACTS.get(`artifacts/${id}/v1.html`);
    expect(await stored!.text()).toBe(board.html);
    for (const lane of ["backlog", "figuring", "waiting", "working", "done"]) expect(board.html).toContain(`id="${lane}"`);
    // No project wording, no link, no outside resource in the template's page.
    expect(board.html).not.toMatch(/https?:\/\/|spectral|speck\.page|<link|<img|@import|src="http/i);
    const slots = await env.DB.prepare("SELECT key, value FROM state_slots WHERE artifact_id = ? ORDER BY key").bind(id).all<{ key: string; value: string }>();
    expect(slots.results.map((s) => s.key)).toEqual(["board", "c1"]);
    for (const s of slots.results) expect(new TextEncoder().encode(s.value).byteLength).toBeLessThanOrEqual(2048);
    const index = JSON.parse(slots.results.find((s) => s.key === "board")!.value);
    const chunk = JSON.parse(slots.results.find((s) => s.key === "c1")!.value);
    expect(index).toMatchObject({ rev: 1, k: [["c1", chunk.r]] });
    expect(new Set(chunk.c.map((c: any) => c.l))).toEqual(new Set(["backlog", "figuring", "waiting", "working", "done"]));
  });
});

describe("the board's prompt", () => {
  const sha = async (text: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, "0")).join("");
  it("is, on a public address, byte for byte what it was before T-0158; in the app's frame it names the page and makes no privacy claim; elsewhere it asks for a pasted link", async () => {
    const html = TEMPLATES[0]!.html;
    expect(await sha(/<pre id="board-prompt"[^>]*>([\s\S]*?)<\/pre>/.exec(html)![1]!)).toBe("28ac3dfa31fbbb3c454dbc5e47137c88807a34e1aa183d05b82cb54bc86c1b45");
    // Only exactly /_frame/pages/<uuid> gives the neutral prompt, naming the page's real id and making no claim about who can see it.
    const frame = /else if\(fid\)\{var say=function\(t\)\{pre\.textContent=("[\s\S]*?")\.split\('PAGE_ID'\)\.join\(fid\[1\]\)\.split\('PAGE_TITLE'\)\.join\(t\)/.exec(html)![1]!;
    const text = JSON.parse(frame) as string;
    expect(html).toContain("/^\\/_frame\\/pages\\/([0-9a-fA-F-]{36})$/.exec(location.pathname)");
    expect(text.replace("PAGE_ID", "0190a1b2-0000-7000-8000-000000000001").replace("PAGE_TITLE", "Board")).toContain('a page in my pages, titled "Board", with the page id 0190a1b2-0000-7000-8000-000000000001');
    // The title the app tells the frame is put in as text, last, so it is never read as a token (T-0197).
    expect(html).toContain("d.speckTitle");
    expect(text).not.toMatch(/private page|Only I can see|https?:|PAGE_ADDRESS|Anyone who has the link|paste this page/);
    expect(text).toContain("Keep card details free of secrets, passwords, keys and private links.");
    // Anywhere else (a chat's preview), the earlier text: the page's address is for the person to paste.
    expect(html).toContain(`else{pre.textContent=pre.textContent.split('PAGE_ADDRESS').join("(paste this page's public link here)")}`);
  });
});

describe("4: visitors may change data only if the request says so, and never on a restricted copy", () => {
  it("leaves the box off by default and by `false`; a keyless change is refused and the cards stay", async () => {
    const a = await person();
    for (const fields of [{}, { visitorsCanChange: false }]) {
      const made = await copy(a, fields);
      expect(made.body.visitorsCanChange).toBe(false);
      expect(await column(made.body.artifactId)).toBeNull();
      const linkId = await linkOf(made.body.artifactId);
      expect(await guest(linkId, "c1", { r: 2, c: [] }, 1)).toMatchObject({ ok: false, error: { code: "refused" } });
      expect(await viewState({ linkId }, { store })).toMatchObject({ ok: true, value: { visitorsCanChange: false, slots: { c1: { seq: 1 } } } });
    }
  });

  it("turns it on only when `visitorsCanChange` is true on a public copy, and then a keyless change is accepted", async () => {
    const a = await person();
    const made = await copy(a, { visitorsCanChange: true });
    expect(made.body).toMatchObject({ visibility: "public", visitorsCanChange: true });
    expect(await column(made.body.artifactId)).toBe("on");
    const linkId = await linkOf(made.body.artifactId);
    expect(await guest(linkId, "board", { rev: 2, at: new Date().toISOString(), done: 2, k: [["c1", 1]] }, 2)).toMatchObject({ ok: true });
    expect((await pagesOf(a))[0]).toMatchObject({ visitorsCanChange: true });
    // Only the real boolean true counts: the text "true" and a number are refused, and nothing is made.
    const before = await count("artifacts");
    for (const value of ["true", 1, "yes", null]) expect((await copy(a, { visitorsCanChange: value })).status).toBe(400);
    expect(await count("artifacts")).toBe(before);
  });

  it("makes a private copy of the board with its starting state, and refuses a private copy with the box ticked, a bad visibility or none; only the allowed copy is made", async () => {
    const a = await person();
    const asked = { token: a.token, csrf: a.csrf, templateId: "board" };
    expect(await copyTemplate({ ...asked, visibility: "restricted", visitorsCanChange: true }, context())).toMatchObject({ ok: false, error: { code: "invalid_request" } });
    expect(await copyTemplate({ ...asked, visibility: "secret" }, context())).toMatchObject({ ok: false, error: { code: "invalid_request" } });
    expect(await copyTemplate({ ...asked }, context())).toMatchObject({ ok: false, error: { code: "invalid_request" } });
    expect(await count("artifacts")).toBe(0);
    const routed = await copy(a, { visibility: "restricted" });
    expect(routed.status).toBe(200);
    expect(routed.body).toMatchObject({ visibility: "restricted", visitorsCanChange: false, viewUrl: null });
    const id: string = routed.body.artifactId;
    expect(await count("state_slots")).toBe(2);
    expect((await pagesOf(a))[0]).toMatchObject({ visibility: "restricted", visitorsCanChange: false });
    // Its state reads in the app, with the five lanes' cards; its public addresses answer as an unknown link; visitors cannot change it.
    const state = await (await app(`/_api/pages/${id}/state`, { token: a.token })).json<any>();
    // The app's read is about the owner looking, who may save (T-0250); the page's own setting stays off (above, and the guest below).
    expect(state.visitorsCanChange).toBe(true);
    expect(Object.keys(state.slots).sort()).toEqual(["board", "c1"]);
    const linkId = await linkOf(id);
    const unknown = await viewState({ linkId: "x".repeat(linkId.length) }, { store });
    expect(await viewState({ linkId }, { store })).toEqual(unknown);
    expect(await guest(linkId, "c1", { r: 2, c: [] }, 1)).toMatchObject({ ok: false });
    expect(await column(id)).toBeNull();
  });
});

describe("5: the limits of a publish apply, and a copy makes no Browser Run call", () => {
  it("refuses a copy past the account's page limit with limit_reached, and leaves no page, file or slot behind", async () => {
    const a = await person();
    await env.DB.prepare("UPDATE accounts SET limit_pages = 1 WHERE id = ?").bind(a.accountId).run();
    expect((await copy(a)).status).toBe(200);
    const files = (await env.ARTIFACTS.list()).objects.length;
    const slots = await count("state_slots");
    const refused = await copy(a);
    expect(refused.status).toBe(429);
    expect(refused.body.error.code).toBe("limit_reached");
    expect(await count("artifacts")).toBe(1);
    expect((await env.ARTIFACTS.list()).objects.length).toBe(files);
    expect(await count("state_slots")).toBe(slots);
  });

  it("counts a copy among the writes of the day, and against stored bytes", async () => {
    const a = await person();
    await env.DB.prepare("UPDATE accounts SET limit_per_day = 1 WHERE id = ?").bind(a.accountId).run();
    expect((await copy(a)).status).toBe(200);
    expect((await copy(a)).body.error.code).toBe("limit_reached");
    const b = await person();
    await env.DB.prepare("UPDATE accounts SET limit_bytes = 1000 WHERE id = ?").bind(b.accountId).run();
    expect((await copy(b)).body.error.code).toBe("limit_reached");
    expect(await count("artifacts")).toBe(1);
  });

  it("calls the browser binding not at all (the stand-in sees nothing); the screenshot is taken later, by the catch-up, counted in D1 first", async () => {
    const a = await person();
    const browser = standIn();
    const made = await copy(a, {}, { e: { ...env, BROWSER: asBinding(browser) } });
    expect(made.status).toBe(200);
    expect(browser.calls).toEqual([]);
    expect(await count("screenshot_calls")).toBe(0);
  });

  it("an unknown or malformed template id is not_found and makes nothing", async () => {
    const a = await person();
    for (const templateId of ["nope", "", "Board", "board ", 1, null, ["board"], { id: "board" }]) {
      const refused = await copy(a, { templateId });
      expect(refused.status, JSON.stringify(templateId)).toBe(404);
      expect(refused.body.error.code).toBe("not_found");
    }
    const missing = await post("/_api/templates/copy", a, { visibility: "public" });
    expect(missing.status).toBe(404);
    expect(await count("artifacts")).toBe(0);
  });
});

describe("6: an archived or private copy answers as an unknown link", () => {
  it("answers the same as a link that was never made once the copy is archived, or made private later", async () => {
    const a = await person();
    const made = await copy(a, { visitorsCanChange: true });
    const id: string = made.body.artifactId;
    const linkId = await linkOf(id);
    const unknown = await viewState({ linkId: "x".repeat(linkId.length) }, { store });
    expect(await viewState({ linkId }, { store })).toMatchObject({ ok: true });
    expect((await post("/_api/pages/take-down", a, { artifactId: id })).status).toBe(200);
    expect(await viewState({ linkId }, { store })).toEqual(unknown);
    expect(await guest(linkId, "c1", { r: 2, c: [] }, 1)).toMatchObject({ ok: false });
    const second = await copy(a);
    const other = await linkOf(second.body.artifactId);
    expect((await post("/_api/pages/visibility", a, { artifactId: second.body.artifactId, visibility: "restricted" })).status).toBe(200);
    expect(await viewState({ linkId: other }, { store })).toEqual(unknown);
    expect(await column(second.body.artifactId)).toBeNull();
  });
});

describe("the copy works end to end", () => {
  it("lets the owner's key change a card with set_state, which a visitor then reads at the link, without a new version", async () => {
    const a = await person();
    const made = await copy(a);
    const id: string = made.body.artifactId;
    const linkId = await linkOf(id);
    const read = await (await call(`/v1/artifacts/${id}/state/read`, { method: "POST", headers: headers(a.key, { "Content-Type": "application/json" }), body: "{}" })).json<any>();
    const chunk = read.slots.find((s: any) => s.key === "c1");
    const changed = { r: 2, c: chunk.value.c.map((c: any, n: number) => (n === 0 ? { ...c, h: "Changed by the owner's agent" } : c)) };
    expect((await call(`/v1/artifacts/${id}/state`, { method: "POST", headers: headers(a.key, { "Content-Type": "application/json" }), body: JSON.stringify({ key: "c1", value: changed, baseSeq: chunk.seq }) })).status).toBe(200);
    const seen = await viewState({ linkId }, { store });
    expect(seen).toMatchObject({ ok: true, value: { slots: { c1: { value: { r: 2 }, by: "agent" } } } });
    expect((await pagesOf(a))[0].version).toBe(1);
  });

  it("leaves an ordinary page the person can archive when the cards cannot be written, and never turns the box on that was not asked for", async () => {
    const a = await person();
    const broken = { ...store, changeSlot: async () => ({ kind: "full" as const }) };
    const failed = await copyTemplate({ token: a.token, csrf: a.csrf, templateId: "board", visibility: "public" }, context({ store: broken as never }));
    expect(failed).toMatchObject({ ok: false, error: { code: "unavailable" } });
    const [page] = await pagesOf(a);
    expect(page).toMatchObject({ state: "published", visitorsCanChange: false });
    expect((await post("/_api/pages/take-down", a, { artifactId: page.id })).status).toBe(200);
  });
});

describe("the nine page templates (T-0242)", () => {
  it("are listed after the board, each with one plain line, and only the RSVP says what answers need", async () => {
    const a = await person();
    const { templates } = await (await app("/_api/templates", { token: a.token })).json<any>();
    expect(templates.map((t: any) => t.id)).toEqual(["board", "rsvp", "trip", "calendar", "quiz", "explainer", "plan", "summary", "comparison", "list"]);
    for (const t of templates.slice(1)) expect(t.description, t.id).toMatch(/^[^\n]{10,120}$/);
    expect(templates.filter((t: any) => t.note).map((t: any) => t.id)).toEqual(["rsvp"]);
    expect(templates[1].note).toContain("Anyone with the link can change its data");
  });

  it("say which of the four categories each is in", async () => {
    const a = await person();
    const { templates } = await (await app("/_api/templates", { token: a.token })).json<any>();
    const under = (category: string) => templates.filter((t: any) => t.category === category).map((t: any) => t.id);
    expect([under("Events"), under("Planning"), under("Explain and share"), under("Fun")]).toEqual([["rsvp", "calendar"], ["board", "trip", "plan", "list"], ["explainer", "summary", "comparison"], ["quiz"]]);
  });

  it("each copy to a page of the person's own, holding what the renderer makes of the template's example", async () => {
    const a = await person();
    for (const template of PAGE_TEMPLATES) {
      const made = await copy(a, { templateId: template.id });
      expect(made.status, `${template.id} ${JSON.stringify(made.body)}`).toBe(200);
      const id: string = made.body.artifactId;
      const rendered = renderPageTemplate(template.id, template.example);
      if (!rendered.ok) throw new Error(rendered.errors.join("; "));
      const row = await env.DB.prepare("SELECT title, owner FROM artifacts WHERE id = ?").bind(id).first<{ title: string; owner: string }>();
      expect(row, template.id).toEqual({ title: rendered.title, owner: a.accountId });
      expect(await (await env.ARTIFACTS.get(`artifacts/${id}/v1.html`))!.text(), template.id).toBe(rendered.html);
      const slots = await env.DB.prepare("SELECT key, value FROM state_slots WHERE artifact_id = ? ORDER BY key").bind(id).all<{ key: string; value: string }>();
      expect(slots.results.map((s) => [s.key, JSON.parse(s.value)]), template.id).toEqual(rendered.slots.map((s) => [s.key, s.value]).sort((x, y) => String(x[0]).localeCompare(String(y[0]))));
    }
    expect(await count("artifacts")).toBe(PAGE_TEMPLATES.length);
  });

  it("give a copied RSVP its four answer slots: a public one with visitors' changes on takes an answer, the others refuse it", async () => {
    const a = await person();
    const answer = [{ n: "Alex", a: "yes" }];
    const open = await copy(a, { templateId: "rsvp", visitorsCanChange: true });
    const openLink = await linkOf(open.body.artifactId);
    expect(await guest(openLink, "rsvp1", answer, 1)).toMatchObject({ ok: true });
    expect(await viewState({ linkId: openLink }, { store })).toMatchObject({ ok: true, value: { visitorsCanChange: true, slots: { rsvp1: { value: answer }, rsvp4: { value: [] } } } });
    for (const fields of [{}, { visibility: "restricted" }]) {
      const made = await copy(a, { templateId: "rsvp", ...fields });
      expect(made.status).toBe(200);
      expect(await guest(await linkOf(made.body.artifactId), "rsvp1", answer, 1)).toMatchObject({ ok: false });
      const state = await (await app(`/_api/pages/${made.body.artifactId}/state`, { token: a.token })).json<any>();
      expect([state.visitorsCanChange, Object.keys(state.slots).sort()]).toEqual([true, ["rsvp1", "rsvp2", "rsvp3", "rsvp4"]]);
    }
  });

  it("give a copied checklist a slot per item: an editor in the app ticks it, a guest only where visitors may (T-0252)", async () => {
    const a = await person();
    const tick = (linkId: string) => guest(linkId, "item-coffee", { done: true }, 4);
    const open = await copy(a, { templateId: "list", visitorsCanChange: true });
    const openLink = await linkOf(open.body.artifactId);
    expect(await tick(openLink)).toMatchObject({ ok: true });
    expect(await viewState({ linkId: openLink }, { store })).toMatchObject({ ok: true, value: { visitorsCanChange: true, slots: { "item-coffee": { value: { done: true }, by: "guest" } } } });
    for (const fields of [{}, { visibility: "restricted" }]) {
      const made = await copy(a, { templateId: "list", ...fields });
      const link = await linkOf(made.body.artifactId);
      expect(await tick(link)).toMatchObject({ ok: false });
      const state = await (await app(`/_api/pages/${made.body.artifactId}/state`, { token: a.token })).json<any>();
      expect([state.visitorsCanChange, state.slots["item-coffee"].value]).toEqual([true, { done: false }]);
      const saved = await post("/_api/pages/state", a, { artifactId: made.body.artifactId, key: "item-coffee", baseSeq: state.slots["item-coffee"].seq, valueJson: '{"done":true}' });
      expect(saved.status).toBe(200);
    }
  });
});
