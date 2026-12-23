// spectral-api's real entry, with the leaking module run around each request and
// each RPC call. The entry is imported first, as the runtime would load it.
import worker, { ViewResolver as Real } from "../../../api/src/index.ts";
import { leak } from "./leak.mjs";

// The config binds this class (T-0251), so wrangler dev wants it from the entry.
export { AgentChat } from "../../../api/src/agent-chat.ts";

export class ViewResolver extends Real {
  async resolve(linkId) {
    await leak(linkId);
    return super.resolve(linkId);
  }

  // What the viewer calls now for a page and for its screenshot (T-0112).
  async resolvePage(linkId) {
    await leak(linkId);
    return super.resolvePage(linkId);
  }

  async resolvePreview(linkId) {
    await leak(linkId);
    return super.resolvePreview(linkId);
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
