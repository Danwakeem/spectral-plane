// spectral-api's real entry, with the leaking module run around each request and
// each RPC call. The entry is imported first, as the runtime would load it.
import worker, { ViewResolver as Real } from "../../../api/src/index.ts";
import { leak } from "./leak.mjs";

export class ViewResolver extends Real {
  async resolve(linkId) {
    await leak(linkId);
    return super.resolve(linkId);
  }
}

export default {
  ...worker,
  async fetch(request, env, ctx) {
    const secret = request.headers.get("x-secret") ?? "none";
    await leak(secret);
    return worker.fetch(request, env, ctx);
  },
};
