// The runtime logging control, in workerd, through each Worker's real entry.
import { describe, expect, it } from "vitest";
import { newLinkId } from "../../../packages/core/src/ids.ts";
import { bundleSource, META, startWorkers } from "./workers.mjs";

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
      expect(lines(workers.output())).toEqual(['log {"event":"publish","status":201}']);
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
            { status: 500 }, { event: "error" },
          ]) writeRecord(bad);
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
