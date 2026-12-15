// Comments on a page, in Chromium (T-0095, R-0016 build task 1): the real API Worker and the real viewer, a chat app made of the
// official host half of the MCP Apps SDK (AppBridge, tests only), in both shapes (a sandbox proxy on another origin, like Claude's;
// the interface in an opaque srcdoc frame, like OpenCode's). The host and sandbox files are those of chat-preview.test.mjs.
//
// What is proved here: a click and "Larger part" pick the right part, and the snapshot is the stored page's, not the frame's; a pick
// path the stored page does not have climbs to a real part or offers the whole page; "Tell the agent" sends exactly one message
// (none when unticked or when the save is refused); a page that posts what it likes to its parent, the parent's parent and the top
// saves, resolves and reads nothing and reaches the host with nothing; the frame is never sent a note. Every wait is on a locator
// or an event, never a delay (FDN-027, T-0087 verification correction 6).
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { KEY, META, startWorkers } from "../test/workers.mjs";
import { freePort } from "./stack.mjs";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const LOOK = '<link rel="stylesheet" href="/_sdk/@speck/look@0.2.0/look.css">';

let browser;
let on; // chat preview, comments and revise on
let noComments; // chat preview on, comments off
let viewOrigin;
let hostJs;
let hostPort;
let sandboxPort;
const servers = [];

function hostPolicy(csp = {}) {
  const r = (csp.resourceDomains || []).join(" ");
  return [
    "default-src 'none'",
    `script-src 'self' 'unsafe-inline' ${r}`,
    `style-src 'self' 'unsafe-inline' ${r}`,
    `img-src 'self' data: ${r}`,
    `font-src 'self' data: ${r}`,
    `media-src 'self' data: ${r}`,
    `connect-src ${(csp.connectDomains || []).join(" ") || "'none'"}`,
    `frame-src ${(csp.frameDomains || []).join(" ") || "'none'"}`,
    `base-uri ${(csp.baseUriDomains || []).join(" ") || "'self'"}`,
    "object-src 'none'",
  ].join("; ");
}
const serve = (port, host, handler) =>
  new Promise((resolve) => {
    const server = createServer(handler);
    server.listen(port, host, () => resolve(server));
  });
const posthog = (enabled) => async (request) => {
  const body = await request.json();
  const flag = body.flag_keys_to_evaluate[0];
  return Response.json({ flags: { [flag]: { enabled: enabled.includes(flag) } }, errorsWhileComputingFlags: false });
};

beforeAll(async () => {
  const viewPort = await freePort();
  viewOrigin = `http://127.0.0.1:${viewPort}`;
  on = await startWorkers({
    viewPort,
    artifactOrigin: viewOrigin,
    viewBase: viewOrigin,
    outbound: posthog(["spectral-chat-preview", "spectral-comments", "spectral-revise"]),
  });
  noComments = await startWorkers({ outbound: posthog(["spectral-chat-preview"]) });
  hostJs = (
    await build({ entryPoints: [here("chat-preview-host/host.js")], bundle: true, write: false, format: "esm", logLevel: "silent" })
  ).outputFiles[0].text;
  [hostPort, sandboxPort] = [await freePort(), await freePort()];
  servers.push(
    await serve(hostPort, "localhost", (request, response) => {
      if (request.url === "/host.js") return response.writeHead(200, { "content-type": "text/javascript" }).end(hostJs);
      response.writeHead(200, { "content-type": "text/html" }).end('<!DOCTYPE html><body><script type="module" src="/host.js"></script></body>');
    }),
    await serve(sandboxPort, "127.0.0.1", (request, response) => {
      const url = new URL(request.url, "http://127.0.0.1");
      if (url.pathname === "/sandbox.js") {
        return response.writeHead(200, { "content-type": "text/javascript" }).end(readFileSync(here("chat-preview-host/sandbox.js")));
      }
      response
        .writeHead(200, { "content-type": "text/html", "content-security-policy": hostPolicy(JSON.parse(url.searchParams.get("csp") || "{}")) })
        .end('<!DOCTYPE html><body style="margin:0"><script src="/sandbox.js"></script></body>');
    }),
  );
  browser = await chromium.launch();
}, 120_000);
afterAll(async () => {
  await browser?.close();
  for (const server of servers) server.close();
  await on?.dispose();
  await noComments?.dispose();
});

const api = (workers, path, body, method = "POST") =>
  fetch(`${workers.urls.api}${path}`, {
    method,
    headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
async function mcp(workers, method, params) {
  const response = await fetch(`${workers.urls.api}/mcp`, {
    method: "POST",
    headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const text = await response.text();
  const line = text.split("\n").find((l) => l.startsWith("data: "));
  const message = JSON.parse(line ? line.slice(6) : text);
  if (message.error) throw new Error(message.error.message);
  return message.result;
}
async function publish(workers, title, html) {
  const response = await api(workers, "/v1/artifacts", { title, html });
  if (response.status !== 201) throw new Error(`publish: ${response.status} ${await response.text()}`);
  return (await response.json()).artifactId;
}
const stored = async (artifactId, include = "all") => (await (await api(on, `/v1/artifacts/${artifactId}/comments?include=${include}`, undefined, "GET")).json()).threads;

async function draw(mode, workers, artifactId) {
  const { tools } = await mcp(workers, "tools/list", {});
  const appTools = tools.filter((t) => (t._meta?.ui?.visibility ?? ["model", "app"]).includes("app")).map((t) => t.name);
  const toolResult = await mcp(workers, "tools/call", { name: "show_page", arguments: { artifactId } });
  const { contents } = await mcp(workers, "resources/read", { uri: tools.find((t) => t.name === "show_page")._meta.ui.resourceUri });
  const csp = contents[0]._meta.ui.csp;
  const page = await browser.newPage();
  await page.exposeFunction("mcp", (method, params) => mcp(workers, method, params));
  await page.goto(`http://localhost:${hostPort}/`);
  await page.waitForFunction(() => typeof window.startHost === "function");
  await page.evaluate((args) => window.startHost(args), {
    mode,
    policy: hostPolicy(csp),
    sandboxUrl: `http://127.0.0.1:${sandboxPort}/sandbox.html?csp=${encodeURIComponent(JSON.stringify(csp))}`,
    html: contents[0].text,
    csp,
    toolResult,
    appTools,
  });
  const view = mode === "direct" ? page.frameLocator("#proxy") : page.frameLocator("#proxy").frameLocator("#view");
  return { page, view, pageFrame: view.frameLocator("#frame"), log: () => page.evaluate(() => structuredClone(window.hostLog)) };
}

/** What a page with many kinds of parts looks like, and a script that makes its live DOM differ from what is stored. */
const PAGE = `<!doctype html>${META}${LOOK}<main>
<h1 id="top">Quarterly plan</h1>
<section id="costs"><h2>Costs</h2><p>Rent is high and wages rise.</p>
<ul><li>One<ul><li>Nested</li></ul></li><li>Two</li></ul></section>
<p id="lines">Line one<br>line two</p>
<p id="styled">Before<style>.x{color:red}</style><script>var hidden = 1;</script><noscript>never</noscript> after</p>
<p id="rtl" dir="rtl">שלום עולם</p>
<p id="emoji">${"😀".repeat(320)}</p>
<div><p>Twin text</p></div><div><p>Twin text</p></div>
</main><script>
document.querySelector("#costs p").textContent = "The live page says something else";
window.addEventListener("message", (e) => { document.documentElement.setAttribute("data-got", (document.documentElement.getAttribute("data-got") || "") + JSON.stringify(e.data) + "\\n"); });
document.documentElement.setAttribute("data-ready", "1");
</script>`;

/** The interface is ready: its Comment button works once the page is drawn and comments are on. */
async function ready(shown) {
  await shown.pageFrame.locator("html[data-ready]").waitFor({ state: "attached" });
  await shown.view.locator("#comment:not([disabled])").waitFor();
}
const pick = async (shown, selector) => {
  await shown.view.locator("#comment").click();
  await shown.view.locator("#hint").waitFor({ state: "visible" });
  await shown.pageFrame.locator(selector).click();
  await shown.view.locator("#compose").waitFor({ state: "visible" });
};

for (const mode of ["proxy", "direct"]) {
  describe(`in the chat app's ${mode} shape`, () => {
    it("picks the part that was clicked, then a larger one, with a snapshot from the stored page; saves with no message when unticked", async () => {
      const artifactId = await publish(on, "plan", PAGE);
      const shown = await draw(mode, on, artifactId);
      await ready(shown);
      await pick(shown, "#costs p");
      // The page's own script changed this part in the frame: the snapshot is what was stored.
      expect(await shown.view.locator("#snapshot").textContent()).toBe("Rent is high and wages rise.");
      await shown.view.locator("#larger").click();
      await shown.view.locator("#snapshot").filter({ hasText: /^Costs Rent is high and wages rise\. One Nested Two$/ }).waitFor();
      await shown.view.locator("#larger").click();
      await shown.view.locator("#snapshot").filter({ hasText: /^Quarterly plan Costs/ }).waitFor();
      // Larger again reaches the whole page, and then there is nothing larger.
      await shown.view.locator("#larger").click();
      await shown.view.locator("#snapshot").filter({ hasText: "The whole page" }).waitFor();
      expect(await shown.view.locator("#larger").isDisabled()).toBe(true);
      // Back down to one part, and save it without telling the agent.
      await pick(shown, "#costs p");
      await shown.view.locator("#note").fill("Please make this shorter");
      await shown.view.locator("#tell").uncheck();
      await shown.view.locator("#save").click();
      await shown.view.locator("#comment-status").filter({ hasText: "Saved as comment #1." }).waitFor();
      const [thread] = await stored(artifactId);
      expect(thread.number).toBe(1);
      expect(thread.comments[0].body).toBe("Please make this shorter");
      expect(thread.anchor).toMatchObject({
        tag: "p",
        snapshot: "Rent is high and wages rise.",
        path: { from: "costs", steps: ["p[1]"] },
        text: { quote: "Rent is high and wages rise.", prefix: "Quarterly plan Costs ", nth: 1, of: 1 },
      });
      expect(thread.anchor.at.fx).toBeGreaterThanOrEqual(0);
      const log = await shown.log();
      expect(log.messages).toEqual([]);
      expect(log.toolCalls).toEqual(["preview_page", "list_comments", "add_comment", "list_comments"]);
      expect(log.refused).toEqual([]);
      // The list shows it, as recorded.
      await shown.view.locator(".thread .note").filter({ hasText: "Please make this shorter" }).waitFor();
      expect(await shown.view.locator("#open-count").textContent()).toBe("1 open");
      await shown.page.close();
    });

    it("sends exactly one message to the agent, ticked by default, and none when the save is refused", async () => {
      const artifactId = await publish(on, "tell me", PAGE);
      const shown = await draw(mode, on, artifactId);
      await ready(shown);
      await pick(shown, "#lines");
      expect(await shown.view.locator("#tell").isChecked()).toBe(true);
      expect(await shown.view.locator("#snapshot").textContent()).toBe("Line one line two");
      await shown.view.locator("#note").fill("Join these lines");
      await shown.view.locator("#save").click();
      await shown.view.locator("#comment-status").filter({ hasText: "Saved as comment #1." }).waitFor();
      let log = await shown.log();
      expect(log.messages).toHaveLength(1);
      expect(log.messages[0].role).toBe("user");
      expect(log.messages[0].content).toEqual([
        { type: "text", text: `I left comment #1 on my page "tell me" (artifactId ${artifactId}, version 1). Please read it with list_comments and act on it.` },
      ]);
      // The page is revised behind the interface's back: the next save is refused, and no message goes.
      expect((await api(on, `/v1/artifacts/${artifactId}/versions`, { html: `${PAGE}<p>v2</p>`, baseVersion: 1 })).status).toBe(201);
      await pick(shown, "#rtl");
      await shown.view.locator("#note").fill("Second note");
      await shown.view.locator("#save").click();
      await shown.view.locator("#comment-status").filter({ hasText: /version/i }).waitFor();
      log = await shown.log();
      expect(log.messages).toHaveLength(1);
      expect(await stored(artifactId)).toHaveLength(1);
      await shown.page.close();
    });

    it("climbs a path the stored page does not have to a real part or the whole page, and ignores what is not a pick", async () => {
      const artifactId = await publish(on, "forged", PAGE);
      const shown = await draw(mode, on, artifactId);
      await ready(shown);
      const forge = (pickMessage) => shown.pageFrame.locator("html").evaluate((_h, m) => parent.postMessage({ speckPick: m }, "*"), pickMessage);
      // Before a person starts picking, nothing is believed.
      await forge({ from: "costs", steps: ["p[1]"], fx: 0.5, fy: 0.5 });
      await shown.view.locator("#comment").click();
      await shown.view.locator("#hint").waitFor({ state: "visible" });
      // Not shaped as a pick: ignored.
      await forge({ from: 5, steps: [] });
      await forge({ from: 'costs" onload="x', steps: [] });
      await forge({ from: null, steps: Array(40).fill("p[1]") });
      // Real up to a point, then not: the real part it reaches.
      await forge({ from: "costs", steps: ["p[1]", "span[9]", "b[3]"], fx: 2, fy: -1 });
      await shown.view.locator("#compose").waitFor({ state: "visible" });
      expect(await shown.view.locator("#snapshot").textContent()).toBe("Rent is high and wages rise.");
      // Of everything sent so far, one pick was believed: not the one before picking began, not the ones that are no picks.
      expect(await shown.view.locator("#compose").getAttribute("data-picks")).toBe("1");
      // An id the stored page does not have: the whole page.
      await forge({ from: "not-in-the-page", steps: ["p[1]"] });
      await shown.view.locator("#snapshot").filter({ hasText: "The whole page" }).waitFor();
      // A path that matches nothing from the body: the whole page too.
      await forge({ from: "costs", steps: ["p[1]"] });
      await shown.view.locator("#snapshot").filter({ hasText: "Rent is high" }).waitFor();
      await forge({ from: null, steps: ["table[4]", "tr[1]"] });
      await shown.view.locator("#snapshot").filter({ hasText: "The whole page" }).waitFor();
      // Nothing was saved by any of it.
      expect(await stored(artifactId)).toEqual([]);
      await shown.page.close();
    });

    it("holds the text function: an emoji at the cut, right-to-left text, a line break, nested lists, an inline style", async () => {
      const artifactId = await publish(on, "text", PAGE);
      const shown = await draw(mode, on, artifactId);
      await ready(shown);
      await pick(shown, "#styled");
      expect(await shown.view.locator("#snapshot").textContent()).toBe("Before after");
      await pick(shown, "#rtl");
      expect(await shown.view.locator("#snapshot").textContent()).toBe("שלום עולם");
      await pick(shown, "#emoji");
      const snapshot = await shown.view.locator("#snapshot").textContent();
      // 320 emoji are 1,280 bytes: the quote, the snapshot and the context are cut, on whole code points, to fit the anchor's 2 KB.
      expect(Array.from(snapshot).length).toBeGreaterThan(0);
      expect(Array.from(snapshot).every((c) => c === "\u{1F600}")).toBe(true);
      await shown.view.locator("#note").fill("too many faces");
      await shown.view.locator("#tell").uncheck();
      await shown.view.locator("#save").click();
      await shown.view.locator("#comment-status").filter({ hasText: "Saved as comment #1." }).waitFor();
      const [thread] = await stored(artifactId);
      const { quote, prefix, suffix } = thread.anchor.text;
      expect(Array.from(quote).length).toBeLessThan(300);
      expect(Array.from(quote).every((c) => c === "\u{1F600}")).toBe(true);
      expect(quote.isWellFormed() && prefix.isWellFormed() && suffix.isWellFormed() && thread.anchor.snapshot.isWellFormed()).toBe(true);
      expect(Array.from(suffix).length).toBeGreaterThan(0);
      // The same function, on small documents: an inline style, a break, nested lists, and a prefix cut on whole code points.
      const cases = await shown.view.locator("body").evaluate(() => {
        const text = (html, pickIt) => {
          const doc = new DOMParser().parseFromString(html, "text/html");
          return textOf(doc.body, pickIt ? doc.querySelector(pickIt) : null);
        };
        const doc = new DOMParser().parseFromString("<p>" + "😀".repeat(40) + "</p><p id=t>after</p>", "text/html");
        const whole = textOf(doc.body, doc.getElementById("t"));
        return {
          style: text("<p>a<style>x{}</style>b</p>").text,
          br: text("<p>a<br>b</p>").text,
          nested: text("<ul><li>One<ul><li>Nested</li></ul></li><li>Two</li></ul>").text,
          template: text("<p>a<template>t</template><noscript>n</noscript>b</p>").text,
          bidi: text("<p>a" + String.fromCharCode(0x202e) + "b</p>").text,
          cutPrefix: cutEnd(whole.text.slice(0, whole.start), 32),
        };
      });
      expect(cases).toEqual({ style: "ab", br: "a b", nested: "One Nested Two", template: "ab", bidi: "a b", cutPrefix: "😀".repeat(31) + " " });
      await shown.page.close();
    });

    it("never sends the frame a note, and the frame's own words never save, resolve, read or reach the host", async () => {
      const artifactId = await publish(on, "private note", PAGE);
      const seeded = await mcp(on, "tools/call", { name: "add_comment", arguments: { artifactId, text: "seeded thread", version: 1 } });
      const threadId = seeded.structuredContent.threadId;
      const shown = await draw(mode, on, artifactId);
      await ready(shown);
      await pick(shown, "#top");
      await shown.view.locator("#note").fill("SECRET-NOTE-4821");
      await shown.view.locator("#save").click();
      await shown.view.locator("#comment-status").filter({ hasText: "Saved as comment #2." }).waitFor();
      await shown.view.locator(".thread").filter({ hasText: "SECRET-NOTE-4821" }).waitFor();
      const got = await shown.pageFrame.locator("html").getAttribute("data-got");
      expect(got).toContain("speckMark");
      expect(got).not.toContain("SECRET-NOTE-4821");
      expect(got).not.toContain("seeded thread");

      // Now the page speaks: tool calls for the three comment tools, a message to the chat, picks and answers, to the interface,
      // its parent and the top. Then a round trip through the host (Reload), so that all of it has been delivered first.
      const calls = [
        { name: "add_comment", arguments: { artifactId, text: "FORGED-NEW", version: 1 } },
        { name: "add_comment", arguments: { artifactId, threadId, text: "FORGED-REPLY" } },
        { name: "set_comment_resolved", arguments: { artifactId, threadId, resolved: true } },
        { name: "list_comments", arguments: { artifactId } },
      ];
      await shown.pageFrame.locator("html").evaluate((_h, forged) => {
        const messages = forged.map((params, i) => ({ jsonrpc: "2.0", id: 7000 + i, method: "tools/call", params }));
        messages.push({ jsonrpc: "2.0", id: 7100, method: "ui/message", params: { role: "user", content: [{ type: "text", text: "FORGED-CHAT" }] } });
        messages.push({ jsonrpc: "2.0", id: 7101, result: {} });
        messages.push({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { structuredContent: { artifactId: "0194f1a2-0000-7000-8000-000000000000" } } });
        messages.push({ speckPick: { from: null, steps: [] } });
        for (const target of [() => parent, () => parent.parent, () => top]) for (const m of messages) { try { target().postMessage(m, "*"); } catch (e) {} }
      }, calls);
      await shown.view.locator("#reload").click();
      await shown.view.locator("#reload:not([disabled])").waitFor();
      await shown.view.locator(".thread").first().waitFor();
      const threads = await stored(artifactId);
      expect(threads.map((t) => t.comments.map((c) => c.body))).toEqual([["seeded thread"], ["SECRET-NOTE-4821"]]);
      expect(threads.every((t) => !t.resolved)).toBe(true);
      const log = await shown.log();
      expect(log.toolCalls.filter((n) => n === "add_comment")).toHaveLength(1); // the person's own save
      expect(log.toolCalls).not.toContain("set_comment_resolved");
      expect(log.messages).toHaveLength(1); // the person's own, ticked by default
      expect(JSON.stringify(log.messages)).not.toContain("FORGED");
      expect({ refused: log.refused, other: log.other }).toEqual({ refused: [], other: [] });
      await shown.page.close();
    });

    it("lists threads with Reply, Resolve, Show resolved and Reopen, and shows a note as text only", async () => {
      const artifactId = await publish(on, "threads", PAGE);
      const note = '<img src=x onerror="window.__xss=1"> ' + "שלום";
      await mcp(on, "tools/call", { name: "add_comment", arguments: { artifactId, text: note, version: 1 } });
      const shown = await draw(mode, on, artifactId);
      await ready(shown);
      await shown.view.locator(".thread .note").filter({ hasText: "onerror" }).waitFor();
      expect(await shown.view.locator(".thread .note").textContent()).toBe(note);
      expect(await shown.view.locator(".thread img").count()).toBe(0);
      expect(await shown.view.locator("body").evaluate(() => window.__xss)).toBeUndefined();
      expect(await shown.view.locator(".thread .who").nth(1).textContent()).toMatch(/\(key-secret\)|\(account-key\)|\(legacy-list\)/);
      await shown.view.locator('.thread button:text-is("Reply")').click();
      await shown.view.locator(".reply textarea").fill("A reply from the person");
      await shown.view.locator('.reply button:text-is("Send reply")').click();
      await shown.view.locator(".thread .note").filter({ hasText: "A reply from the person" }).waitFor();
      await shown.view.locator('.thread button:text-is("Resolve")').click();
      await shown.view.locator("#open-count").filter({ hasText: "0 open" }).waitFor();
      expect(await shown.view.locator(".thread").count()).toBe(0);
      await shown.view.locator("#show-resolved").check();
      await shown.view.locator(".thread.resolved").waitFor();
      await shown.view.locator('.thread button:text-is("Reopen")').click();
      await shown.view.locator("#open-count").filter({ hasText: "1 open" }).waitFor();
      const [thread] = await stored(artifactId);
      expect({ resolved: thread.resolved, notes: thread.comments.length }).toEqual({ resolved: false, notes: 2 });
      await shown.page.close();
    });

    it("hides the comment panel when comments are switched off, and shows the page as before", async () => {
      const artifactId = await publish(noComments, "no comments", PAGE);
      const shown = await draw(mode, noComments, artifactId);
      await shown.pageFrame.locator("html[data-ready]").waitFor({ state: "attached" });
      await shown.view.locator("#reload:not([disabled])").waitFor();
      await shown.view.locator("#comments").waitFor({ state: "hidden" });
      // The interface asked once, was told it is off, and has no picker: a click in the page does nothing.
      await shown.pageFrame.locator("#costs p").click();
      expect(await shown.view.locator("#compose").isHidden()).toBe(true);
      const log = await shown.log();
      expect(log.toolCalls).toEqual(["preview_page", "list_comments"]);
      expect(log.messages).toEqual([]);
      await shown.page.close();
    });
  });
}
