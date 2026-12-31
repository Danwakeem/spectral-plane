// The only module that calls /_api/ (R-0018 §3.1). Same origin, the session cookie, JSON. A 401 means the person is signed out:
// the browser goes to the home page (a real navigation, as the server-rendered pages redirect today) and the router waits for it.
import type { NoticeWords } from "./notice-words";
export interface SessionData {
  name: string;
  /** An address on this origin, or null: then the initial shows. */
  picture: string | null;
  /** The form token, for every change. */
  csrf: string;
  /** Sent only where this session may use the assistant (T-0264): the server decides. The words are ours, one of each page template. */
  assistant?: { suggestions: { templateId: string; words: string }[] };
}
export type PageState = "published" | "archived" | "removed";
export interface PageData {
  id: string;
  title: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  state: PageState;
  /** The public link, only while the page is published and its link was kept. */
  openUrl: string | null;
  /** The number a restore must carry, only for a page its owner archived. */
  putBackId: number | null;
  openComments: number;
  /** The folder the page sits in, or null at the top level. */
  folderId: string | null;
  /** When the person pinned the page, or null. Pins are the person's own. */
  pinnedAt: string | null;
  /** Public pages serve at their link; restricted ones only here, in the app (and the chat view). */
  visibility: "public" | "restricted";
  /** Whether anyone with the link can change what a public page saves (its state). Off unless the owner turned it on; never on for a private page. */
  visitorsCanChange: boolean;
  /** The domain of the page's owner (T-0246): sent only where it has one and the person may name the page. Without it no short-name control shows. */
  domain?: string;
  /** The page's short name on that domain, or null. */
  shortName?: string | null;
  /** What the person may do on this page (R-0020 §5.3): only the one-page read says; a listed page is always the person's own (manage). */
  role?: "manage" | "edit" | "view";
  /** Whose page it is, as that person chose to be called (null: no name chosen). Never an account id. Only the one-page read says. */
  ownerName?: string | null;
}
/** Who can open a page and its live invites, for the person who owns it (T-0168). Names are people's own text: draw them as text. Never a secret. */
export interface AccessData {
  people: { handle: string; name: string | null; role: "view" | "edit"; since: string }[];
  invites: { inviteId: string; role: "view" | "edit"; createdAt: string; expiresAt: string }[];
  max: { invites: number; people: number };
}
/** One template of the Browse screen (T-0152). The words are ours, from the repository, and are drawn as text. */
export interface TemplateData {
  id: string;
  title: string;
  description: string;
  /** One of the headings of the Browse screen. */
  category: "Events" | "Planning" | "Explain and share" | "Fun";
  /** What a copy needs to work, shown before it is made. */
  note?: string;
  /** Shown instead of `note` when the copy is made in a shared space. */
  spaceNote?: string;
}
/** A folder of the person's. The name is the person's own text: draw it as text. */
export interface FolderData {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: string;
  /** Pages directly in it, archived or not, and folders directly in it. */
  pages: number;
  folders: number;
}
/** One comment, as `/_api/pages/<id>/comments` gives it: `body`, `viaName` and the names are strangers' text, drawn as text only. */
export interface CommentData {
  commentId: string;
  body: string;
  via: string;
  viaName: string | null;
  version: number;
  createdAt: string;
  author?: { kind: "person"; name: string | null; in?: string; key?: string } | { kind: "agent"; name: string; for?: string | null };
}
export interface ThreadData {
  threadId: string;
  number: number;
  version: number;
  /** Where on the page, as recorded when it was written: from the page, never trusted. */
  anchor: Record<string, unknown> | null;
  resolved: boolean;
  comments: CommentData[];
}
export interface CommentsData {
  artifactId: string;
  version: number;
  seq: number;
  threads: ThreadData[];
}
/** The page as the viewer would show it now (R-0019 §5): its html is untrusted and is only ever parsed, never put into this document. */
export interface PreviewData {
  artifactId: string;
  title: string;
  version: number;
  html: string;
}
/** One sign of abuse (T-0239). The words for it are in notice-words.ts. */
export type NoticeData = NoticeWords;
export interface NoticesData {
  credentials: (NoticeData & { credential: "key" | "agent"; id: string })[];
  sessions: NoticeData[];
  /** Only for the founder; else null. `label` names a house key; null is callers with no valid key or sign-in. */
  service: (NoticeData & { label: string | null })[] | null;
}
/** A shared space the person belongs to, with their own role in it (`GET /_api/spaces`). The name is the person's or a member's own text: draw it as text. No other member is ever named. */
export interface SpaceData {
  id: string;
  name: string;
  role: "viewer" | "contributor" | "admin";
  /** False where the space forbids public pages (T-0217): the app then does not offer "Make public…" there. The server refuses it anyway. */
  publicPages: boolean;
}
interface PagesAnswer {
  pages: PageData[];
  next: string | null;
}
/** Where a key's or an agent's pages go when a publish names no space (T-0229). Null (the field): the person's own pages. `name` is null once the person no longer belongs to the space; `usable` is false where a publish there would be refused. Text written by people: draw it as text. */
export interface DefaultSpaceData {
  id: string;
  name: string | null;
  usable: boolean;
}
export interface KeyData {
  id: string;
  name: string;
  createdAt: string;
  inUse: boolean;
  defaultSpace: DefaultSpaceData | null;
}
export interface KeysData {
  keys: KeyData[];
  inUse: number;
  max: number;
}
export interface AgentData {
  id: string;
  name: string;
  allowedAt: string;
  defaultSpace: DefaultSpaceData | null;
}
export interface WayData {
  provider: string;
  label: string;
  /** What the provider called the person at the last sign-in: a stranger's text, drawn as text. */
  name: string;
  addedAt: string;
  how: "first" | "link" | "email";
  removable: boolean;
  hasPicture: boolean;
  holdUntil: string | null;
}
export interface AccountData {
  displayName: string | null;
  signInName: string;
  picture: { url: string; from: string } | null;
  ways: WayData[];
  add: { provider: string; label: string }[];
  matching: boolean;
  matchingLocked: boolean;
  /** What the person's new pages start as. */
  newPages: "public" | "restricted";
  notice: { provider: string; label: string; at: string; present: boolean } | null;
}

/** What a person lands on after a sign-in, and the notice of a way added by address (A5). `joined` and `offer` come only from the address's `?joined=1` and `?offer=`, checked by the server. */
export interface LandingData {
  notice: { provider: string; label: string; at: string; present: boolean } | null;
  joined: { label: string; others: string[] } | null;
  offer: { provider: string; label: string } | null;
}

/** The personal space is the one with no `space` at all: it is never sent empty or null (the server reads that as naming a space and answers 404). */
const inSpace = (space: string | null | undefined): { space?: string } => (space === null || space === undefined ? {} : { space });

const signedOut = (): Promise<never> => {
  window.location.assign("/");
  return new Promise<never>(() => {});
};

async function answerOf<T>(response: Response): Promise<T> {
  if (response.status === 401) return await signedOut();
  if (!response.ok) throw new Response("The list could not be loaded.", { status: response.status });
  return (await response.json()) as T;
}

const get = <T>(path: string) => fetch(path, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } }).then((r) => answerOf<T>(r));

export const getSession = () => get<SessionData>("/_api/session");

/**
 * Every page of the person, following the cursor (50 a page), so that the tabs count right. With a search text, only the pages whose
 * title holds every word of it: the server decides (T-0106's rules); a text it refuses comes back as `refused`.
 */
export async function getPages(query: string | null, space: string | null = null): Promise<{ pages: PageData[]; refused: boolean }> {
  const all: PageData[] = [];
  let before: string | null = null;
  const searching = query !== null && query !== "";
  // The most pages a person can hold is far below this; the bound only stops a loop that is not ending.
  for (let round = 0; round < 40; round++) {
    const params = new URLSearchParams();
    if (searching) params.set("query", query);
    if (before !== null) params.set("before", before);
    if (space !== null) params.set("space", space);
    const response = await fetch(`/_api/pages${params.size === 0 ? "" : `?${params}`}`, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
    if (response.status === 400 && searching) return { pages: [], refused: true };
    const answer: PagesAnswer = await answerOf<PagesAnswer>(response);
    all.push(...answer.pages);
    if (answer.next === null) break;
    before = answer.next;
  }
  return { pages: all, refused: false };
}

/** One page another person shared with this person (T-0169): the title, whose it is and the role. Nothing that opens or manages it; names are people's own text. */
export interface SharedPageData {
  artifactId: string;
  title: string;
  updatedAt: string;
  versions: number;
  role: "view" | "edit";
  owner: { name: string | null };
}

/** The pages shared with the person (`?scope=shared`), newest first, following the cursor, filtered by the same title search. A failure is an empty list: the tab then does not show. */
export async function getSharedPages(query: string | null): Promise<SharedPageData[]> {
  const all: SharedPageData[] = [];
  let before: string | null = null;
  const searching = query !== null && query !== "";
  for (let round = 0; round < 40; round++) {
    const params = new URLSearchParams({ scope: "shared" });
    if (searching) params.set("query", query);
    if (before !== null) params.set("before", before);
    const response = await fetch(`/_api/pages?${params}`, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
    if (response.status === 401) return await signedOut();
    if (!response.ok) return all;
    const answer = (await response.json()) as { pages: SharedPageData[]; next: string | null };
    all.push(...answer.pages);
    if (answer.next === null) break;
    before = answer.next;
  }
  return all;
}

/** One page of the person's, or null: it is not theirs, or there is none (the two are the same answer). */
export async function getPage(artifactId: string, space: string | null = null): Promise<PageData | null> {
  const response = await fetch(`/_api/pages/${artifactId}${space === null ? "" : `?${new URLSearchParams({ space })}`}`, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
  if (response.status === 401) return await signedOut();
  if (response.status === 404) return null;
  if (!response.ok) throw new Response("The page could not be loaded.", { status: response.status });
  return (await response.json()) as PageData;
}

/** Who has access to a page, or null: the person does not own it (a grantee and a stranger get the same answer). */
export async function getAccess(artifactId: string): Promise<AccessData | null> {
  const response = await fetch(`/_api/pages/${artifactId}/access`, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
  if (response.status === 401) return await signedOut();
  return response.ok ? ((await response.json()) as AccessData) : null;
}
export const getTemplates = async () => (await get<{ templates: TemplateData[] }>("/_api/templates")).templates;
export const getFolders = async (space: string | null = null) => (await get<{ folders: FolderData[] }>(space === null ? "/_api/folders" : `/_api/folders?${new URLSearchParams({ space })}`)).folders;
/** The shared spaces the person belongs to, by name, each with their own role. The personal space is implicit and is not listed. */
export const getSpaces = async () => (await get<{ spaces: SpaceData[] }>("/_api/spaces")).spaces;
/** Which of the person's spaces a connected domain is (T-0273), or null: every other case is that one answer. */
export const getDomainSpace = async (domain: string) => (await get<{ space: string | null }>(`/_api/domain/space?${new URLSearchParams({ domain })}`)).space;
export const getComments = (artifactId: string) => get<CommentsData>(`/_api/pages/${artifactId}/comments`);
/** The page's html, or null: it is not live (archived, removed) and there is nothing to draw. */
export async function getPreview(artifactId: string): Promise<PreviewData | null> {
  const response = await fetch(`/_api/pages/${artifactId}/preview`, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
  if (response.status === 401) return await signedOut();
  return response.ok ? ((await response.json()) as PreviewData) : null;
}

export const getKeys = () => get<KeysData>("/_api/keys");
/** The agents the person allowed, or null: the list could not be read just now (the keys above it are not affected). */
export const getAgents = async (): Promise<AgentData[] | null> => {
  const response = await fetch("/_api/agents", { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
  if (response.status === 401) return await signedOut();
  return response.ok ? ((await response.json()) as { agents: AgentData[] }).agents : null;
};
/** What the nightly check found (T-0239). Null: it could not be read just now; the rest of the screen is not affected. */
export async function getNotices(): Promise<NoticesData | null> {
  const response = await fetch("/_api/notices", { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
  if (response.status === 401) return await signedOut();
  return response.ok ? ((await response.json()) as NoticesData) : null;
}
export const getAccount = () => get<AccountData>("/_api/account");
/**
 * The landing notices for the address the screen was opened at: only `joined=1` and an `offer` that looks like a provider's id are passed on (the
 * server checks both again). Null if they could not be read just now: the screen is not held back by a notice.
 */
export async function getLanding(search: URLSearchParams): Promise<LandingData | null> {
  const params = new URLSearchParams();
  if (search.get("joined") === "1") params.set("joined", "1");
  const offer = search.get("offer");
  if (offer !== null && /^[a-z]{1,20}$/.test(offer)) params.set("offer", offer);
  const response = await fetch(`/_api/landing${params.size === 0 ? "" : `?${params}`}`, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
  if (response.status === 401) return await signedOut();
  return response.ok ? ((await response.json()) as LandingData) : null;
}

/** A space's own domain (T-0260). The names and words are the server's, drawn as text. */
export interface DomainData {
  hostname: string;
  state: "waiting" | "issuing" | "live" | "failed";
  reason: string | null;
  record: { type: "CNAME"; name: string; target: string };
  /** Whether the home page lists every public page (T-0289). */
  listAll: boolean;
}
/** 'unavailable': this service has not turned domains on. 'failed': it could not be read just now. */
export type DomainLoad = { kind: "ok"; domain: DomainData | null } | { kind: "unavailable" } | { kind: "failed" };
/** The domain of the person's own space (`space` null) or of a space they are an Admin of. A failure never takes the screen around it down. */
export async function getDomain(space: string | null): Promise<DomainLoad> {
  const response = await fetch(space === null ? "/_api/domain" : `/_api/domain?${new URLSearchParams({ space })}`, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
  if (response.status === 401) return await signedOut();
  if (response.status === 503) return { kind: "unavailable" };
  return response.ok ? { kind: "ok", domain: ((await response.json()) as { domain: DomainData | null }).domain } : { kind: "failed" };
}
export const connectDomain = (csrf: string, hostname: string, space: string | null) => post("/_api/domain/connect", { csrf, hostname, ...inSpace(space) });
export const checkDomain = (csrf: string, space: string | null) => post("/_api/domain/check", { csrf, ...inSpace(space) });
export const removeDomain = (csrf: string, space: string | null) => post("/_api/domain/remove", { csrf, ...inSpace(space) });
/** Whether the domain's home page lists every public page, not only those with a short name (T-0289). */
export const setDomainListAll = (csrf: string, listAll: boolean, space: string | null) => post("/_api/domain/list-all", { csrf, listAll, ...inSpace(space) });

export type Change = { ok: true; body: Record<string, unknown> } | { ok: false; code: string; message: string | null };

/** The server's bounds on a comment write (20,480 bytes of request, 4,000 characters of note), here only to say so before or after a refusal. */
const MAX_COMMENT_REQUEST_BYTES = 20_480;
const MAX_NOTE_CHARACTERS = 4_000;
const NOTE_TOO_LONG = "That note is too long to save. Shorten it and save again; what you wrote is still here.";

async function post(path: string, body: Record<string, unknown>): Promise<Change> {
  const response = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  if (response.status === 401) return await signedOut();
  const answer = (await response.json().catch(() => null)) as (Record<string, unknown> & { error?: { code?: string; message?: string } }) | null;
  if (response.ok) return { ok: true, body: answer ?? {} };
  const { code, message } = answer?.error ?? {};
  // Too many requests at once (T-0238), told apart from an account's own limits by the wait it names.
  if (response.status === 429 && response.headers.has("Retry-After")) return { ok: false, code: "rate_limited", message: typeof message === "string" ? message : null };
  return { ok: false, code: typeof code === "string" ? code : "failed", message: typeof message === "string" ? message : null };
}

/** The words for a held session (a way added by an address match less than 7 days ago, this session came in by a newer one), as the key and account screens say them. `what` completes "Sign in with an older way to …". */
export const heldWords = (nothing: string, what: string) => `${nothing}: a way was added to this account because its address matched less than 7 days ago, and this session did not sign in with a way that was here before it. Sign in with an older way to ${what}, or wait.`;

export const archivePage = (csrf: string, artifactId: string, space: string | null = null) => post("/_api/pages/take-down", { csrf, artifactId, ...inSpace(space) });
export const restorePage = (csrf: string, artifactId: string, takedownId: number, space: string | null = null) => post("/_api/pages/put-back", { csrf, artifactId, takedownId, ...inSpace(space) });

/** Makes a shared space with the person as its Admin. A refusal (the limit of spaces, a bad name) carries the server's own words. The answer's `space` is the new one. */
export async function makeSpace(csrf: string, name: string): Promise<{ ok: true; space: SpaceData } | { ok: false; message: string | null }> {
  const done = await post("/_api/spaces/make", { csrf, name });
  if (!done.ok) return { ok: false, message: done.message };
  const space = done.body.space as Partial<SpaceData> | undefined;
  return typeof space?.id === "string" && typeof space.name === "string" ? { ok: true, space: space as SpaceData } : { ok: false, message: null };
}

/** The Admin's view of a space (`GET /_api/spaces/access`, T-0217): members and live invites, never a link. Names are people's own text: draw them as text. */
export interface SpaceAccessData {
  members: { handle: string; name: string | null; role: SpaceData["role"]; since: string; you: boolean }[];
  invites: { inviteId: string; role: SpaceData["role"]; createdAt: string; expiresAt: string }[];
  publicPages: boolean;
  max: { invites: number; members: number };
}
/** The access list of a space, or null: the person is not an Admin of it (or it is not among theirs), and the server says nothing more. */
export async function getSpaceAccess(space: string): Promise<SpaceAccessData | null> {
  const response = await fetch(`/_api/spaces/access?${new URLSearchParams({ space })}`, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
  if (response.status === 401) return await signedOut();
  return response.ok ? ((await response.json()) as SpaceAccessData) : null;
}
/**
 * Makes an invite link to a space (T-0220, FDN-095). The answer's `link` is a bearer secret, shown once: the caller (the invite dialog) holds it in its own component
 * state only and drops it when the dialog closes. It is never put in router data, the address, history or any storage, and this module keeps no copy.
 */
export async function makeSpaceInvite(csrf: string, space: string, role: SpaceData["role"]): Promise<{ ok: true; link: string; role: SpaceData["role"]; expiresAt: string } | { ok: false; message: string | null }> {
  const done = await post("/_api/spaces/invite", { csrf, space, role });
  if (done.ok) {
    const { link, expiresAt } = done.body;
    return typeof link === "string" && typeof expiresAt === "string" ? { ok: true, link, role, expiresAt } : { ok: false, message: null };
  }
  return { ok: false, message: done.code === "held" ? heldWords("No link was made", "invite people") : done.message };
}
export const revokeSpaceInvite = (csrf: string, space: string, inviteId: string) => post("/_api/spaces/revoke-invite", { csrf, space, inviteId });
/** `person` is the `handle` of the access list. The last Admin is refused, in the server's words. */
export const removeSpaceMember = (csrf: string, space: string, person: string) => post("/_api/spaces/remove-member", { csrf, space, person });
export const leaveSpace = (csrf: string, space: string) => post("/_api/spaces/leave", { csrf, space });
/** Renames a space (T-0221). A refusal (a bad name, not an Admin) carries the server's words. */
export const renameSpace = (csrf: string, space: string, name: string) => post("/_api/spaces/rename", { csrf, space, name });
/** Sets a member's role; `person` is the `handle` of the access list. Lowering the last live Admin is refused, in the server's words. */
export const setSpaceMemberRole = (csrf: string, space: string, person: string, role: SpaceData["role"]) => post("/_api/spaces/member-role", { csrf, space, person, role });
/** Deletes a space that has no pages. A space with pages is refused (409), in the server's words. */
export const deleteSpace = (csrf: string, space: string) => post("/_api/spaces/delete", { csrf, space });
/** Turning it off makes the space's public pages private; the answer's `madePrivate` says how many. */
export async function setSpacePublicPages(csrf: string, space: string, publicPages: boolean): Promise<{ ok: true; publicPages: boolean; madePrivate: number } | { ok: false; message: string | null }> {
  const done = await post("/_api/spaces/public-pages", { csrf, space, publicPages });
  if (!done.ok) return { ok: false, message: done.code === "held" ? heldWords("Nothing was changed", "turn public pages off") : done.message };
  return { ok: true, publicPages: done.body.publicPages === true, madePrivate: typeof done.body.madePrivate === "number" ? done.body.madePrivate : 0 };
}

/** What one page's move came to, as the server answered for it: `message` is the server's own words for a refusal. */
export type MovedPage = { ok: true } | { ok: false; code: string; message: string | null };
export type MoveAnswer = { ok: true; results: Map<string, MovedPage> } | { ok: false; code: string; message: string | null };

/** Moves up to 50 pages into the shared space `target`, or into the personal space (`target` null). The target is named `target` here, not `space`: it is where the pages go, not where they are. */
export async function movePagesToSpace(csrf: string, artifactIds: string[], target: string | null): Promise<MoveAnswer> {
  const done = await post("/_api/pages/move-space", { csrf, artifactIds, ...(target === null ? {} : { target }) });
  if (!done.ok) return done.code === "held" ? { ...done, message: heldWords("Nothing was moved", "move pages between spaces") } : done;
  const results = new Map<string, MovedPage>();
  const listed = Array.isArray(done.body.results) ? (done.body.results as { artifactId?: unknown; ok?: unknown; code?: unknown; message?: unknown }[]) : [];
  for (const r of listed) {
    if (typeof r.artifactId !== "string") continue;
    results.set(r.artifactId, r.ok === true ? { ok: true } : { ok: false, code: typeof r.code === "string" ? r.code : "failed", message: typeof r.message === "string" ? r.message : null });
  }
  return { ok: true, results };
}

/**
 * A new thread (on `version`, pinned to `anchor` or the whole page) or a reply (`threadId`). Only these fields go; the server stores the
 * comment as the person's own. The anchor goes as its own JSON text: its fractions are not plain whole numbers, which every write's body check refuses.
 */
export const addComment = async (csrf: string, artifactId: string, fields: { text: string; version?: number; anchor?: string | null; threadId?: string }) => {
  const body = {
    csrf,
    artifactId,
    text: fields.text,
    ...(fields.threadId === undefined ? { version: fields.version, ...(fields.anchor ? { anchor: fields.anchor } : {}) } : { threadId: fields.threadId }),
  };
  // A note past the size the server takes is refused with no words at all (a bare "refused"); say here what happened and what to do.
  if (new TextEncoder().encode(JSON.stringify(body)).length > MAX_COMMENT_REQUEST_BYTES || Array.from(fields.text).length > MAX_NOTE_CHARACTERS) {
    return { ok: false, code: "too_large", message: NOTE_TOO_LONG } satisfies Change;
  }
  const done = await post("/_api/pages/comments", body);
  return !done.ok && done.code === "too_large" ? { ...done, message: NOTE_TOO_LONG } : done;
};
export const setCommentResolved = (csrf: string, artifactId: string, threadId: string, resolved: boolean) => post("/_api/pages/comments/resolve", { csrf, artifactId, threadId, resolved });

/**
 * Makes an invite link (T-0181, FDN-087). The answer's `link` is a bearer secret, shown once: the caller (the Sharing dialog) holds it in its own component
 * state only and drops it when the dialog closes. It is never put in router data, the address, history or any storage, and this module keeps no copy.
 */
export async function makeInvite(csrf: string, artifactId: string, role: "view" | "edit"): Promise<{ ok: true; link: string; role: "view" | "edit"; expiresAt: string } | { ok: false; message: string }> {
  const done = await post("/_api/pages/access/invite", { csrf, artifactId, role });
  if (done.ok) {
    const { link, expiresAt } = done.body;
    return typeof link === "string" && typeof expiresAt === "string" ? { ok: true, link, role, expiresAt } : { ok: false, message: "No link was made. Please try again." };
  }
  return { ok: false, message: done.message ?? "No link was made. Reload the page and try again." };
}
/** Ends one live invite: its link is then the one page that cannot be used. */
export const revokeInvite = (csrf: string, artifactId: string, inviteId: string) => post("/_api/pages/access/revoke-invite", { csrf, artifactId, inviteId });
/** Removes one person's access; `person` is the `handle` of the access list. Their next request is the unknown page. */
export const removePerson = (csrf: string, artifactId: string, person: string) => post("/_api/pages/access/remove", { csrf, artifactId, person });

/** Makes the page public (served at its link) or restricted (only in the app). Only the person's own session can: no key can. */
/** Only the setting "visitors can change data", for a public page: no `visibility` is sent, so a page made private elsewhere stays private and the answer is `conflict` (T-0148). */
export const setVisitorsCanChange = (csrf: string, artifactId: string, visitorsCanChange: boolean, space: string | null = null) =>
  post("/_api/pages/visibility", { csrf, artifactId, visitorsCanChange, ...inSpace(space) });
/** `visitorsCanChange` is sent only for a public page, and only from the one-page "Make public" and "visitors" choices: left out, the page keeps what it has. */
export const setVisibility = (csrf: string, artifactId: string, visibility: "public" | "restricted", visitorsCanChange?: boolean, space: string | null = null) =>
  post("/_api/pages/visibility", { csrf, artifactId, visibility, ...(visitorsCanChange === undefined ? {} : { visitorsCanChange }), ...inSpace(space) });
/** Sets a page's short name on its owner's domain, or removes it (`null`). The person's own session only (T-0246). */
export const setPageName = (csrf: string, artifactId: string, name: string | null, space: string | null = null) => post("/_api/pages/name", { csrf, artifactId, name, ...inSpace(space) });
/** Makes the person's own copy of a template. `visitorsCanChange` is sent only with a public copy. The answer names the new page. */
export const copyTemplate = (csrf: string, templateId: string, visibility: "public" | "restricted", visitorsCanChange: boolean, space: string | null = null) =>
  post("/_api/templates/copy", { csrf, templateId, visibility, ...(visibility === "public" ? { visitorsCanChange } : {}), ...inSpace(space) });
export const setNewPages = (csrf: string, newPages: "public" | "restricted") => post("/_api/account/new-pages", { csrf, newPages });

/** Pins the page (or unpins it). The person's own session only; the app is the only place that does it. */
export const setPinned = (csrf: string, artifactId: string, pinned: boolean, space: string | null = null) => post("/_api/pages/pin", { csrf, artifactId, pinned, ...inSpace(space) });

/** One bulk action on several pages in one request (T-0196): what was done, and for each page that was not, the one-page action's own refusal code. */
export type BulkAnswer = { ok: true; failed: Map<string, string> } | { ok: false; code: string; message: string | null };
export async function bulkPages(csrf: string, action: "archive" | "restore" | "pin" | "unpin" | "public" | "private", pages: { id: string; putBackId: number | null }[], space: string | null = null): Promise<BulkAnswer> {
  const done = await post("/_api/pages/bulk", { csrf, action, ...inSpace(space), items: pages.map((p) => ({ artifactId: p.id, ...(action === "restore" ? { takedownId: Number(p.putBackId) } : {}) })) });
  if (!done.ok) return done;
  const failed = new Map<string, string>();
  const results = Array.isArray(done.body.results) ? (done.body.results as { artifactId?: unknown; ok?: unknown; code?: unknown }[]) : [];
  for (const r of results) if (r.ok !== true && typeof r.artifactId === "string") failed.set(r.artifactId, typeof r.code === "string" ? r.code : "failed");
  return { ok: true, failed };
}

export const makeFolder = (csrf: string, name: string, parentId: string | null, space: string | null = null) => post("/_api/folders/make", { csrf, name, parentId, ...inSpace(space) });
export const renameFolder = (csrf: string, folderId: string, name: string, space: string | null = null) => post("/_api/folders/rename", { csrf, folderId, name, ...inSpace(space) });
export const deleteFolder = (csrf: string, folderId: string, space: string | null = null) => post("/_api/folders/delete", { csrf, folderId, ...inSpace(space) });
/** Pages and folders into a folder (`to` null: the top level), all or none. */
export const moveItems = (csrf: string, to: string | null, pageIds: string[], folderIds: string[], space: string | null = null) => post("/_api/folders/move", { csrf, to, pageIds, folderIds, ...inSpace(space) });

/**
 * Makes a publish key (T-0219, FDN-095). The answer's `key` is a bearer secret, shown once: the caller (the Make a key dialog) holds it in its own component
 * state only and drops it when the dialog closes. It is never put in router data, the address, history or any storage, and this module keeps no copy.
 */
export async function makeKey(csrf: string, name: string): Promise<{ ok: true; key: string } | { ok: false; code: string }> {
  const done = await post("/_api/keys/make", { csrf, name });
  if (!done.ok) return { ok: false, code: done.code };
  return typeof done.body.key === "string" ? { ok: true, key: done.body.key } : { ok: false, code: "failed" };
}
export const revokeKey = (csrf: string, keyId: string) => post("/_api/keys/revoke", { csrf, keyId });
/** Sets (or with `space` null clears) where a key's or an agent's pages go when a publish names no space. The server answers `held` for a held session. */
export const setDefaultSpace = (csrf: string, kind: "key" | "agent", id: string, space: string | null) => post("/_api/default-space", { csrf, kind, id, space });
export const revokeAgent = (csrf: string, agentId: string) => post("/_api/agents/revoke", { csrf, agentId });
export const saveName = (csrf: string, name: string) => post("/_api/account/name", { csrf, name });
export const pictureFrom = (csrf: string, provider: string) => post("/_api/account/picture", { csrf, provider });
export const removePicture = (csrf: string) => post("/_api/account/picture/remove", { csrf });
export const removeWay = (csrf: string, provider: string) => post("/_api/account/ways/remove", { csrf, provider });
export const setMatching = (csrf: string, on: boolean) => post("/_api/account/matching", { csrf, on: on ? "1" : "0" });
export const dismissNotice = (csrf: string, provider: string) => post("/_api/account/notice/dismiss", { csrf, provider });

/** The session ended (the way it came in by was removed): the home page says so, as the server-rendered one does. */
export const leave = (): Promise<never> => {
  window.location.assign("/?signin=way-removed");
  return new Promise<never>(() => {});
};

/**
 * One request of the page's saved data (T-0157): a GET, or a POST of `body`. The answer is the status /s/ would give and the JSON it would carry; a refusal is
 * only its code and the core's words. A signed-out person goes home, as on every other call.
 */
export async function stateAnswer(path: string, body: Record<string, unknown> | null): Promise<{ status: number; body: string }> {
  const response = await fetch(path, {
    method: body === null ? "GET" : "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: body === null ? { Accept: "application/json" } : { "Content-Type": "application/json", Accept: "application/json" },
    ...(body === null ? {} : { body: JSON.stringify(body) }),
  });
  if (response.status === 401) return await signedOut();
  const text = await response.text();
  if (response.ok) return { status: 200, body: text };
  let code = "refused";
  let message: string | undefined;
  try {
    const error = (JSON.parse(text) as { error?: { code?: unknown; message?: unknown } }).error;
    if (typeof error?.code === "string") code = error.code;
    if (typeof error?.message === "string") message = error.message;
  } catch {
    // Not ours to read: the fixed words below.
  }
  const status = [400, 403, 404, 409, 413, 429].includes(response.status) ? response.status : 500;
  return { status, body: JSON.stringify({ error: { code, ...(message === undefined ? {} : { message }) } }) };
}

/** One chat with the assistant. The title is the person's own first words: draw it as text. */
export interface ChatData {
  id: string;
  title: string;
  status: "new" | "made" | "refused";
  artifactId: string | null;
  createdAt: string;
  updatedAt: string;
}
/** The person's messages are their words, the assistant's are words the service wrote; either way, text. */
export interface MessageData {
  id: string;
  role: "user" | "assistant";
  text: string;
  at: string;
  /** The page a reply is about, and its address in the app. */
  artifactId?: string;
  url?: string;
}
export const getChats = async () => (await get<{ chats: ChatData[] }>("/_api/agent/chats")).chats;
/** One chat with its messages, or null: there is none of the person's at this id. */
export async function getChat(chatId: string): Promise<{ chat: ChatData; messages: MessageData[] } | null> {
  const response = await fetch(`/_api/agent/chats/${encodeURIComponent(chatId)}`, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
  if (response.status === 404) return null;
  return await answerOf<{ chat: ChatData; messages: MessageData[] }>(response);
}
export const startChat = (csrf: string) => post("/_api/agent/chats", { csrf });
/** Answered when the assistant's turn is over, with the messages it added. `localDate` is the person's own date (YYYY-MM-DD). */
export const sendChatMessage = (csrf: string, chatId: string, words: string, localDate: string) => post(`/_api/agent/chats/${chatId}/messages`, { csrf, words, localDate });
export const deleteChat = (csrf: string, chatId: string) => post(`/_api/agent/chats/${chatId}/delete`, { csrf });
/** The chat's socket, on this origin: it only sends to us (the messages so far, then each new one). */
export const openChatSocket = (chatId: string) => new WebSocket(`${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/_api/agent/chats/${chatId}/socket`);
