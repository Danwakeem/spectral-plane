// The Worker's side of a space's own domain (T-0260, R-0027 §5): the two outside services the core asks, and the cron's part. The rules
// (who may connect, what proves a claim, the cap) are the core's; this only calls and reads the answers.
//
// Requests go to two fixed hosts and nowhere else. A host name a person typed is only ever a query value or a JSON value, never part of
// an address's host or path. No redirect is followed (the token would go with it). A call that does not succeed is logged as numbers and fixed words
// only (T-0268): never the token, the name or an answer's text.
//
// The shapes of Cloudflare's answers are from its documentation and have not been seen live; see the task's result (D4).
import { hostnameFailure, tendDomains, type DnsReader, type DomainClients, type HostnameProvider, type HostnameRecord } from "@spectral/core";
import { logDnsFailure, logEvent, logHostnameFailure } from "@spectral/core/log";
import type { Env } from "./env";
import { artifactStore } from "./store";

const CLOUDFLARE_API = "https://api.cloudflare.com/client/v4";
const RESOLVER = "https://cloudflare-dns.com/dns-query";
const TIMEOUT_MS = 8_000;

export type Send = (url: string, init: RequestInit) => Promise<Response>;

/** Cloudflare's code for "The custom hostname was not found". No other 404 says a hostname is not there. */
const HOSTNAME_NOT_FOUND = 1436;

/** The most hostnames one page of the list may hold, as documented (read 2026-12-24). */
const LIST_PAGE = 1000;

interface Answered {
  result: unknown;
  info?: { total_pages?: unknown };
  /** For an answer that turns out not to be of the documented shape: logs it and throws. */
  odd: () => never;
}

/** Cloudflare's numeric error codes, at most five. Anything that is not a small whole number is left out. */
function errorCodes(said: unknown): number[] {
  const errors = (said as { errors?: unknown } | null | undefined)?.errors;
  if (!Array.isArray(errors)) return [];
  return errors
    .map((e) => (e as { code?: unknown } | null)?.code)
    .filter((c): c is number => typeof c === "number" && Number.isInteger(c) && c >= 0 && c <= 10_000_000)
    .slice(0, 5);
}

/**
 * The custom hostnames of one zone. Any answer that is not a plain success throws a `hostnameFailure` ('refused' for a 401 or 403,
 * else 'silent') and is logged; only "that hostname is not there" is an answer of its own.
 */
export function cloudflareHostnames(token: string, zoneId: string, send: Send): HostnameProvider {
  const base = `${CLOUDFLARE_API}/zones/${zoneId}/custom_hostnames`;
  const ssl = { method: "http", type: "dv" };

  /** A successful answer, or null for a 404 that names the hostname as not found. */
  async function ask(op: Parameters<typeof logHostnameFailure>[0], method: string, url: string, body?: unknown): Promise<Answered | null> {
    let response: Response;
    try {
      response = await send(url, {
        method,
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch {
      logHostnameFailure(op, null, []);
      throw hostnameFailure("silent");
    }
    type Said = { success?: unknown; result?: unknown; result_info?: Answered["info"]; errors?: unknown } | null;
    // `undefined`: the body was not JSON. The status still says what happened.
    let said: Said | undefined;
    try {
      said = (await response.json()) as Said;
    } catch {
      said = undefined;
    }
    const fail = (): never => {
      logHostnameFailure(op, response.status, errorCodes(said));
      throw hostnameFailure(response.status === 401 || response.status === 403 ? "refused" : "silent");
    };
    if (response.status === 404 && Array.isArray(said?.errors) && said.errors.some((e) => (e as { code?: unknown } | null)?.code === HOSTNAME_NOT_FOUND)) {
      logHostnameFailure(op, response.status, errorCodes(said));
      return null;
    }
    // A delete is documented as answering with the id alone, so only it may leave `success` out.
    if (said === undefined || !response.ok || said?.success === false || (method !== "DELETE" && said?.success !== true)) return fail();
    return { result: said?.result ?? {}, info: said?.result_info, odd: fail };
  }

  /** An id is used in a path, so it must have the shape of one. */
  const idPath = (id: string): string => {
    if (!/^[A-Za-z0-9-]{1,64}$/.test(id)) throw new Error("cloudflare id");
    return `${base}/${id}`;
  };

  function record({ result, odd }: Answered): HostnameRecord & { hostname: string } {
    const r = result as { id?: unknown; hostname?: unknown; status?: unknown; ssl?: { status?: unknown } } | null;
    if (typeof r?.id !== "string" || typeof r.status !== "string") return odd();
    return { id: r.id, hostname: typeof r.hostname === "string" ? r.hostname : "", status: r.status, sslStatus: typeof r.ssl?.status === "string" ? r.ssl.status : "" };
  }

  return {
    async create(hostname) {
      const said = await ask("create", "POST", base, { hostname, ssl });
      // A create has no "not there": that answer to it is not a success either (and is logged).
      if (said === null) throw hostnameFailure("silent");
      return record(said);
    },
    async get(id) {
      const said = await ask("get", "GET", idPath(id));
      return said === null ? null : record(said);
    },
    async find(hostname) {
      const said = await ask("find", "GET", `${base}?${new URLSearchParams({ hostname, per_page: String(LIST_PAGE) })}`);
      if (said === null) throw hostnameFailure("silent");
      const result = said.result;
      if (!Array.isArray(result)) return said.odd();
      // The filter's exactness is not relied on.
      const found = result.find((r) => (r as { hostname?: unknown }).hostname === hostname);
      if (found !== undefined) return record({ ...said, result: found });
      // "Not there" only when the paging says there is no other page and this one is not full, so an ignored filter cannot hide the name.
      // `total_count` is not read: it is documented as the total without the search parameters.
      const pages = said.info?.total_pages;
      if (typeof pages !== "number" || pages > 1 || result.length >= LIST_PAGE) return said.odd();
      return null;
    },
    async recheck(id) {
      if ((await ask("recheck", "PATCH", idPath(id), { ssl })) === null) throw hostnameFailure("silent");
    },
    async remove(id) {
      // Null (not found) and success both mean it is not there.
      await ask("remove", "DELETE", idPath(id));
    },
    async quotaUsed() {
      const said = await ask("quota", "GET", `${base}/quota`);
      if (said === null) throw hostnameFailure("silent");
      const used = (said.result as { used?: unknown } | undefined)?.used;
      if (typeof used !== "number" || !Number.isInteger(used) || used < 0) return said.odd();
      return used;
    },
  };
}

/** DNS over HTTPS in its JSON form. Only "these are the records" and "there are none" are answers; anything else throws. */
export function dnsOverHttps(send: Send): DnsReader {
  async function query(name: string, type: "CNAME" | "A"): Promise<{ noName: boolean; answer: Array<{ name?: unknown; type?: unknown; data?: unknown }> }> {
    let response: Response | undefined;
    let said: { Status?: unknown; Answer?: unknown } | null;
    try {
      response = await send(`${RESOLVER}?${new URLSearchParams({ name, type })}`, {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { Accept: "application/dns-json" },
      });
      if (!response.ok) throw new Error("dns");
      said = (await response.json()) as { Status?: unknown; Answer?: unknown } | null;
      // 0: answered. 3: no such name. A server failure says nothing about the record.
      if (said?.Status !== 0 && said?.Status !== 3) throw new Error("dns");
    } catch (error) {
      logDnsFailure(response?.status ?? null);
      throw error;
    }
    return { noName: said.Status === 3, answer: Array.isArray(said.Answer) ? said.Answer : [] };
  }
  const sameName = (a: unknown, b: string) => typeof a === "string" && a.toLowerCase().replace(/\.$/, "") === b;

  return {
    async read(hostname) {
      const first = await query(hostname, "CNAME");
      const cname = first.answer.find((r) => r.type === 5 && sameName(r.name, hostname))?.data;
      if (typeof cname === "string") return { cname, addresses: false, noName: false };
      // No CNAME: whether it has an address at all tells a proxied record from a missing one.
      const second = await query(hostname, "A");
      return { cname: null, addresses: second.answer.some((r) => r.type === 1), noName: first.noName && second.noName };
    },
  };
}

/** The clients, or undefined where domains are not configured: then nothing is asked of anyone. */
export function domainClients(env: Env): DomainClients | undefined {
  const token = env.CF_HOSTNAMES_TOKEN;
  const zone = env.CF_ZONE_ID;
  if (!token || !zone || !/^[A-Za-z0-9-]{1,64}$/.test(zone)) return undefined;
  const send: Send = env.DOMAIN_FETCH ?? ((url, init) => fetch(url, init));
  return { hostnames: cloudflareHostnames(token, zone, send), dns: dnsOverHttps(send) };
}

/** The domains' part of a cron run. Every failure is swallowed, so it holds nothing else back. */
export async function tendDomainsJob(env: Env, now: Date, run: "frequent" | "nightly"): Promise<void> {
  try {
    const domains = domainClients(env);
    if (!domains) return;
    const { uncounted } = await tendDomains(run, { store: artifactStore(env), now, domains });
    // A warning only: Cloudflare counts hostnames our rows do not (added by hand, lost, or another zone on the same quota).
    if (uncounted) logEvent("error", 500, "domain_quota");
  } catch {
    logEvent("error", 500, "api_request");
  }
}
