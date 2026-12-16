// R-0003 §7 Task B criterion 3: what artifact script can do in Chromium, against
// both Workers under local 'npm run dev'. Every blocked channel also runs from a
// control page (the same HTML without the viewer's headers), so that "nothing
// reached the sink" cannot pass because the attempt itself was broken.
import { createSocket } from "node:dgram";
import { createServer } from "node:http";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { freePort, startStack } from "./stack.mjs";

const PROBE_PATH = "/v1/artifacts/00000000-0000-7000-8000-000000000000";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const listen = async (server) => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${server.address().port}`;
};

// Each channel is script run when the guest clicks, with `sink` its own URL.
const CHANNELS = {
  fetch: `fetch(sink, { mode: "no-cors" }).catch(() => {})`,
  xhr: `const r = new XMLHttpRequest(); r.open("GET", sink); r.send()`,
  websocket: `new WebSocket(sink.replace("http:", "ws:"))`,
  eventsource: `new EventSource(sink)`,
  beacon: `navigator.sendBeacon(sink, "data")`,
  ping: `const a = element("a", { href: "#followed", ping: sink, textContent: "x" }); a.click()`,
  form: `element("form", { action: sink, method: "post" }).submit()`,
  "window-open": `window.open(sink)`,
  "target-blank": `element("a", { href: sink, target: "_blank", textContent: "x" }).click()`,
  iframe: `element("iframe", { src: sink })`,
  worker: `new Worker(URL.createObjectURL(new Blob(["fetch(" + JSON.stringify(sink) + ", { mode: 'no-cors' })"])))`,
  img: `element("img", { src: sink })`,
  script: `element("script", { src: sink })`,
  stylesheet: `element("link", { rel: "stylesheet", href: sink })`,
};

/** One artifact for every probe; the URL fragment picks which. */
function artifact({ sink, stun, api, state }) {
  const channels = Object.entries(CHANNELS)
    .map(([name, code]) => `${JSON.stringify(name)}: (sink) => { ${code} }`)
    .join(",\n");
  return `<!doctype html><meta charset="utf-8"><title>artifact</title><body><button id="go">go</button><script>
function element(tag, properties) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(properties)) node.setAttribute(name, value);
  if (properties.textContent) node.textContent = properties.textContent;
  document.body.append(node);
  return node;
}
function attempt(f) { try { f(); return "ok"; } catch (error) { return error.name; } }
const channels = {
${channels}
};
// The page's own address for its state: the last part of its own path is its link id (R-0007 §4.2).
const linkId = location.pathname.split("/").pop();
const STATE = ${JSON.stringify(state)};
const asText = async (response) => response.status + " " + response.headers.get("content-type") + " " + (await response.text());
const blocked = async (url, init) => {
  try {
    await fetch(url, init);
    return "reached";
  } catch (error) {
    return "blocked " + error.name;
  }
};
const probes = {
  "state-read": async () => asText(await fetch(STATE + "/s/" + linkId)),
  "state-write": async () => asText(await fetch(STATE + "/s/" + linkId, { method: "POST", body: JSON.stringify({ key: "k", value: 1, baseSeq: 1 }) })),
  "state-with-cookies": async () => blocked(STATE + "/s/" + linkId, { credentials: "include" }),
  "other-page": () => blocked(STATE + "/a/" + linkId),
  "sibling-path": () => blocked(STATE + "/sx/" + linkId),
  "no-trailing-slash": () => blocked(STATE + "/s"),
  "dot-segments": () => blocked(STATE + "/s/../a/" + linkId),
  "encoded-dots": () => blocked(STATE + "/s/%2e%2e/a/" + linkId),
  "api-path": () => blocked(${JSON.stringify(api + PROBE_PATH)}),
  "api-post": () => blocked(${JSON.stringify(api + PROBE_PATH)}, { method: "POST", body: "{}" }),
  storage: () => "cookie-write:" + attempt(() => { document.cookie = "own=1"; }) +
    " cookie-read:" + attempt(() => document.cookie) +
    " localStorage:" + attempt(() => localStorage.setItem("k", "v")),
  g1: () => { attempt(() => { document.cookie = "probe=1; path=/"; }); location = ${JSON.stringify(api + PROBE_PATH)}; },
  "worker-start": () => new Promise((resolve) => {
    setTimeout(() => resolve("worker:silent"), 1500);
    try {
      const worker = new Worker(URL.createObjectURL(new Blob(["postMessage(1)"])));
      worker.onmessage = () => resolve("worker:started");
      worker.onerror = () => resolve("worker:blocked");
    } catch (error) {
      resolve("worker:blocked");
    }
  }),
  location: () => { location = ${JSON.stringify(sink + "/navigate-location?data=secret")}; },
  "meta-refresh": () => { element("meta", { "http-equiv": "refresh", content: "0; url=" + ${JSON.stringify(sink + "/navigate-meta?data=secret")} }); },
  webrtc: async () => {
    const peer = new RTCPeerConnection({ iceServers: [{ urls: ${JSON.stringify(stun)} }] });
    peer.createDataChannel("out");
    await peer.setLocalDescription(await peer.createOffer());
    return "offered";
  },
};
document.getElementById("go").addEventListener("click", async () => {
  const name = location.hash.slice(1);
  let result;
  try {
    result = channels[name] ? channels[name](${JSON.stringify(sink + "/")} + name) : await probes[name]();
  } catch (error) {
    result = "threw " + error.name;
  }
  document.title = "ran " + (result ?? "");
});
</script>`;
}

let stack;
let stateProxy;
const stateHits = [];
let browser;
let viewUrl;
let controlUrl;
let proxy;
const servers = [];
const hits = [];
const probes = [];
let stunPackets = 0;

beforeAll(async () => {
  // Records every request, including WebSocket upgrades.
  const sink = createServer((request, response) => {
    hits.push(request.url);
    response.writeHead(200, { "Access-Control-Allow-Origin": "*", "Content-Type": "text/plain" }).end("sink");
  });
  sink.on("upgrade", (request, socket) => {
    hits.push(request.url);
    socket.destroy();
  });
  const stunSink = createSocket("udp4");
  stunSink.on("message", () => stunPackets++);
  await new Promise((resolve) => stunSink.bind(0, "127.0.0.1", resolve));

  // Stands in front of the viewer for /s/ and records every request that arrives, with its headers.
  // The viewer's CSP names this origin, so that it is the address a page may call.
  const statePort = await freePort();
  stateProxy = `http://127.0.0.1:${statePort}`;
  const stateServer = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const headers = { ...request.headers };
    delete headers.host;
    delete headers.connection;
    delete headers["content-length"];
    const upstream = await fetch(stack.view + request.url, {
      method: request.method,
      headers,
      body: ["GET", "HEAD"].includes(request.method) ? undefined : Buffer.concat(chunks),
      redirect: "manual",
    });
    stateHits.push({ url: request.url, method: request.method, headers: request.headers, status: upstream.status });
    const answer = Object.fromEntries([...upstream.headers].filter(([name]) => !["content-encoding", "content-length", "transfer-encoding", "connection"].includes(name)));
    response.writeHead(upstream.status, answer).end(Buffer.from(await upstream.arrayBuffer()));
  });
  await new Promise((resolve) => stateServer.listen(statePort, "127.0.0.1", resolve));
  servers.push(stateServer);
  stack = await startStack({ artifactOrigin: stateProxy });

  // Stands in front of the API and records what arrives and how it answered (G1).
  const recorder = createServer(async (request, response) => {
    const headers = { ...request.headers };
    delete headers.host;
    delete headers.connection;
    const upstream = await fetch(stack.api + request.url, { headers });
    probes.push({ url: request.url, method: request.method, headers: request.headers, status: upstream.status });
    response.writeHead(upstream.status, { "Content-Type": "text/plain" }).end(await upstream.text());
  });
  proxy = await listen(recorder);

  const html = artifact({ sink: await listen(sink), stun: `stun:127.0.0.1:${stunSink.address().port}`, api: proxy, state: stateProxy });
  const control = createServer((_request, response) =>
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(html),
  );
  controlUrl = await listen(control);
  viewUrl = await stack.publish(html);
  servers.push(sink, recorder, control, stunSink);
  browser = await chromium.launch();
}, 120_000);

afterAll(async () => {
  await browser?.close();
  for (const server of servers) {
    server.closeAllConnections?.();
    server.close();
  }
  await stack?.stop();
});

/** Opens `url#name` as a fresh guest, clicks, runs `check`, and closes everything. */
async function visit(url, name, check) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const response = await page.goto(`${url}#${name}`);
    expect(response.status()).toBe(200);
    await page.click("#go");
    return await check(page, context, response);
  } finally {
    await context.close();
  }
}

async function until(condition, what) {
  const deadline = Date.now() + 8000;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error(`never happened: ${what}`);
    await sleep(25);
  }
}

const reached = (name) => hits.filter((url) => url.split("?")[0] === `/${name}`).length;
const ran = (page) => page.waitForFunction(() => document.title.startsWith("ran"));

describe("criterion 3(a): blocked channels (G3)", () => {
  it.each(Object.keys(CHANNELS))("%s reaches the sink without the headers and not with them", async (name) => {
    hits.length = 0;
    await visit(controlUrl, name, () => until(() => reached(name) > 0, `${name} from the control page`));
    // Let a late control request land before the log is cleared.
    await sleep(200);
    hits.length = 0;
    await visit(viewUrl, name, async (page, context, response) => {
      expect(response.headers()["content-security-policy"]).toContain("sandbox allow-scripts");
      await ran(page);
      await sleep(700);
      expect(context.pages(), "no popup").toHaveLength(1);
    });
    expect(hits).toEqual([]);
  });

  // A blob worker inherits connect-src, so "no request" alone would not show
  // that worker-src itself still blocks it.
  it.each([
    ["starts without the headers", () => controlUrl, "ran worker:started"],
    ["never starts with them", () => viewUrl, "ran worker:blocked"],
  ])("a worker %s", async (_name, url, title) => {
    await visit(url(), "worker-start", async (page) => {
      await ran(page);
      expect(await page.title()).toBe(title);
    });
  });
});

describe("criterion 3(b): no cookies or storage (G2)", () => {
  const title = (url) =>
    visit(url, "storage", async (page, context) => {
      await ran(page);
      return { title: await page.title(), cookies: (await context.cookies()).map((c) => c.name) };
    });

  it("document.cookie and localStorage work in the control page", async () => {
    expect(await title(controlUrl)).toEqual({
      title: "ran cookie-write:ok cookie-read:ok localStorage:ok",
      cookies: ["own"],
    });
  });

  it("document.cookie and localStorage throw in an artifact, and no cookie exists", async () => {
    expect(await title(viewUrl)).toEqual({
      title: "ran cookie-write:SecurityError cookie-read:SecurityError localStorage:SecurityError",
      cookies: [],
    });
  });
});

describe("criterion 3(c): a navigation to the API arrives anonymous (G1)", () => {
  async function probe(url) {
    probes.length = 0;
    await visit(url, "g1", () => until(() => probes.some((p) => p.url === PROBE_PATH), "the probe"));
    return probes.find((p) => p.url === PROBE_PATH);
  }

  it("the recorder sees a cookie when the page could set one (control)", async () => {
    expect((await probe(controlUrl)).headers.cookie).toBe("probe=1");
  });

  it("from an artifact: no Authorization, no Cookie, and 401", async () => {
    const arrived = await probe(viewUrl);
    expect(arrived.method).toBe("GET");
    expect(arrived.headers.authorization).toBeUndefined();
    expect(arrived.headers.cookie).toBeUndefined();
    expect(arrived.headers.referer).toBeUndefined();
    expect(arrived.status).toBe(401);
  });
});

// Pinned residuals (R-0003 §1.5): these assert what the browser does today, so
// that a change is noticed. They are not guarantees.
describe("criterion 3(d), pinned residual N4", () => {
  it("webrtc 'block' is NOT enforced: an artifact's data-channel offer sends STUN to the sink", async () => {
    stunPackets = 0;
    await visit(viewUrl, "webrtc", async (page) => {
      await ran(page);
      expect(await page.title()).toBe("ran offered");
      await until(() => stunPackets > 0, "a STUN packet (webrtc may now be blocked: update R-0003 N4)");
    });
  });
});

describe("criterion 3(e), pinned residual N1", () => {
  it.each([
    ["a script location change DOES reach the sink", "location", "navigate-location"],
    ["a meta refresh DOES reach the sink", "meta-refresh", "navigate-meta"],
  ])("%s", async (_title, probe, path) => {
    hits.length = 0;
    await visit(viewUrl, probe, () => until(() => reached(path) > 0, path));
    expect(hits).toContain(`/${path}?data=secret`);
  });
});

// R-0007 §5: the one address a page may now call. Everything else stays shut, and what arrives there
// carries no cookie, no key and no referrer. Chromium only: it is the only browser installed here.
describe("criterion 3(f): state requests (R-0007 §5)", () => {
  const LINK = /^[0-9a-hjkmnp-tv-z]{26}$/;
  const idOf = (url) => new URL(url).pathname.split("/").pop();

  /** Runs a probe as a guest of `url`; the answer is the title, and what the state address and the API saw. */
  async function probe(url, name, { cookie = false } = {}) {
    stateHits.length = 0;
    probes.length = 0;
    return visit(url, name, async (page, context) => {
      await ran(page);
      await sleep(300);
      return { title: await page.title(), state: [...stateHits], api: [...probes], cookies: await context.cookies() };
    });
  }
  async function seeded(url, name) {
    stateHits.length = 0;
    const context = await browser.newContext();
    try {
      await context.addCookies([{ name: "session", value: "secret", url: "http://127.0.0.1/" }]);
      const page = await context.newPage();
      await page.goto(`${url}#${name}`);
      await page.click("#go");
      await ran(page);
      await sleep(300);
      return { title: await page.title(), state: [...stateHits] };
    } finally {
      await context.close();
    }
  }

  it("a page reads its own state, and the answer is readable", async () => {
    const seen = await probe(viewUrl, "state-read");
    expect(seen.title).toBe('ran 200 application/json {"seq":0,"visitorsCanChange":false,"slots":{}}');
    expect(seen.state).toHaveLength(1);
    expect(seen.state[0]).toMatchObject({ method: "GET", status: 200 });
    expect(seen.state[0].url).toBe(`/s/${idOf(viewUrl)}`);
  });

  it("a request to /s/ carries no cookie, no key, no referrer; its origin is null", async () => {
    const seen = await seeded(viewUrl, "state-read");
    expect(seen.title).toMatch(/^ran 200 /);
    const { headers } = seen.state[0];
    expect(headers.cookie).toBeUndefined();
    expect(headers.authorization).toBeUndefined();
    expect(headers.referer).toBeUndefined();
    expect(headers.origin).toBe("null");
    // The same cookie goes along when the page may send it: the recorder can see one.
    const control = await seeded(controlUrl, "state-with-cookies");
    expect(control.state[0].headers.cookie).toBe("session=secret");
  });

  it("a write is a plain request: sent without a preliminary one, and answered", async () => {
    const seen = await probe(viewUrl, "state-write");
    // This page's owner has not allowed visitors to change its data (T-0148), so the viewer says 403 "refused"; what matters is that it arrived and was readable.
    expect(seen.title).toMatch(/^ran 403 application\/json .*"refused"/);
    expect(seen.state.map((h) => h.method)).toEqual(["POST"]);
    expect(seen.state[0].headers["content-type"]).toBe("text/plain;charset=UTF-8");
  });

  it.each([
    ["another page of the viewer", "other-page"],
    ["a sibling path", "sibling-path"],
    ["the address without its slash", "no-trailing-slash"],
    ["a dot segment out of /s/", "dot-segments"],
    ["an encoded dot segment out of /s/", "encoded-dots"],
  ])("a page cannot reach %s: no request is sent", async (_what, name) => {
    const seen = await probe(viewUrl, name);
    expect(seen.title).toMatch(/^ran blocked /);
    expect(seen.state).toEqual([]);
  });

  it.each(["api-path", "api-post"])("a page cannot reach the API (%s)", async (name) => {
    const seen = await probe(viewUrl, name);
    expect(seen.title).toMatch(/^ran blocked /);
    expect(seen.api).toEqual([]);
    expect(seen.state).toEqual([]);
  });

  it("the control page, without the viewer's headers, reaches the same addresses", async () => {
    for (const name of ["other-page", "sibling-path", "api-path"]) {
      const seen = await probe(controlUrl, name);
      expect(seen.title, name).toMatch(/^ran (reached|blocked TypeError)/);
    }
    const reached = await probe(controlUrl, "api-path");
    expect(reached.api.length + (await probe(controlUrl, "other-page")).state.length).toBeGreaterThan(0);
  });
});

describe("the published page", () => {
  it("renders the published bytes", async () => {
    const url = await stack.publish('<!doctype html><meta charset="utf-8"><p id="p">héllo 👋</p><script>p.textContent += " + script"</script>');
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      await page.goto(url);
      expect(await page.textContent("#p")).toBe("héllo 👋 + script");
    } finally {
      await context.close();
    }
  });
});
