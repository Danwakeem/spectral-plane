// What the viewer serves on a connected domain, and on every other host that is not its own (T-0236, R-0027 §7),
// against both real Workers in local workerd. The rules behind it are in workers/api/test/sites.test.ts.
// Rows of `domains` and `page_names` are written by hand: no capability writes them yet.
import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { META, startWorkers } from "./workers.mjs";

const OWN = "https://speck.page";
const WORKERS_DEV = "https://spectral-view.local.workers.dev";
const HOST = "pages.example.com";
const SITE = `https://${HOST}`;
const AT = "2026-12-01T00:00:00.000Z";
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1]);
const JPEG = new Uint8Array([255, 216, 255, 224, 1]);
const html = (text) => `<!doctype html><html><head>${META}</head><body><p>${text} héllo \0</p></body></html>`;

const policy = (also, icons) => {
  const at = (path) => (also ? `${OWN}${path} ${also}${path}` : `${OWN}${path}`);
  return (
    `sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' ${at("/_sdk/")}; style-src 'unsafe-inline' ${at("/_sdk/")}; ` +
    `img-src data: blob: ${at("/_sdk/")} ${at("/i/")}${icons ? ` ${at("/favicon.ico")} ${at("/favicon.svg")}` : ""}; ` +
    `font-src data: ${at("/_sdk/")}; media-src data: blob:; connect-src ${at("/s/")}; form-action 'none'; frame-src 'none'; ` +
    "worker-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; webrtc 'block'"
  );
};
const SECURITY = {
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  "x-robots-tag": "noindex, nofollow",
  "cache-control": "no-store, no-transform",
  "cross-origin-opener-policy": "same-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), usb=(), payment=(), clipboard-read=()",
};

let workers;
let viewer;
/** Page a: the domain owner's, public, named "roadmap". Page b: another owner's, the same name. */
const pages = {};

/** A request to the viewer at this exact address. */
async function ask(url, init = {}) {
  const response = await viewer.fetch(url, { redirect: "manual", ...init });
  const bytes = new Uint8Array(await response.arrayBuffer());
  const headers = Object.fromEntries([...response.headers].filter(([name]) => !["date", "content-length", "connection", "keep-alive", "transfer-encoding"].includes(name)));
  return { status: response.status, headers, text: new TextDecoder().decode(bytes), bytes };
}
const sql = (query, ...binds) => workers.db.prepare(query).bind(...binds).run();

async function made(owner, text, name) {
  const linkId = await workers.publish(html(text));
  const { artifact_id: id } = await workers.db.prepare("SELECT artifact_id FROM links WHERE link_hash = ?").bind(sha256(linkId)).first();
  await sql("UPDATE artifacts SET owner = ?, title = ? WHERE id = ?", owner, text, id);
  await sql("UPDATE versions SET title = ?, created_at = ? WHERE artifact_id = ?", text, AT, id);
  if (name) await sql("INSERT INTO page_names (artifact_id, owner, name, set_at) VALUES (?, ?, ?, ?)", id, owner, name, AT);
  // A slot visitors may change, a picture, and a screenshot that a link preview on speck.page names.
  await sql("UPDATE artifacts SET visitor_edits = 'on' WHERE id = ?", id);
  await sql("INSERT INTO state_changes (artifact_id, seq, key, value, created_at, created_by) VALUES (?, 1, 'k', '1', ?, 'e2e')", id, AT);
  await sql("INSERT INTO state_slots (artifact_id, key, value, seq, updated_at, updated_by) VALUES (?, 'k', '1', 1, ?, 'e2e')", id, AT);
  const imageId = sha256(text).replace(/[^0-9]/g, "").padEnd(26, "0").slice(0, 26);
  await workers.bucket.put(`images/${imageId}`, PNG);
  await sql("INSERT INTO images (id_hash, artifact_id, r2_key, content_type, sha256, bytes, created_at, created_by) VALUES (?, ?, ?, 'image/png', 's', 9, ?, 'e2e')", sha256(imageId), id, `images/${imageId}`, AT);
  await workers.bucket.put(`shots/${id}`, JPEG);
  await sql("UPDATE versions SET preview_slot = 2, screenshot_key = ? WHERE artifact_id = ?", `shots/${id}`, id);
  return { id, linkId, imageId, html: html(text) };
}

/** The home's cards: where each leads, its picture's address or null, its title as written in the HTML, and its date. */
const cards = (home) =>
  [...home.matchAll(/<li>(.*?)<\/li>/g)].map(([, card]) => ({
    href: /<a href="([^"]*)"/.exec(card)[1],
    picture: /<img src="([^"]*)" alt="" width="1200" height="630" loading="lazy"/.exec(card)?.[1] ?? null,
    title: /<h2>(.*)<\/h2>/.exec(card)[1],
    date: /<time datetime="([^"]*)"[^>]*>Published Dec 1(?:, 2026)?<\/time>/.exec(card)[1],
  }));

/** Every path a request could try, for one of the pages. */
const paths = (page) => [
  "/", "/roadmap", "/i/roadmap/preview.jpg", `/a/${page.linkId}`, `/a/${page.linkId}/preview.jpg`, `/s/${page.linkId}`, "/s/roadmap", `/i/${page.imageId}`,
  "/robots.txt", "/favicon.svg", "/favicon.ico", "/_sdk/@speck/look@0.2.0/look.css", "/v1/whoami", "/mcp", "/_api/pages", "/authorize",
];

beforeAll(async () => {
  workers = await startWorkers({ production: true });
  viewer = await workers.instance.getWorker("spectral-view");
  for (const owner of ["owner-a", "owner-b"]) await sql("INSERT INTO accounts (id, created_at) VALUES (?, ?)", owner, AT);
  pages.a = await made("owner-a", 'Roadmap <b>"A" & co</b>', "roadmap");
  pages.b = await made("owner-b", "Roadmap B", "roadmap");
  pages.hidden = await made("owner-a", "Hidden", "hidden");
  await sql("UPDATE artifacts SET visibility = 'restricted' WHERE id = ?", pages.hidden.id);
  pages.byHand = await made("owner-a", "Shared by hand only");
  for (const [owner, host, state] of [["owner-a", HOST, "live"], ["owner-b", "waiting.example.com", "waiting"]]) {
    await sql("INSERT INTO domains (id, owner, hostname, token, state, held, created_by, created_at) VALUES (?, ?, ?, 'tok', ?, 1, 'x', ?)", host, owner, host, state, AT);
  }
});
afterAll(() => workers?.dispose());

describe("a host that is neither the viewer's own nor a live domain", () => {
  it.each([
    "https://unknown.example.com",
    "https://waiting.example.com",
    "https://xpages.example.com",
    "https://pages.example.com.evil.org",
    "https://x.speck.page",
    "https://speck.page.example.com",
    "https://evil.workers.dev",
    `${SITE}:8443`,
    "https://speck.page:8443",
    "https://192.0.2.1",
  ])("gets 404 on every path from %s, the SDK files included, naming only speck.page", async (host) => {
    for (const path of paths(pages.a)) {
      for (const method of ["GET", "POST"]) {
        const response = await ask(host + path, { method, ...(method === "POST" && { body: "{}" }) });
        expect([response.status, response.text], `${method} ${path}`).toEqual([404, "Not found\n"]);
        expect(response.headers).toEqual({ ...SECURITY, "content-security-policy": policy(), "content-type": "text/plain; charset=utf-8" });
      }
    }
  });

  it("is judged by the request's address, never by a header a client sets", async () => {
    // Not Origin: Miniflare itself refuses a foreign one. view.test.mjs sends it over a socket.
    const claim = (name) => ({ headers: { "X-Forwarded-Host": name, Forwarded: `host=${name}` } });
    expect((await ask(`https://unknown.example.com/roadmap`, claim(HOST))).status).toBe(404);
    const served = await ask(`${SITE}/roadmap`, claim("speck.page"));
    expect([served.status, served.headers["content-security-policy"]]).toEqual([200, policy(SITE, true)]);
    expect((await ask(`${OWN}/roadmap`, claim(HOST))).status).toBe(404);
  });
});

// T-0288 (FDN-128): three answers of the viewer's own hosts may be indexed, and nothing else it serves but the SDK
// files (which never had the header). Every path family, and near misses of the three, on every kind of host.
describe("X-Robots-Tag", () => {
  const INDEXABLE = ["/", "/favicon.ico", "/favicon.svg"];
  const NEAR = [
    "//", "//favicon.ico", "/favicon.ico/", "/favicon.svg/", "/favicon.icon", "/favicon.svgz", "/favicon", "/favicon.png",
    "/Favicon.ico", "/favicon%2Eico", "/a/favicon.ico", "/i/favicon.svg", "/index.html", "/anything", "/a/x", "/i/x", "/s/x", "/_sdk/x",
  ];
  const walk = () => [...new Set([...paths(pages.a), ...NEAR, `/a/${pages.hidden.linkId}`, `/a/${"0".repeat(26)}`])];
  const tagOf = async (url, method) => (await ask(url, { method, ...(method === "POST" && { body: "{}" }) })).headers["x-robots-tag"];

  it.each([OWN, "https://speck.page.", WORKERS_DEV])("is left out on %s only for GET and HEAD of the home address and the two icons", async (own) => {
    for (const path of walk()) {
      for (const method of ["GET", "HEAD", "POST", "OPTIONS"]) {
        const open = ["GET", "HEAD"].includes(method) && INDEXABLE.includes(path);
        // The SDK files are passed through with the headers of assets/_headers, which name none.
        const sdk = ["GET", "HEAD"].includes(method) && path.startsWith("/_sdk/@");
        expect(await tagOf(own + path, method), `${method} ${path}`).toBe(open || sdk ? undefined : "noindex, nofollow");
      }
    }
    // A query is not part of the path: "/?x=1" is answered as "/" is, as before this task.
    for (const path of INDEXABLE) expect(await tagOf(`${own}${path}?x=1`, "GET"), path).toBeUndefined();
  });

  it.each([SITE, `${SITE}.`, "https://unknown.example.com", "https://speck.page:8443"])("stays on every answer of %s, the home address and the icons included", async (host) => {
    for (const path of [...walk(), "/?x=1", "/favicon.ico?x=1"]) {
      for (const method of ["GET", "HEAD", "POST", "OPTIONS"]) {
        // The SDK files of a live domain are the same pass-through.
        const sdk = host.startsWith(SITE) && ["GET", "HEAD"].includes(method) && path.startsWith("/_sdk/@");
        expect(await tagOf(host + path, method), `${method} ${path}`).toBe(sdk ? undefined : "noindex, nofollow");
      }
    }
  });
});

describe("the viewer's own hosts", () => {
  it.each([OWN, "https://speck.page.", WORKERS_DEV])("answer on %s as they did: no names, no list, one origin, preview tags", async (own) => {
    const page = await ask(`${own}/a/${pages.a.linkId}`);
    expect(page.status).toBe(200);
    expect(page.headers["content-security-policy"]).toBe(policy(undefined, true));
    expect(page.text).toContain(`<meta property="og:image" content="${OWN}/a/${pages.a.linkId}/preview.jpg?v=1">`);
    expect((await ask(`${own}/`)).status).toBe(302);
    expect((await ask(`${own}/roadmap`)).status).toBe(404);
    expect((await ask(`${own}/s/roadmap`)).status).toBe(404);
    expect((await ask(`${own}/robots.txt`)).text).toContain("Allow: /a/\nAllow: /i/\nDisallow: /\n");
    // Another owner's page and the picture of a restricted one, as before.
    expect((await ask(`${own}/a/${pages.b.linkId}`)).status).toBe(200);
    expect((await ask(`${own}/i/${pages.hidden.imageId}`)).status).toBe(200);
  });
});

describe("a live domain", () => {
  it("lists the owner's named public pages at /, titles as text, with no script", async () => {
    const home = await ask(`${SITE}/`);
    expect(home.status).toBe(200);
    expect(home.headers).toEqual({ ...SECURITY, "content-security-policy": policy(SITE), "content-type": "text/html; charset=utf-8" });
    expect(home.text).toMatch(new RegExp(`<h1><svg [^]*?</svg>Spectral Plane</h1>\\n<p class="host">${HOST}</p>`));
    expect(home.text).toContain(`<title>${HOST} · Spectral Plane</title>`);
    expect(cards(home.text)).toEqual([
      { href: "/roadmap", picture: "/i/roadmap/preview.jpg", title: "Roadmap &lt;b&gt;&quot;A&quot; &amp; co&lt;/b&gt;", date: AT },
    ]);
    // The stylesheet and `aria-hidden` are fixed text of the viewer's own, which say "hidden".
    expect(home.text.replace(/<style>[\s\S]*<\/style>| aria-hidden="true"/g, "")).not.toMatch(/<script|<b>|Hidden|Shared by hand|Roadmap B/i);
    // "Sign in" (T-0273) leads to the configured app and names the domain alone, as stored: the page holds the one card's link and this one, and no id.
    expect([...home.text.matchAll(/<a\s[^>]*>/g)].map(([tag]) => tag)).toEqual([
      `<a class="signin" href="https://app.speck.page/pages?domain=${HOST}" rel="noopener">`,
      '<a href="/roadmap">',
    ]);
    for (const secret of ["owner-a", pages.a.id, pages.a.linkId]) expect(home.text).not.toContain(secret);
  });

  it.each(["/roadmap", "/a/{link}"])("serves the page at %s as stored, with no preview tags, under both origins", async (path) => {
    const page = await ask(SITE + path.replace("{link}", pages.a.linkId));
    expect(page.status).toBe(200);
    expect(page.bytes).toEqual(new TextEncoder().encode(pages.a.html));
    expect(page.headers).toEqual({ ...SECURITY, "content-security-policy": policy(SITE, true), "content-type": "text/html; charset=utf-8" });
  });

  it("names the stored host in the policy, whatever case and dot the address has", async () => {
    const page = await ask("https://PAGES.example.COM./roadmap");
    expect(page.headers["content-security-policy"]).toBe(policy(SITE, true));
  });

  it("answers the owner's pictures, screenshot and state", async () => {
    const picture = await ask(`${SITE}/i/${pages.a.imageId}`);
    expect([picture.status, picture.headers["content-type"], picture.bytes]).toEqual([200, "image/png", PNG]);
    const shot = await ask(`${SITE}/a/${pages.a.linkId}/preview.jpg`);
    expect([shot.status, shot.headers["content-type"], shot.bytes]).toEqual([200, "image/jpeg", JPEG]);
    let seq = 1;
    for (const ref of ["roadmap", pages.a.linkId]) {
      const written = await ask(`${SITE}/s/${ref}`, { method: "POST", body: JSON.stringify({ key: "k", value: ref, baseSeq: seq }) });
      expect([written.status, JSON.parse(written.text)]).toEqual([200, { key: "k", seq: ++seq }]);
      const read = await ask(`${SITE}/s/${ref}`);
      expect(read.headers).toEqual({ ...SECURITY, "content-security-policy": policy(SITE), "content-type": "application/json", "access-control-allow-origin": "*" });
      expect(JSON.parse(read.text)).toMatchObject({ seq, visitorsCanChange: true, slots: { k: { value: ref } } });
    }
  });

  it("answers another owner's page, and a restricted one, byte for byte as an unknown one", async () => {
    const unknown = { linkId: "0".repeat(26), imageId: "9".repeat(26) };
    const requests = (page) => [
      [`/a/${page.linkId}`], [`/a/${page.linkId}/preview.jpg`], [`/s/${page.linkId}`],
      [`/s/${page.linkId}`, { method: "POST", body: JSON.stringify({ key: "k", value: 2, baseSeq: 1 }) }], [`/i/${page.imageId}`],
    ];
    for (const page of [pages.b, pages.hidden]) {
      for (const [index, [path, init]] of requests(page).entries()) {
        const [otherPath, otherInit] = requests(unknown)[index];
        const answer = await ask(SITE + path, init);
        expect(answer.status, path).toBe(404);
        expect(answer, path).toEqual(await ask(SITE + otherPath, otherInit));
      }
    }
    for (const name of ["/hidden", "/s/hidden"]) expect((await ask(SITE + name)).status, name).toBe(404);
    // Nothing was written to either.
    const changed = await workers.db.prepare("SELECT COUNT(*) AS n FROM state_changes WHERE artifact_id IN (?, ?)").bind(pages.b.id, pages.hidden.id).first("n");
    expect(changed).toBe(2);
  });

  it("serves the SDK files and the planet as speck.page does, and nothing of the app", async () => {
    for (const path of ["/_sdk/@speck/look@0.2.0/look.css", "/favicon.svg", "/favicon.ico"]) {
      const [there, here] = [await ask(OWN + path), await ask(SITE + path)];
      expect([here.status, here.bytes], path).toEqual([200, there.bytes]);
      if (path.startsWith("/_sdk/")) expect(here.headers).toEqual(there.headers);
    }
    for (const path of ["/v1/whoami", "/mcp", "/_api/pages", "/authorize", "/app", "/a", "/s", "/i", "/roadmap/", "/Roadmap", "/sitemap.xml"]) {
      expect((await ask(SITE + path)).status, path).toBe(404);
    }
    const refused = await ask(`${SITE}/roadmap`, { method: "POST", body: "{}" });
    expect([refused.status, refused.headers["content-security-policy"]]).toEqual([405, policy(SITE)]);
  });

  it("lets the preview bots in and no search engine", async () => {
    const robots = await ask(`${SITE}/robots.txt`);
    // The whole text: speck.page's group for Google's crawlers (T-0285) is not for a connected domain (FDN-106).
    const bots = ["Slackbot-LinkExpanding", "Twitterbot", "facebookexternalhit", "WhatsApp", "LinkedInBot", "Discordbot", "TelegramBot"];
    expect(robots.text).toBe(`${bots.map((bot) => `User-agent: ${bot}\n`).join("")}Allow: /\n\nUser-agent: *\nDisallow: /\n`);
  });

  it("neither reads nor logs a visitor's cookies", async () => {
    const response = await ask(`${SITE}/roadmap`, { headers: { Cookie: "session=cookie-marker" } });
    expect(response.headers).not.toHaveProperty("set-cookie");
    expect(workers.output()).not.toContain("cookie-marker");
  });

  it("is gone at every path, / included, while its owner is suspended", async () => {
    await sql("UPDATE accounts SET suspended_at = ? WHERE id = 'owner-a'", AT);
    try {
      for (const path of paths(pages.a)) expect((await ask(SITE + path)).status, path).toBe(404);
    } finally {
      await sql("UPDATE accounts SET suspended_at = NULL WHERE id = 'owner-a'");
    }
  });
});

// T-0269: the cards, and their pictures at `/i/<name>/preview.jpg`. What the home and that address say of anything not listed is the boundary.
describe("a domain's cards", () => {
  const home = () => ask(`${SITE}/`);
  const shot = (name) => ask(`${SITE}/i/${name}/preview.jpg`);

  beforeAll(async () => {
    pages.plan = await made("owner-a", "Plan without a picture", "plan");
    pages.notes = await made("owner-a", "Notes without a picture", "notes");
    pages.archived = await made("owner-a", "Archived draft", "old-draft");
    pages.moved = await made("owner-a", "Handed over", "handover");
    pages.unnamed = await made("owner-a", "Public yet unnamed");
    await sql("UPDATE versions SET screenshot_key = NULL WHERE artifact_id IN (?, ?)", pages.plan.id, pages.notes.id);
    // Archived and taken down are both a revoked link.
    await sql("UPDATE links SET revoked_at = ? WHERE artifact_id = ?", AT, pages.archived.id);
    await sql("UPDATE artifacts SET owner = 'owner-b' WHERE id = ?", pages.moved.id);
  });

  it("shows a card for each listed page, with a picture only where there is a screenshot", async () => {
    expect(cards((await home()).text).map(({ href, picture, title }) => [href, picture, title])).toEqual([
      ["/notes", null, "Notes without a picture"],
      ["/plan", null, "Plan without a picture"],
      ["/roadmap", "/i/roadmap/preview.jpg", "Roadmap &lt;b&gt;&quot;A&quot; &amp; co&lt;/b&gt;"],
    ]);
    const picture = await shot("roadmap");
    expect([picture.status, picture.bytes]).toEqual([200, JPEG]);
    expect(picture.headers).toEqual({ ...SECURITY, "content-security-policy": policy(SITE), "content-type": "image/jpeg" });
  });

  it("says nothing of a page that is not listed: not in the home, and no picture by its name", async () => {
    const { text } = await home();
    for (const page of [pages.b, pages.hidden, pages.archived, pages.moved, pages.unnamed]) {
      for (const marker of [page.linkId, page.imageId, page.id]) expect(text).not.toContain(marker);
    }
    for (const marker of ["owner-a", "owner-b", "Roadmap B", "Hidden", "/hidden", "Archived draft", "old-draft", "Handed over", "handover", "Public yet unnamed"]) {
      expect(text).not.toContain(marker);
    }
    const unknown = await shot("nothing-here");
    expect(unknown.status).toBe(404);
    // Restricted, archived, another owner's, a listed page with no screenshot, and a link id in the name's place.
    for (const name of ["hidden", "old-draft", "handover", "plan", pages.a.linkId, pages.unnamed.linkId, "Roadmap"]) {
      expect(await shot(name), name).toEqual(unknown);
    }
    expect((await ask(`${OWN}/i/roadmap/preview.jpg`)).status).toBe(404);
  });

  it("drops the card and its picture at the next request after a take-down", async () => {
    expect((await shot("roadmap")).status).toBe(200);
    await sql("UPDATE links SET revoked_at = ? WHERE artifact_id = ?", AT, pages.a.id);
    try {
      const after = await home();
      expect(cards(after.text).map((card) => card.href)).toEqual(["/notes", "/plan"]);
      expect(after.text).not.toMatch(/roadmap/i);
      expect((await shot("roadmap")).status).toBe(404);
    } finally {
      await sql("UPDATE links SET revoked_at = NULL WHERE artifact_id = ?", pages.a.id);
    }
  });

  it("with the list-every-page setting on, adds the public pages with no name, linked by link id on the domain (T-0289)", async () => {
    const off = (await home()).text;
    await sql("UPDATE domains SET list_all = 1 WHERE hostname = ?", HOST);
    try {
      const on = await home();
      const unnamed = `/a/${pages.unnamed.linkId}`;
      const byLink = [pages.unnamed, pages.byHand].map(({ linkId }) => [`/a/${linkId}`, `/i/${linkId}/preview.jpg`]);
      expect(cards(on.text).map(({ href, picture }) => [href, picture]).sort()).toEqual(
        [["/notes", null], ["/plan", null], ["/roadmap", "/i/roadmap/preview.jpg"], ...byLink].sort(),
      );
      for (const page of [pages.b, pages.hidden, pages.archived, pages.moved]) {
        for (const marker of [page.linkId, page.imageId, page.id]) expect(on.text).not.toContain(marker);
      }
      for (const secret of ["owner-a", "Roadmap B", "Hidden", "Archived draft", "Handed over", pages.unnamed.id]) expect(on.text).not.toContain(secret);
      expect((await ask(SITE + unnamed)).status).toBe(200);
      const picture = await shot(pages.unnamed.linkId);
      expect([picture.status, picture.bytes]).toEqual([200, JPEG]);
      for (const page of [pages.b, pages.hidden, pages.archived]) expect((await shot(page.linkId)).status).toBe(404);
    } finally {
      await sql("UPDATE domains SET list_all = 0 WHERE hostname = ?", HOST);
    }
    expect((await home()).text).toBe(off);
    expect((await shot(pages.unnamed.linkId)).status).toBe(404);
  });

  it("says so when nothing is listed", async () => {
    await sql("UPDATE accounts SET suspended_at = NULL WHERE id = 'owner-a'");
    await sql("UPDATE page_names SET owner = 'nobody' WHERE owner = 'owner-a'");
    try {
      const empty = await home();
      expect([empty.status, cards(empty.text)]).toEqual([200, []]);
      expect(empty.text).toContain("No pages here yet.");
    } finally {
      await sql("UPDATE page_names SET owner = 'owner-a' WHERE owner = 'nobody'");
    }
  });
});
