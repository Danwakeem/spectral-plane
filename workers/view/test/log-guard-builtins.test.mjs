// The log guard against what Node compatibility adds (T-0255), in workerd with the flags and compatibility date the
// Workers deploy with. Each path is run twice: without the guard, which shows whether it is a way to print at all,
// and with it, where nothing may come out.
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closing, printing, silent } from "./fixtures/builtin-paths.mjs";
import { bundleSource, compatibilityDate, startWorkers } from "./workers.mjs";

const GUARD = 'import "./packages/core/src/log-guard.ts";';
const source = (first) => `
  ${first}
  import { closing, printing, silent } from "./workers/view/test/fixtures/builtin-paths.mjs";
  import { WorkerEntrypoint } from "cloudflare:workers";
  export class ViewResolver extends WorkerEntrypoint {}
  const paths = { ...printing, ...silent, ...closing };
  export default { async fetch(request) {
    const name = new URL(request.url).pathname.slice(1);
    try {
      await paths[name]("leaked:" + name + ":end");
    } catch {
      return new Response("threw");
    }
    return new Response("ran");
  } };`;
// The closing ones last: each takes a stream away from whatever follows it.
const NAMES = Object.keys({ ...printing, ...silent, ...closing });
const settle = () => new Promise((resolve) => setTimeout(resolve, 500));

async function run(first) {
  const workers = await startWorkers({ apiScript: await bundleSource(source(first)) });
  try {
    const answers = {};
    for (const name of NAMES) answers[name] = await (await fetch(`${workers.urls.api}/${name}`)).text();
    await settle();
    return { answers, output: workers.output() };
  } finally {
    await workers.dispose();
  }
}

describe("log-guard against Node's built-ins", () => {
  let bare, guarded;
  beforeAll(async () => {
    bare = await run("");
    guarded = await run(GUARD);
  });

  it.each(Object.keys({ ...printing, ...closing }))("%s prints without the guard, and not with it", (name) => {
    expect(bare.output).toContain(`leaked:${name}:end`);
    expect(guarded.output).not.toContain(`leaked:${name}:end`);
    expect(guarded.answers[name]).toBe(bare.answers[name]);
  });

  it.each(Object.keys(silent))("%s prints nothing, with the guard or without", (name) => {
    expect(bare.output).not.toContain(`leaked:${name}:end`);
    expect(guarded.output).not.toContain(`leaked:${name}:end`);
  });

  it("lets nothing at all out with the guard", () => {
    expect(guarded.output).toBe("");
  });
});

// Not a log: what is published on a diagnostics channel is handed to a Tail Worker, and passes no console method, so
// the guard does not see it. Neither Worker has a tail consumer. Held here so that a change is noticed.
describe("diagnostics_channel", () => {
  let instance;
  afterAll(() => instance?.dispose());

  it("reaches a Tail Worker and not the log", async () => {
    let output = "";
    const shared = { modules: true, compatibilityDate: await compatibilityDate("api") };
    instance = new Miniflare(
      convertV4MiniflareOptions({
        handleStructuredLogs: (log) => (output += `${log.message}\n`),
        workers: [
          {
            ...shared,
            name: "producer",
            tails: ["tail"],
            script: await bundleSource(`
              ${GUARD}
              import { channel } from "node:diagnostics_channel";
              export default { fetch() {
                channel("spectral-test").publish({ line: "leaked:channel:end" });
                return new Response("ran");
              } };`),
          },
          {
            ...shared,
            name: "tail",
            kvNamespaces: ["SEEN"],
            script: `export default { async tail(events, env) {
              const published = events.flatMap((e) => e.diagnosticsChannelEvents);
              if (published.length) await env.SEEN.put("published", JSON.stringify(published));
            } };`,
          },
        ],
      }),
    );
    expect(await (await instance.dispatchFetch("http://producer/")).text()).toBe("ran");
    const seen = await instance.getKVNamespace("SEEN", "tail");
    await expect.poll(() => seen.get("published"), { timeout: 10_000 }).toContain("leaked:channel:end");
    expect(output).toBe("");
  });
});
