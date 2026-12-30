// scripts/smoke (the deploy.yml smoke step) against the real code of both Workers
// in local workerd, and against the same Workers with deliberately broken responses.
//
// A passing run, and one fault per check. The faults are rows of tables, further down (see "One wrong answer per check, several to
// a run"): rows that do not touch each other share one run of the script in its SMOKE_CARRY_ON mode, so that the script is not
// started from its first step for each of about 200 faults.
import { execFile } from "node:child_process";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SDK_VERSIONS } from "../../../packages/core/src/sdk.ts";
import { KEY, META, startWorkers, VERSION } from "../../view/test/workers.mjs";

const path = (p) => fileURLToPath(new URL(p, import.meta.url));
let workers;
// With the Images binding (simulated by Miniflare with sharp) and IMAGE_SHRINK turned on, for the photo step.
let workersShrink;

beforeAll(async () => {
  // The origins the deployed configs name: smoke requires links and the CSP to name them.
  workers = await startWorkers({ outbound: farAnswer, production: true });
  workersShrink = await startWorkers({ outbound: farAnswer, production: true, images: true, entries: { api: "workers/view/test/fixtures/shrink-api-entry.mjs" } });
});
afterAll(() => Promise.all([workers?.dispose(), workersShrink?.dispose()]));

/** The far host the smoke fetches from, as the Workers' only network sees it: a small JPEG, or what a test makes of it. */
const FAR_PICTURE = "https://www.gstatic.com/webp/gallery/1.jpg";
const farAnswer = (request) =>
  request.url === FAR_PICTURE
    ? new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xdb, ...Array.from({ length: 40 }, (_, i) => i)]), { headers: { "Content-Type": "image/jpeg" } })
    : new Response("no network", { status: 599 });

async function withWorker(outbound, run, options = {}) {
  const instance = await startWorkers({ outbound, production: true, ...options });
  try {
    return await run(instance.urls);
  } finally {
    await instance.dispose();
  }
}

function smoke(urls, env = {}) {
  return new Promise((resolve) => {
    execFile(
      "bash",
      [path("../../../scripts/smoke")],
      {
        env: {
          PATH: process.env.PATH,
          TMPDIR: process.env.TMPDIR,
          E2E_PUBLISH_KEY: KEY,
          SMOKE_LOCAL_URL: urls.api,
          SMOKE_LOCAL_VIEW_URL: urls.view,
          SMOKE_LOCAL_VERSION: VERSION,
          SMOKE_RETRY_SECONDS: "0",
          // The largest-image step runs at its real size in one test only (CI time).
          SMOKE_LOCAL_IMAGE_BYTES: "64",
          ...env,
        },
      },
      (error, stdout, stderr) => resolve({ code: error ? error.code : 0, output: stdout + stderr }),
    );
  });
}

/**
 * Passes requests on to one Worker, letting `mutate` alter each response.
 * A request `answer` gives a reply to never reaches the Worker.
 */
async function proxy(target, mutate, answer = () => undefined, added = {}) {
  const drop = ["host", "connection", "content-length", "transfer-encoding", "keep-alive", "expect"];
  const keep = (entries) => Object.fromEntries(entries.filter(([name]) => !drop.includes(name)));
  const server = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    request.body = Buffer.concat(chunks).toString();
    // Headers the far end adds, as Cloudflare names the client's address.
    Object.assign(request.headers, added);
    const own = answer(request, request.body);
    if (own?.drop) return request.socket.destroy();
    if (own) return response.writeHead(own.status, own.headers).end(own.body);
    // The app answers by its Host header, which fetch will not send: those requests go by node:http, byte for byte.
    if (request.headers.host === APP_HOST) {
      const url = new URL(target);
      const reply = await new Promise((resolve, reject) => {
        const outgoing = httpRequest({ hostname: url.hostname, port: url.port, path: request.url, method: request.method, headers: { ...keep(Object.entries(request.headers)), host: APP_HOST } }, (incoming) => {
          const parts = [];
          incoming.on("data", (part) => parts.push(part));
          incoming.on("end", () => resolve({ status: incoming.statusCode, headers: keep(Object.entries(incoming.headers)), body: Buffer.concat(parts).toString() }));
        });
        outgoing.on("error", reject);
        outgoing.end(chunks.length ? Buffer.concat(chunks) : undefined);
      });
      await mutate(reply, request);
      return response.writeHead(reply.status, reply.headers).end(reply.body);
    }
    const upstream = await fetch(target + request.url, {
      method: request.method,
      headers: keep(Object.entries(request.headers)),
      body: chunks.length ? Buffer.concat(chunks) : undefined,
      // A redirect is an answer smoke judges (the viewer's root), not one for the proxy to follow.
      redirect: "manual",
    });
    // An image is bytes, one per character, so that it passes through unchanged.
    const encoding = /^(image|font)\//.test(upstream.headers.get("content-type") ?? "") ? "latin1" : "utf8";
    const body = Buffer.from(await upstream.arrayBuffer()).toString(encoding);
    const reply = { status: upstream.status, headers: keep([...upstream.headers]), body };
    await mutate(reply, request);
    // `wire` replaces the whole response, byte for byte: Node refuses to write a malformed header.
    if (reply.wire) return request.socket.end(reply.wire, encoding);
    response.writeHead(reply.status, reply.headers).end(reply.body, encoding);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, server };
}

/** Runs smoke through proxies that alter API (`api`) and viewer (`view`) responses. */
async function smokeAgainst({ api = () => {}, view = () => {}, answer, shrink = false, target = shrink ? workersShrink : workers, added }, env = {}) {
  const proxies = { api: await proxy(target.urls.api, api, answer, added), view: await proxy(target.urls.view, view, undefined, added) };
  try {
    return await smoke({ api: proxies.api.url, view: proxies.view.url }, env);
  } finally {
    for (const { server } of Object.values(proxies)) server.close();
  }
}

const APP_HOST = "app.speck.page";
const APP_ORIGIN = `https://${APP_HOST}`;
const OTHER_VERSION = "99999999-8888-4777-8666-555555555555";

const NO_SECRETS = [/\/a\/[0-9a-z]{26}/, /\/i\/[0-9a-z]{26}/, new RegExp(KEY)];

/** A page's policy as the previous viewer sent it: without the planet's two addresses (T-0117). */
const PLAIN_POLICY = (r) => r.headers["content-security-policy"].replace(` ${ORIGIN}/favicon.ico ${ORIGIN}/favicon.svg;`, ";");

/**
 * A standing page (T-0159) as the viewer would answer for it: one slot, `smoke`, at seq 3, and the setting as `visitorsCanChange`.
 * No page of the test's own has the setting on (only a signed-in owner turns it on), so the viewer's answer for this link, an unknown
 * link's with the whole header set, is made over into the state's. Returns the proxy's change for the viewer's answers.
 */
const STANDING_LINK = "Standing_page-LINK0123456789";
function standingPage({ visitorsCanChange = true } = {}) {
  let seq = 3;
  let value = "ready";
  let by = "agent";
  return (r, q) => {
    if (q.url !== `/s/${STANDING_LINK}`) return;
    let sent = {};
    let status = 200;
    if (q.method === "GET") sent = { seq, visitorsCanChange, slots: { smoke: { value, seq, at: "2026-12-16T00:00:00.000Z", by } } };
    else {
      const change = JSON.parse(q.body ?? "{}");
      if (!visitorsCanChange) [status, sent] = [403, { error: { code: "refused" } }];
      else if (change.baseSeq !== seq) [status, sent] = [409, { error: { code: "conflict" } }];
      else (seq += 1), (value = change.value), (by = "guest"), (sent = { key: change.key, seq });
    }
    Object.assign(r, { status, body: JSON.stringify(sent) });
    r.headers["content-type"] = "application/json";
    r.headers["access-control-allow-origin"] = "*";
  };
}

const SECURITY = [
  "content-security-policy",
  "referrer-policy",
  "x-content-type-options",
  "x-robots-tag",
  "cache-control",
  "cross-origin-opener-policy",
  "permissions-policy",
];
const onApp = (request) => request.headers.host === APP_HOST;
const unknown = (request) => request.url === `/a/${"0".repeat(26)}`;
// The origin smoke requires, and the one the Workers had before Task D.
const ORIGIN = "https://speck.page";
const OLD_ORIGIN = "https://spectral-view.spectral-plane.workers.dev";

async function expectFailure(mutations, message, env) {
  const { code, output } = await smokeAgainst(mutations, env);
  expect(output).toContain(message);
  expect(output).not.toContain("smoke: PASS");
  expect(code).toBe(1);
  for (const secret of NO_SECRETS) expect(output).not.toMatch(secret);
}

// --- One wrong answer per check, several to a run ---
// Every row of the tables below is [title, what to break, the FAIL line it must give, options?]. Rows whose faults do not touch each
// other share one run of scripts/smoke in its SMOKE_CARRY_ON mode, which prints each FAIL line and goes on. The run must print exactly
// the FAIL lines of its rows: no other, and none twice. That is how a row proves its check can fail, and how a fault that makes a
// later check fail too is found: it shows as an extra line.
// To add a row: add it to the table of the step it belongs to, with the exact start of the FAIL line (a string, or a RegExp).
// Run `npx vitest run --project smoke -t "every check can fail"`. A row whose fault cannot be grouped (a message with extra lines of its own,
// such as a fault on every answer) takes `{ alone: true }`: it then runs by itself, without the mode, and the script must stop at
// its first FAIL line. `expected` may also be an array of the several lines one fault gives.
// What each shape of a table's second column means: the proxy that alters the API's, the viewer's answers, or both.
const asApi = (api) => ({ api });
const asView = (view) => ({ view });
const asMutations = (mutations) => mutations;
const asPhoto = (mutations) => ({ shrink: true, ...mutations });
const EXPECT_SHRINK = { SMOKE_EXPECT_IMAGE_SHRINK: "1" };
const FAULTS = [];
function faults(shape, rows, defaults = {}) {
  for (const [title, mutate, expected, options = {}] of rows) {
    FAULTS.push({ title, mutations: shape(mutate), expected: [expected].flat(), env: {}, ...defaults, ...options });
  }
}

/** The rows of a run in one: each proxy runs every row's change in turn; the first row with an answer of its own gives it. */
function together(rows) {
  const all = (name) => rows.map((row) => row.mutations[name]).filter(Boolean);
  const both = (name) => {
    const list = all(name);
    return list.length ? async (reply, request) => { for (const change of list) await change(reply, request); } : undefined;
  };
  const answers = all("answer");
  return {
    ...(both("api") && { api: both("api") }),
    ...(both("view") && { view: both("view") }),
    ...(answers.length && { answer: (request, body) => answers.map((answer) => answer(request, body)).find(Boolean) }),
    shrink: rows.some((row) => row.mutations.shrink),
  };
}

// Faults that change the same answer: the later change would hide the earlier, or the check of one would never run, so they never
// share a run. Each list is the titles of rows that clash.
const SAME_ANSWER = [
  ["a React shell that sends a visitor elsewhere", "a React shell that shows without a session", "a React shell that is no route"],
  ["a thread read that answers without a session", "a thread read that says more than one error"],
  ["an invite address that says what the link is", "an invite address that sets a session", "an invite address that answers one link differently"],
  ["a folder list that answers without a session", "a folder list that carries more than the fixed error"],
  ["a screenshot address that answers for a page with none", "a screenshot address that answers after a take-down"],
  // A picture's type is changed by the first, and counted by the second.
  ["a picture served as another type", "an image of another type", "a small JPEG that comes back with its GPS values, when nothing made the photo small"],
  // Without the photo's answer, no small photo is served.
  ["a 5xx to the photo's add, when the shrinking is expected", "a small JPEG that comes back with its GPS values, after a photo made small"],
  // The cookie is only judged when the address was.
  [
    "a sign-in for another client id", "a sign-in with another scope", "a sign-in without the email scope", "a sign-in with an extra scope",
    "a sign-in with another callback", "a sign-in that sets a session", "a sign-in whose state cookie is weaker",
  ],
  [
    "a Google sign-in for a client id that is not Google's shape", "a Google sign-in for another Google client id", "a Google sign-in with another scope",
    "a Google sign-in with another callback", "a Google sign-in that goes elsewhere", "a Google sign-in without a nonce", "a Google sign-in whose state cookie is weaker",
  ],
];
const clash = (a, b) => SAME_ANSWER.some((titles) => titles.includes(a.title) && titles.includes(b.title));

/** Rows that can share a run: the same Worker and settings, and no FAIL line two of them are named by. */
function groupFaults(rows) {
  const groups = [];
  const same = (a, b) => String(a) === String(b);
  for (const row of rows) {
    const key = JSON.stringify([Boolean(row.mutations.shrink), row.env]);
    const group = row.alone
      ? undefined
      : groups.find((g) => g.key === key && !g.alone && !g.rows.some((other) => clash(other, row) || other.expected.some((line) => row.expected.some((mine) => same(line, mine)))));
    if (group) group.rows.push(row);
    else groups.push({ key, alone: Boolean(row.alone), rows: [row] });
  }
  return groups;
}

const matches = (expected, line) => (expected instanceof RegExp ? expected.test(line) : line.includes(expected));

/** The FAIL lines and the expected ones pair off exactly, each line to one. Returns what is left over on either side. */
function pairOff(lines, expected) {
  const taken = new Array(lines.length).fill(-1);
  const place = (e, seen) => {
    for (let l = 0; l < lines.length; l++) {
      if (!matches(expected[e].line, lines[l]) || seen.has(l)) continue;
      seen.add(l);
      if (taken[l] < 0 || place(taken[l], seen)) return (taken[l] = e), true;
    }
    return false;
  };
  const unmet = expected.filter((_, e) => !place(e, new Set()));
  return { unmet, extra: lines.filter((_, l) => taken[l] < 0) };
}

async function runGroup(group) {
  const [first] = group.rows;
  const { code, output } = await smokeAgainst(together(group.rows), { ...first.env, ...(group.alone ? {} : { SMOKE_CARRY_ON: "1" }) });
  const lines = output.split("\n").filter((line) => line.startsWith("smoke: FAIL: "));
  const { unmet, extra } = pairOff(lines, group.rows.flatMap((row) => row.expected.map((line) => ({ title: row.title, line }))));
  // The titles tell which fault was not caught, and the lines which check made too many.
  const problems = [
    ...unmet.map((e) => `NOT CAUGHT (${e.title}): ${e.line}`),
    ...extra.map((line) => `UNEXPECTED: ${line}`),
    ...(group.alone && lines.length !== 1 ? [`the script did not stop at its first failure: ${lines.length} FAIL lines`] : []),
    ...(output.includes("smoke: PASS") ? ["it passed"] : []),
    ...(code === 1 ? [] : [`exit code ${code}, want 1`]),
    ...(group.alone || output.includes(`smoke: carry-on: ${lines.length} checks failed`) ? [] : ["no count of failed checks at the end"]),
    ...NO_SECRETS.filter((secret) => secret.test(output)).map((secret) => `the output holds ${secret.source.slice(0, 12)}...`),
  ];
  if (problems.length) throw new Error(`${problems.join("\n")}\n--- end of the output:\n${output.split("\n").slice(-6).join("\n")}`);
}

// One passing run, and one wrong answer per kind of check. The proof that smoke
// works is its run after each deploy; these keep it from passing when it must not.
describe("scripts/smoke", () => {
  // With the rate limits of both configs at 60% of their numbers (T-0238) and every request from one address, as a deploy's smoke
  // comes from one runner: it passes with room to spare, so a limit cannot roll a deploy back.
  it.concurrent("passes against both Workers within 60% of the rate limits, runs every step, and prints no link or key", async () => {
    const limited = await startWorkers({ outbound: farAnswer, production: true, limits: 0.6 });
    const { code, output } = await smokeAgainst({ target: limited, added: { "cf-connecting-ip": "192.0.2.1" } }).finally(() => limited.dispose());
    for (const line of [
      "smoke: ok: API version: the deployed one answered 3 times in a row as e2e, then once as a guest",
      "smoke: ok: viewer ready",
      "smoke: ok: space: publishing into an unknown space is refused as unknown, nothing published",
      "smoke: ok: default space: setting an unknown space is refused as unknown, and whoami names no default",
      "smoke: ok: view HTTP publish: 200, published bytes, header set",
      "smoke: ok: view as a browser: 200, published bytes, header set",
      "smoke: ok: view MCP publish: 200, published bytes, header set",
      "smoke: ok: view HEAD: 200, header set",
      "smoke: ok: view unknown link: 404, header set",
      "smoke: ok: preview: the address of a page's screenshot answers as an unknown link when there is none, header set",
      "smoke: ok: favicon: /favicon.svg and /favicon.ico: 200, the planet, header set without x-robots-tag, cacheable",
      "smoke: ok: take-down: the screenshot address: 404 as an unknown link, header set",
      "smoke: ok: robots.txt: preview bots may fetch /a/ and /i/, Google the home address and the icons, others nothing",
      "smoke: ok: viewer root: 302 to the app, no query carried, header set without x-robots-tag",
      "smoke: ok: sdk file: 200, vendored bytes, _headers set",
      "smoke: ok: look: 7 files: 200, the repository's bytes, _sdk headers, media types",
      "smoke: ok: look page: 200, published bytes, header set",
      "smoke: ok: look wrong version publish: refused, and the error gives the right address",
      "smoke: ok: look 0.2.0: 7 files: 200, the repository's bytes, _sdk headers, media types",
      "smoke: ok: look 0.2.0 page: 200, published bytes, header set",
      "smoke: ok: look 0.2.0 wrong version publish: refused, and the error gives the right address",
      "smoke: ok: HTTP whoami: label e2e",
      "smoke: ok: HTTP list: finds the page, only e2e's, no link",
      "smoke: ok: HTTP make account: refused to e2e as an unknown route, no key in the answer",
      "smoke: ok: HTTP suspend account: refused to e2e as an unknown route",
      "smoke: ok: HTTP list all pages: refused to e2e as an unknown route, no page in the answer",
      "smoke: ok: MCP list: finds the page",
      "smoke: ok: app react: /next/pages with no session: 303 home, header set, no cookie",
      "smoke: ok: app react: /_api answers a person with no session, a stranger's Origin and a key with fixed JSON refusals",
      "smoke: ok: app react: /next/access and /next/account with no session: 303 home, header set, no cookie",
      "smoke: ok: app react: the keys, agents and account routes refuse a person with no session and a stranger's Origin, in fixed JSON",
      "smoke: ok: app react: the folder routes refuse a person with no session, a stranger's Origin and a key, in fixed JSON",
      "smoke: ok: app react: the space routes refuse a person with no session, a stranger's Origin and a key, in fixed JSON",
      "smoke: ok: app react: the assistant's routes refuse a person with no session and a stranger's Origin",
      "smoke: ok: app react: the template routes refuse a person with no session, a stranger's Origin and a key, in fixed JSON",
      "smoke: ok: app invite: a link with no session: one sentence, the same bytes for every link, header set, only the address-keeping cookie",
      "smoke: ok: app invite: answering one refuses a person with no session and a stranger's Origin, in the app's words, no cookie",
      "smoke: ok: app invite: the access routes refuse a person with no session, a stranger's Origin and a key, in fixed JSON",
      "smoke: ok: app react: the app's script: 200, immutable, same-origin, nosniff, no CORS; an unbuilt name is an unknown route",
      "smoke: ok: app icon: /favicon.svg and /favicon.ico: 200, default-src 'none', same-origin, nosniff, no cookie, nothing that runs",
      "smoke: ok: app react: a page's picture with no session, or for an id nobody has: the unknown route's answer, byte for byte",
      "smoke: ok: app react: the frame address of a page with no session: the unknown route's answer, byte for byte; its thread read: 401 in fixed JSON",
      "smoke: ok: HTTP find by link",
      "smoke: ok: HTTP lookup from a web page is refused as keyless",
      "smoke: ok: MCP read: published bytes",
      "smoke: ok: revise: update",
      "smoke: ok: revise: history",
      "smoke: ok: revise: edit",
      "smoke: ok: revise: view the edited page: 200, published bytes, header set",
      "smoke: ok: take-down: view the link: 404 as an unknown link, header set",
      "smoke: ok: take-down: view after put-back: 200, published bytes, header set",
      "smoke: ok: image: view: 200, the bytes added, image/png, header set",
      `smoke: ok: image: a page that shows its picture: the policy names ${ORIGIN}/i/ and the picture answers`,
      "smoke: ok: state: read over MCP: the same answer as over HTTP",
      "smoke: ok: state: conflict",
      "smoke: ok: state: read after",
      "smoke: ok: state: unknown link: 404 as an unknown page, header set, over GET and POST",
      "smoke: ok: state: guest reads",
      "smoke: ok: state: guest reads after the refusals",
      "smoke: ok: state: guest reads the key's change",
      "smoke: ok: state: agent reads the change",
      "smoke: ok: state: taken down: 404 as an unknown link, over GET and POST",
      "smoke: ok: state: after put-back",
      "smoke: standing page: skipped (SMOKE_STANDING_LINK is not set)",
      "smoke: ok: wait: start",
      "smoke: ok: wait: check, nothing new",
      "smoke: ok: wait: without tasks",
      "smoke: ok: wait: check, changed",
      "smoke: ok: wait: changed already",
      "smoke: ok: app home: 200, header set, no cookie, a sign-in link, the icon",
      "smoke: ok: app pages without a session: redirected to the home page, header set, no cookie",
      "smoke: ok: app pages from another site: the hop to the same address, header set, no cookie; from our own page: redirected home",
      "smoke: ok: app access and keys without a session: redirected home, header set, no cookie",
      "smoke: ok: app account without a session: redirected home; adding a way refused, header set, no cookie",
      "smoke: ok: app picture without a session: the answer of an unknown route, header set, no cookie",
      "smoke: ok: app sign-in: GitHub with our client id, callback and the user:email scope, a state in a __Host- cookie, no session",
      "smoke: ok: app sign-in with Google: Google with our client id, our callback, the three scopes, a state in a __Host- cookie, no session",
      "smoke: ok: chat preview: tools: show_page names the interface, preview_page is for the interface only, every other tool for the model alone",
      "smoke: ok: chat preview: tools: read_page is for the interface only and marked read-only",
      "smoke: ok: chat preview: interface: text/html;profile=mcp-app, asking for the viewer's origin and nothing else, framing with allow-scripts only",
      "smoke: ok: comments: tools: list_comments, add_comment and set_comment_resolved are for the model and the interface",
      "smoke: ok: oauth: /mcp with no credential or a value that is no key: 401 with the metadata address",
      "smoke: ok: oauth: resource metadata names /mcp and our issuer first",
      "smoke: ok: oauth: server metadata: S256, client metadata documents, no registration endpoint",
      "smoke: ok: oauth: token endpoint: an OAuth error and nothing else",
      "smoke: ok: oauth: authorize with an unknown client: our error page, no redirect, no cookie",
      "smoke: ok: chat preview: show_page: the page's id, title, version and that it is live, and no html and no link",
      "smoke: ok: comments: list_comments: this page has none yet",
      "smoke: ok: profiles: author on every entry: an agent called e2e, for no one, nothing else",
      "smoke: ok: profiles: save_comment: listed once, for the interface alone",
      "smoke: image: made small: not checked (the photo was refused as before: Images did not answer, IMAGE_SHRINK being on in the product)",
      "smoke: ok: app MCP publish with the key",
      "smoke: PASS",
    ]) {
      expect(output.split("\n")).toContain(line);
    }
    expect(code).toBe(0);
    expect(output).not.toMatch(/OFF/);
    for (const secret of NO_SECRETS) expect(output).not.toMatch(secret);
  });

  it.concurrent("checks a visitor's change on a standing page with the setting on, and prints no link", async () => {
    const { code, output } = await smokeAgainst({ view: standingPage() }, { SMOKE_STANDING_LINK: STANDING_LINK });
    for (const line of [
      "smoke: ok: standing page: guest reads: the setting is on and the slot smoke is there",
      "smoke: ok: standing page: guest change: accepted",
      "smoke: ok: standing page: guest reads the change: the value, marked as a guest's",
      "smoke: PASS",
    ]) expect(output.split("\n")).toContain(line);
    expect(output).not.toContain("standing page: skipped");
    expect(output).not.toContain(STANDING_LINK);
    expect(code).toBe(0);
  });

  const authorized = (q) => Boolean(q.headers.authorization);
  faults(asApi, [
    ["a publish error", (r, q) => q.url === "/v1/artifacts" && authorized(q) && (r.status = 500), "HTTP publish: status 500", { alone: true }],
    ["publishing without a key", (r, q) => !authorized(q) && q.method === "POST" && q.url === "/v1/artifacts" && Object.assign(r, { status: 201 }), "without a key: status 201"],
    ["a whoami that names another label", (r, q) => q.url === "/v1/whoami" && (r.body = r.body.replace('"e2e"', '"agent:other"')), "HTTP whoami: label e2e: unexpected response body"],
    ["a list without the page", (r, q) => q.url.startsWith("/v1/artifacts?") && (r.body = '{"artifacts":[],"next":null}'), ["HTTP list: finds the page, only e2e's, no link: unexpected response body", "HTTP search: finds the page by its title, any letter case, and only pages that match: unexpected response body", "HTTP list all pages: refused to e2e as an unknown route, no page in the answer: unexpected response body"]],
    ["a search that does not find the page", (r, q) => q.url.includes("query=%5BE2E%5D") && (r.body = '{"artifacts":[],"next":null}'), "HTTP search: finds the page by its title, any letter case, and only pages that match: unexpected response body"],
    ["a search for nothing that finds a page", (r, q) => q.url.includes("query=no-such-title") && Object.assign(r, { body: '{"artifacts":[{"artifactId":"a"}],"next":null}' }), "HTTP search for nothing: an empty list: unexpected response body"],
    ["a list that carries a link", (r, q) => q.url.startsWith("/v1/artifacts?") && (r.body = r.body.replace('"live":true', '"live":true,"viewUrl":"https://speck.page/a/x"')), ["HTTP list: finds the page, only e2e's, no link: unexpected response body", "HTTP search: finds the page by its title, any letter case, and only pages that match: unexpected response body"]],
    ["an e2e key that suspends an account", (r, q) => q.url.endsWith("/suspend") && Object.assign(r, { status: 200, body: '{"accountId":"a","suspended":true}' }), ["HTTP suspend account: status 200", "HTTP suspend account: refused to e2e as an unknown route: unexpected response body"]],
    ["an e2e key that lists all pages", (r, q) => q.url === "/v1/artifacts?all=true" && Object.assign(r, { status: 200, body: '{"artifacts":[],"next":null}' }), ["HTTP list all pages: status 200", "HTTP list all pages: refused to e2e as an unknown route, no page in the answer: unexpected response body"]],
    ["an e2e key that makes an account", (r, q) => q.url === "/v1/accounts" && Object.assign(r, { status: 201, body: '{"accountId":"a","keyId":"b","key":"c"}' }), ["HTTP make account: status 201", "HTTP make account: refused to e2e as an unknown route, no key in the answer: unexpected response body"]],
    ["a cookie", (r) => (r.headers["set-cookie"] = "a=1"), "forbidden header", { alone: true }],
    ["a React shell that sends a visitor elsewhere", (r, q) => onApp(q) && q.url === "/next/pages" && (r.headers.location = "https://evil.example/"), "app react: shell without a session: header location is missing or differs"],
    ["a React shell that shows without a session", (r, q) => onApp(q) && q.url === "/next/pages" && Object.assign(r, { status: 200 }), "app react: shell without a session: status 200, want 303"],
    ["a React shell that is no route", (r, q) => onApp(q) && q.url === "/next/pages" && Object.assign(r, { status: 404 }), "app react: shell without a session: status 404, want 303"],
    ["a chat list that answers without a session", (r, q) => onApp(q) && q.url === "/_api/agent/chats" && q.method === "GET" && Object.assign(r, { status: 200, body: '{"chats":[]}' }), ["app react: the assistant's chats without a session: status 200, want 401", "app react: the assistant's chats without a session: one fixed error and nothing else: unexpected response body"]],
    ["a /_api session that answers without a session", (r, q) => onApp(q) && q.url === "/_api/session" && Object.assign(r, { status: 200 }), "app react: /_api/session without a session: status 200, want 401"],
    ["an Access screen that shows without a session", (r, q) => onApp(q) && q.url === "/next/access" && Object.assign(r, { status: 200 }), "app react: /next/access without a session: status 200, want 303"],
    ["an Account screen that sends a visitor elsewhere", (r, q) => onApp(q) && q.url === "/next/account" && (r.headers.location = "https://evil.example/"), "app react: /next/account without a session: header location is missing or differs"],
    ["a /_api/keys that answers without a session", (r, q) => onApp(q) && q.url === "/_api/keys" && Object.assign(r, { status: 200, body: '{"keys":[]}' }), ["app react: /_api/keys without a session: status 200, want 401", "app react: /_api/keys without a session: one fixed error and nothing else: unexpected response body"]],
    ["a /_api/account that lists without a session", (r, q) => onApp(q) && q.url === "/_api/account" && Object.assign(r, { status: 401, body: '{"error":{"code":"unauthorized"},"ways":[]}' }), "app react: /_api/account without a session: one fixed error and nothing else"],
    ["a /_api/keys/revoke from another site that is accepted", (r, q) => onApp(q) && q.url === "/_api/keys/revoke" && q.headers.origin?.includes("elsewhere") && Object.assign(r, { status: 200 }), "app react: /_api/keys/revoke from elsewhere: status 200, want 403"],
    ["a /_api/agents/revoke that revokes with no session", (r, q) => onApp(q) && q.url === "/_api/agents/revoke" && !q.headers.origin?.includes("elsewhere") && Object.assign(r, { status: 200 }), "app react: /_api/agents/revoke without a session: status 200, want 401"],
    ["a /_api answer with a looser policy", (r, q) => onApp(q) && q.url === "/_api/pages" && (r.headers["content-security-policy"] = "default-src *"), ["app react: /_api/pages without a session: header content-security-policy is missing or differs", "app react: a key is no session: header content-security-policy is missing or differs"]],
    ["a /_api answer that sets a cookie", (r, q) => onApp(q) && q.url === "/_api/pages" && (r.headers["set-cookie"] = "__Host-session=x; Path=/"), ["app react: /_api/pages without a session: sets a cookie", "app react: a key is no session: sets a cookie"]],
    ["a /_api answer with a CORS header", (r, q) => onApp(q) && q.url === "/_api/session" && (r.headers["access-control-allow-origin"] = "*"), ["app react: /_api/session without a session: response carries a forbidden header", "app react: /_api/session without a session: carries a CORS header"]],
    ["a /_api take-down from another site that is accepted", (r, q) => onApp(q) && q.url === "/_api/pages/take-down" && q.headers.origin?.includes("elsewhere") && Object.assign(r, { status: 200 }), "app react: take-down from elsewhere: status 200, want 403"],
    ["a /_api route that takes a key", (r, q) => onApp(q) && q.url === "/_api/pages" && q.headers.authorization && Object.assign(r, { status: 200 }), "app react: a key is no session: status 200, want 403"],
    ["a picture that answers without a session", (r, q) => onApp(q) && q.url.startsWith("/_api/pages/") && q.url.includes("/picture?") && !q.url.includes("0000-7000") && !q.headers.authorization && Object.assign(r, { status: 200, body: "JPEG" }), ["app react: picture without a session: status 200, want 404", "app react: picture without a session: not the unknown-route page", "app react: picture without a session: not the unknown route's bytes"]],
    ["a picture that is not the unknown route's answer", (r, q) => onApp(q) && q.url.startsWith("/_api/pages/") && q.url.includes("/picture?") && !q.url.includes("0000-7000") && !q.headers.authorization && (r.body = r.body + " "), "app react: picture without a session: not the unknown route's bytes"],
    ["a frame address that answers without a session", (r, q) => onApp(q) && q.url.startsWith("/_frame/pages/") && Object.assign(r, { status: 200, body: "<p>a page</p>" }), ["app react: the frame address without a session: status 200, want 404", "app react: the frame address without a session: not the unknown-route page", "app react: the frame address without a session: not the unknown route's bytes"]],
    ["a frame address that is not the unknown route's answer", (r, q) => onApp(q) && q.url.startsWith("/_frame/pages/") && (r.body = r.body + " "), "app react: the frame address without a session: not the unknown route's bytes"],
    ["a thread read that answers without a session", (r, q) => onApp(q) && q.url.endsWith("/comments") && q.url.startsWith("/_api/pages/") && Object.assign(r, { status: 200, body: '{"threads":[]}' }), ["app react: thread read without a session: status 200, want 401", "app react: thread read without a session: one fixed error and nothing else: unexpected response body", "app react: note write from elsewhere: status 200, want 403", "app react: note write without a session: status 200, want 401"]],
    ["a thread read that says more than one error", (r, q) => onApp(q) && q.url.endsWith("/comments") && q.url.startsWith("/_api/pages/") && (r.body = '{"error":{"code":"unauthorized"},"threads":[]}'), "app react: thread read without a session: one fixed error and nothing else"],
    ["a note write from another site that is accepted", (r, q) => onApp(q) && q.url === "/_api/pages/comments" && q.headers.origin?.includes("elsewhere") && Object.assign(r, { status: 200 }), "app react: note write from elsewhere: status 200, want 403"],
    ["a note write that is accepted with no session", (r, q) => onApp(q) && q.url === "/_api/pages/comments" && !q.headers.origin?.includes("elsewhere") && Object.assign(r, { status: 200 }), "app react: note write without a session: status 200, want 401"],
    ["an app script that can be cached forever by nobody", (r, q) => onApp(q) && q.url.startsWith("/_app/assets/index") && (r.headers["cache-control"] = "no-store"), "app react: the app's script: header cache-control is missing or differs"],
    ["an app script readable by other sites", (r, q) => onApp(q) && q.url.startsWith("/_app/assets/index") && (r.headers["cross-origin-resource-policy"] = "cross-origin"), "app react: the app's script: header cross-origin-resource-policy is missing or differs"],
    ["an app script with a CORS header", (r, q) => onApp(q) && q.url.startsWith("/_app/assets/index") && (r.headers["access-control-allow-origin"] = "*"), "app react: the app's script: carries a CORS header"],
    ["an app script that is not served", (r, q) => onApp(q) && q.url.startsWith("/_app/assets/index") && Object.assign(r, { status: 404 }), "app react: the app's script: status 404, want 200"],
    ["a cookie on one API answer (the app is the only place for one)", (r, q) => q.url === "/v1/whoami" && (r.headers["set-cookie"] = "a=1"), ["HTTP whoami: response carries a forbidden header", "default space: whoami after: response carries a forbidden header"]],
    ["a cookie on the app's home page", (r, q) => onApp(q) && q.url === "/" && (r.headers["set-cookie"] = "__Host-session=x; Path=/"), "app home: sets a cookie"],
    ["an app CSP that allows more", (r, q) => onApp(q) && q.url === "/" && (r.headers["content-security-policy"] = "default-src *"), "app home: header content-security-policy is missing or differs"],
    ["a cross-site arrival that is not hopped", (r, q) => onApp(q) && q.url.startsWith("/pages?q=smoke") && q.headers["sec-fetch-site"] === "cross-site" && Object.assign(r, { status: 303, headers: { ...r.headers, location: "/" } }), "app pages from another site: status 303, want 200"],
    ["a hop that sets a cookie", (r, q) => onApp(q) && q.url.startsWith("/pages?q=smoke") && q.headers["sec-fetch-site"] === "cross-site" && (r.headers["set-cookie"] = "__Host-session=x; Path=/"), "app pages from another site: sets a cookie"],
    ["a hop to another address", (r, q) => onApp(q) && q.url.startsWith("/pages?q=smoke") && q.headers["sec-fetch-site"] === "cross-site" && (r.body = r.body.replace('url=/pages?q=smoke', 'url=https://evil.example/')), "app pages from another site: not the hop to the same address"],
    ["a hop with no skeleton", (r, q) => onApp(q) && q.url.startsWith("/pages?q=smoke") && q.headers["sec-fetch-site"] === "cross-site" && (r.body = r.body.replace('<div class="sk sk-shell sk-pages"', "<div>")), "app pages from another site: no skeleton"],
    ["a follow-up that hops again", (r, q) => onApp(q) && q.url.startsWith("/pages?q=smoke") && q.headers["sec-fetch-site"] === "same-origin" && Object.assign(r, { status: 200, body: '<div class="sk sk-shell sk-pages">' }), "app pages from our own page: status 200, want 303"],
    ["an app page without no-store", (r, q) => onApp(q) && q.url === "/pages" && delete r.headers["cache-control"], "app pages without a session: header cache-control is missing or differs"],
    ["an app /pages that shows without a session", (r, q) => onApp(q) && q.url === "/pages" && Object.assign(r, { status: 200 }), "app pages without a session: status 200"],
    ["an app /pages that redirects elsewhere", (r, q) => onApp(q) && q.url === "/pages" && (r.headers.location = "https://evil.example/"), "app pages without a session: header location is missing or differs"],
    ["an app /keys that shows without a session", (r, q) => onApp(q) && q.url === "/keys" && q.method === "GET" && Object.assign(r, { status: 200 }), "app keys without a session: status 200"],
    ["a /_api/keys/make that makes with no session", (r, q) => onApp(q) && q.url === "/_api/keys/make" && !q.headers.origin?.includes("elsewhere") && Object.assign(r, { status: 200, body: '{"key":"k"}' }), "app react: /_api/keys/make without a session: status 200, want 401"],
    ["an app /access that shows without a session", (r, q) => onApp(q) && q.url === "/access" && Object.assign(r, { status: 200 }), "app access without a session: status 200"],
    ["an app /keys that does not lead home", (r, q) => onApp(q) && q.url === "/keys" && q.method === "GET" && (r.headers.location = "/access"), "app keys without a session: header location is missing or differs"],
    ["an app home page without the icon", (r, q) => onApp(q) && q.url === "/" && (r.body = r.body.replace('<link rel="icon" href="/favicon.svg" type="image/svg+xml">', "")), "app home: no icon link"],
    ["an icon that is not served", (r, q) => onApp(q) && q.url === "/favicon.svg" && Object.assign(r, { status: 404 }), "app icon: /favicon.svg: status 404, want 200"],
    ["an icon with a looser policy", (r, q) => onApp(q) && q.url === "/favicon.svg" && (r.headers["content-security-policy"] = "default-src *"), "app icon: /favicon.svg: header content-security-policy is missing or differs"],
    ["an icon readable by other sites", (r, q) => onApp(q) && q.url === "/favicon.ico" && (r.headers["cross-origin-resource-policy"] = "cross-origin"), "app icon: /favicon.ico: header cross-origin-resource-policy is missing or differs"],
    ["an icon that sets a cookie", (r, q) => onApp(q) && q.url === "/favicon.ico" && (r.headers["set-cookie"] = "__Host-session=x; Path=/"), "app icon: /favicon.ico: sets a cookie"],
    ["an icon with a CORS header", (r, q) => onApp(q) && q.url === "/favicon.ico" && (r.headers["access-control-allow-origin"] = "*"), "app icon: /favicon.ico: carries a CORS header"],
    ["an SVG icon that runs a script", (r, q) => onApp(q) && q.url === "/favicon.svg" && q.method === "GET" && (r.body = r.body.replace("</svg>", "<script>1</script></svg>")), "app icon: the SVG carries a script, an event or a link outside itself"],
    ["an .ico that is not an icon", (r, q) => onApp(q) && q.url === "/favicon.ico" && (r.body = "<html>"), "app icon: /favicon.ico is not an icon file"],
    ["a folder list that answers without a session", (r, q) => onApp(q) && q.url === "/_api/folders" && !q.headers.authorization && Object.assign(r, { status: 200, body: '{"folders":[]}' }), ["app react: /_api/folders without a session: status 200, want 401", "app react: /_api/folders without a session: one fixed error and nothing else: unexpected response body"]],
    ["a folder list that carries more than the fixed error", (r, q) => onApp(q) && q.url === "/_api/folders" && !q.headers.authorization && Object.assign(r, { body: '{"error":{"code":"unauthorized"},"folders":[]}' }), "app react: /_api/folders without a session: one fixed error and nothing else"],
    ["a folder make from another site that is accepted", (r, q) => onApp(q) && q.url === "/_api/folders/make" && q.headers.origin?.includes("elsewhere") && Object.assign(r, { status: 200 }), "app react: /_api/folders/make from elsewhere: status 200, want 403"],
    ["a folder move that moves with no session", (r, q) => onApp(q) && q.url === "/_api/folders/move" && !q.headers.origin?.includes("elsewhere") && Object.assign(r, { status: 200 }), "app react: /_api/folders/move without a session: status 200, want 401"],
    ["a folder delete that sets a cookie", (r, q) => onApp(q) && q.url === "/_api/folders/delete" && (r.headers["set-cookie"] = "__Host-session=x; Path=/"), ["app react: /_api/folders/delete without a session: sets a cookie", "app react: /_api/folders/delete from elsewhere: sets a cookie"]],
    ["a pin that pins with no session", (r, q) => onApp(q) && q.url === "/_api/pages/pin" && !q.headers.origin?.includes("elsewhere") && !q.headers.authorization && Object.assign(r, { status: 200 }), "app react: /_api/pages/pin without a session: status 200, want 401"],
    ["a pin from another site that is accepted", (r, q) => onApp(q) && q.url === "/_api/pages/pin" && q.headers.origin?.includes("elsewhere") && Object.assign(r, { status: 200 }), "app react: /_api/pages/pin from elsewhere: status 200, want 403"],
    ["a pin that takes a key", (r, q) => onApp(q) && q.url === "/_api/pages/pin" && q.headers.authorization && Object.assign(r, { status: 200 }), "app react: a key is no pin session: status 200, want 403"],
    // Invites (T-0168): what a signed-out visitor is told, and who may make, answer and read.
    ["an invite address that says what the link is", (r, q) => onApp(q) && q.method === "GET" && q.url.startsWith("/invite/") && (r.body = r.body.replace("Sign in to see what it is.", "This invite link can't be used.")), ["app invite: a link with no session: not the one signed-out sentence", "app invite: another link with no session: not the one signed-out sentence"]],
    ["an invite address that sets a session", (r, q) => onApp(q) && q.method === "GET" && q.url.startsWith("/invite/") && (r.headers["set-cookie"] = "__Host-session=x; Path=/"), ["app invite: a link with no session: sets a cookie other than the one that keeps the address", "app invite: another link with no session: sets a cookie other than the one that keeps the address"]],
    ["an invite address that answers one link differently", (() => { let n = 0; return (r, q) => onApp(q) && q.method === "GET" && q.url.startsWith("/invite/") && n++ === 1 && (r.body += " "); })(), "app invite: another link with no session: answers differently from the first"],
    ["an invite answered with no session", (r, q) => onApp(q) && q.method === "POST" && /^\/invite\/[0-9a-f]{64}$/.test(q.url) && !q.headers.origin?.includes("elsewhere") && Object.assign(r, { status: 200 }), "app invite: answering one without a session: status 200, want 403"],
    ["an invite answered from another site", (r, q) => onApp(q) && q.method === "POST" && /^\/invite\/[0-9a-f]{64}$/.test(q.url) && q.headers.origin?.includes("elsewhere") && Object.assign(r, { status: 200 }), "app invite: answering one from elsewhere: status 200, want 403"],
    ["an access list that answers without a session", (r, q) => onApp(q) && q.url.startsWith("/_api/pages/") && q.url.endsWith("/access") && !q.headers.authorization && Object.assign(r, { status: 200, body: '{"people":[],"invites":[]}' }), ["app invite: the access list without a session: status 200, want 401", "app invite: the access list without a session: one fixed error and nothing else: unexpected response body"]],
    ["an access list that takes a key", (r, q) => onApp(q) && q.url.startsWith("/_api/pages/") && q.url.endsWith("/access") && q.headers.authorization && Object.assign(r, { status: 200 }), "app invite: a key is no access session: status 200, want 403"],
    ["an access change that is made with no session", (r, q) => onApp(q) && /^\/_api\/pages\/access\/(invite|revoke-invite|remove)$/.test(q.url) && !q.headers.origin?.includes("elsewhere") && !q.headers.authorization && Object.assign(r, { status: 200 }), ["app invite: /_api/pages/access/invite without a session: status 200, want 401", "app invite: /_api/pages/access/revoke-invite without a session: status 200, want 401", "app invite: /_api/pages/access/remove without a session: status 200, want 401"]],
    ["an access change from another site that is accepted", (r, q) => onApp(q) && /^\/_api\/pages\/access\/(invite|revoke-invite|remove)$/.test(q.url) && q.headers.origin?.includes("elsewhere") && Object.assign(r, { status: 200 }), ["app invite: /_api/pages/access/invite from elsewhere: status 200, want 403", "app invite: /_api/pages/access/revoke-invite from elsewhere: status 200, want 403", "app invite: /_api/pages/access/remove from elsewhere: status 200, want 403"]],
    ["an invite-making refusal that sets a cookie", (r, q) => onApp(q) && q.method === "POST" && q.url === "/_api/pages/access/invite" && (r.headers["set-cookie"] = "__Host-session=x; Path=/"), ["app invite: /_api/pages/access/invite without a session: sets a cookie", "app invite: /_api/pages/access/invite from elsewhere: sets a cookie", "app invite: /_api/pages/access/invite with a key: sets a cookie"]],
    ["an access change that takes a key", (r, q) => onApp(q) && /^\/_api\/pages\/access\/(invite|revoke-invite|remove)$/.test(q.url) && q.headers.authorization && Object.assign(r, { status: 200 }), ["app invite: /_api/pages/access/invite with a key: status 200, want 403", "app invite: /_api/pages/access/revoke-invite with a key: status 200, want 403", "app invite: /_api/pages/access/remove with a key: status 200, want 403"]],
    ["a template copy that is accepted with only a key", (r, q) => onApp(q) && q.url === "/_api/templates/copy" && q.headers.authorization && Object.assign(r, { status: 200, body: '{"artifactId":"x"}' }), "app react: a key is no template session: status 200, want 403"],
    ["a folder list that takes a key", (r, q) => onApp(q) && q.url === "/_api/folders" && q.headers.authorization && Object.assign(r, { status: 200 }), "app react: a key is no folder session: status 200, want 403"],
    ["a picture route that sets one without a session", (r, q) => onApp(q) && q.url === "/_api/account/picture" && Object.assign(r, { status: 200, body: '{"ok":true}' }), ["app react: /_api/account/picture without a session: status 200, want 401", "app react: /_api/account/picture from elsewhere: status 200, want 403"]],
    ["an app /account that shows without a session", (r, q) => onApp(q) && q.url === "/account" && Object.assign(r, { status: 200 }), "app account without a session: status 200"],
    ["an app add-a-way that starts without a session", (r, q) => onApp(q) && q.url === "/account/add/github" && Object.assign(r, { status: 200, body: "<h1>One moment</h1>" }), ["app add a way without a session: status 200", "app add a way without a session: not refused"]],
    ["an app add-a-way refusal that sets a cookie", (r, q) => onApp(q) && q.url === "/account/add/github" && (r.headers["set-cookie"] = "__Host-link-bind=x; Path=/"), "app add a way without a session: sets a cookie"],
    ["an app picture that shows without a session", (r, q) => onApp(q) && q.url.startsWith("/account/picture/") && Object.assign(r, { status: 200, headers: { ...r.headers, "content-type": "image/png" }, body: "x" }), ["app picture without a session: status 200", "app picture without a session: not the answer of an unknown route"]],
    ["an app picture refusal that sets a cookie", (r, q) => onApp(q) && q.url.startsWith("/account/picture/") && (r.headers["set-cookie"] = "__Host-session=x; Path=/"), "app picture without a session: sets a cookie"],
    ["an app picture that is no unknown route", (r, q) => onApp(q) && q.url.startsWith("/account/picture/") && (r.body = "<h1>Not yours</h1>"), "app picture without a session: not the answer of an unknown route"],
    ["a /_api/keys/make refusal that sets a cookie", (r, q) => onApp(q) && q.url === "/_api/keys/make" && (r.headers["set-cookie"] = "__Host-session=x; Path=/"), ["app react: /_api/keys/make without a session: sets a cookie", "app react: /_api/keys/make from elsewhere: sets a cookie"]],
    ["a sign-in for another client id", (r, q) => onApp(q) && q.url === "/auth/github" && (r.headers.location = r.headers.location.replace("Ov23livGiGF5NZepztQF", "Ov23other")), "app sign-in: the address GitHub is sent to is not ours"],
    ["a sign-in with another scope", (r, q) => onApp(q) && q.url === "/auth/github" && (r.headers.location = r.headers.location.replace("scope=user%3Aemail", "scope=repo")), "app sign-in: the address GitHub is sent to is not ours"],
    ["a sign-in without the email scope", (r, q) => onApp(q) && q.url === "/auth/github" && (r.headers.location = r.headers.location.replace("&scope=user%3Aemail", "")), "app sign-in: the address GitHub is sent to is not ours"],
    ["a sign-in with an extra scope", (r, q) => onApp(q) && q.url === "/auth/github" && (r.headers.location = r.headers.location.replace("scope=user%3Aemail", "scope=user%3Aemail%20repo")), "app sign-in: the address GitHub is sent to is not ours"],
    ["a sign-in with another callback", (r, q) => onApp(q) && q.url === "/auth/github" && (r.headers.location = r.headers.location.replace("app.speck.page", "evil.example")), "app sign-in: the address GitHub is sent to is not ours"],
    ["a Google sign-in for a client id that is not Google's shape", (r, q) => onApp(q) && q.url === "/auth/google" && (r.headers.location = r.headers.location.replace(/client_id=[^&]+/, "client_id=evil")), "app sign-in with Google: the address Google is sent to is not ours"],
    ["a Google sign-in for another Google client id", (r, q) => onApp(q) && q.url === "/auth/google" && (r.headers.location = r.headers.location.replace(/client_id=[^&]+/, "client_id=123456-abc.apps.googleusercontent.com")), "app sign-in with Google: the address Google is sent to is not ours"],
    ["a Google sign-in with another scope", (r, q) => onApp(q) && q.url === "/auth/google" && (r.headers.location = r.headers.location.replace("openid+email+profile", "openid+email+profile+https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fdrive")), "app sign-in with Google: the address Google is sent to is not ours"],
    ["a Google sign-in with another callback", (r, q) => onApp(q) && q.url === "/auth/google" && (r.headers.location = r.headers.location.replace("app.speck.page", "evil.example")), "app sign-in with Google: the address Google is sent to is not ours"],
    ["a Google sign-in that goes elsewhere", (r, q) => onApp(q) && q.url === "/auth/google" && (r.headers.location = r.headers.location.replace("accounts.google.com", "evil.example")), "app sign-in with Google: the address Google is sent to is not ours"],
    ["a Google sign-in without a nonce", (r, q) => onApp(q) && q.url === "/auth/google" && (r.headers.location = r.headers.location.replace(/&nonce=[0-9a-f]+/, "")), "app sign-in with Google: the address Google is sent to is not ours"],
    ["a Google sign-in whose state cookie is weaker", (r, q) => onApp(q) && q.url === "/auth/google" && (r.headers["set-cookie"] = String(r.headers["set-cookie"]).replace("; HttpOnly", "")), "app sign-in with Google: the one cookie is not the __Host- state cookie"],
    ["a sign-in that sets a session", (r, q) => onApp(q) && q.url === "/auth/github" && (r.headers["set-cookie"] = "__Host-session=" + "a".repeat(64) + "; Path=/"), "app sign-in: the one cookie is not the __Host- state cookie"],
    ["a sign-in whose state cookie is weaker", (r, q) => onApp(q) && q.url === "/auth/github" && (r.headers["set-cookie"] = String(r.headers["set-cookie"]).replace("; HttpOnly", "")), "app sign-in: the one cookie is not the __Host- state cookie"],
    ["a keyed lookup from a web page answered", (r, q) => q.headers.origin && (Object.assign(r, { status: 200 })), "HTTP lookup from a web page: status 200", { alone: true }],
    ["links on the old workers.dev viewer", (r) => (r.body = r.body.replaceAll(ORIGIN, OLD_ORIGIN)), "HTTP publish: unexpected response body", { alone: true }],
    ["a failing MCP tool", (r, q) => q.url === "/mcp" && authorized(q) && (r.body = r.body.replace('"isError":false', '"isError":true')), "MCP publish_artifact", { alone: true }],
    ["other bytes read back", (r, q) => q.url.endsWith("/versions/1") && (r.body = r.body.replaceAll("smoke http é", "smoke http e")), "HTTP read: html differs"],
    ["a wrong look version that publish accepts", (r, q) => q.method === "POST" && q.url === "/v1/artifacts" && r.status === 400 && r.body.includes("@speck/look") && Object.assign(r, { status: 201, body: "{}" }), ["look wrong version publish: status 201, want 400", "look wrong version publish: refused, and the error gives the right address: unexpected response body", "look 0.2.0 wrong version publish: status 201, want 400", "look 0.2.0 wrong version publish: refused, and the error gives the right address: unexpected response body"]],
    ["a wrong look 0.2.0 version that publish accepts", ((seen) => (r, q) => q.method === "POST" && q.url === "/v1/artifacts" && r.status === 400 && r.body.includes("@speck/look") && ++seen === 2 && Object.assign(r, { status: 201, body: "{}" }))(0), ["look 0.2.0 wrong version publish: status 201, want 400", "look 0.2.0 wrong version publish: refused, and the error gives the right address: unexpected response body"]],
    ["a failing update", (r, q) => q.method === "POST" && q.url.endsWith("/versions") && (r.status = 500), ["revise: update: status 500", "revise: conflict: status 500, want 409", "revise: repeat: status 500, want 201", "revise: edit: status 500, want 201", "image: show it in the page: status 500, want 201"]],
    ["no take-down route", (r, q) => q.url.endsWith("/take-down") && (r.status = 404), "take-down: status 404", { alone: true }],
    ["a restricted page given a public link", (r, q) => q.method === "POST" && q.url === "/v1/artifacts" && r.status === 201 && r.body.includes('"visibility":"restricted"') && (r.body = r.body.replace(/"viewUrl":"[^"]*"/, `"viewUrl":"${ORIGIN}/a/${"a".repeat(26)}"`)), "restricted: publish: an app address, no speck.page link: unexpected response body"],
    ["a key that may ask for a public page", (r, q) => q.method === "POST" && q.url === "/v1/artifacts" && r.status === 400 && r.body.includes("cannot make a page public") && Object.assign(r, { status: 201, body: "{}" }), ["restricted: a key cannot ask for public: status 201, want 400", "restricted: a key cannot ask for public: refused in the one set of words: unexpected response body"]],
    ["a restricted page whose address leaves no return cookie", (r, q) => onApp(q) && q.url.startsWith("/pages/") && r.status === 303 && delete r.headers["set-cookie"], ["app restricted page without a session: not exactly the one sign-in return cookie", "app restricted page without a session: not exactly the one sign-in return cookie"]],
    ["a failing image add", (r, q) => q.url.endsWith("/images") && (r.status = 500), "image: add: status 500", { alone: true }],
    ["a failing state change", (r, q) => q.method === "POST" && q.url.endsWith("/state") && (r.status = 500), "state: create: status 500", { alone: true }],
    ["a state change that is not refused from an old number", (r, q) => q.url.endsWith("/state") && r.status === 409 && Object.assign(r, { status: 200 }), "state: conflict: status 200"],
    ["a change with the key that is refused", (r, q) => q.method === "POST" && q.url.endsWith("/state") && r.status === 200 && r.body.includes('"seq":5') && Object.assign(r, { status: 403 }), "state: change with the key: status 403, want 200"],
    ["a change with the key that is recorded as a guest's", (r, q) => q.url.endsWith("/state/read") && r.body.includes('"seq":5') && (r.body = r.body.replaceAll('"by":"e2e"', '"by":"guest"')), "state: agent reads the change: unexpected response body"],
    ["a state read that forgets a change", (r, q) => q.url.endsWith("/state/read") && r.body.includes('"changes":[{') && (r.body = r.body.replace('"seq":3', '"seq":2')), "state: read after: unexpected response body"],
  ]);

  // OAuth for connectors (T-0070): what the app must answer, one wrong answer at a time.
  const atApp = (q, url, method = "GET") => onApp(q) && q.url === url && q.method === method;
  const challengeHeader = `Bearer resource_metadata="${APP_ORIGIN}/.well-known/oauth-protected-resource/mcp"`;
  faults(asApi, [
    ["no challenge", (r, q) => atApp(q, "/mcp", "POST") && !authorized(q) && delete r.headers["www-authenticate"], "app oauth: /mcp with none: header www-authenticate is missing or differs"],
    ["another metadata address in the challenge", (r, q) => atApp(q, "/mcp", "POST") && !authorized(q) && (r.headers["www-authenticate"] = challengeHeader.replace("app.speck.page", "evil.example")), "app oauth: /mcp with none: header www-authenticate is missing or differs"],
    ["a value with colons that is let in", (r, q) => atApp(q, "/mcp", "POST") && q.headers.authorization === "Bearer x:y:z" && Object.assign(r, { status: 200 }), "app oauth: /mcp with x:y:z: status 200, want 401"],
    ["a resource that is not /mcp", (r, q) => atApp(q, "/.well-known/oauth-protected-resource/mcp") && (r.body = r.body.replace("/mcp", "/other")), "oauth: resource metadata names /mcp and our issuer first: unexpected response body"],
    ["another issuer first", (r, q) => atApp(q, "/.well-known/oauth-protected-resource/mcp") && (r.body = r.body.replace(`"${APP_ORIGIN}"`, '"https://evil.example"')), "oauth: resource metadata names /mcp and our issuer first: unexpected response body"],
    ["a registration endpoint", (r, q) => atApp(q, "/.well-known/oauth-authorization-server") && (r.body = r.body.replace("{", `{"registration_endpoint":"${APP_ORIGIN}/register",`)), "oauth: server metadata: S256, client metadata documents, no registration endpoint: unexpected response body"],
    ["no S256", (r, q) => atApp(q, "/.well-known/oauth-authorization-server") && (r.body = r.body.replace('"S256"', '"plain"')), "oauth: server metadata: S256, client metadata documents, no registration endpoint: unexpected response body"],
    ["no client metadata documents", (r, q) => atApp(q, "/.well-known/oauth-authorization-server") && (r.body = r.body.replace('"client_id_metadata_document_supported":true', '"client_id_metadata_document_supported":false')), "oauth: server metadata: S256, client metadata documents, no registration endpoint: unexpected response body"],
    ["a token endpoint that says more than an error", (r, q) => atApp(q, "/oauth/token", "POST") && (r.body = r.body.replace("{", '{"detail":"x",')), "oauth: token endpoint: an OAuth error and nothing else: unexpected response body"],
    ["a token endpoint that issues", (r, q) => atApp(q, "/oauth/token", "POST") && Object.assign(r, { status: 200 }), "app oauth: token endpoint: status 200, want an OAuth error"],
    ["a cookie on the metadata", (r, q) => atApp(q, "/.well-known/oauth-authorization-server") && (r.headers["set-cookie"] = "a=1"), "app oauth: server metadata: response carries a forbidden header"],
    ["an authorize that redirects to the client", (r, q) => onApp(q) && q.url.startsWith("/authorize?") && Object.assign(r, { status: 302, headers: { ...r.headers, location: "https://smoke.invalid/cb?error=access_denied" } }), ["app oauth: authorize with an unknown client: status 302, want 400", "app oauth: authorize with an unknown client: has a Location header"]],
    ["an authorize that sets a cookie", (r, q) => onApp(q) && q.url.startsWith("/authorize?") && (r.headers["set-cookie"] = "__Host-authorize=a; Path=/"), "app oauth: authorize with an unknown client: response carries a forbidden header"],
    ["a key that is refused at /mcp on the app", (r, q) => atApp(q, "/mcp", "POST") && authorized(q) && !q.headers.authorization.includes(":") && Object.assign(r, { status: 401 }), "app MCP publish with the key: status 401, want 200"],
    ["a metadata page that fails", (r, q) => atApp(q, "/.well-known/oauth-authorization-server") && Object.assign(r, { status: 500 }), "app oauth: server metadata: status 500, want 200"],
  ]);

  const STANDING = { SMOKE_STANDING_LINK: STANDING_LINK };
  faults(asView, [
    ["a standing page whose setting is off", standingPage({ visitorsCanChange: false }), ["standing page: guest reads: the setting is on and the slot smoke is there: unexpected response body", "standing page: guest change: status 403, want 200", "standing page: guest change: accepted: unexpected response body", "standing page: guest reads the change: the value, marked as a guest's: unexpected response body"]],
  ], { env: STANDING });

  faults(asView, [
    ["no CSP", (r) => delete r.headers["content-security-policy"], "header content-security-policy is missing or differs", { alone: true }],
    ["a weaker CSP", (r) => (r.headers["content-security-policy"] = r.headers["content-security-policy"].replace("connect-src https://speck.page/s/", "connect-src *")), "header content-security-policy", { alone: true }],
    ["a cookie", (r) => (r.headers["set-cookie"] = "a=1"), "viewer ready: response carries a forbidden header", { alone: true }],
    ["changed bytes", (r, q) => q.method === "GET" && (r.body += " "), "body differs", { alone: true }],
    ["an unknown link answering 200", (r, q) => unknown(q) && (r.status = 200), "view unknown link: status 200"],
    ["a screenshot address that answers for a page with none", (r, q) => q.url.endsWith("/preview.jpg") && !q.url.includes("0".repeat(26)) && (r.status = 200), ["preview: a page with no screenshot: status 200", "take-down: view the link's screenshot address: status 200, want 404"]],
    ["a screenshot address of an unknown link that is not the unknown answer", (r, q) => q.url === `/a/${"0".repeat(26)}/preview.jpg` && (r.body = "Not found, sorry\n"), "preview: an unknown link: the answer differs from an unknown link's"],
    ["a screenshot address that answers after a take-down", ((seen) => (r, q) => q.url.endsWith("/preview.jpg") && !q.url.includes("0".repeat(26)) && ++seen === 2 && Object.assign(r, { status: 200, headers: { ...r.headers, "content-type": "image/jpeg" }, body: "x" }))(0), ["take-down: view the link's screenshot address: status 200", "take-down: view the link's screenshot address: header content-type is missing or differs", "take-down: view the link's screenshot address: the answer differs from an unknown link's"]],
    ["no favicon", (r, q) => q.url === "/favicon.svg" && (r.status = 404), "favicon: svg: status 404"],
    ["a favicon that may not be kept", (r, q) => q.url === "/favicon.svg" && (r.headers["cache-control"] = "no-store, no-transform"), "favicon: svg: header cache-control is missing or differs"],
    ["a favicon with a cookie", (r, q) => q.url === "/favicon.ico" && (r.headers["set-cookie"] = "a=1"), "favicon: ico: response carries a forbidden header"],
    ["a favicon.ico that is not an icon", (r, q) => q.url === "/favicon.ico" && (r.body = "<svg "), "favicon: ico: the body is not an icon of two images"],
    ["a favicon that is not the planet's file type", (r, q) => q.url === "/favicon.svg" && (r.body = "<html>"), "favicon: svg: the body is not an SVG"],
    ["an icon that says noindex", (r, q) => q.url === "/favicon.ico" && (r.headers["x-robots-tag"] = "noindex, nofollow"), "favicon: ico: header x-robots-tag is sent"],
    ["a home address HEAD that says noindex", (r, q) => q.url === "/" && q.method === "HEAD" && (r.headers["x-robots-tag"] = "noindex, nofollow"), "viewer root HEAD: header x-robots-tag is sent"],
    ["everyone allowed in robots.txt", (r, q) => q.url === "/robots.txt" && (r.body = r.body.replace("User-agent: *\nDisallow: /", "User-agent: *\nDisallow:")), "robots.txt: body differs from the expected rules", { alone: true }],
    ["a root that redirects elsewhere", (r, q) => q.url === "/" && (r.headers.location = "https://evil.example/"), "viewer root: header location is missing or differs", { alone: true }],
    ["a root that carries the query", (r, q) => q.url === "/?x=1" && (r.headers.location = "https://app.speck.page/?x=1"), "viewer root with a query: header location is missing or differs"],
    ["a root that does not redirect", (r, q) => q.url === "/" && Object.assign(r, { status: 200 }), "viewer root: status 200, want 302", { alone: true }],
    ["changed SDK bytes", (r, q) => q.url.startsWith("/_sdk/@ui-sdk/") && (r.body += " "), "sdk file: body differs from the vendored file"],
    ["a changed look", (r, q) => q.url === "/_sdk/@speck/look@0.1.0/look.css" && (r.body += " "), "look look.css: body differs from the repository's file"],
    ["a changed look 0.2.0", (r, q) => q.url === "/_sdk/@speck/look@0.2.0/look.css" && (r.body += " "), "look 0.2.0 look.css: body differs from the repository's file"],
    ["a look 0.2.0 served as plain text", (r, q) => q.url === "/_sdk/@speck/look@0.2.0/look.css" && (r.headers["content-type"] = "text/plain"), "look 0.2.0 look.css: Content-Type is not text/css"],
    ["a look served as plain text", (r, q) => q.url === "/_sdk/@speck/look@0.1.0/look.css" && (r.headers["content-type"] = "text/plain"), "look look.css: Content-Type is not text/css"],
    ["a state answer a page may not read", (r, q) => q.url.startsWith("/s/") && q.method === "GET" && r.status === 200 && delete r.headers["access-control-allow-origin"], ["state: guest reads: header access-control-allow-origin is missing or differs", "state: guest reads after the refusals: header access-control-allow-origin is missing or differs", "state: guest reads the key's change: header access-control-allow-origin is missing or differs", "state: after put-back: header access-control-allow-origin is missing or differs"]],
    ["a state answer that allows credentials", (r, q) => q.url.startsWith("/s/") && (r.headers["access-control-allow-credentials"] = "true"), "state: unknown link over GET: response carries a forbidden header", { alone: true }],
    ["an unknown state link answering 200", (r, q) => q.url === `/s/${"0".repeat(26)}` && Object.assign(r, { status: 200 }), ["state: unknown link over GET: status 200", "state: unknown link over POST: status 200, want 404"]],
    ["a page that says visitors may change its data", (r, q) => q.url.startsWith("/s/") && q.method === "GET" && r.status === 200 && r.body.includes('"visitorsCanChange":false') && (r.body = r.body.replace('"visitorsCanChange":false', '"visitorsCanChange":true')), ["state: guest reads: unexpected response body", "state: guest reads after the refusals: unexpected response body", "state: guest reads the key's change: unexpected response body"]],
    ["a guest change that is not refused", (r, q) => q.method === "POST" && q.url.startsWith("/s/") && r.status === 403 && Object.assign(r, { status: 200, body: "{\"key\":\"guest\",\"seq\":5}" }), ["state: guest change refused: status 200, want 403", "state: guest change refused: unexpected response body", "state: guest removal refused: status 200, want 403", "state: guest removal refused: unexpected response body"]],
    ["a refusal that does not say refused", (r, q) => q.method === "POST" && q.url.startsWith("/s/") && r.status === 403 && (r.body = r.body.replace("refused", "forbidden")), ["state: guest change refused: unexpected response body", "state: guest removal refused: unexpected response body"]],
    ["a guest change that is kept after all", (r, q) => q.method === "GET" && q.url.startsWith("/s/") && r.status === 200 && r.body.includes('"n":0') && (r.body = r.body.replace('"n":0', '"n":1')), ["state: guest reads: unexpected response body", "state: guest reads after the refusals: unexpected response body"]],
    ["a read that does not show the key's change", (r, q) => q.method === "GET" && q.url.startsWith("/s/") && r.status === 200 && r.body.includes('"seq":5') && (r.body = r.body.replaceAll('"seq":5', '"seq":4')), ["state: guest reads the key's change: unexpected response body", "state: after put-back: unexpected response body"]],
    ["a taken-down page that still shows its state", (r, q) => q.method === "GET" && q.url.startsWith("/s/") && r.status === 404 && r.body === "Not found\n" && Object.assign(r, { status: 200, headers: { ...r.headers, "content-type": "application/json" }, body: "{\"seq\":0,\"slots\":{}}" }), "state: unknown link over GET: status 200", { alone: true }],
    ["a page whose policy names the planet's directory", (r, q) => q.method === "GET" && /^\/a\/(?!0{26})/.test(q.url) && (r.headers["content-security-policy"] = r.headers["content-security-policy"].replace(`${ORIGIN}/favicon.ico `, `${ORIGIN}/favicon.ico/ `)), "header content-security-policy is missing or differs", { alone: true }],
    ["a favicon whose policy names the planet", (r, q) => q.url === "/favicon.ico" && (r.headers["content-security-policy"] = r.headers["content-security-policy"].replace(` ${ORIGIN}/i/;`, ` ${ORIGIN}/i/ ${ORIGIN}/favicon.ico ${ORIGIN}/favicon.svg;`)), "favicon: ico: header content-security-policy is missing or differs"],
    ["a page whose policy does not name /i/", (r, q) => q.method === "GET" && q.url.startsWith("/a/") && r.body.includes("smoke picture") && (r.headers["content-security-policy"] = r.headers["content-security-policy"].replace(` ${ORIGIN}/i/ `, " ")), ["image: the page that shows it: header content-security-policy is missing or differs", "image: the page that shows it: the policy does not name the /i/ source"]],
    ["an image of another type", (r, q) => q.method === "GET" && q.url.startsWith("/i/") && (r.headers["content-type"] = "text/html"), ["image: view: header content-type is missing or differs", "image: view from the page: header content-type is missing or differs", "image: view the small photo: header content-type is missing or differs", "image: by address: view: the type is not image/png or image/jpeg"]],
  ]);

  faults(asApi, [
    ["a wait that is never woken", (r, q) => q.headers["mcp-method"] === "tasks/get" && (r.body = r.body.replace('"status":"completed"', '"status":"working"')), "wait: check, changed: unexpected response body"],
    ["a wait that offers no task", (r, q) => q.headers["mcp-name"] === "wait_for_state" && (r.body = r.body.replace('"resultType":"task"', '"resultType":"complete"')), "wait: start: unexpected response body"],
  ]);

  // Added by T-0151: the two checks that had no failing case (R-0023 §3).
  const downWhileTakenDown = () => {
    const down = new Set();
    return {
      api: (r, q) => {
        const [, id, action] = /^\/v1\/artifacts\/([^/]+)\/(take-down|put-back)$/.exec(q.url) ?? [];
        if (action === "take-down" && r.status === 201) down.add(id);
        if (action === "put-back") down.delete(id);
      },
      // A page that is down answers by its link as one that never was; here it answers 200.
      view: (r, q) => down.size > 0 && q.method === "GET" && /^\/a\/[0-9a-z]{26}$/.test(q.url) && r.status === 404 && (r.status = 200),
    };
  };
  faults(asMutations, [
    ["a taken-down page that is still shown by its link", downWhileTakenDown(), "take-down: view the link: status 200, want 404"],
    // forbidden_headers' last branch: nothing the SDK's answers carry (Cross-Origin-Resource-Policy, outside /_sdk/) may come with a page.
    ["an SDK-only header on a page's answer", { view: (r, q) => unknown(q) && (r.headers["cross-origin-resource-policy"] = "cross-origin") }, "view unknown link: response carries a forbidden header"],
  ]);

  it.concurrent("names the SDK version that core and the viewer serve", async () => {
    const source = await readFile(path("../../../scripts/smoke"), "utf8");
    expect(SDK_VERSIONS).toHaveLength(1);
    expect(source.match(/web(@|%40)[0-9][0-9a-z.-]*/g)).toEqual([`web@${SDK_VERSIONS[0]}`, `web%40${SDK_VERSIONS[0]}`]);
  });
});

// A deploy takes a moment to reach every request, so smoke waits for the new
// versions before judging anything.
describe("scripts/smoke waits for the versions it deployed", { timeout: 30_000 }, () => {
  const BUDGET = { SMOKE_LOCAL_STALE_SECONDS: "3" };
  const healthz = (q) => q.url === "/healthz" && Boolean(q.headers.authorization);
  const page = (q) => q.method === "GET" && /^\/a\/(?!0{26})/.test(q.url);

  // A whole passing run, so it gets the time the other passing runs get: on a busy CI runner one takes close to 30 s (T-0236).
  it.concurrent("waits out two answers from the previous API and viewer", { timeout: 90_000 }, async () => {
    const seen = { api: 0, view: 0 };
    const { code, output } = await smokeAgainst(
      {
        api: (r, q) => healthz(q) && seen.api++ < 2 && (r.body = r.body.replace(VERSION, OTHER_VERSION)),
        view: (r, q) => page(q) && seen.view++ < 2 && (r.headers["content-security-policy"] = PLAIN_POLICY(r)),
      },
      { SMOKE_LOCAL_STALE_SECONDS: "30" },
    );
    expect(output).toContain("smoke: PASS");
    expect(code).toBe(0);
  });

  // T-0288: the previous viewer says "noindex" on the home address and the icons.
  it.concurrent("waits out two answers from the previous viewer at the icon and at the home address", { timeout: 90_000 }, async () => {
    const seen = { "/favicon.svg": 0, "/": 0 };
    const { code, output } = await smokeAgainst(
      { view: (r, q) => q.url in seen && seen[q.url]++ < 2 && (r.headers["x-robots-tag"] = "noindex, nofollow") },
      { SMOKE_LOCAL_STALE_SECONDS: "30" },
    );
    expect(output).toContain("smoke: PASS");
    expect(code).toBe(0);
  });

  it("fails when the API never serves the deployed version", async () => {
    const { code, output } = await smoke(workers.urls, { SMOKE_LOCAL_VERSION: OTHER_VERSION, ...BUDGET });
    expect(output).toContain("smoke: FAIL: API version: no 3 responses in a row from the deployed version within the 3 s stale budget");
    expect(code).toBe(1);
  });

  it("fails when the viewer never serves the new headers", async () => {
    await expectFailure(
      { view: (r, q) => page(q) && (r.headers["content-security-policy"] = PLAIN_POLICY(r)) },
      "smoke: FAIL: viewer ready: no 3 responses in a row with the page policy within the 3 s stale budget",
      BUDGET,
    );
  });
});

// SMOKE_CARRY_ON (T-0151) is for these tests: a run that goes on after a failure must never be the deploy's.
describe("scripts/smoke: the mode that carries on after a failure", () => {
  it.concurrent("is refused without SMOKE_LOCAL_URL, so that the deploy cannot use it, and does nothing before it refuses", async () => {
    const dir = await mkdtemp(`${tmpdir()}/smoke-output.`);
    // A stand-in curl, so that nothing can reach the network even if smoke is broken.
    await writeFile(`${dir}/curl`, `#!/bin/sh\necho "$@" >>'${dir}/curl-calls'\nexit 7\n`);
    await chmod(`${dir}/curl`, 0o755);
    try {
      const { code, output } = await smoke({ api: "", view: "" }, { SMOKE_CARRY_ON: "1", PATH: `${dir}:${process.env.PATH}` });
      expect(output.trim()).toBe("smoke: FAIL: SMOKE_CARRY_ON is for tests, and needs SMOKE_LOCAL_URL");
      expect(code).toBe(1);
      await expect(readFile(`${dir}/curl-calls`)).rejects.toThrow("ENOENT");
    } finally {
      await rm(dir, { recursive: true });
    }
  });

  // A failure inside $(...) is read by the caller from the exit code: it must end the script, with its FAIL line shown and not
  // kept in a variable. link_path is called so, and a link on another viewer is what it refuses.
  it.concurrent("ends the script at a failure inside $(...), and shows its FAIL line", async () => {
    const { code, output } = await smokeAgainst({ api: (r) => (r.body = r.body.replaceAll(ORIGIN, OLD_ORIGIN)) }, { SMOKE_CARRY_ON: "1" });
    const lines = output.split("\n").filter((line) => line.includes("FAIL"));
    expect(lines.at(-1)).toBe("smoke: FAIL: view HTTP publish: the view URL is not on the deployed viewer");
    expect(output.trimEnd().split("\n").at(-1)).toBe(lines.at(-1));
    expect(output).not.toContain("carry-on:");
    expect(code).toBe(1);
  });

  // A gate waits out a budget: carried on, it would wait forever on a version that never comes.
  it.concurrent("ends the script at a gate that is never opened", async () => {
    const { code, output } = await smoke(workers.urls, { SMOKE_CARRY_ON: "1", SMOKE_LOCAL_VERSION: OTHER_VERSION, SMOKE_LOCAL_STALE_SECONDS: "3" });
    expect(output.split("\n").filter((line) => line.includes("FAIL"))).toEqual([
      "smoke: FAIL: API version: no 3 responses in a row from the deployed version within the 3 s stale budget",
    ]);
    expect(code).toBe(1);
  });

  it.concurrent("passes a run where nothing fails, and says nothing of the mode", async () => {
    const { code, output } = await smoke(workers.urls, { SMOKE_CARRY_ON: "1" });
    expect(output).toContain("smoke: PASS");
    expect(output).not.toContain("carry-on");
    expect(code).toBe(0);
  });
});

describe("scripts/smoke when deployed", () => {
  const API = "https://spectral-api.example-sub.workers.dev";
  const VIEW = "https://spectral-view.example-sub.workers.dev";
  const entry = (worker_name, targets, version_id = VERSION) =>
    JSON.stringify({ type: "deploy", worker_name, targets, version_id });

  // A stand-in curl answers the two public hosts with the local Workers, and
  // logs each request with its host and whether it carries the key.
  it.concurrent("reaches the viewer at https://speck.page, the API at its workers.dev URL, and sends the key to the API only", async () => {
    const dir = await mkdtemp(`${tmpdir()}/smoke-output.`);
    const file = `${dir}/out.ndjson`;
    await writeFile(file, `${entry("spectral-api", [API])}\n${entry("spectral-view", [VIEW], OTHER_VERSION)}\n`);
    const real = await new Promise((resolve, reject) =>
      execFile("sh", ["-c", "command -v curl"], (error, stdout) => (error ? reject(error) : resolve(stdout.trim()))),
    );
    const stub = [
      "#!/bin/sh",
      'url=; for a; do url=$a; done',
      `case $url in`,
      `  ${ORIGIN}*) kind=view; target=${workers.urls.view}\${url#${ORIGIN}} ;;`,
      `  ${API}*) kind=api; target=${workers.urls.api}\${url#${API}} ;;`,
      // The app is the same Worker, reached by its Host header.
      `  ${APP_ORIGIN}*) kind=app; target=${workers.urls.api}\${url#${APP_ORIGIN}} ;;`,
      `  *) echo "other $url" >>'${dir}/calls'; exit 7 ;;`,
      "esac",
      "auth=no; for a; do case $a in @*) auth=yes ;; esac; done",
      `echo "$kind $auth" >>'${dir}/calls'`,
      // Where the key goes, for the one app request that carries it.
      `[ $kind = app ] && [ $auth = yes ] && echo "$url" >>'${dir}/app-key-calls'`,
      "n=$#; i=0; for a; do i=$((i+1)); [ $i -eq $n ] && a=$target; set -- \"$@\" \"$a\"; done; shift $n",
      `[ $kind = app ] && set -- -H 'Host: ${APP_HOST}' "$@"`,
      `exec '${real}' "$@"`,
    ].join("\n");
    await writeFile(`${dir}/curl`, stub);
    await chmod(`${dir}/curl`, 0o755);
    try {
      const { code, output } = await smoke(
        { api: "", view: "" },
        { PATH: `${dir}:${process.env.PATH}`, WRANGLER_OUTPUT_FILE_PATH: file },
      );
      expect(output).toContain("smoke: PASS");
      expect(code).toBe(0);
      const calls = (await readFile(`${dir}/calls`, "utf8")).trim().split("\n");
      expect(calls.filter((call) => call.startsWith("other"))).toEqual([]);
      expect(calls.filter((call) => call.startsWith("view")).length).toBeGreaterThan(5);
      expect(calls.filter((call) => call.startsWith("view") && call !== "view no")).toEqual([]);
      // The app is checked, and with the key only for the one publish at /mcp (T-0070: keys are unchanged there).
      expect(calls.filter((call) => call.startsWith("app")).length).toBeGreaterThan(2);
      expect(calls.filter((call) => call.startsWith("app") && call !== "app no")).toEqual(["app yes"]);
      expect((await readFile(`${dir}/app-key-calls`, "utf8")).trim().split("\n")).toEqual([`${APP_ORIGIN}/mcp`]);
      expect(calls.filter((call) => call === "api yes").length).toBeGreaterThan(3);
    } finally {
      await rm(dir, { recursive: true });
    }
  });

  it.concurrent("sends nothing anywhere when the deploy reports another API host", async () => {
    const dir = await mkdtemp(`${tmpdir()}/smoke-output.`);
    const file = `${dir}/out.ndjson`;
    await writeFile(file, `${entry("spectral-api", ["https://evil.example"])}\n${entry("spectral-view", [VIEW])}\n`);
    // A stand-in curl, so that nothing can reach the network even if smoke is broken.
    await writeFile(`${dir}/curl`, `#!/bin/sh\necho "$@" >>'${dir}/curl-calls'\nexit 7\n`);
    await chmod(`${dir}/curl`, 0o755);
    try {
      const { code, output } = await smoke(
        { api: "", view: "" },
        { PATH: `${dir}:${process.env.PATH}`, WRANGLER_OUTPUT_FILE_PATH: file },
      );
      expect(code).toBe(1);
      expect(output).toContain("smoke: FAIL: deploy reported no single spectral-api workers.dev URL");
      await expect(readFile(`${dir}/curl-calls`)).rejects.toThrow("ENOENT");
    } finally {
      await rm(dir, { recursive: true });
    }
  });
});

describe("scripts/smoke with sign-in not set up", () => {
  it.concurrent("says so, checks the rest of the app, and passes, when the client secret is missing", async () => {
    await withWorker(
      farAnswer,
      async (urls) => {
        const { code, output } = await smoke(urls);
        expect(output).toContain("smoke: sign-in: NOT SET UP, not checked");
        expect(output).not.toContain("smoke: ok: app sign-in");
        expect(output).toContain("smoke: ok: app home: 200, header set, no cookie, a sign-in link");
        expect(output).toContain("smoke: PASS");
        expect(code).toBe(0);
      },
      { signIn: false },
    );
  });
});

describe("scripts/smoke with Google not set up", () => {
  it.concurrent("says so, checks the rest of the app, and passes, when Google has no client id or secret", async () => {
    await withWorker(
      farAnswer,
      async (urls) => {
        const { code, output } = await smoke(urls);
        expect(output).toContain("smoke: sign-in with Google: NOT SET UP, not checked");
        expect(output).not.toContain("smoke: ok: app sign-in with Google");
        expect(output).toContain("smoke: ok: app sign-in: GitHub with our client id");
        expect(output).toContain("smoke: PASS");
        expect(code).toBe(0);
      },
      { google: false },
    );
  });
});

// Pictures made small (T-0085): the photo step, against the real Worker with the Images binding simulated and IMAGE_SHRINK on, and
// against responses that break each of its claims.
describe("scripts/smoke: a photo made small", () => {
  const FIXTURE = path("fixtures/photo-with-gps-4000x3000.jpg");
  const photoStep = (output) => output.split("\n").filter((line) => line.startsWith("smoke: ") && /image: (made small|adding)/.test(line));

  it.concurrent("passes when the picture comes back small and without GPS, and prints how long it took", async () => {
    const { code, output } = await smokeAgainst({ shrink: true }, { SMOKE_EXPECT_IMAGE_SHRINK: "1" });
    expect(output).toMatch(/smoke: ok: image: made small: 25\d{5} bytes with GPS in, \d+ bytes at 1600 x 1200 out, no GPS/);
    expect(output).toMatch(/smoke: image: adding the 25\d{5}-byte photo took \d+\.\d+ s, not judged/);
    expect(output).toContain("smoke: PASS");
    expect(code).toBe(0);
  });

  it.concurrent("says it did not check, and passes, when nothing made the photo small (no Images binding: the same refusal as Images not answering)", async () => {
    const { code, output } = await smokeAgainst({});
    expect(photoStep(output)[0]).toContain("smoke: image: made small: not checked");
    // Judged all the same (T-0139): nothing made it small, and the small photo is served without its GPS values.
    expect(output).toMatch(/smoke: ok: image: small photo: \d+ bytes served, no GPS/);
    expect(output).not.toContain("smoke: ok: image: made small");
    expect(output).toContain("smoke: PASS");
    expect(code).toBe(0);
  });

  faults(asMutations, [
    ["no photo made small, when it is expected (a run after shrinking is turned on)", {}, "image: made small: the photo was refused as too large", { env: EXPECT_SHRINK }],
  ]);

  // The photo's add answers 5xx (a CPU limit on the Free plan, say): reported, not judged, unless the shrinking is expected.
  const serverError = () => ({ api: ((seen) => (r, q) => q.url.endsWith("/images") && q.method === "POST" && ++seen === 2 && Object.assign(r, { status: 503, body: "{}" }))(0) });
  it.concurrent("reports a 5xx to the photo's add as not judged, with the status, and passes", async () => {
    const { code, output } = await smokeAgainst({ shrink: true, ...serverError() });
    expect(output).toContain("smoke: image: made small: not judged (adding the");
    expect(output).toContain("answered status 503)");
    expect(output).toMatch(/smoke: ok: image: small photo: \d+ bytes served, no GPS/);
    expect(output).toContain("smoke: PASS");
    expect(code).toBe(0);
  });
  faults(asMutations, [
    ["a 5xx to the photo's add, when the shrinking is expected", { shrink: true, ...serverError() }, "image: made small: adding the photo: status 503", { env: EXPECT_SHRINK }],
  ]);

  // The small JPEG with GPS: the served bytes are changed to still hold it, as a picture stored as sent would (T-0139).
  // `nth` is which JPEG the viewer serves is the small one: the second after a photo made small, the first when none was.
  const SMALL = path("fixtures/small-photo-with-gps-800x600.jpg");
  const keepsGps = (nth) => ({ view: ((seen) => async (r, q) => {
    if (q.url.startsWith("/i/") && r.headers["content-type"] === "image/jpeg" && ++seen === nth) r.body = (await readFile(SMALL)).toString("latin1");
  })(0) });
  it.concurrent("says the small photo is clean when the served bytes hold no GPS values", async () => {
    const { code, output } = await smokeAgainst({ shrink: true }, { SMOKE_EXPECT_IMAGE_SHRINK: "1" });
    expect(output).toMatch(/smoke: ok: image: small photo: \d+ bytes served, no GPS/);
    expect(code).toBe(0);
  });
  faults(asMutations, [
    ["a small JPEG that comes back with its GPS values, after a photo made small", { shrink: true, ...keepsGps(2) }, "image: small photo: FAILURE: the picture served still holds the GPS values", { env: EXPECT_SHRINK }],
    ["a small JPEG that comes back with its GPS values, when nothing made the photo small", { ...keepsGps(1) }, "image: small photo: FAILURE: the picture served still holds the GPS values"],
  ]);

  // The Worker is real; one answer is changed, as a broken shrinker or viewer would give it. The viewer's picture
  // answers are those of /i/, the one for the photo is the last (the step before it served the small fake PNGs).
  const lastPicture = (change) => (r, q) => q.url.startsWith("/i/") && r.headers["content-type"] === "image/jpeg" && change(r);
  const fixtureExif = async () => {
    // The fixture's own EXIF segment, which holds the GPS data: its marker, length and body.
    const fixture = await readFile(FIXTURE);
    const at = fixture.indexOf(Buffer.from("Exif")) - 4;
    return fixture.subarray(at, at + 2 + fixture.readUInt16BE(at + 2));
  };
  faults(asPhoto, [
    ["the photo as added, which is large", { view: lastPicture(async (r) => (r.body = (await readFile(FIXTURE)).toString("latin1"))) }, ["image: made small: the picture served is 4000 x 3000 pixels, over 1,600 a side", "image: made small: the picture served still holds GPS data", "image: small photo: FAILURE: the picture served still holds the GPS values (the strip did not run)"]],
    ["a picture over 500,000 bytes", { view: lastPicture((r) => (r.body += "\0".repeat(500_001))) }, /image: made small: the picture served is \d+ bytes, over 500,000/],
    ["a picture served as a PNG", { view: (r, q) => q.url.startsWith("/i/") && r.headers["content-type"] === "image/jpeg" && (r.headers["content-type"] = "image/png") }, ["image: view the photo: header content-type is missing or differs", "image: view the small photo: header content-type is missing or differs"]],
    ["a small picture that still holds the GPS data", { view: lastPicture(async (r) => {
      const served = Buffer.from(r.body, "latin1");
      r.body = Buffer.concat([served.subarray(0, 2), await fixtureExif(), served.subarray(2)]).toString("latin1");
    }) }, ["image: made small: the picture served still holds GPS data", "image: small photo: FAILURE: the picture served still holds the GPS values (the strip did not run)"]],
    ["an answer to the photo that is neither a picture's address nor the refusal", { api: ((seen) => (r, q) => q.url.endsWith("/images") && q.method === "POST" && ++seen === 2 && Object.assign(r, { status: 200 }))(0) }, "image: add a photo: status 200, want 201"],
  ]);
});

// Pictures by address (T-0088): the step against the real Worker with a stand-in far host, and against
// answers that break each of its claims. The far host is the one the smoke names; the Workers have no other network.
describe("scripts/smoke: a picture by its address", () => {
  const step = (output) => output.split("\n").filter((line) => line.startsWith("smoke: ") && line.includes("image: by address"));

  it.concurrent("fetches it, shows it, and sees an IP number and http refused", async () => {
    const { code, output } = await smokeAgainst({});
    expect(step(output)).toEqual([
      "smoke: ok: image: by address: add",
      "smoke: ok: image: by address: fetched from a host we do not own, stored, and served with the header set",
      "smoke: ok: image: by address: an IP number and http are refused",
    ]);
    expect(output).toContain("smoke: PASS");
    expect(code).toBe(0);
    expect(output).not.toContain("gstatic");
  });

  // The far side gives no picture (it moved, or is slow): reported, not judged, and the refusals are still checked.
  const farDown = { answer: (_request, body) => (body.includes("gstatic") && body.includes("https:") ? { status: 502, headers: { "content-type": "application/json" }, body: "{}" } : undefined) };
  it.concurrent("reports a 5xx as not judged, with the status, and passes", async () => {
    const { code, output } = await smokeAgainst({ ...farDown });
    expect(step(output)).toContain("smoke: image: by address: not judged (adding it answered status 502)");
    expect(code).toBe(0);
  });

  faults(asMutations, [
    [
      "an IP-number address that is not refused",
      { answer: (_request, body) => (body.includes("127.0.0.1") ? { status: 201, headers: { "content-type": "application/json" }, body: '{"imageUrl":"x"}' } : undefined) },
      ["image: by address: refused: status 201, want 400", "image: by address: refused: not the refusal of an address that may not be fetched"],
    ],
    [
      "a refusal that is not the refusal of an address",
      { answer: (_request, body) => (body.includes("169.254.169.254") ? { status: 400, headers: { "content-type": "application/json" }, body: '{"error":{"code":"invalid_request","message":"could not be fetched"}}' } : undefined) },
      "image: by address: refused: not the refusal of an address that may not be fetched",
    ],
    [
      "a picture served as another type",
      { view: ((seen) => (r, q) => q.url.startsWith("/i/") && r.headers["content-type"] === "image/jpeg" && ++seen === 2 && (r.headers["content-type"] = "text/html"))(0) },
      "image: by address: view: the type is not image/png or image/jpeg",
    ],
  ]);
});

// Showing a page in the chat (T-0092): the steps against the real Workers, and against
// answers that break each of their claims.
describe("scripts/smoke: a page shown in the chat", () => {
  const chat = (output) => output.split("\n").filter((line) => line.startsWith("smoke: ") && line.includes("chat preview"));

  it.concurrent("shows the page, over HTTP and MCP, and no longer once it is taken down", async () => {
    const { code, output } = await smokeAgainst({});
    expect(chat(output)).toEqual([
      "smoke: ok: chat preview: tools: show_page names the interface, preview_page is for the interface only, every other tool for the model alone",
      "smoke: ok: chat preview: tools: read_page is for the interface only and marked read-only",
      "smoke: ok: chat preview: interface: text/html;profile=mcp-app, asking for the viewer's origin and nothing else, framing with allow-scripts only",
      "smoke: ok: chat preview: show_page: the page's id, title, version and that it is live, and no html and no link",
      "smoke: ok: chat preview: preview_page: the page's html, its version, the viewer's policy, and a short text",
      "smoke: ok: chat preview: preview_page: the text of the answer does not hold the html",
      "smoke: ok: chat preview: read_page: the same answer as preview_page",
      "smoke: ok: chat preview: route: the same answer as the tool",
      "smoke: ok: chat preview: route: never carries people, so a key's holder is never given a picture (T-0102)",
      "smoke: ok: chat preview: html and policy are the same over HTTP and MCP",
      "smoke: ok: chat preview: a page that never was: no such artifact",
      expect.stringMatching(/^smoke: ok: chat preview: size: 1 MiB over MCP in [0-9.]+ s \(not judged\)$/),
      expect.stringMatching(/^smoke: ok: chat preview: size: 1 MiB over HTTP in [0-9.]+ s \(not judged\)$/),
      "smoke: ok: chat preview: write: one change, answered with its key and seq and no html",
      "smoke: ok: chat preview: write: read_state: the change is there",
      "smoke: ok: take-down: chat preview over MCP: no such artifact",
      "smoke: ok: take-down: chat preview: show_page says the page is not live, still without html",
      "smoke: ok: take-down: chat preview: not shown, as a page that never was, over HTTP and MCP",
      "smoke: ok: take-down: chat preview after put-back: shown again, published bytes",
    ]);
    expect(output).toContain("smoke: PASS");
    expect(code).toBe(0);
  });

  const secondDownAnswer = () => {
    let gone = 0;
    // The first 404 of the route is a page that never was; the second is the taken-down page.
    return (r, q) => q.url.endsWith("/preview") && r.status === 404 && ++gone === 2 && Object.assign(r, { status: 200, body: '{"artifactId":"x","title":"t","version":1,"html":"<p>x</p>","policy":"p"}' });
  };
  faults(asMutations, [
    [
      "a preview_page that the model may call too",
      { api: (r, q) => q.url === "/mcp" && r.body.includes('"name":"preview_page"') && (r.body = r.body.replace('"visibility":["app"]', '"visibility":["model","app"]')) },
      "chat preview: tools: show_page names the interface, preview_page is for the interface only, every other tool for the model alone: unexpected response body",
    ],
    [
      "an existing tool that an interface may call",
      { api: (r, q) => q.url === "/mcp" && r.body.includes('"name":"whoami"') && (r.body = r.body.replace('"visibility":["model"]', '"visibility":["model","app"]')) },
      "chat preview: tools: show_page names the interface, preview_page is for the interface only, every other tool for the model alone: unexpected response body",
    ],
    [
      "an interface that asks for a network of its own",
      { api: (r, q) => q.url === "/mcp" && r.body.includes("page-preview-1") && (r.body = r.body.replace('"resourceDomains"', '"connectDomains":["https://evil.example"],"resourceDomains"')) },
      "chat preview: interface: text/html;profile=mcp-app, asking for the viewer's origin and nothing else, framing with allow-scripts only: unexpected response body",
    ],
    [
      "a show_page answer that carries more than the page's id",
      { api: (r, q) => q.url === "/mcp" && r.body.includes('"version":1,"live":true') && (r.body = r.body.replace('"version":1,"live":true', '"version":1,"live":true,"viewUrl":"https://speck.page/a/x"')) },
      "chat preview: show_page: the page's id, title, version and that it is live, and no html and no link: unexpected response body",
    ],
    [
      "a route that shows other html than the page's",
      { api: (r, q) => q.url.endsWith("/preview") && r.status === 200 && (r.body = r.body.replace(/"html":"[^"]*"/, '"html":"<p>other</p>"')) },
      ["chat preview: route: the same answer as the tool: unexpected response body", "chat preview: route: html differs from the published bytes", "chat preview: size: route: html differs from the published bytes"],
    ],
    [
      "a route that carries people, and so a picture, to a key",
      { api: (r, q) => q.url.endsWith("/preview") && r.status === 200 && (r.body = r.body.replace(/\}$/, ',"people":[{"key":"k","name":null,"picture":"data:image/png;base64,AAAA"}]}')) },
      "chat preview: route: never carries people, so a key's holder is never given a picture (T-0102): unexpected response body",
    ],
    [
      "a taken-down page that is still shown",
      { api: secondDownAnswer() },
      ["take-down: chat preview over HTTP: status 200, want 404", "take-down: chat preview over HTTP: the answer differs from an unknown page's"],
    ],
    [
      "a 1 MiB page that is cut short",
      { api: (r, q) => q.url.endsWith("/preview") && r.body.length > 1_000_000 && (r.body = r.body.replace("xxxxxxxxxx", "xxxxxxxxx")) },
      "chat preview: size: route: html differs from the published bytes",
    ],
  ]);
});

// Comments on a page (T-0095): the steps against the real Workers, and against answers that
// break each of their claims.
describe("scripts/smoke: comments on a page", () => {
  const comments = (output) => output.split("\n").filter((line) => line.startsWith("smoke: ") && /comment|resolve on a page/.test(line));

  it.concurrent("adds, replies, lists, resolves and reopens over HTTP and MCP, and writes nothing while the page is down", async () => {
    const { code, output } = await smokeAgainst({});
    expect(comments(output)).toEqual([
      "smoke: ok: comments: tools: list_comments, add_comment and set_comment_resolved are for the model and the interface",
      "smoke: ok: comments: list_comments: this page has none yet",
      "smoke: ok: comments: add: thread 1, the first change",
      "smoke: ok: comments: reply: the same thread, the second change",
      "smoke: ok: comments: list: the note byte for byte, labelled e2e, the anchor as recorded",
      "smoke: ok: comments: the same listing over HTTP and MCP",
      "smoke: ok: profiles: save_comment: listed once, for the interface alone",
      "smoke: ok: profiles: save_comment: no HTTP route: no such route",
      "smoke: ok: profiles: save_comment: an empty note is refused, as add_comment refuses it",
      "smoke: ok: comments: resolve: resolved, the third change",
      "smoke: ok: comments: resolve again: nothing changed",
      "smoke: ok: comments: open list: the resolved thread is hidden",
      "smoke: ok: comments: reopen: open again, the fourth change",
      "smoke: ok: comments: a page that never was: no such artifact",
      "smoke: ok: comments: refusals stored nothing",
      "smoke: ok: take-down: comment on a page that is down: refused",
      "smoke: ok: take-down: resolve on a page that is down: refused",
      "smoke: ok: take-down: comments kept: still readable by key, nothing added",
      "smoke: ok: take-down: comment after put-back: written again, the fifth change",
    ]);
    expect(output).toContain("smoke: PASS");
    expect(code).toBe(0);
  });

  faults(asMutations, [
    [
      "a comment tool that only the model may call",
      {
        api: (r, q) => {
          if (q.url !== "/mcp" || !r.body.includes('"name":"add_comment"')) return;
          const [before, after] = r.body.split('"name":"add_comment"');
          r.body = before + '"name":"add_comment"' + after.replace('"visibility":["model","app"]', '"visibility":["model"]');
        },
      },
      ["comments: tools: list_comments, add_comment and set_comment_resolved are for the model and the interface: unexpected response body", "profiles: save_comment: listed once, for the interface alone: unexpected response body"],
    ],
    [
      "an existing tool that an interface may call",
      { api: (r, q) => q.url === "/mcp" && r.body.includes('"name":"whoami"') && (r.body = r.body.replace('"visibility":["model"]', '"visibility":["model","app"]')) },
      "chat preview: tools: show_page names the interface, preview_page is for the interface only, every other tool for the model alone: unexpected response body",
    ],
    [
      "a listing that changes the note",
      { api: (r, q) => /\/comments\?include=all$/.test(q.url) && r.status === 200 && (r.body = r.body.replace("smoke note", "smoke  note")) },
      ["comments: list: HTTP and MCP differ", "comments: list: the note byte for byte, labelled e2e, the anchor as recorded: unexpected response body"],
    ],
    [
      "a second resolve that is a new change",
      { api: (() => { let n = 0; return (r, q) => q.url.endsWith("/resolve") && r.status === 200 && ++n === 2 && (r.body = r.body.replace('"seq":3', '"seq":4')); })() },
      "comments: resolve again: nothing changed: unexpected response body",
    ],
    [
      "a stale version that is accepted",
      { answer: (q, body) => q.method === "POST" && q.url.endsWith("/comments") && body.includes('"version":2') ? { status: 201, headers: { "content-type": "application/json" }, body: "{}" } : undefined },
      "comments: stale version: status 201, want 409",
    ],
    [
      "a page that is down that takes a comment",
      { answer: (q, body) => q.method === "POST" && q.url.endsWith("/comments") && body.includes("while down") ? { status: 201, headers: { "content-type": "application/json" }, body: "{}" } : undefined },
      ["take-down: comment on a page that is down: status 201, want 404", "take-down: comment on a page that is down: refused: unexpected response body"],
    ],
  ]);
});

// Who wrote a comment (T-0100, R-0017): the profiles step against the real Workers, and against a listing that
// gives away more than the author's kind and name. The e2e key acts for no account, so no person's name is checked here.
describe("scripts/smoke: profiles", () => {
  const profiles = (output) => output.split("\n").filter((line) => line.startsWith("smoke: ") && /profiles/.test(line));

  it.concurrent("says who wrote each entry", async () => {
    const { code, output } = await smokeAgainst({});
    expect(profiles(output)).toEqual([
      "smoke: ok: profiles: author on every entry: an agent called e2e, for no one, nothing else",
      "smoke: ok: profiles: author, the same over HTTP and MCP",
      "smoke: ok: profiles: save_comment: listed once, for the interface alone",
      "smoke: ok: profiles: save_comment: no HTTP route: no such route",
      "smoke: ok: profiles: save_comment: an empty note is refused, as add_comment refuses it",
    ]);
    expect(output).toContain("smoke: PASS");
    expect(code).toBe(0);
  });

  it.concurrent("shows a house key no people and no picture (preview_page's answer stays as it was for a house key)", async () => {
    const { code, output } = await smokeAgainst({});
    expect(output).toContain("smoke: ok: chat preview: preview_page: the page's html, its version, the viewer's policy, and a short text");
    // T-0102: e2e (a house key, no account) gets no `people` over MCP (the exact key list above passed) and none over HTTP,
    // and the picture steps, which sign nobody in, pass too.
    expect(output).toContain("smoke: ok: chat preview: route: never carries people, so a key's holder is never given a picture (T-0102)");
    expect(output).toContain("smoke: ok: app picture without a session: the answer of an unknown route, header set, no cookie");
    expect(output).toContain("smoke: PASS");
    expect(code).toBe(0);
  });

  faults(asMutations, [
    [
      "an author that also names who it is for",
      // Both adapters are changed alike, so that only the profiles step can notice.
      {
        api: (r, q) =>
          (/\/comments\?include=all$/.test(q.url) || q.url === "/mcp") &&
          r.status === 200 &&
          (r.body = r.body.replaceAll('"author":{"kind":"agent","name":"e2e"}', '"author":{"kind":"agent","name":"e2e","for":"Someone"}')),
      },
      "profiles: author on every entry: an agent called e2e, for no one, nothing else: unexpected response body",
    ],
    [
      "save_comment offered to the model as well as the interface",
      { api: (r, q) => q.url === "/mcp" && r.status === 200 && r.body.includes('"name":"save_comment"') && (r.body = r.body.replace(/("name":"save_comment".*?"visibility":)\["app"\]/, '$1["model","app"]')) },
      "profiles: save_comment: listed once, for the interface alone: unexpected response body",
    ],
    [
      "an HTTP route that saves a comment as typed",
      { answer: (q) => q.method === "POST" && q.url.endsWith("/save_comment") ? { status: 201, headers: { "content-type": "application/json" }, body: "{}" } : undefined },
      ["profiles: save_comment: no HTTP route: status 201, want 404", "profiles: save_comment: no HTTP route: no such route: unexpected response body"],
    ],
    [
      "save_comment accepting an empty note",
      { answer: (q, body) => q.method === "POST" && q.url === "/mcp" && body.includes('"save_comment"') && body.includes('"tools/call"') ? { status: 200, headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, result: { isError: false, structuredContent: {} } }) } : undefined },
      "profiles: save_comment: an empty note is refused, as add_comment refuses it: unexpected response body",
    ],
  ]);
});

// The rows above, in as few runs as their faults allow. Written last, so that every table has filled FAULTS.
describe("scripts/smoke: every check can fail", () => {
  groupFaults(FAULTS).forEach((group, number) => {
    const name = group.alone ? `fails on ${group.rows[0].title}` : `fails on ${group.rows.length} faults at once (run ${number + 1}): ${group.rows.map((row) => row.title).join("; ")}`.slice(0, 200);
    it.concurrent(name, () => runGroup(group));
  });
});
