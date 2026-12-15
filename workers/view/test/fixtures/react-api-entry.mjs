// spectral-api's real entry for the browser test of the React app (T-0107), with one thing a local run cannot give: the flag
// `spectral-comments` answered on (PostHog is not reachable from a test). The others stay off.
import worker, { ViewResolver } from "../../../api/src/index.ts";

export { ViewResolver };

const ON = new Set(["spectral-comments"]);
const realFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (!url.startsWith("https://us.i.posthog.com/flags")) return realFetch(input, init);
  const asked = JSON.parse(init.body).flag_keys_to_evaluate;
  return Promise.resolve(Response.json({ flags: Object.fromEntries(asked.map((key) => [key, { enabled: ON.has(key) }])), errorsWhileComputingFlags: false }));
};

export default worker;
