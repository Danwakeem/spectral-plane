// Showing a page in the chat (T-0092, R-0015 task 1): show_page, preview_page, the interface resource and
// GET /v1/artifacts/{id}/preview. One test per line of the task's threat model and acceptance criteria 1 and 2.
import { sha256Hex, viewState } from "@spectral/core";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { artifactStore } from "../src/store";
import { call, E2E_KEY, env, headers, httpPublish, KEY, linkIdOf, META, migrate, OTHER_KEY, rpc, tool } from "./helpers";

const FOUNDER = "founder-test-key";
const URI = "ui://speck/page-preview-1";

beforeAll(migrate);
afterEach(() => vi.restoreAllMocks());

const post = (path: string, body: unknown, key: string | null) =>
  call(path, { method: "POST", headers: headers(key, { "Content-Type": "application/json" }), body: JSON.stringify(body) });
const html = (text: string) => `<!doctype html>${META}<p>${text}</p>`;
const NEVER = "0194f1a2-0000-7000-8000-000000000000";

async function publish(text: string, key = KEY) {
  const response = await httpPublish({ title: `page ${text}`, html: html(text) }, key);
  expect(response.status).toBe(201);
  const body = await response.json<{ artifactId: string; viewUrl: string }>();
  return { artifactId: body.artifactId, link: linkIdOf(body.viewUrl), viewUrl: body.viewUrl };
}
async function makeAccount() {
  const response = await post("/v1/accounts", {}, FOUNDER);
  expect(response.status).toBe(201);
  return response.json<{ accountId: string; key: string }>();
}
const httpPreview = (id: string, key: string | null = KEY) => call(`/v1/artifacts/${id}/preview`, { headers: headers(key) });
const mcpPreview = (id: string, key: string | null = KEY) => tool("preview_page", { artifactId: id }, key);
const mcpShow = (args: unknown, key: string | null = KEY) => tool("show_page", args, key);

/** What a caller gets from both adapters for one page: [http status, http body, mcp isError, mcp structuredContent]. */
async function both(id: string, key: string | null = KEY) {
  const h = await httpPreview(id, key);
  const m = await mcpPreview(id, key);
  return { http: { status: h.status, body: await h.json<any>() }, mcp: { isError: m.isError, body: m.structuredContent, text: m.content[0]!.text } };
}
const GONE = { error: { code: "not_found", message: "no such artifact" } };

describe("the tools and the interface (criterion 1)", () => {
  it("lists show_page with its interface and preview_page for the interface only; every other tool is for the model alone", async () => {
    const { result } = await rpc("tools/list", {});
    const byName = new Map<string, any>(result.tools.map((t: any) => [t.name, t]));
    expect(byName.get("show_page")._meta).toEqual({ ui: { resourceUri: URI, visibility: ["model", "app"] } });
    expect(byName.get("preview_page")._meta).toEqual({ ui: { visibility: ["app"] } });
    // The three comment tools (T-0095) are for both; every other tool is for the model alone.
    const comments = ["list_comments", "add_comment", "set_comment_resolved"];
    for (const name of comments) expect(byName.get(name)._meta, name).toEqual({ ui: { visibility: ["model", "app"] } });
    // save_comment (T-0101) is for the interface alone, like preview_page.
    expect(byName.get("save_comment")._meta).toEqual({ ui: { visibility: ["app"] } });
    // read_page (T-0282) is for the interface alone too.
    expect(byName.get("read_page")._meta).toEqual({ ui: { visibility: ["app"] } });
    const others = result.tools.filter((t: any) => t.name !== "show_page" && t.name !== "preview_page" && t.name !== "read_page" && t.name !== "save_comment" && !comments.includes(t.name));
    expect(others).toHaveLength(19);
    for (const t of others) expect(t._meta, t.name).toEqual({ ui: { visibility: ["model"] } });
  });

  it("tells the agent when to show a page, and never offers the html or a link", async () => {
    const { result } = await rpc("tools/list", {});
    const { description } = result.tools.find((t: any) => t.name === "show_page");
    expect(description).toContain("After publishing or revising a page, show it to a person who is in a chat app that draws interfaces");
    expect(description).toContain("call it again to show a new version");
    expect(result.tools.find((t: any) => t.name === "preview_page").description).toContain("interface of show_page only");
  });

  it("reads the interface as text/html;profile=mcp-app, asking for the viewer's origin and nothing else", async () => {
    const { result } = await rpc("resources/read", { uri: URI });
    expect(result.contents).toHaveLength(1);
    const [content] = result.contents;
    expect(content.uri).toBe(URI);
    expect(content.mimeType).toBe("text/html;profile=mcp-app");
    // No connectDomains, frameDomains, domain or permissions: the interface has no network, no frames and no fixed origin.
    expect(content._meta).toEqual({ ui: { csp: { resourceDomains: ["https://speck.page"], baseUriDomains: ["https://speck.page"] }, prefersBorder: true, preferredDisplayMode: "fullscreen" } });
    expect(content.text).toContain('const BASE = "https://speck.page/";');
    expect(content.text).not.toContain("__VIEW_BASE__");
  });

  it("is an interface that frames the page with allow-scripts only, calls only read_page, preview_page, save_comment and the three comment tools, builds nothing from html and sets no timer", async () => {
    const { text } = (await rpc("resources/read", { uri: URI })).result.contents[0];
    expect(text).toContain('sandbox="allow-scripts"');
    expect(text).not.toContain("allow-same-origin");
    expect(text).not.toMatch(/setTimeout|setInterval|requestAnimationFrame/);
    // The tools it calls (T-0095 added the three comment tools; it was preview_page alone), and the one source of messages it
    // believes for calls (a pick from the page's frame is only a hint, and is checked against the stored html).
    expect([...text.matchAll(/name: "([a-z_]+)"/g)].map((m) => m[1])).toEqual(["read_page", "preview_page", "save_comment", "add_comment", "list_comments", "set_comment_resolved"]);
    expect(text).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|querySelector/);
    expect(text).toContain("event.source !== window.parent");
    expect(text).toContain("<!DOCTYPE html><base href=");
  });

  it("has the comment library in it as plain source: no placeholder left, and no bundler helper that the chat app's frame does not have (T-0115)", async () => {
    const { text } = (await rpc("resources/read", { uri: URI })).result.contents[0];
    for (const placeholder of ["__PAGE_COMMENTS_LIB__", "__VIEW_BASE__", "__LOOK_STYLES__"]) expect(text).not.toContain(placeholder);
    // The library is read in as its own source text; a bundler that adds `__name(...)` calls to it (esbuild's keepNames) would
    // break it and the frame script made from it, where no such helper exists. The vitest pool does not bundle as Wrangler does,
    // so this holds the text here; browser-test/comment-library.test.mjs holds the text of a Worker built as production is.
    expect(text).toMatch(/^const LIB = \(function pageCommentsLib\(\) \{/m);
    expect(text).not.toContain("__name");
    expect(text).toContain("<script>(function(){");
    expect(text).not.toMatch(/(?:<script>\(function\(\)\{[^]*?)__name/);
  });

  it("carries the text of each look the viewer serves, which cannot close the <style> or the <script> it goes into (T-0096)", async () => {
    const { text } = (await rpc("resources/read", { uri: URI })).result.contents[0];
    const literal = /^const LOOKS = (.*);$/m.exec(text)![1]!;
    const looks = JSON.parse(literal) as Record<string, string>;
    expect(Object.keys(looks).sort()).toEqual(["/_sdk/@speck/look@0.1.0/look.css", "/_sdk/@speck/look@0.2.0/look.css"]);
    for (const css of Object.values(looks)) {
      expect(css).toContain("@font-face");
      expect(css).not.toMatch(/<\/style/i);
      // Fonts are the viewer's, by absolute address.
      expect(css).toContain('url("https://speck.page/_sdk/@speck/look@');
      expect(css.replace(/\/\*[\s\S]*?\*\//g, "")).not.toMatch(/url\((?!["']?https:\/\/speck\.page\/)/);
    }
    expect(literal).not.toMatch(/</);
    expect(text).not.toContain("__LOOK_STYLES__");
  });

});

describe("show_page (criterion 2)", () => {
  it("answers {artifactId, title, version, live}: no html and no link, by id and by link", async () => {
    const page = await publish("show me");
    for (const args of [{ artifactId: page.artifactId }, { link: page.viewUrl }, { link: page.link }]) {
      const r = await mcpShow(args);
      expect(r.isError).toBe(false);
      expect(r.structuredContent).toEqual({ artifactId: page.artifactId, title: "page show me", version: 1, live: true });
      const whole = JSON.stringify(r);
      expect(whole).not.toContain(page.link);
      expect(whole).not.toContain("/a/");
      expect(whole).not.toContain("<p>");
      expect(whole).not.toContain("<!doctype");
      expect(r.content[0]!.text).toBe(JSON.stringify(r.structuredContent));
    }
  });

  it("says live false for a page that is taken down, still without the html, and not_found for anyone who may not reach it", async () => {
    const page = await publish("down");
    expect((await post(`/v1/artifacts/${page.artifactId}/take-down`, {}, KEY)).status).toBe(201);
    expect((await mcpShow({ artifactId: page.artifactId })).structuredContent).toEqual({ artifactId: page.artifactId, title: "page down", version: 1, live: false });
    const other = await mcpShow({ artifactId: page.artifactId }, E2E_KEY);
    expect(other.isError).toBe(true);
    expect(other.structuredContent).toEqual(GONE);
    expect((await mcpShow({ artifactId: NEVER })).structuredContent).toEqual(GONE);
  });

  it("is refused with no key, and from a web page", async () => {
    const page = await publish("keyless");
    expect((await mcpShow({ artifactId: page.artifactId }, null)).structuredContent.error.code).toBe("unauthorized");
    const response = await call("/mcp", {
      method: "POST",
      headers: headers(KEY, { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Origin: "https://evil.example" }),
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "show_page", arguments: { artifactId: page.artifactId } } }),
    });
    expect(await response.text()).toContain("unauthorized");
  });

});

describe("preview_page and GET /v1/artifacts/{id}/preview (criterion 2)", () => {
  it("gives the owner the current html exactly as published, the same over HTTP and MCP, with the viewer's policy", async () => {
    const text = `${META}<p>café ☃ <b>bold</b></p><script>var x = "</scr" + "ipt>";</script>`;
    const page = await httpPublish({ title: "bytes", html: `<!doctype html>${text}` });
    const { artifactId } = await page.json<{ artifactId: string }>();
    const { http, mcp } = await both(artifactId);
    const expected = {
      artifactId,
      title: "bytes",
      version: 1,
      html: `<!doctype html>${text}`,
      // The viewer's own policy for https://speck.page, less `sandbox` and `frame-ancestors`.
      policy:
        "default-src 'none'; script-src 'unsafe-inline' https://speck.page/_sdk/; style-src 'unsafe-inline' https://speck.page/_sdk/; " +
        "img-src data: blob: https://speck.page/_sdk/ https://speck.page/i/; font-src data: https://speck.page/_sdk/; media-src data: blob:; " +
        "connect-src https://speck.page/s/; form-action 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; webrtc 'block'",
    };
    expect(http).toEqual({ status: 200, body: expected });
    expect(mcp.isError).toBe(false);
    expect(mcp.body).toEqual(expected);
    // The html is written out once: the text of the answer is a short line.
    expect(mcp.text).toBe("Version 1 of the page, for the interface.");
  });

  it("builds the policy from the viewer's constant: every directive of it but the two a <meta> cannot carry", async () => {
    const { CSP } = await import("../../view/src/header-constants");
    const page = await publish("policy");
    const { policy } = (await mcpPreview(page.artifactId)).structuredContent;
    const own = (d: string) => !/^(sandbox|frame-ancestors)\b/.test(d);
    const fill = (d: string) => d.replaceAll("{sdk}", "https://speck.page/_sdk/").replaceAll("{state}", "https://speck.page/s/").replaceAll("{images}", "https://speck.page/i/");
    expect(policy.split("; ")).toEqual(CSP.split("; ").filter(own).map(fill));
    expect(policy).not.toMatch(/sandbox|frame-ancestors|\{/);
  });

  it("shows the newest version after a revision, which is what the viewer shows", async () => {
    const page = await publish("v1");
    const revised = await post(`/v1/artifacts/${page.artifactId}/versions`, { baseVersion: 1, html: html("v2 text") }, KEY);
    expect(revised.status).toBe(201);
    const { http } = await both(page.artifactId);
    expect(http.body.version).toBe(2);
    expect(http.body.html).toBe(html("v2 text"));
    const viewed = await artifactStore(env).readLinked(await sha256Hex(page.link));
    expect(new TextDecoder().decode(viewed!)).toBe(http.body.html);
  });

  it("gives the founder's reach to an account's page, and the account's own key", async () => {
    const account = await makeAccount();
    const page = await publish("mine", account.key);
    for (const key of [account.key, FOUNDER]) {
      const { http, mcp } = await both(page.artifactId, key);
      expect(http.status).toBe(200);
      expect(http.body.html).toBe(html("mine"));
      expect(mcp.body).toEqual(http.body);
    }
    // The house keys are not the account's, and the founder's reach stops at e2e's pages.
    for (const key of [KEY, OTHER_KEY, E2E_KEY]) {
      const { http, mcp } = await both(page.artifactId, key);
      expect({ http, mcp: [mcp.isError, mcp.body] }, key).toEqual({ http: { status: 404, body: GONE }, mcp: [true, GONE] });
    }
    const e2e = await publish("e2e's", E2E_KEY);
    expect((await both(e2e.artifactId, FOUNDER)).http.status).toBe(404);
    expect((await both(e2e.artifactId, KEY)).http.status).toBe(404);
    expect((await both(e2e.artifactId, E2E_KEY)).http.status).toBe(200);
  });

  it("answers another account, a taken-down page, a suspended account and a page that never was exactly alike", async () => {
    const a = await makeAccount();
    const b = await makeAccount();
    const mine = await publish("a's", a.key);
    // Another account.
    const reference = await both(NEVER, b.key);
    expect(reference.http).toEqual({ status: 404, body: GONE });
    expect(await both(mine.artifactId, b.key)).toEqual(reference);
    expect(await both("not-an-id", a.key)).toEqual(reference);
    expect(await both(mine.artifactId, null)).not.toEqual(reference); // no key: unauthorized, as everywhere
    expect((await both(mine.artifactId, null)).http.status).toBe(401);
    // Taken down, by the owner and then by the founder; put back, it shows again.
    const down = await post(`/v1/artifacts/${mine.artifactId}/take-down`, {}, a.key);
    expect(down.status).toBe(201);
    const { takedownId } = await down.json<{ takedownId: number }>();
    expect(await both(mine.artifactId, a.key)).toEqual(reference);
    expect(await both(mine.artifactId, FOUNDER)).toEqual(reference);
    expect((await post(`/v1/artifacts/${mine.artifactId}/put-back`, { takedownId }, a.key)).status).toBe(200);
    expect((await both(mine.artifactId, a.key)).http.status).toBe(200);
    // Suspended: the owner's keys are refused, and the founder's reach finds nothing to show.
    expect((await post(`/v1/accounts/${a.accountId}/suspend`, {}, FOUNDER)).status).toBe(200);
    expect(await both(mine.artifactId, FOUNDER)).toEqual(reference);
    expect((await both(mine.artifactId, a.key)).http.status).toBe(401);
    expect((await post(`/v1/accounts/${a.accountId}/restore`, {}, FOUNDER)).status).toBe(200);
    expect((await both(mine.artifactId, FOUNDER)).http.status).toBe(200);
  });

  it("refuses a caller with no key, and a web page's request, like any other", async () => {
    const page = await publish("keyless");
    const none = await both(page.artifactId, null);
    expect(none.http.status).toBe(401);
    expect(none.mcp.body.error.code).toBe("unauthorized");
    const fromPage = await call(`/v1/artifacts/${page.artifactId}/preview`, { headers: headers(KEY, { Origin: "https://evil.example" }) });
    expect(fromPage.status).toBe(401);
  });

  it("is a GET only, and answers no-store with no key or link in it", async () => {
    const page = await publish("headers");
    const wrongMethod = await call(`/v1/artifacts/${page.artifactId}/preview`, { method: "POST", headers: headers(KEY), body: "{}" });
    expect(wrongMethod.status).toBe(404);
    const response = await httpPreview(page.artifactId);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await response.text();
    for (const secret of [KEY, page.link, "/a/"]) expect(body).not.toContain(secret);
    const mcp = JSON.stringify(await mcpPreview(page.artifactId));
    for (const secret of [KEY, page.link]) expect(mcp).not.toContain(secret);
  });

  it("previews a page of 1 MiB", async () => {
    const filler = "x".repeat(1_048_576 - html("").length - 1);
    const big = html(filler);
    expect(new TextEncoder().encode(big).length).toBeLessThanOrEqual(1_048_576);
    const published = await httpPublish({ title: "big", html: big });
    expect(published.status).toBe(201);
    const { artifactId } = await published.json<{ artifactId: string }>();
    const { http, mcp } = await both(artifactId);
    expect(http.status).toBe(200);
    expect(http.body.html).toBe(big);
    expect(mcp.body.html).toBe(big);
    // Serialised once: the text of the answer does not hold it.
    expect(mcp.text.length).toBeLessThan(100);
  });
});

describe("preview_page with stateOnly: the shown page's saved data (T-0279)", () => {
  const data = (id: unknown, key: string | null = KEY, stateOnly: unknown = true) => tool("preview_page", { artifactId: id, stateOnly }, key);
  const set = async (artifactId: string, key: string, value: unknown) => expect((await tool("set_state", { artifactId, key, value, baseSeq: 0 }, KEY)).isError).toBe(false);

  it("answers {seq, visitorsCanChange, slots} in the /s/ shape, without the html or a key's label", async () => {
    const page = await publish("with data");
    expect((await data(page.artifactId)).structuredContent).toEqual({ seq: 0, visitorsCanChange: true, slots: {} });
    await set(page.artifactId, "count", 7);
    await set(page.artifactId, "names", { a: "Ann" });
    const answered = await data(page.artifactId);
    expect(answered.isError).toBe(false);
    expect(answered.structuredContent).toEqual({
      seq: 2,
      // The caller owns the page, so their change would be allowed (T-0280).
      visitorsCanChange: true,
      slots: { count: { value: 7, seq: 1, at: expect.any(String), by: "agent" }, names: { value: { a: "Ann" }, seq: 2, at: expect.any(String), by: "agent" } },
    });
    expect(JSON.stringify(answered)).not.toMatch(/<p>|doctype|"html"/);
    expect(answered.content[0]!.text).toBe("The page's saved data, for the interface.");
    // The viewer's /s/ gives the same seq and slots for this page.
    const viewed = await viewState({ linkId: page.link }, { store: artifactStore(env) });
    expect(viewed.ok && { ...viewed.value, visitorsCanChange: true }).toEqual(answered.structuredContent);
  });

  it("is refused exactly as the full answer is: another caller, a taken-down page, an unknown or bad id, no key", async () => {
    const page = await publish("not yours");
    await set(page.artifactId, "count", 1);
    const stranger = (await makeAccount()).key;
    const same = async (id: unknown, key: string | null = KEY) => {
      const [full, only] = [await tool("preview_page", { artifactId: id }, key), await data(id, key)];
      expect(only.isError).toBe(true);
      expect(only.structuredContent).toEqual(full.structuredContent);
      return only.structuredContent;
    };
    expect(await same(page.artifactId, stranger)).toEqual(GONE);
    expect(await same(page.artifactId, E2E_KEY)).toEqual(GONE);
    expect(await same(NEVER)).toEqual(GONE);
    expect(await same("not-an-id")).toEqual(GONE);
    expect((await same(page.artifactId, null)).error.code).toBe("unauthorized");
    expect((await post(`/v1/artifacts/${page.artifactId}/take-down`, {}, KEY)).status).toBe(201);
    expect(await same(page.artifactId)).toEqual(GONE);
  });

  it("takes only true or false: false is the full answer, anything else is refused, and the HTTP route has no such option", async () => {
    const page = await publish("flag");
    expect((await data(page.artifactId, KEY, false)).structuredContent.html).toBe(html("flag"));
    expect((await data(page.artifactId, KEY, "yes")).structuredContent.error.code).toBe("invalid_request");
    const route = await call(`/v1/artifacts/${page.artifactId}/preview?stateOnly=true`, { headers: headers(KEY) });
    expect((await route.json<{ html: string }>()).html).toBe(html("flag"));
  });
});

describe("read_page: the chat view's read-only tool (T-0282)", () => {
  const read = (artifactId: unknown, rest: object = {}, key: string | null = KEY) => tool("read_page", { artifactId, ...rest }, key);

  it("is listed as read-only, for the interface only, with a title; only it and list_comments have annotations", async () => {
    const { result } = await rpc("tools/list", {});
    const listed = result.tools.find((t: any) => t.name === "read_page");
    expect(listed.annotations).toEqual({ readOnlyHint: true });
    expect(listed._meta).toEqual({ ui: { visibility: ["app"] } });
    expect(listed.title).toBe("Read the shown page");
    expect(Object.keys(listed.inputSchema.properties)).toEqual(["artifactId", "stateOnly"]);
    expect(result.tools.filter((t: any) => t.annotations !== undefined).map((t: any) => [t.name, t.annotations]).sort()).toEqual([
      ["list_comments", { readOnlyHint: true }],
      ["read_page", { readOnlyHint: true }],
    ]);
  });

  it("answers exactly as preview_page reads: the page, and with stateOnly its saved data", async () => {
    const owner = await makeAccount();
    const published = await (await httpPublish({ title: "read me", html: html("read me") }, owner.key)).json<{ artifactId: string }>();
    expect((await tool("set_state", { artifactId: published.artifactId, key: "count", value: 3, baseSeq: 0 }, owner.key)).isError).toBe(false);
    for (const args of [{}, { stateOnly: false }, { stateOnly: true }, { stateOnly: "yes" }]) {
      const [was, only] = [await tool("preview_page", { artifactId: published.artifactId, ...args }, owner.key), await read(published.artifactId, args, owner.key)];
      expect(only).toEqual(was);
    }
    expect((await read(published.artifactId, {}, owner.key)).structuredContent.saveComment).toBe(true);
  });

  it("refuses a write as invalid, whatever it holds, and writes nothing", async () => {
    const page = await publish("never written");
    for (const write of [{ key: "count", baseSeq: 0, valueJson: "1" }, null, false, ""]) {
      for (const rest of [{ write }, { write, stateOnly: true }]) {
        const refused = await read(page.artifactId, rest);
        expect(refused.isError).toBe(true);
        expect(refused.structuredContent.error.code).toBe("invalid_request");
      }
    }
    expect((await read(page.artifactId, { stateOnly: true })).structuredContent).toEqual({ seq: 0, visitorsCanChange: true, slots: {} });
  });

  it("refuses as preview_page does: unknown, another caller's, taken down, and no key", async () => {
    const page = await publish("not for all");
    const stranger = (await makeAccount()).key;
    const same = async (id: unknown, key: string | null = KEY) => {
      for (const rest of [{}, { stateOnly: true }]) {
        const [was, only] = [await tool("preview_page", { artifactId: id, ...rest }, key), await read(id, rest, key)];
        expect(only.isError).toBe(true);
        expect(only).toEqual(was);
      }
      return (await read(id, {}, key)).structuredContent;
    };
    expect(await same(page.artifactId, stranger)).toEqual(GONE);
    expect(await same(NEVER)).toEqual(GONE);
    expect(await same("not-an-id")).toEqual(GONE);
    expect((await same(page.artifactId, null)).error.code).toBe("unauthorized");
    expect((await post(`/v1/artifacts/${page.artifactId}/take-down`, {}, KEY)).status).toBe(201);
    expect(await same(page.artifactId)).toEqual(GONE);
  });
});
