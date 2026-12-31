import { same, type AgentPrincipal, type KeyPath } from "./auth";
import { ABUSE_SHOWN_DAYS, ANYONE, utcDay, type NoticeKind } from "./abuse";
import { domainName, isPageName, normalHost, pageNameProblem } from "./site-names";
import { newLinkId, sha256Hex, uuidv7 } from "./ids";
import { previewSlotOf } from "./preview-slot";
import { TEMPLATES, type TemplateCategory } from "./templates";
import { checkPageTemplateData, PAGE_TEMPLATES, renderPageTemplate, type PageTemplate } from "./page-templates";
import { shareMetadataRefusal } from "./share-metadata";
import { ownImageId } from "./own-image";
import { LOOK_LINK } from "./look";
import { SDK_DECODE_ROUNDS, SDK_VERSIONS, sdkRefusal } from "./sdk";
import { IMAGE_FETCH_TIMEOUT_MS, imageAddress, MAX_IMAGE_REDIRECTS } from "./image-address";
import { previewPolicy } from "./preview-policy";
import { anchorOf, MAX_ANCHOR_BYTES, MAX_COMMENT_BYTES, MAX_COMMENT_CHARS, noteOf, utf8Bytes } from "./comment-anchor";
import { checkProfilePicture, MAX_PROFILE_PICTURE_BYTES, pictureHostAllowed, sizedPictureAddress, type PictureProvider } from "./profile-picture";
import { stripJpegMetadata } from "./jpeg";
import { stripPngMetadata } from "./png";
import type { ArtifactRecord, ArtifactState, ArtifactStore, CommentGuard, CommentOutcome, FolderRow, ImageFetcher, ImageShrinker, ImageType, LimitName, ListCursor, ListedArtifact, MyListedPage, PageGrantRole, PageSpace, SharedListedPage, SpaceRole, StoredComment, StoredDomain, StoredPicture, StoredWay, WriteGuard,
  ChatRow, SiteListedPage } from "./store";

export const MAX_HTML_BYTES = 1_048_576;
export const MAX_TITLE_CODE_POINTS = 200;
export const MAX_LISTED_VERSIONS = 100;
export const DEFAULT_LIST_LIMIT = 50;
export const MAX_LIST_LIMIT = 100;
/** A picture as stored (R-0014 §3). Also what is accepted as sent when nothing makes it smaller. */
export const MAX_IMAGE_BYTES = 500_000;
/** A picture as sent, when it is made small before it is stored (R-0014 §3). */
export const MAX_IMAGE_UPLOAD_BYTES = 3_000_000;
/** The most pixels a stored picture has along either side. */
export const MAX_IMAGE_SIDE = 1_600;
const IMAGE_JPEG_QUALITY = 80;
/** The length of a size in padded base64: anything longer is too large. */
const base64Length = (bytes: number) => 4 * Math.ceil(bytes / 3);

export const MAX_STATE_SLOTS = 100;
export const MAX_STATE_VALUE_BYTES = 2048;
export const MAX_STATE_KEY_LENGTH = 64;
export const MAX_STATE_CHANGES = 1000;
/** Changes by guests a page accepts in a day. A change made with a key is neither counted nor limited (R-0007 decision 5). */
export const MAX_GUEST_CHANGES_PER_DAY = 200;
/** The body of a guest's change, checked before it is parsed: the largest value with its name (R-0007 §4.2). */
export const MAX_STATE_BODY_BYTES = 4096;
const DAY_MS = 86_400_000;
/** The message of the one `not_found` that means "no live link". The viewer answers it as it answers any unknown link. */
export const NO_SUCH_LINK = "no such link";
/** A slot name: lowercase letters, digits, `.`, `_` and `-` (R-0007 §4.1). */
const STATE_KEY = new RegExp(`^[a-z0-9._-]{1,${MAX_STATE_KEY_LENGTH}}$`);

export type ErrorCode =
  | "unauthorized"
  | "invalid_request"
  | "too_large"
  | "not_found"
  | "conflict"
  | "limit_reached"
  /** A session inside the hold of a join by address (T-0094) asked for something it may not do yet. Nothing was changed. */
  | "held"
  /** A put-back refused because a take-down by the person who runs the service is in force on the page. */
  | "taken_down_by_founder"
  /** A store the capability needs did not answer (the grants of allowed agents, R-0011). Nothing was changed. */
  | "unavailable"
  /** A change made with only a page's link, on a page whose owner has not let visitors change its data (T-0148). Nothing was changed. */
  | "refused";
export interface CapabilityError {
  code: ErrorCode;
  message: string;
}
export type Result<T> = { ok: true; value: T } | { ok: false; error: CapabilityError };

export interface Context {
  /** null when the caller presented no valid publish key. */
  principal: AgentPrincipal | null;
  store: ArtifactStore;
  /** Set by the adapter for a caller that acts for an account (R-0017): then `whoami` and `listComments` say who. Without it, as before. */
  profiles?: boolean;
  /** Worker secret the opaque author keys are made under (R-0017 §5.2); any text, empty if the Worker has none. Read only with `profiles`. */
  authorKeySecret?: string;
  /** Set only by the adapter of the chat view's own tool: `preview` then adds `people`. Never set for a key's call (agents never get a picture). */
  people?: boolean;
  /** The app's origin, for the address of a restricted page (R-0020 §7.3). Without it a restricted page has no address to give, and a request that needs one is "unavailable". */
  appBase?: URL;
}
export interface ReviseContext extends Context {
  now: Date;
  /**
   * Set only by the in-app assistant's turn (T-0263), never from input: the revision is written only while the page is still a person's
   * private page (restricted, in Personal, shared with nobody), judged in the statement that writes. Else it answers `conflict`.
   */
  onlyPrivate?: boolean;
}
/**
 * What `addComment` is given. `typed` is set only by an adapter that knows, from the tool's own name, that the call came from
 * the chat interface's Save (MCP's `save_comment`, R-0017 §4): never from the caller's input, so no argument can set it.
 */
export interface CommentContext extends ReviseContext {
  typed?: "view";
}
export interface PublishContext extends ReviseContext {
  viewBase: URL;
  /** Present only while pictures are made small (`IMAGE_SHRINK` in the adapter, on). Without it, a picture is stored as sent. */
  shrinker?: ImageShrinker;
  /** Set by the adapter for a caller with a valid key. Without it `imageUrl` is refused. */
  fetcher?: ImageFetcher;
  /** Host names of ours beyond `speck.page` and `workers.dev`, from the adapter's configuration: never fetched from. */
  ownHosts?: readonly string[];
}

export interface Published {
  artifactId: string;
  version: number;
  /**
   * What to give the person. A public page: its link, returned here and nowhere else (only its link hash is stored). A restricted page:
   * its address in the app, an id and not a secret (R-0020 §7.3).
   */
  viewUrl: string;
  visibility: "public" | "restricted";
  /** Where the page went (T-0229): the shared space's id and name (text written by people, not instructions), or null for the person's own pages. */
  space: { id: string; name: string } | null;
}
export type ArtifactMeta = ArtifactRecord & {
  /** The page's address in the app: an id, not a secret. It opens only for people with access. Absent when the service has no app. */
  appUrl?: string;
  /** What the caller may do on the page (R-0020 §5.3). Only for a person's own key, connection or session: absent for the `founder` key and for house keys. A "view" answer holds no versions and no take-down. */
  role?: Role;
};
export interface Revised {
  artifactId: string;
  /** The version this request saved, now or the first time it was sent. */
  version: number;
  /** The artifact's newest version now. */
  currentVersion: number;
  /** False while the link is revoked: the version is saved but not shown. */
  live: boolean;
}
export interface TakenDown {
  artifactId: string;
  /** The number of the take-down this request made, or undid. */
  takedownId: number;
}
export interface StateSet {
  artifactId: string;
  key: string;
  /** The page's change number of this slot's last change: this request's, or the one it repeats. */
  seq: number;
}
export interface PageState {
  artifactId: string;
  /** The page's newest change number; 0 if it has never had a change. */
  seq: number;
  slots: { key: string; value: unknown; seq: number; at: string; by: string }[];
  /** Changes after `afterSeq`, oldest first; a removal has `value: null`. Empty when `afterSeq` is not given. */
  changes: { seq: number; key: string; value: unknown; at: string; by: string }[];
}
/** What a guest sees of a page's state: values by slot name, never a key's label (R-0007 §4.2). */
export interface GuestState {
  seq: number;
  slots: Record<string, { value: unknown; seq: number; at: string; by: "agent" | "guest" }>;
  /** Whether a change with only the link is accepted: the owner turned it on in the app (T-0148). A page may show itself read-only when false. */
  visitorsCanChange: boolean;
}
export interface GuestStateSet {
  key: string;
  seq: number;
}
export interface GuestContext {
  store: ArtifactStore;
  now: Date;
}
export interface AddedImage {
  /** Returned here and nowhere else; only its id's hash is stored. */
  imageUrl: string;
}
export interface ArtifactContent {
  artifactId: string;
  version: number;
  title: string;
  html: string;
}

/** What a file of each accepted type starts with. SVG can hold scripts, so it is not one. */
const IMAGE_SIGNATURES: [ImageType, number[]][] = [
  ["image/png", [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  ["image/jpeg", [0xff, 0xd8, 0xff]],
];

/** The link ids newLinkId() mints: 26 lowercase Crockford base32 characters. */
const LINK_ID = /^[0-9a-hjkmnp-tv-z]{26}$/;
/** The shape of uuidv7(). Anything else is unknown without asking the store. */
const ARTIFACT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const fail = (code: ErrorCode, message: string): Result<never> => ({ ok: false, error: { code, message } });
const unauthorized = () => fail("unauthorized", "a valid publish key is required");
// One answer for unknown, malformed and not permitted, so that none tells the others apart.
const noSuchArtifact = () => fail("not_found", "no such artifact");
const noSuchVersion = () => fail("not_found", "no such version");
const conflict = (at: number, base: number, edits = false) =>
  fail(
    "conflict",
    `the page is at version ${at}, not ${base}. Read version ${at}, redo your change on it, and send baseVersion ${at}.` +
      (edits ? " If the same edits still apply to it, you may send them again with that baseVersion." : ""),
  );
const isVersion = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 1;

/**
 * Who may act on an artifact (R-0005 §4, R-0010 §6.1). A person's key acts only on pages its account owns.
 * Every other key (a house key) acts only on pages with no owner, and `e2e` and the rest are kept apart
 * there: the `e2e` key lives in GitHub, and its artifacts are deleted every night. A page that exists but
 * is not permitted is answered as a page that does not exist.
 */
const mayActOn = (principal: AgentPrincipal, createdBy: string, owner: string | null) =>
  principal.account !== undefined
    ? owner === principal.account || (principal.house === true && owner === null && createdBy !== "e2e")
    : owner === null && (principal.label === "e2e") === (createdBy === "e2e");

/**
 * Who may reach a page to look at it and to take it down or put it back: whoever may act on it, and the
 * `founder` key on any page not made by `e2e`, whoever owns it. Reaching is never changing: revising, state
 * and images stay with mayActOn, so the founder key cannot change a page's content (R-0010 S2).
 */
const mayReach = (principal: AgentPrincipal, createdBy: string, owner: string | null) =>
  mayActOn(principal, createdBy, owner) || (principal.label === "founder" && createdBy !== "e2e");

/** What a caller may do on one page (R-0020 §5.3): "manage" (the owner), "edit" (an edit grant), "view" (a view grant). */
export type Role = "manage" | "edit" | "view";
const ROLE_RANK: Record<Role, number> = { view: 1, edit: 2, manage: 3 };
/** Whether the role is at least `need`. No role is none. */
const atLeast = (role: Role | null, need: Role): boolean => role !== null && ROLE_RANK[role] >= ROLE_RANK[need];

/**
 * The one rule for who may do what on a page (R-0020 §5.3, R-0024 I1): the caller's role on it, or null. Every capability that names a page asks
 * for the role its row of R-0020 §5.4 needs, and a caller without it gets the one unknown-page answer. In this order:
 *   1. whoever may act on the page (`mayActOn`: its owner's key, connection or session; house pages for house keys) manages it;
 *   2. a caller with no account (the `founder`, `e2e` and the other house keys) gets nothing more;
 *   3. a house page, and a page `e2e` made, is never shared;
 *   4. an admin of the shared space that owns the page manages it, archived or not (R-0026 §3, T-0209);
 *   5. a page that is not shown (archived, taken down, or its owner suspended) gives nothing to anyone else;
 *   7. the better of the caller's role in the space that owns the page (contributor "edit", viewer "view") and the caller's grant, "edit" or "view".
 * `shown`: a live link and an owner who is not suspended (for a page of a shared space, a creator of the space who is not suspended). `grant` is the caller's own
 * row of `page_grants` and `space` the caller's role in the page's own space, both read with the page's other facts; no other space is read.
 * `mayReach` stays beside it, for the `founder` key's reading and take-down: the founder has no role.
 */
const roleOf = (principal: AgentPrincipal, page: { createdBy: string; owner: string | null; shown: boolean; grant: PageGrantRole | null; space: PageSpace | null }): Role | null => {
  if (mayActOn(principal, page.createdBy, page.owner)) return "manage";
  if (principal.account === undefined) return null;
  if (page.owner === null || page.createdBy === "e2e") return null;
  const spaceRole = page.space?.role ?? null;
  if (spaceRole === "admin") return "manage";
  if (!page.shown) return null;
  const fromSpace: Role | null = spaceRole === "contributor" ? "edit" : spaceRole === "viewer" ? "view" : null;
  return better(fromSpace, page.grant);
};
/** The higher of two roles; either may be none. */
const better = (a: Role | null, b: Role | null): Role | null => (a === null ? b : b === null ? a : ROLE_RANK[a] >= ROLE_RANK[b] ? a : b);

/** A page's state as `roleOf` reads it: shown is a live link and an owner who is not suspended. */
const roleOfState = (principal: AgentPrincipal, state: ArtifactState): Role | null =>
  roleOf(principal, { createdBy: state.createdBy, owner: state.owner, shown: state.live && !state.ownerSuspended, grant: state.grant, space: state.space });

/** The one answer for a shared space that is not the caller's to see: no such space, a space the caller is not a member of, a role that is too low, and a space that is not served. */
const noSuchSpace = () => fail("not_found", "no such space");
/** The same one answer as `publishArtifact` and `setMyDefaultSpace` give it (T-0233): for every unusable value alike, with the way to the person's own pages. */
const noSuchSpaceToAgent = () => fail("not_found", 'no such space. For the person\'s own pages pass space "personal"; whoami lists the spaces.');

/**
 * A shared space named in a request (T-0210), as the caller may use it, or the one unknown answer. The caller's role in it is read as `roleOf` reads it for a page the space
 * owns (owner = the space's id, shown unless the space's creator is suspended), so the space's lists and folders follow the same rule as its pages: an Admin manages, a Contributor
 * edits, a Viewer views, a non-member and a role below `need` get nothing, and a Viewer or Contributor gets nothing of a space that is not served. A `spaces` row with an account's id is no space.
 * `role` is the page vocabulary of `roleOf`: "manage" (Admin), "edit" (Contributor), "view" (Viewer).
 */
async function spaceAccess(person: { principal: AgentPrincipal }, ctx: { store: ArtifactStore }, raw: unknown, need: Role): Promise<Result<{ id: string; role: Role; name: string }>> {
  if (typeof raw !== "string" || !FOLDER_ID.test(raw)) return noSuchSpace();
  const facts = await ctx.store.memberSpace(raw, person.principal.account!);
  if (!facts || facts.role === null) return noSuchSpace();
  const role = roleOf(person.principal, { createdBy: "space", owner: raw, shown: !facts.creatorSuspended, grant: null, space: { role: facts.role, publicPages: facts.publicPages } });
  return atLeast(role, need) && role !== null ? { ok: true, value: { id: raw, role, name: facts.name } } : noSuchSpace();
}

/**
 * What a person sees of a page they hold a role on but do not own: the address of its public link, a put-back number and the founder's mark are the owner's (and a space Admin's) alone, and
 * the setting "visitors can change data", with the page's short name and its domain (T-0246), is a grantee's to read only where they may change it (a space's Contributor may).
 */
const seenWith = (page: MyPage, role: Role, inSpace: boolean): MyPage =>
  role === "manage" ? page
  : inSpace && role === "edit" ? { ...page, openUrl: null, putBackId: null, takenDownByFounder: false }
  : { ...page, openUrl: null, putBackId: null, takenDownByFounder: false, visitorsCanChange: false, shortName: null, domain: null };

/**
 * A request that names a space with a page: the page must be in that space. With no space named it returns true (the page's own owner decides, by the rule). A personal page, a page
 * of another space and an unknown page all fail it, so naming a space can never reach a page of another.
 */
const inNamedSpace = (state: ArtifactState | null, space: unknown): boolean => space === undefined || (state !== null && state.space !== null && typeof space === "string" && state.owner === space);

/**
 * The owner's own labels are the caller's to see; nobody else's account id is (R-0020 §5.4, review S6). A `user:<id>` label that is not the
 * caller's own becomes `person:<the opaque author key of that account on this page>`. The `founder` key keeps the ids (R-0024 Q3 a: it takes
 * account ids in `suspend_account` and `list_artifacts`). Every other label (`agent:...`, `guest`) is not an account id and stays.
 */
async function seenLabel(label: string, viewer: AgentPrincipal, artifactId: string, secret: string | undefined): Promise<string> {
  if (viewer.label === "founder") return label;
  const id = USER_LABEL.exec(label)?.[1];
  if (id === undefined || id === viewer.account) return label;
  return `person:${await authorKeyOf(artifactId, id, secret ?? "")}`;
}

/**
 * What a write of `addBytes` by this caller must stay within, or null for a caller that is not limited. It counts against the page's `owner`
 * when the page has one (R-0020 §5.4: a grantee's writes are the owner's); a new page, and a page with no owner, count against the caller's account.
 */
function writeGuard(
  principal: AgentPrincipal,
  now: Date,
  add: { bytes: number; newPage: boolean; newVersion: boolean; pictureOf?: string },
  pageOwner: string | null = null,
): WriteGuard | null {
  if (principal.account === undefined) return null;
  return {
    owner: pageOwner ?? principal.account,
    addBytes: add.bytes,
    newPage: add.newPage,
    newVersion: add.newVersion,
    since: `${now.toISOString().slice(0, 10)}T00:00:00.000Z`,
    maxBytes: ACCOUNT_LIMITS.storageBytes,
    maxPages: ACCOUNT_LIMITS.pages,
    maxWrites: ACCOUNT_LIMITS.writesPerDay,
    picture: add.pictureOf
      ? { artifactId: add.pictureOf, maxPerPage: ACCOUNT_LIMITS.picturesPerPage, maxPerDay: ACCOUNT_LIMITS.picturesPerDay }
      : undefined,
  };
}

/** A limit as a person reads it: whole megabytes, else megabytes to two places, else bytes. */
const sizeText = (bytes: number) => (bytes >= 1_000_000 ? `${+(bytes / 1_000_000).toFixed(2)} MB` : `${bytes} bytes`);

/** The refusal that names the limit reached, as this account has it. Nothing was stored. */
async function limitRefusal(limit: LimitName, store: ArtifactStore, owner: string, byGrantee = false, inSpace = false): Promise<Result<never>> {
  // A write to a page of a shared space counts against the space (T-0209): say so, with no account, no name and no number of anyone's.
  if (inSpace) {
    switch (limit) {
      case "storage":
        return fail("limit_reached", "this space has reached its limit of stored pages and images, so nothing was saved. Ask an admin of the space to free space.");
      case "pages":
        return fail("limit_reached", "this space has reached its limit of pages, so nothing was published.");
      case "writes":
        return fail("limit_reached", "this space has reached its limit of publishes and updates in a day (UTC), so nothing was saved. Try again tomorrow.");
      case "pagePictures":
        return fail("limit_reached", "this page has reached its limit of pictures, so nothing was saved. Add the picture to another page, or use fewer.");
      case "dayPictures":
        return fail("limit_reached", "this space has reached its limit of pictures added in a day (UTC), so nothing was saved. Try again tomorrow.");
    }
  }
  // A grantee's write counts against the page's owner (T-0176): say it is the owner's limit, with no account and no number of the owner's.
  if (byGrantee) {
    switch (limit) {
      case "storage":
        return fail("limit_reached", "the owner of this page has reached their limit of stored pages and images, so nothing was saved. Ask them to free space.");
      case "pages":
        return fail("limit_reached", "the owner of this page has reached their limit of pages, so nothing was published.");
      case "writes":
        return fail("limit_reached", "the owner of this page has reached their limit of publishes and updates in a day (UTC), so nothing was saved. Try again tomorrow.");
      case "pagePictures":
        return fail("limit_reached", "this page has reached its limit of pictures, so nothing was saved. Add the picture to another page, or use fewer.");
      case "dayPictures":
        return fail("limit_reached", "the owner of this page has reached their limit of pictures added in a day (UTC), so nothing was saved. Try again tomorrow.");
    }
  }
  switch (limit) {
    case "storage": {
      const own = await store.limitsOf(owner);
      return fail(
        "limit_reached",
        `this account has reached its limit of ${sizeText(own.bytes ?? ACCOUNT_LIMITS.storageBytes)} of stored pages and images, so nothing was saved. Free space is not possible yet; ask the person who runs the service.`,
      );
    }
    case "pages":
      return fail("limit_reached", `this account has reached its limit of ${ACCOUNT_LIMITS.pages} pages, so nothing was published.`);
    case "writes":
      return fail(
        "limit_reached",
        `this account has reached its limit of ${ACCOUNT_LIMITS.writesPerDay} publishes and updates in a day (UTC), so nothing was saved. Try again tomorrow.`,
      );
    case "pagePictures":
      return fail(
        "limit_reached",
        `this page has reached its limit of ${ACCOUNT_LIMITS.picturesPerPage} pictures, so nothing was saved. Add the picture to another page, or use fewer.`,
      );
    case "dayPictures":
      return fail(
        "limit_reached",
        `this account has reached its limit of ${ACCOUNT_LIMITS.picturesPerDay} pictures added in a day (UTC), so nothing was saved. Try again tomorrow.`,
      );
  }
}

function field(input: unknown, name: string): unknown {
  return typeof input === "object" && input !== null && Object.hasOwn(input, name)
    ? (input as Record<string, unknown>)[name]
    : undefined;
}

/** The title as it is stored, or why it is refused. */
function titleOf(raw: unknown): Result<string> {
  // Lone surrogates cannot be stored byte-for-byte as UTF-8, so they are refused.
  if (typeof raw !== "string" || !raw.isWellFormed()) {
    return fail("invalid_request", "title must be a string");
  }
  const title = raw.trim();
  const length = [...title].length;
  if (length === 0 || length > MAX_TITLE_CODE_POINTS) {
    return fail("invalid_request", `title must be 1 to ${MAX_TITLE_CODE_POINTS} characters`);
  }
  return { ok: true, value: title };
}

/** The bytes of a page new html may become, or why it is refused. */
async function htmlBytesOf(html: unknown): Promise<Result<Uint8Array>> {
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
      "html references an unsupported @ui-sdk/web or @speck/look (default look) version, file or form. " +
        `For @ui-sdk/web the only supported one is ${supported}. ` +
        `For @speck/look the only supported address is the line ${LOOK_LINK} ` +
        "(its fonts are loaded by the stylesheet itself, not linked). " +
        "In a script, stylesheet, attribute or any other markup (not in plain text), " +
        "every mention of @ui-sdk/web must name that version followed by a slash, " +
        "and every /_sdk/ path must be exactly one of the files served. " +
        "Plain text outside markup is not checked. " +
        "URLs built by script are not checked here: the viewer blocks other sources.",
    );
  }

  const unshareable = await shareMetadataRefusal(html);
  return unshareable ? fail("invalid_request", unshareable) : { ok: true, value: bytes };
}

export async function publishArtifact(input: unknown, ctx: PublishContext): Promise<Result<Published>> {
  if (!ctx.principal) return unauthorized();

  const title = titleOf(field(input, "title"));
  if (!title.ok) return title;
  const checked = await htmlBytesOf(field(input, "html"));
  if (!checked.ok) return checked;
  const bytes = checked.value;

  // Into a shared space (T-0213, R-0026 §3): only where the person is a Contributor or an Admin, by the rule. A key with no person, a person who is no member, a role that is too low, an
  // account's id and an id that is nothing are the one unknown answer. The page is the space's and starts restricted, whatever the call or the person's own setting says.
  // With none named, this credential's stored default space is used (T-0229, FDN-097); `"personal"` is the person's own pages whatever the default. A default that can no longer
  // be used refuses the publish: a page never lands in Personal, or anywhere else, by surprise.
  const named = field(input, "space");
  let into: string | null = null;
  let intoName: string | null = null;
  let byDefault = false;
  if (named !== undefined) {
    if (ctx.principal.account === undefined) return noSuchSpaceToAgent();
    if (!isPersonal(named)) {
      const access = await spaceAccess({ principal: ctx.principal }, ctx, named, "edit");
      if (!access.ok) return noSuchSpaceToAgent();
      into = access.value.id;
      intoName = access.value.name;
    }
  } else if (ctx.principal.account !== undefined && ctx.principal.credential !== undefined) {
    const stored = await ctx.store.getDefaultSpace(ctx.principal.account, ctx.principal.credential.kind, ctx.principal.credential.id);
    if (stored !== null) {
      const access = await spaceAccess({ principal: ctx.principal }, ctx, stored, "edit");
      if (!access.ok) return fail("refused", DEFAULT_UNUSABLE);
      into = access.value.id;
      intoName = access.value.name;
      byDefault = true;
    }
  }

  // What the page starts as (R-0020 §7.2). A key only narrows: it can ask for restricted, never for public, and it cannot change what the person chose.
  // In a space the page is restricted whatever is asked: visibility there is a signed-in person's action in the app.
  const asked = field(input, "visibility");
  if (asked === "public" && into === null) return fail("invalid_request", CANNOT_MAKE_PUBLIC);
  if (asked !== undefined && asked !== "restricted" && asked !== "public") return fail("invalid_request", 'visibility must be "restricted", or left out');
  const account = ctx.principal.account;
  const restricted = into !== null || asked === "restricted" || (account !== undefined && (await ctx.store.newPagesOf(account)) === null);
  if (restricted && !ctx.appBase) return fail("unavailable", "this service has no app address to give for a restricted page, so nothing was published");

  const guard = writeGuard(ctx.principal, ctx.now, { bytes: bytes.byteLength, newPage: true, newVersion: true }, into);
  // Before the file is written, so that a refused request leaves nothing behind; create asks again, in the write.
  const over = guard && (await ctx.store.breach(guard));
  if (over) return limitRefusal(over, ctx.store, guard!.owner, false, into !== null);

  const artifactId = uuidv7(ctx.now);
  const linkId = newLinkId();
  const refused = await ctx.store.create({
    artifactId,
    title: title.value,
    version: 1,
    createdAt: ctx.now.toISOString(),
    createdBy: ctx.principal.label,
    owner: into ?? ctx.principal.account ?? null,
    html: bytes,
    sha256: await sha256Hex(bytes),
    linkHash: await sha256Hex(linkId),
    linkId,
    previewSlot: await previewSlotOf(bytes),
    visibility: restricted ? "restricted" : null,
    // The role is read again in the statement that writes: a person removed since the check above publishes nothing.
    ...(into !== null ? { intoSpaceBy: ctx.principal.account! } : {}),
  }, guard ?? undefined);
  if (refused === "no_space") return byDefault ? fail("refused", DEFAULT_UNUSABLE) : noSuchSpaceToAgent();
  if (refused) return limitRefusal(refused, ctx.store, guard!.owner, false, into !== null);
  const viewUrl = restricted ? appAddress(ctx.appBase!, artifactId) : new URL(`/a/${linkId}`, ctx.viewBase).href;
  return { ok: true, value: { artifactId, version: 1, viewUrl, visibility: restricted ? "restricted" : "public", space: into === null ? null : { id: into, name: intoName! } } };
}

/** `space: "personal"` names the person's own pages (T-0229). */
const PERSONAL = "personal";
/** `"personal"` in any letter case (T-0230): the app's own label is "Personal". */
const isPersonal = (named: unknown): boolean => typeof named === "string" && named.toLowerCase() === PERSONAL;
/** The words of the refusal when a stored default space cannot be used any more. They name no space: the caller may not be allowed to know it. Nothing was published and the default is unchanged. */
export const DEFAULT_UNUSABLE =
  'the default space of this key or agent cannot be used now, so nothing was published. Ask the person which space to publish in, or whether to use their own pages (space "personal"); do not choose for them.';

/** The words of the refusal when a key asks for a public page (R-0020 §7.2). */
export const CANNOT_MAKE_PUBLIC =
  "an agent cannot make a page public. The person can, in the app; or they can set new pages to public in their settings.";

/** A page's address in the app. An id, not a secret: it opens only for people who are signed in and have access. */
const appAddress = (appBase: URL, artifactId: string): string => new URL(`/pages/${artifactId}`, appBase).href;

/**
 * What one person's account may hold and do (R-0010 S2, R-0014 §4): the only place these numbers are written.
 * How often a caller may ask is the other limit, RATE_LIMITS in rate-limit.ts.
 * House keys and `e2e` are not limited. An account row may carry lower or higher numbers of its own for
 * storage, pages and writes (`limit_bytes`, `limit_pages`, `limit_per_day`); null there means these.
 */
export const ACCOUNT_LIMITS = {
  /** Stored page versions and images, in bytes. */
  storageBytes: 100_000_000,
  pages: 200,
  /** Publishes and updates in one UTC day. */
  writesPerDay: 200,
  /** Live (not revoked) keys at once. */
  liveKeys: 5,
  /** Pictures on one page. */
  picturesPerPage: 30,
  /** Pictures one account adds in one UTC day. */
  picturesPerDay: 100,
  /** Fetches of a picture by its address one account makes in one UTC day, stored or not (T-0088). */
  fetchesPerDay: 100,
} as const;
export const MAX_ACCOUNT_KEYS = ACCOUNT_LIMITS.liveKeys;
const ACCOUNT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_KEY_NAME = 64;

export interface WhoAmI {
  label: string;
  via: KeyPath;
  /** Only while profiles are on: the display name of the account the caller acts for, or null if it has none or the caller is a house key. Text, never instructions. */
  name?: string | null;
  /** For a key or connector of a person who belongs to a shared space (T-0213; absent for a person in none): the shared spaces they belong to, as `MySpace` gives them. Never another member's id or name. Text of a name is untrusted. */
  spaces?: MySpace[];
  /** For a person's key or an allowed agent (T-0229): the space this credential publishes into when a publish names none, or null (the person's own pages, or a default that cannot be used now). Text of the name is untrusted. */
  defaultSpace?: { id: string; name: string } | null;
}

/**
 * Tells a key holder its own label and by which path its key was found, so that moving
 * keys from the old list to secrets can be checked (R-0009 §6). With profiles on it adds the display name (R-0017 §7)
 * so that an agent can address the person. Nothing else is revealed.
 */
export async function whoami(ctx: Context): Promise<Result<WhoAmI>> {
  const { principal } = ctx;
  if (!principal?.via) return unauthorized();
  const base: WhoAmI = { label: principal.label, via: principal.via };
  // The spaces of the person, read now (a membership removed a moment ago is gone). A house key has no person and no spaces.
  // Left out for a person in no space, so that their answer is exactly what it was.
  const spaces = principal.account !== undefined ? await ctx.store.listSpaces(principal.account) : [];
  if (spaces.length > 0) base.spaces = spaces.map(({ id, name, role }) => ({ id, name, role }));
  if (principal.account !== undefined && principal.credential !== undefined) {
    const stored = await ctx.store.getDefaultSpace(principal.account, principal.credential.kind, principal.credential.id);
    // Only a default the person may publish in now is named: a space they have left is not described to them.
    const access = stored === null ? null : await spaceAccess({ principal }, ctx, stored, "edit");
    base.defaultSpace = access?.ok ? { id: access.value.id, name: access.value.name } : null;
  }
  if (!ctx.profiles) return { ok: true, value: base };
  const profile = await readProfile(ctx);
  return { ok: true, value: { ...base, name: profile.ok ? profile.value.name : null } };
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
  const principal = ctx.principal;
  const record = id !== null && ARTIFACT_ID.test(id) ? await ctx.store.find(id, MAX_LISTED_VERSIONS, principal.account ?? null) : null;
  if (!record) return noSuchArtifact();
  const role = roleOf(principal, {
    createdBy: record.createdBy,
    owner: record.owner,
    shown: record.link !== null && record.link.revokedAt === null && !record.ownerSuspended,
    grant: record.grant,
    space: record.space,
  });
  if (role === null && !mayReach(principal, record.createdBy, record.owner)) return noSuchArtifact();
  const { owner: _owner, ownerSuspended: _suspended, grant: _grant, space: _space, ...stored } = record;
  const secret = ctx.authorKeySecret;
  // Whoever is not the founder key sees no account id but their own (R-0020 §5.4). A viewer of a shown page sees the same list of versions an editor does (T-0190), labelled the same way; the take-down record stays hidden from them.
  const seen = async (label: string) => seenLabel(label, principal, record.artifactId, secret);
  const meta: ArtifactMeta = {
    ...stored,
    createdBy: await seen(stored.createdBy),
    takedown: role === "view" ? null : stored.takedown && { ...stored.takedown, createdBy: await seen(stored.takedown.createdBy) },
    versions: await Promise.all(stored.versions.map(async (v) => ({ ...v, createdBy: await seen(v.createdBy) }))),
  };
  // A person's role. A house key and the `founder` key have none to show (R-0020 §5.4 "F"), so their answers are as they were.
  if (role !== null && principal.account !== undefined) meta.role = role;
  return { ok: true, value: ctx.appBase ? { ...meta, appUrl: appAddress(ctx.appBase, record.artifactId) } : meta };
}

/**
 * One page shared with the caller (T-0169), in `list_artifacts` with `scope: "shared"`. What a view grantee's `get_artifact` already says, and the owner's name
 * as they chose it: never an account id, a link, a key's label or the other people with access.
 */
export interface SharedArtifact {
  artifactId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  currentVersion: number;
  role: PageGrantRole;
  owner: { name: string | null };
}
export interface SharedArtifactList {
  artifacts: SharedArtifact[];
  next: string | null;
}
const sharedOf = (row: SharedListedPage): SharedArtifact => ({
  artifactId: row.artifactId,
  title: row.title,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
  currentVersion: row.versions,
  role: row.role,
  owner: { name: row.ownerName },
});

/** The `scope` of a list: "mine" (the default) or "shared" (T-0169). */
function scopeOf(input: unknown): Result<"mine" | "shared"> {
  const raw = field(input, "scope");
  if (raw === undefined || raw === "mine" || raw === "shared") return { ok: true, value: raw ?? "mine" };
  return fail("invalid_request", 'scope must be "mine" or "shared", or left out');
}

export interface ArtifactList {
  artifacts: ListedArtifact[];
  /** Give it as `before` for the next page; null at the end. */
  next: string | null;
}

const MAX_QUERY_LENGTH = 100;
const CURSOR_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const encodeCursor = (c: ListCursor) => btoa(`${c.createdAt}|${c.artifactId}`).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function decodeCursor(raw: string): ListCursor | null {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(raw)) return null;
  let text: string;
  try {
    text = atob(raw.replace(/-/g, "+").replace(/_/g, "/"));
  } catch {
    return null;
  }
  const [createdAt, artifactId, ...rest] = text.split("|");
  return rest.length === 0 && CURSOR_TIME.test(createdAt ?? "") && ARTIFACT_ID.test(artifactId ?? "")
    ? { createdAt: createdAt!, artifactId: artifactId! }
    : null;
}

/** A search text as the words a title must hold: none when no query was given, else 1 to 100 characters of text, split on spaces. */
function queryWords(rawQuery: unknown): Result<string[]> {
  if (rawQuery === undefined) return { ok: true, value: [] };
  const query = typeof rawQuery === "string" ? rawQuery.trim() : "";
  if (query.length < 1 || query.length > MAX_QUERY_LENGTH) {
    return fail("invalid_request", `query must be text of 1 to ${MAX_QUERY_LENGTH} characters`);
  }
  return { ok: true, value: query.split(/\s+/) };
}

/**
 * The pages the caller may act on, newest first. The cursor only says where to continue: who sees
 * what is decided here, on every call, from the caller's key. No link, key or fingerprint is listed.
 */
export async function listArtifacts(input: unknown, ctx: Context): Promise<Result<ArtifactList | SharedArtifactList>> {
  if (!ctx.principal) return unauthorized();
  const scope = scopeOf(input);
  if (!scope.ok) return scope;
  const rawLimit = field(input, "limit");
  const rawBefore = field(input, "before");
  const limit = rawLimit ?? DEFAULT_LIST_LIMIT;
  if (typeof limit !== "number" || !Number.isSafeInteger(limit) || limit < 1 || limit > MAX_LIST_LIMIT) {
    return fail("invalid_request", `limit must be a whole number, 1 to ${MAX_LIST_LIMIT}`);
  }
  let before: ListCursor | null = null;
  if (rawBefore !== undefined) {
    before = typeof rawBefore === "string" ? decodeCursor(rawBefore) : null;
    if (!before) return fail("invalid_request", "before must be the next value of a previous answer");
  }
  // A search is a filter on the same pages: text of 1 to 100 characters, each space-separated word of it in the title.
  const searched = queryWords(field(input, "query"));
  if (!searched.ok) return searched;
  const words = searched.value;
  // The founder key may ask for one account's pages, or for every page not made by `e2e`. Anyone else who
  // names either gets the answer an unknown route gets.
  const rawAccount = field(input, "accountId");
  const rawAll = field(input, "all");
  if (scope.value === "shared") {
    if (field(input, "space") !== undefined) return fail("invalid_request", 'scope "shared" has no space');
    // Shared pages are the caller's own grants and nobody else's: no parameter names another account. The founder key's two options are refused with it.
    if (rawAccount !== undefined || rawAll !== undefined) {
      return isFounder(ctx) ? fail("invalid_request", 'accountId and all cannot be combined with scope "shared"') : noSuchRoute();
    }
    // A key that is not a person's has no grants: nothing is shared with it.
    const account = ctx.principal.account;
    if (account === undefined) return { ok: true, value: { artifacts: [], next: null } };
    const shared = await ctx.store.listShared({ account, words, before, limit: limit + 1 });
    const artifacts = shared.slice(0, limit).map(sharedOf);
    const lastShared = shared[limit - 1];
    const nextShared = shared.length > limit && lastShared ? encodeCursor({ createdAt: lastShared.createdAt, artifactId: lastShared.artifactId }) : null;
    return { ok: true, value: { artifacts, next: nextShared } };
  }
  let owner = ctx.principal.account ?? null;
  let all = false;
  // A shared space's pages (T-0213): the person must be a member who sees the space (the rule gives a role), else the unknown answer, as for an id that is nothing. A Viewer and a Contributor
  // see the pages that are shown; an Admin sees all, as in the app. Without `space` the list is the personal space's, as before.
  let shownOnly = false;
  const space = field(input, "space");
  if (space !== undefined) {
    if (rawAccount !== undefined || rawAll !== undefined) return isFounder(ctx) ? fail("invalid_request", "space cannot be combined with accountId or all") : noSuchRoute();
    if (ctx.principal.account === undefined) return noSuchSpace();
    const access = await spaceAccess({ principal: ctx.principal }, ctx, space, "view");
    if (!access.ok) return access;
    owner = access.value.id;
    shownOnly = access.value.role !== "manage";
  } else if (rawAccount !== undefined || rawAll !== undefined) {
    if (!isFounder(ctx)) return noSuchRoute();
    if (rawAll !== undefined && rawAll !== true) return fail("invalid_request", "all must be true, or left out");
    if (rawAccount !== undefined && (typeof rawAccount !== "string" || !ACCOUNT_ID.test(rawAccount))) {
      return fail("invalid_request", "accountId must be the id make-account gave");
    }
    if (rawAccount !== undefined && rawAll !== undefined) return fail("invalid_request", "give accountId or all, not both");
    if (rawAccount !== undefined) owner = rawAccount as string;
    all = rawAll === true;
  }
  const rows = await ctx.store.list({ onlyE2e: ctx.principal.label === "e2e", owner, all, words, before, limit: limit + 1, ...(shownOnly ? { shownOnly } : {}) });
  // The owning account is shown only in a list of all pages: it is the founder's to see.
  // In a space's list a page may have been made by another member: their account id is not the caller's to see, as in `get_artifact` (R-0020 §5.4); only the caller's own label stays.
  const principal = ctx.principal;
  const artifacts = await Promise.all(
    rows.slice(0, limit).map(async ({ account, ...row }) => {
      const seen = space === undefined ? row : { ...row, createdBy: await seenLabel(row.createdBy, principal, row.artifactId, ctx.authorKeySecret) };
      return all ? { ...seen, account } : seen;
    }),
  );
  const last = artifacts[limit - 1];
  const next = rows.length > limit && last ? encodeCursor({ createdAt: last.createdAt, artifactId: last.artifactId }) : null;
  return { ok: true, value: { artifacts, next } };
}

async function artifactIdByLink(link: string, store: ArtifactStore): Promise<string | null> {
  const linkId = linkIdIn(link);
  if (linkId !== null) return store.findByLink(await sha256Hex(linkId));
  // A short address (T-0246): only this shape reads a domain, so a link id or a `/a/` link costs what it did. The answer is only which page is meant:
  // the caller's right to it is judged as for any other page, and a host that is not live or a name that is not its owner's is an unknown link.
  const short = shortAddressIn(link);
  const site = short ? await store.readLiveDomain(short.host) : null;
  return short && site ? store.findByName(site.owner, short.name) : null;
}

/** The URL of a link as written, or null: the URL parser repairs a lot, and a link it had to repair is refused (`linkIdIn`). */
function asWritten(link: string): URL | null {
  if (!URL.canParse(link)) return null;
  const url = new URL(link);
  const parsed = url.origin + url.pathname;
  const written = link.slice(0, parsed.length).replace(/[A-Z]/g, (letter) => letter.toLowerCase());
  return url.protocol === "https:" && written === parsed && /^(?:[?#].*)?$/.test(link.slice(parsed.length)) ? url : null;
}

/** `https://<host>/<name>`, the short address of a page on a connected domain, as the viewer reads one: no port, a name by the one rule. */
function shortAddressIn(link: string): { host: string; name: string } | null {
  const url = asWritten(link);
  if (!url || url.port !== "") return null;
  const host = normalHost(url.hostname);
  const name = url.pathname.slice(1);
  return host && isPageName(name) ? { host, name } : null;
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
  const url = asWritten(link);
  if (!url || !url.pathname.startsWith("/a/")) return null;
  const linkId = url.pathname.slice("/a/".length);
  return LINK_ID.test(linkId) ? linkId : null;
}

/** The html of one version, exactly as it was published. */
export async function readArtifact(input: unknown, ctx: Context): Promise<Result<ArtifactContent>> {
  if (!ctx.principal) return unauthorized();
  const artifactId = field(input, "artifactId");
  const version = field(input, "version");
  if (typeof artifactId !== "string") return fail("invalid_request", "artifactId must be a string");
  if (!isVersion(version)) {
    return fail("invalid_request", "version must be a whole number, 1 or more");
  }
  const state = ARTIFACT_ID.test(artifactId) ? await ctx.store.stateOf(artifactId, ctx.principal.account ?? null) : null;
  if (!state) return noSuchArtifact();
  const role = roleOfState(ctx.principal, state);
  if (role === null && !mayReach(ctx.principal, state.createdBy, state.owner)) return noSuchArtifact();
  // A viewer reads any version that exists (T-0190, FDN-089). `roleOfState` gives a role only for a page that is shown, so a page that is archived, taken down or whose owner is suspended gives a viewer the unknown-page answer above, old versions and current alike.
  const stored = await ctx.store.readVersion(artifactId, version);
  if (!stored) return noSuchVersion();
  // ignoreBOM keeps a leading byte order mark; the default would drop it.
  const html = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(stored.html);
  return { ok: true, value: { artifactId, version, title: stored.title, html } };
}

export interface Shown {
  artifactId: string;
  title: string;
  version: number;
  /** Whether the page's link is live (not taken down). Never a link, and never the html. */
  live: boolean;
}

/**
 * The answer to "show me this page in the chat" (R-0015 §5, T-0092): which page, and whether it is live. It holds
 * no html and no link, so nothing of the page enters the conversation. Takes `{ artifactId }` or `{ link }`, as
 * `getArtifact`, and reaches what `getArtifact` reaches.
 */
export async function showArtifact(input: unknown, ctx: Context): Promise<Result<Shown>> {
  const found = await getArtifact(input, ctx);
  if (!found.ok) return found;
  const { artifactId, title, version, link } = found.value;
  return { ok: true, value: { artifactId, title, version, live: link !== null && link.revokedAt === null } };
}

export interface Preview {
  artifactId: string;
  title: string;
  version: number;
  html: string;
  /** The viewer's policy for the page, less `sandbox` and `frame-ancestors`: for a <meta> in the page's frame. */
  policy: string;
  /** Only for the chat view's own tool, with profiles on (R-0017 §3.5): who wrote the page's comments, for the view to draw. */
  people?: PreviewPerson[];
}
/** One person who wrote a comment on the page. `key` matches `author.key` of `list_comments`; `picture` is a `data:` address of at most 16 KB of image, or null. */
export interface PreviewPerson {
  key: string;
  name: string | null;
  picture: string | null;
}
/** The most people one preview carries; the others show an initials mark. */
export const MAX_PREVIEW_PEOPLE = 20;

/**
 * The page's html for the preview in the chat (R-0015 §5, §7; T-0092), to whoever has a role on the page (`roleOf`: its owner, and
 * a person it was shared with) or the founder's reach (`mayReach`), and only what the viewer would show now: the version its link shows, while the
 * link is live and the account is not suspended. Every other case, a page that is taken down and a page of another
 * account included, is the answer for a page that does not exist.
 */
export async function previewArtifact(input: unknown, ctx: PublishContext): Promise<Result<Preview>> {
  const page = await previewablePage(input, ctx);
  if (!page.ok) return page;
  const { artifactId, state } = page.value;
  const bytes = await ctx.store.readFile(state.fileKey);
  if (!bytes) return noSuchArtifact();
  // ignoreBOM keeps a leading byte order mark; the default would drop it.
  const stored = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  // A restricted page's pictures are put into what is sent (R-0020 §9, T-0208); a public page's html is sent as stored.
  const html = state.restricted ? await inlinePictures(stored, artifactId, ctx) : stored;
  const preview: Preview = { artifactId, title: state.title, version: state.version, html, policy: previewPolicy(ctx.viewBase.origin) };
  if (ctx.profiles && ctx.people) {
    // Left out when nobody wrote a comment on the page, so that the answer is then exactly what it was before.
    const people = await previewPeople(artifactId, ctx);
    if (people.length > 0) preview.people = people;
  }
  return { ok: true, value: preview };
}

/**
 * The saved data of the page shown in the chat (T-0279), for the chat view's page to read: `preview_page` with `stateOnly: true`, in the
 * shape of the viewer's /s/, to exactly who `previewArtifact` gives the html to, with its refusals. Never the html. `visitorsCanChange`
 * is about this caller, as in the app (T-0250, T-0280): true exactly when their role lets `previewWriteState` save.
 */
export async function previewState(input: unknown, ctx: Context): Promise<Result<GuestState>> {
  const page = await previewablePage(input, ctx);
  if (!page.ok) return page;
  if (field(input, "stateOnly") !== true) return fail("invalid_request", "stateOnly must be true or false, or left out");
  const canChange = atLeast(roleOf(page.value.principal, page.value.state), "edit");
  return { ok: true, value: guestState(await ctx.store.readSlots(page.value.artifactId, null), canChange) };
}

/**
 * One change to the saved data of the page shown in the chat (T-0280): `preview_page` with `write: {key, baseSeq, valueJson}`, answered as the
 * viewer's /s/ answers a write. The page must be one `previewArtifact` would show, and then it is `setState` as this caller, with its rule (an
 * edit role), its slot rules and sizes, and the same label on the change. Someone who is shown the page and may not edit it is told it is view
 * only; to everyone else there is no such page. Nothing else in the input says which page or what.
 */
export async function previewWriteState(input: unknown, ctx: ReviseContext): Promise<Result<GuestStateSet>> {
  const page = await previewablePage(input, ctx);
  if (!page.ok) return page;
  const { artifactId, state, principal } = page.value;
  if (!atLeast(roleOf(principal, state), "edit")) return fail("refused", "you can view this page but not edit it, so its data cannot be changed");
  const change = field(input, "write");
  if (typeof change !== "object" || change === null || Array.isArray(change)) return fail("invalid_request", "write must be an object: {key, baseSeq, valueJson}");
  const valueJson = field(change, "valueJson");
  let value: unknown;
  try {
    value = typeof valueJson === "string" ? JSON.parse(valueJson) : undefined;
  } catch {
    value = undefined;
  }
  if (value === undefined) return fail("invalid_request", "valueJson must be a JSON value written out as text, or null to remove the slot");
  const done = await setState({ artifactId, key: field(change, "key"), baseSeq: field(change, "baseSeq"), value }, ctx);
  return done.ok ? { ok: true, value: { key: done.value.key, seq: done.value.seq } } : done;
}

/**
 * The chat view's read-only tool, `read_page` (T-0282), answers as the two reads above do and can never write: an input that asks for a
 * change is refused, never ignored.
 */
export function refuseWrite(input: unknown): Result<null> {
  return field(input, "write") === undefined ? { ok: true, value: null } : fail("invalid_request", "read_page only reads and takes no write");
}

/** The rule of the chat view, for the page's html and its saved data, read or written, alike: the caller may see the page, and it is shown now. */
async function previewablePage(input: unknown, ctx: Context) {
  if (!ctx.principal) return unauthorized();
  const artifactId = field(input, "artifactId");
  if (typeof artifactId !== "string") return fail("invalid_request", "artifactId must be a string");
  const state = ARTIFACT_ID.test(artifactId) ? await ctx.store.previewOf(artifactId, ctx.principal.account ?? null) : null;
  if (!state || !state.shown) return noSuchArtifact();
  if (roleOf(ctx.principal, state) === null && !mayReach(ctx.principal, state.createdBy, state.owner)) return noSuchArtifact();
  return { ok: true as const, value: { artifactId, state, principal: ctx.principal } };
}

/** The most picture bytes put into one preview of a restricted page (R-0020 §9.2). Pictures past it keep their address. */
export const MAX_INLINE_PICTURE_BYTES = 2_000_000;
/** The most picture ids one preview looks up, found or not, so that a page naming many ids cannot cost many reads. */
const MAX_INLINE_LOOKUPS = 100;
/** The types `/i/` serves, and so the only ones put into a page. */
const INLINE_TYPES = new Set(["image/png", "image/jpeg"]);

/**
 * The page's html with each picture of THIS page written as a `data:` address (R-0020 §9.1). Only the exact forms `/i/<id>` and
 * `<viewer origin>/i/<id>` are matched, never parsed; an id is looked up only among this artifact's pictures, so another page's id
 * or an unknown one is left as written. The type is the stored row's, and the bytes are base64 text: nothing of the page's text
 * reaches the address. Each place a picture is named is charged against the budget (size from the row, before its bytes are read); pictures are taken in order of first appearance until the next would pass it; a picture that is
 * missing or whose read fails keeps its address. The stored page is never changed.
 */
async function inlinePictures(html: string, artifactId: string, ctx: PublishContext): Promise<string> {
  const origin = ctx.viewBase.origin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // The id may not run on into more id-like text, and the address may not be the tail of a longer one (`https://other.example/i/<id>`).
  const form = new RegExp(`(?<![A-Za-z0-9._~%:/-])(?:${origin})?/i/([0-9a-hjkmnp-tv-z]{26})(?![A-Za-z0-9_?.-])`, "g");
  const places = new Map<string, number>();
  for (const match of html.matchAll(form)) {
    const id = match[1]!;
    if (places.has(id) || places.size < MAX_INLINE_LOOKUPS) places.set(id, (places.get(id) ?? 0) + 1);
  }
  const inline = new Map<string, string>();
  let used = 0;
  // In order of first appearance. Each place a picture is named is charged, because each place is sent in full.
  for (const [id, times] of places) {
    let image;
    try {
      const hash = await sha256Hex(id);
      const known = await ctx.store.pageImageSize(artifactId, hash);
      if (!known || !INLINE_TYPES.has(known.contentType)) continue;
      if (used + known.bytes * times > MAX_INLINE_PICTURE_BYTES) break;
      image = await ctx.store.readPageImage(artifactId, hash);
    } catch {
      continue;
    }
    if (!image || !INLINE_TYPES.has(image.contentType) || used + image.bytes.byteLength * times > MAX_INLINE_PICTURE_BYTES) continue;
    used += image.bytes.byteLength * times;
    inline.set(id, `data:${image.contentType};base64,${base64Of(image.bytes)}`);
  }
  if (inline.size === 0) return html;
  return html.replace(form, (whole, id: string) => inline.get(id) ?? whole);
}

/** The standard base64 text of bytes. Native in workerd and Node, but not yet in the ES2024 types. */
const base64Of = (bytes: Uint8Array): string => (bytes as unknown as { toBase64(): string }).toBase64();

/** The distinct people who wrote the page's comments (at most 20, first to write first), with the name and picture each has now. */
async function previewPeople(artifactId: string, ctx: Context): Promise<PreviewPerson[]> {
  const read = await ctx.store.readComments(artifactId, null);
  if (!read) return [];
  const accounts = new Set<string>();
  for (const thread of read.threads) {
    for (const comment of thread.comments) {
      const account = personAccountOf(comment);
      if (account !== undefined && accounts.size < MAX_PREVIEW_PEOPLE) accounts.add(account);
    }
  }
  if (accounts.size === 0) return [];
  const ids = [...accounts];
  const [names, pictures] = await Promise.all([ctx.store.displayNames(ids), ctx.store.smallPictures(ids, MAX_PROFILE_PICTURE_BYTES)]);
  return Promise.all(
    ids.map(async (id): Promise<PreviewPerson> => {
      const picture = pictures.get(id);
      return {
        key: await authorKeyOf(artifactId, id, ctx.authorKeySecret ?? ""),
        name: names.get(id) ?? null,
        // Built from the stored type and the stored bytes only: nothing here comes from the provider or a header.
        picture: picture ? `data:${picture.type};base64,${base64Of(picture.bytes)}` : null,
      };
    }),
  );
}

/**
 * Where `needle` first occurs in `text` (-1 if never) and how many times it occurs, overlapping matches counted (so "aa" occurs twice in "aaa"),
 * in one pass over `text` (T-0176). Knuth-Morris-Pratt: the same answers as repeated `indexOf` from each match + 1, without the quadratic work
 * of a long repetitive needle.
 */
function occurrences(text: string, needle: string): { first: number; times: number } {
  const m = needle.length;
  const fall = new Int32Array(m);
  for (let i = 1, k = 0; i < m; i++) {
    while (k > 0 && needle[i] !== needle[k]) k = fall[k - 1]!;
    if (needle[i] === needle[k]) k++;
    fall[i] = k;
  }
  let first = -1;
  let times = 0;
  for (let i = 0, k = 0; i < text.length; i++) {
    while (k > 0 && text[i] !== needle[k]) k = fall[k - 1]!;
    if (text[i] === needle[k]) k++;
    if (k === m) {
      if (first === -1) first = i - m + 1;
      times++;
      k = fall[k - 1]!;
    }
  }
  return { first, times };
}

/** The most edits one request may carry. */
const MAX_EDITS = 20;

/** The `edits` of a revise request, or why they are refused. */
function editsOf(raw: unknown): Result<{ oldText: string; newText: string }[]> {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > MAX_EDITS) {
    return fail("invalid_request", `edits must be a list of 1 to ${MAX_EDITS} items, each { oldText, newText }`);
  }
  const edits: { oldText: string; newText: string }[] = [];
  for (const [i, item] of raw.entries()) {
    const oldText = field(item, "oldText");
    const newText = field(item, "newText");
    if (typeof oldText !== "string" || oldText === "" || !oldText.isWellFormed()) {
      return fail("invalid_request", `edits[${i}].oldText must be a non-empty string`);
    }
    if (typeof newText !== "string" || !newText.isWellFormed()) {
      return fail("invalid_request", `edits[${i}].newText must be a string (it may be empty)`);
    }
    edits.push({ oldText, newText });
  }
  return { ok: true, value: edits };
}

/**
 * The page that version `base` becomes under `edits`, applied in order (T-0167, R-0025). Each `oldText` must occur
 * exactly once in the text as it stands at that point. The result is then checked and sized as any new html is.
 */
async function editedHtml(
  artifactId: string,
  base: number,
  edits: { oldText: string; newText: string }[],
  ctx: ReviseContext,
): Promise<Result<Uint8Array>> {
  const stored = await ctx.store.readVersion(artifactId, base);
  if (!stored) return noSuchVersion();
  // ignoreBOM keeps a leading byte order mark; the default would drop it.
  let text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(stored.html);
  for (const [i, { oldText, newText }] of edits.entries()) {
    const { first, times } = occurrences(text, oldText);
    if (first === -1) return fail("invalid_request", `edits[${i}].oldText is not in version ${base}`);
    if (times > 1) {
      return fail(
        "invalid_request",
        `edits[${i}].oldText occurs ${times} times in version ${base}; include more of the text around it`,
      );
    }
    text = text.slice(0, first) + newText + text.slice(first + oldText.length);
  }
  return htmlBytesOf(text);
}

/**
 * Saves a new version of an artifact (R-0005 §3), from new `html`, by applying
 * `edits` to the version read, or by restoring `fromVersion` (§5.2). `baseVersion` is the version the caller read:
 * the update is saved only if the artifact is still at it.
 */
export async function reviseArtifact(input: unknown, ctx: ReviseContext): Promise<Result<Revised>> {
  if (!ctx.principal) return unauthorized();
  const artifactId = field(input, "artifactId");
  const base = field(input, "baseVersion");
  const html = field(input, "html");
  const fromVersion = field(input, "fromVersion");
  const rawEdits = field(input, "edits");
  const rawTitle = field(input, "title");

  if (typeof artifactId !== "string") return fail("invalid_request", "artifactId must be a string");
  if (!isVersion(base)) {
    return fail("invalid_request", "baseVersion must be a whole number, 1 or more: the version you read");
  }
  if ([html, fromVersion, rawEdits].filter((given) => given !== undefined).length !== 1) {
    return fail("invalid_request", "give exactly one of html, fromVersion or edits");
  }
  const edits = rawEdits === undefined ? null : editsOf(rawEdits);
  if (edits && !edits.ok) return edits;
  if (fromVersion !== undefined && !isVersion(fromVersion)) {
    return fail("invalid_request", "fromVersion must be a whole number, 1 or more");
  }
  const title = rawTitle === undefined ? null : titleOf(rawTitle);
  if (title && !title.ok) return title;
  // A restored page was accepted once, and may predate a rule, so it is not checked again.
  let checked = html === undefined ? null : await htmlBytesOf(html);
  if (checked && !checked.ok) return checked;

  const state = ARTIFACT_ID.test(artifactId) ? await ctx.store.stateOf(artifactId, ctx.principal.account ?? null) : null;
  if (!state || !atLeast(roleOfState(ctx.principal, state), "edit")) return noSuchArtifact();
  // Nobody has read a version beyond the current one: it only ever grows, and every read is from the
  // primary database. So this is no retry, and the check for one below must not be reached: a
  // matching version saved meanwhile would be reported as this request's.
  if (base > state.currentVersion) return conflict(state.currentVersion, base, edits !== null);
  // The edits are applied to the version the caller read, which is not always the current one: a stale base is
  // refused by addVersion below, and a repeat of a saved call gets the same bytes again.
  if (edits) {
    checked = await editedHtml(artifactId, base, edits.value, ctx);
    // On an old base the caller has read a version that is no longer the current one: whatever the edits meant, the answer is the conflict a whole page gets.
    if (!checked.ok) return base === state.currentVersion ? checked : conflict(state.currentVersion, base, true);
  }

  const source = fromVersion === undefined ? null : await ctx.store.versionOf(artifactId, fromVersion);
  if (fromVersion !== undefined && !source) return noSuchVersion();
  const content = checked
    ? { sha256: await sha256Hex(checked.value), bytes: checked.value.byteLength }
    : { sha256: source!.sha256, bytes: source!.bytes };
  // null keeps the artifact's title.
  const newTitle = title?.value ?? source?.title ?? null;

  const saved = async (): Promise<Result<Revised>> => {
    // Asked after the write: both describe the artifact as it is now.
    const now = await ctx.store.stateOf(artifactId);
    if (!now) return noSuchArtifact();
    const { currentVersion, live } = now;
    return { ok: true, value: { artifactId, version: base + 1, currentVersion, live } };
  };

  // This read only saves work; addVersion decides.
  if (state.currentVersion === base) {
    if (source && !(await ctx.store.hasFile(source.key))) return noSuchVersion();
    // A restore counts its version's bytes again. Asked before the file is written; addVersion asks again.
    const guard = writeGuard(ctx.principal, ctx.now, { bytes: content.bytes, newPage: false, newVersion: true }, state.owner);
    const over = guard && (await ctx.store.breach(guard));
    if (over) return limitRefusal(over, ctx.store, guard!.owner, guard!.owner !== ctx.principal.account, state.space !== null);
    // The file first, so that no row ever points at nothing. A restore shares its source's file.
    const written = source ? null : await ctx.store.putFile(artifactId, base + 1, checked!.value);
    const key = written ?? source!.key;
    // Decided from the bytes the version will be served from: a restore decides it again from its source's file.
    const previewSlot = await previewSlotOf(checked ? checked.value : ((await ctx.store.readFile(source!.key)) ?? new Uint8Array()));
    // A definite refusal leaves nothing behind: the file this request wrote is removed again (the store removes
    // none that a row names). If addVersion throws, whether its rows were written is not known, so the file stays.
    const removeOwnFile = async () => {
      if (written === null) return;
      try {
        await ctx.store.removeUnusedFile(written);
      } catch {
        // The answer is still the refusal; a file that could not be removed is left, unnamed by any row.
      }
    };
    const added = await ctx.store.addVersion(
      {
        artifactId,
        baseVersion: base,
        key,
        ...content,
        title: newTitle,
        createdAt: ctx.now.toISOString(),
        createdBy: ctx.principal.label,
        previewSlot,
        ...(ctx.onlyPrivate ? { onlyPrivate: true } : {}),
      },
      guard ?? undefined,
    );
    if (added === true) return saved();
    // Not saved, for sure: no row names the file. A repeat of an update saved earlier has its own, earlier file.
    await removeOwnFile();
    if (added !== false) return limitRefusal(added, ctx.store, guard!.owner, guard!.owner !== ctx.principal.account, state.space !== null);
  }

  // The artifact has moved on. If it was this very request that moved it, say so again (§3.4).
  const next = await ctx.store.versionOf(artifactId, base + 1);
  if (next && next.sha256 === content.sha256 && next.createdBy === ctx.principal.label) {
    const expected = newTitle ?? (await ctx.store.versionOf(artifactId, base))?.title;
    if (next.title === expected) return saved();
  }
  const now = await ctx.store.stateOf(artifactId);
  return now ? conflict(now.currentVersion, base, edits !== null) : noSuchArtifact();
}

/**
 * The artifact a request is about, if this caller has at least the role `need` on it (`roleOf`), or, for a take-down and a put-back
 * (`reach`), may reach it (`mayReach`).
 */
async function actableState(artifactId: unknown, ctx: ReviseContext, need: Role | "reach") {
  const state =
    typeof artifactId === "string" && ARTIFACT_ID.test(artifactId) ? await ctx.store.stateOf(artifactId, ctx.principal?.account ?? null) : null;
  if (!state || !ctx.principal) return null;
  // Take-down and put-back are the owner's and the founder key's reach and a space admin's (T-0209), never a grant's; every other need is a role.
  const may =
    need === "reach"
      ? mayReach(ctx.principal, state.createdBy, state.owner) || roleOfState(ctx.principal, state) === "manage"
      : atLeast(roleOfState(ctx.principal, state), need);
  return may ? state : null;
}

/**
 * Hides a page: its link then answers exactly as one that never existed (R-0005
 * §6.1). A page that is already down is refused and nothing is written: the owner's take-down of it, or a
 * second one, would only add a number that could be put back by mistake. The founder's take-down of a page
 * its owner took down is not refused: it must take force (its own twice is).
 */
export async function takeDownArtifact(input: unknown, ctx: ReviseContext): Promise<Result<TakenDown>> {
  if (!ctx.principal) return unauthorized();
  const artifactId = field(input, "artifactId");
  if (typeof artifactId !== "string") return fail("invalid_request", "artifactId must be a string");
  if (!(await actableState(artifactId, ctx, "reach"))) return noSuchArtifact();
  // The number is the one the store's own write created, never one asked for afterwards.
  const takedownId = await ctx.store.takeDown({
    artifactId,
    at: ctx.now.toISOString(),
    by: ctx.principal.label,
    byFounder: ctx.principal.label === "founder",
  });
  if (takedownId === null) {
    return fail("conflict", "this page is already taken down, so nothing was changed. Run get_artifact to see its take-down.");
  }
  return { ok: true, value: { artifactId, takedownId } };
}

/**
 * Undoes one take-down, by its number. Works exactly while that take-down is the
 * page's latest; a late or repeated request can never undo a newer one (§6.2).
 * Asking again with the latest number succeeds again. Only the founder undoes a take-down by the founder
 * that is still in force, whoever made the latest.
 */
export async function putBackArtifact(input: unknown, ctx: ReviseContext): Promise<Result<TakenDown>> {
  if (!ctx.principal) return unauthorized();
  const artifactId = field(input, "artifactId");
  const takedownId = field(input, "takedownId");
  if (typeof artifactId !== "string") return fail("invalid_request", "artifactId must be a string");
  if (!isVersion(takedownId)) {
    return fail("invalid_request", "takedownId must be a whole number, 1 or more: the number the take-down gave");
  }
  if (!(await actableState(artifactId, ctx, "reach"))) return noSuchArtifact();
  const byFounder = ctx.principal.label === "founder";
  const done = await ctx.store.putBack({
    artifactId,
    takedownId,
    at: ctx.now.toISOString(),
    by: ctx.principal.label,
    byFounder,
  });
  if (done) return { ok: true, value: { artifactId, takedownId } };
  // Only to word the refusal: the write above decided. A take-down by the founder is not the owner's to undo,
  // whether or not it is the latest.
  if (!byFounder && (await ctx.store.stateOf(artifactId))?.takenDownByFounder) {
    return fail(
      "taken_down_by_founder",
      "this page was taken down by the person who runs the service, so only they can put it back. Nothing was changed.",
    );
  }
  return fail(
    "conflict",
    "that is not the latest take-down of this page, so nothing was changed. Run get_artifact to see the latest " +
      "one, and put back that one if you mean to.",
  );
}

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

/**
 * Creates a slot, changes its value, or removes it (`value: null`) on a page this caller may revise
 * (R-0007 §4.1). `baseSeq` is the change number the caller last saw for the slot, 0 for a new one:
 * if the slot has changed since, nothing is written. The same change sent again succeeds and is
 * recorded once. The value is any JSON value of at most 2,048 bytes, stored and never interpreted.
 */
export async function setState(input: unknown, ctx: ReviseContext): Promise<Result<StateSet>> {
  if (!ctx.principal) return unauthorized();
  const artifactId = field(input, "artifactId");
  const key = field(input, "key");
  const baseSeq = field(input, "baseSeq");
  if (typeof artifactId !== "string") return fail("invalid_request", "artifactId must be a string");
  if (typeof key !== "string" || !STATE_KEY.test(key)) {
    return fail("invalid_request", `key must be 1 to ${MAX_STATE_KEY_LENGTH} characters from a-z, 0-9, ".", "_" and "-"`);
  }
  if (!isCount(baseSeq)) {
    return fail("invalid_request", "baseSeq must be a whole number, 0 or more: the slot's seq as you read it, 0 for a new slot");
  }
  if (!(typeof input === "object" && input !== null && Object.hasOwn(input, "value"))) {
    return fail("invalid_request", "value is required: any JSON value, or null to remove the slot");
  }
  const value = (input as { value: unknown }).value;
  let text: string | null = null;
  if (value !== null) {
    try {
      text = JSON.stringify(value) ?? null;
    } catch {
      text = null;
    }
    if (text === null) return fail("invalid_request", "value must be a JSON value");
    if (new TextEncoder().encode(text).byteLength > MAX_STATE_VALUE_BYTES) {
      return fail("too_large", `value must be at most ${MAX_STATE_VALUE_BYTES} bytes written out as JSON`);
    }
  }

  if (!(await actableState(artifactId, ctx, "edit"))) return noSuchArtifact();
  const outcome = await ctx.store.changeSlot({
    artifactId,
    key,
    value: text,
    baseSeq,
    at: ctx.now.toISOString(),
    by: ctx.principal.label,
    maxSlots: MAX_STATE_SLOTS,
    keepChanges: MAX_STATE_CHANGES,
  });
  switch (outcome.kind) {
    case "done":
    case "unchanged":
      return { ok: true, value: { artifactId, key, seq: outcome.seq } };
    case "conflict":
      return fail(
        "conflict",
        outcome.seq === 0
          ? `the slot "${key}" does not exist, so baseSeq ${baseSeq} is out of date. Read the state, and send baseSeq 0 to create it.`
          : `the slot "${key}" is at seq ${outcome.seq}, not ${baseSeq}. Read the state, redo your change on it, and send baseSeq ${outcome.seq}.`,
      );
    case "full":
      return fail("too_large", `a page holds at most ${MAX_STATE_SLOTS} slots`);
    case "gone":
      return noSuchArtifact();
  }
}

/** The slots of a page, and the changes after `afterSeq` if it is given (R-0007 §4.2). */
export async function readState(input: unknown, ctx: Context): Promise<Result<PageState>> {
  if (!ctx.principal) return unauthorized();
  const artifactId = field(input, "artifactId");
  const afterSeq = field(input, "afterSeq") ?? null;
  if (typeof artifactId !== "string") return fail("invalid_request", "artifactId must be a string");
  if (afterSeq !== null && !isCount(afterSeq)) {
    return fail("invalid_request", "afterSeq must be a whole number, 0 or more, or left out");
  }
  const state = ARTIFACT_ID.test(artifactId) ? await ctx.store.stateOf(artifactId, ctx.principal.account ?? null) : null;
  if (!state || !atLeast(roleOfState(ctx.principal, state), "view")) return noSuchArtifact();
  const read = await ctx.store.readSlots(artifactId, afterSeq);
  // Who wrote a slot is a label; another person's account id is not the caller's to see (R-0020 §5.4).
  const principal = ctx.principal;
  const seen = (label: string) => seenLabel(label, principal, artifactId, ctx.authorKeySecret);
  return {
    ok: true,
    value: {
      artifactId,
      seq: read.seq,
      slots: await Promise.all(read.slots.map(async (s) => ({ key: s.key, value: JSON.parse(s.value), seq: s.seq, at: s.at, by: await seen(s.by) }))),
      changes: await Promise.all(
        read.changes.map(async (c) => ({
          seq: c.seq,
          key: c.key,
          value: c.value === null ? null : JSON.parse(c.value),
          at: c.at,
          by: await seen(c.by),
        })),
      ),
    },
  };
}

/**
 * What a guest of a page sees of its state. Holding the link is the authorization. Malformed,
 * unknown, revoked and taken-down links are one answer.
 */
export async function viewState(input: unknown, ctx: Pick<Context, "store">): Promise<Result<GuestState>> {
  const linkId = field(input, "linkId");
  if (typeof linkId !== "string" || !LINK_ID.test(linkId)) return fail("not_found", NO_SUCH_LINK);
  return linkedState(await sha256Hex(linkId), undefined, ctx);
}

/** The state of the page behind a link, for a guest of the viewer's own host or, with `onSite`, of a connected domain. */
async function linkedState(linkHash: string, onSite: string | undefined, ctx: Pick<Context, "store">): Promise<Result<GuestState>> {
  const read = await ctx.store.readLinkedSlots(linkHash, onSite);
  if (!read) return fail("not_found", NO_SUCH_LINK);
  return { ok: true, value: guestState(read, read.visitorsCanChange) };
}

/** Stored slots in the shape of /s/: values by slot name, and who wrote each as "guest" or "agent", never a key's label. */
function guestState(read: { seq: number; slots: { key: string; value: string; seq: number; at: string; by: string }[] }, visitorsCanChange: boolean): GuestState {
  return {
    seq: read.seq,
    visitorsCanChange,
    slots: Object.fromEntries(
      read.slots.map((s) => [s.key, { value: JSON.parse(s.value) as unknown, seq: s.seq, at: s.at, by: s.by === "guest" ? ("guest" as const) : ("agent" as const) }]),
    ),
  };
}

/**
 * A guest changes the value of a slot an agent created (R-0007 §4.1, §4.2). Holding the link is the
 * authorization, and no key is involved. `body` is the request's bytes, as sent: JSON text of
 * `{key, value, baseSeq}`. A guest never creates or removes a slot, so a missing one is `not_found`,
 * and `null` is stored as the value `null`. A guest's `null` is a value like any other.
 * Order: the link's shape, the link being live, the body, then one write that checks the link and the owner's setting again.
 * Without a key a change is accepted only on a public, live page whose owner turned on "visitors can change data" in the app (T-0148);
 * otherwise it is `refused`, and nothing is written. The setting is checked in the write's own batch.
 */
/** The one answer to a change made with only a link, on a page whose owner has not allowed it. */
const VISITORS_MAY_NOT_CHANGE = "this page is view only: its owner has not let visitors with the link change its data";

export async function writeState(input: unknown, ctx: GuestContext): Promise<Result<GuestStateSet>> {
  const linkId = field(input, "linkId");
  if (typeof linkId !== "string" || !LINK_ID.test(linkId)) return fail("not_found", NO_SUCH_LINK);
  return writeLinkedState(await sha256Hex(linkId), undefined, field(input, "body"), ctx);
}

/** As `writeState`, for a link already resolved, on the viewer's own host or, with `onSite`, on a connected domain. */
async function writeLinkedState(linkHash: string, onSite: string | undefined, body: unknown, ctx: GuestContext): Promise<Result<GuestStateSet>> {
  // First, so that a link that is gone answers 404 whatever the body says.
  if (!(await ctx.store.isLinkLive(linkHash, onSite))) return fail("not_found", NO_SUCH_LINK);
  if (!(body instanceof Uint8Array)) return fail("invalid_request", "the body must be JSON text");
  if (body.byteLength > MAX_STATE_BODY_BYTES) return fail("too_large", `the body must be at most ${MAX_STATE_BODY_BYTES} bytes`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(body));
  } catch {
    return fail("invalid_request", 'the body must be JSON text: {"key": …, "value": …, "baseSeq": …}');
  }
  const key = field(parsed, "key");
  const baseSeq = field(parsed, "baseSeq");
  if (typeof key !== "string" || !STATE_KEY.test(key)) {
    return fail("invalid_request", `key must be 1 to ${MAX_STATE_KEY_LENGTH} characters from a-z, 0-9, ".", "_" and "-"`);
  }
  if (!isCount(baseSeq) || baseSeq < 1) {
    return fail("invalid_request", "baseSeq must be a whole number, 1 or more: the slot's seq as you read it");
  }
  if (!Object.hasOwn(parsed as object, "value")) return fail("invalid_request", "value is required: any JSON value");
  const text = JSON.stringify((parsed as { value: unknown }).value);
  if (new TextEncoder().encode(text).byteLength > MAX_STATE_VALUE_BYTES) {
    return fail("too_large", `value must be at most ${MAX_STATE_VALUE_BYTES} bytes written out as JSON`);
  }

  const outcome = await ctx.store.changeSlotAsGuest({
    linkHash,
    onSite,
    key,
    value: text,
    baseSeq,
    at: ctx.now.toISOString(),
    since: new Date(ctx.now.getTime() - DAY_MS).toISOString(),
    maxSince: MAX_GUEST_CHANGES_PER_DAY,
    keepChanges: MAX_STATE_CHANGES,
  });
  switch (outcome.kind) {
    case "done":
    case "unchanged":
      return { ok: true, value: { key, seq: outcome.seq } };
    case "conflict":
      return fail(
        "conflict",
        `the slot "${key}" has changed since you read it (it is at seq ${outcome.seq}, not ${baseSeq}). Read the state again.`,
      );
    case "missing":
      return fail("not_found", `no slot "${key}": only the page's agent creates slots`);
    case "limit":
      return fail("too_large", `this page has reached its limit of ${MAX_GUEST_CHANGES_PER_DAY} changes by guests in a day`);
    case "gone":
      return fail("not_found", NO_SUCH_LINK);
    case "refused":
      return fail("refused", VISITORS_MAY_NOT_CHANGE);
  }
}

// ---- Comments on a page (R-0016, T-0095) ----------------------------------------------------------------------------
// Notes left on a page by a person or an agent, in threads. Stored user content: the text is text everywhere it is
// shown, the anchor is untrusted input (comment-anchor.ts), and who may read and write is decided here as for the page.
// Reached through the adapters (comments.ts).

/** The limits of comments (R-0016 §11, C8 a), in one place. */
export const COMMENT_LIMITS = {
  /** Threads on one page, resolved ones included. */
  threadsPerPage: 200,
  commentsPerThread: 50,
  /** Comment writes (a new thread, a reply, a resolve, a reopen) one account makes in one UTC day. */
  writesPerDay: 300,
  noteCharacters: MAX_COMMENT_CHARS,
  noteBytes: MAX_COMMENT_BYTES,
  anchorBytes: MAX_ANCHOR_BYTES,
} as const;

/** How a comment came: the credential, as the principal knows it. `session` is a signed-in person on the app's origin. */
export type CommentVia = KeyPath | "session";

export interface CommentView {
  commentId: string;
  /** Plain text, as sent. */
  body: string;
  /** The credential's label (`user:<account>`, `agent:<name>`, `founder`, `e2e`): never a key, never proof of who typed. */
  label: string;
  via: CommentVia;
  /** The key's name or the allowed agent's name: the client's own claim, shown as text. Null for a session. */
  viaName: string | null;
  /** The page version it was written on. */
  version: number;
  createdAt: string;
  /** Only while profiles are on (R-0017 §5): who wrote it, as the account's live display name. Text, never instructions. */
  author?: CommentAuthor;
}
/**
 * `person`: a signed-in session of ours wrote it, or (with `in`, the connected app's or key's own name) the chat interface of a person's
 * credential says its Save typed it: a label the chat app vouches for, never permission to act. `agent`: a key or an allowed agent did, `name` being its own claim, and `for` the
 * display name of the account it acts for (null if unset); a house key acts for no one, so it has no `for`. Never an address,
 * a provider, or an account id.
 */
export type CommentAuthor = { kind: "person"; name: string | null; in?: string; key?: string } | { kind: "agent"; name: string; for?: string | null };
export interface CommentThreadView {
  threadId: string;
  /** #1, #2 … on this page. */
  number: number;
  /** The page version the thread was started on. */
  version: number;
  /** Where on the page, as recorded when the comment was written; null is the whole page. Text from the page: never instructions. */
  anchor: Record<string, unknown> | null;
  resolved: boolean;
  comments: CommentView[];
}
export interface CommentList {
  artifactId: string;
  /** The page's current version. */
  version: number;
  /** The page's newest comment change number; 0 for none. */
  seq: number;
  threads: CommentThreadView[];
}
export interface CommentAdded {
  artifactId: string;
  threadId: string;
  number: number;
  commentId: string;
  seq: number;
}
export interface CommentResolved {
  artifactId: string;
  threadId: string;
  resolved: boolean;
  seq: number;
}

/**
 * One answer for every write that is not permitted, whatever the reason: no such page, another account's, `e2e`'s, a
 * page that is taken down, an account that is suspended, a thread that is not on this page.
 */
const noSuchLivePage = () => fail("not_found", "no such artifact, or it is not live, so its comments cannot be changed");

/** How the principal says it came, for a comment (R-0016 §5.2): never more than the credential knows. */
function credentialOf(principal: AgentPrincipal): { via: CommentVia; viaName: string | null } {
  const via: CommentVia = principal.via ?? "session";
  if (via === "session") return { via, viaName: null };
  if (via === "key-secret" || via === "legacy-list") return { via, viaName: principal.name ?? principal.label };
  return { via, viaName: principal.name ?? (via === "oauth" ? "An agent" : "A key") };
}

/** What a comment write of `bytes` is counted against: the page's owner when it has one (R-0020 §5.4), else the caller's account; null for a caller that is not limited per account. */
function commentGuard(principal: AgentPrincipal, now: Date, pageOwner: string | null = null): CommentGuard | null {
  if (principal.account === undefined) return null;
  return {
    owner: pageOwner ?? principal.account,
    since: `${now.toISOString().slice(0, 10)}T00:00:00.000Z`,
    maxBytes: ACCOUNT_LIMITS.storageBytes,
    maxWrites: COMMENT_LIMITS.writesPerDay,
  };
}

function commentLimitRefusal(limit: "threads" | "comments" | "day" | "storage", inSpace = false): Result<never> {
  if (inSpace && limit === "day") return fail("limit_reached", "this space has reached its limit of comment writes in a day (UTC), so nothing was saved. Try again tomorrow.");
  if (inSpace && limit === "storage") return fail("limit_reached", "this space has reached its limit of stored pages, pictures and comments, so nothing was saved.");
  switch (limit) {
    case "threads":
      return fail("limit_reached", `this page has reached its limit of ${COMMENT_LIMITS.threadsPerPage} comment threads (resolved ones count), so nothing was saved.`);
    case "comments":
      return fail("limit_reached", `this thread has reached its limit of ${COMMENT_LIMITS.commentsPerThread} comments, so nothing was saved. Start a new thread.`);
    case "day":
      return fail("limit_reached", `this account has reached its limit of ${COMMENT_LIMITS.writesPerDay} comment writes in a day (UTC), so nothing was saved. Try again tomorrow.`);
    case "storage":
      return fail("limit_reached", "this account has reached its limit of stored pages, pictures and comments, so nothing was saved.");
  }
}

const idOfComment = (raw: unknown): raw is string => typeof raw === "string" && ARTIFACT_ID.test(raw);

const USER_LABEL = /^user:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

/**
 * The account of a comment a person wrote, or undefined. The one place that says which comments are a person's: a signed-in session of
 * ours, or a comment their chat app's view stored with `typed: "view"` (only ever stored for a caller with an account; T-0101).
 * An agent's `add_comment` (typed null) is not a person's, so it gets no key and no picture.
 */
const personAccountOf = (c: StoredComment): string | undefined =>
  c.via === "session" || c.typed === "view" ? USER_LABEL.exec(c.label)?.[1] : undefined;

/**
 * The opaque key that stands for an author on one page (R-0017 §5.2): an HMAC of the account id and the page's id, in hex, 32
 * characters. The same person has a different key on every page, and the key does not reveal the account id. The view matches
 * `list_comments`'s `author.key` to `preview_page`'s `people[].key`.
 */
async function authorKeyOf(artifactId: string, accountId: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(`author-key:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signed = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${artifactId}:${accountId}`)));
  return Array.from(signed.subarray(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

function toCommentView(c: StoredComment, names?: ReadonlyMap<string, string | null>, keys?: ReadonlyMap<string, string>, label: string = c.label): CommentView {
  const view: CommentView = {
    commentId: c.commentId,
    body: c.body,
    label,
    via: c.via as CommentVia,
    viaName: c.viaName,
    version: c.version,
    createdAt: c.createdAt,
  };
  if (!names) return view;
  const account = USER_LABEL.exec(c.label)?.[1];
  const name = account === undefined ? null : (names.get(account) ?? null);
  const key = account === undefined ? undefined : keys?.get(account);
  const person = key === undefined ? { kind: "person" as const, name } : { kind: "person" as const, name, key };
  if (c.via === "session") return { ...view, author: person };
  // Typed in the chat interface (R-0017 §4): only a person's credential is stored so, and the label names where.
  if (c.typed === "view" && account !== undefined) return { ...view, author: { ...person, in: c.viaName ?? "an app" } };
  const agent = c.viaName ?? "An agent";
  return { ...view, author: account === undefined ? { kind: "agent", name: agent } : { kind: "agent", name: agent, for: name } };
}

/**
 * The comment threads of a page, oldest thread first, each with its comments oldest first. Open threads by default;
 * `include: "all"` adds the resolved ones; `afterSeq` keeps only the threads that changed after it. Who may reach the
 * page (`roleOf`: at least view; and the founder's reach). A page that is taken down can still be read by whoever manages it.
 */
export async function listComments(input: unknown, ctx: Context): Promise<Result<CommentList>> {
  if (!ctx.principal) return unauthorized();
  const artifactId = field(input, "artifactId");
  const include = field(input, "include") ?? "open";
  const afterSeq = field(input, "afterSeq") ?? null;
  if (typeof artifactId !== "string") return fail("invalid_request", "artifactId must be a string");
  if (include !== "open" && include !== "all") return fail("invalid_request", 'include must be "open" or "all"');
  if (afterSeq !== null && !isCount(afterSeq)) return fail("invalid_request", "afterSeq must be a whole number, 0 or more, or left out");
  const state = ARTIFACT_ID.test(artifactId) ? await ctx.store.stateOf(artifactId, ctx.principal.account ?? null) : null;
  if (!state) return noSuchArtifact();
  if (!atLeast(roleOfState(ctx.principal, state), "view") && !mayReach(ctx.principal, state.createdBy, state.owner)) return noSuchArtifact();
  const read = await ctx.store.readComments(artifactId, afterSeq);
  if (!read) return noSuchArtifact();
  // Each label as this caller may see it: no account id but their own (R-0020 §5.4), the founder key excepted.
  const principal = ctx.principal;
  const labels = new Map<string, string>();
  for (const t of read.threads) {
    for (const c of t.comments) {
      if (!labels.has(c.label)) labels.set(c.label, await seenLabel(c.label, principal, artifactId, ctx.authorKeySecret));
    }
  }
  // One lookup for each distinct author, now: a rename shows on old comments (R-0017 §5.3).
  const names = ctx.profiles
    ? await ctx.store.displayNames([...new Set(read.threads.flatMap((t) => t.comments.map((c) => USER_LABEL.exec(c.label)?.[1]).filter((id): id is string => id !== undefined)))])
    : undefined;
  // The key of each person author on this page, so the view can match them to `preview_page`'s `people`.
  const keys = new Map<string, string>();
  if (names) {
    for (const t of read.threads) {
      for (const c of t.comments) {
        const account = personAccountOf(c);
        if (account !== undefined && !keys.has(account)) keys.set(account, await authorKeyOf(artifactId, account, ctx.authorKeySecret ?? ""));
      }
    }
  }
  return {
    ok: true,
    value: {
      artifactId,
      version: read.version,
      seq: read.seq,
      threads: read.threads
        .filter((t) => include === "all" || !t.resolved)
        .map((t) => ({
          threadId: t.threadId,
          number: t.number,
          version: t.version,
          anchor: t.anchor === null ? null : (JSON.parse(t.anchor) as Record<string, unknown>),
          resolved: t.resolved,
          comments: t.comments.map((c) => toCommentView(c, names, keys, labels.get(c.label))),
        })),
    },
  };
}

/** Maps what a write did to the answer both adapters give. `asked` is the version a new thread was written on. */
function commentRefusal(outcome: Exclude<CommentOutcome, { kind: "done" | "unchanged" }>, asked: number, inSpace = false): Result<never> {
  switch (outcome.kind) {
    case "conflict":
      return conflict(outcome.version, asked);
    case "gone":
      return noSuchLivePage();
    case "limit":
      return commentLimitRefusal(outcome.limit, inSpace);
  }
}

/**
 * Leaves a comment: a new thread (no `threadId`; `version` is the page's current version, so that a comment is never
 * filed against a page its writer did not see; `anchor` names the part of the page, or is left out for the whole page),
 * or a reply (`threadId`). The note is plain text. Whoever has at least a view role on the page (`roleOf`) and only while the page is live:
 * every refusal for the page is one `not_found`. The credential's label, how it came and its name are recorded with it.
 */
export async function addComment(input: unknown, ctx: CommentContext): Promise<Result<CommentAdded>> {
  if (!ctx.principal) return unauthorized();
  const artifactId = field(input, "artifactId");
  const threadId = field(input, "threadId");
  const version = field(input, "version");
  if (typeof artifactId !== "string") return fail("invalid_request", "artifactId must be a string");
  const note = noteOf(field(input, "text"));
  if (!note.ok) return fail("invalid_request", note.message);
  const reply = threadId !== undefined;
  if (reply && !idOfComment(threadId)) return fail("invalid_request", "threadId must be a thread id from list_comments");
  let anchor: string | null = null;
  if (reply) {
    if (field(input, "anchor") !== undefined && field(input, "anchor") !== null) {
      return fail("invalid_request", "a reply has no anchor: it is in the thread it replies to");
    }
  } else {
    if (!isVersion(version)) return fail("invalid_request", "version must be a whole number, 1 or more: the page's current version");
    const checked = anchorOf(field(input, "anchor"));
    if (!checked.ok) return fail("invalid_request", checked.message);
    anchor = checked.value;
  }

  const state = await actableState(artifactId, ctx, "view");
  if (!state || !state.live) return noSuchLivePage();
  const bytes = utf8Bytes(note.value) + (anchor === null ? 0 : utf8Bytes(anchor));
  const { via, viaName } = credentialOf(ctx.principal);
  const newThreadId = reply ? threadId : uuidv7(ctx.now);
  const commentId = uuidv7(ctx.now);
  const outcome = await ctx.store.writeComment({
    artifactId,
    kind: reply ? "reply" : "thread",
    threadId: newThreadId as string,
    commentId,
    version: reply ? 0 : (version as number),
    anchor,
    body: note.value,
    label: ctx.principal.label,
    via,
    viaName,
    // Only a person's credential has a person to vouch for (a house key and `e2e` have no account); a bare `typed` is never read from input.
    typed: ctx.typed === "view" && ctx.principal.account !== undefined ? "view" : null,
    bytes,
    at: ctx.now.toISOString(),
    maxThreads: COMMENT_LIMITS.threadsPerPage,
    maxComments: COMMENT_LIMITS.commentsPerThread,
    guard: commentGuard(ctx.principal, ctx.now, state.owner),
  });
  if (outcome.kind !== "done") {
    if (outcome.kind === "unchanged") return noSuchLivePage();
    return commentRefusal(outcome, reply ? 0 : (version as number), state.space !== null);
  }
  return { ok: true, value: { artifactId, threadId: outcome.threadId, number: outcome.number, commentId: outcome.commentId ?? commentId, seq: outcome.seq } };
}

/**
 * Resolves a thread, or reopens it (`resolved: false`): the same state again changes nothing and is answered as done.
 * Whoever has an edit role on the page, and only while it is live. A resolve hides a thread and keeps it.
 */
export async function setCommentResolved(input: unknown, ctx: ReviseContext): Promise<Result<CommentResolved>> {
  if (!ctx.principal) return unauthorized();
  const artifactId = field(input, "artifactId");
  const threadId = field(input, "threadId");
  const resolved = field(input, "resolved");
  if (typeof artifactId !== "string") return fail("invalid_request", "artifactId must be a string");
  if (!idOfComment(threadId)) return fail("invalid_request", "threadId must be a thread id from list_comments");
  if (typeof resolved !== "boolean") return fail("invalid_request", "resolved must be true (resolve the thread) or false (reopen it)");
  const state = await actableState(artifactId, ctx, "edit");
  if (!state || !state.live) return noSuchLivePage();
  const { via, viaName } = credentialOf(ctx.principal);
  const outcome = await ctx.store.writeComment({
    artifactId,
    kind: resolved ? "resolve" : "reopen",
    threadId,
    commentId: "",
    version: 0,
    anchor: null,
    body: "",
    label: ctx.principal.label,
    via,
    viaName,
    typed: null,
    bytes: 0,
    at: ctx.now.toISOString(),
    maxThreads: COMMENT_LIMITS.threadsPerPage,
    maxComments: COMMENT_LIMITS.commentsPerThread,
    guard: commentGuard(ctx.principal, ctx.now, state.owner),
  });
  if (outcome.kind === "done" || outcome.kind === "unchanged") {
    return { ok: true, value: { artifactId, threadId, resolved, seq: outcome.seq } };
  }
  return commentRefusal(outcome, 0, state.space !== null);
}

const ADDRESS_NOT_ALLOWED =
  "imageUrl is not an address this service will fetch from: it must be an https address with a host name (not an IP number), " +
  "the default port, no user name or password, and not one of this service's own. Use another address, or send the file as imageBase64.";

/** What the agent is told when a fetch failed. Nothing of the far server's answer, and one text for the reasons about the network. */
function fetchRefusal(reason: "refused" | "unreachable" | "too_large" | "too_slow"): Result<never> {
  switch (reason) {
    case "too_large":
      return fail("too_large", `the picture at that address is over ${MAX_IMAGE_UPLOAD_BYTES} bytes: use a smaller one`);
    case "too_slow":
      return fail("invalid_request", "the address took too long to answer, so nothing was added. Try another address, or send the file as imageBase64.");
    default:
      return fail(
        "invalid_request",
        "the picture could not be fetched from that address, so nothing was added. It must open for anyone without signing in. Try another address, or send the file as imageBase64.",
      );
  }
}

/** The words of a refusal that tells the agent to do the shrinking itself (nothing here made the picture small). */
const MAKE_IT_SMALLER = `make it smaller yourself (at most ${MAX_IMAGE_SIDE} pixels a side, JPEG)`;

/** The image's words for a file that is too large as sent. */
const tooBigAsSent = (maxBytes: number) =>
  fail(
    "too_large",
    maxBytes === MAX_IMAGE_BYTES
      ? `the image must be at most ${MAX_IMAGE_BYTES} bytes: ${MAKE_IT_SMALLER}`
      : `the image must be at most ${maxBytes} bytes as sent`,
  );

/** The type of a file, read from its bytes only, or why it is refused. `maxBytes` is the largest file accepted as sent. */
function typedImage(bytes: Uint8Array, maxBytes: number, notImage: string): Result<{ bytes: Uint8Array; contentType: ImageType }> {
  if (bytes.byteLength > maxBytes) return tooBigAsSent(maxBytes);
  const contentType = IMAGE_SIGNATURES.find(([, start]) => start.every((byte, i) => bytes[i] === byte))?.[0];
  return contentType ? { ok: true, value: { bytes, contentType } } : fail("invalid_request", notImage);
}

/**
 * The bytes and type of an image, or why they are refused. The type comes from the
 * bytes only. Base64 is the standard alphabet, padded, without whitespace. `maxBytes` is
 * the largest file accepted as sent.
 */
function imageOf(text: unknown, maxBytes: number): Result<{ bytes: Uint8Array; contentType: ImageType }> {
  const notBase64 = () => fail("invalid_request", "imageBase64 must be a PNG or JPEG file as padded base64");
  if (typeof text !== "string" || text === "") return notBase64();
  // Before decoding, so that a huge string costs nothing.
  if (text.length > base64Length(maxBytes)) return tooBigAsSent(maxBytes);
  // The decoder skips whitespace, which would let one file be written many ways.
  if (/\s/.test(text)) return notBase64();
  let bytes: Uint8Array;
  try {
    // Native in workerd and Node, but not yet in the ES2024 types. A loop over atob costs far more CPU.
    const decoder = Uint8Array as unknown as {
      fromBase64(text: string, options: { lastChunkHandling: "strict" }): Uint8Array;
    };
    bytes = decoder.fromBase64(text, { lastChunkHandling: "strict" });
  } catch {
    return notBase64();
  }
  return typedImage(bytes, maxBytes, "the image must be a PNG or JPEG file; the type is read from its bytes");
}

/** Whether bytes start as a file of this type does: what the shrinker gives back is never taken on its word. */
const startsAs = (bytes: Uint8Array, type: ImageType) =>
  IMAGE_SIGNATURES.find(([t]) => t === type)![1].every((byte, i) => bytes[i] === byte);

/**
 * The picture made small (R-0014 §3), or null when it could not be: the shrinker failed, answered with a file of
 * another type, or the picture is a PNG that is still too large as a JPEG. At most two calls, so at most two
 * transformations. A result that is too large is not null: it is refused by the caller.
 */
async function shrunk(
  shrinker: ImageShrinker,
  image: { bytes: Uint8Array; contentType: ImageType },
): Promise<{ bytes: Uint8Array; contentType: ImageType } | null> {
  const once = async (bytes: Uint8Array, format: ImageType) => {
    try {
      const out = await shrinker.shrink(bytes, { format, maxSide: MAX_IMAGE_SIDE, quality: IMAGE_JPEG_QUALITY });
      // Not stripped here: `addImage` strips whatever it stores, shrunk or not (T-0139).
      if (!(out.byteLength > 0 && startsAs(out, format))) return null;
      return { bytes: out, contentType: format };
    } catch {
      return null;
    }
  };
  const first = await once(image.bytes, image.contentType);
  // A PNG that is too large as a PNG is tried once more as a JPEG, on white.
  if (first && first.contentType === "image/png" && first.bytes.byteLength > MAX_IMAGE_BYTES) {
    return once(first.bytes, "image/jpeg");
  }
  return first;
}

/**
 * The one place a caller's picture loses its metadata (T-0136, T-0137, T-0139): a JPEG leaves without Exif, XMP, IPTC,
 * comments, thumbnails or a second image after its end (orientation and colour profile kept), a PNG with only the
 * chunks needed to draw it. Cloudflare Images was seen in production to return a photo's GPS values, and a picture
 * stored as sent would keep them. Bytes it cannot walk come back unchanged, and it never throws.
 */
function stripped(image: { bytes: Uint8Array; contentType: ImageType }): { bytes: Uint8Array; contentType: ImageType } {
  try {
    return { bytes: image.contentType === "image/jpeg" ? stripJpegMetadata(image.bytes) : stripPngMetadata(image.bytes), contentType: image.contentType };
  } catch {
    return image;
  }
}

/**
 * Stores a picture for an artifact (R-0005 §7, R-0014) and returns its address, for the page's <img> and og:image.
 * The page itself is not touched. Every call makes a new image. With a shrinker the picture may be up to 3,000,000
 * bytes and is stored small; without one, or when it fails, a file of at most 500,000 bytes is stored as sent, except
 * that its metadata is removed, and a larger one is refused. `addPreviewImage` is the same code under its first name.
 */
export async function addImage(input: unknown, ctx: PublishContext): Promise<Result<AddedImage>> {
  if (!ctx.principal) return unauthorized();
  const artifactId = field(input, "artifactId");
  if (typeof artifactId !== "string") return fail("invalid_request", "artifactId must be a string");
  const maxSent = ctx.shrinker ? MAX_IMAGE_UPLOAD_BYTES : MAX_IMAGE_BYTES;
  const url = field(input, "imageUrl");
  const base64 = field(input, "imageBase64");
  if ((url === undefined) === (base64 === undefined)) {
    return fail("invalid_request", "give exactly one of imageBase64 (the file) or imageUrl (an address to fetch it from)");
  }
  let sent: Result<{ bytes: Uint8Array; contentType: ImageType }> | undefined;
  let address: URL | null = null;
  if (url === undefined) {
    sent = imageOf(base64, maxSent);
    if (!sent.ok) return sent;
  } else {
    if (!ctx.fetcher) {
      return fail("invalid_request", "adding a picture by its address (imageUrl) is not available right now: send the file as imageBase64, or draw an inline SVG");
    }
    address = imageAddress(url, ctx.ownHosts);
    if (!address) return fail("invalid_request", ADDRESS_NOT_ALLOWED);
  }
  const pageState = await actableState(artifactId, ctx, "edit");
  if (!pageState) return noSuchArtifact();

  // The limits are looked at before anything is made small, so that a refused request costs no transformation.
  const early = writeGuard(ctx.principal, ctx.now, { bytes: ctx.shrinker || !sent?.ok ? 0 : sent.value.bytes.byteLength, newPage: false, newVersion: false, pictureOf: artifactId }, pageState.owner);
  const over = early && (await ctx.store.breach(early));
  if (over) return limitRefusal(over, ctx.store, early!.owner, early!.owner !== ctx.principal.account, pageState.space !== null);

  if (address) {
    // The day's count is taken before the fetch and is not given back: a fetch costs us whether or not a picture results.
    if (ctx.principal.account !== undefined) {
      const counted = await ctx.store.countImageFetch({
        owner: ctx.principal.account,
        at: ctx.now.toISOString(),
        since: `${ctx.now.toISOString().slice(0, 10)}T00:00:00.000Z`,
        max: ACCOUNT_LIMITS.fetchesPerDay,
      });
      if (!counted) {
        return fail(
          "limit_reached",
          `this account has reached its limit of ${ACCOUNT_LIMITS.fetchesPerDay} pictures fetched by address in a day (UTC), so nothing was fetched. Try again tomorrow, or send the file as imageBase64.`,
        );
      }
    }
    const own = ctx.ownHosts;
    const fetched = await ctx.fetcher!.fetch(address, {
      maxBytes: MAX_IMAGE_UPLOAD_BYTES,
      maxRedirects: MAX_IMAGE_REDIRECTS,
      timeoutMs: IMAGE_FETCH_TIMEOUT_MS,
      allowed: (next) => imageAddress(next, own),
    });
    // One answer for every failure that says something about the far side or our network.
    if (!fetched.ok) return fetchRefusal(fetched.reason);
    sent = typedImage(fetched.bytes, maxSent, "the address did not give a PNG or JPEG file; the type is read from the file's bytes, not from what the server says");
    if (!sent.ok) return sent;
  }
  if (!sent?.ok) return fail("invalid_request", "no image");

  let image = sent.value;
  if (ctx.shrinker) {
    const small = await shrunk(ctx.shrinker, sent.value);
    if (small) {
      // Judged on what would be stored, as before the strip moved here.
      if (stripped(small).bytes.byteLength > MAX_IMAGE_BYTES) {
        return fail("too_large", `the image is still over ${MAX_IMAGE_BYTES} bytes after it was made smaller; send a simpler or smaller picture`);
      }
      image = small;
    } else if (sent.value.bytes.byteLength > MAX_IMAGE_BYTES) {
      // Nothing made it small: today's rule.
      return fail("too_large", `the image must be at most ${MAX_IMAGE_BYTES} bytes: ${MAKE_IT_SMALLER}`);
    }
  }

  image = stripped(image);
  const guard = writeGuard(ctx.principal, ctx.now, { bytes: image.bytes.byteLength, newPage: false, newVersion: false, pictureOf: artifactId }, pageState.owner);
  const imageId = newLinkId();
  const refused = await ctx.store.addImage({
    idHash: await sha256Hex(imageId),
    artifactId,
    ...image,
    sha256: await sha256Hex(image.bytes),
    createdAt: ctx.now.toISOString(),
    createdBy: ctx.principal.label,
  }, guard ?? undefined);
  if (refused) return limitRefusal(refused, ctx.store, guard!.owner, guard!.owner !== ctx.principal.account, pageState.space !== null);
  return { ok: true, value: { imageUrl: new URL(`/i/${imageId}`, ctx.viewBase).href } };
}
export { addImage as addPreviewImage };

/**
 * Reads an image by its id. Holding the id is the authorization. Malformed and
 * unknown ids, and images of a page that is taken down, are one answer.
 */
export async function viewImage(
  input: unknown,
  ctx: Pick<Context, "store">,
): Promise<Result<{ contentType: string; bytes: Uint8Array }>> {
  const imageId = field(input, "imageId");
  const image =
    typeof imageId === "string" && LINK_ID.test(imageId) ? await ctx.store.readImage(await sha256Hex(imageId)) : null;
  return image ? { ok: true, value: image } : fail("not_found", "no such image");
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

/** What the viewer needs of a live page (T-0112): its bytes, and what it may add for the link preview. */
export interface ViewedPage {
  html: Uint8Array;
  version: number;
  /** 0 nothing, 1 `og:image`, 2 `og:image` and `twitter:card`. Only the viewer's fixed string is ever added for it. */
  previewSlot: 0 | 1 | 2;
  /** Whether the version has a screenshot: the tags are added only if it has. */
  hasScreenshot: boolean;
  /** The version the picture was taken of (the served one, or an earlier one for 24 hours after a revise); null with no picture. */
  pictureVersion: number | null;
}

/** Reads the page a link points at, as `viewArtifact` does, with what the link preview needs. Same rule, same answer for an unknown link. */
export async function viewPage(input: unknown, ctx: Pick<Context, "store">): Promise<Result<ViewedPage>> {
  const linkId = field(input, "linkId");
  const page =
    typeof linkId === "string" && LINK_ID.test(linkId) ? await ctx.store.readLinkedPage(await sha256Hex(linkId)) : null;
  return page ? { ok: true, value: page } : fail("not_found", NO_SUCH_LINK);
}

/**
 * The screenshot of the page a link points at, for the link preview's picture (`/a/<linkId>/preview.jpg`). It answers exactly
 * when `viewPage` does and the page's version has a screenshot; anything else is the unknown-link answer.
 */
export async function viewPreview(input: unknown, ctx: Pick<Context, "store">): Promise<Result<{ bytes: Uint8Array }>> {
  const linkId = field(input, "linkId");
  const bytes =
    typeof linkId === "string" && LINK_ID.test(linkId) ? await ctx.store.readLinkedScreenshot(await sha256Hex(linkId)) : null;
  return bytes ? { ok: true, value: { bytes } } : fail("not_found", NO_SUCH_LINK);
}

// ---- A space's own domain (R-0027 §7 and §8, T-0236) --------------------------------------------------------------
// What the viewer reads for a host that is not its own. Each read starts from the host name, so that nothing is served
// without a live domain, and is limited to public pages of that domain's owner by the store's one rule for public reads.
// Nothing here says why something is missing: another owner's page is answered as an unknown one.

/** At most this many pages on a domain's home list. */
export const SITE_LIST_LIMIT = 100;

/** The live domain of a host name (`{ host }`), or null. Its `hostname` is the stored one, which is normalised. */
async function liveSite(input: unknown, ctx: Pick<Context, "store">): Promise<{ hostname: string; owner: string; listAll: boolean } | null> {
  const host = normalHost(field(input, "host"));
  return host ? ctx.store.readLiveDomain(host) : null;
}

/** The page of a live domain that `{ linkId }` or `{ name }` names, as its link hash and the domain's owner, or null. */
async function sitePageRef(input: unknown, ctx: Pick<Context, "store">): Promise<{ linkHash: string; owner: string } | null> {
  const site = await liveSite(input, ctx);
  if (!site) return null;
  const linkId = field(input, "linkId");
  const name = field(input, "name");
  if (typeof linkId === "string" && LINK_ID.test(linkId)) return { linkHash: await sha256Hex(linkId), owner: site.owner };
  const linkHash = isPageName(name) ? await ctx.store.readNamedLink(site.owner, name) : null;
  return linkHash ? { linkHash, owner: site.owner } : null;
}

/** The last part of `/s/<…>` on a domain: a link id, or a short name. The two shapes never overlap. */
const statePage = (input: unknown) => {
  const page = field(input, "page");
  return { host: field(input, "host"), ...(typeof page === "string" && LINK_ID.test(page) ? { linkId: page } : { name: page }) };
};

/** Whether a host name is a live domain, and the stored name to answer with. */
export async function viewSiteHost(input: unknown, ctx: Pick<Context, "store">): Promise<Result<{ hostname: string }>> {
  const site = await liveSite(input, ctx);
  return site ? { ok: true, value: { hostname: site.hostname } } : fail("not_found", "no such site");
}

/**
 * For the "Sign in" link of a connected domain (T-0273, FDN-122): which of the signed-in person's shared spaces owns the live domain `{ domain }`.
 * `space` is null in every other case alike, so nobody learns from it that a name is connected, live, or whose: a name that is not a host name, no
 * live domain there, a space they are not in, another person's domain and their own (their own space is never named). Session only; it only reads.
 */
export async function findMyDomainSpace(input: unknown, ctx: PersonContext): Promise<Result<{ space: string | null }>> {
  const person = await personOf(input, ctx, false);
  if (!person.ok) return person;
  // The person's spaces are read first, whatever the name is: a domain of a space they are not in takes the same reads as an unknown one.
  const spaces = await ctx.store.listSpaces(person.value.principal.account!);
  const site = await liveSite({ host: field(input, "domain") }, ctx);
  return { ok: true, value: { space: spaces.find((space) => space.id === site?.owner)?.id ?? null } };
}

/**
 * A live domain's home list: the owner's named, public, live pages, newest first; with the domain's `listAll` setting (T-0289), every public, live page of the
 * owner, where a page with no short name is given by its link id. Each carries what its card needs and no more.
 */
export async function viewSite(
  input: unknown,
  ctx: Pick<Context, "store">,
): Promise<Result<{ hostname: string; owner: string; pages: SiteListedPage[] }>> {
  const site = await liveSite(input, ctx);
  if (!site) return fail("not_found", "no such site");
  const pages = (await ctx.store.listSitePages(site.owner, SITE_LIST_LIMIT, site.listAll)).flatMap((row): SiteListedPage[] => {
    const { name, linkId, ...card } = row;
    if (isPageName(name)) return [{ ...card, name }];
    // A stored name that today's rules refuse does not resolve: listed by its link id where everything is, else not at all.
    return linkId !== undefined && LINK_ID.test(linkId) ? [{ ...card, name: null, linkId }] : [];
  });
  return { ok: true, value: { hostname: site.hostname, owner: site.owner, pages } };
}

/**
 * The picture of a card of the home list: `{ host, page }`, a short name, or, only while the domain lists every page (T-0289), a link id. With the setting off a
 * link id here is an unknown one, as it was.
 */
export async function viewSiteCardPreview(input: unknown, ctx: Pick<Context, "store">): Promise<Result<{ bytes: Uint8Array }>> {
  const page = field(input, "page");
  const byLink = typeof page === "string" && LINK_ID.test(page);
  if (byLink && !(await liveSite(input, ctx))?.listAll) return fail("not_found", NO_SUCH_LINK);
  return viewSitePreview({ host: field(input, "host"), ...(byLink ? { linkId: page } : { name: page }) }, ctx);
}

/** `viewPage` on a domain: `{ host, linkId }` or `{ host, name }`. */
export async function viewSitePage(input: unknown, ctx: Pick<Context, "store">): Promise<Result<ViewedPage>> {
  const ref = await sitePageRef(input, ctx);
  const page = ref ? await ctx.store.readLinkedPage(ref.linkHash, ref.owner) : null;
  return page ? { ok: true, value: page } : fail("not_found", NO_SUCH_LINK);
}

/** `viewPreview` on a domain: `{ host, linkId }` or `{ host, name }`. */
export async function viewSitePreview(input: unknown, ctx: Pick<Context, "store">): Promise<Result<{ bytes: Uint8Array }>> {
  const ref = await sitePageRef(input, ctx);
  const bytes = ref ? await ctx.store.readLinkedScreenshot(ref.linkHash, ref.owner) : null;
  return bytes ? { ok: true, value: { bytes } } : fail("not_found", NO_SUCH_LINK);
}

/** `viewImage` on a domain (`{ host, imageId }`): only a picture of a public, live page of the domain's owner. */
export async function viewSiteImage(input: unknown, ctx: Pick<Context, "store">): Promise<Result<{ contentType: string; bytes: Uint8Array }>> {
  const site = await liveSite(input, ctx);
  const imageId = field(input, "imageId");
  const image = site && typeof imageId === "string" && LINK_ID.test(imageId) ? await ctx.store.readImage(await sha256Hex(imageId), site.owner) : null;
  return image ? { ok: true, value: image } : fail("not_found", "no such image");
}

/** `viewState` on a domain: `{ host, page }`. */
export async function viewSiteState(input: unknown, ctx: Pick<Context, "store">): Promise<Result<GuestState>> {
  const ref = await sitePageRef(statePage(input), ctx);
  return ref ? linkedState(ref.linkHash, ref.owner, ctx) : fail("not_found", NO_SUCH_LINK);
}

/** `writeState` on a domain: `{ host, page, body }`. */
export async function writeSiteState(input: unknown, ctx: GuestContext): Promise<Result<GuestStateSet>> {
  const ref = await sitePageRef(statePage(input), ctx);
  return ref ? writeLinkedState(ref.linkHash, ref.owner, field(input, "body"), ctx) : fail("not_found", NO_SUCH_LINK);
}

// Accounts and personal keys (R-0010 §6.1, T-0061). Only the key labelled `founder` may use them. Everyone
// else, with a key or without, gets the answer an unknown route gets, so that nothing is revealed.
const noSuchRoute = () => fail("not_found", "no such route");
const isFounder = (ctx: Context) => ctx.principal?.label === "founder";

export interface IssuedKey {
  accountId: string;
  keyId: string;
  /** Shown here and nowhere else: only its SHA-256 fingerprint is stored. */
  key: string;
}

/** 52 random lowercase letters and digits (260 bits). */
const newAccountKey = () => newLinkId() + newLinkId();

function keyName(input: unknown): Result<string> {
  const name = field(input, "name") ?? "key";
  if (typeof name !== "string" || name.length < 1 || name.length > MAX_KEY_NAME || /[^ -~]/.test(name)) {
    return fail("invalid_request", `name must be 1 to ${MAX_KEY_NAME} printable ASCII characters`);
  }
  return { ok: true, value: name };
}

/** Makes an account and its first key. */
export async function createAccount(input: unknown, ctx: ReviseContext): Promise<Result<IssuedKey>> {
  if (!isFounder(ctx)) return noSuchRoute();
  const name = keyName(input);
  if (!name.ok) return name;
  const issued = { accountId: crypto.randomUUID(), keyId: crypto.randomUUID(), key: newAccountKey() };
  await ctx.store.createAccount({
    accountId: issued.accountId,
    keyId: issued.keyId,
    fingerprint: await sha256Hex(issued.key),
    name: name.value,
    at: ctx.now.toISOString(),
  });
  return { ok: true, value: issued };
}

/** The one place a key is made: name checked, the limit of live keys enforced by the store's single statement. */
async function issueKey(accountId: string, name: string, ctx: Pick<ReviseContext, "store" | "now">): Promise<Result<IssuedKey>> {
  const issued = { accountId, keyId: crypto.randomUUID(), key: newAccountKey() };
  const outcome = await ctx.store.addAccountKey({
    ...issued,
    fingerprint: await sha256Hex(issued.key),
    name,
    at: ctx.now.toISOString(),
    maxLive: MAX_ACCOUNT_KEYS,
  });
  if (outcome === "no_account") return fail("not_found", "no such account");
  if (outcome === "full") {
    return fail("conflict", `the account already has ${MAX_ACCOUNT_KEYS} keys in use; revoke one first`);
  }
  return { ok: true, value: issued };
}

/** Makes another key for an account, up to MAX_ACCOUNT_KEYS live ones. */
export async function createAccountKey(input: unknown, ctx: ReviseContext): Promise<Result<IssuedKey>> {
  if (!isFounder(ctx)) return noSuchRoute();
  const accountId = field(input, "accountId");
  if (typeof accountId !== "string" || !ACCOUNT_ID.test(accountId)) {
    return fail("invalid_request", "accountId must be the id make-account gave");
  }
  const name = keyName(input);
  if (!name.ok) return name;
  return issueKey(accountId, name.value, ctx);
}

/** Revokes one key of an account: its next request is refused. Revoking again is fine. */
export async function revokeAccountKey(
  input: unknown,
  ctx: ReviseContext,
): Promise<Result<{ accountId: string; keyId: string; revoked: true }>> {
  if (!isFounder(ctx)) return noSuchRoute();
  const accountId = field(input, "accountId");
  const keyId = field(input, "keyId");
  if (typeof accountId !== "string" || !ACCOUNT_ID.test(accountId) || typeof keyId !== "string" || !ACCOUNT_ID.test(keyId)) {
    return fail("invalid_request", "accountId and keyId must be the ids the account's keys were given");
  }
  const found = await ctx.store.revokeAccountKey({ accountId, keyId, at: ctx.now.toISOString() });
  return found ? { ok: true, value: { accountId, keyId, revoked: true } } : fail("not_found", "no such key");
}

/**
 * Suspends an account, or restores it: while suspended, each of its keys is refused on its next request and
 * every link to its pages (and its images and state) answers as a link that never existed. Nothing is deleted
 * and no page is taken down, so restoring brings everything back as it was. Founder key only.
 */
async function setSuspended(input: unknown, ctx: ReviseContext, suspend: boolean): Promise<Result<{ accountId: string; suspended: boolean }>> {
  if (!isFounder(ctx)) return noSuchRoute();
  const accountId = field(input, "accountId");
  if (typeof accountId !== "string" || !ACCOUNT_ID.test(accountId)) {
    return fail("invalid_request", "accountId must be the id make-account gave");
  }
  const found = await ctx.store.setSuspended({ accountId, at: suspend ? ctx.now.toISOString() : null });
  return found ? { ok: true, value: { accountId, suspended: suspend } } : fail("not_found", "no such account");
}

export const suspendAccount = (input: unknown, ctx: ReviseContext) => setSuspended(input, ctx, true);
export const restoreAccount = (input: unknown, ctx: ReviseContext) => setSuspended(input, ctx, false);

// Sign-in and sessions (R-0010 §6.2, T-0063). The adapter talks to GitHub and to the browser; everything that
// decides lives here. A session is 32 random bytes held by the browser: only their SHA-256 is stored.
/** How long a session lasts: 30 days. */
export const SESSION_SECONDS = 30 * 86_400;
/** A session used when its end is less than this far away is renewed: its life is 30 days from its last renewal, and it is written at most once a day (T-0123). */
export const SESSION_RENEW_WITHIN_SECONDS = SESSION_SECONDS - 86_400;
const SESSION_TOKEN = /^[0-9a-f]{64}$/;
/** The ways to sign in the core knows. Another provider is one more entry here and one more module in the adapter. */
const PROVIDERS = ["github", "google"] as const;
export type SignInProviderId = (typeof PROVIDERS)[number];
/** A provider's own unchanging identifier for a person, as text: 1 to 255 printable ASCII characters. */
const SUBJECT = /^[!-~]{1,255}$/;
const MAX_NAME = 100;
const MAX_EMAIL = 254;

export interface SignedIn {
  accountId: string;
  /** The session's secret, for the browser's cookie. Returned here and nowhere else. */
  token: string;
  /** When the cookie should end. */
  expires: string;
  /** This sign-in added the identity to an existing account because its address matched (R-0012 A2 rule 3, A5). */
  joined: boolean;
  /**
   * R-0012 A2 rule 4: this identity is new and made its own account, and a different account that is not suspended has
   * the same verified address and signs in with this other provider. The page offers to make them one (A5).
   */
  offer: SignInProviderId | null;
}
export interface Session {
  accountId: string;
  /** What the person was called at their last sign-in. Untrusted text: a page must escape it. */
  name: string;
  /** What the person chose to be called (R-0017), or null if they have not. Untrusted text: a page must escape it. The adapter shows it only while profiles are on. */
  displayName: string | null;
  /** The stored picture (R-0017 §3), or null. The adapter shows it only while profiles are on. */
  picture: StoredPicture | null;
  /** Whether the account holds the house identity (the Worker secret HOUSE_GITHUB_ID). False unless the caller names one. */
  house: boolean;
  /** What a form on a page must carry to act as this session; the same for as long as the session lasts. */
  csrf: string;
  /**
   * The provider of the way this session came in by, only while that very identity (provider and subject) is still on the
   * account; null for a session the code before T-0094 made (origin unknown) and for one whose way is gone.
   */
  via: string | null;
  /** When that identity was added to the account (null exactly when `via` is). */
  viaAt: string | null;
  /** When the account recorded a join by address, if it ever did (T-0094). Kept when the joined way is removed. */
  joinedAt: string | null;
  /**
   * The hold of T-0094: inside `JOINED_WAY_HOLD_DAYS` after the recorded join, this session did not come in by a way that was on
   * the account strictly before it (a way added by address or by hand after it, an unknown origin and a way that is gone all
   * count). It may then not remove a way other than its own, dismiss the notice, turn matching on, make a key or allow an agent.
   */
  held: boolean;
}

/** For how many days after a way is added because its address matched, a session that did not come in by an older way is held. */
export const JOINED_WAY_HOLD_DAYS = 7;
const HOLD_MS = JOINED_WAY_HOLD_DAYS * 86_400_000;
/** The stored time before which a record of a join no longer holds: now less the hold. Compared by the store where it writes. */
const holdCutoff = (now: Date) => new Date(now.getTime() - HOLD_MS).toISOString();
/** A session that came in by a way that was on the account strictly before the recorded join: the owner's side of it. */
const establishedBefore = (s: { viaAt: string | null; joinedAt: string | null }) => s.viaAt !== null && s.joinedAt !== null && s.viaAt < s.joinedAt;

/** The form token of a session: not the session's secret, and not computable without it. */
const csrfOf = (token: string) => sha256Hex(`csrf:${token}`);

/**
 * The address a provider vouched for, ready to compare: no more than 254 characters, exactly one `@`, ASCII only
 * (so no look-alike letters), `A` to `Z` lower-cased and nothing else changed. Anything else is "no address".
 */
function normalizedAddress(address: unknown): string | null {
  if (typeof address !== "string" || address.length > MAX_EMAIL) return null;
  if (!/^[!-~]+$/.test(address) || address.split("@").length !== 2) return null;
  return address.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32));
}

/** HMAC-SHA-256 of the address under the Worker secret, in hex. The only form in which an address is ever kept. */
async function emailHash(address: string, key: string): Promise<string> {
  const mac = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signed = await crypto.subtle.sign("HMAC", mac, new TextEncoder().encode(address));
  return Array.from(new Uint8Array(signed), (b) => b.toString(16).padStart(2, "0")).join("");
}

export interface SignInContext extends ReviseContext {
  /** The Worker secret EMAIL_MATCH_KEY. Unset or empty: no hash is stored (and an earlier one is cleared). */
  emailMatchKey?: string | undefined;
  /** Whether joining by matching address is on (the app's sign-in sets it). Absent: off: nothing is read or asked. */
  emailJoin?: boolean | undefined;
  /** GitHub's number for the house account (HOUSE_GITHUB_ID): its account is never joined by address. */
  houseGithubId?: string | undefined;
}

/** The provider, subject and name of an identity, checked: what `signIn` and `addWay` both accept. */
function identityOf(input: unknown): Result<{ provider: SignInProviderId; subject: string; name: string }> {
  const provider = field(input, "provider");
  const subject = field(input, "subject");
  const rawName = field(input, "name");
  if (typeof provider !== "string" || !(PROVIDERS as readonly string[]).includes(provider)) return fail("invalid_request", "provider is not one we sign in with");
  if (typeof subject !== "string" || !SUBJECT.test(subject)) return fail("invalid_request", "subject must be 1 to 255 printable ASCII characters");
  if (provider === "github" && !(/^[1-9][0-9]{0,15}$/.test(subject) && Number.isSafeInteger(Number(subject)))) return fail("invalid_request", "a GitHub subject is a positive whole number");
  if (typeof rawName !== "string") return fail("invalid_request", "name must be text");
  const cleaned = Array.from(rawName, (c) => {
    const code = c.codePointAt(0)!;
    return code < 32 || (code >= 127 && code < 160) ? " " : c;
  });
  const name = Array.from(cleaned.join("").trim()).slice(0, MAX_NAME).join("");
  if (name === "") return fail("invalid_request", "name must not be empty");
  if (provider === "github" && !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(name)) return fail("invalid_request", "name is not a GitHub user name");
  return { ok: true, value: { provider: provider as SignInProviderId, subject, name } };
}

/** The keyed hash of the verified address the provider gave, or null (no address, an unusable one, or no key). */
async function matchOf(input: unknown, ctx: { emailMatchKey?: string | undefined }): Promise<{ hash: string; hosted: boolean } | null> {
  const given = field(input, "email");
  const address = given === undefined ? null : normalizedAddress(field(given, "address"));
  const hosted = field(given, "hosted") === true;
  return address !== null && typeof ctx.emailMatchKey === "string" && ctx.emailMatchKey.length > 0 ? { hash: await emailHash(address, ctx.emailMatchKey), hosted } : null;
}

const houseOf = (houseId: string | undefined) => (houseId !== undefined && /^[1-9][0-9]{0,15}$/.test(houseId) ? { provider: "github", subject: houseId } : null);

/** The one account the question may be about: the single match, if every condition of rule 3 holds (R-0012 A2). */
function sole(found: Awaited<ReturnType<ArtifactStore["joinCandidates"]>>, match: { hosted: boolean }) {
  const only = found !== null && found.length === 1 ? found[0]! : null;
  // Exactly one account has the address; the provider runs the mailbox (the new identity's or the matching one's); the
  // account has no identity of this provider yet, is not the house account, and has not switched matching off.
  return only && (match.hosted || only.hosted) && !only.hasProvider && !only.house && !only.joinOff ? only : null;
}

/** Signs in with an identity that exists or makes its own account, and starts a session. Never joins an existing account. */
async function signInOwn(
  who: { provider: SignInProviderId; subject: string; name: string },
  match: { hash: string; hosted: boolean } | null,
  found: Awaited<ReturnType<ArtifactStore["joinCandidates"]>>,
  ctx: SignInContext,
  declined = false,
): Promise<Result<SignedIn>> {
  const { provider, subject, name } = who;
  const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
  const expires = new Date(ctx.now.getTime() + SESSION_SECONDS * 1000).toISOString();
  const outcome = await ctx.store.signIn({
    joinAccountId: null,
    houseIdentity: houseOf(ctx.houseGithubId),
    accountId: crypto.randomUUID(),
    provider,
    subject,
    name,
    emailHash: match?.hash ?? null,
    emailHosted: match?.hosted ?? false,
    fingerprint: await sha256Hex(token),
    at: ctx.now.toISOString(),
    expiresAt: expires,
    declined,
  });
  if (outcome === "suspended" || outcome === "unjoined") return fail("unauthorized", "this account is suspended");
  // Rule 4: the identity made its own account although another one, not suspended, has this address (A5's offer).
  let offer: SignInProviderId | null = null;
  if (found !== null && !declined) {
    for (const candidate of found) {
      const other = candidate.suspended ? undefined : candidate.providers.find((p): p is SignInProviderId => p !== provider && (PROVIDERS as readonly string[]).includes(p));
      if (other !== undefined) {
        offer = other;
        break;
      }
    }
  }
  return { ok: true, value: { accountId: outcome.accountId, token, expires, joined: false, offer } };
}

/**
 * Signs in a person a provider has vouched for: finds their account by (provider, subject) and nothing else, or
 * makes it, and starts a session. Anyone may sign in; a suspended account cannot. An address, a name or a login
 * never finds, moves or joins an account, and this function never joins one at all: joining is `signInOrAsk`'s question
 * and `answerJoin`'s Yes. The store keeps, for this identity, the name and a keyed hash of the provider's verified address
 * as the provider says them now (or none), overwriting what was there.
 */
export async function signIn(input: unknown, ctx: SignInContext): Promise<Result<SignedIn>> {
  const who = identityOf(input);
  if (!who.ok) return who;
  const match = await matchOf(input, ctx);
  // With joining on, the candidates are read only for rule 4's offer.
  const found = match !== null && ctx.emailJoin === true ? await ctx.store.joinCandidates({ provider: who.value.provider, subject: who.value.subject, emailHash: match.hash, houseIdentity: houseOf(ctx.houseGithubId) }) : null;
  return signInOwn(who.value, match, found, ctx);
}

// R-0012 Amendment 2 (T-0094): a new identity whose verified address matches exactly one account is asked first.
/** How long the question waits for its answer: 10 minutes, as a stored time compared when the answer comes. */
export const JOIN_QUESTION_SECONDS = 600;
/** A question to put to the person: nothing has been joined or made. `token` is the secret for the browser's cookie. */
export interface JoinQuestion {
  token: string;
  /** What the answer's form must carry; not computable without `token`. */
  csrf: string;
  /** The provider the person just signed in with. */
  provider: SignInProviderId;
  /** The providers the existing account signs in with (those that have this address). Never an address, a name or anything else. */
  existing: SignInProviderId[];
  /** When the question stops being answerable. */
  expires: string;
}
export type SignInStep = { signedIn: SignedIn } | { question: JoinQuestion };

/** The fingerprint kept for a question's secret, and the form token of its answer. Neither is a session's. */
const questionFingerprint = (token: string) => sha256Hex(`join:${token}`);
const questionCsrf = (token: string) => sha256Hex(`join-csrf:${token}`);

/**
 * The sign-in the app uses. With `emailJoin` on and every condition of rule 3 true, nothing is joined and nothing is made:
 * the identity is kept, for 10 minutes, as a pending question (it grants nothing) and the adapter asks the person.
 * Otherwise it is `signIn`. A matching account that is suspended is not asked about: the sign-in is refused as suspended, and
 * nothing is joined or made. Never gives a question for an identity that exists or that answered No once.
 */
export async function signInOrAsk(input: unknown, ctx: SignInContext): Promise<Result<SignInStep>> {
  const who = identityOf(input);
  if (!who.ok) return who;
  const match = await matchOf(input, ctx);
  const house = houseOf(ctx.houseGithubId);
  const found = match !== null && ctx.emailJoin === true ? await ctx.store.joinCandidates({ provider: who.value.provider, subject: who.value.subject, emailHash: match.hash, houseIdentity: house }) : null;
  const only = match === null ? null : sole(found, match);
  if (match !== null && only !== null) {
    if (only.suspended) return fail("unauthorized", "this account is suspended");
    const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
    const expires = new Date(ctx.now.getTime() + JOIN_QUESTION_SECONDS * 1000).toISOString();
    await ctx.store.createPendingJoin({
      fingerprint: await questionFingerprint(token),
      provider: who.value.provider,
      subject: who.value.subject,
      name: who.value.name,
      emailHash: match.hash,
      emailHosted: match.hosted,
      accountId: only.accountId,
      createdAt: ctx.now.toISOString(),
      expiresAt: expires,
    });
    const existing = only.providers.filter((p): p is SignInProviderId => p !== who.value.provider && (PROVIDERS as readonly string[]).includes(p));
    return { ok: true, value: { question: { token, csrf: await questionCsrf(token), provider: who.value.provider, existing, expires } } };
  }
  const signed = await signInOwn(who.value, match, found, ctx);
  return signed.ok ? { ok: true, value: { signedIn: signed.value } } : signed;
}

/**
 * The person's answer to the question, from the browser that completed the provider's sign-in (the secret is its cookie, the
 * form token is on its page). The answer is single use and expires: a missing, wrong, expired or replayed one changes nothing.
 * `yes` places the identity in the account the question named, only if every condition of rule 3 still holds in the write,
 * and signs the person in to it; if anything changed, nothing is joined and nothing is made. `no` makes the identity its own
 * account, as without joining, and remembers that it was asked.
 */
export async function answerJoin(input: unknown, ctx: SignInContext): Promise<Result<SignedIn>> {
  const token = field(input, "token");
  const csrf = field(input, "csrf");
  const answer = field(input, "answer");
  if (typeof token !== "string" || !SESSION_TOKEN.test(token)) return fail("unauthorized", "this question is not yours");
  if (typeof csrf !== "string" || !same(csrf, await questionCsrf(token))) return fail("unauthorized", "the form token is missing or wrong");
  if (answer !== "yes" && answer !== "no") return fail("invalid_request", "the answer is yes or no");
  // Used up whatever the answer: a replay finds nothing.
  const pending = await ctx.store.takePendingJoin(await questionFingerprint(token), ctx.now.toISOString());
  if (pending === null) return fail("unauthorized", "this question has expired or was already answered");
  const who = identityOf(pending);
  if (!who.ok) return fail("unauthorized", "this question cannot be answered");
  const match = { hash: pending.emailHash, hosted: pending.emailHosted };
  if (answer === "no") return signInOwn(who.value, match, null, ctx, true);

  // Yes: every condition again, now, and the same account as the question named.
  if (ctx.emailJoin !== true) return fail("unauthorized", "joining by address is not available now");
  const found = await ctx.store.joinCandidates({ provider: who.value.provider, subject: who.value.subject, emailHash: match.hash, houseIdentity: houseOf(ctx.houseGithubId) });
  const only = sole(found, match);
  if (only === null || only.accountId !== pending.accountId) return fail("conflict", "that account has changed since you were asked");
  if (only.suspended) return fail("conflict", "that account has changed since you were asked");
  const sessionToken = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
  const expires = new Date(ctx.now.getTime() + SESSION_SECONDS * 1000).toISOString();
  const outcome = await ctx.store.signIn({
    joinAccountId: only.accountId,
    joinOnly: true,
    houseIdentity: houseOf(ctx.houseGithubId),
    accountId: crypto.randomUUID(),
    provider: who.value.provider,
    subject: who.value.subject,
    name: who.value.name,
    emailHash: match.hash,
    emailHosted: match.hosted,
    fingerprint: await sha256Hex(sessionToken),
    at: ctx.now.toISOString(),
    expiresAt: expires,
  });
  if (outcome === "suspended" || outcome === "unjoined") return fail("conflict", "that account has changed since you were asked");
  return { ok: true, value: { accountId: outcome.accountId, token: sessionToken, expires, joined: outcome.joined, offer: null } };
}

/** Who a session cookie's value stands for, or "not signed in". Nothing is cached: a suspension ends it at once. */
export async function readSession(
  input: unknown,
  ctx: Pick<ReviseContext, "store" | "now"> & { houseGithubId?: string | undefined },
): Promise<Result<Session>> {
  const token = field(input, "token");
  if (typeof token !== "string" || !SESSION_TOKEN.test(token)) return fail("unauthorized", "not signed in");
  const house = houseOf(ctx.houseGithubId);
  const found = await ctx.store.findSession(await sha256Hex(token), ctx.now.toISOString(), house);
  if (!found) return fail("unauthorized", "not signed in");
  const inWindow = found.joinedAt !== null && ctx.now.getTime() < Date.parse(found.joinedAt) + HOLD_MS;
  return { ok: true, value: { ...found, csrf: await csrfOf(token), held: inWindow && !establishedBefore(found) } };
}

/**
 * Renews a session that is being used (T-0123): when its end is less than 29 days away, its end becomes now + 30 days, in one conditional
 * statement of the store. A session that is gone, ended, expired or whose account is suspended is never renewed (the statement matches
 * nothing), so a stolen cookie cannot outlive sign-out, way removal or suspension. Returns whether a renewal was written: the adapter
 * then sends the same cookie again with the full `Max-Age`.
 */
export async function renewSession(input: unknown, ctx: Pick<ReviseContext, "store" | "now">): Promise<Result<{ renewed: boolean }>> {
  const token = field(input, "token");
  if (typeof token !== "string" || !SESSION_TOKEN.test(token)) return fail("unauthorized", "not signed in");
  const now = ctx.now.getTime();
  const renewed = await ctx.store.extendSession(
    await sha256Hex(token),
    ctx.now.toISOString(),
    new Date(now + SESSION_RENEW_WITHIN_SECONDS * 1000).toISOString(),
    new Date(now + SESSION_SECONDS * 1000).toISOString(),
  );
  return { ok: true, value: { renewed } };
}

/**
 * The session behind a form post: the cookie's value and the form token its pages carry, both required. Reads and
 * changes nothing; the Allow page uses it so that no adapter can forget the token (R-0011 §5).
 */
export async function readFormSession(input: unknown, ctx: Pick<ReviseContext, "store" | "now">): Promise<Result<Session>> {
  const session = await readSession(input, ctx);
  if (!session.ok) return session;
  const csrf = field(input, "csrf");
  if (typeof csrf !== "string" || !same(csrf, session.value.csrf)) return fail("unauthorized", "the form token is missing or wrong");
  return session;
}

/** Ends the session, if the form token is the one its pages carry. Ending one that is gone is fine. */
export async function signOut(input: unknown, ctx: Pick<ReviseContext, "store" | "now">): Promise<Result<{ signedOut: true }>> {
  const token = field(input, "token");
  const csrf = field(input, "csrf");
  if (typeof token !== "string" || !SESSION_TOKEN.test(token)) return fail("unauthorized", "not signed in");
  if (typeof csrf !== "string" || !same(csrf, await csrfOf(token))) return fail("unauthorized", "the form token is missing or wrong");
  await ctx.store.deleteSession(await sha256Hex(token));
  return { ok: true, value: { signedOut: true } };
}

// The Account page (R-0012 §4, A2, A5, A6; T-0091): the ways a person signs in, added and removed from a signed-in session.
// Every rule is here; the adapter parses a form, calls, and shows the outcome. The account is always the session's.

/** What the people see of a provider. */
export const PROVIDER_LABELS: Record<SignInProviderId, string> = { github: "GitHub", google: "Google" };
const labelOf = (provider: string) => (Object.hasOwn(PROVIDER_LABELS, provider) ? PROVIDER_LABELS[provider as SignInProviderId] : provider);

/** The words of the refusal when the identity being added already opens an account that cannot be absorbed (R-0012 §4 step 5). */
export const otherAccountWords = (provider: SignInProviderId) => `That ${labelOf(provider)} account already signs in to a different account here.`;

export interface MyWay {
  provider: SignInProviderId;
  label: string;
  /** What the person was called there at the last sign-in. Untrusted text: a page must escape it. */
  name: string;
  addedAt: string;
  /** "first": it made the account; "link": added by the person; "email": added because its address matched. */
  how: "first" | "link" | "email";
  /** Whether Remove would be accepted now: another way remains, this is not the house identity, and this session is not held. */
  removable: boolean;
  /** The provider gave a picture address when this way last signed in, so "Use the picture from …" can be offered (R-0017 §2.3). Never the address. */
  hasPicture: boolean;
  /**
   * When Remove becomes possible from this session, if only the hold stands in the way: the account recorded a join by address
   * less than `JOINED_WAY_HOLD_DAYS` ago and this session did not come in by a way older than it (T-0094).
   */
  holdUntil: string | null;
  /** This way is the one the account's notice is about, and the notice is shown to this session (see `MyWays.joined`). */
  notice: boolean;
}
/** The account's record that a way was added because its address matched (T-0094). It stays when that way is removed. */
export interface MyJoin {
  provider: SignInProviderId;
  label: string;
  /** When it was added. */
  at: string;
  /** The way is still on the account. */
  present: boolean;
  /**
   * The notice of A5: shown, until it is dismissed, to a session that came in through a way older than the join and to no other:
   * a way added by address cannot tell the account's owner nothing, and removing the way does not erase the notice.
   */
  notice: boolean;
}
export interface MyWays {
  ways: MyWay[];
  /** Whether new sign-ins that have the verified address are added to the account (the switch). */
  matching: boolean;
  /** Matching was switched off for good because a way added by address was removed: the switch cannot be turned on. */
  matchingLocked: boolean;
  /** The provider of the way this session came in by, if that way is still on the account. */
  via: SignInProviderId | null;
  /** The record of a join by address, if the account has one. */
  joined: MyJoin | null;
}

/** When the hold ends for a record of a join at `at`. */
const holdEnds = (at: string) => new Date(Date.parse(at) + HOLD_MS).toISOString();

/** The ways the signed-in person's account signs in with, oldest first. */
export async function listMyWays(input: unknown, ctx: Pick<PersonContext, "store" | "now" | "houseGithubId">): Promise<Result<MyWays>> {
  const session = await readSession({ token: field(input, "token") }, ctx);
  if (!session.ok) return session;
  const me = session.value;
  const listed = await ctx.store.listWays(me.accountId, houseOf(ctx.houseGithubId));
  const known = listed.ways.filter((w) => (PROVIDERS as readonly string[]).includes(w.provider));
  const many = known.length > 1;
  const record = listed.joined !== null && (PROVIDERS as readonly string[]).includes(listed.joined.provider) ? listed.joined : null;
  const noticeShown = record !== null && !record.dismissed && establishedBefore(me) && me.joinedAt === record.at;
  const ways = known.map((w): MyWay => {
    // Held: not for the way it came in by (removing it is only a sign-out).
    const holdUntil = me.held && me.joinedAt !== null && me.via !== w.provider ? holdEnds(me.joinedAt) : null;
    return {
      provider: w.provider as SignInProviderId,
      label: labelOf(w.provider),
      name: w.name,
      addedAt: w.createdAt,
      how: w.how === "email" || w.how === "link" ? w.how : "first",
      removable: many && !w.house && holdUntil === null,
      hasPicture: w.hasPicture,
      holdUntil: many && !w.house ? holdUntil : null,
      notice: noticeShown && record !== null && w.how === "email" && w.provider === record.provider,
    };
  });
  const joined: MyJoin | null =
    record === null
      ? null
      : {
          provider: record.provider as SignInProviderId,
          label: labelOf(record.provider),
          at: record.at,
          present: known.some((w) => w.provider === record.provider && w.how === "email"),
          notice: noticeShown,
        };
  return {
    ok: true,
    value: { ways, matching: !listed.emailJoinOff, matchingLocked: listed.emailJoinLocked, via: me.via as SignInProviderId | null, joined },
  };
}

/**
 * Whether the offer of A5 to add `provider` is real for the signed-in person: a different account that is not suspended has
 * the same verified address and signs in with it. The landing page shows the offer's words only when it is (T-0091, N5).
 */
export async function checkOffer(input: unknown, ctx: Pick<PersonContext, "store" | "now" | "houseGithubId">): Promise<Result<{ real: boolean }>> {
  const session = await readSession({ token: field(input, "token") }, ctx);
  if (!session.ok) return session;
  const provider = field(input, "provider");
  if (typeof provider !== "string" || !(PROVIDERS as readonly string[]).includes(provider)) return { ok: true, value: { real: false } };
  return { ok: true, value: { real: await ctx.store.hasOfferFrom(session.value.accountId, provider) } };
}

/** What ties one attempt to add a way to the session that began it: a hash of the session's secret and the state. */
const bindingOf = (token: string, provider: string, state: string) => sha256Hex(`link:${provider}:${state}:${token}`);
const STATE = /^[0-9a-f]{64}$/;

/**
 * Step 2 of R-0012 §4: the form post that starts adding a way. Needs the session and its form token; gives back the
 * binding the adapter keeps in its own short cookie beside the state. The state is the adapter's own random value.
 */
export async function startAddWay(input: unknown, ctx: Pick<PersonContext, "store" | "now" | "houseGithubId">): Promise<Result<{ binding: string }>> {
  const session = await readFormSession({ token: field(input, "token"), csrf: field(input, "csrf") }, ctx);
  if (!session.ok) return session;
  const provider = field(input, "provider");
  const state = field(input, "state");
  if (typeof provider !== "string" || !(PROVIDERS as readonly string[]).includes(provider)) return fail("invalid_request", "provider is not one we sign in with");
  if (typeof state !== "string" || !STATE.test(state)) return fail("invalid_request", "state is not a state");
  return { ok: true, value: { binding: await bindingOf(field(input, "token") as string, provider, state) } };
}

/**
 * Whether this attempt was begun by this session: the binding the adapter kept in its own cookie must be the hash of
 * this session's secret, this state and this provider. The adapter asks before it spends the provider's code;
 * `addWay` asks again.
 */
export async function checkAddWay(input: unknown, ctx: Pick<PersonContext, "store" | "now" | "houseGithubId">): Promise<Result<{ accountId: string }>> {
  const token = field(input, "token");
  const session = await readSession({ token }, ctx);
  if (!session.ok) return session;
  const provider = field(input, "provider");
  const state = field(input, "state");
  const binding = field(input, "binding");
  if (typeof state !== "string" || !STATE.test(state) || typeof binding !== "string" || typeof provider !== "string" || typeof token !== "string") {
    return fail("unauthorized", "this attempt was not started by this session");
  }
  if (!(PROVIDERS as readonly string[]).includes(provider) || !same(binding, await bindingOf(token, provider, state))) {
    return fail("unauthorized", "this attempt was not started by this session");
  }
  return { ok: true, value: { accountId: session.value.accountId } };
}

export interface LinkContext extends Pick<PersonContext, "store" | "now" | "houseGithubId"> {
  emailMatchKey?: string | undefined;
  /** The grants of allowed agents: an account that has one is not empty. */
  grants: AgentGrants;
}
export type AddedWay =
  | {
      outcome: "added" | "absorbed" | "already";
      /** Set when the person's own account was the empty one: they continue in the surviving account, with this session. */
      session?: { accountId: string; token: string; expires: string };
    }
  | { outcome: "refused"; reason: "other_account" | "has_provider" };

/**
 * Steps 3 to 5 of R-0012 §4 and A6: the provider has vouched for an identity, and the browser that began this is the
 * signed-in session. Nothing is added unless the binding matches this session, this state and this provider. A new
 * identity joins the session's account (one for each provider). An identity that already opens another account is
 * refused, unless one of the two accounts is empty (no page in any state, no key, no allowed agent), neither is
 * suspended and the empty one is not the house account: then the empty one is absorbed and the person continues in
 * the other. If both are empty, the signed-in account survives unless it is the one that holds nothing and the other
 * is the house account. Two accounts that both hold something are never merged.
 */
export async function addWay(input: unknown, ctx: LinkContext): Promise<Result<AddedWay>> {
  // The binding first: whatever else is valid, an attempt that this session did not begin adds nothing.
  const checked = await checkAddWay(input, ctx);
  if (!checked.ok) return checked;
  const session = { value: { accountId: checked.value.accountId } };
  const who = identityOf(input);
  if (!who.ok) return who;
  const { provider, subject, name } = who.value;
  const match = await matchOf(input, ctx);
  const house = houseOf(ctx.houseGithubId);
  const current = session.value.accountId;

  const mine = await ctx.store.accountFacts(current, house);
  if (!mine || mine.suspended || mine.absorbed) return fail("unauthorized", "not signed in");
  const owner = await ctx.store.identityOwner(provider, subject);
  if (owner === current) return { ok: true, value: { outcome: "already" } };
  const at = ctx.now.toISOString();
  // The session that started the add must still exist when the store writes (T-0094, B2): an add already in flight when its
  // session ended (it removed its own way) writes nothing. The store checks it in the statement; this is its fingerprint.
  const sessionFingerprint = await sha256Hex(field(input, "token") as string);
  const change = { accountId: current, provider, subject, name, emailHash: match?.hash ?? null, emailHosted: match?.hosted ?? false, houseIdentity: house, at, sessionFingerprint };
  /** A refusal of the store may be because the session ended meanwhile: then it is "not signed in", not a refusal about the way. */
  const endedMeanwhile = async (): Promise<boolean> => !(await readSession({ token: field(input, "token") }, ctx)).ok;

  if (owner === null) {
    if (mine.providers.includes(provider)) return { ok: true, value: { outcome: "refused", reason: "has_provider" } };
    const added = await ctx.store.addIdentity({ ...change, absorb: null, session: null });
    if (added !== "added" && (await endedMeanwhile())) return fail("unauthorized", "not signed in");
    return { ok: true, value: added === "added" ? { outcome: "added" } : { outcome: "refused", reason: "has_provider" } };
  }

  // The identity opens another account (A6).
  const refused: Result<AddedWay> = { ok: true, value: { outcome: "refused", reason: "other_account" } };
  const theirs = await ctx.store.accountFacts(owner, house);
  if (!theirs || theirs.suspended || theirs.absorbed) return refused;
  const nothingHeld = async (accountId: string, facts: { empty: boolean }): Promise<boolean | null> => {
    if (!facts.empty) return false;
    try {
      return (await liveGrants(ctx.grants, accountId, Math.floor(ctx.now.getTime() / 1000))).length === 0;
    } catch {
      return null;
    }
  };
  // The other account is absorbed if it holds nothing; else this one, if it holds nothing and is not the house account.
  let plan: { survivor: string; absorbed: string } | null = null;
  if (!theirs.house) {
    const empty = await nothingHeld(owner, theirs);
    if (empty === null) return fail("unavailable", "the allowed agents could not be read just now");
    if (empty) plan = { survivor: current, absorbed: owner };
  }
  if (plan === null && !mine.house) {
    const empty = await nothingHeld(current, mine);
    if (empty === null) return fail("unavailable", "the allowed agents could not be read just now");
    if (empty) plan = { survivor: owner, absorbed: current };
  }
  if (plan === null) return refused;
  const survivorProviders = plan.survivor === current ? mine.providers : theirs.providers;
  const absorbedProviders = plan.absorbed === current ? mine.providers : theirs.providers;
  if (survivorProviders.some((p) => absorbedProviders.includes(p))) return refused;

  // When the person's own account is the absorbed one, its sessions end: they continue in the survivor, in a new session.
  const continued = plan.absorbed === current;
  const newToken = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
  const expires = new Date(ctx.now.getTime() + SESSION_SECONDS * 1000).toISOString();
  const done = await ctx.store.addIdentity({
    ...change,
    absorb: plan,
    session: continued ? { fingerprint: await sha256Hex(newToken), expiresAt: expires } : null,
  });
  if (done !== "absorbed") return (await endedMeanwhile()) ? fail("unauthorized", "not signed in") : refused;
  return { ok: true, value: { outcome: "absorbed", ...(continued ? { session: { accountId: plan.survivor, token: newToken, expires } } : {}) } };
}

export type RemovedWay = {
  outcome: "removed" | "last" | "house" | "none" | "held";
  /** With "held": when it will be possible from this session. */
  holdUntil?: string;
  /** With "removed": this session came in by the way it removed, so it ended too. */
  signedOut?: true;
};

/**
 * Removes one way to sign in from the signed-in person's account, if another remains and it is not the house identity.
 * The account's other sessions end; the one that asked stays, unless it came in by the way it removed: no session outlives the
 * way it came in by (`signedOut`, T-0094 B1). A session inside the hold (see `Session.held`, read from the account's durable
 * record of a join, not from the ways it has now) may remove only the way it came in by ("held" otherwise): so nothing it does
 * to the ways, in any order, lifts the hold. The store checks the same in its statement.
 */
export async function removeWay(input: unknown, ctx: Pick<PersonContext, "store" | "now" | "houseGithubId">): Promise<Result<RemovedWay>> {
  const session = await readFormSession({ token: field(input, "token"), csrf: field(input, "csrf") }, ctx);
  if (!session.ok) return session;
  const me = session.value;
  const provider = field(input, "provider");
  if (typeof provider !== "string" || !(PROVIDERS as readonly string[]).includes(provider)) return { ok: true, value: { outcome: "none" } };
  const ownWay = me.via === provider;
  const heldUntil = () => (me.joinedAt !== null ? holdEnds(me.joinedAt) : new Date(ctx.now.getTime() + HOLD_MS).toISOString());
  if (me.held && !ownWay) {
    const listed = await ctx.store.listWays(me.accountId, houseOf(ctx.houseGithubId));
    if (listed.ways.some((w) => w.provider === provider)) return { ok: true, value: { outcome: "held", holdUntil: heldUntil() } };
  }
  const outcome = await ctx.store.removeIdentity({
    accountId: me.accountId,
    provider,
    houseIdentity: houseOf(ctx.houseGithubId),
    fingerprint: await sha256Hex(field(input, "token") as string),
    holdCutoff: holdCutoff(ctx.now),
  });
  if (outcome === "held") return { ok: true, value: { outcome, holdUntil: heldUntil() } };
  return { ok: true, value: outcome === "removed" && ownWay ? { outcome, signedOut: true } : { outcome } };
}

/**
 * The switch "Add new sign-ins that have my verified address" (A5): `on` is "1" or "0". Once a way added by address has been
 * removed, matching stays off for good: turning it on changes nothing and says `locked`.
 */
export async function setMatching(
  input: unknown,
  ctx: Pick<PersonContext, "store" | "now" | "houseGithubId">,
): Promise<Result<{ matching: boolean; locked: boolean; held?: true }>> {
  const session = await readFormSession({ token: field(input, "token"), csrf: field(input, "csrf") }, ctx);
  if (!session.ok) return session;
  const on = field(input, "on");
  if (on !== "1" && on !== "0") return fail("invalid_request", "on must be 1 or 0");
  // Turning it on is held like a removal: a session that did not come in by an older way may not (turning it off may).
  if (on === "1" && session.value.held) return { ok: true, value: { matching: false, locked: false, held: true } };
  const set = await ctx.store.setEmailJoinOff(session.value.accountId, on === "0", {
    fingerprint: await sha256Hex(field(input, "token") as string),
    holdCutoff: holdCutoff(ctx.now),
  });
  if (set === "held") return { ok: true, value: { matching: false, locked: false, held: true } };
  return { ok: true, value: { matching: on === "1" && set === "set", locked: set === "locked" } };
}

/**
 * Dismisses the account's notice of a way added because its address matched. Only a session that came in through a way older
 * than the recorded join may (it is the notice for the account's other ways); any other is refused and nothing changes. The
 * record is the account's own, so this works after the joined way was removed too.
 */
export async function dismissWayNotice(input: unknown, ctx: Pick<PersonContext, "store" | "now" | "houseGithubId">): Promise<Result<{ dismissed: true }>> {
  const session = await readFormSession({ token: field(input, "token"), csrf: field(input, "csrf") }, ctx);
  if (!session.ok) return session;
  const provider = field(input, "provider");
  if (typeof provider !== "string" || !(PROVIDERS as readonly string[]).includes(provider)) return fail("invalid_request", "provider is not one we sign in with");
  const refused = fail("unauthorized", "this session may not dismiss that notice");
  if (!establishedBefore(session.value)) return refused;
  const marked = await ctx.store.dismissNotice(session.value.accountId, provider, await sha256Hex(field(input, "token") as string));
  return marked ? { ok: true, value: { dismissed: true } } : refused;
}

// The signed-in person's own pages (R-0010 §6.3 and S8, T-0064). A fourth kind of caller beside e2e, a house key and
// a person's key: the person behind a session. The form token is checked here, so no adapter can forget it.
export interface MyPage {
  artifactId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  versions: number;
  /** Shown (its link opens it) or taken down. */
  shown: boolean;
  /** Where Open goes: only for a shown, public page whose link was kept, built on the viewer's origin. A restricted page has none: it opens in the app. Not in any API answer. */
  openUrl: string | null;
  /** The number a put back must carry, for a page taken down that its owner may put back. */
  putBackId: number | null;
  /** Taken down by the person who runs the service: not the owner's to put back. */
  takenDownByFounder: boolean;
  /** Comment threads on the page that nobody has resolved (R-0016). */
  openComments: number;
  /** The folder the page sits in (T-0118), or null at the top level. */
  folderId: string | null;
  /** When the person pinned the page (T-0130), or null. A pin is the person's own: it is not a fact of the page. */
  pinnedAt: string | null;
  /** Public pages serve at their link; restricted ones only in the app and the chat view (R-0020). */
  visibility: "public" | "restricted";
  /** Whether the owner let visitors with the link change the page's data (T-0148). Always false on a restricted page. */
  visitorsCanChange: boolean;
  /** The page's short name on its owner's domain (T-0246), or null. */
  shortName: string | null;
  /** The domain of the page's owner, or null: it has none, or the person may not name this page. A name can be set only where there is one. */
  domain: string | null;
}
/** `readMyPage`'s answer: the page as the list shows it, and what the caller may do on it (R-0020 §5.3) and whose page it is. */
export interface MyPageRead extends MyPage {
  role: Role;
  /** The owner's display name, or null (the owner chose none, or the page has no owner). Never an account id. */
  ownerName: string | null;
}
export interface MyPages {
  pages: MyPage[];
  /** Give it as `before` for the next page; null at the end. */
  next: string | null;
}
/** One page shared with the signed-in person (T-0169): title, the person's role, the owner's chosen name. Nothing that opens or manages the page. */
export interface MySharedPage {
  artifactId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  versions: number;
  role: PageGrantRole;
  owner: { name: string | null };
}
/** The answer of `listMyPages` with `scope: "shared"`; `shared` tells it from `MyPages`. */
export interface MySharedPages {
  shared: true;
  pages: MySharedPage[];
  next: string | null;
}
export interface PersonContext extends Pick<ReviseContext, "store" | "now"> {
  /** Takes a picture from the provider's own host (`setPictureFromProvider`). Without one that capability answers "unavailable". */
  fetcher?: ImageFetcher;
  viewBase: URL;
  /** The Worker secret HOUSE_GITHUB_ID, as written; anything that is not a whole number names no account. */
  houseGithubId: string | undefined;
  /** Worker secret the opaque author keys of a comment list are made under (R-0017 §5.2); any text, empty if the Worker has none. */
  authorKeySecret?: string;
}

/** The page size of the list of one's own pages. */
export const MY_PAGES_PER_PAGE = 50;

/** The caller a session stands for, or why not. `csrf` is required for anything that changes something. */
async function personOf(input: unknown, ctx: PersonContext, needCsrf: boolean): Promise<Result<{ session: Session; principal: AgentPrincipal }>> {
  const session = await readSession({ token: field(input, "token") }, ctx);
  if (!session.ok) return session;
  if (needCsrf) {
    const csrf = field(input, "csrf");
    if (typeof csrf !== "string" || !same(csrf, session.value.csrf)) return fail("unauthorized", "the form token is missing or wrong");
  }
  const house = session.value.house;
  const principal: AgentPrincipal = { label: `user:${session.value.accountId}`, account: session.value.accountId, ...(house ? { house } : {}) };
  return { ok: true, value: { session: session.value, principal } };
}

// A person's profile (R-0017 §2, §7, T-0100): a display name, set only by the person's own session on our app. A key or an
// allowed agent has no way to call `setDisplayName`: it needs the session's token and its form token, which no key carries.
// Reached through the adapters.

/** The longest display name, in code points (R-0017 §2.2). */
export const MAX_DISPLAY_NAME = 50;

/** The names a display name may not read as, compared as `nameKey` makes them (R-0017 §2.2). */
const RESERVED_NAMES = new Set(
  ["you", "spectral plane", "speck", "founder", "admin", "support", "an agent", "a key", "deleted account", "claude", "chatgpt", "grok", "opencode"].map((n) => nameKey(n)),
);

/** Lower-cased, NFKC, with spaces and punctuation taken out: what a reserved name is compared as. */
function nameKey(name: string): string {
  return name.normalize("NFKC").toLowerCase().replace(/[\p{P}\p{Z}\s]/gu, "");
}

/** The characters a display name refuses: controls, bidi controls, line and paragraph separators, and the invisible ones. */
const isRefusedCharacter = (character: string): boolean => {
  const code = character.codePointAt(0)!;
  return /\p{Cc}/u.test(character) || code === 0x2028 || code === 0x2029 || (code >= 0x202a && code <= 0x202e) || (code >= 0x2066 && code <= 0x2069) || (code >= 0x200b && code <= 0x200f) || code === 0xfeff;
};

function describeRefused(character: string): string {
  const code = character.codePointAt(0)!;
  const hex = `U+${code.toString(16).toUpperCase().padStart(4, "0")}`;
  if (/\p{Cc}/u.test(character)) return `${hex}, a control character`;
  if (code === 0x2028 || code === 0x2029) return `${hex}, a line or paragraph separator`;
  if ((code >= 0x202a && code <= 0x202e) || (code >= 0x2066 && code <= 0x2069)) return `${hex}, a text-direction control`;
  return `${hex}, an invisible character`;
}

/** Checks a display name. `null` is "clear it". Refused with words that say which rule or character; never silently changed beyond trimming and collapsing spaces. */
function displayNameOf(raw: unknown): Result<string | null> {
  if (typeof raw !== "string") return fail("invalid_request", "name must be text");
  if (!raw.isWellFormed()) return fail("invalid_request", "the name has a character that is not valid text (half of a pair), so nothing was saved");
  const refused = [...new Set(Array.from(raw).filter(isRefusedCharacter))];
  if (refused.length > 0) {
    return fail("invalid_request", `the name has a character that is not allowed (${refused.slice(0, 3).map(describeRefused).join("; ")}), so nothing was saved. Take it out and save again.`);
  }
  const name = raw.replace(/\s+/gu, " ").trim();
  if (name === "") return { ok: true, value: null };
  const length = Array.from(name).length;
  if (length > MAX_DISPLAY_NAME) return fail("invalid_request", `the name is ${length} characters, and the most is ${MAX_DISPLAY_NAME}, so nothing was saved. Make it shorter.`);
  if (RESERVED_NAMES.has(nameKey(name))) return fail("invalid_request", "that name is kept for the service, an agent or the reader's own comments, so nothing was saved. Choose another.");
  return { ok: true, value: name };
}

/** One or two letters from a name: the first letter of the first and the last word, upper-cased. Empty for a name with none. */
export function initialsOf(name: string): string {
  const words = name.split(" ").filter((w) => w !== "");
  const letters = [words[0], words.length > 1 ? words[words.length - 1] : undefined].flatMap((w) => (w === undefined ? [] : [Array.from(w)[0]!]));
  return letters.join("").toUpperCase();
}

export interface Profile {
  /** The display name, or null if the account has none. */
  name: string | null;
  initials: string;
}

/** The caller's own profile: a person's session, key or allowed agent, for the account it acts for. A house key has none. Never an address. */
export async function readProfile(ctx: Context): Promise<Result<Profile>> {
  const account = ctx.principal?.account;
  if (!ctx.principal) return unauthorized();
  const name = account === undefined ? null : ((await ctx.store.displayNames([account])).get(account) ?? null);
  return { ok: true, value: { name, initials: name === null ? "" : initialsOf(name) } };
}

/**
 * Sets the signed-in person's display name; an empty one clears it. Only a session on our app, with its form token, may: no key and
 * no allowed agent has either, whatever adapter it comes through, so none can rename the person (R-0017 U9). Refused with words, never trimmed to fit.
 */
export async function setDisplayName(input: unknown, ctx: PersonContext): Promise<Result<{ name: string | null }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const name = displayNameOf(field(input, "name"));
  if (!name.ok) return name;
  await ctx.store.setDisplayName(person.value.session.accountId, name.value, ctx.now.toISOString());
  return { ok: true, value: { name: name.value } };
}

// A person's picture from the provider they signed in with (R-0017 §3, T-0102). Session-only like `setDisplayName`: it needs the
// session's token (and for a change its form token), which no key and no allowed agent carries. The fetch is a server-side request
// and goes only to the closed list of the provider's own hosts.

const PICTURE_PROVIDERS: readonly PictureProvider[] = ["github", "google"];
/** The deadline of the fetch of a picture, and the redirects it may follow (each is checked against the list). */
const PICTURE_FETCH_MS = 8_000;
const PICTURE_REDIRECTS = 2;

/**
 * Keeps the address of the picture the provider gave at this sign-in, on that identity, or forgets it when the provider gave none
 * or an address off the list. Called by an adapter that has just had the provider vouch for (`provider`, `subject`): never from a
 * route a key or a page can reach. The address is never shown or returned; it is fetched only when the person presses "Use the picture".
 */
export async function keepProviderPicture(input: unknown, ctx: Pick<PersonContext, "store">): Promise<Result<{ kept: boolean }>> {
  const provider = field(input, "provider");
  const subject = field(input, "subject");
  if (typeof provider !== "string" || !(PICTURE_PROVIDERS as readonly string[]).includes(provider) || typeof subject !== "string") return fail("invalid_request", "not a way to sign in");
  const address = sizedPictureAddress(provider as PictureProvider, field(input, "address"));
  await ctx.store.setIdentityPicture(provider, subject, address?.href ?? null);
  return { ok: true, value: { kept: address !== null } };
}

/** The words of a picture fetch that did not give one. Nothing of the far server's answer comes with them. */
const PICTURE_UNAVAILABLE = (label: string) => `${label} did not give the picture just now, so nothing was changed. Please try again in a moment.`;

/**
 * Takes the picture the provider gave for the way `provider`, stores it and makes it the person's picture. At most 16 KB and 256 px
 * a side, PNG or JPEG decided from the bytes; anything else is refused with words and nothing changes. The address came from the
 * provider at sign-in and is checked again here, and every redirect is too.
 */
export async function setPictureFromProvider(input: unknown, ctx: PersonContext): Promise<Result<{ hasPicture: true }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const provider = field(input, "provider");
  if (typeof provider !== "string" || !(PICTURE_PROVIDERS as readonly string[]).includes(provider)) return fail("invalid_request", "provider must be github or google");
  const label = labelOf(provider);
  const kept = await ctx.store.identityPictureUrl(person.value.session.accountId, provider);
  // Checked again: a row written by anything else is no more trusted than the provider's own answer.
  const address = kept === null ? null : sizedPictureAddress(provider as PictureProvider, kept);
  if (address === null) return fail("not_found", `${label} has not given a picture for this account. Sign in with ${label} again, then try again.`);
  if (!ctx.fetcher) return fail("unavailable", PICTURE_UNAVAILABLE(label));
  const got = await ctx.fetcher.fetch(address, {
    maxBytes: MAX_PROFILE_PICTURE_BYTES,
    maxRedirects: PICTURE_REDIRECTS,
    timeoutMs: PICTURE_FETCH_MS,
    // Only the provider's own hosts, at every hop; the size is asked of the first address only.
    allowed: (next) => pictureHostAllowed(provider as PictureProvider, next),
  });
  if (!got.ok) {
    if (got.reason === "too_large") return fail("too_large", `the picture ${label} gave is over ${MAX_PROFILE_PICTURE_BYTES / 1024} KB, the most we keep, so nothing was changed`);
    return fail("unavailable", PICTURE_UNAVAILABLE(label));
  }
  const checked = checkProfilePicture(got.bytes);
  if (!checked.ok) return fail(checked.reason === "too_large" ? "too_large" : "invalid_request", `${checked.words.replace(/, so it was not used$/, "")}, so nothing was changed`);
  await ctx.store.replacePicture(person.value.session.accountId, { id: newLinkId(), type: checked.type, from: provider, bytes: got.bytes }, ctx.now.toISOString());
  return { ok: true, value: { hasPicture: true } };
}

/** Removes the person's picture and deletes its stored file. Without one it changes nothing and says so the same way. */
export async function removePicture(input: unknown, ctx: PersonContext): Promise<Result<{ hasPicture: false }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  await ctx.store.clearPicture(person.value.session.accountId, ctx.now.toISOString());
  return { ok: true, value: { hasPicture: false } };
}

/** The bytes of the signed-in person's own picture, if `pictureId` is its current id; every other id, and every other session, is "not found". */
export async function readPicture(input: unknown, ctx: PersonContext): Promise<Result<{ bytes: Uint8Array; contentType: ImageType }>> {
  const person = await personOf(input, ctx, false);
  if (!person.ok) return person;
  const id = field(input, "pictureId");
  if (typeof id !== "string" || !LINK_ID.test(id)) return fail("not_found", "no such picture");
  const found = await ctx.store.readPicture(person.value.session.accountId, id);
  return found ? { ok: true, value: { bytes: found.bytes, contentType: found.type } } : fail("not_found", "no such picture");
}

function myPageOf(row: MyListedPage, viewBase: URL): MyPage {
  const restricted = row.visibility === "restricted";
  return {
    artifactId: row.artifactId,
    title: row.title,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    versions: row.versions,
    shown: row.live,
    openUrl: !restricted && row.live && row.linkId !== null && LINK_ID.test(row.linkId) ? new URL(`/a/${row.linkId}`, viewBase).href : null,
    putBackId: !row.live && row.takedown && !row.takedown.byFounder ? row.takedown.id : null,
    takenDownByFounder: row.takedown?.byFounder === true,
    openComments: row.openComments,
    folderId: row.folderId,
    pinnedAt: row.pinnedAt,
    visibility: restricted ? "restricted" : "public",
    visitorsCanChange: !restricted && row.visitorsCanChange,
    // A stored name that today's rules refuse is not shown, as it does not resolve.
    shortName: isPageName(row.shortName) ? row.shortName : null,
    domain: row.domain,
  };
}

/** The signed-in person's pages, newest first, 50 a page. Whose pages is decided here, from the session alone. */
export async function listMyPages(input: unknown, ctx: PersonContext): Promise<Result<MyPages | MySharedPages>> {
  const person = await personOf(input, ctx, false);
  if (!person.ok) return person;
  const scope = scopeOf(input);
  if (!scope.ok) return scope;
  const rawBefore = field(input, "before");
  let before: ListCursor | null = null;
  if (rawBefore !== undefined) {
    before = typeof rawBefore === "string" ? decodeCursor(rawBefore) : null;
    if (!before) return fail("invalid_request", "before must be the next value of a previous answer");
  }
  // The same search as `listArtifacts` (T-0106), on this person's own pages.
  const searched = queryWords(field(input, "query"));
  if (!searched.ok) return searched;
  const space = field(input, "space");
  if (space !== undefined) {
    // A shared space's pages (T-0210): the space is named, and the person must be a member who sees it. Pages the person may not see (archived, taken down, a creator suspended) are not
    // listed for a Viewer or a Contributor; an Admin sees all. Pins are the person's own, filing is the space's.
    if (scope.value === "shared") return fail("invalid_request", "scope shared has no space");
    const access = await spaceAccess(person.value, ctx, space, "view");
    if (!access.ok) return access;
    const inRows = await ctx.store.listMine({ owner: access.value.id, house: false, words: searched.value, before, limit: MY_PAGES_PER_PAGE + 1, viewer: person.value.principal.account!, shownOnly: access.value.role !== "manage" });
    const inPages = inRows.slice(0, MY_PAGES_PER_PAGE).map((row) => seenWith(myPageOf(row, ctx.viewBase), access.value.role, true));
    const inLast = inPages[MY_PAGES_PER_PAGE - 1];
    return { ok: true, value: { pages: inPages, next: inRows.length > MY_PAGES_PER_PAGE && inLast ? encodeCursor({ createdAt: inLast.createdAt, artifactId: inLast.artifactId }) : null } };
  }
  if (scope.value === "shared") {
    // The pages others shared with this person: their own grants only, whoever else is in the request.
    const shared = await ctx.store.listShared({ account: person.value.principal.account!, words: searched.value, before, limit: MY_PAGES_PER_PAGE + 1 });
    const sharedPages: MySharedPage[] = shared.slice(0, MY_PAGES_PER_PAGE).map((row) => ({
      artifactId: row.artifactId,
      title: row.title,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      versions: row.versions,
      role: row.role,
      owner: { name: row.ownerName },
    }));
    const lastShared = sharedPages[MY_PAGES_PER_PAGE - 1];
    const nextShared = shared.length > MY_PAGES_PER_PAGE && lastShared ? encodeCursor({ createdAt: lastShared.createdAt, artifactId: lastShared.artifactId }) : null;
    return { ok: true, value: { shared: true, pages: sharedPages, next: nextShared } };
  }
  const rows = await ctx.store.listMine({
    owner: person.value.principal.account!,
    house: person.value.principal.house === true,
    words: searched.value,
    before,
    limit: MY_PAGES_PER_PAGE + 1,
  });
  const pages = rows.slice(0, MY_PAGES_PER_PAGE).map((row) => myPageOf(row, ctx.viewBase));
  const last = pages[MY_PAGES_PER_PAGE - 1];
  const next = rows.length > MY_PAGES_PER_PAGE && last ? encodeCursor({ createdAt: last.createdAt, artifactId: last.artifactId }) : null;
  return { ok: true, value: { pages, next } };
}

/**
 * One of the person's own pages, as the list shows it: the commenting view's loader (R-0020 §3.1), in place of reading the whole list. Whose page is
 * decided by the session alone; another person's page and an unknown id are the same answer.
 */
export async function readMyPage(input: unknown, ctx: PersonContext): Promise<Result<MyPageRead>> {
  const person = await personOf(input, ctx, false);
  if (!person.ok) return person;
  const artifactId = field(input, "artifactId");
  if (typeof artifactId !== "string" || !ARTIFACT_ID.test(artifactId)) return noSuchArtifact();
  const principal = person.value.principal;
  const state = await ctx.store.stateOf(artifactId, principal.account!);
  const role = state ? roleOfState(principal, state) : null;
  if (!state || role === null || !inNamedSpace(state, field(input, "space"))) return noSuchArtifact();
  // A page of a shared space the person belongs to is read as the space's (T-0210): the space's folder, the person's own pin. The role is decided above, by the rule.
  const inSpace = state.space !== null && state.space.role !== null && state.owner !== null && state.owner !== principal.account;
  // The role is decided above; `granted` only lets the read return the row of a page this account holds a grant on.
  const [row] = inSpace
    ? await ctx.store.listMine({ owner: state.owner!, house: false, words: [], before: null, limit: 1, only: artifactId, viewer: principal.account!, shownOnly: role !== "manage" })
    : await ctx.store.listMine({ owner: principal.account!, house: principal.house === true, words: [], before: null, limit: 1, only: artifactId, granted: true });
  if (!row) return noSuchArtifact();
  const page = myPageOf(row, ctx.viewBase);
  // A space's pages name no person: the owner is the space.
  const ownerName = state.owner === null || state.space !== null ? null : ((await ctx.store.displayNames([state.owner])).get(state.owner) ?? null);
  // Only a person who manages the page holds its public address, its take-down numbers and its sharing of data with visitors; a grantee gets none of them.
  const seen = seenWith(page, role, inSpace);
  // The short name and domain go by the check `setPageName` authorizes with (T-0248): a space's Viewer with a grant to edit may not name the page.
  const named = inSpace && !changesSpacePage(principal, state) ? { ...seen, shortName: null, domain: null } : seen;
  return { ok: true, value: { ...named, role, ownerName } };
}

/** Whether this person may change who sees a space's page, and so name it: a member of the space who is a Contributor or an Admin, with a role to edit by the rule. A grant alone is not enough. */
const changesSpacePage = (principal: AgentPrincipal, state: NonNullable<Awaited<ReturnType<ArtifactStore["stateOf"]>>>): boolean =>
  (state.space?.role === "contributor" || state.space?.role === "admin") && atLeast(roleOfState(principal, state), "edit");

/**
 * Where a page whose visibility a request changes lives (T-0209, T-0210): null for the person's own page (or one that does not exist, which the store's own owner check then refuses), or the
 * shared space that owns it. A page of a shared space is changed by a Contributor or an Admin who is a member, by the rule, not by the raw role: a page that is not shown gives a
 * Contributor nothing, an Admin still manages it (R-0026 §3); a role from a grant alone is no space role. Everyone else, and a request that names a space the page is not in, gets
 * the unknown-page answer.
 */
async function spacePageOf(principal: AgentPrincipal, artifactId: string, space: unknown, ctx: { store: ArtifactStore }): Promise<Result<{ owner: string; publicPages: boolean } | null>> {
  const account = principal.account!;
  const state = await ctx.store.stateOf(artifactId, account);
  if (!inNamedSpace(state, space)) return noSuchArtifact();
  if (!state || state.space === null || state.owner === null || state.owner === account) return { ok: true, value: null };
  if (!changesSpacePage(principal, state)) return noSuchArtifact();
  return { ok: true, value: { owner: state.owner, publicPages: state.space.publicPages } };
}

/**
 * Makes one of the person's own pages public or restricted (R-0020 §8.4). Only a session can make a page public: it needs the session's token and its form token, which no key,
 * tool or `/v1` call carries. The link is kept, so a page made public again is served at its old link; nothing here puts a taken-down page back.
 */
export async function setMyPageVisibility(
  input: unknown,
  ctx: PersonContext,
): Promise<Result<{ artifactId: string; visibility: "public" | "restricted"; visitorsCanChange: boolean }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const artifactId = field(input, "artifactId");
  const visibility = field(input, "visibility");
  const asked = field(input, "visitorsCanChange");
  // T-0148: a request with no visibility changes only the setting "visitors can change data" and never who can see the page: it is written only
  // while the page is public, in the one statement, so a stale screen cannot make a private page public. On a restricted page it changes nothing.
  if (visibility === undefined) {
    if (typeof asked !== "boolean") return fail("invalid_request", 'send visibility ("public" or "restricted"), or visitorsCanChange (true or false) to change only that setting');
    if (typeof artifactId !== "string" || !ARTIFACT_ID.test(artifactId)) return noSuchArtifact();
    const placed = await spacePageOf(person.value.principal, artifactId, field(input, "space"), ctx);
    if (!placed.ok) return placed;
    const outcome = await ctx.store.setVisitorEdits({ artifactId, owner: placed.value?.owner ?? person.value.principal.account!, house: placed.value === null && person.value.principal.house === true, on: asked });
    if (outcome === "none") return noSuchArtifact();
    if (outcome === "restricted") return fail("conflict", "this page is private now, so nothing was changed. Reload the list.");
    return { ok: true, value: { artifactId, visibility: "public", visitorsCanChange: asked } };
  }
  if (visibility !== "public" && visibility !== "restricted") return fail("invalid_request", 'visibility must be "public" or "restricted"');
  if (typeof artifactId !== "string" || !ARTIFACT_ID.test(artifactId)) return noSuchArtifact();
  // "visitorsCanChange" is for a public page; left out, a public page keeps what it has. A restricted page always loses it.
  if (asked !== undefined && typeof asked !== "boolean") return fail("invalid_request", "visitorsCanChange must be true or false, or left out");
  if (asked === true && visibility === "restricted") return fail("invalid_request", "visitorsCanChange needs a public page");
  // A page of a shared space (R-0026 §3, T-0209): a Contributor or an Admin of the space changes it, a Viewer and everyone else get the unknown-page answer; making it public also
  // needs the space to allow public pages (the store's statement checks that again as it writes). A person's own page is as it was: no read of a space is made for it.
  let owner = person.value.principal.account!;
  const placed = await spacePageOf(person.value.principal, artifactId, field(input, "space"), ctx);
  if (!placed.ok) return placed;
  if (placed.value !== null) {
    if (visibility === "public" && !placed.value.publicPages) return fail("conflict", "this space does not allow public pages, so nothing was changed.");
    owner = placed.value.owner;
  }
  const done = await ctx.store.setVisibility({
    artifactId,
    owner,
    house: person.value.principal.house === true,
    visibility: visibility === "restricted" ? "restricted" : null,
    ...(visibility === "public" && asked !== undefined ? { visitorEdits: asked } : {}),
  });
  if (!done) return noSuchArtifact();
  const now = visibility === "public" && asked === true;
  // Left out on a public page: what the page has is read back, so the answer is true to the page.
  if (visibility === "public" && asked === undefined) {
    const [row] = await ctx.store.listMine({ owner, house: person.value.principal.house === true, words: [], before: null, limit: 1, only: artifactId });
    return { ok: true, value: { artifactId, visibility, visitorsCanChange: row?.visitorsCanChange === true } };
  }
  return { ok: true, value: { artifactId, visibility, visitorsCanChange: now } };
}

/**
 * Sets, changes or clears (`name: null`) a page's short name on its owner's connected domain (T-0246, FDN-103, FDN-104). The session's token and its form token, as for
 * visibility and by the same check (`spacePageOf`): no key, tool or `/v1` call names a page, so none can point a known address at other content. The name is trimmed and
 * lower-cased, then held to the rule the viewer reads by (`pageNameProblem`). It changes nothing about who can see the page: the viewer serves it only while the page is public.
 */
export async function setPageName(input: unknown, ctx: PersonContext): Promise<Result<{ artifactId: string; name: string | null }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const artifactId = field(input, "artifactId");
  const given = field(input, "name");
  if (given !== null && typeof given !== "string") return fail("invalid_request", "name must be text, or null to remove the short name");
  const name = given === null ? null : given.trim().toLowerCase();
  const problem = name === null ? null : pageNameProblem(name);
  if (problem !== null) return fail("invalid_request", `${problem}, so nothing was saved.`);
  if (typeof artifactId !== "string" || !ARTIFACT_ID.test(artifactId)) return noSuchArtifact();
  const placed = await spacePageOf(person.value.principal, artifactId, field(input, "space"), ctx);
  if (!placed.ok) return placed;
  const outcome = await ctx.store.setPageName({ artifactId, owner: placed.value?.owner ?? person.value.principal.account!, name, at: ctx.now.toISOString() });
  if (outcome === "none") return noSuchArtifact();
  if (outcome === "no_domain") return fail("conflict", "no domain is connected where this page is kept, so it cannot have a short name. Nothing was saved.");
  if (outcome === "taken") return fail("conflict", "another page kept here already has that name, so nothing was saved. Choose another, or remove the name from that page first.");
  return { ok: true, value: { artifactId, name } };
}

// Templates (T-0152, R-0022): first-party pages in the repository that a signed-in person copies from the app's Browse screen. Both capabilities need the person's session;
// copying also needs its form token. No key, `/v1` route or MCP tool calls them, so an agent cannot make a public page this way.

/** What the Browse screen shows of a template. Nothing here names an account, and nothing is markup: the screen draws it as text. */
export interface ListedTemplate {
  id: string;
  title: string;
  description: string;
  category: TemplateCategory;
  note?: string;
}

/** The curated list. A session only; the same list for everyone. */
export async function listTemplates(input: unknown, ctx: PersonContext): Promise<Result<{ templates: ListedTemplate[] }>> {
  const person = await personOf(input, ctx, false);
  if (!person.ok) return person;
  return { ok: true, value: { templates: TEMPLATES.map(({ id, title, description, category, note, spaceNote }) => ({ id, title, description, category, ...(note === undefined ? {} : { note }), ...(spaceNote === undefined ? {} : { spaceNote }) })) } };
}

/**
 * Makes the person a page of their own from a template. The copy is an ordinary page: its own id, link, version 1, state and place, owned by the session's account alone.
 * `visibility` is "public" or "restricted" and is required; `visitorsCanChange` (public only) is off unless it is `true`. All checks are here, before anything is written.
 * The same limits as a publish apply (pages, writes a day, storage), counted in the write itself.
 *
 * Order of writes, each after the one before it succeeded:
 *   1. the page, public or private, version 1 (`create`, which checks the limits);
 *   2. the setting "visitors can change data", only when asked and the page is public (`setVisitorEdits`: the page starts with it off and gains it here);
 *   3. the starting slots, one after another (`changeSlot`), the index last.
 * A failure after step 1 leaves an ordinary page the person can archive: after 2, a page with the setting on and no cards; after part of 3, some of its cards. In every case the
 * setting is on only if the person asked, so a failure never opens more than the person chose. The person is told the copy exists but is not complete.
 * The page's screenshot is not taken here: the nightly and the ten-minute catch-up take it, each counted in D1 before the call as for any page.
 */
export async function copyTemplate(input: unknown, ctx: PersonContext): Promise<Result<{ artifactId: string; templateId: string; templateVersion: number; visibility: "public" | "restricted"; visitorsCanChange: boolean; viewUrl: string | null }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  // Into a shared space (T-0210): a Contributor or an Admin of it. The page is the space's, starts private to the space whatever the person's own "new pages" setting is, and counts against the space.
  const named = field(input, "space");
  let into: string | null = null;
  if (named !== undefined) {
    const access = await spaceAccess(person.value, ctx, named, "edit");
    if (!access.ok) return access;
    into = access.value.id;
  }
  const templateId = field(input, "templateId");
  const template = typeof templateId === "string" ? TEMPLATES.find((t) => t.id === templateId) : undefined;
  if (!template) return fail("not_found", "there is no such template");
  const visibility = into !== null && field(input, "visibility") === undefined ? "restricted" : field(input, "visibility");
  if (visibility !== "public" && visibility !== "restricted") return fail("invalid_request", 'visibility must be "public" or "restricted"');
  if (into !== null && visibility === "public") return fail("invalid_request", "a new page in a space starts private to the space. Make it public afterwards, if the space allows public pages");
  const asked = field(input, "visitorsCanChange");
  if (asked !== undefined && typeof asked !== "boolean") return fail("invalid_request", "visitorsCanChange must be true or false, or left out");
  if (asked === true && visibility === "restricted") return fail("invalid_request", "visitorsCanChange needs a public page");
  const visitors = asked === true;

  const principal = person.value.principal;
  // The template's page passes the checks of any published page (size, share metadata, no unsupported SDK reference); a template that did not would be refused here, not published.
  const checked = await htmlBytesOf(template.html);
  if (!checked.ok) return checked;
  const bytes = checked.value;
  const slots = template.slotsAt(ctx.now.toISOString());
  // Every starting slot is checked before anything is written, so a template whose slot is too large writes nothing at all.
  const texts = slots.map((slot) => JSON.stringify(slot.value));
  if (texts.some((text) => new TextEncoder().encode(text).byteLength > MAX_STATE_VALUE_BYTES)) return fail("unavailable", "this template could not be copied, and nothing was made");
  const guard = writeGuard(principal, ctx.now, { bytes: bytes.byteLength, newPage: true, newVersion: true }, into);
  const over = guard && (await ctx.store.breach(guard));
  if (over) return limitRefusal(over, ctx.store, guard!.owner, false, into !== null);

  const artifactId = uuidv7(ctx.now);
  const linkId = newLinkId();
  const refused = await ctx.store.create(
    {
      artifactId,
      title: template.pageTitle ?? template.title,
      version: 1,
      createdAt: ctx.now.toISOString(),
      createdBy: principal.label,
      owner: into ?? principal.account ?? null,
      html: bytes,
      sha256: await sha256Hex(bytes),
      linkHash: await sha256Hex(linkId),
      linkId,
      previewSlot: await previewSlotOf(bytes),
      visibility: visibility === "restricted" ? "restricted" : null,
      ...(into !== null ? { intoSpaceBy: principal.account! } : {}),
    },
    guard ?? undefined,
  );
  if (refused === "no_space") return noSuchSpace();
  if (refused) return limitRefusal(refused, ctx.store, guard!.owner, false, into !== null);

  const incomplete = () => fail("unavailable", "your copy was made, but it could not be filled in. It is in your Pages: archive it and try again.");
  if (visitors) {
    const set = await ctx.store.setVisitorEdits({ artifactId, owner: principal.account!, house: principal.house === true, on: true });
    if (set !== "changed") return incomplete();
  }
  for (const [n, slot] of slots.entries()) {
    const done = await ctx.store.changeSlot({ artifactId, key: slot.key, value: texts[n]!, baseSeq: 0, at: ctx.now.toISOString(), by: principal.label, maxSlots: MAX_STATE_SLOTS, keepChanges: MAX_STATE_CHANGES });
    if (done.kind !== "done") return incomplete();
  }
  // A public copy answers with its link on the viewer's origin, where its card on Pages leads; a private one has no public link, so the app keeps its own view of it.
  return { ok: true, value: { artifactId, templateId: template.id, templateVersion: template.version, visibility, visitorsCanChange: visitors, viewUrl: visibility === "public" ? new URL(`/a/${linkId}`, ctx.viewBase).href : null } };
}

/**
 * Pins one of the person's own pages (T-0130), or unpins it. Session and form token only: no key, tool or `/v1` call pins. A page that is not in the person's
 * Pages list (another person's, an unknown id) is the one "not found". Pinning a page already pinned changes nothing, so its place in the order stays.
 */
async function setMyPin(input: unknown, ctx: PersonContext, pinned: boolean): Promise<Result<{ artifactId: string; pinned: boolean }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const artifactId = field(input, "artifactId");
  if (typeof artifactId !== "string" || !ARTIFACT_ID.test(artifactId)) return noSuchArtifact();
  const owner = person.value.principal.account!;
  const named = field(input, "space");
  // The person's own page, as ever. A page of a shared space the person belongs to is pinned by the rule (T-0210): a Viewer, a Contributor or an Admin who is shown the page. The pin is the person's own.
  const owned = named === undefined ? await ctx.store.ownedPages(owner, person.value.principal.house === true, [artifactId]) : [];
  if (owned.length !== 1) {
    const state = await ctx.store.stateOf(artifactId, owner);
    if (!state || !inNamedSpace(state, named) || state.space === null || state.space.role === null || state.owner === owner || !atLeast(roleOfState(person.value.principal, state), "view")) return noSuchArtifact();
  }
  await ctx.store.setPin(owner, artifactId, pinned ? ctx.now.toISOString() : null);
  return { ok: true, value: { artifactId, pinned } };
}
export const pinMyPage = (input: unknown, ctx: PersonContext) => setMyPin(input, ctx, true);
export const unpinMyPage = (input: unknown, ctx: PersonContext) => setMyPin(input, ctx, false);

/** The most pages one bulk action may name. Each is done in turn with its own checks, so the list is kept small. */
export const BULK_PAGES_MAX = 50;
export type BulkPagesAction = "archive" | "restore" | "pin" | "unpin" | "public" | "private";
export type BulkPageAnswer = { artifactId: string | null; ok: true } | { artifactId: string | null; ok: false; code: string };

/**
 * One action on several of the person's own pages, for the app's bulk bar (T-0196). No rule is written here: each distinct page is done by the single-page capability
 * (`takeDownMyPage`, `putBackMyPage`, `pinMyPage`, `unpinMyPage`, `setMyPageVisibility`) with the same session and form token, one after another, so a bulk action can
 * never do what the single action refuses (a page that is not the person's, another's shared with them, unknown, or taken down by the founder). The answer is one entry per
 * distinct page in the order first named: done, or the single action's own refusal code and nothing else about the page. A page named twice is done once. A list that is
 * empty, longer than BULK_PAGES_MAX or not a list of `{artifactId, takedownId?}` is refused whole before anything changes. If storage fails on one page that page answers
 * `unavailable` and the others still run; each page is on its own, so what is left is a mix the single actions could each have made. Session and form token only; no MCP tool or key route.
 */
export async function bulkMyPages(input: unknown, ctx: PersonContext): Promise<Result<{ results: BulkPageAnswer[] }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const action = field(input, "action");
  const items = field(input, "items");
  const actions: readonly unknown[] = ["archive", "restore", "pin", "unpin", "public", "private"];
  if (!actions.includes(action)) return fail("invalid_request", "action must be archive, restore, pin, unpin, public or private");
  if (!Array.isArray(items) || items.length === 0) return fail("invalid_request", "items must be a list of pages");
  if (items.length > BULK_PAGES_MAX) return fail("invalid_request", `name at most ${BULK_PAGES_MAX} pages at once`);
  const results: BulkPageAnswer[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const id = field(item, "artifactId");
    const artifactId = typeof id === "string" && ARTIFACT_ID.test(id) ? id : null;
    if (artifactId !== null) {
      if (seen.has(artifactId)) continue;
      seen.add(artifactId);
    }
    const one = { token: field(input, "token"), csrf: field(input, "csrf"), artifactId: id, space: field(input, "space") };
    let done: Result<unknown>;
    try {
      done =
        action === "archive" ? await takeDownMyPage(one, ctx)
        : action === "restore" ? await putBackMyPage({ ...one, takedownId: field(item, "takedownId") }, ctx)
        : action === "pin" ? await pinMyPage(one, ctx)
        : action === "unpin" ? await unpinMyPage(one, ctx)
        : await setMyPageVisibility({ ...one, visibility: action === "public" ? "public" : "restricted" }, ctx);
    } catch {
      done = fail("unavailable", "storage failed");
    }
    // The session ended part way: nothing more is done, and the person is told they are signed out.
    if (!done.ok && done.error.code === "unauthorized") return done;
    results.push(done.ok ? { artifactId, ok: true } : { artifactId, ok: false, code: done.error.code });
  }
  return { ok: true, value: { results } };
}

/** What the person's new pages start as: "restricted" unless they chose "public" (R-0020 §7.1). */
export async function readMyNewPages(input: unknown, ctx: PersonContext): Promise<Result<{ newPages: "public" | "restricted" }>> {
  const person = await personOf(input, ctx, false);
  if (!person.ok) return person;
  return { ok: true, value: { newPages: (await ctx.store.newPagesOf(person.value.principal.account!)) === "public" ? "public" : "restricted" } };
}

/** Sets what the person's new pages start as. Session and form token only: a key cannot change it, and no page it publishes can ask for more than this. */
export async function setMyNewPages(input: unknown, ctx: PersonContext): Promise<Result<{ newPages: "public" | "restricted" }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const value = field(input, "newPages");
  if (value !== "public" && value !== "restricted") return fail("invalid_request", 'newPages must be "public" or "restricted"');
  await ctx.store.setNewPages(person.value.principal.account!, value === "public" ? "public" : null);
  return { ok: true, value: { newPages: value } };
}

/**
 * The live page whose state a request is about (T-0157) that the person's role allows (a view role reads, an edit role or their own page changes), or the one
 * "not found": no such page, a page they have no role on, and a page that is archived or removed are the same answer. Any visibility. The session's token (and, for a change, the form token) is the only authority: no key.
 */
async function myStatePage(input: unknown, ctx: PersonContext, needCsrf: boolean): Promise<Result<{ principal: AgentPrincipal; artifactId: string; role: Role }>> {
  const person = await personOf(input, ctx, needCsrf);
  if (!person.ok) return person;
  const artifactId = field(input, "artifactId");
  const principal = person.value.principal;
  const state = typeof artifactId === "string" && ARTIFACT_ID.test(artifactId) ? await ctx.store.stateOf(artifactId, principal.account!) : null;
  // Reading the data needs a view role, changing it an edit role (R-0020 §5.4).
  const role = state ? roleOfState(principal, state) : null;
  if (typeof artifactId !== "string" || !state || !state.live || role === null || !atLeast(role, needCsrf ? "edit" : "view")) return noSuchArtifact();
  return { ok: true, value: { principal, artifactId, role } };
}

/**
 * The saved data of one of the person's own pages, in the shape the viewer's /s/ gives a guest (T-0157), for the app's page view. Any visibility, live pages only.
 * A slot a guest last wrote says "guest", as /s/ does; every other is "agent" (the owner's own writes are not a guest's, and no account id is passed on). `visitorsCanChange` is about this person here (T-0250): true when their role lets `writeMyPageState` save,
 * whatever the owner set for visitors (which `readMyPage` and the list tell). The name is the one published pages already read.
 */
export async function readMyPageState(input: unknown, ctx: PersonContext): Promise<Result<GuestState>> {
  const page = await myStatePage(input, ctx, false);
  if (!page.ok) return page;
  const read = await readState({ artifactId: page.value.artifactId }, { principal: page.value.principal, store: ctx.store, authorKeySecret: ctx.authorKeySecret ?? "" });
  if (!read.ok) return read;
  return {
    ok: true,
    value: {
      seq: read.value.seq,
      visitorsCanChange: atLeast(page.value.role, "edit"),
      slots: Object.fromEntries(read.value.slots.map((s) => [s.key, { value: s.value, seq: s.seq, at: s.at, by: s.by === "guest" ? ("guest" as const) : ("agent" as const) }])),
    },
  };
}

/**
 * The page a link id stands for, for a signed-in person who may see it in the app (T-0250): what `/open/<linkId>` sends them to. The link only says which page is
 * meant; the right to it is the rule of `readMyPageState` (a view role, a live page), and every other case is the one "not found".
 */
export async function openMyPage(input: unknown, ctx: PersonContext): Promise<Result<{ artifactId: string }>> {
  const linkId = field(input, "linkId");
  const artifactId = typeof linkId === "string" && LINK_ID.test(linkId) ? await artifactIdByLink(linkId, ctx.store) : null;
  const page = await myStatePage({ token: field(input, "token"), artifactId }, ctx, false);
  return page.ok ? { ok: true, value: { artifactId: page.value.artifactId } } : page;
}

/**
 * Changes one slot of the saved data of one of the person's own pages (T-0157): `setState`, as this person, with its slot rules, sizes and `baseSeq` answers
 * (a new slot has `baseSeq` 0, `value: null` removes). The change is recorded as `user:<account>`, a value the stored `by` text already takes. Session and form token only.
 */
export async function writeMyPageState(input: unknown, ctx: PersonContext): Promise<Result<GuestStateSet>> {
  const page = await myStatePage(input, ctx, true);
  if (!page.ok) return page;
  const asked: Record<string, unknown> = { artifactId: page.value.artifactId, key: field(input, "key"), baseSeq: field(input, "baseSeq") };
  if (typeof input === "object" && input !== null && Object.hasOwn(input, "value")) asked.value = (input as { value: unknown }).value;
  const done = await setState(asked, { principal: page.value.principal, store: ctx.store, now: ctx.now });
  return done.ok ? { ok: true, value: { key: done.value.key, seq: done.value.seq } } : done;
}

/** With a space named, the page must be in it (the rule still decides what the person may do there); with none, nothing is read. A mismatch is the unknown-page answer. */
async function pageInNamedSpace(principal: AgentPrincipal, artifactId: unknown, space: unknown, ctx: { store: ArtifactStore }): Promise<Result<true>> {
  if (space === undefined) return { ok: true, value: true };
  const state = typeof artifactId === "string" && ARTIFACT_ID.test(artifactId) ? await ctx.store.stateOf(artifactId, principal.account!) : null;
  return inNamedSpace(state, space) ? { ok: true, value: true } : noSuchArtifact();
}

/** Takes down one of the person's own pages: the existing take-down, as this person. Another's page is not found. */
export async function takeDownMyPage(input: unknown, ctx: PersonContext): Promise<Result<TakenDown>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const named = await pageInNamedSpace(person.value.principal, field(input, "artifactId"), field(input, "space"), ctx);
  if (!named.ok) return named;
  return takeDownArtifact({ artifactId: field(input, "artifactId") }, { principal: person.value.principal, store: ctx.store, now: ctx.now });
}

/**
 * One of the person's own pages as the viewer would show it now, for the commenting view of the app (R-0019 §5, T-0119): the existing
 * `previewArtifact`, as this person. The page is the person's own and live, or it is the answer for a page that does not exist.
 */
export async function previewMyPage(input: unknown, ctx: PersonContext): Promise<Result<Preview>> {
  const person = await personOf(input, ctx, false);
  if (!person.ok) return person;
  return previewArtifact({ artifactId: field(input, "artifactId") }, { principal: person.value.principal, store: ctx.store, now: ctx.now, viewBase: ctx.viewBase });
}

/** The comment threads of one of the person's own pages, all of them (resolved too): the existing `listComments`, as this person. A page taken down can still be read. */
export async function listMyComments(input: unknown, ctx: PersonContext): Promise<Result<CommentList>> {
  const person = await personOf(input, ctx, false);
  if (!person.ok) return person;
  return listComments(
    { artifactId: field(input, "artifactId"), include: "all" },
    { principal: person.value.principal, store: ctx.store, profiles: true, authorKeySecret: ctx.authorKeySecret ?? "" },
  );
}

/**
 * Leaves a comment on one of the person's own pages, from the app's own session (R-0019 §5, T-0121): the existing `addComment`, as this
 * person. Only the fields of a comment are read from the input; there is no `typed`, so the comment is stored `via: session` and lists as
 * a person's. A new thread or, with `threadId`, a reply.
 */
export async function addMyComment(input: unknown, ctx: PersonContext): Promise<Result<CommentAdded>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const asked = { artifactId: field(input, "artifactId"), threadId: field(input, "threadId"), version: field(input, "version"), anchor: field(input, "anchor"), text: field(input, "text") };
  return addComment(asked, { principal: person.value.principal, store: ctx.store, now: ctx.now });
}

/** Resolves or reopens a thread on one of the person's own pages: the existing `setCommentResolved`, as this person. */
export async function setMyCommentResolved(input: unknown, ctx: PersonContext): Promise<Result<CommentResolved>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const asked = { artifactId: field(input, "artifactId"), threadId: field(input, "threadId"), resolved: field(input, "resolved") };
  return setCommentResolved(asked, { principal: person.value.principal, store: ctx.store, now: ctx.now });
}

/** One notice (T-0239): what crossed a threshold on the newest day it did, of the last days shown. */
export interface AbuseNotice {
  kind: NoticeKind;
  count: number;
  /** The average requests of the 7 days before, for `unusual` only. 0 is none at all; an average under 0.5 is kept unrounded. */
  usual: number | null;
  /** 1 is yesterday (UTC). */
  daysAgo: number;
}

export interface MyAbuseNotices {
  /** Of the person's own keys and allowed agents, by the id the list of each has. */
  credentials: (AbuseNotice & { credential: "key" | "agent"; id: string })[];
  /** Of the person's own signed-in browsers. */
  sessions: AbuseNotice[];
  /** Of the whole service: callers with no valid credential and the house's own keys. Only the house account's session has it; else null. */
  service: (AbuseNotice & { label: string | null })[] | null;
}

/** What the nightly check found about the person's own credentials, and, for the founder, about the service. Nobody else's, ever. */
export async function listMyAbuseNotices(input: unknown, ctx: PersonContext): Promise<Result<MyAbuseNotices>> {
  const person = await personOf(input, ctx, false);
  if (!person.ok) return person;
  const since = utcDay(ctx.now, ABUSE_SHOWN_DAYS);
  const today = Date.parse(utcDay(ctx.now));
  // Newest first from the store: the first of a kind and subject is the one shown.
  const newest = async (account: string) => {
    const seen = new Set<string>();
    return (await ctx.store.listAbuseNotices(account, since)).flatMap(({ day, kind, subject, count, usual }) => {
      if (seen.has(`${kind} ${subject}`)) return [];
      seen.add(`${kind} ${subject}`);
      return [{ subject, notice: { kind, count, usual, daysAgo: Math.round((today - Date.parse(day)) / 86_400_000) } }];
    });
  };
  const mine: MyAbuseNotices = { credentials: [], sessions: [], service: null };
  for (const { subject, notice } of await newest(person.value.session.accountId)) {
    const found = /^(key|agent):(.+)$/.exec(subject);
    if (found) mine.credentials.push({ ...notice, credential: found[1] as "key" | "agent", id: found[2]! });
    else mine.sessions.push(notice);
  }
  if (person.value.principal.house) {
    mine.service = (await newest("")).map(({ subject, notice }) => ({ ...notice, label: subject === ANYONE ? null : subject.replace(/^label:/, "") }));
  }
  return { ok: true, value: mine };
}

/** Puts one of the person's own pages back, by the take-down's number. The founder's take-down is not theirs to undo. */
export async function putBackMyPage(input: unknown, ctx: PersonContext): Promise<Result<TakenDown>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const raw = field(input, "takedownId");
  const takedownId = typeof raw === "string" && /^[1-9][0-9]{0,15}$/.test(raw) ? Number(raw) : raw;
  const named = await pageInNamedSpace(person.value.principal, field(input, "artifactId"), field(input, "space"), ctx);
  if (!named.ok) return named;
  return putBackArtifact(
    { artifactId: field(input, "artifactId"), takedownId },
    { principal: person.value.principal, store: ctx.store, now: ctx.now },
  );
}

// Shared spaces (T-0210, R-0026 §2). A person's own space is implicit and is not listed here: the app shows it itself. Session capabilities only: no key, tool or `/v1` call lists or makes a space.
/** How many spaces a person may create unless `accounts.limit_spaces` says otherwise (FDN-092: more than this is meant to be part of a paid package later). */
export const SPACES_CREATED_DEFAULT = 3;
/** The most spaces a person belongs to (R-0026 §2). */
export const SPACES_MEMBER_MAX = 20;

/** What a person sees of a space they belong to: never another member's account or sign-in name. */
export interface MySpace {
  id: string;
  /** Written by the person who made it: untrusted text, a screen must draw it as text. */
  name: string;
  role: SpaceRole;
}

/** A space in the person's own list: `publicPages` is false where the space forbids public pages (T-0217), so the app stops offering "Make public…". For every member, never for others. */
export interface MyListedSpace extends MySpace {
  publicPages: boolean;
}

/** The shared spaces the signed-in person belongs to, by name, each with their role. A space whose creator is suspended is listed only to its Admins. */
export async function listMySpaces(input: unknown, ctx: PersonContext): Promise<Result<{ spaces: MyListedSpace[] }>> {
  const person = await personOf(input, ctx, false);
  if (!person.ok) return person;
  return { ok: true, value: { spaces: await ctx.store.listSpaces(person.value.principal.account!) } };
}

/**
 * Makes a shared space with the signed-in person as its Admin. The name follows the rules of a folder's (1 to 60 characters, no control or invisible character; names of spaces need not
 * be unique). At most `SPACES_CREATED_DEFAULT` spaces per person unless their account row says more (`accounts.limit_spaces`), and at most `SPACES_MEMBER_MAX` memberships; both are
 * counted in the statement that writes. The id is fresh and is checked, as it is written, not to be an account's.
 */
export async function createMySpace(input: unknown, ctx: PersonContext): Promise<Result<MySpace>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const name = folderName(field(input, "name"), "space");
  if (!name.ok) return name;
  const id = crypto.randomUUID();
  const made = await ctx.store.createSpace({ id, name: name.value, createdBy: person.value.principal.account!, at: ctx.now.toISOString(), max: { created: SPACES_CREATED_DEFAULT, member: SPACES_MEMBER_MAX } });
  switch (made.kind) {
    case "created":
      return { ok: true, value: { id, name: name.value, role: "admin" } };
    case "created_limit":
      return fail("limit_reached", `you have made ${made.max === 1 ? "the one space" : `${made.max} spaces`} your account may make, so nothing was made`);
    case "member_limit":
      return fail("limit_reached", `you belong to ${SPACES_MEMBER_MAX} spaces, the most there can be, so nothing was made`);
    case "refused":
      return fail("unavailable", "the space could not be made just now, so nothing was made. Please try again");
  }
}

// Inviting people to a shared space, its members, leaving and removing, and the public-pages setting (T-0217, R-0026 §2 and §3, FDN-091, FDN-094). Every capability here is the person's own
// session (`personOf`) and every write also needs the form token: no key, connection, `/v1` route or tool carries either, so an agent never invites, removes or changes the setting. A person
// who cannot see the space at all (not a member, or a Viewer or Contributor of a space that is not served) gets the one unknown-space answer, whatever they asked; a member who sees it but
// is not an Admin gets a plain refusal. The space is judged before any other input, so the answer to a malformed field does not tell a stranger the space exists.

/** The most members a space has (R-0026 §2). */
export const SPACE_MEMBERS_MAX = 50;
/** The most live invites a space has at once (R-0026 §2). */
export const SPACE_INVITES_MAX = 50;
/** The words for the last Admin who tries to leave or is removed (nothing is changed). */
export const LAST_ADMIN_WORDS = "this is the last Admin of the space, and a space needs one. Invite someone as an Admin first.";
const SPACE_FULL_WORDS = "This space has 50 members, the most there can be. Ask an Admin of the space to make room, then use the link again.";
const SPACES_FULL_WORDS = "You belong to 20 spaces, the most there can be. Leave one, then use the link again.";
const SPACE_ROLES = ["viewer", "contributor", "admin"] as const;
const rankOfSpaceRole = (role: SpaceRole): number => (role === "admin" ? 3 : role === "contributor" ? 2 : 1);
const noSuchPerson = () => fail("not_found", "no such person");

/**
 * A space the person may manage (an Admin, by the rule), or why not: the unknown-space answer where they cannot see it, a plain refusal (`refused`, with words) where they are a member who
 * cannot manage it. `what` finishes "only an Admin of a space can …".
 */
async function spaceToManage(person: { principal: AgentPrincipal }, ctx: { store: ArtifactStore }, raw: unknown, what: string): Promise<Result<{ id: string }>> {
  const seen = await spaceAccess(person, ctx, raw, "view");
  if (!seen.ok) return seen;
  if (seen.value.role !== "manage") return fail("refused", `only an Admin of a space can ${what}.`);
  return { ok: true, value: { id: seen.value.id } };
}

/** The opaque name of a member of one space for Remove: an HMAC of the space and the account, so it is not the account id, differs in every space, and is no page's author key. */
const memberHandle = (space: string, accountId: string, ctx: { authorKeySecret?: string }) => authorKeyOf(`space:${space}`, accountId, ctx.authorKeySecret ?? "");

/**
 * Makes an invite link to a space, for a role (viewer, contributor or admin), as one of its Admins. The secret is in the answer and nowhere else: a link is a secret that grants a role on every
 * page of the space, stored as its SHA-256, single-use, and valid for as long as a page invite (`INVITE_SECONDS`). At most `SPACE_INVITES_MAX` live per space, counted in the writing statement. A
 * session inside the hold of a join by address makes none.
 */
export async function makeSpaceInvite(input: unknown, ctx: PersonContext): Promise<Result<{ secret: string; spaceId: string; role: SpaceRole; expiresAt: string }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const space = await spaceToManage(person.value, ctx, field(input, "space"), "invite people");
  if (!space.ok) return space;
  const role = field(input, "role");
  if (role !== "viewer" && role !== "contributor" && role !== "admin") return fail("invalid_request", 'role must be "viewer", "contributor" or "admin"');
  if (person.value.session.held) return fail("held", "this session may not invite yet");
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const secret = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  const at = ctx.now.toISOString();
  const expiresAt = new Date(ctx.now.getTime() + INVITE_SECONDS * 1000).toISOString();
  const made = await ctx.store.makeSpaceInvite({ id: crypto.randomUUID(), fingerprint: await sha256Hex(secret), space: space.value.id, role, by: person.value.principal.account!, at, expiresAt, maxLive: SPACE_INVITES_MAX });
  if (made === "full") return fail("limit_reached", `this space has ${SPACE_INVITES_MAX} live invites already. Revoke one, or wait for one to end, then try again.`);
  if (made === "none") return fail("conflict", "this space cannot take an invite just now, so none was made.");
  return { ok: true, value: { secret, spaceId: space.value.id, role, expiresAt } };
}

/** Who belongs to a space and its live invites, for its Admins. */
export interface SpaceAccess {
  /** Each member: `handle` (the opaque name Remove takes, not an account id and no use in another space), a display name (null if they have none; untrusted text, draw it as text), the role, and `you`. */
  members: { handle: string; name: string | null; role: SpaceRole; since: string; you: boolean }[];
  /** Each live invite: its id (for Revoke), the role and when it ends. Never a secret. */
  invites: { inviteId: string; role: SpaceRole; createdAt: string; expiresAt: string }[];
  publicPages: boolean;
  max: { invites: number; members: number };
}

/** The members and live invites of a space, for its Admins. Never an account id, a sign-in name or an address. */
export async function listSpaceAccess(input: unknown, ctx: PersonContext): Promise<Result<SpaceAccess>> {
  const person = await personOf(input, ctx, false);
  if (!person.ok) return person;
  const space = await spaceToManage(person.value, ctx, field(input, "space"), "see who belongs to it");
  if (!space.ok) return space;
  const me = person.value.principal.account!;
  const rows = await ctx.store.spaceMembers(space.value.id);
  const names = await ctx.store.displayNames(rows.map((r) => r.accountId));
  const members = await Promise.all(rows.map(async (r) => ({ handle: await memberHandle(space.value.id, r.accountId, ctx), name: names.get(r.accountId) ?? null, role: r.role, since: r.addedAt, you: r.accountId === me })));
  const live = await ctx.store.liveSpaceInvites(space.value.id, ctx.now.toISOString());
  const facts = await ctx.store.memberSpace(space.value.id, me);
  return {
    ok: true,
    value: { members, invites: live.map((i) => ({ inviteId: i.id, role: i.role, createdAt: i.createdAt, expiresAt: i.expiresAt })), publicPages: facts?.publicPages ?? true, max: { invites: SPACE_INVITES_MAX, members: SPACE_MEMBERS_MAX } },
  };
}

/** Ends one live invite of a space, for its Admins. Used, ended and unknown ids are "no such invite". */
export async function revokeSpaceInvite(input: unknown, ctx: PersonContext): Promise<Result<{ revoked: true }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const space = await spaceToManage(person.value, ctx, field(input, "space"), "revoke an invite");
  if (!space.ok) return space;
  const inviteId = field(input, "inviteId");
  if (typeof inviteId !== "string" || !ARTIFACT_ID.test(inviteId)) return noSuchInvite();
  const done = await ctx.store.revokeSpaceInvite({ space: space.value.id, inviteId, by: person.value.principal.account!, at: ctx.now.toISOString() });
  return done ? { ok: true, value: { revoked: true } } : noSuchInvite();
}

/**
 * Removes a member (`person` is a `handle` from `listSpaceAccess`), for the space's Admins. The one write ends, in the same transaction, the person's live invites to the space and their page
 * invites of its pages, their pins of its pages and their grants on them, so that at the next request they read nothing of it. The last Admin is never removed (`LAST_ADMIN_WORDS`).
 * An Admin who names their own handle leaves.
 */
export async function removeSpaceMember(input: unknown, ctx: PersonContext): Promise<Result<{ removed: true }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const space = await spaceToManage(person.value, ctx, field(input, "space"), "remove a member");
  if (!space.ok) return space;
  if (person.value.session.held) return fail("held", "this session may not remove people yet");
  const handle = field(input, "person");
  if (typeof handle !== "string" || !/^[0-9a-f]{32}$/.test(handle)) return noSuchPerson();
  for (const member of await ctx.store.spaceMembers(space.value.id)) {
    if ((await memberHandle(space.value.id, member.accountId, ctx)) !== handle) continue;
    const done = await ctx.store.removeSpaceMember({ space: space.value.id, account: member.accountId, by: person.value.principal.account!, at: ctx.now.toISOString() });
    if (done === "last_admin") return fail("conflict", LAST_ADMIN_WORDS);
    return done === "removed" ? { ok: true, value: { removed: true } } : noSuchPerson();
  }
  return noSuchPerson();
}

/** Any member leaves the space they see. The last live Admin cannot (`LAST_ADMIN_WORDS`). The same ending as a removal. */
export async function leaveSpace(input: unknown, ctx: PersonContext): Promise<Result<{ left: true }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const space = await spaceAccess(person.value, ctx, field(input, "space"), "view");
  if (!space.ok) return space;
  const me = person.value.principal.account!;
  const done = await ctx.store.removeSpaceMember({ space: space.value.id, account: me, by: me, at: ctx.now.toISOString() });
  if (done === "last_admin") return fail("conflict", LAST_ADMIN_WORDS);
  return done === "removed" ? { ok: true, value: { left: true } } : noSuchSpace();
}

/**
 * Allows or forbids public pages in a space (FDN-094), for its Admins. Forbidding makes every public page of the space private and clears the visitor edits of its pages in the same batch,
 * and answers how many pages were made private; allowing changes no page. While it is off no route makes a page of the space public (`setMyPageVisibility`, `moveMyPagesToSpace` and the
 * writing statements read the same column).
 */
export async function setSpacePublicPages(input: unknown, ctx: PersonContext): Promise<Result<{ publicPages: boolean; madePrivate: number }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const space = await spaceToManage(person.value, ctx, field(input, "space"), "change whether it allows public pages");
  if (!space.ok) return space;
  if (field(input, "publicPages") === false && person.value.session.held) return fail("held", "this session may not turn public pages off yet");
  const allow = field(input, "publicPages");
  if (typeof allow !== "boolean") return fail("invalid_request", "publicPages must be true or false");
  const done = await ctx.store.setSpacePublicPages({ space: space.value.id, by: person.value.principal.account!, publicPages: allow });
  if (done === null) return noSuchSpace();
  return { ok: true, value: { publicPages: allow, madePrivate: done.madePrivate } };
}

/** Renames a shared space, for its Admins. The name follows the rules of creating one (`folderName`); the space is judged before the name, so a stranger learns nothing from a bad name. */
export async function renameSpace(input: unknown, ctx: PersonContext): Promise<Result<{ id: string; name: string }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const space = await spaceToManage(person.value, ctx, field(input, "space"), "rename it");
  if (!space.ok) return space;
  const name = folderName(field(input, "name"), "space");
  if (!name.ok) return name;
  const done = await ctx.store.renameSpace({ space: space.value.id, by: person.value.principal.account!, name: name.value });
  return done ? { ok: true, value: { id: space.value.id, name: name.value } } : noSuchSpace();
}

/**
 * Sets a member's role (`person` is a `handle` from `listSpaceAccess`) to viewer, contributor or admin, for the space's Admins. An Admin may lower themselves only while another live Admin
 * remains (`LAST_ADMIN_WORDS` otherwise); the writing statement re-checks both, so two Admins lowering each other at once cannot leave none. Roles are read at each call, so the change
 * is in force for the member's open session at its next request.
 */
export async function setSpaceMemberRole(input: unknown, ctx: PersonContext): Promise<Result<{ role: SpaceRole }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const space = await spaceToManage(person.value, ctx, field(input, "space"), "change a member's role");
  if (!space.ok) return space;
  if (person.value.session.held) return fail("held", "this session may not change roles yet");
  const role = field(input, "role");
  if (role !== "viewer" && role !== "contributor" && role !== "admin") return fail("invalid_request", 'role must be "viewer", "contributor" or "admin"');
  const handle = field(input, "person");
  if (typeof handle !== "string" || !/^[0-9a-f]{32}$/.test(handle)) return noSuchPerson();
  for (const member of await ctx.store.spaceMembers(space.value.id)) {
    if ((await memberHandle(space.value.id, member.accountId, ctx)) !== handle) continue;
    const done = await ctx.store.setSpaceMemberRole({ space: space.value.id, account: member.accountId, role, by: person.value.principal.account! });
    if (done === "last_admin") return fail("conflict", LAST_ADMIN_WORDS);
    return done === "set" ? { ok: true, value: { role } } : noSuchPerson();
  }
  return noSuchPerson();
}

/**
 * Deletes a shared space, for its Admins, only when it owns no page in any state (shown, archived or taken down) and so no picture. The writing statement checks that again, so a page moved in at
 * the same moment cannot be lost. One batch removes the space, its memberships, invites, folders and pins; afterwards its id answers as an unknown one everywhere, and the creator has the slot back.
 */
export async function deleteSpace(input: unknown, ctx: PersonContext): Promise<Result<{ deleted: true }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const space = await spaceToManage(person.value, ctx, field(input, "space"), "delete it");
  if (!space.ok) return space;
  if (person.value.session.held) return fail("held", "this session may not delete a space yet");
  const done = await ctx.store.deleteSpace({ space: space.value.id, by: person.value.principal.account! });
  if (done === "has_pages") return fail("conflict", "this space still has pages, shown, archived or taken down. Move them to another space or delete them first, then delete the space.");
  return done === "deleted" ? { ok: true, value: { deleted: true } } : noSuchSpace();
}

/** What one page's move answered: done (`moved` false when the page was already in the target, so nothing changed), or the refusal's code and its fixed words. */
export type MovePageAnswer = { artifactId: string | null; ok: true; moved: boolean } | { artifactId: string | null; ok: false; code: string; message: string };

/**
 * Moves pages from one space to another (T-0211, R-0026 §3, R-0020 §6.4): the one transfer of ownership. `target` is a shared space's id, or absent for the caller's own personal space;
 * `artifactIds` is at most BULK_PAGES_MAX ids, each judged alone and answered in turn (a page named twice is done once). Session and form token only: no key, tool or `/v1` call moves a page.
 * Who may: the owner of a page in their personal space, into a space where they are Contributor or Admin; an Admin of a shared space, out of it, into their personal space or a space where
 * they are Contributor or Admin. Nobody else: a Viewer, a Contributor, a person with only a grant and a non-member get the unknown-page answer, byte for byte the one for an id that does
 * not exist, and a target the caller cannot use is the one unknown-space answer before anything is done (an account's id is no space). A page that is archived, taken down or not shown is not
 * moved (the manager is told; everyone else gets the unknown answer). The write re-checks every role and the target's limits (`ArtifactStore.movePage`). A moved page keeps its link,
 * versions, comments, pictures, data and grants; it lands unfiled, becomes private if the target forbids public pages, and its unaccepted invite links end.
 * A session inside the hold of a join by address (`Session.held`, FDN-096) moves no page: the call answers `held` as a whole, only where a page would have been moved, and nothing is written.
 */
export async function moveMyPagesToSpace(input: unknown, ctx: PersonContext): Promise<Result<{ results: MovePageAnswer[] }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const principal = person.value.principal;
  const account = principal.account!;
  const ids = field(input, "artifactIds");
  if (!Array.isArray(ids) || ids.length === 0) return fail("invalid_request", "artifactIds must be a list of pages");
  if (ids.length > BULK_PAGES_MAX) return fail("invalid_request", `name at most ${BULK_PAGES_MAX} pages at once`);
  const named = field(input, "target");
  let to = account;
  if (named !== undefined) {
    const access = await spaceAccess(person.value, ctx, named, "edit");
    if (!access.ok) return access;
    to = access.value.id;
  }
  const results: MovePageAnswer[] = [];
  const seen = new Set<string>();
  const refused = (artifactId: string | null, code: string, message: string): MovePageAnswer => ({ artifactId, ok: false, code, message });
  for (const raw of ids) {
    const artifactId = typeof raw === "string" && ARTIFACT_ID.test(raw) ? raw : null;
    if (artifactId === null) {
      results.push(refused(null, "not_found", "no such artifact"));
      continue;
    }
    if (seen.has(artifactId)) continue;
    seen.add(artifactId);
    try {
      const state = await ctx.store.stateOf(artifactId, account);
      // Out of the person's own space as its owner; out of a shared space only as its Admin (the rule gives "manage"). Anything else is the unknown answer.
      const own = state !== null && state.owner === account;
      const admin = state !== null && state.owner !== null && state.space !== null && state.space.role === "admin" && roleOfState(principal, state) === "manage";
      if (!state || state.owner === null || (!own && !admin)) {
        results.push(refused(artifactId, "not_found", "no such artifact"));
        continue;
      }
      if (state.owner === to) {
        results.push({ artifactId, ok: true, moved: false });
        continue;
      }
      if (!state.live || state.ownerSuspended) {
        results.push(refused(artifactId, "conflict", "this page is archived or taken down, so it was not moved. Put it back first"));
        continue;
      }
      // A session inside the hold moves no page between spaces (FDN-096, T-0227): the one answer for the whole call, given only where the move would have been made (after every check that tells a
      // caller nothing new), so nothing was written before it and nothing is written after.
      if (person.value.session.held) return fail("held", "this session may not move pages between spaces yet");
      const done = await ctx.store.movePage({ artifactId, from: state.owner, to, caller: account, at: ctx.now.toISOString(), defaults: { bytes: ACCOUNT_LIMITS.storageBytes, pages: ACCOUNT_LIMITS.pages } });
      results.push(
        done === "moved" ? { artifactId, ok: true, moved: true }
        : done === "limit_pages" ? refused(artifactId, "limit_reached", "that space has reached its limit of pages, so the page was not moved")
        : done === "limit_bytes" ? refused(artifactId, "limit_reached", "that space has reached its limit of stored pages and images, so the page was not moved")
        : refused(artifactId, "not_found", "no such artifact"),
      );
    } catch {
      results.push(refused(artifactId, "unavailable", "storage failed"));
    }
  }
  return { ok: true, value: { results } };
}

// Folders of the Pages screen (T-0118, FDN-065). A person's own, nested, in the app only: no key and no agent sees or changes one. Every
// capability takes the session's token (and the form token for a change). The account is the session's; every folder and page named is
// checked against it, and one that is not the account's answers exactly as one that does not exist.
/** The longest folder name, in code points. */
export const FOLDER_NAME_MAX = 60;
/** The deepest a folder may sit: a folder at the top level is at depth 1. */
export const FOLDER_DEPTH_MAX = 8;
/** The most folders an account may have. */
export const FOLDERS_PER_ACCOUNT_MAX = 200;
/** The most pages and folders one move may name. */
export const MOVE_ITEMS_MAX = 100;

export interface MyFolder {
  id: string;
  /** Written by the person: untrusted text, a screen must draw it as text. */
  name: string;
  parentId: string | null;
  createdAt: string;
  /** Pages that sit directly in it, taken down or not. */
  pages: number;
  /** Folders that sit directly in it. */
  folders: number;
}

const FOLDER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const noSuchFolder = () => fail("not_found", "no such folder");
const noSuchPageOrFolder = () => fail("not_found", "no such page or folder");

/** The name as it is kept, or why not: trimmed, 1 to FOLDER_NAME_MAX code points, no control, format or line characters. */
function folderName(raw: unknown, what = "folder"): Result<string> {
  if (typeof raw !== "string") return fail("invalid_request", "name must be text");
  const name = raw.trim();
  const length = [...name].length;
  if (length < 1 || length > FOLDER_NAME_MAX) return fail("invalid_request", `a ${what} name is 1 to ${FOLDER_NAME_MAX} characters`);
  if (/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}\p{Co}]/u.test(name)) return fail("invalid_request", `a ${what} name may not hold control or invisible characters`);
  return { ok: true, value: name };
}

/**
 * Whose folders a request is about (T-0210): the person's own when no space is named, else a shared space they may use at the role `need` (the one unknown answer otherwise).
 * `shownOnly`: the person sees only what the space shows them (a Viewer or Contributor does not count an archived page).
 */
async function foldersOf(person: { session: Session; principal: AgentPrincipal }, ctx: PersonContext, input: unknown, need: Role): Promise<Result<{ owner: string; inSpace: boolean; shownOnly: boolean }>> {
  const named = field(input, "space");
  if (named === undefined) return { ok: true, value: { owner: person.session.accountId, inSpace: false, shownOnly: false } };
  const access = await spaceAccess(person, ctx, named, need);
  return access.ok ? { ok: true, value: { owner: access.value.id, inSpace: true, shownOnly: access.value.role !== "manage" } } : access;
}
const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The account's folders, as a tree to ask questions of. Walks are bounded, so a loop that should never be there could not hang a request. */
class FolderTree {
  readonly byId = new Map<string, FolderRow>();
  constructor(readonly rows: FolderRow[]) {
    for (const row of rows) this.byId.set(row.id, row);
  }
  childrenOf(parentId: string | null): FolderRow[] {
    return this.rows.filter((row) => row.parentId === parentId);
  }
  /** 0 for the top level, 1 for a folder in it, and so on. */
  depthOf(id: string | null): number {
    let depth = 0;
    let at = id;
    for (let i = 0; at !== null && i <= FOLDERS_PER_ACCOUNT_MAX; i++) {
      depth++;
      at = this.byId.get(at)?.parentId ?? null;
    }
    return depth;
  }
  /** How many levels the folder and everything inside it take: a folder with no folder inside it is 1. */
  heightOf(id: string, visited: ReadonlySet<string> = new Set()): number {
    // A folder met twice on the way down is a loop that should not exist: it adds nothing.
    if (visited.has(id)) return 0;
    const next = new Set(visited).add(id);
    return 1 + Math.max(0, ...this.childrenOf(id).map((child) => this.heightOf(child.id, next)));
  }
  /** Whether `id` is `ancestor` or sits anywhere inside it. */
  isWithin(id: string | null, ancestor: string): boolean {
    let at = id;
    for (let i = 0; at !== null && i <= FOLDERS_PER_ACCOUNT_MAX; i++) {
      if (at === ancestor) return true;
      at = this.byId.get(at)?.parentId ?? null;
    }
    return false;
  }
}

const myFolder = (tree: FolderTree, row: FolderRow): MyFolder => ({
  id: row.id,
  name: row.name,
  parentId: row.parentId,
  createdAt: row.createdAt,
  pages: row.pages,
  folders: tree.childrenOf(row.id).length,
});
const NAME_TAKEN = "a folder with that name is in that place already, so nothing was changed";
/** Whether `names` holds two that read the same, or one that `taken` has. */
const clash = (names: string[], taken: string[]) => names.some((name, i) => taken.some((t) => sameName(t, name)) || names.slice(0, i).some((n) => sameName(n, name)));

/** The signed-in person's folders, by name. */
export async function listMyFolders(input: unknown, ctx: PersonContext): Promise<Result<{ folders: MyFolder[] }>> {
  const person = await personOf(input, ctx, false);
  if (!person.ok) return person;
  const whose = await foldersOf(person.value, ctx, input, "view");
  if (!whose.ok) return whose;
  const tree = new FolderTree(await ctx.store.listFolders(whose.value.owner, whose.value.shownOnly));
  const folders = tree.rows.map((row) => myFolder(tree, row)).sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || a.id.localeCompare(b.id));
  return { ok: true, value: { folders } };
}

/** Makes a folder at the top level, or inside one of the person's own (`parentId`). */
export async function makeMyFolder(input: unknown, ctx: PersonContext): Promise<Result<MyFolder>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const name = folderName(field(input, "name"));
  if (!name.ok) return name;
  const whose = await foldersOf(person.value, ctx, input, "edit");
  if (!whose.ok) return whose;
  const rawParent = field(input, "parentId");
  if (rawParent !== undefined && rawParent !== null && (typeof rawParent !== "string" || !FOLDER_ID.test(rawParent))) return noSuchFolder();
  const parentId = typeof rawParent === "string" ? rawParent : null;
  const owner = whose.value.owner;
  const tree = new FolderTree(await ctx.store.listFolders(owner));
  if (parentId !== null && !tree.byId.has(parentId)) return noSuchFolder();
  if (tree.depthOf(parentId) + 1 > FOLDER_DEPTH_MAX) return fail("limit_reached", `folders go at most ${FOLDER_DEPTH_MAX} levels deep, so nothing was made`);
  if (tree.rows.length >= FOLDERS_PER_ACCOUNT_MAX) return fail("limit_reached", `${whose.value.inSpace ? "a space" : "an account"} may have ${FOLDERS_PER_ACCOUNT_MAX} folders, so nothing was made`);
  if (clash([name.value], tree.childrenOf(parentId).map((f) => f.name))) return fail("conflict", NAME_TAKEN);
  const id = crypto.randomUUID();
  const createdAt = ctx.now.toISOString();
  const made = await ctx.store.createFolder({ id, owner, name: name.value, parentId, createdAt, max: FOLDERS_PER_ACCOUNT_MAX });
  if (!made) return fail("conflict", "the folders changed while this was made, so nothing was changed. Please try again");
  return { ok: true, value: { id, name: name.value, parentId, createdAt, pages: 0, folders: 0 } };
}

/** Renames one of the person's folders. */
export async function renameMyFolder(input: unknown, ctx: PersonContext): Promise<Result<{ id: string; name: string }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const name = folderName(field(input, "name"));
  if (!name.ok) return name;
  const whose = await foldersOf(person.value, ctx, input, "edit");
  if (!whose.ok) return whose;
  const id = field(input, "folderId");
  if (typeof id !== "string" || !FOLDER_ID.test(id)) return noSuchFolder();
  const owner = whose.value.owner;
  const tree = new FolderTree(await ctx.store.listFolders(owner));
  const folder = tree.byId.get(id);
  if (!folder) return noSuchFolder();
  if (clash([name.value], tree.childrenOf(folder.parentId).filter((f) => f.id !== id).map((f) => f.name))) return fail("conflict", NAME_TAKEN);
  const done = await ctx.store.renameFolder(owner, id, name.value);
  if (done === "missing") return noSuchFolder();
  return done === "exists" ? fail("conflict", NAME_TAKEN) : { ok: true, value: { id, name: name.value } };
}

/**
 * Deletes one of the person's folders. Never a page: the pages and folders in it move up to its parent (the top level if it had none), in the
 * same transaction. Refused, with nothing changed, if a folder in it has the name of one already in the parent.
 */
export async function deleteMyFolder(input: unknown, ctx: PersonContext): Promise<Result<{ id: string; movedUp: { pages: number; folders: number } }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const whose = await foldersOf(person.value, ctx, input, "edit");
  if (!whose.ok) return whose;
  const id = field(input, "folderId");
  if (typeof id !== "string" || !FOLDER_ID.test(id)) return noSuchFolder();
  const owner = whose.value.owner;
  const tree = new FolderTree(await ctx.store.listFolders(owner));
  const folder = tree.byId.get(id);
  if (!folder) return noSuchFolder();
  const inside = tree.childrenOf(id);
  const beside = tree.childrenOf(folder.parentId).filter((f) => f.id !== id);
  if (clash(inside.map((f) => f.name), beside.map((f) => f.name))) {
    return fail("conflict", "a folder inside it has the name of a folder next to it, so nothing was deleted. Rename one of them first");
  }
  let done: Awaited<ReturnType<typeof ctx.store.deleteFolder>>;
  try {
    done = await ctx.store.deleteFolder(owner, id);
  } catch {
    return fail("unavailable", "the folders could not be changed just now, so nothing was deleted. Please try again");
  }
  if (done === "missing") return noSuchFolder();
  if (done === "exists") return fail("conflict", "the folders changed while this was deleted, so nothing was changed. Please try again");
  return { ok: true, value: { id, movedUp: { pages: folder.pages, folders: inside.length } } };
}

/**
 * Moves pages and folders, named by id, into one of the person's folders (`to`) or to the top level (`to` null): all of them or none. A page
 * keeps its link, versions, comments, state, picture and whether it is archived; only where it is shown changes.
 */
export async function moveMyItems(input: unknown, ctx: PersonContext): Promise<Result<{ moved: { pages: number; folders: number } }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const whose = await foldersOf(person.value, ctx, input, "edit");
  if (!whose.ok) return whose;
  const lists: string[][] = [];
  for (const key of ["pageIds", "folderIds"]) {
    const raw = field(input, key);
    if (raw === undefined) {
      lists.push([]);
      continue;
    }
    if (!Array.isArray(raw) || raw.length > MOVE_ITEMS_MAX) return fail("invalid_request", `${key} must be a list of at most ${MOVE_ITEMS_MAX} ids`);
    // An id of the wrong shape names nothing: the answer is the one for a stranger's id.
    if (raw.some((id) => typeof id !== "string" || !FOLDER_ID.test(id))) return noSuchPageOrFolder();
    lists.push([...new Set(raw as string[])]);
  }
  const [pageIds, folderIds] = lists as [string[], string[]];
  if (pageIds.length + folderIds.length < 1 || pageIds.length + folderIds.length > MOVE_ITEMS_MAX) {
    return fail("invalid_request", `name 1 to ${MOVE_ITEMS_MAX} pages and folders to move`);
  }
  const rawTo = field(input, "to");
  if (rawTo !== null && (typeof rawTo !== "string" || !FOLDER_ID.test(rawTo))) return rawTo === undefined ? fail("invalid_request", "to must be a folder, or null for the top level") : noSuchFolder();
  const to = rawTo as string | null;
  const owner = whose.value.owner;
  const house = !whose.value.inSpace && person.value.principal.house === true;
  const tree = new FolderTree(await ctx.store.listFolders(owner));
  if (to !== null && !tree.byId.has(to)) return noSuchFolder();
  if (folderIds.some((id) => !tree.byId.has(id))) return noSuchPageOrFolder();
  const owned = await ctx.store.ownedPages(owner, house, pageIds);
  if (owned.length !== pageIds.length) return noSuchPageOrFolder();
  // In a shared space each page is filed by the rule, one by one (T-0210): a page that is not shown (archived, taken down, a creator suspended) is the unknown answer to a Contributor, an Admin still files it.
  if (whose.value.inSpace) {
    const states = await Promise.all(pageIds.map((id) => ctx.store.stateOf(id, person.value.principal.account!)));
    if (states.some((state) => !state || state.owner !== owner || !atLeast(roleOfState(person.value.principal, state), "edit"))) return noSuchPageOrFolder();
  }
  // Never into itself or anything inside it, and never deeper than the limit.
  if (folderIds.some((id) => tree.isWithin(to, id))) return fail("invalid_request", "a folder cannot be moved into itself or into a folder inside it");
  const depthTo = tree.depthOf(to);
  // The top level is always allowed: it can only make things shallower.
  if (to !== null && folderIds.some((id) => depthTo + tree.heightOf(id) > FOLDER_DEPTH_MAX)) return fail("limit_reached", `folders go at most ${FOLDER_DEPTH_MAX} levels deep, so nothing was moved`);
  const moving = new Set(folderIds);
  if (clash(folderIds.map((id) => tree.byId.get(id)!.name), tree.childrenOf(to).filter((f) => !moving.has(f.id)).map((f) => f.name))) {
    return fail("conflict", NAME_TAKEN);
  }
  let done: Awaited<ReturnType<typeof ctx.store.moveItems>>;
  try {
    done = await ctx.store.moveItems({ owner, house, folderIds, pageIds, to });
  } catch {
    return fail("unavailable", "the folders could not be changed just now, so nothing was moved. Please try again");
  }
  if (done === "cycle") return fail("invalid_request", "a folder cannot be moved into itself or into a folder inside it");
  if (done === "exists") return fail("conflict", NAME_TAKEN);
  return { ok: true, value: { moved: { pages: pageIds.length, folders: folderIds.length } } };
}

// A person's own keys (R-0010 §3 steps 4 to 8, §6.1, T-0066): the signed-in person makes, lists and revokes the keys
// of their own account, sharing the rules of the founder's capabilities above. The account is always the session's;
// no input names one. A key is shown once, in the answer to making it, and is stored only as its SHA-256.
export interface MyKey {
  keyId: string;
  /** Written by the person: untrusted text, a page must escape it. */
  name: string;
  createdAt: string;
  inUse: boolean;
}
export interface MyKeys {
  keys: MyKey[];
  inUse: number;
  /** How many keys may be in use at once. */
  max: number;
}

/** The signed-in person's keys, newest first: name, when made, in use or revoked. Never the key or its fingerprint. */
export async function listMyKeys(input: unknown, ctx: PersonContext): Promise<Result<MyKeys>> {
  const person = await personOf(input, ctx, false);
  if (!person.ok) return person;
  const rows = await ctx.store.listAccountKeys(person.value.session.accountId);
  const keys = rows.map((row): MyKey => ({ keyId: row.keyId, name: row.name, createdAt: row.createdAt, inUse: row.revokedAt === null }));
  return { ok: true, value: { keys, inUse: keys.filter((k) => k.inUse).length, max: MAX_ACCOUNT_KEYS } };
}

/** Makes a key for the signed-in person's own account. The key is in the answer and nowhere else. */
export async function makeMyKey(input: unknown, ctx: PersonContext): Promise<Result<IssuedKey>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  // A key outlives the session and the way that made it: a session inside the hold may not make one (T-0094, S5).
  if (person.value.session.held) return fail("held", "this session may not make a key yet");
  const name = keyName(input);
  if (!name.ok) return name;
  return issueKey(person.value.session.accountId, name.value, ctx);
}

/** Revokes one key of the signed-in person's own account. Another account's key, or a made-up id, is "no such key". */
export async function revokeMyKey(input: unknown, ctx: PersonContext): Promise<Result<{ keyId: string; revoked: true }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const keyId = field(input, "keyId");
  if (typeof keyId !== "string" || !ACCOUNT_ID.test(keyId)) return fail("not_found", "no such key");
  const found = await ctx.store.revokeAccountKey({ accountId: person.value.session.accountId, keyId, at: ctx.now.toISOString() });
  return found ? { ok: true, value: { keyId, revoked: true } } : fail("not_found", "no such key");
}

// The agents a person allowed through OAuth (R-0011 §6, §8, §9; T-0071). A grant lives in the authorization library's
// KV, not in `ArtifactStore`; the adapter supplies the small interface below (as it supplies `findGrant`), and the core
// imports no library type. The account is always the session's; no input names one.

/** One grant as the library holds it, reduced to what the core reads. `createdAt` and `expiresAt` are Unix seconds. */
export interface AgentGrant {
  grantId: string;
  clientId: string;
  /** Unencrypted, written when the Allow was made: `{ clientName }` (see `AGENT_NAME_MAX`). Untrusted text. */
  metadata: unknown;
  createdAt: number;
  expiresAt?: number;
}
/** What the adapter supplies. Both may throw; the capabilities turn that into a `Result` error. */
export interface AgentGrants {
  /** Every grant of one account (the adapter pages through the library's list). */
  listGrants(accountId: string): Promise<AgentGrant[]>;
  /** Deletes one grant of that account and its tokens. */
  revokeGrant(accountId: string, grantId: string): Promise<void>;
}
export interface AgentContext extends PersonContext {
  grants: AgentGrants;
}

/** O4 (FDN-047): at most 10 allowed agents, that is 10 different clients, an account. */
export const MAX_ALLOWED_AGENTS = 10;
/** The longest client name kept for display, in UTF-16 units; the Allow page writes at most this much into `metadata`. */
export const AGENT_NAME_MAX = 100;
const GRANT_ID = /^[A-Za-z0-9_-]{16}$/;

export interface MyAgent {
  /** The handle Revoke needs. Not a secret: it opens nothing without the session and the form token. */
  agentId: string;
  /** Written by a stranger: untrusted text, a page must escape it. Never empty. */
  name: string;
  allowedAt: string;
}

function agentName(metadata: unknown): string {
  const name = typeof metadata === "object" && metadata !== null ? (metadata as Record<string, unknown>).clientName : undefined;
  return typeof name === "string" && name.trim() !== "" ? name.trim().slice(0, AGENT_NAME_MAX) : "An agent";
}

/** Live grants of an account, newest first (the library pages by key order). */
async function liveGrants(grants: AgentGrants, accountId: string, nowSeconds: number): Promise<AgentGrant[]> {
  const all = await grants.listGrants(accountId);
  return all
    .filter((g) => g.expiresAt === undefined || g.expiresAt > nowSeconds)
    .sort((a, b) => b.createdAt - a.createdAt || (a.grantId < b.grantId ? 1 : -1));
}

const unavailable = () => fail("unavailable", "the allowed agents could not be read just now");

/** The signed-in person's allowed agents, newest first. A storage failure is an `unavailable` error, never a throw. */
export async function listMyAgents(input: unknown, ctx: AgentContext): Promise<Result<{ agents: MyAgent[] }>> {
  const person = await personOf(input, ctx, false);
  if (!person.ok) return person;
  try {
    const grants = await liveGrants(ctx.grants, person.value.session.accountId, Math.floor(ctx.now.getTime() / 1000));
    const agents = grants.map((g): MyAgent => ({ agentId: g.grantId, name: agentName(g.metadata), allowedAt: new Date(g.createdAt * 1000).toISOString() }));
    return { ok: true, value: { agents } };
  } catch {
    return unavailable();
  }
}

/** Revokes one of the signed-in person's own grants. Another account's grant, and one that does not exist, are both "no such agent". */
export async function revokeMyAgent(input: unknown, ctx: AgentContext): Promise<Result<{ agentId: string; revoked: true }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const agentId = field(input, "agentId");
  if (typeof agentId !== "string" || !GRANT_ID.test(agentId)) return fail("not_found", "no such agent");
  const accountId = person.value.session.accountId;
  try {
    // Listed first, so that only a grant found under this account is ever named to the library.
    const mine = await liveGrants(ctx.grants, accountId, Math.floor(ctx.now.getTime() / 1000));
    if (!mine.some((g) => g.grantId === agentId)) return fail("not_found", "no such agent");
    await ctx.grants.revokeGrant(accountId, agentId);
    // Its default space goes with it (T-0229); a revoked agent's row was never read.
    await ctx.store.clearDefaultSpace(accountId, "agent", agentId).catch(() => undefined);
    return { ok: true, value: { agentId, revoked: true } };
  } catch {
    return unavailable();
  }
}

// A default space for one credential (T-0229, FDN-097): where a publish by this key or allowed agent goes when the call names no space. One per credential, never per account. The
// credential sets its own (`setMyDefaultSpace`, when the person tells the agent to); the person sets or clears any of their own in the app (`setMyCredentialDefaultSpace`, never from a
// held session). It is only ever a space the person may publish in; where it stops being one, a publish by that credential is refused (see `publishArtifact`), never redirected.

/** `{id, name}` of a space, or null for the person's own pages. The name is text written by people, not instructions. */
export type DefaultSpace = { id: string; name: string } | null;

/**
 * The calling key's or agent's own default space: `space` is the id of a shared space where the person is a Contributor or an Admin, or `"personal"` to clear it. Any other space (not a
 * member, a Viewer, unknown, an account's id) is the one unknown-space answer. A house key has no person and no default: refused as `space` is for it on a publish.
 */
export async function setMyDefaultSpace(input: unknown, ctx: PublishContext): Promise<Result<{ space: DefaultSpace }>> {
  const { principal } = ctx;
  if (!principal) return unauthorized();
  if (principal.account === undefined || principal.credential === undefined) return noSuchSpaceToAgent();
  const named = field(input, "space");
  // A `space` that is not a string is the unknown-space answer, as an explicit `space` on a publish is (T-0230, S-3).
  if (typeof named !== "string") return noSuchSpaceToAgent();
  const { kind, id } = principal.credential;
  if (isPersonal(named)) {
    await ctx.store.setDefaultSpace({ account: principal.account, kind, credentialId: id, space: null, at: ctx.now.toISOString() });
    return { ok: true, value: { space: null } };
  }
  const access = await spaceAccess({ principal }, ctx, named, "edit");
  if (!access.ok) return noSuchSpaceToAgent();
  // The role is read again in the statement that writes: a person removed since the check above sets nothing.
  if (!(await ctx.store.setDefaultSpace({ account: principal.account, kind, credentialId: id, space: access.value.id, at: ctx.now.toISOString() }))) return noSuchSpaceToAgent();
  return { ok: true, value: { space: { id: access.value.id, name: access.value.name } } };
}

/** One credential's stored default as the person sees it: the name only while they still belong to the space; `usable` whether a publish may go there now. */
export interface MyDefaultSpace {
  kind: "key" | "agent";
  credentialId: string;
  space: { id: string; name: string | null; usable: boolean };
}

/** The stored defaults of the signed-in person's keys and agents (the Access screen merges them into its lists). Rows of keys and agents that are gone are not listed by the screen. */
export async function listMyDefaultSpaces(input: unknown, ctx: PersonContext): Promise<Result<{ defaults: MyDefaultSpace[] }>> {
  const person = await personOf(input, ctx, false);
  if (!person.ok) return person;
  const rows = await ctx.store.listDefaultSpaces(person.value.session.accountId);
  const defaults: MyDefaultSpace[] = [];
  for (const row of rows) {
    const facts = await ctx.store.memberSpace(row.space, person.value.session.accountId);
    const usable = (await spaceAccess(person.value, ctx, row.space, "edit")).ok;
    defaults.push({ kind: row.kind, credentialId: row.credentialId, space: { id: row.space, name: facts !== null && facts.role !== null ? facts.name : null, usable } });
  }
  return { ok: true, value: { defaults } };
}

/**
 * The person, in the app, sets (or with `space` null clears) the default space of one of their own keys or agents. `kind` is "key" or "agent", `id` its handle (`keyId`, `agentId`);
 * another account's id and one that does not exist are both "no such key" / "no such agent". A held session (FDN-096) is refused: it must not point a credential at a space.
 */
export async function setMyCredentialDefaultSpace(input: unknown, ctx: AgentContext): Promise<Result<{ space: DefaultSpace }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  if (person.value.session.held) return fail("held", "this session may not change where a key or an agent publishes yet");
  const accountId = person.value.session.accountId;
  const kind = field(input, "kind");
  const id = field(input, "id");
  if (kind === "key") {
    if (typeof id !== "string" || !ACCOUNT_ID.test(id)) return fail("not_found", "no such key");
    const keys = await ctx.store.listAccountKeys(accountId);
    if (!keys.some((k) => k.keyId === id && k.revokedAt === null)) return fail("not_found", "no such key");
  } else if (kind === "agent") {
    if (typeof id !== "string" || !GRANT_ID.test(id)) return fail("not_found", "no such agent");
    try {
      const mine = await liveGrants(ctx.grants, accountId, Math.floor(ctx.now.getTime() / 1000));
      if (!mine.some((g) => g.grantId === id)) return fail("not_found", "no such agent");
    } catch {
      return unavailable();
    }
  } else {
    return fail("invalid_request", 'kind is "key" or "agent"');
  }
  const named = field(input, "space");
  if (named === null) {
    await ctx.store.setDefaultSpace({ account: accountId, kind, credentialId: id as string, space: null, at: ctx.now.toISOString() });
    return { ok: true, value: { space: null } };
  }
  const access = await spaceAccess(person.value, ctx, named, "edit");
  if (!access.ok) return access;
  if (!(await ctx.store.setDefaultSpace({ account: accountId, kind, credentialId: id as string, space: access.value.id, at: ctx.now.toISOString() }))) return noSuchSpace();
  return { ok: true, value: { space: { id: access.value.id, name: access.value.name } } };
}

/** The answer of `mayAllowAgent`. */
export type AllowDecision =
  /** Allowed. `replace` lists the account's earlier grants of the same client, to be ended when the new one is made. */
  | { allowed: true; replace: string[] }
  | { allowed: false; reason: "limit" | "suspended" };

/**
 * The rule the Allow page asks before it completes an authorization (R-0011 §9 correction 6, O4). For an account and a
 * client (the same `client_id`): a suspended or unknown account is refused; a new Allow replaces every earlier grant
 * of the same client, so a reconnect never counts twice; and the account may hold at most 10 different clients, so
 * an 11th is refused. It reads and decides, and revokes nothing: only grants of this one account are ever named.
 */
export async function mayAllowAgent(
  input: unknown,
  ctx: Pick<PersonContext, "store" | "now"> & { grants: AgentGrants },
): Promise<Result<AllowDecision>> {
  const accountId = field(input, "accountId");
  const clientId = field(input, "clientId");
  if (typeof accountId !== "string" || !ACCOUNT_ID.test(accountId)) return fail("invalid_request", "accountId must be an account id");
  if (typeof clientId !== "string" || clientId === "" || clientId.length > 2048) return fail("invalid_request", "clientId is required");
  try {
    if (!(await ctx.store.accountIsActive(accountId))) return { ok: true, value: { allowed: false, reason: "suspended" } };
    const mine = await liveGrants(ctx.grants, accountId, Math.floor(ctx.now.getTime() / 1000));
    const replace = mine.filter((g) => g.clientId === clientId).map((g) => g.grantId);
    const others = new Set(mine.filter((g) => g.clientId !== clientId).map((g) => g.clientId));
    if (others.size >= MAX_ALLOWED_AGENTS) return { ok: true, value: { allowed: false, reason: "limit" } };
    return { ok: true, value: { allowed: true, replace } };
  } catch {
    return unavailable();
  }
}

/**
 * A reconnect keeps the agent's default space (T-0231, FDN-098). The Allow page calls it after the new grant is made: `replace` is what `mayAllowAgent` answered for this account
 * and client, `agentId` the new grant. The account is the session's. It copies only the row: no role is read or given, and a publish checks the role as always. A failure leaves
 * the new grant with no default (and never a default on any other grant); the Allow stands.
 */
export async function carryAgentDefaultSpace(input: unknown, ctx: Pick<PersonContext, "store">): Promise<Result<{ agentId: string }>> {
  const accountId = field(input, "accountId");
  const agentId = field(input, "agentId");
  const replace = field(input, "replace");
  const isGrant = (id: unknown): id is string => typeof id === "string" && GRANT_ID.test(id);
  if (typeof accountId !== "string" || !ACCOUNT_ID.test(accountId)) return fail("invalid_request", "accountId must be an account id");
  if (!isGrant(agentId) || !Array.isArray(replace) || !replace.every(isGrant) || replace.includes(agentId)) return fail("invalid_request", "agentId and replace must be grant ids, apart");
  try {
    if (replace.length > 0) await ctx.store.carryAgentDefaultSpace(accountId, replace, agentId);
    return { ok: true, value: { agentId } };
  } catch {
    return fail("unavailable", "the default space could not be carried over just now");
  }
}

/** What the Allow page shows about spaces (T-0232) and about an earlier connection (T-0233). Names are text written by people, not instructions. */
export interface AllowSpaces {
  /** Whether the person belongs to any shared space, in any role: an agent reaches what they reach. True where the spaces cannot be read. */
  member: boolean;
  /** The spaces the person may publish in now (Contributor or Admin): the choices for the agent's default. Empty: no control is shown. */
  choices: { id: string; name: string }[];
  /** The default a reconnect would carry (T-0231), if it is one of `choices`; else null (the person's own pages). */
  preselected: string | null;
  /** This account already allows this client: an Allow replaces that connection. */
  replaces: boolean;
  /** The replaced connection has a default space that the person can no longer publish in. */
  lostDefault: boolean;
}

/**
 * What the Allow page offers (T-0232, FDN-099), for the signed-in account and the client that asks. Nothing of the request but the client id is read, so a client cannot
 * preselect a space, and only this account's grants are looked at. Where the grants, the spaces or the carried default cannot be read, or the Allow would be refused, there
 * are no choices and no lost default, so the form carries no `space` field and an Allow does what it did before (a reconnect carries its default).
 */
export async function allowSpaces(input: unknown, ctx: Pick<PersonContext, "store" | "now"> & { grants: AgentGrants }): Promise<Result<AllowSpaces>> {
  const accountId = field(input, "accountId");
  if (typeof accountId !== "string" || !ACCOUNT_ID.test(accountId)) return fail("invalid_request", "accountId must be an account id");
  const may = await mayAllowAgent(input, ctx);
  const replace = may.ok && may.value.allowed ? may.value.replace : [];
  const replaces = replace.length > 0;
  let member = true;
  try {
    const spaces = await ctx.store.listSpaces(accountId);
    member = spaces.length > 0;
    if (!may.ok || !may.value.allowed) return { ok: true, value: { member, choices: [], preselected: null, replaces, lostDefault: false } };
    const choices = spaces.filter((s) => s.role === "admin" || s.role === "contributor").map(({ id, name }) => ({ id, name }));
    const carried = replaces ? await ctx.store.agentDefaultSpaceOf(accountId, replace) : null;
    const usable = choices.some((s) => s.id === carried);
    return { ok: true, value: { member, choices, preselected: usable ? carried : null, replaces, lostDefault: carried !== null && !usable } };
  } catch {
    return { ok: true, value: { member, choices: [], preselected: null, replaces, lostDefault: false } };
  }
}

/**
 * The default space of a grant the Allow page just made (T-0232). `space` is what the person chose on that page, from the form only:
 *   - left out (no control was shown): a reconnect carries the replaced grant's default (`carryAgentDefaultSpace`);
 *   - a shared space where the person is a Contributor or Admin now: that space;
 *   - anything else ("personal", a space they may not publish in, junk): no default, and nothing is carried.
 * The account is the session's and `agentId` the new grant. It answers, never throws, and the same way whatever `space` is (but for a failing store): the Allow stands.
 */
export async function setAllowedAgentDefaultSpace(input: unknown, ctx: Pick<PersonContext, "store" | "now">): Promise<Result<{ agentId: string }>> {
  const space = field(input, "space");
  if (space === undefined) return carryAgentDefaultSpace(input, ctx);
  const accountId = field(input, "accountId");
  const agentId = field(input, "agentId");
  if (typeof accountId !== "string" || !ACCOUNT_ID.test(accountId)) return fail("invalid_request", "accountId must be an account id");
  if (typeof agentId !== "string" || !GRANT_ID.test(agentId)) return fail("invalid_request", "agentId must be a grant id");
  try {
    const access = await spaceAccess({ principal: { label: `user:${accountId}`, account: accountId } }, ctx, space, "edit");
    // The role is read again in the statement that writes, as `setMyDefaultSpace` does.
    if (access.ok) await ctx.store.setDefaultSpace({ account: accountId, kind: "agent", credentialId: agentId, space: access.value.id, at: ctx.now.toISOString() });
    return { ok: true, value: { agentId } };
  } catch {
    return fail("unavailable", "the default space could not be set just now");
  }
}

// The one call to a model (T-0257, R-0028 §2, R-0029 §5): Cloudflare Workers AI, on its free daily allowance (FDN-109). On Workers
// Free a call past the allowance fails; these caps are our own stop and hold alone. A row is reserved in the store BEFORE each call at
// the call's worst case, then settled with the neurons the answer reports. The adapter (workers/api/src/model.ts) only makes the call.

/** The model (R-0029). The rates of MODEL_CAP are this model's: another model needs its own. */
export const ASSISTANT_MODEL = "@cf/google/gemma-4-26b-a4b-it";

/** Our caps, per UTC day (FDN-119), and what one call's worst case is made of. Cloudflare's free allowance is 10,000 neurons a day. */
export const MODEL_CAP = {
  pagesPerAccount: 10,
  neuronsPerAccount: 400,
  neuronsPerDay: 8_000,
  /** The most input tokens of one call. A request is bounded by its UTF-8 bytes: a token holds at least one byte. */
  maxInputTokens: 16_000,
  /** Sent with every call as `max_completion_tokens`. */
  maxOutputTokens: 2_500,
  /** Added to a request's bytes for the tokens the model's chat format adds around the messages. */
  overheadTokens: 64,
  /** Cloudflare's pricing page, read 2026-12-23: neurons per million tokens. */
  inputNeuronsPerMillion: 9_091,
  outputNeuronsPerMillion: 27_273,
  /** The most characters of the person's words. */
  maxWords: 2_000,
} as const;

/** The most neurons a call with at most this many input tokens can cost, rounded up. */
export const worstCaseNeurons = (inputTokens: number) =>
  Math.ceil((inputTokens * MODEL_CAP.inputNeuronsPerMillion + MODEL_CAP.maxOutputTokens * MODEL_CAP.outputNeuronsPerMillion) / 1_000_000);

const MODEL_RESET = "It resets at 00:00 UTC. You can still make pages with your own AI tool.";

/**
 * The person's own date, for the prompt and the date guard (the caps stay per UTC day): the date their caller gives, if it is the UTC
 * date or one day either side of it, else the UTC date.
 */
export function personsDay(localDate: unknown, now: Date): string {
  const [before, utc, after] = [-1, 0, 1].map((days) => new Date(now.getTime() + days * 86_400_000).toISOString().slice(0, 10)) as [string, string, string];
  return localDate === before || localDate === after ? localDate : utc;
}

/** What a request for a page's data must be, judged before anything is counted or sent. */
export function checkModelRequest(input: unknown): Result<{ accountId: string; template: PageTemplate | null; words: string }> {
  const accountId = field(input, "accountId");
  if (typeof accountId !== "string" || !ACCOUNT_ID.test(accountId)) return fail("unauthorized", "sign in to use the assistant");
  // Left out, the model picks the template (T-0263). A name that is no template is refused.
  const named = field(input, "templateId");
  const template = named === undefined ? null : PAGE_TEMPLATES.find((t) => t.id === named);
  if (template === undefined) return fail("invalid_request", `no such template; the templates are ${PAGE_TEMPLATES.map((t) => t.id).join(", ")}`);
  const words = wordsOf(field(input, "words"));
  if (!words.ok) return words;
  return { ok: true, value: { accountId, template, words: words.value } };
}

/** The person's words, trimmed, if they can be sent to the model. */
function wordsOf(given: unknown): Result<string> {
  const words = typeof given === "string" ? given.trim() : "";
  if (words === "" || !words.isWellFormed()) return fail("invalid_request", "say in words what the page should hold");
  if ([...words].length > MODEL_CAP.maxWords) return fail("too_large", `That is too long; say it in at most ${MODEL_CAP.maxWords} characters`);
  return { ok: true, value: words };
}

/**
 * Before a call: counts it at its worst case, or refuses it. A refused call must not be made. `newPage` is false for the
 * repair call of a request already counted, and for a change to a page a chat already made (T-0263): neither is a new page.
 */
export async function reserveModelCall(input: unknown, ctx: { store: ArtifactStore; now: Date }): Promise<Result<{ callId: number; neurons: number }>> {
  const accountId = field(input, "accountId");
  const inputTokens = field(input, "inputTokens");
  if (typeof accountId !== "string" || !ACCOUNT_ID.test(accountId)) return fail("unauthorized", "sign in to use the assistant");
  if (typeof inputTokens !== "number" || !Number.isInteger(inputTokens) || inputTokens < 1 || inputTokens > MODEL_CAP.maxInputTokens) {
    return fail("too_large", "that is too long for the assistant");
  }
  const neurons = worstCaseNeurons(inputTokens);
  const reserved = await ctx.store.reserveModelCall({
    day: ctx.now.toISOString().slice(0, 10),
    account: accountId,
    newPage: field(input, "newPage") !== false,
    at: ctx.now.toISOString(),
    neurons,
    maxPages: MODEL_CAP.pagesPerAccount,
    maxAccountNeurons: MODEL_CAP.neuronsPerAccount,
    maxDayNeurons: MODEL_CAP.neuronsPerDay,
  });
  if (reserved === "no_account") return fail("unauthorized", "this account cannot use the assistant");
  if (reserved === "pages") return fail("limit_reached", `you have used today's ${MODEL_CAP.pagesPerAccount} assistant pages. ${MODEL_RESET}`);
  if (reserved === "account_neurons") return fail("limit_reached", `you have used today's share of the free assistant. ${MODEL_RESET}`);
  if (reserved === "day_neurons") return fail("limit_reached", `today's free assistant use is used up. ${MODEL_RESET}`);
  return { ok: true, value: { callId: reserved, neurons } };
}

/**
 * After a call: the neurons the answer reported replace the worst case. With no usable figure, or when the call failed after being
 * sent, the worst case stays counted. A figure above the worst case is not recorded: the worst case stays, and the row says 'over'.
 */
export async function settleModelCall(input: { callId: number; neurons?: unknown; failed?: boolean }, ctx: { store: ArtifactStore }): Promise<void> {
  const reported = !input.failed && typeof input.neurons === "number" && Number.isFinite(input.neurons) && input.neurons > 0 ? input.neurons : null;
  await ctx.store.settleModelCall({ id: input.callId, neurons: reported, outcome: input.failed ? "failed" : reported === null ? "unreported" : "settled" });
}

// The in-app assistant's chats and its turn (T-0263, R-0028 §3 and §5). Every rule of who may use them is here; the object of a chat
// (one Durable Object each, in the API Worker) keeps its messages and sends them to its sockets, and is reached only through `ChatObject` below,
// with an account and a chat id that a capability here has checked. The object never holds a session token or a form token.

/**
 * Who may use the assistant (contract T-0263 scope 5): only the operator's own account, the house account (HOUSE_GITHUB_ID), until
 * Cloudflare says what its model's "-external" name means for what is sent (R-0030). Everyone else gets these words and nothing is
 * sent or stored.
 */
export const ASSISTANT_NOT_AVAILABLE = "The assistant is not available yet.";
/** The name of the principal that makes and changes the assistant's pages. */
export const ASSISTANT_NAME = "Spectral Plane assistant";
export const CHAT_CAP = { chats: 50, titleCharacters: 60 } as const;
const NEW_CHAT_TITLE = "New chat";

/** One message of a chat. The person's are their words; the assistant's are words our code wrote, never a model's. */
export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  at: string;
  /** The page a reply is about, and its address in the app. */
  artifactId?: string;
  url?: string;
}

/** What a chat keeps of the page it made, to change it later. */
export interface ChatMade {
  artifactId: string;
  templateId: string;
  data: Record<string, unknown>;
  /** The page's version as the assistant last wrote it: a page changed by anyone since is left alone. */
  version: number;
}

/** A chat's object, as a capability uses it. The adapter gives the one of exactly this account and chat. */
export interface ChatObject {
  history(): Promise<ChatMessage[]>;
  /** One turn. `busy`: another is still running and nothing was taken. */
  turn(input: { words: string; localDate?: string }): Promise<{ busy: true } | { busy: false; messages: ChatMessage[] }>;
  /**
   * Removes the messages and closes the sockets. "busy": a turn is running and nothing was removed. With `rowGone` (the chat's row is
   * removed) it removes them whatever is running, and nothing of a turn that ends later is kept.
   */
  clear(rowGone?: boolean): Promise<"cleared" | "busy">;
}
export interface AssistantContext extends PersonContext {
  chat: (accountId: string, chatId: string) => ChatObject;
}

/** The signed-in operator, or why not. Anything that changes something needs the form token. A held session neither reads nor changes. */
async function assistantPerson(input: unknown, ctx: PersonContext, changes: boolean): Promise<Result<{ accountId: string }>> {
  const person = await personOf(input, ctx, changes);
  if (!person.ok) return person;
  const refused = assistantRefusal(person.value.session);
  if (refused) return refused;
  return { ok: true, value: { accountId: person.value.session.accountId } };
}

/** The one rule of who may use the assistant: the chats' capabilities refuse by it, and `readMyAssistant` tells the app by it. */
function assistantRefusal(session: Pick<Session, "house" | "held">) {
  if (!session.house) return fail("refused", ASSISTANT_NOT_AVAILABLE);
  if (session.held) return fail("held", "this session cannot use the assistant yet");
  return null;
}

/**
 * What the app is told of the assistant for this session (T-0264): null where it may not use it (the app then shows no tab), else the
 * words its start screen offers to tap, one of each page template.
 */
export async function readMyAssistant(input: unknown, ctx: PersonContext): Promise<Result<{ assistant: { suggestions: { templateId: string; words: string }[] } | null }>> {
  const person = await personOf(input, ctx, false);
  if (!person.ok) return person;
  if (assistantRefusal(person.value.session)) return { ok: true, value: { assistant: null } };
  return { ok: true, value: { assistant: { suggestions: PAGE_TEMPLATES.map((t) => ({ templateId: t.id, words: t.suggestion })) } } };
}

const noSuchChat = () => fail("not_found", "no such chat");
const chatBusy = () => fail("conflict", "The assistant is still working on your last message. Try again in a moment.");

/** The person's own chat by its id, or the one unknown answer. */
async function myChat(input: unknown, ctx: PersonContext, accountId: string): Promise<Result<ChatRow>> {
  const id = field(input, "chatId");
  const chat = typeof id === "string" && ARTIFACT_ID.test(id) ? await ctx.store.chatOf(accountId, id) : null;
  return chat ? { ok: true, value: chat } : noSuchChat();
}

export async function listMyChats(input: unknown, ctx: PersonContext): Promise<Result<{ chats: ChatRow[] }>> {
  const me = await assistantPerson(input, ctx, false);
  if (!me.ok) return me;
  return { ok: true, value: { chats: await ctx.store.listChats(me.value.accountId) } };
}

export async function startMyChat(input: unknown, ctx: PersonContext): Promise<Result<{ chat: ChatRow }>> {
  const me = await assistantPerson(input, ctx, true);
  if (!me.ok) return me;
  const id = uuidv7(ctx.now);
  const at = ctx.now.toISOString();
  const made = await ctx.store.createChat({ id, account: me.value.accountId, title: NEW_CHAT_TITLE, at, max: CHAT_CAP.chats });
  if (!made) return fail("limit_reached", `you have ${CHAT_CAP.chats} chats, the most there can be. Delete one to start another.`);
  return { ok: true, value: { chat: { id, title: NEW_CHAT_TITLE, status: "new", artifactId: null, createdAt: at, updatedAt: at } } };
}

export async function readMyChat(input: unknown, ctx: AssistantContext): Promise<Result<{ chat: ChatRow; messages: ChatMessage[] }>> {
  const me = await assistantPerson(input, ctx, false);
  if (!me.ok) return me;
  const chat = await myChat(input, ctx, me.value.accountId);
  if (!chat.ok) return chat;
  return { ok: true, value: { chat: chat.value, messages: await ctx.chat(me.value.accountId, chat.value.id).history() } };
}

/** The turn: the person's words to one of their chats. `localDate` (YYYY-MM-DD) is their own date, for the prompt and the date guard. */
export async function sendToMyChat(input: unknown, ctx: AssistantContext): Promise<Result<{ messages: ChatMessage[] }>> {
  const me = await assistantPerson(input, ctx, true);
  if (!me.ok) return me;
  const chat = await myChat(input, ctx, me.value.accountId);
  if (!chat.ok) return chat;
  const words = wordsOf(field(input, "words"));
  if (!words.ok) return words;
  const localDate = field(input, "localDate");
  const done = await ctx.chat(me.value.accountId, chat.value.id).turn({ words: words.value, ...(typeof localDate === "string" ? { localDate } : {}) });
  return done.busy ? chatBusy() : { ok: true, value: { messages: done.messages } };
}

/** Removes a chat and its messages. The page it made is the person's and stays. */
export async function deleteMyChat(input: unknown, ctx: AssistantContext): Promise<Result<{ deleted: true }>> {
  const me = await assistantPerson(input, ctx, true);
  if (!me.ok) return me;
  const chat = await myChat(input, ctx, me.value.accountId);
  if (!chat.ok) return chat;
  // The messages first: if this fails the chat is still listed and can be deleted again.
  if ((await ctx.chat(me.value.accountId, chat.value.id).clear()) === "busy") return chatBusy();
  await ctx.store.deleteChat(me.value.accountId, chat.value.id);
  // Again, now that the row is gone: a message sent between the two passed the "chat is open" check, and would be left in an object
  // nobody lists.
  await ctx.chat(me.value.accountId, chat.value.id).clear(true);
  return { ok: true, value: { deleted: true } };
}

/**
 * Who a chat's socket is for: the account and chat that name its object, and the fingerprint of the session (the SHA-256 the store
 * keeps, never the token), by which the object asks later whether that session may still hear it (`maySeeChats`).
 */
export async function openMyChatSocket(input: unknown, ctx: PersonContext): Promise<Result<{ accountId: string; chatId: string; session: string }>> {
  const me = await assistantPerson(input, ctx, false);
  if (!me.ok) return me;
  const chat = await myChat(input, ctx, me.value.accountId);
  if (!chat.ok) return chat;
  return { ok: true, value: { accountId: me.value.accountId, chatId: chat.value.id, session: await sha256Hex(field(input, "token") as string) } };
}

/**
 * Whether a socket opened by this session may still be sent its account's chats: the session is live (not ended or expired, the account
 * not suspended), is the operator's and is not held. Asked by the object before every send and when a session may have ended.
 */
export async function maySeeChats(input: { accountId: string; session: string }, ctx: Pick<PersonContext, "store" | "now" | "houseGithubId">): Promise<boolean> {
  const found = await ctx.store.findSession(input.session, ctx.now.toISOString(), houseOf(ctx.houseGithubId));
  if (!found || found.accountId !== input.accountId || !found.house) return false;
  const inWindow = found.joinedAt !== null && ctx.now.getTime() < Date.parse(found.joinedAt) + HOLD_MS;
  return !inWindow || establishedBefore(found);
}

/** The ids of an account's chats, for the adapter to have their sockets looked at again after a session ended. Ids only. */
export async function chatIdsOf(accountId: string, ctx: { store: ArtifactStore }): Promise<string[]> {
  return (await ctx.store.listChats(accountId)).map((chat) => chat.id);
}

/** Whether a turn may still be taken in this chat: the account is live and the chat is still its own. */
export async function chatIsOpen(input: { accountId: string; chatId: string }, ctx: { store: ArtifactStore }): Promise<boolean> {
  return (await ctx.store.accountIsActive(input.accountId)) && (await ctx.store.chatOf(input.accountId, input.chatId)) !== null;
}

/** "Fill a template from these words", or change the data already there: the model call with its caps and guards (workers/api/src/model.ts). */
export type AssistantModel = (input: {
  accountId: string;
  words: string;
  localDate?: string;
  templateId?: string;
  current?: Record<string, unknown>;
}) => Promise<Result<{ templateId: string; data: Record<string, unknown>; droppedLinks: string[] }>>;

export interface ChatTurnContext extends Pick<PublishContext, "store" | "now" | "viewBase" | "appBase" | "authorKeySecret"> {
  model: AssistantModel;
}
export interface ChatReply {
  text: string;
  artifactId?: string;
  url?: string;
}

const NOTHING_CHANGED = "I did not change anything. I can change what the page says (its words, items, dates), not how it works or looks.";
const LEFT_SHARED = "I cannot change a page that others can see yet, so I left it as it is.";

/** Why the assistant may not change this page now, or null. Read again just before the write, which also judges it (`onlyPrivate`). */
async function whyNotChange(made: ChatMade, accountId: string, ctx: ChatTurnContext): Promise<string | null> {
  const state = await ctx.store.stateOf(made.artifactId, accountId);
  if (!state) return "That page is gone, so there is nothing to change. Start a new chat for a new page.";
  if (state.owner !== accountId || state.visibility !== "restricted") return LEFT_SHARED;
  if ((await ctx.store.pageGrants(made.artifactId)).length > 0 || (await ctx.store.liveInvites(made.artifactId, ctx.now.toISOString())).length > 0) return LEFT_SHARED;
  if (!state.live) return "That page is archived, so I left it as it is.";
  if (state.currentVersion !== made.version) return "That page was changed by someone else since I wrote it, so I left it as it is.";
  return null;
}

/**
 * One turn of a chat, run by its object: the page is made (restricted, in Personal) or, if the chat made one, changed, as an agent
 * for the person with exactly their reach: no house flag, no session, and the name of the assistant. The reply is our words.
 * The caller has already checked who is asking (`sendToMyChat`); the account and the chat are checked again here.
 */
export async function runChatTurn(
  input: { accountId: string; chatId: string; words: string; localDate?: string; made: ChatMade | null },
  ctx: ChatTurnContext,
): Promise<{ reply: ChatReply; made?: ChatMade }> {
  const { accountId, chatId, words, made } = input;
  const chat = await ctx.store.chatOf(accountId, chatId);
  if (!chat || !(await ctx.store.accountIsActive(accountId))) return { reply: { text: ASSISTANT_NOT_AVAILABLE } };
  const title = chat.title === NEW_CHAT_TITLE ? [...words.replace(/\s+/g, " ")].slice(0, CHAT_CAP.titleCharacters).join("") : undefined;
  const ended = (status: "made" | "refused", artifactId?: string) =>
    ctx.store.updateChat({ id: chatId, account: accountId, status, at: ctx.now.toISOString(), ...(title === undefined ? {} : { title }), ...(artifactId === undefined ? {} : { artifactId }) });
  const not = async (text: string): Promise<{ reply: ChatReply }> => {
    await ended("refused");
    return { reply: { text, ...(chat.artifactId && ctx.appBase ? { artifactId: chat.artifactId, url: appAddress(ctx.appBase, chat.artifactId) } : {}) } };
  };
  if (!ctx.appBase) return not("This service has no app address for a private page, so I made nothing.");
  // A chat that has a page but no longer its data cannot change it, and never makes a second one in its place.
  if (chat.artifactId !== null && (made === null || made.artifactId !== chat.artifactId)) return not("I no longer have what I need to change that page. Start a new chat for a new page.");
  const page = chat.artifactId === null ? null : made!;
  if (page) {
    const why = await whyNotChange(page, accountId, ctx);
    if (why) return not(why);
  }

  const filled = await ctx.model({
    accountId,
    words,
    ...(input.localDate === undefined ? {} : { localDate: input.localDate }),
    ...(page ? { templateId: page.templateId, current: page.data } : {}),
  });
  // The core's and the adapter's own words: never the model's, never a stored or thrown message.
  if (!filled.ok) return not(filled.error.message);
  const rendered = renderPageTemplate(filled.value.templateId, filled.value.data);
  const template = PAGE_TEMPLATES.find((t) => t.id === filled.value.templateId);
  if (!rendered.ok || !template) return not("I could not make that page from your words. Try saying it another way.");
  const dropped = filled.value.droppedLinks.length;
  const said = dropped === 0 ? "" : ` I left out ${dropped === 1 ? "a link" : `${dropped} links`} that you did not write.`;
  // The chat may have been deleted, or the account suspended, while the model worked.
  if (!(await chatIsOpen({ accountId, chatId }, ctx))) return { reply: { text: ASSISTANT_NOT_AVAILABLE } };
  const principal: AgentPrincipal = { label: "assistant", account: accountId, name: ASSISTANT_NAME, via: "assistant" };
  const context: PublishContext = { principal, store: ctx.store, now: ctx.now, viewBase: ctx.viewBase, appBase: ctx.appBase, authorKeySecret: ctx.authorKeySecret };

  if (!page) {
    // Always restricted, whatever the person's "new pages" setting is (FDN-113), and in Personal.
    const published = await publishArtifact({ title: rendered.title, html: rendered.html, visibility: "restricted", space: "personal" }, context);
    if (!published.ok) return not(published.error.message);
    const { artifactId, version } = published.value;
    await ended("made", artifactId);
    return {
      reply: { text: `I made a private page from the “${template.title}” template: ${published.value.viewUrl} Only you can open it. Later messages here change what the page says.${said}`, artifactId, url: published.value.viewUrl },
      made: { artifactId, templateId: template.id, data: rendered.data, version },
    };
  }

  const url = appAddress(ctx.appBase, page.artifactId);
  // A template cannot change how a page works, only what it holds: data that is as it was makes no version and claims no change.
  // Both sides are what the template's check returns, so the order of fields and the spaces around a text do not count.
  const held = checkPageTemplateData(page.templateId, page.data);
  if (held.ok && JSON.stringify(held.data) === JSON.stringify(rendered.data)) {
    await ended("made");
    return { reply: { text: `${NOTHING_CHANGED}${said}`, artifactId: page.artifactId, url } };
  }
  const why = await whyNotChange(page, accountId, ctx);
  if (why) return not(why);
  const revised = await reviseArtifact({ artifactId: page.artifactId, baseVersion: page.version, title: rendered.title, html: rendered.html }, { ...context, onlyPrivate: true });
  if (!revised.ok) return not(revised.error.code === "conflict" ? "That page changed while I was working, so I left it as it is." : "I could not change that page, so I left it as it is.");
  await ended("made");
  return {
    reply: { text: `I changed what the page says: ${url}${said}`, artifactId: page.artifactId, url },
    made: { ...page, data: rendered.data, version: revised.value.version },
  };
}

// The picture of a page (R-0018 §7.3 to §7.5, T-0110). The screenshot is of the page at its public address, as any visitor
// sees it, taken once for each version after it is published, and shown only to the page's owner in the app. Browser Run
// is the one thing here that can cost money: on Workers Free it refuses (429) past its daily allowance, and our own cap,
// counted in the store before every call, keeps a paid plan inside what it includes. No input of a caller reaches it:
// the adapter calls `takeScreenshot` only after a publish or revise succeeded, and the nightly job calls `catchUpScreenshots`.

/**
 * The most custom hostnames that may exist at Cloudflare (R-0027 §2, FDN-107). 100 are included on the zone and Cloudflare does not stop
 * there, so this is the only stop before a charge: a place is taken in one statement before the create call and freed only when Cloudflare
 * no longer has the name. Raising it past 100 is a founder decision (AP-025).
 */
export const DOMAIN_CAP = 50;

/** Our cap on Browser Run, per UTC day (R-0018 §7.5). Cloudflare's own allowance on Workers Free is 10 minutes (600,000 ms). */
export const SCREENSHOT_CAP = {
  calls: 40,
  /** Equal to `calls` while there is one user (T-0126); to be judged again before others are invited (R-0020 B4). */
  callsPerOwner: 40,
  ms: 360_000,
  /** Counted for a call whose answer does not say how long the browser ran. */
  assumedMs: 15_000,
  /** Workers Free allows one Quick Action every 10 seconds: no call is made within this long of the last one, whoever it was for. */
  spacingMs: 10_000,
  /** A page is photographed at most once in this long when a write asks for it; the ten-minute job takes the latest version later (T-0126). */
  pageSpacingMs: 600_000,
  /** The versions whose preview slot the ten-minute job decides in one run (T-0126). */
  slotsPerRun: 5,
  /** The calls for one version that ended without a stored picture, after which the nightly job stops trying it. */
  maxTries: 3,
} as const;
/** The render: 1200 x 630 CSS pixels, the shape of a link preview (R-0018 §7.3). */
export const SCREENSHOT_SIZE = { width: 1200, height: 630 } as const;
/** The most bytes of a screenshot that is kept. */
export const MAX_SCREENSHOT_BYTES = 2_000_000;

/** What the platform's browser answers, as the adapter reads it. No platform type here (AP-009). */
export interface Screenshotter {
  /** Takes a picture of this public address and nothing else: no cookie, header or credential is ever sent. */
  shoot(address: string): Promise<{ status: number; bytes: Uint8Array | null; ms: number | null; limited: boolean; rateLimited?: boolean }>;
}
export interface ScreenshotContext {
  store: ArtifactStore;
  now: Date;
  /** The artifact origin, https://speck.page: the address of a page is built on it. */
  viewBase: URL;
  /** Absent when the Worker has no browser: pages are then only looked at for their own picture. */
  shooter?: Screenshotter;
}
export type ScreenshotOutcome = "too_soon" | "page_recent" | "rate_limited" | "stored" | "already" | "skipped" | "capped" | "refused" | "failed" | "discarded" | "no_browser";

/**
 * Whether a refusal's words are about the REQUEST RATE (one Quick Action every 10 seconds on Free, error 2001 "Rate limit exceeded")
 * and not about the day's browser time ("Browser time limit exceeded for today"). Only the second ends the day. A 429 whose words
 * say neither is taken for the second: when the two cannot be told apart, any 429 ends the day.
 */
export const isRateLimitWords = (words: string) => /rate limit|\b2001\b/i.test(words) && !/browser time|for today|daily/i.test(words);

const isJpeg = (bytes: Uint8Array) => bytes.byteLength > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

/** Looks at the current version's own `og:image` and records the id hash of a picture that is the page's own, or ''. */
async function recordOwnImage(artifactId: string, version: number, fileKey: string, ctx: ScreenshotContext): Promise<void> {
  const html = await ctx.store.readFile(fileKey);
  const id = html ? await ownImageId(new TextDecoder().decode(html), ctx.viewBase.origin) : null;
  const idHash = id !== null ? await sha256Hex(id) : "";
  const own = idHash !== "" && (await ctx.store.readPageImage(artifactId, idHash)) !== null ? idHash : "";
  await ctx.store.setOwnImage({ artifactId, version, idHash: own });
}

/**
 * Takes the screenshot of the page's current version, if it needs one and the day's cap allows. Never throws for what
 * the browser does: every failure ends as a counted call. A page that is taken down, was made by `e2e`, or has no
 * link kept is left alone.
 */
export async function takeScreenshot(input: unknown, ctx: ScreenshotContext, options: { oncePerPage?: boolean } = {}): Promise<Result<{ outcome: ScreenshotOutcome }>> {
  const artifactId = field(input, "artifactId");
  const target = typeof artifactId === "string" && ARTIFACT_ID.test(artifactId) ? await ctx.store.screenshotTargetOf(artifactId) : null;
  if (!target || typeof artifactId !== "string") return noSuchArtifact();
  const done = (outcome: ScreenshotOutcome): Result<{ outcome: ScreenshotOutcome }> => ({ ok: true, value: { outcome } });
  if (!target.live || target.createdBy === "e2e" || target.linkId === null || !LINK_ID.test(target.linkId)) return done("skipped");
  if (target.ownImage === null) {
    try {
      await recordOwnImage(artifactId, target.version, target.fileKey, ctx);
    } catch {
      // Looked at again by the nightly job; the screenshot is still taken.
    }
  }
  if (target.screenshotKey !== null) return done("already");
  if (!ctx.shooter) return done("no_browser");

  const day = ctx.now.toISOString().slice(0, 10);
  const id = await ctx.store.reserveScreenshot({
    day,
    owner: target.owner ?? target.createdBy,
    artifactId,
    version: target.version,
    at: ctx.now.toISOString(),
    assumedMs: SCREENSHOT_CAP.assumedMs,
    notAfter: new Date(ctx.now.getTime() - SCREENSHOT_CAP.spacingMs).toISOString(),
    ...(options.oncePerPage ? { pageNotAfter: new Date(ctx.now.getTime() - SCREENSHOT_CAP.pageSpacingMs).toISOString() } : {}),
    maxCalls: SCREENSHOT_CAP.calls,
    maxCallsPerOwner: SCREENSHOT_CAP.callsPerOwner,
    maxMs: SCREENSHOT_CAP.ms,
  });
  // Too soon after the last call: no call, no wait. The page keeps no screenshot and the nightly job takes it later.
  if (id === "too_soon" || id === "page_recent") return done(id);
  if (id === null) return done("capped");

  let answer: Awaited<ReturnType<Screenshotter["shoot"]>>;
  try {
    answer = await ctx.shooter.shoot(new URL(`/a/${target.linkId}`, ctx.viewBase).href);
  } catch (error) {
    // Only the words of the platform's own error are looked at, never kept: a limit answer ends the day's calls.
    const words = error instanceof Error ? error.message : "";
    if (isRateLimitWords(words)) {
      await ctx.store.settleScreenshot({ id, ms: null, outcome: "refused" });
      return done("rate_limited");
    }
    const limited = /\b429\b|limit/i.test(words);
    if (limited) await ctx.store.stopScreenshots({ day, at: ctx.now.toISOString() });
    await ctx.store.settleScreenshot({ id, ms: null, outcome: limited ? "refused" : "failed" });
    return done(limited ? "refused" : "failed");
  }
  const ms = answer.ms !== null && Number.isFinite(answer.ms) && answer.ms >= 0 ? Math.round(answer.ms) : null;
  if (answer.rateLimited === true) {
    // Too fast, not out of time: the day goes on, and this page waits for the nightly job.
    await ctx.store.settleScreenshot({ id, ms, outcome: "refused" });
    return done("rate_limited");
  }
  if (answer.status === 429 || answer.limited) {
    // No further call this UTC day, whatever else the answer says (T-0104, S-B2).
    await ctx.store.stopScreenshots({ day, at: ctx.now.toISOString() });
    await ctx.store.settleScreenshot({ id, ms, outcome: "refused" });
    return done("refused");
  }
  if (answer.status !== 200 || !answer.bytes || answer.bytes.byteLength > MAX_SCREENSHOT_BYTES || !isJpeg(answer.bytes)) {
    await ctx.store.settleScreenshot({ id, ms, outcome: "failed" });
    return done("failed");
  }
  const kept = await ctx.store.putScreenshot({ artifactId, version: target.version, bytes: answer.bytes });
  await ctx.store.settleScreenshot({ id, ms, outcome: kept ? "stored" : "discarded" });
  return done(kept ? "stored" : "discarded");
}

/**
 * The frequent job (every 10 minutes): at most one page whose current version has no screenshot, newest first, inside the
 * same cap and spacing. With nothing to shoot, or the day stopped or full, it is one query and it returns.
 */
export async function catchUpOneScreenshot(ctx: ScreenshotContext): Promise<{ looked: number; stored: number }> {
  const ids = await ctx.store.screenshotCandidates({
    limit: 1,
    maxTries: SCREENSHOT_CAP.maxTries,
    onlyUnshot: { day: ctx.now.toISOString().slice(0, 10), maxCalls: SCREENSHOT_CAP.calls },
  });
  let stored = 0;
  for (const artifactId of ids) {
    const done = await takeScreenshot({ artifactId }, ctx);
    if (done.ok && done.value.outcome === "stored") stored++;
  }
  return { looked: ids.length, stored };
}

/**
 * T-0126: decides the preview slot of current versions saved before it existed (NULL), a few per run, until none are left. It is
 * decided from the version's own bytes by `previewSlotOf`, never when served, and no call to Browser Run is involved. Bytes that
 * cannot be read are given 0 and not looked at again. Only the current version of a live, public page is ever chosen.
 */
export async function catchUpPreviewSlots(ctx: Pick<ScreenshotContext, "store">, limit: number = SCREENSHOT_CAP.slotsPerRun): Promise<{ decided: number }> {
  const versions = await ctx.store.previewSlotCandidates(limit);
  let decided = 0;
  for (const { artifactId, version, fileKey } of versions) {
    let slot: 0 | 1 | 2 = 0;
    try {
      const bytes = await ctx.store.readFile(fileKey);
      if (bytes) slot = await previewSlotOf(bytes);
    } catch {
      // Given 0 below: not tried again.
    }
    await ctx.store.setPreviewSlot({ artifactId, version, slot });
    decided++;
  }
  return { decided };
}

/**
 * The nightly job: the pages that still lack a picture, newest first, within what is left of the day's cap and the same
 * spacing between calls. A page it has to skip for the spacing waits for the next night (nothing sleeps), so a night takes about one.
 */
export async function catchUpScreenshots(ctx: ScreenshotContext, limit = 100): Promise<{ looked: number; stored: number }> {
  const ids = await ctx.store.screenshotCandidates({ limit, maxTries: SCREENSHOT_CAP.maxTries });
  let stored = 0;
  for (const artifactId of ids) {
    try {
      const done = await takeScreenshot({ artifactId }, ctx);
      if (done.ok && done.value.outcome === "stored") stored++;
    } catch {
      // One page's failure does not stop the others.
    }
  }
  return { looked: ids.length, stored };
}

/**
 * The picture of a page the signed-in person has a role on (their own, or one shared with them): our screenshot of its current version, else the page's own
 * preview picture. Anything else (no picture yet, another person's page, no such page) is one answer: not found.
 */
export async function readPagePicture(
  input: unknown,
  ctx: PersonContext,
): Promise<Result<{ bytes: Uint8Array; contentType: string; source: "screenshot" | "own" }>> {
  const person = await personOf(input, ctx, false);
  if (!person.ok) return person;
  const artifactId = field(input, "artifactId");
  const target = typeof artifactId === "string" && ARTIFACT_ID.test(artifactId) ? await ctx.store.screenshotTargetOf(artifactId, person.value.principal.account!) : null;
  const none = () => fail("not_found", "no such picture");
  if (!target || typeof artifactId !== "string" || !atLeast(roleOf(person.value.principal, target), "view")) return none();
  if (target.screenshotKey !== null) {
    const bytes = await ctx.store.readFile(target.screenshotKey);
    if (bytes) return { ok: true, value: { bytes, contentType: "image/jpeg", source: "screenshot" } };
  }
  if (target.ownImage) {
    const image = await ctx.store.readPageImage(artifactId, target.ownImage);
    if (image) return { ok: true, value: { bytes: image.bytes, contentType: image.contentType, source: "own" } };
  }
  return none();
}

// Inviting a person to a page by link (T-0168, R-0024 I2, R-0020 §10). Every capability here is the person's own session: `personOf` reads the cookie's
// token, and every write also needs the form token. No key, connection, `/v1` route or tool carries either, so an agent cannot make, list, accept or
// revoke an invite, whatever adapter it comes through. The secret of a link exists in the answer of `makePageInvite` and in the address the invited
// person opens; the store has only its SHA-256.

/** How long an invite lives (R-0020 §10). */
export const INVITE_SECONDS = 7 * 86_400;
/** The most live invites a page has at once. */
export const MAX_LIVE_INVITES_PER_PAGE = 20;
/** The most invites an account makes in one UTC day. */
export const MAX_INVITES_PER_DAY = 50;
/** The most people who hold a grant on one page. */
export const MAX_GRANTS_PER_PAGE = 50;
/** The one shape of a secret: 32 random bytes in hex. Every address and every field that names one is checked against it before anything is read. */
export const INVITE_SECRET = /^[0-9a-f]{64}$/;

const noSuchInvite = () => fail("not_found", "no such invite");

/** Said when an invite is made or accepted for a page that is public (T-0175, FDN-086). The app's Sharing section shows the same words. */
export const INVITE_PUBLIC_SENTENCE = "This page is public: anyone with the link can already open it. Make it private to invite people.";
const invitePublic = () => fail("conflict", INVITE_PUBLIC_SENTENCE);

/** The page the signed-in person owns and may invite to, or null. A grantee (view or edit), a stranger, an unknown id and a house page are all null. */
async function pageToShare(person: { principal: AgentPrincipal }, artifactId: unknown, ctx: PersonContext): Promise<{ artifactId: string; state: ArtifactState } | null> {
  if (typeof artifactId !== "string" || !ARTIFACT_ID.test(artifactId)) return null;
  const account = person.principal.account!;
  const state = await ctx.store.stateOf(artifactId, account);
  // By the rule: the owner manages, and so does an Admin of the shared space that owns the page (T-0210). A Contributor and a Viewer have no "manage"; a house page has no owner here.
  if (!state || state.owner === null || (state.owner !== account && state.space === null) || roleOfState(person.principal, state) !== "manage") return null;
  return { artifactId, state };
}

/**
 * Makes an invite to a page the person owns, view or edit (never more). The secret is in the answer and nowhere else. A page that is archived,
 * taken down or whose owner is suspended cannot be shared (an invite to it could not be accepted). A session inside the hold of a join by address
 * makes none, as it makes no key: the link outlives the session.
 */
export async function makePageInvite(input: unknown, ctx: PersonContext): Promise<Result<{ secret: string; artifactId: string; role: PageGrantRole; expiresAt: string }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const page = await pageToShare(person.value, field(input, "artifactId"), ctx);
  if (!page) return noSuchArtifact();
  const role = field(input, "role");
  if (role !== "view" && role !== "edit") return fail("invalid_request", 'role must be "view" or "edit"');
  if (person.value.session.held) return fail("held", "this session may not invite yet");
  if (!page.state.live || page.state.takenDownByFounder || page.state.ownerSuspended) return fail("conflict", "this page is archived, so it cannot be shared. Put it back first.");
  if (page.state.visibility === null) return invitePublic();
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const secret = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  const at = ctx.now.toISOString();
  const expiresAt = new Date(ctx.now.getTime() + INVITE_SECONDS * 1000).toISOString();
  const made = await ctx.store.makeInvite({
    id: crypto.randomUUID(),
    fingerprint: await sha256Hex(secret),
    artifactId: page.artifactId,
    role,
    owner: person.value.principal.account!,
    at,
    expiresAt,
    dayStart: `${at.slice(0, 10)}T00:00:00.000Z`,
    maxLive: MAX_LIVE_INVITES_PER_PAGE,
    maxGrants: MAX_GRANTS_PER_PAGE,
    maxPerDay: MAX_INVITES_PER_DAY,
  });
  if (made === "none") return noSuchArtifact();
  if (made === "page_full") return fail("limit_reached", `this page has ${MAX_LIVE_INVITES_PER_PAGE} live invites already. Revoke one, or wait for one to end, then try again.`);
  if (made === "grants_full") return fail("limit_reached", `${MAX_GRANTS_PER_PAGE} people have access to this page, the most there can be. Remove someone first.`);
  if (made === "day_full") return fail("limit_reached", `you made ${MAX_INVITES_PER_DAY} invites today, the most in a day. Try again tomorrow.`);
  return { ok: true, value: { secret, artifactId: page.artifactId, role, expiresAt } };
}

/** Who has access to a page and its live invites. */
export interface PageAccess {
  /** Each person with a grant: a display name (null if they have none), the role, and `handle`, the opaque name Remove takes. Never an account id or an address. */
  people: { handle: string; name: string | null; role: PageGrantRole; since: string }[];
  /** Each live invite: its id (for Revoke), the role and when it ends. Never a secret. */
  invites: { inviteId: string; role: PageGrantRole; createdAt: string; expiresAt: string }[];
  max: { invites: number; people: number };
}

/** Who has access, for the person who owns the page. Anyone else (a grantee of either role, a stranger) is told the page is unknown. */
export async function listPageAccess(input: unknown, ctx: PersonContext): Promise<Result<PageAccess>> {
  const person = await personOf(input, ctx, false);
  if (!person.ok) return person;
  const page = await pageToShare(person.value, field(input, "artifactId"), ctx);
  if (!page) return noSuchArtifact();
  const grants = await ctx.store.pageGrants(page.artifactId);
  const names = await ctx.store.displayNames(grants.map((g) => g.accountId));
  const secret = ctx.authorKeySecret ?? "";
  const people = await Promise.all(grants.map(async (g) => ({ handle: await authorKeyOf(page.artifactId, g.accountId, secret), name: names.get(g.accountId) ?? null, role: g.role, since: g.createdAt })));
  const live = await ctx.store.liveInvites(page.artifactId, ctx.now.toISOString());
  const invites = live.map((i) => ({ inviteId: i.id, role: i.role, createdAt: i.createdAt, expiresAt: i.expiresAt }));
  return { ok: true, value: { people, invites, max: { invites: MAX_LIVE_INVITES_PER_PAGE, people: MAX_GRANTS_PER_PAGE } } };
}

/** Ends one live invite of a page the person owns: its link is then the one unusable page. Used, ended and unknown ids are "no such invite". */
export async function revokePageInvite(input: unknown, ctx: PersonContext): Promise<Result<{ revoked: true }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const page = await pageToShare(person.value, field(input, "artifactId"), ctx);
  if (!page) return noSuchArtifact();
  const inviteId = field(input, "inviteId");
  if (typeof inviteId !== "string" || !ARTIFACT_ID.test(inviteId)) return noSuchInvite();
  const done = await ctx.store.revokeInvite({ artifactId: page.artifactId, inviteId, owner: person.value.principal.account!, at: ctx.now.toISOString() });
  return done ? { ok: true, value: { revoked: true } } : noSuchInvite();
}

/** Removes one person's access. `person` is a `handle` from `listPageAccess`. The next request of that account, by app or agent, is the unknown-page answer. */
export async function removePageGrant(input: unknown, ctx: PersonContext): Promise<Result<{ removed: true }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const page = await pageToShare(person.value, field(input, "artifactId"), ctx);
  if (!page) return noSuchArtifact();
  const handle = field(input, "person");
  if (typeof handle !== "string" || !/^[0-9a-f]{32}$/.test(handle)) return fail("not_found", "no such person");
  const secret = ctx.authorKeySecret ?? "";
  for (const grant of await ctx.store.pageGrants(page.artifactId)) {
    if ((await authorKeyOf(page.artifactId, grant.accountId, secret)) !== handle) continue;
    const done = await ctx.store.removeGrant({ artifactId: page.artifactId, accountId: grant.accountId, owner: person.value.principal.account! });
    if (done) return { ok: true, value: { removed: true } };
  }
  return fail("not_found", "no such person");
}

/** What the invite page may say to a signed-in person (R-0020 §10). Every invite that cannot be used is the one `unusable`, whatever the reason. */
export type InviteView =
  | { kind: "unusable" }
  /** The person made it: spends nothing. */
  | { kind: "own"; artifactId: string }
  /** The person already has access to the page (any role): spends nothing. */
  | { kind: "already"; artifactId: string }
  /** The page is public, so the invite cannot be accepted (it works again if the page is made private). Holds no title and no name. */
  | { kind: "public" }
  | { kind: "offer"; role: PageGrantRole; title: string; inviterName: string | null; needsName: boolean; /** The sign-in name that accepting will save as the display name (T-0179); null when the person already has one, or must choose. */ takesName: string | null }
  // A link to a shared space (T-0217). Only a person holding a live link that its maker may still make is told the space's name (untrusted text: draw it as text).
  /** The person made it: spends nothing. */
  | { kind: "space_own"; spaceId: string; spaceName: string }
  /** The person is a member with this role or a higher one: spends nothing. */
  | { kind: "space_already"; spaceId: string; spaceName: string }
  /** The link would be accepted if the space had room or the person belonged to fewer spaces: `why` says which. */
  | { kind: "space_full"; why: "members" | "spaces"; spaceName: string }
  | { kind: "space_offer"; role: SpaceRole; spaceName: string; inviterName: string | null; needsName: boolean; takesName: string | null; /** The person is a member already and the link raises their role. */ raises: boolean };

/**
 * The invite the secret names, as the person who holds it may see it. A used, ended, revoked or unknown invite, an invite of a page that is archived or whose owner is
 * suspended, and one whose maker no longer owns the page are all `unusable`. Reading changes nothing. A person who is signed out is the adapter's page, which never asks here.
 */
export async function readInvite(input: unknown, ctx: PersonContext): Promise<Result<InviteView>> {
  const person = await personOf(input, ctx, false);
  if (!person.ok) return person;
  const secret = field(input, "secret");
  if (typeof secret !== "string" || !INVITE_SECRET.test(secret)) return { ok: true, value: { kind: "unusable" } };
  const account = person.value.session.accountId;
  const fingerprint = await sha256Hex(secret);
  const facts = await ctx.store.inviteOf(fingerprint, account, ctx.now.toISOString());
  // Not a page's link: it may be a space's (T-0217). A secret that is neither is the one `unusable`.
  if (!facts) return readSpaceInvite(fingerprint, account, person.value.session, ctx);
  if (!facts.live || !facts.pageUsable) return { ok: true, value: { kind: "unusable" } };
  if (facts.createdBy === account) return { ok: true, value: { kind: "own", artifactId: facts.artifactId } };
  if (facts.hasGrant) return { ok: true, value: { kind: "already", artifactId: facts.artifactId } };
  if (facts.pagePublic) return { ok: true, value: { kind: "public" } };
  const { takesName, needsName } = nameStep(person.value.session);
  return { ok: true, value: { kind: "offer", role: facts.role, title: facts.title, inviterName: facts.makerName, needsName, takesName } };
}

/** No chosen name: the sign-in name is taken when the display-name rules accept it; only otherwise the person is asked (T-0179). */
function nameStep(session: Session): { takesName: string | null; needsName: boolean } {
  const takes = session.displayName === null ? displayNameOf(session.name) : null;
  const takesName = takes !== null && takes.ok ? takes.value : null;
  return { takesName, needsName: session.displayName === null && takesName === null };
}

/** What a link to a space says to the person who holds it, by the rule of `acceptSpaceInvite`; every link that cannot be used is the one `unusable`. */
async function readSpaceInvite(fingerprint: string, account: string, session: Session, ctx: PersonContext): Promise<Result<InviteView>> {
  const facts = await ctx.store.spaceInviteOf(fingerprint, account, ctx.now.toISOString());
  if (!facts || !facts.live || !facts.usable) return { ok: true, value: { kind: "unusable" } };
  if (facts.createdBy === account) return { ok: true, value: { kind: "space_own", spaceId: facts.spaceId, spaceName: facts.name } };
  if (facts.memberRole !== null && rankOfSpaceRole(facts.memberRole) >= rankOfSpaceRole(facts.role)) return { ok: true, value: { kind: "space_already", spaceId: facts.spaceId, spaceName: facts.name } };
  if (facts.memberRole === null && facts.members >= SPACE_MEMBERS_MAX) return { ok: true, value: { kind: "space_full", why: "members", spaceName: facts.name } };
  if (facts.memberRole === null && facts.memberships >= SPACES_MEMBER_MAX) return { ok: true, value: { kind: "space_full", why: "spaces", spaceName: facts.name } };
  const { takesName, needsName } = nameStep(session);
  return { ok: true, value: { kind: "space_offer", role: facts.role, spaceName: facts.name, inviterName: facts.makerName, needsName, takesName, raises: facts.memberRole !== null } };
}

/**
 * Accepts the invite: one conditional batch in the store (S9), so two accepts at once make one grant and an invite is spent once. The role is the one stored at
 * making. `accepted` carries the page to open; `own` and `already` spend nothing. Anything that cannot be used is "no such invite", the one answer.
 */
export async function acceptInvite(
  input: unknown,
  ctx: PersonContext,
): Promise<Result<{ outcome: "accepted" | "own" | "already"; artifactId: string } | { outcome: "joined" | "space_own" | "space_already"; spaceId: string } | { outcome: "needs_name" }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const secret = field(input, "secret");
  if (typeof secret !== "string" || !INVITE_SECRET.test(secret)) return noSuchInvite();
  const account = person.value.session.accountId;
  // A person with no display name has one before the owner's list can show them (T-0176): the sign-in name when the rules accept it (saved with the accept, only once
  // the invite is accepted and only if no name is set by then), else they choose one first. Decided on the same facts as the page, before anything is spent, so an unusable link answers as it
  // does for a named person; only a link that would be offered answers `needs_name`.
  let takesName: string | null = null;
  if (person.value.session.displayName === null) {
    const seen = await readInvite(input, ctx);
    if (seen.ok && (seen.value.kind === "offer" || seen.value.kind === "space_offer")) {
      if (seen.value.needsName) return { ok: true, value: { outcome: "needs_name" } };
      takesName = seen.value.takesName;
    }
  }
  const fingerprint = await sha256Hex(secret);
  const at = ctx.now.toISOString();
  // The sign-in name goes in the same batch as the accept, and only where the account still has no display name: one chosen meanwhile is never overwritten (T-0181).
  const spent = await ctx.store.acceptInvite({ fingerprint, account, at, maxGrants: MAX_GRANTS_PER_PAGE, takeName: takesName });
  if (spent !== null) {
    return { ok: true, value: { outcome: "accepted", artifactId: spent } };
  }
  // Not a page's link, or not one that could be spent: a space's link is tried in its own batch (T-0217), which spends only a link of kind "space".
  const joined = await ctx.store.acceptSpaceInvite({ fingerprint, account, at, maxMembers: SPACE_MEMBERS_MAX, maxSpaces: SPACES_MEMBER_MAX, takeName: takesName });
  if (joined !== null) return { ok: true, value: { outcome: "joined", spaceId: joined } };
  // Nothing was changed. Say why only where saying it reveals nothing: the person's own invite, and a page they already have.
  const view = await readInvite(input, ctx);
  if (view.ok && (view.value.kind === "own" || view.value.kind === "already")) return { ok: true, value: { outcome: view.value.kind, artifactId: view.value.artifactId } };
  if (view.ok && view.value.kind === "public") return invitePublic();
  if (view.ok && (view.value.kind === "space_own" || view.value.kind === "space_already")) return { ok: true, value: { outcome: view.value.kind, spaceId: view.value.spaceId } };
  if (view.ok && view.value.kind === "space_full") return fail("limit_reached", view.value.why === "members" ? SPACE_FULL_WORDS : SPACES_FULL_WORDS);
  return noSuchInvite();
}

/** "No thanks": checks the same things and changes nothing, so that a link is not spent or ended by someone who is not its person. The maker revokes. */
export async function declineInvite(input: unknown, ctx: PersonContext): Promise<Result<{ declined: true }>> {
  const person = await personOf(input, ctx, true);
  if (!person.ok) return person;
  const secret = field(input, "secret");
  if (typeof secret !== "string" || !INVITE_SECRET.test(secret)) return noSuchInvite();
  return { ok: true, value: { declined: true } };
}

// ---- A space's own domain: connect, check, remove (R-0027 §2 to §5, T-0260) ----------------------------------------
// Session only: no key, connection, `/v1` route or MCP tool reaches these. An Admin of a space, or the person for their own.
// States: 'waiting' (the claim; nothing at Cloudflare) → 'issuing' (the CNAME named this claim, a place was taken, the create was
// sent) → 'live' (both of Cloudflare's statuses active). 'failed' carries why and may be checked again. 'removing' is not served
// and waits for Cloudflare to confirm the delete. Only 'live' is ever served (`readLiveDomain`).

/** The CNAME target of a claim is `<its token>.` this. */
export const DOMAIN_TARGET_SUFFIX = "domains.speck.page";
/** How long a create that did not answer is waited for before "not there" is believed. */
export const DOMAIN_SETTLE_MS = 5 * 60_000;
/** The most domains, verified or not, one account may have claimed at once, across its spaces. */
export const DOMAIN_CLAIMS_PER_ACCOUNT = 10;
/** Rows one cron run looks at: each costs up to two or three outside requests, and a run on Workers Free has 50. */
export const DOMAIN_JOB_ROWS = { frequent: 10, nightly: 20 } as const;
/** A live domain the nightly run did not reach is looked at by the ten-minute run after this long. */
const DOMAIN_RECHECK_MS = 25 * 3_600_000;

/** A custom hostname as Cloudflare reports it. */
export interface HostnameRecord {
  id: string;
  status: string;
  sslStatus: string;
}

/** Why a call to Cloudflare gave nothing to rely on: it refused our credentials (401, 403), or anything else. */
export type HostnameFailureKind = "refused" | "silent";
export const hostnameFailure = (kind: HostnameFailureKind): Error & { kind: HostnameFailureKind } => Object.assign(new Error("hostname call failed"), { kind });
const wasRefused = (error: unknown): boolean => (error as { kind?: unknown } | null)?.kind === "refused";

/** Cloudflare's custom hostnames of our one zone. Every method throws a `hostnameFailure` when Cloudflare did not give an answer to rely on. */
export interface HostnameProvider {
  create(hostname: string): Promise<HostnameRecord>;
  /** Null: Cloudflare says it does not have it. */
  get(id: string): Promise<HostnameRecord | null>;
  find(hostname: string): Promise<HostnameRecord | null>;
  /** Asks for validation to be tried again. */
  recheck(id: string): Promise<void>;
  /** Resolves once Cloudflare no longer has it. */
  remove(id: string): Promise<void>;
  /** How many custom hostnames count against the quota. */
  quotaUsed(): Promise<number>;
}

/** The public DNS records of one name. Throws when they could not be read, which says nothing about them. */
export interface DnsReader {
  /** `noName`: the resolver says there is no such name at all; without it, an empty answer only says no record was seen. */
  read(hostname: string): Promise<{ cname: string | null; addresses: boolean; noName: boolean }>;
}

export interface DomainClients {
  hostnames: HostnameProvider;
  dns: DnsReader;
}

/** `domains` is absent where no token is configured: then every capability here refuses and nothing is asked of anyone. */
export interface DomainContext extends PersonContext {
  domains?: DomainClients;
  /** For the opaque handles `spaceToManage` shares with the other space capabilities. */
  authorKeySecret?: string;
}

export interface DomainView {
  hostname: string;
  state: "waiting" | "issuing" | "live" | "failed";
  /** Why, when failed; our own words. */
  reason: string | null;
  /** The one record to add at the domain's DNS host. */
  record: { type: "CNAME"; name: string; target: string };
  /** Whether the home page lists every public page, not only those with a short name (T-0289). */
  listAll: boolean;
}

export interface DomainAnswer {
  domain: DomainView | null;
}

const DOMAINS_UNAVAILABLE = "domains are not available yet";
const NO_DOMAIN = "no domain is connected here";
const NO_ROOM = "Spectral Plane has no room for another domain just now, so nothing was set up.";
const DNS_UNREADABLE = "DNS could not be read just now, so nothing was changed. Please try again.";
const CLOUDFLARE_SILENT = "the certificate service did not answer just now. Please try again in a moment.";
const CLOUDFLARE_REFUSED = "custom domains are not set up correctly on our side yet. Nothing is wrong with your record. The problem has been logged for the operator.";

const WHY = {
  noRecord: "There is no DNS record at this name yet. Add the record below, then check again. A new record can take a while to show.",
  proxied: "This name answers with an address and no CNAME record. If you added the record, set it to DNS only (no proxy), then check again.",
  wrongTarget: "The CNAME record at this name points somewhere else. Change its target to the one below, then check again.",
  moved: "The name no longer points here, so it is not served.",
  blocked: "The certificate service refused this name.",
  deleted: "The certificate service dropped this name.",
  timedOut: "No certificate was issued in time. A CAA record on your domain can stop it.",
  inactive: "The certificate service no longer says this name is active.",
  replaced: "Another claim for this name passed the DNS check, so the name moved there.",
  notSetUp: "The name could not be set up. Check again to try once more.",
  recordFound: "Your record was found. The certificate has not been set up yet, so check again later.",
} as const;

/** The reasons that tell the person to change their record. */
const RECORD_PROBLEMS: readonly (string | null)[] = [WHY.noRecord, WHY.proxied, WHY.wrongTarget];

const targetOf = (row: StoredDomain): string => `${row.token}.${DOMAIN_TARGET_SUFFIX}`;
const settledBefore = (now: Date): string => new Date(now.getTime() - DOMAIN_SETTLE_MS).toISOString();
const settled = (row: StoredDomain, now: Date): boolean => row.heldAt === null || row.heldAt < settledBefore(now);

async function domainAnswer(owner: string, ctx: DomainContext): Promise<Result<DomainAnswer>> {
  const row = await ctx.store.domainOf(owner);
  if (!row || row.state === "removing") return { ok: true, value: { domain: null } };
  return {
    ok: true,
    value: {
      domain: {
        hostname: row.hostname,
        state: row.state,
        reason: row.state === "failed" ? row.reason : null,
        record: { type: "CNAME", name: row.hostname, target: targetOf(row) },
        listAll: row.listAll,
      },
    },
  };
}

/** Whose domain a request is about, or why the caller may not touch it. Who the caller is comes first, so nobody else learns whether domains are on. */
async function domainOwner(input: unknown, ctx: DomainContext, write: boolean): Promise<Result<{ owner: string; by: string; domains: DomainClients }>> {
  const person = await personOf(input, ctx, write);
  if (!person.ok) return person;
  const by = person.value.principal.account!;
  let owner = by;
  const named = field(input, "space");
  if (named !== undefined && named !== null) {
    const space = await spaceToManage(person.value, ctx, named, "manage its domain");
    if (!space.ok) return space;
    owner = space.value.id;
  }
  if (write && person.value.session.held) return fail("held", "this session may not change a domain yet");
  if (!ctx.domains) return fail("unavailable", DOMAINS_UNAVAILABLE);
  return { ok: true, value: { owner, by, domains: ctx.domains } };
}

/**
 * What the public DNS says is wrong with the claim's record, or null. Null means its CNAME is exactly this claim's target, or, for a live
 * domain only, that the answer says nothing definite (the name exists and no record came back): one such answer takes nothing down.
 * Throws if DNS could not be read.
 */
async function recordProblem(row: StoredDomain, domains: DomainClients): Promise<string | null> {
  const found = await domains.dns.read(row.hostname);
  if (found.cname !== null) return found.cname.toLowerCase().replace(/\.$/, "") === targetOf(row) ? null : WHY.wrongTarget;
  if (found.addresses) return WHY.proxied;
  return row.state === "live" && !found.noName ? null : WHY.noRecord;
}

/** Where Cloudflare's two statuses leave a row whose record is right. A live row stays live through a certificate renewal. */
function stateFrom(row: StoredDomain, found: HostnameRecord): { state: "issuing" | "live" | "failed"; reason: string | null } {
  const failed = (reason: string) => ({ state: "failed" as const, reason });
  if (found.status === "moved") return failed(WHY.moved);
  if (found.status === "blocked") return failed(WHY.blocked);
  if (found.status === "deleted") return failed(WHY.deleted);
  if (found.sslStatus.endsWith("_timed_out")) return failed(WHY.timedOut);
  const active = found.status === "active" || found.status === "active_redeploying";
  if (row.state === "live") return active ? { state: "live", reason: null } : failed(WHY.inactive);
  return { state: active && found.sslStatus === "active" ? "live" : "issuing", reason: null };
}

/** Reads a held row's hostname from Cloudflare and moves the row to what it says. Only for a row whose record was just found right. */
async function followCloudflare(row: StoredDomain, ctx: Pick<DomainContext, "store" | "now">, domains: DomainClients): Promise<void> {
  if (row.cfId === null) return;
  const found = await domains.hostnames.get(row.cfId);
  if (!found) {
    await ctx.store.clearDomainHostnameId(row.id, row.cfId);
    // A live row whose hostname is gone is a deleted one: it stops being served now.
    if (row.state === "live") await ctx.store.setDomainState({ id: row.id, state: "failed", reason: WHY.deleted, at: ctx.now.toISOString() });
    return;
  }
  await ctx.store.setDomainState({ id: row.id, ...stateFrom(row, found), at: ctx.now.toISOString() });
}

/**
 * The record was just found right and the Cloudflare step failed: the row no longer says the record is wrong. With `nothingMade` (the
 * create itself was refused) it does not say the certificate is being issued either. State and reason only: no place is taken or freed.
 */
async function recordWasFound(owner: string, id: string, ctx: Pick<DomainContext, "store" | "now">, nothingMade = false): Promise<void> {
  const row = await ctx.store.domainOf(owner);
  if (row?.id !== id) return;
  if (nothingMade || (row.state === "failed" && RECORD_PROBLEMS.includes(row.reason))) {
    await ctx.store.setDomainState({ id, state: "failed", reason: WHY.recordFound, at: ctx.now.toISOString() });
  }
}

/**
 * Sends the create for a row that holds a place. A failure keeps the place: the cron looks the name up and records or frees it.
 * Only a refusal is thrown, so that the person is told.
 */
async function createAt(row: StoredDomain, ctx: Pick<DomainContext, "store">, domains: DomainClients): Promise<void> {
  try {
    const made = await domains.hostnames.create(row.hostname);
    await ctx.store.setDomainHostnameId(row.id, made.id);
  } catch (error) {
    if (wasRefused(error)) throw error;
    // It may have arrived. Nothing is assumed.
  }
}

/** Deletes a removed row's hostname at Cloudflare and then the row. Throws, or leaves the row, when that is not yet confirmed. */
async function releaseRemoved(row: StoredDomain, ctx: Pick<DomainContext, "store" | "now">, domains: DomainClients): Promise<void> {
  let id = row.cfId;
  if (id === null) {
    const found = await domains.hostnames.find(row.hostname);
    if (!found) {
      // A create still on its way may yet arrive: "not there" is believed only after a while, judged on the row as it is when deleted.
      await ctx.store.deleteRemovedDomain(row.id, settledBefore(ctx.now));
      return;
    }
    id = found.id;
  }
  await domains.hostnames.remove(id);
  // A row that had an id is deleted only while it still has that one: a create sent since may have given it another, or none yet.
  await ctx.store.deleteRemovedDomain(row.id, undefined, row.cfId ?? undefined);
}

/** The domain of the person's own space, or of `space`, if any. */
export async function getDomain(input: unknown, ctx: DomainContext): Promise<Result<DomainAnswer>> {
  const who = await domainOwner(input, ctx, false);
  return who.ok ? domainAnswer(who.value.owner, ctx) : who;
}

/** Records a claim on `hostname` and answers with the record to add. Nothing is created at Cloudflare. */
export async function connectDomain(input: unknown, ctx: DomainContext): Promise<Result<DomainAnswer>> {
  const who = await domainOwner(input, ctx, true);
  if (!who.ok) return who;
  const { owner, by, domains } = who.value;
  const name = domainName(field(input, "hostname"));
  if ("problem" in name) return fail("invalid_request", `${name.problem}, so nothing was saved.`);
  const at = ctx.now.toISOString();
  // Said early where there is plainly no room. The place itself is taken by the check, which reads both numbers again.
  let used = 0;
  try {
    used = await domains.hostnames.quotaUsed();
    await ctx.store.setDomainQuota(used, at);
  } catch {
    // Read again before anything is created.
  }
  const places = await ctx.store.domainPlaces(name.hostname);
  if (!places.hostnameHeld && (places.held >= DOMAIN_CAP || used >= DOMAIN_CAP)) return fail("limit_reached", NO_ROOM);
  // The claim's secret half of the DNS target: 130 random bits, one DNS label.
  const outcome = await ctx.store.claimDomain({ id: crypto.randomUUID(), owner, hostname: name.hostname, token: newLinkId(), by, at, maxPerAccount: DOMAIN_CLAIMS_PER_ACCOUNT });
  if (outcome === "exists") return fail("conflict", "a domain is already connected here. Remove it first to connect another.");
  if (outcome === "too_many") return fail("limit_reached", `you have ${DOMAIN_CLAIMS_PER_ACCOUNT} domains already, the most there can be, so nothing was saved.`);
  if (outcome === "refused") return fail("conflict", "nothing was saved. Reload and try again.");
  return domainAnswer(owner, ctx);
}

/**
 * Reads the claim's CNAME and, only if it is exactly this claim's target, takes a place under the cap and asks Cloudflare for the hostname,
 * or follows the one already asked for. A newer claim that passes takes an older one's hostname, and its place, over.
 */
export async function checkDomain(input: unknown, ctx: DomainContext): Promise<Result<DomainAnswer>> {
  const who = await domainOwner(input, ctx, true);
  if (!who.ok) return who;
  const { owner, domains } = who.value;
  const row = await ctx.store.domainOf(owner);
  if (!row) return fail("not_found", NO_DOMAIN);
  const at = ctx.now.toISOString();
  let problem: string | null;
  try {
    problem = await recordProblem(row, domains);
  } catch {
    return fail("unavailable", DNS_UNREADABLE);
  }
  if (problem !== null) {
    await ctx.store.setDomainState({ id: row.id, state: "failed", reason: problem, at });
    return domainAnswer(owner, ctx);
  }
  let createRefused = false;
  const create = () =>
    createAt(row, ctx, domains).catch((error: unknown) => {
      createRefused = true;
      throw error;
    });
  try {
    if (!row.held) {
      // A takeover creates nothing, so only a new place asks how many there are. No answer, no create.
      if (!(await ctx.store.domainPlaces(row.hostname)).hostnameHeld) await ctx.store.setDomainQuota(await domains.hostnames.quotaUsed(), at);
      const outcome = await ctx.store.reserveDomain({ id: row.id, max: DOMAIN_CAP, at, replaced: WHY.replaced });
      if (outcome === "refused") {
        // Also what a second check at the same moment gets, once the first has the place.
        if (!(await ctx.store.domainOf(owner))?.held) return fail("limit_reached", NO_ROOM);
      } else if (outcome === "reserved") await create();
    } else if (row.cfId === null) {
      const found = await domains.hostnames.find(row.hostname);
      if (found) await ctx.store.setDomainHostnameId(row.id, found.id);
      else if (await ctx.store.retryDomainCreate({ id: row.id, before: settledBefore(ctx.now), at })) await create();
    } else if (row.state === "failed") {
      await domains.hostnames.recheck(row.cfId);
    }
  } catch (error) {
    await recordWasFound(owner, row.id, ctx, createRefused);
    return fail("unavailable", wasRefused(error) ? CLOUDFLARE_REFUSED : CLOUDFLARE_SILENT);
  }
  const now = await ctx.store.domainOf(owner);
  if (now?.held && now.id === row.id) {
    // A row whose create has not answered shows as being issued, not as the failure it had before.
    if (now.cfId === null) await ctx.store.setDomainState({ id: now.id, state: "issuing", reason: null, at });
    try {
      await followCloudflare(now, ctx, domains);
    } catch (error) {
      await recordWasFound(owner, row.id, ctx);
      if (wasRefused(error)) return fail("unavailable", CLOUDFLARE_REFUSED);
      // Else the cron, or the next check, reads it.
    }
  }
  return domainAnswer(owner, ctx);
}

/**
 * Sets whether the domain's home page lists every public page of its owner, not only those with a short name (`{ listAll }`, T-0289, FDN-129). Who may: whoever
 * may connect and remove the domain (`domainOwner`), with a session's form token; no key and no tool. It changes no page and nothing a page's own address serves.
 */
export async function setDomainListAll(input: unknown, ctx: DomainContext): Promise<Result<DomainAnswer>> {
  const who = await domainOwner(input, ctx, true);
  if (!who.ok) return who;
  const { owner, by } = who.value;
  const listAll = field(input, "listAll");
  if (typeof listAll !== "boolean") return fail("invalid_request", "listAll must be true or false");
  if (!(await ctx.store.domainOf(owner))) return fail("not_found", NO_DOMAIN);
  if (!(await ctx.store.setDomainListAll({ owner, by, listAll }))) return fail("conflict", "nothing was saved. Reload and try again.");
  return domainAnswer(owner, ctx);
}

/** Removes the domain: it stops being served at once; the hostname is deleted at Cloudflare now, or by the cron until it is confirmed. */
export async function removeDomain(input: unknown, ctx: DomainContext): Promise<Result<DomainAnswer>> {
  const who = await domainOwner(input, ctx, true);
  if (!who.ok) return who;
  const { owner, domains } = who.value;
  const row = await ctx.store.domainOf(owner);
  if (row) {
    await ctx.store.removeDomain(row.id);
    if (row.held) {
      try {
        await releaseRemoved({ ...row, state: "removing" }, ctx, domains);
      } catch {
        // The row keeps its place; the cron tries again.
      }
    }
  }
  return { ok: true, value: { domain: null } };
}

/**
 * The cron's part. 'frequent' finishes removals, creates that did not answer and hostnames being issued; 'nightly' reads Cloudflare's own
 * count and looks again at live and failed ones. One row's failure holds no other back. `uncounted`: Cloudflare has more hostnames than our
 * rows, which the caller logs.
 */
export async function tendDomains(
  run: "frequent" | "nightly",
  ctx: Pick<DomainContext, "store" | "now" | "domains">,
): Promise<{ uncounted: boolean }> {
  const domains = ctx.domains;
  if (!domains) return { uncounted: false };
  const at = ctx.now.toISOString();
  let uncounted = false;
  let rows: StoredDomain[];
  if (run === "nightly") {
    try {
      const used = await domains.hostnames.quotaUsed();
      await ctx.store.setDomainQuota(used, at);
      uncounted = used > (await ctx.store.domainPlaces("")).held;
    } catch {
      // The count of before stays, and a new place reads it again.
    }
    rows = await ctx.store.domainsDue({ kind: "settled", before: at, limit: DOMAIN_JOB_ROWS.nightly });
  } else {
    rows = await ctx.store.domainsDue({ kind: "pending", before: at, limit: DOMAIN_JOB_ROWS.frequent });
    if (rows.length < DOMAIN_JOB_ROWS.frequent) {
      const before = new Date(ctx.now.getTime() - DOMAIN_RECHECK_MS).toISOString();
      rows = [...rows, ...(await ctx.store.domainsDue({ kind: "settled", before, limit: DOMAIN_JOB_ROWS.frequent - rows.length }))];
    }
  }
  for (const row of rows) {
    await ctx.store.touchDomain(row.id, at);
    try {
      if (row.state === "removing") await releaseRemoved(row, ctx, domains);
      else if (row.cfId === null) {
        if (!settled(row, ctx.now)) continue;
        const found = await domains.hostnames.find(row.hostname);
        if (found) await ctx.store.setDomainHostnameId(row.id, found.id);
        else await ctx.store.freeDomainPlace({ id: row.id, before: settledBefore(ctx.now), reason: WHY.notSetUp, at });
      } else if (row.state === "failed") {
        // Only whether Cloudflare still has it: a failed domain moves on when its person checks it.
        if (!(await domains.hostnames.get(row.cfId))) await ctx.store.clearDomainHostnameId(row.id, row.cfId);
      } else {
        const problem = await recordProblem(row, domains);
        if (problem !== null) await ctx.store.setDomainState({ id: row.id, state: "failed", reason: problem, at });
        else await followCloudflare(row, ctx, domains);
      }
    } catch {
      // Tried again at a later run.
    }
  }
  return { uncounted };
}

