// First, before anything else loads: see packages/core/src/log-guard.ts.
import "@spectral/core/log-guard";
import { logEvent } from "@spectral/core/log";
import { deleteExpiredE2e } from "./cleanup";
import type { Env } from "./env";
import { handleHttp, json } from "./http";
import { handleMcp } from "./mcp";

export { ViewResolver } from "./view";

export default {
  async fetch(request, env) {
    try {
      return new URL(request.url).pathname === "/mcp"
        ? await handleMcp(request, env)
        : await handleHttp(request, env);
    } catch {
      // Nothing from the error or the request (which may carry a key) is logged.
      logEvent("error", 500, "api_request");
      return json({ error: { code: "internal", message: "internal error" } }, 500);
    }
  },

  async scheduled(controller, env) {
    await deleteExpiredE2e(env, new Date(controller.scheduledTime));
  },
} satisfies ExportedHandler<Env>;
