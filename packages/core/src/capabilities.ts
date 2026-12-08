import type { AgentPrincipal } from "./auth";
import { newLinkId, sha256Hex, uuidv7 } from "./ids";
import { shareMetadataRefusal } from "./share-metadata";
import { SDK_DECODE_ROUNDS, SDK_VERSIONS, sdkRefusal } from "./sdk";
import type { ArtifactRecord, ArtifactStore } from "./store";

export const MAX_HTML_BYTES = 1_048_576;
export const MAX_TITLE_CODE_POINTS = 200;

export type ErrorCode = "unauthorized" | "invalid_request" | "too_large" | "not_found";
export interface CapabilityError {
  code: ErrorCode;
  message: string;
}
export type Result<T> = { ok: true; value: T } | { ok: false; error: CapabilityError };

export interface Context {
  /** null when the caller presented no valid publish key. */
  principal: AgentPrincipal | null;
  store: ArtifactStore;
}
export interface PublishContext extends Context {
  now: Date;
  viewBase: URL;
}

export interface Published {
  artifactId: string;
  version: number;
  /** Returned here and nowhere else; only its link hash is stored. */
  viewUrl: string;
}
export type ArtifactMeta = ArtifactRecord;

/** The link ids newLinkId() mints: 26 lowercase Crockford base32 characters. */
const LINK_ID = /^[0-9a-hjkmnp-tv-z]{26}$/;

const fail = (code: ErrorCode, message: string): Result<never> => ({ ok: false, error: { code, message } });
const unauthorized = () => fail("unauthorized", "a valid publish key is required");

function field(input: unknown, name: string): unknown {
  return typeof input === "object" && input !== null && Object.hasOwn(input, name)
    ? (input as Record<string, unknown>)[name]
    : undefined;
}

export async function publishArtifact(input: unknown, ctx: PublishContext): Promise<Result<Published>> {
  if (!ctx.principal) return unauthorized();

  const rawTitle = field(input, "title");
  const html = field(input, "html");
  // Lone surrogates cannot be stored byte-for-byte as UTF-8, so they are refused.
  if (typeof rawTitle !== "string" || !rawTitle.isWellFormed()) {
    return fail("invalid_request", "title must be a string");
  }
  const title = rawTitle.trim();
  const titleLength = [...title].length;
  if (titleLength === 0 || titleLength > MAX_TITLE_CODE_POINTS) {
    return fail("invalid_request", `title must be 1 to ${MAX_TITLE_CODE_POINTS} characters`);
  }
  if (typeof html !== "string" || html === "" || !html.isWellFormed()) {
    return fail("invalid_request", "html must be a non-empty string");
  }
  const bytes = new TextEncoder().encode(html);
  if (bytes.byteLength > MAX_HTML_BYTES) {
    return fail("too_large", `html must be at most ${MAX_HTML_BYTES} UTF-8 bytes`);
  }

  const refusal = sdkRefusal(html);
  if (refusal === "decode_limit") {
    return fail(
      "invalid_request",
      "html could not be checked for @ui-sdk/web references: percent-escapes or character references are " +
        `still changing after the decode limit of ${SDK_DECODE_ROUNDS} rounds. Encode that text less deeply.`,
    );
  }
  if (refusal === "old_origin") {
    return fail(
      "invalid_request",
      "html loads @ui-sdk/web from spectral-view.spectral-plane.workers.dev, which the viewer blocks. " +
        "Use a path without a host, starting /_sdk/.",
    );
  }
  if (refusal) {
    const supported = SDK_VERSIONS.map((v) => `@ui-sdk/web@${v} (from /_sdk/@ui-sdk/web@${v}/browser/)`).join(", ");
    return fail(
      "invalid_request",
      `html references an unsupported @ui-sdk/web version or form; the only supported one is ${supported}. ` +
        "Every mention of the package must name that version followed by a slash, " +
        "and every /_sdk/ path must be exactly one of the files served. " +
        "URLs built by script are not checked here: the viewer blocks other sources.",
    );
  }

  const unshareable = await shareMetadataRefusal(html);
  if (unshareable) return fail("invalid_request", unshareable);

  const artifactId = uuidv7(ctx.now);
  const linkId = newLinkId();
  await ctx.store.create({
    artifactId,
    title,
    version: 1,
    createdAt: ctx.now.toISOString(),
    createdBy: ctx.principal.label,
    html: bytes,
    sha256: await sha256Hex(bytes),
    linkHash: await sha256Hex(linkId),
  });
  return { ok: true, value: { artifactId, version: 1, viewUrl: new URL(`/a/${linkId}`, ctx.viewBase).href } };
}

export async function getArtifact(input: unknown, ctx: Context): Promise<Result<ArtifactMeta>> {
  if (!ctx.principal) return unauthorized();
  const artifactId = field(input, "artifactId");
  if (typeof artifactId !== "string") return fail("invalid_request", "artifactId must be a string");
  const record = await ctx.store.find(artifactId);
  return record ? { ok: true, value: record } : fail("not_found", "no such artifact");
}

/**
 * Reads the artifact a link points at. Holding the link id is the authorization,
 * so there is no principal. Malformed, unknown and revoked ids are one answer.
 */
export async function viewArtifact(input: unknown, ctx: Pick<Context, "store">): Promise<Result<{ html: Uint8Array }>> {
  const linkId = field(input, "linkId");
  const html =
    typeof linkId === "string" && LINK_ID.test(linkId) ? await ctx.store.readLinked(await sha256Hex(linkId)) : null;
  return html ? { ok: true, value: { html } } : fail("not_found", "no such link");
}
