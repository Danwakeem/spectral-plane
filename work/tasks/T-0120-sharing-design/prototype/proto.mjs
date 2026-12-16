// T-0120 throwaway prototype: how a page that is not public could be served. Run: node proto.mjs in this folder (Playwright from the repository).
// One Node server stands for three sites, told apart by Host (Chromium maps *.localhost to 127.0.0.1; *.localhost is a
// secure context, so __Host- cookies and Sec-Fetch-* behave as on HTTPS):
//   app.localhost   = app.speck.page (session cookie __Host-session, the shell, the frame address of R-0019)
//   speck.localhost = speck.page (the viewer; in option (c) it gets a cookie of its own)
//   evil.localhost  = any other site (a chat app, a mail, an attacker)
// Every request is logged with cookie, Sec-Fetch-Site/Dest and Referer, so each scenario can say what reached which server.
import http from "node:http";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const PORT = 8091;
const APP = `http://app.localhost:${PORT}`;
const VIEW = `http://speck.localhost:${PORT}`;
const EVIL = `http://evil.localhost:${PORT}`;
const log = [];

// The app shell policy of app-react.ts plus R-0019's one directive.
const SHELL = `default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; frame-src ${APP}/_frame/`;
// The viewer's CSP constant (header-constants.ts), on the stand-in origin.
const VIEW_CSP = `sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' ${VIEW}/_sdk/; style-src 'unsafe-inline' ${VIEW}/_sdk/; img-src data: blob: ${VIEW}/_sdk/ ${VIEW}/i/; font-src data: ${VIEW}/_sdk/; media-src data: blob:; connect-src ${VIEW}/s/; form-action 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; webrtc 'block'`;
// The same with connect-src opened to the whole viewer origin: to see what the cookie does, apart from the CSP.
const VIEW_CSP_OPEN = VIEW_CSP.replace(`connect-src ${VIEW}/s/`, `connect-src ${VIEW}/`);
// R-0019 §4.2's frame policy.
const FRAME_POLICY = `sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' ${VIEW}/_sdk/; style-src 'unsafe-inline' ${VIEW}/_sdk/; img-src data: blob: ${VIEW}/_sdk/ ${VIEW}/i/; font-src data: ${VIEW}/_sdk/; media-src data: blob:; connect-src 'none'; form-action 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri ${VIEW}/; frame-ancestors 'self'`;
const VIEW_HEADERS = { "referrer-policy": "no-referrer", "cache-control": "no-store, no-transform", "cross-origin-opener-policy": "same-origin", "x-content-type-options": "nosniff" };

const TOKEN = "tok_5min_signed"; // option (b): stands for an HMAC'd, short-lived address the app mints
const html = (body, headers = {}) => ({ status: 200, headers: { "content-type": "text/html; charset=utf-8", ...headers }, body });
const notFound = { status: 404, headers: { "content-type": "text/plain" }, body: "Not found" };

// A private page's body: reports what it can see, has a picture, a link out.
const PRIVATE_PAGE = (report) => `<title>Private plan</title><p id="secret">SECRET CONTENT</p>
<img id="pic" src="${VIEW}/i/abcdefghjkmnpqrstvwxyz0123">
<a id="out" href="${EVIL}/clicked">a link out</a>
<script>
const r = { href: location.href, referrer: document.referrer, origin: self.origin };
try { r.cookie = document.cookie; } catch (e) { r.cookie = "threw " + e.name; }
${report}
document.getElementById("out").addEventListener("click", (e) => {
  if (window.LINKMODE === "post") { e.preventDefault(); parent.postMessage({ speckLink: e.currentTarget.href }, "*"); }
});
</script>`;

function route(req) {
  const host = (req.headers.host || "").split(":")[0];
  const url = new URL(req.url, `http://${req.headers.host}`);
  log.push({ host, path: url.pathname + url.search, cookie: req.headers.cookie || "", dest: req.headers["sec-fetch-dest"] || "", site: req.headers["sec-fetch-site"] || "", referer: req.headers.referer || "" });
  const cookie = req.headers.cookie || "";
  if (host === "app.localhost") {
    if (url.pathname === "/login") return { status: 200, headers: { "set-cookie": `__Host-session=${url.searchParams.get("who")}; Secure; HttpOnly; SameSite=Strict; Path=/`, "content-type": "text/plain" }, body: "ok" };
    if (url.pathname === "/parent.js") return { status: 200, headers: { "content-type": "text/javascript" }, body: `
window.results = { messages: [], opened: [] };
window.addEventListener("message", (e) => {
  const f = document.querySelector("iframe");
  if (!f || e.source !== f.contentWindow) return;
  window.results.messages.push(e.data);
  if (e.data && e.data.speckLink) {
    // Variant 1: open at once, on whatever activation the frame's click lent us.
    if (location.search.includes("direct")) { const w = window.open(e.data.speckLink, "_blank", "noopener,noreferrer"); window.results.opened.push("direct:" + (w === null ? "null (noopener)" : "window")); }
    // Variant 2: show the address as text and a button; the person's own click in the app opens it.
    const b = document.getElementById("go"); b.textContent = "Open " + e.data.speckLink; b.dataset.href = e.data.speckLink; b.hidden = false;
  }
});
document.getElementById("go").addEventListener("click", (e) => { window.open(e.currentTarget.dataset.href, "_blank", "noopener,noreferrer"); window.results.opened.push("button"); });
` };
    // (a) the page address in the app: only for a session that may view the page; one answer for everything else.
    if (url.pathname === "/p/018f0000-0000-7000-8000-000000000001") {
      if (!cookie.includes("__Host-session=")) return { status: 303, headers: { location: "/" }, body: "" };
      if (!cookie.includes("__Host-session=alice")) return notFound; // signed in, no grant: the unknown-page answer
      return html(`<!doctype html><title>Speck</title><button id="go" hidden></button><iframe sandbox="allow-scripts" allow="" referrerpolicy="no-referrer" style="width:600px;height:300px" src="/_frame/pages/018f0000-0000-7000-8000-000000000001?${url.search.slice(1)}"></iframe><script src="/parent.js"></script>`, { "content-security-policy": SHELL });
    }
    if (url.pathname.startsWith("/_frame/pages/")) {
      if (req.headers["sec-fetch-dest"] !== "iframe" || req.headers["sec-fetch-site"] !== "same-origin" || !cookie.includes("__Host-session=alice")) return notFound;
      const mode = url.searchParams.has("post") ? `window.LINKMODE="post";` : "";
      return html(`<!DOCTYPE html><base href="${VIEW}/"><meta name="referrer" content="no-referrer"><script>${mode}</script>` + PRIVATE_PAGE(`parent.postMessage({ report: r }, "*");`), { "content-security-policy": FRAME_POLICY, "cache-control": "no-store, no-transform", "referrer-policy": "no-referrer" });
    }
    return notFound;
  }
  if (host === "speck.localhost") {
    if (url.pathname === "/set-viewer-cookie") {
      const ss = url.searchParams.get("ss") || "Lax";
      return { status: 200, headers: { "set-cookie": `__Host-v=viewer-session; Secure; HttpOnly; SameSite=${ss}; Path=/`, "content-type": "text/plain" }, body: "ok" };
    }
    if (url.pathname.startsWith("/i/")) return { status: 200, headers: { "content-type": "image/png", ...VIEW_HEADERS }, body: Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000" + "1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082", "hex") };
    if (url.pathname === "/report") return { status: 204, headers: {}, body: "" };
    // (b) a signed, short-lived address: the token is the authority.
    if (url.pathname === "/a/privatelinkid000000000000a") {
      if (url.searchParams.get("t") === TOKEN) return html(PRIVATE_PAGE(`window.__r = r;`), { "content-security-policy": VIEW_CSP, ...VIEW_HEADERS });
      // (c) a session on the viewer's origin.
      if (cookie.includes("__Host-v=viewer-session")) return html(PRIVATE_PAGE(`window.__r = r;`), { "content-security-policy": VIEW_CSP, ...VIEW_HEADERS });
      return notFound;
    }
    // A hostile public page on the viewer: what can it do with the viewer's own cookie, if there is one?
    if (url.pathname === "/a/hostilepublic0000000000000") {
      const open = url.searchParams.has("open");
      return html(`<p>public</p><script>
const r = {};
try { r.cookie = document.cookie; } catch (e) { r.cookie = "threw " + e.name; }
fetch("${VIEW}/a/privatelinkid000000000000a", { credentials: "include" }).then((x) => x.text().then((t) => (r.fetch = x.status + " " + t.slice(0, 40))), (e) => (r.fetch = "failed " + e.name)).then(() => { window.__r = r; ${url.searchParams.has("nav") ? `location.href = "${VIEW}/a/privatelinkid000000000000a";` : ""} });
</script>`, { "content-security-policy": open ? VIEW_CSP_OPEN : VIEW_CSP, ...VIEW_HEADERS });
    }
    return notFound;
  }
  if (host === "evil.localhost") {
    if (url.pathname === "/linker") return html(`<a id="l" href="${VIEW}/a/privatelinkid000000000000a">your page</a><a id="t" href="${VIEW}/a/privatelinkid000000000000a?t=${TOKEN}">token link</a>`);
    if (url.pathname === "/opener") return html(`<script>window.w = window.open("${VIEW}/a/privatelinkid000000000000a");</script>`);
    return html("<p>elsewhere</p>");
  }
  return notFound;
}

const server = http.createServer((req, res) => { req.resume(); req.on("end", () => { const o = route(req); res.writeHead(o.status, o.headers); res.end(o.body); }); });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await chromium.launch({ args: ["--host-resolver-rules=MAP *.localhost 127.0.0.1"], ignoreDefaultArgs: ["--disable-popup-blocking"] }) // Playwright turns the popup blocker off by default; a person's browser has it on;
console.log("Chromium", browser.version());
const since = (n, f = () => true) => log.slice(n).filter(f).map((l) => `${l.host}${l.path} cookie=${l.cookie ? "yes(" + l.cookie + ")" : "no"} dest=${l.dest} site=${l.site} referer=${l.referer || "-"}`);
const say = (name, v) => console.log(`\n## ${name}\n` + (Array.isArray(v) ? v.join("\n") : JSON.stringify(v, null, 1)));

// ---------- (a) the page in the app ----------
{
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  await p.goto(APP + "/login?who=alice");
  let n = log.length;
  await p.goto(APP + "/p/018f0000-0000-7000-8000-000000000001");
  await p.waitForFunction(() => window.results && window.results.messages.length > 0, null, { timeout: 3000 }).catch(() => {});
  await p.waitForLoadState("networkidle");
  say("a1: Alice (has a grant) opens the page address in the app; what the framed page sees, and the requests", { frameReport: await p.evaluate(() => window.results.messages), requests: since(n) });
  const imgOk = await p.frames()[1].evaluate(() => { const i = document.getElementById("pic"); return i.complete && i.naturalWidth > 0; }).catch((e) => "err " + e.message);
  say("a1b: the picture at the viewer's /i/ drew inside the frame", imgOk);

  // a2: a click on a link out in the frame (today's frame: navigation refused by the shell's frame-src)
  n = log.length;
  await p.frames()[1].click("#out").catch((e) => console.log("click err", e.message));
  await p.waitForTimeout(800);
  say("a2: person clicks a link out, frame handles it itself (requests that reached evil)", since(n, (l) => l.host === "evil.localhost"));

  // a3: link out turned into a message; the app opens at once on the click's activation (variant 1)
  const p3 = await ctx.newPage();
  await p3.goto(APP + "/p/018f0000-0000-7000-8000-000000000001?post&direct");
  await p3.waitForFunction(() => window.results && window.results.messages.length > 0, null, { timeout: 3000 }).catch(() => {});
  const pops = [];
  ctx.on("page", (pg) => pops.push(pg));
  n = log.length;
  await p3.frames()[1].click("#out");
  await p3.waitForTimeout(800);
  say("a3: link out posted to the app, app calls window.open at once", { opened: await p3.evaluate(() => window.results.opened), newTabs: pops.length, evilRequests: since(n, (l) => l.host === "evil.localhost") });

  // a4: the frame posts {speckLink} with no click at all (a hostile page), app opens at once
  pops.length = 0;
  await p3.waitForTimeout(6000); // past Chromium's transient activation (5 s), so no click lends it
  await p3.frames()[1].evaluate(() => parent.postMessage({ speckLink: "http://evil.localhost:8091/unprompted" }, "*"));
  await p3.waitForTimeout(800);
  say("a4: frame posts a link with no click, 6 s after any click; app tries window.open at once", { opened: await p3.evaluate(() => window.results.opened), newTabs: pops.length });

  // a5: variant 2: the person presses the app's own button showing the address
  pops.length = 0; n = log.length;
  await p3.click("#go");
  await p3.waitForTimeout(800);
  say("a5: person presses the app's own Open button", { button: await p3.textContent("#go"), newTabs: pops.length, evilRequests: since(n, (l) => l.host === "evil.localhost") });
  await ctx.close();
}
// a6: signed in as Bob (no grant), and not signed in at all, and a link-preview bot (Node fetch, no cookie)
{
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  await p.goto(APP + "/login?who=bob");
  const r1 = await p.goto(APP + "/p/018f0000-0000-7000-8000-000000000001");
  const t1 = await r1.text();
  const r2 = await p.goto(APP + "/p/018f0000-0000-7000-8000-00000000ffff");
  const bob = [r1.status(), t1, r2.status(), await r2.text()];
  const bot = await new Promise((res) => http.get({ host: "127.0.0.1", port: PORT, path: "/p/018f0000-0000-7000-8000-000000000001", headers: { host: `app.localhost:${PORT}`, "user-agent": "Slackbot-LinkExpanding 1.0" } }, (r) => { r.resume(); res([r.statusCode, r.headers.location]); }));
  say("a6: Bob (no grant) on the page and on an unknown id; a bot with no session", { bobPage: bob.slice(0, 2), bobUnknown: bob.slice(2), bot });
  await ctx.close();
}

// ---------- (b) a signed, short-lived address on the viewer ----------
{
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  await p.goto(`${VIEW}/a/privatelinkid000000000000a?t=${TOKEN}`);
  say("b1: what the page itself can read at a signed address", await p.evaluate(() => window.__r));
  let n = log.length;
  await p.click("#out");
  await p.waitForLoadState();
  say("b2: person follows the page's link out: what evil receives", since(n, (l) => l.host === "evil.localhost"));
  // b3: the address bar, copied and pasted into another browser (a different person, no session anywhere)
  const other = await browser.newContext();
  const q = await other.newPage();
  const r = await q.goto(`${VIEW}/a/privatelinkid000000000000a?t=${TOKEN}`);
  say("b3: the copied signed address opened by someone else, while it is valid", [r.status(), (await q.textContent("#secret").catch(() => "none"))]);
  // b4: a link to it clicked on another site
  n = log.length;
  const e = await other.newPage();
  await e.goto(EVIL + "/linker");
  await e.click("#t");
  await e.waitForLoadState();
  say("b4: the signed address clicked from another site", { status: (await e.textContent("body")).includes("SECRET") ? "page shown" : "not shown", requests: since(n, (l) => l.host === "speck.localhost") });
  await ctx.close(); await other.close();
}

// ---------- (c) a session on the viewer's origin ----------
for (const ss of ["Lax", "Strict"]) {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  await p.goto(`${VIEW}/set-viewer-cookie?ss=${ss}`);
  let n = log.length;
  const direct = await p.goto(`${VIEW}/a/privatelinkid000000000000a`);
  say(`c1 (${ss}): typed address, viewer cookie set`, [direct.status(), since(n)]);
  n = log.length;
  await p.goto(EVIL + "/linker");
  await p.click("#l");
  await p.waitForLoadState();
  say(`c2 (${ss}): link to the private page clicked on another site (a chat, a mail)`, { shown: (await p.content()).includes("SECRET"), requests: since(n, (l) => l.host === "speck.localhost") });
  for (const variant of ["", "?open"]) {
    n = log.length;
    await p.goto(`${VIEW}/a/hostilepublic0000000000000${variant}`);
    await p.waitForFunction(() => window.__r, null, { timeout: 3000 }).catch(() => {});
    say(`c3 (${ss}${variant ? ", connect-src opened to the whole viewer" : ""}): a hostile public page on the same viewer fetches the private page`, { r: await p.evaluate(() => window.__r), requests: since(n, (l) => l.path.includes("privatelink")) });
  }
  n = log.length;
  await p.goto(`${VIEW}/a/hostilepublic0000000000000?nav`);
  await p.waitForURL(/privatelink/, { timeout: 3000 }).catch(() => {});
  await p.waitForLoadState();
  say(`c4 (${ss}): a hostile public page navigates itself to the private page`, { url: p.url(), shown: (await p.content()).includes("SECRET"), requests: since(n, (l) => l.path.includes("privatelink")) });
  n = log.length;
  await p.goto(EVIL + "/opener");
  await p.waitForTimeout(1200);
  const opened = await p.evaluate(() => { try { return { closed: window.w ? window.w.closed : "no window", canRead: (() => { try { return window.w.document.body.innerText; } catch (e) { return "threw " + e.name; } })() }; } catch (e) { return "threw " + e.message; } });
  say(`c5 (${ss}): another site opens the private page in a window it holds`, { opened, requests: since(n, (l) => l.path.includes("privatelink")) });
  await ctx.close();
}

await browser.close();
server.close();
