// GENERATED, do not edit: spectral-view as of commit 18736ab, the last one before preview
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

// ../../../../../../../../../var/folders/lf/8dzyq7qn0p7fgfhyz_v4b9hc0000gn/T/spectral-plane/T-0040/old.CxShDk/packages/core/src/sdk-files.ts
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

// workers/view/src/header-constants.ts
var SDK_SOURCE = "{sdk}";
var CSP = [
  "sandbox allow-scripts",
  "default-src 'none'",
  "script-src 'unsafe-inline' {sdk}",
  "style-src 'unsafe-inline' {sdk}",
  "img-src data: blob: {sdk}",
  "font-src data: {sdk}",
  "media-src data: blob:",
  "connect-src 'none'",
  "form-action 'none'",
  "frame-src 'none'",
  "worker-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  "webrtc 'block'"
].join("; ");
var SECURITY_HEADERS = [
  ["Referrer-Policy", "no-referrer"],
  ["X-Content-Type-Options", "nosniff"],
  ["X-Robots-Tag", "noindex, nofollow"],
  // no-transform: Cloudflare's proxy must not rewrite an artifact (R-0003 section 1.5).
  ["Cache-Control", "no-store, no-transform"],
  ["Cross-Origin-Opener-Policy", "same-origin"],
  ["Permissions-Policy", "camera=(), microphone=(), geolocation=(), usb=(), payment=(), clipboard-read=()"]
];

// workers/view/src/security-headers.ts
function withSecurityHeaders(response, artifactOrigin) {
  const secured = new Response(response.body, response);
  for (const [name, value] of SECURITY_HEADERS) secured.headers.set(name, value);
  secured.headers.set("Content-Security-Policy", CSP.replaceAll(SDK_SOURCE, artifactOrigin + "/_sdk/"));
  return secured;
}

// workers/view/src/index.ts
var SDK = new Set(SDK_FILES);
async function sdkFile(request, env) {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const url = new URL(request.url);
  if (!SDK.has(url.pathname)) return null;
  const canonical = url.pathname.split("/").map(encodeURIComponent).join("/");
  const asset = await env.ASSETS.fetch(new Request(url.origin + canonical, { method: request.method }));
  return asset.status === 200 ? asset : null;
}
function text(body, status, headers = {}) {
  return new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", ...headers } });
}
var PREVIEW_BOTS = [
  "Slackbot-LinkExpanding",
  "Twitterbot",
  "facebookexternalhit",
  "WhatsApp",
  "LinkedInBot",
  "Discordbot",
  "TelegramBot"
];
var ROBOTS_TXT = `${PREVIEW_BOTS.map((bot) => `User-agent: ${bot}
`).join("")}Allow: /a/
Disallow: /

User-agent: *
Disallow: /
`;
async function route(request, env) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return text("Method not allowed\n", 405, { Allow: "GET, HEAD" });
  }
  const { pathname } = new URL(request.url);
  if (pathname === "/robots.txt") return text(ROBOTS_TXT, 200);
  const linkId = /^\/a\/([^/]+)$/.exec(pathname)?.[1];
  const html = linkId ? await env.API.resolve(linkId) : null;
  if (!html) return text("Not found\n", 404);
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
var src_default = {
  async fetch(request, env) {
    let response;
    try {
      const file = await sdkFile(request, env);
      if (file) return file;
      response = await route(request, env);
    } catch {
      logEvent("error", 500, "view_request");
      response = text("Internal error\n", 500);
    }
    if (request.method === "HEAD") response = new Response(null, response);
    return withSecurityHeaders(response, env.ARTIFACT_ORIGIN);
  }
};
export {
  src_default as default
};
