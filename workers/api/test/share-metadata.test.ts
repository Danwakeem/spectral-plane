// Publishing requires share metadata (FDN-028), the same over HTTP and MCP.
import { SHARE_METADATA_EXAMPLE } from "@spectral/core";
import { beforeAll, describe, expect, it } from "vitest";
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

/** A whole document whose head has every tag but `name`, which `where` places. */
function without(name: Name, where: { head?: string; body?: string } = {}) {
  const head = NAMES.filter((n) => n !== name).map((n) => TAGS[n]).join("\n");
  return `<!doctype html><html><head>${head}\n${where.head ?? ""}</head><body><p>x</p>${where.body ?? ""}</body></html>`;
}

const empty = (name: Name, value: string) =>
  name === "<title>" ? `<title>${value}</title>` : TAGS[name].replace(/content="[^"]*"/, `content="${value}"`);

const PLACES: [string, (name: Name) => string][] = [
  ["missing", (n) => without(n)],
  ["empty", (n) => without(n, { head: empty(n, "") })],
  ["only blanks", (n) => without(n, { head: empty(n, " \n\t ") })],
  ["only blank character references", (n) => without(n, { head: empty(n, "&#32;&nbsp;&#xA0;&Tab;&nbsp") })],
  ["only in a comment", (n) => without(n, { head: `<!-- ${TAGS[n]} -->` })],
  ["only in a script", (n) => without(n, { head: `<script>const tag = '${TAGS[n]}';</script>` })],
  ["only in a style", (n) => without(n, { head: `<style>/* ${TAGS[n]} */</style>` })],
  ["only in a template", (n) => without(n, { head: `<template>${TAGS[n]}</template>` })],
  ["only in a noscript", (n) => without(n, { head: `<noscript>${TAGS[n]}</noscript>` })],
  ["only in the body", (n) => without(n, { body: TAGS[n] })],
];

async function both(html: string) {
  const input = { title: "share", html };
  const response = await httpPublish(input);
  const viaHttp = await response.json<any>();
  const viaMcp = await tool("publish_artifact", input);
  return { status: response.status, viaHttp, viaMcp };
}

async function refused(html: string, missing: Name[]) {
  const before = await count("artifacts");
  const { status, viaHttp, viaMcp } = await both(html);
  expect(status, html).toBe(400);
  expect(viaHttp.error.code).toBe("invalid_request");
  expect(viaMcp.isError).toBe(true);
  expect(viaMcp.structuredContent).toEqual(viaHttp);
  // Exactly the missing ones are listed, and each is shown as a tag to add.
  const [listed, shown] = viaHttp.error.message.split("Add inside <head>, with your own text:\n");
  expect(listed).toContain(`Missing or empty in <head>: ${missing.join(", ")}. `);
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
  it.each(PLACES)("is refused when %s", async (_where, page) => {
    await refused(page(name), [name]);
  });
});

describe("refusals", () => {
  it("lists everything missing in one error", async () => {
    await refused("<!doctype html><p>x</p>", NAMES);
    await refused(`<head><title>T</title></head>`, NAMES.slice(1));
  });

  it.each<[string, string, Name[]]>([
    ["tags after text has started the body", `Hello ${ALL}`, NAMES],
    ["tags after an element that cannot be in a head", `<head><div></div>${ALL}</head>`, NAMES],
    ["tags after a non-breaking space, which is text", `<head>&nbsp;${ALL}`, NAMES],
    ["an SVG title in the body", `${ALL.replace(TAGS["<title>"], "")}<body><svg><title>icon</title></svg>`, ["<title>"]],
    ["an empty first title before a full one", `<title></title>${ALL}`, ["<title>"]],
    ["og: tags written with name=", ALL.replaceAll("property=", "name="), ['<meta property="og:title">', '<meta property="og:description">']],
    ["content in another attribute", `${ALL.replaceAll("content=", "value=")}`, NAMES.slice(1)],
    ["an unclosed comment before the tags", `<!-- ${ALL}`, NAMES],
    ["an unclosed title, which swallows the rest", `<title>T ${ALL.replace(TAGS["<title>"], "")}`, NAMES.slice(1)],
  ])("refuses %s", async (_what, html, missing) => {
    await refused(html, missing);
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
    ["only the tags", ALL],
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
    ["a byte order mark", `\uFEFF${PAGE}`],
    ["CRLF line endings", PAGE.replaceAll("\n", "\r\n")],
    ["a comment before the doctype", `<!-- made by a tool -->\n${PAGE}`],
    [
      "other head elements around the tags",
      `<head><meta charset=utf-8><base target=_blank><link rel=icon href="data:,"><style>p > a { color: red }</style><script>if (1 < 2) document.title = "</p>";</script><noscript><link rel=stylesheet href="data:,"></noscript><template><div>x</div></template>${ALL}</head>`,
    ],
    ["tags between </head> and <body>, where a browser moves them into the head", `<html><head></head>${ALL}<body></body></html>`],
    ["markup in the title, which is text there", ALL.replace(">T<", "><b>T</b><")],
    ["long values", ALL.replace('"D"', `"${"d".repeat(5000)}"`)],
    ["duplicates after the first", `${ALL}<meta name="description" content="">`],
    ["markup a streaming parser finds ambiguous", `${ALL}<body><select><xmp></xmp></select><table><svg><style></style></svg></table>`],
    ["a large page", `${ALL}${"<i>x</i>".repeat(100_000)}`],
  ])("accepts %s", async (_what, html) => {
    await accepted(html);
  });
});

// The head is fed to the parser in 4096-byte pieces.
describe("a head longer than one piece", () => {
  it("accepts metadata after a large inline style", async () => {
    await accepted(`<head><style>${"a{}".repeat(100_000)}</style>${ALL}</head>`);
  });

  it("accepts metadata split at every point between two pieces", async () => {
    const tags = `<title>é &amp; 🪐</title>${ALL.replace(TAGS["<title>"], "").replace('"D"', '"&#x1FA90;"')}`;
    const length = new TextEncoder().encode(tags).byteLength;
    for (let before = 4096 - length; before <= 4096; before++) {
      const html = `<!--${"x".repeat(before - 7)}-->${tags}`;
      const response = await httpPublish({ title: "split", html });
      expect(response.status, `${before} bytes before`).toBe(201);
    }
  }, 30_000);

  it("still refuses what is only in the body, far past the first piece", async () => {
    await refused(`<head>${TAGS["<title>"]}</head><body>${"<p>x</p>".repeat(2000)}${ALL}`, NAMES.slice(1));
  });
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
