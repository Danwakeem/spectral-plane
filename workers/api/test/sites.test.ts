// A space's own domain, as the viewer reads it (T-0236, R-0027 §7 and §8). The rules are here; what the viewer serves
// from them is in workers/view/test/sites.test.mjs. Rows of `domains` and `page_names` are written by hand: no
// capability writes them yet.
import {
  isPageName,
  NO_SUCH_LINK,
  normalHost,
  SITE_LIST_LIMIT,
  sha256Hex,
  viewImage,
  viewSite,
  viewSiteHost,
  viewSiteImage,
  viewSitePage,
  viewSitePreview,
  viewSiteState,
  writeSiteState,
} from "@spectral/core";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { artifactStore } from "../src/store";
import { call, env, headers, META, migrate } from "./helpers";

const FOUNDER = "founder-test-key";
const store = artifactStore(env);
const ctx = { store };
const NOW = new Date();
const AT = "2026-12-01T00:00:00.000Z";

beforeAll(migrate);
beforeEach(async () => {
  await env.DB.batch(
    ["domains", "page_names", "state_changes", "state_slots", "images", "takedowns", "links", "versions", "artifacts", "space_members", "spaces"].map((t) =>
      env.DB.prepare(`DELETE FROM ${t}`),
    ),
  );
});

const post = (path: string, body: unknown, key: string) =>
  call(path, { method: "POST", headers: headers(key, { "Content-Type": "application/json" }), body: JSON.stringify(body) });
const person = async () =>
  (await post("/v1/accounts", {}, FOUNDER)).json<{ accountId: string; key: string }>();
const html = (text: string) => `<!doctype html><html><head>${META}</head><body><p>${text}</p></body></html>`;

/** A person's page, public unless said otherwise, with a short name if one is given. */
async function page(owner: { accountId: string; key: string }, text: string, { name, visibility = null }: { name?: string; visibility?: string | null } = {}) {
  const made = await (await post("/v1/artifacts", { title: text, html: html(text) }, owner.key)).json<{ artifactId: string }>();
  await env.DB.prepare("UPDATE artifacts SET visibility = ? WHERE id = ?").bind(visibility, made.artifactId).run();
  const linkId = (await env.DB.prepare("SELECT link_id FROM links WHERE artifact_id = ?").bind(made.artifactId).first<{ link_id: string }>())!.link_id;
  if (name) await named(made.artifactId, owner.accountId, name);
  return { artifactId: made.artifactId, linkId };
}
const named = (artifactId: string, owner: string, name: string) =>
  env.DB.prepare("INSERT OR REPLACE INTO page_names (artifact_id, owner, name, set_at) VALUES (?, ?, ?, ?)").bind(artifactId, owner, name, AT).run();
const domain = (owner: string, hostname: string, state = "live", held = 1) =>
  env.DB.prepare("INSERT INTO domains (id, owner, hostname, token, state, held, created_by, created_at) VALUES (?, ?, ?, 'tok', ?, ?, 'x', ?)")
    .bind(crypto.randomUUID(), owner, hostname, state, held, AT)
    .run();
const sql = (query: string, ...binds: unknown[]) => env.DB.prepare(query).bind(...binds).run();

const HOST = "pages.example.com";
const isLive = async (host: unknown) => (await viewSiteHost({ host }, ctx)).ok;
const open = async (input: { linkId?: string; name?: string }, host = HOST) => {
  const result = await viewSitePage({ host, ...input }, ctx);
  return result.ok ? new TextDecoder().decode(result.value.html) : result.error;
};
const UNKNOWN = { code: "not_found", message: NO_SUCH_LINK };
const listed = async () => {
  const result = await viewSite({ host: HOST }, ctx);
  return result.ok ? result.value.pages.map((p) => p.name) : null;
};

/** Two people, each with a live domain and a public named page "roadmap". */
async function two() {
  const a = await person();
  const b = await person();
  await domain(a.accountId, HOST);
  await domain(b.accountId, "b.example.org");
  return { a, b, mine: await page(a, "A roadmap", { name: "roadmap" }), theirs: await page(b, "B roadmap", { name: "roadmap" }) };
}

describe("host names and short names", () => {
  it.each([
    ["pages.example.com", "pages.example.com"],
    ["PAGES.Example.COM", "pages.example.com"],
    ["pages.example.com.", "pages.example.com"],
    ["bücher.example.com", "xn--bcher-kva.example.com"],
  ])("normalises %s", (input, host) => expect(normalHost(input)).toBe(host));

  it.each([
    "pages.example.com:443", "pages.example.com/x", "*.example.com", "a@pages.example.com", "pages%2eexample.com", " pages.example.com",
    "pages.example.com..", "localhost", "192.0.2.1", "0x7f.1", "[2001:db8::1]", "example..com", "-a.example.com", "a_b.example.com",
    "pages.example.com; script-src *", "", "a.".repeat(200) + "com", null, 7,
  ])("refuses the host %j", (input) => expect(normalHost(input)).toBeNull());

  it("allows the short names of the note's shape and no others", () => {
    for (const name of ["roadmap", "a1", "x", "road-map-2", "a".repeat(63)]) expect(isPageName(name), name).toBe(true);
    for (const name of ["", "-a", "a-", "Roadmap", "road map", "robots.txt", "_sdk", "a/b", "%61b", "a".repeat(64), "0".repeat(26), "a", "i", "s", "sdk", "cdn-cgi", "favicon", "robots", "sitemap", 4]) {
      expect(isPageName(name), String(name)).toBe(false);
    }
  });
});

describe("a host is a domain only while its row is live", () => {
  it("answers for the live row's name in any case and with a trailing dot, and for no look-alike", async () => {
    const a = await person();
    await domain(a.accountId, HOST);
    for (const host of [HOST, "Pages.EXAMPLE.com", `${HOST}.`]) expect(await viewSiteHost({ host }, ctx), host).toEqual({ ok: true, value: { hostname: HOST } });
    for (const host of ["example.com", "xpages.example.com", "x.pages.example.com", "pages.example.com.evil.org", "pages-example.com", `${HOST}:8443`, `${HOST}..`, undefined]) {
      expect(await isLive(host), String(host)).toBe(false);
    }
  });

  it.each(["waiting", "issuing", "failed", "removing"])("serves nothing from a row that is %s", async (state) => {
    const a = await person();
    await domain(a.accountId, HOST, state);
    const made = await page(a, "A", { name: "roadmap" });
    expect(await isLive(HOST)).toBe(false);
    expect(await open({ name: "roadmap" })).toEqual(UNKNOWN);
    expect(await open({ linkId: made.linkId })).toEqual(UNKNOWN);
    expect(await listed()).toBeNull();
  });

  it("is nothing while its owner is suspended, and while a space's creator is", async () => {
    const a = await person();
    await domain(a.accountId, HOST);
    const space = crypto.randomUUID();
    await sql("INSERT INTO spaces (id, name, created_by, created_at) VALUES (?, 's', ?, ?)", space, a.accountId, AT);
    await domain(space, "space.example.com");
    expect([await isLive(HOST), await isLive("space.example.com")]).toEqual([true, true]);
    await sql("UPDATE accounts SET suspended_at = ? WHERE id = ?", AT, a.accountId);
    expect([await isLive(HOST), await isLive("space.example.com")]).toEqual([false, false]);
  });

  it("holds one row per owner and per name past the DNS check, and no claim blocks before it", async () => {
    await domain("one", HOST, "waiting", 0);
    await domain("two", HOST, "failed", 0);
    await domain("three", HOST, "live");
    await expect(domain("four", HOST, "issuing", 0)).rejects.toThrow(/UNIQUE/);
    await expect(domain("four", HOST, "failed", 1)).rejects.toThrow(/UNIQUE/);
    await expect(domain("three", "other.example.com", "waiting", 0)).rejects.toThrow(/UNIQUE/);
    await domain("five", "old.example.com", "removing");
    await domain("five", "new.example.com", "live");
    await sql("INSERT INTO page_names (artifact_id, owner, name, set_at) VALUES ('p1', 'one', 'roadmap', ?)", AT);
    await expect(sql("INSERT INTO page_names (artifact_id, owner, name, set_at) VALUES ('p2', 'one', 'roadmap', ?)", AT)).rejects.toThrow(/UNIQUE/);
    await sql("INSERT INTO page_names (artifact_id, owner, name, set_at) VALUES ('p3', 'two', 'roadmap', ?)", AT);
  });
});

describe("only the domain owner's public pages", () => {
  it("serves the owner's page by name and by link, and answers another owner's as an unknown one", async () => {
    const { mine, theirs } = await two();
    expect(await open({ name: "roadmap" })).toContain("A roadmap");
    expect(await open({ linkId: mine.linkId })).toContain("A roadmap");
    expect(await open({ name: "roadmap" }, "b.example.org")).toContain("B roadmap");
    for (const input of [{ linkId: theirs.linkId }, { linkId: "0".repeat(26) }, { name: "nothing" }, { name: mine.linkId }]) {
      expect(await open(input), JSON.stringify(input)).toEqual(UNKNOWN);
    }
    expect(await viewSitePreview({ host: HOST, linkId: theirs.linkId }, ctx)).toEqual({ ok: false, error: UNKNOWN });
    expect(await listed()).toEqual(["roadmap"]);
  });

  it.each<[string, (a: { accountId: string }, made: { artifactId: string }) => Promise<unknown>]>([
    ["restricted", (_a, p) => sql("UPDATE artifacts SET visibility = 'restricted' WHERE id = ?", p.artifactId)],
    ["taken down", (_a, p) => sql("UPDATE links SET revoked_at = ? WHERE artifact_id = ?", AT, p.artifactId)],
    ["moved to another owner", (_a, p) => sql("UPDATE artifacts SET owner = 'elsewhere' WHERE id = ?", p.artifactId)],
  ])("neither serves nor lists a page that is %s, by any route", async (_what, change) => {
    const { a, mine } = await two();
    await change(a, mine);
    expect(await open({ name: "roadmap" })).toEqual(UNKNOWN);
    expect(await open({ linkId: mine.linkId })).toEqual(UNKNOWN);
    expect(await viewSiteState({ host: HOST, page: "roadmap" }, ctx)).toEqual({ ok: false, error: UNKNOWN });
    expect(await viewSiteState({ host: HOST, page: mine.linkId }, ctx)).toEqual({ ok: false, error: UNKNOWN });
    expect(await listed()).toEqual([]);
  });

  it("keeps a moved page's old name dead even on the new owner's domain", async () => {
    const { b, mine } = await two();
    await sql("DELETE FROM page_names WHERE owner = ?", b.accountId);
    await sql("UPDATE artifacts SET owner = ? WHERE id = ?", b.accountId, mine.artifactId);
    expect(await open({ name: "roadmap" }, "b.example.org")).toEqual(UNKNOWN);
    expect(await open({ linkId: mine.linkId }, "b.example.org")).toContain("A roadmap");
  });

  it("drops an old name on a rename, keeps the long link, and never lists an unnamed or reserved one", async () => {
    const { a, mine } = await two();
    await page(a, "shared by hand");
    const reserved = await page(a, "reserved");
    await named(reserved.artifactId, a.accountId, "sitemap");
    expect(await listed()).toEqual(["roadmap"]);
    expect(await open({ name: "sitemap" })).toEqual(UNKNOWN);
    await named(mine.artifactId, a.accountId, "plan");
    expect(await open({ name: "roadmap" })).toEqual(UNKNOWN);
    expect(await open({ name: "plan" })).toContain("A roadmap");
    expect(await open({ linkId: mine.linkId })).toContain("A roadmap");
  });

  it("shows what the long link shows: the pinned version, with its title and date", async () => {
    const { a, mine } = await two();
    expect((await post(`/v1/artifacts/${mine.artifactId}/versions`, { title: "A second", html: html("A second"), baseVersion: 1 }, a.key)).status).toBe(201);
    expect(await open({ name: "roadmap" })).toContain("A second");
    await sql("UPDATE links SET pinned_version = 1 WHERE artifact_id = ?", mine.artifactId);
    expect(await open({ name: "roadmap" })).toContain("A roadmap");
    const site = await viewSite({ host: HOST }, ctx);
    expect(site.ok && site.value.pages.map((p) => p.title)).toEqual(["A roadmap"]);
  });

  it(`lists at most ${SITE_LIST_LIMIT} pages, newest first`, async () => {
    const a = await person();
    await domain(a.accountId, HOST);
    const statements = [];
    for (let i = 0; i <= SITE_LIST_LIMIT; i++) {
      const id = `p${String(i).padStart(3, "0")}`;
      const at = new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString();
      statements.push(
        env.DB.prepare("INSERT INTO artifacts (id, title, current_version, created_at, created_by, owner) VALUES (?, ?, 1, ?, 'x', ?)").bind(id, id, at, a.accountId),
        env.DB.prepare("INSERT INTO versions (artifact_id, version, r2_key, sha256, bytes, created_at, created_by) VALUES (?, 1, 'k', 's', 1, ?, 'x')").bind(id, at),
        env.DB.prepare("INSERT INTO links (link_hash, artifact_id, created_at) VALUES (?, ?, ?)").bind(id, id, at),
        env.DB.prepare("INSERT INTO page_names (artifact_id, owner, name, set_at) VALUES (?, ?, ?, ?)").bind(id, a.accountId, id, at),
      );
    }
    await env.DB.batch(statements);
    const names = (await listed())!;
    expect(names).toHaveLength(SITE_LIST_LIMIT);
    expect([names[0], names.at(-1)]).toEqual(["p100", "p001"]);
  });
});

describe("what the home's cards are given", () => {
  const shot = (artifactId: string, version: number, key: string | null) =>
    sql("UPDATE versions SET screenshot_key = ? WHERE artifact_id = ? AND version = ?", key, artifactId, version);

  it("is the name, title, date and whether there is a screenshot, by the rule the preview answers by", async () => {
    const { a, mine } = await two();
    const card = async () => {
      const site = await viewSite({ host: HOST }, ctx);
      return site.ok ? site.value.pages : null;
    };
    const preview = async () => (await viewSitePreview({ host: HOST, name: "roadmap" }, ctx)).ok;
    expect(await card()).toEqual([{ name: "roadmap", title: "A roadmap", date: expect.any(String), hasPicture: false }]);
    expect(await preview()).toBe(false);

    await env.ARTIFACTS.put("shots/one", new Uint8Array([1]));
    await shot(mine.artifactId, 1, "shots/one");
    expect([(await card())![0]!.hasPicture, await preview()]).toEqual([true, true]);

    // A new version without its own screenshot yet: the earlier one stands in, on the card as at the address.
    expect((await post(`/v1/artifacts/${mine.artifactId}/versions`, { title: "A second", html: html("A second"), baseVersion: 1 }, a.key)).status).toBe(201);
    expect([(await card())![0]!.hasPicture, await preview()]).toEqual([true, true]);

    await sql("UPDATE artifacts SET visibility = 'restricted' WHERE id = ?", mine.artifactId);
    expect([await card(), await preview()]).toEqual([[], false]);
  });
});

describe("pictures", () => {
  async function picture(artifactId: string, id: string) {
    await env.ARTIFACTS.put(`images/${id}`, new Uint8Array([1, 2, 3]));
    await sql("INSERT INTO images (id_hash, artifact_id, r2_key, content_type, sha256, bytes, created_at, created_by) VALUES (?, ?, ?, 'image/png', 's', 3, ?, 'x')", await sha256Hex(id), artifactId, `images/${id}`, AT);
  }
  const [MINE, THEIRS] = ["1".repeat(26), "2".repeat(26)];

  it("serves a domain only the pictures of its owner's public pages: the restricted-page fallback stays on speck.page", async () => {
    const { a, mine, theirs } = await two();
    await picture(mine.artifactId, MINE);
    await picture(theirs.artifactId, THEIRS);
    const got = async (imageId: string) => (await viewSiteImage({ host: HOST, imageId }, ctx)).ok;
    expect([await got(MINE), await got(THEIRS), await got("3".repeat(26))]).toEqual([true, false, false]);
    await sql("UPDATE artifacts SET visibility = 'restricted' WHERE id = ?", mine.artifactId);
    expect(await got(MINE)).toBe(false);
    expect((await viewImage({ imageId: MINE }, ctx)).ok).toBe(true);
    await sql("UPDATE artifacts SET visibility = NULL WHERE id = ?", mine.artifactId);
    await sql("UPDATE accounts SET suspended_at = ? WHERE id = ?", AT, a.accountId);
    expect(await got(MINE)).toBe(false);
  });
});

describe("state on a domain", () => {
  async function slot(owner: { key: string }, artifactId: string) {
    expect((await post(`/v1/artifacts/${artifactId}/state`, { key: "k", value: "one", baseSeq: 0 }, owner.key)).status).toBe(200);
    await sql("UPDATE artifacts SET visitor_edits = 'on' WHERE id = ?", artifactId);
  }
  const change = (page: string, value: string, baseSeq: number) =>
    writeSiteState({ host: HOST, page, body: new TextEncoder().encode(JSON.stringify({ key: "k", value, baseSeq })) }, { store, now: NOW });
  const value = async (artifactId: string) => (await env.DB.prepare("SELECT value FROM state_slots WHERE artifact_id = ?").bind(artifactId).first<{ value: string }>())!.value;

  it("reads and changes the owner's page by name and by link, and no one else's", async () => {
    const { a, b, mine, theirs } = await two();
    await slot(a, mine.artifactId);
    await slot(b, theirs.artifactId);
    expect(await change("roadmap", "two", 1)).toEqual({ ok: true, value: { key: "k", seq: 2 } });
    expect(await change(mine.linkId, "three", 2)).toEqual({ ok: true, value: { key: "k", seq: 3 } });
    expect(await viewSiteState({ host: HOST, page: "roadmap" }, ctx)).toMatchObject({ ok: true, value: { visitorsCanChange: true, slots: { k: { value: "three" } } } });
    expect(await change(theirs.linkId, "taken", 1)).toEqual({ ok: false, error: UNKNOWN });
    expect(await viewSiteState({ host: HOST, page: theirs.linkId }, ctx)).toEqual({ ok: false, error: UNKNOWN });
    expect(await value(theirs.artifactId)).toBe('"one"');
  });

  it("keeps the owner's setting: view only is refused", async () => {
    const { a, mine } = await two();
    await slot(a, mine.artifactId);
    await sql("UPDATE artifacts SET visitor_edits = NULL WHERE id = ?", mine.artifactId);
    expect(await change("roadmap", "two", 1)).toMatchObject({ ok: false, error: { code: "refused" } });
  });

  it("holds the owner in the write's own statement, not only in the check before it", async () => {
    const { a, b, theirs } = await two();
    await slot(b, theirs.artifactId);
    const outcome = await store.changeSlotAsGuest({
      linkHash: await sha256Hex(theirs.linkId), onSite: a.accountId, key: "k", value: '"taken"', baseSeq: 1,
      at: NOW.toISOString(), since: AT, maxSince: 100, keepChanges: 100,
    });
    expect(outcome).toEqual({ kind: "gone" });
    expect(await value(theirs.artifactId)).toBe('"one"');
  });
});
