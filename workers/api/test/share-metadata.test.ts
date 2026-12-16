// Publishing requires share metadata (FDN-028), the same over HTTP and MCP.
import { SHARE_METADATA_EXAMPLE } from "@spectral/core";
import { beforeAll, describe, expect, it } from "vitest";
import { SHARE_CHUNK_BYTES, shareMetadataRefusal } from "../../../packages/core/src/share-metadata";
import { count, httpPublish, migrate, rpc, tool } from "./helpers";

beforeAll(migrate);

const TAGS = {
  "<title>": "<title>T</title>",
  '<meta name="description">': '<meta name="description" content="D">',
  '<meta property="og:title">': '<meta property="og:title" content="OT">',
  '<meta property="og:description">': '<meta property="og:description" content="OD">',
};
type Name = keyof typeof TAGS;
const NAMES = Object.keys(TAGS) as Name[];
const ALL = Object.values(TAGS).join("");

/** A whole document with every tag but `name`, plus `extra` in its head. */
function without(name: Name, extra = "") {
  const head = NAMES.filter((n) => n !== name).map((n) => TAGS[n]).join("\n");
  return `<!doctype html><html><head>${head}\n${extra}</head><body><p>x</p></body></html>`;
}

const valued = (name: Name, value: string) =>
  name === "<title>" ? `<title>${value}</title>` : TAGS[name].replace(/content="[^"]*"/, `content="${value}"`);

const NOT_COUNTED: [string, (name: Name) => string][] = [
  ["missing", (n) => without(n)],
  ["empty", (n) => without(n, valued(n, ""))],
  ["only blanks", (n) => without(n, valued(n, " \n\t "))],
  ["only blank character references", (n) => without(n, valued(n, "&#32;&nbsp;&#xA0;&#9;&Tab;&nbsp"))],
  ["only blank copies", (n) => without(n, valued(n, "") + valued(n, " "))],
  ["only in a comment", (n) => without(n, `<!-- ${TAGS[n]} -->`)],
  ["only in a script", (n) => without(n, `<script>const tag = '${TAGS[n]}';</script>`)],
  ["only in a style", (n) => without(n, `<style>/* ${TAGS[n]} */</style>`)],
  ["only in a noscript", (n) => without(n, `<noscript>${TAGS[n]}</noscript>`)],
  ["only in a textarea", (n) => without(n, `</head><body><textarea>${TAGS[n]}</textarea>`)],
];

async function both(html: string) {
  const input = { title: "share", html };
  const response = await httpPublish(input);
  const viaHttp = await response.json<any>();
  const viaMcp = await tool("publish_artifact", input);
  return { status: response.status, viaHttp, viaMcp };
}

const SHOWN = "Add or fill in these tags in <head>, with your own text:\n";

async function refused(html: string, missing: Name[]) {
  const before = await count("artifacts");
  const { status, viaHttp, viaMcp } = await both(html);
  expect(status, html).toBe(400);
  expect(viaHttp.error.code).toBe("invalid_request");
  expect(viaMcp.isError).toBe(true);
  expect(viaMcp.structuredContent).toEqual(viaHttp);
  // Exactly the missing ones are listed, and each is shown as a tag to add.
  const [listed, shown] = viaHttp.error.message.split(SHOWN);
  expect(listed).toContain(`Missing or blank: ${missing.join(", ")}. `);
  expect(shown.split("\n")).toHaveLength(missing.length);
  for (const name of missing) expect(shown).toContain(name.slice(0, -1));
  expect(await count("artifacts")).toBe(before);
}

async function accepted(html: string) {
  const { status, viaHttp, viaMcp } = await both(html);
  expect([status, viaHttp.error?.message], html).toEqual([201, undefined]);
  expect(viaMcp.isError, html).toBe(false);
}

describe.each(NAMES)("%s", (name) => {
  it.each(NOT_COUNTED)("is refused when %s", async (_where, page) => {
    await refused(page(name), [name]);
  });

  it("counts wherever else it is, and one copy with something in it is enough", async () => {
    await accepted(without(name, `</head><body><p>x</p>${TAGS[name]}`));
    await accepted(without(name, `<template>${TAGS[name]}</template>`));
    await accepted(without(name, valued(name, "") + TAGS[name]));
    await accepted(without(name, TAGS[name] + valued(name, "")));
  });
});

describe("refusals", () => {
  it("lists everything missing in one error", async () => {
    await refused("<!doctype html><p>x</p>", NAMES);
    await refused(`<head><title>T</title></head>`, NAMES.slice(1));
  });

  it.each<[string, string, Name[]]>([
    ["only SVG titles", `${ALL.replace(TAGS["<title>"], "")}<svg><title>icon</title><g><title>part</title></g></svg>`, ["<title>"]],
    ["og: tags written with name=", ALL.replaceAll("property=", "name="), ['<meta property="og:title">', '<meta property="og:description">']],
    ["content in another attribute", ALL.replaceAll("content=", "value="), NAMES.slice(1)],
    ["an unclosed comment before the tags", `<!-- ${ALL}`, NAMES],
    ["an unclosed title, which swallows the rest", `<title>T ${ALL.replace(TAGS["<title>"], "")}`, NAMES.slice(1)],
  ])("refuses %s", async (_what, html, missing) => {
    await refused(html, missing);
  });

  it("is repaired by adding the tags it shows, even beside blank ones", async () => {
    const blank = `<title> </title>${NAMES.slice(1).map((n) => valued(n, "")).join("")}`;
    const { viaHttp } = await both(blank);
    await accepted(blank + viaHttp.error.message.split(SHOWN)[1]);
  });
});

const PAGE = `<!doctype html>
<html lang="en">
<head>
${ALL}
</head>
<body></body>
</html>`;

describe("ordinary valid HTML is accepted", () => {
  it.each<[string, string]>([
    ["a whole document", PAGE],
    ["no html, head or body tags", `<!doctype html>${ALL}<p>x</p>`],
    [
      "content first, single quotes, no quotes, self-closing",
      `<title>T</title><meta content='D' name=description /><meta content=OT property=og:title><meta content="OD" property='og:description'/>`,
    ],
    [
      "any letter case",
      `<!DOCTYPE HTML><HEAD><TITLE>T</TITLE><META NAME="Description" CONTENT="D"><Meta Property="OG:Title" Content="OT"><meta PROPERTY="og:DESCRIPTION" content="OD"></HEAD>`,
    ],
    [
      "character references in values and names",
      `<title>&amp;</title><meta name="descr&#105;ption" content="&quot;D&quot;"><meta property="og&colon;title" content="&#x1FA90;"><meta property="og&#58;description" content="caf&eacute;">`,
    ],
    ["multibyte text", ALL.replaceAll(/>T<|"D"|"OT"|"OD"/g, (m) => (m === ">T<" ? ">🪐<" : '"é 🪐"'))],
    ["a byte order mark", String.fromCharCode(0xfeff) + PAGE],
    ["CRLF line endings", PAGE.replaceAll("\n", "\r\n")],
    ["markup in the title, which is text there", ALL.replace(">T<", "><b>T</b><")],
    ["a title after an SVG's own", `<svg><title>icon</title></svg><svg/>${ALL}`],
    ["long values", ALL.replace('"D"', `"${"d".repeat(5000)}"`)],
    ...["title", "style", "script"].map((tag): [string, string] => [
      `a self-closing SVG <${tag}/> in a head template`,
      `<!doctype html><html><head><template><svg><${tag}/></svg></template>${ALL}</head><body></body></html>`,
    ]),
  ])("accepts %s", async (_what, html) => {
    await accepted(html);
  });
});

// The runtime's parser gives up on these, with the tags still unread.
describe("a page the parser cannot finish is accepted", () => {
  const inHead = (markup: string, tags = ALL) => `<!doctype html><html><head>${markup}${tags}</head><body></body></html>`;

  it.each<[string, string]>([
    ["a valid select with noscript", inHead("<template><select><noscript></noscript><option>Default</option></select></template>")],
    [
      "a valid customizable select with an SVG title",
      inHead("<template><select><button><selectedcontent></selectedcontent></button><option><svg><title>Icon</title></svg>One</option></select></template>"),
    ],
    ["invalid markup, though it has no tags at all", "<select><xmp></xmp></select><p>x</p>"],
    ["markup it gives up on past the first chunk", `<p>${"x".repeat(3 * SHARE_CHUNK_BYTES)}</p><select><xmp></xmp></select>`],
  ])("with %s", async (_what, html) => {
    await accepted(html);
  });
});

describe("a complete page larger than a chunk", () => {
  const LONG = "x".repeat(3 * SHARE_CHUNK_BYTES);

  it.each<[string, string]>([
    ["much text", `<p>${LONG}</p>`],
    ["a long comment", `<!--${LONG}-->`],
    ["a long attribute", `<img src="data:,${"x".repeat(1_000_000)}">`],
    ["an unclosed script", `<script>${LONG}`],
  ])("is still refused for a missing tag, with %s", async (_what, rest) => {
    await refused(`${ALL.replace(TAGS['<meta property="og:title">'], "")}${rest}`, ['<meta property="og:title">']);
  });

  it("finds tags at its far end", async () => {
    await accepted(`<p>${LONG}</p>${ALL}`);
  });
});

// Every place a chunk can end, inside the tags and their character references.
describe("tags and references split between chunks", () => {
  const SPLIT = [
    '<title>&nbsp;&#32;&#x54;</title>',
    '<meta name="descr&#105;ption" content="&#32;&#x44;">',
    '<meta property="og&colon;title" content="&nbsp;é 🪐">',
    '<meta property="og:description" content="&Tab;OD">',
  ].join("");
  const BLANK = SPLIT.replace("&#x54;", "&#x20;&NewLine;&nbsp;").replace("&Tab;OD", "&Tab;&#160;");

  /** `tags` with the end of a chunk after each of its bytes in turn. */
  function* everyOffset(tags: string) {
    const length = new TextEncoder().encode(tags).byteLength;
    for (let into = 0; into <= length; into++) {
      yield [into, `<!--${"x".repeat(SHARE_CHUNK_BYTES - into - 7)}-->${tags}`] as const;
    }
  }

  it("reads them", async () => {
    for (const [into, html] of everyOffset(SPLIT)) {
      expect(await shareMetadataRefusal(html), `split ${into} bytes in`).toBeNull();
    }
  });

  it("sees that blank ones are blank", async () => {
    for (const [into, html] of everyOffset(BLANK)) {
      expect(await shareMetadataRefusal(html), `split ${into} bytes in`).toContain(
        'Missing or blank: <title>, <meta property="og:description">. ',
      );
    }
  });
});

// The protection is that no JavaScript call is made for every element, and that
// reading stops once the tags are found. A page near the size limit read the slow
// way (a call for every element, to the end) takes about a second where the check
// takes about 10. The bound is a ratio to that slow way on the same page, measured
// in the same test, so it holds on a slow runner and fails if the check turns slow.
describe("the check is quick on a page near the size limit", () => {
  const MANY = "<i>x</i>".repeat(130_000);

  /** Reads the whole page with a JavaScript call for every element: what the check must not do. */
  async function readTheSlowWay(html: string) {
    const bytes = new TextEncoder().encode(html);
    let sent = 0;
    const source = new ReadableStream({
      pull(controller) {
        if (sent >= bytes.length) controller.close();
        else controller.enqueue(bytes.slice(sent, (sent += SHARE_CHUNK_BYTES)));
      },
    });
    const read = new HTMLRewriter().on("*", { element() {} }).transform(new Response(source)).body!.getReader();
    while (!(await read.read()).done);
  }

  /** The fastest of a few runs, in ms. workerd's clock moves only across I/O or a timer, hence the waits. */
  async function fastest(run: () => Promise<unknown>, runs = 3) {
    let best = Infinity;
    for (let i = 0; i < runs; i++) {
      await scheduler.wait(1);
      const from = Date.now();
      await run();
      await scheduler.wait(1);
      best = Math.min(best, Date.now() - from);
    }
    return best;
  }

  it.each<[string, string]>([
    ["many small elements", ALL + MANY],
    ["many small elements before the tags", MANY + ALL],
    ["a huge template", `<head><template>${MANY}</template>${ALL}</head>`],
    // Each label is a call into JavaScript, so this is quick only if reading stops.
    ["the tags first and then a drawing of labelled groups", `${ALL}<svg>${"<g><title>x</title></g>".repeat(45_000)}</svg>`],
  ])("with %s", async (_what, html) => {
    expect(await shareMetadataRefusal(html)).toBeNull();
    // One run is enough: a slower slow way only makes the bound easier to meet.
    const slow = await fastest(() => readTheSlowWay(html), 1);
    const quick = await fastest(() => shareMetadataRefusal(html));
    // Usually 75 to 300 times quicker; the slow way must be at least 4 times the check.
    expect(quick * 4, `the check took ${quick} ms, the slow way ${slow} ms`).toBeLessThan(slow);
    // The slow way alone takes seconds on a slow runner: more than the default 5 s.
  }, 60_000);
});

describe("agents are told first", () => {
  it("accepts a page built from the documented example", async () => {
    await accepted(`<!doctype html><html><head><meta charset="utf-8">\n${SHARE_METADATA_EXAMPLE}\n</head><body></body></html>`);
  });

  it("puts the requirement and the example in the publish_artifact description", async () => {
    const { result } = await rpc("tools/list", {});
    const { description } = result.tools.find((t: any) => t.name === "publish_artifact");
    expect(description).toContain("share metadata");
    expect(description).toContain(SHARE_METADATA_EXAMPLE);
  });
});
