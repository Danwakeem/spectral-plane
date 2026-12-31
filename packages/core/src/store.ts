import type { AbuseKind, NoticeKind } from "./abuse";
export interface NewArtifact {
  artifactId: string;
  title: string;
  version: number;
  createdAt: string;
  createdBy: string;
  /** The account that owns the page; null for a house page (and for `e2e`'s). */
  owner: string | null;
  html: Uint8Array;
  sha256: string;
  linkHash: string;
  /** The link's id itself, kept so that the owner's own list can offer Open (R-0010 S9: A). Never returned by an API. */
  linkId: string;
  /** What the viewer adds to this version (T-0112): 0 nothing, 1 `og:image`, 2 `og:image` and `twitter:card`. */
  previewSlot: 0 | 1 | 2;
  /** "restricted": served only in the app and the chat view, never by the viewer. null: public (R-0020 §5.1). */
  visibility: "restricted" | null;
  /**
   * Set when `owner` is a shared space (T-0213): the account that publishes into it. The write then happens only if that account is, in the same statement, a Contributor or an Admin of the
   * space by the rule (a Contributor only while the space's creator is not suspended; a `spaces` row with an account's id is no space), else nothing is written and `create` answers "no_space".
   */
  intoSpaceBy?: string;
}

/** The three limits one account's writes are counted against (R-0010 S2). */
export type LimitName = "storage" | "pages" | "writes" | "pagePictures" | "dayPictures";

/**
 * What one write of a person's account would add, and the limits it must stay within. The store counts
 * what the account holds inside the very statement that writes, so two requests at once cannot both pass.
 */
export interface WriteGuard {
  owner: string;
  /** Bytes the write adds to the account's stored versions and images. */
  addBytes: number;
  /** The write makes a new page. */
  newPage: boolean;
  /** The write makes a new version (a publish or an update), which counts against the day. */
  newVersion: boolean;
  /** The start of the UTC day: versions made at or after it count against the day. */
  since: string;
  /** The account's own limits, or the defaults when the account has none of its own. */
  maxBytes: number;
  maxPages: number;
  maxWrites: number;
  /** Set for a picture: the page it is added to, and the two counts of pictures it must stay within (R-0014 §4). */
  picture?: { artifactId: string; maxPerPage: number; maxPerDay: number };
}

export interface NewVersion {
  /**
   * Written only while the page is a private one of a person: restricted, owned by an account, shared with nobody and with no live invite
   * (T-0263, the in-app assistant). Judged in the statement that writes; a page that is not answers as a moved-on version (false).
   */
  onlyPrivate?: boolean;
  artifactId: string;
  /** The version this one follows; it becomes baseVersion + 1. */
  baseVersion: number;
  /** The file that holds its bytes. */
  key: string;
  sha256: string;
  bytes: number;
  /** null keeps the artifact's title. */
  title: string | null;
  createdAt: string;
  createdBy: string;
  /** What the viewer adds to this version (T-0112), as for a new artifact. */
  previewSlot: 0 | 1 | 2;
}

export interface StoredVersion {
  key: string;
  sha256: string;
  bytes: number;
  /** Its own, or the artifact's for a version without one. */
  title: string;
  createdBy: string;
}

/** What a preview needs of a page, read at once: who may reach it and what the viewer would show now. */
export interface PreviewState {
  createdBy: string;
  owner: string | null;
  /** The version the viewer shows: its pinned one, else the current one. */
  version: number;
  title: string;
  /** Whether the viewer would show it now: a link that is not revoked, and an account that is not suspended. */
  shown: boolean;
  /** Whether the page is restricted (not public): its pictures are put into the html a preview sends (R-0020 §9, T-0208). */
  restricted: boolean;
  /** Where the version's bytes are: for `readFile`. */
  fileKey: string;
  /** The caller's own grant on the page (R-0024 I1): "view" or "edit", or null (none, or no account was asked for). */
  grant: PageGrantRole | null;
  /** The shared space that owns the page and the caller's role in it (T-0209), or null. */
  space: PageSpace | null;
}

/** What a row of `page_grants` gives its grantee (R-0020 §5.1). */
export type PageGrantRole = "view" | "edit";

/** What a row of `space_members` gives a member of a shared space (R-0026 §2). */
export type SpaceRole = "viewer" | "contributor" | "admin";
/** What a stored default space belongs to (T-0229): a person's publish key, or an agent they allowed (an OAuth grant). */
export type DefaultKind = "key" | "agent";

/**
 * The shared space that owns a page, as the rule reads it (R-0026 §3, T-0209): `role` is the caller's own role in that space (null: not a member, or no account was asked for),
 * `publicPages` whether the space allows public pages. null for a page that is not in a shared space (a personal page, a house page).
 */
export interface PageSpace {
  role: SpaceRole | null;
  publicPages: boolean;
}

/** What the store knows about an invite and its page, read in one statement (T-0168). */
export interface InviteFacts {
  artifactId: string;
  role: PageGrantRole;
  /** The inviter's account id. */
  createdBy: string;
  /** Neither used, revoked nor expired at the time asked. */
  live: boolean;
  /** The maker still owns the page, the page is shown (live link, owner not suspended) and `e2e` did not make it: the invite may be used. */
  pageUsable: boolean;
  /** The page is public (T-0175): an invite to it cannot be accepted until it is private again. */
  pagePublic: boolean;
  /** The asking account already holds a grant on the page. */
  hasGrant: boolean;
  /** The page's title (untrusted text). */
  title: string;
  /** The maker's display name, or null. */
  makerName: string | null;
}

/** What the store knows about a space invite, the asking account and the space, read in one statement (T-0217). */
export interface SpaceInviteFacts {
  spaceId: string;
  /** The space's name (untrusted text). */
  name: string;
  role: SpaceRole;
  /** The inviter's account id. */
  createdBy: string;
  /** Neither used, revoked nor expired at the time asked. */
  live: boolean;
  /** The maker is still a live admin of the space and its creator is not suspended: the invite may be used. */
  usable: boolean;
  /** The asking account's role in the space now, or null. */
  memberRole: SpaceRole | null;
  /** How many members the space has, and how many spaces the asking account belongs to. */
  members: number;
  memberships: number;
  /** The maker's display name, or null. */
  makerName: string | null;
}

export interface ArtifactState {
  createdBy: string;
  /** The account that owns the page; null for a house page. */
  owner: string | null;
  currentVersion: number;
  /** Whether a link that is not revoked shows it. */
  live: boolean;
  /** Whether a take-down by the `founder` key is still in force on the page. */
  takenDownByFounder: boolean;
  /** Whether the page's owner is a suspended account. A page with no owner is never suspended. */
  ownerSuspended: boolean;
  /** "restricted": a private page. null: public (R-0020 §5.1). */
  visibility: "restricted" | null;
  /** The caller's own grant on the page (R-0024 I1), or null (none, or no account was asked for). */
  grant: PageGrantRole | null;
  /** The shared space that owns the page and the caller's role in it (T-0209), or null. */
  space: PageSpace | null;
}

/** One take-down of a page (R-0005 §6.2). Its id is the receipt for putting the page back. */
export interface Takedown {
  id: number;
  createdAt: string;
  createdBy: string;
}

export interface ArtifactRecord {
  artifactId: string;
  title: string;
  version: number;
  createdAt: string;
  createdBy: string;
  link: { createdAt: string; revokedAt: string | null } | null;
  /** The latest take-down ever made, undone or not (`link.revokedAt` says whether the page is down now). */
  takedown: Takedown | null;
  /** Newest first. A version without a title of its own shows the artifact's. */
  versions: VersionSummary[];
  /** Whether the viewer may serve the page at its link: "public", or "restricted" (R-0020 §5.1). */
  visibility: "public" | "restricted";
}

export interface VersionSummary {
  version: number;
  title: string;
  createdAt: string;
  createdBy: string;
  bytes: number;
  sha256: string;
}

/** One row of a list of pages. Nothing here opens a page: no link, no link hash. */
export interface ListedArtifact {
  artifactId: string;
  title: string;
  createdAt: string;
  /** When the current version was made. */
  updatedAt: string;
  currentVersion: number;
  live: boolean;
  createdBy: string;
  /** The owning account (null for a house page). Only a list of all pages asks for it. */
  account?: string | null;
}

/** One row of a signed-in person's list of pages shared with them (T-0169). Nothing of the owner but a name; no link, no key, no account id. */
export interface SharedListedPage {
  artifactId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  versions: number;
  /** The caller's own grant on it. */
  role: PageGrantRole;
  /** The owner's display name, or null (none chosen). */
  ownerName: string | null;
}

/** One row of the signed-in owner's list of pages (T-0064). `linkId` is for that list alone. */
export interface MyListedPage {
  artifactId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  /** How many versions the page has. */
  versions: number;
  live: boolean;
  /** The link's id, if one was kept (pages published since T-0064), whether or not the page is shown. */
  linkId: string | null;
  /** The take-down in force, if any: its number, and whether the founder made it. */
  takedown: { id: number; byFounder: boolean } | null;
  /** Comment threads nobody has resolved. */
  openComments: number;
  /** The folder the page sits in (T-0118), or null at the top level. */
  folderId: string | null;
  /** When the person pinned it (T-0130), or null. */
  pinnedAt: string | null;
  /** "restricted", or null for public. */
  visibility: "restricted" | null;
  /** Whether the owner let visitors with the link change the page's data (T-0148). Never true for a restricted page. */
  visitorsCanChange: boolean;
  /** The page's short name, if it was named under the owner it still has (T-0246). */
  shortName: string | null;
  /** The host name of the owner's live domain, or null (no live domain, or no owner). */
  domain: string | null;
}

/** One folder of an account (T-0118): where pages are kept on the app's Pages screen, and nowhere else. */
export interface FolderRow {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: string;
  /** How many pages sit directly in it. */
  pages: number;
}

/** Where a list continues: after the page with this `createdAt` and `artifactId`, newest first. */
export interface ListCursor {
  createdAt: string;
  artifactId: string;
}

export type ImageType = "image/png" | "image/jpeg";

/**
 * What makes a picture small (R-0014 §3), behind a port as the store is, so that the capability holds the rule and
 * no platform type. One call is one transformation, which may be billed or refused: it rejects whenever the picture
 * could not be made, whatever the reason, and the caller then applies the rule without it.
 */
export interface ImageShrinker {
  /**
   * The picture inside `maxSide` x `maxSide` pixels (never enlarged), as `format`. JPEG at `quality`; a picture with
   * transparency is flattened onto white. The core strips the metadata of a JPEG or PNG it gets back (T-0136, T-0137), whatever this did.
   */
  shrink(bytes: Uint8Array, to: { format: ImageType; maxSide: number; quality: number }): Promise<Uint8Array>;
}

/** Why a picture could not be fetched by its address. Nothing of the far server's answer comes with it. */
export type ImageFetchFailure = "refused" | "unreachable" | "too_large" | "too_slow";

/**
 * Fetches the bytes at an address, behind a port as the shrinker is (T-0088). The adapter holds no rule about which
 * addresses are allowed: it asks `allowed` about the first address and about every redirect's target, resolved,
 * before it follows it, and stops at the first refusal (`refused`). It sends a GET with nothing of the caller,
 * reads at most `maxBytes` and follows at most `maxRedirects`, within `timeoutMs` for the whole fetch. It never
 * rejects: every failure is one of the reasons. The bytes are not checked: they may be anything.
 */
export interface ImageFetcher {
  fetch(
    address: URL,
    to: { maxBytes: number; maxRedirects: number; timeoutMs: number; allowed: (address: string) => URL | null },
  ): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; reason: ImageFetchFailure }>;
}

export interface NewImage {
  /** Only the hash of the image id is stored: the id is what lets anyone read it. */
  idHash: string;
  artifactId: string;
  contentType: ImageType;
  bytes: Uint8Array;
  sha256: string;
  createdAt: string;
  createdBy: string;
}

/** One change to one slot of a page's state (R-0007 §4.1). */
export interface SlotChange {
  artifactId: string;
  key: string;
  /** The value as JSON text; null removes the slot. */
  value: string | null;
  /** The change number the writer last saw for this slot; 0 for a slot that does not exist. */
  baseSeq: number;
  at: string;
  by: string;
  /** A new slot is refused once the page holds this many. */
  maxSlots: number;
  /** Changes more than this many behind the newest are deleted. */
  keepChanges: number;
}

/**
 * What a change did. `done` recorded it; `unchanged` found the slot already as asked (a repeat, or a
 * removal of a slot that is gone) and recorded nothing; `conflict` found the slot at another number
 * (`seq`, 0 if it does not exist); `full` refused a new slot; `gone` found no such page.
 */
export type SlotChangeOutcome =
  | { kind: "done" | "unchanged"; seq: number }
  | { kind: "conflict"; seq: number }
  | { kind: "full" | "gone" };

/**
 * One change to an existing slot by a guest of a page, found through its link (R-0007 §4.2). The
 * page is named by the link hash alone, and the link must not be revoked: the check is part of the
 * write. A guest never creates or removes a slot.
 */
export interface GuestSlotChange {
  /** As the `onSite` of the reads: the change is made only if the page is a public page of this owner. */
  onSite?: string;
  linkHash: string;
  key: string;
  /** The value as JSON text. Never null: a guest's `null` is the value `null`, and the slot stays. */
  value: string;
  baseSeq: number;
  at: string;
  /** Guest changes recorded at or after this time count toward `maxSince`. */
  since: string;
  maxSince: number;
  keepChanges: number;
}

/**
 * What a guest's change did: as for SlotChangeOutcome, and `missing` found no such slot, `limit`
 * found the page at its guest limit, `gone` found no live link, and `refused` found a live page whose owner has not let visitors change its data (T-0148).
 */
export type GuestSlotOutcome =
  | { kind: "done" | "unchanged"; seq: number }
  | { kind: "conflict"; seq: number }
  | { kind: "gone" | "missing" | "limit" | "refused" };

export interface StoredSlot {
  key: string;
  /** JSON text, as stored. */
  value: string;
  seq: number;
  at: string;
  by: string;
}

export interface StoredChange {
  seq: number;
  key: string;
  /** JSON text; null for a removal. */
  value: string | null;
  at: string;
  by: string;
}

/** Persistence the core needs (AP-014). Implemented by the Worker over D1 and R2. */
export interface StoredAccountKey {
  keyId: string;
  name: string;
  createdAt: string;
  /** When it was revoked, or null while in use. */
  revokedAt: string | null;
}

/** What the screenshot of a page needs to know of its current version (T-0110). */
export interface ScreenshotTarget {
  createdBy: string;
  /** The owning account; null for a house page. */
  owner: string | null;
  /** The current version: the only one that gets a screenshot. */
  version: number;
  /** The id of its link, if one was kept (pages published since T-0064); the public address is built on it. */
  linkId: string | null;
  /** A link that is not revoked, an owner who is not suspended and a public page: the page is shown at its public address. */
  live: boolean;
  /** A link that is not revoked and an owner who is not suspended, whatever the page's visibility (R-0020 §5.3 rule 5). */
  shown: boolean;
  /** The caller's own grant on the page (R-0024 I1), or null (none, or no account was asked for). */
  grant: PageGrantRole | null;
  /** The shared space that owns the page and the caller's role in it (T-0209), or null. */
  space: PageSpace | null;
  /** Where the current version's html is. */
  fileKey: string;
  /** Where its screenshot is, if it has one. */
  screenshotKey: string | null;
  /** The id hash of the page's own preview picture: null not looked at yet, '' there is none. */
  ownImage: string | null;
}

/** One call to a model we ask to make (T-0257), checked against the day's caps in the statement that writes it. */
export interface ModelReservation {
  /** The UTC date, `YYYY-MM-DD`. */
  day: string;
  account: string;
  /** The first call of one request for a page's data: it counts as one of the account's pages, and the page cap applies to it. */
  newPage: boolean;
  at: string;
  /** The call's worst case, counted until the answer reports a figure. */
  neurons: number;
  maxPages: number;
  maxAccountNeurons: number;
  maxDayNeurons: number;
}
/** Why no row was written: the account is not one that may call, or the cap that would be passed, the account's own first. */
export type ModelRefusal = "no_account" | "pages" | "account_neurons" | "day_neurons";

/** One call to Browser Run we ask to make, checked against the day's cap in the statement that writes it. */
export interface ScreenshotReservation {
  /** The UTC date, `YYYY-MM-DD`. */
  day: string;
  owner: string;
  artifactId: string;
  version: number;
  at: string;
  /** Counted for the call until Cloudflare reports the real time. */
  assumedMs: number;
  maxCalls: number;
  maxCallsPerOwner: number;
  maxMs: number;
  /** A call made after this time (an ISO string) means this one is too soon: Workers Free allows one Quick Action every 10 seconds. */
  notAfter: string;
  /**
   * T-0126: a call for THIS page made after this time (an ISO string) means this one is not made (a page is photographed at
   * most once in a window); decided in the same statement. Absent: no such rule (the jobs).
   */
  pageNotAfter?: string;
}

/** One day's count of one sign of abuse (T-0239). `account` is the owner of the credential, or "" where nobody's. */
export interface StoredAbuseCount {
  kind: AbuseKind;
  subject: string;
  account: string;
  count: number;
}

export interface StoredAbuseNotice {
  day: string;
  kind: NoticeKind;
  subject: string;
  account: string;
  count: number;
  /** The requests of a usual day, for `unusual` only. */
  usual: number | null;
}

export interface AbuseStore {
  /** Adds to the day's count and returns what it is now: one row written. */
  addAbuseCount(add: { day: string; kind: AbuseKind; subject: string; account: string; units: number }): Promise<number>;
  listAbuseCounts(day: string): Promise<StoredAbuseCount[]>;
  /** The requests of each subject over the days `from` <= day < `before`. */
  sumAbuseRequests(from: string, before: string): Promise<Map<string, number>>;
  /** Records notices; one of the same day, kind and subject is replaced. */
  recordAbuseNotices(notices: StoredAbuseNotice[]): Promise<void>;
  /** The notices of one account ("" for those of nobody) from `since` on, newest day first. */
  listAbuseNotices(account: string, since: string): Promise<StoredAbuseNotice[]>;
  /** Removes counts and notices of days before this one. */
  removeAbuseBefore(day: string): Promise<void>;
}

/** A row of `agent_chats` (T-0263): one chat of a person with the in-app assistant. Its messages are in its Durable Object. */
export interface ChatRow {
  id: string;
  /** The person's own first words, cut. Text, never instructions. */
  title: string;
  /** How the last turn ended. */
  status: "new" | "made" | "refused";
  /** The page this chat made, or null. */
  artifactId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ArtifactStore extends AbuseStore {
  /** The account's chats, the last used first. */
  listChats(account: string): Promise<ChatRow[]>;
  /** The chat, if it is this account's; else null. */
  chatOf(account: string, id: string): Promise<ChatRow | null>;
  /** Makes a chat, unless the account has `max` already or is not live: judged in the statement that writes. */
  createChat(chat: { id: string; account: string; title: string; at: string; max: number }): Promise<boolean>;
  /** Records a turn's end. A title or a page left out stays. Nothing is written for a chat that is not this account's. */
  updateChat(chat: { id: string; account: string; status: ChatRow["status"]; title?: string; artifactId?: string; at: string }): Promise<void>;
  deleteChat(account: string, id: string): Promise<boolean>;
  /**
   * Stores the version bytes and all rows, all rows or none. With a guard, only if the account stays within
   * its limits: it then names the limit reached, and nothing is stored.
   */
  create(artifact: NewArtifact, guard?: WriteGuard): Promise<LimitName | "no_space" | null>;
  /** The first limit the write would pass, or null. Read only: it spares a file that would be refused. */
  breach(guard: WriteGuard): Promise<LimitName | null>;
  /**
   * The artifact with at most `versionLimit` versions. With `account`, also the caller's own grant on it, read in the same
   * statements, and whether its link is live and its owner is not suspended (`shown`).
   */
  find(
    artifactId: string,
    versionLimit: number,
    account?: string | null,
  ): Promise<(ArtifactRecord & { owner: string | null; ownerSuspended: boolean; grant: PageGrantRole | null; space: PageSpace | null }) | null>;
  /** The id of the artifact a link was made for, revoked links included. */
  findByLink(linkHash: string): Promise<string | null>;
  /**
   * Pages newest first by `createdAt`, then `artifactId`: only those owned by account `owner` if it is
   * set; else, if `all`, every page not made by `e2e` whoever owns it, with `account` set; else only those
   * with no owner, made by `e2e` if `onlyE2e`, not made by `e2e` otherwise; always after `before`, at most `limit`.
   * Only those whose title contains every one of `words`, ignoring letter case, when `words` is not empty. The words are
   * plain text, not patterns: the store matches them literally and only narrows the rows the rest of the query picks.
   */
  list(query: {
    onlyE2e: boolean;
    owner: string | null;
    all: boolean;
    words: string[];
    before: ListCursor | null;
    limit: number;
    /** Only pages that are shown (a live link, an owner or space creator who is not suspended): a shared space's list for a Viewer or a Contributor (T-0213). */
    shownOnly?: boolean;
  }): Promise<ListedArtifact[]>;
  /**
   * The pages of one signed-in person, newest first: those owned by account `owner` and, if `house`, also those with no
   * owner that `e2e` did not make; after `before`, at most `limit`. Only those whose title holds every one of `words`, as in `list`.
   * `granted` (only with `only`): the page named by `only` is also read when `owner` holds a grant on it. The caller has decided the role.
   */
  listMine(query: {
    owner: string;
    house: boolean;
    words: string[];
    before: ListCursor | null;
    limit: number;
    only?: string;
    granted?: boolean;
    /** The person whose pins show (T-0210): `owner` unless the list is a shared space's, whose pages are the space's and whose pins are the person's own. */
    viewer?: string;
    /** Only the pages that are shown (a live link and an owner, or space creator, who is not suspended): what a space's Viewer or Contributor may see. An Admin sees all. */
    shownOnly?: boolean;
  }): Promise<MyListedPage[]>;
  /**
   * The pages `account` holds a grant on, newest first, after `before`, at most `limit`, whose title holds every one of `words` (as in `list`). Only the pages
   * a grantee is shown (R-0024 I1, rule `roleOf`): not the account's own, not a house page or one `e2e` made, a live link, an owner who is not suspended.
   * Read from the account's own grants alone, so a removed grant is gone on the next call.
   */
  listShared(query: { account: string; words: string[]; before: ListCursor | null; limit: number }): Promise<SharedListedPage[]>;
  /** Every folder of the account, with how many pages sit directly in each. */
  listFolders(owner: string, shownOnly?: boolean): Promise<FolderRow[]>;
  /**
   * Makes a folder, in one statement that also checks that the account has fewer than `max` folders and that `parentId`, if given, is its own.
   * False: it was not made (the checks failed, or a folder of that name is in that place already).
   */
  createFolder(folder: { id: string; owner: string; name: string; parentId: string | null; createdAt: string; max: number }): Promise<boolean>;
  /** Renames the account's folder. "missing": none of that id is the account's. "exists": a folder in the same place has that name. */
  renameFolder(owner: string, id: string, name: string): Promise<"renamed" | "missing" | "exists">;
  /**
   * Moves folders and pages into folder `to` (null: the top level), all or none, in one transaction. Only folders of `owner` and pages
   * `owner` may list (`house`: also the pages of no owner that `e2e` did not make) move; `to` must be the owner's. "exists": two folders would share a name.
   */
  moveItems(move: { owner: string; house: boolean; folderIds: string[]; pageIds: string[]; to: string | null }): Promise<"moved" | "exists" | "cycle">;
  /** Pins the page for `owner` at `at` (a page already pinned keeps its time), or unpins it (`at` null). The caller has checked the page is the owner's. */
  setPin(owner: string, artifactId: string, at: string | null): Promise<void>;
  /**
   * Sets (or, `name` null, removes) the short name of the page `owner` owns, only while `owner` has a domain that is not being removed, all in the statement that writes.
   * "none": the page is not `owner`'s. "taken": another page of the owner has the name. The caller has checked who may, and the name's shape.
   */
  setPageName(input: { artifactId: string; owner: string; name: string | null; at: string }): Promise<"set" | "none" | "no_domain" | "taken">;

  // ---- A space's own domain (T-0260). Every write is one statement or one batch with its conditions inside it.
  /** The owner's domain that is not being removed, or null. */
  domainOf(owner: string): Promise<StoredDomain | null>;
  /**
   * Writes a claim: state 'waiting', holding no place. Only while the owner has no domain, `by` is the owner or a live Admin of the owning
   * space, and `by` has fewer than `maxPerAccount` claims.
   */
  claimDomain(input: { id: string; owner: string; hostname: string; token: string; by: string; at: string; maxPerAccount: number }): Promise<"claimed" | "exists" | "too_many" | "refused">;
  /** How many rows hold a place (Cloudflare may have them), and whether one of them is for `hostname`. */
  domainPlaces(hostname: string): Promise<{ held: number; hostnameHeld: boolean }>;
  /** Keeps Cloudflare's own count of custom hostnames, as last read. */
  setDomainQuota(used: number, at: string): Promise<void>;
  /**
   * Gives the claim `id` (which holds no place, and has passed the DNS check) a place, in one batch. If another row holds its hostname, the
   * place and Cloudflare's id move to this one ('taken_over'): the other stops being served, with `replaced` as its reason, or, if it was being removed, is gone. Else a new
   * place is taken only while fewer than `max` rows hold one and Cloudflare's stored count is below `max` ('reserved'). Else 'refused'.
   */
  reserveDomain(input: { id: string; max: number; at: string; replaced: string }): Promise<"reserved" | "taken_over" | "refused">;
  /** Records Cloudflare's id on the row, whatever its state: a row removed meanwhile needs it to delete. */
  setDomainHostnameId(id: string, cfId: string): Promise<void>;
  /** Forgets an id Cloudflare says it does not have. The place stays held. */
  clearDomainHostnameId(id: string, cfId: string): Promise<void>;
  /** Moves a row that is not being removed. 'live' and 'issuing' only for a row that holds a place. */
  setDomainState(input: { id: string; state: "issuing" | "live" | "failed"; reason: string | null; at: string }): Promise<void>;
  /** Claims the right to create again for a held row with no id whose last create is older than `before`: one caller gets true. */
  retryDomainCreate(input: { id: string; before: string; at: string }): Promise<boolean>;
  /** Frees the place of a row that is not being removed, has no id and whose last create is older than `before`. The row is left 'failed'. */
  freeDomainPlace(input: { id: string; before: string; reason: string; at: string }): Promise<void>;
  /** Removes: a row with no place is deleted; a row with one is marked 'removing', which in the same statement stops it being served. */
  removeDomain(id: string): Promise<void>;
  /**
   * Deletes a 'removing' row once Cloudflare no longer has its hostname: this frees the place. With `unsentSince`, for a row that was not
   * found by name: only while it has no id and no create has been sent for it since then, in the statement that deletes. With `cfId`, for a row
   * whose id was known: only while it still has that id.
   */
  deleteRemovedDomain(id: string, unsentSince?: string, cfId?: string): Promise<void>;
  /**
   * Held rows for the cron, least lately looked at first: 'pending' (being removed, being issued, or with no id) or 'settled' (live or failed,
   * with an id, last looked at before `before`).
   */
  domainsDue(input: { kind: "pending" | "settled"; before: string; limit: number }): Promise<StoredDomain[]>;
  /** Puts the row at the back of the cron's queue. */
  touchDomain(id: string, at: string): Promise<void>;
  /**
   * Sets the home list setting (T-0289) of the owner's domain that is not being removed, only while `by` is the owner or a live Admin of the owning space, all
   * in the statement that writes. False: nothing was written.
   */
  setDomainListAll(input: { owner: string; by: string; listAll: boolean }): Promise<boolean>;
  /**
   * Which page of `owner` a short name means, whoever may see it, or null. For a link an agent gives (`getArtifact`), which then judges the caller's right: never
   * for serving anything, which is `readNamedLink`.
   */
  findByName(owner: string, name: string): Promise<string | null>;
  /** The ids among `ids` that are pages `owner` may list (`house` as in `listMine`), taken down or not. */
  ownedPages(owner: string, house: boolean, ids: string[]): Promise<string[]>;
  /**
   * The shared spaces `account` belongs to, by name (T-0210), with the account's role in each. A space whose creator is suspended is left out unless the role is admin.
   * A `spaces` row whose id is also an account's is ignored (the same rule as everywhere).
   */
  listSpaces(account: string): Promise<{ id: string; name: string; role: SpaceRole; publicPages: boolean }[]>;
  /** What the caller's own row says about shared space `id`: their role (null: not a member) and the facts the rule needs. Null: no such shared space. */
  memberSpace(id: string, account: string): Promise<{ name: string; role: SpaceRole | null; publicPages: boolean; creatorSuspended: boolean } | null>;
  /** The stored default space of one credential of `account` (T-0229): the space's id, or null when none is stored. Not checked for use: the caller reads the role. */
  getDefaultSpace(account: string, kind: DefaultKind, credentialId: string): Promise<string | null>;
  /**
   * Sets the credential's default to `space`, in one statement that checks, as it writes, that `account` may publish in the space now (a live Contributor or Admin, as a publish into it checks). False: it did not.
   * `space` null clears it (always true).
   */
  setDefaultSpace(d: { account: string; kind: DefaultKind; credentialId: string; space: string | null; at: string }): Promise<boolean>;
  /** Every stored default of the account, one per credential (at most a few: keys and agents are capped). */
  listDefaultSpaces(account: string): Promise<{ kind: DefaultKind; credentialId: string; space: string }[]>;
  /** Forgets the credential's default (it was revoked). */
  clearDefaultSpace(account: string, kind: DefaultKind, credentialId: string): Promise<void>;
  /** The space `carryAgentDefaultSpace` would give a new grant from the grants `from` (T-0232): the default of the one set last, or null. */
  agentDefaultSpaceOf(account: string, from: string[]): Promise<string | null>;
  /**
   * For agents of `account` only (T-0231): gives grant `to` the default of the grants `from` (the one set last, with its `set_at`, if several have one; none: nothing). The rows of
   * `from` are left as they are. One statement. Membership and role are not read or changed.
   */
  carryAgentDefaultSpace(account: string, from: string[], to: string): Promise<void>;
  /**
   * Makes a shared space and its creator its admin, in one batch whose first statement checks, as it writes, that the creator made fewer than `max.created` spaces
   * (`accounts.limit_spaces` of the creator, else `max.created`) and belongs to fewer than `max.member`, and that `id` is not an account's. Two requests at once cannot both pass.
   * "created_limit" carries the number the person may make.
   */
  createSpace(space: { id: string; name: string; createdBy: string; at: string; max: { created: number; member: number } }): Promise<{ kind: "created" } | { kind: "created_limit"; max: number } | { kind: "member_limit" } | { kind: "refused" }>;
  /**
   * Moves one page to another owner (T-0211): a shared space, or the caller's own personal space (`to` is then `caller`). One batch whose first statement re-checks, as it writes, that
   * the page is still `from`'s, shown (a live link, an owner who is not suspended), that `caller` is a live account who owns it or is an admin of the space that does, that `caller` owns `to`
   * or is its contributor or admin (a space whose creator is suspended takes nothing), and that the page and its bytes fit `to`'s limits (the account's or the space's row, else `defaults`).
   * In the same statement the page becomes private if `to` forbids public pages. The batch's other statements drop the page's filing in any other owner's folders and end its invite links
   * that are not yet accepted. "limit_pages" / "limit_bytes": the target was full, nothing changed. "refused": the page or a role was not as read, nothing changed.
   */
  movePage(move: { artifactId: string; from: string; to: string; caller: string; at: string; defaults: { bytes: number; pages: number } }): Promise<"moved" | "limit_pages" | "limit_bytes" | "refused">;
  /**
   * Deletes the folder and, in the same transaction, moves the pages and folders in it up to its parent (the top level if none).
   * "exists": a folder in it has the name of one in the parent, nothing was changed. "missing": none of that id is the account's.
   */
  deleteFolder(owner: string, id: string): Promise<"deleted" | "missing" | "exists">;
  /** The facts the rule needs about a page. With `account`, the caller's own grant on it, read in the same query. */
  stateOf(artifactId: string, account?: string | null): Promise<ArtifactState | null>;
  /**
   * Makes a page invite (T-0168, R-0020 §10), in one statement that counts what it limits, so that two requests at once cannot both pass:
   * only if `owner` owns the live page, the page has fewer than `maxLive` live invites and `maxGrants` grants, and `owner` made fewer than
   * `maxPerDay` since `dayStart`. `fingerprint` is the SHA-256 of the secret, which is never given here. "none": the page is not `owner`'s or not live.
   */
  makeInvite(invite: { id: string; fingerprint: string; artifactId: string; role: PageGrantRole; owner: string; at: string; expiresAt: string; dayStart: string; maxLive: number; maxGrants: number; maxPerDay: number }): Promise<"made" | "none" | "page_full" | "grants_full" | "day_full">;
  /** The invite behind a secret's fingerprint as the invite page needs it, or null if none. The facts, not the verdict: the core decides. */
  inviteOf(fingerprint: string, account: string, at: string): Promise<InviteFacts | null>;
  /**
   * Accepts the invite in one batch (R-0020 §10, review S9): its first statement spends the invite only if it is unused, not revoked, not expired, its
   * maker still owns the page, the page is shown, the person is not its maker, has no grant on it and the page has fewer than `maxGrants`; the second
   * writes the grant only if that statement spent it; an extra one, only with `takeName`, sets the account's display name if it still has none (never over one set meanwhile). Returns the page's id if this call spent it, else null (nothing was changed).
   */
  acceptInvite(accept: { fingerprint: string; account: string; at: string; maxGrants: number; takeName?: string | null }): Promise<string | null>;
  /**
   * Makes an invite to a shared space (T-0217, R-0026 §2), in one statement that counts what it limits: only if `by` is a live account and an admin of the space (a `spaces` row whose id is
   * no account's), the space's creator is not suspended, and the space has fewer than `maxLive` live invites. `fingerprint` is the SHA-256 of the secret, which is never given here.
   * "full": the bound stopped it. "none": the person is not an admin of the space (any more).
   */
  makeSpaceInvite(invite: { id: string; fingerprint: string; space: string; role: SpaceRole; by: string; at: string; expiresAt: string; maxLive: number }): Promise<"made" | "none" | "full">;
  /** The space invite behind a secret's fingerprint, as the invite page needs it, or null if none. The facts, not the verdict: the core decides. */
  spaceInviteOf(fingerprint: string, account: string, at: string): Promise<SpaceInviteFacts | null>;
  /**
   * Accepts a space invite in one batch (T-0217): its first statement spends the invite only if it is unused, not revoked, not expired, its maker is still a live admin of the space, the space's
   * creator is not suspended, the person is a live account and not the maker, and either the person is not yet a member and the space has fewer than `maxMembers` members and the person belongs to
   * fewer than `maxSpaces`, or is a member with a lower role than the invite gives; the second writes the membership (the higher of the two roles) only if the first spent it; an extra one, only with
   * `takeName`, sets the display name as `acceptInvite` does. Returns the space's id if this call spent the invite, else null (nothing was changed).
   */
  acceptSpaceInvite(accept: { fingerprint: string; account: string; at: string; maxMembers: number; maxSpaces: number; takeName?: string | null }): Promise<string | null>;
  /** Revokes one live invite of a space `by` is an admin of. False if there is no such live invite or `by` is no admin. */
  revokeSpaceInvite(revoke: { space: string; inviteId: string; by: string; at: string }): Promise<boolean>;
  /** The live invites of a space: id, role, when made and when they end. Never a secret or its fingerprint. */
  liveSpaceInvites(space: string, at: string): Promise<{ id: string; role: SpaceRole; createdAt: string; expiresAt: string }[]>;
  /** The members of a space, oldest first. A role this code does not know is left out. */
  spaceMembers(space: string): Promise<{ accountId: string; role: SpaceRole; addedAt: string }[]>;
  /**
   * Removes `account` from a space, or lets it leave (`by` = `account`), in one batch whose first statement re-checks, as it writes, that `by` is the person leaving or a live admin of the space, and
   * that the person is not the last live admin (one not suspended or absorbed). The same batch ends, only if the row was deleted, the person's live space invites and their page invites of the space's pages, deletes their pins of the
   * space's pages and their grants on them. "last_admin": nothing changed because the space would have no admin. "refused": nothing changed (not a member, or `by` may not).
   */
  removeSpaceMember(remove: { space: string; account: string; by: string; at: string }): Promise<"removed" | "last_admin" | "refused">;
  /**
   * Sets whether a space allows public pages, for `by` as a live admin of it, in one batch. Turning it off makes the space's public pages private and clears the visitor edits of all its pages
   * in the same batch, and answers how many pages were made private. Null: `by` is no admin of the space, nothing changed.
   */
  setSpacePublicPages(change: { space: string; by: string; publicPages: boolean }): Promise<{ madePrivate: number } | null>;
  /** Renames a shared space, for `by` as a live admin of it, checked in the writing statement. False: `by` is no admin of the space (or there is no such space), nothing changed. */
  renameSpace(rename: { space: string; by: string; name: string }): Promise<boolean>;
  /**
   * Sets `account`'s role in a space, for `by` as a live admin of it, in one statement that re-checks the admin and, when it would lower an admin, that another LIVE admin (not suspended, not
   * absorbed) remains. "last_admin": nothing changed because the space would have no live admin. "refused": nothing changed (not a member, or `by` is no admin).
   */
  setSpaceMemberRole(change: { space: string; account: string; role: SpaceRole; by: string }): Promise<"set" | "last_admin" | "refused">;
  /**
   * Deletes a shared space `by` is a live admin of, only if it owns no page in any state (hence no picture): one batch whose first statement checks both as it writes and removes the space; the
   * rest remove its memberships, invites, folders and pins only if the space row is gone. "has_pages": `by` is an admin and pages remain, nothing changed. "refused": nothing changed.
   */
  deleteSpace(remove: { space: string; by: string }): Promise<"deleted" | "has_pages" | "refused">;
  /** Revokes one live invite of a page `owner` owns. False if there is no such live invite. */
  revokeInvite(revoke: { artifactId: string; inviteId: string; owner: string; at: string }): Promise<boolean>;
  /** The live invites of a page: id, role, when made and when they end. Never a secret or its fingerprint. */
  liveInvites(artifactId: string, at: string): Promise<{ id: string; role: PageGrantRole; createdAt: string; expiresAt: string }[]>;
  /** The account grants of a page, oldest first. */
  pageGrants(artifactId: string): Promise<{ accountId: string; role: PageGrantRole; createdAt: string }[]>;
  /** Deletes one account's grant on a page `owner` owns. False if there was none. */
  removeGrant(remove: { artifactId: string; accountId: string; owner: string }): Promise<boolean>;
  /** One read of what a preview needs; null if there is no such page, or it has no link or version. */
  previewOf(artifactId: string, account?: string | null): Promise<PreviewState | null>;
  /** The bytes of a stored file by its key; null if it was erased. */
  readFile(key: string): Promise<Uint8Array | null>;
  versionOf(artifactId: string, version: number): Promise<StoredVersion | null>;
  /** Writes bytes under a name no other write ever uses, and returns it. */
  putFile(artifactId: string, version: number, html: Uint8Array): Promise<string>;
  hasFile(key: string): Promise<boolean>;
  /**
   * Removes a file this very request wrote, after the version that was to name it was definitely refused.
   * It removes nothing that a version or an image row names, and does not fail if the file is gone.
   */
  removeUnusedFile(key: string): Promise<void>;
  /** The limits an account has of its own: null for each one it has none (the defaults then apply). */
  limitsOf(accountId: string): Promise<{ bytes: number | null; pages: number | null; perDay: number | null }>;
  /**
   * Adds the version and makes it current, in one transaction, only if the
   * artifact is still at baseVersion and, with a guard, within the account's limits.
   * False if it is not at baseVersion, the limit's name if one is reached: nothing was written.
   */
  addVersion(version: NewVersion, guard?: WriteGuard): Promise<boolean | LimitName>;
  /** One version's title and bytes; null if there is no such version or its file was erased. */
  readVersion(artifactId: string, version: number): Promise<{ title: string; html: Uint8Array } | null>;
  /** The bytes an unrevoked link shows: its pinned version, else the current one. */
  readLinked(linkHash: string): Promise<Uint8Array | null>;
  // The reads below that take `onSite` serve a connected domain (T-0236) when it is given: the same rule, and only a
  // public page of that owner (an account id or a space id). Without it they are as they were.
  /**
   * What the viewer serves for a link that is live (the same rule as `readLinked`): the bytes, the version, what
   * is added to it and whether it has a screenshot (T-0112). Null for a link that is unknown, revoked or of a suspended account.
   */
  readLinkedPage(linkHash: string, onSite?: string): Promise<{
    html: Uint8Array;
    version: number;
    previewSlot: 0 | 1 | 2;
    hasScreenshot: boolean;
    /**
     * The version the picture was taken of: the served version, or, while it has none of its own, the newest earlier version of
     * the SAME page that has one, for 24 hours after the served version was saved (T-0126). Null with no picture.
     */
    pictureVersion: number | null;
  } | null>;
  /** The screenshot `readLinkedPage` counts (`pictureVersion`), under the same rule, or null. */
  readLinkedScreenshot(linkHash: string, onSite?: string): Promise<Uint8Array | null>;
  /**
   * Stores the file, then its row: never a row without a file. Images are never changed. With a guard, only
   * within the account's limits: it then names the limit reached and the file is removed again.
   */
  addImage(image: NewImage, guard?: WriteGuard): Promise<LimitName | null>;
  /**
   * Counts one fetch by address for account `owner`, if fewer than `max` were counted at or after `since`
   * (the day's start): in the statement that writes, so two requests at once cannot both pass. False: not counted.
   * A count is never taken back, whether or not the picture was stored. The address is not kept.
   */
  countImageFetch(count: { owner: string; at: string; since: string; max: number }): Promise<boolean>;
  /** The image's bytes and type, only while its artifact has a link that is not revoked. */
  readImage(idHash: string, onSite?: string): Promise<{ contentType: string; bytes: Uint8Array } | null>;
  /** The live domain of this normalised host name whose owner (or space creator) is not suspended, or null. */
  readLiveDomain(hostname: string): Promise<{ hostname: string; owner: string; listAll: boolean } | null>;
  /** The link hash of the page this owner gave this short name, if the viewer may show it and it is still this owner's, or null. */
  readNamedLink(owner: string, name: string): Promise<string | null>;
  /**
   * The owner's pages the viewer may show, newest first, at most `limit`: those with a short name, or with `all` (T-0289) every one, where `name` is null
   * for a page with none and `linkId` is then its link's id.
   */
  listSitePages(owner: string, limit: number, all: boolean): Promise<SiteListedRow[]>;
  /** The screenshot facts of a page's current version, or null for no such page. */
  screenshotTargetOf(artifactId: string, account?: string | null): Promise<ScreenshotTarget | null>;
  /**
   * Pages whose current version still lacks a screenshot or a look at its own picture, newest first, at most
   * `limit`: only pages with a link kept and not made by `e2e`, and none whose version was already tried
   * `maxTries` times without a stored result.
   */
  screenshotCandidates(query: {
    limit: number;
    maxTries: number;
    /** The frequent job: only versions with no screenshot, and none at all when `day` has a stop or its calls are used up. */
    onlyUnshot?: { day: string; maxCalls: number };
  }): Promise<string[]>;
  /**
   * Counts one call, in the statement that writes it, and returns its number; null (nothing written) when the day
   * has a stop, or has reached its calls, the owner's calls or its browser time; "too_soon" (nothing written) when the
   * last call was made at or after `notAfter`, whoever it was for. Never given back.
   */
  reserveScreenshot(reservation: ScreenshotReservation): Promise<number | "too_soon" | "page_recent" | null>;
  /**
   * Writes one model call's row and returns its id, only if in that one statement the account exists, is not suspended and was not
   * absorbed, and no cap would be passed; otherwise nothing is written and the reason is returned. Never given back.
   */
  reserveModelCall(reservation: ModelReservation): Promise<number | ModelRefusal>;
  /**
   * How a reserved call ended. `neurons` replaces the worst case; null keeps it. A figure above the worst case is not written: the
   * worst case stays and the outcome is 'over'. Only a call still 'started' changes.
   */
  settleModelCall(settlement: { id: number; neurons: number | null; outcome: "settled" | "unreported" | "failed" }): Promise<void>;
  /**
   * The current versions of live, public pages whose `preview_slot` was never decided (NULL), newest first, at most `limit`,
   * with where their bytes are (T-0126). No call to Browser Run is involved.
   */
  previewSlotCandidates(limit: number): Promise<{ artifactId: string; version: number; fileKey: string }[]>;
  /** Records a decided slot on a version whose slot is still NULL; never over one already decided. */
  setPreviewSlot(decided: { artifactId: string; version: number; slot: 0 | 1 | 2 }): Promise<void>;
  /** Replaces the assumed time of a reserved call with what was reported (when it is known), and records how it ended. */
  settleScreenshot(settle: { id: number; ms: number | null; outcome: "stored" | "discarded" | "refused" | "failed" }): Promise<void>;
  /** No call is made again on this UTC day. */
  stopScreenshots(stop: { day: string; at: string }): Promise<void>;
  /**
   * Stores the JPEG as `screenshots/<artifactId>/<version>.jpg` and names it on the version, only while that version is
   * still the page's current one, then deletes the file of every other version. False: the page had moved on, nothing is kept.
   */
  putScreenshot(screenshot: { artifactId: string; version: number; bytes: Uint8Array }): Promise<boolean>;
  /** Records the id hash of the version's own preview picture, or '' for none. */
  setOwnImage(own: { artifactId: string; version: number; idHash: string }): Promise<void>;
  /** The bytes and type of one of this page's own pictures, whether or not the page is shown (the owner's own view). */
  readPageImage(artifactId: string, idHash: string): Promise<{ contentType: string; bytes: Uint8Array } | null>;
  /** The stored type and size of one picture of this artifact, without reading its bytes; null if it has none (T-0208). */
  pageImageSize(artifactId: string, idHash: string): Promise<{ contentType: string; bytes: number } | null>;
  /**
   * Records a new take-down and revokes every link of the artifact, in one
   * transaction. Returns the number of the row this request itself created, or null, with nothing written, if
   * the page is already down: no link of it is live, or, for `byFounder`, a take-down by the founder is in force
   * (the founder's take-down must take force over an owner's, so a founder's is refused only for another of its own).
   */
  takeDown(takedown: { artifactId: string; at: string; by: string; byFounder: boolean }): Promise<number | null>;
  /**
   * Puts the page back, in one transaction, exactly when `takedownId` is the
   * artifact's latest take-down, and, unless `byFounder`, the page has no take-down by the `founder` key that
   * is still in force. False if not: nothing was changed. The founder's put-back also ends its earlier take-downs.
   */
  putBack(putBack: { artifactId: string; takedownId: number; at: string; by: string; byFounder: boolean }): Promise<boolean>;
  /**
   * Applies one change to a slot, in one transaction, only if the slot is still at `baseSeq` and the
   * page is under its limits: the change gets the page's next number, the slot takes it, and old
   * changes are deleted. Anything else changes nothing.
   */
  changeSlot(change: SlotChange): Promise<SlotChangeOutcome>;
  /** Whether a link exists and is not revoked. */
  isLinkLive(linkHash: string, onSite?: string): Promise<boolean>;
  /** Like changeSlot, for a guest: one transaction that also requires the link live, the slot to exist and the daily limit. */
  changeSlotAsGuest(change: GuestSlotChange): Promise<GuestSlotOutcome>;
  /** The page's newest change number and its slots, read through a link that is not revoked; null if there is none. */
  readLinkedSlots(linkHash: string, onSite?: string): Promise<{ seq: number; slots: StoredSlot[]; visitorsCanChange: boolean } | null>;
  /** The page's newest change number (0 for none), its slots by key, and its changes after `afterSeq` (none for null). */
  readSlots(
    artifactId: string,
    afterSeq: number | null,
  ): Promise<{ seq: number; slots: StoredSlot[]; changes: StoredChange[] }>;
  /**
   * The page's current version, its newest comment change number (0 for none) and its threads by number, with their
   * comments oldest first; with `afterSeq`, only the threads that had a change after it. Null if there is no such page.
   */
  readComments(artifactId: string, afterSeq: number | null): Promise<{ version: number; seq: number; threads: StoredCommentThread[] } | null>;
  /**
   * One comment write, in one transaction that checks everything again at write time (the core decided; the store
   * does not trust it): the page exists, a link of it is not revoked and its account is not suspended; for a new thread,
   * the page is at `version`; the limits. Nothing is written unless all hold. The storage the account's comments take
   * is counted with its pages and pictures.
   */
  writeComment(write: CommentWrite): Promise<CommentOutcome>;
  /** The live (not revoked) account key with this fingerprint: its id, its name (the one it was made with) and account. */
  findAccountKey(fingerprint: string): Promise<{ keyId: string; accountId: string; name?: string } | null>;
  /** Whether the account exists and is not suspended: the rule `findAccountKey` applies to a key (R-0011 §3). */
  accountIsActive(accountId: string): Promise<boolean>;
  /** Makes the account and its first key, in one transaction. */
  createAccount(account: { accountId: string; keyId: string; fingerprint: string; name: string; at: string }): Promise<void>;
  /**
   * Adds a key to an existing account unless it already has `maxLive` keys that are not revoked; the count
   * and the insert are one statement, so two requests cannot both take the last place.
   */
  addAccountKey(key: {
    accountId: string;
    keyId: string;
    fingerprint: string;
    name: string;
    at: string;
    maxLive: number;
  }): Promise<"added" | "no_account" | "full">;
  /**
   * Suspends the account (`at` is the time) or restores it (`at` null). False if there is no such account.
   * Suspending twice keeps the first time.
   */
  setSuspended(change: { accountId: string; at: string | null }): Promise<boolean>;
  /** The account's keys, newest first (at most 100): never a fingerprint. */
  listAccountKeys(accountId: string): Promise<StoredAccountKey[]>;
  /** Revokes the key if it belongs to the account. False if the account has no such key. Revoking twice is fine. */
  revokeAccountKey(key: { accountId: string; keyId: string; at: string }): Promise<boolean>;
  /**
   * Signs in the person with this identity, in one transaction: finds the account that holds (`provider`,
   * `subject`) or makes it with `accountId`, records `name` and the email columns as that identity's current
   * values (overwriting; null clears), and, unless the account is suspended, stores a session under `fingerprint`.
   * Sessions past their end are deleted on the way. Nothing but the pair finds an account. The session remembers `provider`
   * as the way it came in by (T-0094).
   */
  signIn(person: {
    /**
     * An existing account the core has decided this identity joins (R-0012 A2 rule 3), if it is new. The store makes the
     * placement only if the account still has that address, no identity of this provider, matching on, and is not the
     * house account; otherwise the identity makes its own account. A suspended account is joined and then refused.
     */
    joinAccountId: string | null;
    houseIdentity: { provider: string; subject: string } | null;
    accountId: string;
    provider: string;
    subject: string;
    name: string;
    emailHash: string | null;
    emailHosted: boolean;
    fingerprint: string;
    at: string;
    expiresAt: string;
    /**
     * Only with `joinAccountId`: if the placement is not made (a condition no longer holds, or the account is suspended), make
     * nothing and store no session: the answer is "unjoined". The answer "Yes" is written this way (T-0094).
     */
    joinOnly?: boolean;
    /** The person answered "No, keep them separate": remember it for this identity, in the same transaction. */
    declined?: boolean;
  }): Promise<{ accountId: string; joined: boolean } | "suspended" | "unjoined">;
  /**
   * For the joining rule: null if (`provider`, `subject`) already is an identity or its person once answered "No" to the
   * question (T-0094); else one entry for each account that
   * has an identity with this `emailHash` (at most 3), saying whether one of those identities is `hosted`, whether the
   * account already has an identity of `provider`, whether it holds `houseIdentity`, and whether it switched matching off.
   */
  joinCandidates(ask: {
    provider: string;
    subject: string;
    emailHash: string;
    houseIdentity: { provider: string; subject: string } | null;
  }): Promise<Array<{
    accountId: string;
    hosted: boolean;
    hasProvider: boolean;
    house: boolean;
    joinOff: boolean;
    suspended: boolean;
    /** The providers of this account's identities that have this address. */
    providers: string[];
  }> | null>;
  /**
   * The signed-in person: null if there is no such session, it has ended, its account is suspended or it holds
   * no identity. `house` says whether the account holds the identity `houseIdentity` names, if one is given.
   */
  findSession(
    fingerprint: string,
    at: string,
    houseIdentity: { provider: string; subject: string } | null,
  ): Promise<{
    accountId: string;
    name: string;
    /** The account's display name (R-0017), null if it has none. */
    displayName: string | null;
    /** The account's stored picture (R-0017, T-0102), null if it has none. `id` is the last part of its R2 key. */
    picture: StoredPicture | null;
    house: boolean;
    /**
     * The provider of the way this session came in by, only while that very identity (provider and subject, recorded on the
     * session) is still on the account; null for a session that recorded none (made by the code before), and when it is gone.
     */
    via: string | null;
    /** When that identity was added to the account (null with `via`). A way removed and added again is a new row with a new time. */
    viaAt: string | null;
    /** When the account recorded that a way was added because its address matched (T-0094): null if none ever was. */
    joinedAt: string | null;
  } | null>;
  /** The display name of each account, null for one that has none or does not exist. Asked once for every distinct author of a list (R-0017 §5.3). */
  displayNames(accountIds: string[]): Promise<Map<string, string | null>>;
  /** Sets the account's display name (null clears it) and the time the profile changed. The core has checked the name and the session. */
  setDisplayName(accountId: string, name: string | null, at: string): Promise<void>;
  /** What the account's new pages start as: "public" if the person chose so, else null (restricted, R-0020 §7.1). */
  newPagesOf(accountId: string): Promise<"public" | null>;
  /** Sets what the account's new pages start as: "public", or null for restricted. */
  setNewPages(accountId: string, value: "public" | null): Promise<void>;
  /** Sets one page's visibility, only if it is `owner`'s (`house`: as `listMine`, also a house page). False: it is not. Links and take-downs are untouched. A restricted page loses the setting "visitors can change data"; for a public page `visitorEdits` sets it (true) or clears it (false), and leaving it out keeps it (T-0148). */
  setVisibility(change: { artifactId: string; owner: string; house: boolean; visibility: "restricted" | null; visitorEdits?: boolean }): Promise<boolean>;
  /** Sets only "visitors can change data" for one of `owner`'s pages, and only while the page is public (visibility unchanged, never written here), in one statement. "restricted": the page is private, nothing changed. "none": it is not the owner's (T-0148). */
  setVisitorEdits(change: { artifactId: string; owner: string; house: boolean; on: boolean }): Promise<"changed" | "restricted" | "none">;
  /** The address the provider gave at the last sign-in of this account's identity of that provider, or null (R-0017 §2.1, T-0102). Never shown. */
  identityPictureUrl(accountId: string, provider: string): Promise<string | null>;
  /** Keeps (or, with null, forgets) the picture address of the identity (provider, subject). An identity that does not exist is left alone. */
  setIdentityPicture(provider: string, subject: string, address: string | null): Promise<void>;
  /**
   * Stores the picture's bytes in R2 under `profiles/<accountId>/<id>`, then points the account at them, then deletes the object
   * it pointed at before. A failure before the pointer moves leaves the account as it was (and removes the new object).
   */
  replacePicture(accountId: string, picture: { id: string; type: ImageType; from: string; bytes: Uint8Array }, at: string): Promise<void>;
  /** Forgets the account's picture and deletes its R2 object. Without one it does nothing. */
  clearPicture(accountId: string, at: string): Promise<void>;
  /** The bytes of the account's own picture if `id` is its current one, else null. */
  readPicture(accountId: string, id: string): Promise<{ bytes: Uint8Array; type: ImageType } | null>;
  /** The pictures of these accounts that are at most `maxBytes`, for the chat view's `people`. An account with none, or a larger one, is left out. */
  smallPictures(accountIds: string[], maxBytes: number): Promise<Map<string, { bytes: Uint8Array; type: ImageType }>>;
  /**
   * Renewal (T-0123), one conditional statement: sets the session's end to `newEnd` only if it is not over at `at`, ends before `before`, its
   * account is not suspended and holds an identity (the same conditions as `findSession`). True if a row was changed.
   */
  extendSession(fingerprint: string, at: string, before: string, newEnd: string): Promise<boolean>;
  /** Deletes the session. Deleting one that is gone is fine. */
  deleteSession(fingerprint: string): Promise<void>;

  /** The ways to sign in the account has, oldest first, and whether it switched matching by address off. */
  listWays(
    accountId: string,
    houseIdentity: { provider: string; subject: string } | null,
  ): Promise<{
    ways: StoredWay[];
    emailJoinOff: boolean;
    /** A way added by address was removed: it stays off for good. */
    emailJoinLocked: boolean;
    /**
     * The account's durable record that a way was added because its address matched (T-0094): which provider, when, and whether
     * the notice was dismissed. It stays when that way is removed. Null if no way was ever added like this.
     */
    joined: { provider: string; at: string; dismissed: boolean } | null;
  }>;
  /**
   * The account that opens (`provider`, `subject`), or null. An account with a GitHub number and no identities row
   * for it (made by the code before identities) still opens that GitHub identity (R-0012 task 1, C3).
   */
  identityOwner(provider: string, subject: string): Promise<string | null>;
  /** What the rules of linking ask about one account; null if there is no such account. */
  accountFacts(accountId: string, houseIdentity: { provider: string; subject: string } | null): Promise<AccountFacts | null>;
  /**
   * Adds one identity to the account `accountId`, or absorbs an empty account (R-0012 A6), in one transaction in which
   * every condition is checked again at write time (the core decided; the store does not trust it):
   * - `absorb` null: the identity is new, the account is not suspended and has no identity of this provider.
   * - `absorb` set: `absorbed` has no page in any state and no key (a revoked one counts), is not suspended and does
   *   not hold the house identity; `survivor` is not suspended; the survivor has no identity of a provider the absorbed
   *   one has; (`provider`, `subject`) is held by the one of the two that is not `accountId`. Then the absorbed
   *   account's identities move to the survivor, its sessions end, `accounts.github_id` moves with the GitHub
   *   identity, and the absorbed row stays (`absorbed_into`). When `accountId` is the absorbed one, a session for the
   *   survivor is stored under `session`.
   * "refused" changed nothing.
   */
  addIdentity(change: {
    accountId: string;
    provider: string;
    subject: string;
    name: string;
    emailHash: string | null;
    emailHosted: boolean;
    houseIdentity: { provider: string; subject: string } | null;
    absorb: { survivor: string; absorbed: string } | null;
    session: { fingerprint: string; expiresAt: string } | null;
    at: string;
    /** The session that started the add: the write is refused if it no longer exists or is not `accountId`'s (T-0094, B2). */
    sessionFingerprint: string;
  }): Promise<"added" | "absorbed" | "refused">;
  /**
   * Removes the account's identity of this provider, in one statement that checks again at write time: another identity
   * remains, it is not the house identity, the account exists, and the hold is not in the way: for `JOINED_WAY_HOLD_DAYS` after the
   * account's recorded join (`holdCutoff` is now less that long, as a stored time) the session `fingerprint` must either have come
   * in by the identity being removed (that is only a sign-out) or by an identity added strictly before the recorded join.
   * Ends every session of the account but `fingerprint`; then ends `fingerprint` too if it came in by the way that is now gone.
   * Removing one that was added by address also switches matching off for good (and locks it off). Clears `accounts.github_id` with a
   * GitHub identity. "last", "house", "held" and "none" (no such identity) changed nothing.
   */
  removeIdentity(change: {
    accountId: string;
    provider: string;
    houseIdentity: { provider: string; subject: string } | null;
    fingerprint: string;
    holdCutoff: string;
  }): Promise<"removed" | "last" | "house" | "none" | "held">;
  /**
   * Switches matching by address off (true) or on (false) for the account. An account that is locked (a way added by address
   * was removed from it) stays off: turning it on changes nothing and the answer is "locked". Turning it on is also refused
   * ("held") for a session inside the hold that did not come in by an identity added before the recorded join.
   */
  setEmailJoinOff(accountId: string, off: boolean, guard: { fingerprint: string; holdCutoff: string }): Promise<"set" | "locked" | "held">;
  /**
   * Marks the account's notice of a way added by address as dismissed, only if `provider` is the recorded one and the session
   * `fingerprint` came in by an identity added strictly before the recorded join. True if it was marked.
   */
  dismissNotice(accountId: string, provider: string, fingerprint: string): Promise<boolean>;
  /**
   * Keeps a new identity that waits for the answer to "is this you?" (T-0094), under the SHA-256 of the secret the browser
   * holds. Deletes expired ones and any earlier one for the same (`provider`, `subject`) on the way. It grants nothing.
   */
  createPendingJoin(pending: PendingJoin & { fingerprint: string; createdAt: string; expiresAt: string }): Promise<void>;
  /**
   * Takes the pending identity out, in one statement: returns it only if it exists and `at` is before its end, and deletes it
   * either way. So an answer is used at most once, and an expired one is gone.
   */
  takePendingJoin(fingerprint: string, at: string): Promise<PendingJoin | null>;
  /**
   * Whether the account has an identity with the same stored address as an identity of `provider` in a different account that
   * is not suspended and not absorbed: whether the offer of R-0012 A5 for `provider` is real for this account.
   */
  hasOfferFrom(accountId: string, provider: string): Promise<boolean>;
}

/** An identity that waits for its person's answer: what `signIn` needs to place it, and the one account the question named. */
export interface PendingJoin {
  provider: string;
  subject: string;
  name: string;
  emailHash: string;
  emailHosted: boolean;
  accountId: string;
}

/** One comment as stored (R-0016 §3). `label`, `via` and `viaName` are the credential's, never the person's. */
/**
 * One page of a domain's home list: what its card shows, and where it leads (T-0269). No id of any kind but the link id of a page with no short name, listed
 * only where the domain lists every page (T-0289): that id is the page's public address already.
 */
export type SiteListedPage = SiteCard & ({ name: string; linkId?: never } | { name: null; linkId: string });

/** A row of `listSitePages`: the core decides how the page is addressed. */
export type SiteListedRow = SiteCard & { name: string | null; linkId?: string };

export interface SiteCard {
  title: string;
  /** When the version shown was made, ISO 8601. */
  date: string;
  /** Whether there is a screenshot to show for it, by the rule the preview address answers by. */
  hasPicture: boolean;
}

export interface StoredComment {
  commentId: string;
  body: string;
  label: string;
  via: string;
  viaName: string | null;
  /** `view` if the chat interface's Save wrote it (a person's credential, R-0017 §4); null for every other write. */
  typed: string | null;
  /** The page version when it was written. */
  version: number;
  createdAt: string;
}

export interface StoredCommentThread {
  threadId: string;
  number: number;
  version: number;
  /** JSON text, as stored (the core wrote it); null is the whole page. */
  anchor: string | null;
  resolved: boolean;
  createdAt: string;
  /** Oldest first. */
  comments: StoredComment[];
}

/** What an account's comment write is counted against, inside the statement that writes (R-0016 §11). */
export interface CommentGuard {
  owner: string;
  /** The start of the UTC day: comment writes at or after it count against the day. */
  since: string;
  /** The storage limit when the account has none of its own. */
  maxBytes: number;
  maxWrites: number;
}

export type CommentKind = "thread" | "reply" | "resolve" | "reopen";

/** One comment write. `threadId` and `commentId` are new for a thread, `threadId` is the thread's for the others. */
export interface CommentWrite {
  artifactId: string;
  kind: CommentKind;
  threadId: string;
  commentId: string;
  /** The page version a new thread is written on: refused as `conflict` if the page has moved on. */
  version: number;
  anchor: string | null;
  body: string;
  label: string;
  via: string;
  viaName: string | null;
  /** `view` for a note the chat interface's Save wrote; null for every other write. */
  typed: "view" | null;
  /** What the write adds to the account's storage. */
  bytes: number;
  at: string;
  maxThreads: number;
  maxComments: number;
  /** Null for a caller that is not limited per account (a house key). */
  guard: CommentGuard | null;
}

/**
 * What a comment write did. `done` recorded it; `unchanged` found the thread already as a resolve or reopen asked and
 * recorded nothing; `conflict` found the page at another version; `gone` found no such page or thread, or the page
 * not shown (every link revoked, or its account suspended); `limit` found the limit named.
 */
export type CommentOutcome =
  | { kind: "done"; threadId: string; number: number; commentId: string | null; seq: number }
  | { kind: "unchanged"; seq: number }
  | { kind: "conflict"; version: number }
  | { kind: "gone" }
  | { kind: "limit"; limit: "threads" | "comments" | "day" | "storage" };

/** One way to sign in, as the Account page lists it. The name is the provider's, untrusted text. */
export interface StoredWay {
  provider: string;
  name: string;
  createdAt: string;
  /** `first` (it made the account), `email` (added because its address matched), `link` (added by the person). */
  how: string;
  noticeDismissed: boolean;
  /** This is the house identity. */
  house: boolean;
  /** The provider gave a picture address at the last sign-in of this way (never returned: only whether there is one). */
  hasPicture: boolean;
}

/** An account's stored profile picture (R-0017, T-0102). */
export interface StoredPicture {
  /** The random last part of its R2 key, and of its address on the app. */
  id: string;
  type: ImageType;
  /** `github` or `google`. */
  from: string;
  bytes: number;
}

/** What the rules of linking ask about an account. */
export interface AccountFacts {
  suspended: boolean;
  absorbed: boolean;
  /** Holds the house identity. */
  house: boolean;
  /** Has no page in any state and no key (revoked or not). Allowed agents are not here: they live in another store. */
  empty: boolean;
  providers: string[];
}

/** A row of `domains` (T-0260). `held` is true while Cloudflare may have the hostname; `heldAt` is when the last create may have been sent. */
export interface StoredDomain {
  /** Whether its home page lists every public page (T-0289). */
  listAll: boolean;
  id: string;
  owner: string;
  hostname: string;
  token: string;
  state: "waiting" | "issuing" | "live" | "failed" | "removing";
  held: boolean;
  cfId: string | null;
  heldAt: string | null;
  reason: string | null;
}
