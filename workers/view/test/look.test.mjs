// The default look @speck/look@0.1.0 (T-0078, R-0013): frozen files, what /_sdk/ serves of them, and what
// the stylesheet may load. Its page behaviour in Chromium is browser-test/look.test.mjs; what publish
// accepts of it is workers/api/test/look.test.ts.
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LOOK_PATH, LOOK_VERSIONS } from "../../../packages/core/src/look.ts";
import { SDK_FILES } from "../../../packages/core/src/sdk-files.ts";
import { contrast, LOOK_DIR, PAIRS, tokens } from "./look-contrast.mjs";
import { META, startWorkers } from "./workers.mjs";

// FROZEN: a released look serves the same bytes for ever (R-0013 section 5). Never edit a hash here to
// make a change pass: a change is a new version, look@0.2.0, with its own directory and its own list.
const FROZEN = {
  "LICENSE": "d84a106a258251b02226802a43e437f49ec89ce544234a33719b93e91af7bd70",
  "NOTICE": "49e06795426a850b419755ab743bf45bb94c7dd1887679aded95fc9c9184fa29",
  "inter-italic-latin.woff2": "384bc4bf9c616bd9d463bfd3a5bfcdce46e0b8723aefcd8dabfc0931c2790f0e",
  "inter-latin.woff2": "96c7dc0fd3522792f5c4e44c4e93bd18b7d4b2bdc35cd64c3af36db6afa907d5",
  "iosevka-bold-latin.woff2": "7dc5b2a7e45ce56db37156db974de6b5a57ef42fbe4a783031b07d84858fb946",
  "iosevka-regular-latin.woff2": "9a4c64d3996642449edf983319a5d290cd46eff801998c48d2249b6ada96e903",
  "look.css": "9dc41c0af5d5a8718f1ff5798fd72c9377c48568ede8fd3a43c9b3a4a46c1a84",
};
const DIR = "/_sdk/@speck/look@0.1.0/";
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

describe("@speck/look@0.1.0 is frozen", () => {
  it("holds exactly these files, with exactly these bytes", async () => {
    expect((await readdir(LOOK_DIR)).sort()).toEqual(Object.keys(FROZEN).sort());
    for (const [name, hash] of Object.entries(FROZEN)) {
      expect(sha256(await readFile(LOOK_DIR + name)), name).toBe(hash);
    }
  });

  it("is listed, with every file of it", () => {
    expect(SDK_FILES.filter((path) => path.startsWith(DIR)).sort()).toEqual(Object.keys(FROZEN).map((name) => DIR + name).sort());
    // The words name the newest version (look-0.2.0.test.mjs); this one stays listed beside it.
    expect(LOOK_VERSIONS).toContain("0.1.0");
  });
});

describe("what the stylesheet loads", () => {
  it("is the four font files of its own directory and nothing else", async () => {
    const whole = await readFile(`${LOOK_DIR}look.css`, "utf8");
    // The comments name addresses (shadcn's site); nothing outside them may.
    const css = whole.replace(/\/\*[\s\S]*?\*\//g, "");
    const urls = [...css.matchAll(/url\(([^)]*)\)/g)].map((m) => m[1].replace(/^["']|["']$/g, ""));
    expect(urls.sort()).toEqual(["inter-italic-latin.woff2", "inter-latin.woff2", "iosevka-bold-latin.woff2", "iosevka-regular-latin.woff2"]);
    for (const url of urls) expect(Object.keys(FROZEN)).toContain(url);
    expect(css).not.toMatch(/@import|https?:|\/\/[a-z]|expression\(|javascript:|<script/i);
    expect(css.match(/@font-face/g)).toHaveLength(4);
    expect(css.match(/font-display: swap/g)).toHaveLength(4);
    // A page's own rules must win: everything but the font faces is in the layer.
    expect(css).toMatch(/^@layer look \{/m);
  });
});

describe("the tokens' contrast", () => {
  it.each(["light", "dark"])("meet the floors for text and the focus ring in %s", async (mode) => {
    const found = await tokens();
    for (const name of ["background", "foreground", "card", "card-foreground", "primary", "primary-foreground", "secondary", "secondary-foreground", "muted", "muted-foreground", "accent", "accent-foreground", "destructive", "border", "input", "ring"]) {
      expect(found[name], name).toBeDefined();
    }
    for (const [front, back, floor] of PAIRS) {
      const ratio = contrast(found[front][mode], found[back][mode]);
      expect(ratio, `${mode}: ${front} on ${back}`).toBeGreaterThanOrEqual(floor);
    }
  });
});

describe("/_sdk/@speck/look@0.1.0/ serving", () => {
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
    for (const path of [DIR, `${DIR}other.css`, `${DIR}LOOK.css`, `${DIR}look.css/`, "/_sdk/@speck/look@0.9.0/look.css", "/_sdk/@speck/look/look.css", "/_sdk/@speck/look@0.1.0//look.css"]) {
      const response = await fetch(workers.urls.view + path, { redirect: "manual" });
      expect(response.status, path).toBe(404);
      expect(response.headers.get("access-control-allow-origin"), path).toBeNull();
    }
  });

  it("changes nothing for a page: it gets the same headers with and without the link", async () => {
    const plain = await workers.publish(`<!doctype html>${META}<p>x</p>`);
    const linked = await workers.publish(`<!doctype html>${META}<link rel="stylesheet" href="${LOOK_PATH}"><p>x</p>`);
    const [a, b] = await Promise.all([plain, linked].map((id) => fetch(`${workers.urls.view}/a/${id}`)));
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    const own = (response) => Object.fromEntries([...response.headers].filter(([name]) => name !== "content-length"));
    expect(own(b)).toEqual(own(a));
    expect(b.headers.get("content-security-policy")).toContain("style-src 'unsafe-inline' https://speck.page/_sdk/;");
  });
});
