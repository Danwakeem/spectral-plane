// robots.txt as served, read with Google's matching rules (RFC 9309 with "*" and "$"):
// link-preview bots may fetch artifacts and their preview images and nothing else
// (FDN-028, R-0005 §7.3), Google's crawlers the home address and the two icon files
// (FDN-127), everyone else nothing.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startWorkers } from "./workers.mjs";

let workers;
let robots;
beforeAll(async () => {
  workers = await startWorkers();
  const response = await fetch(`${workers.urls.view}/robots.txt`);
  expect(response.status).toBe(200);
  expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  robots = await response.text();
});
afterAll(() => workers?.dispose());

/** The groups: consecutive user-agent lines share the rules that follow them. */
function groups(text) {
  const all = [];
  let group = null;
  for (const line of text.split(/\r\n|\r|\n/)) {
    const [, key, value] = /^\s*([A-Za-z-]+)\s*:\s*([^#]*?)\s*(?:#.*)?$/.exec(line) ?? [];
    if (key?.toLowerCase() === "user-agent") {
      if (!group || group.rules.length) all.push((group = { agents: [], rules: [] }));
      group.agents.push(value.toLowerCase());
    } else if (group && /^(?:allow|disallow)$/i.test(key ?? "")) {
      group.rules.push({ allow: key.toLowerCase() === "allow", path: value });
    }
  }
  return all;
}

/** Whether a rule's path matches: a prefix, where "*" is any run of characters and a final "$" is the end. */
function matches(rule, path) {
  const anchored = rule.endsWith("$");
  const parts = (anchored ? rule.slice(0, -1) : rule).split("*").map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`^${parts.join(".*")}${anchored ? "$" : ""}`).test(path);
}

/**
 * The most specific group naming the crawler (Googlebot-News takes Googlebot's when none names it), else the "*"
 * groups; of the rules matching the path (query included), the longest wins, and allow wins a tie. With no
 * matching rule the path is allowed. /robots.txt itself is always allowed.
 */
function allowed(text, token, path) {
  if (path === "/robots.txt") return true;
  const all = groups(text);
  const name = token.toLowerCase();
  const [best] = all
    .flatMap((g) => g.agents)
    .filter((agent) => name === agent || name.startsWith(`${agent}-`))
    .sort((a, b) => b.length - a.length);
  const mine = all.filter((g) => g.agents.includes(best ?? "*"));
  const matching = mine.flatMap((g) => g.rules).filter((r) => r.path && matches(r.path, path));
  matching.sort((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow));
  return matching[0]?.allow ?? true;
}

// Written out here, so that a bot dropped from the Worker's list fails.
const PREVIEW_BOTS = [
  "Slackbot-LinkExpanding",
  "Twitterbot",
  "facebookexternalhit",
  "WhatsApp",
  "LinkedInBot",
  "Discordbot",
  "TelegramBot",
];
const ARTIFACT = "/a/0123456789abcdefghjkmnpqrs";
const IMAGE = "/i/0123456789abcdefghjkmnpqrs";
const ELSEWHERE = ["/", "/a", "/i", "/ab", "/A/x", "/I/x", "/b/a/x", "/b/i/x", "/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web.js", "/favicon.ico"];

const GOOGLE = ["Googlebot", "Googlebot-Image", "Google-Favicon"];
const ICON_PATHS = ["/", "/favicon.ico", "/favicon.svg"];
// Every path family the viewer serves, and near misses of the three allowed ones.
const NOT_FOR_GOOGLE = [
  ARTIFACT, IMAGE, `${ARTIFACT}/preview.jpg`, `${IMAGE}/preview.jpg`, "/a/x", "/i/x", "/a/x/preview.jpg",
  "/s/x", "/_sdk/x", "/anything", "/a", "/i", "//", "//a/x", "/?x=1", "/?", "/index.html",
  "/favicon.ico/", "/favicon.icon", "/favicon.ico?x=1", "/favicon.svg/a/x", "/favicon.svgz", "/favicon.svg?x=1",
  "/favicon", "/favicon.png", "/faviconXico", "/Favicon.ico", "/a/x/favicon.ico", "/a/favicon.svg",
];

// What Google's crawlers are to be told, and the other two groups as they were before it (T-0285).
const EXPECTED = `${PREVIEW_BOTS.map((bot) => `User-agent: ${bot}\n`).join("")}Allow: /a/
Allow: /i/
Disallow: /

User-agent: Googlebot
User-agent: Googlebot-Image
User-agent: Google-Favicon
Allow: /$
Allow: /favicon.ico$
Allow: /favicon.svg$
Disallow: /

User-agent: *
Disallow: /
`;

describe("robots.txt", () => {
  it("is exactly this text", () => {
    expect(robots).toBe(EXPECTED);
  });

  it.each(GOOGLE)("lets %s fetch the home address and the two icon files and nothing else", (bot) => {
    for (const token of [bot, bot.toLowerCase()]) {
      for (const path of ICON_PATHS) expect(allowed(robots, token, path), path).toBe(true);
      for (const path of NOT_FOR_GOOGLE) expect(allowed(robots, token, path), path).toBe(false);
    }
  });

  it.each(PREVIEW_BOTS)("lets %s fetch artifacts, their images and nothing else", (bot) => {
    for (const token of [bot, bot.toLowerCase()]) {
      expect(allowed(robots, token, ARTIFACT)).toBe(true);
      expect(allowed(robots, token, IMAGE)).toBe(true);
      for (const path of ELSEWHERE) expect(allowed(robots, token, path), path).toBe(false);
    }
  });

  it.each(["bingbot", "GPTBot", "ClaudeBot", "Slackbot", "meta-externalagent", "facebot", "Applebot", "*"])(
    "lets %s fetch nothing",
    (bot) => {
      for (const path of [ARTIFACT, IMAGE, ...ELSEWHERE]) expect(allowed(robots, bot, path), path).toBe(false);
    },
  );

  it("names no one else", () => {
    expect(groups(robots).flatMap((g) => g.agents).sort()).toEqual([...[...PREVIEW_BOTS, ...GOOGLE].map((b) => b.toLowerCase()), "*"].sort());
  });

  it("puts Allow before Disallow, for a parser that stops at the first match", () => {
    for (const { rules } of groups(robots)) {
      expect(rules.at(-1)).toEqual({ allow: false, path: "/" });
      const allows = rules.slice(0, -1);
      expect(allows.every((r) => r.allow)).toBe(true);
      expect(["", "/a/,/i/", "/$,/favicon.ico$,/favicon.svg$"]).toContain(allows.map((r) => r.path).join(","));
    }
  });
});
