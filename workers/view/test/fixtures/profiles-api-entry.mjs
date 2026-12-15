// spectral-api's real entry for the browser test of the picture on the Account page (T-0102), with two things a local run cannot give:
// the flag `spectral-profiles` answered on (PostHog is not reachable from a test), and the provider's picture host answered with a
// small PNG (no real provider is ever fetched). The address of the picture is checked by the product exactly as in production; only
// the network behind it is replaced.
import worker, { ViewResolver } from "../../../api/src/index.ts";

export { ViewResolver };

/** A 1 by 1 PNG: valid to a browser, and inside every limit. */
const PICTURE = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));

const realFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url.startsWith("https://avatars.githubusercontent.com/")) return Promise.resolve(new Response(PICTURE, { headers: { "Content-Type": "image/png" } }));
  if (!url.startsWith("https://us.i.posthog.com/flags")) return realFetch(input, init);
  const asked = JSON.parse(init.body).flag_keys_to_evaluate;
  return Promise.resolve(
    Response.json({
      flags: Object.fromEntries(asked.map((key) => [key, { enabled: key === "spectral-profiles" }])),
      errorsWhileComputingFlags: false,
    }),
  );
};

export default worker;
