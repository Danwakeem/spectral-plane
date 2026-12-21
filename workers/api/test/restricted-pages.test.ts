// Restricted pages (T-0124, R-0020 B1): a page is public (served at its link) or restricted (served only in the app and the chat view).
// One group per line of the task's threat model: what the viewer's reads answer, the screenshot queries, what publishing starts a page as and
// what it refuses, who may switch a page or the default, and that a key never widens. No test calls Browser Run: the binding is the stand-in.
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { CANNOT_MAKE_PUBLIC, catchUpScreenshots, readSession, setMyNewPages, setMyPageVisibility, setState, signIn, sha256Hex, takeDownArtifact, viewArtifact, viewImage, viewPage, viewPreview, viewState, writeState } from "@spectral/core";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import { browserShooter } from "../src/screenshot";
import { artifactStore } from "../src/store";
import { asBinding, FIXED_JPEG, standIn, type StandIn } from "./browser-standin";
import { call, env, headers, KEY, META, migrate, tool } from "./helpers";

const APP = "https://app.speck.page";
const FOUNDER = "founder-test-key";
const VIEW = new URL("https://speck.page");
const store = artifactStore(env);
const html = (title: string) => `<!doctype html><html><head>${META}</head><body><p>${title}</p></body></html>`;
const NOW = new Date("2026-12-16T10:00:00.000Z");

beforeAll(migrate);
beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM screenshot_calls"),
    env.DB.prepare("DELETE FROM screenshot_stops"),
    env.DB.prepare("DELETE FROM state_changes"),
    env.DB.prepare("DELETE FROM state_slots"),
    env.DB.prepare("DELETE FROM images"),
    env.DB.prepare("DELETE FROM takedowns"),
    env.DB.prepare("DELETE FROM links"),
    env.DB.prepare("DELETE FROM versions"),
    env.DB.prepare("DELETE FROM artifacts"),
    env.DB.prepare("DELETE FROM sessions"),
  ]);
});

interface Person { accountId: string; key: string; token: string; csrf: string }
let nextGithub = 61000;
/** A person with a personal key and a session, whose new pages are what a new account's are: restricted. */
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
const switchTo = (p: Person, artifactId: string, visibility: string, over = {}) => change("/_api/pages/visibility", p, { artifactId, visibility }, over);
const defaultTo = (p: Person, newPages: string, over = {}) => change("/_api/account/new-pages", p, { newPages }, over);

const post = (path: string, body: unknown, key: string) => call(path, { method: "POST", headers: headers(key, { "Content-Type": "application/json" }), body: JSON.stringify(body) });
/** What a publish over HTTP answers, and the same over MCP. */
const publishHttp = async (key: string, title: string, extra: Record<string, unknown> = {}) => post("/v1/artifacts", { title, html: html(title), ...extra }, key);
const publishMcp = (key: string, title: string, extra: Record<string, unknown> = {}) => tool("publish_artifact", { title, html: html(title), ...extra }, key);
async function publishAs(p: Person, title: string, extra: Record<string, unknown> = {}) {
  const response = await publishHttp(p.key, title, extra);
  expect(response.status).toBe(201);
  const body = await response.json<{ artifactId: string; viewUrl: string; visibility: string }>();
  return { artifactId: body.artifactId, viewUrl: body.viewUrl, visibility: body.visibility, linkId: await linkOf(body.artifactId) };
}
const linkOf = async (artifactId: string) => (await env.DB.prepare("SELECT link_id FROM links WHERE artifact_id = ?").bind(artifactId).first<{ link_id: string }>())!.link_id;
const asPublic = (p: Person) => setMyNewPages({ token: p.token, csrf: p.csrf, newPages: "public" }, { store, now: new Date(), viewBase: VIEW, houseGithubId: undefined });

/** Gives a page a screenshot and a state slot, so that every viewer read has something to answer. */
async function furnish(p: Person, artifactId: string) {
  await env.ARTIFACTS.put(`screenshots/${artifactId}/1.jpg`, FIXED_JPEG);
  await env.DB.prepare("UPDATE versions SET screenshot_key = ?2, preview_slot = 1 WHERE artifact_id = ?1 AND version = 1").bind(artifactId, `screenshots/${artifactId}/1.jpg`).run();
  const set = await setState({ artifactId, key: "k", value: { n: 1 }, baseSeq: 0 }, { principal: { label: `user:${p.accountId}`, account: p.accountId }, store, now: NOW });
  expect(set.ok).toBe(true);
}

/** Everything the viewer's reads say about a link, as the viewer's capabilities give it. */
async function viewerSees(linkId: string) {
  const hash = await sha256Hex(linkId);
  const body = new TextEncoder().encode(JSON.stringify({ key: "k", value: { n: 2 }, baseSeq: 1 }));
  return {
    readLinked: await store.readLinked(hash),
    readLinkedPage: await store.readLinkedPage(hash),
    readLinkedScreenshot: await store.readLinkedScreenshot(hash),
    isLinkLive: await store.isLinkLive(hash),
    readLinkedSlots: await store.readLinkedSlots(hash),
    viewArtifact: await viewArtifact({ linkId }, { store }),
    viewPage: await viewPage({ linkId }, { store }),
    viewPreview: await viewPreview({ linkId }, { store }),
    viewState: await viewState({ linkId }, { store }),
    writeState: await writeState({ linkId, body }, { store, now: NOW }),
  };
}
const NEVER = "0".repeat(26);

describe("what the viewer serves for a link", () => {
  it("answers a restricted page exactly as a link that never existed, in every read, and a public page as it always did", async () => {
    const p = await person();
    const hidden = await publishAs(p, "hidden");
    expect(hidden.visibility).toBe("restricted");
    await furnish(p, hidden.artifactId);
    // The same page, public: what a page that was never restricted serves.
    await asPublic(p);
    const open = await publishAs(p, "hidden"); // same title and html: the bytes are the same
    await furnish(p, open.artifactId);
    expect(open.visibility).toBe("public");

    const gone = await viewerSees(NEVER);
    expect(await viewerSees(hidden.linkId)).toEqual(gone);
    // T-0148: a public page's guest change is refused until its owner allows it, and the read says so.
    const viewOnly = await viewerSees(open.linkId);
    expect(viewOnly.writeState).toEqual({ ok: false, error: { code: "refused", message: expect.any(String) } });
    expect(viewOnly.readLinkedSlots).toMatchObject({ visitorsCanChange: false });
    // T-0148, must hold 3: a restricted page answers as a link that never existed whatever its column holds.
    await env.DB.prepare("UPDATE artifacts SET visitor_edits = 'on' WHERE id IN (?, ?)").bind(hidden.artifactId, open.artifactId).run();
    expect(await viewerSees(hidden.linkId)).toEqual(gone);
    const served = await viewerSees(open.linkId);
    expect(served.readLinkedSlots).toMatchObject({ visitorsCanChange: true });
    expect(served.readLinkedPage).not.toBeNull();
    expect(served.readLinkedScreenshot).toEqual(FIXED_JPEG);
    expect(served.readLinkedSlots!.slots).toHaveLength(1);
    expect(served.isLinkLive).toBe(true);
    expect(served.viewState.ok).toBe(true);
    expect(served.writeState.ok).toBe(true);
    // The rest of the answers are the unknown one: ok is false with the one "no such link".
    expect(gone.viewArtifact).toEqual({ ok: false, error: { code: "not_found", message: "no such link" } });
    expect(gone.isLinkLive).toBe(false);
    expect(gone.readLinkedSlots).toBeNull();
  });

  it("serves a page switched to public with the bytes it always had, and stops at once when it is switched back", async () => {
    const p = await person();
    const page = await publishAs(p, "switching");
    await furnish(p, page.artifactId);
    const never = await viewerSees(NEVER);
    expect(await viewerSees(page.linkId)).toEqual(never);

    expect((await switchTo(p, page.artifactId, "public")).status).toBe(200);
    const open = await viewerSees(page.linkId);
    // The bytes of a page that was never restricted: a second page made public from the start, with the same html and screenshot.
    await asPublic(p);
    const control = await publishAs(p, "switching");
    await furnish(p, control.artifactId);
    const baseline = await viewerSees(control.linkId);
    expect(open.readLinked).toEqual(baseline.readLinked);
    expect(open.readLinkedPage).toEqual(baseline.readLinkedPage);
    expect(open.readLinkedScreenshot).toEqual(baseline.readLinkedScreenshot);
    expect(open.readLinkedSlots).toEqual(baseline.readLinkedSlots);
    expect(open.readLinked).not.toBeNull();

    expect((await switchTo(p, page.artifactId, "restricted")).status).toBe(200);
    expect(await viewerSees(page.linkId)).toEqual(never);
    // Back again: the old link works again, with the same bytes.
    expect((await switchTo(p, page.artifactId, "public")).status).toBe(200);
    expect((await viewerSees(page.linkId)).readLinkedPage).toEqual(open.readLinkedPage);
  });

  it("serves a page published before restricting existed (visibility NULL) as it did", async () => {
    const p = await person();
    await asPublic(p);
    const old = await publishAs(p, "old");
    await env.DB.prepare("UPDATE artifacts SET visibility = NULL WHERE id = ?").bind(old.artifactId).run();
    expect((await viewerSees(old.linkId)).readLinkedPage).not.toBeNull();
    expect(await store.find(old.artifactId, 10)).toMatchObject({ visibility: "public" });
  });

  it("keeps a taken-down page down whatever its visibility, and a switch never puts it back", async () => {
    const p = await person();
    const page = await publishAs(p, "down");
    const never = await viewerSees(NEVER);
    const down = await takeDownArtifact({ artifactId: page.artifactId }, { principal: { label: `user:${p.accountId}`, account: p.accountId }, store, now: NOW });
    expect(down.ok).toBe(true);
    expect((await switchTo(p, page.artifactId, "public")).status).toBe(200);
    expect(await viewerSees(page.linkId)).toEqual(never);
    expect(await env.DB.prepare("SELECT revoked_at FROM links WHERE artifact_id = ?").bind(page.artifactId).first("revoked_at")).not.toBeNull();
    expect((await switchTo(p, page.artifactId, "restricted")).status).toBe(200);
    expect(await viewerSees(page.linkId)).toEqual(never);
  });

  it("still serves a restricted page's pictures by their address (the fallback of T-0208), and no other thing about it", async () => {
    const p = await person();
    const page = await publishAs(p, "pictured");
    const added = await post(`/v1/artifacts/${page.artifactId}/images`, { imageBase64: btoa(String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(40).fill(7))) }, p.key);
    expect(added.status).toBe(201);
    const imageId = new URL((await added.json<{ imageUrl: string }>()).imageUrl).pathname.replace("/i/", "");
    expect((await viewImage({ imageId }, { store })).ok).toBe(true);
  });
});

describe("the screenshot queries", () => {
  it("leave a restricted page out of both, and keep the public ones in", async () => {
    const p = await person();
    const hidden = await publishAs(p, "hidden");
    await asPublic(p);
    const open = await publishAs(p, "open");
    // `limit: 1` newest first: a restricted page that is the newest must not hide the public one behind it.
    await asPublic(p);
    await env.DB.prepare("UPDATE accounts SET new_pages = NULL WHERE id = ?").bind(p.accountId).run();
    const newest = await publishAs(p, "newest hidden");
    expect(newest.visibility).toBe("restricted");
    expect(await store.screenshotCandidates({ limit: 1, maxTries: 3 })).toEqual([open.artifactId]);
    expect(await store.screenshotCandidates({ limit: 10, maxTries: 3 })).toEqual([open.artifactId]);
    expect((await store.screenshotTargetOf(hidden.artifactId))!.live).toBe(false);
    expect((await store.screenshotTargetOf(newest.artifactId))!.live).toBe(false);
    expect((await store.screenshotTargetOf(open.artifactId))!.live).toBe(true);
    // Switched to public, a page is a candidate and a live target; switched back, it is neither.
    await switchTo(p, hidden.artifactId, "public");
    expect((await store.screenshotCandidates({ limit: 10, maxTries: 3 })).sort()).toEqual([hidden.artifactId, open.artifactId].sort());
    expect((await store.screenshotTargetOf(hidden.artifactId))!.live).toBe(true);
    await switchTo(p, hidden.artifactId, "restricted");
    expect(await store.screenshotCandidates({ limit: 10, maxTries: 3 })).toEqual([open.artifactId]);
    expect((await store.screenshotTargetOf(hidden.artifactId))!.live).toBe(false);
  });

  it("make no Browser Run call for a restricted page, after a publish and in the nightly catch-up, while public pages still get one", async () => {
    const p = await person();
    const browser: StandIn = standIn();
    const viaWorker = async (key: string, title: string) => {
      const ctx = createExecutionContext();
      const response = await worker.fetch(
        new Request("https://spectral-api.example.workers.dev/v1/artifacts", { method: "POST", headers: headers(key, { "Content-Type": "application/json" }), body: JSON.stringify({ title, html: html(title) }) }) as never,
        { ...env, BROWSER: asBinding(browser) } as never,
        ctx,
      );
      await waitOnExecutionContext(ctx);
      expect(response.status).toBe(201);
    };
    await viaWorker(p.key, "restricted one");
    expect(browser.calls).toHaveLength(0);
    await asPublic(p);
    // Calls are spaced by the core (one every 10 seconds): the publish above made none, so this one is free to go.
    await viaWorker(p.key, "public one");
    expect(browser.calls).toHaveLength(1);
    expect(browser.calls[0]?.options.url).toMatch(/^https:\/\/speck\.page\/a\/[0-9a-z]{26}$/);
    // The catch-up looks at pages with no screenshot: the restricted one is not among them, however many times it runs.
    await env.DB.prepare("UPDATE screenshot_calls SET created_at = '2000-01-01T00:00:00.000Z'").run();
    const caught = await catchUpScreenshots({ store, now: new Date(NOW.getTime() + 86_400_000), viewBase: VIEW, shooter: browserShooter(asBinding(browser)) });
    expect(caught.looked).toBe(0);
    expect(browser.calls).toHaveLength(1);
  });
});

describe("what a publish starts as, on both adapters", () => {
  it("is restricted by default for a person's key, with the app address and no speck.page link, the same over HTTP and MCP", async () => {
    const p = await person();
    const http = await (await publishHttp(p.key, "a")).json<any>();
    const mcp = (await publishMcp(p.key, "b")).structuredContent;
    for (const answer of [http, mcp]) {
      expect(Object.keys(answer).sort()).toEqual(["artifactId", "space", "version", "viewUrl", "visibility"]);
      expect(answer.visibility).toBe("restricted");
      expect(answer.viewUrl).toBe(`${APP}/pages/${answer.artifactId}`);
      expect(JSON.stringify(answer)).not.toContain("/a/");
    }
    expect(await env.DB.prepare("SELECT visibility FROM artifacts WHERE id = ?").bind(http.artifactId).first("visibility")).toBe("restricted");
  });

  it("is public when the person chose so, restricted when asked, and a key can never ask for public", async () => {
    const p = await person();
    await asPublic(p);
    const chosen = await (await publishHttp(p.key, "chosen")).json<any>();
    expect(chosen).toMatchObject({ visibility: "public", viewUrl: expect.stringMatching(/^https:\/\/speck\.page\/a\/[0-9a-z]{26}$/) });
    const asked = (await publishMcp(p.key, "asked", { visibility: "restricted" })).structuredContent;
    expect(asked).toMatchObject({ visibility: "restricted", viewUrl: `${APP}/pages/${asked.artifactId}` });
    expect(await (await publishHttp(p.key, "again", { visibility: "restricted" })).json<any>()).toMatchObject({ visibility: "restricted" });

    // "public" is refused in the one set of words, whatever the setting, on both adapters; nothing is stored.
    const before = (await env.DB.prepare("SELECT COUNT(*) AS n FROM artifacts").first<{ n: number }>())!.n;
    for (const key of [p.key, KEY]) {
      const over = await publishHttp(key, "wants public", { visibility: "public" });
      expect([over.status, await over.json()]).toEqual([400, { error: { code: "invalid_request", message: CANNOT_MAKE_PUBLIC } }]);
      const viaMcp = await publishMcp(key, "wants public", { visibility: "public" });
      expect([viaMcp.isError, viaMcp.structuredContent]).toEqual([true, { error: { code: "invalid_request", message: CANNOT_MAKE_PUBLIC } }]);
    }
    for (const odd of ["Public", "private", "", null, 7, true]) {
      expect((await publishHttp(p.key, "odd", { visibility: odd })).status).toBe(400);
      expect((await publishMcp(p.key, "odd", { visibility: odd })).isError).toBe(true);
    }
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM artifacts").first<{ n: number }>())!.n).toBe(before);
  });

  it("is public for a house key and for e2e as it was, restricted only when they ask", async () => {
    for (const key of [KEY, "e2e-publish-key"]) {
      const plain = await (await publishHttp(key, "plain")).json<any>();
      expect(plain).toMatchObject({ visibility: "public", viewUrl: expect.stringMatching(/^https:\/\/speck\.page\/a\/[0-9a-z]{26}$/) });
      const asked = (await publishMcp(key, "asked", { visibility: "restricted" })).structuredContent;
      expect(asked).toMatchObject({ visibility: "restricted", viewUrl: `${APP}/pages/${asked.artifactId}` });
      expect((await viewerSees(await linkOf(asked.artifactId))).readLinkedPage).toBeNull();
    }
  });

  it("is told in get_artifact: visibility and appUrl, over HTTP and MCP", async () => {
    const p = await person();
    const page = await publishAs(p, "told");
    const http = await (await call(`/v1/artifacts/${page.artifactId}`, { headers: headers(p.key) })).json<any>();
    const mcp = (await tool("get_artifact", { artifactId: page.artifactId }, p.key)).structuredContent;
    for (const meta of [http, mcp]) {
      expect(meta).toMatchObject({ artifactId: page.artifactId, visibility: "restricted", appUrl: `${APP}/pages/${page.artifactId}` });
      expect(JSON.stringify(meta)).not.toContain("/a/");
    }
    expect(mcp).toEqual(http);
  });

  it("says in the words an agent reads what a restricted address is, and that a restricted page has no state", async () => {
    const tools = (await (await call("/mcp", { method: "POST", headers: headers(KEY, { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }), body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) })).text());
    const listed = JSON.parse(tools.startsWith("{") ? tools : /^data: ([^\r\n]*)/m.exec(tools)![1]!).result.tools as { name: string; description: string }[];
    const said = (name: string) => listed.find((t) => t.name === name)!.description;
    expect(said("publish_artifact")).toContain("not a public link");
    expect(said("publish_artifact")).toContain("The person can make the page public in the app; you cannot.");
    expect(said("publish_artifact")).not.toContain("Returns its viewUrl once");
    for (const name of ["publish_artifact", "set_state", "read_state", "wait_for_state"]) expect(said(name)).toContain("A restricted page has no state");
    const init = await (await call("/mcp", { method: "POST", headers: headers(KEY, { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }), body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } }) })).text();
    expect(init).toContain('If its visibility is \\"restricted\\", say it opens in the Spectral Plane app for people with access, not as a public link.');
  });
});

describe("who may switch a page or the default", () => {
  it("lets the owner's session do both, with the form token, and nothing else changes", async () => {
    const p = await person();
    const page = await publishAs(p, "mine");
    expect(await switchTo(p, page.artifactId, "public")).toEqual({ status: 200, body: { artifactId: page.artifactId, visibility: "public", visitorsCanChange: false } });
    expect(await store.find(page.artifactId, 10)).toMatchObject({ visibility: "public" });
    expect(await defaultTo(p, "public")).toEqual({ status: 200, body: { newPages: "public" } });
    expect((await publishAs(p, "next")).visibility).toBe("public");
    expect(await defaultTo(p, "restricted")).toEqual({ status: 200, body: { newPages: "restricted" } });
    expect((await publishAs(p, "after")).visibility).toBe("restricted");
    expect(await env.DB.prepare("SELECT new_pages FROM accounts WHERE id = ?").bind(p.accountId).first("new_pages")).toBeNull();
    // The list and the one-page read tell the person what each page is.
    const one = await (await app(`/_api/pages/${page.artifactId}`, { token: p.token })).json<any>();
    expect(one).toMatchObject({ id: page.artifactId, visibility: "public", openUrl: `https://speck.page/a/${page.linkId}` });
  });

  it("refuses a key, another account, no session, a wrong Origin, a wrong form token and a cross-site request, and changes nothing", async () => {
    const owner = await person();
    const other = await person();
    const page = await publishAs(owner, "kept private");
    const unchanged = async () => {
      expect(await store.find(page.artifactId, 10)).toMatchObject({ visibility: "restricted" });
      expect(await env.DB.prepare("SELECT new_pages FROM accounts WHERE id = ?").bind(owner.accountId).first("new_pages")).toBeNull();
      expect((await viewerSees(page.linkId)).readLinkedPage).toBeNull();
    };
    for (const [path, fields] of [["/_api/pages/visibility", { artifactId: page.artifactId, visibility: "public" }], ["/_api/account/new-pages", { newPages: "public" }]] as const) {
      // A key, with and without a session, over the JSON routes: refused outright.
      expect((await change(path, { token: owner.token, csrf: owner.csrf }, fields, { headers: { Authorization: `Bearer ${owner.key}` } })).status).toBe(403);
      expect((await change(path, { token: null, csrf: owner.csrf }, fields, { headers: { Authorization: `Bearer ${owner.key}` } })).status).toBe(403);
      expect((await change(path, { token: null, csrf: owner.csrf }, fields)).status).toBe(401);
      expect((await change(path, { token: owner.token, csrf: owner.csrf }, fields, { origin: "https://evil.example" })).status).toBe(403);
      expect((await change(path, { token: owner.token, csrf: owner.csrf }, fields, { origin: null })).status).toBe(403);
      expect((await change(path, { token: owner.token, csrf: owner.csrf }, fields, { headers: { "Sec-Fetch-Site": "cross-site" } })).status).toBe(403);
      expect((await change(path, { token: owner.token, csrf: "wrong" }, fields)).status).toBe(403);
      expect((await change(path, { token: owner.token, csrf: null }, fields)).status).toBe(403);
      // Another person's session and form token.
      if (path.startsWith("/_api/pages/")) {
        const stranger = await change(path, { token: other.token, csrf: other.csrf }, fields);
        expect([stranger.status, stranger.body.error.code]).toEqual([404, "not_found"]);
        const unknown = await change(path, { token: other.token, csrf: other.csrf }, { ...fields, artifactId: "01a27cc6-8a49-7681-adac-468b80dd13f5" });
        expect([unknown.status, unknown.body]).toEqual([404, stranger.body]);
      }
      await unchanged();
    }
    // The values themselves.
    for (const bad of ["Public", "", "private", null, 1]) {
      expect((await switchTo(owner, page.artifactId, bad as never)).status).toBe(400);
      expect((await defaultTo(owner, bad as never)).status).toBe(400);
    }
    await unchanged();
  });

  it("gives no key, tool or /v1 route a way to make a page public or change the default", async () => {
    const p = await person();
    await asPublic(p);
    await env.DB.prepare("UPDATE accounts SET new_pages = NULL WHERE id = ?").bind(p.accountId).run();
    const page = await publishAs(p, "narrow only");
    const stillRestricted = async () => expect(await store.find(page.artifactId, 10)).toMatchObject({ visibility: "restricted" });
    // No such route, whatever the body says.
    for (const path of ["visibility", "public", "new-pages"]) {
      const answer = await post(`/v1/artifacts/${page.artifactId}/${path}`, { visibility: "public", newPages: "public" }, p.key);
      expect(answer.status).toBe(404);
    }
    expect((await post("/v1/account/new-pages", { newPages: "public" }, p.key)).status).toBe(404);
    // A revision cannot widen it, and an unknown field changes nothing.
    const revised = await post(`/v1/artifacts/${page.artifactId}/versions`, { baseVersion: 1, html: html("v2"), visibility: "public" }, p.key);
    expect([201, 400]).toContain(revised.status);
    await stillRestricted();
    const viaTool = await tool("revise_artifact", { artifactId: page.artifactId, baseVersion: revised.status === 201 ? 2 : 1, html: html("v3"), visibility: "public" }, p.key);
    expect(typeof viaTool.isError).toBe("boolean");
    await stillRestricted();
    expect((await viewerSees(page.linkId)).readLinkedPage).toBeNull();
    // The tools a key has name no way to do it.
    const listed = await (await call("/mcp", { method: "POST", headers: headers(p.key, { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }), body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) })).text();
    const names = (JSON.parse(listed.startsWith("{") ? listed : /^data: ([^\r\n]*)/m.exec(listed)![1]!).result.tools as { name: string }[]).map((t) => t.name);
    expect(names.filter((n) => /visib|public|new_pages|setting/i.test(n))).toEqual([]);
    expect(await env.DB.prepare("SELECT new_pages FROM accounts WHERE id = ?").bind(p.accountId).first("new_pages")).toBeNull();
    // The core's two writes need a session: a made-up token with a key's own fingerprint is no session.
    const ctx = { store, now: new Date(), viewBase: VIEW, houseGithubId: undefined };
    for (const token of [p.key, "", undefined, KEY]) {
      expect((await setMyPageVisibility({ token, csrf: p.csrf, artifactId: page.artifactId, visibility: "public" }, ctx)).ok).toBe(false);
      expect((await setMyNewPages({ token, csrf: p.csrf, newPages: "public" }, ctx)).ok).toBe(false);
    }
    await stillRestricted();
  });

  it("answers another account's restricted page as an unknown page everywhere a key reaches", async () => {
    const owner = await person();
    const other = await person();
    const page = await publishAs(owner, "not yours");
    const unknown = "01a27cc6-8a49-7681-adac-468b80dd13f5";
    const http = async (id: string) => {
      const out: unknown[] = [];
      for (const [method, path, body] of [
        ["GET", `/v1/artifacts/${id}`, undefined],
        ["GET", `/v1/artifacts/${id}/versions/1`, undefined],
        ["GET", `/v1/artifacts/${id}/preview`, undefined],
        ["POST", `/v1/artifacts/${id}/versions`, { baseVersion: 1, html: html("x") }],
        ["POST", `/v1/artifacts/${id}/take-down`, {}],
        ["POST", `/v1/artifacts/${id}/state`, { key: "k", value: 1, baseSeq: 0 }],
        ["POST", `/v1/artifacts/${id}/state/read`, {}],
      ] as const) {
        const response = await call(path, { method, headers: headers(other.key, body ? { "Content-Type": "application/json" } : {}), ...(body ? { body: JSON.stringify(body) } : {}) });
        out.push([method, path.replace(id, "ID"), response.status, await response.json()]);
      }
      return out;
    };
    expect(await http(page.artifactId)).toEqual(await http(unknown));
    const viaMcp = async (id: string) => {
      const out: unknown[] = [];
      for (const [name, args] of [["get_artifact", { artifactId: id }], ["read_artifact", { artifactId: id, version: 1 }], ["revise_artifact", { artifactId: id, baseVersion: 1, html: html("x") }], ["take_down_artifact", { artifactId: id }], ["read_state", { artifactId: id }], ["show_page", { artifactId: id }]] as const) {
        const r = await tool(name, args, other.key);
        out.push([name, r.isError, r.structuredContent]);
      }
      return out;
    };
    expect(await viaMcp(page.artifactId)).toEqual(await viaMcp(unknown));
    const listed = (await (await call("/v1/artifacts", { headers: headers(other.key) })).json<any>()).artifacts;
    expect(listed).toEqual([]);
    // The owner's session sees it; the stranger's session gets what an unknown id gets.
    expect((await app(`/_api/pages/${page.artifactId}`, { token: owner.token })).status).toBe(200);
    const stranger = await app(`/_api/pages/${page.artifactId}`, { token: other.token });
    const nothing = await app(`/_api/pages/${unknown}`, { token: other.token });
    expect([stranger.status, await stranger.text()]).toEqual([nothing.status, await nothing.text()]);
    expect(stranger.status).toBe(404);
  });
});

describe("the app serves a restricted page to its owner", () => {
  it("lets the owner's session read it, preview it and open its frame address, and gives no one else any of it", async () => {
    const owner = await person();
    const other = await person();
    const page = await publishAs(owner, "frame me");
    const read = await app(`/_api/pages/${page.artifactId}`, { token: owner.token });
    expect(await read.json()).toMatchObject({ id: page.artifactId, state: "published", visibility: "restricted", openUrl: null });
    expect((await app(`/_api/pages/${page.artifactId}/preview`, { token: owner.token })).status).toBe(200);
    const frame = (token: string | null) => app(`/_frame/pages/${page.artifactId}?v=1`, { token, headers: { "Sec-Fetch-Dest": "iframe", "Sec-Fetch-Site": "same-origin" } });
    const mine = await frame(owner.token);
    expect(mine.status).toBe(200);
    expect(await mine.text()).toContain("frame me");
    const theirs = await frame(other.token);
    const none = await frame(null);
    expect([theirs.status, none.status]).toEqual([404, 404]);
    expect(await theirs.text()).toBe(await none.text());
    // Its card has no public address: the app's own view is where it opens.
    const list = await (await app("/_api/pages", { token: owner.token })).json<any>();
    expect(list.pages[0]).toMatchObject({ id: page.artifactId, visibility: "restricted", openUrl: null });
    // The page address opens the shell for the owner, and a signed-out visitor is sent home keeping only the way back.
    expect((await app(`/pages/${page.artifactId}`, { token: owner.token })).status).toBe(200);
    const signedOut = await app(`/pages/${page.artifactId}`);
    expect([signedOut.status, signedOut.headers.get("location")]).toEqual([303, "/"]);
    const cookie = signedOut.headers.getSetCookie();
    expect(cookie).toHaveLength(1);
    expect(cookie[0]).toMatch(/^__Host-authorize=[A-Za-z0-9_-]+; Max-Age=600; Path=\/; Secure; HttpOnly; SameSite=Lax$/);
    expect(atob(cookie[0]!.split(";")[0]!.split("=")[1]!.replaceAll("-", "+").replaceAll("_", "/"))).toBe(`page=${page.artifactId}`);
    // Another screen keeps today's answer: no cookie.
    expect((await app("/pages")).headers.getSetCookie()).toEqual([]);
  });

  it("tells the Account screen what new pages start as", async () => {
    const p = await person();
    const account = async () => (await (await app("/_api/account", { token: p.token })).json<any>()).newPages;
    expect(await account()).toBe("restricted");
    await defaultTo(p, "public");
    expect(await account()).toBe("public");
  });
});
