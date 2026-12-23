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

/**
 * Whether the Worker answers this request at all (T-0235): only on the app's host, on its own workers.dev host
 * (`API_ORIGIN`), and, in a local run or a test, on the hosts `DEV_HOSTS` names. Judged from `request.url` alone,
 * whose host the parser has already lower-cased; one trailing dot is the same name, and a port must be the
 * configured one. With nothing configured, nothing is answered.
 */
export function isOwnHost(request: Request, env: Env): boolean {
  const { hostname, port } = new URL(request.url);
  const name = hostname.replace(/\.$/, "");
  if (!name) return false;
  // A local server's port changes from run to run, so none is compared. No deploy sets DEV_HOSTS.
  if (env.DEV_HOSTS?.split(",").includes(name)) return true;
  return [env.APP_ORIGIN, env.API_ORIGIN].some((origin) => {
    if (!origin || !URL.canParse(origin)) return false;
    const own = new URL(origin);
    return own.hostname === name && own.port === port;
  });
}
