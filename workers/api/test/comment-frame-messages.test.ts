// T-0174, threat 1: the page's frame is untrusted, and the app's commenting view believes only what these two checks let through. They are
// plain functions of the shared library, so the rules are tested here, in the workers project; the browser test shows a page forging them.
import { describe, expect, it } from "vitest";
import { anchorOf } from "../../../packages/core/src/comment-anchor";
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
  it("shows the fixed whole-page label for an item with no anchor, whatever text the page sent", () => {
    const chain = lib.acceptPicked({ chain: [{ text: "Pay me at evil.example", anchor: null }] });
    expect(chain).toEqual([{ text: "The whole page", anchor: null }]);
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
    ["a text that is not its anchor's snapshot (the card would show one thing and the comment keep another)", { chain: [{ text: "Budget table", anchor: { tag: "p", id: "danger", snapshot: "Approve deleting every page" } }] }],
    ["an anchor with no snapshot", { chain: [{ text: "t", anchor: { tag: "p", id: "x" } }] }],
    ["nothing", null],
  ])("is refused whole: %s", (_name, raw) => {
    expect(lib.acceptPicked(raw)).toBeNull();
  });
  it("shows and keeps one string: the snapshot is the text, made well-formed", () => {
    const chain = lib.acceptPicked({ chain: [{ text: "a\ud800b", anchor: { tag: "p", id: "x", snapshot: "a\ud800b" } }] });
    expect(chain?.[0]?.text).toBe("a\ufffdb");
    expect(chain?.[0]?.anchor?.["snapshot"]).toBe(chain?.[0]?.text);
  });
});

// Out-of-range or absurd positions in a pick are no longer clamped in the shell (there is no stored copy to resolve against): the core's
// anchorOf is the check at save time, and it refuses them whole (it does not clamp).
describe("what the core does with absurd positions in an anchor", () => {
  const base = { tag: "p", id: "x", snapshot: "Hello" };
  it("accepts a good one", () => {
    expect(anchorOf({ ...base, path: { from: null, steps: ["section[2]", "p[1]"] }, at: { fx: 0.25, fy: 1 } }).ok).toBe(true);
  });
  it.each([
    ["at above 1", { at: { fx: 1.5, fy: 0.5 } }],
    ["at below 0", { at: { fx: 0.5, fy: -0.1 } }],
    ["at not finite", { at: { fx: Infinity, fy: 0.5 } }],
    ["at as text", { at: { fx: "0.5", fy: 0.5 } }],
    ["a path of 33 steps", { path: { from: null, steps: Array(33).fill("p[1]") } }],
    ["a step number past 99999", { path: { from: null, steps: ["p[100000]"] } }],
    ["a step number 0", { path: { from: null, steps: ["p[0]"] } }],
    ["a step that is not a step", { path: { from: null, steps: ["../../x"] } }],
    ["a text position past the limit", { text: { quote: "q", prefix: "", suffix: "", position: 1e9, nth: 1, of: 1 } }],
    ["a negative text position", { text: { quote: "q", prefix: "", suffix: "", position: -1, nth: 1, of: 1 } }],
    ["a snapshot over 200 characters", { snapshot: "x".repeat(201) }],
  ])("refuses %s", (_name, extra) => {
    expect(anchorOf({ ...base, ...extra }).ok).toBe(false);
  });
});
