// Your picture from GitHub or Google (T-0102, R-0017 task 3): the address kept at sign-in, "Use the picture from …" and "Remove picture"
// on the Account page, the fetch and its limits, the app's one picture route, and `people` in the chat view's tool. No test fetches a
// real provider: the Worker's `fetch` is replaced, and records every address it is asked for. The flag is on except where a test says so.
import { addComment, keepProviderPicture, removePicture, readPicture, setPictureFromProvider, signIn as coreSignIn } from "@spectral/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { resetFlags } from "../src/flags";
import { artifactStore } from "../src/store";
import { call, env, E2E_KEY, headers, httpPublish, META, migrate, rpc, tool } from "./helpers";

const APP = "https://app.speck.page";
const FOUNDER = "founder-test-key";
const AVATAR = "https://avatars.githubusercontent.com/u/4242?v=4";

// --- tiny files ----------------------------------------------------------------------------------------------------
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
/** A PNG's signature and chunks (the checksums are not read: only the header's size and the chunk names are). */
function png(width: number, height: number, { animated = false, pad = 0 } = {}): Uint8Array {
  const chunk = (name: string, body: number[]) => [...u32(body.length), ...text(name), ...body, 0, 0, 0, 0];
  const ihdr = chunk("IHDR", [...u32(width), ...u32(height), 8, 2, 0, 0, 0]);
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...ihdr, ...(animated ? chunk("acTL", [0, 0, 0, 2, 0, 0, 0, 0]) : []), ...chunk("IDAT", new Array(pad).fill(7)), ...chunk("IEND", [])]);
}
const jpeg = (width: number, height: number) =>
  new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, height >> 8, height & 255, width >> 8, width & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]);
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><script>alert(1)</script></svg>');
const GIF = new Uint8Array([...text("GIF89a"), 1, 0, 1, 0, 0, 0, 0, 0x3b]);

// --- the stand-in for the provider's picture host ------------------------------------------------------------------
interface Asked { url: string; init: RequestInit | undefined }
let asked: Asked[];
let answers: Map<string, () => Response>;
let on: boolean;
const FLAGS: Record<string, boolean> = {};

beforeAll(migrate);
beforeEach(async () => {
  on = true;
  resetFlags();
  asked = [];
  answers = new Map();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM comment_changes"),
    env.DB.prepare("DELETE FROM comments"),
    env.DB.prepare("DELETE FROM comment_threads"),
    env.DB.prepare("DELETE FROM sessions"),
    env.DB.prepare("DELETE FROM identities"),
    env.DB.prepare("DELETE FROM account_keys"),
    env.DB.prepare("DELETE FROM links"),
    env.DB.prepare("DELETE FROM versions"),
    env.DB.prepare("DELETE FROM artifacts"),
    env.DB.prepare("DELETE FROM accounts"),
  ]);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (/posthog/i.test(url)) {
      const flag = JSON.parse((init as RequestInit).body as string).flag_keys_to_evaluate[0] as string;
      return Response.json({ flags: { [flag]: { enabled: flag === "spectral-profiles" ? on : (FLAGS[flag] ?? true) } }, errorsWhileComputingFlags: false });
    }
    asked.push({ url, init });
    const answer = answers.get(url);
    return answer ? answer() : new Response("no network in tests", { status: 599 });
  });
});
afterEach(() => vi.restoreAllMocks());

const provide = (url: string, bytes: Uint8Array, type = "image/png") => answers.set(url, () => new Response(bytes, { headers: { "Content-Type": type } }));
/** The addresses asked of any host but the flag service. */
const askedUrls = () => asked.map((a) => a.url);

const ctx = () => ({ principal: null, store: artifactStore(env), now: new Date(), viewBase: new URL(env.VIEW_BASE), houseGithubId: env.HOUSE_GITHUB_ID });
function flag(value: boolean) {
  on = value;
  resetFlags();
}

type Jar = Map<string, string>;
async function app(path: string, jar: Jar, init: RequestInit = {}): Promise<Response> {
  const request = new Request(APP + path, { redirect: "manual", ...init });
  if (jar.size) request.headers.set("Cookie", [...jar].map(([k, v]) => `${k}=${v}`).join("; "));
  return worker.fetch(request as never, env);
}
const csrfOf = async (jar: Jar) => /name="csrf" value="([0-9a-f]{64})"/.exec(await (await app("/pages", jar)).text())![1]!;
const post = async (jar: Jar, path: string, extra: Record<string, string> = {}) =>
  app(path, jar, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: APP },
    body: new URLSearchParams({ csrf: await csrfOf(jar), ...extra }).toString(),
  });
const useGithub = (jar: Jar) => post(jar, "/account/profile/picture/from/github");
const useGoogle = (jar: Jar) => post(jar, "/account/profile/picture/from/google");
const remove = (jar: Jar) => post(jar, "/account/profile/picture/remove");
const row = async (accountId: string) =>
  (await env.DB.prepare("SELECT picture_key AS key, picture_type AS type, picture_bytes AS bytes, picture_from AS \"from\" FROM accounts WHERE id = ?").bind(accountId).first<{ key: string | null; type: string | null; bytes: number | null; from: string | null }>())!;
const identityUrl = async (accountId: string) => (await env.DB.prepare("SELECT picture_url AS url FROM identities WHERE account_id = ?").bind(accountId).first<{ url: string | null }>())?.url ?? null;
const avatarOf = (html: string) => /<img class="avatar" src="\/account\/picture\/([0-9a-z]{26})"/.exec(html)?.[1];

interface Person { accountId: string; token: string; jar: Jar; key: string; subject: string }
let counter = 400;
async function person(login = "octo-cat", provider: "github" | "google" = "github"): Promise<Person> {
  const subject = String(++counter);
  const signed = await coreSignIn({ provider, subject, name: login }, ctx());
  if (!signed.ok) throw new Error(signed.error.message);
  const made = await call(`/v1/accounts/${signed.value.accountId}/keys`, {
    method: "POST",
    headers: headers(FOUNDER, { "Content-Type": "application/json" }),
    body: JSON.stringify({ name: "laptop" }),
  });
  const { key } = await made.json<{ key: string }>();
  return { accountId: signed.value.accountId, token: signed.value.token, jar: new Map([["__Host-session", signed.value.token]]), key, subject };
}
/** A person whose provider gave a picture address at sign-in, and who has that picture ready to fetch. */
async function withAddress(login = "octo-cat", address = AVATAR) {
  const p = await person(login);
  expect((await keepProviderPicture({ provider: "github", subject: p.subject, address }, ctx())).ok).toBe(true);
  return p;
}

describe("the address kept at sign-in", () => {
  it("keeps only an address on the provider's own host, at 96 px, and never shows or returns it", async () => {
    const p = await person();
    const keep = async (provider: string, address: unknown) => keepProviderPicture({ provider, subject: p.subject, address }, ctx());
    expect((await keep("github", "https://avatars.githubusercontent.com/u/4242?v=4")).ok).toBe(true);
    expect(await identityUrl(p.accountId)).toBe("https://avatars.githubusercontent.com/u/4242?v=4&s=96");
    // Off the list, or not https, or from the other provider's host: the identity is left with none.
    for (const bad of ["https://evil.example/a.png", "http://avatars.githubusercontent.com/u/1", "https://avatars.githubusercontent.com.evil.example/u/1", "https://lh3.googleusercontent.com/a/x=s96-c", "https://user:pw@avatars.githubusercontent.com/u/1", "https://avatars.githubusercontent.com:8443/u/1", 42, null]) {
      await keep("github", AVATAR);
      expect((await keep("github", bad)).ok).toBe(true);
      expect(await identityUrl(p.accountId), String(bad)).toBeNull();
    }
    // Google's size suffix is replaced.
    expect((await keepProviderPicture({ provider: "github", subject: p.subject, address: "https://avatars.githubusercontent.com/u/4242?s=460" }, ctx())).ok).toBe(true);
    expect(await identityUrl(p.accountId)).toBe("https://avatars.githubusercontent.com/u/4242?s=96");
    expect(asked).toEqual([]);
  });

  it("is kept by a real GitHub sign-in, from avatar_url, and the Account page does not show it", async () => {
    answers.set("https://github.com/login/oauth/access_token", () => Response.json({ access_token: "gho_token", token_type: "bearer", scope: "" }));
    answers.set("https://api.github.com/user", () => Response.json({ id: 9001, login: "pic-person", avatar_url: "https://avatars.githubusercontent.com/u/9001?v=4" }));
    const jar: Jar = new Map();
    const begun = await app("/auth/github", jar);
    const state = new URL(begun.headers.get("location")!).searchParams.get("state")!;
    for (const line of begun.headers.getSetCookie()) jar.set(line.split("=")[0]!, line.slice(line.indexOf("=") + 1, line.indexOf(";")));
    const done = await app(`/auth/github/callback?code=abc&state=${state}`, jar);
    expect(done.status).toBe(200);
    for (const line of done.headers.getSetCookie()) if (!/Max-Age=0/.test(line)) jar.set(line.split("=")[0]!, line.slice(line.indexOf("=") + 1, line.indexOf(";")));
    const identity = await env.DB.prepare("SELECT account_id AS accountId, picture_url AS url FROM identities WHERE subject = '9001'").first<{ accountId: string; url: string }>();
    expect(identity?.url).toBe("https://avatars.githubusercontent.com/u/9001?v=4&s=96");
    const page = await (await app("/account", jar)).text();
    expect(page).toContain("Use the picture from GitHub");
    expect(page).not.toContain("avatars.githubusercontent.com");
    expect(askedUrls().filter((u) => /avatars/.test(u))).toEqual([]);
  });
});

describe("Use the picture from GitHub, and Remove picture", () => {
  it("stores the picture, shows it on the Account page, serves it to its owner, and Remove deletes it from R2", async () => {
    const p = await withAddress("octo-cat");
    provide("https://avatars.githubusercontent.com/u/4242?v=4&s=96", png(96, 96, { pad: 400 }));
    let page = await (await app("/account", p.jar)).text();
    // Before: the initials mark, the button for the way that gave a picture, and no Remove.
    expect(page).toContain('<span class="avatar c');
    expect(page).toContain(">O<");
    expect(page).toContain("Use the picture from GitHub");
    expect(page).not.toContain("Remove picture");
    expect(page).not.toContain("<img");

    const pressed = await useGithub(p.jar);
    expect(pressed.status).toBe(303);
    expect(pressed.headers.get("location")).toBe("/account?done=picture-saved");
    // Asked of the provider's host only, at 96 px, by a GET that follows no redirect and carries nothing of ours.
    expect(askedUrls()).toEqual(["https://avatars.githubusercontent.com/u/4242?v=4&s=96"]);
    expect(asked[0]!.init?.redirect).toBe("manual");
    const sent = new Headers(asked[0]!.init?.headers);
    expect([...sent.keys()].sort()).toEqual(["accept", "user-agent"]);

    const stored = await row(p.accountId);
    expect(stored).toMatchObject({ type: "image/png", from: "github" });
    expect(stored.key).toMatch(new RegExp(`^profiles/${p.accountId}/[0-9a-z]{26}$`));
    expect((await env.ARTIFACTS.head(stored.key!))?.httpMetadata?.contentType).toBe("image/png");

    page = await (await app("/account?done=picture-saved", p.jar)).text();
    const id = avatarOf(page)!;
    expect(id).toBe(stored.key!.split("/")[2]);
    expect(page).toContain("Remove picture");
    // The owner's session gets the bytes with the stored type, nosniff, and no shared cache.
    const served = await app(`/account/picture/${id}`, p.jar);
    expect(served.status).toBe(200);
    expect(served.headers.get("content-type")).toBe("image/png");
    expect(served.headers.get("x-content-type-options")).toBe("nosniff");
    expect(served.headers.get("cache-control")).toMatch(/^private,/);
    expect(new Uint8Array(await served.arrayBuffer())).toEqual(png(96, 96, { pad: 400 }));

    // Choosing again makes a new random address, and the old file goes with the old address.
    expect((await useGithub(p.jar)).status).toBe(303);
    const second = await row(p.accountId);
    expect(second.key).not.toBe(stored.key);
    expect(await env.ARTIFACTS.head(stored.key!)).toBeNull();
    expect((await app(`/account/picture/${id}`, p.jar)).status).toBe(404);

    const removed = await remove(p.jar);
    expect(removed.headers.get("location")).toBe("/account?done=picture-removed");
    expect(await row(p.accountId)).toEqual({ key: null, type: null, bytes: null, from: null });
    expect(await env.ARTIFACTS.head(second.key!)).toBeNull();
    page = await (await app("/account", p.jar)).text();
    expect(page).toContain('<span class="avatar c');
    expect(page).not.toContain("<img");
    expect(page).not.toContain("Remove picture");
    // Removing again is no harm.
    expect((await remove(p.jar)).status).toBe(303);
  });

  it("takes a JPEG, from Google's host, at the size Google's suffix asks for", async () => {
    const p = await person("gina", "google");
    expect((await keepProviderPicture({ provider: "google", subject: p.subject, address: "https://lh3.googleusercontent.com/a/ACg8oc=s400-c" }, ctx())).ok).toBe(true);
    provide("https://lh3.googleusercontent.com/a/ACg8oc=s96-c", jpeg(96, 96), "application/octet-stream");
    expect((await useGoogle(p.jar)).status).toBe(303);
    expect(askedUrls()).toEqual(["https://lh3.googleusercontent.com/a/ACg8oc=s96-c"]);
    // The type is read from the bytes, not from the header the host sent.
    expect(await row(p.accountId)).toMatchObject({ type: "image/jpeg", from: "google" });
    expect(avatarOf(await (await app("/account", p.jar)).text())).toBeDefined();
  });
});

describe("what is refused", () => {
  const words = async (response: Response) => /<p class="error">(?:<svg[\s\S]*?<\/svg>)?([\s\S]*?)<\/p>/.exec(await response.text())?.[1] ?? "";
  const refused: Array<[string, Uint8Array, RegExp]> = [
    ["an SVG", SVG, /is an SVG; only a PNG or a JPEG/],
    ["a GIF", GIF, /is a GIF; only a PNG or a JPEG/],
    ["an animated PNG", png(96, 96, { animated: true }), /animated PNG/],
    ["a PNG of 257 px", png(257, 96), /257 by 96 pixels, and the most a side may be is 256/],
    ["a JPEG of 257 px", jpeg(96, 257), /96 by 257 pixels/],
    ["17 KB", png(96, 96, { pad: 17 * 1024 }), /over 16 KB/],
    ["a web page", new TextEncoder().encode("<html>sign in</html>"), /is a web page/],
    ["a PNG with no header", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]), /damaged/],
  ];
  for (const [name, bytes, expected] of refused) {
    it(`refuses ${name} with words, and the picture the person had stays`, async () => {
      const p = await withAddress();
      provide("https://avatars.githubusercontent.com/u/4242?v=4&s=96", png(96, 96));
      expect((await useGithub(p.jar)).status).toBe(303);
      const before = await row(p.accountId);
      provide("https://avatars.githubusercontent.com/u/4242?v=4&s=96", bytes);
      const pressed = await useGithub(p.jar);
      expect(pressed.status).toBe(400);
      const said = await words(pressed);
      expect(said).toMatch(expected);
      expect(said).toMatch(/nothing was changed/);
      expect(await row(p.accountId)).toEqual(before);
      expect((await env.ARTIFACTS.head(before.key!))).not.toBeNull();
    });
  }

  it("takes exactly 16 KB and 256 px", async () => {
    const p = await withAddress();
    const exact = png(256, 256, { pad: 16384 - png(256, 256).byteLength });
    expect(exact.byteLength).toBe(16384);
    provide("https://avatars.githubusercontent.com/u/4242?v=4&s=96", exact);
    expect((await useGithub(p.jar)).status).toBe(303);
  });

  it("never fetches a host off the list, whatever the row holds, and a redirect off the list is not followed", async () => {
    const p = await person();
    for (const address of ["https://evil.example/a.png", "http://avatars.githubusercontent.com/u/1?s=96", "https://avatars.githubusercontent.com.evil.example/u/1", "https://lh3.googleusercontent.com/a/x=s96-c", "https://127.0.0.1/a.png", "https://speck.page/i/x", "https://avatars.githubusercontent.com:444/u/1"]) {
      // Written under the core's feet, as a row from any other code would be.
      await env.DB.prepare("UPDATE identities SET picture_url = ? WHERE account_id = ?").bind(address, p.accountId).run();
      const pressed = await useGithub(p.jar);
      expect(pressed.status, address).toBe(400);
      expect(await words(pressed)).toMatch(/has not given a picture/);
    }
    expect(asked).toEqual([]);
    // A redirect from the provider's host to another host is refused before it is requested.
    await env.DB.prepare("UPDATE identities SET picture_url = ? WHERE account_id = ?").bind("https://avatars.githubusercontent.com/u/7?s=96", p.accountId).run();
    answers.set("https://avatars.githubusercontent.com/u/7?s=96", () => new Response(null, { status: 302, headers: { Location: "https://evil.example/face.png" } }));
    const pressed = await useGithub(p.jar);
    expect(pressed.status).toBe(400);
    expect(askedUrls()).toEqual(["https://avatars.githubusercontent.com/u/7?s=96"]);
    expect(await row(p.accountId)).toMatchObject({ key: null });
    // A redirect to another address of the same host is followed (and checked again).
    answers.set("https://avatars.githubusercontent.com/u/7?s=96", () => new Response(null, { status: 302, headers: { Location: "https://avatars.githubusercontent.com/u/7/final.png" } }));
    provide("https://avatars.githubusercontent.com/u/7/final.png", png(96, 96));
    expect((await useGithub(p.jar)).status).toBe(303);
  });

  it("says so when the provider does not answer, and when there is no way with a picture", async () => {
    const p = await withAddress();
    answers.set("https://avatars.githubusercontent.com/u/4242?v=4&s=96", () => new Response("nope", { status: 500 }));
    const down = await useGithub(p.jar);
    expect(down.status).toBe(400);
    expect(await words(down)).toMatch(/GitHub did not give the picture just now/);
    const q = await person("nobody");
    const none = await useGithub(q.jar);
    expect(await words(none)).toMatch(/has not given a picture/);
    expect((await useGoogle(q.jar)).status).toBe(400);
    expect((await post(q.jar, "/account/profile/picture/from/facebook")).status).toBe(400);
  });
});

describe("who may set, remove and read a picture", () => {
  it("answers the picture route to its owner's session only: another session, none, a wrong id and the flag off get the unknown-route answer", async () => {
    const p = await withAddress("one");
    const q = await person("two");
    provide("https://avatars.githubusercontent.com/u/4242?v=4&s=96", png(96, 96));
    await useGithub(p.jar);
    const id = (await row(p.accountId)).key!.split("/")[2]!;
    const unknown = await app("/account/nothing-here", p.jar);
    expect(unknown.status).toBe(404);
    const unknownBody = await unknown.text();
    for (const [name, jar] of [["another session", q.jar], ["no session", new Map() as Jar]] as const) {
      const r = await app(`/account/picture/${id}`, jar);
      expect(r.status, name).toBe(404);
      expect(await r.text(), name).toBe(unknownBody);
    }
    expect((await app(`/account/picture/${"0".repeat(26)}`, p.jar)).status).toBe(404);
    expect((await app(`/account/picture/${id.toUpperCase()}`, p.jar)).status).toBe(404);
    expect((await app(`/account/picture/${id}/`, p.jar)).status).toBe(404);
    // A key is no session: it opens no picture, even by the right address.
    const keyed = await app(`/account/picture/${id}`, new Map(), { headers: { Authorization: `Bearer ${p.key}` } });
    expect(keyed.status).toBe(404);
    expect((await app(`/account/picture/${id}`, p.jar)).status).toBe(200);
    flag(false);
    expect((await app(`/account/picture/${id}`, p.jar)).status).toBe(404);
  });

  it("is not reachable by a key or a grant through HTTP or MCP, and the core refuses anything but a session", async () => {
    const p = await withAddress();
    provide("https://avatars.githubusercontent.com/u/4242?v=4&s=96", png(96, 96));
    const tools = ((await rpc("tools/list", {}, p.key)).result.tools as Array<{ name: string }>).map((t) => t.name);
    expect(tools.filter((n) => /picture|avatar|profile|photo/i.test(n))).toEqual([]);
    for (const name of ["set_picture", "remove_picture", "use_picture", "set_profile_picture"]) {
      const message = await rpc("tools/call", { name, arguments: { provider: "github" } }, p.key);
      expect(message.error ?? message.result.isError).toBeTruthy();
    }
    for (const path of ["/v1/profile/picture", "/v1/account/picture", "/v1/accounts/me/picture", `/v1/accounts/${p.accountId}/picture`]) {
      for (const method of ["POST", "PUT", "DELETE", "GET"]) {
        const r = await call(path, { method, headers: headers(p.key, { "Content-Type": "application/json" }), body: method === "GET" ? undefined : "{}" });
        expect([404, 405, 400].includes(r.status), `${method} ${path} ${r.status}`).toBe(true);
      }
    }
    // On the app: a key in an Authorization header, with no session cookie, is refused; nothing is fetched or stored.
    for (const path of ["/account/profile/picture/from/github", "/account/profile/picture/remove"]) {
      const r = await app(path, new Map(), { method: "POST", headers: { Authorization: `Bearer ${p.key}`, "Content-Type": "application/x-www-form-urlencoded", Origin: APP }, body: "csrf=x" });
      expect(r.status).toBe(403);
    }
    // In the core: a key is no session token, a session without its form token is refused, and so is a wrong one.
    const person = ctx();
    expect((await setPictureFromProvider({ token: p.key, csrf: "x", provider: "github" }, person)).ok).toBe(false);
    expect((await setPictureFromProvider({ token: p.token, provider: "github" }, person)).ok).toBe(false);
    expect((await setPictureFromProvider({ token: p.token, csrf: "wrong", provider: "github" }, person)).ok).toBe(false);
    expect((await removePicture({ token: p.key, csrf: "x" }, person)).ok).toBe(false);
    expect((await removePicture({ token: p.token }, person)).ok).toBe(false);
    expect((await readPicture({ token: p.key, pictureId: "0".repeat(26) }, person)).ok).toBe(false);
    expect(asked).toEqual([]);
    expect(await row(p.accountId)).toMatchObject({ key: null });
  });

  it("with the flag off the card, the buttons and the routes are not there, and nothing is fetched", async () => {
    const p = await withAddress();
    flag(false);
    const page = await (await app("/account", p.jar)).text();
    expect(page).not.toContain("Your profile");
    expect(page).not.toContain("picture");
    for (const path of ["/account/profile/picture/from/github", "/account/profile/picture/remove"]) {
      const r = await post(p.jar, path);
      expect(r.status).toBe(404);
    }
    expect(asked).toEqual([]);
  });

  it("refuses a form from another origin, or without its token", async () => {
    const p = await withAddress();
    provide("https://avatars.githubusercontent.com/u/4242?v=4&s=96", png(96, 96));
    const body = new URLSearchParams({ csrf: await csrfOf(p.jar) }).toString();
    const wrongOrigin = await app("/account/profile/picture/from/github", p.jar, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: "https://speck.page" }, body });
    expect(wrongOrigin.status).toBe(403);
    const noToken = await app("/account/profile/picture/from/github", p.jar, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: APP }, body: "" });
    expect(noToken.status).toBe(403);
    expect(asked).toEqual([]);
  });
});

describe("the chat view's people", () => {
  const writer = (p: Person) => ({ store: artifactStore(env), now: new Date(), principal: { label: `user:${p.accountId}`, account: p.accountId } });
  async function pageWith(p: Person, ...texts: string[]) {
    const r = await httpPublish({ title: "page", html: `<!doctype html>${META}<p>hello</p>` }, p.key);
    const id = (await r.json<{ artifactId: string }>()).artifactId;
    for (const text of texts) expect((await addComment({ artifactId: id, version: 1, text }, writer(p))).ok).toBe(true);
    return id;
  }
  const people = async (id: string, key: string) => (await tool("preview_page", { artifactId: id }, key)).structuredContent.people;

  it("gives the view each person's key, name and picture as a data: address, matching author.key; agents get none of it", async () => {
    const p = await withAddress("octo-cat");
    provide("https://avatars.githubusercontent.com/u/4242?v=4&s=96", png(96, 96, { pad: 300 }));
    await useGithub(p.jar);
    await post(p.jar, "/account/profile/name", { name: "Dana Whit" });
    const id = await pageWith(p, "first", "second");
    const [one] = await people(id, p.key);
    const bytes = png(96, 96, { pad: 300 });
    expect(one).toEqual({ key: expect.stringMatching(/^[0-9a-f]{32}$/), name: "Dana Whit", picture: `data:image/png;base64,${btoa(String.fromCharCode(...bytes))}` });
    expect((await people(id, p.key)).length).toBe(1);

    // The key is the one list_comments gives, on that page, and is not the account id.
    const listed = (await tool("list_comments", { artifactId: id, include: "all" }, p.key)).structuredContent;
    const keys = new Set(listed.threads.flatMap((t: any) => t.comments.map((c: any) => c.author.key)));
    expect([...keys]).toEqual([one.key]);
    expect(one.key).not.toContain(p.accountId.replaceAll("-", ""));
    const other = await pageWith(p, "elsewhere");
    expect((await people(other, p.key))[0].key).not.toBe(one.key);

    // Agents' answers carry no picture or address: the comments, whoami, the HTTP preview and everything else a key can read.
    const answers = [
      JSON.stringify(listed),
      JSON.stringify((await tool("whoami", {}, p.key)).structuredContent),
      JSON.stringify((await tool("get_artifact", { artifactId: id }, p.key)).structuredContent),
      JSON.stringify((await tool("show_page", { artifactId: id }, p.key)).structuredContent),
      JSON.stringify(await (await call(`/v1/artifacts/${id}/comments?include=all`, { headers: headers(p.key) })).json()),
      JSON.stringify(await (await call("/v1/whoami", { headers: headers(p.key) })).json()),
    ];
    for (const answer of answers) expect(answer).not.toMatch(/data:image|base64|githubusercontent|googleusercontent|picture/i);
    // The HTTP preview, which a key can call, never carries people.
    const http = await (await call(`/v1/artifacts/${id}/preview`, { headers: headers(p.key) })).json<any>();
    expect(http.html).toContain("hello");
    expect(http).not.toHaveProperty("people");
  });

  it("counts a comment typed in the chat view (save_comment) as the person's, with a matching author.key; an agent's add_comment gets no key and no picture", async () => {
    const p = await withAddress("octo-cat");
    provide("https://avatars.githubusercontent.com/u/4242?v=4&s=96", png(96, 96, { pad: 300 }));
    await useGithub(p.jar);
    const r = await httpPublish({ title: "page", html: `<!doctype html>${META}<p>hello</p>` }, p.key);
    const id = (await r.json<{ artifactId: string }>()).artifactId;

    // Only the agent's add_comment so far: nobody is a person on this page, so no `people` and no key.
    expect((await tool("add_comment", { artifactId: id, version: 1, text: "the model's" }, p.key)).isError).toBe(false);
    expect((await tool("preview_page", { artifactId: id }, p.key)).structuredContent).not.toHaveProperty("people");
    const before = (await tool("list_comments", { artifactId: id, include: "all" }, p.key)).structuredContent.threads.flatMap((t: any) => t.comments);
    expect(before.map((c: any) => c.author)).toEqual([{ kind: "agent", name: expect.any(String), for: null }]);
    expect(JSON.stringify(before)).not.toContain('"key"');

    // The person's own words, typed in the view: now they are on the page, with the picture, and their comment carries the key.
    expect((await tool("save_comment", { artifactId: id, version: 1, text: "typed in the view" }, p.key)).isError).toBe(false);
    const [one, ...rest] = await people(id, p.key);
    expect(rest).toEqual([]);
    expect(one).toEqual({ key: expect.stringMatching(/^[0-9a-f]{32}$/), name: null, picture: expect.stringMatching(/^data:image\/png;base64,/) });
    const comments = (await tool("list_comments", { artifactId: id, include: "all" }, p.key)).structuredContent.threads.flatMap((t: any) => t.comments);
    const typed = comments.find((c: any) => c.body === "typed in the view");
    const model = comments.find((c: any) => c.body === "the model's");
    expect(typed.author).toEqual({ kind: "person", name: null, in: expect.any(String), key: one.key });
    expect(model.author.kind).toBe("agent");
    expect(model.author).not.toHaveProperty("key");

    // A house key (e2e, which the post-deploy smoke checks against an exact list of fields) has no account: its answer is the plain one.
    const house = await httpPublish({ title: "house", html: `<!doctype html>${META}<p>hi</p>` }, E2E_KEY);
    const houseId = (await house.json<{ artifactId: string }>()).artifactId;
    await tool("save_comment", { artifactId: houseId, version: 1, text: "from a house key" }, E2E_KEY);
    const plain = (await tool("preview_page", { artifactId: houseId }, E2E_KEY)).structuredContent;
    expect(Object.keys(plain).sort()).toEqual(["artifactId", "html", "policy", "title", "version"]);
  });

  it("gives a person with no picture a null one, a picture over 16 KB a null one, and is as it was with no comment or the flag off", async () => {
    const p = await person("plain");
    const id = await pageWith(p, "hello");
    expect(await people(id, p.key)).toEqual([{ key: expect.stringMatching(/^[0-9a-f]{32}$/), name: null, picture: null }]);
    // A stored picture over the limit (as a later upload may be): the view gets initials, never the bytes.
    const key = `profiles/${p.accountId}/${"a".repeat(26)}`;
    await env.ARTIFACTS.put(key, png(96, 96, { pad: 17 * 1024 }));
    await env.DB.prepare("UPDATE accounts SET picture_key = ?, picture_type = 'image/png', picture_bytes = ?, picture_from = 'github' WHERE id = ?").bind(key, 17 * 1024 + 80, p.accountId).run();
    expect((await people(id, p.key))[0].picture).toBeNull();
    const none = await httpPublish({ title: "quiet", html: `<!doctype html>${META}<p>hi</p>` }, p.key);
    const quiet = (await none.json<{ artifactId: string }>()).artifactId;
    expect((await tool("preview_page", { artifactId: quiet }, p.key)).structuredContent).not.toHaveProperty("people");
    flag(false);
    expect((await tool("preview_page", { artifactId: id }, p.key)).structuredContent).not.toHaveProperty("people");
    const listed = (await tool("list_comments", { artifactId: id, include: "all" }, p.key)).structuredContent;
    expect(JSON.stringify(listed)).not.toContain('"author"');
  });

  it("carries at most 20 people", async () => {
    const owner = await person("owner");
    const r = await httpPublish({ title: "busy", html: `<!doctype html>${META}<p>busy</p>` }, owner.key);
    const id = (await r.json<{ artifactId: string }>()).artifactId;
    for (let i = 0; i < 22; i++) {
      const guest = await person(`guest${i}`);
      // Written straight into the tables: at this stage only a page's owner can comment on it, and twenty-two people need twenty-two writers.
      await env.DB.batch([
        env.DB.prepare("INSERT INTO comment_threads (id, artifact_id, number, version, anchor, created_at) VALUES (?, ?, ?, 1, NULL, ?)").bind(`t${i}`, id, i + 1, new Date().toISOString()),
        env.DB.prepare("INSERT INTO comments (id, thread_id, artifact_id, body, label, via, via_name, version, created_at) VALUES (?, ?, ?, ?, ?, 'session', NULL, 1, ?)").bind(`c${i}`, `t${i}`, id, `from ${i}`, `user:${guest.accountId}`, new Date().toISOString()),
      ]);
    }
    const shown = await people(id, owner.key);
    expect(shown.length).toBe(20);
    expect(new Set(shown.map((s: any) => s.key)).size).toBe(20);
  });
});
