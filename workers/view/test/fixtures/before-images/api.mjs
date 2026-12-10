// GENERATED, do not edit: spectral-api's ViewResolver, with the core and store it calls, as of commit 18736ab, the last one before preview
// images (T-0040), bundled with esbuild. For the rollback test only (images.test.mjs).

// ../../../../../../../../../var/folders/lf/8dzyq7qn0p7fgfhyz_v4b9hc0000gn/T/spectral-plane/T-0040/old.CxShDk/packages/core/src/log-guard.ts
var original = {
  log: console.log.bind(console),
  error: console.error.bind(console)
};
var { ownKeys } = Reflect;
var { isInteger } = Number;
var methods = console;
var drop = () => {
};
for (let on = console; on && on !== Object.prototype; on = Object.getPrototypeOf(on)) {
  for (const name of Object.getOwnPropertyNames(on)) {
    if (name !== "constructor" && typeof methods[name] === "function") methods[name] = drop;
  }
}

// packages/core/src/ids.ts
async function sha256Hex(data) {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
}
function toHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

// packages/core/src/sdk-files.ts
var SDK_FILES = [
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/LICENSE",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/NOTICE",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web.css",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/accordion.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/alert-dialog.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/autocomplete.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/avatar.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/button.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/calendar.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/carousel.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/checkbox.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/2l4tTTLL.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/55-FCtFi.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/B-shQg-w.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/B1rux6br.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/B3ZrOS9M.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/B5IOkC-d.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/B7MrZs56.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/BBlo8tUy.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/BGwkZFVb.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/BJhji1I1.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/BKbDFMUT.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/BPTUTgPU.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/BQaXyK5G.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/BV4MCfg1.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/BVekbj8J.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/BVtmVrFK.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/B_dtqm27.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/B_ns1YHO.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/BaXqclcO.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/Bb186-UP.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/BbMcdL-W.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/BdHC6klK.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/C5QHRA3a.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/C8w7s5dg.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/CBs3cb9g.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/CGVXIvGi.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/CKFjRFQB.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/CM-rcD0G.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/CMYiLWSi.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/CMg-8UVf.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/COWKfakj.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/CPUfH72l.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/CPvoG9mS.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/CQoHUjEy.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/CRa-au42.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/CSLoVudt.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/CVvnktKm.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/CZ1zBj2h.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/Cc0W0hF-.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/CeI4L3ww.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/Chk_JB0e.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/CjkAma4W.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/CmhK2vAd.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/CpZsDryO.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/Ct1XAuEQ.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/Cuep_3Vf.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/Cv55Sqn8.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/Cx1KNquT.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/D2FJfOeD.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/D39agbIw.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/D3xrEINW.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/D5LiaI5R.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/D5QxA3HQ.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/DDIvQXad.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/DFjj0KgD.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/DG8YGSvu.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/DJfdcvak.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/DKXJwWHe.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/DKqUfyc8.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/DLD1nLe2.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/DP1O5o4I.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/DQ9gxXW7.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/DQw3LH_4.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/DSUI3yI-.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/DT3Hb76X.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/DWWnZY_g.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/DbkM3ohV.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/DdaCLml8.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/DfeFQTLZ.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/DnFXe_lF.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/DsM0mfli.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/DsVxP-p-.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/Du8s_Mw9.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/DvCFADny.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/DwDzyh5f.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/DzUPZk-F.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/M7ka-7Ia.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/RjXMmatJ.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/UbQxN7bI.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/YTh2osiY.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/_DulnfUa.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/aR2wNJiL.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/as9ugfcw.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/h0hQqoUP.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/hR4xM0EC.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/luK67GM6.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/nQ7b0HGI.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/qlaRxxlR.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/rMapKhnr.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/chunks/yv8dTvNI.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/collapsible.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/color-picker.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/combobox.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/command.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/core.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/date-input.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/date-picker.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/dialog.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/drawer.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/field.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/file-input.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/hover-card.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/image-cropper.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/input.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/label.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/listbox.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/menu.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/menubar.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/meter.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/navigation-menu.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/number-input.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/otp-input.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/overlays.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/pagination.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/password-input.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/popover.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/preferences.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/progress.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/radio.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/rating.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/resizable.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/scroll-area.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/segmented-control.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/select.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/separator.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/slider.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/switch.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/tabs.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/textarea.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/time-input.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/timeline.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/toast.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/toggle.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/token-input.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/toolbar.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/tooltip.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/tree.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/trigger-menu.js",
  "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web/waterfall.js"
];

// packages/core/src/sdk.ts
var FILES = new Set(SDK_FILES);
var written = (c) => `(?:${c}|%(?:25)*(?:${[c.toLowerCase(), c.toUpperCase()].map((v) => v.charCodeAt(0).toString(16)).join("|")}))`;
var GAP = "[\\t\\n\\r]*";
var SDK_START = new RegExp(
  `(?:(?<![a-z0-9_-])|(?<=%2f|%5c))${[..."_sdk"].map(written).join(GAP)}${GAP}(?:/|\\\\|%(?:25)*(?:2f|5c))`,
  "gi"
);
var REPLACEMENT = String.fromCodePoint(65533);

// packages/core/src/share-metadata.ts
var REQUIRED = [
  ["title", "<title>", "<title>Q3 launch plan</title>"],
  [
    "name=description",
    '<meta name="description">',
    '<meta name="description" content="Dates, owners and open risks for the Q3 launch.">'
  ],
  ["property=og:title", '<meta property="og:title">', '<meta property="og:title" content="Q3 launch plan">'],
  [
    "property=og:description",
    '<meta property="og:description">',
    '<meta property="og:description" content="Dates, owners and open risks for the Q3 launch.">'
  ]
];
var SHARE_METADATA_EXAMPLE = REQUIRED.map(([, , example]) => example).join("\n");

// packages/core/src/capabilities.ts
var LINK_ID = /^[0-9a-hjkmnp-tv-z]{26}$/;
var fail = (code, message) => ({ ok: false, error: { code, message } });
function field(input, name) {
  return typeof input === "object" && input !== null && Object.hasOwn(input, name) ? input[name] : void 0;
}
async function viewArtifact(input, ctx) {
  const linkId = field(input, "linkId");
  const html = typeof linkId === "string" && LINK_ID.test(linkId) ? await ctx.store.readLinked(await sha256Hex(linkId)) : null;
  return html ? { ok: true, value: { html } } : fail("not_found", "no such link");
}

// packages/core/src/log-guard.ts
var original2 = {
  log: console.log.bind(console),
  error: console.error.bind(console)
};
var { ownKeys: ownKeys2 } = Reflect;
var { isInteger: isInteger2 } = Number;
var methods2 = console;
var drop2 = () => {
};
for (let on = console; on && on !== Object.prototype; on = Object.getPrototypeOf(on)) {
  for (const name of Object.getOwnPropertyNames(on)) {
    if (name !== "constructor" && typeof methods2[name] === "function") methods2[name] = drop2;
  }
}
function writeRecord(record) {
  if (typeof record !== "object" || record === null) return;
  const { event, status, errorClass, flag, reason } = record;
  const second = event === "flag" ? "flag" : "status";
  const third = event === "flag" ? "reason" : "errorClass";
  const keys = ownKeys2(record);
  for (let i = 0; i < keys.length; i++) {
    if (keys[i] !== "event" && keys[i] !== second && keys[i] !== third) return;
  }
  if (event === "flag") {
    if (flag !== "spectral-example" && flag !== "spectral-revise") return;
    if (reason !== "timeout" && reason !== "network" && reason !== "status" && reason !== "quota" && reason !== "errors" && reason !== "malformed" && reason !== "missing") return;
    original2.log('{"event":"flag","flag":"' + flag + '","reason":"' + reason + '"}');
    return;
  }
  if (event !== "publish" && event !== "revise" && event !== "take_down" && event !== "put_back" && event !== "error") return;
  if (typeof status !== "number" || !isInteger2(status) || status < 100 || status > 599) return;
  let line = '{"event":"' + event + '","status":' + status;
  if (errorClass !== void 0) {
    if (errorClass !== "api_request" && errorClass !== "view_request" && errorClass !== "view_resolve") return;
    line += ',"errorClass":"' + errorClass + '"';
  }
  (event === "error" ? original2.error : original2.log)(line + "}");
}

// ../../../../../../../../../var/folders/lf/8dzyq7qn0p7fgfhyz_v4b9hc0000gn/T/spectral-plane/T-0040/old.CxShDk/packages/core/src/log.ts
function logEvent(event, status, errorClass) {
  writeRecord({ event, status, errorClass });
}

// workers/api/src/view.ts
import { WorkerEntrypoint } from "cloudflare:workers";

// workers/api/src/store.ts
function artifactStore(env) {
  const put = (key, html) => env.ARTIFACTS.put(key, html, { httpMetadata: { contentType: "text/html; charset=utf-8" } });
  const versionOf = (artifactId, version) => env.DB.prepare(
    `SELECT v.r2_key AS key, v.sha256, v.bytes, v.created_by AS createdBy, COALESCE(v.title, a.title) AS title
         FROM versions v JOIN artifacts a ON a.id = v.artifact_id
        WHERE v.artifact_id = ? AND v.version = ?`
  ).bind(artifactId, version).first();
  return {
    // R2 first, then one D1 transaction: the worst case is an orphan blob, never a dangling row.
    async create(a) {
      const key = `artifacts/${a.artifactId}/v${a.version}.html`;
      await put(key, a.html);
      await env.DB.batch([
        env.DB.prepare(
          "INSERT INTO artifacts (id, title, current_version, created_at, created_by) VALUES (?, ?, ?, ?, ?)"
        ).bind(a.artifactId, a.title, a.version, a.createdAt, a.createdBy),
        env.DB.prepare(
          "INSERT INTO versions (artifact_id, version, r2_key, sha256, bytes, created_at, created_by, title) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
        ).bind(a.artifactId, a.version, key, a.sha256, a.html.byteLength, a.createdAt, a.createdBy, a.title),
        env.DB.prepare("INSERT INTO links (link_hash, artifact_id, created_at) VALUES (?, ?, ?)").bind(
          a.linkHash,
          a.artifactId,
          a.createdAt
        )
      ]);
    },
    async find(artifactId, versionLimit) {
      const [artifact, versions, takedowns] = await env.DB.batch([
        env.DB.prepare(
          `SELECT a.id, a.title, a.current_version, a.created_at, a.created_by,
                  l.created_at AS link_created_at, l.revoked_at AS link_revoked_at
             FROM artifacts a LEFT JOIN links l ON l.artifact_id = a.id
            WHERE a.id = ?`
        ).bind(artifactId),
        env.DB.prepare(
          `SELECT v.version, COALESCE(v.title, a.title) AS title, v.created_at AS createdAt,
                  v.created_by AS createdBy, v.bytes, v.sha256
             FROM versions v JOIN artifacts a ON a.id = v.artifact_id
            WHERE v.artifact_id = ?
            ORDER BY v.version DESC LIMIT ?`
        ).bind(artifactId, versionLimit),
        env.DB.prepare(
          `SELECT id, created_at AS createdAt, created_by AS createdBy
             FROM takedowns WHERE artifact_id = ? ORDER BY id DESC LIMIT 1`
        ).bind(artifactId)
      ]);
      const row = artifact.results[0];
      if (!row) return null;
      const record = {
        artifactId: row.id,
        title: row.title,
        version: row.current_version,
        createdAt: row.created_at,
        createdBy: row.created_by,
        link: row.link_created_at ? { createdAt: row.link_created_at, revokedAt: row.link_revoked_at } : null,
        takedown: takedowns.results[0] ?? null,
        versions: versions.results
      };
      return record;
    },
    async findByLink(linkHash) {
      return env.DB.prepare("SELECT artifact_id FROM links WHERE link_hash = ?").bind(linkHash).first("artifact_id");
    },
    async stateOf(artifactId) {
      const row = await env.DB.prepare(
        `SELECT a.created_by AS createdBy, a.current_version AS currentVersion,
                EXISTS (SELECT 1 FROM links l WHERE l.artifact_id = a.id AND l.revoked_at IS NULL) AS live
           FROM artifacts a WHERE a.id = ?`
      ).bind(artifactId).first();
      return row && { ...row, live: row.live === 1 };
    },
    versionOf,
    async readVersion(artifactId, version) {
      const row = await versionOf(artifactId, version);
      const object = row && await env.ARTIFACTS.get(row.key);
      return object ? { title: row.title, html: new Uint8Array(await object.arrayBuffer()) } : null;
    },
    async putFile(artifactId, version, html) {
      const key = `artifacts/${artifactId}/v${version}-${crypto.randomUUID()}.html`;
      await put(key, html);
      return key;
    },
    async hasFile(key) {
      return await env.ARTIFACTS.head(key) !== null;
    },
    async addVersion(v) {
      const results = await env.DB.batch([
        // A version written before titles were kept takes the title that is about to change.
        env.DB.prepare(
          `UPDATE versions SET title = (SELECT title FROM artifacts WHERE id = ?1)
            WHERE artifact_id = ?1 AND version = ?2 AND title IS NULL
              AND EXISTS (SELECT 1 FROM artifacts WHERE id = ?1 AND current_version = ?2)`
        ).bind(v.artifactId, v.baseVersion),
        env.DB.prepare(
          `INSERT INTO versions (artifact_id, version, r2_key, sha256, bytes, created_at, created_by, title)
           SELECT id, ?2 + 1, ?3, ?4, ?5, ?6, ?7, COALESCE(?8, title)
             FROM artifacts WHERE id = ?1 AND current_version = ?2`
        ).bind(v.artifactId, v.baseVersion, v.key, v.sha256, v.bytes, v.createdAt, v.createdBy, v.title),
        env.DB.prepare(
          `UPDATE artifacts SET current_version = ?2 + 1, title = COALESCE(?3, title)
            WHERE id = ?1 AND current_version = ?2`
        ).bind(v.artifactId, v.baseVersion, v.title)
      ]);
      return results[2].meta.changes === 1;
    },
    async readLinked(linkHash) {
      const row = await env.DB.prepare(
        `SELECT v.r2_key
           FROM links l
           JOIN artifacts a ON a.id = l.artifact_id
           JOIN versions v ON v.artifact_id = a.id AND v.version = COALESCE(l.pinned_version, a.current_version)
          WHERE l.link_hash = ? AND l.revoked_at IS NULL`
      ).bind(linkHash).first();
      if (!row) return null;
      const object = await env.ARTIFACTS.get(row.r2_key);
      if (!object) throw new Error("a linked version has no stored bytes");
      return new Uint8Array(await object.arrayBuffer());
    },
    async takeDown({ artifactId, at, by }) {
      const [inserted] = await env.DB.batch([
        env.DB.prepare("INSERT INTO takedowns (artifact_id, created_at, created_by) VALUES (?1, ?2, ?3) RETURNING id").bind(
          artifactId,
          at,
          by
        ),
        env.DB.prepare("UPDATE links SET revoked_at = ?2 WHERE artifact_id = ?1").bind(artifactId, at)
      ]);
      const id = inserted.results[0]?.id;
      if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1) throw new Error("a take-down was not numbered");
      return id;
    },
    async putBack({ artifactId, takedownId, at, by }) {
      const results = await env.DB.batch([
        env.DB.prepare(
          `UPDATE takedowns SET undone_at = ?3, undone_by = ?4
            WHERE id = ?2 AND artifact_id = ?1 AND undone_at IS NULL
              AND id = (SELECT MAX(id) FROM takedowns WHERE artifact_id = ?1)`
        ).bind(artifactId, takedownId, at, by),
        env.DB.prepare(
          `UPDATE links SET revoked_at = NULL
            WHERE artifact_id = ?1 AND ?2 = (SELECT MAX(id) FROM takedowns WHERE artifact_id = ?1)`
        ).bind(artifactId, takedownId)
      ]);
      return results[1].meta.changes > 0;
    }
  };
}

// workers/api/src/view.ts
var ViewResolver = class extends WorkerEntrypoint {
  /** The HTML behind a link id, or null. Never log the argument (R-0003 §1.4). */
  async resolve(linkId) {
    try {
      const result = await viewArtifact({ linkId }, { store: artifactStore(this.env) });
      return result.ok ? result.value.html : null;
    } catch {
      logEvent("error", 500, "view_resolve");
      throw new Error("resolve failed");
    }
  }
};

// ../../../../../../../../../var/folders/lf/8dzyq7qn0p7fgfhyz_v4b9hc0000gn/T/spectral-plane/T-0040/old.CxShDk/workers/api/src/entry.ts
var entry_default = { fetch: () => new Response(null, { status: 404 }) };
export {
  ViewResolver,
  entry_default as default
};
