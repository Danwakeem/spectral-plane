// The link preview (T-0112, R-0018 §8) through both real Workers: a page with no preview picture of its own and a screenshot
// is served with ONE fixed string added after its first <head> start tag, otherwise byte for byte as stored; its screenshot
// answers at /a/<linkId>/preview.jpg; and a taken-down page, a founder's take-down and a suspended owner serve none of it.
// Also the planet favicon the viewer serves for pages that name no icon.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newLinkId } from "../../../packages/core/src/ids.ts";
import { AGENT_KEY, FOUNDER_KEY, META, startWorkers, VIEW_ORIGIN } from "./workers.mjs";

// What is added, written out here so the test does not trust the code's own builder.
const added = (linkId, version, card = true) =>
  `<meta property="og:image" content="${VIEW_ORIGIN}/a/${linkId}/preview.jpg?v=${version}">` +
  '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">' +
  (card ? '<meta name="twitter:card" content="summary_large_image">' : "");

const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, ...Array.from({ length: 256 }, (_, i) => i)]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array.from({ length: 64 }, (_, i) => i)]);
const TRANSPORT = ["date", "connection", "keep-alive", "content-length", "transfer-encoding"];

let workers;
beforeAll(async () => {
  workers = await startWorkers();
});
afterAll(() => workers?.dispose());

const api = async (key, path, body) => {
  const response = await fetch(workers.urls.api + path, {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  return { status: response.status, body: await response.json() };
};

/** A new account whose new pages are public (T-0124: they start restricted, and these tests are about the public link). */
async function publicAccount() {
  const made = await api(FOUNDER_KEY, "/v1/accounts", {});
  await workers.db.prepare("UPDATE accounts SET new_pages = 'public' WHERE id = ?1").bind(made.body.accountId).run();
  return made;
}

/** A page's policy as every other answer has it: without the planet's two addresses (T-0117). */
const plainPolicy = (policy) => policy.replace(/ \S+\/favicon\.ico \S+\/favicon\.svg;/, ";");

/** What a stranger gets: status, headers less the transport's, and the bytes. */
async function get(path, method = "GET") {
  const response = await fetch(workers.urls.view + path, { method });
  const headers = Object.fromEntries([...response.headers].filter(([name]) => !TRANSPORT.includes(name)));
  return { status: response.status, headers, bytes: new Uint8Array(await response.arrayBuffer()) };
}
const text = (answer) => new TextDecoder().decode(answer.bytes);
const bytesOf = (value) => Buffer.from(value, "utf8");

/** Publishes `html`; the page's ids and link. */
async function publish(html, key = AGENT_KEY) {
  const made = await api(key, "/v1/artifacts", { title: "t", html });
  expect(made.status).toBe(201);
  return { id: made.body.artifactId, link: new URL(made.body.viewUrl).pathname.slice("/a/".length), key, html };
}
/** Stores a screenshot of a version as the API does (R2 file, named on the version's row, and on no other). */
async function shoot(page, version, bytes = JPEG) {
  const key = `screenshots/${page.id}/${version}.jpg`;
  await workers.bucket.put(key, bytes, { httpMetadata: { contentType: "image/jpeg" } });
  await workers.db.prepare("UPDATE versions SET screenshot_key = ?3 WHERE artifact_id = ?1 AND version = ?2").bind(page.id, version, key).run();
  // Only the newest version keeps one: the store names it on that version alone.
  await workers.db.prepare("UPDATE versions SET screenshot_key = NULL WHERE artifact_id = ?1 AND version <> ?2").bind(page.id, version).run();
}
const doc = (head, body = "<p>x</p>") => `<!doctype html><html><head>${META}${head}</head><body>${body}</body></html>`;
/** The stored page with `string` put right after its first <head …> start tag. */
const withAdded = (html, string) => html.replace(/(<head\b[^>]*>)/i, `$1${string}`);

describe("the preview tags", () => {
  it("serves a page with a screenshot and no picture of its own as stored plus one string, with the page's headers", async () => {
    const page = await publish(doc("", "<p>héllo 🪐 \u0000 body</p>"));
    const before = await get(`/a/${page.link}`);
    expect(text(before)).toBe(page.html);

    await shoot(page, 1);
    const served = await get(`/a/${page.link}`);
    expect(served.status).toBe(200);
    expect(text(served)).toBe(withAdded(page.html, added(page.link, 1)));
    // The one added string removed gives the stored bytes.
    expect(text(served).replace(added(page.link, 1), "")).toBe(page.html);
    // Headers are exactly those of the page without it.
    expect(served.headers).toEqual(before.headers);
    expect(served.headers["content-type"]).toBe("text/html; charset=utf-8");
    // HEAD says the same as GET, with no body.
    const head = await get(`/a/${page.link}`, "HEAD");
    expect([head.status, head.headers, head.bytes.length]).toEqual([200, served.headers, 0]);
  });

  it("adds no twitter:card to a page with its own, whatever it says (slot 1)", async () => {
    const page = await publish(doc('<meta name="twitter:card" content="">'));
    await shoot(page, 1);
    const served = text(await get(`/a/${page.link}`));
    expect(served).toBe(withAdded(page.html, added(page.link, 1, false)));
    expect(served.match(/twitter:card/g)).toHaveLength(1);
  });

  it("names the version, so a revise changes the address and a new screenshot is needed", async () => {
    const page = await publish(doc(""));
    await shoot(page, 1);
    expect(text(await get(`/a/${page.link}`))).toContain(`preview.jpg?v=1"`);
    const second = doc("", "<p>two</p>");
    expect((await api(AGENT_KEY, `/v1/artifacts/${page.id}/versions`, { baseVersion: 1, html: second })).status).toBe(201);
    // Version 2 has no screenshot yet (T-0126): it keeps version 1's picture, named by the version it was taken of.
    expect(text(await get(`/a/${page.link}`))).toBe(withAdded(second, added(page.link, 1)));
    expect((await get(`/a/${page.link}/preview.jpg`)).status).toBe(200);
    await shoot(page, 2);
    expect(text(await get(`/a/${page.link}`))).toBe(withAdded(second, added(page.link, 2)));
  });

  const OWN = [
    ["an og:image", '<meta property="og:image" content="https://example.test/a.png">'],
    ["an empty og:image", '<meta property="og:image" content="">'],
    ["a doubled og:image", '<meta property="og:image" content="a"><meta property="og:image" content="b">'],
    ["a name= og:image:url in another case", '<meta name=" OG:Image:URL " content="a">'],
    ["an og:image:secure_url", '<meta property="og:image:secure_url" content="a">'],
    ["a twitter:image", '<meta name="twitter:image" content="a">'],
    ["a twitter:image:src", '<meta name="twitter:image:src" content="a">'],
    ["an og:image in the body", ""],
  ];
  it.each(OWN)("serves a page with %s byte for byte as stored, even with a screenshot", async (name, tag) => {
    const html = name.endsWith("in the body") ? doc("", '<meta property="og:image" content="x"><p>x</p>') : doc(tag);
    const page = await publish(html);
    await shoot(page, 1);
    const served = await get(`/a/${page.link}`);
    expect(Buffer.from(served.bytes).equals(bytesOf(html))).toBe(true);
  });

  it("serves a page with no <head> start tag byte for byte as stored, even with a screenshot", async () => {
    for (const html of [`<!doctype html>${META}<p>x</p>`, `<!-- <head> -->${META}<p>x</p>`, `<html><body>${META}<p>x</p></body></html>`]) {
      const page = await publish(html);
      await shoot(page, 1);
      expect(Buffer.from((await get(`/a/${page.link}`)).bytes).equals(bytesOf(html))).toBe(true);
    }
  });

  it("serves a page the parser gives up on byte for byte as stored", async () => {
    const html = doc("", "<select><xmp></xmp></select><p>x</p>");
    const page = await publish(html);
    await shoot(page, 1);
    expect(Buffer.from((await get(`/a/${page.link}`)).bytes).equals(bytesOf(html))).toBe(true);
  });

  it("does not read a tag in a comment, script or style as the page's own", async () => {
    const html = doc("<!-- <meta property=\"og:image\" content=\"x\"> --><script>'<meta property=\"og:image\">'</script>");
    const page = await publish(html);
    await shoot(page, 1);
    expect(text(await get(`/a/${page.link}`))).toBe(withAdded(html, added(page.link, 1)));
  });

  it("serves a page with no screenshot byte for byte as stored, and a version saved before the slot existed too", async () => {
    const none = await publish(doc(""));
    expect(Buffer.from((await get(`/a/${none.link}`)).bytes).equals(bytesOf(none.html))).toBe(true);
    const old = await publish(doc(""));
    await shoot(old, 1);
    await workers.db.prepare("UPDATE versions SET preview_slot = NULL WHERE artifact_id = ?").bind(old.id).run();
    expect(Buffer.from((await get(`/a/${old.link}`)).bytes).equals(bytesOf(old.html))).toBe(true);
  });

  it("serves a pinned old version by its own slot and screenshot, not the newest's", async () => {
    const page = await publish(doc(""));
    await shoot(page, 1);
    expect((await api(AGENT_KEY, `/v1/artifacts/${page.id}/versions`, { baseVersion: 1, html: doc("", "<p>two</p>") })).status).toBe(201);
    await shoot(page, 2);
    // Version 1 lost its screenshot when version 2's was stored, so a link that shows version 1 has none.
    await workers.db.prepare("UPDATE links SET pinned_version = 1 WHERE artifact_id = ?").bind(page.id).run();
    expect((await get(`/a/${page.link}`)).status).toBe(200);
    expect(text(await get(`/a/${page.link}`))).toBe(page.html);
    expect((await get(`/a/${page.link}/preview.jpg`)).status).toBe(404);
  });
});

describe("a revised page keeps its earlier picture for 24 hours (T-0126)", () => {
  const revise = async (page, baseVersion, body) => {
    const html = doc("", `<p>${body}</p>`);
    expect((await api(page.key, `/v1/artifacts/${page.id}/versions`, { baseVersion, html })).status).toBe(201);
    return html;
  };
  const ago = (page, version, hours) =>
    workers.db.prepare("UPDATE versions SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?3) WHERE artifact_id = ?1 AND version = ?2").bind(page.id, version, `-${hours} hours`).run();

  it("serves the earlier picture and its tags (at the version it was taken of), then the new picture at a new address, and nothing after 24 hours", async () => {
    const page = await publish(doc(""));
    await shoot(page, 1);
    const second = await revise(page, 1, "two");
    expect(text(await get(`/a/${page.link}`))).toBe(withAdded(second, added(page.link, 1)));
    const picture = await get(`/a/${page.link}/preview.jpg`);
    expect(picture.status).toBe(200);
    expect(Buffer.from(picture.bytes).equals(Buffer.from(JPEG))).toBe(true);
    // Version 3 arrives with none either: the picture of version 1 is still the newest one stored.
    const third = await revise(page, 2, "three");
    expect(text(await get(`/a/${page.link}`))).toBe(withAdded(third, added(page.link, 1)));
    // The new picture is stored: the address changes with it.
    const fresh = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 9, 9, 9]);
    await shoot(page, 3, fresh);
    expect(text(await get(`/a/${page.link}`))).toBe(withAdded(third, added(page.link, 3)));
    expect(Buffer.from((await get(`/a/${page.link}/preview.jpg`)).bytes).equals(Buffer.from(fresh))).toBe(true);
  });

  it("serves none after 24 hours, as before: stored bytes, and the unknown-link answer for the picture", async () => {
    const page = await publish(doc(""));
    await shoot(page, 1);
    const second = await revise(page, 1, "two");
    await ago(page, 2, 23);
    expect((await get(`/a/${page.link}/preview.jpg`)).status).toBe(200);
    await ago(page, 2, 25);
    expect(text(await get(`/a/${page.link}`))).toBe(second);
    expect(await get(`/a/${page.link}/preview.jpg`)).toEqual(await get(`/a/${newLinkId()}`));
  });

  it("leaves a page with its own picture untouched, and a version with no slot (NULL) served as stored", async () => {
    const own = await publish(doc('<meta property="og:image" content="https://example.test/a.png">'));
    await shoot(own, 1);
    const second = doc('<meta property="og:image" content="https://example.test/a.png">', "<p>two</p>");
    expect((await api(own.key, `/v1/artifacts/${own.id}/versions`, { baseVersion: 1, html: second })).status).toBe(201);
    expect(Buffer.from((await get(`/a/${own.link}`)).bytes).equals(bytesOf(second))).toBe(true);
    const old = await publish(doc(""));
    await shoot(old, 1);
    const revised = await revise(old, 1, "two");
    await workers.db.prepare("UPDATE versions SET preview_slot = NULL WHERE artifact_id = ?").bind(old.id).run();
    expect(Buffer.from((await get(`/a/${old.link}`)).bytes).equals(bytesOf(revised))).toBe(true);
  });

  it("never uses another page's picture", async () => {
    const a = await publish(doc(""));
    const b = await publish(doc("", "<p>b</p>"));
    await shoot(a, 1);
    const second = await revise(b, 1, "two");
    expect(Buffer.from((await get(`/a/${b.link}`)).bytes).equals(bytesOf(second))).toBe(true);
    expect((await get(`/a/${b.link}/preview.jpg`)).status).toBe(404);
  });

  it("serves nothing of it for a restricted page, a taken-down page or a suspended owner: the unknown-link answer, byte for byte", async () => {
    const made = await publicAccount();
    const unknown = await get(`/a/${newLinkId()}`);
    const kept = async () => {
      const page = await publish(doc(""), made.body.key);
      await shoot(page, 1);
      await revise(page, 1, "two");
      expect((await get(`/a/${page.link}/preview.jpg`)).status).toBe(200);
      return page;
    };
    const restricted = await kept();
    await workers.db.prepare("UPDATE artifacts SET visibility = 'restricted' WHERE id = ?").bind(restricted.id).run();
    const down = await kept();
    expect((await api(made.body.key, `/v1/artifacts/${down.id}/take-down`)).status).toBe(201);
    const suspendedPage = await kept();
    expect((await api(FOUNDER_KEY, `/v1/accounts/${made.body.accountId}/suspend`)).status).toBe(200);
    for (const page of [restricted, down, suspendedPage]) {
      expect(await get(`/a/${page.link}`)).toEqual(unknown);
      expect(await get(`/a/${page.link}`, "HEAD")).toEqual({ ...unknown, bytes: new Uint8Array() });
      expect(await get(`/a/${page.link}/preview.jpg`)).toEqual(unknown);
    }
  });
});

describe("/a/<linkId>/preview.jpg", () => {
  it("serves the screenshot as image/jpeg with the viewer's header set, ignoring ?v=, for GET and HEAD", async () => {
    const page = await publish(doc(""));
    await shoot(page, 1);
    const html = await get(`/a/${page.link}`);
    const picture = await get(`/a/${page.link}/preview.jpg`);
    expect(picture.status).toBe(200);
    expect(Buffer.from(picture.bytes).equals(Buffer.from(JPEG))).toBe(true);
    expect(picture.headers).toEqual({ ...html.headers, "content-security-policy": plainPolicy(html.headers["content-security-policy"]), "content-type": "image/jpeg" });
    expect(picture.headers["cache-control"]).toBe("no-store, no-transform");
    expect(picture.headers["content-security-policy"]).toContain("sandbox allow-scripts; default-src 'none'");
    expect(Object.keys(picture.headers).filter((h) => h.startsWith("access-control-") || h === "set-cookie")).toEqual([]);
    for (const query of ["?v=1", "?v=999", "?v=", "?x=y"]) expect(await get(`/a/${page.link}/preview.jpg${query}`)).toEqual(picture);
    expect(await get(`/a/${page.link}/preview.jpg`, "HEAD")).toEqual({ ...picture, bytes: new Uint8Array() });
  });

  it("answers the unknown-link answer byte for byte for a link that is unknown, malformed, or has no screenshot", async () => {
    const page = await publish(doc(""));
    const unknown = await get(`/a/${newLinkId()}`);
    expect(unknown.status).toBe(404);
    const noShot = await get(`/a/${page.link}/preview.jpg`);
    expect(noShot).toEqual(unknown);
    for (const path of [`/a/${newLinkId()}/preview.jpg`, "/a/x/preview.jpg", `/a/${page.link.toUpperCase()}/preview.jpg`, `/a/${page.link}/preview.jpg/`, `/a/${page.link}/preview.png`, `/a/${page.link}/preview`, `/a//preview.jpg`]) {
      expect(await get(path), path).toEqual(unknown);
    }
    expect(await get(`/a/${page.link}/preview.jpg`, "POST")).toMatchObject({ status: 405 });
  });

  it("serves a page's screenshot even when its own tag means no string is added, since it shows what the link shows", async () => {
    const page = await publish(doc('<meta property="og:image" content="x">'));
    await shoot(page, 1);
    expect((await get(`/a/${page.link}/preview.jpg`)).status).toBe(200);
  });
});

describe("a take-down serves nothing of it", () => {
  /** What a stranger gets for each address of a page with a picture. */
  async function viewed(page, image) {
    return { page: await get(`/a/${page.link}`), preview: await get(`/a/${page.link}/preview.jpg`), image: await get(`/i/${image}`), head: await get(`/a/${page.link}`, "HEAD") };
  }
  async function pageWithPicture(key) {
    const page = await publish(doc("", "<p>body</p>"), key);
    const added_ = await api(key, `/v1/artifacts/${page.id}/images`, { imageBase64: Buffer.from(PNG).toString("base64") });
    expect(added_.status).toBe(201);
    await shoot(page, 1);
    return { page, image: new URL(added_.body.imageUrl).pathname.slice("/i/".length) };
  }
  const unknown = async () => ({ page: await get(`/a/${newLinkId()}`), image: await get(`/i/${newLinkId()}`) });

  it("owner's take-down: the page, its picture address and its /i/ pictures answer the unknown-link answer; put-back restores them for the same version", async () => {
    const made = await publicAccount();
    const { page, image } = await pageWithPicture(made.body.key);
    const before = await viewed(page, image);
    expect(text(before.page)).toBe(withAdded(page.html, added(page.link, 1)));
    expect(before.preview.status).toBe(200);
    expect(before.image.status).toBe(200);

    const down = await api(made.body.key, `/v1/artifacts/${page.id}/take-down`);
    expect(down.status).toBe(201);
    const gone = await viewed(page, image);
    const nothing = await unknown();
    expect(gone.page).toEqual(nothing.page);
    expect(gone.preview).toEqual(nothing.page);
    expect(gone.image).toEqual(nothing.image);
    expect(gone.head).toEqual({ ...nothing.page, bytes: new Uint8Array() });
    // A page and a picture that never existed answer the same, byte for byte (the image answer is the same text).
    expect(nothing.page.bytes).toEqual(nothing.image.bytes);

    expect((await api(made.body.key, `/v1/artifacts/${page.id}/put-back`, { takedownId: down.body.takedownId })).status).toBe(200);
    expect(await viewed(page, image)).toEqual(before);
  });

  it("founder's take-down: the same, and the owner cannot put it back", async () => {
    const made = await publicAccount();
    const { page, image } = await pageWithPicture(made.body.key);
    const before = await viewed(page, image);
    const down = await api(FOUNDER_KEY, `/v1/artifacts/${page.id}/take-down`);
    expect(down.status).toBe(201);
    const nothing = await unknown();
    const gone = await viewed(page, image);
    expect([gone.page, gone.preview, gone.image]).toEqual([nothing.page, nothing.page, nothing.image]);
    expect((await api(made.body.key, `/v1/artifacts/${page.id}/put-back`, { takedownId: down.body.takedownId })).status).toBe(409);
    expect((await viewed(page, image)).preview).toEqual(nothing.page);
    expect((await api(FOUNDER_KEY, `/v1/artifacts/${page.id}/put-back`, { takedownId: down.body.takedownId })).status).toBe(200);
    expect(await viewed(page, image)).toEqual(before);
  });

  it("a suspended owner: the same, and restoring brings them back", async () => {
    const made = await publicAccount();
    const { page, image } = await pageWithPicture(made.body.key);
    const before = await viewed(page, image);
    expect((await api(FOUNDER_KEY, `/v1/accounts/${made.body.accountId}/suspend`)).status).toBe(200);
    const nothing = await unknown();
    const gone = await viewed(page, image);
    expect([gone.page, gone.preview, gone.image]).toEqual([nothing.page, nothing.page, nothing.image]);
    expect((await api(FOUNDER_KEY, `/v1/accounts/${made.body.accountId}/restore`)).status).toBe(200);
    expect(await viewed(page, image)).toEqual(before);
  });
});

describe("the planet favicon", () => {
  it("serves an SVG and an ICO with the viewer's header set and a cache header, for GET and HEAD", async () => {
    const svg = await get("/favicon.svg");
    expect([svg.status, svg.headers["content-type"]]).toEqual([200, "image/svg+xml"]);
    expect(text(svg)).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="[^"]+"/);
    expect(text(svg)).not.toMatch(/<script|on\w+=|href="(?!#)/i);
    const ico = await get("/favicon.ico");
    expect([ico.status, ico.headers["content-type"]]).toEqual([200, "image/x-icon"]);
    // An ICO of two PNGs: the directory, then the PNG signatures at the offsets it names.
    const view = new DataView(ico.bytes.buffer);
    expect([view.getUint16(0, true), view.getUint16(2, true), view.getUint16(4, true)]).toEqual([0, 1, 2]);
    for (const entry of [0, 1]) {
      const offset = view.getUint32(6 + 16 * entry + 12, true);
      expect([...ico.bytes.slice(offset, offset + 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
    }
    const page = await get(`/a/${newLinkId()}`);
    for (const icon of [svg, ico]) {
      // The viewer's fixed set, with a cache header that lets a browser keep an icon that never changes and holds nothing of anyone's,
      // and without x-robots-tag (T-0288).
      const { "x-robots-tag": robotsTag, ...rest } = page.headers;
      expect(robotsTag).toBe("noindex, nofollow");
      expect(icon.headers).toEqual({ ...rest, "content-security-policy": plainPolicy(page.headers["content-security-policy"]), "content-type": icon.headers["content-type"], "cache-control": "public, max-age=86400, no-transform" });
      expect(Object.keys(icon.headers).filter((h) => h.startsWith("access-control-") || h === "set-cookie")).toEqual([]);
    }
    for (const path of ["/favicon.svg", "/favicon.ico"]) {
      const full = await get(path);
      expect(await get(path, "HEAD")).toEqual({ ...full, bytes: new Uint8Array() });
      expect((await get(path, "POST")).status).toBe(405);
    }
    // The same bytes every time, whatever is asked: nothing of the request is read.
    expect(await get("/favicon.svg?x=1")).toEqual(svg);
  });

  it("changes no page and shadows no route", async () => {
    const page = await publish(doc("<link rel=\"icon\" href=\"data:image/png;base64,iVBORw0KGgo=\">"));
    expect(Buffer.from((await get(`/a/${page.link}`)).bytes).equals(bytesOf(page.html))).toBe(true);
    const robots = await get("/robots.txt");
    expect(robots.status).toBe(200);
    expect(text(robots)).toContain("Allow: /a/");
    expect((await get("/_sdk/@speck/look@0.2.0/look.css")).status).toBe(200);
    expect((await get(`/s/${page.link}`)).status).toBe(200);
    // Only exactly these two paths: nothing near them is an icon.
    for (const path of ["/favicon", "/favicon.png", "/favicon.ico/", "/favicon.svg/x", "/Favicon.ico", "/a/favicon.ico", "/i/favicon.ico", "/favicon.ico.map"]) {
      expect((await get(path)).status, path).toBe(404);
    }
  });
});
