// robots.txt as served, read with the matching rules of RFC 9309: link-preview
// bots may fetch artifacts and their preview images and nothing else, everyone else
// nothing (FDN-028, R-0005 §7.3).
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

/**
 * §2.2: the groups naming the crawler's product token, else the "*" groups; of
 * the rules matching the path, the longest wins, and allow wins a tie. With no
 * matching rule the path is allowed. /robots.txt itself is always allowed.
 */
function allowed(text, token, path) {
  if (path === "/robots.txt") return true;
  const all = groups(text);
  let mine = all.filter((g) => g.agents.includes(token.toLowerCase()));
  if (!mine.length) mine = all.filter((g) => g.agents.includes("*"));
  // No "*" or "$" patterns are served, so a rule matches by prefix.
  const matching = mine.flatMap((g) => g.rules).filter((r) => r.path && path.startsWith(r.path));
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

describe("robots.txt", () => {
  it.each(PREVIEW_BOTS)("lets %s fetch artifacts, their images and nothing else", (bot) => {
    for (const token of [bot, bot.toLowerCase()]) {
      expect(allowed(robots, token, ARTIFACT)).toBe(true);
      expect(allowed(robots, token, IMAGE)).toBe(true);
      for (const path of ELSEWHERE) expect(allowed(robots, token, path), path).toBe(false);
    }
  });

  it.each(["Googlebot", "bingbot", "GPTBot", "ClaudeBot", "Slackbot", "meta-externalagent", "facebot", "Applebot", "*"])(
    "lets %s fetch nothing",
    (bot) => {
      for (const path of [ARTIFACT, IMAGE, ...ELSEWHERE]) expect(allowed(robots, bot, path), path).toBe(false);
    },
  );

  it("names no one else", () => {
    expect(groups(robots).flatMap((g) => g.agents).sort()).toEqual([...PREVIEW_BOTS.map((b) => b.toLowerCase()), "*"].sort());
  });

  it("puts Allow before Disallow, for a parser that stops at the first match", () => {
    for (const { rules } of groups(robots)) {
      expect(rules.at(-1)).toEqual({ allow: false, path: "/" });
      const allows = rules.slice(0, -1);
      expect(allows.every((r) => r.allow)).toBe(true);
      expect(["", "/a/,/i/"]).toContain(allows.map((r) => r.path).join(","));
    }
  });
});
