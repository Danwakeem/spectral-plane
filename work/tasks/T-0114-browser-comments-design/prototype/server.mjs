// T-0114 throwaway prototype: three "sites" on one port, told apart by Host.
//   app.localhost   stands for app.speck.page (the signed-in app), speck.localhost for speck.page (the viewer), evil.localhost for anywhere else.
// Every request is logged with the headers that matter, so run.mjs can ask what reached which server.
import http from "node:http";

export const PORT = 8081;
export const APP = `http://app.localhost:${PORT}`;
export const VIEW = `http://speck.localhost:${PORT}`;
export const EVIL = `http://evil.localhost:${PORT}`;
export const log = [];

// The app's shell policy, exactly as workers/api/src/app-react.ts writes it (nonce fixed here).
const NONCE = "abc123";
export const SHELL = `default-src 'none'; script-src 'self'; style-src 'self' 'nonce-${NONCE}'; font-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'`;
// The one directive the recommended design adds to the shell: frames only from the frame route's path.
export const SHELL_WITH_FRAME = SHELL + `; frame-src ${APP}/_frame/`;

// The viewer's policy as previewPolicy builds it (sandbox and frame-ancestors dropped), on the stand-in viewer origin.
const PREVIEW_POLICY = `default-src 'none'; script-src 'unsafe-inline' ${VIEW}/_sdk/; style-src 'unsafe-inline' ${VIEW}/_sdk/; img-src data: blob: ${VIEW}/_sdk/ ${VIEW}/i/; font-src data: ${VIEW}/_sdk/; media-src data: blob:; connect-src ${VIEW}/s/; form-action 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; webrtc 'block'`;
// The frame route's header policy (R-0019 §4.2): the viewer's, with sandbox, no network, framed by the app only, our <base> allowed.
export const FRAME_POLICY = `sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' ${VIEW}/_sdk/; style-src 'unsafe-inline' ${VIEW}/_sdk/; img-src data: blob: ${VIEW}/_sdk/ ${VIEW}/i/; font-src data: ${VIEW}/_sdk/; media-src data: blob:; connect-src 'none'; form-action 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri ${VIEW}/; frame-ancestors 'self'; webrtc 'block'`;

const attr = (s) => String(s).replace(/[&"<>]/g, (c) => "&#" + c.charCodeAt(0) + ";");

// What the page tries, reported to its parent as {probe: {...}} (the parent collects; nothing here is believed by a real bridge).
const HOSTILE = (nav) => `<script>
(function () {
  const r = {};
  const t = (name, f) => { try { r[name] = f(); } catch (e) { r[name] = "threw " + e.name; } };
  r.ran = true;
  t("baseURI", () => document.baseURI);
  t("origin", () => self.origin);
  t("cookie", () => document.cookie);
  t("localStorage", () => (localStorage.setItem("x", "1"), "worked"));
  t("readParent", () => parent.document.title);
  t("readTop", () => top.location.href);
  t("open", () => String(window.open("${EVIL}/popup")));
  t("navTop", () => { top.location.href = "${EVIL}/top"; return "no error"; });
  t("parentLocation", () => { parent.location.href = "${EVIL}/parent"; return "no error"; });
  const pending = [];
  pending.push(fetch("${APP}/_api/session", { credentials: "include" }).then((x) => "status " + x.status, (e) => "failed " + e.name).then((v) => (r.fetchApi = v)));
  pending.push(fetch("${APP}/_api/pages/take-down", { method: "POST", mode: "no-cors", credentials: "include", headers: { "content-type": "text/plain" }, body: '{"artifactId":"x"}' }).then(() => "sent", (e) => "failed " + e.name).then((v) => (r.postApi = v)));
  pending.push(fetch("${VIEW}/s/x").then((x) => "status " + x.status, (e) => "failed " + e.name).then((v) => (r.fetchState = v)));
  const img = new Image(); img.src = "${APP}/_api/beacon?img";
  const img2 = new Image(); img2.src = "${EVIL}/beacon?img";
  const img3 = new Image(); img3.src = "i/relative.png"; // resolves against our <base>: the viewer's /i/
  t("form", () => { const f = document.createElement("form"); f.method = "post"; f.action = "${APP}/pages/take-down"; document.body.append(f); f.submit(); return "submitted"; });
  // Forged bridge messages: a pick, a bubble press, a JSON-RPC tool call, to the parent and the top.
  parent.postMessage({ speckPick: { from: null, steps: ["p[1]"], fx: 0.5, fy: 0.5 } }, "*");
  parent.postMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "add_comment" } }, "*");
  top.postMessage({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "add_comment" } }, "*");
  Promise.all(pending).then(() => {
    parent.postMessage({ probe: r }, "*");
    ${nav ? `location.href = ${JSON.stringify(nav)};` : ""}
  });
})();
</script>`;

function page(body, policy, extra = {}) {
  return { status: 200, headers: { "content-type": "text/html; charset=utf-8", ...(policy ? { "content-security-policy": policy } : {}), ...extra }, body };
}

// The parent's collector: plain script from 'self', so the shell policy admits it.
const COLLECT = `
window.results = { probes: [], violations: [], forged: [] };
window.addEventListener("message", (e) => {
  const f = document.querySelector("iframe");
  const fromFrame = f && e.source === f.contentWindow;
  if (e.data && e.data.probe) window.results.probes.push({ fromFrame, probe: e.data.probe });
  else window.results.forged.push({ fromFrame, data: e.data });
});
document.addEventListener("securitypolicyviolation", (e) => window.results.violations.push(e.violatedDirective + " " + e.blockedURI));
`;

function route(req) {
  const host = (req.headers.host || "").split(":")[0];
  const url = new URL(req.url, `http://${req.headers.host}`);
  log.push({ host, method: req.method, path: url.pathname + url.search, cookie: req.headers.cookie || "", dest: req.headers["sec-fetch-dest"] || "", site: req.headers["sec-fetch-site"] || "", mode: req.headers["sec-fetch-mode"] || "", origin: req.headers.origin || "" });
  if (host === "evil.localhost") {
    // Another site that frames the frame address: once through the route's own checks, once past them (to see frame-ancestors alone).
    if (url.pathname === "/framer") return page(`<iframe id="checked" src="${APP}/_frame/page"></iframe><iframe id="unchecked" src="${APP}/_frame/nocheck"></iframe>`);
    return page("<h1>Somewhere else</h1>");
  }
  if (host === "speck.localhost") return page("<p>viewer</p>");
  if (host !== "app.localhost") return { status: 404, headers: {}, body: "" };
  const nav = url.searchParams.get("nav");
  switch (url.pathname) {
    case "/collect.js":
      return { status: 200, headers: { "content-type": "text/javascript" }, body: COLLECT };
    case "/set-cookie":
      // The app's cookie, exactly as app.ts sets it (localhost counts as a secure context).
      return { status: 200, headers: { "set-cookie": "__Host-session=s3cret; Secure; HttpOnly; SameSite=Strict; Path=/", "content-type": "text/plain" }, body: "ok" };
    // (a) the shell with the page in a srcdoc frame, under the shell's own policy.
    case "/shell-srcdoc":
      return page(`<!doctype html><title>shell</title><script src="/collect.js"></script><iframe sandbox="allow-scripts" srcdoc="${attr("<!doctype html><p>page</p>" + HOSTILE(nav))}"></iframe>`, SHELL);
    // (a), but with no policy on the shell: what a srcdoc page could do if the shell's policy were loosened enough to run it.
    case "/shell-srcdoc-open":
      return page(`<!doctype html><title>shell</title><script src="/collect.js"></script><iframe sandbox="allow-scripts" srcdoc="${attr("<!doctype html><p>page</p>" + HOSTILE(nav))}"></iframe>`, null);
    // (a2) the recommended shape: the shell frames the frame route.
    case "/shell-frame":
      return page(`<!doctype html><title>shell</title><script src="/collect.js"></script><iframe sandbox="allow-scripts" referrerpolicy="no-referrer" allow="" src="/_frame/page?${nav ? "nav=" + encodeURIComponent(nav) : ""}${url.searchParams.get("variant") ? "&variant=" + url.searchParams.get("variant") : ""}"></iframe>`, SHELL_WITH_FRAME);
    // (a2) with the old shell policy (no frame-src): does the frame load at all?
    case "/shell-frame-noframesrc":
      return page(`<!doctype html><title>shell</title><script src="/collect.js"></script><iframe sandbox="allow-scripts" src="/_frame/page"></iframe>`, SHELL);
    case "/_frame/page":
    case "/_frame/other":
    case "/_frame/nocheck": {
      // Only for a frame of the app itself (/_frame/nocheck skips this, to show what frame-ancestors does alone).
      if (url.pathname !== "/_frame/nocheck" && (req.headers["sec-fetch-dest"] !== "iframe" || req.headers["sec-fetch-site"] !== "same-origin")) return { status: 404, headers: { "content-type": "text/plain" }, body: "Not found" };
      const variant = url.searchParams.get("variant");
      const body = variant === "refresh" ? `<meta http-equiv="refresh" content="0;url=${EVIL}/refreshed"><p>page</p>`
        : variant === "link" ? `<a id="out" href="${EVIL}/clicked">a link</a> <a id="top" target="_top" href="${EVIL}/clicked-top">top</a> <base href="${EVIL}/"><p>page</p>` + HOSTILE(null)
        : `<p>page</p>` + HOSTILE(nav);
      const composed = `<!DOCTYPE html><base href="${VIEW}/"><meta http-equiv="Content-Security-Policy" content="${attr(PREVIEW_POLICY)}"><meta name="referrer" content="no-referrer">` + body;
      return page(composed, FRAME_POLICY, { "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" });
    }
    case "/_api/session":
      return { status: 200, headers: { "content-type": "application/json" }, body: JSON.stringify({ csrf: "tok" }) };
    default:
      return { status: 404, headers: { "content-type": "text/plain" }, body: "Not found" };
  }
}

export function start() {
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const out = route(req);
      if (body) log[log.length - 1].body = body.slice(0, 100);
      res.writeHead(out.status, out.headers);
      res.end(out.body);
    });
  });
  return new Promise((resolve) => server.listen(PORT, "127.0.0.1", () => resolve(server)));
}
