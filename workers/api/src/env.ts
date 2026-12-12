export interface Env {
  DB: D1Database;
  ARTIFACTS: R2Bucket;
  /**
   * Worker secret: JSON object of publish-key label -> SHA-256 hex of the key. The old way; `authenticate`
   * also reads secrets named KEY_E2E, KEY_FOUNDER and KEY_AGENT_… from `env` by name (R-0009).
   */
  PUBLISH_KEY_HASHES?: string;
  /** Artifact origin, the viewer's `ARTIFACT_ORIGIN` (`deploy-guard` holds the two equal). */
  VIEW_BASE: string;
  /** PostHog's public project token (public by design). Unset: every flag is off. */
  POSTHOG_PROJECT_TOKEN?: string;
  /** Which deployed version is running; /healthz reports its id. */
  CF_VERSION_METADATA?: WorkerVersionMetadata;
}
