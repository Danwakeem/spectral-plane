// Pictures of a restricted page put into the html it is drawn from (T-0208, R-0020 §9): the frame, the chat view's html, an invited viewer, the budget,
// the fallback, another page's picture, and a public page unchanged. A picture is stored by the store, as `add_image` does, so that its bytes are exact.
import { MAX_INLINE_PICTURE_BYTES, readSession, sha256Hex, signIn } from "@spectral/core";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import { artifactStore } from "../src/store";
import { call, env, headers, META, migrate, tool } from "./helpers";

const APP = "https://app.speck.page";
const FOUNDER = "founder-test-key";
const store = artifactStore(env);
const FRAMED = { "Sec-Fetch-Dest": "iframe", "Sec-Fetch-Site": "same-origin" };
const ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";

beforeAll(migrate);
beforeEach(async () => {
  await env.DB.batch(
    ["page_grants", "comment_changes", "comments", "comment_threads", "state_changes", "state_slots", "page_pins", "images", "takedowns", "links", "versions", "artifacts", "sessions", "account_keys", "identities", "accounts"].map((t) =>
      env.DB.prepare(`DELETE FROM ${t}`),
    ),
  );
});

interface Person { accountId: string; key: string; token: string }
let nextGithub = 83000;
async function person(): Promise<Person> {
  const githubId = nextGithub++;
  const made = await (await call("/v1/accounts", { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" })).json<{ accountId: string; key: string }>();
  await env.DB.prepare("UPDATE accounts SET github_id = ?, github_login = 'someone' WHERE id = ?").bind(githubId, made.accountId).run();
  const ctx = { principal: null, store, now: new Date() };
  const signed = await signIn({ provider: "github", subject: String(githubId), name: "someone" }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  const read = await readSession({ token: signed.value.token }, ctx);
  if (!read.ok) throw new Error("session");
  return { accountId: made.accountId, key: made.key, token: signed.value.token };
}

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(26)), (b) => ALPHABET[b % 32]).join("");
/** A picture of the page, stored as `add_image` stores it. Its bytes start with the PNG signature and then repeat `fill`. */
async function addPicture(artifactId: string, size: number, fill: number, contentType: "image/png" | "image/jpeg" = "image/png") {
  const id = newId();
  const bytes = new Uint8Array(size).fill(fill);
  const hash = await sha256Hex(id);
  expect(await store.addImage({ idHash: await sha256Hex(id), artifactId, contentType, bytes, sha256: hash, createdAt: new Date().toISOString(), createdBy: "test" })).toBeNull();
  return { id, bytes, contentType };
}
const dataOf = (p: { bytes: Uint8Array; contentType: string }) => `data:${p.contentType};base64,${(p.bytes as unknown as { toBase64(): string }).toBase64()}`;

async function publish(owner: Person, html: string, visibility?: "restricted") {
  const response = await call("/v1/artifacts", { method: "POST", headers: headers(owner.key, { "Content-Type": "application/json" }), body: JSON.stringify({ title: "Pictures", html: `<!doctype html>${META}${html}`, ...(visibility ? { visibility } : {}) }) });
  expect(response.status).toBe(201);
  return (await response.json<{ artifactId: string; visibility: string }>());
}
/** Publishes a page whose html is made once the picture ids are known: a page is first made with a placeholder, then revised. */
async function pageWith(owner: Person, make: (ids: string[]) => string, sizes: number[]) {
  const first = await publish(owner, "<p>first</p>");
  const pictures = [];
  for (const [i, size] of sizes.entries()) pictures.push(await addPicture(first.artifactId, size, i + 1));
  const revised = await call(`/v1/artifacts/${first.artifactId}/versions`, { method: "POST", headers: headers(owner.key, { "Content-Type": "application/json" }), body: JSON.stringify({ baseVersion: 1, html: `<!doctype html>${META}${make(pictures.map((p) => p.id))}` }) });
  expect(revised.status).toBe(201);
  return { artifactId: first.artifactId, pictures, visibility: first.visibility };
}
const grant = (id: string, to: Person, owner: Person) =>
  env.DB.prepare("INSERT OR REPLACE INTO page_grants (artifact_id, grantee_kind, grantee_id, role, granted_by, created_at) VALUES (?, 'account', ?, 'view', ?, ?)").bind(id, to.accountId, owner.accountId, new Date().toISOString()).run();

const preview = async (id: string, key: string) => {
  const r = await call(`/v1/artifacts/${id}/preview`, { headers: headers(key) });
  return { status: r.status, body: await r.json<any>() };
};
const frame = async (id: string, token: string, version = 2) => {
  const r = await worker.fetch(new Request(`${APP}/_frame/pages/${id}?v=${version}`, { headers: { ...FRAMED, Cookie: `__Host-session=${token}` } }) as never, env as never);
  return { status: r.status, text: await r.text() };
};
const SPEC = (ids: string[]) =>
  `<img id="a" src="/i/${ids[0]}"><img id="b" src="https://speck.page/i/${ids[1]}"><div style="background:url(/i/${ids[0]})"></div><script>var u = "/i/" + "x";</script>`;

describe("a restricted page's pictures (criteria 1 and 2)", () => {
  it("puts the pictures into the html for the owner, in the frame and the chat view's capability, in the three forms, with the stored type and bytes", async () => {
    const owner = await person();
    const page = await pageWith(owner, SPEC, [30, 40]);
    expect(page.visibility).toBe("restricted");
    const [a, b] = page.pictures as [typeof page.pictures[0], typeof page.pictures[0]];
    const expected = `<img id="a" src="${dataOf(a)}"><img id="b" src="${dataOf(b)}"><div style="background:url(${dataOf(a)})"></div><script>var u = "/i/" + "x";</script>`;
    const http = await preview(page.artifactId, owner.key);
    expect(http.status).toBe(200);
    expect(http.body.html).toBe(`<!doctype html>${META}${expected}`);
    const mcp = await tool("preview_page", { artifactId: page.artifactId }, owner.key);
    expect(mcp.structuredContent.html).toBe(http.body.html);
    const framed = await frame(page.artifactId, owner.token);
    expect(framed.status).toBe(200);
    expect(framed.text).toContain(dataOf(a));
    expect(framed.text).toContain(dataOf(b));
    for (const p of page.pictures) expect(framed.text).not.toContain(`/i/${p.id}`);
    // The stored page is never changed.
    const stored = await call(`/v1/artifacts/${page.artifactId}/versions/2`, { headers: headers(owner.key) });
    expect(JSON.stringify(await stored.json())).toContain(`/i/${a.id}`);
  });

  it("does the same for an invited viewer, and gives a stranger and a removed person the unknown-page answer with no picture", async () => {
    const owner = await person();
    const viewer = await person();
    const stranger = await person();
    const page = await pageWith(owner, SPEC, [30, 40]);
    await grant(page.artifactId, viewer, owner);
    const owned = await preview(page.artifactId, owner.key);
    expect((await preview(page.artifactId, viewer.key)).body.html).toBe(owned.body.html);
    const gone = { error: { code: "not_found", message: "no such artifact" } };
    const never = await preview("0194f1a2-0000-7000-8000-000000000000", stranger.key);
    expect(never.body).toEqual(gone);
    expect(await preview(page.artifactId, stranger.key)).toEqual(never);
    await env.DB.prepare("DELETE FROM page_grants WHERE artifact_id = ?").bind(page.artifactId).run();
    expect(await preview(page.artifactId, viewer.key)).toEqual(never);
    expect((await frame(page.artifactId, stranger.token)).status).toBe(404);
  });

  it("gives nothing for a page that is not shown (taken down)", async () => {
    const owner = await person();
    const page = await pageWith(owner, SPEC, [30, 40]);
    await env.DB.prepare("UPDATE links SET revoked_at = ? WHERE artifact_id = ?").bind(new Date().toISOString(), page.artifactId).run();
    const answer = await preview(page.artifactId, owner.key);
    expect(answer.status).toBe(404);
    expect(JSON.stringify(answer.body)).not.toContain("data:");
  });
});

describe("the budget and the fallback (criterion 3)", () => {
  it("inlines pictures in order of first appearance up to the budget and leaves the rest with their address", async () => {
    const owner = await person();
    const each = 700_000;
    // Appearance order is c, a, b: c and a fit (1,400,000), b would pass 2,000,000.
    const page = await pageWith(owner, (ids) => `<img src="/i/${ids[2]}"><img src="/i/${ids[0]}"><img src="/i/${ids[1]}">`, [each, each, each]);
    const [a, b, c] = page.pictures as [typeof page.pictures[0], typeof page.pictures[0], typeof page.pictures[0]];
    expect(2 * each).toBeLessThanOrEqual(MAX_INLINE_PICTURE_BYTES);
    expect(3 * each).toBeGreaterThan(MAX_INLINE_PICTURE_BYTES);
    const html = (await preview(page.artifactId, owner.key)).body.html as string;
    expect(html).toContain(dataOf(c));
    expect(html).toContain(dataOf(a));
    expect(html).not.toContain(dataOf(b));
    expect(html).toContain(`<img src="/i/${b.id}">`);
    expect(html).not.toContain(`/i/${a.id}`);
  });

  it("keeps the address of a picture whose read fails, and still draws the page", async () => {
    const owner = await person();
    const page = await pageWith(owner, SPEC, [30, 40]);
    const [a, b] = page.pictures as [typeof page.pictures[0], typeof page.pictures[0]];
    const row = await env.DB.prepare("SELECT r2_key FROM images WHERE id_hash = ?").bind(await sha256Hex(a.id)).first<{ r2_key: string }>();
    await env.ARTIFACTS.delete(row!.r2_key);
    const answer = await preview(page.artifactId, owner.key);
    expect(answer.status).toBe(200);
    expect(answer.body.html).toContain(`src="/i/${a.id}"`);
    expect(answer.body.html).toContain(dataOf(b));
    // And a store that throws during the open: the picture keeps its address.
    const failing = { ...store, readPageImage: () => Promise.reject(new Error("r2")) };
    const { previewArtifact } = await import("@spectral/core");
    const direct = await previewArtifact({ artifactId: page.artifactId }, { principal: { label: `user:${owner.accountId}`, account: owner.accountId }, store: failing as never, now: new Date(), viewBase: new URL(env.VIEW_BASE) });
    expect(direct.ok && direct.value.html).toContain(`/i/${b.id}"`);
  });
});

describe("only the page's own pictures (criterion 4)", () => {
  it("leaves another page's picture id and an id that does not exist as written", async () => {
    const owner = await person();
    const other = await pageWith(owner, (ids) => `<img src="/i/${ids[0]}">`, [30]);
    const otherId = other.pictures[0]!.id;
    const missing = newId();
    const page = await pageWith(owner, (ids) => `<img src="/i/${ids[0]}"><img src="/i/${otherId}"><img src="${new URL(env.VIEW_BASE).origin}/i/${missing}"><img src="https://evil.example/i/${otherId}">`, [30]);
    const html = (await preview(page.artifactId, owner.key)).body.html as string;
    expect(html).toContain(dataOf(page.pictures[0]!));
    expect(html).toContain(`<img src="/i/${otherId}">`);
    expect(html).toContain(`/i/${missing}`);
    expect(html).toContain(`https://evil.example/i/${otherId}`);
    // Another account's page's picture is no different.
    const stranger = await person();
    const theirs = await pageWith(stranger, (ids) => `<img src="/i/${ids[0]}">`, [30]);
    const mine = await pageWith(owner, () => `<img src="/i/${theirs.pictures[0]!.id}">`, []);
    expect((await preview(mine.artifactId, owner.key)).body.html).toContain(`/i/${theirs.pictures[0]!.id}`);
  });
});

describe("a public page (criterion 5)", () => {
  it("is sent exactly as stored, with its picture addresses", async () => {
    const owner = await person();
    await env.DB.prepare("UPDATE accounts SET new_pages = 'public' WHERE id = ?").bind(owner.accountId).run();
    const page = await pageWith(owner, SPEC, [30, 40]);
    await env.DB.prepare("UPDATE artifacts SET visibility = NULL WHERE id = ?").bind(page.artifactId).run();
    const stored = SPEC(page.pictures.map((p) => p.id));
    const answer = await preview(page.artifactId, owner.key);
    expect(answer.body.html).toBe(`<!doctype html>${META}${stored}`);
    expect(answer.body.html).not.toContain("data:image");
  });
});

describe("what is charged, and what is left alone (T-0208 round 2)", () => {
  it("charges the budget for each place a picture is named", async () => {
    const owner = await person();
    // 400,000 bytes named 6 times is 2,400,000: over the budget, so every place keeps its address and the html stays small.
    const many = await pageWith(owner, (ids) => `<img src="/i/${ids[0]}">`.repeat(6), [400_000]);
    const answer = (await preview(many.artifactId, owner.key)).body.html as string;
    expect(answer).not.toContain("data:");
    expect(answer.length).toBeLessThan(2000);
    expect(answer.split(`/i/${many.pictures[0]!.id}`)).toHaveLength(7);
    // Named twice, 800,000 bytes is within it: inlined in both places.
    const twice = await pageWith(owner, (ids) => `<img src="/i/${ids[0]}"><img src="https://speck.page/i/${ids[0]}">`, [400_000]);
    const html = (await preview(twice.artifactId, owner.key)).body.html as string;
    expect(html.split(dataOf(twice.pictures[0]!))).toHaveLength(3);
    expect(html).not.toContain(`/i/${twice.pictures[0]!.id}`);
  });

  it("leaves an address followed by a query or a dot, and a type that /i/ does not serve", async () => {
    const owner = await person();
    const page = await pageWith(owner, (ids) => `<img src="/i/${ids[0]}?v=2"><img src="/i/${ids[0]}.png"><img src="/i/${ids[1]}">`, [30, 40]);
    const [a, b] = page.pictures as [typeof page.pictures[0], typeof page.pictures[0]];
    await env.DB.prepare("UPDATE images SET content_type = 'image/svg+xml' WHERE id_hash = ?").bind(await sha256Hex(b.id)).run();
    const html = (await preview(page.artifactId, owner.key)).body.html as string;
    expect(html).toContain(`<img src="/i/${a.id}?v=2"><img src="/i/${a.id}.png"><img src="/i/${b.id}">`);
    expect(html).not.toContain("data:");
  });
});
