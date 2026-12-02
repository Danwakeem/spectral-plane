export interface StoredSummary {
  version: number;
  title: string;
  created_at: string;
}

export interface StoredVersion extends StoredSummary {
  html: string;
}

export type AppendResult = { ok: true } | { ok: false; currentVersion: number };

/**
 * Append-only storage of artifact versions, numbered contiguously from 1. A write whose
 * promise has resolved survives the process being killed. Any string may be passed as an
 * id; one that names no artifact is simply absent.
 */
export interface Storage {
  /** Creates a new artifact. `first.version` must be 1. Fails if the id is taken. */
  create(id: string, first: StoredVersion): Promise<void>;
  /** Latest version number, or null if the artifact does not exist. */
  latestVersion(id: string): Promise<number | null>;
  /** The version must exist (1 <= version <= latestVersion). */
  read(id: string, version: number): Promise<StoredVersion>;
  readSummary(id: string, version: number): Promise<StoredSummary>;
  /**
   * Atomically stores `next` (numbered expectedVersion + 1) only if the latest version is
   * expectedVersion. Resolves to null if the artifact does not exist.
   */
  append(id: string, expectedVersion: number, next: StoredVersion): Promise<AppendResult | null>;
  /** A secret that is stable across restarts, used to authenticate cursors. */
  cursorKey(): Buffer;
}
