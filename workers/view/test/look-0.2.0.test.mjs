// The default look @speck/look@0.2.0 (T-0083, R-0014 section 7): the chart blocks. Frozen files like 0.1.0's,
// what the stylesheet may load, that it contains 0.1.0's rules unchanged, and what /_sdk/ serves of it. Its
// behaviour in Chromium is browser-test/charts.test.mjs; what publish accepts is workers/api/test/look.test.ts.
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LOOK_PATH, LOOK_VERSIONS } from "../../../packages/core/src/look.ts";
import { SDK_FILES } from "../../../packages/core/src/sdk-files.ts";
import { META, startWorkers } from "./workers.mjs";

// FROZEN: a released look serves the same bytes for ever. Never edit a hash here to make a change pass: a
// change is a new version, look@0.3.0, with its own directory, its own list and its own test like this one.
const FROZEN = {
  "LICENSE": "d84a106a258251b02226802a43e437f49ec89ce544234a33719b93e91af7bd70",
  "NOTICE": "cb778ccf4b7ff63f25f7292a06600d5d0ef060ebefa74ce6281b4cdc021360a3",
  "inter-italic-latin.woff2": "384bc4bf9c616bd9d463bfd3a5bfcdce46e0b8723aefcd8dabfc0931c2790f0e",
  "inter-latin.woff2": "96c7dc0fd3522792f5c4e44c4e93bd18b7d4b2bdc35cd64c3af36db6afa907d5",
  "iosevka-bold-latin.woff2": "7dc5b2a7e45ce56db37156db974de6b5a57ef42fbe4a783031b07d84858fb946",
  "iosevka-regular-latin.woff2": "9a4c64d3996642449edf983319a5d290cd46eff801998c48d2249b6ada96e903",
  "look.css": "8e5439a3a4dd1dd337bbadecbee908e79f3ad5aec04bc5558faf2208973ccae8",
};
const DIR = "/_sdk/@speck/look@0.2.0/";
const ASSETS = fileURLToPath(new URL("../assets/_sdk/@speck/", import.meta.url));
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

describe("@speck/look@0.2.0 is frozen", () => {
  it("holds exactly these files, with exactly these bytes", async () => {
    expect((await readdir(`${ASSETS}look@0.2.0/`)).sort()).toEqual(Object.keys(FROZEN).sort());
    for (const [name, hash] of Object.entries(FROZEN)) {
      expect(sha256(await readFile(`${ASSETS}look@0.2.0/${name}`)), name).toBe(hash);
    }
  });

  it("is listed with every file of it, and is the version the words name", () => {
    expect(SDK_FILES.filter((path) => path.startsWith(DIR)).sort()).toEqual(Object.keys(FROZEN).map((name) => DIR + name).sort());
    expect(LOOK_VERSIONS).toEqual(["0.1.0", "0.2.0"]);
    expect(LOOK_PATH).toBe(`${DIR}look.css`);
  });

  it("has the fonts and licence of 0.1.0, byte for byte", async () => {
    for (const name of Object.keys(FROZEN).filter((n) => n !== "look.css" && n !== "NOTICE")) {
      expect(sha256(await readFile(`${ASSETS}look@0.2.0/${name}`)), name).toBe(sha256(await readFile(`${ASSETS}look@0.1.0/${name}`)));
    }
  });
});

describe("what the stylesheet is and loads", () => {
  const strip = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");

  it("holds every rule of 0.1.0 unchanged, so every 0.1.0 hook keeps working", async () => {
    const [old, now] = await Promise.all([readFile(`${ASSETS}look@0.1.0/look.css`, "utf8"), readFile(`${ASSETS}look@0.2.0/look.css`, "utf8")]);
    // After the header comment, 0.2.0's file is 0.1.0's, then the chart blocks.
    expect(strip(now).startsWith(strip(old))).toBe(true);
    for (const hook of ['"grid"', '"card"', '"wide"', '"quiet"', '"secondary"', '"destructive"']) expect(now).toContain(`data-look~=${hook}`);
  });

  it("styles each block and loads only the four font files of its own directory", async () => {
    const whole = await readFile(`${ASSETS}look@0.2.0/look.css`, "utf8");
    const css = strip(whole);
    const urls = [...css.matchAll(/url\(([^)]*)\)/g)].map((m) => m[1].replace(/^["']|["']$/g, ""));
    expect(urls.sort()).toEqual(["inter-italic-latin.woff2", "inter-latin.woff2", "iosevka-bold-latin.woff2", "iosevka-regular-latin.woff2"]);
    expect(css).not.toMatch(/@import|https?:|\/\/[a-z]|expression\(|javascript:|<script/i);
    expect(css.match(/@font-face/g)).toHaveLength(4);
    for (const block of ["stats", "bars", "share", "columns", "timeline", "line"]) expect(css, block).toContain(`[data-look~="${block}"]`);
    for (const token of ["--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5"]) expect(css, token).toContain(`${token}:`);
    expect(css).toContain("::-webkit-progress-value");
    expect(css).toContain("::-moz-progress-bar");
    // Everything but the font faces stays in the layer, so a page's own rules win.
    expect(css.replace(/@font-face \{[^}]*\}/g, "").replace(/\s+/g, " ").trim().startsWith("@layer look {")).toBe(true);
  });
});

describe("/_sdk/@speck/look@0.2.0/ serving", () => {
  let workers;
  beforeAll(async () => {
    workers = await startWorkers({ production: true });
  });
  afterAll(() => workers?.dispose());

  const TYPES = { css: "text/css; charset=utf-8", woff2: "font/woff2" };
  const SDK_HEADERS = {
    "access-control-allow-origin": "*",
    "cross-origin-resource-policy": "cross-origin",
    "content-security-policy": "sandbox; default-src 'none'",
    "cache-control": "public, max-age=31536000, immutable",
    "x-content-type-options": "nosniff",
  };

  it("serves each file as its bytes, with its media type and the /_sdk/ header set", async () => {
    for (const name of Object.keys(FROZEN)) {
      const response = await fetch(workers.urls.view + DIR + name, { redirect: "manual" });
      expect(response.status, name).toBe(200);
      expect(sha256(Buffer.from(await response.arrayBuffer())), name).toBe(FROZEN[name]);
      expect(Object.fromEntries(response.headers), name).toMatchObject(SDK_HEADERS);
      const ext = name.split(".").pop();
      if (TYPES[ext]) expect(response.headers.get("content-type"), name).toBe(TYPES[ext]);
    }
  });

  it("does not serve anything else under it, nor another version", async () => {
    for (const path of [DIR, `${DIR}other.css`, `${DIR}LOOK.css`, `${DIR}look.css/`, "/_sdk/@speck/look@0.3.0/look.css", "/_sdk/@speck/look@0.2.0//look.css", "/_sdk/@speck/look@0.2.0/../look@0.1.0/NOTICE.txt"]) {
      const response = await fetch(workers.urls.view + path, { redirect: "manual" });
      expect(response.status, path).toBe(404);
      expect(response.headers.get("access-control-allow-origin"), path).toBeNull();
    }
  });

  it("changes no header of any other route: a page gets the same headers with either look, and without one", async () => {
    const pages = await Promise.all(
      ["", `<link rel="stylesheet" href="${DIR}look.css">`, `<link rel="stylesheet" href="/_sdk/@speck/look@0.1.0/look.css">`].map((link) => workers.publish(`<!doctype html>${META}${link}<p>x</p>`)),
    );
    const answers = await Promise.all(pages.map((id) => fetch(`${workers.urls.view}/a/${id}`)));
    const own = (response) => Object.fromEntries([...response.headers].filter(([name]) => name !== "content-length"));
    for (const response of answers) expect(response.status).toBe(200);
    expect(own(answers[1])).toEqual(own(answers[0]));
    expect(own(answers[2])).toEqual(own(answers[0]));
    expect(answers[1].headers.get("content-security-policy")).toContain("style-src 'unsafe-inline' https://speck.page/_sdk/;");
    for (const path of ["/robots.txt", "/i/0000000000000000000000000", "/a/unknown"]) {
      const response = await fetch(workers.urls.view + path, { redirect: "manual" });
      expect(response.headers.get("content-security-policy") ?? "", path).not.toContain("look@");
    }
  });
});
