// The artifact origin as deployed (R-0003 Task D, T-0022): the two Workers' own
// configs, and both Workers started with exactly those values.
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { KEY, META, startWorkers } from "./workers.mjs";

const ORIGIN = "https://speck.page";
const config = async (worker) => JSON.parse(await readFile(new URL(`../../${worker}/wrangler.jsonc`, import.meta.url), "utf8"));

describe("the deployed artifact origin", () => {
  it("is the same in spectral-api (VIEW_BASE) and spectral-view (ARTIFACT_ORIGIN)", async () => {
    const { vars: api } = await config("api");
    const { vars: view } = await config("view");
    expect(view.ARTIFACT_ORIGIN).toBe(ORIGIN);
    expect(api.VIEW_BASE).toBe(view.ARTIFACT_ORIGIN);
  });

  it("is a bare https origin, not a workers.dev address", async () => {
    const { vars } = await config("view");
    expect(new URL(vars.ARTIFACT_ORIGIN).origin).toBe(vars.ARTIFACT_ORIGIN);
    expect(vars.ARTIFACT_ORIGIN).not.toMatch(/workers\.dev/);
  });

  it("names the API's own workers.dev host exactly, and allows no local host (T-0235)", async () => {
    const { vars } = await config("api");
    expect(vars.API_ORIGIN).toBe("https://spectral-api.spectral-plane.workers.dev");
    expect(vars).not.toHaveProperty("DEV_HOSTS");
  });

  it("names the viewer's own workers.dev host exactly, and allows no local host (T-0236)", async () => {
    const { vars } = await config("view");
    expect(vars.VIEW_ORIGIN).toBe("https://spectral-view.spectral-plane.workers.dev");
    expect(vars).not.toHaveProperty("DEV_HOSTS");
  });

  it("keeps the viewer reachable on workers.dev, and routes unset (the Custom Domain is manual)", async () => {
    const view = await config("view");
    expect(view.workers_dev).toBe(true);
    expect(view).not.toHaveProperty("routes");
  });
});

describe("both Workers under the production configuration", () => {
  let workers;
  beforeAll(async () => {
    workers = await startWorkers({ production: true });
  });
  afterAll(() => workers?.dispose());

  const LINK = new RegExp(`^${ORIGIN.replaceAll(".", "\\.")}/a/[0-9a-z]{26}$`);
  const publishMcp = async () => {
    const response = await fetch(`${workers.urls.api}/mcp`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${KEY}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "publish_artifact", arguments: { title: "origin mcp", html: `${META}<p>origin mcp</p>` } },
      }),
    });
    const text = await response.text();
    return JSON.parse(text.startsWith("{") ? text : text.match(/^data: (\{.*\})$/m)[1]);
  };

  it("publishes over HTTP with a link on https://speck.page", async () => {
    const response = await fetch(`${workers.urls.api}/v1/artifacts`, {
      method: "POST",
      headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ title: "origin http", html: `${META}<p>origin http</p>` }),
    });
    expect(response.status).toBe(201);
    expect((await response.json()).viewUrl).toMatch(LINK);
  });

  it("publishes over MCP with a link on https://speck.page", async () => {
    const reply = await publishMcp();
    expect(reply.result.isError).toBe(false);
    expect(reply.result.structuredContent.viewUrl).toMatch(LINK);
  });

  it("serves a published link, whose CSP names https://speck.page/_sdk/ and no workers.dev origin", async () => {
    const link = (await publishMcp()).result.structuredContent.viewUrl;
    const response = await fetch(workers.urls.view + new URL(link).pathname);
    expect(response.status).toBe(200);
    const csp = response.headers.get("content-security-policy");
    expect(csp).toContain(`script-src 'unsafe-inline' ${ORIGIN}/_sdk/;`);
    // The four SDK sources, the one address a page may show pictures from (T-0084: after img-src's SDK source),
    // the planet's two exact addresses (T-0117), and the one address a page may call for its state (R-0007 §5).
    expect(csp).toContain(`connect-src ${ORIGIN}/s/;`);
    expect(csp.match(/https:\/\/[^\s;]+/g)).toEqual([
      ...Array(3).fill(`${ORIGIN}/_sdk/`),
      `${ORIGIN}/i/`,
      `${ORIGIN}/favicon.ico`,
      `${ORIGIN}/favicon.svg`,
      `${ORIGIN}/_sdk/`,
      `${ORIGIN}/s/`,
    ]);
    expect(csp).not.toContain("workers.dev");
  });
});
