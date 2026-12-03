export interface Env {
  DB: D1Database;
  ARTIFACTS: R2Bucket;
  /** Worker secret: JSON object of publish-key label -> SHA-256 hex of the key. */
  PUBLISH_KEY_HASHES?: string;
  /** Artifact origin. Unset: derived from the API hostname (see viewBase). */
  VIEW_BASE?: string;
}
