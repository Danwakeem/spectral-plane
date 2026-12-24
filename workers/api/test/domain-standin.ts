// The stand-in for the two hosts a domain is connected through (T-0260): Cloudflare's custom-hostnames API and the DNS-over-HTTPS resolver,
// answering in their documented shapes. It goes in as `env.DOMAIN_FETCH`, so the Worker's own clients run; nothing leaves the machine.
// Any other address, and any request without the token where Cloudflare would want it, throws. No `cloudflare:test` import: the browser test's Worker uses it too.

export const STANDIN_TOKEN = "standin-hostnames-token";
export const STANDIN_ZONE = "standin-zone";

export interface StandInHostname {
  id: string;
  hostname: string;
  status: string;
  sslStatus: string;
}

const API = `https://api.cloudflare.com/client/v4/zones/${STANDIN_ZONE}/custom_hostnames`;
const RESOLVER = "https://cloudflare-dns.com/dns-query";

export function domainStandIn() {
  let made = 0;
  const state = {
    /** Every request, as `METHOD address`. */
    calls: [] as string[],
    hostnames: new Map<string, StandInHostname>(),
    /** What the public DNS says for a name: a CNAME, or addresses only (a proxied record), or the name with neither (`{}`); no entry: no such name. */
    dns: new Map<string, { cname?: string; proxied?: boolean }>(),
    /** What the quota says is used; null: however many hostnames there are. */
    used: null as number | null,
    /** 'before': the create is lost on the way. 'after': it arrives and the answer is lost. */
    failCreate: null as "before" | "after" | null,
    failDelete: false,
    failQuota: false,
    failDns: false,
    /** Cloudflare refusing one operation (T-0268): the status, and error codes and messages as given. */
    refuse: {} as Partial<Record<"quota" | "create" | "find" | "get" | "recheck", { status: number; errors?: unknown[] }>>,
    /** Cloudflare's two statuses, for every hostname. */
    activate(status = "active", sslStatus = status === "active" ? "active" : "pending_validation") {
      for (const h of state.hostnames.values()) Object.assign(h, { status, sslStatus });
    },
    /** Calls that create a hostname. */
    creates: () => state.calls.filter((c) => c === `POST ${API}`).length,
    named: (hostname: string) => [...state.hostnames.values()].filter((h) => h.hostname === hostname),

    async fetch(url: string, init: RequestInit): Promise<Response> {
      const method = init.method ?? "GET";
      state.calls.push(`${method} ${url}`);
      if (url.startsWith(`${RESOLVER}?`)) {
        if (state.failDns) return new Response("no", { status: 500 });
        const query = new URL(url).searchParams;
        const name = query.get("name")!;
        const record = state.dns.get(name);
        if (record?.cname !== undefined && query.get("type") === "CNAME") return Response.json({ Status: 0, Answer: [{ name: `${name}.`, type: 5, data: `${record.cname}.` }] });
        if (record?.proxied && query.get("type") === "A") return Response.json({ Status: 0, Answer: [{ name, type: 1, data: "192.0.2.1" }] });
        return Response.json({ Status: record ? 0 : 3 });
      }
      if (url !== API && !url.startsWith(`${API}/`) && !url.startsWith(`${API}?`)) throw new Error(`an address outside the stand-in: ${url}`);
      if (new Headers(init.headers).get("authorization") !== `Bearer ${STANDIN_TOKEN}`) throw new Error("no token");
      const ok = (result: unknown) => Response.json({ success: true, errors: [], result });
      const refused = (status: number, code = status) => Response.json({ success: false, errors: [{ code }], result: null }, { status });
      const answer = (h: StandInHostname) => ({ id: h.id, hostname: h.hostname, status: h.status, ssl: { status: h.sslStatus, method: "http", type: "dv" } });
      const rest = url.slice(API.length);
      const op = rest === "/quota" ? "quota" : method === "POST" ? "create" : rest.startsWith("?") ? "find" : method === "PATCH" ? "recheck" : method === "GET" ? "get" : undefined;
      const no = op && state.refuse[op];
      if (no) return Response.json({ success: false, errors: no.errors ?? [{ code: 9109 }], result: null }, { status: no.status });
      if (rest === "/quota") {
        if (state.failQuota) return refused(500);
        const used = state.used ?? state.hostnames.size;
        return ok({ used, allocated: 100, exceeded: used >= 100, hard_cap: 200 });
      }
      if (method === "POST" && rest === "") {
        const { hostname } = JSON.parse(String(init.body)) as { hostname: string };
        if (state.failCreate === "before") throw new Error("lost on the way");
        if (state.named(hostname).length > 0) return refused(409);
        const h = { id: `standin-${++made}`, hostname, status: "pending", sslStatus: "initializing" };
        state.hostnames.set(h.id, h);
        if (state.failCreate === "after") throw new Error("the answer was lost");
        return ok(answer(h));
      }
      if (method === "GET" && rest.startsWith("?")) {
        const query = new URLSearchParams(rest.slice(1));
        const wanted = query.get("hostname")!;
        const perPage = Number(query.get("per_page") ?? 20);
        const found = [...state.hostnames.values()].filter((h) => h.hostname.includes(wanted)).map(answer);
        // `total_count` counts the zone, without the search parameters, as Cloudflare documents it.
        const paging = { page: 1, per_page: perPage, count: Math.min(found.length, perPage), total_count: state.hostnames.size, total_pages: Math.ceil(found.length / perPage) };
        return Response.json({ success: true, errors: [], result: found.slice(0, perPage), result_info: paging });
      }
      const h = state.hostnames.get(rest.slice(1));
      if (!h) return refused(404, 1436);
      if (method === "DELETE") {
        if (state.failDelete) return refused(500);
        state.hostnames.delete(h.id);
        return Response.json({ id: h.id });
      }
      return ok(answer(h));
    },
  };
  return state;
}
