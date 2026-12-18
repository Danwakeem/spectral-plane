// T-0174, round 2 (B1): the React app's bundle is minified, and minifying renames the library's inner constants. The library's
// frame script (built only on the first frame request, in the Worker) checks for such renames; the app's shell must never trigger it.
// This test minifies the library source with esbuild, identifiers renamed (a stand-in for the app's real minifier, Vite/Rolldown, not the same tool) and loads it the way the shell does.
// It catches: the shell's call `pageCommentsLib()` (and the checks it uses) throwing under a minifier, which is what made every screen
// show "Loading". It does not catch: a rename by another bundler setting, the Worker's bundle (the browser tests run that), or the
// shell starting to use the frame script. Without a minifier the frame script is built and must work.
import { readFileSync } from "node:fs";
import { transformSync } from "esbuild";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("../../api/src/page-comments-lib.js", import.meta.url), "utf8");
const load = async (code) => (await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"))).pageCommentsLib();

describe("the comment library as the app's minified bundle loads it", () => {
  it("loads, and the shell's checks work, with every inner name renamed", async () => {
    const minified = transformSync(source, { minify: true, format: "esm" }).code;
    const lib = await load(minified);
    // The renaming really happened: the guard's condition would fail here, so loading must not run it.
    expect(/\bSKIPPED\b/.test(lib.textOf.toString())).toBe(false);
    expect(() => lib.frameScriptText()).toThrow(/renamed/);
    expect(lib.acceptPlaced({ seq: 1, placed: [1], changed: [], drawn: [] }, 1, new Set([1]))?.placed.has(1)).toBe(true);
    expect(lib.acceptPicked({ chain: [{ text: "x", anchor: null }] })).toEqual([{ text: "The whole page", anchor: null }]);
  });
  it("builds the frame script, unminified, on first use", async () => {
    const lib = await load(source);
    expect(lib.frameScriptText()).toContain("speckPlaced");
    expect(lib.frameScriptText()).toBe(lib.frameScriptText());
  });
});
