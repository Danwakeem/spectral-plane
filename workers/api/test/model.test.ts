// T-0257: the counted model call, its daily caps and the two guards. The model is the stand-in; the count is D1 in workerd. Each test
// has its own UTC day, so that the overall cap of one is not touched by another.
import { ASSISTANT_MODEL, guardTemplateData, MODEL_CAP, PAGE_TEMPLATES, personsDay, reserveModelCall, settleModelCall, worstCaseNeurons } from "@spectral/core";
import { beforeAll, describe, expect, it } from "vitest";
import { inputBound, makeTemplateData, shape } from "../src/model";
import { artifactStore } from "../src/store";
import { env, migrate } from "./helpers";
import { answer, asAi, modelStandIn, type ModelStandIn } from "./model-standin";

declare global {
  interface ImportMeta {
    glob(patterns: string[], options: { query: "?raw"; import: "default"; eager: true }): Record<string, string>;
  }
}

beforeAll(migrate);

let days = 0;
/** Noon on a day of its own. */
const newDay = () => new Date(Date.UTC(2031, 0, ++days, 12));
const dayOf = (at: Date) => at.toISOString().slice(0, 10);

async function account(column?: "suspended_at" | "absorbed_into"): Promise<string> {
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO accounts (id, created_at) VALUES (?, ?)").bind(id, "2030-01-01T00:00:00.000Z").run();
  if (column) await env.DB.prepare(`UPDATE accounts SET ${column} = ? WHERE id = ?`).bind("2030-01-02T00:00:00.000Z", id).run();
  return id;
}
/** Rows as calls already made. */
async function used(accountId: string, at: Date, neurons: number, pages = 0) {
  const row = env.DB.prepare("INSERT INTO model_calls (day, account, page, created_at, neurons, outcome) VALUES (?, ?, ?, ?, ?, 'settled')");
  await env.DB.batch([row.bind(dayOf(at), accountId, 0, at.toISOString(), neurons), ...Array.from({ length: pages }, () => row.bind(dayOf(at), accountId, 1, at.toISOString(), 0))]);
}
const rows = async (accountId: string) =>
  (await env.DB.prepare("SELECT day, page, neurons, outcome FROM model_calls WHERE account = ? ORDER BY id").bind(accountId).all<{ day: string; page: number; neurons: number; outcome: string }>()).results;

const LIST = { title: "Camping", items: [{ text: "Tent" }] };
const good = () => answer(JSON.stringify(LIST), 21.5);
const ask = (model: ModelStandIn, accountId: string, at: Date, words = "A camping list with a tent", templateId = "list") =>
  makeTemplateData({ ...env, AI: asAi(model) }, { accountId, templateId, words }, at);
const worstOf = (model: ModelStandIn, n = 0) => worstCaseNeurons(inputBound(model.calls[n]!.inputs.messages as Parameters<typeof inputBound>[0]));

describe("the model call (T-0257)", () => {
  it("returns the data, and the day counts the reported neurons and one page", async () => {
    const [id, at, model] = [await account(), newDay(), modelStandIn(good())];
    expect(await ask(model, id, at)).toEqual({ ok: true, value: { templateId: "list", data: LIST, droppedLinks: [] } });
    expect(await rows(id)).toEqual([{ day: dayOf(at), page: 1, neurons: 21.5, outcome: "settled" }]);
  });

  it("asks once, in the shape R-0029 tried, with no options and so no gateway", async () => {
    const [id, model] = [await account(), modelStandIn(good())];
    await ask(model, id, new Date("2026-12-23T23:59:00Z"));
    expect(model.calls).toHaveLength(1);
    const { inputs, args } = model.calls[0]!;
    expect(args).toHaveLength(2);
    expect(model.calls[0]!.model).toBe(ASSISTANT_MODEL);
    expect(inputs).toMatchObject({ max_completion_tokens: MODEL_CAP.maxOutputTokens, chat_template_kwargs: { enable_thinking: false } });
    expect(inputs.messages.map((m) => m.role)).toEqual(["system", "user"]);
    expect(inputs.messages[0]!.content).toContain("Today is Wednesday 2026-12-23.");
    expect(inputs.messages[0]!.content.split("\n").at(-1)).toBe(shape(PAGE_TEMPLATES.find((t) => t.id === "list")!.schema));
    expect(inputs.messages[1]!.content).toBe("A camping list with a tent");
  });

  it("writes a schema as one line, with (optional) and not a question mark", () => {
    const rsvp = shape(PAGE_TEMPLATES.find((t) => t.id === "rsvp")!.schema);
    expect(rsvp).toContain("{title: text<=100 (The name of the event), date: YYYY-MM-DD, time (optional): HH:MM,");
    expect(rsvp).toContain("bring (optional): [text<=80] 0-12 items (Things to bring)");
    expect(rsvp).not.toContain("\n");
    expect(rsvp).not.toContain("?");
  });

  it("takes a code fence off", async () => {
    const [id, model] = [await account(), modelStandIn(answer("```json\n" + JSON.stringify(LIST) + "\n```"))];
    expect(await ask(model, id, newDay())).toMatchObject({ ok: true, value: { data: LIST } });
    expect(model.calls).toHaveLength(1);
  });

  it("takes a fence off an answer with thousands of spaces in it, fenced whole or not", async () => {
    const spaces = " ".repeat(20_000);
    const [id, model] = [await account(), modelStandIn(answer("```json" + spaces + JSON.stringify(LIST) + spaces + "```"))];
    expect(await ask(model, id, newDay())).toMatchObject({ ok: true, value: { data: LIST } });
    const stuck = modelStandIn(answer("```" + spaces + "x"));
    expect(await ask(stuck, await account(), newDay())).toMatchObject({ ok: false, error: { code: "invalid_request" } });
  });

  it("never records more than was reserved, and marks a figure above it", async () => {
    const [id, at, store] = [await account(), newDay(), artifactStore(env)];
    for (const neurons of [500, 1e300, 69]) {
      const reserved = await reserveModelCall({ accountId: id, inputTokens: 64, newPage: false }, { store, now: at });
      expect(reserved).toMatchObject({ ok: true, value: { neurons: 69 } });
      if (reserved.ok) await settleModelCall({ callId: reserved.value.callId, neurons }, { store });
    }
    expect((await rows(id)).map((r) => [r.neurons, r.outcome])).toEqual([[69, "over"], [69, "over"], [69, "settled"]]);
  });

  it("repairs an invalid answer with one more call, and counts both", async () => {
    const [id, model] = [await account(), modelStandIn(answer('{"title":"Camping"}', 11), good())];
    expect(await ask(model, id, newDay())).toMatchObject({ ok: true, value: { data: LIST } });
    const second = model.calls[1]!.inputs.messages;
    expect(second.map((m) => m.role)).toEqual(["system", "user", "assistant", "user"]);
    expect(second[2]!.content).toBe('{"title":"Camping"}');
    expect(second[3]!.content).toContain("items: is required");
    expect((await rows(id)).map((r) => [r.page, r.neurons])).toEqual([[1, 11], [0, 21.5]]);
  });

  it("gives up after two invalid answers, with words for the person, and counts both", async () => {
    const [id, model] = [await account(), modelStandIn(answer("not json", 5), answer("[1]", 6))];
    expect(await ask(model, id, newDay())).toMatchObject({ ok: false, error: { code: "invalid_request", message: expect.stringContaining("Ask for less at once") } });
    expect(model.calls).toHaveLength(2);
    expect((await rows(id)).map((r) => r.neurons)).toEqual([5, 6]);
  });

  it("keeps the worst case when no figure is reported, and when the call fails", async () => {
    const [id, at] = [await account(), newDay()];
    const silent = modelStandIn(answer(JSON.stringify(LIST), null));
    expect(await ask(silent, id, at)).toMatchObject({ ok: true });
    const broken = modelStandIn(new Error("3036: daily allocation used up"));
    expect(await ask(broken, id, at)).toMatchObject({ ok: false, error: { code: "unavailable", message: expect.not.stringContaining("3036") } });
    expect(broken.calls).toHaveLength(1);
    expect(await rows(id)).toEqual([
      { day: dayOf(at), page: 1, neurons: worstOf(silent), outcome: "unreported" },
      { day: dayOf(at), page: 1, neurons: worstOf(broken), outcome: "failed" },
    ]);
  });

  it("counts nothing and calls nothing for words or a template it refuses, or with no binding", async () => {
    const [id, model] = [await account(), modelStandIn(good())];
    const at = newDay();
    expect(await ask(model, id, at, "   ")).toMatchObject({ ok: false, error: { code: "invalid_request" } });
    expect(await ask(model, id, at, "x".repeat(MODEL_CAP.maxWords + 1))).toMatchObject({ ok: false, error: { code: "too_large" } });
    expect(await ask(model, id, at, "a list", "nope")).toMatchObject({ ok: false, error: { code: "invalid_request" } });
    expect(await makeTemplateData(env, { accountId: id, templateId: "list", words: "a list" }, at)).toMatchObject({ ok: false, error: { code: "unavailable" } });
    expect(model.calls).toHaveLength(0);
    expect(await rows(id)).toEqual([]);
  });

  it("never reaches the model for a suspended, absorbed or unknown account", async () => {
    const model = modelStandIn(good());
    for (const id of [await account("suspended_at"), await account("absorbed_into"), crypto.randomUUID()]) {
      expect(await ask(model, id, newDay())).toMatchObject({ ok: false, error: { code: "unauthorized" } });
      expect(await rows(id)).toEqual([]);
    }
    expect(model.calls).toHaveLength(0);
  });

  it("fits the longest words and every template's schema well inside one account's day", async () => {
    for (const template of PAGE_TEMPLATES) {
      const model = modelStandIn(new Error("only the request is looked at"));
      // Three bytes a character: the most a character of the words usually takes.
      await ask(model, await account(), newDay(), "€".repeat(MODEL_CAP.maxWords), template.id);
      expect(worstOf(model), template.id).toBeLessThanOrEqual(MODEL_CAP.neuronsPerAccount / 2);
    }
    expect(worstCaseNeurons(2_000)).toBe(87);
    expect(worstCaseNeurons(MODEL_CAP.maxInputTokens)).toBe(214);
  });
});

describe("the caps (FDN-119)", () => {
  it("refuses the 11th page of an account's day before any call, and starts again the next day", async () => {
    const [id, at, model] = [await account(), newDay(), modelStandIn(good())];
    await used(id, at, 0, MODEL_CAP.pagesPerAccount - 1);
    expect(await ask(model, id, at)).toMatchObject({ ok: true });
    expect(await ask(model, id, at)).toMatchObject({ ok: false, error: { code: "limit_reached", message: expect.stringContaining("10 assistant pages") } });
    expect(model.calls).toHaveLength(1);
    const next = new Date(`${dayOf(newDay())}T00:00:00.000Z`);
    expect(await ask(model, id, next)).toMatchObject({ ok: true });
  });

  it.each([
    ["the account's", MODEL_CAP.neuronsPerAccount, true],
    ["the overall", MODEL_CAP.neuronsPerDay, false],
  ])("refuses a call whose worst case would pass %s neurons, and allows one that reaches it", async (_, cap, own) => {
    const at = newDay();
    const probe = modelStandIn(new Error("only the request is looked at"));
    await ask(probe, await account(), newDay());
    const worst = worstOf(probe);
    for (const [over, calls] of [[0, 1], [1, 0]] as const) {
      const day = over ? newDay() : at;
      const [id, model] = [await account(), modelStandIn(good())];
      await used(own ? id : await account(), day, cap - worst + over);
      const result = await ask(model, id, day);
      expect(result.ok).toBe(calls === 1);
      if (!result.ok) expect(result.error.code).toBe("limit_reached");
      expect(model.calls).toHaveLength(calls);
    }
  });

  it("does not make the repair call when it would pass a cap", async () => {
    const [id, at, model] = [await account(), newDay(), modelStandIn(answer("{}", 60), good())];
    await used(id, at, 290);
    expect(await ask(model, id, at)).toMatchObject({ ok: false, error: { code: "limit_reached" } });
    expect(model.calls).toHaveLength(1);
  });

  // Against D1 in workerd: eight reservations sent at once, with room for one.
  it.each(["pages", "account neurons", "overall neurons"])("lets only one of many reservations made at once pass the last room: %s", async (cap) => {
    const [at, id] = [newDay(), await account()];
    const worst = worstCaseNeurons(1_000);
    if (cap === "pages") await used(id, at, 0, MODEL_CAP.pagesPerAccount - 1);
    if (cap === "account neurons") await used(id, at, MODEL_CAP.neuronsPerAccount - worst);
    if (cap === "overall neurons") await used(await account(), at, MODEL_CAP.neuronsPerDay - worst);
    // The overall cap is shared between accounts, so each call there is another account's.
    const callers = await Promise.all(Array.from({ length: 8 }, () => (cap === "overall neurons" ? account() : id)));
    const store = artifactStore(env);
    const results = await Promise.all(callers.map((accountId) => reserveModelCall({ accountId, inputTokens: 1_000, newPage: true }, { store, now: at })));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });
});

describe("the guards (FDN-120)", () => {
  const now = new Date("2026-12-23T23:00:00Z");
  const guard = (templateId: string, data: Record<string, unknown>, words: string) => guardTemplateData(templateId, data, words, now.toISOString().slice(0, 10));

  it("drops a link the person did not write and keeps the rest", () => {
    const plan = {
      title: "Release",
      goal: "Notes at www.made-up.org, or mail help@made-up.org.",
      stages: [{ title: "Build", items: [{ title: "[The form](https://made.example/x) today", status: "here", link: "https://github.com/made/up/pull/1" }] }],
    };
    expect(guard("plan", plan, "a plan for the release")).toEqual({
      ok: true,
      data: { title: "Release", goal: "Notes at, or mail.", stages: [{ title: "Build", items: [{ title: "The form today", status: "here" }] }] },
      droppedLinks: ["www.made-up.org", "help@made-up.org", "https://made.example/x", "https://github.com/made/up/pull/1"],
    });
  });

  it("keeps a link that is in the words, however the host is cased or the scheme left out", () => {
    const list = {
      title: "Reading",
      intro: "Start at https://example.com/a_(b). Then www.example.org, and Sam@EXAMPLE.com.",
      items: [
        { text: "One", link: "https://github.com/Me/Repo/pull/7" },
        { text: "Two", link: "mailto:Sam@example.com" },
        { text: "Three", link: "https://example.net/" },
      ],
    };
    const words = "See (https://EXAMPLE.com/a_(b)), WWW.example.org, sam at Sam@example.com, github.com/Me/Repo/pull/7 and example.net.";
    expect(guard("list", list, words)).toEqual({ ok: true, data: list, droppedLinks: [] });
  });

  it("compares the whole address, the path as written", () => {
    const item = (link: string) => ({ title: "L", items: [{ text: "x", link }] });
    for (const link of ["https://example.com/a", "https://example.com/abc/", "https://example.com/ABC", "https://www.example.com/abc", "https://example.com/abc?x=1"]) {
      expect(guard("list", item(link), "https://example.com/abc"), link).toMatchObject({ droppedLinks: [link] });
    }
  });

  const linked = (link: string) => ({ title: "L", items: [{ text: "x", link }] });
  it.each([
    ["example.com.au", "https://example.com.au/", "https://example.com/"],
    ["shop.com.br/tickets", "https://shop.com.br/tickets", "https://shop.com/"],
    ["example.co.nz.", "https://example.co.nz/", "https://example.co/"],
    ["good.com:8080/x", "https://good.com:8080/x", "https://good.com/"],
    ["see a.com_b and a.com.au", "https://a.com.au/", "https://a.com/"],
    ["(konzert.de),", "https://konzert.de/", "https://konzert.d/"],
    ["one.example.org,two.example.org", "https://two.example.org/", "https://example.org/"],
    ["https://good.com/it's", "https://good.com/it's", "https://good.com/it"],
    ["'good.com/it's'", "https://good.com/it's", "https://good.com/it"],
    ["sam@example.com.au", "mailto:sam@example.com.au", "mailto:sam@example.com"],
    ["x@a.com_b and x@b.de", "mailto:x@b.de", "mailto:x@a.com"],
    ["foo-www.example.com", "https://foo-www.example.com/", "https://www.example.com/"],
  ])("reads the whole address in the words and no part of it: %s", (words, written, other) => {
    expect(guard("list", linked(written), words)).toMatchObject({ ok: true, droppedLinks: [] });
    expect(guard("list", linked(other), words)).toMatchObject({ ok: true, droppedLinks: [other] });
  });

  it("cleans a text until nothing more comes out of it", () => {
    const list = { title: "L", items: [{ text: "see https:<https://bad.com>//evil.com now" }] };
    const result = guard("list", list, "a list");
    expect(result).toMatchObject({ ok: true, droppedLinks: ["https://bad.com", "https://evil.com"] });
    expect(JSON.stringify(result.ok && result.data)).not.toContain("evil.com");
  });

  it("takes out an entry that is only a link, and keeps a required text that was only an address", () => {
    const summary = {
      title: "www.made-up.org",
      headline: "Done",
      sections: [{ heading: "Work", points: ["https://made-up.org/1"] }],
      numbers: [{ label: "Site", value: "1", note: "www.made-up.org" }],
      links: [{ label: "Repository", url: "https://made-up.org/repo" }],
    };
    expect(guard("summary", summary, "an update")).toMatchObject({
      ok: true,
      data: { title: "(link removed)", headline: "Done", sections: [{ heading: "Work", points: ["(link removed)"] }], numbers: [{ label: "Site", value: "1" }] },
    });
    expect(JSON.stringify(guard("summary", summary, "an update"))).not.toContain('"links":');
  });

  it.each([
    ["rsvp date", "rsvp", { title: "P", date: "2026-01-16" }, "Friday, 16 January 2026"],
    ["rsvp replyBy", "rsvp", { title: "P", date: "2027-01-16", replyBy: "2026-12-22" }, "Tuesday, 22 December 2026"],
    ["trip day", "trip", { title: "T", days: [{ title: "a" }, { title: "b", date: "2026-04-09" }] }, "Thursday, 9 April 2026"],
    ["calendar event", "calendar", { title: "C", events: [{ date: "2027-01-05", title: "a" }, { date: "2026-01-05", title: "b" }] }, "Monday, 5 January 2026"],
  ])("refuses a date in the past and names it: %s", (_, templateId, data, named) => {
    expect(guard(templateId, data, "words")).toEqual({ ok: false, message: expect.stringContaining(`This date has passed: ${named}. Which date did you mean?`) });
  });

  it("passes today and later dates, and a summary's past date", () => {
    expect(guard("rsvp", { title: "P", date: "2026-12-23", replyBy: "2027-01-01" }, "w")).toMatchObject({ ok: true });
    expect(guard("trip", { title: "T", days: [{ title: "a", date: "2026-12-23" }] }, "w")).toMatchObject({ ok: true });
    expect(guard("summary", { title: "S", headline: "h", date: "2026-01-01", sections: [{ heading: "x", text: "y" }] }, "w")).toMatchObject({ ok: true });
  });

  it("takes the person's date, within a day of the UTC one, for the prompt and the guard", async () => {
    const at = new Date("2026-12-24T02:00:00Z");
    const party = () => modelStandIn(answer(JSON.stringify({ title: "Party", date: "2026-12-23" })));
    const request = async (model: ModelStandIn, localDate?: string) =>
      makeTemplateData({ ...env, AI: asAi(model) }, { accountId: await account(), templateId: "rsvp", words: "a party tonight", localDate }, at);
    const local = party();
    expect(await request(local, "2026-12-23")).toMatchObject({ ok: true });
    expect(local.calls[0]!.inputs.messages[0]!.content).toContain("Today is Wednesday 2026-12-23.");
    for (const ignored of [undefined, "2026-12-21", "yesterday"]) {
      const model = party();
      expect(await request(model, ignored), String(ignored)).toMatchObject({ ok: false, error: { message: expect.stringContaining("23 December 2026") } });
      expect(model.calls[0]!.inputs.messages[0]!.content).toContain("Today is Thursday 2026-12-24.");
    }
    // A day ahead of UTC: the UTC date has passed for that person.
    expect(personsDay("2026-12-25", at)).toBe("2026-12-25");
  });

  it("applies both guards to what the model answered, before it is returned", async () => {
    const [id, at] = [await account(), newDay()];
    const linked = modelStandIn(answer(JSON.stringify({ title: "Camping", items: [{ text: "Tent", link: "https://made-up.org/tent" }] })));
    expect(await ask(linked, id, at)).toMatchObject({ ok: true, value: { data: LIST, droppedLinks: ["https://made-up.org/tent"] } });
    const past = modelStandIn(answer(JSON.stringify({ title: "Party", date: "2026-01-16" })));
    expect(await ask(past, id, at, "a party on 16 January", "rsvp")).toMatchObject({ ok: false, error: { code: "invalid_request", message: expect.stringContaining("16 January 2026") } });
    // No repair call for a past date: the person is asked.
    expect(past.calls).toHaveLength(1);
  });
});

// As test/agent-chat.test.ts does for the Durable Object: it reads the sources. It does not prove that no name is put together at run time.
// Since T-0263 one file calls it: the chat's object, for the turn.
describe("who may call the model (T-0257, T-0263)", () => {
  const sources = import.meta.glob(["../src/**/*.{ts,tsx,js}", "../app/src/**/*.{ts,tsx}", "../../view/src/**/*.ts", "../../../packages/*/src/**/*.ts"], {
    query: "?raw",
    import: "default",
    eager: true,
  });
  const filesWith = (pattern: RegExp) => Object.entries(sources).filter(([, text]) => pattern.test(text)).map(([file]) => file).sort();

  it("names the function and the binding in the one file that makes the call", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(20);
    expect(filesWith(/makeTemplateData|from "\.{1,2}\/(?:src\/)?model"/)).toEqual(["../src/agent-chat.ts", "../src/model.ts"]);
    expect(filesWith(/\.AI\b|\[["']AI["']\]|\{[^}\n]*\bAI\b[^}\n]*\} *= *env/)).toEqual(["../src/model.ts"]);
  });
});
