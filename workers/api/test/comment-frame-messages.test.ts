// T-0174, threat 1: the page's frame is untrusted, and the app's commenting view believes only what these two checks let through. They are
// plain functions of the shared library, so the rules are tested here, in the workers project; the browser test shows a page forging them.
import { describe, expect, it } from "vitest";
import { pageCommentsLib } from "../src/page-comments-lib.js";

const lib = pageCommentsLib();

describe("an answer to a placing", () => {
  const asked = new Set([1, 2, 3]);
  it("is believed for the request just made and the threads it named", () => {
    const answer = lib.acceptPlaced({ seq: 4, placed: [1, 3], changed: [3], drawn: [1] }, 4, asked);
    expect(answer && [[...answer.placed], [...answer.changed], [...answer.drawn]]).toEqual([[1, 3], [3], [1]]);
  });
  it.each([
    ["another request", { seq: 3, placed: [1], changed: [], drawn: [] }],
    ["a thread nobody named", { seq: 4, placed: [1, 9], changed: [], drawn: [] }],
    ["a changed thread that was not placed", { seq: 4, placed: [1], changed: [2], drawn: [] }],
    ["a bubble drawn for a thread that was not placed", { seq: 4, placed: [1], changed: [], drawn: [2] }],
    ["a number that is not a whole number", { seq: 4, placed: [1.5], changed: [], drawn: [] }],
    ["a number as text", { seq: 4, placed: ["1"], changed: [], drawn: [] }],
    ["a list that is not a list", { seq: 4, placed: 1, changed: [], drawn: [] }],
    ["too many numbers", { seq: 4, placed: Array(501).fill(1), changed: [], drawn: [] }],
    ["nothing", null],
    ["text", "placed"],
  ])("is refused whole: %s", (_name, raw) => {
    expect(lib.acceptPlaced(raw, 4, asked)).toBeNull();
  });
});

describe("a described pick", () => {
  it("is the part and the parts above it, as plain data, the anchor cut off from the sender's objects", () => {
    const sent = { chain: [{ text: "One person runs it.", anchor: { tag: "p", snapshot: "One person runs it.", id: "one" } }, { text: "The whole page", anchor: null }] };
    const chain = lib.acceptPicked(sent);
    expect(chain).toEqual(sent.chain);
    expect(chain?.[0]?.anchor).not.toBe(sent.chain[0]?.anchor);
    expect(lib.acceptPicked({ chain: [] })).toEqual([]);
  });
  it.each([
    ["no chain", {}],
    ["a chain that is text", { chain: "p" }],
    ["a chain of 17 parts", { chain: Array(17).fill({ text: "t", anchor: null }) }],
    ["a text that is a number", { chain: [{ text: 5, anchor: null }] }],
    ["a text of 301 characters", { chain: [{ text: "x".repeat(301), anchor: null }] }],
    ["an anchor that is a list", { chain: [{ text: "t", anchor: [1] }] }],
    ["an anchor that is text", { chain: [{ text: "t", anchor: "p" }] }],
    ["an anchor with no value", { chain: [{ text: "t" }] }],
    ["an anchor over what an anchor may be", { chain: [{ text: "t", anchor: { tag: "p", pad: "y".repeat(2000) } }] }],
    ["one bad part among good ones", { chain: [{ text: "ok", anchor: null }, { text: "bad", anchor: "p" }] }],
    ["nothing", null],
  ])("is refused whole: %s", (_name, raw) => {
    expect(lib.acceptPicked(raw)).toBeNull();
  });
});
