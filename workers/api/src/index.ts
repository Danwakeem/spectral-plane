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
    } catch (error) {
      // Only the error's type and message: never the request, which may carry a key.
      console.error(JSON.stringify({ event: "error", message: String(error) }));
      return json({ error: { code: "internal", message: "internal error" } }, 500);
    }
  },

  async scheduled(controller, env) {
    await deleteExpiredE2e(env, new Date(controller.scheduledTime));
  },
} satisfies ExportedHandler<Env>;
