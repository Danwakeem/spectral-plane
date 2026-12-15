// The runtime logging control, in workerd, through each Worker's real entry.
import { describe, expect, it } from "vitest";
import { newLinkId } from "../../../packages/core/src/ids.ts";
import { bundleSource, KEY, META, startWorkers } from "./workers.mjs";

const settle = () => new Promise((resolve) => setTimeout(resolve, 400));
const lines = (output) => output.split("\n").filter(Boolean);

describe("log-guard", () => {
  it("drops what a module outside the scanned directories logs, in both Workers", async () => {
    const workers = await startWorkers({
      entries: { api: "workers/view/test/fixtures/api-entry.mjs", view: "workers/view/test/fixtures/view-entry.mjs" },
    });
    try {
      const secret = newLinkId();
      // A publish (API fetch), then a view (viewer fetch and API RPC).
      const published = await workers.publish(`${META}<p>x</p>`);
      await fetch(`${workers.urls.api}/healthz`, { headers: { "x-secret": secret } });
      const response = await fetch(`${workers.urls.view}/a/${secret}`);
      expect(response.status).toBe(404);
      // The fixture really ran, and most of its ways were callable.
      expect(Number(response.headers.get("x-tried"))).toBeGreaterThan(20);
      expect((await fetch(`${workers.urls.view}/a/${published}`)).status).toBe(200);
      await settle();
      expect(workers.output()).not.toContain(secret);
      expect(workers.output()).not.toContain("leaked:");
      // The guard's own: the publish.
      expect(lines(workers.output())).toEqual(['log {"event":"publish","status":201}']);
    } finally {
      await workers.dispose();
    }
  });

  it("logs nothing about a link that is looked up, whether it is found, refused or fails", async () => {
    const workers = await startWorkers();
    try {
      const linkId = await workers.publish(`${META}<p>x</p>`);
      const artifactId = await workers.db.prepare("SELECT id FROM artifacts").first("id");
      const headers = {
        Authorization: `Bearer ${KEY}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      };
      const post = (path, body) => fetch(workers.urls.api + path, { method: "POST", headers, body });
      const lookup = (link) => post("/v1/artifacts/lookup", JSON.stringify({ link }));
      const tool = (name, args) =>
        post("/mcp", JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }));
      const link = `https://speck.page/a/${linkId}`;

      const statuses = [];
      for (const response of [
        await lookup(link),
        await lookup(`http://speck.page/a/${linkId}`),
        await post("/v1/artifacts/lookup", `{"link":"${link}"`),
        await tool("get_artifact", { link }),
        await tool("get_artifact", link),
        await tool("read_artifact", { artifactId, version: 1 }),
      ]) {
        statuses.push(response.status);
        await response.text();
      }
      // Failures inside the store: the one thing these requests may log.
      await workers.db.prepare("ALTER TABLE links RENAME TO gone").run();
      for (const response of [await lookup(link), await tool("get_artifact", { link })]) {
        expect(await response.text()).not.toContain(linkId);
      }

      await settle();
      expect(statuses.slice(0, 3)).toEqual([200, 404, 400]);
      expect(workers.output()).not.toContain(linkId);
      const logged = lines(workers.output());
      expect(logged[0]).toBe('log {"event":"publish","status":201}');
      // Over HTTP the failure is the API's own 500; the MCP SDK turns its tool's into a result.
      expect(logged.slice(1)).toEqual(['error {"event":"error","status":500,"errorClass":"api_request"}']);
    } finally {
      await workers.dispose();
    }
  });

  it("logs a revision as its status alone, over both adapters, and refusals not at all", async () => {
    const workers = await startWorkers();
    try {
      const linkId = await workers.publish(`${META}<p>x</p>`);
      const artifactId = await workers.db.prepare("SELECT id FROM artifacts").first("id");
      const headers = {
        Authorization: `Bearer ${KEY}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      };
      const post = (path, body) => fetch(workers.urls.api + path, { method: "POST", headers, body: JSON.stringify(body) });
      const html = `${META}<p>https://speck.page/a/${linkId}</p>`;
      const update = (baseVersion) => post(`/v1/artifacts/${artifactId}/versions`, { baseVersion, html, title: linkId });
      const restore = { name: "revise_artifact", arguments: { artifactId, baseVersion: 2, fromVersion: 1 } };

      const statuses = [(await update(1)).status, (await update(7)).status];
      await (await post("/mcp", { jsonrpc: "2.0", id: 1, method: "tools/call", params: restore })).text();

      await settle();
      expect(statuses).toEqual([201, 409]);
      expect(lines(workers.output())).toEqual([
        'log {"event":"publish","status":201}',
        'log {"event":"revise","status":201}',
        'log {"event":"revise","status":200}',
      ]);
    } finally {
      await workers.dispose();
    }
  });

  it("prints a record of closed-set values only, checked at write time", async () => {
    const workers = await startWorkers({
      apiScript: await bundleSource(`
        import "./packages/core/src/log-guard.ts";
        import { WorkerEntrypoint } from "cloudflare:workers";
        export class ViewResolver extends WorkerEntrypoint {}
        import { writeRecord } from "./packages/core/src/log-guard.ts";
        import { logEvent } from "./packages/core/src/log.ts";
        export default { fetch(request) {
          const s = "secretvalue";
          const ok = { event: "error", status: 500, errorClass: "view_request" };
          let reads = 0;
          for (const bad of [
            undefined, null, s, 1, [], [s], {}, { ...ok, extra: s }, { ...ok, [Symbol(s)]: s },
            { ...ok, event: s }, { ...ok, status: s }, { ...ok, status: 99 }, { ...ok, status: 600 },
            { ...ok, status: 200.5 }, { ...ok, errorClass: s }, { ...ok, event: { toString: () => s } },
            { status: 500 }, { event: "error" }, { ...ok, flag: "spectral-revise" }, { ...ok, reason: "timeout" },
          ]) writeRecord(bad);
          // The one line this guard used to print besides these, a record of the flag lookups, is gone: it is printed no more.
          writeRecord({ event: "flag", flag: "spectral-revise", reason: "timeout" });
          logEvent(s, 500);
          logEvent("error", 500, s);
          console.log(ok);
          console.log(JSON.stringify(ok));
          writeRecord({ event: "publish", get status() { return reads++ ? s : 201; } });
          writeRecord({ ...ok, toJSON: () => s });
          writeRecord(ok);
          logEvent("publish", 200);
          return new Response("done");
        } };`),
    });
    try {
      expect(await (await fetch(workers.urls.api)).text()).toBe("done");
      await settle();
      expect(lines(workers.output())).toEqual([
        'log {"event":"publish","status":201}',
        'error {"event":"error","status":500,"errorClass":"view_request"}',
        'log {"event":"publish","status":200}',
      ]);
    } finally {
      await workers.dispose();
    }
  });
});
