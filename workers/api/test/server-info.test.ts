// What the MCP server says it is (T-0284): the name a chat app shows and the planet it draws beside it.
import { beforeAll, describe, expect, it } from "vitest";
import { call, env, headers, KEY, migrate, rpc } from "./helpers";

beforeAll(migrate);

const META_KEY = "io.modelcontextprotocol/serverInfo";

/** `server/discover` of revision 2026-07-28, where the server's information travels in the result's `_meta`. */
async function discover() {
  const response = await call("/mcp", {
    method: "POST",
    headers: headers(KEY, {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2026-07-28",
      "Mcp-Method": "server/discover",
    }),
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "server/discover",
      params: {
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    }),
  });
  const text = await response.text();
  expect(response.status, text).toBe(200);
  return JSON.parse(text.startsWith("{") ? text : /^data: ([^\r\n]*)/m.exec(text)![1]!).result;
}

describe("serverInfo", () => {
  it("answers the title, the website and the planet, the same in initialize and in the newest revision", async () => {
    const info = (await rpc("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "t", version: "1" } })).result.serverInfo;
    expect(info).toEqual({
      name: "spectral-api",
      version: "0.1.0",
      title: "Spectral Plane",
      websiteUrl: new URL(env.APP_ORIGIN!).origin,
      icons: [{ src: expect.stringMatching(/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/), mimeType: "image/png", sizes: ["128x128"] }],
    });
    expect((await discover())._meta[META_KEY]).toEqual(info);
    expect(JSON.stringify(info).length).toBeLessThan(12_000);

    const png = Uint8Array.from(atob(info.icons[0].src.split(",")[1]), (c) => c.charCodeAt(0));
    expect(png.length).toBeLessThan(10 * 1024);
    // The PNG signature, then the IHDR chunk, whose first two words are the width and the height.
    expect([...png.slice(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(String.fromCharCode(...png.slice(12, 16))).toBe("IHDR");
    const size = new DataView(png.buffer);
    expect([size.getUint32(16), size.getUint32(20)]).toEqual([128, 128]);
  });
});
