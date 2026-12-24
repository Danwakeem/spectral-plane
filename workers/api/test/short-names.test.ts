// A page's short name on its owner's domain (T-0246, FDN-103, FDN-104): set through the app's session route POST /_api/pages/name, read by the viewer's by-name reads
// (T-0236) and by a short address an agent gives. No capability connects a domain yet, so a live `domains` row is written by hand, as in sites.test.ts.
import { isPageName, NO_SUCH_LINK, readSession, signIn, viewSite, viewSitePage, viewSiteState } from "@spectral/core";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { deleteExpiredE2e } from "../src/cleanup";
import worker from "../src/index";
import { artifactStore } from "../src/store";
import { call, env, headers, META, migrate, rpc, tool } from "./helpers";

const APP = "https://app.speck.page";
const FOUNDER = "founder-test-key";
const HOST = "pages.example.test";
const AT = "2026-12-01T00:00:00.000Z";
const store = () => artifactStore(env);
const reading = () => ({ store: store() });

beforeAll(migrate);
beforeEach(async () => {
  await env.DB.batch(
    ["domains", "page_names", "space_members", "spaces", "page_grants", "takedowns", "links", "versions", "artifacts", "sessions", "account_keys", "identities", "accounts"].map((t) =>
      env.DB.prepare(`DELETE FROM ${t}`),
    ),
  );
});

interface Person { accountId: string; key: string; token: string; csrf: string }
let next = 4600;
async function person(): Promise<Person> {
  const subject = String(next++);
  const made = await (await call("/v1/accounts", { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" })).json<{ accountId: string; key: string }>();
  await env.DB.prepare("UPDATE accounts SET github_id = ?, github_login = ? WHERE id = ?").bind(Number(subject), `n${subject}`, made.accountId).run();
  const ctx = { principal: null, store: store(), now: new Date() };
  const signed = await signIn({ provider: "github", subject, name: `n${subject}` }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  const read = await readSession({ token: signed.value.token }, ctx);
  if (!read.ok) throw new Error("session");
  return { accountId: made.accountId, key: made.key, token: signed.value.token, csrf: read.value.csrf };
}

interface Said { status: number; text: string; body: any }
async function app(path: string, p: Person, fields?: Record<string, unknown>, extra: Record<string, string> = {}): Promise<Said> {
  const request = new Request(APP + path, {
    redirect: "manual",
    method: fields ? "POST" : "GET",
    headers: { Cookie: `__Host-session=${p.token}`, ...(fields ? { "Content-Type": "application/json", Origin: APP } : {}), ...extra },
    ...(fields ? { body: JSON.stringify({ csrf: p.csrf, ...fields }) } : {}),
  });
  const response = await worker.fetch(request as never, env);
  const text = await response.text();
  let body: any = null;
  try {
    body = JSON.parse(text);
  } catch {
    // not JSON
  }
  return { status: response.status, text, body };
}
const setName = (p: Person, artifactId: string, name: unknown, more: Record<string, unknown> = {}) => app("/_api/pages/name", p, { artifactId, name, ...more });
async function named(p: Person, artifactId: string, name: string) {
  const r = await setName(p, artifactId, name);
  expect(r.status, r.text).toBe(200);
}

const sql = (query: string, ...binds: unknown[]) => env.DB.prepare(query).bind(...binds).run();
const domain = (owner: string, hostname = HOST, state = "live") =>
  sql("INSERT INTO domains (id, owner, hostname, token, state, held, created_by, created_at) VALUES (?, ?, ?, 'tok', ?, 1, 'x', ?)", crypto.randomUUID(), owner, hostname, state, AT);
const member = (space: string, p: Person, role: string) => sql("INSERT OR REPLACE INTO space_members (space_id, account_id, role, added_at) VALUES (?, ?, ?, ?)", space, p.accountId, role, AT);
async function spaceOf(admin: Person) {
  const id = crypto.randomUUID();
  await sql("INSERT INTO spaces (id, name, created_by, created_at, public_pages) VALUES (?, 'Team', ?, ?, 1)", id, admin.accountId, AT);
  await member(id, admin, "admin");
  return id;
}

/** A public page of `p` (or of `space`), with its link id. */
async function page(p: Person, text = "one", space?: string) {
  const response = await call("/v1/artifacts", {
    method: "POST",
    headers: headers(p.key, { "Content-Type": "application/json" }),
    body: JSON.stringify({ title: `Plan ${text}`, html: `<!doctype html>${META}<p>${text}</p>` }),
  });
  expect(response.status).toBe(201);
  const id = (await response.json<{ artifactId: string }>()).artifactId;
  await sql("UPDATE artifacts SET visibility = NULL WHERE id = ?", id);
  if (space) await sql("UPDATE artifacts SET owner = ? WHERE id = ?", space, id);
  const linkId = (await env.DB.prepare("SELECT link_id FROM links WHERE artifact_id = ?").bind(id).first<{ link_id: string }>())!.link_id;
  return { id, linkId };
}

/** What the domain serves at `/<name>` (or `/a/<linkId>`): the html, or the viewer's refusal. */
const open = async (input: { name?: string; linkId?: string }, host = HOST) => {
  const found = await viewSitePage({ host, ...input }, reading());
  return found.ok ? new TextDecoder().decode(found.value.html) : found.error.message;
};
const listed = async (host = HOST) => {
  const found = await viewSite({ host }, reading());
  return found.ok ? found.value.pages.map((p) => p.name) : null;
};
const nameRows = async () => (await env.DB.prepare("SELECT artifact_id AS id, name FROM page_names ORDER BY name").all<{ id: string; name: string }>()).results;

describe("naming a page of a space", () => {
  it("serves it at the name, lists it, moves with a rename and goes with removal, while the long link stays", async () => {
    const admin = await person();
    const space = await spaceOf(admin);
    await domain(space);
    const made = await page(admin, "roadmap", space);
    const set = await setName(admin, made.id, "  RoadMap ", { space });
    expect(set.body).toEqual({ artifactId: made.id, name: "roadmap" });
    expect(await open({ name: "roadmap" })).toContain("<p>roadmap</p>");
    expect(await listed()).toEqual(["roadmap"]);
    // The list and the one-page read carry the name and the domain.
    expect((await app(`/_api/pages?space=${space}`, admin)).body.pages[0]).toMatchObject({ domain: HOST, shortName: "roadmap" });
    expect((await app(`/_api/pages/${made.id}`, admin)).body).toMatchObject({ domain: HOST, shortName: "roadmap" });

    await named(admin, made.id, "plan-2");
    expect(await open({ name: "roadmap" })).toBe(NO_SUCH_LINK);
    expect(await open({ name: "plan-2" })).toContain("<p>roadmap</p>");
    // The old name may be used again, at once.
    const other = await page(admin, "other", space);
    await named(admin, other.id, "roadmap");
    expect(await open({ name: "roadmap" })).toContain("<p>other</p>");

    expect((await setName(admin, made.id, null)).body).toEqual({ artifactId: made.id, name: null });
    expect([await open({ name: "plan-2" }), await listed()]).toEqual([NO_SUCH_LINK, ["roadmap"]]);
    expect(await open({ linkId: made.linkId })).toContain("<p>roadmap</p>");
    expect((await app(`/_api/pages/${made.id}`, admin)).body).toMatchObject({ domain: HOST, shortName: null });
    // Removing a name that is not there is done, and changes nothing.
    expect((await setName(admin, made.id, null)).status).toBe(200);
  });

  it("says nothing of names or domains in any read where there is no domain", async () => {
    const p = await person();
    const made = await page(p);
    for (const read of [(await app("/_api/pages", p)).body.pages[0], (await app(`/_api/pages/${made.id}`, p)).body]) {
      expect(Object.keys(read)).not.toContain("domain");
      expect(Object.keys(read)).not.toContain("shortName");
    }
  });
});

describe("the naming rules", () => {
  it.each<[string, unknown, RegExp]>([
    ["an underscore", "a_b", /only the letters/],
    ["a dot", "robots.txt", /only the letters/],
    ["a space inside", "road map", /only the letters/],
    ["a slash", "a/b", /only the letters/],
    ["a non-ASCII letter", "café", /only the letters/],
    ["nothing", "   ", /at least one character/],
    ["a leading hyphen", "-plan", /start or end/],
    ["a trailing hyphen", "plan-", /start or end/],
    ["64 characters", "a".repeat(64), /at most 63/],
    ...["a", "i", "s", "sdk", "cdn-cgi", "favicon", "robots", "sitemap", "SDK"].map((word): [string, unknown, RegExp] => [`the reserved ${word}`, word, /keeps for itself/]),
    ["the shape of a link id", "0".repeat(26), /shape of a link id/],
    ["a number", 7, /must be text/],
    ["no name field", undefined, /must be text/],
  ])("refuses %s in plain words and stores nothing", async (_label, name, words) => {
    const p = await person();
    await domain(p.accountId);
    const made = await page(p);
    const r = await setName(p, made.id, name);
    expect([r.status, r.body.error.code]).toEqual([400, "invalid_request"]);
    expect(r.body.error.message).toMatch(words);
    expect(await nameRows()).toEqual([]);
  });

  it("takes 63 characters, digits and hyphens; refuses a name the owner already uses; lets two owners have the same one", async () => {
    const [a, b] = [await person(), await person()];
    await domain(a.accountId);
    await domain(b.accountId, "b.example.test");
    const [first, second, theirs] = [await page(a, "first"), await page(a, "second"), await page(b, "theirs")];
    await named(a, first.id, `x-${"9".repeat(61)}`);
    await named(a, first.id, "roadmap");
    // Its own name again is no clash.
    await named(a, first.id, "ROADMAP");
    const taken = await setName(a, second.id, "Roadmap");
    expect([taken.status, taken.body.error.code]).toEqual([409, "conflict"]);
    expect(taken.body.error.message).toMatch(/already has that name/);
    await named(b, theirs.id, "roadmap");
    expect([await open({ name: "roadmap" }), await open({ name: "roadmap" }, "b.example.test")]).toEqual([expect.stringContaining("first"), expect.stringContaining("theirs")]);
    expect((await nameRows()).length).toBe(2);
  });
});

describe("who may name", () => {
  it("has no route or tool for a key, and the app's route refuses one", async () => {
    const p = await person();
    await domain(p.accountId);
    const made = await page(p);
    const byKey = await app("/_api/pages/name", p, { artifactId: made.id, name: "x1" }, { Authorization: `Bearer ${p.key}` });
    expect(byKey.status).toBe(403);
    const noSession = await app("/_api/pages/name", { ...p, token: "" }, { artifactId: made.id, name: "x1" });
    expect(noSession.status).toBe(401);
    expect((await app("/_api/pages/name", { ...p, csrf: "wrong" }, { artifactId: made.id, name: "x1" })).status).toBe(403);
    for (const path of ["/v1/artifacts/name", `/v1/artifacts/${made.id}/name`, "/_api/pages/name"]) {
      const r = await call(path, { method: "POST", headers: headers(p.key, { "Content-Type": "application/json" }), body: JSON.stringify({ artifactId: made.id, name: "x1" }) });
      expect(r.status, path).not.toBe(200);
    }
    const tools = (await rpc("tools/list", {}, p.key)).result.tools as { name: string; inputSchema: { properties?: Record<string, unknown> } }[];
    expect(tools.filter((t) => /short|domain|page_name|set_name/.test(t.name))).toEqual([]);
    expect(await nameRows()).toEqual([]);
  });

  it("is whoever may change the page's visibility: not a Viewer, a stranger or a grantee; a Contributor only while the page is shown", async () => {
    const [admin, contributor, viewer, stranger, grantee] = [await person(), await person(), await person(), await person(), await person()];
    const space = await spaceOf(admin);
    await member(space, contributor, "contributor");
    await member(space, viewer, "viewer");
    await domain(space);
    await domain(stranger.accountId, "s.example.test");
    const made = await page(admin, "one", space);
    const mine = await page(grantee, "mine");
    await sql("INSERT INTO page_grants (artifact_id, grantee_kind, grantee_id, role, granted_by, created_at) VALUES (?, 'account', ?, 'edit', ?, ?)", made.id, grantee.accountId, admin.accountId, AT);
    const unknown = await setName(viewer, crypto.randomUUID(), "x1");
    expect(unknown.status).toBe(404);
    for (const who of [viewer, stranger, grantee]) {
      for (const name of ["x1", null]) {
        const r = await setName(who, made.id, name);
        expect([r.status, r.text]).toEqual([unknown.status, unknown.text]);
      }
    }
    // Naming a space the page is not in reaches nothing, and another person's personal page is unknown.
    expect((await setName(admin, made.id, "x1", { space: await spaceOf(admin) })).status).toBe(404);
    expect((await setName(stranger, mine.id, "x1")).text).toBe(unknown.text);
    expect(await nameRows()).toEqual([]);
    // Neither a Viewer's nor a grantee's read offers the control.
    expect(Object.keys((await app(`/_api/pages?space=${space}`, viewer)).body.pages[0])).not.toContain("domain");
    expect(Object.keys((await app(`/_api/pages/${made.id}`, grantee)).body)).not.toContain("domain");

    expect((await app(`/_api/pages/${made.id}`, contributor)).body).toMatchObject({ domain: HOST });
    await named(contributor, made.id, "team-plan");
    await sql("UPDATE links SET revoked_at = ? WHERE artifact_id = ?", AT, made.id);
    expect((await setName(contributor, made.id, "other")).status).toBe(404);
  });

  it("sends a space's Viewer who may edit a page by a grant no name or domain on any read, and an Admin both (T-0248)", async () => {
    const [admin, viewer] = [await person(), await person()];
    const space = await spaceOf(admin);
    await member(space, viewer, "viewer");
    await domain(space);
    const made = await page(admin, "one", space);
    await named(admin, made.id, "team-plan");
    await sql("INSERT INTO page_grants (artifact_id, grantee_kind, grantee_id, role, granted_by, created_at) VALUES (?, 'account', ?, 'edit', ?, ?)", made.id, viewer.accountId, admin.accountId, AT);
    const one = (await app(`/_api/pages/${made.id}`, viewer)).body;
    expect(one.role).toBe("edit");
    for (const read of [one, (await app(`/_api/pages/${made.id}?space=${space}`, viewer)).body, (await app(`/_api/pages?space=${space}`, viewer)).body.pages[0]]) {
      expect(read.id).toBe(made.id);
      expect(Object.keys(read)).not.toContain("domain");
      expect(Object.keys(read)).not.toContain("shortName");
    }
    expect((await setName(viewer, made.id, "other")).status).toBe(404);
    expect((await app(`/_api/pages/${made.id}`, admin)).body).toMatchObject({ domain: HOST, shortName: "team-plan" });
    expect((await app(`/_api/pages?space=${space}`, admin)).body.pages[0]).toMatchObject({ domain: HOST, shortName: "team-plan" });
  });

  it("needs a domain that is not being removed where the page is kept", async () => {
    const p = await person();
    const made = await page(p);
    const none = await setName(p, made.id, "x1");
    expect([none.status, none.body.error.code]).toEqual([409, "conflict"]);
    expect(none.body.error.message).toMatch(/no domain is connected/);
    // Another owner's domain is not this page's.
    await domain((await person()).accountId, "other.example.test");
    expect((await setName(p, made.id, "x1")).status).toBe(409);
    await domain(p.accountId, HOST, "removing");
    expect((await setName(p, made.id, "x1")).status).toBe(409);
    expect((await setName(p, made.id, null)).status).toBe(409);
    expect(await nameRows()).toEqual([]);
    // A domain on its way to being live may be named for already; the viewer serves nothing from it yet.
    await domain(p.accountId, HOST, "waiting");
    await named(p, made.id, "x1");
    expect(await listed()).toBeNull();
    // Nor does any read show an address on a domain that is not live: a claim proves nothing (T-0260).
    for (const state of ["waiting", "issuing", "failed"]) {
      await sql("UPDATE domains SET state = ? WHERE owner = ? AND state <> 'removing'", state, p.accountId);
      expect(Object.keys((await app(`/_api/pages/${made.id}`, p)).body)).not.toContain("domain");
      expect(Object.keys((await app("/_api/pages", p)).body.pages[0])).not.toContain("shortName");
    }
    await sql("UPDATE domains SET state = 'live' WHERE owner = ? AND state <> 'removing'", p.accountId);
    expect((await app(`/_api/pages/${made.id}`, p)).body).toMatchObject({ domain: HOST, shortName: "x1" });
  });
});

describe("names stay true", () => {
  it("drops the name when the page is moved, so the old address answers as unknown", async () => {
    const admin = await person();
    const space = await spaceOf(admin);
    await domain(space);
    await domain(admin.accountId, "me.example.test");
    const made = await page(admin, "one", space);
    await named(admin, made.id, "roadmap");
    const moved = await app("/_api/pages/move-space", admin, { artifactIds: [made.id] });
    expect(moved.body.results).toEqual([{ artifactId: made.id, ok: true, moved: true }]);
    expect(await nameRows()).toEqual([]);
    expect([await open({ name: "roadmap" }), await open({ name: "roadmap" }, "me.example.test")]).toEqual([NO_SUCH_LINK, NO_SUCH_LINK]);
    // Moved back: it does not come back by itself.
    expect((await app("/_api/pages/move-space", admin, { artifactIds: [made.id], target: space })).status).toBe(200);
    expect(await open({ name: "roadmap" })).toBe(NO_SUCH_LINK);
  });

  it("deletes the name with the page, and the name can be used again", async () => {
    const p = await person();
    await domain(p.accountId);
    const gone = await page(p, "gone");
    await named(p, gone.id, "roadmap");
    // The only thing that deletes pages is the daily clean-up of smoke-test pages.
    await sql("UPDATE artifacts SET created_by = 'e2e', created_at = ? WHERE id = ?", "2020-01-01T00:00:00.000Z", gone.id);
    await deleteExpiredE2e(env, new Date());
    expect(await nameRows()).toEqual([]);
    const fresh = await page(p, "fresh");
    await named(p, fresh.id, "roadmap");
    expect(await open({ name: "roadmap" })).toContain("fresh");
  });

  it("keeps the name of a private or archived page, which answers as unknown until the page is shown again; naming brings nothing back", async () => {
    const p = await person();
    await domain(p.accountId);
    const made = await page(p);
    await named(p, made.id, "roadmap");
    expect((await app("/_api/pages/visibility", p, { artifactId: made.id, visibility: "restricted" })).status).toBe(200);
    expect([await open({ name: "roadmap" }), await listed(), (await nameRows()).length]).toEqual([NO_SUCH_LINK, [], 1]);
    await named(p, made.id, "private-plan");
    expect(await open({ name: "private-plan" })).toBe(NO_SUCH_LINK);
    expect((await app("/_api/pages/visibility", p, { artifactId: made.id, visibility: "public" })).status).toBe(200);
    expect(await open({ name: "private-plan" })).toContain("one");

    expect((await app("/_api/pages/take-down", p, { artifactId: made.id })).status).toBe(200);
    for (const name of ["private-plan", "again", null, "back"]) {
      expect((await setName(p, made.id, name)).status, String(name)).toBe(200);
      if (name !== null) expect(await open({ name })).toBe(NO_SUCH_LINK);
      expect((await viewSiteState({ host: HOST, page: name ?? "back" }, reading())).ok).toBe(false);
    }
    expect([await listed(), await open({ linkId: made.linkId })]).toEqual([[], NO_SUCH_LINK]);
  });
});

describe("a short address given by an agent", () => {
  const lookup = async (link: string, key: string) => {
    const r = await call("/v1/artifacts/lookup", { method: "POST", headers: headers(key, { "Content-Type": "application/json" }), body: JSON.stringify({ link }) });
    return { status: r.status, text: await r.text() };
  };
  const idOf = async (link: string, key: string) => {
    const r = await lookup(link, key);
    expect(r.status, `${link}: ${r.text}`).toBe(200);
    return (JSON.parse(r.text) as { artifactId: string }).artifactId;
  };

  it("finds the page by /<name> and by /a/<linkId> on a live domain, private pages included for a caller who may read them", async () => {
    const p = await person();
    await domain(p.accountId);
    const made = await page(p);
    await named(p, made.id, "roadmap");
    for (const link of [`https://${HOST}/roadmap`, `HTTPS://Pages.Example.Test/roadmap?x=1#top`, `https://${HOST}./roadmap`, `https://${HOST}/a/${made.linkId}`]) {
      expect(await idOf(link, p.key), link).toBe(made.id);
    }
    expect((await tool("get_artifact", { link: `https://${HOST}/roadmap` }, p.key)).structuredContent.artifactId).toBe(made.id);
    await sql("UPDATE artifacts SET visibility = 'restricted' WHERE id = ?", made.id);
    expect(await idOf(`https://${HOST}/roadmap`, p.key)).toBe(made.id);
  });

  it("answers as for an unknown link for everything else", async () => {
    const [a, b] = [await person(), await person()];
    await domain(a.accountId);
    await domain(b.accountId, "b.example.test");
    const made = await page(a);
    await named(a, made.id, "roadmap");
    const unknown = await lookup(`https://speck.page/a/${"0".repeat(26)}`, a.key);
    expect(unknown.status).toBe(404);
    for (const link of [
      "https://example.test/roadmap",
      "https://speck.page/roadmap",
      "https://b.example.test/roadmap",
      `https://${HOST}/other`,
      `https://${HOST}/roadmap/`,
      `https://${HOST}/x/roadmap`,
      `https://${HOST}/Roadmap`,
      `https://${HOST}:8443/roadmap`,
      `https://${HOST}:443/roadmap`,
      `http://${HOST}/roadmap`,
      `https://user@${HOST}/roadmap`,
      `${HOST}/roadmap`,
    ]) {
      expect(await lookup(link, a.key), link).toEqual(unknown);
    }
    // Another person, who may not read the private page: the same words as for no page at all.
    await sql("UPDATE artifacts SET visibility = 'restricted' WHERE id = ?", made.id);
    expect(await lookup(`https://${HOST}/roadmap`, b.key)).toEqual(await lookup(`https://speck.page/a/${"0".repeat(26)}`, b.key));
    // A domain that is not live finds nothing, even for the owner.
    await sql("UPDATE domains SET state = 'issuing' WHERE owner = ?", a.accountId);
    expect(await lookup(`https://${HOST}/roadmap`, a.key)).toEqual(unknown);
  });

  it("reads no domain for a link id or a /a/ link", async () => {
    const p = await person();
    const made = await page(p);
    const { getArtifact } = await import("@spectral/core");
    const reads: string[] = [];
    const real = store();
    const counting = new Proxy(real, { get: (t, k: keyof typeof real) => (k === "readLiveDomain" || k === "findByName" ? (...args: unknown[]) => (reads.push(k), (t[k] as any)(...args)) : t[k]) });
    for (const link of [made.linkId, `https://speck.page/a/${made.linkId}`]) {
      expect((await getArtifact({ link }, { principal: { label: "founder" }, store: counting })).ok).toBe(true);
    }
    expect(reads).toEqual([]);
  });

  it("shares the viewer's name rule", () => {
    expect([isPageName("road-map"), isPageName("sitemap"), isPageName("-x")]).toEqual([true, false, false]);
  });
});
