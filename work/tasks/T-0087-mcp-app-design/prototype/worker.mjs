// T-0087 prototype, local only (R-0015 section 9). A scratch Worker, run by `wrangler dev` in workerd,
// that serves one MCP App: a model-visible tool `show_page` that points at one interface resource,
// `ui://speck/page-preview`, and the app-only tools the interface calls. Stateless, exactly as
// workers/api/src/mcp.ts: one McpServer per request, no session. In-memory pages, no storage, no key.
// Not product code: the build task writes the real thing in packages/core and workers/api.
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import VIEW_HTML from "./view.html";
import SAMPLE_PAGE from "./sample-page.html";

const VIEW_URI = "ui://speck/page-preview";
// Stands for https://speck.page in the local run: the static stand-in that serves the look (run.mjs).
const VIEWER = "http://127.0.0.1:8803";
// The viewer's own policy (workers/view/src/header-constants.ts at a11048b), less the two directives a
// <meta> cannot carry (sandbox, frame-ancestors; the view's iframe attribute and the host do those).
// The view puts it first in the page's frame, so the page is held to this AND to the host's policy.
const PAGE_POLICY = [
  "default-src 'none'",
  "script-src 'unsafe-inline' {sdk}",
  "style-src 'unsafe-inline' {sdk}",
  "img-src data: blob: {sdk} {images}",
  "font-src data: {sdk}",
  "media-src data: blob:",
  "connect-src {state}",
  "form-action 'none'",
  "frame-src 'none'",
  "worker-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
]
  .join("; ")
  .replaceAll("{sdk}", VIEWER + "/_sdk/")
  .replaceAll("{state}", VIEWER + "/s/")
  .replaceAll("{images}", VIEWER + "/i/");

// One page, its versions and its link state. A module-level object lives as long as the isolate,
// which is enough for one local run; it is reset by `POST /reset`.
let pages;
function reset() {
  pages = new Map([["a1", { title: "Garden plan", live: true, versions: [SAMPLE_PAGE] }]]);
}
reset();

const text = (body, isError = false) => ({
  content: [{ type: "text", text: typeof body === "string" ? body : JSON.stringify(body) }],
  structuredContent: typeof body === "string" ? undefined : body,
  isError,
});
const loose = (shape) => z.object(Object.fromEntries(Object.entries(shape).map(([k, d]) => [k, z.unknown().optional().describe(d)])));

function server() {
  const mcp = new McpServer({ name: "speck-prototype", version: "0.0.0" });

  // What the agent calls. The text answer is complete on its own: a host that draws no interface
  // (Claude Code, a terminal, an older client) shows exactly this and loses nothing it had before.
  mcp.registerTool(
    "show_page",
    {
      description: "Show one of your pages in the chat, where the person can look at it and comment on it.",
      inputSchema: loose({ artifactId: "The id returned by publish_artifact" }),
      _meta: { ui: { resourceUri: VIEW_URI, visibility: ["model", "app"] } },
    },
    async ({ artifactId }) => {
      const page = pages.get(String(artifactId));
      if (!page) return text({ error: { code: "not_found", message: "no such artifact" } }, true);
      return text({
        artifactId,
        title: page.title,
        version: page.versions.length,
        live: page.live,
        // No link: like get_artifact, nothing but publish returns a page's address (the link is the permission).
      });
    },
  );

  // App-only: the interface asks for the page's html here, so the model's context never holds it.
  // Refuses a page that is taken down, as the viewer does (R-0015 section 5). `base` is the viewer's
  // origin, not the page's link: a page's own addresses (/_sdk/, /i/) are root-relative.
  mcp.registerTool(
    "page_html",
    {
      description: "The current html of one of your pages, for the page preview.",
      inputSchema: loose({ artifactId: "The page" }),
      _meta: { ui: { visibility: ["app"] } },
    },
    async ({ artifactId }) => {
      const page = pages.get(String(artifactId));
      if (!page) return text({ error: { code: "not_found", message: "no such artifact" } }, true);
      if (!page.live) return text({ error: { code: "taken_down", message: "this page is taken down" } }, true);
      return text({ artifactId, version: page.versions.length, base: `${VIEWER}/`, policy: PAGE_POLICY, html: page.versions.at(-1) });
    },
  );

  // The version check of revise_artifact, reduced: baseVersion must be the newest.
  mcp.registerTool(
    "revise_page",
    {
      description: "Save a new version (prototype stand-in for revise_artifact).",
      inputSchema: loose({ artifactId: "The page", baseVersion: "The version read", html: "The new document" }),
      _meta: { ui: { visibility: ["model", "app"] } },
    },
    async ({ artifactId, baseVersion, html }) => {
      const page = pages.get(String(artifactId));
      if (!page) return text({ error: { code: "not_found", message: "no such artifact" } }, true);
      if (baseVersion !== page.versions.length)
        return text({ error: { code: "conflict", message: `the page is at version ${page.versions.length}` } }, true);
      page.versions.push(String(html));
      return text({ artifactId, version: page.versions.length });
    },
  );

  mcp.registerTool(
    "take_down_page",
    {
      description: "Take the page down (prototype stand-in for take_down_artifact).",
      inputSchema: loose({ artifactId: "The page" }),
      _meta: { ui: { visibility: ["model"] } },
    },
    async ({ artifactId }) => {
      const page = pages.get(String(artifactId));
      if (!page) return text({ error: { code: "not_found", message: "no such artifact" } }, true);
      page.live = false;
      return text({ artifactId, live: false });
    },
  );

  // The interface. Plain HTML and script, no build step. The policy the host builds from `csp`:
  // the look and the pictures from the viewer's origin, no network, `<base>` only to the viewer.
  mcp.registerResource(
    "Page preview",
    VIEW_URI,
    { mimeType: "text/html;profile=mcp-app", description: "A page, shown in the chat" },
    async () => ({
      contents: [
        {
          uri: VIEW_URI,
          mimeType: "text/html;profile=mcp-app",
          text: VIEW_HTML,
          _meta: { ui: { csp: { resourceDomains: [VIEWER], baseUriDomains: [VIEWER] }, prefersBorder: true } },
        },
      ],
    }),
  );
  return mcp;
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/reset" && request.method === "POST") {
      reset();
      return new Response("ok");
    }
    if (url.pathname !== "/mcp") return new Response("Not found", { status: 404 });
    return createMcpHandler(() => server()).fetch(request);
  },
};
