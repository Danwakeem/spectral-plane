// The look reaches a page shown in the chat as text inside the interface (T-0096), so that a chat app that blocks the frame's
// <base> or the request to the viewer still draws the page in our look. One source of truth: the interface carries the very
// files this viewer serves. How it draws is browser-test/chat-preview.test.mjs.
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LOOK_VERSIONS, lookPath } from "../../../packages/core/src/look.ts";
import { KEY, startWorkers, VIEW_ORIGIN } from "./workers.mjs";

let workers;
let text;
beforeAll(async () => {
  workers = await startWorkers();
  const response = await fetch(`${workers.urls.api}/mcp`, {
    method: "POST",
    headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "resources/read", params: { uri: "ui://speck/page-preview-1" } }),
  });
  const body = await response.text();
  const line = body.split("\n").find((l) => l.startsWith("data: "));
  text = JSON.parse(line ? line.slice(6) : body).result.contents[0].text;
}, 60_000);
afterAll(() => workers?.dispose());

const literal = () => {
  const found = /^const LOOKS = (.*);$/m.exec(text);
  expect(found).not.toBeNull();
  return found[1];
};

describe("the look inside the page preview's interface", () => {
  it("is, for every version, the text of the file the viewer serves, with only its font addresses made absolute", async () => {
    const looks = JSON.parse(literal());
    expect(Object.keys(looks).sort()).toEqual(LOOK_VERSIONS.map(lookPath).sort());
    for (const version of LOOK_VERSIONS) {
      const path = lookPath(version);
      const file = await readFile(new URL(`../assets${path}`, import.meta.url), "utf8");
      // What the viewer serves is that file (sdk.test.mjs holds the served bytes to the repository's).
      const served = await (await fetch(`${workers.urls.view}${path}`)).text();
      expect(served, path).toBe(file);
      const dir = VIEW_ORIGIN + path.slice(0, path.lastIndexOf("/") + 1);
      // Every url() is the viewer's own address, and taking the origin and directory off gives the file back.
      const urls = [...looks[path].matchAll(/url\(([^)]*)\)/g)].map((m) => m[1].replace(/^["']|["']$/g, ""));
      expect(urls.length).toBeGreaterThan(0);
      for (const url of urls) expect(url.startsWith(dir), url).toBe(true);
      expect(looks[path].replaceAll(dir, ""), path).toBe(file);
    }
  });

  it("cannot close the <style> it goes into, nor the <script> it travels in", () => {
    const looks = JSON.parse(literal());
    for (const [path, css] of Object.entries(looks)) expect(css, path).not.toMatch(/<\/style/i);
    // The carrying literal never holds a "<" at all.
    expect(literal()).not.toContain("<");
    expect(literal()).not.toMatch(/<\/script|<!--/i);
  });
});
