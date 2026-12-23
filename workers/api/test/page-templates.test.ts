// Page templates (T-0240, R-0028 §5): data in, checked, page out. What matters: every string comes out as text, a link is only ever https: or mailto:,
// bad data gets words a model can act on, an edit is checked like the first data, and the largest page a schema allows can still be published.
import { checkPageTemplateData, editPageTemplateData, MAX_HTML_BYTES, PAGE_TEMPLATES, renderPageTemplate, type DataEdit, type Schema } from "@spectral/core";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { anchor } from "../../../packages/core/src/page-templates/html";
import { safeLink } from "../../../packages/core/src/page-templates/schema";
import { call, headers, httpPublish, migrate } from "./helpers";

beforeAll(migrate);

const IDS = ["rsvp", "trip", "calendar", "quiz", "explainer", "plan", "summary", "comparison", "list"];

function rendered(id: string, data: unknown) {
  const made = renderPageTemplate(id, data);
  if (!made.ok) throw new Error(`${id}: ${made.errors.join("; ")}`);
  return made;
}
const errorsOf = (id: string, data: unknown): string => {
  const made = renderPageTemplate(id, data);
  return made.ok ? "" : made.errors.join("\n");
};
const example = (id: string): any => structuredClone(PAGE_TEMPLATES.find((t) => t.id === id)!.example);

/** Every element of a page with the names of its attributes: what a hostile value must not change. */
async function shape(html: string): Promise<string[]> {
  const found: string[] = [];
  const read = new HTMLRewriter()
    .on("*", { element: (e) => void found.push(`${e.tagName} ${[...e.attributes].map(([name]) => name).join(",")}`) })
    .transform(new Response(html));
  await read.text();
  return found;
}

/** Data with every field of a schema filled in and every list at `items` long (all of them when "max"). */
function fill(schema: Schema, size: "two" | "max", string: (s: Extract<Schema, { type: "string" }>, n: number) => string, counter = { n: 0 }): any {
  switch (schema.type) {
    case "string":
      if (schema.enum) return schema.enum[0];
      if (schema.format === "date") return "2027-01-01";
      if (schema.format === "time") return "10:00";
      return string(schema, ++counter.n);
    case "boolean":
      return true;
    case "integer":
    case "number":
      return schema.maximum;
    case "array":
      return Array.from({ length: size === "max" ? schema.maxItems : Math.max(2, schema.minItems ?? 0) }, () => fill(schema.items, size, string, counter));
    case "object":
      return Object.fromEntries(Object.entries(schema.properties).map(([key, child]) => [key, fill(child, size, string, counter)]));
  }
}

/** The cross-field rules of the templates, satisfied for filled data. */
function agree(id: string, data: any): any {
  if (id === "quiz") for (const q of data.questions) q.answer = q.choices[0];
  if (id === "plan") data.stages.forEach((s: any, n: number) => s.items.forEach((i: any, m: number) => (i.status = n === 0 && m === 0 ? "here" : "done")));
  if (id === "comparison") {
    for (const c of data.criteria) c.values = data.options.map((_: unknown, n: number) => c.values[n % c.values.length]);
    data.pick = data.options[0].name;
  }
  return data;
}

const clip = (value: string, max = 500) => [...value].slice(0, max).join("");

describe("the page templates", () => {
  it("are the nine, each with words for choosing it and an example that renders and can be published", async () => {
    expect(PAGE_TEMPLATES.map((t) => t.id).sort()).toEqual([...IDS].sort());
    for (const template of PAGE_TEMPLATES) {
      expect(template.useWhen.length, template.id).toBeGreaterThan(20);
      const made = rendered(template.id, template.example);
      expect(made.data, template.id).toEqual(template.example);
      expect(made.html).toContain('<header id="intro">');
      const ids = [...made.html.matchAll(/ id="([^"]*)"/g)].map((m) => m[1]);
      expect(new Set(ids).size, `${template.id}: ids ${ids.join(" ")}`).toBe(ids.length);
      const response = await httpPublish({ title: made.title, html: made.html });
      expect(response.status, `${template.id}: ${await response.text()}`).toBe(201);
    }
  });

  it("write every hostile string as text, in every field of every template", async () => {
    for (const template of PAGE_TEMPLATES) {
      const data = (hostile: boolean) =>
        agree(
          template.id,
          fill(template.schema, "two", (s, n) => {
            if (s.format === "uri") return hostile ? `https://example.org/"'><script>x</script>#${n}` : `https://example.org/${n}`;
            return clip(`${n}${hostile ? `"'></title></script><img src=x onerror=a()>` : "b".repeat(40)}`, s.maxLength);
          }),
        );
      const bad = rendered(template.id, data(true));
      const good = rendered(template.id, data(false));
      expect(await shape(bad.html), template.id).toEqual(await shape(good.html));
      expect(bad.html, template.id).not.toContain("<img");
      expect(bad.html, template.id).not.toMatch(/"'></);
      expect((await httpPublish({ title: bad.title, html: bad.html })).status, template.id).toBe(201);
    }
  });

  it("keep a </script> in quiz data inside the data block", async () => {
    const data = example("quiz");
    data.questions[0].why = "</script><script>alert(1)</script><!--";
    data.results[0].message = "</SCRIPT >\u2028";
    const { html } = rendered("quiz", data);
    const block = /<script type="application\/json" id="quiz-data">([\s\S]*?)<\/script>/.exec(html)![1]!;
    expect(JSON.parse(block)).toMatchObject({ questions: [{ answer: 1, why: data.questions[0].why }, {}, {}], results: [{ message: "</SCRIPT >" }, {}, {}] });
    expect((await shape(html)).filter((e) => e.startsWith("script "))).toHaveLength(2);
  });

  it("allow only https: and mailto: links, wherever a link goes", () => {
    for (const url of ["javascript:alert(1)", "JavaScript:alert(1)", " javascript:alert(1)", "data:text/html,x", "http://example.org/", "//example.org/", "/a/x", "https://me:pw@example.org/", "https://exa mple.org/", "mailto:nobody"]) {
      const data = example("explainer");
      data.links[0].url = url;
      expect(errorsOf("explainer", data), url).toContain("links[0].url");
    }
    const data = example("explainer");
    data.links[0].url = "mailto:sam@example.org";
    expect(rendered("explainer", data).html).toContain('href="mailto:sam@example.org"');
    expect(rendered("plan", example("plan")).html).toContain('<a href="https://github.com/example/site/pull/42" rel="noopener noreferrer nofollow">github.com</a>');
  });

  // T-0244: each of the two checks of `safeLink`, and the one `anchor` makes again at writing, with nothing else to catch what it refuses.
  it("check a link's written start, its parsed scheme and the writing of it, each on its own", () => {
    // The parser reads this as https://example.org/, so only the look at how it is written refuses it.
    expect(safeLink("https:example.org")).toBeNull();
    // Written rightly, and read by a parser as another scheme: only the look at what was parsed refuses it. No real parser does that, so one stands in.
    vi.stubGlobal("URL", class { protocol = "javascript:"; username = ""; password = ""; pathname = "a@b"; href = "javascript:alert(1)"; });
    try {
      expect([safeLink("https://example.org/"), safeLink("mailto:a@example.org")]).toEqual([null, null]);
    } finally {
      vi.unstubAllGlobals();
    }
    // A value that reached the writer unchecked is text, with no link.
    expect(anchor("javascript:alert('x')")).toBe("javascript:alert(&#39;x&#39;)");
    expect(anchor("http://example.org/", "<b>")).toBe("&lt;b&gt;");
  });

  it("refuse control characters in any text", () => {
    for (const code of [0, 7, 27, 127, 133]) {
      const bad = `a${String.fromCharCode(code)}b`;
      expect(errorsOf("list", { title: bad, items: [{ text: "x" }] }), `code ${code}`).toContain("title: holds characters that cannot be shown");
      expect(errorsOf("rsvp", { title: "t", date: "2027-02-20", details: bad }), `code ${code}`).toContain("details: holds characters");
    }
  });

  it("give a part named like a fixed part another id, whether or not the fixed part is there", () => {
    const idsOf = (html: string) => [...html.matchAll(/ id="([^"]*)"/g)].map((m) => m[1]!);
    const named = (heading: string) => ({ heading, text: "x" });
    const cases: [string, unknown, string[]][] = [
      ["explainer", { title: "t", keyPoints: ["a"], sections: ["Key points", "Chart", "Links"].map(named), chart: { title: "c", bars: [{ label: "a", value: 1 }, { label: "b", value: 2 }] }, links: [{ label: "l", url: "https://example.org/" }] }, ["key-points", "chart", "links"]],
      ["summary", { title: "t", headline: "h", numbers: [{ label: "a", value: "1" }], sections: ["Numbers", "Links"].map(named), links: [{ label: "l", url: "https://example.org/" }] }, ["numbers", "links"]],
      ["trip", { title: "t", summary: "s", days: [{ title: "Overview" }, { title: "Todo" }, { title: "Packing" }], todo: ["a"], packing: ["b"] }, ["overview", "todo", "packing"]],
      ["plan", { title: "t", stages: [{ title: "Where we are", items: [{ title: "a", status: "here" }] }] }, ["where-we-are"]],
    ];
    for (const [template, data, fixed] of cases) {
      const ids = idsOf(rendered(template, data).html);
      expect(new Set(ids).size, `${template}: ${ids.join(" ")}`).toBe(ids.length);
      for (const id of fixed) expect(ids, template).toEqual(expect.arrayContaining([id, `${id}-2`]));
    }
    expect(idsOf(rendered("summary", { title: "t", headline: "h", sections: [named("Links")] }).html)).toContain("links-2");
  });

  // Over every entry of PAGE_TEMPLATES, so a new template that does not hand its fixed ids to `ids()` fails here (T-0248).
  it("never repeat an id when a title is written like one of the template's own ids", () => {
    const idsOf = (html: string) => [...html.matchAll(/ id="([^"]*)"/g)].map((m) => m[1]!);
    const undated = (schema: Schema, data: any): any =>
      schema.type === "array" ? data.map((item: unknown) => undated(schema.items, item))
      : schema.type !== "object" ? data
      : Object.fromEntries(Object.entries(schema.properties).filter(([key, s]) => schema.required.includes(key) || !(s.type === "string" && s.format === "date")).map(([key, s]) => [key, undated(s, data[key])]));
    for (const template of PAGE_TEMPLATES) {
      // Every part and every optional field there is, so that every id the template fixes is on the page. The "!"s keep texts apart and drop out of an id.
      const data = (title: string) => agree(template.id, fill(template.schema, "two", (s, n) => (s.format === "uri" ? `https://example.org/${n}` : clip(`${title} ${"!".repeat(n)}`, s.maxLength))));
      for (const own of new Set(idsOf(rendered(template.id, data("zz")).html))) {
        // With its dates a section may be named for them; without, for its title.
        for (const input of [data(own), undated(template.schema, data(own))]) {
          const ids = idsOf(rendered(template.id, input).html);
          expect(ids.filter((id, n) => ids.indexOf(id) !== n), `${template.id}, titles "${own}"`).toEqual([]);
        }
      }
    }
  });

  it("give each item of a checklist a slot of its own, and leave a ranked list saving nothing (T-0252)", () => {
    const items = [{ text: "Coffee", group: "Cooking", done: true }, { text: "Coffee" }, { text: "Ünï ⛺" }, { text: "Cooking" }, { text: "List view" }];
    const checklist = rendered("list", { title: "t", items });
    // The groups keep the ids they had before items had any; an item never takes one, and two of the same words stay apart.
    expect([...checklist.html.matchAll(/<section id="([^"]*)"/g)].map((m) => m[1])).toEqual(["cooking", "items"]);
    const keys = [...checklist.html.matchAll(/<li id="([^"]*)"/g)].map((m) => m[1]!);
    expect(keys).toEqual(checklist.slots.map((s) => s.key));
    expect(new Set(keys).size).toBe(items.length);
    for (const key of keys) expect(key).toMatch(/^item[a-z0-9-]{0,59}$/);
    expect(checklist.slots[0]).toEqual({ key: "item-coffee", value: { done: true } });
    expect(checklist.slots[1]!.value).toEqual({ done: false });
    const ranked = rendered("list", { title: "t", kind: "ranked", items });
    expect(ranked.slots).toEqual([]);
    expect(ranked.html).not.toMatch(/<script|<li id=|list-view/);
    expect(rendered("list", { title: "t", items: Array.from({ length: 60 }, (_, n) => ({ text: `${"long ".repeat(29)}${n}` })) }).slots.every((s) => s.key.length <= 64)).toBe(true);
  });

  it("say what is wrong with bad data in words a model can act on", () => {
    expect(errorsOf("rsvp", {})).toBe("title: is required and is missing\ndate: is required and is missing");
    const data = example("rsvp");
    Object.assign(data, { date: "next Friday", time: "6pm", colour: "red", title: "x".repeat(101), askGuests: "yes", bring: Array(13).fill("a") });
    const errors = errorsOf("rsvp", data);
    for (const words of ['data: has no field "colour"; its fields are title, date', "title: is 101 characters; shorten it to at most 100", "date: \"next Friday\" is not a date; write it as YYYY-MM-DD", 'time: "6pm" is not a time', "bring: has 13 items; keep at most 12", 'askGuests: must be true or false, not "yes"']) expect(errors).toContain(words);
    expect(errorsOf("rsvp", { title: "t", date: "2027-02-30" })).toContain("is not a date");
    expect(errorsOf("rsvp", { title: "see /_sdk/x", date: "2027-02-20" })).toContain("title: may not name the platform's own files");
    expect(errorsOf("trip", { title: "t", days: [] })).toContain("days: needs at least 1 item(s)");
    expect(errorsOf("list", { title: "t", items: "milk" })).toContain("items: must be a list");
    expect(errorsOf("list", { title: "t", items: [{ text: "a" }], kind: "todo" })).toContain('kind: must be one of "checklist", "ranked"');
    expect(errorsOf("nope", {})).toContain("no such template; the templates are rsvp");
    const quiz = example("quiz");
    quiz.questions[1].answer = "Four";
    expect(errorsOf("quiz", quiz)).toContain('questions[1].answer: must be copied exactly from its choices: "One", "Two", "Three"');
    const plan = example("plan");
    plan.stages[0].items[0].status = "here";
    expect(errorsOf("plan", plan)).toContain('exactly one item must have status "here", 2 have it');
    const comparison = example("comparison");
    comparison.criteria[0].values.pop();
    comparison.pick = "Unicycle";
    expect(errorsOf("comparison", comparison)).toMatch(/needs exactly 3 values[\s\S]*pick: must be copied exactly/);
    expect(errorsOf("calendar", { title: "t", events: [{ date: "2027-02-02", title: "a", endDate: "2027-02-01" }] })).toContain("events[0].endDate");
  });

  it('take "" and null as left out, and trim', () => {
    const checked = checkPageTemplateData("rsvp", { title: "  Dinner ", date: "2027-02-20", time: "", place: null, bring: [] });
    expect(checked).toEqual({ ok: true, data: { title: "Dinner", date: "2027-02-20" } });
  });

  it("change data by small edits that are checked again", () => {
    const rsvp = example("rsvp");
    const edit = (data: unknown, change: DataEdit, id = "rsvp") => {
      const made = editPageTemplateData(id, data, change);
      if (!made.ok) throw new Error(made.errors.join("; "));
      return made.data as any;
    };
    expect(edit(rsvp, { op: "set", path: "date", value: "2027-03-20" }).date).toBe("2027-03-20");
    expect(rsvp.date).toBe("2027-03-13");
    expect(edit(rsvp, { op: "set", path: "time", value: null }).time).toBeUndefined();
    expect(edit(rsvp, { op: "add", path: "bring", value: "Chairs", index: 0 }).bring[0]).toBe("Chairs");
    expect(edit(rsvp, { op: "remove", path: "bring", index: 0 }).bring).toEqual(["Something to drink"]);
    const trip = example("trip");
    expect(edit(trip, { op: "change", path: "days.0.events", index: 0, value: { time: "12:00" } }, "trip").days[0].events[0]).toEqual({ what: "Land at the airport", time: "12:00" });
    expect(edit(trip, { op: "set", path: "days.1.title", value: "Palaces" }, "trip").days[1].title).toBe("Palaces");
    expect(edit(trip, { op: "add", path: "days.2.events", value: { what: "Ice cream" } }, "trip").days[2].events).toHaveLength(3);

    const refused = (change: unknown) => {
      const made = editPageTemplateData("rsvp", rsvp, change);
      return made.ok ? "" : made.errors.join("\n");
    };
    expect(refused({ op: "set", path: "date", value: "soon" })).toContain("date:");
    expect(refused({ op: "set", path: "date", value: null })).toContain("date: is required");
    expect(refused({ op: "set", path: "colour", value: "red" })).toContain("has no field");
    expect(refused({ op: "remove", path: "bring", index: 5 })).toContain("edit.index: must be from 0 to 1");
    expect(refused({ op: "set", path: "__proto__.x", value: 1 })).toContain("no such field");
    expect(refused({ op: "set", path: "bring.7", value: "x" })).toContain("there is no item");
    expect(refused({ op: "move" })).toContain("edit.op");
  });

  it("stay under the size a page may be, with every field and list as full as its schema allows", async () => {
    for (const template of PAGE_TEMPLATES) {
      const data = agree(
        template.id,
        fill(template.schema, "max", (s, n) => (s.format === "uri" ? clip(`https://example.org/${n}/${'"'.repeat(500)}`, s.maxLength) : clip(`${n}${'"'.repeat(1500)}`, s.maxLength))),
      );
      const { html, title } = rendered(template.id, data);
      expect(new TextEncoder().encode(html).byteLength, template.id).toBeLessThan(MAX_HTML_BYTES);
      expect((await httpPublish({ title: title.slice(0, 100), html })).status, template.id).toBe(201);
    }
  });

  it("give an rsvp page empty answer slots that can be saved while the page is still private", async () => {
    const made = rendered("rsvp", example("rsvp"));
    expect(made.slots.map((s) => s.key)).toEqual(["rsvp1", "rsvp2", "rsvp3", "rsvp4"]);
    for (const id of IDS.filter((i) => i !== "rsvp" && i !== "list")) expect(rendered(id, example(id)).slots, id).toEqual([]);
    const account = await (await call("/v1/accounts", { method: "POST", headers: headers("founder-test-key", { "Content-Type": "application/json" }), body: "{}" })).json<{ key: string }>();
    const published = await httpPublish({ title: made.title, html: made.html, visibility: "restricted" }, account.key);
    const { artifactId } = await published.json<{ artifactId: string }>();
    for (const slot of made.slots) {
      const response = await call(`/v1/artifacts/${artifactId}/state`, { method: "POST", headers: headers(account.key, { "Content-Type": "application/json" }), body: JSON.stringify({ ...slot, baseSeq: 0 }) });
      expect(response.status, await response.text()).toBe(200);
    }
  });
});
