// T-0042 (R-0007 §5): a local, free check of the one browser behaviour the design
// rests on. A page served with the viewer's sandbox CSP, changed only in
// connect-src, tries to reach a state path and several places it must not reach.
// It models the header, not our Workers. Run from the repository root, after
// `npm ci --ignore-scripts` and with Playwright's Chromium installed:
//   node experiments/T-0042/state-channel.mjs
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const require = createRequire(pathToFileURL(`${process.cwd()}/`));
const { chromium } = require("playwright");

const seen = []; // every request the two servers receive: "METHOD path"
const listen = (handler) =>
  new Promise((resolve) => {
    const server = createServer(handler);
    server.listen(0, "127.0.0.1", () => resolve({ server, origin: `http://127.0.0.1:${server.address().port}` }));
  });

const other = await listen((req, res) => {
  seen.push(`other ${req.method} ${req.url}`);
  res.writeHead(200, { "Access-Control-Allow-Origin": "*" }).end("{}");
});

let connectSrc = ""; // set per variant
const csp = () =>
  `sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; ` +
  `connect-src ${connectSrc}; form-action 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; ` +
  `base-uri 'none'; frame-ancestors 'none'`;

const PAGE = `<!doctype html><title>probe</title><script>
const id = location.pathname.split("/").pop();
const attempt = async (name, url, init) => {
  try { const r = await fetch(url, init); return [name, "ok " + r.status + " " + (await r.text())]; }
  catch (e) { return [name, "blocked"]; }
};
window.results = Promise.all([
  attempt("own state, read", "/s/" + id),
  attempt("own state, write", "/s/" + id, { method: "POST", body: JSON.stringify({ key: "k", value: 1 }) }),
  attempt("other state", "/s/zzzz"),
  attempt("a page", "/a/zzzz"),
  attempt("similar prefix", "/sx/" + id),
  attempt("api path", "/v1/artifacts/1"),
  attempt("other origin", ${JSON.stringify(other.origin)} + "/s/" + id),
]).then(Object.fromEntries);
</script>`;

const site = await listen((req, res) => {
  seen.push(`site ${req.method} ${req.url}`);
  if (req.url.startsWith("/a/")) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": csp() }).end(PAGE);
  } else if (req.url.startsWith("/s/")) {
    res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
    res.end(JSON.stringify({ state: req.url, origin: req.headers.origin ?? "none", cookie: req.headers.cookie ?? "none" }));
  } else {
    res.writeHead(200, { "Access-Control-Allow-Origin": "*" }).end("{}");
  }
});

// CHROMIUM names a browser binary when the one Playwright expects is not installed.
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const out = {};
for (const [variant, source] of [
  ["A: prefix /s/", `${site.origin}/s/`],
  ["D: this page's state only", `${site.origin}/s/abcd`],
]) {
  connectSrc = source;
  seen.length = 0;
  const page = await browser.newPage();
  await page.goto(`${site.origin}/a/abcd`);
  out[variant] = { page: await page.evaluate(() => window.results), serverSaw: [...seen] };
  await page.close();
}
await browser.close();
site.server.close();
other.server.close();
console.log(JSON.stringify(out, null, 2));
