// A suspended account's links, through both real Workers (T-0062, R-0010 S2): at /a/, /i/ and /s/ every
// link of its pages answers byte for byte as a link that never existed, and restoring brings them back.
// Every other page is served exactly as before, with the same header set.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newLinkId } from "../../../packages/core/src/ids.ts";
import { AGENT_KEY, FOUNDER_KEY, META, startWorkers } from "./workers.mjs";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array.from({ length: 64 }, (_, i) => i)]);

// The flag is on for everyone, so that images and guests' state are not what refuses.
const posthog = async (request) => {
  const { flag_keys_to_evaluate: keys } = await request.json();
  return Response.json({ flags: { [keys[0]]: { enabled: true } }, errorsWhileComputingFlags: false });
};

let workers;
beforeAll(async () => {
  workers = await startWorkers({ outbound: posthog });
});
afterAll(() => workers?.dispose());

const api = async (key, path, body) => {
  const response = await fetch(workers.urls.api + path, {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  return { status: response.status, body: await response.json() };
};

/** A page with an image and one slot of state, made with this key. */
async function pageOf(key) {
  const html = `<!doctype html>${META}<p>suspension ${Math.random()}</p>`;
  const published = await api(key, "/v1/artifacts", { title: "t", html });
  expect(published.status).toBe(201);
  const id = published.body.artifactId;
  const link = new URL(published.body.viewUrl).pathname.slice("/a/".length);
  const image = await api(key, `/v1/artifacts/${id}/images`, { imageBase64: Buffer.from(PNG).toString("base64") });
  expect(image.status).toBe(201);
  expect((await api(key, `/v1/artifacts/${id}/state`, { key: "k", value: 1, baseSeq: 0 })).status).toBe(200);
  return { id, link, image: new URL(image.body.imageUrl).pathname.slice("/i/".length), html };
}

/** What a stranger gets from the viewer for each route of a page: status, headers less the transport's, and bytes. */
async function viewed({ link, image }) {
  const answer = async (path, init) => {
    const response = await fetch(workers.urls.view + path, init);
    const headers = Object.fromEntries(
      [...response.headers].filter(([name]) => !["date", "connection", "keep-alive", "content-length", "transfer-encoding"].includes(name)),
    );
    return { status: response.status, headers, body: Buffer.from(await response.arrayBuffer()).toString("latin1") };
  };
  const guest = { method: "POST", body: JSON.stringify({ key: "k", value: 2, baseSeq: 1 }), headers: { "content-type": "application/json" } };
  return {
    page: await answer(`/a/${link}`),
    head: await answer(`/a/${link}`, { method: "HEAD" }),
    image: await answer(`/i/${image}`),
    stateRead: await answer(`/s/${link}`),
    stateWrite: await answer(`/s/${link}`, guest),
  };
}

describe("suspending an account", () => {
  it("makes every link of its pages answer as an unknown link, at /a/, /i/ and /s/, and restoring brings them back", async () => {
    const made = await api(FOUNDER_KEY, "/v1/accounts", {});
    expect(made.status).toBe(201);
    const person = await pageOf(made.body.key);
    const other = await api(FOUNDER_KEY, "/v1/accounts", {});
    const neighbour = await pageOf(other.body.key);
    const house = await pageOf(AGENT_KEY);
    const nothing = { link: newLinkId(), image: newLinkId() };

    const unknown = await viewed(nothing);
    expect(unknown.page.status).toBe(404);
    expect(unknown.image.status).toBe(404);
    expect(unknown.stateRead.status).toBe(404);
    expect(unknown.stateWrite.status).toBe(404);

    // A first look makes the guest's change; from then on the same look answers the same.
    for (const page of [person, neighbour, house]) await viewed(page);
    const before = await viewed(person);
    expect(before.page).toMatchObject({ status: 200 });
    expect(before.image.status).toBe(200);
    expect(before.stateRead.status).toBe(200);
    const neighbourBefore = await viewed(neighbour);
    const houseBefore = await viewed(house);
    expect(neighbourBefore.page.status).toBe(200);
    expect(houseBefore.page.status).toBe(200);

    expect((await api(FOUNDER_KEY, `/v1/accounts/${made.body.accountId}/suspend`)).status).toBe(200);
    expect(await viewed(person)).toEqual(unknown);
    // The same header set, byte for byte, on every other page, and on the unknown link's answer.
    expect(await viewed(neighbour)).toEqual(neighbourBefore);
    expect(await viewed(house)).toEqual(houseBefore);
    // The key is refused too.
    const refused = await fetch(workers.urls.api + "/v1/whoami", { headers: { authorization: `Bearer ${made.body.key}` } });
    expect(refused.status).toBe(401);

    expect((await api(FOUNDER_KEY, `/v1/accounts/${made.body.accountId}/restore`)).status).toBe(200);
    const after = await viewed(person);
    expect(after.page).toEqual(before.page);
    expect(after.head).toEqual(before.head);
    expect(after.image).toEqual(before.image);
    expect(after.stateRead.status).toBe(200);
    expect(await viewed(neighbour)).toEqual(neighbourBefore);
  });

  it("is not a take-down: the founder's take-down of a page is its own, and answers as an unknown link too", async () => {
    const made = await api(FOUNDER_KEY, "/v1/accounts", {});
    const person = await pageOf(made.body.key);
    const unknown = await viewed({ link: newLinkId(), image: newLinkId() });
    const down = await api(FOUNDER_KEY, `/v1/artifacts/${person.id}/take-down`);
    expect(down.status).toBe(201);
    expect(await viewed(person)).toEqual(unknown);
    expect((await api(made.body.key, `/v1/artifacts/${person.id}/put-back`, { takedownId: down.body.takedownId })).status).toBe(409);
    expect(await viewed(person)).toEqual(unknown);
    expect((await api(FOUNDER_KEY, `/v1/artifacts/${person.id}/put-back`, { takedownId: down.body.takedownId })).status).toBe(200);
    expect((await viewed(person)).page.status).toBe(200);
  });
});
