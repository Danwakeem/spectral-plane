// Finding and reading a published artifact (R-0005 §3.1 and §4, Task A), through
// both adapters.
import { sha256Hex } from "@spectral/core";
import { beforeAll, describe, expect, it } from "vitest";
import { call, E2E_KEY, env, headers, httpPublish, KEY, linkIdOf, META, migrate, OTHER_KEY, tool } from "./helpers";

beforeAll(migrate);

interface Page {
  artifactId: string;
  linkId: string;
  viewUrl: string;
}

async function publish(title: string, html: string, key = KEY): Promise<Page> {
  const response = await httpPublish({ title, html }, key);
  expect(response.status).toBe(201);
  const { artifactId, viewUrl } = await response.json<any>();
  return { artifactId, viewUrl, linkId: linkIdOf(viewUrl) };
}

const getById = (artifactId: string, key = KEY) => call(`/v1/artifacts/${artifactId}`, { headers: headers(key) });
const lookup = (body: unknown, key: string | null = KEY) =>
  call("/v1/artifacts/lookup", {
    method: "POST",
    headers: headers(key, { "Content-Type": "application/json" }),
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const read = (artifactId: string, version: unknown, key = KEY) =>
  call(`/v1/artifacts/${artifactId}/versions/${version}`, { headers: headers(key) });

/** Everything a caller can tell apart in an HTTP answer. */
async function seen(response: Response) {
  return { status: response.status, headers: [...response.headers], body: await response.text() };
}

const OLD_HOST = "https://spectral-view.spectral-plane.workers.dev";

describe("a page published by one key is found and read by another", () => {
  const pages: [string, string][] = [
    [
      "a byte order mark, non-ASCII text and a trailing newline",
      `\uFEFF<!doctype html>${META}<p>héllo 🪐 \u2028 \u0000 \uFEFF</p>\r\n`,
    ],
    ["no trailing newline", `<!doctype html>${META}<p>héllo</p>`],
  ];

  it.each(pages)("reads exactly the published bytes over both adapters: %s", async (_name, html) => {
    const { artifactId } = await publish("Bytes", html);
    const expected = new TextEncoder().encode(html);

    const response = await read(artifactId, 1, OTHER_KEY);
    expect(response.status).toBe(200);
    const viaHttp = await response.json<any>();
    const viaMcp = await tool("read_artifact", { artifactId, version: 1 }, OTHER_KEY);

    expect(viaMcp.isError).toBe(false);
    expect(JSON.parse(viaMcp.content[0]!.text)).toEqual(viaMcp.structuredContent);
    for (const body of [viaHttp, viaMcp.structuredContent]) {
      expect(body).toEqual({ artifactId, version: 1, title: "Bytes", html });
      expect(new TextEncoder().encode(body.html)).toEqual(expected);
    }
  });

  it("finds it by ID, by full link on either host and by bare link ID", async () => {
    const html = `${META}<p>found</p>`;
    const { artifactId, linkId, viewUrl } = await publish("Findable", html);
    expect(viewUrl).toBe(`https://speck.page/a/${linkId}`);
    const expected = {
      artifactId,
      title: "Findable",
      version: 1,
      createdAt: expect.any(String),
      createdBy: "agent:test",
      link: { createdAt: expect.any(String), revokedAt: null },
      takedown: null,
      visibility: "public",
      appUrl: `https://app.speck.page/pages/${artifactId}`,
      versions: [
        {
          version: 1,
          title: "Findable",
          createdAt: expect.any(String),
          createdBy: "agent:test",
          bytes: new TextEncoder().encode(html).byteLength,
          sha256: await sha256Hex(html),
        },
      ],
    };

    const byId = await getById(artifactId, OTHER_KEY);
    expect([byId.status, await byId.json()]).toEqual([200, expected]);
    expect((await tool("get_artifact", { artifactId }, OTHER_KEY)).structuredContent).toEqual(expected);

    // A shared link often comes back with a tracking query or a fragment; the viewer ignores both.
    for (const link of [viewUrl, `${OLD_HOST}/a/${linkId}`, linkId, `${viewUrl}?utm_source=chat#top`]) {
      const response = await lookup({ link }, OTHER_KEY);
      expect([link, response.status, await response.json()]).toEqual([link, 200, expected]);
      const result = await tool("get_artifact", { link }, OTHER_KEY);
      expect([link, result.isError, result.structuredContent]).toEqual([link, false, expected]);
    }
  });

  it("finds a revoked link and shows when it was revoked", async () => {
    const { artifactId, linkId } = await publish("Revoked", META);
    const revokedAt = "2026-12-01T00:00:00.000Z";
    await env.DB.prepare("UPDATE links SET revoked_at = ? WHERE artifact_id = ?").bind(revokedAt, artifactId).run();

    for (const body of [
      await (await lookup({ link: linkId })).json<any>(),
      await (await getById(artifactId)).json<any>(),
      (await tool("get_artifact", { link: linkId })).structuredContent,
    ]) {
      expect(body.artifactId).toBe(artifactId);
      expect(body.link.revokedAt).toBe(revokedAt);
    }
    expect((await read(artifactId, 1)).status).toBe(200);
  });
});

describe("a link must be written as one", () => {
  let page: Page;
  beforeAll(async () => {
    page = await publish("Written", META);
  });

  // `~` stands for the link id of a page that exists, so each is refused for its form alone.
  it.each([
    ["a space for a host", "https:// /a/~"],
    ["a space in the host", "https://speck page/a/~"],
    ["no host", "https:///a/~"],
    ["a leading space", " https://speck.page/a/~"],
    ["a trailing space", "https://speck.page/a/~ "],
    ["a trailing newline", "https://speck.page/a/~\n"],
    ["a newline after the query", "https://speck.page/a/~?x\n"],
    ["a leading newline", "\nhttps://speck.page/a/~"],
    ["a tab in the scheme", "ht\ttps://speck.page/a/~"],
    ["a tab in the host", "https://speck\t.page/a/~"],
    ["a newline in the path", "https://speck.page/a/\n~"],
    ["backslashes", "https:\\\\speck.page\\a\\~"],
    ["a backslash in the path", "https://speck.page/a\\~"],
    ["one slash", "https:/speck.page/a/~"],
    ["no slashes", "https:speck.page/a/~"],
    ["three slashes", "https:///speck.page/a/~"],
    ["no scheme", "speck.page/a/~"],
    ["no scheme, two slashes", "//speck.page/a/~"],
    ["a path alone", "/a/~"],
    ["http", "http://speck.page/a/~"],
    ["another scheme", "blob:https://speck.page/a/~"],
    ["a user name", "https://someone@speck.page/a/~"],
    ["a user name and password", "https://someone:secret@speck.page/a/~"],
    ["an empty user name", "https://@speck.page/a/~"],
    ["the default port", "https://speck.page:443/a/~"],
    ["an empty port", "https://speck.page:/a/~"],
    ["a port that is no number", "https://speck.page:x/a/~"],
    ["a percent-encoded host", "https://speck%2epage/a/~"],
    ["a non-ASCII host", "https://spéck.page/a/~"],
    ["a soft hyphen in the host", "https://spe\u00adck.page/a/~"],
    ["a Kelvin sign in the host", "https://spec\u212a.page/a/~"],
    ["a shortened IP address", "https://127.1/a/~"],
    ["a dot segment", "https://speck.page/x/../a/~"],
    ["an encoded dot segment", "https://speck.page/%2e/a/~"],
    ["a doubled slash", "https://speck.page//a/~"],
    ["a trailing slash", "https://speck.page/a/~/"],
    ["an encoded query mark", "https://speck.page/a/~%3Fx"],
    ["a space around the bare id", " ~"],
  ])("refuses %s, over both adapters", async (_name, form) => {
    const link = form.replace("~", page.linkId);
    const response = await lookup({ link });
    expect([response.status, await response.json()]).toEqual([
      404,
      { error: { code: "not_found", message: "no such artifact" } },
    ]);
    const result = await tool("get_artifact", { link });
    expect([result.isError, result.structuredContent.error.code]).toEqual([true, "not_found"]);
  });

  it.each([
    ["the bare id", "~"],
    ["the viewer's host", "https://speck.page/a/~"],
    ["the old host", `${OLD_HOST}/a/~`],
    ["any other host", "https://other.example/a/~"],
    ["another port", "https://speck.page:8443/a/~"],
    ["capitals in the scheme and host", "HTTPS://Speck.Page/a/~"],
    ["a query", "https://speck.page/a/~?utm_source=chat&x=a b"],
    ["a fragment", "https://speck.page/a/~#a part"],
    ["an empty query", "https://speck.page/a/~?"],
  ])("accepts %s, over both adapters", async (_name, form) => {
    const link = form.replace("~", page.linkId);
    const response = await lookup({ link });
    expect([response.status, (await response.json<any>()).artifactId]).toEqual([200, page.artifactId]);
    expect((await tool("get_artifact", { link })).structuredContent.artifactId).toBe(page.artifactId);
  });
});

describe("history", () => {
  /** Adds versions as a later increment will, all sharing version 1's file. */
  async function addVersions(artifactId: string, from: number, to: number, title: string | null) {
    const insert = env.DB.prepare(
      `INSERT INTO versions (artifact_id, version, r2_key, sha256, bytes, created_at, created_by, title)
       SELECT artifact_id, ?, r2_key, sha256, bytes, created_at, 'agent:other', ? FROM versions
        WHERE artifact_id = ? AND version = 1`,
    );
    await env.DB.batch(Array.from({ length: to - from + 1 }, (_, i) => insert.bind(from + i, title, artifactId)));
    await env.DB.prepare("UPDATE artifacts SET current_version = ? WHERE id = ?").bind(to, artifactId).run();
  }

  it("lists the newest 100 versions, newest first; older ones are still read by number", async () => {
    const { artifactId } = await publish("Long", META);
    await addVersions(artifactId, 2, 150, "Later");

    const body = await (await getById(artifactId)).json<any>();
    expect(body.version).toBe(150);
    expect(body.versions.map((v: any) => v.version)).toEqual(Array.from({ length: 100 }, (_, i) => 150 - i));
    expect((await tool("get_artifact", { artifactId })).structuredContent.versions).toEqual(body.versions);
    expect(await (await read(artifactId, 1)).json()).toMatchObject({ version: 1, title: "Long", html: META });
    expect(await (await read(artifactId, 150)).json()).toMatchObject({ version: 150, title: "Later" });
  });

  it("shows the artifact's title for a row without one, and a row's own title otherwise", async () => {
    const { artifactId } = await publish("Artifact title", META);
    await addVersions(artifactId, 2, 2, "Own title");
    await env.DB.prepare("UPDATE versions SET title = NULL WHERE artifact_id = ? AND version = 1")
      .bind(artifactId)
      .run();

    const titles = (body: any) => body.versions.map((v: any) => [v.version, v.title]);
    const expected = [
      [2, "Own title"],
      [1, "Artifact title"],
    ];
    expect(titles(await (await getById(artifactId)).json())).toEqual(expected);
    expect(titles((await tool("get_artifact", { artifactId })).structuredContent)).toEqual(expected);
    expect(await (await read(artifactId, 1)).json()).toMatchObject({ title: "Artifact title" });
    expect((await tool("read_artifact", { artifactId, version: 2 })).structuredContent.title).toBe("Own title");
  });

  it("answers not_found for a version that does not exist or whose file was erased", async () => {
    const { artifactId } = await publish("Erased", META);
    const missing = await seen(await read(artifactId, 2));
    expect(missing.status).toBe(404);
    expect(JSON.parse(missing.body).error.code).toBe("not_found");

    await env.ARTIFACTS.delete(`artifacts/${artifactId}/v1.html`);
    expect(await seen(await read(artifactId, 1))).toEqual(missing);
    expect((await tool("read_artifact", { artifactId, version: 1 })).structuredContent).toEqual(
      JSON.parse(missing.body),
    );
    expect((await getById(artifactId)).status).toBe(200);
  });
});

describe("unknown, malformed and not permitted are one answer", () => {
  const unknownId = "01890000-0000-7000-8000-000000000000";
  const unknownLink = "0".repeat(26);
  let mine: Page;
  let e2e: Page;
  beforeAll(async () => {
    mine = await publish("Mine", META);
    e2e = await publish("[e2e] smoke", META, E2E_KEY);
  });

  /** Each case: a name, the caller's key and what it asks for. */
  const refused = (): [string, string, { artifactId: string } | { link: string }][] => [
    ["an unknown ID", KEY, { artifactId: unknownId }],
    ["a malformed ID", KEY, { artifactId: "nope" }],
    ["an empty ID", KEY, { artifactId: "" }],
    ["an ID in capitals", KEY, { artifactId: mine.artifactId.toUpperCase() }],
    ["a link ID given as an ID", KEY, { artifactId: mine.linkId }],
    ["an ID too long for the database", KEY, { artifactId: "a".repeat(3_000_000) }],
    ["an unknown link", KEY, { link: unknownLink }],
    ["an unknown full link", KEY, { link: `https://speck.page/a/${unknownLink}` }],
    ["an empty link", KEY, { link: "" }],
    ["an ID given as a link", KEY, { link: mine.artifactId }],
    ["a short link", KEY, { link: mine.linkId.slice(1) }],
    ["a link in capitals", KEY, { link: mine.linkId.toUpperCase() }],
    ["a link with a trailing slash", KEY, { link: `${mine.viewUrl}/` }],
    ["a link under another path", KEY, { link: `https://speck.page/b/${mine.linkId}` }],
    ["a deeper path", KEY, { link: `https://speck.page/x/a/${mine.linkId}` }],
    ["a link with no https", KEY, { link: `http://speck.page/a/${mine.linkId}` }],
    ["a link with a newline", KEY, { link: `${mine.linkId}\n` }],
    ["e2e's page by ID, to another key", KEY, { artifactId: e2e.artifactId }],
    ["e2e's page by link, to another key", KEY, { link: e2e.viewUrl }],
    ["another key's page by ID, to e2e", E2E_KEY, { artifactId: mine.artifactId }],
    ["another key's page by link, to e2e", E2E_KEY, { link: mine.viewUrl }],
  ];

  it("gives the same status, headers and body to every one, on both adapters", async () => {
    const http = await seen(await getById(unknownId));
    expect(http.status).toBe(404);
    expect(JSON.parse(http.body)).toEqual({ error: { code: "not_found", message: "no such artifact" } });
    const mcp = await tool("get_artifact", { artifactId: unknownId });
    expect(mcp.isError).toBe(true);

    for (const [name, key, input] of refused()) {
      // An empty or enormous ID cannot be put in an address.
      if ("link" in input) expect([name, await seen(await lookup(input, key))]).toEqual([name, http]);
      else if (input.artifactId && input.artifactId.length < 100) {
        expect([name, await seen(await getById(input.artifactId, key))]).toEqual([name, http]);
      }
      expect([name, await tool("get_artifact", input, key)]).toEqual([name, mcp]);

      if ("artifactId" in input) {
        if (input.artifactId && input.artifactId.length < 100) {
          expect([name, await seen(await read(input.artifactId, 1, key))]).toEqual([name, http]);
        }
        const result = await tool("read_artifact", { ...input, version: 1 }, key);
        expect([name, result]).toEqual([name, mcp]);
      }
    }
  });

  it("does not tell a version that exists from one that does not, across the boundary", async () => {
    const unknown = await seen(await read(unknownId, 1));
    for (const [artifactId, key] of [
      [e2e.artifactId, KEY],
      [mine.artifactId, E2E_KEY],
    ] as const) {
      for (const version of [1, 99]) {
        expect(await seen(await read(artifactId, version, key))).toEqual(unknown);
        expect((await tool("read_artifact", { artifactId, version }, key)).structuredContent).toEqual(
          JSON.parse(unknown.body),
        );
      }
    }
  });

  it("lets e2e find and read its own page", async () => {
    expect((await lookup({ link: e2e.viewUrl }, E2E_KEY)).status).toBe(200);
    expect((await read(e2e.artifactId, 1, E2E_KEY)).status).toBe(200);
    expect((await tool("get_artifact", { link: e2e.linkId }, E2E_KEY)).isError).toBe(false);
    expect((await tool("read_artifact", { artifactId: e2e.artifactId, version: 1 }, E2E_KEY)).isError).toBe(false);
  });
});

describe("bad input", () => {
  const id = "01890000-0000-7000-8000-000000000000";

  it.each([
    ["nothing", {}],
    ["both", { artifactId: id, link: "0".repeat(26) }],
    ["a numeric ID", { artifactId: 5 }],
    ["a numeric link", { link: 5 }],
    ["a null link", { link: null }],
    ["a list of links", { link: ["0".repeat(26)] }],
  ])("is refused the same way by both adapters when looking up %s", async (_name, input) => {
    const response = await lookup(input);
    expect(response.status).toBe(400);
    const body = await response.json<any>();
    expect(body.error.code).toBe("invalid_request");
    const result = await tool("get_artifact", input);
    expect([result.isError, result.structuredContent]).toEqual([true, body]);
  });

  it.each([
    ["0", 0],
    ["-1", -1],
    ["1.5", 1.5],
    ["99999999999999999999", 99999999999999999999],
    ["01", "01"],
    ["one", "one"],
  ])("is refused the same way by both adapters for version %s", async (segment, version) => {
    const response = await read(id, segment);
    expect(response.status).toBe(400);
    const body = await response.json<any>();
    expect(body.error.code).toBe("invalid_request");
    expect((await tool("read_artifact", { artifactId: id, version })).structuredContent).toEqual(body);
  });

  it.each([{ artifactId: id }, { version: 1 }, { artifactId: 7, version: 1 }])(
    "is refused over MCP when read_artifact gets %o",
    async (input) => {
      expect((await tool("read_artifact", input)).structuredContent.error.code).toBe("invalid_request");
    },
  );

  it.each(["{", "", "null", "[]", '"text"'])("refuses the lookup body %j as invalid_request", async (body) => {
    const response = await lookup(body);
    expect(response.status).toBe(400);
    expect((await response.json<any>()).error.code).toBe("invalid_request");
  });

  it("caps the lookup body, and checks the key before the input", async () => {
    expect((await lookup("x".repeat(7 * 1_048_576))).status).toBe(413);
    expect((await lookup("{", null)).status).toBe(401);
    expect((await lookup({}, null)).status).toBe(401);
    expect((await tool("read_artifact", {}, null)).structuredContent.error.code).toBe("unauthorized");
  });
});

describe("links in responses", () => {
  it("never builds, repeats or adds one", async () => {
    const { artifactId, linkId } = await publish("No link here", `${META}<p>plain</p>`);
    const responses = [
      await (await getById(artifactId)).text(),
      await (await lookup({ link: linkId })).text(),
      await (await read(artifactId, 1)).text(),
      // Refusals that were given a link.
      await (await lookup({ link: linkId }, E2E_KEY)).text(),
      await (await lookup({ link: linkId, artifactId })).text(),
      await (await lookup({ link: `http://speck.page/a/${linkId}` })).text(),
      await (await lookup(`{"link":"${linkId}"`)).text(),
      JSON.stringify(await tool("get_artifact", { link: linkId })),
      JSON.stringify(await tool("read_artifact", { artifactId, version: 1 })),
      JSON.stringify(await tool("read_artifact", { artifactId: linkId, version: 1 })),
    ];
    for (const body of responses) {
      expect(body).not.toContain(linkId);
      expect(body).not.toContain(await sha256Hex(linkId));
      expect(body).not.toContain("viewUrl");
      expect(body).not.toContain("/a/");
    }
  });

  it("returns a link the publisher wrote in the HTML or title, as it is", async () => {
    const link = `https://speck.page/a/${"1".repeat(26)}`;
    const html = `${META}<meta property="og:url" content="${link}"><a href="${link}">me</a>`;
    const { artifactId } = await publish(`See ${link}`, html);
    expect(await (await read(artifactId, 1)).json()).toMatchObject({ title: `See ${link}`, html });
    expect((await tool("get_artifact", { artifactId })).structuredContent.title).toBe(`See ${link}`);
  });
});
