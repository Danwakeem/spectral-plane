import type { AgentPrincipal } from "./auth";
import { newLinkId, sha256Hex, uuidv7 } from "./ids";
import { shareMetadataRefusal } from "./share-metadata";
import { SDK_DECODE_ROUNDS, SDK_VERSIONS, sdkRefusal } from "./sdk";
import type { ArtifactRecord, ArtifactStore } from "./store";

export const MAX_HTML_BYTES = 1_048_576;
export const MAX_TITLE_CODE_POINTS = 200;
export const MAX_LISTED_VERSIONS = 100;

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
export interface ArtifactContent {
  artifactId: string;
  version: number;
  title: string;
  html: string;
}

/** The link ids newLinkId() mints: 26 lowercase Crockford base32 characters. */
const LINK_ID = /^[0-9a-hjkmnp-tv-z]{26}$/;
/** The shape of uuidv7(). Anything else is unknown without asking the store. */
const ARTIFACT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const fail = (code: ErrorCode, message: string): Result<never> => ({ ok: false, error: { code, message } });
const unauthorized = () => fail("unauthorized", "a valid publish key is required");
// One answer for unknown, malformed and not permitted, so that none tells the others apart.
const noSuchArtifact = () => fail("not_found", "no such artifact");

/**
 * Who may act on an artifact (R-0005 §4): any key on any artifact, except that
 * `e2e` and every other key are kept apart. The `e2e` key lives in GitHub, and
 * its artifacts are deleted every night.
 */
const mayActOn = (principal: AgentPrincipal, createdBy: string) => (principal.label === "e2e") === (createdBy === "e2e");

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

/** Takes `{ artifactId }` or `{ link }`. Only the link id is used: no address is ever fetched. */
export async function getArtifact(input: unknown, ctx: Context): Promise<Result<ArtifactMeta>> {
  if (!ctx.principal) return unauthorized();
  const artifactId = field(input, "artifactId");
  const link = field(input, "link");
  const given = artifactId === undefined ? link : artifactId;
  if (typeof given !== "string" || (artifactId !== undefined && link !== undefined)) {
    return fail("invalid_request", "give exactly one of artifactId or link, as a string");
  }
  const id = artifactId === undefined ? await artifactIdByLink(given, ctx.store) : given;
  const record = id !== null && ARTIFACT_ID.test(id) ? await ctx.store.find(id, MAX_LISTED_VERSIONS) : null;
  return record && mayActOn(ctx.principal, record.createdBy) ? { ok: true, value: record } : noSuchArtifact();
}

async function artifactIdByLink(link: string, store: ArtifactStore): Promise<string | null> {
  const linkId = linkIdIn(link);
  return linkId === null ? null : store.findByLink(await sha256Hex(linkId));
}

/**
 * The link id in a link as an agent may give it (R-0005 §3.1): the bare id, or
 * `https://<any host>/a/<linkId>`, with any query or fragment. The URL parser
 * repairs a lot (spaces, tabs, newlines, backslashes, missing slashes, user
 * info, dot segments, odd hosts); a link it had to repair is refused, so the
 * text before the query must be what it parsed, ignoring only ASCII case in the
 * scheme and host.
 */
function linkIdIn(link: string): string | null {
  if (LINK_ID.test(link)) return link;
  if (!URL.canParse(link)) return null;
  const url = new URL(link);
  const linkId = url.pathname.slice("/a/".length);
  if (url.protocol !== "https:" || !url.pathname.startsWith("/a/") || !LINK_ID.test(linkId)) return null;
  const parsed = url.origin + url.pathname;
  const written = link.slice(0, parsed.length).replace(/[A-Z]/g, (letter) => letter.toLowerCase());
  return written === parsed && /^(?:[?#].*)?$/.test(link.slice(parsed.length)) ? linkId : null;
}

/** The html of one version, exactly as it was published. */
export async function readArtifact(input: unknown, ctx: Context): Promise<Result<ArtifactContent>> {
  if (!ctx.principal) return unauthorized();
  const artifactId = field(input, "artifactId");
  const version = field(input, "version");
  if (typeof artifactId !== "string") return fail("invalid_request", "artifactId must be a string");
  if (typeof version !== "number" || !Number.isSafeInteger(version) || version < 1) {
    return fail("invalid_request", "version must be a whole number, 1 or more");
  }
  const createdBy = ARTIFACT_ID.test(artifactId) ? await ctx.store.creatorOf(artifactId) : null;
  if (createdBy === null || !mayActOn(ctx.principal, createdBy)) return noSuchArtifact();
  const stored = await ctx.store.readVersion(artifactId, version);
  if (!stored) return fail("not_found", "no such version");
  // ignoreBOM keeps a leading byte order mark; the default would drop it.
  const html = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(stored.html);
  return { ok: true, value: { artifactId, version, title: stored.title, html } };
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
