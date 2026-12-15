// scripts/smoke (the deploy.yml smoke step) against the real code of both Workers
// in local workerd, and against the same Workers with deliberately broken responses.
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
// The same Workers with OAuth for connectors switched on, for the steps that run only then.
let workersOn;
// With the Images binding (simulated by Miniflare with sharp) and `spectral-image-shrink` on, for the photo step.
let workersShrink;
// With `spectral-image-fetch` on, for the step that adds a picture by its address.
let workersFetch;
// With `spectral-chat-preview` on, for the steps that show a page in the chat.
let workersChat;
// With `spectral-comments` on, for the comment steps.
let workersComments;
// With `spectral-chat-preview`, `spectral-comments` and `spectral-profiles` all on, as e2e sees production, for the profiles step.
let workersProfiles;

beforeAll(async () => {
  // The origins the deployed configs name: smoke requires links and the CSP to name them.
  workers = await startWorkers({ outbound: posthog(), production: true });
  workersOn = await startWorkers({ outbound: posthog([], () => true, () => true, () => true, () => true, () => true), production: true });
  workersShrink = await startWorkers({ outbound: posthog([], () => true, () => true, () => true, () => true, () => false, () => true), production: true, images: true });
  workersFetch = await startWorkers({ outbound: posthog([], () => true, () => true, () => true, () => true, () => false, () => false, () => true), production: true });
  workersChat = await startWorkers({ outbound: posthog([], () => true, () => true, () => true, () => true, () => false, () => false, () => false, () => true), production: true });
  workersComments = await startWorkers({ outbound: posthog([], () => true, () => true, () => true, () => true, () => false, () => false, () => false, () => false, () => true), production: true });
  workersProfiles = await startWorkers({ outbound: posthog([], () => true, () => true, () => true, () => true, () => false, () => false, () => false, () => true, () => true, () => true), production: true });
  // Seven sets of Workers, each with the app's assets: more than the default 10 s on a busy CI runner.
}, 120_000);
afterAll(() => Promise.all([workers?.dispose(), workersOn?.dispose(), workersShrink?.dispose(), workersFetch?.dispose(), workersChat?.dispose(), workersComments?.dispose(), workersProfiles?.dispose()]));

/** The far host the smoke fetches from, as the Workers' only network sees it: a small JPEG, or what a test makes of it. */
const FAR_PICTURE = "https://www.gstatic.com/webp/gallery/1.jpg";
const farAnswer = (request) =>
  request.url === FAR_PICTURE
    ? new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xdb, ...Array.from({ length: 40 }, (_, i) => i)]), { headers: { "Content-Type": "image/jpeg" } })
    : new Response("no network", { status: 599 });

/** Stands in for PostHog: `revise(distinctId)` decides spectral-revise, `images` spectral-preview-images, `state` spectral-state, `wait` spectral-wait, `oauth` spectral-oauth-connectors, `shrink` spectral-image-shrink, `fetchByAddress` spectral-image-fetch, `chat` spectral-chat-preview, `comments` spectral-comments, `profiles` spectral-profiles (all off unless given). */
function posthog(seen = [], revise = () => true, images = () => true, state = () => true, wait = () => true, oauth = () => false, shrink = () => false, fetchByAddress = () => false, chat = () => false, comments = () => false, profiles = () => false, far = farAnswer) {
  return async (request) => {
    if (!request.url.startsWith("https://us.i.posthog.com/")) return far(request);
    const body = await request.json();
    seen.push({ url: request.url, headers: [...request.headers.keys()].sort(), body });
    return Response.json({
      flags: {
        "spectral-revise": { enabled: revise(body.distinct_id) },
        "spectral-preview-images": { enabled: images(body.distinct_id) },
        "spectral-state": { enabled: state(body.distinct_id) },
        "spectral-wait": { enabled: wait(body.distinct_id) },
        "spectral-oauth-connectors": { enabled: oauth(body.distinct_id) },
        "spectral-image-shrink": { enabled: shrink(body.distinct_id) },
        "spectral-image-fetch": { enabled: fetchByAddress(body.distinct_id) },
        "spectral-chat-preview": { enabled: chat(body.distinct_id) },
        "spectral-comments": { enabled: comments(body.distinct_id) },
        "spectral-profiles": { enabled: profiles(body.distinct_id) },
      },
      errorsWhileComputingFlags: false,
    });
  };
}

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
async function proxy(target, mutate, answer = () => undefined) {
  const drop = ["host", "connection", "content-length", "transfer-encoding", "keep-alive", "expect"];
  const keep = (entries) => Object.fromEntries(entries.filter(([name]) => !drop.includes(name)));
  const server = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const own = answer(request, Buffer.concat(chunks).toString());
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
async function smokeAgainst({ api = () => {}, view = () => {}, answer, on = false, shrink = false, fetchOn = false, chatOn = false, commentsOn = false, profilesOn = false }, env = {}) {
  const target = profilesOn ? workersProfiles : commentsOn ? workersComments : chatOn ? workersChat : fetchOn ? workersFetch : shrink ? workersShrink : on ? workersOn : workers;
  const proxies = { api: await proxy(target.urls.api, api, answer), view: await proxy(target.urls.view, view) };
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

// One passing run, and one wrong answer per kind of check. The proof that smoke
// works is its run after each deploy; these keep it from passing when it must not.
describe("scripts/smoke", () => {
  it.concurrent("passes against both Workers, runs every step, and prints no link or key", async () => {
    const { code, output } = await smoke(workers.urls);
    for (const line of [
      "smoke: ok: API version: the deployed one answered 3 times in a row as e2e, then once as a guest",
      "smoke: ok: viewer ready",
      "smoke: ok: view HTTP publish: 200, published bytes, header set",
      "smoke: ok: view as a browser: 200, published bytes, header set",
      "smoke: ok: view MCP publish: 200, published bytes, header set",
      "smoke: ok: view HEAD: 200, header set",
      "smoke: ok: view unknown link: 404, header set",
      "smoke: ok: robots.txt: preview bots may fetch /a/ and /i/, others nothing",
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
      "smoke: ok: app react: the app's script: 200, immutable, same-origin, nosniff, no CORS; an unbuilt name is an unknown route",
      "smoke: ok: HTTP find by link",
      "smoke: ok: HTTP lookup from a web page is refused as keyless",
      "smoke: ok: MCP read: published bytes",
      "smoke: ok: revise: update",
      "smoke: ok: revise: history",
      "smoke: ok: take-down: view the link: 404 as an unknown link, header set",
      "smoke: ok: take-down: view after put-back: 200, published bytes, header set",
      "smoke: ok: image: view: 200, the bytes added, image/png, header set",
      `smoke: ok: image: a page that shows its picture: the policy names ${ORIGIN}/i/ and the picture answers`,
      "smoke: ok: state: read over MCP: the same answer as over HTTP",
      "smoke: ok: state: conflict",
      "smoke: ok: state: read after",
      "smoke: ok: state: unknown link: 404 as an unknown page, header set, over GET and POST",
      "smoke: ok: state: guest reads",
      "smoke: ok: state: guest change",
      "smoke: ok: state: guest conflict",
      "smoke: ok: state: guest reads null",
      "smoke: ok: state: agent reads the guest's change",
      "smoke: ok: state: taken down: 404 as an unknown link, over GET and POST",
      "smoke: ok: state: after put-back",
      "smoke: ok: wait: start",
      "smoke: ok: wait: check, nothing new",
      "smoke: ok: wait: without tasks",
      "smoke: ok: wait: check, changed",
      "smoke: ok: wait: changed already",
      "smoke: ok: app home: 200, header set, no cookie, a sign-in link",
      "smoke: ok: app pages without a session: redirected to the home page, header set, no cookie",
      "smoke: ok: app take-down without a session: refused, header set, no cookie",
      "smoke: ok: app keys without a session: redirected home; making a key refused, header set, no cookie",
      "smoke: ok: app account without a session: redirected home; adding a way refused, header set, no cookie",
      "smoke: ok: app picture without a session: the answer of an unknown route; setting and removing one refused, header set, no cookie",
      "smoke: ok: app sign-in: GitHub with our client id, callback and the user:email scope, a state in a __Host- cookie, no session",
      "smoke: ok: app sign-in with Google: Google with our client id, our callback, the three scopes, a state in a __Host- cookie, no session",
      "smoke: ok: app oauth off: /mcp with none is refused as before",
      "smoke: ok: app oauth off: /mcp with x:y:z is refused as before",
      "smoke: oauth: OFF, the app answers as before; the sign-in steps are not checked",
      "smoke: ok: chat preview: tools: show_page names the interface, preview_page is for the interface only, every other tool for the model alone",
      "smoke: ok: chat preview: interface: text/html;profile=mcp-app, asking for the viewer's origin and nothing else, framing with allow-scripts only",
      // One slow answer from PostHog is not a flag that is off: it is asked again, as for an update.
      "smoke: chat preview: show_page: 5 attempts",
      "smoke: ok: chat preview: preview_page, off: switched off",
      "smoke: ok: chat preview: route, off: switched off",
      "smoke: chat preview: OFF, not checked",
      "smoke: ok: comments: tools: list_comments, add_comment and set_comment_resolved are for the model and the interface",
      "smoke: comments: list_comments: 5 attempts",
      "smoke: ok: comments: route, off: switched off",
      "smoke: ok: comments: add, off: switched off",
      "smoke: comments: OFF, not checked",
      "smoke: ok: app MCP publish with the key",
      "smoke: PASS",
    ]) {
      expect(output.split("\n")).toContain(line);
    }
    expect(code).toBe(0);
    expect(output).not.toContain("smoke: ok: oauth:");
    for (const secret of NO_SECRETS) expect(output).not.toMatch(secret);
  });

  it.concurrent("runs the OAuth steps when the app's metadata shows them on, and prints no key", async () => {
    const { code, output } = await smoke(workersOn.urls);
    for (const line of [
      "smoke: ok: oauth: /mcp with no credential or a value that is no key: 401 with the metadata address",
      "smoke: ok: oauth: resource metadata names /mcp and our issuer first",
      "smoke: ok: oauth: server metadata: S256, client metadata documents, no registration endpoint",
      "smoke: ok: oauth: token endpoint: an OAuth error and nothing else",
      "smoke: ok: oauth: authorize with an unknown client: our error page, no redirect, no cookie",
      "smoke: ok: app MCP publish with the key",
      "smoke: PASS",
    ]) {
      expect(output.split("\n")).toContain(line);
    }
    expect(output).not.toContain("smoke: oauth: OFF");
    expect(code).toBe(0);
    for (const secret of NO_SECRETS) expect(output).not.toMatch(secret);
  });

  const authorized = (q) => Boolean(q.headers.authorization);
  it.concurrent.each([
    ["a publish error", (r, q) => q.url === "/v1/artifacts" && authorized(q) && (r.status = 500), "HTTP publish: status 500"],
    ["publishing without a key", (r, q) => !authorized(q) && q.method === "POST" && q.url === "/v1/artifacts" && Object.assign(r, { status: 201 }), "without a key: status 201"],
    ["a whoami that names another label", (r, q) => q.url === "/v1/whoami" && (r.body = r.body.replace('"e2e"', '"agent:other"')), "HTTP whoami: label e2e: unexpected response body"],
    ["a list without the page", (r, q) => q.url.startsWith("/v1/artifacts?") && (r.body = '{"artifacts":[],"next":null}'), "HTTP list: finds the page, only e2e's, no link: unexpected response body"],
    ["a search that does not find the page", (r, q) => q.url.includes("query=%5BE2E%5D") && (r.body = '{"artifacts":[],"next":null}'), "HTTP search: finds the page by its title, any letter case, and only pages that match: unexpected response body"],
    ["a search for nothing that finds a page", (r, q) => q.url.includes("query=no-such-title") && Object.assign(r, { body: '{"artifacts":[{"artifactId":"a"}],"next":null}' }), "HTTP search for nothing: an empty list: unexpected response body"],
    ["a list that carries a link", (r, q) => q.url.startsWith("/v1/artifacts?") && (r.body = r.body.replace('"live":true', '"live":true,"viewUrl":"https://speck.page/a/x"')), "HTTP list: finds the page, only e2e's, no link: unexpected response body"],
    ["an e2e key that suspends an account", (r, q) => q.url.endsWith("/suspend") && Object.assign(r, { status: 200, body: '{"accountId":"a","suspended":true}' }), "HTTP suspend account: status 200"],
    ["an e2e key that lists all pages", (r, q) => q.url === "/v1/artifacts?all=true" && Object.assign(r, { status: 200, body: '{"artifacts":[],"next":null}' }), "HTTP list all pages: status 200"],
    ["an e2e key that makes an account", (r, q) => q.url === "/v1/accounts" && Object.assign(r, { status: 201, body: '{"accountId":"a","keyId":"b","key":"c"}' }), "HTTP make account: status 201"],
    ["a cookie", (r) => (r.headers["set-cookie"] = "a=1"), "forbidden header"],
    ["a React shell that sends a visitor elsewhere", (r, q) => onApp(q) && q.url === "/next/pages" && (r.headers.location = "https://evil.example/"), "app react: shell without a session: header location is missing or differs"],
    ["a React shell that shows without a session", (r, q) => onApp(q) && q.url === "/next/pages" && Object.assign(r, { status: 200 }), "app react: shell without a session: status 200, want 303"],
    ["a React shell that is no route", (r, q) => onApp(q) && q.url === "/next/pages" && Object.assign(r, { status: 404 }), "app react: shell without a session: status 404, want 303"],
    ["a /_api session that answers without a session", (r, q) => onApp(q) && q.url === "/_api/session" && Object.assign(r, { status: 200 }), "app react: /_api/session without a session: status 200, want 401"],
    ["a /_api answer with a looser policy", (r, q) => onApp(q) && q.url === "/_api/pages" && (r.headers["content-security-policy"] = "default-src *"), "app react: /_api/pages without a session: header content-security-policy is missing or differs"],
    ["a /_api answer that sets a cookie", (r, q) => onApp(q) && q.url === "/_api/pages" && (r.headers["set-cookie"] = "__Host-session=x; Path=/"), "app react: /_api/pages without a session: sets a cookie"],
    ["a /_api answer with a CORS header", (r, q) => onApp(q) && q.url === "/_api/session" && (r.headers["access-control-allow-origin"] = "*"), "app react: /_api/session without a session: response carries a forbidden header"],
    ["a /_api take-down from another site that is accepted", (r, q) => onApp(q) && q.url === "/_api/pages/take-down" && q.headers.origin?.includes("elsewhere") && Object.assign(r, { status: 200 }), "app react: take-down from elsewhere: status 200, want 403"],
    ["a /_api route that takes a key", (r, q) => onApp(q) && q.url === "/_api/pages" && q.headers.authorization && Object.assign(r, { status: 200 }), "app react: a key is no session: status 200, want 403"],
    ["an app script that can be cached forever by nobody", (r, q) => onApp(q) && q.url.startsWith("/_app/assets/index") && (r.headers["cache-control"] = "no-store"), "app react: the app's script: header cache-control is missing or differs"],
    ["an app script readable by other sites", (r, q) => onApp(q) && q.url.startsWith("/_app/assets/index") && (r.headers["cross-origin-resource-policy"] = "cross-origin"), "app react: the app's script: header cross-origin-resource-policy is missing or differs"],
    ["an app script with a CORS header", (r, q) => onApp(q) && q.url.startsWith("/_app/assets/index") && (r.headers["access-control-allow-origin"] = "*"), "app react: the app's script: carries a CORS header"],
    ["an app script that is not served", (r, q) => onApp(q) && q.url.startsWith("/_app/assets/index") && Object.assign(r, { status: 404 }), "app react: the app's script: status 404, want 200"],
    ["a cookie on one API answer (the app is the only place for one)", (r, q) => q.url === "/v1/whoami" && (r.headers["set-cookie"] = "a=1"), "HTTP whoami: response carries a forbidden header"],
    ["a cookie on the app's home page", (r, q) => onApp(q) && q.url === "/" && (r.headers["set-cookie"] = "__Host-session=x; Path=/"), "app home: sets a cookie"],
    ["an app CSP that allows more", (r, q) => onApp(q) && q.url === "/" && (r.headers["content-security-policy"] = "default-src *"), "app home: header content-security-policy is missing or differs"],
    ["an app page without no-store", (r, q) => onApp(q) && q.url === "/pages" && delete r.headers["cache-control"], "app pages without a session: header cache-control is missing or differs"],
    ["an app /pages that shows without a session", (r, q) => onApp(q) && q.url === "/pages" && Object.assign(r, { status: 200 }), "app pages without a session: status 200"],
    ["an app /pages that redirects elsewhere", (r, q) => onApp(q) && q.url === "/pages" && (r.headers.location = "https://evil.example/"), "app pages without a session: header location is missing or differs"],
    ["an app take-down that works without a session", (r, q) => onApp(q) && q.url === "/pages/take-down" && Object.assign(r, { status: 303, headers: { ...r.headers, location: "/pages?done=down" } }), "app take-down without a session: status 303"],
    ["an app /keys that shows without a session", (r, q) => onApp(q) && q.url === "/keys" && q.method === "GET" && Object.assign(r, { status: 200 }), "app keys without a session: status 200"],
    ["an app key made without a session", (r, q) => onApp(q) && q.url === "/keys" && q.method === "POST" && Object.assign(r, { status: 200, body: "<pre>key</pre>" }), "app make a key without a session: status 200"],
    ["an app /account that shows without a session", (r, q) => onApp(q) && q.url === "/account" && Object.assign(r, { status: 200 }), "app account without a session: status 200"],
    ["an app add-a-way that starts without a session", (r, q) => onApp(q) && q.url === "/account/add/github" && Object.assign(r, { status: 200, body: "<h1>One moment</h1>" }), "app add a way without a session: status 200"],
    ["an app add-a-way refusal that sets a cookie", (r, q) => onApp(q) && q.url === "/account/add/github" && (r.headers["set-cookie"] = "__Host-link-bind=x; Path=/"), "app add a way without a session: sets a cookie"],
    ["an app picture that shows without a session", (r, q) => onApp(q) && q.url.startsWith("/account/picture/") && Object.assign(r, { status: 200, headers: { ...r.headers, "content-type": "image/png" }, body: "x" }), "app picture without a session: status 200"],
    ["an app picture refusal that sets a cookie", (r, q) => onApp(q) && q.url.startsWith("/account/picture/") && (r.headers["set-cookie"] = "__Host-session=x; Path=/"), "app picture without a session: sets a cookie"],
    ["an app picture that is no unknown route", (r, q) => onApp(q) && q.url.startsWith("/account/picture/") && (r.body = "<h1>Not yours</h1>"), "app picture without a session: not the answer of an unknown route"],
    ["an app picture taken without a session", (r, q) => onApp(q) && q.url === "/account/profile/picture/from/github" && Object.assign(r, { status: 303, headers: { ...r.headers, location: "/account?done=picture-saved" } }), "app use a picture without a session: status 303"],
    ["an app picture removed without a session", (r, q) => onApp(q) && q.url === "/account/profile/picture/remove" && Object.assign(r, { status: 200, body: "<h1>Done</h1>" }), "app remove a picture without a session: status 200"],
    ["an app key refusal that sets a cookie", (r, q) => onApp(q) && q.url === "/keys" && q.method === "POST" && (r.headers["set-cookie"] = "__Host-session=x; Path=/"), "app make a key without a session: sets a cookie"],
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
    ["a keyed lookup from a web page answered", (r, q) => q.headers.origin && (Object.assign(r, { status: 200 })), "HTTP lookup from a web page: status 200"],
    ["links on the old workers.dev viewer", (r) => (r.body = r.body.replaceAll(ORIGIN, OLD_ORIGIN)), "HTTP publish: unexpected response body"],
    ["a failing MCP tool", (r, q) => q.url === "/mcp" && authorized(q) && (r.body = r.body.replace('"isError":false', '"isError":true')), "MCP publish_artifact"],
    ["other bytes read back", (r, q) => q.url.endsWith("/versions/1") && (r.body = r.body.replaceAll("smoke http é", "smoke http e")), "HTTP read: html differs"],
    ["a wrong look version that publish accepts", (r, q) => q.method === "POST" && q.url === "/v1/artifacts" && r.status === 400 && r.body.includes("@speck/look") && Object.assign(r, { status: 201, body: "{}" }), "look wrong version publish: status 201, want 400"],
    ["a wrong look 0.2.0 version that publish accepts", ((seen) => (r, q) => q.method === "POST" && q.url === "/v1/artifacts" && r.status === 400 && r.body.includes("@speck/look") && ++seen === 2 && Object.assign(r, { status: 201, body: "{}" }))(0), "look 0.2.0 wrong version publish: status 201, want 400"],
    ["a failing update", (r, q) => q.method === "POST" && q.url.endsWith("/versions") && (r.status = 500), "revise: update: status 500"],
    ["no take-down route", (r, q) => q.url.endsWith("/take-down") && (r.status = 404), "take-down: status 404"],
    ["a failing image add", (r, q) => q.url.endsWith("/images") && (r.status = 500), "image: add: status 500"],
    ["a failing state change", (r, q) => q.method === "POST" && q.url.endsWith("/state") && (r.status = 500), "state: create: status 500"],
    ["a state change that is not refused from an old number", (r, q) => q.url.endsWith("/state") && r.status === 409 && Object.assign(r, { status: 200 }), "state: conflict: status 200"],
    ["a state read that forgets a change", (r, q) => q.url.endsWith("/state/read") && r.body.includes('"changes":[{') && (r.body = r.body.replace('"seq":3', '"seq":2')), "state: read after: unexpected response body"],
  ])("fails on an API with %s, without leaking secrets", async (_name, mutate, message) => {
    await expectFailure({ api: mutate }, message);
  });

  // OAuth for connectors (T-0070): what the app must answer with the flag off, then with it on.
  const atApp = (q, url, method = "GET") => onApp(q) && q.url === url && q.method === method;
  it.concurrent.each([
    ["an authorize page that exists", (r, q) => atApp(q, "/authorize") && Object.assign(r, { status: 200 }), "app oauth off: /authorize: status 200, want 404"],
    ["a token endpoint that exists", (r, q) => atApp(q, "/oauth/token", "POST") && Object.assign(r, { status: 400 }), "app oauth off: token endpoint: status 400, want 404"],
    ["a resource metadata page that exists", (r, q) => atApp(q, "/.well-known/oauth-protected-resource/mcp") && Object.assign(r, { status: 200 }), "app oauth off: /.well-known/oauth-protected-resource/mcp: status 200, want 404"],
    ["a challenge on /mcp", (r, q) => atApp(q, "/mcp", "POST") && !authorized(q) && Object.assign(r, { status: 401 }), "app oauth off: /mcp with none: status 401, want 200"],
    ["a value with colons that is let in", (r, q) => atApp(q, "/mcp", "POST") && q.headers.authorization === "Bearer x:y:z" && (r.body = r.body.replace('"isError":true', '"isError":false')), "app oauth off: /mcp with x:y:z is refused as before: unexpected response body"],
    ["a key that is refused at /mcp on the app", (r, q) => atApp(q, "/mcp", "POST") && authorized(q) && !q.headers.authorization.includes(":") && Object.assign(r, { status: 401 }), "app MCP publish with the key: status 401, want 200"],
    ["a metadata page that fails", (r, q) => atApp(q, "/.well-known/oauth-authorization-server") && Object.assign(r, { status: 500 }), "app oauth metadata: status 500, want 200 (on) or 404 (off)"],
  ])("fails with OAuth off and %s, without leaking secrets", async (_name, mutate, message) => {
    await expectFailure({ api: mutate }, message);
  });

  const challengeHeader = `Bearer resource_metadata="${APP_ORIGIN}/.well-known/oauth-protected-resource/mcp"`;
  it.concurrent.each([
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
    ["a cookie on the metadata", (r, q) => atApp(q, "/.well-known/oauth-authorization-server") && (r.headers["set-cookie"] = "a=1"), "app oauth metadata: response carries a forbidden header"],
    ["an authorize that redirects to the client", (r, q) => onApp(q) && q.url.startsWith("/authorize?") && Object.assign(r, { status: 302, headers: { ...r.headers, location: "https://smoke.invalid/cb?error=access_denied" } }), "app oauth: authorize with an unknown client: status 302, want 400"],
    ["an authorize that sets a cookie", (r, q) => onApp(q) && q.url.startsWith("/authorize?") && (r.headers["set-cookie"] = "__Host-authorize=a; Path=/"), "app oauth: authorize with an unknown client: response carries a forbidden header"],
    ["a key that is refused at /mcp on the app", (r, q) => atApp(q, "/mcp", "POST") && authorized(q) && !q.headers.authorization.includes(":") && Object.assign(r, { status: 401 }), "app MCP publish with the key: status 401, want 200"],
  ])("fails with OAuth on and %s, without leaking secrets", async (_name, mutate, message) => {
    await expectFailure({ api: mutate, on: true }, message);
  });

  it.concurrent.each([
    ["no CSP", (r) => delete r.headers["content-security-policy"], "header content-security-policy is missing or differs"],
    ["a weaker CSP", (r) => (r.headers["content-security-policy"] = r.headers["content-security-policy"].replace("connect-src https://speck.page/s/", "connect-src *")), "header content-security-policy"],
    ["a cookie", (r) => (r.headers["set-cookie"] = "a=1"), "viewer ready: response carries a forbidden header"],
    ["changed bytes", (r, q) => q.method === "GET" && (r.body += " "), "body differs"],
    ["an unknown link answering 200", (r, q) => unknown(q) && (r.status = 200), "view unknown link: status 200"],
    ["everyone allowed in robots.txt", (r, q) => q.url === "/robots.txt" && (r.body = r.body.replace("User-agent: *\nDisallow: /", "User-agent: *\nDisallow:")), "robots.txt: body differs from the expected rules"],
    ["changed SDK bytes", (r, q) => q.url.startsWith("/_sdk/@ui-sdk/") && (r.body += " "), "sdk file: body differs from the vendored file"],
    ["a changed look", (r, q) => q.url === "/_sdk/@speck/look@0.1.0/look.css" && (r.body += " "), "look look.css: body differs from the repository's file"],
    ["a changed look 0.2.0", (r, q) => q.url === "/_sdk/@speck/look@0.2.0/look.css" && (r.body += " "), "look 0.2.0 look.css: body differs from the repository's file"],
    ["a look 0.2.0 served as plain text", (r, q) => q.url === "/_sdk/@speck/look@0.2.0/look.css" && (r.headers["content-type"] = "text/plain"), "look 0.2.0 look.css: Content-Type is not text/css"],
    ["a look served as plain text", (r, q) => q.url === "/_sdk/@speck/look@0.1.0/look.css" && (r.headers["content-type"] = "text/plain"), "look look.css: Content-Type is not text/css"],
    ["a state answer a page may not read", (r, q) => q.url.startsWith("/s/") && q.method === "GET" && r.status === 200 && delete r.headers["access-control-allow-origin"], "state: guest reads: header access-control-allow-origin is missing or differs"],
    ["a state answer that allows credentials", (r, q) => q.url.startsWith("/s/") && (r.headers["access-control-allow-credentials"] = "true"), "state: unknown link over GET: response carries a forbidden header"],
    ["an unknown state link answering 200", (r, q) => q.url === `/s/${"0".repeat(26)}` && Object.assign(r, { status: 200 }), "state: unknown link over GET: status 200"],
    ["a guest write that ignores an old number", (r, q) => q.method === "POST" && q.url.startsWith("/s/") && r.status === 409 && Object.assign(r, { status: 200 }), "state: guest conflict: status 200"],
    ["a guest who may create a slot", (r, q) => q.method === "POST" && q.url.startsWith("/s/") && r.status === 404 && r.body.includes("no slot") && Object.assign(r, { status: 200, body: "{\"key\":\"made-by-guest\",\"seq\":9}" }), "state: guest creates: status 200"],
    ["a taken-down page that still shows its state", (r, q) => q.method === "GET" && q.url.startsWith("/s/") && r.status === 404 && r.body === "Not found\n" && Object.assign(r, { status: 200, headers: { ...r.headers, "content-type": "application/json" }, body: "{\"seq\":0,\"slots\":{}}" }), "state: unknown link over GET: status 200"],
    ["a page whose policy does not name /i/", (r, q) => q.method === "GET" && q.url.startsWith("/a/") && r.body.includes("smoke picture") && (r.headers["content-security-policy"] = r.headers["content-security-policy"].replace(` ${ORIGIN}/i/;`, ";")), "image: the page that shows it: header content-security-policy is missing or differs"],
    ["an image of another type", (r, q) => q.method === "GET" && q.url.startsWith("/i/") && (r.headers["content-type"] = "text/html"), "image: view: header content-type is missing or differs"],
  ])("fails on a viewer with %s, without leaking secrets", async (_name, mutate, message) => {
    await expectFailure({ view: mutate }, message);
  });

  it.concurrent.each([
    ["a wait that is never woken", (r, q) => q.headers["mcp-method"] === "tasks/get" && (r.body = r.body.replace('"status":"completed"', '"status":"working"')), "wait: check, changed: unexpected response body"],
    ["a wait that offers no task", (r, q) => q.headers["mcp-name"] === "wait_for_state" && (r.body = r.body.replace('"resultType":"task"', '"resultType":"complete"')), "wait: start: unexpected response body"],
  ])("fails on an API with %s, without leaking secrets", async (_name, mutate, message) => {
    await expectFailure({ api: mutate }, message);
  });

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

  it.concurrent("waits out two answers from the previous API and viewer", async () => {
    const seen = { api: 0, view: 0 };
    const { code, output } = await smokeAgainst(
      {
        api: (r, q) => healthz(q) && seen.api++ < 2 && (r.body = r.body.replace(VERSION, OTHER_VERSION)),
        view: (r, q) => page(q) && seen.view++ < 2 && (r.headers["cache-control"] = "no-store"),
      },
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
      { view: (r) => (r.headers["cache-control"] = "no-store") },
      "smoke: FAIL: viewer ready: no 3 responses in a row with no-transform within the 3 s stale budget",
      BUDGET,
    );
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

// A feature that is switched off is reported, not failed: a stale run must not
// look like a checked one.
describe("scripts/smoke with a feature switched off", () => {
  it.concurrent("says what it did not check, and passes, when updating, images and state are off", async () => {
    await withWorker(posthog([], () => false, () => false, () => false), async (urls) => {
      const { code, output } = await smoke(urls);
      expect(output).toContain("smoke: revise: OFF, not checked");
      expect(output).toContain("smoke: image: OFF, not checked");
      expect(output).toContain("smoke: state: OFF, not checked");
      expect(output).not.toContain("smoke: ok: revise:");
      expect(output).not.toContain("smoke: ok: image:");
      expect(output).not.toContain("smoke: ok: state:");
      expect(output).toContain("smoke: PASS");
      expect(code).toBe(0);
    });
  });
});

describe("scripts/smoke with sign-in not set up", () => {
  it.concurrent("says so, checks the rest of the app, and passes, when the client secret is missing", async () => {
    await withWorker(
      posthog(),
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
      posthog(),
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

describe("scripts/smoke with waiting switched off", () => {
  it.concurrent("says what it did not check, and passes, when only waiting is off", async () => {
    await withWorker(posthog([], () => true, () => true, () => true, () => false), async (urls) => {
      const { code, output } = await smoke(urls);
      expect(output).toContain("smoke: wait: OFF, not checked");
      expect(output).not.toContain("smoke: ok: wait:");
      expect(output).toContain("smoke: ok: state: after put-back");
      expect(output).toContain("smoke: PASS");
      expect(code).toBe(0);
    });
  });
});

describe("scripts/smoke with guest writes switched off", () => {
  it.concurrent("fails at the guest change: guest writes are on in production, so off is a failure", async () => {
    // Agent state is on, as for e2e today; the flag asked for a guest is off.
    await withWorker(posthog([], () => true, () => true, (id) => id !== "guest"), async (urls) => {
      const { code, output } = await smoke(urls);
      expect(output).toContain("smoke: ok: state: guest reads");
      expect(output).toMatch(/smoke: FAIL: state: guest change: status 404, want 200 \(attempt 5\)/);
      expect(output).not.toContain("guest writes OFF");
      expect(output).not.toContain("smoke: PASS");
      expect(code).toBe(1);
    });
  });
});

describe("feature flags in workerd with real outbound fetch", () => {
  /** Publishes a page, then gives the way to update it: the request a flag decides. */
  async function page(url, extra = {}) {
    const headers = { authorization: `Bearer ${KEY}`, "content-type": "application/json", ...extra };
    const published = await fetch(`${url}/v1/artifacts`, {
      method: "POST",
      headers,
      body: JSON.stringify({ title: "t", html: `${META}<p>x</p>` }),
    });
    const { artifactId } = await published.json();
    return (query = "") =>
      fetch(`${url}/v1/artifacts/${artifactId}/versions${query}`, {
        method: "POST",
        headers,
        body: JSON.stringify({ baseVersion: 1, html: `${META}<p>y</p>` }),
      });
  }

  it.concurrent("sends PostHog no header or field taken from the caller", async () => {
    const seen = [];
    await withWorker(posthog(seen), async ({ api: url }) => {
      const update = await page(url, {
        cookie: "session=private",
        "user-agent": "private-agent/1",
        "x-forwarded-for": "203.0.113.9",
        referer: "https://speck.page/a/abcdefghijklmnopqrstuvwxyz",
      });
      expect((await update("?link=private")).status).toBe(201);
      await update();
    });
    // One request, not repeated for the cached call, and no event capture.
    expect(seen).toHaveLength(1);
    expect(seen[0].url).toBe("https://us.i.posthog.com/flags?v=2");
    for (const name of ["authorization", "cookie", "user-agent", "x-forwarded-for", "referer", "cf-connecting-ip"]) {
      expect(seen[0].headers).not.toContain(name);
    }
    expect(seen[0].body).toEqual({
      api_key: "phc_test",
      distinct_id: "e2e",
      person_properties: { distinct_id: "e2e" },
      flag_keys_to_evaluate: ["spectral-revise"],
      geoip_disable: true,
    });
  });

  it("gives up on a slow PostHog and answers with the flag off", async () => {
    const slow = async () => {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      return Response.json({ flags: { "spectral-revise": { enabled: true } }, errorsWhileComputingFlags: false });
    };
    await withWorker(slow, async ({ api: url }) => {
      const update = await page(url);
      const started = Date.now();
      const response = await update();
      expect(response.status).toBe(404);
      expect((await response.json()).error.message).toBe("updating pages is switched off right now");
      expect(Date.now() - started).toBeLessThan(2000);
    });
  });
});

// Pictures made small (T-0085): the photo step, against the real Worker with the Images binding simulated, and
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

  it.concurrent("says it did not check, and passes, with the flag off", async () => {
    const { code, output } = await smokeAgainst({});
    expect(photoStep(output)[0]).toContain("smoke: image: made small: not checked");
    expect(output).toContain("smoke: image: small photo: not checked");
    expect(output).not.toContain("smoke: ok: image: made small");
    expect(output).toContain("smoke: PASS");
    expect(code).toBe(0);
  });

  it.concurrent("fails instead, when asked to expect it (a run after the flag is on) and nothing made the photo small", async () => {
    const { code, output } = await smokeAgainst({}, { SMOKE_EXPECT_IMAGE_SHRINK: "1" });
    expect(output).toContain("smoke: FAIL: image: made small: the photo was refused as too large");
    expect(code).toBe(1);
  });

  // The photo's add answers 5xx (a CPU limit on the Free plan, say): reported, not judged, unless the flag is expected on.
  const serverError = () => ({ api: ((seen) => (r, q) => q.url.endsWith("/images") && q.method === "POST" && ++seen === 2 && Object.assign(r, { status: 503, body: "{}" }))(0) });
  it.concurrent("reports a 5xx to the photo's add as not judged, with the status, and passes", async () => {
    const { code, output } = await smokeAgainst({ shrink: true, ...serverError() });
    expect(output).toContain("smoke: image: made small: not judged (adding the");
    expect(output).toContain("answered status 503)");
    expect(output).toContain("smoke: image: small photo: not checked");
    expect(output).toContain("smoke: PASS");
    expect(code).toBe(0);
  });
  it.concurrent("fails on that 5xx when asked to expect the shrinking", async () => {
    const { code, output } = await smokeAgainst({ shrink: true, ...serverError() }, { SMOKE_EXPECT_IMAGE_SHRINK: "1" });
    expect(output).toContain("smoke: FAIL: image: made small: adding the photo: status 503");
    expect(code).toBe(1);
  });

  // The small JPEG with GPS: the served bytes are changed to still hold it, as Images returning the source unchanged would.
  const SMALL = path("fixtures/small-photo-with-gps-800x600.jpg");
  const keepsGps = () => ({ view: ((seen) => async (r, q) => {
    if (q.url.startsWith("/i/") && r.headers["content-type"] === "image/jpeg" && ++seen === 2) r.body = (await readFile(SMALL)).toString("latin1");
  })(0) });
  it.concurrent("says the small photo is clean when the served bytes hold no GPS values", async () => {
    const { code, output } = await smokeAgainst({ shrink: true }, { SMOKE_EXPECT_IMAGE_SHRINK: "1" });
    expect(output).toMatch(/smoke: ok: image: small photo: \d+ bytes served, no GPS/);
    expect(code).toBe(0);
  });
  it.concurrent("warns, and passes, when a small JPEG comes back with its GPS values", async () => {
    const { code, output } = await smokeAgainst({ shrink: true, ...keepsGps() });
    expect(output).toContain("smoke: image: small photo: WARNING: the picture served STILL HOLDS the GPS values");
    expect(code).toBe(0);
  });
  it.concurrent("fails on that when asked to expect the shrinking", async () => {
    const { code, output } = await smokeAgainst({ shrink: true, ...keepsGps() }, { SMOKE_EXPECT_IMAGE_SHRINK: "1" });
    expect(output).toContain("smoke: FAIL: image: small photo: FAILURE: the picture served still holds the GPS values");
    expect(code).toBe(1);
  });

  // The Worker is real; one answer is changed, as a broken shrinker or viewer would give it. The viewer's picture
  // answers are those of /i/, the one for the photo is the last (the step before it served the small fake PNGs).
  const lastPicture = (change) => (r, q) => q.url.startsWith("/i/") && r.headers["content-type"] === "image/jpeg" && change(r);
  const fixtureExif = async () => {
    // The fixture's own EXIF segment, which holds the GPS data: its marker, length and body.
    const fixture = await readFile(FIXTURE);
    const at = fixture.indexOf(Buffer.from("Exif")) - 4;
    return fixture.subarray(at, at + 2 + fixture.readUInt16BE(at + 2));
  };
  it.concurrent.each([
    ["the photo as added, which is large", { view: lastPicture(async (r) => (r.body = (await readFile(FIXTURE)).toString("latin1"))) }, /smoke: FAIL: image: made small: the picture served is 4000 x 3000 pixels, over 1,600 a side/],
    ["a picture over 500,000 bytes", { view: lastPicture((r) => (r.body += "\0".repeat(500_001))) }, /smoke: FAIL: image: made small: the picture served is \d+ bytes, over 500,000/],
    ["a picture served as a PNG", { view: (r, q) => q.url.startsWith("/i/") && r.headers["content-type"] === "image/jpeg" && (r.headers["content-type"] = "image/png") }, /smoke: FAIL: image: view the photo: header content-type is missing or differs/],
    ["a small picture that still holds the GPS data", { view: lastPicture(async (r) => {
      const served = Buffer.from(r.body, "latin1");
      r.body = Buffer.concat([served.subarray(0, 2), await fixtureExif(), served.subarray(2)]).toString("latin1");
    }) }, /smoke: FAIL: image: made small: the picture served still holds GPS data/],
    ["an answer to the photo that is neither a picture's address nor the refusal", { api: ((seen) => (r, q) => q.url.endsWith("/images") && q.method === "POST" && ++seen === 2 && Object.assign(r, { status: 200 }))(0) }, /smoke: FAIL: image: add a photo: status 200, want 201/],
  ])("fails on %s", async (_name, changes, expected) => {
    const { code, output } = await smokeAgainst({ shrink: true, ...changes });
    expect(output).toMatch(expected);
    expect(output).not.toContain("smoke: PASS");
    expect(code).toBe(1);
  });
});

// Pictures by address (T-0088): the step against the real Worker with the flag on and a stand-in far host, and against
// answers that break each of its claims. The far host is the one the smoke names; the Workers have no other network.
describe("scripts/smoke: a picture by its address", () => {
  const step = (output) => output.split("\n").filter((line) => line.startsWith("smoke: ") && line.includes("image: by address"));

  it.concurrent("fetches it, shows it, and sees an IP number and http refused, with the flag on", async () => {
    const { code, output } = await smokeAgainst({ fetchOn: true }, { SMOKE_EXPECT_IMAGE_FETCH: "1" });
    expect(step(output)).toEqual([
      "smoke: ok: image: by address: add",
      "smoke: ok: image: by address: fetched from a host we do not own, stored, and served with the header set",
      "smoke: ok: image: by address: an IP number and http are refused",
    ]);
    expect(output).toContain("smoke: PASS");
    expect(code).toBe(0);
    expect(output).not.toContain("gstatic");
  });

  it.concurrent("says it did not check, and passes, with the flag off", async () => {
    const { code, output } = await smokeAgainst({});
    expect(step(output)).toEqual(["smoke: image: by address: not checked (fetching by address is off)"]);
    expect(code).toBe(0);
  });

  it.concurrent("fails with the flag off when it is expected on", async () => {
    const { code, output } = await smokeAgainst({}, { SMOKE_EXPECT_IMAGE_FETCH: "1" });
    expect(output).toContain("smoke: FAIL: image: by address: fetching by address is off, and it is expected on");
    expect(code).toBe(1);
  });

  // The far side gives no picture (it moved, or is slow): reported, not judged, and the refusals are still checked.
  const farDown = { answer: (_request, body) => (body.includes("gstatic") && body.includes("https:") ? { status: 502, headers: { "content-type": "application/json" }, body: "{}" } : undefined) };
  it.concurrent("reports a 5xx as not judged, with the status, and passes; strictly it fails", async () => {
    const lenient = await smokeAgainst({ fetchOn: true, ...farDown });
    expect(step(lenient.output)).toContain("smoke: image: by address: not judged (adding it answered status 502)");
    expect(lenient.code).toBe(0);
    const strict = await smokeAgainst({ fetchOn: true, ...farDown }, { SMOKE_EXPECT_IMAGE_FETCH: "1" });
    expect(strict.output).toContain("smoke: FAIL: image: by address: adding it answered status 502");
    expect(strict.code).toBe(1);
  });

  it.concurrent("fails when an IP-number address is not refused", async () => {
    const { code, output } = await smokeAgainst({
      fetchOn: true,
      answer: (_request, body) => (body.includes("127.0.0.1") ? { status: 201, headers: { "content-type": "application/json" }, body: '{"imageUrl":"x"}' } : undefined),
    });
    expect(output).toContain("smoke: FAIL: image: by address: refused: status 201, want 400");
    expect(code).toBe(1);
  });

  it.concurrent("fails when the refusal is not the refusal of an address", async () => {
    const { code, output } = await smokeAgainst({
      fetchOn: true,
      answer: (_request, body) => (body.includes("169.254.169.254") ? { status: 400, headers: { "content-type": "application/json" }, body: '{"error":{"code":"invalid_request","message":"could not be fetched"}}' } : undefined),
    });
    expect(output).toContain("smoke: FAIL: image: by address: refused: not the refusal of an address that may not be fetched");
    expect(code).toBe(1);
  });

  it.concurrent("fails when the picture is served as another type", async () => {
    const { code, output } = await smokeAgainst({ fetchOn: true, view: (r, q) => q.url.startsWith("/i/") && r.headers["content-type"] === "image/jpeg" && (r.headers["content-type"] = "text/html") });
    expect(output).toContain("smoke: FAIL: image: by address: view: the type is not image/png or image/jpeg");
    expect(code).toBe(1);
  });
});

// Showing a page in the chat (T-0092): the steps against the real Workers with the flag on and off, and against
// answers that break each of their claims.
describe("scripts/smoke: a page shown in the chat", () => {
  const chat = (output) => output.split("\n").filter((line) => line.startsWith("smoke: ") && line.includes("chat preview"));

  it.concurrent("shows the page, over HTTP and MCP, and no longer once it is taken down, with the flag on", async () => {
    const { code, output } = await smokeAgainst({ chatOn: true }, { SMOKE_EXPECT_CHAT_PREVIEW: "1" });
    expect(chat(output)).toEqual([
      "smoke: ok: chat preview: tools: show_page names the interface, preview_page is for the interface only, every other tool for the model alone",
      "smoke: ok: chat preview: interface: text/html;profile=mcp-app, asking for the viewer's origin and nothing else, framing with allow-scripts only",
      "smoke: ok: chat preview: show_page: the page's id, title, version and that it is live, and no html and no link",
      "smoke: ok: chat preview: preview_page: the page's html, its version, the viewer's policy, and a short text",
      "smoke: ok: chat preview: preview_page: the text of the answer does not hold the html",
      "smoke: ok: chat preview: route: the same answer as the tool",
      "smoke: ok: chat preview: route: never carries people, so a key's holder is never given a picture (T-0102)",
      "smoke: ok: chat preview: html and policy are the same over HTTP and MCP",
      "smoke: ok: chat preview: a page that never was: no such artifact",
      expect.stringMatching(/^smoke: ok: chat preview: size: 1 MiB over MCP in [0-9.]+ s \(not judged\)$/),
      expect.stringMatching(/^smoke: ok: chat preview: size: 1 MiB over HTTP in [0-9.]+ s \(not judged\)$/),
      "smoke: ok: take-down: chat preview over MCP: no such artifact",
      "smoke: ok: take-down: chat preview: show_page says the page is not live, still without html",
      "smoke: ok: take-down: chat preview: not shown, as a page that never was, over HTTP and MCP",
      "smoke: ok: take-down: chat preview after put-back: shown again, published bytes",
    ]);
    expect(output).toContain("smoke: PASS");
    expect(code).toBe(0);
  });

  it.concurrent("says it did not check the page, and passes, with the flag off; the tools and the interface are still judged", async () => {
    const { code, output } = await smokeAgainst({});
    expect(chat(output)).toEqual([
      "smoke: ok: chat preview: tools: show_page names the interface, preview_page is for the interface only, every other tool for the model alone",
      "smoke: ok: chat preview: interface: text/html;profile=mcp-app, asking for the viewer's origin and nothing else, framing with allow-scripts only",
      // One slow answer from PostHog is not a flag that is off: it is asked again, as for an update.
      "smoke: chat preview: show_page: 5 attempts",
      "smoke: ok: chat preview: preview_page, off: switched off",
      "smoke: ok: chat preview: route, off: switched off",
      "smoke: chat preview: OFF, not checked",
    ]);
    expect(code).toBe(0);
  });

  it.concurrent("fails with the flag off when it is expected on", async () => {
    const { code, output } = await smokeAgainst({}, { SMOKE_EXPECT_CHAT_PREVIEW: "1" });
    expect(output).toContain("smoke: FAIL: chat preview: showing pages in the chat is off, and it is expected on");
    expect(code).toBe(1);
  });

  const secondDownAnswer = () => {
    let gone = 0;
    // The first 404 of the route is a page that never was; the second is the taken-down page.
    return (r, q) => q.url.endsWith("/preview") && r.status === 404 && ++gone === 2 && Object.assign(r, { status: 200, body: '{"artifactId":"x","title":"t","version":1,"html":"<p>x</p>","policy":"p"}' });
  };
  it.concurrent.each([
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
      "chat preview: route: the same answer as the tool: unexpected response body",
    ],
    [
      "a route that carries people, and so a picture, to a key",
      { api: (r, q) => q.url.endsWith("/preview") && r.status === 200 && (r.body = r.body.replace(/\}$/, ',"people":[{"key":"k","name":null,"picture":"data:image/png;base64,AAAA"}]}')) },
      "chat preview: route: never carries people, so a key's holder is never given a picture (T-0102): unexpected response body",
    ],
    [
      "a taken-down page that is still shown",
      { api: secondDownAnswer() },
      "take-down: chat preview over HTTP: status 200, want 404",
    ],
    [
      "a 1 MiB page that is cut short",
      { api: (r, q) => q.url.endsWith("/preview") && r.body.length > 1_000_000 && (r.body = r.body.replace("xxxxxxxxxx", "xxxxxxxxx")) },
      "chat preview: size: route: html differs from the published bytes",
    ],
  ])("fails on %s", async (_name, mutations, message) => {
    await expectFailure({ chatOn: true, ...mutations }, message);
  });
});

// Comments on a page (T-0095): the steps against the real Workers with the flag on and off, and against answers that
// break each of their claims. The tools' visibility is judged whatever the flag says.
describe("scripts/smoke: comments on a page", () => {
  const comments = (output) => output.split("\n").filter((line) => line.startsWith("smoke: ") && /comment|resolve on a page/.test(line));

  it.concurrent("adds, replies, lists, resolves and reopens over HTTP and MCP, and writes nothing while the page is down, with the flag on", async () => {
    const { code, output } = await smokeAgainst({ commentsOn: true }, { SMOKE_EXPECT_COMMENTS: "1" });
    expect(comments(output)).toEqual([
      "smoke: ok: comments: tools: list_comments, add_comment and set_comment_resolved are for the model and the interface",
      "smoke: ok: comments: list_comments: this page has none yet",
      "smoke: ok: comments: add: thread 1, the first change",
      "smoke: ok: comments: reply: the same thread, the second change",
      "smoke: ok: comments: list: the note byte for byte, labelled e2e, the anchor as recorded",
      "smoke: ok: comments: the same listing over HTTP and MCP",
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

  it.concurrent("says it did not check the comments, and passes, with the flag off", async () => {
    const { code, output } = await smokeAgainst({});
    expect(comments(output)).toEqual([
      "smoke: ok: comments: tools: list_comments, add_comment and set_comment_resolved are for the model and the interface",
      "smoke: comments: list_comments: 5 attempts",
      "smoke: ok: comments: route, off: switched off",
      "smoke: ok: comments: add, off: switched off",
      "smoke: comments: OFF, not checked",
    ]);
    expect(code).toBe(0);
  });

  it.concurrent("fails with the flag off when it is expected on", async () => {
    const { code, output } = await smokeAgainst({}, { SMOKE_EXPECT_COMMENTS: "1" });
    expect(output).toContain("smoke: FAIL: comments: comments are off, and they are expected on");
    expect(code).toBe(1);
  });

  it.concurrent.each([
    [
      "a comment tool that only the model may call",
      {
        api: (r, q) => {
          if (q.url !== "/mcp" || !r.body.includes('"name":"add_comment"')) return;
          const [before, after] = r.body.split('"name":"add_comment"');
          r.body = before + '"name":"add_comment"' + after.replace('"visibility":["model","app"]', '"visibility":["model"]');
        },
      },
      "comments: tools: list_comments, add_comment and set_comment_resolved are for the model and the interface: unexpected response body",
    ],
    [
      "an existing tool that an interface may call",
      { api: (r, q) => q.url === "/mcp" && r.body.includes('"name":"whoami"') && (r.body = r.body.replace('"visibility":["model"]', '"visibility":["model","app"]')) },
      "chat preview: tools: show_page names the interface, preview_page is for the interface only, every other tool for the model alone: unexpected response body",
    ],
    [
      "a listing that changes the note",
      { api: (r, q) => /\/comments\?include=all$/.test(q.url) && r.status === 200 && (r.body = r.body.replace("smoke note", "smoke  note")) },
      "comments: list: HTTP and MCP differ",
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
      "take-down: comment on a page that is down: status 201, want 404",
    ],
  ])("fails on %s", async (_name, mutations, message) => {
    await expectFailure({ commentsOn: true, ...mutations }, message);
  });
});

// Who wrote a comment (T-0100, R-0017): the profiles step against the real Workers with the flag on and off, and against a listing that
// gives away more than the author's kind and name. The e2e key acts for no account, so no person's name is checked here.
describe("scripts/smoke: profiles", () => {
  const profiles = (output) => output.split("\n").filter((line) => line.startsWith("smoke: ") && /profiles/.test(line));

  it.concurrent("says who wrote each entry, with the flag on", async () => {
    const { code, output } = await smokeAgainst({ profilesOn: true }, { SMOKE_EXPECT_COMMENTS: "1", SMOKE_EXPECT_PROFILES: "1" });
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

  it.concurrent("passes with chat preview, comments and profiles all on, as e2e sees production (preview_page's answer stays as it was for a house key)", async () => {
    const { code, output } = await smokeAgainst({ profilesOn: true }, { SMOKE_EXPECT_CHAT_PREVIEW: "1", SMOKE_EXPECT_COMMENTS: "1", SMOKE_EXPECT_PROFILES: "1" });
    expect(output).toContain("smoke: ok: chat preview: preview_page: the page's html, its version, the viewer's policy, and a short text");
    // T-0102: under the same flag set, e2e (a house key, no account) gets no `people` over MCP (the exact key list above passed) and none over HTTP,
    // and the picture steps, which sign nobody in, pass too.
    expect(output).toContain("smoke: ok: chat preview: route: never carries people, so a key's holder is never given a picture (T-0102)");
    expect(output).toContain("smoke: ok: app picture without a session: the answer of an unknown route; setting and removing one refused, header set, no cookie");
    expect(output).toContain("smoke: PASS");
    expect(code).toBe(0);
  });

  it.concurrent("says it did not check, and passes, with the flag off, and checks that nothing carries an author", async () => {
    const { code, output } = await smokeAgainst({ commentsOn: true }, { SMOKE_EXPECT_COMMENTS: "1" });
    expect(profiles(output)).toEqual([
      "smoke: ok: profiles: off: no entry has an author",
      "smoke: ok: profiles: off: the app-only Save tool is not listed",
      "smoke: profiles: OFF, not checked",
    ]);
    expect(code).toBe(0);
  });

  it.concurrent("fails with the flag off when it is expected on", async () => {
    const { code, output } = await smokeAgainst({ commentsOn: true }, { SMOKE_EXPECT_COMMENTS: "1", SMOKE_EXPECT_PROFILES: "1" });
    expect(output).toContain("smoke: FAIL: profiles: profiles are off, and they are expected on");
    expect(code).toBe(1);
  });

  it.concurrent.each([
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
      "profiles: save_comment: no HTTP route: status 201, want 404",
    ],
    [
      "save_comment accepting an empty note",
      { answer: (q, body) => q.method === "POST" && q.url === "/mcp" && body.includes('"save_comment"') && body.includes('"tools/call"') ? { status: 200, headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, result: { isError: false, structuredContent: {} } }) } : undefined },
      "profiles: save_comment: an empty note is refused, as add_comment refuses it: unexpected response body",
    ],
  ])("fails on %s", async (_name, mutations, message) => {
    await expectFailure({ profilesOn: true, ...mutations }, message);
  });
});
