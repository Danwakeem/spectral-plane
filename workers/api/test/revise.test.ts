// Revising and restoring (R-0005 §3 and §5.2, Task B). The flag is on for every
// caller here; flags.test.ts holds what it may and may not change.
import {
  MAX_HTML_BYTES,
  reviseArtifact,
  sha256Hex,
  viewArtifact,
  type ArtifactStore,
  type ReviseContext,
} from "@spectral/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetFlags } from "../src/flags";
import { artifactStore } from "../src/store";
import { call, E2E_KEY, env, headers, httpPublish, KEY, linkIdOf, META, migrate, OTHER_KEY, tool } from "./helpers";

beforeAll(migrate);
beforeEach(() => {
  resetFlags();
  vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    Response.json({ flags: { "spectral-revise": { enabled: true } }, errorsWhileComputingFlags: false }),
  );
});
afterEach(() => vi.restoreAllMocks());

const page = (text: string) => `<!doctype html>${META}<p>${text}</p>`;

async function publish(html = page("one"), title = "One", key = KEY) {
  const response = await httpPublish({ title, html }, key);
  expect(response.status).toBe(201);
  const { artifactId, viewUrl } = await response.json<{ artifactId: string; viewUrl: string }>();
  return { artifactId, linkId: linkIdOf(viewUrl) };
}

const post = (artifactId: string, body: unknown, key: string | null = KEY) =>
  call(`/v1/artifacts/${artifactId}/versions`, {
    method: "POST",
    headers: headers(key, { "Content-Type": "application/json" }),
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

async function revised(artifactId: string, body: unknown, key = KEY) {
  const response = await post(artifactId, body, key);
  return [response.status, await response.json<any>()] as const;
}

const read = async (artifactId: string, version: number) =>
  (await tool("read_artifact", { artifactId, version })).structuredContent;

const history = async (artifactId: string) =>
  (await tool("get_artifact", { artifactId })).structuredContent.versions.map((v: any) => [
    v.version,
    v.title,
    v.createdBy,
  ]);

/** What a guest with the link is shown: the same capability the viewer calls. */
async function shown(linkId: string): Promise<string | null> {
  const result = await viewArtifact({ linkId }, { store: artifactStore(env) });
  return result.ok ? new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(result.value.html) : null;
}

const files = async (artifactId: string) =>
  (await env.ARTIFACTS.list({ prefix: `artifacts/${artifactId}/` })).objects.map((o) => o.key).sort();

/** Everything stored, to show that a refused request changed none of it. */
async function stored() {
  const all = async (sql: string) => (await env.DB.prepare(sql).all()).results;
  return {
    artifacts: await all("SELECT * FROM artifacts ORDER BY id"),
    versions: await all("SELECT * FROM versions ORDER BY artifact_id, version"),
    links: await all("SELECT * FROM links ORDER BY link_hash"),
    files: (await env.ARTIFACTS.list()).objects.map((o) => `${o.key} ${o.etag}`),
  };
}

/** Versions are numbered without gaps, and each one's file holds the bytes its row names. */
async function intact(artifactId: string) {
  const { results } = await env.DB.prepare(
    "SELECT version, r2_key, sha256, bytes FROM versions WHERE artifact_id = ? ORDER BY version",
  )
    .bind(artifactId)
    .all<{ version: number; r2_key: string; sha256: string; bytes: number }>();
  for (const [i, row] of results.entries()) {
    const bytes = new Uint8Array(await (await env.ARTIFACTS.get(row.r2_key))!.arrayBuffer());
    expect([row.version, await sha256Hex(bytes), bytes.byteLength]).toEqual([i + 1, row.sha256, row.bytes]);
  }
  return results.length;
}

const context = (label = "agent:test", store: ArtifactStore = artifactStore(env)): ReviseContext => ({
  principal: { label },
  store,
  now: new Date(),
});

describe("updating a page", () => {
  it("shows a different key's bytes at the same link, and keeps version 1", async () => {
    const first = `\uFEFF${page("one é 🪐")}\r\n`;
    const second = `\uFEFF${page("two é 🪐 \u2028 \u0000")}\n`;
    const third = page("three");
    const { artifactId, linkId } = await publish(first);
    expect(await shown(linkId)).toBe(first);

    expect(await revised(artifactId, { baseVersion: 1, html: second }, OTHER_KEY)).toEqual([
      201,
      { artifactId, version: 2, currentVersion: 2, live: true },
    ]);
    expect(await shown(linkId)).toBe(second);
    expect((await read(artifactId, 1)).html).toBe(first);
    expect((await read(artifactId, 2)).html).toBe(second);

    const viaMcp = await tool("revise_artifact", { artifactId, baseVersion: 2, html: third, title: "  Three  " });
    expect([viaMcp.isError, viaMcp.structuredContent]).toEqual([
      false,
      { artifactId, version: 3, currentVersion: 3, live: true },
    ]);
    expect(await shown(linkId)).toBe(third);
    expect((await read(artifactId, 1)).html).toBe(first);

    // Version 2 gave no title, so it kept the one before it.
    expect(await history(artifactId)).toEqual([
      [3, "Three", "agent:test"],
      [2, "One", "agent:other"],
      [1, "One", "agent:test"],
    ]);
    expect((await tool("get_artifact", { artifactId })).structuredContent.title).toBe("Three");
    expect(await intact(artifactId)).toBe(3);

    const [v1, ...later] = await files(artifactId).then((keys) => keys.sort((a, b) => a.length - b.length));
    expect(v1).toBe(`artifacts/${artifactId}/v1.html`);
    for (const key of later) expect(key).toMatch(/\/v[23]-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.html$/);
  });

  it("takes a page of exactly the largest size, and not one byte more", async () => {
    const { artifactId } = await publish();
    const largest = page("a".repeat(MAX_HTML_BYTES - page("").length));
    const [status, body] = await revised(artifactId, { baseVersion: 1, html: `${largest}a` });
    expect([status, body.error.code]).toEqual([413, "too_large"]);
    expect((await revised(artifactId, { baseVersion: 1, html: largest }))[0]).toBe(201);
    expect(await intact(artifactId)).toBe(2);
  });

  it("updates a page that increment 1's code created, and keeps its first title", async () => {
    const artifactId = "01890000-0000-7000-8000-00000000aaaa";
    const linkId = "5".repeat(26);
    const html = "<p>from increment 1</p>"; // before share metadata was required
    const key = `artifacts/${artifactId}/v1.html`;
    const at = "2026-01-01T00:00:00.000Z";
    await env.ARTIFACTS.put(key, html);
    // Its columns: no version title.
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO artifacts (id, title, current_version, created_at, created_by) VALUES (?, 'First title', 1, ?, 'agent:test')",
      ).bind(artifactId, at),
      env.DB.prepare(
        "INSERT INTO versions (artifact_id, version, r2_key, sha256, bytes, created_at, created_by) VALUES (?, 1, ?, ?, ?, ?, 'agent:test')",
      ).bind(artifactId, key, await sha256Hex(html), html.length, at),
      env.DB.prepare("INSERT INTO links (link_hash, artifact_id, created_at) VALUES (?, ?, ?)").bind(
        await sha256Hex(linkId),
        artifactId,
        at,
      ),
    ]);

    expect((await revised(artifactId, { baseVersion: 1, html: page("new"), title: "Second title" }))[0]).toBe(201);
    expect(await shown(linkId)).toBe(page("new"));
    expect(await history(artifactId)).toEqual([
      [2, "Second title", "agent:test"],
      [1, "First title", "agent:test"],
    ]);
    expect(await read(artifactId, 1)).toMatchObject({ title: "First title", html });
    expect(await intact(artifactId)).toBe(2);

    // And it can be restored, although it has no share metadata.
    expect(await revised(artifactId, { baseVersion: 2, fromVersion: 1 })).toEqual([
      201,
      { artifactId, version: 3, currentVersion: 3, live: true },
    ]);
    expect(await shown(linkId)).toBe(html);
    expect((await read(artifactId, 3)).title).toBe("First title");
  });

  it("saves but does not show an update to a page whose link is revoked", async () => {
    const { artifactId, linkId } = await publish();
    await env.DB.prepare("UPDATE links SET revoked_at = '2026-12-01' WHERE artifact_id = ?").bind(artifactId).run();

    expect(await revised(artifactId, { baseVersion: 1, html: page("hidden") })).toEqual([
      201,
      { artifactId, version: 2, currentVersion: 2, live: false },
    ]);
    expect((await read(artifactId, 2)).html).toBe(page("hidden"));
    expect(await shown(linkId)).toBeNull();
    const restored = await tool("revise_artifact", { artifactId, baseVersion: 2, fromVersion: 1 });
    expect(restored.structuredContent).toMatchObject({ version: 3, live: false });
    expect(await shown(linkId)).toBeNull();
  });
});

describe("restoring a version", () => {
  it("adds its bytes and title as the newest, without a new file", async () => {
    const { artifactId, linkId } = await publish(page("one"), "One");
    await revised(artifactId, { baseVersion: 1, html: page("two"), title: "Two" });
    const before = await files(artifactId);

    expect(await revised(artifactId, { baseVersion: 2, fromVersion: 1 }, OTHER_KEY)).toEqual([
      201,
      { artifactId, version: 3, currentVersion: 3, live: true },
    ]);
    expect(await shown(linkId)).toBe(page("one"));
    expect(await read(artifactId, 3)).toMatchObject({ title: "One", html: page("one") });
    expect(await files(artifactId)).toEqual(before);
    expect(await history(artifactId)).toEqual([
      [3, "One", "agent:other"],
      [2, "Two", "agent:test"],
      [1, "One", "agent:test"],
    ]);
    expect((await tool("get_artifact", { artifactId })).structuredContent.title).toBe("One");

    // A title given with a restore wins.
    const named = await tool("revise_artifact", { artifactId, baseVersion: 3, fromVersion: 2, title: "Named" });
    expect(named.structuredContent.version).toBe(4);
    expect(await read(artifactId, 4)).toMatchObject({ title: "Named", html: page("two") });
    expect(await files(artifactId)).toEqual(before);
    expect(await intact(artifactId)).toBe(4);
  });

  it("changes nothing when the version or its file is gone", async () => {
    const { artifactId } = await publish();
    await revised(artifactId, { baseVersion: 1, html: page("two") });
    await env.ARTIFACTS.delete(`artifacts/${artifactId}/v1.html`);
    const before = await stored();

    for (const fromVersion of [1, 3, 99]) {
      expect(await revised(artifactId, { baseVersion: 2, fromVersion })).toEqual([
        404,
        { error: { code: "not_found", message: "no such version" } },
      ]);
      const viaMcp = await tool("revise_artifact", { artifactId, baseVersion: 2, fromVersion });
      expect(viaMcp.structuredContent).toEqual({ error: { code: "not_found", message: "no such version" } });
    }
    expect(await stored()).toEqual(before);
  });
});

describe("two updates from the same base", () => {
  /** A store whose database write waits until released, after the file is written. */
  function held() {
    const real = artifactStore(env);
    let arrive!: () => void;
    let release!: () => void;
    const arrived = new Promise<void>((resolve) => (arrive = resolve));
    const released = new Promise<void>((resolve) => (release = resolve));
    const store: ArtifactStore = {
      ...real,
      async addVersion(version) {
        arrive();
        await released;
        return real.addVersion(version);
      },
    };
    return { store, arrived, release };
  }

  it.each([
    ["the first to write its file saves first", ["a", "b"] as const],
    ["the second to write its file saves first", ["b", "a"] as const],
  ])("saves one and refuses the other: %s", async (_name, order) => {
    const { artifactId, linkId } = await publish();
    const racers = { a: held(), b: held() };
    const send = (who: "a" | "b") =>
      reviseArtifact(
        { artifactId, baseVersion: 1, html: page(`from ${who}`), title: who },
        context(`agent:${who}`, racers[who].store),
      );
    const answers = { a: send("a"), b: send("b") };
    // Both have passed the version check and written their files; neither has a row.
    await racers.a.arrived;
    await racers.b.arrived;
    expect(await files(artifactId)).toHaveLength(3);

    const [winner, loser] = order;
    racers[winner].release();
    expect(await answers[winner]).toEqual({ ok: true, value: { artifactId, version: 2, currentVersion: 2, live: true } });
    racers[loser].release();
    expect(await answers[loser]).toMatchObject({ ok: false, error: { code: "conflict" } });

    expect(await shown(linkId)).toBe(page(`from ${winner}`));
    expect(await history(artifactId)).toEqual([
      [2, winner, `agent:${winner}`],
      [1, "One", "agent:test"],
    ]);
    expect(await intact(artifactId)).toBe(2);
    // The refused file is removed again (T-0065), and the winner's stays: every file is named by a version.
    expect(await files(artifactId)).toHaveLength(2);
  });

  it.each([
    ["the original saves first", ["first", "again"] as const],
    ["the retry saves first", ["again", "first"] as const],
  ])("keeps one copy when a request and its retry overlap: %s", async (_name, order) => {
    const { artifactId, linkId } = await publish();
    const racers = { first: held(), again: held() };
    const send = (who: "first" | "again") =>
      reviseArtifact({ artifactId, baseVersion: 1, html: page("same") }, context("agent:test", racers[who].store));
    const answers = { first: send("first"), again: send("again") };
    await racers.first.arrived;
    await racers.again.arrived;

    for (const who of order) {
      racers[who].release();
      expect(await answers[who]).toEqual({ ok: true, value: { artifactId, version: 2, currentVersion: 2, live: true } });
    }
    expect(await intact(artifactId)).toBe(2);
    // The retry's own file is gone; the saved version's file stays and is read.
    expect(await files(artifactId)).toHaveLength(2);
    expect(await shown(linkId)).toBe(page("same"));
  });

  it("does not let an update held since before a restore overwrite it", async () => {
    const { artifactId, linkId } = await publish();
    await revised(artifactId, { baseVersion: 1, html: page("two") });
    const late = held();
    const answer = reviseArtifact({ artifactId, baseVersion: 2, html: page("late") }, context("agent:test", late.store));
    await late.arrived;
    expect((await revised(artifactId, { baseVersion: 2, fromVersion: 1 }, OTHER_KEY))[0]).toBe(201);
    late.release();

    expect(await answer).toMatchObject({ ok: false, error: { code: "conflict" } });
    expect(await shown(linkId)).toBe(page("one"));
    expect(await intact(artifactId)).toBe(3);
  });

  it("answers 409 over HTTP and an error over MCP, saying what to do, and writes nothing", async () => {
    const { artifactId } = await publish();
    await revised(artifactId, { baseVersion: 1, html: page("two") });
    await revised(artifactId, { baseVersion: 2, html: page("three") });
    const before = await stored();
    const error = {
      error: {
        code: "conflict",
        message: "the page is at version 3, not 2. Read version 3, redo your change on it, and send baseVersion 3.",
      },
    };

    const input = { baseVersion: 2, html: page("stale") };
    expect(await revised(artifactId, input, OTHER_KEY)).toEqual([409, error]);
    const viaMcp = await tool("revise_artifact", { artifactId, ...input }, OTHER_KEY);
    expect([viaMcp.isError, viaMcp.structuredContent]).toEqual([true, error]);
    expect((await revised(artifactId, { baseVersion: 2, fromVersion: 1 }, OTHER_KEY))[1]).toEqual(error);
    expect(await stored()).toEqual(before);
  });
});

describe("a baseVersion beyond the page", () => {
  /** A store that holds the request's first look at the artifact, once read. */
  function heldAfterFirstRead() {
    const real = artifactStore(env);
    let arrive!: () => void;
    let release!: () => void;
    const arrived = new Promise<void>((resolve) => (arrive = resolve));
    const released = new Promise<void>((resolve) => (release = resolve));
    let reads = 0;
    const store: ArtifactStore = {
      ...real,
      async stateOf(artifactId) {
        const state = await real.stateOf(artifactId);
        if (reads++ === 0) {
          arrive();
          await released;
        }
        return state;
      },
    };
    return { store, arrived, release };
  }

  // Version 3 comes to hold exactly what the early request asked for, under its own
  // label, before it looks any further. It still saved nothing, and must be told so.
  it.each([
    ["new html", { html: page("same") }],
    ["a restore", { fromVersion: 1 }],
  ])("is refused although a matching version is saved meanwhile: %s", async (_name, change) => {
    const { artifactId } = await publish();
    const early = heldAfterFirstRead();
    const input = { artifactId, baseVersion: 2, ...change };
    const answer = reviseArtifact(input, context("agent:test", early.store));
    await early.arrived;
    expect((await revised(artifactId, { baseVersion: 1, html: page("between") }, OTHER_KEY))[0]).toBe(201);
    expect((await revised(artifactId, { baseVersion: 2, ...change }))[1]).toMatchObject({ version: 3 });
    const before = await stored();
    early.release();

    expect(await answer).toEqual({
      ok: false,
      error: {
        code: "conflict",
        message: "the page is at version 1, not 2. Read version 1, redo your change on it, and send baseVersion 1.",
      },
    });
    expect(await stored()).toEqual(before);
  });
});

describe("no file is left that no version names (T-0065)", () => {
  /** A store whose database write waits until released, after any file is written. */
  function held() {
    const real = artifactStore(env);
    let arrive!: () => void;
    let release!: () => void;
    const arrived = new Promise<void>((resolve) => (arrive = resolve));
    const released = new Promise<void>((resolve) => (release = resolve));
    const store: ArtifactStore = {
      ...real,
      async addVersion(version) {
        arrive();
        await released;
        return real.addVersion(version);
      },
    };
    return { store, arrived, release };
  }

  /** Every file under the page, and the files its version and image rows name. */
  async function accounted(artifactId: string) {
    const named = (
      await env.DB.prepare(
        "SELECT r2_key AS k FROM versions WHERE artifact_id = ?1 UNION SELECT r2_key FROM images WHERE artifact_id = ?1",
      )
        .bind(artifactId)
        .all<{ k: string }>()
    ).results.map((r) => r.k);
    return { files: await files(artifactId), named: named.sort() };
  }

  it("keeps one file per version when several updates on the same base are sent at once", async () => {
    const { artifactId, linkId } = await publish();
    const answers = await Promise.all(
      Array.from({ length: 8 }, (_, i) => revised(artifactId, { baseVersion: 1, html: page(`racer ${i}`), title: `r${i}` }, i % 2 ? KEY : OTHER_KEY)),
    );
    const won = answers.filter(([status]) => status === 201);
    expect(answers.map(([status]) => status).sort()).toEqual([201, 409, 409, 409, 409, 409, 409, 409]);
    expect(won).toHaveLength(1);
    const { files: all, named } = await accounted(artifactId);
    expect(all).toEqual(named);
    expect(all).toHaveLength(2);
    // The page serves the winner's bytes.
    const winner = (await history(artifactId))[0][1].replace("r", "");
    expect(await shown(linkId)).toBe(page(`racer ${winner}`));
  });

  it("leaves no file when an update or a restore is refused for a conflict, even when a retry's file differs", async () => {
    const { artifactId } = await publish();
    expect((await revised(artifactId, { baseVersion: 1, html: page("two") }))[0]).toBe(201);
    const before = await accounted(artifactId);
    for (const body of [{ baseVersion: 1, html: page("late") }, { baseVersion: 1, fromVersion: 2 }, { baseVersion: 9, html: page("far") }]) {
      expect((await revised(artifactId, body, OTHER_KEY))[0]).toBe(409);
    }
    expect(await accounted(artifactId)).toEqual(before);
  });

  it("never removes a file a version names: two restores at once share their source's file, and the store refuses to remove it", async () => {
    const { artifactId, linkId } = await publish();
    expect((await revised(artifactId, { baseVersion: 1, html: page("two") }))[0]).toBe(201);
    const racers = [held(), held()];
    const send = (i: number) => reviseArtifact({ artifactId, baseVersion: 2, fromVersion: 1 }, context(`agent:r${i}`, racers[i]!.store));
    const answers = [send(0), send(1)];
    await racers[0]!.arrived;
    await racers[1]!.arrived;
    racers[0]!.release();
    expect((await answers[0]!).ok).toBe(true);
    racers[1]!.release();
    expect(await answers[1]).toMatchObject({ ok: false, error: { code: "conflict" } });
    const { files: all, named } = await accounted(artifactId);
    // Versions 1 and 3 name one file; nothing else exists and nothing named was removed.
    expect(all).toEqual([...new Set(named)]);
    expect(await shown(linkId)).toBe(page("one"));
    expect((await read(artifactId, 1)).html).toBe(page("one"));
    // Whatever asks for it, the store removes no file a row names.
    await artifactStore(env).removeUnusedFile(named[0]!);
    expect((await files(artifactId)).length).toBe(all.length);
  });
});

describe("sending the same update again", () => {
  /** The real store over a database whose batches behave as `batch` says. */
  const unreliable = (batch: (statements: D1PreparedStatement[]) => Promise<D1Result[]>) =>
    artifactStore({ ...env, DB: { prepare: (sql: string) => env.DB.prepare(sql), batch } as unknown as D1Database });

  it("recognises an update that was saved although the answer was lost", async () => {
    const { artifactId } = await publish();
    const input = { artifactId, baseVersion: 1, html: page("two") };
    const lost = unreliable(async (statements) => {
      await env.DB.batch(statements);
      throw new Error("connection lost");
    });
    await expect(reviseArtifact(input, context("agent:test", lost))).rejects.toThrow("connection lost");
    const before = await stored();

    expect(await reviseArtifact(input, context())).toEqual({
      ok: true,
      value: { artifactId, version: 2, currentVersion: 2, live: true },
    });
    expect(await revised(artifactId, input)).toEqual([201, { artifactId, version: 2, currentVersion: 2, live: true }]);
    expect((await tool("revise_artifact", input)).structuredContent.version).toBe(2);
    expect(await stored()).toEqual(before);
  });

  it("saves an update whose database call failed with nothing written", async () => {
    const { artifactId, linkId } = await publish();
    const input = { artifactId, baseVersion: 1, html: page("two") };
    const failing = unreliable(async () => {
      throw new Error("D1_ERROR");
    });
    await expect(reviseArtifact(input, context("agent:test", failing))).rejects.toThrow("D1_ERROR");
    expect(await intact(artifactId)).toBe(1);
    expect(await shown(linkId)).toBe(page("one"));

    expect(await revised(artifactId, input)).toEqual([201, { artifactId, version: 2, currentVersion: 2, live: true }]);
    expect(await shown(linkId)).toBe(page("two"));
    expect(await intact(artifactId)).toBe(2);
  });

  it("describes the page as it is now: a later version, then a revoked link", async () => {
    const { artifactId } = await publish();
    const a = { baseVersion: 1, html: page("from a") };
    await revised(artifactId, a);
    await revised(artifactId, { baseVersion: 2, html: page("from b") }, OTHER_KEY);
    const before = await stored();

    expect(await revised(artifactId, a)).toEqual([201, { artifactId, version: 2, currentVersion: 3, live: true }]);
    expect(await stored()).toEqual(before);

    await env.DB.prepare("UPDATE links SET revoked_at = '2026-12-01' WHERE artifact_id = ?").bind(artifactId).run();
    expect(await revised(artifactId, a)).toEqual([201, { artifactId, version: 2, currentVersion: 3, live: false }]);
    expect((await tool("revise_artifact", { artifactId, ...a })).structuredContent.live).toBe(false);
    expect(await intact(artifactId)).toBe(3);
  });

  it("recognises a restore sent again", async () => {
    const { artifactId } = await publish();
    await revised(artifactId, { baseVersion: 1, html: page("two"), title: "Two" });
    const restore = { baseVersion: 2, fromVersion: 1 };
    await revised(artifactId, restore);
    await revised(artifactId, { baseVersion: 3, html: page("four") });
    const before = await stored();

    expect(await revised(artifactId, restore)).toEqual([201, { artifactId, version: 3, currentVersion: 4, live: true }]);
    expect((await revised(artifactId, { ...restore, fromVersion: 2 }))[0]).toBe(409);
    expect((await revised(artifactId, { ...restore, title: "Other" }))[0]).toBe(409);
    expect((await revised(artifactId, restore, OTHER_KEY))[0]).toBe(409);
    expect(await stored()).toEqual(before);
  });

  it("takes the title into account as it results, not as it is written", async () => {
    const { artifactId } = await publish(page("one"), "One");
    const input = { baseVersion: 1, html: page("two") };
    await revised(artifactId, input);
    // No title and the unchanged title ask for the same version.
    expect((await revised(artifactId, { ...input, title: " One " }))[0]).toBe(201);
    expect((await revised(artifactId, { ...input, title: "Other" }))[0]).toBe(409);

    const named = { baseVersion: 2, html: page("three"), title: "Three" };
    await revised(artifactId, named);
    expect((await revised(artifactId, named))[0]).toBe(201);
    expect((await revised(artifactId, { baseVersion: 2, html: page("three") }))[0]).toBe(409);
  });

  it.each([
    ["different bytes", { html: page("two ") }, KEY],
    ["another title", { title: "Other" }, KEY],
    ["another author", {}, OTHER_KEY],
  ])("is a conflict with %s", async (_name, change, key) => {
    const { artifactId } = await publish();
    const input = { baseVersion: 1, html: page("two") };
    await revised(artifactId, input);
    const before = await stored();
    const [status, body] = await revised(artifactId, { ...input, ...change }, key);
    expect([status, body.error.code]).toEqual([409, "conflict"]);
    expect(await stored()).toEqual(before);
  });
});

describe("refused", () => {
  let artifactId: string;
  beforeAll(async () => {
    ({ artifactId } = await publish());
  });

  const html = page("two");
  it.each<[string, Record<string, unknown>, number, string]>([
    ["both html and fromVersion", { baseVersion: 1, html, fromVersion: 1 }, 400, "invalid_request"],
    ["neither html nor fromVersion", { baseVersion: 1 }, 400, "invalid_request"],
    ["a null html beside fromVersion", { baseVersion: 1, html: null, fromVersion: 1 }, 400, "invalid_request"],
    ["no baseVersion", { html }, 400, "invalid_request"],
    ["a null baseVersion", { baseVersion: null, html }, 400, "invalid_request"],
    ["a baseVersion in a string", { baseVersion: "1", html }, 400, "invalid_request"],
    ["a fractional baseVersion", { baseVersion: 1.5, html }, 400, "invalid_request"],
    ["a baseVersion of 0", { baseVersion: 0, html }, 400, "invalid_request"],
    ["a negative baseVersion", { baseVersion: -1, html }, 400, "invalid_request"],
    ["an unsafe baseVersion", { baseVersion: 2 ** 53, html }, 400, "invalid_request"],
    ["a baseVersion in the future", { baseVersion: 2, html }, 409, "conflict"],
    ["the largest baseVersion", { baseVersion: Number.MAX_SAFE_INTEGER, html }, 409, "conflict"],
    ["a future baseVersion on a restore", { baseVersion: 7, fromVersion: 1 }, 409, "conflict"],
    ["a fromVersion of 0", { baseVersion: 1, fromVersion: 0 }, 400, "invalid_request"],
    ["a fromVersion in a string", { baseVersion: 1, fromVersion: "1" }, 400, "invalid_request"],
    ["empty html", { baseVersion: 1, html: "" }, 400, "invalid_request"],
    ["html that is not a string", { baseVersion: 1, html: 5 }, 400, "invalid_request"],
    ["a lone surrogate", { baseVersion: 1, html: `${html}\ud800` }, 400, "invalid_request"],
    ["an unsupported SDK version", { baseVersion: 1, html: `${html}/_sdk/@ui-sdk/web@9.9.9/x.js` }, 400, "invalid_request"],
    ["no share metadata", { baseVersion: 1, html: "<p>bare</p>" }, 400, "invalid_request"],
    ["a blank title", { baseVersion: 1, html, title: "  " }, 400, "invalid_request"],
    ["a title of 201 characters", { baseVersion: 1, html, title: "a".repeat(201) }, 400, "invalid_request"],
    ["a null title", { baseVersion: 1, html, title: null }, 400, "invalid_request"],
    ["a numeric title on a restore", { baseVersion: 1, fromVersion: 1, title: 5 }, 400, "invalid_request"],
  ])("%s, the same way by both adapters, writing nothing", async (_name, input, status, code) => {
    const before = await stored();
    const [got, body] = await revised(artifactId, input);
    expect([got, body.error.code]).toEqual([status, code]);
    const viaMcp = await tool("revise_artifact", { artifactId, ...input });
    expect([viaMcp.isError, viaMcp.structuredContent]).toEqual([true, body]);
    expect(await stored()).toEqual(before);
  });

  it("holds new html to the publish checks, with publishing's own messages", async () => {
    for (const bad of ["<p>bare</p>", `${html}@ui-sdk/web@9`, "", page("a".repeat(MAX_HTML_BYTES))]) {
      const published = await httpPublish({ title: "t", html: bad });
      const update = await post(artifactId, { baseVersion: 1, html: bad });
      expect([update.status, await update.json()]).toEqual([published.status, await published.json()]);
    }
  });

  it.each(["{", "", "null", "[]", '"text"', "7"])("refuses the body %j", async (body) => {
    const before = await stored();
    const response = await post(artifactId, body);
    expect([response.status, (await response.json<any>()).error.code]).toEqual([400, "invalid_request"]);
    expect(await stored()).toEqual(before);
  });

  it("checks the key before the input, and caps the body", async () => {
    const before = await stored();
    for (const key of [null, "not-a-key"]) {
      expect((await post(artifactId, { baseVersion: 1, html }, key)).status).toBe(401);
      expect((await post(artifactId, "{", key)).status).toBe(401);
      const viaMcp = await tool("revise_artifact", {}, key);
      expect(viaMcp.structuredContent.error.code).toBe("unauthorized");
    }
    expect((await post(artifactId, "x".repeat(7 * 1_048_576))).status).toBe(413);
    expect((await tool("revise_artifact", { baseVersion: 1, html })).structuredContent.error.code).toBe(
      "invalid_request",
    );
    expect(await stored()).toEqual(before);
  });

  it("revises the artifact the address names, whatever the body says", async () => {
    const other = await publish(page("other"));
    const named = await publish(page("named"));
    expect((await revised(named.artifactId, { artifactId: other.artifactId, baseVersion: 1, html }))[1]).toMatchObject({
      artifactId: named.artifactId,
    });
    expect(await shown(other.linkId)).toBe(page("other"));
    expect(await shown(named.linkId)).toBe(html);
  });
});

describe("who may revise", () => {
  const unknownId = "01890000-0000-7000-8000-000000000000";

  it("gives unknown, malformed and not permitted one answer, and writes nothing", async () => {
    const mine = await publish();
    const e2e = await publish(page("smoke"), "[e2e] smoke", E2E_KEY);
    const before = await stored();
    const seen = async (response: Response) => ({
      status: response.status,
      headers: [...response.headers],
      body: await response.text(),
    });
    const inputs = [
      { baseVersion: 1, html: page("taken over") },
      { baseVersion: 1, fromVersion: 1 },
      { baseVersion: 1, fromVersion: 99 },
      { baseVersion: 99, html: page("taken over") },
    ];
    for (const input of inputs) {
      const unknown = await seen(await post(unknownId, input));
      expect(unknown.status).toBe(404);
      expect(JSON.parse(unknown.body)).toEqual({ error: { code: "not_found", message: "no such artifact" } });
      const unknownMcp = await tool("revise_artifact", { artifactId: unknownId, ...input });
      for (const [artifactId, key] of [
        ["nope", KEY],
        [mine.linkId, KEY],
        [mine.artifactId.toUpperCase(), KEY],
        [e2e.artifactId, KEY],
        [e2e.artifactId, OTHER_KEY],
        [mine.artifactId, E2E_KEY],
      ] as const) {
        expect(await seen(await post(artifactId, input, key))).toEqual(unknown);
        expect(await tool("revise_artifact", { artifactId, ...input }, key)).toEqual(unknownMcp);
      }
    }
    expect(await stored()).toEqual(before);

    // Each side can still revise its own.
    expect((await post(e2e.artifactId, inputs[0], E2E_KEY)).status).toBe(201);
    expect((await post(mine.artifactId, inputs[0], OTHER_KEY)).status).toBe(201);
  });

  it("never repeats or adds a link in an answer", async () => {
    const { artifactId, linkId } = await publish();
    const input = { baseVersion: 1, html: page("two") };
    for (const body of [
      JSON.stringify(await revised(artifactId, input)),
      JSON.stringify(await revised(artifactId, input)),
      JSON.stringify(await revised(artifactId, input, OTHER_KEY)),
      JSON.stringify(await tool("revise_artifact", { artifactId, baseVersion: 2, fromVersion: 1 })),
    ]) {
      expect(body).not.toContain(linkId);
      expect(body).not.toContain("/a/");
    }
  });
});
