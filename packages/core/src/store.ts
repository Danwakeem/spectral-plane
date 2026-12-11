export interface NewArtifact {
  artifactId: string;
  title: string;
  version: number;
  createdAt: string;
  createdBy: string;
  html: Uint8Array;
  sha256: string;
  linkHash: string;
}

export interface NewVersion {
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
}

export interface StoredVersion {
  key: string;
  sha256: string;
  bytes: number;
  /** Its own, or the artifact's for a version without one. */
  title: string;
  createdBy: string;
}

export interface ArtifactState {
  createdBy: string;
  currentVersion: number;
  /** Whether a link that is not revoked shows it. */
  live: boolean;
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
}

export interface VersionSummary {
  version: number;
  title: string;
  createdAt: string;
  createdBy: string;
  bytes: number;
  sha256: string;
}

export type ImageType = "image/png" | "image/jpeg";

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
export interface ArtifactStore {
  /** Stores the version bytes and all rows, all rows or none. */
  create(artifact: NewArtifact): Promise<void>;
  /** The artifact with at most `versionLimit` versions. */
  find(artifactId: string, versionLimit: number): Promise<ArtifactRecord | null>;
  /** The id of the artifact a link was made for, revoked links included. */
  findByLink(linkHash: string): Promise<string | null>;
  stateOf(artifactId: string): Promise<ArtifactState | null>;
  versionOf(artifactId: string, version: number): Promise<StoredVersion | null>;
  /** Writes bytes under a name no other write ever uses, and returns it. */
  putFile(artifactId: string, version: number, html: Uint8Array): Promise<string>;
  hasFile(key: string): Promise<boolean>;
  /**
   * Adds the version and makes it current, in one transaction, only if the
   * artifact is still at baseVersion. False if it is not: nothing was written.
   */
  addVersion(version: NewVersion): Promise<boolean>;
  /** One version's title and bytes; null if there is no such version or its file was erased. */
  readVersion(artifactId: string, version: number): Promise<{ title: string; html: Uint8Array } | null>;
  /** The bytes an unrevoked link shows: its pinned version, else the current one. */
  readLinked(linkHash: string): Promise<Uint8Array | null>;
  /** Stores the file, then its row: never a row without a file. Images are never changed. */
  addImage(image: NewImage): Promise<void>;
  /** The image's bytes and type, only while its artifact has a link that is not revoked. */
  readImage(idHash: string): Promise<{ contentType: string; bytes: Uint8Array } | null>;
  /**
   * Records a new take-down and revokes every link of the artifact, in one
   * transaction. Returns the number of the row this request itself created.
   */
  takeDown(takedown: { artifactId: string; at: string; by: string }): Promise<number>;
  /**
   * Puts the page back, in one transaction, exactly when `takedownId` is the
   * artifact's latest take-down. False if it is not: nothing was changed.
   */
  putBack(putBack: { artifactId: string; takedownId: number; at: string; by: string }): Promise<boolean>;
  /**
   * Applies one change to a slot, in one transaction, only if the slot is still at `baseSeq` and the
   * page is under its limits: the change gets the page's next number, the slot takes it, and old
   * changes are deleted. Anything else changes nothing.
   */
  changeSlot(change: SlotChange): Promise<SlotChangeOutcome>;
  /** The page's newest change number (0 for none), its slots by key, and its changes after `afterSeq` (none for null). */
  readSlots(
    artifactId: string,
    afterSeq: number | null,
  ): Promise<{ seq: number; slots: StoredSlot[]; changes: StoredChange[] }>;
}
