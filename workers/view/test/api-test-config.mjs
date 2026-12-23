// The API's wrangler config without its `browser` binding, for every test and local run that is not about Browser Run
// (T-0110). With the binding, Miniflare downloads and starts a local Chrome the first time a page is published (a screenshot is
// asked for after every publish), and no test may do that or call Browser Run. A test that takes a screenshot sets `env.BROWSER`
// to the stand-in of workers/api/test/browser-standin.ts. Everything else is the real config, so a changed setting still changes
// the tests. It is also without the rate limits (T-0238): a suite sends far more than one caller may in a minute, and a test that is about
// them sets the stand-ins of workers/api/test/limiter-standin.ts. The copy sits beside the real one, so that its relative paths hold, and is git-ignored.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

export function writeApiTestConfig(root) {
  const real = `${root}workers/api/wrangler.jsonc`;
  const { browser: _browser, ratelimits: _ratelimits, ...rest } = JSON.parse(readFileSync(real, "utf8"));
  const copy = `${root}workers/api/wrangler.test.jsonc`;
  const text = `${JSON.stringify(rest, null, 2)}\n`;
  if (!existsSync(copy) || readFileSync(copy, "utf8") !== text) writeFileSync(copy, text);
  return copy;
}
