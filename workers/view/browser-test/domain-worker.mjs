// The API's Worker for domain-react.test.mjs: the real one, with the stand-in of workers/api/test/domain-standin.ts for Cloudflare and DNS
// (T-0260). `POST /__standin` is the test's hand on it: the record the person "adds" at their DNS host, and Cloudflare turning the hostname
// active. Only a test's `wrangler dev` runs this file; no deployed config names it.
import worker from "../../api/src/index";
import { domainStandIn, STANDIN_TOKEN, STANDIN_ZONE } from "../../api/test/domain-standin";

export * from "../../api/src/index";

const standIn = domainStandIn();

export default {
  async fetch(request, env, ctx) {
    if (new URL(request.url).pathname === "/__standin") {
      const { record, activate } = await request.json();
      if (record) standIn.dns.set(record.name, { cname: record.target });
      if (activate) standIn.activate();
      return Response.json({ calls: standIn.calls });
    }
    return worker.fetch(request, { ...env, CF_HOSTNAMES_TOKEN: STANDIN_TOKEN, CF_ZONE_ID: STANDIN_ZONE, DOMAIN_FETCH: standIn.fetch }, ctx);
  },
};
