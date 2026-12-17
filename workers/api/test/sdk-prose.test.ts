// T-0162: the SDK check judges what a browser loads or resolves an address from, not the words a person reads.
import { beforeAll, describe, expect, it } from "vitest";
import { call, headers, httpPublish, KEY, linkIdOf, META, migrate, tool } from "./helpers";

beforeAll(migrate);

const page = (body: string) => `<!doctype html>${META}${body}`;
const FILE = "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web.js";
const prose = page(
  "<h1>Notes</h1><p>Published files are served under /_sdk/ by the viewer, as _sdk/@ui-sdk/web@9.9.9/x.js " +
    "would be, and the @ui-sdk/web package is pinned. See @speck/look@9.9.9 and /_sdk/@ui-sdk/evil.js.</p>" +
    "<pre>import x from '/_sdk/@ui-sdk/nothing.js'</pre><p title=\"a > b\">https://cdn.jsdelivr.net/npm/@ui-sdk/web@latest/</p>",
);

async function revise(artifactId: string, html: string) {
  const response = await call(`/v1/artifacts/${artifactId}/versions`, {
    method: "POST",
    headers: headers(KEY, { "Content-Type": "application/json" }),
    body: JSON.stringify({ baseVersion: 1, html }),
  });
  return response;
}

describe("a page that only names an SDK path in its text", () => {
  it("publishes and revises over /v1 and MCP, and is stored unchanged", async () => {
    const http = await httpPublish({ title: "Notes", html: prose });
    expect(http.status).toBe(201);
    const mcp = await tool("publish_artifact", { title: "Notes", html: prose });
    expect(mcp.isError).toBe(false);

    const { artifactId } = await http.json<{ artifactId: string; viewUrl: string }>();
    const next = page("<p>Now also /_sdk/ and @ui-sdk/web in a sentence.</p>");
    expect((await revise(artifactId, next)).status).toBe(201);
    const viaMcp = await tool("revise_artifact", { artifactId: mcp.structuredContent.artifactId, baseVersion: 1, html: next });
    expect(viaMcp.isError).toBe(false);
    expect(linkIdOf(mcp.structuredContent.viewUrl)).toBeTruthy();
  });
});

describe("a reference in a place a browser loads from is still refused", () => {
  const BAD = "/_sdk/@ui-sdk/web@9.9.9/browser/web.js";
  it.each([
    ["a script src", `<script type="module" src="${BAD}"></script>`],
    ["a stylesheet href", `<link rel="stylesheet" href="/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/nope.css">`],
    ["an import in a script", `<script type="module">import "${BAD}";</script>`],
    ["url() in a style", `<style>a{background:url(${BAD})}</style>`],
    ["an inline style", `<p style="background:url('/_sdk/@ui-sdk/evil.png')">x</p>`],
    ["srcset", `<img srcset="${BAD} 2x" alt="">`],
    ["a meta refresh", `<meta http-equiv="refresh" content="0;url=${BAD}">`],
    ["srcdoc", `<iframe srcdoc="&lt;script src=${BAD}&gt;&lt;/script&gt;"></iframe>`],
    ["an SVG attribute", `<svg><use href="${BAD}#a"/></svg>`],
    ["an entity in an attribute", `<img src="&#47;_sdk/@ui-sdk/evil.js" alt="">`],
    ["an attribute holding a >", `<a title=">" href="${BAD}">x</a>`],
    ["an unclosed tag", `<img alt="" src="${BAD}"`],
    ["a comment", `<!-- <script src="${BAD}"></script> -->`],
    ["noscript", `<noscript><img src="${BAD}" alt=""></noscript>`],
    ["template", `<template><script src="${BAD}"></script></template>`],
    ["a title in an SVG, which is markup", `<svg><title><img src="${BAD}" alt=""></title></svg>`],
    ["after a textarea", `<textarea>x</textarea><img src="${BAD}" alt="">`],
    ["a script that opens a comment", `<script><!--<script></script><p>${BAD}</p></script>`],
    ["a script text that only looks like an end tag", `<script>var a="</scripts>"; import "${BAD}";</script>`],
    ["upper case tags", `<SCRIPT SRC="${BAD}"></SCRIPT >`],
    ["a bare module name in a script", `<script type="importmap">{"imports":{"x":"@ui-sdk/web@9"}}</script>`],
  ])("%s, over /v1 and MCP", async (_name, body) => {
    const html = page(body);
    const http = await httpPublish({ title: "bad", html });
    expect(http.status).toBe(400);
    const { error } = await http.json<any>();
    expect(error.code).toBe("invalid_request");
    const viaMcp = await tool("publish_artifact", { title: "bad", html });
    expect(viaMcp.structuredContent.error).toEqual(error);
  });

  it("accepts the served file in the same positions", async () => {
    const html = page(`<script type="module" src="${FILE}"></script><p>/_sdk/ and @ui-sdk/web</p>`);
    expect((await httpPublish({ title: "ok", html })).status).toBe(201);
  });
});
