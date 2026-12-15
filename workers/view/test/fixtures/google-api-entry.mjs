// spectral-api's real entry for the browser test of signing in with Google (T-0089), with one thing a local run cannot
// give: the flags `sign-in-google` and `sign-in-email-join` answered on (PostHog is not reachable from a test).
import worker, { ViewResolver } from "../../../api/src/index.ts";

export { ViewResolver };

const realFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (!url.startsWith("https://us.i.posthog.com/flags")) return realFetch(input, init);
  const asked = JSON.parse(init.body).flag_keys_to_evaluate;
  return Promise.resolve(
    Response.json({
      flags: Object.fromEntries(asked.map((key) => [key, { enabled: key === "sign-in-google" || key === "sign-in-email-join" }])),
      errorsWhileComputingFlags: false,
    }),
  );
};

export default worker;
