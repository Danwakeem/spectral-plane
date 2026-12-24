// First, before anything else loads: see packages/core/src/log-guard.ts.
import "@spectral/core/log-guard";
import { logEvent } from "@spectral/core/log";
import { checkAbuse } from "@spectral/core";
import { handleApp, isApiPath } from "./app";
import { principalOf } from "./context";
import { isAppHost, isOwnHost } from "./host";
import { challengeIfNeeded, handleOAuth, isOauthPath } from "./oauth";
import { deleteExpiredE2e } from "./cleanup";
import { tendDomainsJob } from "./domains";
import type { Env } from "./env";
import { handleHttp, json } from "./http";
import { handleMcp } from "./mcp";
import { rateLimit } from "./rate-limit";
import { artifactStore } from "./store";
import { FREQUENT_CRON, screenshotCatchUp, screenshotCatchUpOne } from "./screenshot";

export { AgentChat } from "./agent-chat";
export { ViewResolver } from "./view";

export default {
  async fetch(request, env, ctx?: ExecutionContext) {
    try {
      // T-0235: before any routing, storage read or authentication. Someone else's name that reaches this Worker gets nothing.
      if (!isOwnHost(request, env)) return new Response(null, { status: 404 });
      const { pathname } = new URL(request.url);
      // T-0238: before anything a route does. A limited request goes no further.
      const limited = await rateLimit(request, env, ctx);
      if (limited) return limited;
      if (isAppHost(request, env)) {
        // R-0011: the authorization server's endpoints, and the 401 that tells a connector where to start.
        if (isOauthPath(pathname)) return await handleOAuth(request, env, ctx);
        if (pathname === "/mcp") {
          const refused = await challengeIfNeeded(env, (await principalOf(request, env)) !== null);
          if (refused) return refused;
        }
      }
      // On the app's host everything but the API's own paths is a page of the app, even an unknown one. On any
      // other host the app's paths are unknown routes, answered by the API as before.
      if (isAppHost(request, env) && !isApiPath(pathname)) return await handleApp(request, env, ctx);
      return pathname === "/mcp"
        ? await handleMcp(request, env, ctx)
        : await handleHttp(request, env, ctx);
    } catch {
      // Nothing from the error or the request (which may carry a key) is logged.
      logEvent("error", 500, "api_request");
      return json({ error: { code: "internal", message: "internal error" } }, 500);
    }
  },

  async scheduled(controller, env) {
    const now = new Date(controller.scheduledTime);
    // Two cron times (wrangler.jsonc): the frequent one takes one missing screenshot and finishes what a domain waits for; the nightly one does the rest.
    if (controller.cron === FREQUENT_CRON) {
      // T-0260: before the screenshot, so that a slow browser never holds up a removal. It swallows its own failures.
      await tendDomainsJob(env, now, "frequent");
      await screenshotCatchUpOne(env, now);
      return;
    }
    await deleteExpiredE2e(env, now);
    // T-0239: yesterday's signs of abuse against the thresholds. Its own failure holds nothing back.
    try {
      await checkAbuse({ store: artifactStore(env), now });
    } catch {
      logEvent("error", 500, "api_request");
    }
    // T-0260: Cloudflare's count of custom hostnames, and the live domains looked at again.
    await tendDomainsJob(env, now, "nightly");
    // After the clean-up, which it never holds back (T-0110): the pages that still lack a picture, within the day's cap.
    await screenshotCatchUp(env, now);
  },
} satisfies ExportedHandler<Env>;
