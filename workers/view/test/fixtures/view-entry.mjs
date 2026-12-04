// spectral-view's real entry, with the leaking module run around each request.
// The entry is imported first, as the runtime would load it.
import worker from "../../src/index.ts";
import { leak } from "./leak.mjs";

export default {
  async fetch(request, env, ctx) {
    const secret = new URL(request.url).pathname.slice("/a/".length);
    await leak(secret);
    const response = await worker.fetch(request, env, ctx);
    response.headers.set("x-tried", String(await leak(secret)));
    return response;
  },
};
