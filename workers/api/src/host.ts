import type { Env } from "./env";

/** Whether this request is for the app's own host. With no APP_ORIGIN there is no app. */
export function isAppHost(request: Request, env: Env): boolean {
  if (!env.APP_ORIGIN) return false;
  try {
    return new URL(request.url).host === new URL(env.APP_ORIGIN).host;
  } catch {
    return false;
  }
}
