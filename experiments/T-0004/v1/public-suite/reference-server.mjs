// T-0004 suite validation fixture. NOT a benchmark entry and not a language choice:
// a minimal, dependency-free server used only to prove that hidden/suite.sh discriminates.
//
//   PORT=18080 MODE=correct node reference-server.mjs   # implements task.md; must score N/N
//   PORT=18080 MODE=broken  node reference-server.mjs   # plausible-but-wrong; must score low
//   PORT=18080 MODE=stub    node reference-server.mjs   # 200 {} for everything; must score ~0
//
// "broken" keeps the happy path but: no size limit, counts characters not bytes, no version
// conflict check (last write wins), keeps only the latest version, does not trim titles,
// and answers every error with 500.
import http from "node:http";
import { randomBytes } from "node:crypto";

const MODE = process.env.MODE || "correct";
const PORT = Number(process.env.PORT || 18080);
const OK = MODE === "correct";
const MAX_HTML = 1048576;
const MAX_BODY = 2 * 1048576;

class CapError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    Object.assign(this, { status, code, extra });
  }
}
const bad = (m) => new CapError(400, "invalid_request", m);

// ---- storage interface + in-memory implementation ----
const store = new Map(); // id -> [{version,title,html,created_at}]

// ---- capability core ----
function checkTitle(t, required) {
  if (t === undefined && !required) return undefined;
  if (typeof t !== "string") throw bad("title must be a string");
  const s = OK ? t.trim() : t;
  if (s.trim().length === 0) throw bad("title must not be empty");
  if ([...s].length > 200) throw bad("title too long");
  return s;
}
function checkHtml(h) {
  if (typeof h !== "string" || h.length === 0) throw bad("html must be a non-empty string");
  if (OK && Buffer.byteLength(h, "utf8") > MAX_HTML) throw new CapError(413, "too_large", "html too large");
}
const view = (id, versions, v) => ({
  id, version: v.version, title: v.title, html: v.html,
  created_at: versions[0].created_at, updated_at: v.created_at,
});
function publish(input) {
  const title = checkTitle(input.title, true);
  checkHtml(input.html);
  const id = randomBytes(12).toString("base64url");
  const v = { version: 1, title, html: input.html, created_at: new Date().toISOString() };
  store.set(id, [v]);
  return view(id, [v], v);
}
function get(id, version) {
  const vs = store.get(id);
  if (!vs) throw new CapError(404, "not_found", "artifact not found");
  const v = version === undefined ? vs[vs.length - 1] : vs.find((x) => x.version === version);
  if (!v) throw new CapError(404, "not_found", "version not found");
  return view(id, vs, v);
}
function update(id, input) {
  if (!Number.isInteger(input.expected_version) || input.expected_version < 1) throw bad("expected_version must be an integer >= 1");
  checkHtml(input.html);
  let title = checkTitle(input.title, false);
  const vs = store.get(id);
  if (!vs) throw new CapError(404, "not_found", "artifact not found");
  const cur = vs[vs.length - 1];
  if (OK && input.expected_version !== cur.version)
    throw new CapError(409, "version_conflict", "version conflict", { current_version: cur.version });
  const v = { version: cur.version + 1, title: title ?? cur.title, html: input.html, created_at: new Date().toISOString() };
  if (OK) vs.push(v); else vs.splice(0, vs.length, { ...v, version: cur.version + 1 });
  return view(id, OK ? vs : [{ ...cur }], v);
}

// ---- HTTP adapter ----
function send(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(obj));
}
function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on("data", (c) => { n += c.length; if (n <= MAX_BODY) chunks.push(c); });
    req.on("end", () => {
      if (n > MAX_BODY) return reject(new CapError(413, "too_large", "body too large"));
      try {
        const v = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (v === null || typeof v !== "object" || Array.isArray(v)) throw new Error();
        resolve(v);
      } catch { reject(bad("body must be a JSON object")); }
    });
    req.on("error", reject);
  });
}
http.createServer(async (req, res) => {
  if (MODE === "stub") return send(res, 200, {});
  try {
    const parts = new URL(req.url, "http://x").pathname.split("/").filter(Boolean);
    const m = req.method;
    if (m === "GET" && parts.length === 1 && parts[0] === "healthz") return send(res, 200, { status: "ok" });
    if (parts[0] === "artifacts") {
      if (m === "POST" && parts.length === 1) return send(res, 201, publish(await readJson(req)));
      if (m === "GET" && parts.length === 2) return send(res, 200, get(parts[1]));
      if (m === "PUT" && parts.length === 2) return send(res, 200, update(parts[1], await readJson(req)));
      if (m === "GET" && parts.length === 3 && parts[2] === "versions") {
        const vs = store.get(parts[1]);
        if (!vs) throw new CapError(404, "not_found", "artifact not found");
        return send(res, 200, { id: parts[1], versions: vs.map(({ version, title, created_at }) => ({ version, title, created_at })) });
      }
      if (m === "GET" && parts.length === 4 && parts[2] === "versions") {
        if (!/^[1-9][0-9]*$/.test(parts[3])) throw bad("version must be a positive integer");
        return send(res, 200, get(parts[1], Number(parts[3])));
      }
    }
    throw new CapError(404, "not_found", "no such route");
  } catch (e) {
    const status = e instanceof CapError ? (OK ? e.status : 500) : 500;
    const code = e instanceof CapError ? e.code : "internal";
    send(res, status, { error: { code, message: e.message, ...(e.extra || {}) } });
  }
}).listen(PORT, "127.0.0.1");
