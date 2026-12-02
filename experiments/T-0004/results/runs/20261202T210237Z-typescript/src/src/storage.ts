export interface VersionMeta {
  title: string;
  created_at: string;
}

export interface VersionRecord extends VersionMeta {
  html: string;
}

/**
 * Append-only version storage. Versions of an artifact are numbered 1..latest without gaps.
 * A write that has resolved must survive the process being killed.
 */
export interface Storage {
  /** Secret that is stable across restarts; used to authenticate cursors. */
  readonly secret: Buffer;
  /** Atomically creates an artifact with version 1. Rejects if the ID already exists. */
  create(id: string, record: VersionRecord): Promise<void>;
  /** Latest version number, or null if there is no such artifact. */
  latestVersion(id: string): Promise<number | null>;
  read(id: string, version: number): Promise<VersionRecord | null>;
  readMeta(id: string, version: number): Promise<VersionMeta | null>;
  /**
   * Atomically adds `version` (which must be latest + 1 as observed by the caller).
   * Resolves false, writing nothing, if that version already exists.
   */
  append(id: string, version: number, record: VersionRecord): Promise<boolean>;
}
