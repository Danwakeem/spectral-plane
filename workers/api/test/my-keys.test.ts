// "Keys" on the app: a signed-in person makes, sees and revokes their agent keys (T-0066, R-0010 §3 steps 4 to 8).
// One group of tests per line of the task's threat model. A session is made with the core's own sign-in; the key
// the page shows is then used at the address the page shows.
import { readSession, signIn } from "@spectral/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { resetFlags } from "../src/flags";
import { artifactStore } from "../src/store";
import { call, env, headers, META, migrate } from "./helpers";

const APP = "https://app.speck.page";
const FOUNDER = "founder-test-key";

beforeAll(migrate);
beforeEach(async () => {
  resetFlags();
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    const body = JSON.parse(init!.body as string);
    return Response.json({
      // Every flag but OAuth for connectors: with that on, a refused key at the app's /mcp is a 401 (oauth.test.ts).
      flags: Object.fromEntries(body.flag_keys_to_evaluate.map((k: string) => [k, { enabled: k !== "spectral-oauth-connectors" }])),
      errorsWhileComputingFlags: false,
    });
  });
  await env.DB.batch([
    env.DB.prepare("DELETE FROM takedowns"),
    env.DB.prepare("DELETE FROM links"),
    env.DB.prepare("DELETE FROM versions"),
    env.DB.prepare("DELETE FROM artifacts"),
    env.DB.prepare("DELETE FROM sessions"),
  ]);
});
afterEach(() => vi.restoreAllMocks());

let nextGithub = 9000;
interface Person {
  accountId: string;
  token: string;
  csrf: string;
}
/** A person who signed in (so they have an account and a session) and no key yet. */
async function person(): Promise<Person> {
  const ctx = { principal: null, store: artifactStore(env), now: new Date() };
  const signed = await signIn({ provider: "github", subject: String(nextGithub++), name: "someone" }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  const read = await readSession({ token: signed.value.token }, ctx);
  if (!read.ok) throw new Error("session");
  return { accountId: signed.value.accountId, token: signed.value.token, csrf: read.value.csrf };
}

const SECURITY = "default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
async function app(path: string, init: RequestInit & { token?: string | null } = {}) {
  const { token, ...rest } = init;
  const request = new Request(APP + path, { redirect: "manual", ...rest });
  if (token) request.headers.set("Cookie", `__Host-session=${token}`);
  const response = await worker.fetch(request as never, env);
  expect(response.headers.get("content-security-policy"), path).toBe(SECURITY);
  expect(response.headers.get("cache-control"), path).toBe("no-store");
  return response;
}
const form = (path: string, p: { token: string | null; csrf?: string | null; origin?: string | null; fields?: Record<string, string>; type?: string }) =>
  app(path, {
    method: "POST",
    token: p.token,
    headers: { "Content-Type": p.type ?? "application/x-www-form-urlencoded", ...(p.origin === null ? {} : { Origin: p.origin ?? APP }) },
    body: new URLSearchParams({ ...(p.csrf === null ? {} : { csrf: p.csrf ?? "" }), ...p.fields }).toString(),
  });
const make = (p: Person, name = "laptop", over: Partial<Parameters<typeof form>[1]> = {}) =>
  form("/keys", { token: p.token, csrf: p.csrf, fields: { name }, ...over });
const revoke = (p: Person, keyId: string, over: Partial<Parameters<typeof form>[1]> = {}) =>
  form("/keys/revoke", { token: p.token, csrf: p.csrf, fields: { keyId }, ...over });
const keysPage = async (p: Person, query = "") => (await app(`/keys${query}`, { token: p.token })).text();
const keyIds = async (p: Person) =>
  (await env.DB.prepare("SELECT id FROM account_keys WHERE account_id = ? ORDER BY created_at, id").bind(p.accountId).all<{ id: string }>()).results.map((r) => r.id);
const liveCount = async (p: Person) =>
  (await env.DB.prepare("SELECT COUNT(*) AS n FROM account_keys WHERE account_id = ? AND revoked_at IS NULL").bind(p.accountId).first<{ n: number }>())!.n;

/** What the page showed: the key, and the address and header of the Claude Code command. */
function shown(html: string) {
  const pres = [...html.matchAll(/<pre>(.*?)<\/pre>/gs)].map((m) => m[1]!);
  const command = /^claude mcp add --transport http speck (\S+) --header "Authorization: Bearer ([a-z0-9]+)"$/.exec(pres[1] ?? "");
  return { key: pres[0]!, address: command?.[1], keyInCommand: command?.[2] };
}
const mcp = (address: string, key: string, name: string, args: unknown) =>
  worker.fetch(
    new Request(address, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    }) as never,
    env,
  );
const publishVia = async (address: string, key: string, title: string) => {
  const response = await mcp(address, key, "publish_artifact", { title, html: `<!doctype html>${META}<p>${title}</p>` });
  const text = await response.text();
  const data = text.startsWith("{") ? text : /^data: ([^\r\n]*)/m.exec(text)![1]!;
  return { status: response.status, message: JSON.parse(data) };
};

describe("making a key", () => {
  it("shows the key once, with both instructions and the real address, and a key made there publishes at that address and lists on /pages", async () => {
    const a = await person();
    expect(await keysPage(a)).not.toContain('class="key"');
    const response = await make(a);
    expect(response.status).toBe(200);
    const html = await response.text();
    const { key, address, keyInCommand } = shown(html);
    expect(key).toMatch(/^[a-z0-9]{52}$/);
    expect(keyInCommand).toBe(key);
    // The address on which /mcp answers for a personal key, on the app's own host.
    expect(address).toBe(`${APP}/mcp`);
    expect(html).toContain("cannot be shown again");
    expect(html).toContain("Add custom connector");
    expect(html).toContain(`<code>${APP}/mcp</code>`);
    expect(html).toContain("<strong>Authorization: Bearer</strong>");
    // Not cached, no cookie, no redirect, no address with the key.
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(response.headers.get("location")).toBeNull();

    // The very address and header the page showed publish a page that the person's list then shows.
    const published = await publishVia(address!, keyInCommand!, "from my laptop");
    expect(published.message.result.isError).toBe(false);
    expect(await (await app("/pages", { token: a.token })).text()).toContain("from my laptop");

    // Only its SHA-256 is stored, and the key is on no later page.
    const rows = JSON.stringify((await env.DB.prepare("SELECT * FROM account_keys").all()).results);
    expect(rows).not.toContain(key);
    for (const path of ["/keys", "/pages", "/keys?done=full"]) expect(await (await app(path, { token: a.token })).text()).not.toContain(key);
    const listed = await keysPage(a);
    expect(listed).toContain("<strong>laptop</strong>");
    expect(listed).toContain(">In use</span>");
    expect(listed).toContain("Made ");
  });

  it("writes the key to no log line, and the make form's answer is the only place it appears", async () => {
    const logs = [vi.spyOn(console, "log"), vi.spyOn(console, "info"), vi.spyOn(console, "warn"), vi.spyOn(console, "error")];
    const a = await person();
    const { key } = shown(await (await make(a)).text());
    await keysPage(a);
    await publishVia(`${APP}/mcp`, key, "x");
    expect(JSON.stringify(logs.flatMap((l) => l.mock.calls))).not.toContain(key);
  });

  it("answers a name that is not allowed with a plain sentence and makes nothing", async () => {
    const a = await person();
    for (const name of ["", "x".repeat(65), "café", "\u{1F600}"]) {
      const response = await make(a, name);
      expect([response.status, response.headers.get("location")]).toEqual([303, "/keys?done=name"]);
    }
    expect(await keyIds(a)).toEqual([]);
    expect(await keysPage(a, "?done=name")).toContain("Nothing was made");
  });

  it("treats the name as text: markup in it is shown as text on the answer and on the list", async () => {
    const a = await person();
    const name = `<b>"x"</b> & <script>1</script>`;
    const html = await (await make(a, name)).text();
    const list = await keysPage(a);
    for (const page of [html, list]) {
      expect(page).not.toContain("<b>");
      expect(page).not.toContain("<script>");
      expect(page).toContain("&lt;b&gt;&quot;x&quot;&lt;/b&gt; &amp; &lt;script&gt;1&lt;/script&gt;");
    }
  });

  it("allows 5 keys in use, says so plainly for a sixth, and allows one more after a revoke", async () => {
    const a = await person();
    for (let i = 0; i < 5; i++) expect((await make(a, `k${i}`)).status).toBe(200);
    const sixth = await make(a, "k5");
    expect([sixth.status, sixth.headers.get("location")]).toEqual([303, "/keys?done=full"]);
    expect(await liveCount(a)).toBe(5);
    const page = await keysPage(a, "?done=full");
    expect(page).toContain("You already have 5 keys in use. Revoke one first, then make another.");
    expect(page).not.toContain('action="/keys"');
    const [first] = await keyIds(a);
    expect((await revoke(a, first!)).headers.get("location")).toBe("/keys?done=revoked");
    expect(await keysPage(a)).toContain('action="/keys"');
    expect((await make(a, "k5")).status).toBe(200);
    expect(await liveCount(a)).toBe(5);
  });
});

describe("revoking a key", () => {
  it("refuses the key on its next request, over /mcp and /v1, and the list says Revoked with no button", async () => {
    const a = await person();
    const { key } = shown(await (await make(a)).text());
    expect((await publishVia(`${APP}/mcp`, key, "before")).message.result.isError).toBe(false);
    const [id] = await keyIds(a);
    expect((await revoke(a, id!)).headers.get("location")).toBe("/keys?done=revoked");
    expect((await publishVia(`${APP}/mcp`, key, "after")).message.result.isError).toBe(true);
    const v1 = await call("/v1/artifacts", { method: "POST", headers: headers(key, { "Content-Type": "application/json" }), body: "{}" });
    expect(v1.status).toBe(401);
    const html = await keysPage(a, "?done=revoked");
    expect(html).toContain(">Revoked</span>");
    expect(html).toContain("Made ");
    expect(html).not.toContain('action="/keys/revoke"');
    // Revoking again is harmless.
    expect((await revoke(a, id!)).headers.get("location")).toBe("/keys?done=revoked");
  });

  it("answers another account's key id, a made-up one and a malformed one identically, and changes nothing", async () => {
    const a = await person();
    const b = await person();
    const { key } = shown(await (await make(b, "bs key")).text());
    const [bId] = await keyIds(b);
    const answers = [];
    for (const id of [bId!, crypto.randomUUID(), "not-an-id", "", "' OR 1=1 --"]) {
      const response = await revoke(a, id);
      answers.push([response.status, response.headers.get("location")]);
    }
    expect(new Set(answers.map((x) => JSON.stringify(x))).size).toBe(1);
    expect(answers[0]).toEqual([303, "/keys?done=refused"]);
    expect(await liveCount(b)).toBe(1);
    expect((await publishVia(`${APP}/mcp`, key, "still works")).message.result.isError).toBe(false);
  });

  it("lists only the person's own keys", async () => {
    const a = await person();
    const b = await person();
    await make(a, "alpha");
    await make(b, "bravo");
    const html = await keysPage(a);
    expect(html).toContain("alpha");
    expect(html).not.toContain("bravo");
  });
});

describe("a forged form makes nothing and revokes nothing", () => {
  it("refuses a wrong, missing, speck.page or look-alike Origin; a missing or another session's token; a wrong body type; an oversized body; a GET", async () => {
    const a = await person();
    const other = await person();
    await make(a, "mine");
    const [id] = await keyIds(a);
    const before = await keyIds(a);
    const bad: Array<Partial<Parameters<typeof form>[1]>> = [
      { origin: null },
      { origin: "https://speck.page" },
      { origin: "https://app.speck.page.evil.example" },
      { origin: "http://app.speck.page" },
      { origin: "null" },
      { csrf: null },
      { csrf: "" },
      { csrf: other.csrf },
      { type: "application/json" },
      { type: "text/plain" },
      { fields: { name: "x", pad: "y".repeat(5000) } },
    ];
    for (const over of bad) {
      expect((await make(a, "forged", over)).status, JSON.stringify(over).slice(0, 80)).toBe(403);
      expect((await revoke(a, id!, over)).status, JSON.stringify(over).slice(0, 80)).toBe(403);
    }
    expect((await form("/keys", { token: null, csrf: a.csrf, fields: { name: "no cookie" } })).status).toBe(403);
    expect((await form("/keys/revoke", { token: null, csrf: a.csrf, fields: { keyId: id! } })).status).toBe(403);
    for (const path of [`/keys?name=get&csrf=${a.csrf}`, `/keys/revoke?keyId=${id}&csrf=${a.csrf}`]) {
      const response = await app(path, { token: a.token });
      expect(response.status).toBe(path.startsWith("/keys/revoke") ? 404 : 200);
    }
    expect(await keyIds(a)).toEqual(before);
    expect(await liveCount(a)).toBe(1);
  });

  it("is not moved by a key, and a session gives no access to /v1 or /mcp", async () => {
    const a = await person();
    const { key } = shown(await (await make(a)).text());
    // A key in the app's Authorization header is no session.
    const withKey = await app("/keys", { headers: { Authorization: `Bearer ${key}` } });
    expect(withKey.status).toBe(303);
    const post = await form("/keys", { token: null, csrf: a.csrf, fields: { name: "from key" }, });
    expect(post.status).toBe(403);
    expect(await keyIds(a)).toHaveLength(1);
    // A session cookie is no key.
    const viaCookie = await worker.fetch(
      new Request(`${APP}/mcp`, {
        method: "POST",
        headers: { Cookie: `__Host-session=${a.token}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "publish_artifact", arguments: { title: "x", html: `<!doctype html>${META}<p>x</p>` } } }),
      }) as never,
      env,
    );
    const text = await viaCookie.text();
    expect(JSON.parse(text.startsWith("{") ? text : /^data: ([^\r\n]*)/m.exec(text)![1]!).result.isError).toBe(true);
    expect((await call("/v1/artifacts", { headers: { Cookie: `__Host-session=${a.token}` } })).status).toBe(401);
  });
});

describe("a suspended account", () => {
  it("can make no key, and its keys stay refused", async () => {
    const a = await person();
    const { key } = shown(await (await make(a)).text());
    expect((await call(`/v1/accounts/${a.accountId}/suspend`, { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" })).status).toBe(200);
    const response = await make(a, "late");
    expect(response.status).toBe(403);
    expect(await keyIds(a)).toHaveLength(1);
    expect((await publishVia(`${APP}/mcp`, key, "x")).message.result.isError).toBe(true);
    expect((await app("/keys", { token: a.token })).status).toBe(303);
  });
});

describe("the header and the empty list", () => {
  it("has links to both pages and Sign out at the top, beside Signed in as, on /pages and /keys", async () => {
    const a = await person();
    for (const path of ["/pages", "/keys"]) {
      const html = await (await app(path, { token: a.token })).text();
      const top = html.slice(html.indexOf('<div class="top">'), html.indexOf("</div>\n</div>") + 1);
      expect(top).toMatch(/<a href="\/pages"[^>]*>Your pages<\/a>/);
      expect(top).toMatch(/<a href="\/keys"[^>]*>Keys<\/a>/);
      // The page you are on is marked (T-0086).
      expect(top).toContain(`<a href="${path}" aria-current="page">`);
      expect(top).toContain("Signed in as");
      expect(top).toContain('action="/auth/sign-out"');
      expect(html).toContain('<meta name="referrer" content="same-origin">');
    }
    expect((await (await app("/pages", { token: a.token })).text()).replace(/<svg[\s\S]*?<\/svg>/g, "")).toContain('<a class="button" href="/keys">Make a key</a>');
  });

  it("sends a person with no session from /keys to the home page", async () => {
    const response = await app("/keys");
    expect([response.status, response.headers.get("location")]).toEqual([303, "/"]);
  });
});
