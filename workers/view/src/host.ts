/**
 * Whether this request is for one of the viewer's own hosts (T-0236): the artifact origin's, its own workers.dev host
 * (`VIEW_ORIGIN`), and, in a local run or a test, the hosts `DEV_HOSTS` names. Judged from `request.url` alone, as the
 * API judges its own (T-0235): the parser has lower-cased the host, one trailing dot is the same name, and a port must
 * be the configured one. Every other host is a connected domain or nothing.
 */
export function isOwnHost(url: URL, env: { ARTIFACT_ORIGIN: string; VIEW_ORIGIN?: string; DEV_HOSTS?: string }): boolean {
  const name = url.hostname.replace(/\.$/, "");
  if (!name) return false;
  // A local server's port changes from run to run, so none is compared. No deploy sets DEV_HOSTS.
  if (env.DEV_HOSTS?.split(",").includes(name)) return true;
  return [env.ARTIFACT_ORIGIN, env.VIEW_ORIGIN].some((origin) => {
    if (!origin || !URL.canParse(origin)) return false;
    const own = new URL(origin);
    return own.hostname === name && own.port === url.port;
  });
}
