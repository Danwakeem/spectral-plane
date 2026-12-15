// The ImageFetcher port on the Worker's `fetch` (T-0088, R-0014 section 5). It holds no rule about which addresses are
// allowed: the core's function is asked before the first request and before every redirect is followed.
//
// What the platform does, as read (developers.cloudflare.com, 2026-12-15):
//  - `redirect: "manual"` returns a 3xx answer as it is (workers/runtime-apis/request), so each target is checked
//    before it is requested. Headers are forwarded to a redirect's target only in "follow" mode, never here.
//  - `AbortSignal.timeout()` needs an active request context (changelog 2026-08-19): it is created in the call.
//    It covers the body as well (the flag provider in ./flags.ts relies on the same).
//  - `global_fetch_strictly_public` routes the fetch as from the public internet; it does not say that a name
//    resolving to a private address is refused. See the result of T-0088.
import type { ImageFetcher, ImageFetchFailure } from "@spectral/core";

const REDIRECTS = new Set([301, 302, 303, 307, 308]);

export function imageFetcher(): ImageFetcher {
  return {
    async fetch(address, { maxBytes, maxRedirects, timeoutMs, allowed }) {
      // A deadline on the request, not a timer of ours: nothing waits, nothing polls.
      const signal = AbortSignal.timeout(timeoutMs);
      let current = address;
      try {
        for (let redirects = 0; ; redirects++) {
          const response = await fetch(current.href, {
            method: "GET",
            redirect: "manual",
            // Nothing of the caller or of ours: no key, cookie, referrer, account or forwarded header.
            headers: { "User-Agent": "image-fetch/1.0", Accept: "image/png, image/jpeg" },
            signal,
          });
          if (REDIRECTS.has(response.status)) {
            await response.body?.cancel();
            const location = response.headers.get("location");
            if (redirects >= maxRedirects || !location) return fail("refused");
            let next: URL | null = null;
            try {
              next = allowed(new URL(location, current).href);
            } catch {
              next = null;
            }
            if (!next) return fail("refused");
            current = next;
            continue;
          }
          if (!response.ok) {
            await response.body?.cancel();
            return fail("unreachable");
          }
          const declared = response.headers.get("content-length");
          if (declared !== null && Number(declared) > maxBytes) {
            await response.body?.cancel();
            return fail("too_large");
          }
          return await read(response, maxBytes);
        }
      } catch {
        // The error itself says things about the far side, and is not kept.
        return fail(signal.aborted ? "too_slow" : "unreachable");
      }
    },
  };
}

const fail = (reason: ImageFetchFailure) => ({ ok: false as const, reason });

/** The body, abandoned as soon as more than `maxBytes` have arrived. */
async function read(response: Response, maxBytes: number) {
  const reader = response.body?.getReader();
  if (!reader) return { ok: true as const, bytes: new Uint8Array() };
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return fail("too_large");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  return { ok: true as const, bytes };
}
