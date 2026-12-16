// What a version is served with for its link preview (T-0112, R-0018 §8.2): decided once, at publish and revise, by one
// HTMLRewriter pass. The pass and the string it adds are the core's own (the viewer runs the same transform), so the
// rule is tested here on the page's bytes: which pages get a slot, and that adding the string changes no other byte.
import { viewPage, viewPreview } from "@spectral/core";
import { beforeAll, describe, expect, it } from "vitest";
import { previewSlotOf } from "../../../packages/core/src/preview-slot";
import { addPreviewTags, previewTags } from "../../../packages/core/src/preview-tags";
import { artifactStore } from "../src/store";
import { call, env, headers, httpPublish, KEY, linkIdOf, META, migrate, tool } from "./helpers";

beforeAll(migrate);

const enc = (text: string) => new TextEncoder().encode(text);
const slotOf = (html: string | Uint8Array) => previewSlotOf(typeof html === "string" ? enc(html) : html);
const doc = (head: string, body = "<p>x</p>") => `<!doctype html><html><head>${META}${head}</head><body>${body}</body></html>`;

describe("which pages get our preview tags", () => {
  it("adds og:image and twitter:card to an ordinary page (slot 2)", async () => {
    expect(await slotOf(doc(""))).toBe(2);
  });

  it("adds only og:image to a page with its own twitter:card (slot 1), whatever its content", async () => {
    expect(await slotOf(doc('<meta name="twitter:card" content="summary">'))).toBe(1);
    expect(await slotOf(doc('<meta property="twitter:card" content="">'))).toBe(1);
    expect(await slotOf(doc('<meta name=" Twitter:Card " content="x">'))).toBe(1);
  });

  const OWN = ["og:image", "og:image:url", "og:image:secure_url", "twitter:image", "twitter:image:src"];
  it.each(OWN.flatMap((name) => ["property", "name"].map((attribute) => [attribute, name])))(
    "adds nothing to a page with its own %s=%s, empty, doubled, spelled in another case, or in the body",
    async (attribute, name) => {
      const content = `<meta ${attribute}="${name}" content="https://example.test/a.png">`;
      expect(await slotOf(doc(content))).toBe(0);
      expect(await slotOf(doc(`<meta ${attribute}="${name}" content="">`))).toBe(0);
      expect(await slotOf(doc(`<meta ${attribute}="${name}">`))).toBe(0);
      expect(await slotOf(doc(content + content))).toBe(0);
      expect(await slotOf(doc(`<meta ${attribute}="  ${name.toUpperCase()}\n" content="x">`))).toBe(0);
      expect(await slotOf(doc("", content))).toBe(0);
      // Not ours either: a character reference spells the same name.
      expect(await slotOf(doc(`<meta ${attribute}="${name.replace("g:", "g&colon;")}" content="x">`))).toBe(0);
    },
  );

  it("does not count a look-alike: another property, or the word in a value or in text", async () => {
    expect(await slotOf(doc('<meta property="og:image:alt" content="a"><meta name="image" content="og:image">'))).toBe(2);
    expect(await slotOf(doc('<meta property="og:title" content="og:image"><meta itemprop="image" content="x">'))).toBe(2);
  });

  it("does not read a tag in a comment, a script or a style (they are not tags)", async () => {
    const tag = '<meta property="og:image" content="x">';
    expect(await slotOf(doc(`<!-- ${tag} -->`))).toBe(2);
    expect(await slotOf(doc(`<script>const t = '${tag}';</script>`))).toBe(2);
    expect(await slotOf(doc(`<style>/* ${tag} */</style>`))).toBe(2);
    expect(await slotOf(doc("", `<textarea>${tag}</textarea>`))).toBe(2);
  });

  it("adds nothing to a page with no explicit <head> start tag", async () => {
    expect(await slotOf(`<!doctype html>${META}<p>x</p>`)).toBe(0);
    expect(await slotOf(`<html><body>${META}<p>x</p></body></html>`)).toBe(0);
    // A tag that only looks like one, or sits in a comment or script.
    expect(await slotOf(`<!-- <head> -->${META}<headline>x</headline>`)).toBe(0);
    expect(await slotOf(`<script>'<head>'</script>${META}`)).toBe(0);
  });

  it("adds nothing when the parser gives up (markup the runtime's HTMLRewriter throws on, as share-metadata.test.ts shows)", async () => {
    expect(await slotOf(doc("", "<select><xmp></xmp></select><p>x</p>"))).toBe(0);
    expect(await slotOf(doc("<template><select><noscript></noscript><option>Default</option></select></template>"))).toBe(0);
    // Past the first chunk the parser reads.
    expect(await slotOf(doc("", `<p>${"x".repeat(20_000)}</p><select><xmp></xmp></select>`))).toBe(0);
  });
});

describe("only the added string differs", () => {
  /** The bytes with `tags` taken out at its one place, which must be right after a `<head …>` start tag. */
  async function check(html: Uint8Array, slot: 1 | 2) {
    const tags = previewTags("https://speck.page", "0123456789abcdefghjkmnpqrs", 7, slot)!;
    const added = await addPreviewTags(html, tags);
    const needle = enc(tags);
    expect(added.length).toBe(html.length + needle.length);
    const at = Buffer.from(added).indexOf(Buffer.from(needle));
    expect(at).toBeGreaterThan(0);
    expect(Buffer.from(added.subarray(0, at))).toEqual(Buffer.from(html.subarray(0, at)));
    expect(Buffer.from(added.subarray(at + needle.length))).toEqual(Buffer.from(html.subarray(at)));
    expect(new TextDecoder().decode(added.subarray(0, at))).toMatch(/<head\b[^>]*>$/i);
  }

  const PAGES: [string, string | Uint8Array][] = [
    ["plain", doc("")],
    ["uppercase tags and attributes", `<!DOCTYPE HTML><HTML LANG=en><HEAD data-x='1' class=a>${META}</HEAD><BODY>x</BODY></HTML>`],
    ["attributes with odd quoting and a line break in the tag", `<!doctype html><head\n  data-a = "1"\n data-b=2 >${META}<body>x`],
    ["CRLF line ends and tabs", `<!doctype html>\r\n<html>\r\n<head>\r\n\t${META}\r\n</head>\r\n<body>\r\n\tx\r\n</body></html>\r\n`],
    ["non-ASCII text and an emoji", doc("", "<p>héllo 🪐 \u2028 ü</p>")],
    ["a NUL and control characters", doc("", "<p>a\u0000b\u0001c\u007f</p>")],
    ["a byte order mark", "\uFEFF" + doc("")],
    ["bytes that are not UTF-8", Uint8Array.from([...enc(doc("", "<p>")), 0xff, 0xfe, 0xc3, 0x28, 0xa0, ...enc("</p>")])],
    ["a script and a style with markup in them", doc("<style>a>b{}</style><script>if (a<b && c>d) '</p>';</script>", "<p>x</p>")],
    ["an unclosed tag at the end", `${doc("")}<div class="open`],
    ["unusual entities and attributes", doc("", '<p title="a &amp; b &foo; &#x110000;">&lt;&nbsp</p>')],
  ];
  it.each(PAGES)("%s: removing the string gives the stored bytes", async (_name, page) => {
    const html = typeof page === "string" ? enc(page) : page;
    for (const slot of [1, 2] as const) await check(html, slot);
  });

  it("is decided by that same check: a page it changes in any other byte would get slot 0", async () => {
    // Every page above that is a candidate gets a slot, so none of them is one the pass changes.
    for (const [, page] of PAGES) {
      const html = typeof page === "string" ? enc(page) : page;
      expect([1, 2]).toContain(await previewSlotOf(html));
    }
  });
});

describe("the string", () => {
  it("is built from the origin, the link id and a whole number only", () => {
    expect(previewTags("https://speck.page", "0123456789abcdefghjkmnpqrs", 7, 1)).toBe(
      '<meta property="og:image" content="https://speck.page/a/0123456789abcdefghjkmnpqrs/preview.jpg?v=7"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">',
    );
    expect(previewTags("https://speck.page", "0123456789abcdefghjkmnpqrs", 7, 2)).toBe(
      '<meta property="og:image" content="https://speck.page/a/0123456789abcdefghjkmnpqrs/preview.jpg?v=7"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">',
    );
  });

  it("is never built from anything that is not a link id, a version or an https origin", () => {
    const good = "0123456789abcdefghjkmnpqrs";
    expect(previewTags("https://speck.page", good, 7, 0)).toBeNull();
    for (const bad of ['">', `${good}"><script>`, `${good}a`, good.slice(1), good.toUpperCase(), "../x"]) {
      expect(previewTags("https://speck.page", bad, 7, 1)).toBeNull();
    }
    for (const bad of [0, -1, 1.5, NaN, Infinity, 2 ** 60]) expect(previewTags("https://speck.page", good, bad, 1)).toBeNull();
    for (const bad of ['https://speck.page"><b>', "http://speck.page", "speck.page", "https://speck.page/x", ""]) {
      expect(previewTags(bad, good, 7, 1)).toBeNull();
    }
  });
});

describe("decided when a version is saved", () => {
  const slots = async (artifactId: string) =>
    (await env.DB.prepare("SELECT version, preview_slot AS slot FROM versions WHERE artifact_id = ? ORDER BY version").bind(artifactId).all<{ version: number; slot: number | null }>()).results.map((r) => [r.version, r.slot]);
  const page = (head: string) => doc(head);

  async function publish(html: string) {
    const response = await httpPublish({ title: "t", html });
    expect(response.status).toBe(201);
    const body = (await response.json()) as { artifactId: string; viewUrl: string };
    return { artifactId: body.artifactId, linkId: linkIdOf(body.viewUrl) };
  }
  const revise = (artifactId: string, body: object) =>
    call(`/v1/artifacts/${artifactId}/versions`, { method: "POST", headers: headers(KEY, { "Content-Type": "application/json" }), body: JSON.stringify(body) });

  it("stores the slot of a publish, of a revise by html, and of a restore, each from the bytes it serves", async () => {
    const { artifactId } = await publish(page(""));
    expect(await slots(artifactId)).toEqual([[1, 2]]);

    expect((await revise(artifactId, { baseVersion: 1, html: page('<meta name="twitter:card" content="summary">') })).status).toBe(201);
    expect((await revise(artifactId, { baseVersion: 2, html: page('<meta property="og:image" content="">') })).status).toBe(201);
    expect(await slots(artifactId)).toEqual([[1, 2], [2, 1], [3, 0]]);

    // A restore takes its source's slot, decided again from the source's file.
    expect((await revise(artifactId, { baseVersion: 3, fromVersion: 2 })).status).toBe(201);
    expect((await tool("revise_artifact", { artifactId, baseVersion: 4, fromVersion: 3 })).isError).toBe(false);
    expect(await slots(artifactId)).toEqual([[1, 2], [2, 1], [3, 0], [4, 1], [5, 0]]);
  });

  it("stores 0 for a page with no <head>, and the same over MCP", async () => {
    const made = await tool("publish_artifact", { title: "t", html: `<!doctype html>${META}<p>no head</p>` });
    expect(made.isError).toBe(false);
    expect(await slots(made.structuredContent.artifactId)).toEqual([[1, 0]]);
    const withHead = await tool("publish_artifact", { title: "t", html: page("") });
    expect(await slots(withHead.structuredContent.artifactId)).toEqual([[1, 2]]);
  });

  it("serves a version saved before the column existed (NULL) as slot 0, and reads the screenshot only of the version served", async () => {
    const { artifactId, linkId } = await publish(page(""));
    const store = artifactStore(env);
    const ctx = { store };
    await env.DB.prepare("UPDATE versions SET preview_slot = NULL WHERE artifact_id = ?").bind(artifactId).run();
    expect(await viewPage({ linkId }, ctx)).toMatchObject({ ok: true, value: { version: 1, previewSlot: 0, hasScreenshot: false } });
    expect(await viewPreview({ linkId }, ctx)).toMatchObject({ ok: false, error: { code: "not_found" } });

    // A screenshot of version 1, as T-0110 stores it.
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 1, 2, 3]);
    expect(await store.putScreenshot({ artifactId, version: 1, bytes: jpeg })).toBe(true);
    expect(await viewPage({ linkId }, ctx)).toMatchObject({ ok: true, value: { hasScreenshot: true } });
    const shot = await viewPreview({ linkId }, ctx);
    expect(shot.ok && [...shot.value.bytes]).toEqual([...jpeg]);

    // A new version has none yet (T-0126): for 24 hours it keeps the earlier version's picture, and says which version it is of.
    expect((await revise(artifactId, { baseVersion: 1, html: page("") })).status).toBe(201);
    expect(await viewPage({ linkId }, ctx)).toMatchObject({ ok: true, value: { version: 2, previewSlot: 2, hasScreenshot: true, pictureVersion: 1 } });
    const kept = await viewPreview({ linkId }, ctx);
    expect(kept.ok && [...kept.value.bytes]).toEqual([...jpeg]);
    // After 24 hours without a new one: no tags, and the picture's address answers as an unknown link, as before.
    await env.DB.prepare("UPDATE versions SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-25 hours') WHERE artifact_id = ? AND version = 2").bind(artifactId).run();
    expect(await viewPage({ linkId }, ctx)).toMatchObject({ ok: true, value: { version: 2, previewSlot: 2, hasScreenshot: false, pictureVersion: null } });
    expect(await viewPreview({ linkId }, ctx)).toMatchObject({ ok: false, error: { code: "not_found" } });
  });

  it("answers an unknown or malformed link id as no such link, for the page and for the picture", async () => {
    for (const linkId of ["0".repeat(26), "x", "", undefined, 5, `${"a".repeat(25)}!`]) {
      expect(await viewPage({ linkId }, { store: artifactStore(env) })).toMatchObject({ ok: false, error: { code: "not_found", message: "no such link" } });
      expect(await viewPreview({ linkId }, { store: artifactStore(env) })).toMatchObject({ ok: false, error: { code: "not_found", message: "no such link" } });
    }
  });
});
