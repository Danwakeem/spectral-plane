// T-0263 (and what T-0264 added to it): the in-app assistant's turn, in workerd: the real routes, the real object and D1, and the model stand-in. No model is called.
import { makePageInvite, PAGE_TEMPLATES, readSession, signIn, type ChatMessage } from "@spectral/core";
import { runInDurableObject } from "cloudflare:test";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { choosePrompt, inputBound } from "../src/model";
import { artifactStore } from "../src/store";
import { call, env, headers, migrate } from "./helpers";
import { answer, asAi, modelStandIn, type ModelStandIn } from "./model-standin";

const APP = "https://app.speck.page";
const FOUNDER = "founder-test-key";
const HOUSE = env.HOUSE_GITHUB_ID!;
const store = artifactStore(env);
const NOT_AVAILABLE = "The assistant is not available yet.";

beforeAll(migrate);
beforeEach(async () => {
  env.HOUSE_GITHUB_ID = HOUSE;
  delete env.AI;
  await env.DB.batch(
    ["agent_chats", "model_calls", "page_grants", "invites", "links", "versions", "artifacts", "sessions"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)),
  );
});

interface Person { accountId: string; key: string; token: string; csrf: string; githubId: string }
let nextGithub = 93000;
const people = new Map<string, Person>();

/** A signed-in person; with the house's GitHub number, the operator. */
async function person(githubId: string = String(nextGithub++)): Promise<Person> {
  const before = people.get(githubId);
  let account = before && { accountId: before.accountId, key: before.key };
  if (!account) {
    const made = await (await call("/v1/accounts", { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" })).json<{ accountId: string; key: string }>();
    await env.DB.prepare("UPDATE accounts SET github_id = ?, github_login = 'someone' WHERE id = ?").bind(Number(githubId), made.accountId).run();
    account = made;
  }
  const ctx = { principal: null, store, now: new Date() };
  const signed = await signIn({ provider: "github", subject: githubId, name: "someone" }, ctx);
  if (!signed.ok) throw new Error("sign-in");
  const read = await readSession({ token: signed.value.token }, ctx);
  if (!read.ok) throw new Error("session");
  const found = { ...account, token: signed.value.token, csrf: read.value.csrf, githubId };
  people.set(githubId, found);
  return found;
}
const operator = () => person(HOUSE);

interface Sent { method?: string; token?: string | null; headers?: Record<string, string>; body?: string; e?: typeof env; origin?: string }
const app = (path: string, { token, e, headers: given, origin = APP, ...init }: Sent = {}) => {
  const request = new Request(origin + path, { redirect: "manual", ...init, headers: given ?? {} });
  if (token) request.headers.set("Cookie", `__Host-session=${token}`);
  return worker.fetch(request as never, (e ?? env) as never);
};
async function get(p: Person | null, path: string, over: Sent = {}) {
  const response = await app(path, { token: p?.token ?? null, ...over });
  const text = await response.text();
  return { status: response.status, body: (text.startsWith("{") ? JSON.parse(text) : text) as any };
}
async function post(p: Person | null, path: string, fields: Record<string, unknown> = {}, over: { origin?: string | null; csrf?: string | null; headers?: Record<string, string>; e?: typeof env } = {}) {
  const csrf = over.csrf === undefined ? p?.csrf : over.csrf;
  const response = await app(path, {
    method: "POST",
    token: p?.token ?? null,
    e: over.e,
    headers: { "Content-Type": "application/json", ...(over.origin === null ? {} : { Origin: over.origin ?? APP }), ...over.headers },
    body: JSON.stringify({ ...(csrf == null ? {} : { csrf }), ...fields }),
  });
  const text = await response.text();
  return { status: response.status, body: (text.startsWith("{") ? JSON.parse(text) : text) as any };
}
const CHATS = "/_api/agent/chats";
const chatPath = (id: string, action?: string) => `${CHATS}/${id}${action ? `/${action}` : ""}`;
async function startChat(p: Person): Promise<string> {
  const made = await post(p, CHATS);
  expect(made.status, JSON.stringify(made.body)).toBe(200);
  return made.body.chat.id;
}
const say = (p: Person, id: string, words: string, over = {}) => post(p, chatPath(id, "messages"), { words }, over);
const replyOf = (sent: { status: number; body: any }) => {
  expect(sent.status, JSON.stringify(sent.body)).toBe(200);
  return sent.body.messages.at(-1) as ChatMessage;
};

const upgrade = (p: Person | null, id: string, extra: Record<string, string> = { Origin: APP }) =>
  app(chatPath(id, "socket"), { token: p?.token ?? null, headers: { Upgrade: "websocket", ...extra } });

/** An open socket: what it was sent, in order, and how it was closed. */
async function listen(p: Person, id: string) {
  const response = await upgrade(p, id);
  expect(response.status).toBe(101);
  const socket = response.webSocket!;
  const frames: any[] = [];
  let ended: (code: number) => void;
  const closed = new Promise<number>((resolve) => (ended = resolve));
  let arrived = () => {};
  socket.addEventListener("message", (event) => {
    frames.push(JSON.parse(event.data as string));
    arrived();
  });
  socket.addEventListener("close", (event) => ended(event.code));
  socket.accept();
  const until = async (n: number) => {
    while (frames.length < n) await new Promise<void>((resolve) => (arrived = resolve));
    return frames;
  };
  return { socket, frames, closed, until };
}

const LIST = { title: "Camping", items: [{ text: "Tent" }] };
const chosen = (templateId: string, data: unknown) => answer(JSON.stringify({ template: templateId, data }), 19);
const changed = (data: unknown) => answer(JSON.stringify(data), 12);
function model(...answers: unknown[]): ModelStandIn {
  const standIn = modelStandIn(...answers);
  env.AI = asAi(standIn);
  return standIn;
}

const rows = async (table: string) => (await env.DB.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all<any>()).results;
const pageRow = async (id: string) => (await env.DB.prepare("SELECT owner, visibility, current_version AS version, created_by AS createdBy FROM artifacts WHERE id = ?").bind(id).first<any>())!;
const htmlOf = async (id: string) => {
  const row = await env.DB.prepare("SELECT v.r2_key AS k FROM artifacts a JOIN versions v ON v.artifact_id = a.id AND v.version = a.current_version WHERE a.id = ?").bind(id).first<{ k: string }>();
  return await (await env.ARTIFACTS.get(row!.k))!.text();
};
/** A chat that has made its page. */
async function made(p: Person, data: unknown = LIST, templateId = "list", words = "A camping list with a tent") {
  const id = await startChat(p);
  model(chosen(templateId, data));
  const reply = replyOf(await say(p, id, words));
  expect(reply.artifactId, reply.text).toBeDefined();
  return { id, artifactId: reply.artifactId! };
}

describe("a first message makes a private page", () => {
  it("one call, one reservation, a restricted page in Personal by the assistant, and every socket of the chat hears it", async () => {
    const me = await operator();
    const id = await startChat(me);
    const [laptop, phone] = [await listen(me, id), await listen(me, id)];
    expect((await laptop.until(1))[0]).toEqual({ type: "messages", messages: [] });
    await phone.until(1);
    const standIn = model(chosen("list", LIST));

    const reply = replyOf(await say(me, id, "A camping list with a tent"));

    expect(standIn.calls).toHaveLength(1);
    expect(standIn.calls[0]!.inputs.messages[0]!.content).toContain("Pick the one template");
    expect(await rows("model_calls")).toMatchObject([{ account: me.accountId, page: 1, neurons: 19, outcome: "settled" }]);
    const [artifact] = await rows("artifacts");
    expect(await pageRow(artifact.id)).toEqual({ owner: me.accountId, visibility: "restricted", version: 1, createdBy: "assistant" });
    expect(reply).toMatchObject({ role: "assistant", artifactId: artifact.id, url: `${APP}/pages/${artifact.id}` });
    expect(reply.text).toContain(`${APP}/pages/${artifact.id}`);
    expect(reply.text).toContain("Later messages here change what the page says.");
    for (const socket of [laptop, phone]) {
      const [, asked, answered] = await socket.until(3);
      expect([asked.message.role, asked.message.text]).toEqual(["user", "A camping list with a tent"]);
      expect(answered).toEqual({ type: "message", message: reply });
    }
    const read = await get(me, chatPath(id));
    expect(read.body.messages.map((m: ChatMessage) => m.text)).toEqual(["A camping list with a tent", reply.text]);
    expect(read.body.chat).toMatchObject({ id, status: "made", artifactId: artifact.id, title: "A camping list with a tent" });
    expect((await get(me, CHATS)).body.chats).toEqual([read.body.chat]);
    // A socket only listens: what a client sends on it changes nothing and calls nothing.
    for (const frame of [{ type: "cf_agent_state", state: { x: 1 } }, { type: "rpc", id: "1", method: "clear", args: [] }, { type: "rpc", id: "2", method: "turn", args: [{ words: "again" }] }]) {
      laptop.socket.send(JSON.stringify(frame));
    }
    expect((await get(me, chatPath(id))).body.messages).toHaveLength(2);
    expect(standIn.calls).toHaveLength(1);
    // Nothing the object was told of holds the session's token or the form token.
    expect(JSON.stringify(laptop.frames)).not.toMatch(new RegExp(`${me.token}|${me.csrf}|${me.accountId}`));
  });

  it("is restricted though the person's new pages are public", async () => {
    const me = await operator();
    await store.setNewPages(me.accountId, "public");
    const { artifactId } = await made(me);
    expect((await pageRow(artifactId)).visibility).toBe("restricted");
  });

  it("offers every template to choose from, well inside one call's bound", () => {
    expect(inputBound([{ role: "system", content: choosePrompt("2026-12-24") }])).toBeLessThan(10_000);
  });
});

describe("a later message changes that page", () => {
  it("revises it with the data it has, counting no new page and keeping what was there", async () => {
    const me = await operator();
    // The link the person wrote when the page was made stays through a change.
    const future = new Date(Date.now() + 86_400_000 * 30).toISOString().slice(0, 10);
    const trip = { title: "Coast", days: [{ title: "Drive", date: future, events: [{ what: "Ferry", link: "https://ferry.example/book" }] }] };
    const { id, artifactId } = await made(me, trip, "trip", "A trip to the coast, ferry at https://ferry.example/book");
    const changedTrip = { ...trip, packing: ["Boots"] };
    const standIn = model(changed(changedTrip));
    const reply = replyOf(await say(me, id, "Add boots to the packing"));
    expect(reply.text).toBe(`I changed what the page says: ${APP}/pages/${artifactId}`);
    expect(standIn.calls[0]!.inputs.messages[1]!.content).toContain(JSON.stringify(trip));
    expect(await pageRow(artifactId)).toMatchObject({ version: 2, visibility: "restricted" });
    const html = await htmlOf(artifactId);
    expect(html).toContain("Boots");
    expect(html).toContain("https://ferry.example/book");
    expect((await rows("model_calls")).map((r) => r.page)).toEqual([1, 0]);
  });

  it("keeps the dates a page already holds, though they have passed, and takes no new past date", async () => {
    const me = await operator();
    const day = (n: number) => new Date(Date.now() + 86_400_000 * n).toISOString().slice(0, 10);
    const trip = { title: "Coast", days: [{ title: "Drive", date: day(3) }] };
    const { id } = await made(me, trip, "trip", "A trip to the coast");
    // The trip is now under way: the chat's data holds a date behind us.
    const chats = env.AGENT_CHAT!;
    await runInDurableObject(chats.get(chats.idFromName(`${me.accountId}:${id}`)), (_object, state) => {
      const row = state.storage.sql.exec("SELECT body FROM chat_made").one() as { body: string };
      state.storage.sql.exec("UPDATE chat_made SET body = ?", row.body.replace(day(3), "2020-01-02"));
    });
    const kept = { title: "Coast", days: [{ title: "Drive", date: "2020-01-02" }], packing: ["Boots"] };
    model(changed(kept));
    expect(replyOf(await say(me, id, "Add boots")).text).toContain("I changed what the page says");
    model(changed({ ...kept, days: [...kept.days, { title: "Back", date: "2020-01-03" }] }));
    expect(replyOf(await say(me, id, "Add the way back")).text).toContain("passed");
  });

  it("makes no version and says so when the data comes back as it was, the call still counted", async () => {
    const me = await operator();
    const { id, artifactId } = await made(me);
    // The same data as another model would write it: fields in another order, spaces around a text, an empty optional field.
    const standIn = model(changed({ items: [{ text: " Tent " }], title: "Camping", intro: "" }));

    const reply = replyOf(await say(me, id, "Only show one item at a time"));

    expect(reply.text).toBe("I did not change anything. I can change what the page says (its words, items, dates), not how it works or looks.");
    expect(reply).toMatchObject({ artifactId, url: `${APP}/pages/${artifactId}` });
    expect(standIn.calls).toHaveLength(1);
    expect(standIn.calls[0]!.inputs.messages[0]!.content).toContain("reply with the data unchanged");
    expect((await pageRow(artifactId)).version).toBe(1);
    expect(await rows("versions")).toHaveLength(1);
    expect((await rows("model_calls")).at(-1)).toMatchObject({ page: 0, neurons: 12, outcome: "settled" });
    // The chat can still change the page afterwards.
    model(changed({ ...LIST, title: "Coast" }));
    expect(replyOf(await say(me, id, "Call it Coast")).text).toContain("I changed what the page says");
    expect((await pageRow(artifactId)).version).toBe(2);
  });

  const LEFT = "I cannot change a page that others can see yet, so I left it as it is.";
  const visibility = (me: Person, artifactId: string) => post(me, "/_api/pages/visibility", { artifactId, visibility: "public" });
  const cases: [string, (me: Person, artifactId: string) => Promise<unknown>, string][] = [
    ["made public", async (me, artifactId) => expect((await visibility(me, artifactId)).status).toBe(200), LEFT],
    ["invited someone", async (me, artifactId) => expect((await makePageInvite({ token: me.token, csrf: me.csrf, artifactId, role: "view" }, { store, now: new Date(), viewBase: new URL(env.VIEW_BASE), houseGithubId: HOUSE })).ok).toBe(true), LEFT],
    ["shared", async (me, artifactId) => {
      const other = await person();
      await env.DB.prepare("INSERT INTO page_grants (artifact_id, grantee_kind, grantee_id, role, granted_by, created_at) VALUES (?, 'account', ?, 'view', ?, ?)").bind(artifactId, other.accountId, me.accountId, new Date().toISOString()).run();
    }, LEFT],
    ["moved to a space", async (me, artifactId) => {
      const space = await post(me, "/_api/spaces/make", { name: "Team" });
      expect(space.status, JSON.stringify(space.body)).toBe(200);
      const moved = await post(me, "/_api/pages/move-space", { artifactIds: [artifactId], target: space.body.id ?? space.body.space?.id ?? space.body.spaceId });
      expect(moved.status, JSON.stringify(moved.body)).toBe(200);
      expect((await pageRow(artifactId)).owner).not.toBe(me.accountId);
    }, LEFT],
    ["archived", async (me, artifactId) => expect((await post(me, "/_api/pages/take-down", { artifactId })).status).toBe(200), "That page is archived, so I left it as it is."],
    ["changed by someone else", async (me, artifactId) => {
      const revised = await call(`/v1/artifacts/${artifactId}/versions`, { method: "POST", headers: headers(me.key, { "Content-Type": "application/json" }), body: JSON.stringify({ baseVersion: 1, edits: [{ oldText: "Tent", newText: "Tarp" }] }) });
      expect(revised.status, await revised.text()).toBe(201);
    }, "That page was changed by someone else since I wrote it, so I left it as it is."],
  ];
  it.each(cases)("changes nothing once the page is %s, says why, and asks no model", async (_name, act, words) => {
    const me = await operator();
    const { id, artifactId } = await made(me);
    await act(me, artifactId);
    const before = (await pageRow(artifactId)).version;
    const standIn = model(changed({ ...LIST, title: "Changed" }));
    const reply = replyOf(await say(me, id, "Call it Changed"));
    expect(reply.text).toBe(words);
    expect(standIn.calls).toHaveLength(0);
    expect((await pageRow(artifactId)).version).toBe(before);
  });

  it("changes nothing if the page is made public while the model is working", async () => {
    const me = await operator();
    const { id, artifactId } = await made(me);
    env.AI = asAi({
      calls: [],
      async run() {
        await visibility(me, artifactId);
        return changed({ ...LIST, title: "Changed" });
      },
    });
    expect(replyOf(await say(me, id, "Call it Changed")).text).toBe(LEFT);
    expect((await pageRow(artifactId)).version).toBe(1);
  });

  it("the write itself refuses a page that is not private any more", async () => {
    const me = await operator();
    const { artifactId } = await made(me);
    await visibility(me, artifactId);
    const written = await store.addVersion({ artifactId, baseVersion: 1, key: "k", sha256: "0".repeat(64), bytes: 1, title: null, createdAt: new Date().toISOString(), createdBy: "assistant", previewSlot: 0, onlyPrivate: true });
    expect(written).toBe(false);
    expect((await pageRow(artifactId)).version).toBe(1);
  });
});

describe("whose chat", () => {
  /** Every route of the assistant, as `who` would ask for the chat `id`. */
  const routes = (who: Person, id: string) => [
    () => get(who, chatPath(id)),
    () => say(who, id, "hello"),
    () => post(who, chatPath(id, "delete")),
    async () => ({ status: (await upgrade(who, id)).status, body: null }),
  ];

  it("another account cannot list, read, connect to, send to or delete it, though it may use the assistant", async () => {
    const a = await operator();
    const { id } = await made(a);
    const b = await person();
    // As if B were the operator too: the chat still opens only for A.
    env.HOUSE_GITHUB_ID = b.githubId;
    const standIn = model(chosen("list", LIST));
    expect((await get(b, CHATS)).body).toEqual({ chats: [] });
    for (const route of routes(b, id)) expect((await route()).status).toBe(404);
    expect(standIn.calls).toHaveLength(0);
    env.HOUSE_GITHUB_ID = HOUSE;
    expect((await get(a, chatPath(id))).body.messages).toHaveLength(2);
  });

  it("no other address reaches an object", async () => {
    const me = await operator();
    const { id } = await made(me);
    for (const path of [`/agents/agent-chat/${me.accountId}:${id}`, `/agents/agent-chat/${id}`, `/agents/AgentChat/${id}`, `${CHATS}/${id}/history`, `${CHATS}/${id}/socket/sub/agent-chat/x`, `${CHATS}/${me.accountId}:${id}`]) {
      for (const origin of [APP, "https://spectral-api.example.workers.dev"]) {
        const response = await app(path, { token: me.token, origin, headers: { Upgrade: "websocket", Origin: APP } });
        expect(response.status, origin + path).toBe(404);
      }
    }
  });

  it("refuses a signed-out request, a publish key, a wrong Origin and a missing form token", async () => {
    const me = await operator();
    const id = await startChat(me);
    const standIn = model(chosen("list", LIST));
    expect((await get(null, CHATS)).status).toBe(401);
    expect((await get(null, chatPath(id))).status).toBe(401);
    expect((await post(null, CHATS, {}, { csrf: "x" })).status).toBe(401);
    expect((await upgrade(null, id)).status).toBe(401);
    expect((await get(me, CHATS, { headers: headers(me.key) })).status).toBe(403);
    expect((await upgrade(me, id, { Origin: APP, Authorization: `Bearer ${me.key}` })).status).toBe(403);
    for (const extra of [{}, { Origin: "https://speck.page" }, { Origin: `${APP}.evil.example` }, { Origin: "null" }, { Origin: APP, "Sec-Fetch-Site": "same-site" }] as Record<string, string>[]) {
      expect((await upgrade(me, id, extra)).status, JSON.stringify(extra)).toBe(403);
    }
    expect((await app(chatPath(id, "socket"), { token: me.token, headers: { Origin: APP } })).status).toBe(426);
    for (const path of [CHATS, chatPath(id, "messages"), chatPath(id, "delete")]) {
      expect((await post(me, path, { words: "hello" }, { csrf: null })).status, path).toBe(403);
      expect((await post(me, path, { words: "hello" }, { csrf: "0".repeat(64) })).status, path).toBe(403);
      expect((await post(me, path, { words: "hello" }, { origin: "https://speck.page" })).status, path).toBe(403);
      expect((await post(me, path, { words: "hello" }, { origin: null })).status, path).toBe(403);
    }
    expect(standIn.calls).toHaveLength(0);
    expect(await rows("agent_chats")).toHaveLength(1);
    // No key, `/v1` route or MCP tool reaches a chat.
    expect((await call("/v1/agent/chats", { headers: headers(me.key) })).status).toBe(404);
  });

  it("closes the sockets of a session that signs out, and of an account that is suspended, whose turn is refused", async () => {
    const me = await operator();
    const other = await operator();
    const id = await startChat(me);
    const [mine, theirs] = [await listen(me, id), await listen(other, id)];
    await mine.until(1);
    await theirs.until(1);
    const out = await app("/auth/sign-out", { method: "POST", token: me.token, headers: { Origin: APP, "Content-Type": "application/x-www-form-urlencoded" }, body: `csrf=${me.csrf}` });
    expect(out.status).toBe(303);
    expect(await mine.closed).toBe(1008);
    // The other session's socket stays and hears the chat.
    model(chosen("list", LIST));
    replyOf(await say(other, id, "A camping list"));
    expect((await theirs.until(3))).toHaveLength(3);

    const suspended = await call(`/v1/accounts/${other.accountId}/suspend`, { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" });
    expect(suspended.status).toBe(200);
    expect(await theirs.closed).toBe(1008);
    const standIn = model(chosen("list", LIST));
    expect((await say(other, id, "Again")).status).toBe(401);
    expect(standIn.calls).toHaveLength(0);
    await call(`/v1/accounts/${other.accountId}/restore`, { method: "POST", headers: headers(FOUNDER, { "Content-Type": "application/json" }), body: "{}" });
  });

  it("refuses a held session's turn and closes its socket, and sends nothing to a session that has ended", async () => {
    const me = await operator();
    const id = await startChat(me);
    const socket = await listen(me, id);
    await socket.until(1);
    // The account is inside the hold of a join by address, and this session's way is not older than the join.
    await env.DB.prepare("UPDATE accounts SET email_joined_at = ? WHERE id = ?").bind(new Date().toISOString(), me.accountId).run();
    await env.DB.prepare("UPDATE identities SET created_at = ? WHERE account_id = ?").bind(new Date().toISOString(), me.accountId).run();
    const standIn = model(chosen("list", LIST));
    expect((await say(me, id, "A camping list")).status).toBe(403);
    expect(await socket.closed).toBe(1008);
    expect((await upgrade(me, id)).status).toBe(403);
    expect((await get(me, CHATS)).status).toBe(403);
    expect((await get(me, chatPath(id))).status).toBe(403);
    await env.DB.prepare("UPDATE accounts SET email_joined_at = NULL WHERE id = ?").bind(me.accountId).run();

    const stale = await listen(me, id);
    await stale.until(1);
    const fresh = await operator();
    await env.DB.prepare("UPDATE sessions SET expires_at = ? WHERE fingerprint != ?").bind("2000-01-01T00:00:00.000Z", await fingerprint(fresh.token)).run();
    replyOf(await say(fresh, id, "A camping list"));
    expect(await stale.closed).toBe(1008);
    expect(stale.frames).toHaveLength(1);
    expect(standIn.calls).toHaveLength(1);
  });
});

const fingerprint = async (text: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, "0")).join("");

describe("not available yet", () => {
  it("answers an ordinary account on every route, with no row, no object and no call; the operator's account works", async () => {
    const someone = await person();
    const standIn = model(chosen("list", LIST));
    const untouched = { ...env, AGENT_CHAT: { idFromName: () => { throw new Error("an object was reached"); }, get: () => { throw new Error("an object was reached"); } } } as unknown as typeof env;
    const id = "0190b4a0-0000-7000-8000-000000000000";
    const answers = [
      await get(someone, CHATS, { e: untouched }),
      await post(someone, CHATS, {}, { e: untouched }),
      await get(someone, chatPath(id), { e: untouched }),
      await post(someone, chatPath(id, "messages"), { words: "hello" }, { e: untouched }),
      await post(someone, chatPath(id, "delete"), {}, { e: untouched }),
      await get(someone, chatPath(id, "socket"), { e: untouched, headers: { Upgrade: "websocket", Origin: APP } }),
    ];
    for (const said of answers) expect([said.status, said.body.error]).toEqual([403, { code: "refused", message: NOT_AVAILABLE }]);
    expect(await rows("agent_chats")).toEqual([]);
    expect(await rows("model_calls")).toEqual([]);
    expect(standIn.calls).toHaveLength(0);
    await startChat(await operator());
    // With no operator named, nobody may.
    delete env.HOUSE_GITHUB_ID;
    expect((await get(await operator(), CHATS)).status).toBe(403);
  });
});

describe("caps and guards hold through the turn", () => {
  const used = (accountId: string, neurons: number, pages = 0) => {
    const at = new Date().toISOString();
    const row = env.DB.prepare("INSERT INTO model_calls (day, account, page, created_at, neurons, outcome) VALUES (?, ?, ?, ?, ?, 'settled')");
    return env.DB.batch([row.bind(at.slice(0, 10), accountId, 0, at, neurons), ...Array.from({ length: pages }, () => row.bind(at.slice(0, 10), accountId, 1, at, 0))]);
  };
  it.each([
    ["the eleventh page of a day", (me: Person) => used(me.accountId, 0, 10), /today's 10 assistant pages/],
    ["the account's neurons", (me: Person) => used(me.accountId, 390), /used today's share of the free assistant/],
    ["everyone's neurons", () => used("someone-else", 7_990), /today's free assistant use is used up/],
  ])("refuses at %s before any call", async (_name, spend, words) => {
    const me = await operator();
    const id = await startChat(me);
    await spend(me);
    const standIn = model(chosen("list", LIST));
    expect(replyOf(await say(me, id, "A camping list")).text).toMatch(words);
    expect(standIn.calls).toHaveLength(0);
    expect(await rows("artifacts")).toEqual([]);
    expect((await rows("agent_chats"))[0].status).toBe("refused");
  });

  it("drops a link the person did not write and says so, in our words only", async () => {
    const me = await operator();
    const id = await startChat(me);
    model(chosen("list", { title: "Camping", items: [{ text: "Tent", link: "https://made-up.example/tent" }] }));
    const reply = replyOf(await say(me, id, "A camping list with a tent"));
    expect(reply.text).toContain("I left out a link that you did not write.");
    expect(reply.text).not.toContain("made-up.example");
    expect(await htmlOf(reply.artifactId!)).not.toContain("made-up.example");
  });

  it("refuses a past date with words and makes nothing", async () => {
    const me = await operator();
    const id = await startChat(me);
    model(chosen("rsvp", { title: "Party", date: "2020-01-02" }));
    expect(replyOf(await say(me, id, "A party on 2 January")).text).toContain("passed");
    expect(await rows("artifacts")).toEqual([]);
  });

  it("counts the repair call", async () => {
    const me = await operator();
    const id = await startChat(me);
    const standIn = model(answer("sorry", 5), chosen("list", LIST));
    expect(replyOf(await say(me, id, "A camping list")).artifactId).toBeDefined();
    expect(standIn.calls).toHaveLength(2);
    expect((await rows("model_calls")).map((r) => [r.page, r.neurons])).toEqual([[1, 5], [0, 19]]);
  });

  it("reads Workers AI's older answer shape too", async () => {
    const me = await operator();
    const id = await startChat(me);
    model({ response: JSON.stringify({ template: "list", data: LIST }) });
    expect(replyOf(await say(me, id, "A camping list")).artifactId).toBeDefined();
  });

  it("refuses words that are too long before anything is kept", async () => {
    const me = await operator();
    const id = await startChat(me);
    expect((await say(me, id, "a".repeat(2001))).status).toBe(400);
    expect((await say(me, id, "   ")).status).toBe(400);
    expect((await get(me, chatPath(id))).body.messages).toEqual([]);
  });

  it("makes at most 50 chats", async () => {
    const me = await operator();
    const at = new Date().toISOString();
    await env.DB.batch(Array.from({ length: 49 }, (_, i) => env.DB.prepare("INSERT INTO agent_chats (id, account, title, status, created_at, updated_at) VALUES (?, ?, 't', 'new', ?, ?)").bind(`c${i}`, me.accountId, at, at)));
    await startChat(me);
    expect((await post(me, CHATS)).status).toBe(429);
    expect(await rows("agent_chats")).toHaveLength(50);
  });
});

describe("one turn at a time, and deleting a chat", () => {
  it("refuses a second message and a delete while a turn runs, then removes the row and the messages and keeps the page", async () => {
    const me = await operator();
    const id = await startChat(me);
    let release!: () => void;
    let called!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    const running = new Promise<void>((resolve) => (called = resolve));
    env.AI = asAi({ calls: [], async run() { called(); await held; return chosen("list", LIST); } });
    const first = say(me, id, "A camping list");
    await running;
    expect((await say(me, id, "Another")).status).toBe(409);
    expect((await post(me, chatPath(id, "delete"))).status).toBe(409);
    release();
    const { artifactId } = replyOf(await first);
    const socket = await listen(me, id);
    await socket.until(1);

    expect(await post(me, chatPath(id, "delete"))).toEqual({ status: 200, body: { deleted: true } });
    expect(await socket.closed).toBe(1000);
    expect(await rows("agent_chats")).toEqual([]);
    expect((await get(me, chatPath(id))).status).toBe(404);
    const chats = env.AGENT_CHAT!;
    expect(await chats.get(chats.idFromName(`${me.accountId}:${id}`)).history()).toEqual([]);
    expect((await pageRow(artifactId!)).owner).toBe(me.accountId);
  });
});

describe("what is logged of the assistant", () => {
  it("is numbers and closed words: anything else prints nothing", async () => {
    const lines: string[] = [];
    const spy = vi.spyOn(console, "log").mockImplementation((line) => void lines.push(line as string));
    try {
      vi.resetModules();
      const { writeRecord } = await import("../../../packages/core/src/log-guard");
      writeRecord({ event: "assistant_turn", outcome: "made" });
      writeRecord({ event: "model_call", failed: false, textAt: "choices", finish: "stop", thought: false, bound: 900, ms: 12, neurons: 19.5, promptTokens: 300, completionTokens: "the words" });
      for (const bad of [
        { event: "assistant_turn", outcome: "the words" },
        { event: "assistant_turn", outcome: "made", words: "the words" },
        { event: "model_call", failed: false, textAt: "the words", finish: "stop", thought: false, bound: 1, ms: 1 },
        { event: "model_call", failed: false, textAt: "none", finish: "stop", thought: false, bound: 1, ms: 1, text: "the words" },
      ]) writeRecord(bad);
    } finally {
      spy.mockRestore();
    }
    expect(lines).toEqual([
      '{"event":"assistant_turn","outcome":"made"}',
      '{"event":"model_call","failed":false,"textAt":"choices","finish":"stop","thought":false,"bound":900,"ms":12,"neurons":19.5,"promptTokens":300,"completionTokens":null}',
    ]);
  });
});

describe("what the screen is told (T-0264)", () => {
  it("names the assistant on the session only where this session may use it, with a suggestion for every page template", async () => {
    const me = await operator();
    const told = (await get(me, "/_api/session")).body;
    expect(told.assistant.suggestions.map((s: { templateId: string }) => s.templateId)).toEqual(PAGE_TEMPLATES.map((t) => t.id));
    expect(told.assistant.suggestions.length).toBeGreaterThanOrEqual(8);
    for (const suggestion of told.assistant.suggestions) expect(suggestion.words.length, suggestion.templateId).toBeGreaterThan(10);
    expect((await get(await person(), "/_api/session")).body).not.toHaveProperty("assistant");
    // Held: the chats' own rule refuses it, so there is no tab either.
    await env.DB.prepare("UPDATE accounts SET email_joined_at = ? WHERE id = ?").bind(new Date().toISOString(), me.accountId).run();
    await env.DB.prepare("UPDATE identities SET created_at = ? WHERE account_id = ?").bind(new Date().toISOString(), me.accountId).run();
    expect((await get(me, "/_api/session")).body).not.toHaveProperty("assistant");
    await env.DB.prepare("UPDATE accounts SET email_joined_at = NULL WHERE id = ?").bind(me.accountId).run();
  });

  it("serves the app at the screen's addresses to a signed-in person, and sends anyone else home", async () => {
    const me = await person();
    for (const path of ["/assistant", "/assistant/new", "/assistant/0190b4a0-0000-7000-8000-000000000000"]) {
      expect((await get(me, path)).status, path).toBe(200);
      expect((await get(null, path)).status, path).toBe(303);
    }
    expect((await get(me, "/assistant/other")).status).toBe(404);
  });
});

/** Everything the object of a chat has stored. */
const stored = (p: Person, id: string) =>
  runInDurableObject(env.AGENT_CHAT!.get(env.AGENT_CHAT!.idFromName(`${p.accountId}:${id}`)), (_object, state) => {
    const tables = state.storage.sql.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_cf%' ESCAPE '\\' ORDER BY name").toArray() as { name: string }[];
    return JSON.stringify(tables.map(({ name }) => [name, state.storage.sql.exec(`SELECT * FROM "${name}"`).toArray()]));
  });

describe("a socket only listens (T-0264)", () => {
  it("takes nothing from a plain frame: nothing is stored or changed, and no model is called", async () => {
    const me = await operator();
    const { id } = await made(me);
    const socket = await listen(me, id);
    await socket.until(1);
    const standIn = model(changed({ ...LIST, title: "Changed" }));
    const before = await stored(me, id);
    const frames = [JSON.stringify({ words: "Call it Changed" }), JSON.stringify({ type: "message", message: { id: "1", role: "user", text: "Call it Changed", at: "" } }), "Call it Changed"];
    // Handed to the object's own handler, so that each is done with before the storage is read.
    await runInDurableObject(env.AGENT_CHAT!.get(env.AGENT_CHAT!.idFromName(`${me.accountId}:${id}`)), async (object, state) => {
      const sockets = state.getWebSockets();
      expect(sockets).toHaveLength(1);
      for (const frame of frames) await (object as unknown as { webSocketMessage(ws: WebSocket, message: string): Promise<void> }).webSocketMessage(sockets[0]!, frame);
    });
    expect(await stored(me, id)).toBe(before);
    expect(standIn.calls).toHaveLength(0);
    expect(socket.frames).toHaveLength(1);
  });
});

describe("made public between the last check and the write (T-0264)", () => {
  it("is left unchanged: the write itself asks for a private page", async () => {
    const me = await operator();
    const { id, artifactId } = await made(me);
    model(changed({ ...LIST, title: "Changed" }));
    // The page's new html is stored after the turn's last check and before the version is written: the page turns public right there.
    const bucket = env.ARTIFACTS;
    let flipped = 0;
    env.ARTIFACTS = new Proxy(bucket, {
      get(target, name) {
        if (name === "put") {
          return async (...args: Parameters<R2Bucket["put"]>) => {
            flipped++;
            expect((await post(me, "/_api/pages/visibility", { artifactId, visibility: "public" })).status).toBe(200);
            return target.put(...args);
          };
        }
        const value = Reflect.get(target, name);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    try {
      const reply = replyOf(await say(me, id, "Call it Changed"));
      expect(reply.text).not.toContain("I changed what the page says");
    } finally {
      env.ARTIFACTS = bucket;
    }
    expect(flipped).toBe(1);
    expect(await pageRow(artifactId)).toMatchObject({ visibility: null, version: 1 }); // null is public
  });
});

describe("a message sent while a chat is deleted (T-0264)", () => {
  const history = (p: Person, id: string) => env.AGENT_CHAT!.get(env.AGENT_CHAT!.idFromName(`${p.accountId}:${id}`)).history();
  /** The env with a hook run after the object's first clear, while the chat's row is still there. */
  const between = (hook: (stub: ReturnType<NonNullable<typeof env.AGENT_CHAT>["get"]>) => Promise<void>) => {
    const real = env.AGENT_CHAT!;
    return {
      ...env,
      AGENT_CHAT: {
        idFromName: (name: string) => real.idFromName(name),
        get: (at: DurableObjectId) => {
          const stub = real.get(at);
          return {
            history: () => stub.history(),
            turn: (input: { words: string }) => stub.turn(input),
            clear: async (rowGone?: boolean) => {
              const done = await stub.clear(rowGone);
              if (!rowGone) await hook(stub);
              return done;
            },
          };
        },
      },
    } as unknown as typeof env;
  };

  it("leaves no words behind when its turn ends before the row is removed", async () => {
    const me = await operator();
    const id = await startChat(me);
    model(chosen("list", LIST));
    let taken = 0;
    const e = between(async (stub) => {
      const turn = await stub.turn({ words: "A secret camping list" });
      expect(turn.busy).toBe(false);
      taken++;
    });
    expect((await post(me, chatPath(id, "delete"), {}, { e })).status).toBe(200);
    expect(taken).toBe(1);
    expect(await stored(me, id)).not.toContain("camping");
    // Nor the reply of a turn that ended later: the object holds no message at all.
    expect(await history(me, id)).toEqual([]);
  });

  it("leaves no words behind when its turn is still running as the row is removed", async () => {
    const me = await operator();
    const id = await startChat(me);
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let turn!: Promise<unknown>;
    const e = between(async (stub) => {
      let called!: () => void;
      const running = new Promise<void>((resolve) => (called = resolve));
      env.AI = asAi({ calls: [], async run() { called(); await held; return chosen("list", LIST); } });
      turn = Promise.resolve(stub.turn({ words: "A secret camping list" }));
      await running;
    });
    expect((await post(me, chatPath(id, "delete"), {}, { e })).status).toBe(200);
    release();
    await turn;
    expect(await stored(me, id)).not.toContain("camping");
    // Nor the reply of a turn that ended later: the object holds no message at all.
    expect(await history(me, id)).toEqual([]);
  });
});
