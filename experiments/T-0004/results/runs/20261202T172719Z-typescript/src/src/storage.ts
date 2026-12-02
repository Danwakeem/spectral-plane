export interface VersionMeta {
  version: number;
  title: string;
  created_at: string;
}

export interface StoredVersion extends VersionMeta {
  html: string;
}

/**
 * Append-only version storage. Versions of an artifact are numbered 1, 2, 3, ... without gaps.
 * A write that has resolved must survive the process being killed.
 */
export interface Storage {
  /** Atomically creates an artifact with its first version. False if the ID is taken. */
  create(id: string, first: StoredVersion): Promise<boolean>;
  /** Atomically adds a version. False if that version number already exists. */
  append(id: string, next: StoredVersion): Promise<boolean>;
  /** Undefined if there is no such artifact. */
  latestVersion(id: string): Promise<number | undefined>;
  read(id: string, version: number): Promise<StoredVersion | undefined>;
  readMeta(id: string, version: number): Promise<VersionMeta | undefined>;
  /** A random key that stays the same for the lifetime of the stored data. */
  secret(): Promise<Buffer>;
}
