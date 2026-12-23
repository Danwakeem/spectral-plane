// T-0250: in the app's page view a page is told what this person may do (`visitorsCanChange` is true for whoever may save), while the owner's setting stays what
// the app's controls show; and `/open/<linkId>` takes a signed-in person who may see a page to its page view, and says nothing to anyone else.
import { readSession, signIn } from "@spectral/core";
import { beforeAll, describe, expect, it } from "vitest";
import worker from "../src/index";
import { artifactStore } from "../src/store";
import { call, env, headers, META, migrate } from "./helpers";

const APP = "https://app.speck.page";
const FOUNDER = "founder-test-key";
const HTML = `<!doctype html>${META}<body><p>state page</p></body>`;

beforeAll(migrate);

interface Person { accountId: string; key: string; token: string; csrf: string }
let nextGithub = 93000;
async function person(): Promise<Person> {
  const githubId = nextGithub++;
  const made = await (await call("/v1/accounts", { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" })).json<{ accountId: string; key: string }>();
  await env.DB.prepare("UPDATE accounts SET github_id = ?, github_login = 'someone' WHERE id = ?").bind(githubId, made.accountId).run();
  const ctx = { principal: null, store: artifactStore(env), now: new Date() };
  const signed = await signIn({ provider: "github", subject: String(githubId), name: "someone" }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  const session = await readSession({ token: signed.value.token }, ctx);
  if (!session.ok) throw new Error("session");
  return { accountId: made.accountId, key: made.key, token: signed.value.token, csrf: session.value.csrf };
}
function app(path: string, token: string | null, init: RequestInit = {}) {
  const request = new Request(APP + path, { redirect: "manual", ...init });
  if (token) request.headers.set("Cookie", `__Host-session=${token}`);
  return worker.fetch(request as never, env as never);
}
const posted = (path: string, p: Person, body: Record<string, unknown>) =>
  app(path, p.token, { method: "POST", headers: { "Content-Type": "application/json", Origin: APP }, body: JSON.stringify({ csrf: p.csrf, ...body }) });
/** A page of `owner`'s with one slot, private unless `visibility` is "public" (and then with visitors' changes off). */
async function page(owner: Person, visibility: "public" | "restricted" = "restricted") {
  const made = await call("/v1/artifacts", { method: "POST", headers: headers(owner.key, { "Content-Type": "application/json" }), body: JSON.stringify({ title: "list", html: HTML }) });
  const { artifactId } = await made.json<{ artifactId: string }>();
  expect((await posted("/_api/pages/visibility", owner, { artifactId, visibility })).status).toBe(200);
  const slot = await call(`/v1/artifacts/${artifactId}/state`, { method: "POST", headers: headers(owner.key, { "Content-Type": "application/json" }), body: JSON.stringify({ key: "item", value: false, baseSeq: 0 }) });
  expect(slot.status).toBe(200);
  const link = await env.DB.prepare("SELECT link_id FROM links WHERE artifact_id = ?").bind(artifactId).first<{ link_id: string }>();
  return { artifactId, linkId: link!.link_id };
}
async function inSpace(artifactId: string, members: [Person, "admin" | "contributor" | "viewer"][]) {
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO spaces (id, name, created_by, created_at, public_pages) VALUES (?, 'Team', ?, ?, 1)").bind(id, members[0]![0].accountId, new Date().toISOString()).run();
  for (const [who, role] of members) await env.DB.prepare("INSERT INTO space_members (space_id, account_id, role, added_at) VALUES (?, ?, ?, ?)").bind(id, who.accountId, role, new Date().toISOString()).run();
  await env.DB.prepare("UPDATE artifacts SET owner = ? WHERE id = ?").bind(id, artifactId).run();
}
const grant = (id: string, to: Person, role: "view" | "edit", by: Person) =>
  env.DB.prepare("INSERT INTO page_grants (artifact_id, grantee_kind, grantee_id, role, granted_by, created_at) VALUES (?, 'account', ?, ?, ?, ?)").bind(id, to.accountId, role, by.accountId, new Date().toISOString()).run();
const readState = async (p: Person, id: string) => (await (await app(`/_api/pages/${id}/state`, p.token)).json()) as any;

describe("what a page in the app is told (T-0250)", () => {
  async function judged(p: Person, id: string, may: boolean, label: string) {
    const read = await readState(p, id);
    expect(read.visitorsCanChange, label).toBe(may);
    const done = await posted("/_api/pages/state", p, { artifactId: id, key: "item", baseSeq: read.slots.item.seq, valueJson: JSON.stringify(!read.slots.item.value) });
    expect(done.status, label).toBe(may ? 200 : 404);
    expect((await readState(p, id)).slots.item.value, label).toBe(may ? !read.slots.item.value : read.slots.item.value);
  }

  it("with visitors' changes off, is true for the owner and an edit grant and false for a view grant, as the write is allowed or refused", async () => {
    const [ada, ed, vera] = [await person(), await person(), await person()];
    for (const visibility of ["restricted", "public"] as const) {
      const { artifactId } = await page(ada, visibility);
      await grant(artifactId, ed, "edit", ada);
      await grant(artifactId, vera, "view", ada);
      await judged(ada, artifactId, true, `owner, ${visibility}`);
      await judged(ed, artifactId, true, `edit grant, ${visibility}`);
      await judged(vera, artifactId, false, `view grant, ${visibility}`);
    }
  });

  it("is true for a space's Admin and Contributor and false for its Viewer", async () => {
    const [ada, cy, vic, pat] = [await person(), await person(), await person(), await person()];
    const { artifactId } = await page(pat);
    await inSpace(artifactId, [[ada, "admin"], [cy, "contributor"], [vic, "viewer"]]);
    await judged(ada, artifactId, true, "admin");
    await judged(cy, artifactId, true, "contributor");
    await judged(vic, artifactId, false, "viewer");
  });

  it("leaves the owner's setting as it is where the app's controls read it", async () => {
    const ada = await person();
    const { artifactId } = await page(ada, "public");
    expect((await readState(ada, artifactId)).visitorsCanChange).toBe(true);
    const one = (await (await app(`/_api/pages/${artifactId}`, ada.token)).json()) as any;
    expect(one.visitorsCanChange).toBe(false);
    const list = (await (await app("/_api/pages", ada.token)).json()) as any;
    expect(list.pages.find((p: any) => p.id === artifactId).visitorsCanChange).toBe(false);
  });
});

describe("/open/<linkId> (T-0250)", () => {
  const answer = async (r: Response) => ({ status: r.status, location: r.headers.get("location"), text: await r.text() });
  const open = async (linkId: string, token: string | null) => answer(await app(`/open/${linkId}`, token));
  const unknown = "0123456789abcdefghjkmnpqrs";

  it("takes whoever may see the page to its page view, and nowhere else, whatever else the address says", async () => {
    const [ada, ed, vera, vic, pat] = [await person(), await person(), await person(), await person(), await person()];
    const mine = await page(ada);
    await grant(mine.artifactId, ed, "edit", ada);
    await grant(mine.artifactId, vera, "view", ada);
    for (const who of [ada, ed, vera]) expect(await open(mine.linkId, who.token)).toMatchObject({ status: 303, location: `/pages/${mine.artifactId}` });
    const theirs = await page(pat);
    await inSpace(theirs.artifactId, [[pat, "admin"], [vic, "viewer"]]);
    expect(await open(theirs.linkId, vic.token)).toMatchObject({ status: 303, location: `/pages/${theirs.artifactId}` });
    const asked = await answer(await app(`/open/${mine.linkId}?next=https://evil.example/&page=//evil.example`, ada.token));
    expect(asked).toMatchObject({ status: 303, location: `/pages/${mine.artifactId}` });
  });

  it("answers a stranger's private page, a public page one has no role on, a taken-down page and an unknown link as one screen", async () => {
    const [ada, sam] = [await person(), await person()];
    const hidden = await page(ada);
    const shown = await page(ada, "public");
    const gone = await page(ada);
    expect((await posted("/_api/pages/take-down", ada, { artifactId: gone.artifactId })).status).toBe(200);
    const none = await open(unknown, sam.token);
    expect(none.status).toBe(404);
    expect(none.location).toBeNull();
    expect(none.text).toContain("There is nothing at this address.");
    // The same answer as any address with nothing at it.
    expect(none).toEqual(await answer(await app("/nothing-here", sam.token)));
    for (const [linkId, token] of [[hidden.linkId, sam.token], [shown.linkId, sam.token], [gone.linkId, sam.token], [gone.linkId, ada.token], [unknown, ada.token]] as const) {
      expect(await open(linkId, token)).toEqual(none);
    }
    // Only a link id's own shape is an address: an id, a longer text or another case is not one.
    for (const path of [`/open/${hidden.artifactId}`, `/open/${hidden.linkId.toUpperCase()}`, `/open/${hidden.linkId}/x`, "/open/", "/open//evil.example"]) {
      expect((await answer(await app(path, ada.token))).status, path).toBe(404);
    }
  });

  it("signed out, sends to sign-in keeping only the link id, the same for a link that is and one that is not", async () => {
    const ada = await person();
    const { linkId } = await page(ada);
    for (const id of [linkId, unknown]) {
      const r = await app(`/open/${id}?next=https://evil.example/`, null);
      expect(r.status).toBe(303);
      expect(r.headers.get("location")).toBe("/");
      const [cookie] = r.headers.getSetCookie();
      expect(cookie).toMatch(/^__Host-authorize=[A-Za-z0-9_-]+; Max-Age=600; Path=\/; Secure; HttpOnly; SameSite=Lax$/);
      expect(atob(cookie!.split(";")[0]!.split("=")[1]!.replaceAll("-", "+").replaceAll("_", "/"))).toBe(`open=${id}`);
    }
  });

  it("answers a link followed from another site with the page that brings the session cookie back", async () => {
    const ada = await person();
    const { linkId } = await page(ada);
    const r = await app(`/open/${linkId}`, null, { headers: { "Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document" } });
    expect(r.status).toBe(200);
    expect(await r.text()).toContain(`<meta http-equiv="refresh" content="0;url=/open/${linkId}">`);
  });
});
