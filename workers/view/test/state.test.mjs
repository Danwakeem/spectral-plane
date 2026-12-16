// What a guest of a page does with its state through the viewer (R-0007 Task S2, T-0047): /s/<link id>,
// against both real Workers in local workerd. The header set is the one view.test.mjs writes out.
import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newLinkId } from "../../../packages/core/src/ids.ts";
import { KEY, META, startWorkers, VIEW_ORIGIN } from "./workers.mjs";

const CSP_STATE = `connect-src ${VIEW_ORIGIN}/s/;`;
const TRANSPORT = ["date", "connection", "keep-alive", "content-length", "transfer-encoding", "content-type"];
const hashOf = (id) => createHash("sha256").update(id).digest("hex");

let workers;
beforeAll(async () => {
  workers = await startWorkers();
});
afterAll(() => workers?.dispose());

const agent = async (path, body) => {
  const response = await fetch(workers.urls.api + path, {
    method: "POST",
    headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
};

/**
 * A published page with slots made by an agent, written to the tables as an agent's change would. Visitors may change its data (T-0148:
 * the owner allowed it in the app) unless `on` is false.
 */
async function page(slots = { note: "hello" }, on = true) {
  const published = await agent("/v1/artifacts", { title: "state", html: `<!doctype html>${META}<p>x</p>` });
  expect(published.status).toBe(201);
  const artifactId = published.body.artifactId;
  const linkId = new URL(published.body.viewUrl).pathname.slice("/a/".length);
  let seq = 0;
  if (on) await workers.db.prepare("UPDATE artifacts SET visitor_edits = 'on' WHERE id = ?").bind(artifactId).run();
  for (const [key, value] of Object.entries(slots)) {
    seq++;
    const json = JSON.stringify(value);
    await workers.db.batch([
      workers.db.prepare("INSERT INTO state_changes (artifact_id, seq, key, value, created_at, created_by) VALUES (?, ?, ?, ?, ?, 'e2e')").bind(artifactId, seq, key, json, new Date().toISOString()),
      workers.db.prepare("INSERT INTO state_slots (artifact_id, key, value, seq, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, 'e2e')").bind(artifactId, key, json, seq, new Date().toISOString()),
    ]);
  }
  return { artifactId, linkId };
}

async function guest(method, path, body, headers = {}) {
  const response = await fetch(workers.urls.view + path, { method, body, headers, redirect: "manual" });
  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: response.status, headers: Object.fromEntries(response.headers), text, json };
}
const read = (linkId) => guest("GET", `/s/${linkId}`);
const write = (linkId, key, value, baseSeq) => guest("POST", `/s/${linkId}`, JSON.stringify({ key, value, baseSeq }), { "content-type": "text/plain" });

/** JSON, the whole header set with the state address in the CSP, the one CORS header, never a cookie or a redirect. */
function judged(response, status) {
  expect(response.status).toBe(status);
  expect(response.headers["content-type"]).toBe("application/json");
  expect(response.headers["access-control-allow-origin"]).toBe("*");
  expect(Object.keys(response.headers).filter((h) => h.startsWith("access-control-"))).toEqual(["access-control-allow-origin"]);
  expect(response.headers["set-cookie"]).toBeUndefined();
  // Nothing meant only for /_sdk/ files, but the one CORS header.
  expect(response.headers["cross-origin-resource-policy"]).toBeUndefined();
  expect(response.headers["content-security-policy"]).not.toContain("sandbox;");
  expect(response.headers.location).toBeUndefined();
  expect(response.headers["content-security-policy"]).toContain(CSP_STATE);
  expect(response.headers["x-content-type-options"]).toBe("nosniff");
  expect(response.headers["cache-control"]).toBe("no-store, no-transform");
  expect(response.headers["referrer-policy"]).toBe("no-referrer");
  expect(response.headers["cross-origin-opener-policy"]).toBe("same-origin");
  expect(response.headers["x-robots-tag"]).toBe("noindex, nofollow");
  expect(response.headers["permissions-policy"]).toBeDefined();
}

/** What /a/ answers for a link that does not exist. */
const unknown = () => guest("GET", `/a/${newLinkId()}`);
function sameAsUnknown(response, reference) {
  expect(response.status).toBe(404);
  expect(response.text).toBe("Not found\n");
  const strip = (h) => Object.fromEntries(Object.entries(h).filter(([n]) => !TRANSPORT.includes(n)));
  expect(strip(response.headers)).toEqual({ ...strip(reference.headers), "access-control-allow-origin": "*" });
  expect(response.headers["content-type"]).toBe("text/plain; charset=utf-8");
}

describe("reading", () => {
  it("a page with no slots has seq 0 and none", async () => {
    const { linkId } = await page({});
    const response = await read(linkId);
    judged(response, 200);
    expect(response.json).toEqual({ seq: 0, slots: {}, visitorsCanChange: true });
  });

  it("shows slots as stored, made by an agent, with no key's label; HEAD works", async () => {
    const { linkId } = await page(Object.fromEntries([["a", { n: 1, text: "é" }], ["__proto__", 1]]));
    const response = await read(linkId);
    judged(response, 200);
    expect(response.json.seq).toBe(2);
    expect(Object.keys(response.json.slots).sort()).toEqual(["__proto__", "a"]);
    expect(response.json.slots.a).toEqual({ value: { n: 1, text: "é" }, seq: 1, at: expect.any(String), by: "agent" });
    expect(response.text).not.toContain("e2e");
    const head = await guest("HEAD", `/s/${linkId}`);
    expect(head.status).toBe(200);
    expect(head.text).toBe("");
  });

});

describe("view only by link (T-0148)", () => {
  it("with the setting off, a read works and says so, a change is 403 refused and writes nothing, and the agent's change still works", async () => {
    const { artifactId, linkId } = await page({ note: "hello" }, false);
    const seen = await read(linkId);
    judged(seen, 200);
    expect(seen.json).toMatchObject({ visitorsCanChange: false, slots: { note: { value: "hello", by: "agent" } } });
    const refused = await write(linkId, "note", "mine", 1);
    judged(refused, 403);
    expect(refused.json.error.code).toBe("refused");
    expect(refused.text).not.toContain("hello");
    // A wrong baseSeq or an unknown slot says the same only after the body is valid: nothing is ever written.
    judged(await write(linkId, "note", null, 1), 403);
    const rows = await workers.db.prepare("SELECT COUNT(*) AS n FROM state_changes WHERE artifact_id = ?").bind(artifactId).first();
    expect(rows.n).toBe(1);
    expect((await read(linkId)).json.slots.note.value).toBe("hello");
    const agentDone = await agent(`/v1/artifacts/${artifactId}/state`, { key: "note", value: "agent says", baseSeq: 1 });
    expect(agentDone.status).toBe(200);
    expect((await read(linkId)).json.slots.note).toMatchObject({ value: "agent says", by: "agent" });
  });

  it("is turned off at once: the next change after the owner turns it off is refused, and nothing in between is lost", async () => {
    const { artifactId, linkId } = await page();
    const first = await write(linkId, "note", "kept", 1);
    judged(first, 200);
    await workers.db.prepare("UPDATE artifacts SET visitor_edits = NULL WHERE id = ?").bind(artifactId).run();
    judged(await write(linkId, "note", "later", first.json.seq), 403);
    const seen = await read(linkId);
    expect(seen.json).toMatchObject({ visitorsCanChange: false, slots: { note: { value: "kept", by: "guest" } } });
  });

  it("a restricted page answers a read and a change as a link that never existed, whatever its column holds", async () => {
    const { artifactId, linkId } = await page();
    await workers.db.prepare("UPDATE artifacts SET visibility = 'restricted' WHERE id = ?").bind(artifactId).run();
    const never = await unknown();
    sameAsUnknown(await read(linkId), never);
    sameAsUnknown(await write(linkId, "note", "x", 1), never);
    const rows = await workers.db.prepare("SELECT COUNT(*) AS n FROM state_changes WHERE artifact_id = ?").bind(artifactId).first();
    expect(rows.n).toBe(1);
  });
});

describe("a guest's change", () => {
  it("is kept, shown to the next visitor and to the agent as guest's", async () => {
    const { artifactId, linkId } = await page();
    const done = await write(linkId, "note", { picked: "me", n: [1, 2] }, 1);
    judged(done, 200);
    expect(done.json).toEqual({ key: "note", seq: 2 });
    const next = await read(linkId);
    expect(next.json.slots.note).toEqual({ value: { picked: "me", n: [1, 2] }, seq: 2, at: expect.any(String), by: "guest" });
    const seen = await agent(`/v1/artifacts/${artifactId}/state/read`, { afterSeq: 0 });
    expect(seen.body.slots[0]).toMatchObject({ key: "note", by: "guest", seq: 2 });
    expect(seen.body.changes.map((c) => [c.seq, c.by])).toEqual([[1, "e2e"], [2, "guest"]]);
  });

  it("first wins: an old number is a conflict and nothing is written; the same change again succeeds once", async () => {
    const { artifactId, linkId } = await page();
    judged(await write(linkId, "note", 1, 1), 200);
    const late = await write(linkId, "note", 2, 1);
    judged(late, 409);
    expect(late.json.error.code).toBe("conflict");
    judged(await write(linkId, "note", 1, 1), 200);
    const seen = await agent(`/v1/artifacts/${artifactId}/state/read`, { afterSeq: 0 });
    expect(seen.body.changes).toHaveLength(2);
    expect((await read(linkId)).json.slots.note.value).toBe(1);
  });

  it("two requests at once from the same number: one succeeds, the other is told it changed", async () => {
    const { linkId } = await page();
    const answers = await Promise.all([write(linkId, "note", "one", 1), write(linkId, "note", "two", 1)]);
    expect(answers.map((a) => a.status).sort()).toEqual([200, 409]);
  });

  it("never creates or removes a slot: null is a value", async () => {
    const { artifactId, linkId } = await page();
    const made = await write(linkId, "other", 1, 1);
    judged(made, 404);
    expect(made.json.error.code).toBe("not_found");
    expect((await write(linkId, "other", 1, 0)).status).toBe(400);
    judged(await write(linkId, "note", null, 1), 200);
    expect((await read(linkId)).json.slots.note).toMatchObject({ value: null, by: "guest" });
    const seen = await agent(`/v1/artifacts/${artifactId}/state/read`, {});
    expect(seen.body.slots.map((s) => s.key)).toEqual(["note"]);
  });

  it("refuses what is not valid, with the limits of agents", async () => {
    const { linkId } = await page();
    const cases = [
      ["not JSON", "nope", 400],
      ["a JSON array", "[]", 400],
      ["a bad key", JSON.stringify({ key: "Note", value: 1, baseSeq: 1 }), 400],
      ["no value", JSON.stringify({ key: "note", baseSeq: 1 }), 400],
      ["a fractional baseSeq", JSON.stringify({ key: "note", value: 1, baseSeq: 1.5 }), 400],
      ["a string baseSeq", JSON.stringify({ key: "note", value: 1, baseSeq: "1" }), 400],
      ["a value over 2,048 bytes", JSON.stringify({ key: "note", value: "x".repeat(2047), baseSeq: 1 }), 413],
      ["a body over 4,096 bytes", JSON.stringify({ key: "note", value: 1, baseSeq: 1, pad: "x".repeat(4096) }), 413],
      // Small enough to leave the client whole before the refusal arrives: with 2 MB the viewer answered and
      // closed while the client was still sending, and the test failed now and then with EPIPE.
      ["a body many times over the limit", "x".repeat(64_000), 413],
      ["bytes that are not UTF-8", Buffer.from([0x7b, 0xff, 0x7d]), 400],
    ];
    for (const [name, body, status] of cases) {
      const response = await guest("POST", `/s/${linkId}`, body, { "content-type": "text/plain" });
      judged(response, status);
      expect(response.json.error.code, name).toBeTypeOf("string");
    }
    // A value of exactly 2,048 bytes written out is allowed.
    judged(await write(linkId, "note", "x".repeat(2046), 1), 200);
    expect((await read(linkId)).json.slots.note.value).toHaveLength(2046);
  });

  it("is limited to 200 changes by guests a day; an agent's changes don't count, and old ones stop counting", async () => {
    const { artifactId, linkId } = await page();
    let seq = 1;
    for (let i = 0; i < 200; i++) {
      const done = await write(linkId, "note", i, seq);
      expect(done.status, `change ${i + 1}`).toBe(200);
      seq = done.json.seq;
    }
    const over = await write(linkId, "note", "one more", seq);
    judged(over, 413);
    expect(over.json.error.code).toBe("too_large");
    // The agent is not limited, and its change does not use up the day.
    const agentDone = await agent(`/v1/artifacts/${artifactId}/state`, { key: "note", value: "agent", baseSeq: seq });
    expect(agentDone.status).toBe(200);
    judged(await write(linkId, "note", "again", agentDone.body.seq), 413);
    // Changes more than a day old are not counted.
    await workers.db
      .prepare("UPDATE state_changes SET created_at = '2020-01-01T00:00:00.000Z' WHERE created_by = 'guest' AND artifact_id = ?")
      .bind(artifactId)
      .run();
    judged(await write(linkId, "note", "tomorrow", agentDone.body.seq), 200);
  });

});

describe("take-down", () => {
  it("answers as a link that never existed, to a read and a write; put back, the state is there", async () => {
    const { artifactId, linkId } = await page();
    const down = await agent(`/v1/artifacts/${artifactId}/take-down`, {});
    expect(down.status).toBe(201);
    const never = await unknown();
    sameAsUnknown(await read(linkId), never);
    sameAsUnknown(await write(linkId, "note", "during", 1), never);
    sameAsUnknown(await guest("POST", `/s/${linkId}`, "nope", { "content-type": "text/plain" }), never);
    const head = await guest("HEAD", `/s/${linkId}`);
    expect([head.status, head.text]).toEqual([404, ""]);
    // The same answer for a link that was never issued.
    sameAsUnknown(await read(newLinkId()), never);
    sameAsUnknown(await write(newLinkId(), "note", 1, 1), never);
    // Nothing landed while it was down, and the agent still reads the state.
    const seen = await agent(`/v1/artifacts/${artifactId}/state/read`, { afterSeq: 0 });
    expect(seen.body.slots[0]).toMatchObject({ key: "note", value: "hello" });
    expect(seen.body.changes).toHaveLength(1);
    expect((await agent(`/v1/artifacts/${artifactId}/put-back`, { takedownId: down.body.takedownId })).status).toBe(200);
    const back = await read(linkId);
    judged(back, 200);
    expect(back.json.slots.note.value).toBe("hello");
  });

  it("a link revoked behind the capability still gets the 404 and no write", async () => {
    // The statement itself requires the link to be live: revoke it behind the capability's back and write.
    const { linkId, artifactId } = await page();
    await workers.db.prepare("UPDATE links SET revoked_at = '2026-01-01T00:00:00.000Z' WHERE link_hash = ?").bind(hashOf(linkId)).run();
    sameAsUnknown(await write(linkId, "note", "x", 1), await unknown());
    const rows = await workers.db.prepare("SELECT COUNT(*) AS n FROM state_changes WHERE artifact_id = ?").bind(artifactId).first();
    expect(rows.n).toBe(1);
  });
});

describe("addresses and methods", () => {
  it("encoded, extended and malformed paths get the usual 404", async () => {
    const { linkId } = await page();
    const never = await unknown();
    const paths = [
      `/s%2F${linkId}`,
      `/s/..%2Fa%2F${linkId}`,
      `/s/${linkId}/`,
      `/s/${linkId}/x`,
      `/s/${linkId}%00`,
      `/s/${linkId.toUpperCase()}`,
      `/s/${linkId.slice(1)}`,
      "/s/",
      "/s",
      `/S/${linkId}`,
      `//s/${linkId}`,
    ];
    for (const method of ["GET", "POST"]) {
      for (const path of paths) {
        const response = await guest(method, path, method === "POST" ? "{}" : undefined);
        // A POST to a path that is not /s/<one segment> is refused as everywhere else.
        expect(response.status, `${method} ${path}`).toBe(method === "POST" && !/^\/s\/[^/]+$/.test(path) ? 405 : 404);
        expect(response.text, path).toBe(response.status === 404 ? "Not found\n" : "Method not allowed\n");
        expect(response.headers.location, path).toBeUndefined();
        expect(response.headers["content-security-policy"], path).toBeDefined();
      }
    }
    expect(never.status).toBe(404);
  });

  it("a query or fragment is not part of the id; other methods are 405", async () => {
    const { linkId } = await page();
    judged(await guest("GET", `/s/${linkId}?x=1`), 200);
    for (const method of ["PUT", "PATCH", "DELETE", "OPTIONS"]) {
      const response = await guest(method, `/s/${linkId}`);
      expect(response.status, method).toBe(405);
      expect(response.headers.allow).toBe("GET, HEAD, POST");
      expect(response.headers["content-security-policy"]).toContain(CSP_STATE);
    }
    // POST is still refused everywhere else.
    expect((await guest("POST", `/a/${linkId}`, "{}")).status).toBe(405);
    expect((await guest("POST", "/", "{}")).headers.allow).toBe("GET, HEAD");
  });

  it("a page's HTML answer still carries the wider connect-src and nothing from the state", async () => {
    const { linkId } = await page();
    const response = await guest("GET", `/a/${linkId}`);
    expect(response.headers["content-security-policy"]).toContain(CSP_STATE);
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });
});
