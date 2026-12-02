/** Metadata of one immutable version. */
export interface VersionMeta {
  title: string;
  createdAt: string;
}

export interface VersionRecord extends VersionMeta {
  html: string;
}

/**
 * Append-only version storage. Versions of an artifact are numbered 1, 2, 3, ... without gaps.
 * A write that has resolved must survive the process being killed.
 */
export interface Storage {
  /** Atomically creates an artifact with version 1. Rejects if the ID is already in use. */
  create(id: string, record: VersionRecord): Promise<void>;
  /** Atomically adds `version`. Resolves to false, changing nothing, if it already exists. */
  append(id: string, version: number, record: VersionRecord): Promise<boolean>;
  /** The highest version number, or null if there is no such artifact. */
  latestVersion(id: string): Promise<number | null>;
  read(id: string, version: number): Promise<VersionRecord | null>;
  readMeta(id: string, version: number): Promise<VersionMeta | null>;
  /** A random secret that is stable for the lifetime of the stored data. */
  secret(): Promise<Buffer>;
}
