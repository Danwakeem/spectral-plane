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
  /** The app's origin, https://app.speck.page: the host the sign-in pages answer on. Unset: there are none. */
  APP_ORIGIN?: string;
  /** The OAuth App's client id (public by design). */
  GITHUB_CLIENT_ID?: string;
  /** Worker secret: the OAuth App's client secret. Unset: sign-in answers "not set up". */
  GITHUB_CLIENT_SECRET?: string;
  /** Google's OAuth client id (public by design). Unset: Google sign-in answers "not set up". */
  GOOGLE_CLIENT_ID?: string;
  /** Worker secret: Google's OAuth client secret. Unset: Google sign-in answers "not set up". */
  GOOGLE_CLIENT_SECRET?: string;
  /** For tests only: stand-ins for Google's authorization, token and key addresses. Never set in production. */
  GOOGLE_AUTHORIZE_URL?: string;
  GOOGLE_TOKEN_URL?: string;
  GOOGLE_KEYS_URL?: string;
  /** Worker secret: the key of the hash kept of a verified address (R-0012). Unset: sign-in works and keeps no hash. */
  EMAIL_MATCH_KEY?: string;
  /** GitHub's number for the founder (public). Names the house account; see workers/api/README.md. */
  HOUSE_GITHUB_ID?: string;
  /** For tests only: stand-ins for https://github.com and https://api.github.com. Never set in production. */
  GITHUB_WEB_URL?: string;
  GITHUB_API_URL?: string;
  /** The library's KV namespace for grants and tokens (R-0011). Read only while `spectral-oauth-connectors` is on. */
  OAUTH_KV?: KVNamespace;
  /** Cloudflare Images (Free plan). Used only while `spectral-image-shrink` is on; absent or failing, pictures are stored as sent. */
  IMAGES?: ImagesBinding;
  /** The built React app (Static Assets, workers/api/app-dist). Reached only through app-react.ts; absent in a test that builds none. */
  ASSETS?: Fetcher;
  /** Which deployed version is running; /healthz reports its id. */
  CF_VERSION_METADATA?: WorkerVersionMetadata;
}
