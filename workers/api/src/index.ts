// First, before anything else loads: see packages/core/src/log-guard.ts.
import "@spectral/core/log-guard";
import { logEvent } from "@spectral/core/log";
import { handleApp, isApiPath, isAppHost } from "./app";
import { deleteExpiredE2e } from "./cleanup";
import type { Env } from "./env";
import { handleHttp, json } from "./http";
import { handleMcp } from "./mcp";

export { ViewResolver } from "./view";

export default {
  async fetch(request, env) {
    try {
      const { pathname } = new URL(request.url);
      // On the app's host everything but the API's own paths is a page of the app, even an unknown one. On any
      // other host the app's paths are unknown routes, answered by the API as before.
      if (isAppHost(request, env) && !isApiPath(pathname)) return await handleApp(request, env);
      return pathname === "/mcp"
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
