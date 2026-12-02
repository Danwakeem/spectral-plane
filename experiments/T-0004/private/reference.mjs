// T-0004 v2 suite-validation fixture (PRIVATE until the matrix completes). Not a benchmark entry.
//   node reference.mjs http   (PORT, DATA_DIR, MODE)   HTTP adapter
//   node reference.mjs mcp    (DATA_DIR, MODE)         MCP stdio adapter
// MODE=correct implements task.md v2 and must score N/N.
// MODE=broken: in-memory only (not durable, adapters do not share data), title limit counted in
//   UTF-16 units, no ETag/If-* handling, no pagination, last write wins.
// MODE=stub: answers 200 {} to all HTTP and an empty result to all MCP requests.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { randomBytes } from "node:crypto";

const MODE = process.env.MODE || "correct";
// badversion / echoversion: correct except the MCP initialize protocolVersion (mutants for the
// version checks): always "2024-11-05", or echo whatever the client asked for.
const OK = MODE === "correct" || MODE === "badversion" || MODE === "echoversion";
const DATA = process.env.DATA_DIR || "./data";
const MAX_HTML = 1048576;

class CapError extends Error {
  constructor(code, message, extra = {}) { super(message); this.code = code; this.extra = extra; }
}
const bad = (m) => new CapError("invalid_request", m);

// ---- storage: one JSON file per version, written to a temp file then renamed ----
const mem = new Map();
const store = {
  versions(id) {
    if (!OK) return mem.get(id);
    const dir = path.join(DATA, id);
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(id) || !fs.existsSync(dir)) return undefined;
    return fs.readdirSync(dir).filter((f) => /^v\d+\.json$/.test(f))
      .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")))
      .sort((a, b) => a.version - b.version);
  },
  append(id, v) {
    if (!OK) { const vs = mem.get(id) || []; vs.push(v); mem.set(id, vs); return; }
    const dir = path.join(DATA, id);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = path.join(dir, `.tmp-${v.version}-${randomBytes(4).toString("hex")}`);
    fs.writeFileSync(tmp, JSON.stringify(v));
    fs.renameSync(tmp, path.join(dir, `v${v.version}.json`));
  },
};

// ---- capability core (synchronous, so check-and-append is atomic in one process) ----
function title(t, required) {
  if (t === undefined && !required) return undefined;
  if (typeof t !== "string") throw bad("title must be a string");
  const s = t.trim();
  const len = OK ? [...s].length : s.length;
  if (len === 0 || len > 200) throw bad("title must be 1-200 code points");
  return s;
}
function html(h) {
  if (typeof h !== "string" || h.length === 0) throw bad("html must be a non-empty string");
  if (Buffer.byteLength(h, "utf8") > MAX_HTML) throw new CapError("too_large", "html too large");
}
const view = (id, vs, v) => ({ id, version: v.version, title: v.title, html: v.html,
  created_at: vs[0].created_at, updated_at: v.created_at });
const core = {
  publish(i) {
    const t = title(i.title, true); html(i.html);
    const id = randomBytes(12).toString("base64url");
    const v = { version: 1, title: t, html: i.html, created_at: new Date().toISOString() };
    store.append(id, v);
    return view(id, [v], v);
  },
  get(id, version) {
    if (version !== undefined && (!Number.isInteger(version) || version < 1)) throw bad("version must be a positive integer");
    const vs = store.versions(id);
    if (!vs) throw new CapError("not_found", "artifact not found");
    const v = version === undefined ? vs[vs.length - 1] : vs.find((x) => x.version === version);
    if (!v) throw new CapError("not_found", "version not found");
    return view(id, vs, v);
  },
  update(id, i, viaIfMatch = false) {
    if (!Number.isInteger(i.expected_version) || i.expected_version < 1) throw bad("expected_version must be an integer >= 1");
    html(i.html); const t = title(i.title, false);
    const vs = store.versions(id);
    if (!vs) throw new CapError("not_found", "artifact not found");
    const cur = vs[vs.length - 1];
    if (OK && i.expected_version !== cur.version)
      throw new CapError(viaIfMatch ? "precondition_failed" : "version_conflict", "version mismatch", { current_version: cur.version });
    const v = { version: cur.version + 1, title: t ?? cur.title, html: i.html, created_at: new Date().toISOString() };
    store.append(id, v);
    return view(id, [...vs, v], v);
  },
  list(id, limit, cursor) {
    if (limit !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > 100)) throw bad("limit must be 1-100");
    const vs = store.versions(id);
    if (!vs) throw new CapError("not_found", "artifact not found");
    let after = 0;
    if (cursor !== undefined && cursor !== null) {
      const m = typeof cursor === "string" && /^([A-Za-z0-9_-]+)\.(\d+)$/.exec(Buffer.from(cursor, "base64url").toString());
      if (!m || m[1] !== id) throw bad("invalid cursor");
      after = Number(m[2]);
    }
    const n = OK ? (limit ?? 20) : vs.length;
    const page = vs.filter((v) => v.version > after).slice(0, n);
    const last = page.length ? page[page.length - 1].version : after;
    const more = OK && vs.some((v) => v.version > last);
    return { id, versions: page.map(({ version, title, created_at }) => ({ version, title, created_at })),
      next_cursor: more ? Buffer.from(`${id}.${last}`).toString("base64url") : null };
  },
};
const errBody = (e) => ({ error: { code: e.code, message: e.message, ...e.extra } });

// ---- HTTP adapter ----
const STATUS = { invalid_request: 400, not_found: 404, version_conflict: 409, precondition_failed: 412, too_large: 413, precondition_required: 428 };
function serveHttp() {
  http.createServer((req, res) => {
    const send = (s, o, h = {}) => { res.writeHead(s, { "Content-Type": "application/json", ...h }); res.end(JSON.stringify(o)); };
    if (MODE === "stub") return send(200, {});
    const chunks = []; let size = 0;
    req.on("data", (c) => { size += c.length; if (size <= 2 * MAX_HTML) chunks.push(c); });
    req.on("end", () => {
      try {
        const u = new URL(req.url, "http://x");
        const p = u.pathname.split("/").filter(Boolean);
        const body = () => {
          if (size > 2 * MAX_HTML) throw new CapError("too_large", "body too large");
          let v; try { v = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { throw bad("invalid JSON"); }
          if (!v || typeof v !== "object" || Array.isArray(v)) throw bad("body must be an object");
          return v;
        };
        const withTag = (s, a) => {
          const tag = `"v${a.version}"`;
          const inm = req.headers["if-none-match"];
          if (OK && req.method === "GET" && inm && (inm.trim() === "*" || inm.split(",").map((x) => x.trim()).includes(tag))) {
            res.writeHead(304, { ETag: tag }); return res.end();
          }
          send(s, a, OK ? { ETag: tag } : {});
        };
        if (req.method === "GET" && p.length === 1 && p[0] === "healthz") return send(200, { status: "ok" });
        if (p[0] === "artifacts") {
          if (req.method === "POST" && p.length === 1) return withTag(201, core.publish(body()));
          if (req.method === "GET" && p.length === 2) return withTag(200, core.get(p[1]));
          if (req.method === "PUT" && p.length === 2) {
            const b = body();
            const im = req.headers["if-match"];
            let viaIfMatch = false;
            if (OK) {
              if (im !== undefined) {
                const m = /^"v([1-9][0-9]*)"$/.exec(im.trim());
                if (!m) throw bad("malformed If-Match");
                const n = Number(m[1]);
                if (b.expected_version !== undefined && b.expected_version !== n) throw bad("If-Match and expected_version disagree");
                if (b.expected_version === undefined) { b.expected_version = n; viaIfMatch = true; }
              } else if (b.expected_version === undefined) {
                // validate the rest first (validation precedes precondition_required)
                html(b.html); title(b.title, false);
                throw new CapError("precondition_required", "If-Match or expected_version required");
              }
            }
            return withTag(200, core.update(p[1], b, viaIfMatch));
          }
          if (req.method === "GET" && p.length === 3 && p[2] === "versions") {
            const l = u.searchParams.get("limit");
            if (l !== null && !/^[0-9]+$/.test(l)) throw bad("limit must be an integer");
            return send(200, core.list(p[1], l === null ? undefined : Number(l), u.searchParams.get("cursor") ?? undefined));
          }
          if (req.method === "GET" && p.length === 4 && p[2] === "versions") {
            if (!/^[1-9][0-9]*$/.test(p[3])) throw bad("version must be a positive integer");
            return withTag(200, core.get(p[1], Number(p[3])));
          }
        }
        throw new CapError("not_found", "no such route");
      } catch (e) {
        if (e instanceof CapError) return send(STATUS[e.code], errBody(e));
        send(500, { error: { code: "internal", message: String(e) } });
      }
    });
  }).listen(Number(process.env.PORT || 18080), "127.0.0.1");
}

// ---- MCP stdio adapter ----
const TOOLS = [
  { name: "publish_artifact", description: "Publish a new artifact", inputSchema: { type: "object", properties: { title: { type: "string" }, html: { type: "string" } }, required: ["title", "html"] } },
  { name: "get_artifact", description: "Get the latest or a specific version", inputSchema: { type: "object", properties: { id: { type: "string" }, version: { type: "integer" } }, required: ["id"] } },
  { name: "update_artifact", description: "Append a version", inputSchema: { type: "object", properties: { id: { type: "string" }, expected_version: { type: "integer" }, html: { type: "string" }, title: { type: "string" } }, required: ["id", "expected_version", "html"] } },
  { name: "list_versions", description: "Page through versions", inputSchema: { type: "object", properties: { id: { type: "string" }, limit: { type: "integer" }, cursor: { type: "string" } }, required: ["id"] } },
];
function serveMcp() {
  const out = (o) => process.stdout.write(JSON.stringify(o) + "\n");
  readline.createInterface({ input: process.stdin }).on("line", (line) => {
    let msg; try { msg = JSON.parse(line); } catch { return out({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } }); }
    if (msg.id === undefined) return;
    const reply = (result) => out({ jsonrpc: "2.0", id: msg.id, result });
    const fail = (code, message) => out({ jsonrpc: "2.0", id: msg.id, error: { code, message } });
    if (MODE === "stub") return reply({});
    if (msg.method === "initialize") {
      // MCP version negotiation: answer with the requested version if supported, else our own.
      const asked = msg.params?.protocolVersion;
      const pv = MODE === "badversion" ? "2024-11-05" : MODE === "echoversion" ? asked : "2025-06-18";
      return reply({ protocolVersion: pv, capabilities: { tools: {} }, serverInfo: { name: "reference", version: "0" } });
    }
    if (msg.method === "tools/list") return reply({ tools: TOOLS });
    if (msg.method !== "tools/call") return fail(-32601, "method not found");
    const a = msg.params?.arguments || {};
    const run = { publish_artifact: () => core.publish(a), get_artifact: () => core.get(a.id, a.version),
      update_artifact: () => core.update(a.id, a), list_versions: () => core.list(a.id, a.limit, a.cursor) }[msg.params?.name];
    if (!run) return fail(-32602, "unknown tool");
    try { const r = run(); reply({ structuredContent: r, content: [{ type: "text", text: JSON.stringify(r) }], isError: false }); }
    catch (e) { const b = e instanceof CapError ? errBody(e) : { error: { code: "internal", message: String(e) } };
      reply({ structuredContent: b, content: [{ type: "text", text: JSON.stringify(b) }], isError: true }); }
  });
}

if (OK) fs.mkdirSync(DATA, { recursive: true });
(process.argv[2] === "mcp" ? serveMcp : serveHttp)();
